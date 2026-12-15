// =====================================================================
//  Smarthome-App: Oberfläche, Seiten und Bedienung
//
//  Seiten:  #/start         Übersicht mit Räumen und Hinweisen
//           #/tv[/<id>]     Fernbedienung + Ambilight für den Fernseher
//           #/einstellungen Demo oder Home Assistant verbinden
// =====================================================================
(function () {
  const SH = window.SH;
  const T = SH.typen;
  const { h, zahl, domain, name, nichtDa, prozent, rgbHex, daten } = T;

  // ---------- Einstellungen ----------
  const E_SCHLUESSEL = "sh-einstellungen";
  function ladeEinstellungen() {
    let e = {};
    try { e = JSON.parse(localStorage.getItem(E_SCHLUESSEL) || "{}"); } catch {}
    // Liegt die App im www-Ordner von Home Assistant (/local/…), ist die Adresse klar.
    const vorschlag = location.pathname.startsWith("/local/") ? location.origin : "";
    return { quelle: "demo", url: vorschlag, token: "", tv: "", ...e };
  }
  function speichereEinstellungen() {
    try { localStorage.setItem(E_SCHLUESSEL, JSON.stringify(E)); } catch {}
  }
  let E = ladeEinstellungen();

  // ---------- Zustand der App ----------
  let quelle = null;
  let fehlerText = null;
  let laedt = true;
  let blattId = null; // Gerät, dessen Detail-Blatt offen ist

  const $ = (sel) => document.querySelector(sel);
  const inhalt = $("#inhalt");
  const blatt = $("#blatt");

  async function starten() {
    quelle?.stop();
    laedt = true;
    fehlerText = null;
    quelle = E.quelle === "ha" ? new SH.HomeAssistant(E.url, E.token) : new SH.Demo();
    const diese = quelle;
    quelle.aufAenderung(() => { if (diese === quelle) neuZeichnen(); });
    zeichnen();
    try {
      await quelle.start();
    } catch (err) {
      if (diese !== quelle) return;
      fehlerText = err.message;
    }
    if (diese !== quelle) return;
    laedt = false;
    zeichnen();
  }

  // ---------- Zeichnen ----------
  // Während jemand einen Regler oder eine Auswahl bedient, warten wir mit dem
  // Neuzeichnen, sonst springt der Regler unter dem Finger zurück.
  let geplant = false;
  let wartet = false;
  function neuZeichnen() {
    // Die Einstellungen nicht neu zeichnen, sonst gehen halb ausgefüllte Felder verloren.
    if (location.hash.startsWith("#/einstellungen")) { zeichneBanner(); return; }
    const ae = document.activeElement;
    if (ae && ae.matches("input, select") && (inhalt.contains(ae) || blatt.contains(ae))) {
      wartet = true;
      return;
    }
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(() => { geplant = false; zeichnen(); });
  }
  document.addEventListener("focusout", () => {
    if (wartet) { wartet = false; setTimeout(neuZeichnen, 0); }
  });

  function zeichnen() {
    const [seite, param] = (location.hash.replace(/^#\/?/, "") || "start").split("/");
    document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("aktiv", a.dataset.tab === seite));
    zeichneBanner();

    let html;
    if (seite === "einstellungen") html = seiteEinstellungen();
    else if (laedt) html = `<p class="leer">Verbinde …</p>`;
    else if (fehlerText) html = seiteFehler();
    else if (seite === "tv") html = seiteTv(param ? decodeURIComponent(param) : "");
    else html = seiteStart();

    // Fokus und Scrollposition bleiben beim Neuzeichnen erhalten
    const y = window.scrollY;
    inhalt.innerHTML = html;
    window.scrollTo(0, y);
    $("#titel").textContent = { tv: "Fernseher", einstellungen: "Einstellungen" }[seite] || "Zuhause";

    if (blattId && blatt.open) zeichneBlatt();
  }

  function zeichneBanner() {
    const b = $("#banner");
    if (E.quelle === "demo") {
      b.className = "banner demo";
      b.innerHTML = `Demo-Modus – simuliertes Zuhause. <a href="#/einstellungen">Home Assistant verbinden</a>`;
      b.hidden = false;
    } else if (!laedt && !fehlerText && quelle?.status === "getrennt") {
      b.className = "banner fehler";
      b.textContent = "Verbindung zu Home Assistant getrennt – verbinde neu …";
      b.hidden = false;
    } else {
      b.hidden = true;
    }
  }

  function seiteFehler() {
    return `
      <div class="karte">
        <h3 style="margin-top:0">Keine Verbindung</h3>
        <p>${h(fehlerText)}</p>
        <div class="knopfreihe">
          <button class="btn primaer" data-aktion="neu-verbinden">Erneut versuchen</button>
          <a class="btn" href="#/einstellungen">Einstellungen</a>
        </div>
      </div>`;
  }

  // ---------- Startseite ----------
  function seiteStart() {
    const alle = quelle.alle();
    const teile = [];

    // Wer ist zuhause, wie ist das Wetter?
    const personen = alle.filter((e) => domain(e) === "person");
    const wetter = alle.find((e) => domain(e) === "weather");
    if (personen.length || wetter) {
      const chips = personen.map((p) => {
        const da = p.state === "home";
        const ort = da ? "zuhause" : p.state === "not_home" ? "unterwegs" : p.state;
        return `<span class="person ${da ? "da" : ""}">${da ? "🏠" : "🚶"} ${h(name(p))} · ${h(ort)}</span>`;
      }).join("");
      let w = "";
      if (wetter) {
        const [icon, text] = T.WETTER[wetter.state] || ["🌡️", wetter.state];
        const temp = wetter.attributes.temperature;
        w = `<div class="wetter"><span class="w-icon">${icon}</span>
          <div><b>${temp != null ? zahl(temp) + " °C" : ""}</b><span class="leise">${h(text)}</span></div></div>`;
      }
      teile.push(`<div class="karte zuhause"><div class="personen">${chips}</div>${w}</div>`);
    }

    // Hinweise
    const hinweise = hinweiseBerechnen(alle, personen);
    if (hinweise.length) {
      teile.push(`<h2>Hinweise</h2><div class="karte hinweise">${hinweise.map((x) => `
        <div class="hinweis ${x.warnung ? "warnung" : ""}">
          <span class="h-icon">${x.icon}</span><span class="h-text">${x.text}</span>${x.knopf || ""}
        </div>`).join("")}</div>`);
    }

    // Räume mit Kacheln
    const kacheln = alle.filter((e) => T.zeigen(e, quelle.meta.get(e.entity_id)));
    const nachRaum = new Map();
    for (const e of kacheln) {
      const raum = quelle.meta.get(e.entity_id)?.raum || "";
      if (!nachRaum.has(raum)) nachRaum.set(raum, []);
      nachRaum.get(raum).push(e);
    }
    const reihenfolge = [...quelle.raeume, { id: "", name: quelle.raeume.length ? "Weitere Geräte" : "Geräte" }];
    for (const raum of reihenfolge) {
      const liste = nachRaum.get(raum.id);
      if (!liste?.length) continue;
      liste.sort(sortierung);
      teile.push(`<h2>${h(raum.name)}</h2><div class="kacheln">${liste.map(kachel).join("")}</div>`);
    }

    if (!kacheln.length) {
      teile.push(`<p class="leer">Noch keine Geräte gefunden.<br>In Home Assistant eingerichtete Lichter, Steckdosen, Sensoren und Fernseher erscheinen hier automatisch.</p>`);
    }
    return teile.join("");
  }

  // Wichtiges zuerst: Schaltbares vor Sensoren
  const RANG = { media_player: 0, light: 1, switch: 2, cover: 3, climate: 4, scene: 5, script: 6, binary_sensor: 7, sensor: 8 };
  function sortierung(a, b) {
    return (RANG[domain(a)] ?? 9) - (RANG[domain(b)] ?? 9) || name(a).localeCompare(name(b), "de");
  }

  function kachel(e) {
    const t = T.typ(e);
    const weg = nichtDa(e);
    const aktiv = !weg && t.aktiv?.(e);
    const warnung = !weg && t.warnung?.(e);
    const farbe = aktiv && t.farbe?.(e);
    const tippbar = !weg && t.tippen;
    const mehr = !weg && t.detail && t.tippen?.(e)?.detail !== true;
    return `
      <div class="kachel ${aktiv ? "an" : ""} ${warnung ? "warnung" : ""} ${weg ? "weg" : ""}" ${farbe ? `style="--farbe:${farbe}"` : ""}>
        <button class="k-haupt" data-tippen="${h(e.entity_id)}" ${tippbar ? "" : "disabled"}>
          <span class="k-icon">${t.icon(e)}</span>
          <span class="k-name">${h(name(e))}</span>
          <span class="k-zustand">${weg ? "Nicht erreichbar" : h(t.text(e))}</span>
        </button>
        ${mehr ? `<button class="k-mehr" data-detail="${h(e.entity_id)}" aria-label="Einstellungen für ${h(name(e))}">⋯</button>` : ""}
      </div>`;
  }

  function hinweiseBerechnen(alle, personen) {
    const liste = [];
    const offen = alle.filter((e) => domain(e) === "binary_sensor" && e.state === "on" &&
      ["window", "door", "garage_door", "opening"].includes(e.attributes.device_class));
    for (const f of offen) liste.push({ icon: "🪟", text: `${h(name(f))} ist offen`, warnung: true });

    for (const s of alle.filter((e) => domain(e) === "binary_sensor" && e.state === "on" && ["moisture", "smoke"].includes(e.attributes.device_class))) {
      liste.push({ icon: "🚨", text: `${h(name(s))}: ${s.attributes.device_class === "smoke" ? "Rauch erkannt!" : "Wasser erkannt!"}`, warnung: true });
    }

    const niemandDa = personen.length > 0 && personen.every((p) => p.state !== "home");
    const tvAn = alle.filter((e) => domain(e) === "media_player" && T.TYPEN.media_player.aktiv(e));
    if (niemandDa) for (const tv of tvAn) {
      liste.push({ icon: "📺", text: `${h(name(tv))} läuft, aber niemand ist zuhause`, warnung: true,
        knopf: `<button class="btn klein" data-dienst="media_player.turn_off" data-id="${h(tv.entity_id)}">Aus</button>` });
    }

    const lichter = alle.filter((e) => domain(e) === "light" && e.state === "on" && !quelle.meta.get(e.entity_id)?.versteckt);
    if (lichter.length) {
      liste.push({
        icon: "💡",
        text: lichter.length === 1 ? `${h(name(lichter[0]))} ist an` : `${lichter.length} Lichter sind an`,
        warnung: niemandDa,
        knopf: `<button class="btn klein" data-dienst="light.turn_off" data-daten="${daten({ entity_id: lichter.map((l) => l.entity_id) })}">Alle aus</button>`,
      });
    }

    for (const s of alle.filter((e) => domain(e) === "sensor" && e.attributes.device_class === "power" && Number(e.state) > 5)) {
      const geraet = quelle.meta.get(s.entity_id)?.geraet;
      const geraetName = (geraet && quelle.geraete.get(geraet)?.name) || name(s).replace(/\s*(Leistung|Power)$/i, "");
      liste.push({ icon: "⚡", text: `${h(geraetName)} läuft gerade (${zahl(s.state, 0)} W)` });
    }
    return liste;
  }

  // ---------- Fernseher ----------
  function fernseherListe() {
    const tvs = quelle.alle().filter((e) => domain(e) === "media_player" && !quelle.meta.get(e.entity_id)?.versteckt);
    const istPhilips = (e) => /philips/i.test(quelle.hersteller(e.entity_id) + " " + e.entity_id);
    return tvs.sort((a, b) => istPhilips(b) - istPhilips(a) || name(a).localeCompare(name(b), "de"));
  }

  function seiteTv(gewaehlt) {
    const tvs = fernseherListe();
    const tv = quelle.get(gewaehlt) || quelle.get(E.tv) || tvs[0];
    if (!tv) {
      return `<div class="karte"><h3 style="margin-top:0">Kein Fernseher gefunden</h3>
        <p>Richte in Home Assistant die Integration <b>„Philips TV“</b> ein:
        Einstellungen → Geräte &amp; Dienste → Integration hinzufügen → „Philips TV“.
        Der Fernseher zeigt dabei eine PIN an, die du eingibst.</p></div>`;
    }
    const id = tv.entity_id;
    const amb = quelle.geschwister(id, "light");
    const rem = quelle.geschwister(id, "remote");
    const an = T.TYPEN.media_player.aktiv(tv);
    const a = tv.attributes;
    const lautstaerke = Math.round((a.volume_level ?? 0) * 100);
    const ambiFarbe = amb?.state === "on" && amb.attributes.rgb_color ? `rgb(${amb.attributes.rgb_color})` : "transparent";

    const taste = (befehl, text, klasse = "", titel = "") => rem
      ? `<button class="btn ${klasse}" title="${h(titel || befehl)}" data-dienst="remote.send_command" data-id="${h(rem.entity_id)}" data-daten="${daten({ command: befehl })}" ${an ? "" : "disabled"}>${text}</button>`
      : "";

    const auswahlTv = tvs.length > 1 ? `
      <label class="feld"><span>Gerät</span>
        <select data-aktion="tv-waehlen">${tvs.map((t) => `<option value="${h(t.entity_id)}" ${t.entity_id === id ? "selected" : ""}>${h(name(t))}</option>`).join("")}</select>
      </label>` : "";

    const quellen = a.source_list?.length ? `
      <label class="feld"><span>Quelle</span>
        <select data-dienst="media_player.select_source" data-id="${h(id)}" data-feld="source" ${an ? "" : "disabled"}>
          ${a.source_list.map((s) => `<option ${s === a.source ? "selected" : ""}>${h(s)}</option>`).join("")}
        </select>
      </label>` : "";

    let html = `
      ${auswahlTv}
      <div class="karte">
        <div class="tv-kopf">
          <div class="tv-bild ${an ? "an" : ""}" style="--ambi:${ambiFarbe}">${an ? "▶" : ""}</div>
          <div class="tv-info">
            <b>${h(name(tv))}</b>
            <span class="leise">${nichtDa(tv) ? "Nicht erreichbar" : an ? h(a.media_title || a.source || "An") : "Aus"}</span>
          </div>
          <button class="power ${an ? "an" : ""}" aria-label="${an ? "Ausschalten" : "Einschalten"}"
            data-dienst="media_player.${an ? "turn_off" : "turn_on"}" data-id="${h(id)}">⏻</button>
        </div>
        ${!an ? `<p class="leise" style="margin:12px 0 0">Einschalten übers Netzwerk klappt nur, wenn am Fernseher
          <b>„Mit Wi-Fi (WoWLAN) einschalten“</b> aktiviert ist (Einstellungen → Drahtlos und Netzwerke).</p>` : ""}
        ${a.volume_level != null ? `
        <div class="regler">
          <label><span>Lautstärke</span><b>${a.is_volume_muted ? "stumm" : lautstaerke}</b></label>
          <input type="range" min="0" max="100" value="${lautstaerke}" data-dienst="media_player.volume_set" data-id="${h(id)}"
            data-feld="volume_level" data-faktor="0.01" ${an ? "" : "disabled"}>
        </div>` : ""}
        ${quellen}
      </div>`;

    if (rem) {
      html += `
        <h2>Fernbedienung</h2>
        <div class="karte">
          <div class="fernbedienung">
            <span></span>${taste("CursorUp", "▲")}<span></span>
            ${taste("CursorLeft", "◀")}${taste("Confirm", "OK", "ok")}${taste("CursorRight", "▶")}
            <span></span>${taste("CursorDown", "▼")}<span></span>
          </div>
          <div class="fb-reihe">
            ${taste("Back", "↩ Zurück")}${taste("Home", "⌂ Home")}${taste("PlayPause", "⏯")}
          </div>
          <div class="fb-reihe">
            <div class="fb-spalte">${taste("VolumeUp", "🔊 +")}${taste("VolumeDown", "🔉 −")}</div>
            ${taste("Mute", "🔇", "", "Stumm")}
            <div class="fb-spalte">${taste("ChannelStepUp", "P +")}${taste("ChannelStepDown", "P −")}</div>
          </div>
          <div class="fb-reihe">
            ${taste("Source", "Quelle")}${taste("Options", "Optionen")}${taste("Info", "Info")}
          </div>
        </div>`;
    } else if (an) {
      html += `<h2>Lautstärke</h2><div class="karte knopfreihe">
        <button class="btn" data-dienst="media_player.volume_down" data-id="${h(id)}">🔉 −</button>
        <button class="btn" data-dienst="media_player.volume_mute" data-id="${h(id)}" data-daten="${daten({ is_volume_muted: !a.is_volume_muted })}">🔇</button>
        <button class="btn" data-dienst="media_player.volume_up" data-id="${h(id)}">🔊 +</button>
      </div>`;
    }

    if (amb) html += abschnittAmbilight(amb);
    return html;
  }

  function abschnittAmbilight(amb) {
    const id = h(amb.entity_id);
    const an = amb.state === "on";
    const a = amb.attributes;
    const weg = nichtDa(amb);
    const modi = a.effect_list?.length ? `
      <label class="feld"><span>Modus</span>
        <select data-dienst="light.turn_on" data-id="${id}" data-feld="effect">
          ${a.effect ? "" : `<option value="" selected disabled>– wählen –</option>`}
          ${a.effect_list.map((m) => `<option ${m === a.effect ? "selected" : ""}>${h(m)}</option>`).join("")}
        </select>
      </label>` : "";
    return `
      <h2>Ambilight</h2>
      <div class="karte">
        ${weg ? `<p class="leise">Ambilight ist gerade nicht erreichbar. Bei vielen Modellen geht es nur, wenn der Fernseher an ist.</p>` : `
        <button class="btn breit ${an ? "an" : ""}" data-dienst="light.toggle" data-id="${id}">
          ${an ? "Ambilight an – zum Ausschalten tippen" : "Ambilight aus – zum Einschalten tippen"}</button>
        ${modi}
        ${T.helligkeitRegler(amb)}
        ${T.farbwahl(amb)}
        <h2 style="margin-top:18px">Signal</h2>
        <p class="leise">Ambilight blinkt 3× in einer Farbe und kehrt danach zum vorherigen Zustand zurück.
          Später z. B. für „Es klingelt“ oder „Waschmaschine fertig“.</p>
        <div class="knopfreihe">
          <button class="btn" data-aktion="ambi-signal" data-id="${id}" data-daten="${daten({ rgb: [255, 0, 0] })}">🔴 Rot blinken</button>
          <button class="btn" data-aktion="ambi-signal" data-id="${id}" data-daten="${daten({ rgb: [255, 200, 0] })}">🟡 Gelb blinken</button>
        </div>`}
      </div>`;
  }

  let signalLaeuft = false;
  async function ambilightSignal(id, rgb) {
    if (signalLaeuft) return;
    signalLaeuft = true;
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const vorher = quelle.get(id);
    const a = vorher.attributes;
    try {
      for (let i = 0; i < 3; i++) {
        await quelle.dienst("light", "turn_on", { entity_id: id, rgb_color: rgb, brightness: 255 });
        await pause(700);
        await quelle.dienst("light", "turn_off", { entity_id: id });
        await pause(400);
      }
      if (vorher.state === "on") {
        const zurueck = { entity_id: id, brightness: a.brightness ?? 255 };
        if (a.effect && a.effect_list?.includes(a.effect) && !/eigene|manual/i.test(a.effect)) zurueck.effect = a.effect;
        else if (a.rgb_color) zurueck.rgb_color = a.rgb_color;
        await quelle.dienst("light", "turn_on", zurueck);
      }
    } catch (err) {
      toast("Fehler: " + err.message, true);
    } finally {
      signalLaeuft = false;
    }
  }

  // ---------- Einstellungen ----------
  function seiteEinstellungen() {
    const httpsWarnung = location.protocol === "https:" && /^http:/i.test(E.url);
    const tvs = quelle && !laedt && !fehlerText ? fernseherListe() : [];
    return `
      <form class="karte" data-aktion="speichern" autocomplete="off">
        <div class="auswahl" role="radiogroup">
          <label><input type="radio" name="quelle" value="demo" ${E.quelle === "demo" ? "checked" : ""}> Demo</label>
          <label><input type="radio" name="quelle" value="ha" ${E.quelle === "ha" ? "checked" : ""}> Home Assistant</label>
        </div>
        <div data-nur="ha" ${E.quelle === "ha" ? "" : "hidden"}>
          <label class="feld"><span>Adresse von Home Assistant</span>
            <input name="url" type="url" inputmode="url" placeholder="http://homeassistant.local:8123" value="${h(E.url)}">
          </label>
          ${httpsWarnung ? `<p class="leise" style="color:var(--rot)">Diese Seite läuft über https, die Adresse über http. Das blockiert der Browser. Lege die App in den www-Ordner von Home Assistant (siehe unten).</p>` : ""}
          <label class="feld"><span>Langlebiger Zugangstoken</span>
            <input name="token" type="password" placeholder="eyJhbGciOi…" value="${h(E.token)}">
          </label>
          <p class="leise">Der Token bleibt nur in diesem Browser gespeichert.</p>
        </div>
        <button class="btn primaer breit" type="submit">Speichern und verbinden</button>
      </form>

      ${tvs.length > 1 ? `
      <h2>Fernseher</h2>
      <div class="karte">
        <label class="feld" style="margin:0"><span>Standard-Fernseher für den TV-Tab</span>
          <select data-aktion="tv-waehlen">${tvs.map((t) => `<option value="${h(t.entity_id)}" ${t.entity_id === (E.tv || tvs[0].entity_id) ? "selected" : ""}>${h(name(t))}</option>`).join("")}</select>
        </label>
      </div>` : ""}

      <h2>So verbindest du Home Assistant</h2>
      <div class="karte">
        <ol class="anleitung">
          <li>In Home Assistant links unten auf deinen <b>Namen</b> (Profil) tippen → Reiter <b>Sicherheit</b>.</li>
          <li>Ganz unten bei <b>Langlebige Zugangstoken</b> auf <b>Token erstellen</b>, Name z. B. „Smarthome-App“.</li>
          <li>Token kopieren und oben einfügen. Er wird nur einmal angezeigt.</li>
          <li>Adresse eintragen, z. B. <code>http://homeassistant.local:8123</code> oder <code>http://192.168.178.20:8123</code>.</li>
        </ol>
        <p class="leise"><b>Tipp:</b> Am besten den Ordner <code>smarthome</code> nach <code>/config/www/</code> in Home Assistant kopieren
          und die App unter <code>http://homeassistant.local:8123/local/smarthome/index.html</code> öffnen.
          Dann ist die Adresse schon eingetragen und der Browser blockiert nichts.</p>
      </div>

      ${E.quelle === "demo" ? `
      <h2>Demo</h2>
      <div class="karte">
        <button class="btn gefahr breit" data-aktion="demo-zuruecksetzen">Demo-Zuhause zurücksetzen</button>
      </div>` : ""}`;
  }

  // ---------- Detail-Blatt ----------
  function blattOeffnen(id) {
    blattId = id;
    zeichneBlatt();
    if (!blatt.open) blatt.showModal();
  }
  function zeichneBlatt() {
    const e = quelle.get(blattId);
    if (!e) { blatt.close(); return; }
    const t = T.typ(e);
    blatt.innerHTML = `
      <div class="blatt-kopf"><span style="font-size:24px">${t.icon(e)}</span><h3>${h(name(e))}</h3>
        <button class="zu" data-aktion="blatt-zu" aria-label="Schließen">×</button></div>
      <div class="blatt-inhalt">${nichtDa(e) ? `<p class="leise">Gerät ist nicht erreichbar.</p>` : t.detail(e, quelle)}</div>`;
  }
  blatt.addEventListener("close", () => { blattId = null; });
  blatt.addEventListener("click", (ev) => { if (ev.target === blatt) blatt.close(); });

  // ---------- Meldungen ----------
  let toastTimer;
  function toast(text, fehler = false) {
    const t = $("#toast");
    t.textContent = text;
    t.className = "toast" + (fehler ? " fehler" : "");
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, fehler ? 5000 : 2500);
  }

  // ---------- Bedienung ----------
  function dienstAusfuehren(el, wert) {
    const [dom, srv] = el.dataset.dienst.split(".");
    const d = el.dataset.daten ? JSON.parse(el.dataset.daten) : {};
    if (el.dataset.id) d.entity_id = el.dataset.id;
    if (el.dataset.feld) d[el.dataset.feld] = wert;
    return quelle.dienst(dom, srv, d).catch((err) => toast("Fehler: " + err.message, true));
  }

  function wertVon(el) {
    if (el.type === "range" || el.type === "number") {
      return Number(el.value) * (el.dataset.faktor ? Number(el.dataset.faktor) : 1);
    }
    if (el.type === "color") {
      const hex = el.value.replace("#", "");
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    }
    return el.value;
  }

  document.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-tippen], [data-detail], [data-dienst], [data-aktion]");
    if (!el || el.disabled || el.tagName === "SELECT" || el.tagName === "INPUT" || el.tagName === "FORM") return;

    if (el.dataset.tippen) {
      const e = quelle.get(el.dataset.tippen);
      const ziel = e && T.typ(e).tippen?.(e);
      if (!ziel) return;
      if (ziel.link) location.hash = ziel.link;
      else if (ziel.detail) blattOeffnen(e.entity_id);
      else if (ziel.dienst) {
        const [dom, srv, d] = ziel.dienst;
        quelle.dienst(dom, srv, d).then(() => ziel.meldung && toast(ziel.meldung), (err) => toast("Fehler: " + err.message, true));
      }
      return;
    }
    if (el.dataset.detail) return blattOeffnen(el.dataset.detail);
    if (el.dataset.dienst) return dienstAusfuehren(el);

    switch (el.dataset.aktion) {
      case "blatt-zu": blatt.close(); break;
      case "neu-verbinden": starten(); break;
      case "ambi-signal": ambilightSignal(el.dataset.id, JSON.parse(el.dataset.daten).rgb); break;
      case "demo-zuruecksetzen":
        // Zweimal tippen zum Bestätigen (ohne confirm(), das nicht überall erlaubt ist)
        if (el.dataset.sicher !== "ja") {
          el.dataset.sicher = "ja";
          el.textContent = "Wirklich zurücksetzen? Nochmal tippen";
          setTimeout(() => { el.dataset.sicher = ""; el.textContent = "Demo-Zuhause zurücksetzen"; }, 4000);
          break;
        }
        try { localStorage.removeItem("sh-demo-v1"); } catch {}
        starten().then(() => toast("Demo zurückgesetzt"));
        break;
    }
  });

  document.addEventListener("change", (ev) => {
    const el = ev.target;
    if (el.name === "quelle") {
      document.querySelectorAll("[data-nur]").forEach((x) => { x.hidden = x.dataset.nur !== el.value; });
      return;
    }
    if (el.dataset.aktion === "tv-waehlen") {
      E.tv = el.value;
      speichereEinstellungen();
      el.blur();
      if (location.hash.startsWith("#/tv")) location.hash = "#/tv/" + encodeURIComponent(el.value);
      else toast("Gespeichert");
      return;
    }
    if (el.dataset.dienst) {
      dienstAusfuehren(el, wertVon(el));
      el.blur();
    }
  });

  document.addEventListener("submit", (ev) => {
    const form = ev.target;
    if (form.dataset.aktion !== "speichern") return;
    ev.preventDefault();
    const f = new FormData(form);
    E.quelle = f.get("quelle");
    if (E.quelle === "ha") {
      E.url = String(f.get("url") || "").trim().replace(/\/+$/, "");
      E.token = String(f.get("token") || "").trim();
      if (!E.url || !E.token) { toast("Bitte Adresse und Token eintragen", true); return; }
    }
    speichereEinstellungen();
    document.activeElement?.blur();
    starten().then(() => {
      if (fehlerText) toast(fehlerText, true);
      else {
        toast(E.quelle === "ha" ? `Verbunden – ${quelle.zustaende.size} Entitäten gefunden` : "Demo-Modus aktiv");
        location.hash = "#/start";
      }
    });
  });

  window.addEventListener("hashchange", () => { window.scrollTo(0, 0); zeichnen(); });

  // App-Dateien zwischenspeichern, damit sie schnell startet (nicht bei file://)
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  starten();
})();
