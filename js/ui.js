// Gemeinsame Bausteine für alle Apps: Formatierung, Meldungen, Formular-Dialog, Bilder
import { AUFBEWAHRUNG_TAGE } from "./papierkorb.js";

const $ = (sel, el = document) => el.querySelector(sel);

// Die jeweilige App setzt zustand.render auf ihre eigene Render-Funktion
export const zustand = { dialogOffen: false, renderWartet: false, render: () => {} };
const render = () => zustand.render();
export function sperren(an) {
  zustand.dialogOffen = an;
  if (!an && zustand.renderWartet) { zustand.renderWartet = false; render(); }
}
export const pfeil = `<span class="pfeil">›</span>`;
export const leer = (text) => `<p class="leer">${h(text)}</p>`;

// ---------------------------------------------------------------------
//  Hilfsfunktionen
// ---------------------------------------------------------------------
export const h = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const money = (n) => (n == null || n === "" ? "" : Number(n).toLocaleString("de-DE", { style: "currency", currency: "EUR" }));
export const zahl = (n) => (n == null || n === "" ? "" : Number(n).toLocaleString("de-DE", { maximumFractionDigits: 2 }));
export const datum = (d) => (d ? new Date(d.length === 10 ? d + "T00:00" : d).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");
export const uhrzeit = (d) => new Date(d).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
export const wochentag = (d) => new Date(d).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
export const tagKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
export const heute = () => tagKey(new Date());
export const tageBis = (d) => Math.round((new Date(d + "T00:00") - new Date(heute() + "T00:00")) / 864e5);

export function toast(msg, fehler = false) {
  const t = document.createElement("div");
  t.className = "toast" + (fehler ? " fehler" : "");
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), fehler ? 5000 : 2500);
}

export async function versuch(fn) {
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    toast("Fehler: " + e.message, true);
  }
}

// ---------------------------------------------------------------------
//  Formular-Dialog
// ---------------------------------------------------------------------

export function formular({ titel, felder, werte = {}, speichern, loeschen, setup }) {
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.innerHTML = `
    <form class="sheet">
      <div class="sheet-kopf">
        <button type="button" class="btn-text" data-abbrechen>Abbrechen</button>
        <strong>${h(titel)}</strong>
        <button type="submit" class="btn-text stark">Speichern</button>
      </div>
      <div class="sheet-inhalt">
        ${felder.map((f) => feldHtml(f, werte[f.name])).join("")}
        ${loeschen ? `<button type="button" class="btn gefahr breit" data-loeschen>Löschen</button>` : ""}
      </div>
    </form>`;
  const form = $("form", modal);
  const schliessen = () => {
    modal.remove();
    zustand.dialogOffen = false;
    if (zustand.renderWartet) { zustand.renderWartet = false; render(); }
  };
  $("[data-abbrechen]", modal).onclick = schliessen;
  modal.addEventListener("click", (e) => e.target === modal && schliessen());
  if (loeschen) {
    $("[data-loeschen]", modal).onclick = async () => {
      if (!confirm(`In den Papierkorb verschieben?\nDu kannst es ${AUFBEWAHRUNG_TAGE} Tage lang wiederherstellen.`)) return;
      const ok = await versuch(async () => { await loeschen(); return true; });
      if (ok) toast("In den Papierkorb verschoben");
      if (ok) { schliessen(); render(); }
    };
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const daten = {};
    for (const f of felder) {
      const el = form.elements[f.name];
      if (!el) continue;
      if (f.typ === "beleg") { if (el.files?.[0]) daten[f.name] = el.files[0]; continue; }
      let v = f.typ === "checkbox" ? el.checked : el.value.trim();
      if (f.typ === "zahl") v = v === "" ? null : Number(v.replace(/\./g, "").replace(",", "."));
      else if (f.typ === "ganzzahl") v = v === "" ? null : parseInt(v.replace(/\D/g, ""), 10);
      else if (v === "") v = null;
      if (f.typ === "zahl" && v != null && isNaN(v)) return toast(`„${f.label}“ ist keine gültige Zahl`, true);
      daten[f.name] = v;
    }
    const knopf = $("[type=submit]", form);
    knopf.disabled = true;
    const ok = await versuch(async () => { await speichern(daten); return true; });
    knopf.disabled = false;
    if (ok) { schliessen(); render(); }
  };
  document.body.append(modal);
  zustand.dialogOffen = true;
  setup?.(form);
  const erstes = $("input:not([type=checkbox]),textarea", form);
  if (erstes && matchMedia("(pointer:fine)").matches) erstes.focus();
}

export function feldHtml(f, wert) {
  const id = "f_" + f.name;
  const req = f.pflicht ? "required" : "";
  const ph = f.platzhalter ? `placeholder="${h(f.platzhalter)}"` : "";
  let input;
  if (f.typ === "textarea") {
    input = `<textarea id="${id}" name="${f.name}" rows="4" ${req} ${ph}>${h(wert)}</textarea>`;
  } else if (f.typ === "select") {
    input = `<select id="${id}" name="${f.name}" ${req}>${f.optionen
      .map(([v, l]) => `<option value="${h(v)}" ${String(v) === String(wert ?? "") ? "selected" : ""}>${h(l)}</option>`)
      .join("")}</select>`;
  } else if (f.typ === "checkbox") {
    return `<label class="check"><input type="checkbox" name="${f.name}" ${wert ? "checked" : ""}> ${h(f.label)}</label>`;
  } else if (f.typ === "beleg") {
    input = `<input id="${id}" name="${f.name}" type="file" accept="image/*">`;
    return `<label class="feld" for="${id}"><span>📎 ${h(f.label)}${wert ? " · ✓ vorhanden, neues Foto ersetzt ihn" : ""}</span>${input}</label>`;
  } else {
    const typen = { zahl: 'type="text" inputmode="decimal"', ganzzahl: 'type="text" inputmode="numeric"', tel: 'type="tel"', email: 'type="email"', datum: 'type="date"', zeit: 'type="time"' };
    let v = wert ?? "";
    if (f.typ === "zahl" && v !== "") v = String(v).replace(".", ",");
    const dl = f.vorschlaege ? `list="dl_${f.name}" autocomplete="off"` : "";
    input = `<input id="${id}" name="${f.name}" ${typen[f.typ] || 'type="text"'} value="${h(v)}" ${req} ${ph} ${dl} ${f.gross ? 'style="text-transform:uppercase"' : ""}>`;
    if (f.vorschlaege) input += `<datalist id="dl_${f.name}">${f.vorschlaege.map((x) => `<option value="${h(x)}">`).join("")}</datalist>`;
  }
  return `<label class="feld${f.halb ? " halb" : ""}" for="${id}"><span>${h(f.label)}${f.pflicht ? " *" : ""}</span>${input}</label>`;
}

// ---------------------------------------------------------------------
//  Fotos
// ---------------------------------------------------------------------
export async function bildVerkleinern(datei, max = 1600) {
  const url = URL.createObjectURL(datei);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Bild konnte nicht gelesen werden"));
      i.src = url;
    });
    const f = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * f);
    c.height = Math.round(img.naturalHeight * f);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob(res, "image/jpeg", 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}
