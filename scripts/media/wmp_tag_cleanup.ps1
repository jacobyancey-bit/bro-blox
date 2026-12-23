<#
.SYNOPSIS
  Cleans up artist, album and song names in the Windows Media Player Legacy library.

.DESCRIPTION
  Default is a DRY RUN: nothing is changed; a CSV of every proposed change is written.
  -Apply writes the changes through WMP and first saves an undo CSV.
  -Undo <csv> puts the old values back from that undo CSV.

  Rules, in order:
    1. Strip download junk from titles: (Official Video), [HQ Sound], (Lyrics), "- Lyrics",
       leading track numbers, underscores, doubled spaces. Real info such as (Live),
       (Remastered), (Demo), (Unreleased) is kept.
    2. Split "Artist - Song" titles into Artist + Title. "Song - Artist" is swapped when the
       right side is an artist already known from the library.
    3. "ft. X" / "feat X" / "featuring X" becomes "Song (feat. X)".
    4. Uploader channels ("LanaDelReyVEVO", "lanadelreyvideos", "Harry Styles - Topic")
       become the artist they contain; unknown channels are left alone and marked Low.
    5. Albums that only repeat the video title become -SinglesAlbum ("Singles").
    6. Case is fixed only for ALL-CAPS or all-lowercase names.
    7. Spelling variants of one artist ("lana del rey", "Lana Del Rey") use the most common form.

  Only High-confidence changes are applied unless -IncludeLow is given.
  WMP Legacy writes the new tags into the files themselves when they are not in use,
  so close WMP (or stop playback) before -Apply.

.EXAMPLE
  .\wmp_tag_cleanup.ps1                      # dry run -> wmp_cleanup_preview.csv
  .\wmp_tag_cleanup.ps1 -Apply               # apply High changes, saves wmp_cleanup_undo_<time>.csv
  .\wmp_tag_cleanup.ps1 -Undo .\wmp_cleanup_undo_20261222_2300.csv
#>
[CmdletBinding()]
param(
    [switch]$Apply,
    [switch]$IncludeLow,
    [string]$Undo,
    [string]$OutDir = (Join-Path $env:USERPROFILE 'Music\wmp_cleanup'),
    [string]$SinglesAlbum = 'Singles'
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'wmp_common.ps1')
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }

$Fields = [ordered]@{ Artist = 'Author'; AlbumArtist = 'WM/AlbumArtist'; Album = 'WM/AlbumTitle'; Title = 'Title' }
$player = Get-WmpPlayer
$items = @(Get-WmpAudio $player)

function Set-Tag($media, [string]$attr, [string]$value) {
    if ($media.isReadOnlyItem($attr)) { return $false }
    $media.setItemInfo($attr, $value); $true
}

# ---------- undo ----------
if ($Undo) {
    $byPath = @{}; foreach ($it in $items) { $byPath[$it.Path] = $it }
    $n = 0
    foreach ($row in Import-Csv $Undo) {
        $it = $byPath[$row.Path]
        if (-not $it) { Write-Warning "not in library: $($row.Path)"; continue }
        foreach ($f in $Fields.Keys) { [void](Set-Tag $it.Media $Fields[$f] $row."Old$f") }
        $n++
    }
    "Restored $n items from $Undo"
    return
}

# ---------- pass 1: parse every title ----------
$parsed = foreach ($it in $items) {
    $clean = Format-Feat (Remove-TitleJunk $it.Title)
    $segs = @()
    if (-not $it.Track) {
        $clean = $clean -replace '(?i)\s+by\s+(?=[^-|]+$)', ' - '            # "Song by Artist"
        $segs = @($clean -split '\s+[-|]\s+' | ForEach-Object { Remove-TitleJunk $_ } |
            Where-Object { $_ -and $_ -notmatch '(?i)^(lyrics?|new song.*|\d{4}|official.*|audio|hq|hd)$' })
        if ($segs.Count -ge 2) { $clean = $segs -join ' - ' }
    }
    [pscustomobject]@{ Item = $it; Clean = $clean; Segs = $segs; Left = $(if ($segs.Count -ge 2) { $segs[0] }); Right = $(if ($segs.Count -ge 2) { ($segs[1..($segs.Count - 1)] -join ' - ') }) }
}

# Known artists: left sides of "A - B" titles, plus artists of properly tagged tracks
# (a track number or an album that is not just the title).
$artistVotes = @{}
function Add-Vote([string]$name, [int]$w = 1) {
    $k = Get-NameKey $name
    if ($k.Length -lt 3) { return }
    if (-not $artistVotes[$k]) { $artistVotes[$k] = @{} }
    $artistVotes[$k][$name] = $w + [int]$artistVotes[$k][$name]
}
foreach ($p in $parsed) {
    if ($p.Left) { Add-Vote $p.Left }
    $it = $p.Item
    if ($it.Artist -and ($it.Track -or ($it.Album -and (Get-NameKey $it.Album) -ne (Get-NameKey $it.Title)))) { Add-Vote $it.Artist 2 }
}
# Display form for each artist key: the most common spelling, ignoring all-caps/all-lower forms when another exists.
$canon = @{}; $votes = @{}
foreach ($k in $artistVotes.Keys) {
    $votes[$k] = ($artistVotes[$k].Values | Measure-Object -Sum).Sum
    if ($votes[$k] -lt 2) { continue }
    $forms = $artistVotes[$k].GetEnumerator() | Sort-Object @{ e = { if ((Format-Case $_.Key) -ceq $_.Key) { 0 } else { 1 } } }, @{ e = { $_.Value }; Descending = $true }
    $canon[$k] = Format-Case ($forms | Select-Object -First 1).Key
}
function Find-KnownArtist([string]$s) {
    $k = Get-NameKey $s
    if ($canon.ContainsKey($k)) { return $canon[$k] }
    $null
}
# Channel that contains a known artist name ("lanadelreyvideos" -> Lana Del Rey); longest match wins.
function Find-ArtistInChannel([string]$channel) {
    $k = Get-NameKey (Remove-ChannelNoise $channel)
    if (-not $k) { return $null }
    $best = $canon.Keys | Where-Object { $_.Length -ge 5 -and $k.Contains($_) } | Sort-Object Length -Descending | Select-Object -First 1
    if ($best) { $canon[$best] } else { $null }
}

# ---------- pass 2: proposals ----------
$rows = foreach ($p in $parsed) {
    $it = $p.Item
    $artist = $it.Artist; $title = $p.Clean; $album = $it.Album; $why = @(); $conf = 'High'

    if ($it.Track) {
        # A tagged album track (ripped or bought): only strip junk from the title.
        $new = [ordered]@{ Artist = $it.Artist; AlbumArtist = $it.AlbumArtist; Album = $it.Album; Title = $p.Clean }
        if ($p.Clean -cne $it.Title) {
            [pscustomobject]@{ Confidence = 'High'; Changed = 'Title'; Why = 'title junk'; OldArtist = $it.Artist; NewArtist = $it.Artist
                OldTitle = $it.Title; NewTitle = $p.Clean; OldAlbum = $it.Album; NewAlbum = $it.Album
                OldAlbumArtist = $it.AlbumArtist; NewAlbumArtist = $it.AlbumArtist; Path = $it.Path; Media = $it.Media }
        }
        continue
    }
    $tagRx = '\s*\((unreleased|demo|live)[^)]*\)$'
    if ($p.Left) {
        $leftKnown = Find-KnownArtist $p.Left
        $pick = -1; $pickVotes = 0
        for ($s = 1; $s -lt $p.Segs.Count; $s++) {
            $k = Get-NameKey ($p.Segs[$s] -replace $tagRx, '')
            if ($canon.ContainsKey($k) -and $votes[$k] -gt $pickVotes) { $pick = $s; $pickVotes = $votes[$k] }
        }
        if ($pick -gt 0 -and (-not $leftKnown -or $pickVotes -gt 2 * $votes[(Get-NameKey $p.Left)])) {
            $tag = [regex]::Match($p.Segs[$pick], '\((unreleased|demo|live)[^)]*\)$', 'IgnoreCase').Value
            $artist = $canon[(Get-NameKey ($p.Segs[$pick] -replace $tagRx, ''))]
            $rest = @(for ($s = 0; $s -lt $p.Segs.Count; $s++) { if ($s -ne $pick) { $p.Segs[$s] } })
            $title = (($rest -join ' - ') + $(if ($tag) { " $tag" })).Trim(); $why += 'swapped "Song - Artist"'
        } else {
            $artist = $(if ($leftKnown) { $leftKnown } else { Format-Case $p.Left }); $title = $p.Right; $why += 'split "Artist - Song"'
            if (-not $leftKnown) { $conf = 'Low' }
        }
    } else {
        $known = Find-KnownArtist $artist
        if ($known) { $artist = $known }
        elseif ($artist) {
            $inChan = Find-ArtistInChannel $artist
            if ($inChan) { $artist = $inChan; $why += 'channel -> artist' }
            elseif ((Remove-ChannelNoise $artist) -ne $artist) { $artist = Remove-ChannelNoise $artist; $why += 'channel suffix'; $conf = 'Low' }
            elseif ($it.Artist -and -not $it.Track) { $conf = 'Low' }   # probably an uploader name; left as is
        }
    }
    if ($title -ne $it.Title -and -not $why) { $why += 'title junk' }
    $title = Format-Case $title
    $artist = Format-Case $artist

    $albumKey = Get-NameKey $album
    if (-not $album -or $albumKey -eq (Get-NameKey $it.Title) -or $albumKey -eq (Get-NameKey $p.Clean) -or ($albumKey -and (Get-NameKey $it.Title).Contains($albumKey) -and $albumKey.Length -gt 12)) {
        if (-not $it.Track) { $album = $SinglesAlbum }
    } else { $album = Format-Case (Remove-TitleJunk $album) }
    $albumArtist = $(if (-not $it.AlbumArtist -or (Get-NameKey $it.AlbumArtist) -eq (Get-NameKey $it.Artist)) { $artist } else { $it.AlbumArtist })

    $new = [ordered]@{ Artist = $artist; AlbumArtist = $albumArtist; Album = $album; Title = $title }
    $changed = @($Fields.Keys | Where-Object { [string]$new[$_] -cne [string]$it.$_ })
    if (-not $changed) { continue }
    if ($new.Album -ne $it.Album -and $new.Album -eq $SinglesAlbum) { $why += 'album was the video title' }
    [pscustomobject]@{
        Confidence = $conf; Changed = ($changed -join ','); Why = ($why -join '; ')
        OldArtist = $it.Artist; NewArtist = $new.Artist; OldTitle = $it.Title; NewTitle = $new.Title
        OldAlbum = $it.Album; NewAlbum = $new.Album; OldAlbumArtist = $it.AlbumArtist; NewAlbumArtist = $new.AlbumArtist
        Path = $it.Path; Media = $it.Media
    }
}
$rows = @($rows)
$stamp = Get-Date -Format 'yyyyMMdd_HHmm'
$cols = 'Confidence', 'Changed', 'Why', 'OldArtist', 'NewArtist', 'OldTitle', 'NewTitle', 'OldAlbum', 'NewAlbum', 'OldAlbumArtist', 'NewAlbumArtist', 'Path'
$preview = Join-Path $OutDir 'wmp_cleanup_preview.csv'
$rows | Select-Object $cols | Export-Csv $preview -NoTypeInformation -Encoding UTF8
$high = @($rows | Where-Object Confidence -eq 'High'); $low = @($rows | Where-Object Confidence -eq 'Low')
"Library: $($items.Count) audio items. Proposed changes: $($rows.Count) (High $($high.Count), Low $($low.Count))."
"Preview: $preview"

if (-not $Apply) { 'Dry run only. Re-run with -Apply to write High changes (add -IncludeLow for all).'; return }

$todo = $(if ($IncludeLow) { $rows } else { $high })
$undoFile = Join-Path $OutDir "wmp_cleanup_undo_$stamp.csv"
$todo | Select-Object Path, OldArtist, OldAlbumArtist, OldAlbum, OldTitle | Export-Csv $undoFile -NoTypeInformation -Encoding UTF8
$ok = 0; $ro = 0
foreach ($r in $todo) {
    $vals = @{ Artist = $r.NewArtist; AlbumArtist = $r.NewAlbumArtist; Album = $r.NewAlbum; Title = $r.NewTitle }
    $allOk = $true
    foreach ($f in $r.Changed -split ',') { if (-not (Set-Tag $r.Media $Fields[$f] $vals[$f])) { $allOk = $false } }
    if ($allOk) { $ok++ } else { $ro++ }
}
"Applied $ok items ($ro had read-only fields). Undo with: .\wmp_tag_cleanup.ps1 -Undo `"$undoFile`""
