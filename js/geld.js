// Geld: Einnahmen & Ausgaben, Barausgaben/Kassenbuch, Rechnungen (Eingang & Ausgang) und Abos
import { db } from "./db.js";
import { inPapierkorb } from "./papierkorb.js";
import { csv } from "./sicherung.js";
import { zustand, sperren, h, money, datum, heute, tageBis, formular, toast, versuch, leer, pfeil, bildVerkleinern } from "./ui.js";

const render = () => zustand.render();

// werkstatt: Kunden & Aufträge der Werkstatt-App verknüpfen; reiter: Unter-Navigation oben anzeigen
const opt = { werkstatt: true, reiter: true };
export function geldKonfigurieren(o) {
  Object.assign(opt, o);
  if (o.kategorienAus) KAT_AUS = o.kategorienAus;
  if (o.kategorienEin) KAT_EIN = o.kategorienEin;
}

// ---------------------------------------------------------------------
//  Stammdaten
// ---------------------------------------------------------------------
export const ZAHLUNGSARTEN = {
  bar: ["💶", "Bar"],
  karte: ["💳", "Karte (EC/Kredit)"],
  ueberweisung: ["🏦", "Überweisung"],
  lastschrift: ["🔁", "Lastschrift"],
  paypal: ["📱", "PayPal / online"],
};
const ZA_OPTIONEN = Object.entries(ZAHLUNGSARTEN).map(([k, [s, n]]) => [k, `${s} ${n}`]);

// [Name, Monate] – Woche wird gesondert gerechnet
const INTERVALLE = {
  woche: ["wöchentlich", 0],
  monat: ["monatlich", 1],
  quartal: ["vierteljährlich", 3],
  halbjahr: ["halbjährlich", 6],
  jahr: ["jährlich", 12],
};
const MWST = [[19, "19 %"], [7, "7 %"], [0, "0 % / ohne"]];

let KAT_AUS = [
  "Teile & Material", "Werkzeug", "Miete", "Strom, Gas, Wasser", "Versicherung", "Tanken & Fahrzeug",
  "Telefon & Internet", "Software & Abos", "Büro", "Werbung", "Löhne", "Steuern & Abgaben",
  "Bank & Gebühren", "Bewirtung", "Entsorgung", "Privatentnahme", "Sonstiges",
];
let KAT_EIN = ["Werkstatt-Leistung", "Teileverkauf", "Barverkauf", "Erstattung", "Privateinlage", "Sonstiges"];
// zählen zur Kasse, aber nicht zum Geschäftsergebnis
const NICHT_ERGEBNIS = ["Privatentnahme", "Privateinlage", "Anfangsbestand"];

// ---------------------------------------------------------------------
//  Datum & Rechnen
// ---------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, "0");
const ds = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const zerlegen = (s) => s.split("-").map(Number);
const letzterTag = (y, m) => new Date(y, m, 0).getDate();
function plusTage(s, n) {
  const [y, m, d] = zerlegen(s);
  const x = new Date(y, m - 1, d + n);
  return ds(x.getFullYear(), x.getMonth() + 1, x.getDate());
}
function plusMonate(s, k) {
  const [y, m, d] = zerlegen(s);
  const z = m - 1 + k;
  const yy = y + Math.floor(z / 12), mm = (z % 12) + 1;
  return ds(yy, mm, Math.min(d, letzterTag(yy, mm)));
}
const kurzDatum = (s) => datum(s).slice(0, 6);

const summe = (arr) => arr.reduce((s, b) => s + Number(b.betrag || 0), 0);
const steuerAnteil = (b) => { const p = Number(b.mwst || 0); return Number(b.betrag || 0) * p / (100 + p); };
const rund = (n) => Math.round(n * 100) / 100;
const geldZahl = (v) => (typeof v === "number" ? v : Number(String(v).replace(/\s|€/g, "").replace(/\./g, "").replace(",", ".")));

// Abos: Fälligkeiten (vom ersten Termin aus gerechnet, damit der 31. nicht zum 28. "wandert")
function naechsteFaelligkeit(abo, nach) {
  if (abo.intervall === "woche") return plusTage(nach, 7);
  const m = INTERVALLE[abo.intervall]?.[1] || 1;
  const anker = abo.beginn || abo.naechste;
  for (let k = 1; k < 5000; k++) {
    const c = plusMonate(anker, k * m);
    if (c > nach) return c;
  }
  return plusMonate(nach, m);
}
const proMonat = (a) => Number(a.betrag || 0) * (a.intervall === "woche" ? 52 / 12 : 1 / (INTERVALLE[a.intervall]?.[1] || 1));
const aboAktiv = (a) => !(a.gekuendigt_zum && a.gekuendigt_zum < heute());
// Nächster Termin ab heute (auch für Abos, die nicht automatisch gebucht werden)
function aboNaechste(a) {
  let d = a.naechste;
  for (let i = 0; d && d < heute() && i < 2000; i++) d = naechsteFaelligkeit(a, d);
  return d;
}

// Fällige Abo-Zahlungen automatisch als Buchung eintragen
let buchtGerade = null;
export function aboBuchen() {
  return (buchtGerade ||= aboBuchenIntern().finally(() => (buchtGerade = null)));
}
async function aboBuchenIntern() {
  const h0 = heute();
  let anzahl = 0;
  for (const a of await db.list("abos")) {
    if (!a.auto_buchen || !a.naechste || a.naechste > h0) continue;
    const termine = [];
    let d = a.naechste;
    for (let i = 0; d <= h0 && i < 600; i++) {
      if (a.gekuendigt_zum && d > a.gekuendigt_zum) break;
      termine.push(d);
      d = naechsteFaelligkeit(a, d);
    }
    if (d === a.naechste) continue;
    // Erst das Abo weiterschieben, damit ein zweites Gerät nicht dasselbe bucht
    await db.update("abos", a.id, { naechste: d });
    for (const t of termine) {
      try {
        await db.insert("buchungen", {
          abo_id: a.id, datum: t, richtung: a.richtung || "aus", betrag: a.betrag, mwst: a.mwst ?? 19,
          kategorie: a.kategorie, text: a.name, partner: a.anbieter, zahlungsart: a.zahlungsart || "lastschrift",
        });
        anzahl++;
      } catch (e) {
        if (!/duplicate|unique/i.test(e.message)) throw e; // schon von einem anderen Gerät gebucht
      }
    }
  }
  return anzahl;
}

function naechsteNummer(rechnungen) {
  const jahr = new Date().getFullYear();
  let max = 0;
  for (const r of rechnungen) {
    const m = r.richtung === "ausgang" && String(r.nummer || "").match(/^(\d{4})-(\d+)$/);
    if (m && Number(m[1]) === jahr) max = Math.max(max, Number(m[2]));
  }
  return `${jahr}-${String(max + 1).padStart(3, "0")}`;
}

// Bezahlte Rechnung = eine Buchung (Geld rein/raus). Wird bei jeder Änderung angeglichen.
async function zahlungAbgleichen(r) {
  const alt = await db.list("buchungen", { eq: { rechnung_id: r.id } });
  const soll = r.bezahlt_am && {
    rechnung_id: r.id, datum: r.bezahlt_am, richtung: r.richtung === "ausgang" ? "ein" : "aus",
    betrag: r.betrag, mwst: r.mwst ?? 19, kategorie: r.kategorie,
    text: [`${r.richtung === "ausgang" ? "Rechnung" : "Eingangsrechnung"}${r.nummer ? " " + r.nummer : ""}`, r.text].filter(Boolean).join(" · "),
    partner: r.partner, zahlungsart: r.zahlungsart || "ueberweisung",
  };
  if (soll && alt.length) await db.update("buchungen", alt[0].id, soll);
  else if (soll) await db.insert("buchungen", soll);
  for (const b of alt.slice(soll ? 1 : 0)) await db.remove("buchungen", b.id);
}

async function belegHochladen(datei) {
  return db.uploadPhoto(await bildVerkleinern(datei, 2000));
}

async function belegZeigen(pfad) {
  const url = (await db.photoUrls([pfad]))[pfad];
  if (!url) return toast("Beleg konnte nicht geladen werden", true);
  const box = document.createElement("div");
  box.className = "lightbox";
  box.innerHTML = `
    <img src="${h(url)}" alt="Beleg">
    <div class="lightbox-leiste"><span>Beleg</span><span>
      <a class="btn klein" href="${h(url)}" target="_blank" rel="noopener">Öffnen</a>
      <button class="btn klein" data-zu>✕</button></span></div>`;
  box.querySelector("[data-zu]").onclick = () => box.remove();
  box.querySelector("img").onclick = () => box.remove();
  document.body.append(box);
}

function knopfEinfuegen(form, text, onclick, klasse = "btn breit") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = klasse;
  b.textContent = text;
  b.onclick = onclick;
  const inhalt = form.querySelector(".sheet-inhalt");
  inhalt.insertBefore(b, inhalt.querySelector("[data-loeschen]"));
  return b;
}

function datalistSetzen(form, name, werte) {
  const dl = form.querySelector("#dl_" + name);
  if (dl) dl.innerHTML = werte.map((v) => `<option value="${h(v)}">`).join("");
}

const eindeutig = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));

// Kleine Auswahl als Dialog, z.B. "Wie wurde bezahlt?"
function auswahl(titel, optionen) {
  return new Promise((fertig) => {
    const modal = document.createElement("div");
    modal.className = "modal";
    modal.innerHTML = `
      <div class="sheet frage"><div class="frage-inhalt">
        <strong>${h(titel)}</strong>
        ${optionen.map(([k, l]) => `<button class="btn breit" data-wahl="${h(k)}">${h(l)}</button>`).join("")}
        <button class="btn-text" data-abbrechen style="margin-top:12px">Abbrechen</button>
      </div></div>`;
    const zu = (wert) => { modal.remove(); sperren(false); fertig(wert); };
    modal.addEventListener("click", (e) => e.target === modal && zu(null));
    modal.querySelector("[data-abbrechen]").onclick = () => zu(null);
    modal.querySelectorAll("[data-wahl]").forEach((b) => (b.onclick = () => zu(b.dataset.wahl)));
    sperren(true);
    document.body.append(modal);
  });
}

// ---------------------------------------------------------------------
//  Formulare
// ---------------------------------------------------------------------
export async function buchungFormular(b, vorgabe = {}) {
  if (b?.rechnung_id) {
    const r = await db.get("rechnungen", b.rechnung_id);
    if (r) return rechnungFormular(r);
  }
  const alle = await db.list("buchungen");
  const w = b || { datum: heute(), richtung: "aus", zahlungsart: "bar", mwst: 19, ...vorgabe };
  const partner = eindeutig(alle.map((x) => x.partner));
  const kategorien = (r) => eindeutig([...(r === "ein" ? KAT_EIN : KAT_AUS), ...alle.filter((x) => x.richtung === r).map((x) => x.kategorie)]);
  formular({
    titel: b ? "Buchung bearbeiten" : w.richtung === "ein" ? "Neue Einnahme" : "Neue Ausgabe",
    felder: [
      { name: "richtung", label: "Art", typ: "select", optionen: [["aus", "Ausgabe – Geld raus"], ["ein", "Einnahme – Geld rein"]] },
      { name: "betrag", label: "Betrag in € (brutto)", typ: "zahl", pflicht: true, halb: true, platzhalter: "0,00" },
      { name: "datum", label: "Datum", typ: "datum", pflicht: true, halb: true },
      { name: "text", label: "Wofür?", platzhalter: "z.B. Schrauben, Kaffee, Tanken" },
      { name: "kategorie", label: "Kategorie", halb: true, vorschlaege: kategorien(w.richtung) },
      { name: "partner", label: "Wo / bei wem?", halb: true, platzhalter: "z.B. Baumarkt", vorschlaege: partner },
      { name: "zahlungsart", label: "Bezahlt mit", typ: "select", halb: true, optionen: ZA_OPTIONEN },
      { name: "mwst", label: "MwSt. im Betrag", typ: "select", halb: true, optionen: MWST },
      { name: "beleg", label: "Beleg / Kassenzettel fotografieren", typ: "beleg" },
    ],
    werte: w,
    setup(form) {
      form.elements.richtung.onchange = () => datalistSetzen(form, "kategorie", kategorien(form.elements.richtung.value));
      if (b?.beleg) knopfEinfuegen(form, "📎 Beleg ansehen", () => belegZeigen(b.beleg));
      if (b?.abo_id) knopfEinfuegen(form, "🔁 Zum Abo", () => { location.hash = "#/abos"; form.querySelector("[data-abbrechen]").click(); });
    },
    async speichern(d) {
      if (!(d.betrag > 0)) throw new Error("Bitte einen Betrag größer als 0 eingeben (Ausgabe oder Einnahme über „Art“ wählen)");
      d.mwst = Number(d.mwst);
      if (d.beleg) d.beleg = await belegHochladen(d.beleg);
      if (b) await db.update("buchungen", b.id, d);
      else await db.insert("buchungen", d);
      toast(d.richtung === "ein" ? `Einnahme ${money(d.betrag)} gespeichert` : `Ausgabe ${money(d.betrag)} gespeichert`);
    },
    loeschen: b && (() => inPapierkorb("buchung", b.id)),
  });
}

export async function rechnungFormular(r, vorgabe = {}) {
  const [kunden, alle] = await Promise.all([opt.werkstatt ? db.list("kunden", { order: "name" }) : [], db.list("rechnungen")]);
  const r0 = r?.richtung || vorgabe.richtung || "ausgang";
  const w = r || {
    richtung: r0, datum: heute(), faellig: plusTage(heute(), 14), mwst: 19,
    nummer: r0 === "ausgang" ? naechsteNummer(alle) : "",
    kategorie: r0 === "ausgang" ? KAT_EIN[0] : "",
    ...vorgabe,
  };
  const partner = (ri) => eindeutig([...(ri === "ausgang" ? kunden.map((k) => k.name) : []), ...alle.filter((x) => x.richtung === ri).map((x) => x.partner)]);
  const kategorien = (ri) => eindeutig([...(ri === "ausgang" ? KAT_EIN : KAT_AUS), ...alle.filter((x) => x.richtung === ri).map((x) => x.kategorie)]);
  formular({
    titel: r ? `Rechnung${r.nummer ? " " + r.nummer : ""}` : r0 === "ausgang" ? "Neue Rechnung an Kunden" : "Neue Eingangsrechnung",
    felder: [
      { name: "richtung", label: "Art", typ: "select", optionen: [["ausgang", "Ausgangsrechnung – ich bekomme Geld"], ["eingang", "Eingangsrechnung – ich muss zahlen"]] },
      { name: "partner", label: opt.werkstatt ? "Kunde / Lieferant" : "Von wem / an wen?", pflicht: true, vorschlaege: partner(w.richtung) },
      { name: "nummer", label: "Rechnungsnummer", halb: true },
      { name: "datum", label: "Rechnungsdatum", typ: "datum", pflicht: true, halb: true },
      { name: "text", label: "Wofür?", platzhalter: "z.B. Inspektion M-AB 1234, Teilelieferung" },
      { name: "betrag", label: "Betrag in € (brutto)", typ: "zahl", pflicht: true, halb: true },
      { name: "mwst", label: "MwSt. im Betrag", typ: "select", halb: true, optionen: MWST },
      { name: "faellig", label: "Zahlbar bis", typ: "datum", halb: true },
      { name: "kategorie", label: "Kategorie", halb: true, vorschlaege: kategorien(w.richtung) },
      { name: "bezahlt_am", label: "Bezahlt am (leer = offen)", typ: "datum", halb: true },
      { name: "zahlungsart", label: "Bezahlt mit", typ: "select", halb: true, optionen: [["", "—"], ...ZA_OPTIONEN] },
      { name: "beleg", label: "Rechnung fotografieren", typ: "beleg" },
      { name: "notizen", label: "Notizen", typ: "textarea" },
    ],
    werte: w,
    setup(form) {
      const el = form.elements;
      el.richtung.onchange = () => {
        datalistSetzen(form, "partner", partner(el.richtung.value));
        datalistSetzen(form, "kategorie", kategorien(el.richtung.value));
        if (!r && el.richtung.value === "ausgang" && !el.nummer.value) el.nummer.value = naechsteNummer(alle);
        if (!r && el.richtung.value === "eingang" && el.nummer.value === naechsteNummer(alle)) el.nummer.value = "";
      };
      if (!r?.bezahlt_am) {
        knopfEinfuegen(form, "✓ Heute bezahlt", () => {
          el.bezahlt_am.value = heute();
          if (!el.zahlungsart.value) el.zahlungsart.value = "ueberweisung";
          toast("Datum eingetragen – jetzt „Speichern“");
        });
      }
      if (r?.beleg) knopfEinfuegen(form, "📎 Rechnung ansehen", () => belegZeigen(r.beleg));
      if (r?.auftrag_id) knopfEinfuegen(form, "📋 Zum Auftrag", () => { location.hash = "#/auftrag/" + r.auftrag_id; form.querySelector("[data-abbrechen]").click(); });
    },
    async speichern(d) {
      if (!(d.betrag > 0)) throw new Error("Bitte einen Betrag größer als 0 eingeben");
      d.mwst = Number(d.mwst);
      if (d.bezahlt_am && !d.zahlungsart) d.zahlungsart = "ueberweisung";
      if (d.beleg) d.beleg = await belegHochladen(d.beleg);
      const kunde = d.richtung === "ausgang" && kunden.find((k) => k.name.trim().toLowerCase() === d.partner.trim().toLowerCase());
      d.kunde_id = kunde ? kunde.id : d.partner === w.partner && d.richtung === "ausgang" ? w.kunde_id || null : null;
      const gespeichert = r
        ? await db.update("rechnungen", r.id, d)
        : await db.insert("rechnungen", { ...d, auftrag_id: w.auftrag_id || null });
      await zahlungAbgleichen(gespeichert);
    },
    loeschen: r && (() => inPapierkorb("rechnung", r.id)),
  });
}

async function aboFormular(a) {
  const alle = await db.list("abos");
  formular({
    titel: a ? a.name : "Neues Abo / Vertrag",
    felder: [
      { name: "name", label: "Was?", pflicht: true, platzhalter: "z.B. Handyvertrag, Strom, Werkstatt-Software" },
      { name: "anbieter", label: "Anbieter", halb: true, platzhalter: "z.B. Telekom", vorschlaege: eindeutig(alle.map((x) => x.anbieter)) },
      { name: "kategorie", label: "Kategorie", halb: true, vorschlaege: eindeutig([...KAT_AUS, ...alle.map((x) => x.kategorie)]) },
      { name: "betrag", label: "Betrag in €", typ: "zahl", pflicht: true, halb: true },
      { name: "intervall", label: "Wie oft?", typ: "select", halb: true, optionen: Object.entries(INTERVALLE).map(([k, [n]]) => [k, n]) },
      { name: "naechste", label: "Nächste Abbuchung", typ: "datum", pflicht: true, halb: true },
      { name: "zahlungsart", label: "Zahlung per", typ: "select", halb: true, optionen: ZA_OPTIONEN },
      { name: "richtung", label: "Art", typ: "select", halb: true, optionen: [["aus", "Ausgabe (ich zahle)"], ["ein", "Einnahme (ich bekomme)"]] },
      { name: "mwst", label: "MwSt. im Betrag", typ: "select", halb: true, optionen: MWST },
      { name: "kuendbar_bis", label: "Kündigen spätestens bis", typ: "datum", halb: true },
      { name: "gekuendigt_zum", label: "Gekündigt zum", typ: "datum", halb: true },
      { name: "auto_buchen", label: "Zahlungen automatisch als Buchung eintragen", typ: "checkbox" },
      { name: "notizen", label: "Notizen (Vertrags-/Kundennummer, Kündigungsfrist …)", typ: "textarea" },
    ],
    werte: a || { intervall: "monat", naechste: heute(), zahlungsart: "lastschrift", richtung: "aus", mwst: 19, auto_buchen: true, kategorie: KAT_AUS.find((k) => /abo/i.test(k)) || "" },
    async speichern(d) {
      if (!(d.betrag > 0)) throw new Error("Bitte einen Betrag größer als 0 eingeben");
      d.mwst = Number(d.mwst);
      if (!a || d.naechste !== a.naechste) d.beginn = d.naechste;
      if (d.auto_buchen && d.naechste < heute() && (!a || d.naechste !== a.naechste)) {
        let n = 0;
        for (let x = d.naechste; x <= heute() && n < 600; x = naechsteFaelligkeit(d, x)) n++;
        if (!confirm(`Die nächste Abbuchung liegt in der Vergangenheit.\n${n} Zahlung(en) bis heute werden als Ausgabe nachgetragen. Einverstanden?`)) throw new Error("Abgebrochen – bitte das Datum der nächsten Abbuchung prüfen");
      }
      if (a) await db.update("abos", a.id, d);
      else await db.insert("abos", d);
      const n = await aboBuchen();
      if (n) toast(`${n} Abo-Zahlung(en) gebucht`);
    },
    loeschen: a && (() => inPapierkorb("abo", a.id)),
  });
}

async function kasseZaehlen(stand, leerKasse) {
  const t = prompt(`Wie viel Bargeld ist gerade in der Kasse? (€)\n\nLaut App: ${money(stand)}`, "");
  if (t === null || !t.trim()) return;
  const gezaehlt = geldZahl(t);
  if (isNaN(gezaehlt)) return toast("Das ist keine gültige Zahl", true);
  const diff = rund(gezaehlt - stand);
  if (Math.abs(diff) < 0.005) return toast("✓ Kasse stimmt genau");
  const kat = leerKasse ? "Anfangsbestand" : "Kassendifferenz";
  if (!leerKasse && !confirm(`Differenz: ${diff > 0 ? "+" : "−"}${money(Math.abs(diff))}\n\nAls Kassendifferenz buchen, damit der Kassenstand wieder stimmt?`)) return;
  await db.insert("buchungen", {
    datum: heute(), richtung: diff > 0 ? "ein" : "aus", betrag: Math.abs(diff), mwst: 0,
    kategorie: kat, text: kat, zahlungsart: "bar",
  });
  toast(leerKasse ? `Anfangsbestand ${money(gezaehlt)} eingetragen` : "Kassendifferenz gebucht");
  render();
}

// ---------------------------------------------------------------------
//  Bausteine
// ---------------------------------------------------------------------
const REITER = [["geld", "Übersicht"], ["buchungen", "Buchungen"], ["rechnungen", "Rechnungen"], ["abos", "Abos"], ["kasse", "Kasse"]];
const reiterHtml = (akt) => !opt.reiter ? "" : `<nav class="reiter">${REITER.map(([r, l]) => `<a href="#/${r}" class="${r === akt ? "an" : ""}">${l}</a>`).join("")}</nav>`;

let zeitraum = { art: "monat", versatz: 0 };
function periode() {
  const j = new Date();
  if (zeitraum.art === "jahr") {
    const y = j.getFullYear() + zeitraum.versatz;
    return { von: ds(y, 1, 1), bis: ds(y, 12, 31), label: String(y), name: String(y) };
  }
  const d = new Date(j.getFullYear(), j.getMonth() + zeitraum.versatz, 1);
  const y = d.getFullYear(), m = d.getMonth() + 1;
  return { von: ds(y, m, 1), bis: ds(y, m, letzterTag(y, m)), label: d.toLocaleDateString("de-DE", { month: "long", year: "numeric" }), name: ds(y, m, 1).slice(0, 7) };
}
function periodeHtml() {
  const p = periode();
  return `
    <div class="woche-nav">
      <button class="btn klein" data-periode="-1" aria-label="Zurück">‹</button>
      <div class="woche-titel">
        <strong>${h(p.label)}</strong>
        <small><button class="btn-text klein-text" data-periode-art="${zeitraum.art === "monat" ? "jahr" : "monat"}">${zeitraum.art === "monat" ? "ganzes Jahr zeigen" : "einzelne Monate zeigen"}</button></small>
      </div>
      <button class="btn klein" data-periode="1" aria-label="Weiter">›</button>
    </div>
    ${zeitraum.versatz ? `<div class="mitte"><button class="btn-text" data-periode="0">Zurück zu ${zeitraum.art === "monat" ? "diesem Monat" : "diesem Jahr"}</button></div>` : ""}`;
}
function periodeAktivieren(root) {
  root.querySelectorAll("[data-periode]").forEach((b) => (b.onclick = () => {
    zeitraum.versatz = b.dataset.periode === "0" ? 0 : zeitraum.versatz + Number(b.dataset.periode);
    render();
  }));
  root.querySelectorAll("[data-periode-art]").forEach((b) => (b.onclick = () => { zeitraum = { art: b.dataset.periodeArt, versatz: 0 }; render(); }));
}

const vorzeichen = (b) => (b.richtung === "aus" ? "−" : "+");

function buchungZeile(b, saldo) {
  const [sym] = ZAHLUNGSARTEN[b.zahlungsart] || ["•"];
  const titel = b.text || b.kategorie || (b.richtung === "ein" ? "Einnahme" : "Ausgabe");
  const info = [datum(b.datum), b.kategorie !== titel && b.kategorie, b.partner, b.abo_id && "Abo", b.rechnung_id && "Rechnung"].filter(Boolean).map(h);
  if (b.beleg) info.push("📎");
  return `
    <div class="zeile" data-buchung="${b.id}">
      <div class="avatar ${b.richtung}">${sym}</div>
      <div class="inhalt"><strong>${h(titel)}</strong><small>${info.join(" · ")}</small></div>
      <div class="rechts">
        <b class="betrag ${b.richtung}">${vorzeichen(b)}${money(b.betrag)}</b>
        ${saldo != null ? `<small>Kasse ${money(saldo)}</small>` : ""}
      </div>
    </div>`;
}
function buchungenAktivieren(root, buchungen) {
  root.querySelectorAll("[data-buchung]").forEach((el) => (el.onclick = () => buchungFormular(buchungen.find((b) => b.id === el.dataset.buchung))));
}

function faelligBadge(r) {
  if (r.bezahlt_am) return `<span class="badge gruen">bezahlt ${kurzDatum(r.bezahlt_am)}</span>`;
  if (!r.faellig) return `<span class="badge">offen</span>`;
  const t = tageBis(r.faellig);
  if (t < 0) return `<span class="badge rot">${-t} ${-t === 1 ? "Tag" : "Tage"} überfällig</span>`;
  if (t <= 7) return `<span class="badge gelb">fällig ${t === 0 ? "heute" : t === 1 ? "morgen" : "in " + t + " Tagen"}</span>`;
  return `<span class="badge">fällig ${kurzDatum(r.faellig)}</span>`;
}
function rechnungZeile(r) {
  const info = [r.nummer && "Nr. " + r.nummer, datum(r.datum), r.text].filter(Boolean).map(h);
  if (r.beleg) info.push("📎");
  return `
    <div class="zeile" data-rechnung="${r.id}">
      <div class="avatar ${r.richtung === "ausgang" ? "ein" : "aus"}">🧾</div>
      <div class="inhalt"><strong>${h(r.partner || "—")}</strong><small>${info.join(" · ")}</small></div>
      <div class="rechts"><b>${money(r.betrag)}</b>${faelligBadge(r)}</div>
      ${r.bezahlt_am ? "" : `<button class="btn klein" data-bezahlt="${r.id}" title="Als bezahlt markieren" aria-label="Als bezahlt markieren">✓</button>`}
    </div>`;
}
function rechnungenAktivieren(root, rechnungen) {
  root.querySelectorAll("[data-rechnung]").forEach((el) => (el.onclick = (e) => {
    if (e.target.closest("[data-bezahlt]")) return;
    rechnungFormular(rechnungen.find((r) => r.id === el.dataset.rechnung));
  }));
  root.querySelectorAll("[data-bezahlt]").forEach((b) => (b.onclick = async () => {
    const r = rechnungen.find((x) => x.id === b.dataset.bezahlt);
    const za = await auswahl(`${r.richtung === "ausgang" ? "Wie hat der Kunde" : "Wie hast du"} bezahlt? (${money(r.betrag)})`, ZA_OPTIONEN);
    if (!za) return;
    await versuch(async () => {
      await zahlungAbgleichen(await db.update("rechnungen", r.id, { bezahlt_am: heute(), zahlungsart: za }));
      toast(`Rechnung als bezahlt gebucht${za === "bar" ? " (in der Kasse)" : ""}`);
      render();
    });
  }));
}

function aboZeile(a) {
  const [iname] = INTERVALLE[a.intervall] || ["?"];
  const aktiv = aboAktiv(a);
  const naechste = aboNaechste(a);
  const kb = a.kuendbar_bis && !a.gekuendigt_zum ? tageBis(a.kuendbar_bis) : null;
  let badge = "";
  if (a.gekuendigt_zum) badge = `<span class="badge${aktiv ? " gelb" : ""}">${aktiv ? "gekündigt zum" : "beendet"} ${kurzDatum(a.gekuendigt_zum)}</span>`;
  else if (kb != null && kb >= 0 && kb <= 30) badge = `<span class="badge rot">kündigen bis ${kurzDatum(a.kuendbar_bis)}</span>`;
  const info = [iname, aktiv && naechste && `nächste ${kurzDatum(naechste)}`, a.anbieter, !a.auto_buchen && "wird nicht automatisch gebucht"].filter(Boolean).map(h);
  return `
    <div class="zeile${aktiv ? "" : " vorbei"}" data-abo="${a.id}">
      <div class="avatar ${a.richtung || "aus"}">🔁</div>
      <div class="inhalt"><strong>${h(a.name)}</strong><small>${info.join(" · ")}</small></div>
      <div class="rechts">
        <b>${money(a.betrag)}</b>
        ${badge || (a.intervall !== "monat" ? `<small>≈ ${money(proMonat(a))}/Monat</small>` : "")}
      </div>
    </div>`;
}

function balkenHtml(gruppen, klasse) {
  const max = Math.max(...gruppen.map(([, v]) => v), 0);
  return gruppen.map(([name, wert]) => `
    <div class="balken-zeile">
      <div class="balken-text"><span>${h(name)}</span><b>${money(wert)}</b></div>
      <div class="balken"><i class="${klasse}" style="width:${max ? Math.max(2, (wert / max) * 100) : 0}%"></i></div>
    </div>`).join("");
}
function nachKategorie(liste) {
  const g = {};
  for (const b of liste) g[b.kategorie || "Ohne Kategorie"] = (g[b.kategorie || "Ohne Kategorie"] || 0) + Number(b.betrag || 0);
  return Object.entries(g).sort((a, b) => b[1] - a[1]);
}

const kassenBuchungen = (buchungen) => buchungen.filter((b) => b.zahlungsart === "bar");
const kassenstand = (buchungen) => kassenBuchungen(buchungen).reduce((s, b) => s + (b.richtung === "ein" ? 1 : -1) * Number(b.betrag || 0), 0);

const nachDatum = (a, b) => (a.datum + a.created_at).localeCompare(b.datum + b.created_at);

// ---------------------------------------------------------------------
//  Ansichten
// ---------------------------------------------------------------------
export async function viewGeld() {
  await aboBuchen();
  const [buchungen, rechnungen, abos] = await Promise.all([db.list("buchungen"), db.list("rechnungen"), db.list("abos")]);
  const p = periode();
  const imZeitraum = buchungen.filter((b) => b.datum >= p.von && b.datum <= p.bis && !NICHT_ERGEBNIS.includes(b.kategorie));
  const ein = imZeitraum.filter((b) => b.richtung === "ein");
  const aus = imZeitraum.filter((b) => b.richtung === "aus");
  const sEin = summe(ein), sAus = summe(aus), ergebnis = sEin - sAus;
  const ust = ein.reduce((s, b) => s + steuerAnteil(b), 0), vst = aus.reduce((s, b) => s + steuerAnteil(b), 0);
  const nachFaellig = (a, b) => (a.faellig || "9999").localeCompare(b.faellig || "9999");
  const forderungen = rechnungen.filter((r) => r.richtung === "ausgang" && !r.bezahlt_am).sort(nachFaellig);
  const schulden = rechnungen.filter((r) => r.richtung === "eingang" && !r.bezahlt_am).sort(nachFaellig);
  const aktiveAbos = abos.filter(aboAktiv);
  const aboKosten = aktiveAbos.filter((a) => (a.richtung || "aus") === "aus").reduce((s, a) => s + proMonat(a), 0);
  const baldAbos = aktiveAbos.map((a) => ({ ...a, n: aboNaechste(a) })).filter((a) => a.n && tageBis(a.n) <= 14).sort((a, b) => a.n.localeCompare(b.n));
  const kuendigen = aktiveAbos.filter((a) => a.kuendbar_bis && !a.gekuendigt_zum && tageBis(a.kuendbar_bis) >= 0 && tageBis(a.kuendbar_bis) <= 30);
  const kasse = kassenstand(buchungen);
  const ohneBeleg = aus.filter((b) => !b.beleg && !b.rechnung_id && !b.abo_id && Number(b.betrag) >= 10).length;

  return {
    titel: "Geld",
    aktion: ["＋", () => buchungFormular()],
    html: `
      ${reiterHtml("geld")}
      <div class="schnell vier">
        <button class="btn primaer" data-neu="aus">− Ausgabe</button>
        <button class="btn primaer" data-neu="ein">＋ Einnahme</button>
        <button class="btn" data-neu="rechnung">🧾 Rechnung</button>
        <button class="btn" data-neu="abo">🔁 Abo</button>
      </div>
      ${periodeHtml()}
      <div class="kacheln">
        <a class="kachel" href="#/buchungen" data-filter-setzen="ein"><small>Einnahmen</small><b class="betrag ein">${money(sEin)}</b></a>
        <a class="kachel" href="#/buchungen" data-filter-setzen="aus"><small>Ausgaben</small><b class="betrag aus">${money(sAus)}</b></a>
        <a class="kachel" href="#/buchungen" data-filter-setzen="alle"><small>${ergebnis >= 0 ? "Gewinn" : "Verlust"}</small><b class="betrag ${ergebnis >= 0 ? "ein" : "aus"}">${money(ergebnis)}</b></a>
      </div>
      ${ust || vst ? `
      <div class="karte summe">
        <div><span>Umsatzsteuer eingenommen</span><b>${money(ust)}</b></div>
        <div><span>Vorsteuer bezahlt</span><b>${money(vst)}</b></div>
        <div class="gesamt"><span>${ust - vst >= 0 ? "ans Finanzamt (ca.)" : "Erstattung (ca.)"}</span><b>${money(Math.abs(ust - vst))}</b></div>
      </div>` : ""}
      ${ohneBeleg ? `<a class="hinweis-karte" href="#/buchungen">📎 ${ohneBeleg} Ausgabe${ohneBeleg === 1 ? "" : "n"} ab 10 € ohne Beleg-Foto in diesem Zeitraum <b>ansehen ›</b></a>` : ""}

      <h2>Kasse <a class="btn klein" href="#/kasse">Kassenbuch ›</a></h2>
      <a class="karte kasse-karte" href="#/kasse"><span>💶 Bargeld in der Kasse</span><b class="${kasse < 0 ? "betrag aus" : ""}">${money(kasse)}</b></a>

      <h2>${opt.werkstatt ? "Kunden schulden dir" : "Du bekommst noch"} (${forderungen.length}) <b class="betrag ein">${money(summe(forderungen))}</b></h2>
      <div class="karte liste" id="forderungen">${forderungen.slice(0, 6).map(rechnungZeile).join("") || leer("Alle Kundenrechnungen sind bezahlt 🎉")}
        ${forderungen.length > 6 ? `<a class="zeile mehr-zeile" href="#/rechnungen">Alle ${forderungen.length} anzeigen ${pfeil}</a>` : ""}</div>

      <h2>Du musst bezahlen (${schulden.length}) <b class="betrag aus">${money(summe(schulden))}</b></h2>
      <div class="karte liste" id="schulden">${schulden.slice(0, 6).map(rechnungZeile).join("") || leer("Keine offenen Rechnungen")}
        ${schulden.length > 6 ? `<a class="zeile mehr-zeile" href="#/rechnungen">Alle ${schulden.length} anzeigen ${pfeil}</a>` : ""}</div>

      <h2>Abos & Verträge <a class="btn klein" href="#/abos">Alle ›</a></h2>
      <div class="karte liste">
        <a class="zeile" href="#/abos"><div class="inhalt"><strong>${money(aboKosten)} pro Monat</strong>
          <small>${aktiveAbos.length} laufende${aktiveAbos.length === 1 ? "s Abo" : " Abos"} · ${money(aboKosten * 12)} im Jahr</small></div>${pfeil}</a>
        ${kuendigen.map((a) => aboZeile(a)).join("")}
        ${baldAbos.filter((a) => !kuendigen.some((k) => k.id === a.id)).slice(0, 4).map((a) => aboZeile(a)).join("")}
      </div>

      ${aus.length ? `<h2>Ausgaben nach Kategorie</h2><div class="karte balken-liste">${balkenHtml(nachKategorie(aus), "aus")}</div>` : ""}
      ${ein.length ? `<h2>Einnahmen nach Kategorie</h2><div class="karte balken-liste">${balkenHtml(nachKategorie(ein), "ein")}</div>` : ""}
      ${!buchungen.length ? `<div class="karte text-block"><p><b>So geht's los:</b></p><ol class="schritte">
        <li><b>Abos eintragen</b> (Handy, Strom, Software …) – die Zahlungen bucht die App dann automatisch.</li>
        <li><b>Bargeld zählen</b> unter „Kasse“, damit der Anfangsbestand stimmt.</li>
        <li>Jede <b>Barausgabe</b> mit „− Ausgabe“ erfassen und den Kassenzettel fotografieren.</li>
        <li><b>Rechnungen</b> eintragen${opt.werkstatt ? " – Kundenrechnungen gehen auch direkt aus einem Auftrag" : ", die du schreibst oder bekommst"}.</li></ol></div>` : ""}
    `,
    nachher(root) {
      periodeAktivieren(root);
      root.querySelectorAll("[data-neu]").forEach((b) => (b.onclick = () => {
        const art = b.dataset.neu;
        if (art === "rechnung") return auswahl("Welche Rechnung?", [["ausgang", opt.werkstatt ? "🧾 An einen Kunden (ich bekomme Geld)" : "🧾 Ich habe sie geschrieben (ich bekomme Geld)"], ["eingang", opt.werkstatt ? "📥 Von einem Lieferanten (ich muss zahlen)" : "📥 Ich habe sie bekommen (ich muss zahlen)"]]).then((ri) => ri && rechnungFormular(null, { richtung: ri }));
        if (art === "abo") return aboFormular();
        buchungFormular(null, { richtung: art, ...(art === "ein" && KAT_EIN.includes("Barverkauf") ? { kategorie: "Barverkauf" } : {}) });
      }));
      root.querySelectorAll("[data-filter-setzen]").forEach((a) => (a.onclick = () => { buchFilter = a.dataset.filterSetzen; }));
      rechnungenAktivieren(root, rechnungen);
      root.querySelectorAll("[data-abo]").forEach((el) => (el.onclick = () => aboFormular(abos.find((a) => a.id === el.dataset.abo))));
    },
  };
}

let buchFilter = "alle";
let buchSuche = "";
export async function viewBuchungen() {
  await aboBuchen();
  const buchungen = (await db.list("buchungen")).sort(nachDatum).reverse();
  const p = periode();
  const imZeitraum = buchungen.filter((b) => b.datum >= p.von && b.datum <= p.bis);
  const gefiltert = () => {
    const q = buchSuche.toLowerCase();
    return imZeitraum.filter((b) =>
      (buchFilter === "alle" || (buchFilter === "beleg" ? b.richtung === "aus" && !b.beleg && !b.rechnung_id && !b.abo_id : b.richtung === buchFilter)) &&
      (!q || [b.text, b.kategorie, b.partner, String(b.betrag).replace(".", ",")].join("|").toLowerCase().includes(q)));
  };
  const liste = () => {
    const l = gefiltert();
    const tage = {};
    for (const b of l) (tage[b.datum] ||= []).push(b);
    const sEin = summe(l.filter((b) => b.richtung === "ein")), sAus = summe(l.filter((b) => b.richtung === "aus"));
    return `
      <div class="karte summe">
        <div><span>Einnahmen</span><b class="betrag ein">+${money(sEin)}</b></div>
        <div><span>Ausgaben</span><b class="betrag aus">−${money(sAus)}</b></div>
        <div class="gesamt"><span>${l.length} Buchung${l.length === 1 ? "" : "en"}</span><b>${money(sEin - sAus)}</b></div>
      </div>
      ${Object.entries(tage).map(([tag, bs]) => `
        <h2>${h(new Date(tag + "T00:00").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }))}</h2>
        <div class="karte liste">${bs.map((b) => buchungZeile(b)).join("")}</div>`).join("") || `<div class="karte" style="margin-top:12px">${leer(imZeitraum.length ? "Nichts gefunden" : "Keine Buchungen in diesem Zeitraum")}</div>`}`;
  };
  return {
    titel: "Buchungen",
    aktion: ["＋", () => buchungFormular()],
    html: `
      ${reiterHtml("buchungen")}
      ${periodeHtml()}
      <div class="segment">
        ${[["alle", "Alle"], ["ein", "Einnahmen"], ["aus", "Ausgaben"], ["beleg", "Ohne Beleg"]].map(([k, l]) => `<button class="${buchFilter === k ? "an" : ""}" data-filter="${k}">${l}</button>`).join("")}
      </div>
      <input type="search" class="suche abstand-oben" placeholder="Suche: Text, Kategorie, Ort, Betrag …" value="${h(buchSuche)}">
      <div id="bliste">${liste()}</div>
      <button class="btn breit" data-export>⬇️ ${h(p.label)} als Excel-Tabelle (CSV) – z.B. für den Steuerberater</button>
    `,
    nachher(root) {
      periodeAktivieren(root);
      root.querySelectorAll("[data-filter]").forEach((b) => (b.onclick = () => { buchFilter = b.dataset.filter; render(); }));
      const s = root.querySelector(".suche");
      s.oninput = () => { buchSuche = s.value; root.querySelector("#bliste").innerHTML = liste(); buchungenAktivieren(root, buchungen); };
      buchungenAktivieren(root, buchungen);
      root.querySelector("[data-export]").onclick = () => exportieren([...imZeitraum].sort(nachDatum), p);
    },
  };
}

function exportieren(liste, p) {
  if (!liste.length) return toast("Keine Buchungen in diesem Zeitraum", true);
  const zeilen = liste.map((b) => {
    const st = steuerAnteil(b);
    return {
      Datum: datum(b.datum),
      Art: b.richtung === "ein" ? "Einnahme" : "Ausgabe",
      "Betrag brutto": (b.richtung === "aus" ? -1 : 1) * Number(b.betrag),
      "MwSt-Satz %": Number(b.mwst || 0),
      MwSt: rund((b.richtung === "aus" ? -1 : 1) * st),
      Netto: rund((b.richtung === "aus" ? -1 : 1) * (Number(b.betrag) - st)),
      Kategorie: b.kategorie || "",
      Beschreibung: b.text || "",
      "Wo / Wer": b.partner || "",
      Zahlungsart: ZAHLUNGSARTEN[b.zahlungsart]?.[1] || "",
      Herkunft: b.rechnung_id ? "Rechnung" : b.abo_id ? "Abo" : "",
      Beleg: b.beleg ? "ja" : "",
    };
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv(zeilen)], { type: "text/csv;charset=utf-8" }));
  a.download = `buchungen-${p.name}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}

let rechRichtung = "ausgang";
let rechFilter = "offen";
export async function viewRechnungen() {
  const rechnungen = await db.list("rechnungen", { order: "datum", asc: false });
  const dieser = rechnungen.filter((r) => r.richtung === rechRichtung);
  const offen = dieser.filter((r) => !r.bezahlt_am);
  const auswahl = (rechFilter === "offen" ? offen : rechFilter === "bezahlt" ? dieser.filter((r) => r.bezahlt_am) : dieser);
  if (rechFilter === "offen") auswahl.sort((a, b) => (a.faellig || "9999").localeCompare(b.faellig || "9999"));
  const ueberfaellig = offen.filter((r) => r.faellig && tageBis(r.faellig) < 0);
  return {
    titel: "Rechnungen",
    aktion: ["＋", () => rechnungFormular(null, { richtung: rechRichtung })],
    html: `
      ${reiterHtml("rechnungen")}
      <div class="segment">
        <button class="${rechRichtung === "ausgang" ? "an" : ""}" data-richtung="ausgang">${opt.werkstatt ? "An Kunden" : "Ich bekomme Geld"}</button>
        <button class="${rechRichtung === "eingang" ? "an" : ""}" data-richtung="eingang">${opt.werkstatt ? "Von Lieferanten" : "Ich muss zahlen"}</button>
      </div>
      <div class="kacheln zwei">
        <div class="kachel"><small>${rechRichtung === "ausgang" ? "Noch nicht bezahlt" : "Noch zu zahlen"}</small><b class="betrag ${rechRichtung === "ausgang" ? "ein" : "aus"}">${money(summe(offen))}</b></div>
        <div class="kachel"><small>davon überfällig</small><b class="${ueberfaellig.length ? "betrag aus" : ""}">${money(summe(ueberfaellig))}</b></div>
      </div>
      <div class="filter-chips">
        ${[["offen", `Offen (${offen.length})`], ["bezahlt", "Bezahlt"], ["alle", "Alle"]].map(([k, l]) => `<button class="chip ${rechFilter === k ? "an" : ""}" data-rfilter="${k}">${l}</button>`).join("")}
      </div>
      <div class="karte liste">${auswahl.map(rechnungZeile).join("") || leer(rechFilter === "offen" ? "Nichts offen 🎉" : "Keine Rechnungen")}</div>
      <button class="btn primaer breit" data-neu>＋ ${rechRichtung === "ausgang" ? (opt.werkstatt ? "Rechnung an Kunden" : "Rechnung, die ich geschrieben habe") : "Rechnung, die ich bezahlen muss"}</button>
      ${rechRichtung === "ausgang" && opt.werkstatt ? `<p class="leise einleitung">Tipp: Im Auftrag gibt es „🧾 Rechnung erstellen“ – dann sind Kunde und Betrag schon eingetragen.</p>` : ""}
    `,
    nachher(root) {
      root.querySelectorAll("[data-richtung]").forEach((b) => (b.onclick = () => { rechRichtung = b.dataset.richtung; render(); }));
      root.querySelectorAll("[data-rfilter]").forEach((b) => (b.onclick = () => { rechFilter = b.dataset.rfilter; render(); }));
      root.querySelector("[data-neu]").onclick = () => rechnungFormular(null, { richtung: rechRichtung });
      rechnungenAktivieren(root, rechnungen);
    },
  };
}

export async function viewAbos() {
  await aboBuchen();
  const abos = await db.list("abos", { order: "name" });
  const aktiv = abos.filter(aboAktiv).sort((a, b) => (aboNaechste(a) || "").localeCompare(aboNaechste(b) || ""));
  const beendet = abos.filter((a) => !aboAktiv(a));
  const kosten = aktiv.filter((a) => (a.richtung || "aus") === "aus").reduce((s, a) => s + proMonat(a), 0);
  const ertrag = aktiv.filter((a) => a.richtung === "ein").reduce((s, a) => s + proMonat(a), 0);
  const gruppen = {};
  for (const a of aktiv.filter((x) => (x.richtung || "aus") === "aus")) gruppen[a.kategorie || "Ohne Kategorie"] = (gruppen[a.kategorie || "Ohne Kategorie"] || 0) + proMonat(a);
  return {
    titel: "Abos & Verträge",
    aktion: ["＋", () => aboFormular()],
    html: `
      ${reiterHtml("abos")}
      <div class="kacheln zwei">
        <div class="kachel"><small>pro Monat</small><b class="betrag aus">${money(kosten)}</b></div>
        <div class="kachel"><small>pro Jahr</small><b class="betrag aus">${money(kosten * 12)}</b></div>
      </div>
      ${ertrag ? `<p class="leise einleitung">Regelmäßige Einnahmen: ${money(ertrag)} pro Monat</p>` : ""}
      <h2>Laufend (${aktiv.length})</h2>
      <div class="karte liste">${aktiv.map(aboZeile).join("") || leer("Noch keine Abos – z.B. Handy, Internet, Strom, Versicherung, Software")}</div>
      <button class="btn primaer breit" data-neu>＋ Abo / Vertrag hinzufügen</button>
      ${Object.keys(gruppen).length > 1 ? `<h2>Kosten pro Monat nach Kategorie</h2><div class="karte balken-liste">${balkenHtml(Object.entries(gruppen).sort((a, b) => b[1] - a[1]), "aus")}</div>` : ""}
      ${beendet.length ? `<h2>Beendet (${beendet.length})</h2><div class="karte liste">${beendet.map(aboZeile).join("")}</div>` : ""}
      <p class="leise einleitung">Fällige Zahlungen trägt die App automatisch als Ausgabe ein (am Tag der Abbuchung, sobald die App geöffnet wird).
      Mit „Kündigen spätestens bis“ erinnert die Übersicht 30 Tage vorher an die Kündigungsfrist.</p>
    `,
    nachher(root) {
      root.querySelector("[data-neu]").onclick = () => aboFormular();
      root.querySelectorAll("[data-abo]").forEach((el) => (el.onclick = () => aboFormular(abos.find((a) => a.id === el.dataset.abo))));
    },
  };
}

export async function viewKasse() {
  const buchungen = await db.list("buchungen");
  const bar = kassenBuchungen(buchungen).sort(nachDatum);
  let saldo = 0;
  const mitSaldo = bar.map((b) => ({ b, saldo: (saldo += (b.richtung === "ein" ? 1 : -1) * Number(b.betrag || 0)) })).reverse();
  const stand = saldo;
  const monat = heute().slice(0, 7);
  const diesenMonat = bar.filter((b) => b.datum.startsWith(monat) && b.kategorie !== "Anfangsbestand");
  const [zeigen, mehr] = [mitSaldo.slice(0, 150), mitSaldo.length > 150];
  return {
    titel: "Kasse",
    aktion: ["＋", () => buchungFormular(null, { zahlungsart: "bar" })],
    html: `
      ${reiterHtml("kasse")}
      <div class="karte kassenstand">
        <small>Bargeld in der Kasse</small>
        <b class="${stand < 0 ? "betrag aus" : ""}">${money(stand)}</b>
        <small>Diesen Monat: <span class="betrag ein">+${money(summe(diesenMonat.filter((b) => b.richtung === "ein")))}</span> · <span class="betrag aus">−${money(summe(diesenMonat.filter((b) => b.richtung === "aus")))}</span></small>
      </div>
      ${stand < 0 ? `<p class="hinweis abstand">Der Kassenstand ist negativ – vermutlich fehlt der Anfangsbestand oder eine Bareinnahme. Mit „Kasse zählen“ korrigieren.</p>` : ""}
      <div class="schnell">
        <button class="btn primaer" data-neu="aus">− Barausgabe</button>
        <button class="btn primaer" data-neu="ein">＋ Bareinnahme</button>
      </div>
      <button class="btn breit" data-zaehlen>🧮 ${bar.length ? "Kasse zählen & abgleichen" : "Anfangsbestand eintragen (Kasse zählen)"}</button>
      <h2>Kassenbuch</h2>
      <div class="karte liste">${zeigen.map(({ b, saldo }) => buchungZeile(b, saldo)).join("") || leer("Noch keine Bar-Buchungen")}</div>
      ${mehr ? `<p class="leise einleitung">Ältere Einträge unter „Buchungen“.</p>` : ""}
      <p class="leise einleitung">Hier erscheint alles, was <b>bar</b> bezahlt wurde – auch bar bezahlte Rechnungen.</p>
    `,
    nachher(root) {
      root.querySelectorAll("[data-neu]").forEach((b) => (b.onclick = () => buchungFormular(null, { richtung: b.dataset.neu, zahlungsart: "bar", ...(b.dataset.neu === "ein" && KAT_EIN.includes("Barverkauf") ? { kategorie: "Barverkauf" } : {}) })));
      root.querySelector("[data-zaehlen]").onclick = () => versuch(() => kasseZaehlen(stand, !bar.length));
      buchungenAktivieren(root, buchungen);
    },
  };
}

// Für die Startseite: überfällige Rechnungen, Kündigungsfristen
export async function geldHinweise() {
  const [rechnungen, abos] = await Promise.all([db.list("rechnungen"), db.list("abos")]);
  const offen = rechnungen.filter((r) => !r.bezahlt_am && r.faellig);
  const kunden = offen.filter((r) => r.richtung === "ausgang" && tageBis(r.faellig) < 0);
  const zahlen = offen.filter((r) => r.richtung === "eingang" && tageBis(r.faellig) <= 3);
  const kuendigen = abos.filter((a) => aboAktiv(a) && a.kuendbar_bis && !a.gekuendigt_zum && tageBis(a.kuendbar_bis) >= 0 && tageBis(a.kuendbar_bis) <= 14);
  const out = [];
  if (kunden.length) out.push(`<a class="hinweis-karte" href="#/geld">🧾 ${kunden.length} ${opt.werkstatt ? "Kundenrechnung" : "Rechnung an andere"}${kunden.length === 1 ? "" : "en"} überfällig (${money(summe(kunden))}) <b>ansehen ›</b></a>`);
  if (zahlen.length) out.push(`<a class="hinweis-karte" href="#/geld">📥 ${zahlen.length} Rechnung${zahlen.length === 1 ? "" : "en"} bald fällig oder überfällig (${money(summe(zahlen))}) <b>bezahlen ›</b></a>`);
  for (const a of kuendigen) out.push(`<a class="hinweis-karte" href="#/abos">🔁 „${h(a.name)}“: Kündigungsfrist endet am ${datum(a.kuendbar_bis)} <b>ansehen ›</b></a>`);
  return out.join("");
}

// Für den Auftrag: Rechnung erstellen bzw. anzeigen
export async function auftragRechnung(auftrag, kunde, fahrzeug, gesamt) {
  const r = (await db.list("rechnungen", { eq: { auftrag_id: auftrag.id } }))[0];
  return {
    html: r
      ? `<button class="btn" data-auftrag-rechnung>🧾 Rechnung ${h(r.nummer || "")} · ${r.bezahlt_am ? "bezahlt ✓" : "offen"}</button>`
      : `<button class="btn" data-auftrag-rechnung>🧾 Rechnung erstellen</button>`,
    oeffnen: () => r
      ? rechnungFormular(r)
      : rechnungFormular(null, {
          richtung: "ausgang", partner: kunde?.name || "", kunde_id: kunde?.id || null, auftrag_id: auftrag.id,
          betrag: gesamt ? rund(gesamt) : null, kategorie: "Werkstatt-Leistung",
          text: [auftrag.titel, fahrzeug?.kennzeichen].filter(Boolean).join(" · "),
        }),
  };
}
