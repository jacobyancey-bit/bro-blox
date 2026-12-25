# Shared helpers for the Windows Media Player Legacy scripts (dot-source this file).
# Works in Windows PowerShell 5.1 and PowerShell 7. Reads the library through the
# WMPlayer.OCX COM object, the same library WMP Legacy shows.

$script:JunkWords = 'official|video|audio|lyrics?|lyric video|visuali[sz]er|hq|hd|high quality|sound|sub|subs|subtitulado|explicit|clean|full song|music video|mv|on description|with lyrics|letra'

function Get-WmpPlayer { New-Object -ComObject WMPlayer.OCX }

function Get-WmpAudio {
    param($Player = (Get-WmpPlayer))
    $c = $Player.mediaCollection.getByAttribute('MediaType', 'audio')
    for ($i = 0; $i -lt $c.count; $i++) {
        $m = $c.item($i)
        [pscustomobject]@{
            Media       = $m
            Path        = $m.sourceURL
            Artist      = $m.getItemInfo('Author')
            AlbumArtist = $m.getItemInfo('WM/AlbumArtist')
            Album       = $m.getItemInfo('WM/AlbumTitle')
            Title       = $m.getItemInfo('Title')
            Track       = $m.getItemInfo('WM/TrackNumber')
        }
    }
}

# Lower-case letters and digits only: the key used to compare names.
function Get-NameKey([string]$s) {
    if (-not $s) { return '' }
    $k = $s.ToLowerInvariant() -replace '[^\p{L}\p{Nd}]', ''
    $k -replace '^the', ''
}

function Get-Tokens([string]$s) {
    if (-not $s) { return @() }
    @(($s.ToLowerInvariant() -replace '[^\p{L}\p{Nd}]+', ' ').Trim() -split ' ' | Where-Object { $_ })
}

# Strip download junk from a title-like string; keep real info such as (Live), (Remastered), (Demo).
function Remove-TitleJunk([string]$s) {
    if (-not $s) { return '' }
    $t = $s
    if ($t -notmatch ' ' -and $t -match '_') { $t = $t -replace '_', ' ' }
    # bracket groups that hold only junk words, e.g. (Official Video) [HQ Sound] (Lyrics)
    $t = [regex]::Replace($t, '\s*[\(\[\{]([^\)\]\}]*)[\)\]\}]', {
        param($m)
        if ($m.Groups[1].Value -match "(?i)\b($script:JunkWords)\b") { '' } else { $m.Value }
    })
    $t = $t -replace '(?i)\s*[-|~]\s*(with\s+)?lyrics?(\s+video)?\.?\s*$', ''
    $t = $t -replace '(?i)\s+(official\s+)?(lyric|music)\s+video\s*$', ''
    $t = $t -replace '(?i)\s+lyrics?\s*$', ''
    $t = $t -replace '^\s*\d{1,3}\s*[-.)]\s+', ''          # leading track number "03 - "
    $t = $t -replace '[\u2013\u2014]', '-'                  # en/em dash -> hyphen
    $t = $t -replace '\s{2,}', ' '
    $t.Trim(" -|~".ToCharArray())
}

# Move "ft. X" / "feat X" / "featuring X" into one form at the end: "Song (feat. X)".
function Format-Feat([string]$t) {
    $m = [regex]::Match($t, '(?i)\s*[\(\[]?\b(?:ft\.?|feat\.?|featuring)\s+([^\)\]]+?)[\)\]]?(?=\s*(?:[-\(\[]|$))')
    if (-not $m.Success) { return $t }
    $who = $m.Groups[1].Value.Trim()
    $rest = ($t.Remove($m.Index, $m.Length) -replace '\s{2,}', ' ').Trim(" -".ToCharArray())
    "$rest (feat. $who)"
}

# Fix case only when the whole string is lower- or upper-case.
function Format-Case([string]$s) {
    if (-not $s) { return $s }
    $letters = $s -replace '[^\p{L}]', ''
    if ($letters.Length -lt 2) { return $s }
    if ($letters -ceq $letters.ToLowerInvariant() -or $letters -ceq $letters.ToUpperInvariant()) {
        return (Get-Culture).TextInfo.ToTitleCase($s.ToLowerInvariant())
    }
    $s
}

# Uploader channel names -> artist candidates: "LanaDelReyVEVO" -> "LanaDelRey", "Release - Topic" -> "Release".
function Remove-ChannelNoise([string]$a) {
    if (-not $a) { return '' }
    ($a -replace '(?i)\s*-\s*topic$', '' -replace '(?i)vevo$', '' -replace '(?i)\s*(official|music|channel|tv)$', '').Trim()
}
