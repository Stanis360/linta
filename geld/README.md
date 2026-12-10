# Geld-App

Eigenständige App für **Einnahmen & Ausgaben, kleine Barausgaben mit Beleg-Foto, Kassenbuch, Rechnungen
(die du schreibst und die du bekommst) und Abos & Verträge**. Läuft auf Handy, Tablet und PC und synchronisiert
zwischen den Geräten. Derselbe Bereich steckt als Tab „💶 Geld“ auch in der Werkstatt-App. Beide nutzen denselben Programmcode.

Ohne Einrichtung startet sie im **Demo-Modus** (Daten nur in diesem Browser).

## Einrichtung

**1. Datenbank:** Wähle eine der beiden Möglichkeiten:

| | Was passiert | Schritte |
|---|---|---|
| **Eigenes Supabase-Projekt** (empfohlen, z.B. für private Finanzen) | Getrennte Daten, nichts vermischt sich mit der Werkstatt | Neues Projekt anlegen wie in der Haupt-Anleitung (Region Frankfurt), dann den Inhalt von [`schema.sql`](schema.sql) im SQL Editor ausführen und einen Benutzer anlegen |
| **Gleiches Projekt wie die Werkstatt-App** | Die Geld-App zeigt **dieselben** Buchungen wie der Geld-Tab der Werkstatt | Nichts weiter, `supabase/schema.sql` der Werkstatt reicht |

**2. Zugangsdaten** in [`config.js`](config.js) eintragen (Project URL und anon public Key). Der Name oben in der App lässt sich mit `NAME` ändern.

**3. Online stellen:** Das **ganze Projekt** (nicht nur den Ordner `geld`) wie in der Haupt-Anleitung bei Netlify hochladen,
denn die Geld-App nutzt Dateien aus `js/`, `css/` und `vendor/`. Die Geld-App ist dann unter
`https://deine-adresse.netlify.app/geld/` erreichbar, die Werkstatt-App weiterhin unter der Hauptadresse.

**4. Installieren:** `…/geld/` auf dem Handy öffnen → „Zum Home-Bildschirm“ (iPhone) bzw. „App installieren“ (Android).
Sie bekommt ein eigenes grünes Symbol „Geld“.

Wie die einzelnen Funktionen bedient werden, steht in der Haupt-Anleitung unter „Geld-Bereich“.
