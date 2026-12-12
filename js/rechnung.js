// Rechnungen, Stornorechnungen und Kostenvoranschläge als PDF.
//
// Beim Erstellen wird eine vollständige Kopie aller Angaben gespeichert (Firma, Kunde,
// Fahrzeug, Positionen, Summen). Das PDF wird immer aus dieser Kopie erzeugt. Eine
// Rechnung sieht deshalb auch Jahre später genau so aus wie am ersten Tag, selbst wenn
// Preise, Kunde oder Auftrag inzwischen geändert oder gelöscht wurden.
// Rechnungen werden nie gelöscht oder geändert, nur storniert (Stornorechnung).
import { db } from "./db.js";

export const ART_NAME = { rechnung: "Rechnung", storno: "Stornorechnung", kostenvoranschlag: "Kostenvoranschlag" };
export const ZAHLUNG = { ueberweisung: "Überweisung", bar: "Bar bezahlt", ec: "Mit Karte bezahlt" };

const cfg = window.APP_CONFIG || {};
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const plusTage = (d, n) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const datum = (d) => (d ? new Date(d + "T12:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");
const euro = (cent) => (cent / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const zahl = (n) => Number(n).toLocaleString("de-DE", { maximumFractionDigits: 2 });
const cent = (v) => Math.round(Number(v || 0) * 100);

// ---------------------------------------------------------------------
//  Firmendaten
// ---------------------------------------------------------------------
export async function firmaLaden() {
  const [f] = await db.list("firma");
  return f || null;
}

export async function firmaSpeichern(daten) {
  const f = await firmaLaden();
  return f ? db.update("firma", f.id, daten) : db.insert("firma", daten);
}

// Was fehlt noch, damit eine ordnungsgemäße Rechnung entsteht (§ 14 UStG)?
export function firmaLuecken(f) {
  const fehlt = [];
  if (!f?.name) fehlt.push("Name der Werkstatt");
  if (!f?.strasse || !f?.plz_ort) fehlt.push("Anschrift");
  if (!f?.steuernummer && !f?.ust_id) fehlt.push("Steuernummer oder USt-IdNr.");
  return fehlt;
}

// ---------------------------------------------------------------------
//  Beträge (alles in Cent, damit keine Rundungsfehler entstehen)
// ---------------------------------------------------------------------
export function positionenAusAuftrag(auftrag, teile) {
  const pos = teile.map((t) => ({ text: t.bezeichnung, menge: Number(t.menge || 1), einzel: cent(t.preis) }));
  if (Number(auftrag.arbeitslohn) > 0) pos.push({ text: "Arbeitslohn", menge: 1, einzel: cent(auftrag.arbeitslohn) });
  return pos;
}

export function berechnen(positionen, { kleinunternehmer, preise_brutto, mwst_satz }) {
  const pos = positionen.map((p) => ({ ...p, gesamt: Math.round(p.menge * p.einzel) }));
  const summe = pos.reduce((s, p) => s + p.gesamt, 0);
  const satz = kleinunternehmer ? 0 : Number(mwst_satz ?? 19);
  let netto, mwst, brutto;
  if (!satz) { netto = brutto = summe; mwst = 0; }
  else if (preise_brutto) { brutto = summe; netto = Math.round(summe / (1 + satz / 100)); mwst = brutto - netto; }
  else { netto = summe; mwst = Math.round(summe * satz / 100); brutto = netto + mwst; }
  return { positionen: pos, netto, mwst, brutto, satz };
}

// ---------------------------------------------------------------------
//  Nummern: Rechnungen 2026-0001, 2026-0002 … (Stornos laufen mit),
//  Kostenvoranschläge KV-2026-001 …
// ---------------------------------------------------------------------
async function naechsteNummer(art, jahr) {
  const alle = await db.list("belege");
  if (art === "kostenvoranschlag") {
    const p = `KV-${jahr}-`;
    const max = Math.max(0, ...alle.filter((b) => b.nummer.startsWith(p)).map((b) => parseInt(b.nummer.slice(p.length), 10) || 0));
    return p + String(max + 1).padStart(3, "0");
  }
  const p = `${jahr}-`;
  const max = Math.max(0, ...alle.filter((b) => b.art !== "kostenvoranschlag" && b.nummer.startsWith(p)).map((b) => parseInt(b.nummer.slice(p.length), 10) || 0));
  return p + String(max + 1).padStart(4, "0");
}

async function mitNummerSpeichern(art, jahr, zeile) {
  // Falls zwei Geräte gleichzeitig eine Rechnung schreiben, verhindert die Datenbank
  // doppelte Nummern; dann einfach die nächste nehmen.
  for (let versuch = 0; versuch < 5; versuch++) {
    const nummer = await naechsteNummer(art, jahr);
    try {
      return await db.insert("belege", { ...zeile, nummer, daten: { ...zeile.daten, nummer } });
    } catch (e) {
      if (!/duplicate|unique/i.test(e.message)) throw e;
    }
  }
  throw new Error("Rechnungsnummer konnte nicht vergeben werden. Bitte nochmal versuchen.");
}

const firmaKopie = (f) => {
  const { id, user_id, created_at, logo, ...rest } = f || {};
  return rest;
};

/**
 * Legt eine Rechnung oder einen Kostenvoranschlag an.
 * opt: { datum, leistungsdatum, zahlung, zahlungsziel, gueltig_bis, hinweis }
 */
export async function belegErstellen({ art, auftrag, fahrzeug, kunde, teile, opt }) {
  const firma = (await firmaLaden()) || {};
  const einst = { kleinunternehmer: !!firma.kleinunternehmer, preise_brutto: firma.preise_brutto !== false, mwst_satz: firma.mwst_satz ?? 19 };
  const r = berechnen(positionenAusAuftrag(auftrag, teile), einst);
  if (!r.positionen.length) throw new Error("Der Auftrag hat noch keine Teile und keinen Arbeitslohn.");
  const d = opt.datum || heute();
  const bezahlt = art === "rechnung" && opt.zahlung && opt.zahlung !== "ueberweisung";
  const daten = {
    art, datum: d,
    leistungsdatum: opt.leistungsdatum || auftrag.datum || d,
    faellig: art === "rechnung" && !bezahlt ? plusTage(d, Number(opt.zahlungsziel ?? firma.zahlungsziel ?? 14)) : null,
    gueltig_bis: art === "kostenvoranschlag" ? opt.gueltig_bis || plusTage(d, 30) : null,
    zahlung: art === "rechnung" ? opt.zahlung || "ueberweisung" : null,
    hinweis: opt.hinweis || null,
    firma: firmaKopie(firma),
    kunde: { name: kunde?.name || "", adresse: kunde?.adresse || "" },
    fahrzeug: fahrzeug ? { kennzeichen: fahrzeug.kennzeichen, marke: fahrzeug.marke, modell: fahrzeug.modell, fin: fahrzeug.fin } : null,
    km: auftrag.km || fahrzeug?.km || null,
    auftrag: { titel: auftrag.titel, beschreibung: auftrag.beschreibung || "" },
    ...einst,
    positionen: r.positionen, netto: r.netto, mwst: r.mwst, brutto: r.brutto, satz: r.satz,
  };
  return mitNummerSpeichern(art, d.slice(0, 4), {
    art, datum: d, auftrag_id: auftrag.id, kunde_id: kunde?.id || null,
    brutto: r.brutto / 100, bezahlt_am: bezahlt ? d : null, storniert: false, daten,
  });
}

// Stornorechnung: gleiche Positionen mit negativen Beträgen, eigene Nummer.
export async function stornieren(beleg) {
  if (beleg.art !== "rechnung" || beleg.storniert) throw new Error("Diese Rechnung kann nicht storniert werden.");
  const d = heute();
  const a = beleg.daten;
  const neg = (n) => (n ? -n : 0);
  const daten = {
    ...a, art: "storno", datum: d, faellig: null, zahlung: null, hinweis: null,
    storno_zu: { nummer: beleg.nummer, datum: beleg.datum },
    positionen: a.positionen.map((p) => ({ ...p, einzel: neg(p.einzel), gesamt: neg(p.gesamt) })),
    netto: neg(a.netto), mwst: neg(a.mwst), brutto: neg(a.brutto),
  };
  const storno = await mitNummerSpeichern("storno", d.slice(0, 4), {
    art: "storno", datum: d, auftrag_id: beleg.auftrag_id, kunde_id: beleg.kunde_id, storno_von: beleg.id,
    brutto: daten.brutto / 100, bezahlt_am: null, storniert: false, daten,
  });
  await db.update("belege", beleg.id, { storniert: true });
  return storno;
}

export const dateiname = (b) => `${ART_NAME[b.art]}_${b.nummer}.pdf`.replace(/\s+/g, "_");
export const belegTitel = (b) => `${ART_NAME[b.art]} ${b.nummer}`;

// ---------------------------------------------------------------------
//  PDF
// ---------------------------------------------------------------------
let jspdfLaden;
function jsPDF() {
  jspdfLaden ||= new Promise((res, rej) => {
    if (window.jspdf) return res(window.jspdf.jsPDF);
    const s = document.createElement("script");
    s.src = "vendor/jspdf.umd.min.js";
    s.onload = () => res(window.jspdf.jsPDF);
    s.onerror = () => { jspdfLaden = null; rej(new Error("PDF-Bibliothek konnte nicht geladen werden")); };
    document.head.append(s);
  });
  return jspdfLaden;
}

function bildMasse(dataUrl) {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
    i.onerror = () => res(null);
    i.src = dataUrl;
  });
}

/** Erzeugt das PDF als Blob. logo: aktuelles Logo (Data-URL) oder null. */
export async function pdfErzeugen(beleg, logo) {
  const PDF = await jsPDF();
  return pdfBauen(PDF, beleg, logo, logo ? await bildMasse(logo) : null).output("blob");
}

// Getrennt, damit es sich auch ohne Browser (Node) testen lässt.
export function pdfBauen(PDF, beleg, logo, logoMasse) {
  const b = beleg.daten;
  const f = b.firma || {};
  const doc = new PDF({ unit: "mm", format: "a4" });
  const L = 20, R = 190, B = 297;
  const FUSS = 270;           // Ab hier beginnt die Fußzeile
  const grau = () => doc.setTextColor(110);
  const schwarz = () => doc.setTextColor(20);
  const schrift = (groesse, fett = false) => { doc.setFont("helvetica", fett ? "bold" : "normal"); doc.setFontSize(groesse); };
  const zeilen = (text, breite) => doc.splitTextToSize(String(text ?? ""), breite);
  const hoehe = (pt) => pt * 0.3528 * 1.25; // Zeilenhöhe in mm
  doc.setProperties({ title: belegTitel(beleg), author: f.name || cfg.WERKSTATT_NAME || "" });
  doc.setLineHeightFactor(1.25);

  // --- Kopf ---------------------------------------------------------
  schwarz();
  let kopfUnten = 20;
  if (logo && logoMasse) {
    const maxB = 55, maxH = 24;
    const s = Math.min(maxB / logoMasse.w, maxH / logoMasse.h);
    const w = logoMasse.w * s, hh = logoMasse.h * s;
    try { doc.addImage(logo, logo.startsWith("data:image/png") ? "PNG" : "JPEG", R - w, 14, w, hh); kopfUnten = Math.max(kopfUnten, 14 + hh); } catch {}
  }
  schrift(16, true);
  doc.text(f.name || cfg.WERKSTATT_NAME || "Werkstatt", L, 22);
  schrift(9);
  grau();
  const kontakt = [f.inhaber && f.inhaber !== f.name ? "Inh. " + f.inhaber : null, f.strasse, f.plz_ort, f.telefon && "Tel. " + f.telefon, f.email].filter(Boolean);
  doc.text(kontakt, L, 28);

  // --- Anschrift (Fenster wie DIN 5008) ---------------------------------
  schrift(7);
  grau();
  const absender = [f.name, f.strasse, f.plz_ort].filter(Boolean).join(" · ");
  doc.text(zeilen(absender, 85)[0] || "", L, 52);
  doc.setDrawColor(180);
  doc.line(L, 53.5, L + 85, 53.5);
  schrift(11);
  schwarz();
  doc.text([b.kunde?.name, ...String(b.kunde?.adresse || "").split(/\n|,\s*/)].filter(Boolean), L, 60);

  // --- Infoblock rechts ---------------------------------------------
  const info = [
    [b.art === "kostenvoranschlag" ? "Nummer" : "Rechnungs-Nr.", beleg.nummer],
    ["Datum", datum(b.datum)],
    b.art !== "kostenvoranschlag" && ["Leistungsdatum", datum(b.leistungsdatum)],
    b.fahrzeug?.kennzeichen && ["Kennzeichen", b.fahrzeug.kennzeichen],
    b.fahrzeug && (b.fahrzeug.marke || b.fahrzeug.modell) && ["Fahrzeug", [b.fahrzeug.marke, b.fahrzeug.modell].filter(Boolean).join(" ")],
    b.fahrzeug?.fin && ["FIN", b.fahrzeug.fin],
    b.km && ["km-Stand", zahl(b.km)],
  ].filter(Boolean);
  let y = 52;
  for (const [k, v] of info) {
    schrift(9); grau(); doc.text(k, 125, y);
    schrift(9, k === "Rechnungs-Nr." || k === "Nummer"); schwarz(); doc.text(String(v), R, y, { align: "right" });
    y += 5;
  }

  // --- Titel ---------------------------------------------------------
  y = Math.max(100, y + 8, kopfUnten + 8);
  schrift(15, true);
  schwarz();
  doc.text(`${ART_NAME[b.art]} ${beleg.nummer}`, L, y);
  y += 7;
  schrift(10);
  const einleitung = [];
  if (b.art === "storno") einleitung.push(`Hiermit stornieren wir die Rechnung Nr. ${b.storno_zu.nummer} vom ${datum(b.storno_zu.datum)}.`);
  else if (b.art === "kostenvoranschlag") einleitung.push("Für die folgenden Arbeiten erstellen wir Ihnen gerne diesen Kostenvoranschlag:");
  else einleitung.push("Für die ausgeführten Arbeiten berechnen wir Ihnen:");
  if (b.auftrag?.titel) einleitung.push(b.auftrag.titel);
  doc.text(zeilen(einleitung[0], R - L), L, y);
  y += hoehe(10) * zeilen(einleitung[0], R - L).length;
  if (einleitung[1]) { schrift(10, true); doc.text(zeilen(einleitung[1], R - L), L, y); y += hoehe(10) * zeilen(einleitung[1], R - L).length; }
  if (b.auftrag?.beschreibung) {
    schrift(9.5);
    grau();
    for (const z of zeilen(b.auftrag.beschreibung, R - L)) {
      if (y > FUSS - 30) { neueSeite(); }
      doc.text(z, L, y);
      y += hoehe(9.5);
    }
    schwarz();
  }
  y += 4;

  // --- Positionen ----------------------------------------------------
  const sp = { pos: L, text: L + 10, menge: 128, einzel: 158, gesamt: R };
  const tabellenKopf = () => {
    doc.setFillColor(238, 241, 245);
    doc.rect(L, y - 4.5, R - L, 7, "F");
    schrift(8.5, true);
    schwarz();
    doc.text("Pos.", sp.pos + 1, y);
    doc.text("Bezeichnung", sp.text, y);
    doc.text("Menge", sp.menge, y, { align: "right" });
    doc.text(b.satz && !b.preise_brutto ? "Einzel (netto)" : "Einzelpreis", sp.einzel, y, { align: "right" });
    doc.text("Gesamt", sp.gesamt - 1, y, { align: "right" });
    y += 7;
  };
  function neueSeite() {
    doc.addPage();
    y = 25;
  }
  tabellenKopf();
  b.positionen.forEach((p, i) => {
    schrift(9.5);
    const t = zeilen(p.text, sp.menge - sp.text - 12);
    const hz = hoehe(9.5) * t.length + 2;
    if (y + hz > FUSS - 8) { neueSeite(); tabellenKopf(); schrift(9.5); }
    schwarz();
    doc.text(String(i + 1), sp.pos + 1, y);
    doc.text(t, sp.text, y);
    doc.text(zahl(p.menge), sp.menge, y, { align: "right" });
    doc.text(euro(p.einzel), sp.einzel, y, { align: "right" });
    doc.text(euro(p.gesamt), sp.gesamt - 1, y, { align: "right" });
    y += hz;
    doc.setDrawColor(225);
    doc.line(L, y - 3.5, R, y - 3.5);
  });

  // --- Summen --------------------------------------------------------
  const summen = [];
  if (!b.satz) summen.push(["Gesamtbetrag", b.brutto, true]);
  else if (b.preise_brutto) {
    summen.push(["Gesamtbetrag", b.brutto, true], [`Nettobetrag`, b.netto], [`enthaltene MwSt. ${zahl(b.satz)} %`, b.mwst]);
  } else {
    summen.push(["Nettobetrag", b.netto], [`zzgl. MwSt. ${zahl(b.satz)} %`, b.mwst], ["Gesamtbetrag", b.brutto, true]);
  }
  if (y + summen.length * 6 + 6 > FUSS - 8) neueSeite();
  y += 2;
  for (const [k, v, fett] of summen) {
    schrift(fett ? 11 : 9.5, fett);
    schwarz();
    if (fett) { doc.setDrawColor(20); doc.line(120, y - 4.5, R, y - 4.5); }
    doc.text(k, 122, y);
    doc.text(euro(v), R - 1, y, { align: "right" });
    y += fett ? 7 : 5.5;
  }
  y += 4;

  // --- Hinweise --------------------------------------------------------
  const hinweise = [];
  if (b.kleinunternehmer) hinweise.push("Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.");
  if (b.art === "rechnung") {
    if (b.zahlung === "bar") hinweise.push(`Betrag dankend in bar erhalten am ${datum(b.datum)}.`);
    else if (b.zahlung === "ec") hinweise.push(`Betrag per Kartenzahlung erhalten am ${datum(b.datum)}.`);
    else hinweise.push(`Bitte überweisen Sie den Betrag bis zum ${datum(b.faellig)} ohne Abzug` +
      (f.iban ? " auf das unten genannte Konto" : "") + `. Verwendungszweck: Rechnung ${beleg.nummer}`);
  }
  if (b.art === "storno") hinweise.push("Ein bereits bezahlter Betrag wird erstattet bzw. verrechnet.");
  if (b.art === "kostenvoranschlag") {
    hinweise.push(`Dieser Kostenvoranschlag ist unverbindlich und gültig bis ${datum(b.gueltig_bis)}.`);
    hinweise.push("Sollten sich bei der Reparatur zusätzliche Arbeiten als nötig erweisen, sprechen wir diese vorher mit Ihnen ab.");
  }
  if (b.hinweis) hinweise.push(b.hinweis);
  if (b.art !== "storno") hinweise.push(b.art === "kostenvoranschlag" ? "Wir freuen uns auf Ihren Auftrag." : "Vielen Dank für Ihren Auftrag!");
  if (f.fusstext) hinweise.push(f.fusstext);
  schrift(9.5);
  schwarz();
  for (const absatz of hinweise) {
    for (const z of zeilen(absatz, R - L)) {
      if (y > FUSS - 6) neueSeite();
      doc.text(z, L, y);
      y += hoehe(9.5);
    }
    y += 1.5;
  }

  // --- Fußzeile auf jeder Seite ----------------------------------------
  const spalten = [
    [f.name, f.inhaber && f.inhaber !== f.name ? "Inh. " + f.inhaber : null, f.strasse, f.plz_ort],
    [f.telefon && "Tel. " + f.telefon, f.email, f.steuernummer && "Steuernr. " + f.steuernummer, f.ust_id && "USt-IdNr. " + f.ust_id],
    [f.bank, f.iban && "IBAN " + f.iban, f.bic && "BIC " + f.bic],
  ].map((s) => s.filter(Boolean));
  const seiten = doc.getNumberOfPages();
  for (let s = 1; s <= seiten; s++) {
    doc.setPage(s);
    doc.setDrawColor(200);
    doc.line(L, FUSS, R, FUSS);
    schrift(7.5);
    grau();
    spalten.forEach((zs, i) => doc.text(zs, L + i * 60, FUSS + 4.5));
    if (seiten > 1) doc.text(`Seite ${s} von ${seiten}`, R, B - 8, { align: "right" });
  }
  return doc;
}

// ---------------------------------------------------------------------
//  Teilen / Herunterladen
// ---------------------------------------------------------------------
export function pdfDatei(beleg, blob) {
  return new File([blob], dateiname(beleg), { type: "application/pdf" });
}

export const kannTeilen = (datei) => {
  try { return !!navigator.canShare?.({ files: [datei] }); } catch { return false; }
};

// Muss direkt im Klick aufgerufen werden (iPhone verlangt das), deshalb wird das PDF vorher erzeugt.
export async function pdfTeilen(beleg, datei) {
  try {
    await navigator.share({ files: [datei], title: belegTitel(beleg) });
    return true;
  } catch (e) {
    if (e.name === "AbortError") return false;
    throw e;
  }
}

export function pdfHerunterladen(datei) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(datei);
  a.download = datei.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}

export { euro, datum as belegDatum };
