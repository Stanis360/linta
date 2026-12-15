// =====================================================================
//  Verbindung zu Home Assistant über dessen WebSocket-Schnittstelle.
//  Doku: https://developers.home-assistant.io/docs/api/websocket
//
//  Ablauf: verbinden → mit Token anmelden → Geräte, Räume und Zustände laden
//  → Zustandsänderungen abonnieren. Bei Verbindungsabbruch wird automatisch
//  neu verbunden.
// =====================================================================
(function () {
  const SH = (window.SH = window.SH || {});

  class HomeAssistant extends SH.Quelle {
    constructor(url, token) {
      super();
      this.url = String(url || "").trim().replace(/\/+$/, "");
      this.token = String(token || "").trim();
      this.naechsteId = 1;
      this.warten = new Map();
      this.versuche = 0;
      this.beendet = false;
    }

    start() {
      if (!this.url) return Promise.reject(new Error("Keine Adresse von Home Assistant eingetragen."));
      if (!this.token) return Promise.reject(new Error("Kein Zugangstoken eingetragen."));
      if (location.protocol === "https:" && this.url.startsWith("http:")) {
        return Promise.reject(new Error(
          "Diese Seite läuft über https, Home Assistant über http. Das blockiert der Browser. " +
          "Lege die App in den www-Ordner von Home Assistant (siehe Anleitung)."
        ));
      }
      return this.verbinden();
    }

    verbinden() {
      return new Promise((ok, fehler) => {
        let ws;
        try {
          ws = new WebSocket(this.url.replace(/^http/i, "ws") + "/api/websocket");
        } catch {
          fehler(new Error("Die Adresse ist ungültig: " + this.url));
          return;
        }
        this.ws = ws;
        let angemeldet = false;
        const timer = setTimeout(() => {
          ws.close();
          fehler(new Error("Home Assistant antwortet nicht. Stimmt die Adresse?"));
        }, 10000);

        ws.onmessage = (ev) => {
          const m = JSON.parse(ev.data);
          if (m.type === "auth_required") {
            ws.send(JSON.stringify({ type: "auth", access_token: this.token }));
          } else if (m.type === "auth_invalid") {
            clearTimeout(timer);
            this.beendet = true;
            ws.close();
            fehler(new Error("Home Assistant hat den Zugangstoken abgelehnt."));
          } else if (m.type === "auth_ok") {
            clearTimeout(timer);
            angemeldet = true;
            this.versuche = 0;
            this.laden().then(ok, fehler);
          } else {
            this.nachricht(m);
          }
        };

        ws.onclose = () => {
          clearTimeout(timer);
          for (const w of this.warten.values()) w.fehler(new Error("Verbindung getrennt"));
          this.warten.clear();
          if (!angemeldet) {
            fehler(new Error("Keine Verbindung zu " + this.url + ". Läuft Home Assistant und stimmt die Adresse?"));
            return;
          }
          this.setzeStatus("getrennt");
          this.neuVerbinden();
        };
      });
    }

    neuVerbinden() {
      if (this.beendet) return;
      const pause = Math.min(30, 2 ** this.versuche++) * 1000;
      setTimeout(() => {
        if (this.beendet) return;
        this.verbinden().catch(() => this.neuVerbinden());
      }, pause);
    }

    async laden() {
      // Die Registries liefern Räume und Gerätezuordnung. Schlägt eine fehl
      // (z. B. fehlende Rechte), zeigen wir die Geräte eben ohne Räume.
      const leer = () => [];
      const [zustaende, raeume, geraete, entitaeten] = await Promise.all([
        this.senden({ type: "get_states" }),
        this.senden({ type: "config/area_registry/list" }).catch(leer),
        this.senden({ type: "config/device_registry/list" }).catch(leer),
        this.senden({ type: "config/entity_registry/list" }).catch(leer),
      ]);

      this.raeume = raeume
        .map((r) => ({ id: r.area_id, name: r.name }))
        .sort((a, b) => a.name.localeCompare(b.name, "de"));

      this.geraete.clear();
      const geraetRaum = new Map();
      for (const g of geraete) {
        this.geraete.set(g.id, { name: g.name_by_user || g.name, hersteller: g.manufacturer || "", modell: g.model || "" });
        geraetRaum.set(g.id, g.area_id);
      }

      this.meta.clear();
      for (const e of entitaeten) {
        this.meta.set(e.entity_id, {
          raum: e.area_id || geraetRaum.get(e.device_id) || null,
          geraet: e.device_id || null,
          versteckt: Boolean(e.hidden_by || e.disabled_by || e.entity_category),
        });
      }

      this.zustaende.clear();
      for (const z of zustaende) this.zustaende.set(z.entity_id, z);

      await this.senden({ type: "subscribe_events", event_type: "state_changed" });
      this.setzeStatus("verbunden");
      this.melden("alles");
    }

    nachricht(m) {
      if (m.type === "result") {
        const w = this.warten.get(m.id);
        if (!w) return;
        this.warten.delete(m.id);
        if (m.success) w.ok(m.result);
        else w.fehler(new Error(m.error?.message || "Unbekannter Fehler"));
      } else if (m.type === "event" && m.event?.event_type === "state_changed") {
        const { entity_id, new_state } = m.event.data;
        if (new_state) this.zustaende.set(entity_id, new_state);
        else this.zustaende.delete(entity_id);
        this.melden("zustand", entity_id);
      }
    }

    senden(nachricht) {
      return new Promise((ok, fehler) => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
          fehler(new Error("Keine Verbindung zu Home Assistant"));
          return;
        }
        const id = this.naechsteId++;
        const timer = setTimeout(() => {
          this.warten.delete(id);
          fehler(new Error("Zeitüberschreitung"));
        }, 15000);
        this.warten.set(id, {
          ok: (r) => { clearTimeout(timer); ok(r); },
          fehler: (f) => { clearTimeout(timer); fehler(f); },
        });
        this.ws.send(JSON.stringify({ ...nachricht, id }));
      });
    }

    // Einen Dienst ausführen, z. B. dienst("light", "turn_on", { entity_id: "light.kueche", brightness_pct: 50 })
    dienst(domain, service, daten = {}) {
      return this.senden({ type: "call_service", domain, service, service_data: daten });
    }

    stop() {
      this.beendet = true;
      this.ws?.close();
    }
  }

  SH.HomeAssistant = HomeAssistant;
})();
