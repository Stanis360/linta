// =====================================================================
//  Gerätetypen: wie jede Art von Gerät als Kachel aussieht und was beim
//  Antippen passiert. Neue Gerätearten kommen einfach hier dazu.
//
//  Jeder Typ kann haben:
//    zeigen(e)   → soll das Gerät als Kachel erscheinen?
//    icon(e)     → Emoji
//    text(e)     → Zustand als kurzer Text
//    aktiv(e)    → Kachel hervorheben (z. B. Licht an)
//    warnung(e)  → Kachel rot umranden (z. B. Fenster offen)
//    tippen(e)   → { dienst: [domain, service, daten] } | { link } | { detail: true }
//    detail(e, quelle) → HTML für das Detail-Blatt
// =====================================================================
(function () {
  const SH = (window.SH = window.SH || {});

  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const zahl = (v, stellen = 1) => Number(v).toLocaleString("de-DE", { maximumFractionDigits: stellen });
  const domain = (e) => e.entity_id.split(".")[0];
  const name = (e) => e.attributes.friendly_name || e.entity_id;
  const nichtDa = (e) => e.state === "unavailable" || e.state === "unknown";
  const prozent = (helligkeit) => Math.max(1, Math.round(((helligkeit ?? 255) / 255) * 100));
  const rgbHex = (rgb) => "#" + (rgb || [255, 255, 255]).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  const daten = (obj) => h(JSON.stringify(obj));

  // Ein paar Material-Design-Icons aus Home Assistant als Emoji
  const MDI = {
    "washing-machine": "🧺", "tumble-dryer": "🌀", dishwasher: "🍽️", coffee: "☕", "coffee-maker": "☕",
    "floor-lamp": "🛋️", lamp: "🛋️", "desk-lamp": "🛋️", lightbulb: "💡", television: "📺", fan: "🌀",
    "power-socket-de": "🔌", "power-socket-eu": "🔌", "power-plug": "🔌", christmas: "🎄", "string-lights": "✨",
    printer: "🖨️", "router-wireless": "📶", speaker: "🔊", heater: "♨️",
  };
  const NAMEN = [
    [/wasch/i, "🧺"], [/trockn/i, "🌀"], [/spül/i, "🍽️"], [/kaffee/i, "☕"], [/lampe|leuchte/i, "🛋️"],
    [/tv|fernseh/i, "📺"], [/drucker/i, "🖨️"], [/ventilator|lüfter/i, "🌀"], [/weihnacht|lichterkette/i, "🎄"],
  ];
  function eigenesIcon(e) {
    const mdi = String(e.attributes.icon || "").replace(/^mdi:/, "");
    if (MDI[mdi]) return MDI[mdi];
    for (const [muster, icon] of NAMEN) if (muster.test(name(e))) return icon;
    return null;
  }

  const SENSOREN = {
    temperature: { icon: "🌡️", stellen: 1 },
    humidity: { icon: "💧", stellen: 0 },
    power: { icon: "⚡", stellen: 0 },
    illuminance: { icon: "🔆", stellen: 0 },
    carbon_dioxide: { icon: "🫁", stellen: 0 },
    pm25: { icon: "🌫️", stellen: 0 },
  };

  const BINAER = {
    window: { icon: "🪟", an: "Offen", aus: "Geschlossen", warnung: true },
    door: { icon: "🚪", an: "Offen", aus: "Geschlossen", warnung: true },
    garage_door: { icon: "🚗", an: "Offen", aus: "Geschlossen", warnung: true },
    opening: { icon: "🚪", an: "Offen", aus: "Geschlossen", warnung: true },
    motion: { icon: "🏃", an: "Bewegung", aus: "Ruhig" },
    occupancy: { icon: "🧍", an: "Belegt", aus: "Frei" },
    presence: { icon: "🧍", an: "Anwesend", aus: "Niemand" },
    moisture: { icon: "💦", an: "Nass!", aus: "Trocken", warnung: true },
    smoke: { icon: "🔥", an: "Rauch!", aus: "OK", warnung: true },
  };

  const HVAC = { off: "Aus", heat: "Heizen", cool: "Kühlen", auto: "Automatik", heat_cool: "Automatik", dry: "Entfeuchten", fan_only: "Lüften" };

  function helligkeitRegler(e) {
    return `
      <div class="regler">
        <label><span>Helligkeit</span><b>${e.state === "on" ? prozent(e.attributes.brightness) + " %" : "aus"}</b></label>
        <input type="range" min="1" max="100" value="${prozent(e.attributes.brightness)}"
          data-dienst="light.turn_on" data-id="${h(e.entity_id)}" data-feld="brightness_pct">
      </div>`;
  }

  const FARBEN = [
    ["Warmweiß", [255, 180, 107]], ["Rot", [255, 0, 0]], ["Orange", [255, 110, 0]], ["Gelb", [255, 220, 0]],
    ["Grün", [0, 220, 60]], ["Türkis", [0, 210, 200]], ["Blau", [0, 60, 255]], ["Lila", [160, 0, 255]], ["Pink", [255, 0, 140]],
  ];
  function farbwahl(e) {
    const knoepfe = FARBEN.map(([n, rgb]) =>
      `<button class="farbe" title="${n}" aria-label="${n}" style="background:rgb(${rgb})"
        data-dienst="light.turn_on" data-id="${h(e.entity_id)}" data-daten="${daten({ rgb_color: rgb })}"></button>`
    ).join("");
    return `
      <div class="regler"><label><span>Farbe</span></label>
        <div class="farben">${knoepfe}
          <input class="farbe-eigen" type="color" value="${rgbHex(e.attributes.rgb_color)}" title="Eigene Farbe"
            data-dienst="light.turn_on" data-id="${h(e.entity_id)}" data-feld="rgb_color">
        </div>
      </div>`;
  }
  const kannFarbe = (e) => (e.attributes.supported_color_modes || []).some((m) => ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(m));
  const kannDimmen = (e) => (e.attributes.supported_color_modes || []).some((m) => m !== "onoff");

  function schalter(e, dom) {
    const an = e.state === "on";
    return `<button class="btn breit ${an ? "an" : ""}" data-dienst="${dom}.toggle" data-id="${h(e.entity_id)}">
      ${an ? "An – zum Ausschalten tippen" : "Aus – zum Einschalten tippen"}</button>`;
  }

  const TYPEN = {
    light: {
      icon: () => "💡",
      text: (e) => (e.state === "on" ? (kannDimmen(e) ? prozent(e.attributes.brightness) + " %" : "An") : "Aus"),
      aktiv: (e) => e.state === "on",
      farbe: (e) => (e.state === "on" && e.attributes.rgb_color ? `rgb(${e.attributes.rgb_color})` : null),
      tippen: (e) => ({ dienst: ["light", "toggle", { entity_id: e.entity_id }] }),
      detail: (e) => schalter(e, "light") + (kannDimmen(e) ? helligkeitRegler(e) : "") + (kannFarbe(e) ? farbwahl(e) : ""),
    },
    switch: {
      icon: (e) => eigenesIcon(e) || "🔌",
      text: (e) => (e.state === "on" ? "An" : "Aus"),
      aktiv: (e) => e.state === "on",
      tippen: (e) => ({ dienst: ["switch", "toggle", { entity_id: e.entity_id }] }),
    },
    media_player: {
      icon: () => "📺",
      text: (e) => {
        if (e.state === "off" || e.state === "standby") return "Aus";
        if (e.state === "paused") return "Pausiert";
        return e.attributes.media_title || e.attributes.source || "An";
      },
      aktiv: (e) => !["off", "standby", "unavailable", "unknown"].includes(e.state),
      tippen: (e) => ({ link: "#/tv/" + encodeURIComponent(e.entity_id) }),
    },
    sensor: {
      zeigen: (e) => Boolean(SENSOREN[e.attributes.device_class]),
      icon: (e) => SENSOREN[e.attributes.device_class]?.icon || "📈",
      text: (e) => {
        const st = SENSOREN[e.attributes.device_class]?.stellen ?? 1;
        const wert = isNaN(Number(e.state)) ? e.state : zahl(e.state, st);
        return wert + (e.attributes.unit_of_measurement ? " " + e.attributes.unit_of_measurement : "");
      },
      aktiv: (e) => e.attributes.device_class === "power" && Number(e.state) > 5,
    },
    binary_sensor: {
      zeigen: (e) => Boolean(BINAER[e.attributes.device_class]),
      icon: (e) => BINAER[e.attributes.device_class]?.icon || "⚪",
      text: (e) => {
        const b = BINAER[e.attributes.device_class];
        return e.state === "on" ? b?.an || "An" : b?.aus || "Aus";
      },
      warnung: (e) => e.state === "on" && Boolean(BINAER[e.attributes.device_class]?.warnung),
      aktiv: (e) => e.state === "on" && !BINAER[e.attributes.device_class]?.warnung,
    },
    cover: {
      icon: () => "🪟",
      text: (e) => {
        const p = e.attributes.current_position;
        if (e.state === "opening") return "Öffnet …";
        if (e.state === "closing") return "Schließt …";
        if (e.state === "closed") return "Geschlossen";
        return p != null && p < 100 ? p + " % offen" : "Offen";
      },
      tippen: () => ({ detail: true }),
      detail: (e) => {
        const id = h(e.entity_id);
        const p = e.attributes.current_position;
        return `
          <div class="knopfreihe">
            <button class="btn" data-dienst="cover.open_cover" data-id="${id}">▲ Auf</button>
            <button class="btn" data-dienst="cover.stop_cover" data-id="${id}">■ Stopp</button>
            <button class="btn" data-dienst="cover.close_cover" data-id="${id}">▼ Zu</button>
          </div>
          ${p != null ? `
          <div class="regler">
            <label><span>Position</span><b>${p} % offen</b></label>
            <input type="range" min="0" max="100" step="5" value="${p}" data-dienst="cover.set_cover_position" data-id="${id}" data-feld="position">
          </div>` : ""}`;
      },
    },
    climate: {
      icon: () => "♨️",
      text: (e) => {
        if (e.state === "off") return "Aus";
        const ist = e.attributes.current_temperature;
        const soll = e.attributes.temperature;
        return (ist != null ? zahl(ist) + " °C" : "") + (soll != null ? " → " + zahl(soll) + " °C" : "");
      },
      aktiv: (e) => e.state !== "off" && e.attributes.hvac_action !== "idle",
      tippen: () => ({ detail: true }),
      detail: (e) => {
        const id = h(e.entity_id);
        const a = e.attributes;
        const schritt = a.target_temp_step || 0.5;
        const soll = Number(a.temperature ?? 20);
        const modi = (a.hvac_modes || []).map((m) =>
          `<button class="btn klein ${e.state === m ? "primaer" : ""}" data-dienst="climate.set_hvac_mode" data-id="${id}" data-daten="${daten({ hvac_mode: m })}">${HVAC[m] || m}</button>`
        ).join("");
        return `
          <p class="leise">Aktuell: <b>${a.current_temperature != null ? zahl(a.current_temperature) + " °C" : "–"}</b></p>
          <div class="knopfreihe" style="align-items:center">
            <button class="btn" data-dienst="climate.set_temperature" data-id="${id}" data-daten="${daten({ temperature: Math.max(a.min_temp ?? 5, soll - schritt) })}">−</button>
            <b style="font-size:28px;text-align:center;flex:1.4">${zahl(soll)} °C</b>
            <button class="btn" data-dienst="climate.set_temperature" data-id="${id}" data-daten="${daten({ temperature: Math.min(a.max_temp ?? 30, soll + schritt) })}">+</button>
          </div>
          <div class="knopfreihe" style="margin-top:14px">${modi}</div>`;
      },
    },
    scene: {
      icon: () => "🎬",
      text: () => "Szene",
      tippen: (e) => ({ dienst: ["scene", "turn_on", { entity_id: e.entity_id }], meldung: name(e) + " aktiviert" }),
    },
    script: {
      icon: () => "▶️",
      text: (e) => (e.state === "on" ? "Läuft …" : "Skript"),
      aktiv: (e) => e.state === "on",
      tippen: (e) => ({ dienst: ["script", "turn_on", { entity_id: e.entity_id }], meldung: name(e) + " gestartet" }),
    },
  };

  const WETTER = {
    sunny: ["☀️", "Sonnig"], "clear-night": ["🌙", "Klar"], cloudy: ["☁️", "Bewölkt"], partlycloudy: ["⛅", "Teils bewölkt"],
    rainy: ["🌧️", "Regen"], pouring: ["🌧️", "Starkregen"], snowy: ["❄️", "Schnee"], "snowy-rainy": ["🌨️", "Schneeregen"],
    fog: ["🌫️", "Nebel"], hail: ["🌨️", "Hagel"], lightning: ["🌩️", "Gewitter"], "lightning-rainy": ["⛈️", "Gewitter"],
    windy: ["💨", "Windig"], "windy-variant": ["💨", "Windig"], exceptional: ["⚠️", "Unwetter"],
  };

  SH.typen = {
    TYPEN, WETTER, h, zahl, domain, name, nichtDa, prozent, rgbHex, daten, helligkeitRegler, farbwahl,
    typ: (e) => TYPEN[domain(e)],
    zeigen(e, meta) {
      const t = TYPEN[domain(e)];
      if (!t || meta?.versteckt) return false;
      return t.zeigen ? t.zeigen(e) : true;
    },
  };
})();
