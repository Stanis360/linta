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
if (-not (Test-Path $konfigDatei)) { $konfigDatei = Join-Path $ordner 'modi.beispiel.json' }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class Win {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int hgt, bool repaint);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    public delegate bool EnumProc(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder sb, int max);
    public static string Titel(IntPtr h) { var sb = new System.Text.StringBuilder(512); GetWindowText(h, sb, 512); return sb.ToString(); }
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    // Alle sichtbaren Hauptfenster (mit Titel) der angegebenen Prozesse
    public static IntPtr[] Fenster(int[] pids) {
        var set = new HashSet<uint>();
        foreach (var p in pids) set.Add((uint)p);
        var liste = new List<IntPtr>();
        EnumWindows((h, x) => {
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            if (set.Contains(pid) && IsWindowVisible(h) && GetWindow(h, 4) == IntPtr.Zero && GetWindowTextLength(h) > 0)
                liste.Add(h);
            return true;
        }, IntPtr.Zero);
        return liste.ToArray();
    }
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

function Get-ProzessFenster($prozessName) {
    $ids = @(Get-Process -Name $prozessName -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
    if ($ids.Count -eq 0) { return @() }
    return @([Win]::Fenster([int[]]$ids))
}

# Wartet auf ein Fenster des Prozesses, das in $vorher noch nicht da war.
# Kommt keins (Programm hat z. B. ein vorhandenes Fenster wiederverwendet), wird das erste vorhandene genommen.
function Get-NeuesFenster($prozessName, $vorher, $sekunden) {
    $ende = (Get-Date).AddSeconds($sekunden)
    while ((Get-Date) -lt $ende) {
        $neu = @(Get-ProzessFenster $prozessName | Where-Object { $vorher -notcontains $_ })
        if ($neu.Count -gt 0) { return $neu[0] }
        Start-Sleep -Milliseconds 500
    }
    $alle = @(Get-ProzessFenster $prozessName)
    if ($alle.Count -gt 0) { return $alle[0] }
    return [IntPtr]::Zero
}

# pfad kann ein einzelner Pfad oder eine Liste sein; genommen wird der erste, den es gibt.
# Links wie steam://... oder ms-teams: werden direkt verwendet.
function Resolve-Pfad($pfad) {
    foreach ($p in @($pfad)) {
        $x = [Environment]::ExpandEnvironmentVariables($p)
        if ($x -match '^[a-zA-Z][a-zA-Z0-9+.-]+:' -or (Test-Path $x)) { return $x }
    }
    return $null
}

function Set-FensterPosition($handle, $bildschirm, $maximieren, $bereich) {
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
    # bereich: links / rechts / oben / unten = halber Bildschirm,
    # oben-links / oben-rechts / unten-links / unten-rechts = Viertel, sonst ganzer Bildschirm
    $x = $b.X; $y = $b.Y; $w = $b.Width; $hh = $b.Height
    $teil = "$bereich".ToLower()
    if ($teil) {
        $maximieren = $false
        if ($teil -match 'links|rechts') { $w = [int]($b.Width / 2) }
        if ($teil -match 'rechts')       { $x = $b.X + $w }
        if ($teil -match 'oben|unten')   { $hh = [int]($b.Height / 2) }
        if ($teil -match 'unten')        { $y = $b.Y + $hh }
    }
    $b = New-Object System.Drawing.Rectangle($x, $y, $w, $hh)
    [Win]::ShowWindow($handle, 9) | Out-Null              # wiederherstellen (falls maximiert/minimiert)
    [Win]::MoveWindow($handle, $b.X, $b.Y, $b.Width, $b.Height, $true) | Out-Null
    if ($maximieren) { [Win]::ShowWindow($handle, 3) | Out-Null }   # auf diesem Bildschirm maximieren
}

function Start-Modus($name, $m) {
    Write-Host ""
    Write-Host "=== Modus: $name ===" -ForegroundColor Cyan

    if ($m.anzeige) { Set-Anzeige $m.anzeige }
    if ($m.energie) { Set-Energie $m.energie }

    $geschlossen = $false
    foreach ($p in @($m.schliessen)) {
        if (-not $p) { continue }
        $fenster = @(Get-ProzessFenster $p)
        if ($fenster.Count -gt 0) {
            Write-Host "Schliesse $p"
            # Jedes Fenster normal schliessen (wie auf X klicken), damit nichts Ungespeichertes verloren geht
            foreach ($f in $fenster) { [Win]::PostMessage($f, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
            $geschlossen = $true
        }
    }
    if ($geschlossen) { Start-Sleep -Seconds 3 }

    foreach ($app in @($m.apps)) {
        if (-not $app) { continue }
        $titel = if ($app.name) { $app.name } else { "$(@($app.pfad)[0])" }
        $pfad = Resolve-Pfad $app.pfad
        if (-not $pfad) { Write-Warning "$titel nicht gefunden (Pfad in modi.json pruefen): $(@($app.pfad) -join ' | ')"; continue }
        $prozess = if ($app.prozess) { $app.prozess } else { [IO.Path]::GetFileNameWithoutExtension($pfad) }
        $warten = if ($app.wartezeit) { [int]$app.wartezeit } else { 20 }

        $vorher = @(Get-ProzessFenster $prozess)
        $h = [IntPtr]::Zero
        $passend = $null
        if ($app.fenstertitel) {
            # Fenster mit diesem Text im Titel schon offen? Dann nur verschieben, nicht nochmal oeffnen.
            $passend = $vorher | Where-Object { [Win]::Titel($_) -like "*$($app.fenstertitel)*" } | Select-Object -First 1
        }
        if ($passend) {
            Write-Host "$titel ist schon offen"
            $h = $passend
        }
        # ohneTitel: Fenster mit diesen Texten im Titel gehoeren zu anderen Eintraegen und werden nicht genommen
        $kandidaten = @($vorher | Where-Object { $t = [Win]::Titel($_); -not (@($app.ohneTitel) | Where-Object { $_ -and $t -like "*$_*" }) })
        if ($passend) {
        } elseif (-not $app.fenstertitel -and -not $app.immerNeu -and $kandidaten.Count -gt 0) {
            Write-Host "$titel laeuft schon"
            $h = $kandidaten[0]
        } else {
            # Laeuft das Programm nur im Hintergrund (z. B. Steam unten bei der Uhr), holt ein erneuter Start sein Fenster nach vorne
            Write-Host "Starte $titel"
            try {
                if ($app.argumente) { Start-Process -FilePath $pfad -ArgumentList $app.argumente }
                else { Start-Process -FilePath $pfad }
            } catch {
                Write-Warning "$titel konnte nicht gestartet werden: $($_.Exception.Message)"
                continue
            }
            if ($null -ne $app.bildschirm -and "$($app.bildschirm)" -ne '') {
                $h = Get-NeuesFenster $prozess $vorher $warten
            }
        }

        if ($null -ne $app.bildschirm -and "$($app.bildschirm)" -ne '') {
            if ($h -eq [IntPtr]::Zero) {
                Write-Warning "Kein Fenster von '$prozess' gefunden, $titel wird nicht verschoben."
            } else {
                Start-Sleep -Milliseconds 800   # manche Programme setzen ihr Fenster nach dem Start nochmal selbst
                $max = if ($null -eq $app.maximieren) { $true } else { [bool]$app.maximieren }
                Set-FensterPosition $h $app.bildschirm $max $app.bereich
                Write-Host "  -> Bildschirm $($app.bildschirm) $($app.bereich)"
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
        if ($icon) {
            $icon = [Environment]::ExpandEnvironmentVariables($icon)
            if (-not [IO.Path]::IsPathRooted($icon)) { $icon = Join-Path $ordner $icon }   # z. B. symbole\gaming.ico
            $lnk.IconLocation = $icon
        }
        $lnk.Save()
        Write-Host "Verknuepfung erstellt: Modus $name"
    }
}

# ---------------------------------------------------------------------------

if ($Bildschirme) { Show-Bildschirmnummern; return }

if (-not (Test-Path $konfigDatei)) { throw "Weder modi.json noch modi.beispiel.json gefunden in $ordner" }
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
