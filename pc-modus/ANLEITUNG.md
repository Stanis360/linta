# PC-Modus: Arbeit / Gaming

Ein Klick auf dem Desktop, und der PC stellt sich auf den Modus um:
- öffnet die passenden Programme, jedes auf dem Bildschirm, den du willst
- schließt Programme vom anderen Modus (normal, wie auf X klicken, es geht nichts verloren)
- schaltet auf Wunsch die Bildschirme um (nur Hauptbildschirm / erweitert / duplizieren)
- stellt auf Wunsch den Energieplan um (z. B. Höchstleistung zum Zocken)

Läuft auf Windows 10 und 11, ohne Installation.

## Einrichten (5 Minuten)

1. Den Ordner `pc-modus` z. B. nach `C:\PC-Modus` kopieren.
2. Im Ordner mit der rechten Maustaste auf den Hintergrund klicken → **In Terminal öffnen**, dann eingeben:
   ```
   powershell -ExecutionPolicy Bypass -File .\Modus.ps1 -Bildschirme
   ```
   Auf jedem Bildschirm erscheint 4 Sekunden lang eine große Nummer. Bildschirm 1 ist der ganz linke.
3. `modi.json` mit dem Editor öffnen und anpassen (siehe unten). Gibt es keine `modi.json`, nimmt das Skript `modi.beispiel.json`.
   Die `modi.json` wird absichtlich nicht ins (öffentliche) GitHub-Repo hochgeladen, weil darin z. B. deine E-Mail-Adresse steht.
4. Verknüpfungen auf den Desktop legen:
   ```
   powershell -ExecutionPolicy Bypass -File .\Modus.ps1 -Verknuepfungen
   ```
   Jetzt liegen **„Modus Arbeit“** und **„Modus Gaming“** auf dem Desktop. Doppelklick, fertig.
   Tipp: Rechtsklick auf die Verknüpfung → **An Taskleiste anheften** oder **An „Start“ anheften**.

## modi.json anpassen

Jeder Modus hat diese Einstellungen (alle sind freiwillig):

| Einstellung | Bedeutung | Werte |
|---|---|---|
| `anzeige` | Bildschirm-Setup | `erweitern` (alle Bildschirme), `nur-haupt`, `nur-zweiter`, `duplizieren` |
| `energie` | Energieplan | `hoechstleistung`, `ausbalanciert`, `energiesparen` |
| `schliessen` | Programme, die beim Umschalten zugehen | Prozessnamen ohne `.exe`, z. B. `"steam"` |
| `apps` | Programme, die aufgehen | Liste, siehe unten |
| `icon` | Bild für die Verknüpfung | z. B. `"symbole\\gaming.ico"` (Ordner `symbole` liegt dabei) oder ein Programm-Pfad |

Pro Programm in `apps`:

| Einstellung | Bedeutung |
|---|---|
| `name` | Anzeigename (nur für die Meldungen) |
| `pfad` | Programm-Pfad oder Link, z. B. `steam://rungameid/730` für ein Steam-Spiel. Im Pfad **doppelte** Backslashes `\\` schreiben. Auch eine Liste `["Pfad 1", "Pfad 2"]` geht, dann wird der erste genommen, den es gibt. |
| `argumente` | Zusatz beim Start, z. B. eine Webseite für den Browser |
| `bildschirm` | `1`, `2`, `3` … oder `"alle"` (Fenster über alle Bildschirme gezogen). Weglassen = Windows entscheidet. |
| `bereich` | `links`, `rechts`, `oben`, `unten` = halber Bildschirm; `oben-links`, `oben-rechts`, `unten-links`, `unten-rechts` = Viertel. Weglassen = ganzer Bildschirm. |
| `ohneTitel` | Liste von Texten, z. B. `["WhatsApp", "Gmail"]`: Fenster mit diesen Texten im Titel werden für diesen Eintrag nicht genommen. |
| `fenstertitel` | Text, der im Fenstertitel steht (z. B. `WhatsApp`). Ist so ein Fenster schon offen, wird es nur verschoben und nicht nochmal geöffnet. |
| `maximieren` | `true` (Standard) oder `false` |
| `prozess` | Name des Programms im Task-Manager (Details-Reiter, ohne `.exe`). Nur nötig, wenn er vom Dateinamen abweicht. |
| `wartezeit` | Wie viele Sekunden auf das Fenster gewartet wird (Standard 20). Für langsame Programme wie Steam höher. |
| `immerNeu` | `true` = auch starten, wenn es schon läuft. Bei Browsern immer setzen, dann bekommt jede Webseite ihr eigenes Fenster auf ihrem Bildschirm. |

**Den Pfad eines Programms finden:** Startmenü → Programm suchen → Rechtsklick → **Dateispeicherort öffnen** → Rechtsklick auf die Verknüpfung → **Eigenschaften** → Feld **Ziel**.

**Weiteren Modus anlegen** (z. B. „Streaming“ oder „Film“): einfach einen dritten Block wie `"Arbeit": { ... }` dazuschreiben und Schritt 4 nochmal ausführen.

### Beispiel: Gaming nur auf dem Hauptbildschirm, Spiel direkt starten

```json
"Gaming": {
  "anzeige": "nur-haupt",
  "energie": "hoechstleistung",
  "schliessen": ["OUTLOOK", "ms-teams", "chrome"],
  "apps": [
    { "name": "Counter-Strike 2", "pfad": "steam://rungameid/730", "prozess": "cs2", "bildschirm": 1, "wartezeit": 90 }
  ]
}
```

## Wenn etwas nicht klappt

- **Browser macht beim Start zusätzlich alte Fenster auf** und es landet das falsche Fenster auf dem Bildschirm: Im Browser beim Start auf **„Startseite öffnen“** statt „Da weitermachen, wo ich aufgehört habe“ stellen (Opera GX: Einstellungen → Beim Start).
- **„Ausführung von Skripts ist deaktiviert“**: Immer über die Desktop-Verknüpfung starten, die umgeht das.
- **Programm startet, wird aber nicht verschoben**: `prozess` stimmt nicht. Im Task-Manager unter **Details** nachsehen, wie das Programm wirklich heißt, oder die `wartezeit` erhöhen.
- **Fenster landet auf dem falschen Bildschirm**: Mit `-Bildschirme` (Schritt 2) die Nummern nochmal prüfen.
- **Spiele im Vollbild** bestimmen selbst, auf welchem Bildschirm sie laufen (meist der Hauptbildschirm). Den Hauptbildschirm stellst du unter **Einstellungen → System → Anzeige** ein.
- Bei manchen Programmen, die als Administrator laufen, kann Windows das Verschieben blockieren.
