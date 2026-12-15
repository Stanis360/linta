# Zuhause – Smarthome-App

Eine einfache Smarthome-Oberfläche für **Handy, Tablet und PC**. Sie steuert Geräte über
[Home Assistant](https://www.home-assistant.io/) (kostenlos, Open Source) und hat eine eigene Seite
für den **Philips-Fernseher mit Ambilight**.

**Funktionen**
- **Zuhause-Übersicht**: wer ist daheim, Wetter, alle Geräte nach Räumen sortiert
- **Hinweise**: offene Fenster, Lichter an (mit „Alle aus“), Geräte die Strom ziehen (z. B. Waschmaschine läuft),
  Fernseher läuft obwohl niemand zuhause ist
- **Kacheln** zum Antippen: Lichter, Steckdosen, Rollläden, Heizung, Szenen, Skripte, Sensoren
  (Temperatur, Luftfeuchte, Strom, Fenster, Bewegung, Wasser, Rauch). Über **⋯** Helligkeit und Farbe einstellen.
- **Fernseher**: an/aus, Lautstärke, Quelle, komplette Fernbedienung (Pfeile, OK, Zurück, Home, Programm, Stumm …)
- **Ambilight**: an/aus, Modus, Helligkeit, Farbe und ein **Blink-Signal** (Grundlage für „Es klingelt“ oder „Waschmaschine fertig“)
- **Demo-Modus** mit simuliertem Zuhause, damit sich alles ohne Hardware ausprobieren lässt

---

## Ausprobieren (ohne alles)

`index.html` im Browser öffnen, per Doppelklick reicht. Die App startet im **Demo-Modus**.

## Mit Home Assistant verbinden

### 1. Home Assistant installieren (falls noch nicht vorhanden)

Kostenlos auf einem alten Laptop/PC, einem Raspberry Pi oder einem gebrauchten Mini-PC/Thin-Client.
Anleitung: https://www.home-assistant.io/installation/

### 2. Philips-Fernseher einbinden

1. In Home Assistant: **Einstellungen → Geräte & Dienste → Integration hinzufügen → „Philips TV“**.
2. Die IP-Adresse des Fernsehers eingeben. Der Fernseher zeigt eine PIN an, die eintippen.
3. Am Fernseher **„Mit Wi-Fi (WoWLAN) einschalten“** aktivieren
   (Einstellungen → Drahtlos und Netzwerke → Kabelgebunden oder WLAN). Sonst lässt er sich nur aus-, aber nicht einschalten.

Home Assistant legt dann einen Mediaplayer, ein Ambilight-Licht und eine Fernbedienung an. Die App findet sie automatisch.

### 3. App in Home Assistant ablegen (empfohlen)

Den ganzen Ordner `smarthome` nach **`/config/www/smarthome/`** kopieren,
z. B. mit dem Add-on „File editor“ oder „Samba share“. Danach Home Assistant einmal neu starten,
falls es den `www`-Ordner vorher noch nicht gab.

Die App ist dann erreichbar unter:

```
http://homeassistant.local:8123/local/smarthome/index.html
```

Vorteil: Die Adresse von Home Assistant ist schon eingetragen, und der Browser blockiert nichts.
Auf dem Handy über **„Zum Home-Bildschirm hinzufügen“** wie eine App ablegen.

> Liegt die App woanders (z. B. auf GitHub Pages über `https://`), darf der Browser keine
> Verbindung zu einem Home Assistant über `http://` aufbauen. Dann geht es nur, wenn Home Assistant
> selbst über `https://` erreichbar ist.

### 4. Zugangstoken erstellen

1. In Home Assistant links unten auf deinen **Namen** (Profil) → Reiter **Sicherheit**.
2. Ganz unten **Langlebige Zugangstoken → Token erstellen**, Name z. B. „Smarthome-App“.
3. Den Token kopieren. Er wird nur einmal angezeigt.
4. In der App unter **Einstellungen → Home Assistant** Adresse und Token eintragen → **Speichern und verbinden**.

Der Token wird nur im Browser des jeweiligen Geräts gespeichert, nicht in den Dateien.

**Räume:** Die App übernimmt die **Bereiche** aus Home Assistant
(Einstellungen → Bereiche). Geräte ohne Bereich stehen unter „Weitere Geräte“.

---

## Aufbau (zum Weiterentwickeln)

Reines HTML, CSS und JavaScript, ohne Build-Schritt und ohne Abhängigkeiten.

| Datei | Inhalt |
|---|---|
| `js/quelle.js` | Gemeinsame Grundlage für Datenquellen (Zustände, Räume, Geräte) |
| `js/ha.js` | Verbindung zu Home Assistant über WebSocket (Anmelden, Laden, Live-Updates, Dienste aufrufen) |
| `js/demo.js` | Simuliertes Zuhause im gleichen Format wie Home Assistant |
| `js/typen.js` | **Gerätetypen**: Icon, Text, Antippen, Detailansicht. Neue Gerätearten kommen hierhin. |
| `js/app.js` | Seiten (Zuhause, Fernseher, Einstellungen), Hinweise, Bedienung |

Alle Geräte haben das Format von Home Assistant (`entity_id`, `state`, `attributes`), Befehle laufen
über `quelle.dienst(domain, service, daten)`. Deshalb funktioniert alles gleich, egal ob Demo oder echt.

## Ideen für die nächsten Schritte

- Automationen: „Waschmaschine fertig“ → Ambilight blinkt + Push aufs Handy
- Türklingel → TV pausiert + Ambilight rot
- Kino-Modus: Netflix startet → Deckenlicht aus, Rollladen runter
- Stromverbrauch-Seite mit Verlauf (Stromzähler-Lesekopf)
- Eigene Sensoren mit ESP32 + ESPHome
- Szenen direkt in der App anlegen
