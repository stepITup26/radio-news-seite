// Radio & Audio News – Bedienung der Seite (ohne Bibliotheken)
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const heute = new Date(); heute.setHours(0, 0, 0, 0);
  const tageZurueck = n => { const d = new Date(heute); d.setDate(d.getDate() - n); return iso(d); };
  const deDatum = s => s ? s.slice(8, 10) + "." + s.slice(5, 7) + "." + s.slice(0, 4) : "";

  // ---------- „Vor 2 Tagen“
  function alterText(datum) {
    const d = new Date(datum + "T00:00:00");
    const tage = Math.round((heute - d) / 86400000);
    if (tage <= 0) return "Heute";
    if (tage === 1) return "Vor 1 Tag";
    if (tage < 14) return `Vor ${tage} Tagen`;
    if (tage < 60) return `Vor ${Math.floor(tage / 7)} Wochen`;
    const monate = Math.floor(tage / 30);
    return monate === 1 ? "Vor 1 Monat" : `Vor ${monate} Monaten`;
  }
  $$(".karte").forEach(k => { $(".alter", k).textContent = alterText(k.dataset.datum); });

  // ---------- Text kopieren
  $$(".kopieren").forEach(b => b.addEventListener("click", async () => {
    const t = b.dataset.text;
    try { await navigator.clipboard.writeText(t); }
    catch (e) {
      const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select();
      document.execCommand("copy"); a.parentNode.removeChild(a);
    }
    const alt = b.textContent; b.textContent = "Kopiert ✓"; b.classList.add("ok");
    setTimeout(() => { b.textContent = alt; b.classList.remove("ok"); }, 1500);
  }));

  // ---------- Gemeinsamer Speicher: JSON-Datei im Freigabe-Repo (für alle), sonst nur dieser Browser
  const cfg = window.RAN_FREIGABE || {};
  const kopf = cfg.repo ? { "Authorization": `Bearer ${cfg.token}`, "Accept": "application/vnd.github+json" } : {};
  const b64enc = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, "")), c => c.charCodeAt(0)));

  function speicher(datei, lokal, wort) {
    const url = cfg.repo ? `https://api.github.com/repos/${cfg.repo}/contents/${datei}` : null;
    const st = { daten: {}, sha: null, online: !!url };
    st.laden = async () => {
      if (!url) { st.daten = JSON.parse(localStorage.getItem(lokal) || "{}"); return; }
      const r = await fetch(url + "?t=" + Date.now(), { headers: kopf, cache: "no-store" });
      if (r.status === 404) { st.daten = {}; st.sha = null; return; }
      if (!r.ok) throw new Error(`${wort} laden: HTTP ${r.status}`);
      const j = await r.json(); st.sha = j.sha; st.daten = JSON.parse(b64dec(j.content) || "{}");
    };
    st.setzen = async (id, wert, versuch = 0) => {
      if (!url) {
        if (wert) st.daten[id] = wert; else delete st.daten[id];
        localStorage.setItem(lokal, JSON.stringify(st.daten)); return;
      }
      await st.laden();                    // frischen Stand holen, damit nichts überschrieben wird
      if (wert) st.daten[id] = wert; else delete st.daten[id];
      const body = { message: `${wort}${wert ? "" : " zurückgenommen"}: ${id}`,
                     content: b64enc(JSON.stringify(st.daten, null, 1)) };
      if (st.sha) body.sha = st.sha;
      const r = await fetch(url, { method: "PUT", headers: kopf, body: JSON.stringify(body) });
      if ((r.status === 409 || r.status === 422) && versuch < 2) return st.setzen(id, wert, versuch + 1);
      if (!r.ok) throw new Error(`${wort} speichern: HTTP ${r.status}`);
      st.sha = (await r.json()).content.sha;
    };
    return st;
  }

  const fg = speicher("freigaben.json", "ran-freigaben", "Freigabe");
  const bb = speicher("bearbeitungen.json", "ran-bearbeitungen", "Bearbeitung");
  const api = fg.online;

  function zeigeFreigaben() {
    $$(".karte").forEach(k => {
      const f = fg.daten[k.dataset.id];
      $(".freigabe-box", k).checked = !!f;
      $(".freigabe-badge", k).hidden = !f;
      $(".freigabe-info", k).textContent = f && f.am ? ` (am ${deDatum(f.am.slice(0, 10))})` : "";
      k.classList.toggle("freigegeben", !!f);
    });
  }

  $$(".freigabe-box").forEach(box => box.addEventListener("change", async () => {
    const k = box.closest(".karte"), id = k.dataset.id;
    box.disabled = true;
    try {
      await fg.setzen(id, box.checked ? { am: new Date().toISOString() } : null);
    } catch (e) {
      box.checked = !box.checked;
      alert("Die Freigabe konnte nicht gespeichert werden. Bitte später erneut versuchen.\n\n" + e.message);
    }
    box.disabled = false; zeigeFreigaben(); filtern();
  }));

  const hinweis = $("#speicher-hinweis");
  if (hinweis) hinweis.textContent = api ? "" : "· Freigaben und Bearbeitungen werden nur in diesem Browser gespeichert.";

  // ---------- Texte bearbeiten (nur Karten mit Text)
  const klartext = w => [w.ueberschrift, w.unterzeile].filter(Boolean).join("\n") + "\n\n" + w.text;
  const woerter = t => (t.trim().match(/\S+/g) || []).length;
  const textKarten = $$('.karte[data-art="text"]');
  textKarten.forEach(k => {
    k._original = { ueberschrift: $(".ueberschrift", k).textContent, unterzeile: $(".unterzeile", k).textContent,
                    text: $(".text", k).textContent, such: k.dataset.such };
  });

  function zeigeInhalt(k, w) {
    $(".ueberschrift", k).textContent = w.ueberschrift;
    const u = $(".unterzeile", k); u.textContent = w.unterzeile || ""; u.hidden = !w.unterzeile;
    $(".text", k).textContent = w.text;
    $(".kopieren", k).dataset.text = klartext(w);
  }

  function zeigeBearbeitungen() {
    textKarten.forEach(k => {
      if (k.classList.contains("in-bearbeitung")) return;   // offenen Editor nicht überschreiben
      const b = bb.daten[k.dataset.id];
      zeigeInhalt(k, b || k._original);
      k.dataset.such = b ? norm([b.ueberschrift, b.unterzeile || "", b.text].join(" ")) + " " + k._original.such
                         : k._original.such;
      const badge = $(".bearbeitet-badge", k);
      badge.hidden = !b;
      badge.textContent = b ? `bearbeitet am ${deDatum((b.am || "").slice(0, 10))}` : "";
      badge.title = b ? "Text wurde auf der Seite geändert. Das Original lässt sich über „Bearbeiten“ wiederherstellen." : "";
      k.classList.toggle("bearbeitet", !!b);
    });
  }

  function editorOeffnen(k) {
    const eigen = bb.daten[k.dataset.id], w = eigen || k._original;
    const ed = document.createElement("div"); ed.className = "editor";
    ed.innerHTML = `<label>Überschrift<input class="e-ue"></label>
      <label>Unterzeile<input class="e-uz"></label>
      <label>Text<textarea class="e-text"></textarea></label>
      <div class="knoepfe"><button type="button" class="speichern">Speichern</button>
      <button type="button" class="abbrechen">Abbrechen</button>
      ${eigen ? '<button type="button" class="original">Original wiederherstellen</button>' : ""}
      <span class="woerter"></span></div>`;
    $(".e-ue", ed).value = w.ueberschrift; $(".e-uz", ed).value = w.unterzeile || ""; $(".e-text", ed).value = w.text;
    const zaehlen = () => { $(".woerter", ed).textContent = `${woerter($(".e-text", ed).value)} Wörter (Ziel 70–130)`; };
    $(".e-text", ed).addEventListener("input", zaehlen); zaehlen();
    [".ueberschrift", ".unterzeile", ".text"].forEach(s => { $(s, k).hidden = true; });
    $(".text", k).after(ed);
    k.classList.add("in-bearbeitung"); $(".bearbeiten", k).disabled = true;

    const schliessen = () => {
      ed.parentNode.removeChild(ed);
      k.classList.remove("in-bearbeitung"); $(".bearbeiten", k).disabled = false;
      $(".ueberschrift", k).hidden = false; $(".text", k).hidden = false;
      zeigeBearbeitungen(); filtern();
    };
    const sichern = async wert => {
      $$("button", ed).forEach(b => { b.disabled = true; });
      try { await bb.setzen(k.dataset.id, wert); schliessen(); }
      catch (e) {
        $$("button", ed).forEach(b => { b.disabled = false; });
        alert("Die Änderung konnte nicht gespeichert werden. Bitte später erneut versuchen.\n\n" + e.message);
      }
    };
    $(".abbrechen", ed).addEventListener("click", schliessen);
    $(".speichern", ed).addEventListener("click", () => {
      const neu = { ueberschrift: $(".e-ue", ed).value.trim(), unterzeile: $(".e-uz", ed).value.trim(),
                    text: $(".e-text", ed).value.trim() };
      if (!neu.ueberschrift || !neu.text) { alert("Überschrift und Text dürfen nicht leer sein."); return; }
      const o = k._original;
      const gleich = neu.ueberschrift === o.ueberschrift && neu.unterzeile === (o.unterzeile || "") && neu.text === o.text;
      sichern(gleich ? null : { ...neu, am: new Date().toISOString() });
    });
    const orig = $(".original", ed);
    if (orig) orig.addEventListener("click", () => {
      if (confirm("Änderungen verwerfen und den ursprünglichen Text wiederherstellen?")) sichern(null);
    });
    $(".e-text", ed).focus();
  }
  textKarten.forEach(k => $(".bearbeiten", k).addEventListener("click", () => editorOeffnen(k)));

  // ---------- Filter (nur auf der News-Seite)
  const zustand = { zeit: "woche", rubrik: "" };
  function filtern() {
    if (!$(".filterleiste")) return;
    const text = norm($("#suche").value).split(/\s+/).filter(Boolean);
    const von = $("#von").value, bis = $("#bis").value, ff = $("#freigabefilter").value, art = $("#artfilter").value;
    const ab = { heute: tageZurueck(0), woche: tageZurueck(6), monat: tageZurueck(29), alle: "" }[zustand.zeit];
    let n = 0;
    $$(".karte").forEach(k => {
      const d = k.dataset.datum, frei = !!fg.daten[k.dataset.id];
      const ok = (!ab || d >= ab)
        && (!zustand.rubrik || k.dataset.rubrik === zustand.rubrik)
        && (!von || d >= von) && (!bis || d <= bis)
        && (!ff || (ff === "frei") === frei)
        && (!art || k.dataset.art === art)
        && text.every(w => k.dataset.such.includes(w));
      k.hidden = !ok; if (ok) n++;
    });
    $("#anzahl").textContent = n === 1 ? "1 Meldung" : `${n} Meldungen`;
    $("#leer").hidden = n > 0;
  }

  function zeitAuf(wert) {
    zustand.zeit = wert;
    $$('.reiter[data-gruppe="zeit"] button').forEach(x => x.classList.toggle("aktiv", x.dataset.wert === wert));
  }
  $$(".reiter").forEach(gruppe => gruppe.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    $$("button", gruppe).forEach(x => x.classList.toggle("aktiv", x === b));
    zustand[gruppe.dataset.gruppe] = b.dataset.wert;
    if (gruppe.dataset.gruppe === "zeit") { $("#von").value = ""; $("#bis").value = ""; }
    filtern();
  }));
  ["#suche", "#freigabefilter", "#artfilter"].forEach(s => $(s) && $(s).addEventListener("input", filtern));
  ["#von", "#bis"].forEach(s => $(s) && $(s).addEventListener("input", () => {
    if ($("#von").value || $("#bis").value) zeitAuf("alle");   // eigener Zeitraum ersetzt die Reiter
    filtern();
  }));
  const reset = $("#zuruecksetzen");
  if (reset) reset.addEventListener("click", () => {
    $("#suche").value = ""; $("#von").value = ""; $("#bis").value = ""; $("#freigabefilter").value = ""; $("#artfilter").value = "";
    zeitAuf("woche"); zustand.rubrik = "";
    $$('.reiter[data-gruppe="rubrik"] button').forEach(x => x.classList.toggle("aktiv", x.dataset.wert === ""));
    filtern();
  });

  function aktualisieren() {
    return Promise.all([fg.laden(), bb.laden()]).then(() => { zeigeFreigaben(); zeigeBearbeitungen(); filtern(); })
      .catch(e => { if (hinweis) hinweis.textContent = "· Freigaben/Bearbeitungen konnten nicht geladen werden (" + e.message + ")."; });
  }
  filtern();
  aktualisieren();
  // Zurück im Tab: Freigaben anderer Personen nachladen
  document.addEventListener("visibilitychange", () => { if (!document.hidden && api) aktualisieren(); });
})();
