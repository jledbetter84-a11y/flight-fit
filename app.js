/* Pine & Chain: scorecard, round history, UDisc import, backup. Everything is stored on this device. */
(() => {
  "use strict";

  // ---------- Storage ----------
  const KEY = "pinechain.v1";
  const blank = () => ({ v: 1, players: [], layouts: {}, rounds: [], active: null, lastPlayers: [], settings: { units: "ft", wake: true }, courses: {}, favs: [], near: null, throws: [] });
  let db;
  try { db = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || "null") || {}); } catch (e) { db = blank(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast("Couldn’t save. Your phone may be out of space."); } };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  db.settings = Object.assign({ units: "ft", wake: true }, db.settings || {});
  ["courses"].forEach(k => { if (!db[k] || typeof db[k] !== "object") db[k] = {}; });
  ["favs", "throws"].forEach(k => { if (!Array.isArray(db[k])) db[k] = []; });
  const G = window.PCGeo;
  G.setUnits(db.settings.units);

  // In-page confirm, since some browsers and frames block the built-in one.
  function ask(msg, yes, danger) {
    return new Promise(done => {
      const box = document.createElement("div"); box.className = "ask";
      box.innerHTML = `<div class="askcard" role="alertdialog" aria-modal="true" aria-labelledby="askmsg"><p id="askmsg"></p><div class="askrow"><button type="button" class="btn" data-a="0">Cancel</button><button type="button" class="btn ${danger ? "danger" : "primary"}" data-a="1"></button></div></div>`;
      box.querySelector("#askmsg").textContent = msg; box.querySelector('[data-a="1"]').textContent = yes;
      const end = v => { box.remove(); document.removeEventListener("keydown", key); done(v); };
      const key = e => { if (e.key === "Escape") end(false); };
      box.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b) end(b.dataset.a === "1"); else if (e.target === box) end(false); });
      document.addEventListener("keydown", key); document.body.appendChild(box); box.querySelector('[data-a="1"]').focus();
    });
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lk = (course, layout) => (course.trim().toLowerCase() + "||" + (layout || "").trim().toLowerCase());

  // ---------- Light and dark ----------
  // Dark unless someone picks light. index.html applies the saved choice before the page paints.
  const root = document.documentElement;
  const themeLabel = () => $("#themeBtn").setAttribute("aria-label", root.dataset.theme === "light" ? "Switch to dark mode" : "Switch to light mode");
  $("#themeBtn").addEventListener("click", () => {
    if (root.dataset.theme === "light") delete root.dataset.theme; else root.dataset.theme = "light";
    try { localStorage.setItem("pc.theme", root.dataset.theme || "dark"); } catch (e) {}
    themeLabel();
  });
  themeLabel();

  // ---------- Players ----------
  function playerByName(name) {
    const n = name.trim(); if (!n) return null;
    let p = db.players.find(x => x.name.toLowerCase() === n.toLowerCase());
    if (!p) { p = { id: uid(), name: n }; db.players.push(p); }
    return p;
  }
  const pname = id => (db.players.find(p => p.id === id) || {}).name || "Player";

  // ---------- Score math ----------
  const played = (r, pid) => (r.scores[pid] || []).map((s, i) => [s, r.pars[i] ?? 3]).filter(([s]) => s != null && s > 0);
  const total = (r, pid) => played(r, pid).reduce((a, [s]) => a + s, 0);
  function toPar(r, pid) {
    const pl = played(r, pid);
    if (!pl.length) return null;
    if (r.parTotal != null && pl.length === r.pars.length) return total(r, pid) - r.parTotal;
    return pl.reduce((a, [s, p]) => a + s - p, 0);
  }
  const fmtPar = n => n == null ? "n/a" : n === 0 ? "E" : (n > 0 ? "+" + n : "−" + Math.abs(n));
  const parClass = n => n == null ? "" : n < 0 ? "under" : n > 0 ? "over" : "even";
  function scoreKind(s, p) {
    if (s == null) return "";
    const d = s - p;
    if (s === 1) return "ace";
    return d <= -2 ? "eagle" : d === -1 ? "birdie" : d === 0 ? "par" : d === 1 ? "bogey" : "double";
  }
  const dateStr = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); };
  const dayStr = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); };

  // ---------- Toast ----------
  let tt = 0;
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // A tap you can feel. Android uses vibrate; iPhone Safari gives a light tick when a switch is toggled.
  let hapLab = null;
  function feel(n = 1) {
    try {
      if (navigator.vibrate) { navigator.vibrate(n > 1 ? [12, 50, 12] : 8); return; }
      if (!hapLab) {
        hapLab = document.createElement("label"); hapLab.className = "hap"; hapLab.setAttribute("aria-hidden", "true");
        const i = document.createElement("input"); i.type = "checkbox"; i.setAttribute("switch", ""); i.tabIndex = -1;
        hapLab.appendChild(i); document.body.appendChild(hapLab);
      }
      hapLab.click();
    } catch (e) {}
  }
  function countUp(el, end, fmt, delay = 0, dur = 650) {
    if (calm() || !isFinite(end) || !end) return;
    const t0 = performance.now() + delay;
    el.setAttribute("aria-label", fmt(end));
    const tick = now => { if (now < t0) { requestAnimationFrame(tick); return; } const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(end * e); if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 3200); }

  // ---------- Routing ----------
  const views = ["play", "courses", "course", "rounds", "round", "bag"];
  const tabOf = { round: "rounds", course: "courses" };
  let routed = false, swipeBack = false;
  window.addEventListener("popstate", e => { swipeBack = !!e.hasUAVisualTransition; });
  function route() {
    const go = () => routeNow();
    const next = (location.hash || "#play").slice(1).split("/")[0];
    const same = (views.includes(next) ? next : "play") === document.body.dataset.view;
    const skip = swipeBack; swipeBack = false;
    if (routed && !same && !skip && document.startViewTransition && !calm()) {
      const order = ["play", "courses", "course", "rounds", "round", "bag"];
      document.documentElement.dataset.dir = order.indexOf(next) < order.indexOf(document.body.dataset.view) ? "back" : "fwd";
      try { const t = document.startViewTransition(go); [t.ready, t.finished, t.updateCallbackDone].forEach(q => q && q.catch(() => {})); } catch (e) { go(); }
    }
    else go();
    routed = true;
  }
  function routeNow() {
    const h = (location.hash || "#play").slice(1);
    if (h.startsWith("layout=")) {
      history.replaceState(null, "", location.pathname + "#courses");
      takeLayout(h.slice(7)).then(id => { if (id) location.hash = "#course/" + encodeURIComponent(id); });
      return routeNow();
    }
    const [name, arg] = h.split("/");
    const v = views.includes(name) ? name : "play";
    views.forEach(x => { $("#view-" + x).hidden = x !== v; });
    document.querySelectorAll(".tabs a").forEach(a => a.setAttribute("aria-current", (a.dataset.tab === (tabOf[v] || v)) ? "page" : "false"));
    document.body.dataset.view = v;
    if (v !== "play") stopLive();
    if (v === "play") renderPlay();
    if (v === "courses") renderCourses();
    if (v === "course") renderCourse(decodeURIComponent(arg || ""));
    if (v === "rounds") { renderRounds(); renderSettings(); }
    if (v === "round") renderRoundDetail(arg);
    if (v === "bag") { renderThrows(); if (window.FlightTool) window.FlightTool.render(); }
    renderBar();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  function renderBar() {
    const r = active();
    $("#barCtx").textContent = !r ? "" : document.body.dataset.view !== "play" ? `Hole ${ui.hole + 1} in progress` : "";
    $("#roundMenu").hidden = !r || document.body.dataset.view !== "play";
    $("#barCtx").onclick = r ? () => { location.hash = "#play"; } : null;
  }

  // ---------- Setup ----------
  const setup = { holes: 18, custom: false, players: [], courseId: null, track: false };
  function initSetup() {
    const last = (db.lastPlayers || []).filter(id => db.players.some(p => p.id === id));
    setup.players = last.length ? last.slice() : [];
  }
  function renderSetup() {
    // Courses and layouts the user has played.
    const courses = [...new Set(Object.values(db.layouts).map(l => l.course))].sort((a, b) => a.localeCompare(b));
    $("#courseList").innerHTML = courses.map(c => `<option value="${esc(c)}">`).join("");
    updateLayoutHint();
    document.querySelectorAll("#holes button").forEach(b => b.setAttribute("aria-pressed", String(setup.custom ? b.dataset.v === "custom" : +b.dataset.v === setup.holes)));
    $("#holesCustom").hidden = !setup.custom;
    $("#playerList").innerHTML = setup.players.length ? setup.players.map((id, i) => `
      <li><span class="pos">${i + 1}</span><span class="pn">${esc(pname(id))}</span>
        <span class="pact">
          <button type="button" class="icon" data-up="${i}" aria-label="Move ${esc(pname(id))} up" ${i ? "" : "disabled"}>&uarr;</button>
          <button type="button" class="icon" data-rm="${i}" aria-label="Remove ${esc(pname(id))}">&times;</button>
        </span></li>`).join("") : `<li class="none">Add at least one player.</li>`;
    const others = db.players.filter(p => !setup.players.includes(p.id));
    $("#knownPlayers").innerHTML = others.length ? others.slice(0, 12).map(p => `<button type="button" class="chip" data-add="${p.id}">+ ${esc(p.name)}</button>`).join("") : "";
  }
  function updateLayoutHint() {
    const course = $("#course").value.trim();
    const lays = Object.values(db.layouts).filter(l => l.course.toLowerCase() === course.toLowerCase());
    $("#layoutList").innerHTML = lays.filter(l => l.layout).map(l => `<option value="${esc(l.layout)}">`).join("");
    const L = course ? db.layouts[lk(course, $("#layout").value)] : null;
    if (L) {
      const pt = L.pars.reduce((a, b) => a + b, 0);
      $("#layoutHint").textContent = `Saved layout: ${L.pars.length} holes, par ${pt}. Pars carry over from last time.`;
      if (!setup.custom && L.pars.length !== setup.holes) { setup.holes = L.pars.length; if (![9, 18].includes(setup.holes)) { setup.custom = true; $("#holesCustom").value = setup.holes; } }
    } else $("#layoutHint").textContent = course ? "New layout. Every hole starts at par 3 and you can change it as you play." : "";
  }
  $("#course").addEventListener("input", () => {
    const c = setup.courseId && db.courses[setup.courseId];
    if (c && c.name.toLowerCase() !== $("#course").value.trim().toLowerCase()) setup.courseId = null;
    updateLayoutHint(); renderSetupHolesOnly();
  });
  $("#trackStats").addEventListener("change", e => { setup.track = e.target.checked; });
  $("#layout").addEventListener("input", () => { updateLayoutHint(); renderSetupHolesOnly(); });
  function renderSetupHolesOnly() {
    document.querySelectorAll("#holes button").forEach(b => b.setAttribute("aria-pressed", String(setup.custom ? b.dataset.v === "custom" : +b.dataset.v === setup.holes)));
    $("#holesCustom").hidden = !setup.custom;
  }
  $("#holes").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.v === "custom") { setup.custom = true; setup.holes = +$("#holesCustom").value || 21; }
    else { setup.custom = false; setup.holes = +b.dataset.v; }
    renderSetupHolesOnly();
    if (setup.custom) $("#holesCustom").focus();
  });
  $("#holesCustom").addEventListener("input", e => { setup.holes = Math.max(1, Math.min(36, +e.target.value || 1)); });
  function addTyped() {
    const v = $("#newPlayer").value.trim(); if (!v) return;
    const p = playerByName(v); save();
    if (!setup.players.includes(p.id)) setup.players.push(p.id);
    $("#newPlayer").value = ""; renderSetup(); $("#newPlayer").focus();
  }
  $("#addPlayer").addEventListener("click", addTyped);
  $("#newPlayer").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } });
  $("#playerList").addEventListener("click", e => {
    const up = e.target.closest("[data-up]"), rm = e.target.closest("[data-rm]");
    if (up) { const i = +up.dataset.up; [setup.players[i - 1], setup.players[i]] = [setup.players[i], setup.players[i - 1]]; renderSetup(); }
    if (rm) { setup.players.splice(+rm.dataset.rm, 1); renderSetup(); }
  });
  $("#knownPlayers").addEventListener("click", e => { const b = e.target.closest("[data-add]"); if (b) { setup.players.push(b.dataset.add); renderSetup(); } });
  $("#setupForm").addEventListener("submit", e => {
    e.preventDefault();
    if ($("#newPlayer").value.trim()) addTyped();
    const course = $("#course").value.trim();
    if (!course) { $("#course").focus(); return; }
    if (!setup.players.length) { toast("Add at least one player."); $("#newPlayer").focus(); return; }
    startRound({ course, layout: $("#layout").value.trim(), holes: setup.holes, players: setup.players.slice(), courseId: setup.courseId, track: setup.track });
  });

  // Fill the setup form for a mapped course.
  function pickCourse(c) {
    setup.courseId = c.id;
    $("#course").value = c.name;
    const n = (c.map && c.map.holes.length) || c.holes;
    if (n && !db.layouts[lk(c.name, $("#layout").value)]) {
      if ([9, 18].includes(n)) { setup.custom = false; setup.holes = n; } else { setup.custom = true; setup.holes = n; $("#holesCustom").value = n; }
    }
    updateLayoutHint(); renderSetupHolesOnly();
  }

  function startRound({ course, layout, holes, players, courseId, track }) {
    if (!courseId) { const m = Object.values(db.courses).find(c => c.name.toLowerCase() === course.toLowerCase()); if (m) courseId = m.id; }
    const L = db.layouts[lk(course, layout)];
    const mapped = courseId && db.courses[courseId] && db.courses[courseId].map ? db.courses[courseId].map.holes : [];
    const parAt = i => (L && L.pars[i]) || ((mapped.find(h => h.n === i + 1) || {}).par) || 3;
    const pars = L && L.pars.length === holes ? L.pars.slice() : Array.from({ length: holes }, (_, i) => parAt(i));
    const r = { id: uid(), course, layout, pars, players, scores: Object.fromEntries(players.map(id => [id, Array(holes).fill(null)])), start: new Date().toISOString(), end: null, source: "app" };
    if (courseId) r.courseId = courseId;
    if (track) { r.track = true; r.stats = Object.fromEntries(players.map(id => [id, Array.from({ length: holes }, () => ({ fw: null, c1: null, ob: 0 }))])); }
    db.rounds.unshift(r); db.active = r.id; db.lastPlayers = players.slice();
    if (location.hash !== "#play" && location.hash !== "") location.hash = "#play";
    save(); ui.hole = 0; renderPlay(); window.scrollTo(0, 0);
    if (courseId && !(db.courses[courseId] && db.courses[courseId].map)) loadCourseMap(courseId).then(() => { if (active()) renderPlay(); }).catch(() => {});
  }

  // ---------- Live round ----------
  const ui = { hole: 0, filterPlayer: null, filterCourse: "" };
  const active = () => db.rounds.find(r => r.id === db.active) || null;

  function renderPlay() {
    const r = active();
    $("#setup").hidden = !!r || !!ui.summary;
    $("#live").hidden = !r;
    $("#summary").hidden = !ui.summary || !!r;
    if (ui.summary && !r) { stopLive(); renderSummary(); return; }
    if (!r) {
      stopLive(); if (!setup.players.length) initSetup(); renderSetup(); renderNearHero();
      if (ui.pick && db.courses[ui.pick]) { const c = db.courses[ui.pick]; ui.pick = null; pickCourse(c); setTimeout(() => $("#setupForm").scrollIntoView({ block: "start" }), 30); }
      return;
    }
    startLive();
    if (ui.hole >= r.pars.length) ui.hole = r.pars.length - 1;
    const h = ui.hole, par = r.pars[h];
    const hn = $("#holeNo");
    hn.textContent = h + 1;
    if (ui.shown && ui.shown.id === r.id && ui.shown.h !== h) { hn.classList.remove("in-n", "in-p"); void hn.offsetWidth; hn.classList.add(h > ui.shown.h ? "in-n" : "in-p"); }
    ui.shown = { id: r.id, h };
    $("#holeOf").textContent = `of ${r.pars.length}`;
    $("#holeMap").dataset.course = r.course || "";
    $("#parVal").textContent = par;
    $("#liveWhere").textContent = r.layout || "";
    renderBar();
    $("#strip").innerHTML = r.pars.map((p, i) => {
      const done = r.players.every(id => r.scores[id][i] != null);
      return `<button type="button" data-hole="${i}" class="${i === h ? "cur" : ""} ${done ? "done" : ""}" aria-label="Hole ${i + 1}${done ? ", scored" : ""}" ${i === h ? 'aria-current="step"' : ""}>${i + 1}</button>`;
    }).join("");
    const cur = $("#strip .cur"); if (cur) cur.scrollIntoView({ block: "nearest", inline: "center" });
    $("#scores").innerHTML = r.players.map(id => {
      const s = r.scores[id][h], tp = toPar(r, id);
      const shown = s ?? par;
      return `<li class="${s == null ? "unset" : ""}">
        <div class="srow">
          <div class="who"><span class="pn">${esc(pname(id))}</span><span class="tp ${parClass(tp)}">${played(r, id).length ? `${fmtPar(tp)} <small>through ${played(r, id).length}</small>` : ""}</span></div>
          <div class="step" role="group" aria-label="${esc(pname(id))} strokes on hole ${h + 1}">
            <button type="button" data-d="-1" data-p="${id}" aria-label="One fewer">&minus;</button>
            <button type="button" class="sv k-${scoreKind(s, par)}" data-set="${id}" aria-label="${s == null ? "Not scored. Tap to record par" : s + " strokes"}">${shown}</button>
            <button type="button" data-d="1" data-p="${id}" aria-label="One more">+</button>
          </div>
        </div>${r.track ? statChips(r, id, h) : ""}</li>`;
    }).join("");
    const last = h === r.pars.length - 1;
    $("#nextHole").textContent = last ? "Finish round" : "Next hole";
    $("#prevHole").disabled = h === 0;
    $("#liveCard").innerHTML = cardTable(r, h);
    if (ui.pop) { const sv = $(`#scores [data-set="${ui.pop}"]`); if (sv) { sv.classList.add("pop"); if (ui.dir) sv.innerHTML = `<b class="${ui.dir > 0 ? "up" : "down"}">${sv.textContent}</b>`; } ui.pop = null; ui.dir = 0; }
    if (ui.doneHole != null) { const b = $(`#strip [data-hole="${ui.doneHole}"]`); if (b && !calm()) b.classList.add("justdone"); const m = $(".mark svg"); m.classList.remove("chink"); void m.getBoundingClientRect(); m.classList.add("chink"); ui.doneHole = null; }
    renderSign();
  }
  // A word that lifts off the score for a birdie or better. Waits a beat so a run of quick taps shows only where it lands.
  let flyT;
  function flyLater(pid, val, kind) {
    clearTimeout(flyT);
    if (!kind || calm()) return;
    flyT = setTimeout(() => {
      const r = active(); if (!r || r.scores[pid][ui.hole] !== val) return;
      const sv = $(`#scores [data-set="${pid}"]`); if (sv) flyout(sv, kind);
    }, 450);
  }
  function flyout(sv, kind) {
    const word = { birdie: "Birdie", eagle: "Eagle", albatross: "Albatross" }[kind]; if (!word) return;
    document.querySelectorAll(".fly").forEach(n => n.remove());
    const box = sv.getBoundingClientRect();
    const f = document.createElement("div");
    f.className = "fly k-" + kind; f.setAttribute("aria-hidden", "true");
    f.style.left = (box.left + box.width / 2) + "px"; f.style.top = box.top + "px";
    f.innerHTML = `<span class="fly-w">${word}</span>`;
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 1200);
  }
  let aceT;
  function showAce(name, hole) {
    const a = $("#ace"), art = $("#aceArt");
    const src = document.querySelector(".sp-art");
    if (src && !art.firstChild) art.appendChild(src.cloneNode(true));
    else if (art.firstChild) { const c = art.firstChild.cloneNode(true); art.replaceChildren(c); }
    $("#aceWho").textContent = `${name} on hole ${hole}`;
    a.hidden = false; requestAnimationFrame(() => a.classList.add("on"));
    if (navigator.vibrate) navigator.vibrate([20, 60, 20, 60, 40]); else feel(2);
    clearTimeout(aceT); aceT = setTimeout(hideAce, 2600);
  }
  function hideAce() { const a = $("#ace"); a.classList.remove("on"); setTimeout(() => { if (!a.classList.contains("on")) a.hidden = true; }, 260); }
  // iPhone Safari only shows :active press states when the page listens for touches.
  document.addEventListener("touchstart", () => {}, { passive: true });
  $("#ace").addEventListener("click", () => { clearTimeout(aceT); hideAce(); });
  function statChips(r, id, h) {
    const st = ((r.stats || {})[id] || [])[h] || { fw: null, c1: null, ob: 0 };
    const t = (k, label) => `<button type="button" class="chipt" data-st="${k}" data-p="${id}" aria-pressed="${st[k] === true}">${label}</button>`;
    return `<div class="stats-row" role="group" aria-label="${esc(pname(id))} stats on hole ${h + 1}">
      ${t("fw", "Fairway")}${t("c1", "C1 in reg")}
      <span class="obc"><button type="button" class="chipt${st.ob ? " on" : ""}" data-st="ob" data-p="${id}" aria-label="Add an OB">OB${st.ob ? " " + st.ob : ""}</button>${st.ob ? `<button type="button" class="obx" data-st="obx" data-p="${id}" aria-label="Remove an OB">&minus;</button>` : ""}</span>
    </div>`;
  }
  function setScore(pid, v) {
    const r = active(); if (!r) return;
    r.scores[pid][ui.hole] = v == null ? null : Math.max(1, Math.min(15, v));
    save(); renderPlay();
  }
  $("#scores").addEventListener("click", e => {
    const r = active(); if (!r) return;
    const par = r.pars[ui.hole];
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.st) {
      const st = r.stats[b.dataset.p][ui.hole], k = b.dataset.st;
      if (k === "ob") st.ob = (st.ob || 0) + 1; else if (k === "obx") st.ob = Math.max(0, (st.ob || 0) - 1); else st[k] = st[k] === true ? false : true;
      save(); renderPlay(); return;
    }
    if (b.dataset.set) {
      const id = b.dataset.set, cur = r.scores[id][ui.hole];
      const wasDone = r.players.every(x => r.scores[x][ui.hole] != null);
      ui.pop = id; r.scores[id][ui.hole] = cur == null ? par : cur;
      if (!wasDone && r.players.every(x => r.scores[x][ui.hole] != null)) ui.doneHole = ui.hole;
      save(); renderPlay(); if (cur == null) feel(); return;
    }
    const pid = b.dataset.p, d = +b.dataset.d;
    const cur = r.scores[pid][ui.hole];
    const next = Math.max(1, (cur == null ? par : cur) + d);
    const wasDone = r.players.every(id => r.scores[id][ui.hole] != null);
    const val = Math.max(1, Math.min(15, next));
    const under = v => v == null || v === 1 ? null : v - par <= -3 ? "albatross" : v - par === -2 ? "eagle" : v - par === -1 ? "birdie" : null;
    const kind = under(val) !== under(cur) ? under(val) : null;
    ui.pop = pid; ui.dir = val - (cur == null ? par : cur);
    r.scores[pid][ui.hole] = val;
    if (!wasDone && r.players.every(id => r.scores[id][ui.hole] != null)) ui.doneHole = ui.hole;
    save(); renderPlay();
    if (val === 1 && cur !== 1 && par > 1) { clearTimeout(flyT); showAce(pname(pid), ui.hole + 1); }
    else { flyLater(pid, val, kind); feel(kind ? 2 : 1); }
  });
  $("#strip").addEventListener("click", e => { const b = e.target.closest("[data-hole]"); if (b) { ui.hole = +b.dataset.hole; renderPlay(); } });
  $("#parUp").addEventListener("click", () => changePar(1));
  $("#parDown").addEventListener("click", () => changePar(-1));
  function changePar(d) {
    const r = active(); if (!r) return;
    r.pars[ui.hole] = Math.max(2, Math.min(7, r.pars[ui.hole] + d));
    save(); renderPlay();
  }
  $("#prevHole").addEventListener("click", () => { if (ui.hole > 0) { ui.hole--; renderPlay(); } });
  $("#nextHole").addEventListener("click", () => {
    const r = active(); if (!r) return;
    // Tapping next records par for anyone left blank on this hole, the way a paper card gets filled in.
    r.players.forEach(id => { if (r.scores[id][ui.hole] == null) r.scores[id][ui.hole] = r.pars[ui.hole]; });
    save();
    if (ui.hole < r.pars.length - 1) { ui.hole++; renderPlay(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    finishRound();
  });
  async function finishRound() {
    const r = active(); if (!r) return;
    const blanks = r.pars.length - Math.min(...r.players.map(id => played(r, id).length));
    if (blanks > 0 && !(await ask(`${blanks} hole${blanks === 1 ? " has" : "s have"} no score yet. Finish anyway?`, "Finish round"))) return;
    r.end = new Date().toISOString();
    db.layouts[lk(r.course, r.layout)] = { course: r.course, layout: r.layout, pars: r.pars.slice(), used: r.end };
    db.active = null; save();
    ui.summary = r.id; ui.hole = 0; renderPlay(); renderBar();
  }
  async function discardRound() {
    const r = active(); if (!r) return;
    if (!(await ask("Discard this round? Its scores will be deleted.", "Discard", true))) return;
    db.rounds = db.rounds.filter(x => x.id !== r.id); db.active = null; save(); renderPlay(); renderBar(); toast("Round discarded.");
  }

  function podium(r) {
    const ranked = r.players.slice().sort((a, b) => (toPar(r, a) ?? 99) - (toPar(r, b) ?? 99));
    const best = toPar(r, ranked[0]);
    return `<ol class="podium">${ranked.map((id, i) => { const tp = toPar(r, id); return `
      <li style="--i:${i}" class="${r.players.length > 1 && tp === best ? "lead" : ""}"><span class="pn">${esc(pname(id))}</span><span class="big ${parClass(tp)}" data-count="${tp ?? ""}">${fmtPar(tp)}</span><span class="tot">${total(r, id)} throws</span></li>`; }).join("")}</ol>`;
  }
  function verdict(r) {
    const tps = r.players.map(id => ({ id, tp: toPar(r, id) })).filter(x => x.tp != null).sort((a, b) => a.tp - b.tp);
    if (!tps.length) return "Round done";
    const say = tp => tp === 0 ? "even par" : fmtPar(tp);
    if (tps.length === 1) return `${esc(pname(tps[0].id))} shot ${say(tps[0].tp)}`;
    const gap = tps[1].tp - tps[0].tp;
    if (gap === 0) return tps.every(x => x.tp === tps[0].tp) ? `All square at ${say(tps[0].tp)}` : `A tie at the top at ${say(tps[0].tp)}`;
    return `${esc(pname(tps[0].id))} wins by ${gap}`;
  }
  function statsTable(r) {
    if (!r.track || !r.stats) return "";
    const rows = r.players.map(id => {
      const st = (r.stats[id] || []).filter((x, i) => x && r.scores[id][i] != null);
      const fw = st.filter(x => x.fw).length, c1 = st.filter(x => x.c1).length, ob = st.reduce((a, x) => a + (x.ob || 0), 0);
      return `<tr><th scope="row">${esc(pname(id))}</th><td>${fw} of ${st.length}</td><td>${c1} of ${st.length}</td><td>${ob}</td></tr>`;
    }).join("");
    return `<h2 class="sect">Stats</h2><div class="tablewrap tcard"><table class="htable"><thead><tr><th scope="col">Player</th><th scope="col">Fairways</th><th scope="col">C1 in reg</th><th scope="col">OB</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function renderSummary() {
    const r = db.rounds.find(x => x.id === ui.summary);
    if (!r) { ui.summary = null; renderPlay(); return; }
    $("#summary").innerHTML = `
      <div class="band"><div class="band-in">
        <h1 class="verdict">${verdict(r)}</h1>
        <p class="facts">${esc(r.course)}${r.layout ? ", " + esc(r.layout) : ""}<br>${dayStr(r.start)}</p>
      </div></div>
      <div class="col">
        ${podium(r)}
        <div class="sheet flush"><div class="tablewrap">${cardTable(r)}</div></div>
        ${statsTable(r)}
        <div class="holenav three">
          <button type="button" class="btn" id="sumDone">Done</button>
          <button type="button" class="btn" id="sumShare">Share</button>
          <button type="button" class="btn primary" id="sumAgain">Play again</button>
        </div>
      </div>`;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) document.querySelectorAll("#summary [data-count]").forEach((el, i) => {
      const end = +el.dataset.count; if (el.dataset.count === "" || !end) return;
      const t0 = performance.now() + 180 + i * 110, dur = 650;
      const tick = now => { const k = Math.min(1, Math.max(0, (now - t0) / dur)), e = 1 - Math.pow(1 - k, 3); el.textContent = fmtPar(Math.round(end * e)); if (k < 1) requestAnimationFrame(tick); };
      el.textContent = fmtPar(0); requestAnimationFrame(tick);
    });
    $("#sumDone").onclick = () => { ui.summary = null; renderPlay(); window.scrollTo(0, 0); };
    $("#sumShare").onclick = () => shareRound(r);
    $("#sumAgain").onclick = () => { ui.summary = null; startRound({ course: r.course, layout: r.layout, holes: r.pars.length, players: r.players.slice(), courseId: r.courseId, track: r.track }); };
  }

  // ---------- Scorecard table ----------
  function cardTable(r, curHole) {
    const n = r.pars.length;
    const chunks = n > 9 ? [[0, Math.ceil(n / 2)], [Math.ceil(n / 2), n]] : [[0, n]];
    return chunks.map(([a, z], ci) => {
      const idx = Array.from({ length: z - a }, (_, i) => a + i);
      const sumP = idx.reduce((s, i) => s + r.pars[i], 0);
      const head = `<tr><th scope="col">Hole</th>${idx.map(i => `<th scope="col" class="${i === curHole ? "cur" : ""}">${i + 1}</th>`).join("")}<th scope="col" class="sum">${chunks.length > 1 ? (ci ? "In" : "Out") : "Tot"}</th></tr>`;
      const parRow = `<tr class="par"><th scope="row">Par</th>${idx.map(i => `<td>${r.pars[i]}</td>`).join("")}<td class="sum">${sumP}</td></tr>`;
      const rows = r.players.map(id => {
        const sc = r.scores[id] || [];
        const sub = idx.reduce((s, i) => s + (sc[i] || 0), 0);
        return `<tr><th scope="row">${esc(pname(id))}</th>${idx.map(i => `<td><span class="sc k-${scoreKind(sc[i], r.pars[i])}">${sc[i] ?? ""}</span></td>`).join("")}<td class="sum">${sub || ""}</td></tr>`;
      }).join("");
      return `<table class="card"><thead>${head}</thead><tbody>${parRow}${rows}</tbody></table>`;
    }).join("");
  }

  // ---------- Rounds ----------
  const finished = () => db.rounds.filter(r => r.end);
  function mainPlayer() {
    const c = {}; finished().forEach(r => r.players.forEach(id => { c[id] = (c[id] || 0) + 1; }));
    return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || null;
  }
  function renderRounds() {
    const all = finished();
    const me = ui.filterPlayer && db.players.some(p => p.id === ui.filterPlayer) ? ui.filterPlayer : mainPlayer();
    ui.filterPlayer = me;
    let list = all.filter(r => !me || r.players.includes(me));
    const courses = [...new Set(list.map(r => r.course))].sort();
    if (ui.filterCourse && !courses.includes(ui.filterCourse)) ui.filterCourse = "";
    if (ui.filterCourse) list = list.filter(r => r.course === ui.filterCourse);
    $("#roundsSub").textContent = all.length ? `${all.length} round${all.length === 1 ? "" : "s"} saved. No limit, ever.` : "Finished rounds land here. There’s no limit on how many you keep.";

    // Stats for the chosen player
    if (me && list.length) {
      const tps = list.map(r => ({ r, tp: toPar(r, me), full: played(r, me).length === r.pars.length }));
      const full18 = tps.filter(x => x.full && x.r.pars.length >= 18);
      const pool = full18.length ? full18 : tps.filter(x => x.full);
      const avg = pool.length ? pool.reduce((a, x) => a + x.tp, 0) / pool.length : null;
      const best = pool.length ? pool.reduce((a, x) => x.tp < a.tp ? x : a) : null;
      let birdies = 0, pars = 0, holes = 0;
      list.forEach(r => (r.scores[me] || []).forEach((s, i) => { if (s == null || r.parsGuessed) return; holes++; const d = s - r.pars[i]; if (d < 0) birdies++; if (d === 0) pars++; }));
      const avgTxt = avg == null ? "n/a" : (Math.abs(avg) < 0.05 ? "E" : (avg > 0 ? "+" : "−") + Math.abs(avg).toFixed(1));
      $("#stats").innerHTML = `
        <div class="stat"><span class="v">${list.length}</span><span class="k">Rounds</span></div>
        <div class="stat"><span class="v ${best ? parClass(best.tp) : ""}">${best ? fmtPar(best.tp) : "n/a"}</span><span class="k">Best${full18.length ? " 18" : ""}</span></div>
        <div class="stat"><span class="v">${avgTxt}</span><span class="k">Average</span></div>
        <div class="stat"><span class="v">${holes ? Math.round(birdies / holes * 100) + "%" : "n/a"}</span><span class="k">Birdie rate</span></div>`;
    } else $("#stats").innerHTML = "";

    const people = db.players.filter(p => all.some(r => r.players.includes(p.id)));
    $("#filters").innerHTML = (people.length > 1 ? `<div class="seg" role="group" aria-label="Whose rounds">${people.map(p => `<button type="button" data-fp="${p.id}" aria-pressed="${p.id === me}">${esc(p.name)}</button>`).join("")}</div>` : "") +
      (courses.length > 1 ? `<select id="fc" class="input" aria-label="Course"><option value="">All courses</option>${courses.map(c => `<option ${c === ui.filterCourse ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>` : "");
    $("#roundList").innerHTML = list.length ? list.slice().sort((a, b) => b.start.localeCompare(a.start)).map(r => roundRow(r, me)).join("") : (all.length ? `<li class="none">No rounds match.</li>` : `<li class="none">Play a round or import your UDisc history below.</li>`);
    renderInsights(list, me);
  }
  function roundRow(r, me) {
    const tp = me && r.players.includes(me) ? toPar(r, me) : toPar(r, r.players[0]);
    const others = r.players.filter(id => id !== me).map(id => `${esc(pname(id))} ${fmtPar(toPar(r, id))}`).join(", ");
    return `<li><a href="#round/${r.id}">
      <span class="d">${dateStr(r.start)}${r.source === "udisc" ? ' <span class="tag">UDisc</span>' : ""}</span>
      <span class="c">${esc(r.course)}</span>
      <span class="l">${r.layout ? esc(r.layout) + ", " : ""}${r.pars.length} holes${others ? ", " + others : ""}</span>
      <span class="s ${parClass(tp)}">${fmtPar(tp)}</span>
    </a></li>`;
  }

  // Trend, score mix and tracked stats for one player.
  function renderInsights(list, me) {
    const el = $("#insights");
    if (!me || !list.length) { el.innerHTML = ""; return; }
    const full = list.filter(r => played(r, me).length === r.pars.length).sort((a, b) => a.start.localeCompare(b.start)).slice(-20);
    let html = "";
    if (full.length >= 3) {
      const vals = full.map(r => toPar(r, me));
      const W = 340, H = 120, px = 10, py = 16;
      const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = Math.max(hi - lo, 4);
      const X = i => px + i * (W - px * 2) / (vals.length - 1), Y = v => py + (v - lo) / span * (H - py * 2);
      const d = vals.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1)).join(" ");
      const lastV = vals[vals.length - 1], firstHalf = vals.slice(0, Math.floor(vals.length / 2)), secondHalf = vals.slice(Math.floor(vals.length / 2));
      const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
      const delta = avg(secondHalf) - avg(firstHalf);
      const verdict = Math.abs(delta) < 0.5 ? "Holding steady" : delta < 0 ? `${Math.abs(delta).toFixed(1)} throws better lately` : `${delta.toFixed(1)} throws worse lately`;
      html += `<section class="ins">
        <div class="ins-h"><h2 class="sect">Score trend</h2><span class="ins-v ${delta < -0.5 ? "under" : delta > 0.5 ? "over" : ""}">${verdict}</span></div>
        <svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Score against par over your last ${vals.length} full rounds. Most recent ${fmtPar(lastV)}.">
          <line x1="0" x2="${W}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="zero"/>
          <text x="${W - 2}" y="${(Y(0) - 5).toFixed(1)}" class="zl" text-anchor="end">Par</text>
          <path d="${d}" class="ln" pathLength="1"/>
          ${vals.map((v, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${i === vals.length - 1 ? 5 : 2.6}" class="${i === vals.length - 1 ? "last" : "pt"}" style="--t:${(i / (vals.length - 1)).toFixed(3)}"/>`).join("")}
        </svg>
        <p class="ins-f">Your last ${vals.length} full rounds, best scores at the top. Most recent: ${fmtPar(lastV)}.</p>
      </section>`;
    }
    const mix = { under: 0, par: 0, bogey: 0, worse: 0 }; let n = 0;
    list.forEach(r => { if (r.parsGuessed) return; (r.scores[me] || []).forEach((s, i) => { if (s == null) return; n++; const dd = s - r.pars[i]; if (dd < 0) mix.under++; else if (dd === 0) mix.par++; else if (dd === 1) mix.bogey++; else mix.worse++; }); });
    if (n >= 9) {
      const parts = [["under", "Birdie or better"], ["par", "Par"], ["bogey", "Bogey"], ["worse", "Double or worse"]];
      html += `<section class="ins">
        <div class="ins-h"><h2 class="sect">Every hole</h2><span class="ins-v">${n} holes</span></div>
        <div class="mixbar" role="img" aria-label="${parts.map(([k, l]) => `${l} ${Math.round(mix[k] / n * 100)} percent`).join(", ")}">${parts.map(([k]) => mix[k] ? `<i class="m-${k}" style="flex:${mix[k]}"></i>` : "").join("")}</div>
        <ul class="mixkey">${parts.map(([k, l]) => `<li><i class="m-${k}"></i>${l}<b>${Math.round(mix[k] / n * 100)}%</b></li>`).join("")}</ul>
      </section>`;
    }
    const tr = list.filter(r => r.track && r.stats && r.stats[me]);
    if (tr.length) {
      let fw = 0, fwN = 0, c1 = 0, c1N = 0, ob = 0;
      tr.forEach(r => r.stats[me].forEach((st, i) => { if (r.scores[me][i] == null || !st) return; fwN++; c1N++; if (st.fw) fw++; if (st.c1) c1++; ob += st.ob || 0; }));
      html += `<section class="ins">
        <div class="ins-h"><h2 class="sect">Tracked stats</h2><span class="ins-v">${tr.length} round${tr.length === 1 ? "" : "s"}</span></div>
        <div class="trio">
          <div><b data-pct="${fwN ? Math.round(fw / fwN * 100) : ""}">${fwN ? Math.round(fw / fwN * 100) + "%" : "n/a"}</b><span>Fairways hit</span></div>
          <div><b data-pct="${c1N ? Math.round(c1 / c1N * 100) : ""}">${c1N ? Math.round(c1 / c1N * 100) + "%" : "n/a"}</b><span>Circle 1 in reg</span></div>
          <div><b data-dec="${(ob / tr.length).toFixed(1)}">${(ob / tr.length).toFixed(1)}</b><span>OB a round</span></div>
        </div>
      </section>`;
    }
    el.innerHTML = html;
    const rkey = [me, ui.filterCourse, list.length, list.map(r => r.id).join()].join("|");
    const fresh = rkey !== ui.roundsKey; ui.roundsKey = rkey;
    if (!fresh) return;
    el.querySelectorAll(".spark, .mixbar").forEach(x => x.classList.add("go"));
    el.querySelectorAll("[data-pct]").forEach((b, i) => { if (b.dataset.pct !== "") countUp(b, +b.dataset.pct, v => Math.round(v) + "%", 250 + i * 90); });
    el.querySelectorAll("[data-dec]").forEach(b => countUp(b, +b.dataset.dec, v => v.toFixed(1), 430));
  }
  $("#filters").addEventListener("click", e => { const b = e.target.closest("[data-fp]"); if (b) { ui.filterPlayer = b.dataset.fp; renderRounds(); } });
  $("#filters").addEventListener("change", e => { if (e.target.id === "fc") { ui.filterCourse = e.target.value; renderRounds(); } });

  function renderRoundDetail(id) {
    const r = db.rounds.find(x => x.id === id);
    if (!r) { $("#roundDetail").innerHTML = `<div class="col"><a class="back" href="#rounds">&larr; Rounds</a><p class="none">That round isn’t here anymore.</p></div>`; return; }
    const c = r.courseId && db.courses[r.courseId];
    $("#roundDetail").innerHTML = `
      <div class="band"><div class="band-in">
        <a class="back light" href="#rounds" aria-label="Back to Rounds">&larr;</a>
        <h1 class="hname">${c ? `<a href="#course/${encodeURIComponent(c.id)}">${esc(r.course)}</a>` : esc(r.course)}</h1>
        <p class="facts">${r.layout ? esc(r.layout) + ", " : ""}${dayStr(r.start)}${r.source === "udisc" ? ", brought over from UDisc" : ""}</p>
      </div></div>
      <div class="col">
        ${podium(r)}
        <div class="sheet flush"><div class="tablewrap">${cardTable(r)}</div></div>
        ${r.parsGuessed ? `<p class="hint">UDisc’s file didn’t include hole pars for this round, so each hole shows par 3. The totals use UDisc’s own score against par.</p>` : ""}
        ${statsTable(r)}
        <label class="lbl notelbl" for="roundNote">Notes</label>
        <textarea id="roundNote" class="input note" rows="3" placeholder="Wind, new disc, who you played with">${esc(r.note || "")}</textarea>
        <div class="holenav three">
          <button type="button" class="btn" id="editRound">Edit scores</button>
          <button type="button" class="btn" id="shareRound">Share</button>
          <button type="button" class="btn primary" id="againRound">Play again</button>
        </div>
        <div class="livefoot"><button type="button" class="link danger" id="delRound">Delete this round</button></div>
      </div>`;
    let nt = 0;
    $("#roundNote").oninput = e => { r.note = e.target.value; clearTimeout(nt); nt = setTimeout(save, 400); };
    $("#delRound").onclick = async () => { if (!(await ask("Delete this round for good?", "Delete", true))) return; db.rounds = db.rounds.filter(x => x.id !== r.id); save(); location.hash = "#rounds"; toast("Round deleted."); };
    $("#shareRound").onclick = () => shareRound(r);
    $("#editRound").onclick = () => {
      const a = active();
      if (a && a.id !== r.id) { toast("Finish or discard the round in progress first."); location.hash = "#play"; return; }
      db.active = r.id; save(); ui.hole = 0; ui.summary = null; location.hash = "#play";
      toast("Change any score, then tap Finish round on the last hole.");
    };
    $("#againRound").onclick = () => {
      if (active()) { toast("Finish or discard the round in progress first."); location.hash = "#play"; return; }
      startRound({ course: r.course, layout: r.layout, holes: r.pars.length, players: r.players.slice(), courseId: r.courseId, track: r.track });
    };
  }

  // ---------- Share picture of a round ----------
  async function roundImage(r) {
    try { await document.fonts.ready; await Promise.all(["800 90px 'Barlow Condensed'", "700 60px 'Barlow Condensed'", "500 34px Barlow", "600 30px 'Barlow Condensed'"].map(f => document.fonts.load(f))); } catch (e) {}
    const W = 1080, H = 1350, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const x = cv.getContext("2d");
    const pine = "#102a20", cream = "#f4f6f2", amber = "#f2a65a", green = "#3be89b";
    x.fillStyle = pine; x.fillRect(0, 0, W, H);
    // Contour lines, like a topo map of the course.
    x.strokeStyle = "rgba(238,242,234,.07)"; x.lineWidth = 2;
    for (let k = 0; k < 14; k++) {
      x.beginPath();
      for (let a = 0; a <= 360; a += 4) {
        const t = a * Math.PI / 180, rr = 120 + k * 62 + 26 * Math.sin(3 * t + k * .7) + 14 * Math.cos(5 * t - k);
        const px = 880 + rr * Math.cos(t) * 1.25, py = 260 + rr * Math.sin(t);
        a ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.stroke();
    }
    const M = 84;
    x.fillStyle = cream; x.font = "800 104px 'Barlow Condensed', sans-serif";
    const words = r.course.split(" "); const lines = []; let line = "";
    words.forEach(w => { const t = line ? line + " " + w : w; if (x.measureText(t).width > W - M * 2 && line) { lines.push(line); line = w; } else line = t; });
    lines.push(line);
    let y = 190; lines.slice(0, 2).forEach(l => { x.fillText(l, M, y); y += 100; });
    x.fillStyle = "rgba(238,242,234,.72)"; x.font = "500 36px Barlow, sans-serif";
    x.fillText([r.layout, dayStr(r.start), r.pars.length + " holes, par " + (r.parTotal ?? r.pars.reduce((a, b) => a + b, 0))].filter(Boolean).join(", "), M, y + 6);
    y += 90;
    const ranked = r.players.slice().sort((a, b) => (toPar(r, a) ?? 99) - (toPar(r, b) ?? 99)).slice(0, 5);
    const rowH = ranked.length > 3 ? 128 : 160;
    ranked.forEach((id, i) => {
      const tp = toPar(r, id);
      x.strokeStyle = "rgba(238,242,234,.18)"; x.lineWidth = 2; x.beginPath(); x.moveTo(M, y); x.lineTo(W - M, y); x.stroke();
      x.fillStyle = cream; x.font = `700 ${ranked.length > 3 ? 58 : 68}px 'Barlow Condensed', sans-serif`;
      x.fillText(pname(id), M, y + rowH * .58);
      x.fillStyle = "rgba(238,242,234,.6)"; x.font = "500 30px Barlow, sans-serif";
      x.fillText(total(r, id) + " throws", M, y + rowH * .58 + 44);
      x.textAlign = "right"; x.font = `800 ${ranked.length > 3 ? 104 : 132}px 'Barlow Condensed', sans-serif`;
      x.fillStyle = tp < 0 ? green : tp > 0 ? amber : cream;
      x.fillText(fmtPar(tp), W - M, y + rowH * .72); x.textAlign = "left";
      y += rowH;
    });
    // Hole by hole for the leader.
    const lead = ranked[0], sc = r.scores[lead] || [];
    const n = Math.min(r.pars.length, 27), per = n > 9 ? Math.ceil(n / Math.ceil(n / 9)) : n;
    const cell = Math.min(96, (W - M * 2) / per);
    let gy = Math.max(y + 40, H - 120 - Math.ceil(n / per) * (cell + 18));
    x.font = "600 24px 'Barlow Condensed', sans-serif";
    for (let i = 0; i < n; i++) {
      const col = i % per, row = Math.floor(i / per), cx = M + col * cell + cell / 2, cy = gy + row * (cell + 18) + cell / 2;
      const s = sc[i], k = scoreKind(s, r.pars[i]);
      x.fillStyle = "rgba(238,242,234,.45)"; x.textAlign = "center"; x.font = "500 20px 'Barlow Condensed', sans-serif"; x.fillText(String(i + 1), cx, cy - cell * .34);
      x.lineWidth = 3;
      if (k === "birdie") { x.strokeStyle = green; x.beginPath(); x.arc(cx, cy + 8, cell * .26, 0, Math.PI * 2); x.stroke(); }
      if (k === "eagle" || k === "ace") { x.fillStyle = green; x.beginPath(); x.arc(cx, cy + 8, cell * .26, 0, Math.PI * 2); x.fill(); }
      if (k === "bogey") { x.strokeStyle = amber; x.strokeRect(cx - cell * .25, cy + 8 - cell * .25, cell * .5, cell * .5); }
      if (k === "double") { x.fillStyle = amber; x.fillRect(cx - cell * .25, cy + 8 - cell * .25, cell * .5, cell * .5); }
      x.fillStyle = (k === "eagle" || k === "ace") ? pine : k === "double" ? pine : cream;
      x.font = "600 30px 'Barlow Condensed', sans-serif"; x.fillText(s == null ? "" : String(s), cx, cy + 19);
    }
    x.textAlign = "left";
    x.fillStyle = "rgba(238,242,234,.5)"; x.font = "500 26px Barlow, sans-serif";
    x.fillText(r.players.length > 1 ? pname(lead) + ", hole by hole" : "Hole by hole", M, H - 64);
    x.textAlign = "right"; x.fillStyle = "rgba(238,242,234,.7)"; x.font = "700 30px 'Barlow Condensed', sans-serif";
    x.fillText("Pine & Chain", W - M, H - 64); x.textAlign = "left";
    return new Promise(res => cv.toBlob(res, "image/png"));
  }
  async function shareRound(r) {
    toast("Making your picture");
    const blob = await roundImage(r);
    if (!blob) { toast("Couldn’t make the picture on this phone."); return; }
    const name = `${r.course.replace(/[^\w]+/g, "-").toLowerCase()}-${r.start.slice(0, 10)}.png`;
    const file = new File([blob], name, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      try { await navigator.share({ files: [file], title: r.course }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(blob);
    openSheet("share", `<h2>Your round</h2><img class="shareimg" src="${url}" alt="Scorecard picture for ${esc(r.course)}">
      <p>Press and hold the picture to save or send it.</p>
      ${window.self === window.top ? `<a class="btn primary block" href="${url}" download="${esc(name)}">Save picture</a>` : ""}
      <button type="button" class="btn ghost block" data-close>Done</button>`);
  }

  // ---------- Measured throws (shown on the Bag tab) ----------
  function renderThrows() {
    const p = $("#throwsPanel"); if (!p) return;
    p.hidden = !db.throws.length;
    if (!db.throws.length) return;
    const u = G.shortU(), best = db.throws.reduce((a, t) => t.m > a.m ? t : a);
    $("#throwList").innerHTML = `<li class="tbest"><span class="tv">${G.short(best.m)}<small>${u}</small></span><span class="tw">Your longest, ${esc(best.course || "a round")}${best.hole ? " hole " + best.hole : ""}, ${dateStr(best.at)}</span></li>` +
      db.throws.slice(0, 12).map(t => `<li><span class="tv">${G.short(t.m)}<small>${u}</small></span><span class="tw">${esc(t.course || "")}${t.hole ? ", hole " + t.hole : ""}, ${dateStr(t.at)}</span><button type="button" class="icon" data-rmthrow="${t.id}" aria-label="Delete this throw">&times;</button></li>`).join("");
  }
  $("#throwList").addEventListener("click", async e => {
    const b = e.target.closest("[data-rmthrow]"); if (!b) return;
    db.throws = db.throws.filter(t => t.id !== b.dataset.rmthrow); save(); renderThrows();
  });

  // ---------- Settings ----------
  function renderSettings() {
    document.querySelectorAll("#unitsSet button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === db.settings.units)));
    $("#wakeSet").checked = !!db.settings.wake;
  }
  $("#unitsSet").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    db.settings.units = b.dataset.v; G.setUnits(b.dataset.v); save(); renderSettings();
    toast(b.dataset.v === "m" ? "Distances now in meters." : "Distances now in feet.");
  });
  $("#wakeSet").addEventListener("change", e => { db.settings.wake = e.target.checked; save(); });

  // ---------- Files ----------
  async function giveFile(name, text, type) {
    const blob = new Blob([text], { type });
    const file = new File([blob], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    if (window.self !== window.top) { toast("Saving files works once the app is installed on your phone."); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const csvCell = v => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const stamp = () => new Date().toISOString().slice(0, 10);

  // Export in the same shape UDisc uses, so the file works in other tools that read UDisc exports.
  $("#exportCsv").addEventListener("click", () => {
    const rs = finished(); if (!rs.length) { toast("No finished rounds to export yet."); return; }
    const maxH = Math.max(...rs.map(r => r.pars.length));
    const head = ["PlayerName", "CourseName", "LayoutName", "StartDate", "EndDate", "Total", "+/-", ...Array.from({ length: maxH }, (_, i) => "Hole" + (i + 1))];
    const t = iso => { const d = new Date(iso); const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`; };
    const lines = [head.join(",")];
    rs.slice().sort((a, b) => a.start.localeCompare(b.start)).forEach(r => {
      const pt = r.parTotal ?? r.pars.reduce((a, b) => a + b, 0);
      lines.push(["Par", r.course, r.layout, t(r.start), t(r.end), pt, "", ...r.pars].map(csvCell).join(","));
      r.players.forEach(id => lines.push([pname(id), r.course, r.layout, t(r.start), t(r.end), total(r, id), toPar(r, id) ?? "", ...(r.scores[id] || []).map(s => s ?? "")].map(csvCell).join(",")));
    });
    giveFile(`pine-and-chain-rounds-${stamp()}.csv`, lines.join("\n"), "text/csv");
  });
  $("#backup").addEventListener("click", () => {
    let bag = null; try { bag = JSON.parse(localStorage.getItem("flightfit.v1") || "null"); } catch (e) {}
    giveFile(`pine-and-chain-backup-${stamp()}.json`, JSON.stringify({ app: "pine-and-chain", saved: new Date().toISOString(), db, bag }, null, 1), "application/json");
  });
  $("#restoreFile").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.app !== "pine-and-chain" || !data.db || !Array.isArray(data.db.rounds)) throw new Error("not ours");
      if (!(await ask(`Replace what’s on this phone with the backup from ${dateStr(data.saved)}? It has ${data.db.rounds.length} rounds.`, "Replace", true))) return;
      db = Object.assign(blank(), data.db); save();
      if (data.bag) localStorage.setItem("flightfit.v1", JSON.stringify(data.bag));
      toast("Backup restored."); renderRounds();
    } catch (err) { toast("That file isn’t a Pine & Chain backup."); }
  });

  // ---------- UDisc import ----------
  function parseCSV(text) {
    const rows = []; let row = [], cell = "", q = false;
    text = text.replace(/^﻿/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim() !== ""));
  }
  function parseWhen(s) {
    const m = String(s || "").match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):?(\d{2}))?/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 12), +(m[5] || 0)).toISOString();
    const d = new Date(s); return isNaN(d) ? null : d.toISOString();
  }
  function importUDisc(text) {
    const rows = parseCSV(text);
    if (rows.length < 2) throw new Error("empty");
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = (...names) => { for (const n of names) { const i = head.indexOf(n.toLowerCase()); if (i >= 0) return i; } return -1; };
    const cP = col("PlayerName", "Player"), cC = col("CourseName", "Course"), cL = col("LayoutName", "Layout");
    const cD = col("StartDate", "Date"), cE = col("EndDate"), cT = col("Total"), cPM = col("+/-", "ToPar");
    const holeCols = head.map((h, i) => { const m = h.match(/^hole\s*(\d+)$/); return m ? [+m[1] - 1, i] : null; }).filter(Boolean);
    if (cP < 0 || cC < 0 || !holeCols.length) throw new Error("format");

    const groups = new Map();
    rows.slice(1).forEach(r => {
      const key = [r[cC], cL >= 0 ? r[cL] : "", cD >= 0 ? r[cD] : ""].join("\u0001");
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    });
    const have = new Set(db.rounds.map(r => [r.course.toLowerCase(), (r.layout || "").toLowerCase(), r.start.slice(0, 16)].join("|")));
    let added = 0, skipped = 0;
    for (const grp of groups.values()) {
      const first = grp[0];
      const course = (first[cC] || "").trim() || "Unknown course";
      const layout = cL >= 0 ? (first[cL] || "").trim() : "";
      const start = parseWhen(cD >= 0 ? first[cD] : "") || new Date().toISOString();
      const end = (cE >= 0 && parseWhen(first[cE])) || start;
      const parRow = grp.find(r => (r[cP] || "").trim().toLowerCase() === "par");
      const players = grp.filter(r => r !== parRow);
      if (!players.length) continue;
      const num = v => { const n = parseInt(v, 10); return isNaN(n) || n <= 0 ? null : n; };
      let holes = 0;
      grp.forEach(r => holeCols.forEach(([h, i]) => { if (num(r[i]) != null) holes = Math.max(holes, h + 1); }));
      if (!holes) continue;
      const key = [course.toLowerCase(), layout.toLowerCase(), start.slice(0, 16)].join("|");
      if (have.has(key)) { skipped++; continue; }
      const round = { id: uid(), course, layout, pars: [], players: [], scores: {}, start, end, source: "udisc" };
      if (parRow) round.pars = Array.from({ length: holes }, (_, h) => { const hc = holeCols.find(x => x[0] === h); return (hc && num(parRow[hc[1]])) || 3; });
      else {
        round.pars = Array(holes).fill(3); round.parsGuessed = true;
        // Without a par row, UDisc’s Total minus +/- gives the layout’s par total.
        const pr = players.find(r => cT >= 0 && cPM >= 0 && r[cT] !== "" && r[cPM] !== "" && !isNaN(+r[cT]) && !isNaN(+String(r[cPM]).replace("E", "0")));
        if (pr) round.parTotal = +pr[cT] - +String(pr[cPM]).replace(/^E$/i, "0");
      }
      players.forEach(r => {
        const p = playerByName(r[cP] || "Player");
        if (round.players.includes(p.id)) return;
        round.players.push(p.id);
        round.scores[p.id] = Array.from({ length: holes }, (_, h) => { const hc = holeCols.find(x => x[0] === h); return hc ? num(r[hc[1]]) : null; });
      });
      db.rounds.push(round); have.add(key); added++;
      const lkey = lk(course, layout);
      if (!round.parsGuessed && (!db.layouts[lkey] || db.layouts[lkey].used < end)) db.layouts[lkey] = { course, layout, pars: round.pars.slice(), used: end };
    }
    db.rounds.sort((a, b) => b.start.localeCompare(a.start));
    save();
    return { added, skipped };
  }
  $("#udiscFile").addEventListener("change", async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const { added, skipped } = importUDisc(await f.text());
      toast(added ? `Brought in ${added} round${added === 1 ? "" : "s"}${skipped ? `, skipped ${skipped} already here` : ""}.` : skipped ? "Those rounds are already here." : "No rounds found in that file.");
      renderRounds();
    } catch (err) {
      toast("That doesn’t look like a UDisc rounds file.");
    }
  });

  // ---------- Courses from OpenStreetMap ----------
  const MAP_TTL = 14 * 864e5;
  if (!db.pins || typeof db.pins !== "object") db.pins = {};
  function keepCourse(c) {
    const old = db.courses[c.id] || {};
    const { d, mapped, ...rest } = c;
    db.courses[c.id] = Object.assign({}, old, rest, { map: old.map || null });
    return db.courses[c.id];
  }
  async function loadCourseMap(id, force) {
    const c = db.courses[id]; if (!c) throw new Error("unknown");
    if (c.map && !force && Date.now() - new Date(c.map.fetched) < MAP_TTL) return c;
    c.map = await G.holes(c); save(); return c;
  }
  const here = () => (live.fix && live.fix.ll) || (db.near && db.near.ll) || null;
  const awayTxt = c => { const from = here(); return from && c.ll ? G.far(G.dist(from, c.ll)) : ""; };
  const holeCount = c => (c.map && c.map.holes.length) || c.holes || null;
  function parOf(c) {
    if (c.par) return c.par;
    const hs = c.map && c.map.holes; if (!hs || !hs.length || hs.some(h => !h.par)) return null;
    return hs.reduce((a, h) => a + h.par, 0);
  }
  const roundsAt = c => finished().filter(r => r.courseId === c.id || r.course.toLowerCase() === c.name.toLowerCase());

  // One hole of a round: the mapped hole plus any fixes made on this phone.
  const pathLen = p => p.slice(1).reduce((a, q, i) => a + G.dist(p[i], q), 0);
  // Fetch every hole’s photo ahead of time, two at a time, so each hole shows its sharp photo when you get there.
  const satDone = new Set();
  let satQ = [], satBusy = 0;
  function prefetchSat(r) {
    const n = r.pars.length;
    // The hole on screen fetches its own photo; queue the rest in playing order from here.
    for (let i = 1; i < n; i++) { const u = G.satUrls(holeGeo(r, (ui.hole + i) % n))[0]; if (u && !satDone.has(u)) { satDone.add(u); satQ.push(u); } }
    pumpSat();
  }
  function pumpSat() {
    while (satBusy < 2 && satQ.length) {
      const u = satQ.shift(); satBusy++;
      const im = new Image(); im.onload = im.onerror = () => { satBusy--; pumpSat(); }; im.src = u;
    }
  }
  function holeGeo(r, h) {
    const c = r.courseId && db.courses[r.courseId];
    const base = c && c.map ? c.map.holes.find(x => x.n === h + 1) : null;
    // A named layout’s own pins first, then the course’s main layout from the course page.
    const fix = (db.pins[lk(r.course, r.layout)] || {})[h] || (r.layout ? (db.pins[lk(r.course, "")] || {})[h] : null) || {};
    if (!base && !fix.tee && !fix.basket) return null;
    const g = Object.assign({ n: h + 1 }, base || {});
    if (fix.tee || fix.basket) {
      if (fix.tee) g.tee = fix.tee;
      if (fix.basket) g.basket = fix.basket;
      g.fixed = true;
      if (g.tee && g.basket) { g.path = [g.tee, ...(fix.bends || []), g.basket]; g.len = pathLen(g.path); }
    }
    return g;
  }
  const roundHasGeo = r => (r.courseId && db.courses[r.courseId]) || Object.keys(db.pins[lk(r.course, r.layout)] || {}).length;

  // ---------- Live GPS and screen ----------
  const live = { stop: null, fix: null, err: null, wake: null, waking: false, measure: null, want: false };
  function startLive() {
    const r = active();
    if (!live.stop && r && (live.want || roundHasGeo(r))) {
      live.stop = G.watch((f, err) => {
        live.fix = f; live.err = err;
        if (active() && document.body.dataset.view === "play") { renderSign(); if (!$("#sheet").hidden && sheetKind === "pins") renderPinsSheet(); }
      });
    }
    keepAwake(true);
  }
  function stopLive() { if (live.stop) { live.stop(); live.stop = null; } live.measure = null; live.want = false; keepAwake(false); }
  async function keepAwake(on) {
    try {
      if (on && db.settings.wake && "wakeLock" in navigator && !live.wake && !live.waking && document.visibilityState === "visible") {
        live.waking = true;
        live.wake = await navigator.wakeLock.request("screen");
        live.wake.addEventListener("release", () => { live.wake = null; });
      }
      if ((!on || !db.settings.wake) && live.wake) { const w = live.wake; live.wake = null; await w.release(); }
    } catch (e) { /* not supported or not allowed: the screen just sleeps as usual */ }
    live.waking = false;
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && active() && document.body.dataset.view === "play") keepAwake(true); });

  const accClass = a => a == null ? "" : a <= 8 ? "good" : a <= 20 ? "ok" : "poor";
  function accLine(f) {
    if (!f) return "";
    const c = accClass(f.acc);
    return `<span class="acc ${c}"><i aria-hidden="true"></i>GPS accurate to ${G.short(f.acc)}&nbsp;${G.shortU()}${c === "poor" ? ". Step into the open for a better fix." : ""}</span>`;
  }
  function renderSign() {
    const r = active(); if (!r) return;
    const g = holeGeo(r, ui.hole);
    const f = live.fix, me = f && f.ll, u = G.shortU();
    $("#lenBox").innerHTML = g && g.len ? `<span class="k">Length</span><span class="lv">${G.short(g.len)}<small>${u}</small></span>` : "";
    const drawn = !!(g && g.tee && g.basket);
    // No layout for this hole yet: show the ground around you (or the course) and offer to lay it out.
    const rc = r.courseId && db.courses[r.courseId];
    let spot = null;
    if (!drawn && rc && rc.ll && db.settings.sat !== false) {
      spot = me && G.dist(me, rc.ll) < 1500 ? [Math.round(me[0] / 0.0009) * 0.0009, Math.round(me[1] / 0.0011) * 0.0011] : rc.ll;
    }
    const hm = $("#holeMap"), oldG = hm.querySelector("g.satg");
    hm.hidden = !drawn && !spot;
    hm.innerHTML = drawn ? G.holeSVG(g, me, 340, 196, db.settings.sat !== false)
      : spot ? G.areaSVG(spot, me, 340, 196) + `<div class="nolay"><p>Hole ${ui.hole + 1} isn’t laid out yet.</p><button type="button" class="btn onpine" id="layHere">Lay out hole ${ui.hole + 1}</button></div>` : "";
    // Keep the photo that’s already on screen when only your dot moved, so it doesn’t blink on every GPS update.
    const newG = hm.querySelector("g.satg");
    if (oldG && newG && oldG.dataset.k === newG.dataset.k) { if (newG.hasAttribute("transform")) oldG.setAttribute("transform", newG.getAttribute("transform")); newG.replaceWith(oldG); }
    else if (newG) { const im = newG.querySelector("image.sat"); im.addEventListener("load", () => im.classList.add("on"), { once: true }); }
    if (drawn && db.settings.sat !== false) prefetchSat(r);
    const lh = $("#layHere");
    if (lh) lh.onclick = () => { ui.layAt = { id: rc.id, n: ui.hole + 1 }; location.hash = "#course/" + encodeURIComponent(rc.id); };
    const key = r.id + ":" + ui.hole;
    if (drawn && ui.drawn !== key) { ui.drawn = key; ui.drawT = performance.now(); }
    // GPS updates redraw the map, so pick the drawing up where it was rather than restarting or dropping it.
    const since = performance.now() - (ui.drawT || 0), sv = $("#holeMap svg");
    if (drawn && sv && since < 1400 && !calm()) { sv.classList.add("draw"); sv.style.setProperty("--dt", (-since).toFixed(0) + "ms"); }
    let main = "";
    if (live.measure) {
      const d = me ? G.dist(live.measure.from, me) : null;
      main = `<div class="gps-main"><span class="k">Throw so far</span><span class="gv">${d == null ? "n/a" : G.short(d)}<small>${u}</small></span>${accLine(f)}</div>
        <div class="gps-act"><button type="button" class="btn onpine" data-g="mark">It landed here</button><button type="button" class="link onpine" data-g="cancel">Cancel</button></div>`;
    } else {
      if (g && g.basket) {
        if (me) {
          const d = G.dist(me, g.basket);
          main = d > 1500
            ? `<div class="gps-main"><span class="k">To the basket</span><span class="gv sm">${G.far(d)}</span><span class="acc">You’re not at this hole yet.</span></div>`
            : `<div class="gps-main"><span class="k">To the basket</span><span class="gv">${G.short(d)}<small>${u}</small></span>${accLine(f)}</div>`;
        } else {
          main = `<div class="gps-main"><span class="k">To the basket</span><span class="gv dim">n/a</span><span class="acc">${live.err === "denied" ? "Location is off for this site. Turn it on in your browser settings to see distances." : live.err ? "Can’t get a GPS fix right now." : "Finding you"}</span></div>`;
        }
      }
    }
    $("#gps").innerHTML = main;
    renderTeeSign();
  }

  // ---------- Tee sign photos ----------
  // One photo per hole of a course layout, kept in IndexedDB on this phone (photos are too big for localStorage).
  const signs = new Map(); // key -> object URL, or null when there is none
  let signDb = null;
  const signKey = (r, h) => lk(r.course, r.layout) + "#" + h;
  function photoStore(mode) {
    signDb = signDb || new Promise((ok, no) => {
      const q = indexedDB.open("pinechain-photos", 1);
      q.onupgradeneeded = () => q.result.createObjectStore("signs");
      q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
    });
    return signDb.then(d => d.transaction("signs", mode).objectStore("signs"));
  }
  const idb = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  async function loadSign(key) {
    try { const b = await idb((await photoStore("readonly")).get(key)); signs.set(key, b ? URL.createObjectURL(b) : null); }
    catch (e) { signs.set(key, null); }
  }
  async function shrink(file) {
    // Phone photos run to 4 to 12 MB. The sign only needs to be readable, so keep the long edge at 1600 px.
    let img;
    try { img = await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch (e) { img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); }); }
    const w = img.width, h = img.height, k = Math.min(1, 1600 / Math.max(w, h));
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return new Promise(ok => c.toBlob(b => ok(b || file), "image/jpeg", 0.82));
  }
  function renderTeeSign() {
    const el = $("#teeSign"), r = active(); if (!el || !r) return;
    const key = signKey(r, ui.hole);
    if (!signs.has(key)) { el.dataset.key = key; loadSign(key).then(() => { if (el.dataset.key === key) renderTeeSign(); }); return; }
    if (el.dataset.key === key && el.dataset.has === String(!!signs.get(key))) return;
    el.dataset.key = key; el.dataset.has = String(!!signs.get(key));
    const url = signs.get(key);
    el.innerHTML = url
      ? `<button type="button" class="signthumb" data-sign="view" aria-label="Open the tee sign for hole ${ui.hole + 1}"><img src="${url}" alt=""><span>Tee sign</span></button>`
      : "";
  }
  $("#teeSign").addEventListener("click", e => {
    if (e.target.closest("[data-sign]")) openSignView();
  });
  $("#signFile").addEventListener("change", async e => {
    const file = e.target.files && e.target.files[0]; e.target.value = "";
    const r = active(); if (!file || !r) return;
    const key = signKey(r, ui.hole), h = ui.hole;
    try {
      const blob = await shrink(file);
      await idb((await photoStore("readwrite")).put(blob, key));
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      const old = signs.get(key); if (old) URL.revokeObjectURL(old);
      signs.set(key, URL.createObjectURL(blob));
      renderTeeSign(); if (sheetKind === "sign") openSignView();
      toast(`Tee sign saved for hole ${h + 1}.`); feel(1);
    } catch (err) { toast("Couldn’t save that photo. Try again."); }
  });
  function openSignView() {
    const r = active(); if (!r) return;
    const url = signs.get(signKey(r, ui.hole)); if (!url) return;
    const html = `<h2>Hole ${ui.hole + 1} tee sign</h2>
      <div class="signfull" data-signzoom><img src="${url}" alt="Tee sign for hole ${ui.hole + 1}"></div>
      <p class="fine">Saved on this phone for ${esc(r.course)}${r.layout ? ", " + esc(r.layout) : ""}. Tap the photo to zoom in, and drag to look around.</p>
      <div class="sheetbtns"><button type="button" class="btn" data-signact="retake">Retake</button><button type="button" class="btn danger" data-signact="remove">Remove</button></div>
      <button type="button" class="btn ghost block" data-close>Done</button>`;
    if (sheetKind === "sign") $("#sheetBody").innerHTML = html; else openSheet("sign", html);
  }
  $("#sheet").addEventListener("click", async e => {
    const z = e.target.closest("[data-signzoom]");
    if (z) {
      const img = z.querySelector("img"), box = z.getBoundingClientRect();
      const fx = (e.clientX - box.left) / box.width, fy = (e.clientY - box.top) / box.height;
      z.classList.toggle("zoom");
      if (z.classList.contains("zoom")) { z.scrollLeft = fx * img.offsetWidth - box.width / 2; z.scrollTop = fy * img.offsetHeight - box.height / 2; }
      return;
    }
    const b = e.target.closest("[data-signact]"); if (!b) return;
    const r = active(); if (!r) return;
    if (b.dataset.signact === "retake") { $("#signFile").click(); return; }
    const key = signKey(r, ui.hole);
    try { await idb((await photoStore("readwrite")).delete(key)); } catch (err) {}
    const old = signs.get(key); if (old) URL.revokeObjectURL(old);
    signs.set(key, null); closeSheet(); renderTeeSign(); toast(`Tee sign removed from hole ${ui.hole + 1}.`);
  });
  $("#gps").addEventListener("click", e => {
    const b = e.target.closest("[data-g]"); if (!b) return;
    const k = b.dataset.g, r = active();
    if (k === "cancel") { live.measure = null; renderSign(); }
    if (k === "mark" && live.measure && live.fix) {
      const m = G.dist(live.measure.from, live.fix.ll);
      if (m < 3) { toast("That’s less than 10 feet. Walk to where the disc landed first."); return; }
      db.throws.unshift({ id: uid(), m: Math.round(m * 10) / 10, at: new Date().toISOString(), course: r ? r.course : "", hole: ui.hole + 1, acc: Math.round(Math.max(live.measure.acc || 0, live.fix.acc || 0)) });
      live.measure = null; save(); renderSign();
      toast(`Saved a ${G.short(m)} ${G.shortU()} throw. It’s in your bag.`);
    }
  });

  // ---------- Round menu ----------
  function startMeasure() {
    if (!live.fix) {
      live.want = true; startLive();
      toast(live.err === "denied" ? "Location is off for this site." : "Finding you. Give it a few seconds, then choose Measure a throw again.");
      return;
    }
    live.measure = { from: live.fix.ll, acc: live.fix.acc }; renderSign();
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast("Walk to your disc, then tap It landed here.");
  }
  $("#roundMenu").addEventListener("click", () => {
    const r = active(); if (!r) return;
    const item = (k, label, cls = "") => `<button type="button" class="btn ${cls}" data-menu="${k}">${label}</button>`;
    openSheet("menu", `<h2>Hole ${ui.hole + 1}</h2><div class="menu">
      ${live.measure ? "" : item("measure", "Measure a throw")}
      ${item("pins", holeGeo(r, ui.hole) ? "Fix this hole’s tee or basket" : "Map this hole’s tee and basket")}
      ${item("sign", signs.get(signKey(r, ui.hole)) ? "Open the tee sign photo" : "Add a tee sign photo")}
      ${item("discard", "Discard this round", "off")}</div>
      <button type="button" class="btn ghost block" data-close>Close</button>`);
  });
  $("#sheet").addEventListener("click", e => {
    const b = e.target.closest("[data-menu]"); if (!b) return;
    const k = b.dataset.menu, r = active(); if (!r) return;
    if (k === "pins") { live.want = true; startLive(); renderPinsSheet(); return; }
    if (k === "sign" && signs.get(signKey(r, ui.hole))) { openSignView(); return; }
    closeSheet();
    if (k === "sign") $("#signFile").click();
    if (k === "measure") startMeasure();
    if (k === "discard") discardRound();
  });

  // ---------- Bottom sheet ----------
  let sheetKind = "", sheetFrom = null;
  function openSheet(kind, html) {
    if (!sheetKind) sheetFrom = document.activeElement;
    sheetKind = kind;
    const s = $("#sheet");
    s.innerHTML = `<div class="sheetcard" role="dialog" aria-modal="true" tabindex="-1" aria-label="${kind === "menu" ? "Round menu" : kind === "pins" ? "Tee and basket" : kind === "sign" ? "Tee sign" : kind === "install" ? "Add to Home Screen" : "Share"}"><div class="grab" aria-hidden="true"></div><div id="sheetBody">${html}</div></div>`;
    s.hidden = false; document.body.classList.add("locked");
    s.firstChild.focus({ preventScroll: true });
    requestAnimationFrame(() => s.classList.add("on"));
  }
  function closeSheet() {
    const s = $("#sheet"); s.classList.remove("on"); sheetKind = "";
    document.body.classList.remove("locked");
    if (sheetFrom && sheetFrom.isConnected) sheetFrom.focus({ preventScroll: true });
    setTimeout(() => { if (!s.classList.contains("on")) { s.hidden = true; s.innerHTML = ""; } }, 220);
  }
  $("#sheet").addEventListener("click", e => {
    if (e.target.id === "sheet" || e.target.closest("[data-close]")) { closeSheet(); return; }
    const b = e.target.closest("[data-pin]"); if (!b) return;
    const r = active(); if (!r) return;
    const key = lk(r.course, r.layout), h = ui.hole;
    db.pins[key] = db.pins[key] || {};
    const fix = db.pins[key][h] = db.pins[key][h] || {};
    const k = b.dataset.pin;
    if (k === "clear") { delete db.pins[key][h]; save(); renderSign(); renderPinsSheet(); toast("Back to the shared map for this hole."); return; }
    if (!live.fix) { toast("No GPS fix yet."); return; }
    fix[k] = live.fix.ll.slice(); save(); renderSign(); renderPinsSheet();
    toast(k === "tee" ? `Tee for hole ${h + 1} set.` : `Basket for hole ${h + 1} set.`);
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#sheet").hidden) closeSheet(); });

  function renderPinsSheet() {
    const r = active(); if (!r) { closeSheet(); return; }
    const g = holeGeo(r, ui.hole), f = live.fix;
    const c = r.courseId && db.courses[r.courseId];
    const gpsTxt = f ? accLine(f) : `<span class="acc">${live.err === "denied" ? "Location is off for this site. Turn it on in your browser settings first." : "Finding you"}</span>`;
    const html = `<h2>Hole ${ui.hole + 1} tee and basket</h2>
      <p>Stand on the tee or right under the basket, then tap. Your fix stays on this phone and is used every time you play this layout.</p>
      <div class="sheetgps">${gpsTxt}</div>
      <div class="sheetbtns">
        <button type="button" class="btn ${g && g.tee ? "" : "primary"}" data-pin="tee" ${f ? "" : "disabled"}>Set tee here</button>
        <button type="button" class="btn ${g && g.tee ? "primary" : ""}" data-pin="basket" ${f ? "" : "disabled"}>Set basket here</button>
      </div>
      ${g && g.fixed ? `<button type="button" class="link danger" data-pin="clear">Undo my changes on this hole</button>` : ""}
      ${c && c.osm ? `<p class="fine">Want to fix it for everyone? The course map comes from <a href="https://www.openstreetmap.org/${c.osm[0]}/${c.osm[1]}" target="_blank" rel="noopener">OpenStreetMap</a>, which anyone can edit.</p>` : ""}
      <button type="button" class="btn ghost block" data-close>Done</button>`;
    if (sheetKind === "pins") $("#sheetBody").innerHTML = html; else openSheet("pins", html);
  }

  // ---------- Courses near you ----------
  const near = { busy: false, err: null };
  const NEAR_FRESH = 6 * 3600e3;
  async function findNear() {
    near.busy = true; near.err = null; renderNearHero(); if (document.body.dataset.view === "courses") renderCourses();
    try {
      const f = await G.once();
      const list = await G.nearby(f.ll);
      const top = list.slice(0, 40);
      top.forEach(keepCourse);
      db.near = { ll: f.ll, at: new Date().toISOString(), ids: top.map(c => c.id) };
      save();
    } catch (e) { near.err = e.message === "denied" ? "denied" : e.message === "unavailable" ? "nogps" : "net"; }
    near.busy = false; renderNearHero(); if (document.body.dataset.view === "courses") renderCourses();
  }
  const nearErr = () => near.err === "denied" ? "Location is off for this site. You can turn it on in your browser settings, or search for a town on Courses."
    : near.err === "nogps" ? "Your phone couldn’t find its location. Try again outside, or search for a town on Courses."
    : "Couldn’t reach the course map. Check your signal and try again.";
  const nearList = () => (db.near ? db.near.ids.map(id => db.courses[id]).filter(Boolean) : []);
  // Real satellite photos of the course. Follows the Photo / Map choice on the course page.
  const hasPhoto = c => !!(c && c.ll && db.settings.sat !== false);
  const heroPhoto = c => `<div class="mos" style="width:512px;height:512px">${G.mosaic(c.ll, 256, innerWidth <= 700 ? 700 : 0)}</div>`;
  function renderNearHero() {
    const el = $("#nearHero"); if (!el) return;
    const list = nearList(), fresh = db.near && Date.now() - new Date(db.near.at) < NEAR_FRESH;
    let html;
    if (near.busy) html = `<h1 class="hname">Looking for courses near you</h1><p class="facts">This takes a few seconds.</p><div class="busy" aria-hidden="true"><i></i></div>`;
    else if (db.near && fresh && list.length) {
      const c = list[0], n = holeCount(c), more = list.length - 1;
      html = `<h1 class="hname">${esc(c.name)}</h1>
        <p class="facts">${[awayTxt(c) && awayTxt(c) + " away", n && n + " holes", parOf(c) && "par " + parOf(c)].filter(Boolean).join(". ")}.</p>
        <div class="acts"><button type="button" class="btn accent" data-play="${esc(c.id)}">Play here</button><a class="btn onpine" href="#course/${encodeURIComponent(c.id)}">See the course</a></div>
        ${more ? `<a class="morelink" href="#courses">${more} more course${more === 1 ? "" : "s"} nearby</a>` : ""}`;
    } else if (db.near && fresh && !list.length) {
      html = `<h1 class="hname">No mapped courses close by</h1><p class="facts">Nothing within 25 miles is on the shared map yet. Type your course below, or search a town on Courses.</p>`;
    } else {
      html = `<h1 class="hname">Find the course you’re at</h1>
        <p class="facts">${near.err ? nearErr() : "Pine & Chain checks your location once to list the disc golf courses near you. You can also type a course below."}</p>
        <div class="acts"><button type="button" class="btn accent" data-near>Find courses near me</button></div>`;
    }
    // The throw arc is built once and kept, so a re-render never cuts it off mid-flight.
    let bi = el.querySelector(".band-in");
    if (!bi) { el.innerHTML = `<div class="band-in"></div>`; bi = el.firstChild; }
    bi.innerHTML = html;
    let arcEl = el.querySelector(".arc");
    if (!arcEl && !near.busy) {
      el.insertAdjacentHTML("beforeend", `<div class="arc${calm() ? " still" : ""}" aria-hidden="true">
        <svg viewBox="0 0 300 130"><path class="arc-l" pathLength="1" d="M8 122 C 80 8, 196 -6, 254 74"/>
        <g class="arc-b"><path d="M246 78 h16 M254 70 v46 M244 92 h20 l-3 9 h-14 z M248 116 h12"/><path class="arc-c" d="M247 79 l3 13 M254 79 v13 M261 79 l-3 13"/></g></svg>
        <i class="arc-d"></i></div>`);
      arcEl = el.querySelector(".arc");
      const a = arcEl; setTimeout(() => a.classList.add("still"), 2400);
    }
    if (arcEl) arcEl.hidden = !!near.busy;
    // The photo is kept between redraws too, so it never blinks.
    const top = !near.busy && db.near && fresh && list.length ? list[0] : null;
    let ph = el.querySelector(".hero-ph");
    if (ph && (!hasPhoto(top) || ph.dataset.id !== top.id)) { ph.remove(); ph = null; }
    if (!ph && hasPhoto(top)) el.insertAdjacentHTML("afterbegin", `<div class="hero-ph" data-id="${esc(top.id)}" aria-hidden="true">${heroPhoto(top)}</div>`);
  }
  $("#nearHero").addEventListener("click", e => {
    if (e.target.closest("[data-near]")) { findNear(); return; }
    const p = e.target.closest("[data-play]");
    if (p) { const c = db.courses[p.dataset.play]; if (c) { pickCourse(c); loadCourseMap(c.id).catch(() => {}); $("#setupForm").scrollIntoView({ behavior: "smooth", block: "start" }); } }
  });

  // ---------- Courses tab ----------
  const cs = { q: "", label: "", ids: null, busy: false, err: null };
  const starSvg = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.5l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z"/></svg>`;
  function courseRow(c) {
    const n = holeCount(c), p = parOf(c), a = awayTxt(c), fav = db.favs.includes(c.id);
    const [num, unit] = a ? a.split(" ") : ["", ""];
    return `<li class="crow">
      <a href="#course/${encodeURIComponent(c.id)}">
        <span class="cp" aria-hidden="true">${hasPhoto(c) ? `<span class="mos">${G.mosaic(c.ll, 40, 0)}</span>` : ""}</span>
        <span class="cn">${esc(c.name)}</span>
        <span class="cm">${[n && n + " holes", p && "par " + p, roundsAt(c).length && roundsAt(c).length + " played"].filter(Boolean).join(", ") || "Holes not mapped yet"}</span>
        ${a ? `<span class="cd">${num}<small>${unit}</small></span>` : ""}
      </a>
      <button type="button" class="fav" data-fav="${esc(c.id)}" aria-pressed="${fav}" aria-label="${fav ? "Remove from" : "Add to"} favorites">${starSvg}</button>
    </li>`;
  }
  function renderCourses() {
    const favs = db.favs.map(id => db.courses[id]).filter(Boolean);
    const list = cs.ids ? cs.ids.map(id => db.courses[id]).filter(Boolean) : nearList();
    let body = "";
    if (cs.busy || near.busy) body += `<p class="loading">Looking up courses</p><div class="busy dark" aria-hidden="true"><i></i></div>`;
    else if (cs.err) body += `<p class="none">${esc(cs.err)}</p>`;
    else if (near.err && !cs.ids) body += `<p class="none">${nearErr()}</p>`;
    if (favs.length) body += `<h2 class="sect">Favorites</h2><ul class="clist">${favs.map(courseRow).join("")}</ul>`;
    if (!cs.busy && !near.busy) {
      if (cs.ids) {
        body += `<div class="secth"><h2 class="sect">${esc(cs.label)}</h2><button type="button" class="link" data-clear>Back to near me</button></div>`;
        body += list.length ? `<ul class="clist">${list.map(courseRow).join("")}</ul>` : `<p class="none">No mapped courses there. Try a nearby town.</p>`;
      } else if (db.near) {
        body += `<div class="secth"><h2 class="sect">Near you</h2><button type="button" class="link" data-near>Refresh</button></div>`;
        body += list.length ? `<ul class="clist">${list.map(courseRow).join("")}</ul>` : `<p class="none">No mapped courses within 25 miles. Search a town to look somewhere else.</p>`;
      } else {
        body += `<div class="empty"><p>See every disc golf course on the shared map near where you’re standing.</p><button type="button" class="btn primary" data-near>Find courses near me</button></div>`;
      }
    }
    body += `<p class="fine">Course maps come from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, built by volunteers. A course with no holes shown just hasn’t been mapped yet.</p>`;
    $("#courseList2").innerHTML = body;
    const n = list.length;
    $("#coursesSub").textContent = cs.ids ? (/^Near /.test(cs.label) ? `${n} course${n === 1 ? "" : "s"} near ${cs.label.slice(5)}.` : `${n} course${n === 1 ? "" : "s"} found.`) : db.near ? `${n} course${n === 1 ? "" : "s"} within 25 miles.` : "Every mapped course near you, free.";
  }
  $("#courseList2").addEventListener("click", e => {
    const row = e.target.closest(".crow a");
    if (row) { document.querySelectorAll(".cp").forEach(n => { n.style.viewTransitionName = ""; }); const p = row.querySelector(".cp"); if (p) p.style.viewTransitionName = "coursephoto"; }
    const f = e.target.closest("[data-fav]");
    if (f) { const id = f.dataset.fav; db.favs = db.favs.includes(id) ? db.favs.filter(x => x !== id) : [id, ...db.favs]; save(); renderCourses(); return; }
    if (e.target.closest("[data-near]")) { cs.ids = null; findNear(); return; }
    if (e.target.closest("[data-clear]")) { cs.ids = null; cs.err = null; $("#cq").value = ""; renderCourses(); }
  });
  $("#courseSearch").addEventListener("submit", async e => {
    e.preventDefault();
    const q = $("#cq").value.trim(); if (!q) return;
    $("#cq").blur();
    cs.busy = true; cs.err = null; renderCourses();
    try {
      // A course name already on this phone’s list comes up at once, with no network.
      const named = await G.byName(q), from = here();
      if (named.length) {
        if (from) named.sort((a, b) => G.dist(from, a.ll) - G.dist(from, b.ll));
        named.slice(0, 40).forEach(keepCourse);
        cs.ids = named.slice(0, 40).map(c => c.id); cs.label = "Courses named \u201c" + q + "\u201d";
      } else {
        const hits = await G.place(/^\d{5}$/.test(q) ? q + ", USA" : q);
        if (!hits.length) throw new Error("nothing");
        const top = hits[0];
        const isCourse = top.type === "disc_golf_course";
        const list = await G.nearby(top.ll, isCourse ? 3000 : 40000);
        list.slice(0, 40).forEach(keepCourse);
        cs.ids = list.slice(0, 40).map(c => c.id);
        cs.label = isCourse ? "Search results" : "Near " + top.short;
      }
      save();
    } catch (err) { cs.err = err.message === "nothing" ? `Couldn’t find "${q}". Try a town name or a zip code.` : "Couldn’t reach the course map. Check your signal and try again."; cs.ids = null; }
    cs.busy = false; renderCourses();
  });

  // ---------- One course ----------
  let cmap = null;
  function renderCourse(id) {
    if (cmap) { cmap.remove(); cmap = null; }
    const c = db.courses[id];
    if (!c) { $("#courseDetail").innerHTML = `<div class="col"><a class="back" href="#courses">&larr; Courses</a><p class="none">That course isn’t saved on this phone. Find it on the Courses tab.</p></div>`; return; }
    const rs = roundsAt(c), me = mainPlayer();
    const mine = me ? rs.filter(r => r.players.includes(me) && played(r, me).length === r.pars.length) : [];
    const best = mine.length ? mine.reduce((a, r) => toPar(r, me) < toPar(a, me) ? r : a) : null;
    const n = holeCount(c), p = parOf(c), fav = db.favs.includes(c.id);
    const ios = /iPhone|iPad|Mac/.test(navigator.userAgent);
    const dir = c.ll ? (ios ? `https://maps.apple.com/?daddr=${c.ll[0]},${c.ll[1]}` : `https://www.google.com/maps/dir/?api=1&destination=${c.ll[0]},${c.ll[1]}`) : "";
    const facts = [[n || "n/a", "Holes"], [p || "n/a", "Par"], [awayTxt(c) || "n/a", "Away"], [best ? fmtPar(toPar(best, me)) : "n/a", "Your best"]];
    const info = [c.fee === "yes" ? "Costs money to play" : c.fee === "no" ? "Free to play" : "", c.access === "private" ? "Private" : c.access === "customers" ? "Customers only" : "", c.lit === "yes" ? "Lit at night" : "", c.operator ? "Run by " + c.operator : ""].filter(Boolean);
    $("#courseDetail").innerHTML = `
      <div class="band">
        ${hasPhoto(c) ? `<div class="hero-ph" aria-hidden="true">${heroPhoto(c)}</div>` : ""}
        <div class="band-in">
          <a class="back light" href="#courses" aria-label="Back to Courses">&larr;</a>
          <h1 class="hname">${esc(c.name)}</h1>
          <dl class="facts4">${facts.map(([v, k]) => `<div><dt>${k}</dt><dd>${esc(String(v)).replace(/ (ft|m|mi|km)$/, "<small>$1</small>")}</dd></div>`).join("")}</dl>
          <div class="acts">
            <button type="button" class="btn accent" id="cPlay">Play here</button>
            ${dir ? `<a class="btn onpine" href="${dir}" target="_blank" rel="noopener">Directions</a>` : ""}
            <button type="button" class="btn onpine icononly fav" id="cFav" aria-pressed="${fav}" aria-label="${fav ? "Remove from" : "Add to"} favorites">${starSvg}</button>
          </div>
        </div>
      </div>
      <div class="cmapwrap"><div id="cmap" class="cmap" role="img" aria-label="Map of ${esc(c.name)}"></div><div class="basesw" role="group" aria-label="Map style"><button type="button" data-base="sat" aria-pressed="true">Photo</button><button type="button" data-base="map" aria-pressed="false">Map</button></div></div>
      <div class="col">
        <div id="cHoles"></div>
        ${info.length || c.web ? `<p class="cinfo">${info.map(esc).join(". ")}${info.length ? "." : ""} ${c.web ? `<a href="${esc(/^https?:/.test(c.web) ? c.web : "https://" + c.web)}" target="_blank" rel="noopener">Course website</a>` : ""}</p>` : ""}
        ${rs.length ? `<h2 class="sect">Your rounds here</h2><ul class="rounds">${rs.slice(0, 8).map(r => roundRow(r, me)).join("")}</ul>` : ""}
        <p class="fine">Something wrong on the map? It comes from <a href="https://www.openstreetmap.org/${c.osm ? c.osm[0] + "/" + c.osm[1] : ""}" target="_blank" rel="noopener">OpenStreetMap</a>, which anyone can fix. Tees and baskets you lay out yourself stay on your phone.</p>
      </div>`;
    $("#cPlay").onclick = () => {
      if (active()) { toast("Finish or discard the round in progress first."); location.hash = "#play"; return; }
      ui.pick = c.id; if (location.hash === "#play") route(); else location.hash = "#play";
    };
    $("#cFav").onclick = () => { db.favs = db.favs.includes(c.id) ? db.favs.filter(x => x !== c.id) : [c.id, ...db.favs]; save(); renderCourse(id); };
    drawCourseMap(c);
    renderCourseHoles(c);
    if (ui.layAt && ui.layAt.id === c.id) { const n = ui.layAt.n; ui.layAt = null; setTimeout(() => startLayout(c, n), 50); }
    if (!c.map || Date.now() - new Date(c.map.fetched) > MAP_TTL) {
      $("#cHoles").innerHTML = `<p class="loading">Loading the holes</p><div class="busy dark" aria-hidden="true"><i></i></div>`;
      loadCourseMap(c.id).then(() => { if (location.hash === "#course/" + encodeURIComponent(c.id)) { drawCourseMap(c); renderCourseHoles(c); } })
        .catch(() => { if (!c.map) $("#cHoles").innerHTML = `<p class="none">Couldn’t load the holes. Check your signal, then open this course again.</p>`; });
    }
  }
  // Holes for a course’s main layout: the shared map, with anything set on this phone laid over it.
  function layoutHoles(c) {
    const base = c.map ? c.map.holes : [], mine = db.pins[lk(c.name, "")] || {};
    const n = Math.max(base.reduce((m, h) => Math.max(m, h.n), 0), ...Object.keys(mine).map(k => +k + 1), 0);
    const out = [];
    for (let i = 1; i <= n; i++) {
      const g = Object.assign({ n: i }, base.find(h => h.n === i) || {}), f = mine[i - 1] || {};
      if (f.tee) g.tee = f.tee; if (f.basket) g.basket = f.basket;
      if (f.tee || f.basket) { g.mine = true; g.path = g.tee && g.basket ? [g.tee, ...(f.bends || []), g.basket] : null; g.len = g.path ? pathLen(g.path) : null; }
      out.push(g);
    }
    return out;
  }
  function renderCourseHoles(c) {
    const el = $("#cHoles"); if (!el) return;
    if (!c.map && !Object.keys(db.pins[lk(c.name, "")] || {}).length) return;
    const hs = layoutHoles(c).filter(h => h.tee || h.basket || h.par);
    const lay = `<div class="layrow"><button type="button" class="btn primary" id="cLay">${hs.length ? "Edit the hole layout" : "Lay out the holes"}</button>${hs.some(h => h.mine) ? `<button type="button" class="btn" id="cSend">Send this layout</button>` : ""}</div>`;
    if (!hs.length) { el.innerHTML = lay + `<p class="none">This course’s holes aren’t mapped yet. Lay them out on the photo from home, or set each tee and basket as you play.</p>`; return; }
    const u = G.shortU();
    el.innerHTML = lay + `<h2 class="sect">Holes</h2><div class="tablewrap tcard"><table class="htable"><thead><tr><th scope="col">Hole</th><th scope="col">Par</th><th scope="col" class="r">Length</th></tr></thead><tbody>
      ${hs.map(h => `<tr><th scope="row">${h.n}</th><td>${h.par || "n/a"}</td><td class="r">${h.len ? G.short(h.len) + " " + u : "n/a"}</td></tr>`).join("")}</tbody></table></div>`;
  }
  $("#courseDetail").addEventListener("click", e => {
    const id = decodeURIComponent((location.hash.split("/")[1] || "")), c = db.courses[id]; if (!c) return;
    if (e.target.closest("#cLay")) startLayout(c);
    else if (e.target.closest("#cSend")) sendLayout(c);
    else if (e.target.closest("[data-base]")) { db.settings.sat = e.target.closest("[data-base]").dataset.base === "sat"; save(); drawCourseMap(c); }
  });

  let baseLayer = null;
  function setBase(c) {
    if (baseLayer) cmap.removeLayer(baseLayer);
    const sat = db.settings.sat !== false;
    baseLayer = sat ? G.satLayer(L) : L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    baseLayer.addTo(cmap);
    document.querySelectorAll("[data-base]").forEach(b => b.setAttribute("aria-pressed", String((b.dataset.base === "sat") === sat)));
  }
  function drawCourseMap(c) {
    const el = $("#cmap"); if (!el || !window.L || !c.ll) { if (el) el.parentElement.hidden = true; return; }
    if (cmap) { cmap.remove(); cmap = null; }
    baseLayer = null;
    cmap = L.map(el, { zoomControl: false, scrollWheelZoom: false, tap: true, attributionControl: true, maxZoom: 20 });
    cmap.attributionControl.setPrefix(false);
    setBase(c);
    const pts = [], opts = [];
    const m = c.map;
    if (m && m.outline && m.outline.length > 2) { L.polygon(m.outline, { color: "#24493a", weight: 2, fillColor: "#24493a", fillOpacity: .08, interactive: false }).addTo(cmap); opts.push(...m.outline); }
    let li = 0;
    layoutHoles(c).forEach(h => {
      if (h.path) { const pl = L.polyline(h.path, { color: "#ff6a2b", weight: 4, opacity: .95, lineCap: "round", className: "holeline" }).addTo(cmap); pts.push(...h.path); const pe = pl.getElement && pl.getElement(); if (pe) { pe.setAttribute("pathLength", "1"); pe.style.setProperty("--i", li++); } }
      if (h.tee) { L.marker(h.tee, { icon: L.divIcon({ className: "mk-tee", html: "", iconSize: [14, 8] }), interactive: false }).addTo(cmap); pts.push(h.tee); }
      if (h.basket) { L.marker(h.basket, { icon: L.divIcon({ className: "mk-basket", html: `<span>${h.n}</span>`, iconSize: [26, 26] }), title: "Hole " + h.n }).addTo(cmap); pts.push(h.basket); }
    });
    // Frame the holes when the map has them, so the numbers stay readable in a big park.
    const frame = pts.length > 1 ? pts : opts;
    if (frame.length > 1) cmap.fitBounds(L.latLngBounds(frame), { padding: [28, 28], maxZoom: 18 });
    else { cmap.setView(c.ll, 16); L.marker(c.ll, { icon: L.divIcon({ className: "mk-basket", html: `<span>&bull;</span>`, iconSize: [26, 26] }) }).addTo(cmap); }
    const f = live.fix || (G.current && G.current());
    if (f && f.ll && G.dist(f.ll, c.ll) < 5000) L.circleMarker(f.ll, { radius: 7, color: "#fff", weight: 3, fillColor: "#2a7de1", fillOpacity: 1 }).addTo(cmap);
  }

  // ---------- Laying out holes on the photo ----------
  const lay = { c: null, n: 1, layer: null, stopGps: null, fix: null };
  const layFix = () => { const key = lk(lay.c.name, ""); db.pins[key] = db.pins[key] || {}; return db.pins[key]; };
  function startLayout(c, n) {
    lay.c = c; const hs = layoutHoles(c);
    const firstOpen = hs.find(h => !h.tee || !h.basket);
    lay.n = n || (firstOpen ? firstOpen.n : hs.length ? Math.min(hs.length + 1, 36) : 1);
    document.body.classList.add("laying");
    $(".cmapwrap").insertAdjacentHTML("afterend", `<div class="laybar" id="layBar" role="region" aria-label="Lay out the holes"></div>`);
    db.settings.sat = true; save(); setBase(c);
    cmap.dragging.enable(); cmap.touchZoom.enable(); cmap.doubleClickZoom.disable();
    setTimeout(() => cmap.invalidateSize(), 260);
    lay.layer = L.layerGroup().addTo(cmap);
    cmap.on("click", layTap);
    lay.stopGps = G.watch(f => { lay.fix = f; const b = $("#layGps"); if (b) b.disabled = !f; });
    drawLayout(true);
    $(".cmapwrap").scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
  }
  function endLayout() {
    if (!lay.c) return;
    const c = lay.c; lay.c = null;
    if (lay.stopGps) { lay.stopGps(); lay.stopGps = null; }
    document.body.classList.remove("laying");
    const bar = $("#layBar"); if (bar) bar.remove();
    if (cmap) cmap.off("click", layTap);
    if (location.hash === "#course/" + encodeURIComponent(c.id)) { drawCourseMap(c); renderCourseHoles(c); setTimeout(() => cmap && cmap.invalidateSize(), 260); }
  }
  window.addEventListener("hashchange", () => { if (lay.c) { if (lay.stopGps) lay.stopGps(); lay.stopGps = null; lay.c = null; document.body.classList.remove("laying"); } });
  function layPut(ll) {
    const all = layFix(), f = all[lay.n - 1] = all[lay.n - 1] || {};
    if (!f.tee) f.tee = ll;
    else if (!f.basket) f.basket = ll;
    else {
      // A bend goes between the points it sits closest to along the fairway.
      const path = [f.tee, ...(f.bends || []), f.basket];
      let best = 0, cost = Infinity;
      for (let i = 0; i < path.length - 1; i++) { const d = G.dist(path[i], ll) + G.dist(ll, path[i + 1]) - G.dist(path[i], path[i + 1]); if (d < cost) { cost = d; best = i; } }
      f.bends = f.bends || []; f.bends.splice(best, 0, ll);
    }
    save(); feel(1); drawLayout();
  }
  function layTap(e) { if (lay.c) layPut([+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]); }
  function drawLayout(frame) {
    if (!lay.c || !cmap) return;
    lay.layer.clearLayers();
    const hs = layoutHoles(lay.c), cur = hs.find(h => h.n === lay.n) || { n: lay.n };
    const f = layFix()[lay.n - 1] || {};
    hs.forEach(h => {
      if (h.n === lay.n || !h.path) return;
      L.polyline(h.path, { color: "#fff", weight: 3, opacity: .55, dashArray: "2 6", interactive: false }).addTo(lay.layer);
      L.marker(h.basket, { icon: L.divIcon({ className: "mk-basket dim", html: `<span>${h.n}</span>`, iconSize: [22, 22] }), interactive: false }).addTo(lay.layer);
    });
    const path = cur.tee && cur.basket ? [cur.tee, ...(f.bends || []), cur.basket] : null;
    if (path) L.polyline(path, { color: "#ff6a2b", weight: 5, opacity: .95, lineCap: "round", interactive: false }).addTo(lay.layer);
    const drag = (k, i) => ev => {
      const all = layFix(), x = all[lay.n - 1] = all[lay.n - 1] || {}, ll = ev.target.getLatLng(), v = [+ll.lat.toFixed(6), +ll.lng.toFixed(6)];
      if (k === "bend") x.bends[i] = v; else x[k] = v;
      save(); drawLayout();
    };
    if (cur.tee) L.marker(cur.tee, { draggable: true, icon: L.divIcon({ className: "mk-lay tee", html: "<span>Tee</span>", iconSize: [44, 26] }) }).on("dragend", drag("tee")).addTo(lay.layer);
    if (cur.basket) L.marker(cur.basket, { draggable: true, icon: L.divIcon({ className: "mk-lay basket", html: `<span>${lay.n}</span>`, iconSize: [34, 34] }) }).on("dragend", drag("basket")).addTo(lay.layer);
    (f.bends || []).forEach((p, i) => L.marker(p, { draggable: true, title: "Bend. Tap to remove.", icon: L.divIcon({ className: "mk-lay bend", html: "", iconSize: [18, 18] }) })
      .on("dragend", drag("bend", i)).on("click", () => { const x = layFix()[lay.n - 1]; x.bends.splice(i, 1); save(); drawLayout(); }).addTo(lay.layer));
    if (frame) {
      const near = path || [cur.tee, cur.basket].filter(Boolean);
      const prev = hs.find(h => h.n === lay.n - 1);
      if (near.length) cmap.setView(near.length > 1 ? L.latLngBounds(near).getCenter() : near[0], Math.max(cmap.getZoom(), 18));
      else if (prev && prev.basket) cmap.setView(prev.basket, Math.max(cmap.getZoom(), 18));
      else cmap.setView(lay.c.ll, 18);
    }
    renderLayBar(cur, f);
  }
  function renderLayBar(cur, f) {
    const bar = $("#layBar"); if (!bar) return;
    const total = Math.max(holeCount(lay.c) || 18, ...layoutHoles(lay.c).map(h => h.n));
    const done = layoutHoles(lay.c).filter(h => h.tee && h.basket).length;
    const step = !cur.tee ? `Tap the photo where hole ${lay.n}’s tee pad is.` : !cur.basket ? `Now tap where hole ${lay.n}’s basket is.`
      : `Drag the tee or basket to fine-tune. Tap the photo to bend the fairway around trees.`;
    bar.innerHTML = `<div class="laytop">
        <button type="button" class="pbtn" data-l="prev" aria-label="Previous hole" ${lay.n > 1 ? "" : "disabled"}>&lsaquo;</button>
        <div class="layn"><b>Hole ${lay.n}</b><span>${done} of ${total} laid out${cur.len ? `. ${G.short(cur.len)} ${G.shortU()}` : ""}</span></div>
        <button type="button" class="pbtn" data-l="next" aria-label="Next hole" ${lay.n < 36 ? "" : "disabled"}>&rsaquo;</button>
      </div>
      <p class="laystep">${step}</p>
      <div class="layacts">
        <button type="button" class="btn" id="layGps" data-l="gps" ${lay.fix ? "" : "disabled"}>${!cur.tee ? "Tee is where I’m standing" : !cur.basket ? "Basket is where I’m standing" : "Bend where I’m standing"}</button>
        ${cur.mine ? `<button type="button" class="link danger" data-l="clear">Clear hole ${lay.n}</button>` : ""}
      </div>
      <div class="layrow"><button type="button" class="btn primary" data-l="${cur.tee && cur.basket && lay.n < total ? "next" : "done"}">${cur.tee && cur.basket && lay.n < total ? `Next hole` : "Done"}</button>${cur.tee && cur.basket && lay.n < total ? `<button type="button" class="btn" data-l="done">Done for now</button>` : ""}</div>`;
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("#layBar [data-l]"); if (!b || !lay.c) return;
    const k = b.dataset.l;
    if (k === "prev" && lay.n > 1) { lay.n--; drawLayout(true); }
    else if (k === "next" && lay.n < 36) { lay.n++; drawLayout(true); }
    else if (k === "gps" && lay.fix) layPut(lay.fix.ll.map(v => +v.toFixed(6)));
    else if (k === "clear") { delete layFix()[lay.n - 1]; save(); drawLayout(); toast(`Hole ${lay.n} cleared.`); }
    else if (k === "done") { endLayout(); toast("Layout saved on this phone."); }
  });

  // ---------- Sending a layout ----------
  // The whole layout rides in the link itself, so nothing is uploaded anywhere.
  const b64u = str => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64u = str => decodeURIComponent(escape(atob(str.replace(/-/g, "+").replace(/_/g, "/"))));
  async function sendLayout(c) {
    const mine = db.pins[lk(c.name, "")] || {};
    const h = Object.entries(mine).filter(([, f]) => f.tee || f.basket).map(([i, f]) => [+i, f.tee || 0, f.basket || 0, f.bends && f.bends.length ? f.bends : 0]);
    if (!h.length) return;
    const url = location.origin + location.pathname + "#layout=" + b64u(JSON.stringify({ v: 1, id: c.id, name: c.name, ll: c.ll, osm: c.osm, holes: c.holes, h }));
    const text = `Hole layout for ${c.name} in Pine & Chain`;
    try { if (navigator.share) { await navigator.share({ title: text, url }); return; } } catch (err) { if (err && err.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); toast("Link copied. Paste it in a text to send it."); } catch (err) { toast("Couldn’t copy the link on this phone."); }
  }
  async function takeLayout(code) {
    let d; try { d = JSON.parse(unb64u(code)); } catch (e) { toast("That layout link didn’t come through whole."); return null; }
    if (!d || !d.name || !Array.isArray(d.h) || !d.h.length) { toast("That layout link didn’t come through whole."); return null; }
    const ok = await ask(`Add the hole layout for ${d.name}? It has ${d.h.length} hole${d.h.length === 1 ? "" : "s"}, and replaces any you’ve set there.`, "Add layout");
    if (!ok) return null;
    const okPt = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) ? [+p[0], +p[1]] : null;
    const key = lk(String(d.name), ""), out = {};
    d.h.forEach(([i, t, b, bends]) => {
      if (!Number.isInteger(i) || i < 0 || i > 35) return;
      const f = {}; if (okPt(t)) f.tee = okPt(t); if (okPt(b)) f.basket = okPt(b);
      if (Array.isArray(bends)) f.bends = bends.map(okPt).filter(Boolean).slice(0, 8);
      if (f.tee || f.basket) out[i] = f;
    });
    db.pins[key] = out;
    let id = typeof d.id === "string" ? d.id : null;
    if (id && !db.courses[id] && okPt(d.ll) && Array.isArray(d.osm)) keepCourse({ id, name: String(d.name), ll: okPt(d.ll), osm: d.osm, holes: d.holes });
    save(); toast(`Layout for ${d.name} added.`);
    return id && db.courses[id] ? id : null;
  }

  // ---------- Offline ----------
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    // A home-screen app on iPhone resumes instead of reloading, so look for a new version each time it comes back,
    // and switch to it straight away. Rounds are saved as you go, so nothing is lost.
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    let swapped = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !swapped) { swapped = true; location.reload(); } });
  }

  initSetup();
  route();

  // Launch moment, once per visit.
  (() => {
    const sp = $("#splash"); if (!sp || sp.hidden) return;
    try { sessionStorage.setItem("pc.sp", "1"); } catch (e) {}
    let gone = false;
    const end = () => { if (gone) return; gone = true; sp.classList.add("out"); setTimeout(() => { sp.hidden = true; installHint(); }, 420); };
    sp.addEventListener("click", end); setTimeout(end, 1900);
  })();
  if ($("#splash").hidden) setTimeout(installHint, 600);
  function installHint() {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!ios || navigator.standalone || matchMedia("(display-mode: standalone)").matches) return;
    if (localStorage.getItem("pc.hint") || localStorage.getItem("pinechain.tip")) return;
    localStorage.setItem("pc.hint", "1");
    openSheet("install", `<h2>Put it on your Home Screen</h2>
      <p>Pine &amp; Chain opens full screen from there and keeps working when the course has no signal.</p>
      <ol class="steps"><li>Tap the Share button at the bottom of Safari.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li></ol>
      <button type="button" class="btn primary block" data-close>Got it</button>`);
  }
})();
