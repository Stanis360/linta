# PC-Modus umschalten (Arbeit / Gaming / ...)
# Aufruf:
#   Modus.ps1                    -> Menue mit allen Modi
#   Modus.ps1 -Modus Gaming      -> Modus direkt starten
#   Modus.ps1 -Bildschirme       -> zeigt auf jedem Bildschirm seine Nummer
#   Modus.ps1 -Verknuepfungen    -> legt fuer jeden Modus eine Verknuepfung auf den Desktop
# Die Modi stehen in modi.json im selben Ordner.

param(
    [string]$Modus,
    [switch]$Bildschirme,
    [switch]$Verknuepfungen
)

$ErrorActionPreference = 'Stop'
$skript = $MyInvocation.MyCommand.Path
$ordner = Split-Path -Parent $skript
$konfigDatei = Join-Path $ordner 'modi.json'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class Win {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int hgt, bool repaint);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
"@
# Echte Pixel verwenden, sonst landen Fenster bei Skalierung (125 %, 150 %) falsch
[Win]::SetProcessDPIAware() | Out-Null

# Bildschirme von links nach rechts nummeriert (1 = ganz links)
function Get-Bildschirme {
    [System.Windows.Forms.Screen]::AllScreens | Sort-Object { $_.Bounds.X }, { $_.Bounds.Y }
}

function Show-Bildschirmnummern {
    $nr = 0
    $formen = @()
    foreach ($s in Get-Bildschirme) {
        $nr++
        $f = New-Object System.Windows.Forms.Form
        $f.FormBorderStyle = 'None'
        $f.StartPosition = 'Manual'
        $f.TopMost = $true
        $f.BackColor = [System.Drawing.Color]::Black
        $f.Size = New-Object System.Drawing.Size(320, 320)
        $f.Location = New-Object System.Drawing.Point(
            ($s.Bounds.X + [int](($s.Bounds.Width - 320) / 2)),
            ($s.Bounds.Y + [int](($s.Bounds.Height - 320) / 2)))
        $l = New-Object System.Windows.Forms.Label
        $l.Text = "$nr"
        $l.ForeColor = [System.Drawing.Color]::White
        $l.Font = New-Object System.Drawing.Font('Segoe UI', 150, [System.Drawing.FontStyle]::Bold)
        $l.Dock = 'Fill'
        $l.TextAlign = 'MiddleCenter'
        $f.Controls.Add($l)
        $f.Show()
        $formen += $f
        Write-Host ("Bildschirm {0}: {1} x {2}{3}" -f $nr, $s.Bounds.Width, $s.Bounds.Height, $(if ($s.Primary) { '  (Hauptbildschirm)' } else { '' }))
    }
    $ende = (Get-Date).AddSeconds(4)
    while ((Get-Date) -lt $ende) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 50 }
    $formen | ForEach-Object { $_.Close() }
}

function Set-Anzeige($art) {
    $schalter = @{ 'nur-haupt' = '/internal'; 'nur-zweiter' = '/external'; 'erweitern' = '/extend'; 'duplizieren' = '/clone' }
    if (-not $schalter.ContainsKey($art)) { Write-Warning "Unbekannte Anzeige '$art' (erlaubt: $($schalter.Keys -join ', '))"; return }
    Write-Host "Bildschirme: $art"
    Start-Process -FilePath "$env:SystemRoot\System32\DisplaySwitch.exe" -ArgumentList $schalter[$art] -Wait
    Start-Sleep -Seconds 4   # Windows braucht kurz, bis die Bildschirme umgestellt sind
}

function Set-Energie($art) {
    $plaene = @{ 'hoechstleistung' = 'SCHEME_MIN'; 'ausbalanciert' = 'SCHEME_BALANCED'; 'energiesparen' = 'SCHEME_MAX' }
    if (-not $plaene.ContainsKey($art)) { Write-Warning "Unbekannter Energieplan '$art' (erlaubt: $($plaene.Keys -join ', '))"; return }
    Write-Host "Energieplan: $art"
    & powercfg /setactive $plaene[$art] | Out-Null
}

function Get-Fenster($prozessName, $sekunden) {
    $ende = (Get-Date).AddSeconds($sekunden)
    while ((Get-Date) -lt $ende) {
        $p = Get-Process -Name $prozessName -ErrorAction SilentlyContinue |
             Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
        if ($p) { return $p.MainWindowHandle }
        Start-Sleep -Milliseconds 500
    }
    return [IntPtr]::Zero
}

function Set-FensterPosition($handle, $bildschirm, $maximieren) {
    $liste = @(Get-Bildschirme)
    if ("$bildschirm" -eq 'alle') {
        $b = [System.Windows.Forms.SystemInformation]::VirtualScreen   # ueber alle Bildschirme gezogen
        $maximieren = $false
    } else {
        $i = [int]$bildschirm
        if ($i -lt 1 -or $i -gt $liste.Count) {
            Write-Warning "Bildschirm $i gibt es nicht (nur $($liste.Count) angeschlossen), nehme Bildschirm 1."
            $i = 1
        }
        $b = $liste[$i - 1].WorkingArea
    }
    [Win]::ShowWindow($handle, 9) | Out-Null              # wiederherstellen (falls maximiert/minimiert)
    [Win]::MoveWindow($handle, $b.X, $b.Y, $b.Width, $b.Height, $true) | Out-Null
    if ($maximieren) { [Win]::ShowWindow($handle, 3) | Out-Null }   # auf diesem Bildschirm maximieren
}

function Start-Modus($name, $m) {
    Write-Host ""
    Write-Host "=== Modus: $name ===" -ForegroundColor Cyan

    if ($m.anzeige) { Set-Anzeige $m.anzeige }
    if ($m.energie) { Set-Energie $m.energie }

    foreach ($p in @($m.schliessen)) {
        if (-not $p) { continue }
        $laufend = Get-Process -Name $p -ErrorAction SilentlyContinue
        if ($laufend) {
            Write-Host "Schliesse $p"
            # Nur normal schliessen (wie auf X klicken), damit nichts Ungespeichertes verloren geht
            $laufend | ForEach-Object { $_.CloseMainWindow() | Out-Null }
        }
    }

    foreach ($app in @($m.apps)) {
        if (-not $app) { continue }
        $pfad = [Environment]::ExpandEnvironmentVariables($app.pfad)
        $prozess = if ($app.prozess) { $app.prozess } else { [IO.Path]::GetFileNameWithoutExtension($pfad) }
        $titel = if ($app.name) { $app.name } else { $prozess }
        $warten = if ($app.wartezeit) { [int]$app.wartezeit } else { 20 }

        $schonOffen = Get-Process -Name $prozess -ErrorAction SilentlyContinue
        if ($schonOffen -and -not $app.immerNeu) {
            Write-Host "$titel laeuft schon"
        } else {
            Write-Host "Starte $titel"
            try {
                if ($app.argumente) { Start-Process -FilePath $pfad -ArgumentList $app.argumente }
                else { Start-Process -FilePath $pfad }
            } catch {
                Write-Warning "$titel konnte nicht gestartet werden: $($_.Exception.Message)"
                continue
            }
        }

        if ($null -ne $app.bildschirm -and "$($app.bildschirm)" -ne '') {
            $h = Get-Fenster $prozess $warten
            if ($h -eq [IntPtr]::Zero) {
                Write-Warning "Kein Fenster von '$prozess' gefunden, $titel wird nicht verschoben."
            } else {
                Start-Sleep -Milliseconds 800   # manche Programme setzen ihr Fenster nach dem Start nochmal selbst
                $max = if ($null -eq $app.maximieren) { $true } else { [bool]$app.maximieren }
                Set-FensterPosition $h $app.bildschirm $max
                Write-Host "  -> Bildschirm $($app.bildschirm)"
            }
        }
    }
    Write-Host "Fertig." -ForegroundColor Green
}

function New-Verknuepfungen($konfig) {
    $desktop = [Environment]::GetFolderPath('Desktop')
    $shell = New-Object -ComObject WScript.Shell
    foreach ($name in $konfig.PSObject.Properties.Name) {
        $lnk = $shell.CreateShortcut((Join-Path $desktop "Modus $name.lnk"))
        $lnk.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
        $lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File `"$skript`" -Modus `"$name`""
        $lnk.WorkingDirectory = $ordner
        $icon = $konfig.$name.icon
        if ($icon) { $lnk.IconLocation = [Environment]::ExpandEnvironmentVariables($icon) }
        $lnk.Save()
        Write-Host "Verknuepfung erstellt: Modus $name"
    }
}

# ---------------------------------------------------------------------------

if ($Bildschirme) { Show-Bildschirmnummern; return }

if (-not (Test-Path $konfigDatei)) { throw "modi.json nicht gefunden in $ordner" }
$konfig = Get-Content $konfigDatei -Raw -Encoding UTF8 | ConvertFrom-Json
$namen = @($konfig.PSObject.Properties.Name)

if ($Verknuepfungen) { New-Verknuepfungen $konfig; return }

if (-not $Modus) {
    Write-Host "Welcher Modus?"
    for ($i = 0; $i -lt $namen.Count; $i++) { Write-Host ("  {0}) {1}" -f ($i + 1), $namen[$i]) }
    $wahl = Read-Host "Nummer"
    if ($wahl -notmatch '^\d+$' -or [int]$wahl -lt 1 -or [int]$wahl -gt $namen.Count) { Write-Host "Abgebrochen."; return }
    $Modus = $namen[[int]$wahl - 1]
}

$treffer = $namen | Where-Object { $_ -ieq $Modus } | Select-Object -First 1
if (-not $treffer) { throw "Modus '$Modus' gibt es nicht. Vorhanden: $($namen -join ', ')" }
Start-Modus $treffer $konfig.$treffer
