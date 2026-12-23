<#
.SYNOPSIS
  Finds a song (or an artist's songs) in the Windows Media Player Legacy library and plays it in WMP.

.DESCRIPTION
  Matches the words of -Query against each track's artist, title and album (typos of one letter
  are forgiven) and plays the best match. -Artist queues every track by that artist in the
  "Companion Queue" playlist and plays it. -List shows the top matches without playing.
  -Json prints the result as JSON so the companion server can read it.

.EXAMPLE
  .\wmp_play.ps1 "lana del rey flipside"
  .\wmp_play.ps1 -Artist "Nirvana" -Shuffle
  .\wmp_play.ps1 "heart shaped box" -List
  .\wmp_play.ps1 -Export library.json         # artist/album/title/path for every track
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)][string]$Query,
    [string]$Artist,
    [switch]$Shuffle,
    [switch]$List,
    [int]$Top = 5,
    [switch]$Json,
    [string]$Export
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'wmp_common.ps1')
$player = Get-WmpPlayer
$items = @(Get-WmpAudio $player)
$wmp = Join-Path $env:ProgramFiles 'Windows Media Player\wmplayer.exe'
if (-not (Test-Path $wmp)) { $wmp = Join-Path ${env:ProgramFiles(x86)} 'Windows Media Player\wmplayer.exe' }

function Out-Result($obj) { if ($Json) { $obj | ConvertTo-Json -Depth 4 -Compress } else { $obj } }

if ($Export) {
    $items | Select-Object Artist, AlbumArtist, Album, Title, Track, Path | ConvertTo-Json -Depth 3 | Set-Content -Path $Export -Encoding UTF8
    Out-Result ([pscustomobject]@{ ok = $true; exported = $items.Count; file = $Export }); return
}

# One-letter typos count as a match for words of 5+ letters.
function Test-NearWord([string]$a, [string]$b) {
    if ($a -eq $b) { return $true }
    if ([math]::Max($a.Length, $b.Length) -lt 5 -or [math]::Abs($a.Length - $b.Length) -gt 1) { return $false }
    $i = 0; $j = 0; $diff = 0
    while ($i -lt $a.Length -and $j -lt $b.Length) {
        if ($a[$i] -eq $b[$j]) { $i++; $j++; continue }
        $diff++; if ($diff -gt 1) { return $false }
        if ($a.Length -gt $b.Length) { $i++ } elseif ($b.Length -gt $a.Length) { $j++ } else { $i++; $j++ }
    }
    ($diff + ($a.Length - $i) + ($b.Length - $j)) -le 1
}

function Get-Score($it, [string[]]$q) {
    $titleT = Get-Tokens $it.Title; $artistT = Get-Tokens ("$($it.Artist) $($it.AlbumArtist)"); $albumT = Get-Tokens $it.Album
    $s = 0.0
    foreach ($w in $q) {
        if ($titleT | Where-Object { Test-NearWord $w $_ }) { $s += 2 }
        elseif ($artistT | Where-Object { Test-NearWord $w $_ }) { $s += 1.5 }
        elseif ($albumT | Where-Object { Test-NearWord $w $_ }) { $s += 0.5 }
    }
    if ($q.Count) { $s / (2 * $q.Count) } else { 0 }
}

if ($Artist) {
    $key = Get-NameKey $Artist
    $songs = @($items | Where-Object { (Get-NameKey $_.Artist) -eq $key -or (Get-NameKey $_.AlbumArtist) -eq $key })
    if (-not $songs) { $songs = @($items | Where-Object { (Get-NameKey $_.Artist).Contains($key) -or (Get-NameKey $_.Title).StartsWith($key) }) }
    if (-not $songs) { Out-Result ([pscustomobject]@{ ok = $false; reason = 'no tracks for that artist' }); exit 1 }
    if ($Shuffle) { $songs = @($songs | Get-Random -Count $songs.Count) }
    if ($List) { Out-Result ($songs | Select-Object Artist, Album, Title, Path); return }
    $name = 'Companion Queue'
    $existing = $player.playlistCollection.getByName($name)
    for ($i = 0; $i -lt $existing.count; $i++) { $player.playlistCollection.remove($existing.item($i)) }
    $pl = $player.playlistCollection.newPlaylist($name)
    foreach ($s in $songs) { $pl.appendItem($s.Media) }
    Start-Process $wmp -ArgumentList "/Playlist `"$name`""
    Out-Result ([pscustomobject]@{ ok = $true; playing = $name; tracks = $songs.Count; first = $songs[0].Title }); return
}

if (-not $Query) { Get-Help $PSCommandPath -Detailed; return }
$q = Get-Tokens $Query
$ranked = @($items | ForEach-Object { [pscustomobject]@{ Score = [math]::Round((Get-Score $_ $q), 2); Artist = $_.Artist; Album = $_.Album; Title = $_.Title; Path = $_.Path } } |
    Where-Object Score -gt 0 | Sort-Object Score -Descending | Select-Object -First $Top)
if ($List) { Out-Result $ranked; return }
if (-not $ranked -or $ranked[0].Score -lt 0.5) {
    Out-Result ([pscustomobject]@{ ok = $false; reason = 'no confident match'; candidates = $ranked }); exit 1
}
$best = $ranked[0]
Start-Process $wmp -ArgumentList "/play `"$($best.Path)`""
Out-Result ([pscustomobject]@{ ok = $true; playing = $best.Title; artist = $best.Artist; score = $best.Score; path = $best.Path })
