// =====================================================================
//  Demo-Zuhause: simuliert Geräte im Format von Home Assistant.
//  So lässt sich die App ganz ohne Hardware ausprobieren und weiterentwickeln.
//  Die Zustände bleiben im Browser gespeichert (localStorage).
// =====================================================================
(function () {
  const SH = (window.SH = window.SH || {});
  const SPEICHER = "sh-demo-v1";

  const SENDER = ["Das Erste", "ZDF", "RTL", "ProSieben", "arte", "3sat"];
  const AMBILIGHT_MODI = [
    "Folgt Video: Standard", "Folgt Video: Natürlich", "Folgt Video: Sport",
    "Folgt Audio: Energie", "Lounge-Licht: Warmweiß", "Eigene Farbe",
  ];

  const RAEUME = [
    { id: "wohnzimmer", name: "Wohnzimmer" },
    { id: "kueche", name: "Küche" },
    { id: "schlafzimmer", name: "Schlafzimmer" },
    { id: "bad", name: "Bad" },
  ];

  const GERAETE = {
    tv: { name: "Philips TV", hersteller: "Philips", modell: "55PUS8507 (Demo)" },
    waschmaschine: { name: "Waschmaschine", hersteller: "Shelly", modell: "Plug S (Demo)" },
  };

  // [entity_id, Zustand, Attribute, Raum, Gerät]
  const START = [
    ["person.ich", "home", { friendly_name: "Ich" }],
    ["person.sam", "not_home", { friendly_name: "Sam" }],
    ["weather.zuhause", "partlycloudy", { friendly_name: "Wetter", temperature: 6, humidity: 81, temperature_unit: "°C" }],

    ["media_player.philips_tv", "off", {
      friendly_name: "Philips TV", volume_level: 0.2, is_volume_muted: false,
      source: "Watch TV", source_list: ["Watch TV", "HDMI 1", "HDMI 2", "Netflix", "YouTube", "ARD Mediathek"],
    }, "wohnzimmer", "tv"],
    ["light.philips_tv_ambilight", "off", {
      friendly_name: "Ambilight", brightness: 200, rgb_color: [255, 120, 40], color_mode: "rgb",
      supported_color_modes: ["rgb"], effect: "Folgt Video: Standard", effect_list: AMBILIGHT_MODI,
    }, "wohnzimmer", "tv"],
    ["remote.philips_tv", "off", { friendly_name: "Philips TV Fernbedienung" }, "wohnzimmer", "tv"],
    ["light.deckenlicht_wohnzimmer", "on", {
      friendly_name: "Deckenlicht", brightness: 180, color_mode: "brightness", supported_color_modes: ["brightness"],
    }, "wohnzimmer"],
    ["switch.stehlampe", "off", { friendly_name: "Stehlampe", icon: "mdi:floor-lamp" }, "wohnzimmer"],
    ["sensor.temperatur_wohnzimmer", "21.4", { friendly_name: "Temperatur", device_class: "temperature", unit_of_measurement: "°C" }, "wohnzimmer"],
    ["sensor.luftfeuchte_wohnzimmer", "48", { friendly_name: "Luftfeuchte", device_class: "humidity", unit_of_measurement: "%" }, "wohnzimmer"],
    ["cover.rollladen_wohnzimmer", "open", { friendly_name: "Rollladen", current_position: 100, device_class: "shutter" }, "wohnzimmer"],

    ["switch.waschmaschine", "off", { friendly_name: "Waschmaschine", icon: "mdi:washing-machine" }, "kueche", "waschmaschine"],
    ["sensor.waschmaschine_leistung", "0.4", { friendly_name: "Waschmaschine Leistung", device_class: "power", unit_of_measurement: "W" }, "kueche", "waschmaschine"],
    ["light.kueche", "off", { friendly_name: "Küchenlicht", brightness: 255, color_mode: "brightness", supported_color_modes: ["brightness"] }, "kueche"],
    ["binary_sensor.kuechenfenster", "off", { friendly_name: "Küchenfenster", device_class: "window" }, "kueche"],

    ["light.nachttisch", "off", {
      friendly_name: "Nachttischlampe", brightness: 120, rgb_color: [255, 170, 90], color_mode: "rgb", supported_color_modes: ["rgb"],
    }, "schlafzimmer"],
    ["sensor.temperatur_schlafzimmer", "18.9", { friendly_name: "Temperatur", device_class: "temperature", unit_of_measurement: "°C" }, "schlafzimmer"],
    ["binary_sensor.schlafzimmerfenster", "on", { friendly_name: "Schlafzimmerfenster", device_class: "window" }, "schlafzimmer"],
    ["climate.heizung_schlafzimmer", "heat", {
      friendly_name: "Heizung", current_temperature: 18.9, temperature: 19, min_temp: 5, max_temp: 28, target_temp_step: 0.5, hvac_modes: ["off", "heat"],
    }, "schlafzimmer"],

    ["sensor.luftfeuchte_bad", "67", { friendly_name: "Luftfeuchte", device_class: "humidity", unit_of_measurement: "%" }, "bad"],
    ["binary_sensor.bewegung_bad", "off", { friendly_name: "Bewegung", device_class: "motion" }, "bad"],
  ];

  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const runde = (x, st = 1) => Math.round(x * 10 ** st) / 10 ** st;

  class Demo extends SH.Quelle {
    async start() {
      this.raeume = RAEUME;
      for (const [id, g] of Object.entries(GERAETE)) this.geraete.set(id, g);

      let gespeichert = {};
      try { gespeichert = JSON.parse(localStorage.getItem(SPEICHER) || "{}"); } catch {}

      for (const [id, state, attributes, raum = null, geraet = null] of START) {
        const alt = gespeichert[id];
        this.zustaende.set(id, {
          entity_id: id,
          state: alt ? alt.state : state,
          attributes: alt ? { ...attributes, ...alt.attributes } : { ...attributes },
          last_changed: new Date().toISOString(),
        });
        this.meta.set(id, { raum, geraet, versteckt: false });
      }
      this.waschStart = this.get("switch.waschmaschine").state === "on" ? Date.now() : null;

      await pause(150); // fühlt sich an wie eine echte Verbindung
      this.setzeStatus("verbunden");
      this.melden("alles");
      this.takt = setInterval(() => this.simulieren(), 3000);
    }

    stop() { clearInterval(this.takt); }

    setze(id, state, attribute = {}) {
      const alt = this.get(id);
      if (!alt) return;
      const neu = {
        ...alt,
        state: state ?? alt.state,
        attributes: { ...alt.attributes, ...attribute },
      };
      if (neu.state !== alt.state) neu.last_changed = new Date().toISOString();
      this.zustaende.set(id, neu);
      this.melden("zustand", id);
    }

    speichern() {
      const daten = {};
      for (const [id, z] of this.zustaende) daten[id] = { state: z.state, attributes: z.attributes };
      try { localStorage.setItem(SPEICHER, JSON.stringify(daten)); } catch {}
    }

    // Kleine Simulation, damit sich etwas bewegt
    simulieren() {
      for (const id of ["sensor.temperatur_wohnzimmer", "sensor.temperatur_schlafzimmer"]) {
        const t = Number(this.get(id).state);
        this.setze(id, String(runde(t + (Math.random() - 0.5) * 0.2)));
      }
      if (Math.random() < 0.15) {
        const b = this.get("binary_sensor.bewegung_bad");
        this.setze(b.entity_id, b.state === "on" ? "off" : "on");
      }
      // Waschmaschine: Aufheizen → Waschen → Schleudern → fertig (verkürzt auf 2 Minuten)
      let watt = 0.4;
      if (this.waschStart) {
        const s = (Date.now() - this.waschStart) / 1000;
        if (s < 30) watt = 1950 + Math.random() * 150;
        else if (s < 90) watt = 180 + Math.random() * 160;
        else if (s < 120) watt = 450 + Math.random() * 120;
        else watt = 1.2;
      }
      this.setze("sensor.waschmaschine_leistung", String(runde(watt)));
    }

    // Dienste wie in Home Assistant
    async dienst(domain, service, daten = {}) {
      await pause(80);
      const ids = [].concat(daten.entity_id || []);
      for (const id of ids) {
        const e = this.get(id);
        if (!e) throw new Error("Unbekanntes Gerät: " + id);
        const an = e.state !== "off";
        switch (domain + "." + service) {
          case "light.turn_on": {
            const a = {};
            if (daten.brightness != null) a.brightness = daten.brightness;
            if (daten.brightness_pct != null) a.brightness = Math.round(daten.brightness_pct * 2.55);
            if (daten.rgb_color) a.rgb_color = daten.rgb_color;
            if (daten.effect) a.effect = daten.effect;
            else if (daten.rgb_color && e.attributes.effect_list) a.effect = "Eigene Farbe";
            this.setze(id, "on", a);
            break;
          }
          case "light.turn_off":
          case "switch.turn_off":
            this.setze(id, "off");
            break;
          case "light.toggle":
          case "switch.toggle":
            this.setze(id, an ? "off" : "on");
            break;
          case "switch.turn_on":
            this.setze(id, "on");
            break;
          case "media_player.turn_on":
            this.tvAn(id, true);
            break;
          case "media_player.turn_off":
            this.tvAn(id, false);
            break;
          case "media_player.toggle":
            this.tvAn(id, !an);
            break;
          case "media_player.volume_set":
            this.setze(id, null, { volume_level: daten.volume_level, is_volume_muted: false });
            break;
          case "media_player.volume_mute":
            this.setze(id, null, { is_volume_muted: daten.is_volume_muted });
            break;
          case "media_player.select_source":
            this.setze(id, null, { source: daten.source, media_title: daten.source === "Watch TV" ? SENDER[0] : daten.source });
            break;
          case "remote.send_command":
            this.fernbedienung(id, [].concat(daten.command || []));
            break;
          case "cover.open_cover":
            this.setze(id, "open", { current_position: 100 });
            break;
          case "cover.close_cover":
            this.setze(id, "closed", { current_position: 0 });
            break;
          case "cover.stop_cover":
            break;
          case "cover.set_cover_position":
            this.setze(id, daten.position > 0 ? "open" : "closed", { current_position: daten.position });
            break;
          case "climate.set_temperature":
            this.setze(id, null, { temperature: daten.temperature });
            break;
          case "climate.set_hvac_mode":
            this.setze(id, daten.hvac_mode);
            break;
          default:
            throw new Error("Die Demo kennt " + domain + "." + service + " noch nicht.");
        }
        if (id === "switch.waschmaschine") this.waschStart = this.get(id).state === "on" ? Date.now() : null;
      }
      this.speichern();
    }

    tvAn(id, an) {
      const sender = this.get(id).attributes.media_title || SENDER[0];
      this.setze(id, an ? "on" : "off", { media_title: an ? sender : undefined });
      this.setze(this.geschwister(id, "remote")?.entity_id, an ? "on" : "off");
    }

    fernbedienung(remoteId, befehle) {
      const tv = this.geschwister(remoteId, "media_player");
      if (!tv) return;
      for (const b of befehle) {
        const a = tv.attributes;
        const an = this.get(tv.entity_id).state === "on";
        if (b === "Standby") this.tvAn(tv.entity_id, !an);
        else if (!an) continue;
        else if (b === "VolumeUp") this.setze(tv.entity_id, null, { volume_level: runde(Math.min(1, a.volume_level + 0.02), 2), is_volume_muted: false });
        else if (b === "VolumeDown") this.setze(tv.entity_id, null, { volume_level: runde(Math.max(0, a.volume_level - 0.02), 2) });
        else if (b === "Mute") this.setze(tv.entity_id, null, { is_volume_muted: !a.is_volume_muted });
        else if (b === "ChannelStepUp" || b === "ChannelStepDown") {
          const i = Math.max(0, SENDER.indexOf(this.get(tv.entity_id).attributes.media_title));
          const n = (i + (b === "ChannelStepUp" ? 1 : SENDER.length - 1)) % SENDER.length;
          this.setze(tv.entity_id, null, { source: "Watch TV", media_title: SENDER[n] });
        } else if (b === "AmbilightOnOff") {
          const amb = this.geschwister(remoteId, "light");
          if (amb) this.setze(amb.entity_id, amb.state === "on" ? "off" : "on");
        }
        // Andere Tasten (Pfeile, OK, Home …) haben in der Demo keine sichtbare Wirkung.
      }
    }
  }

  SH.Demo = Demo;
})();
