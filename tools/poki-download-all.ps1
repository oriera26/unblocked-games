<#
.SYNOPSIS
    Descarrega tot el catàleg de jocs de poki.com al repositori amb un
    panell de progrés al terminal.

.DESCRIPTION
    Aquest script és el "cap de comandament" de la baixada:

      - divideix la llista de jocs de Poki en trossos i engega una
        descàrrega per tros (en paral·lel, cadascuna amb el seu navegador
        i el seu port);
      - mostra un panell ASCII en viu: barra per tros, joc que s'està
        baixant ara mateix, totals, velocitat, temps restant i espai lliure;
      - es pot aturar i tornar a engegar: el que ja s'ha baixat no es
        torna a baixar (--skip-existing);
      - s'atura sol si el disc es queda sense espai.

    La feina pesada la fa `tools/poki-mirror.mjs` (node): aquest script
    l'engega, en llegeix la sortida i la pinta.

.PARAMETER Parts
    En quants trossos es divideix el catàleg. Per defecte, 6 (un per
    processador, però sense passar de 6: cada tros obre un navegador).

.PARAMETER Timeout
    Segons que es dona a cada joc per carregar-se abans de deixar-lo.

.PARAMETER List
    Fitxer amb els slugs a baixar. Per defecte, la llista completa del
    sitemap de Poki (es genera si no existeix).

.PARAMETER RefreshSeconds
    Segons entre refrescos del panell. Per defecte, 1.

.PARAMETER SkipExisting
    No tornis a baixar els jocs que ja hi ha. Activat per defecte.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\poki-download-all.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\poki-download-all.ps1 -Parts 8
#>

[CmdletBinding()]
param(
    [int]$Parts = 6,
    [int]$Timeout = 60,
    [string]$List = '',
    [int]$RefreshSeconds = 1,
    [switch]$Fresh
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$LogDir = Join-Path $env:TEMP 'ulagames-poki'
$Sitemap = Join-Path $LogDir 'poki-sm-games.xml'

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

# ──────────────────────────────────────────────────────────────
#  Colors i mode de sortida
# ──────────────────────────────────────────────────────────────

$Live = (-not [Console]::IsOutputRedirected) -and ($env:WT_SESSION -or $env:TERM_PROGRAM -or $env:TERM -ne 'dumb')
if ($env:NO_COLOR) { $Live = $false }

$cReset = "`e[0m"; $cDim = "`e[2m"; $cBold = "`e[1m"
$cCyan = "`e[36m"; $cGreen = "`e[32m"; $cYellow = "`e[33m"; $cRed = "`e[31m"; $cGrey = "`e[90m"

function Write-Plain {
    param([string]$Text)
    if ($Live) { Write-Host $Text } else { Write-Output $Text }
}

# ──────────────────────────────────────────────────────────────
#  Banner
# ──────────────────────────────────────────────────────────────

$Banner = @'
  ____          _    _  _   _ _____ __  __ ____
 |  _ \ _   _ | |_ | || | (_)___ / _ \ \/ /|  _ \
 | |_) | | | | | __| | | | |___ |  __/\  / | |_) |
 |  __/| |_| | | |_| | |_| |___ | |    /  \ |  __/
 |_|   \__,_|_|\__|_|\__/_____| |_   /_/\_\ |_|

  DESCARREGA DEL CATÀLEG DE POKI.COM
'@

# ──────────────────────────────────────────────────────────────
#  Llista de jocs
# ──────────────────────────────────────────────────────────────

function Get-PokiSlugs {
    param([string]$Path)

    if (-not $Path) { $Path = Join-Path $Root 'tools\poki-slugs-all.txt' }

    if (Test-Path $Path) {
        $slugs = Get-Content $Path | Where-Object { $_ -and -not $_.StartsWith('#') }
        if ($slugs.Count -gt 0) { return @($slugs) }
    }

    Write-Plain "$cCyan[$cBold]Es busca el sitemap de Poki...$cReset"
    $ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    try {
        Invoke-WebRequest -Uri 'https://poki.com/en/sitemaps/games.xml' -OutFile $Sitemap -UserAgent $ua -TimeoutSec 120
    } catch {
        Write-Plain "$cRedNo s'ha pogut baixar el sitemap de Poki.$cReset"
        exit 1
    }

    $xml = Get-Content $Sitemap -Raw
    $found = [regex]::Matches($xml, '<loc>https://poki\.com/en/g/([a-z0-9\-]{2,80})</loc>') |
        ForEach-Object { $_.Groups[1].Value } |
        Select-Object -Unique

    if (-not $found) {
        Write-Plain "$cRedEl sitemap no ha retornat cap joc.$cReset"
        exit 1
    }

    $outFile = Join-Path $Root 'tools\poki-slugs-all.txt'
    $found | Set-Content -Path $outFile -Encoding UTF8
    Write-Plain "$cGreenSitemap: $($found.Count) jocs.$cReset"
    return @($found)
}

# ──────────────────────────────────────────────────────────────
#  Trossos
# ──────────────────────────────────────────────────────────────

$slugs = Get-PokiSlugs -Path $List
if ($Parts -lt 1) { $Parts = 1 }
if ($Parts -gt $slugs.Count) { $Parts = $slugs.Count }

$size = [math]::Ceiling($slugs.Count / $Parts)
$partDir = Join-Path $LogDir 'parts'
New-Item -ItemType Directory -Force -Path $partDir | Out-Null

$parts = @()
for ($i = 0; $i -lt $Parts; $i++) {
    $slice = @($slugs | Select-Object -Skip ($i * $size) -First $size)
    if ($slice.Count -eq 0) { continue }
    $file = Join-Path $partDir ("part-{0}.txt" -f ($i + 1))
    $slice | Set-Content -Path $file -Encoding UTF8
    $parts += [pscustomobject]@{
        Index    = $i + 1
        File     = $file
        Total    = $slice.Count
        Done     = 0
        Errors   = 0
        MB       = 0.0
        Current  = ''
        Log      = Join-Path $LogDir ("part-{0}.log" -f ($i + 1))
        Read     = 0
        Proc     = $null
        Stopped  = $false
        Started  = $false
    }
}

# ──────────────────────────────────────────────────────────────
#  Arrencada dels processos
# ──────────────────────────────────────────────────────────────

function Start-Part {
    param($Part)

    # Si ja hi ha una descàrrega d'aquest tros en marxa, no se'n posa
    # una altra (es treballarien el mateix joc alhora).
    $busy = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -like "*part-$($Part.Index).txt*" }
    if ($busy) {
        $Part.Started = $true
        return
    }

    if (Test-Path $Part.Log) { Remove-Item $Part.Log -Force }
    $outFile = $Part.Log
    $errFile = "$outFile.err"

    $args = @(
        'tools\poki-mirror.mjs',
        '--list', $Part.File,
        '--jobs', '1',
        '--timeout', "$Timeout",
        '--port', (9700 + $Part.Index),
        '--skip-existing'
    )

    $proc = Start-Process -FilePath 'node' -ArgumentList $args -WorkingDirectory $Root `
        -RedirectStandardOutput $outFile -RedirectStandardError $errFile `
        -WindowStyle Hidden -PassThru

    $Part.Proc = $proc
    $Part.Started = $true
}

# ──────────────────────────────────────────────────────────────
#  Lectura de la sortida dels fills
# ──────────────────────────────────────────────────────────────

function Update-Parts {
    foreach ($part in $parts) {
        if (-not (Test-Path $part.Log)) { continue }
        $lines = Get-Content $part.Log -ErrorAction SilentlyContinue
        if (-not $lines) { continue }

        for ($i = $part.Read; $i -lt $lines.Count; $i++) {
            $line = $lines[$i]
            if ($line -match '^\[(\d+)/(\d+)\]\s+(.+?):\s*(.*)$') {
                $part.Done = [int]$Matches[1]
                $slug = $Matches[3]
                $rest = $Matches[4]
                if ($rest -match 'ERROR') {
                    $part.Errors++
                    $part.Current = "$slug  ($cRederror$cReset)"
                } else {
                    $part.Current = $slug
                    if ($rest -match '([\d.]+)\s*MB') { $part.MB += [double]$Matches[1] }
                }
            } elseif ($line -match '^\[poki\]\s+ATURAT') {
                $part.Stopped = $true
            }
        }
        $part.Read = $lines.Count
    }
}

# ──────────────────────────────────────────────────────────────
#  Panell
# ──────────────────────────────────────────────────────────────

function Get-Bar {
    param([double]$Ratio, [int]$Width = 22)
    $filled = [math]::Round($Ratio * $Width)
    if ($filled -lt 0) { $filled = 0 }
    if ($filled -gt $Width) { $filled = $Width }
    return ('#' * $filled) + ('.' * ($Width - $filled))
}

function Format-Duration {
    param([double]$Seconds)
    if ($Seconds -lt 0 -or [double]::IsInfinity($Seconds) -or [double]::IsNaN($Seconds)) { return '--:--' }
    $ts = [TimeSpan]::FromSeconds([math]::Round($Seconds))
    if ($ts.TotalHours -ge 1) { return ('{0:00}:{1:00}:{2:00}' -f [math]::Floor($ts.TotalHours), $ts.Minutes, $ts.Seconds) }
    return ('{0:00}:{1:00}' -f $ts.Minutes, $ts.Seconds)
}

function Get-Panel {
    $totalGames = ($parts | Measure-Object -Property Done -Sum).Sum
    $totalMb = ($parts | Measure-Object -Property MB -Sum).Sum
    $totalErrors = ($parts | Measure-Object -Property Errors -Sum).Sum
    $allGames = ($parts | Measure-Object -Property Total -Sum).Sum

    $elapsed = ((Get-Date) - $startTime).TotalSeconds
    $speed = if ($elapsed -gt 0) { $totalMb / $elapsed } else { 0 }
    $eta = if ($totalGames -gt 0 -and $elapsed -gt 0) {
        ($allGames - $totalGames) * ($elapsed / $totalGames)
    } else { -1 }

    $freeMb = [math]::Round((Get-PSDrive C).Free / 1MB, 0)

    $lines = @()
    $lines += "$cCyan$cBold  POKI DOWNLOADER$cReset   $cGrey$cDim$($parts.Count) trossos en marxa$cReset"
    $lines += ''

    foreach ($part in $parts) {
        $ratio = if ($part.Total -gt 0) { $part.Done / $part.Total } else { 0 }
        $bar = Get-Bar -Ratio $ratio
        $color = if ($part.Stopped) { $cYellow } elseif ($ratio -ge 1) { $cGreen } else { $cCyan }
        $status = if ($part.Stopped) { 'aturat (disc)' } elseif ($part.Done -ge $part.Total) { 'fet' } else { 'baixa' }
        $lines += ("  {0} [{1}{2}{3}] {4,4}/{5,-4} {6,8} MB  {7}{8}{9}" -f `
            ("part-{0}" -f $part.Index), $color, $bar, $cReset, $part.Done, $part.Total, `
            [math]::Round($part.MB, 1), $cGrey, $part.Current, $cReset)
        if ($part.Errors -gt 0) {
            $lines += ("             {0}{1} error(s){2}" -f $cRed, $part.Errors, $cReset)
        }
        if ($part.Stopped) {
            $lines += ("             {0}aturat: no queda espai al disc{cReset}" -f $cYellow)
        }
    }

    $lines += ''
    $lines += ("  {0}Baixat:{1} {2} jocs de {3}   {4}MB   {5}{6} MB/s{7}   {8}lliures: {9} MB" -f `
        $cBold, $cReset, $totalGames, $allGames, [math]::Round($totalMb, 1), $cGrey, `
        [math]::Round($speed, 2), $cReset, $cGrey, $freeMb)
    $lines += ("  {0}Temps:{1} {2}   {0}Restant:{1} {3}   {0}Errors:{1} {4}" -f `
        $cBold, $cReset, (Format-Duration $elapsed), (Format-Duration $eta), $totalErrors)

    return $lines
}

function Show-Panel {
    $lines = Get-Panel
    if (-not $Live) { return }
    $out = "$cReset`e[H" + ($lines -join "`n") + "`e[0J"
    Write-Host -NoNewline $out
}

# ──────────────────────────────────────────────────────────────
#  Bucle
# ──────────────────────────────────────────────────────────────

Write-Plain $Banner
Write-Plain "$cGrey$cDim  $($slugs.Count) jocs a la llista · $Parts trossos · espai lliure $cReset$([math]::Round((Get-PSDrive C).Free / 1MB, 0)) MB$cReset"
Write-Plain ''

$startTime = Get-Date

foreach ($part in $parts) {
    Start-Part -Part $part
    Start-Sleep -Milliseconds 400
}

$lastTick = Get-Date
while ($true) {
    Update-Parts

    $running = @($parts | Where-Object {
        $_.Started -and -not $_.Stopped -and $_.Done -lt $_.Total -and
        ($_.Proc -eq $null -or -not $_.Proc.HasExited)
    })

    Show-Panel

    if ($running.Count -eq 0) { break }

    if (((Get-Date) - $lastTick).TotalSeconds -ge $RefreshSeconds) {
        $lastTick = Get-Date
    }
    Start-Sleep -Milliseconds 900
}

Update-Parts
Show-Panel
Write-Plain ''

$totalMb = ($parts | Measure-Object -Property MB -Sum).Sum
$totalGames = ($parts | Measure-Object -Property Done -Sum).Sum
$totalErrors = ($parts | Measure-Object -Property Errors -Sum).Sum

Write-Plain "$cGreen$cBold  Fet.$cReset  $totalGames jocs, $([math]::Round($totalMb, 1)) MB, $totalErrors errors."
$dirs = @(Get-ChildItem (Join-Path $Root 'assets\games') -Filter 'poki-*' -Directory -ErrorAction SilentlyContinue)
Write-Plain "  $($dirs.Count) jocs de Poki al repositori · $cGrey$([math]::Round((Get-PSDrive C).Free / 1MB, 0)) MB lliures$cReset"
Write-Plain "  Logs: $LogDir"
Write-Plain ''
