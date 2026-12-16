/* Pine & Chain: scorecard, round history, UDisc import, backup. Everything is stored on this device. */
(() => {
  "use strict";

  // ---------- Storage ----------
  const KEY = "pinechain.v1";
  const blank = () => ({ v: 1, players: [], layouts: {}, rounds: [], active: null, lastPlayers: [] });
  let db;
  try { db = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || "null") || {}); } catch (e) { db = blank(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast("Couldn't save. Your phone may be out of space."); } };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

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
  const fmtPar = n => n == null ? "–" : n === 0 ? "E" : (n > 0 ? "+" + n : "−" + Math.abs(n));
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
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 3200); }

  // ---------- Routing ----------
  const views = ["play", "rounds", "round", "bag"];
  function route() {
    const h = (location.hash || "#play").slice(1);
    const [name, arg] = h.split("/");
    const v = views.includes(name) ? name : "play";
    views.forEach(x => { $("#view-" + x).hidden = x !== v; });
    document.querySelectorAll(".tabs a").forEach(a => a.setAttribute("aria-current", (a.dataset.tab === v || (v === "round" && a.dataset.tab === "rounds")) ? "page" : "false"));
    document.body.dataset.view = v;
    if (v === "play") renderPlay();
    if (v === "rounds") renderRounds();
    if (v === "round") renderRoundDetail(arg);
    if (v === "bag" && window.FlightTool) window.FlightTool.render();
    renderBar();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  function renderBar() {
    const r = active();
    $("#barCtx").textContent = r && document.body.dataset.view !== "play" ? `Hole ${ui.hole + 1} in progress` : "";
    $("#barCtx").onclick = r ? () => { location.hash = "#play"; } : null;
  }

  // ---------- Setup ----------
  const setup = { holes: 18, custom: false, players: [] };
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
  $("#course").addEventListener("input", () => { updateLayoutHint(); renderSetupHolesOnly(); });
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
    startRound({ course, layout: $("#layout").value.trim(), holes: setup.holes, players: setup.players.slice() });
  });

  function startRound({ course, layout, holes, players }) {
    const L = db.layouts[lk(course, layout)];
    const pars = L && L.pars.length === holes ? L.pars.slice() : Array.from({ length: holes }, (_, i) => (L && L.pars[i]) || 3);
    const r = { id: uid(), course, layout, pars, players, scores: Object.fromEntries(players.map(id => [id, Array(holes).fill(null)])), start: new Date().toISOString(), end: null, source: "app" };
    db.rounds.unshift(r); db.active = r.id; db.lastPlayers = players.slice();
    save(); ui.hole = 0; renderPlay();
  }

  // ---------- Live round ----------
  const ui = { hole: 0, filterPlayer: null, filterCourse: "" };
  const active = () => db.rounds.find(r => r.id === db.active) || null;

  function renderPlay() {
    const r = active();
    $("#setup").hidden = !!r || !!ui.summary;
    $("#live").hidden = !r;
    $("#summary").hidden = !ui.summary || !!r;
    if (ui.summary && !r) { renderSummary(); return; }
    if (!r) { if (!setup.players.length) initSetup(); renderSetup(); return; }
    if (ui.hole >= r.pars.length) ui.hole = r.pars.length - 1;
    const h = ui.hole, par = r.pars[h];
    $("#holeNo").textContent = h + 1;
    $("#holeOf").textContent = `of ${r.pars.length}`;
    $("#parVal").textContent = par;
    $("#liveWhere").textContent = r.course + (r.layout ? ` · ${r.layout}` : "");
    $("#strip").innerHTML = r.pars.map((p, i) => {
      const done = r.players.every(id => r.scores[id][i] != null);
      return `<button type="button" data-hole="${i}" class="${i === h ? "cur" : ""} ${done ? "done" : ""}" aria-label="Hole ${i + 1}${done ? ", scored" : ""}" ${i === h ? 'aria-current="step"' : ""}>${i + 1}</button>`;
    }).join("");
    const cur = $("#strip .cur"); if (cur) cur.scrollIntoView({ block: "nearest", inline: "center" });
    $("#scores").innerHTML = r.players.map(id => {
      const s = r.scores[id][h], tp = toPar(r, id);
      const shown = s ?? par;
      return `<li class="${s == null ? "unset" : ""}">
        <div class="who"><span class="pn">${esc(pname(id))}</span><span class="tp ${parClass(tp)}">${fmtPar(tp)}<small>${total(r, id) || ""}</small></span></div>
        <div class="step" role="group" aria-label="${esc(pname(id))} strokes on hole ${h + 1}">
          <button type="button" data-d="-1" data-p="${id}" aria-label="One fewer">&minus;</button>
          <button type="button" class="sv k-${scoreKind(s, par)}" data-set="${id}" aria-label="${s == null ? "Not scored. Tap to record par" : s + " strokes"}">${shown}</button>
          <button type="button" data-d="1" data-p="${id}" aria-label="One more">+</button>
        </div></li>`;
    }).join("");
    const last = h === r.pars.length - 1;
    $("#nextHole").textContent = last ? "Finish round" : "Next hole";
    $("#prevHole").disabled = h === 0;
    $("#liveCard").innerHTML = cardTable(r, h);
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
    if (b.dataset.set) { const cur = r.scores[b.dataset.set][ui.hole]; setScore(b.dataset.set, cur == null ? par : cur); return; }
    const pid = b.dataset.p, d = +b.dataset.d;
    const cur = r.scores[pid][ui.hole];
    setScore(pid, (cur == null ? par : cur) + d);
    if (navigator.vibrate) navigator.vibrate(8);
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
  $("#discardRound").addEventListener("click", async () => {
    const r = active(); if (!r) return;
    if (!(await ask("Discard this round? Its scores will be deleted.", "Discard", true))) return;
    db.rounds = db.rounds.filter(x => x.id !== r.id); db.active = null; save(); renderPlay(); toast("Round discarded.");
  });

  function renderSummary() {
    const r = db.rounds.find(x => x.id === ui.summary);
    if (!r) { ui.summary = null; renderPlay(); return; }
    const ranked = r.players.slice().sort((a, b) => (toPar(r, a) ?? 99) - (toPar(r, b) ?? 99));
    const best = toPar(r, ranked[0]);
    $("#summary").innerHTML = `
      <div class="hero"><h2>Round done</h2><p>${esc(r.course)}${r.layout ? " · " + esc(r.layout) : ""} · ${dayStr(r.start)}</p></div>
      <ol class="podium">${ranked.map(id => { const tp = toPar(r, id); return `
        <li class="${tp === best ? "lead" : ""}"><span class="pn">${esc(pname(id))}</span><span class="big ${parClass(tp)}">${fmtPar(tp)}</span><span class="tot">${total(r, id)} throws</span></li>`; }).join("")}</ol>
      <div class="sheet flush"><div class="tablewrap">${cardTable(r)}</div></div>
      <div class="holenav">
        <button type="button" class="btn" id="sumDone">Done</button>
        <button type="button" class="btn primary" id="sumAgain">Play this layout again</button>
      </div>`;
    $("#sumDone").onclick = () => { ui.summary = null; renderPlay(); };
    $("#sumAgain").onclick = () => { ui.summary = null; startRound({ course: r.course, layout: r.layout, holes: r.pars.length, players: r.players.slice() }); };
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
    $("#roundsSub").textContent = all.length ? `${all.length} round${all.length === 1 ? "" : "s"} saved. No limit, ever.` : "Finished rounds land here. There's no limit on how many you keep.";

    // Stats for the chosen player
    if (me && list.length) {
      const tps = list.map(r => ({ r, tp: toPar(r, me), full: played(r, me).length === r.pars.length }));
      const full18 = tps.filter(x => x.full && x.r.pars.length >= 18);
      const pool = full18.length ? full18 : tps.filter(x => x.full);
      const avg = pool.length ? pool.reduce((a, x) => a + x.tp, 0) / pool.length : null;
      const best = pool.length ? pool.reduce((a, x) => x.tp < a.tp ? x : a) : null;
      let birdies = 0, pars = 0, holes = 0;
      list.forEach(r => (r.scores[me] || []).forEach((s, i) => { if (s == null || r.parsGuessed) return; holes++; const d = s - r.pars[i]; if (d < 0) birdies++; if (d === 0) pars++; }));
      const avgTxt = avg == null ? "–" : (Math.abs(avg) < 0.05 ? "E" : (avg > 0 ? "+" : "−") + Math.abs(avg).toFixed(1));
      $("#stats").innerHTML = `
        <div class="stat"><span class="v">${list.length}</span><span class="k">Rounds</span></div>
        <div class="stat"><span class="v ${best ? parClass(best.tp) : ""}">${best ? fmtPar(best.tp) : "–"}</span><span class="k">Best${full18.length ? " 18" : ""}</span></div>
        <div class="stat"><span class="v">${avgTxt}</span><span class="k">Average</span></div>
        <div class="stat"><span class="v">${holes ? Math.round(birdies / holes * 100) + "%" : "–"}</span><span class="k">Birdie rate</span></div>`;
    } else $("#stats").innerHTML = "";

    const people = db.players.filter(p => all.some(r => r.players.includes(p.id)));
    $("#filters").innerHTML = (people.length > 1 ? `<div class="seg" role="group" aria-label="Whose rounds">${people.map(p => `<button type="button" data-fp="${p.id}" aria-pressed="${p.id === me}">${esc(p.name)}</button>`).join("")}</div>` : "") +
      (courses.length > 1 ? `<select id="fc" class="input" aria-label="Course"><option value="">All courses</option>${courses.map(c => `<option ${c === ui.filterCourse ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>` : "");
    $("#roundList").innerHTML = list.length ? list.slice().sort((a, b) => b.start.localeCompare(a.start)).map(r => {
      const tp = me ? toPar(r, me) : null;
      const others = r.players.filter(id => id !== me).map(id => `${esc(pname(id))} ${fmtPar(toPar(r, id))}`).join(", ");
      return `<li><a href="#round/${r.id}">
        <span class="d">${dateStr(r.start)}${r.source === "udisc" ? ' <span class="tag">UDisc</span>' : ""}</span>
        <span class="c">${esc(r.course)}</span>
        <span class="l">${r.layout ? esc(r.layout) + " · " : ""}${r.pars.length} holes${others ? " · " + others : ""}</span>
        <span class="s ${parClass(tp)}">${fmtPar(tp)}</span>
      </a></li>`;
    }).join("") : (all.length ? `<li class="none">No rounds match.</li>` : `<li class="none">Play a round or import your UDisc history below.</li>`);
  }
  $("#filters").addEventListener("click", e => { const b = e.target.closest("[data-fp]"); if (b) { ui.filterPlayer = b.dataset.fp; renderRounds(); } });
  $("#filters").addEventListener("change", e => { if (e.target.id === "fc") { ui.filterCourse = e.target.value; renderRounds(); } });

  function renderRoundDetail(id) {
    const r = db.rounds.find(x => x.id === id);
    if (!r) { $("#roundDetail").innerHTML = `<p class="none">That round isn't here anymore. <a href="#rounds">Back to rounds</a></p>`; return; }
    const ranked = r.players.slice().sort((a, b) => (toPar(r, a) ?? 99) - (toPar(r, b) ?? 99));
    $("#roundDetail").innerHTML = `
      <a class="back" href="#rounds">&larr; Rounds</a>
      <div class="hero"><h1>${esc(r.course)}</h1><p>${r.layout ? esc(r.layout) + " · " : ""}${dayStr(r.start)}${r.source === "udisc" ? " · imported from UDisc" : ""}</p></div>
      <ol class="podium">${ranked.map(pid => { const tp = toPar(r, pid); return `<li><span class="pn">${esc(pname(pid))}</span><span class="big ${parClass(tp)}">${fmtPar(tp)}</span><span class="tot">${total(r, pid)} throws</span></li>`; }).join("")}</ol>
      <div class="sheet flush"><div class="tablewrap">${cardTable(r)}</div></div>
      ${r.parsGuessed ? `<p class="hint">UDisc's file didn't include hole pars for this round, so each hole shows par 3. The totals use UDisc's own score against par.</p>` : ""}
      <div class="holenav">
        <button type="button" class="link danger" id="delRound">Delete round</button>
        <button type="button" class="btn primary" id="againRound">Play this layout again</button>
      </div>`;
    $("#delRound").onclick = async () => { if (!(await ask("Delete this round for good?", "Delete", true))) return; db.rounds = db.rounds.filter(x => x.id !== r.id); save(); location.hash = "#rounds"; toast("Round deleted."); };
    $("#againRound").onclick = () => {
      if (active()) { toast("Finish or discard the round in progress first."); location.hash = "#play"; return; }
      location.hash = "#play"; startRound({ course: r.course, layout: r.layout, holes: r.pars.length, players: r.players.slice() });
    };
  }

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
      if (!(await ask(`Replace what's on this phone with the backup from ${dateStr(data.saved)}? It has ${data.db.rounds.length} rounds.`, "Replace", true))) return;
      db = Object.assign(blank(), data.db); save();
      if (data.bag) localStorage.setItem("flightfit.v1", JSON.stringify(data.bag));
      toast("Backup restored."); renderRounds();
    } catch (err) { toast("That file isn't a Pine & Chain backup."); }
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
        // Without a par row, UDisc's Total minus +/- gives the layout's par total.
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
      toast("That doesn't look like a UDisc rounds file.");
    }
  });

  // ---------- Install tip ----------
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (!standalone && /iPhone|iPad/.test(navigator.userAgent) && !localStorage.getItem("pinechain.tip")) {
    const tip = document.createElement("p"); tip.className = "tip";
    tip.innerHTML = `Keep it on your home screen: tap Share, then Add to Home Screen. <button type="button" class="link">Got it</button>`;
    tip.querySelector("button").onclick = () => { localStorage.setItem("pinechain.tip", "1"); tip.remove(); };
    $("#setup .hero").after(tip);
  }

  // ---------- Offline ----------
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

  initSetup();
  route();
})();
