// Eigenständige Geld-App. Nutzt dieselben Bausteine wie der Geld-Tab der Werkstatt-App (../js/geld.js).
import { db, DEMO } from "../js/db.js";
import { zustand, h, datum, uhrzeit, toast, versuch, leer, pfeil } from "../js/ui.js";
import { geldKonfigurieren, aboBuchen, geldHinweise, viewGeld, viewBuchungen, viewRechnungen, viewAbos, viewKasse } from "../js/geld.js";
import { wiederherstellen, endgueltigLoeschen, tageUebrig, aufraeumen, AUFBEWAHRUNG_TAGE } from "../js/papierkorb.js";
import { sicherungErstellen, sicherungEinspielen, letzteSicherung } from "../js/sicherung.js";

const cfg = window.APP_CONFIG || {};
const NAME = cfg.NAME || "Geld";
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

geldKonfigurieren({
  werkstatt: false,
  reiter: false,
  kategorienAus: [
    "Material", "Werkzeug & Geräte", "Lebensmittel", "Essen & Trinken", "Wohnen & Miete", "Strom, Gas, Wasser",
    "Versicherung", "Auto & Tanken", "Telefon & Internet", "Abos & Software", "Büro", "Kleidung", "Gesundheit",
    "Freizeit", "Geschenke", "Steuern & Abgaben", "Bank & Gebühren", "Privatentnahme", "Sonstiges",
  ],
  kategorienEin: ["Rechnung / Auftrag", "Gehalt / Lohn", "Verkauf", "Erstattung", "Geschenk", "Privateinlage", "Sonstiges"],
});

function sicherungsErinnerung() {
  const l = letzteSicherung();
  const tage = l ? Math.floor((Date.now() - new Date(l)) / 864e5) : null;
  if (tage !== null && tage < 30) return "";
  return `<a class="hinweis-karte" href="#/mehr">💾 ${tage === null ? "Auf diesem Gerät wurde noch keine Datensicherung gemacht." : `Letzte Datensicherung vor ${tage} Tagen.`} <b>Jetzt sichern ›</b></a>`;
}

function fortschrittsAnzeige() {
  const info = document.createElement("div");
  info.className = "toast";
  document.body.append(info);
  zustand.dialogOffen = true;
  return { setzen: (t) => (info.textContent = t), fertig: () => { info.remove(); zustand.dialogOffen = false; } };
}

const PK_SYMBOL = { buchung: "💶", rechnung: "🧾", abo: "🔁" };
const PK_NAME = { buchung: "Buchung", rechnung: "Rechnung", abo: "Abo" };

async function viewMehr() {
  const papierkorb = await db.list("papierkorb", { order: "created_at", asc: false });
  const l = letzteSicherung();
  return {
    titel: "Mehr",
    html: `
      <h2>Datensicherung</h2>
      <div class="karte text-block">
        <p>Lädt <b>alle Daten</b> als ZIP-Datei herunter: Buchungen, Rechnungen, Abos und auf Wunsch alle Beleg-Fotos.
        Darin ist auch jede Tabelle als Excel-Datei (CSV). <b>Empfehlung: einmal im Monat</b> sichern und auf einen USB-Stick oder in eine Cloud kopieren.</p>
        <p class="leise">Letzte Sicherung auf diesem Gerät: <b>${l ? datum(l) + ", " + uhrzeit(l) + " Uhr" : "noch nie"}</b></p>
        <button class="btn primaer breit" data-sichern="1">💾 Sicherung mit Belegen herunterladen</button>
        <button class="btn breit" data-sichern="0">Nur Daten, ohne Belege (kleine Datei)</button>
      </div>

      <h2>Sicherung einspielen</h2>
      <div class="karte text-block">
        <p>Stellt alle Daten aus einer Sicherungsdatei wieder her. Auch eine Sicherung der Werkstatt-App geht: Dann werden nur deren Geld-Daten übernommen.</p>
        <label class="btn breit">📂 Sicherungsdatei auswählen …<input type="file" accept=".zip,application/zip" hidden data-einspielen></label>
      </div>

      <h2>Papierkorb (${papierkorb.length})
        ${papierkorb.length ? `<button class="btn klein gefahr" data-leeren>Leeren</button>` : ""}</h2>
      <div class="karte liste">
        ${papierkorb.map((e) => `
          <div class="zeile pk">
            <div class="avatar">${PK_SYMBOL[e.typ] || "?"}</div>
            <div class="inhalt">
              <strong>${h(e.titel || PK_NAME[e.typ])}</strong>
              <small>${PK_NAME[e.typ] || ""} · gelöscht ${datum(e.created_at)} · noch ${tageUebrig(e)} Tage</small>
            </div>
            <button class="btn klein" data-zurueck="${e.id}">Wiederherstellen</button>
          </div>`).join("") || leer(`Leer. Gelöschtes bleibt hier ${AUFBEWAHRUNG_TAGE} Tage, danach wird es endgültig entfernt.`)}
      </div>

      <h2>Konto</h2>
      <div class="karte liste">
        <button class="zeile knopf-zeile" data-abmelden><div class="inhalt"><strong>Abmelden</strong>
          <small>${DEMO ? "Demo-Modus – Daten nur in diesem Browser" : "Angemeldet – Daten werden synchronisiert"}</small></div>${pfeil}</button>
      </div>`,
    nachher(root) {
      $$("[data-sichern]", root).forEach((b) => (b.onclick = async () => {
        const f = fortschrittsAnzeige();
        const r = await versuch(() => sicherungErstellen({ mitFotos: b.dataset.sichern === "1", fortschritt: f.setzen }));
        f.fertig();
        if (r) {
          toast(`Gespeichert: ${r.name} (${(r.groesse / 1048576).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB)`);
          if (r.fehlend) toast(`${r.fehlend} Beleg(e) konnten nicht geladen werden`, true);
          render();
        }
      }));
      const inp = $("[data-einspielen]", root);
      inp.onchange = async () => {
        const datei = inp.files[0];
        inp.value = "";
        if (!datei || !confirm(`Sicherung „${datei.name}“ einspielen?`)) return;
        const f = fortschrittsAnzeige();
        const r = await versuch(() => sicherungEinspielen(datei, f.setzen));
        f.fertig();
        if (r) {
          const a = r.anzahl;
          alert(`Sicherung vom ${datum(r.erstellt)} eingespielt:\n\n${a.buchungen || 0} Buchungen\n${a.rechnungen || 0} Rechnungen\n${a.abos || 0} Abos`);
          render();
        }
      };
      $$("[data-zurueck]", root).forEach((b) => (b.onclick = () => versuch(async () => {
        b.disabled = true;
        const e = papierkorb.find((x) => x.id === b.dataset.zurueck);
        await wiederherstellen(e);
        toast(`„${e.titel || PK_NAME[e.typ]}“ wiederhergestellt`);
        render();
      })));
      const leeren = $("[data-leeren]", root);
      if (leeren) leeren.onclick = () => versuch(async () => {
        if (!confirm("Papierkorb endgültig leeren? Das kann nicht rückgängig gemacht werden.")) return;
        for (const e of papierkorb) await endgueltigLoeschen(e);
        render();
      });
      $("[data-abmelden]", root).onclick = () => confirm("Abmelden?") && db.signOut().then(() => location.reload());
    },
  };
}

// ---------------------------------------------------------------------
//  Router
// ---------------------------------------------------------------------
async function viewStart() {
  const [v, hinweise] = await Promise.all([viewGeld(), geldHinweise().catch(() => "")]);
  return { ...v, titel: NAME, html: sicherungsErinnerung() + hinweise + v.html };
}
const ROUTEN = { geld: viewStart, buchungen: viewBuchungen, rechnungen: viewRechnungen, abos: viewAbos, kasse: viewKasse, mehr: viewMehr };

let renderNr = 0;
let letzteRoute = "";
async function render() {
  const [, name = "geld"] = location.hash.split("/");
  const view = ROUTEN[name] || viewStart;
  const nr = ++renderNr;
  const v = await versuch(() => view());
  if (!v || nr !== renderNr) return;
  const neueSeite = location.hash !== letzteRoute;
  letzteRoute = location.hash;
  const scroll = window.scrollY;
  document.title = v.titel === NAME ? NAME : `${v.titel} · ${NAME}`;
  $("#titel").textContent = v.titel;
  $("#zurueck").hidden = true;
  const akt = $("#aktion");
  akt.hidden = !v.aktion;
  if (v.aktion) { akt.textContent = v.aktion[0]; akt.onclick = v.aktion[1]; }
  $$("nav.tabs a").forEach((a) => a.classList.toggle("aktiv", a.dataset.tab === (ROUTEN[name] ? name : "geld")));
  const main = $("#inhalt");
  main.innerHTML = v.html;
  await v.nachher?.(main);
  window.scrollTo(0, neueSeite ? 0 : scroll);
}
zustand.render = () => render();

// ---------------------------------------------------------------------
//  Start & Login
// ---------------------------------------------------------------------
function loginZeigen() {
  $("#login").hidden = false;
  $("#app").hidden = true;
  const form = $("#login form");
  if (DEMO) {
    $("#login-felder").hidden = true;
    $("#demo-hinweis").hidden = false;
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const knopf = $("button", form);
    knopf.disabled = true;
    const ok = await versuch(async () => { await db.signIn(form.email.value.trim(), form.passwort.value); return true; });
    knopf.disabled = false;
    if (ok) appStarten();
  };
}

let gestartet = false;
function appStarten() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  $("#demo-banner").hidden = !DEMO;
  if (gestartet) return render();
  gestartet = true;
  window.addEventListener("hashchange", render);
  aufraeumen().catch(console.error);
  aboBuchen().catch(console.error);
  let timer;
  db.onChange(() => {
    clearTimeout(timer);
    timer = setTimeout(() => (zustand.dialogOffen || $(".lightbox") ? (zustand.renderWartet = true) : render()), 400);
  });
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && !zustand.dialogOffen && render());
  render();
}

(async () => {
  $("#app-name").textContent = NAME;
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
  db.onAuth((session) => { if (!session && gestartet) location.reload(); });
  (await db.session()) ? appStarten() : loginZeigen();
})();
