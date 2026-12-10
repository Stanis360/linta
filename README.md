# Werkstatt-App

Eine einfache App für eine Kfz-Werkstatt. Sie läuft auf **Handy, Tablet und PC**, und alle Daten werden **automatisch zwischen den Geräten synchronisiert**.

**Funktionen**
- **Kunden**: Name, Telefon (antippen ruft an), E-Mail, Adresse (öffnet Google Maps), Notizen
- **Fahrzeuge** pro Kunde: Kennzeichen, Marke/Modell, Baujahr, km-Stand, FIN, TÜV-Termin (Warnung 30 Tage vorher)
  und Werkstatt-Daten: HSN/TSN, Motorcode, Motoröl (Sorte und Menge), Reifengröße
- **Aufträge/Historie** pro Fahrzeug: Arbeiten, Status (Offen / In Arbeit / Fertig), verbaute Teile, Arbeitslohn und Gesamtsumme
- **Fotos** pro Fahrzeug und pro Auftrag, direkt mit der Handykamera. Die Fotos werden vor dem Hochladen automatisch verkleinert.
- **Termine** mit Kunde und Fahrzeug, zum Abhaken, als **Wochenansicht** (KW, vor/zurück blättern) oder Liste
- **Teile-Lager**: Bestand, Mindestbestand, Preise, Lagerort. Wird ein Teil in einen Auftrag eingetragen, bucht die App es automatisch aus dem Lager aus.
- **Startseite**: Termine von heute und morgen, offene Aufträge, Teile zum Nachbestellen, TÜV bald fällig
- **Suche** nach Name, Kennzeichen, Telefon, FIN oder Motorcode
- **Kunden per WhatsApp/SMS benachrichtigen**: „Auto ist fertig“, TÜV-Erinnerung, Terminerinnerung, mit fertigen Texten
- **Papierkorb** (30 Tage) und **Datensicherung** als ZIP-Datei inkl. Fotos
- **Termine im Handy-Kalender**: aufs iPhone automatisch per Kalender-Abo (pro Gerät ein- oder ausschaltbar)
- **Geld**: Einnahmen & Ausgaben, **Barausgaben mit Beleg-Foto**, **Kassenbuch**, **Rechnungen** an Kunden und von Lieferanten
  (offen / überfällig / bezahlt), **Abos & Verträge** mit automatischer Buchung und Kündigungs-Erinnerung, Monats-/Jahresübersicht,
  Umsatzsteuer grob überschlagen, Export als Excel-Tabelle (siehe [Geld-Bereich](#geld-bereich))

Ohne Einrichtung startet die App im **Demo-Modus**. Dann bleiben die Daten nur im Browser dieses einen Geräts, und es gibt keinen Sync.

---

## Einrichtung (einmalig, ca. 20 Minuten)

### 1. Datenbank anlegen (Supabase, kostenlos)

1. Auf **https://supabase.com** ein Konto erstellen.
2. **New project** wählen:
   - Name: z.B. `werkstatt`
   - Ein sicheres Datenbank-Passwort vergeben und notieren
   - **Region: `Central EU (Frankfurt)`**. Wegen der DSGVO sollen die Daten in der EU liegen.
3. Warten, bis das Projekt bereit ist (1–2 Minuten).
4. Links im Menü auf **SQL Editor** gehen, dann **New query**. Den kompletten Inhalt der Datei
   [`supabase/schema.sql`](supabase/schema.sql) hineinkopieren und auf **Run** klicken.
   Es sollte „Success“ erscheinen.

### 2. Login-Benutzer anlegen

1. Links auf **Authentication → Users → Add user → Create new user** gehen.
2. E-Mail und Passwort eingeben und **Auto Confirm User** anhaken.
3. Damit sich niemand sonst registrieren kann: **Authentication → Sign In / Providers**, dort
   **„Allow new users to sign up“ ausschalten**.

### 3. Zugangsdaten eintragen

1. In Supabase auf **Project Settings → API** (bzw. **Data API / API Keys**) gehen.
2. Die **Project URL** und den **anon public** Key kopieren.
3. In der Datei [`config.js`](config.js) eintragen:

```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://xxxxxxxx.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOi...",
  WERKSTATT_NAME: "Kfz-Werkstatt Müller",
};
```

> Der „anon“-Schlüssel darf öffentlich sein. Die Daten sind trotzdem geschützt:
> Ohne Login kommt niemand an Kunden, Fahrzeuge oder Fotos heran (Row Level Security).
> Den **service_role**-Schlüssel dagegen **niemals** eintragen!

### 4. Online stellen (Netlify, kostenlos)

**Einfachster Weg, per Drag & Drop:**
1. **https://app.netlify.com/drop** öffnen und ein kostenloses Konto anlegen.
2. Den kompletten Projektordner (mit `index.html`, `config.js` usw.) auf die Seite ziehen.
3. Du bekommst eine Adresse wie `https://werkstatt-xyz.netlify.app`. Das ist die App.
   Unter **Site configuration → Change site name** lässt sich die Adresse ändern.

**Alternativ** kannst du Netlify oder Vercel mit diesem GitHub-Repository verbinden. Dann ist jede Änderung automatisch online.
Ein Build-Schritt ist nicht nötig, die App besteht nur aus statischen Dateien.

### 5. Auf Handy und Tablet installieren

- **iPhone/iPad (Safari):** Adresse öffnen → Teilen-Symbol → **„Zum Home-Bildschirm“**
- **Android (Chrome):** Adresse öffnen → Menü ⋮ → **„App installieren“** bzw. „Zum Startbildschirm hinzufügen“
- **PC:** Adresse im Browser öffnen. In Chrome/Edge lässt sie sich über das Symbol in der Adressleiste auch als App installieren.

Danach auf jedem Gerät mit derselben E-Mail und demselben Passwort anmelden. Fertig: Änderungen erscheinen sofort auf allen Geräten.

### 6. Termine im iPhone-Kalender (optional, 5 Minuten)

Siehe unten: [Kalender-Abo einrichten](#kalender-abo-einrichten-für-automatisch-einmalig-ca-5-minuten).

---

## Kosten

| Dienst | Kostenlos bis | danach |
|---|---|---|
| Supabase | 500 MB Datenbank, 1 GB Fotos | Pro-Tarif ca. 25 $/Monat |
| Netlify | weit mehr, als eine Werkstatt braucht | – |

Ein Foto braucht nach dem Verkleinern ca. 200–400 KB. 1 GB reicht also für etwa 3.000 Fotos.
**Hinweis:** Im Gratis-Tarif pausiert Supabase ein Projekt nach 7 Tagen ohne Nutzung. Es lässt sich im Dashboard per Klick wieder starten, die Daten bleiben erhalten. Bei täglicher Nutzung passiert das nicht.

## Kunden per WhatsApp/SMS benachrichtigen

Die App öffnet WhatsApp oder die SMS-App mit einem **fertigen Text**. Den Text kann man vorher noch anpassen,
gesendet wird dann ganz normal vom Handy aus.

| Wo | Knopf | Text |
|---|---|---|
| Auftrag | Status auf **„Fertig“** stellen, dann kommt der Vorschlag automatisch | „… ist fertig und kann abgeholt werden. Der Betrag beläuft sich auf …“ |
| Termin (bearbeiten) | **„Kunden an Termin erinnern“** | „… wir möchten Sie an Ihren Termin erinnern: Donnerstag, 26. November um 09:00 Uhr …“ |
| Fahrzeug / Start → **TÜV-Erinnerungen** | **„Anschreiben“** | „… die Hauptuntersuchung (TÜV) ist im Dezember fällig. Sollen wir einen Termin vereinbaren?“ |
| Kunde | **„Nachricht“** | freier Text |

**TÜV-Erinnerungen:** Auf der Startseite unter „TÜV / HU bald fällig“ → **„Kunden erinnern“** stehen alle Fahrzeuge,
deren TÜV abgelaufen ist oder bis Ende nächsten Monats fällig wird. Die App merkt sich, wer schon angeschrieben wurde.

> ⚖️ **Zustimmung:** Erinnerungen an den TÜV gelten rechtlich als Werbung. Ohne Zustimmung des Kunden ist das per
> WhatsApp/SMS nicht erlaubt (§ 7 UWG). Deshalb gibt es beim Kunden das Häkchen
> **„Kunde ist einverstanden, per WhatsApp/SMS erinnert zu werden“**. Am einfachsten fragt man bei der Fahrzeugannahme:
> „Dürfen wir Sie erinnern, wenn der TÜV fällig ist?“ „Auto ist fertig“ und Terminerinnerungen sind keine Werbung,
> dafür braucht es kein Häkchen.

## Termine im Handy-Kalender

Unter **Mehr → Handy-Kalender** wird für **jedes Gerät einzeln** eingestellt, wie Termine in den Kalender kommen:

| Einstellung | Was passiert | Am besten für |
|---|---|---|
| **Nein** | nichts | Werkstatt-PC |
| **Fragen** | Nach dem Speichern fragt die App „In den Kalender eintragen?“ | Android |
| **Automatisch** | Alle Termine erscheinen von selbst im Kalender, auch Änderungen und Löschungen | **iPhone** ✅ |

Im Kalender-Eintrag stehen Kunde, Telefonnummer und Fahrzeug.

### Kalender-Abo einrichten (für „Automatisch“, einmalig, ca. 5 Minuten)

Damit das iPhone die Termine abonnieren kann, braucht Supabase eine kleine Zusatz-Funktion:

1. In Supabase links auf **Edge Functions** gehen, dann **„Deploy a new function“** → **„Via Editor“**.
2. Als Name **`kalender`** eintragen (genau so, klein geschrieben).
3. Den vorgegebenen Beispiel-Code komplett löschen und stattdessen den Inhalt der Datei
   [`supabase/functions/kalender/index.ts`](supabase/functions/kalender/index.ts) einfügen. Dann **„Deploy function“** klicken.
4. Bei der Funktion **`kalender`** die Einstellungen (**Details/Settings**) öffnen und **„Verify JWT“** bzw.
   **„Enforce JWT Verification“** **ausschalten** und speichern. Das ist nötig, weil sich die Kalender-App nicht anmelden kann.
   Geschützt sind die Termine trotzdem: Sie sind nur über einen langen, geheimen Link abrufbar.
5. In der App auf dem iPhone: **Mehr → Handy-Kalender → „Automatisch“**. Es sollte ein grünes
   **„✓ Kalender-Verbindung funktioniert“** erscheinen.
6. Auf **„Im iPhone-Kalender abonnieren“** tippen und mit **„Abonnieren“** und **„Hinzufügen“** bestätigen.
7. Damit neue Termine schnell erscheinen: iPhone-**Einstellungen → Kalender → Accounts → Datenabgleich**
   (je nach iOS-Version „Neue Daten laden“) auf **„Alle 15 Minuten“** stellen.

> **Gut zu wissen**
> - Der Kalender heißt im iPhone „Kfz-Werkstatt … – Termine“ und hat eine eigene Farbe. Er lässt sich in der
>   Kalender-App unter „Kalender“ ein- und ausblenden.
> - Das iPhone holt neue Termine alle paar Minuten ab, nicht sekundengenau. In der App selbst sind sie sofort da.
> - Termine bearbeitet man in der App. Im iPhone-Kalender sind sie nur zum Anschauen.
> - Am PC kann derselbe Link (Mehr → „Link kopieren“) in Outlook oder Google Kalender („Per URL hinzufügen“) eingetragen werden.
>   Google Kalender aktualisiert abonnierte Kalender allerdings nur alle paar Stunden.
> - Falls der Link in falsche Hände gerät: **„Neuen Link erstellen“**. Der alte Link funktioniert dann nicht mehr.

**Wichtig:** Wer `supabase/schema.sql` schon früher ausgeführt hat, muss es nach jedem Update der App **noch einmal ausführen**.
Das ist gefahrlos, vorhandene Daten bleiben erhalten.

### Einstellung „Fragen“

- **Android:** Google Kalender öffnet sich mit dem fertig ausgefüllten Termin, dann nur noch auf „Speichern“ tippen.
- **iPhone/iPad:** Es erscheint „Zum Kalender hinzufügen“.
- **PC:** Eine Kalenderdatei (.ics) wird heruntergeladen, Doppelklick öffnet sie in Outlook bzw. im Windows-Kalender.

Der Kalender-Eintrag ist hier eine Kopie. Wird der Termin in der App verschoben, bietet die App an, ihn neu
einzutragen. Den alten Eintrag im Handy-Kalender muss man dann von Hand löschen.

## Geld-Bereich

Unten im Menü auf **💶 Geld**. Oben lässt sich zwischen **Übersicht, Buchungen, Rechnungen, Abos und Kasse** wechseln.

| Was | Wie |
|---|---|
| **Kleine Barausgabe** (Kaffee, Schrauben …) | **„− Ausgabe“** → Betrag, „Wofür?“, Kassenzettel fotografieren → Speichern. Dauert 10 Sekunden. |
| **Bareinnahme** (z.B. Scheibenwischer verkauft) | **„＋ Einnahme“** |
| **Rechnung an einen Kunden** | Im **Auftrag** auf **„🧾 Rechnung erstellen“**: Kunde, Betrag und Rechnungsnummer (2026-001, 2026-002 …) sind schon eingetragen. Oder unter **Rechnungen → ＋**. |
| **Rechnung von einem Lieferanten** | **Rechnungen → „Von Lieferanten“ → ＋**, Rechnung abfotografieren, „Zahlbar bis“ eintragen |
| **Rechnung ist bezahlt** | In der Liste auf **✓** tippen und wählen, wie bezahlt wurde (bar, Karte, Überweisung …). Die Zahlung wird automatisch gebucht; bar bezahlte Rechnungen landen in der Kasse. |
| **Abos & Verträge** (Handy, Strom, Software, Versicherung …) | **Abos → ＋**: Betrag, wie oft, nächste Abbuchung. Die App trägt jede Zahlung am Fälligkeitstag **automatisch als Ausgabe** ein. Mit „Kündigen spätestens bis“ kommt 30 Tage vorher ein Hinweis. |
| **Kasse** | Zeigt das Kassenbuch mit laufendem Kassenstand. Zu Beginn einmal **„Kasse zählen“** (= Anfangsbestand). Später regelmäßig zählen: Weicht der Betrag ab, bucht die App auf Wunsch eine Kassendifferenz. |

**Übersicht:** Einnahmen, Ausgaben und Gewinn pro Monat oder Jahr, was Kunden noch schulden, was du noch zahlen musst,
Abo-Kosten pro Monat und Ausgaben nach Kategorie. „Privatentnahme“, „Privateinlage“ und „Anfangsbestand“ zählen zur Kasse,
aber nicht zum Gewinn. Überfällige Kundenrechnungen und anstehende Kündigungsfristen erscheinen auch auf der Startseite.

**Für den Steuerberater:** **Buchungen → „… als Excel-Tabelle (CSV)“** lädt den gewählten Monat bzw. das Jahr mit Brutto, Netto,
MwSt., Kategorie und Zahlungsart herunter. Die Belege sind in der **Datensicherung** (mit Fotos) enthalten.

> ⚖️ Die Umsatzsteuer-Anzeige ist nur ein grober Überschlag aus den eingetragenen Beträgen. Die App ersetzt keine
> Buchhaltungssoftware und kein GoBD-konformes Kassenbuch. Rechnungen werden hier nur **erfasst**, nicht als PDF erstellt.

**Als eigene App:** Den Geld-Bereich gibt es zusätzlich als eigenständige App unter `…/geld/`, mit eigenem Symbol
und auf Wunsch eigener Datenbank. Einrichtung siehe [`geld/README.md`](geld/README.md).

**Wichtig nach dem Update:** `supabase/schema.sql` noch einmal im Supabase SQL Editor ausführen (legt die Tabellen
`abos`, `rechnungen` und `buchungen` an). Vorhandene Daten bleiben erhalten.

## Datensicherung & Papierkorb

**Papierkorb:** Alles, was gelöscht wird (Kunden, Fahrzeuge, Aufträge, Termine, Teile, Fotos), landet zuerst im
Papierkorb, und zwar **inklusive aller zugehörigen Daten**. Ein gelöschter Kunde kommt also mit seinen Fahrzeugen, Aufträgen und Fotos zurück.
Wiederherstellen geht unter **Mehr → Papierkorb**. Nach **30 Tagen** wird ein Eintrag endgültig entfernt.

**Datensicherung:** Unter **Mehr → Datensicherung** lädt ein Klick alles als ZIP-Datei herunter:
- `daten.json`: alle Daten zum Wiederherstellen
- `tabellen/*.csv`: alle Daten zusätzlich als Tabellen, die sich in Excel öffnen lassen
- `fotos/`: alle Fotos (wenn „mit Fotos“ gewählt)

👉 **Einmal im Monat sichern** und die Datei auf einen USB-Stick oder in eine Cloud (Google Drive, OneDrive …) kopieren.
Ist die letzte Sicherung auf dem Gerät länger als 30 Tage her, erinnert die Startseite daran.

**Wiederherstellen:** **Mehr → Sicherung einspielen** und die ZIP-Datei auswählen. Das funktioniert auch mit einem
neuen Supabase-Konto, falls das alte einmal verloren gehen sollte.

Zusätzlich macht Supabase im Pro-Tarif automatisch tägliche Backups.

## Aufbau (für Entwickler)

```
index.html            Grundgerüst
config.js             Zugangsdaten (Supabase-URL + anon key)
css/style.css         Design (inkl. Dark Mode)
js/app.js             Ansichten, Formulare, Fotos, Routing
js/db.js              Datenzugriff: Supabase oder Demo (localStorage)
js/papierkorb.js      Papierkorb (30 Tage, inkl. abhängiger Daten)
js/sicherung.js       Datensicherung als ZIP (JSON + CSV + Fotos) und Einspielen
js/kalender.js        Termine in den Handy-Kalender (ics-Datei / Google Kalender / Abo)
js/nachrichten.js     WhatsApp/SMS mit Textvorlagen
js/ui.js              Gemeinsame Bausteine (Formulare, Meldungen, Formatierung) für beide Apps
js/geld.js            Geld: Buchungen, Kasse, Rechnungen, Abos (inkl. automatischer Abo-Buchung)
geld/                 Eigenständige Geld-App (index.html, app.js, config.js, schema.sql, Icons)
supabase/functions/kalender/index.ts   Edge Function: Termine als abonnierbarer Kalender
sw.js                 Service Worker (App-Dateien zwischenspeichern)
supabase/schema.sql   Tabellen, Zugriffsschutz, Realtime, Foto-Speicher
vendor/supabase.js    Supabase-Bibliothek v2.45.4 (MIT-Lizenz)
vendor/jszip.min.js   JSZip v3.10.1 (MIT-Lizenz)
```

Lokal testen: `python3 -m http.server 8080` im Projektordner, dann http://localhost:8080 öffnen.
