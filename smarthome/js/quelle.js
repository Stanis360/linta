// =====================================================================
//  Gemeinsame Grundlage für alle Datenquellen (Demo und Home Assistant).
//
//  Jede Quelle hält die Geräte im gleichen Format wie Home Assistant:
//    { entity_id: "light.kueche", state: "on", attributes: { ... } }
//  Dadurch funktioniert die Oberfläche mit beiden Quellen gleich.
// =====================================================================
(function () {
  const SH = (window.SH = window.SH || {});

  class Quelle {
    constructor() {
      this.zustaende = new Map(); // entity_id → Zustand
      this.meta = new Map();      // entity_id → { raum, geraet, versteckt }
      this.geraete = new Map();   // device_id → { name, hersteller, modell }
      this.raeume = [];           // [{ id, name }]
      this.status = "getrennt";   // "verbunden" | "getrennt"
      this.hoerer = new Set();
    }

    // Die Oberfläche meldet sich hier an, um über Änderungen informiert zu werden.
    aufAenderung(fn) {
      this.hoerer.add(fn);
      return () => this.hoerer.delete(fn);
    }
    melden(art, id) {
      this.hoerer.forEach((fn) => fn(art, id));
    }
    setzeStatus(status) {
      this.status = status;
      this.melden("status");
    }

    get(id) { return this.zustaende.get(id); }
    alle() { return [...this.zustaende.values()]; }

    // Findet eine Entität desselben Geräts, z. B. das Ambilight zum Fernseher.
    geschwister(id, domain) {
      const geraet = this.meta.get(id)?.geraet;
      if (!geraet) return null;
      return this.alle().find(
        (e) => e.entity_id.startsWith(domain + ".") && this.meta.get(e.entity_id)?.geraet === geraet
      ) || null;
    }

    hersteller(id) {
      const geraet = this.meta.get(id)?.geraet;
      return (geraet && this.geraete.get(geraet)?.hersteller) || "";
    }

    stop() {}
  }

  SH.Quelle = Quelle;
})();
