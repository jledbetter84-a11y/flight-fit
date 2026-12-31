(() => {
  // [name, brand, type, speed, glide, turn, fade]
  const RAW = [
    ["Aviar","Innova","putter",2,3,0,1],["Luna","Discraft","putter",3,3,0,3],["Judge","Dynamic Discs","putter",2,4,0,1],
    ["Pure","Latitude 64","putter",3,3,-1,1],["P2","Discmania","putter",2,3,0,1],["Berg","Kastaplast","putter",1,1,0,2],
    ["Envy","MVP / Axiom","putter",3,3,0,2],["Wizard","Gateway","putter",2,3,0,2],["Harp","Westside","putter",4,3,0,3],
    ["Zone","Discraft","putter",4,3,0,3],["Rhyno","Innova","putter",2,1,0,3],["PA-3","Prodigy","putter",3,3,0,1],
    ["Fierce","Discraft","putter",3,4,-2,0],["Nova","Innova","putter",2,3,0,0],
    ["Roc3","Innova","mid",5,4,0,3],["Buzzz","Discraft","mid",5,4,-1,1],["Mako3","Innova","mid",5,5,0,0],
    ["Truth","Dynamic Discs","mid",5,5,0,2],["Fuse","Latitude 64","mid",5,6,-1,0],["MD3","Discmania","mid",5,5,0,2],
    ["Hex","Axiom","mid",5,5,-1,1],["Svea","Kastaplast","mid",5,6,-1,0],["Roc","Innova","mid",4,4,0,3],
    ["Comet","Discraft","mid",4,5,-2,1],["Tursas","Westside","mid",5,4,-2,1],["Reactor","MVP","mid",5,5,-0.5,1.5],
    ["Leopard","Innova","fairway",6,5,-2,1],["Leopard3","Innova","fairway",7,5,-2,1],["Teebird","Innova","fairway",7,5,0,2],
    ["Undertaker","Discraft","fairway",9,5,-1,2],["Escape","Dynamic Discs","fairway",9,5,-1,2],["River","Latitude 64","fairway",7,7,-1,1],
    ["Heat","Discraft","fairway",9,6,-3,1],["Eagle","Innova","fairway",7,4,-1,3],["Firebird","Innova","fairway",9,3,0,4],
    ["Stalker","Discraft","fairway",7,5,-1,2],["Volt","MVP","fairway",8,5,-0.5,2],["Crave","Axiom","fairway",6.5,5,-1,1],
    ["Stag","Westside","fairway",8,4,-1,2],["Saint","Latitude 64","fairway",9,7,-1,2],["Falk","Kastaplast","fairway",9,6,-2,1],
    ["FD","Discmania","fairway",7,6,0,1],["Roadrunner","Innova","fairway",9,5,-4,1],["Sidewinder","Innova","fairway",9,5,-3,1],
    ["Diamond","Latitude 64","fairway",8,6,-3,1],["Thunderbird","Innova","fairway",9,5,0,2],["Explorer","Latitude 64","fairway",7,5,0,2],
    ["Valkyrie","Innova","fairway",9,4,-2,2],["Inertia","MVP","fairway",9,5,-2,2],
    ["Destroyer","Innova","distance",12,5,-1,3],["Wraith","Innova","distance",11,5,-1,2],["Zeus","Discraft","distance",12,5,-1,3],
    ["Shryke","Innova","distance",13,6,-2,2],["Hades","Discraft","distance",12,6,-3,2],["Mamba","Innova","distance",11,6,-5,1],
    ["DD3","Discmania","distance",12,5,-1,3],["Crank","Discraft","distance",13,5,-2,1],["Tern","Innova","distance",12,6,-2,2],
    ["Boss","Innova","distance",13,5,-1,3],["Nuke","Discraft","distance",13,5,-1,3],["Thrasher","Discraft","distance",12,5,-3,2],
    ["Avenger SS","Discraft","distance",10,5,-3,1],["Beast","Innova","distance",10,5,-2,2],["PD","Discmania","distance",10,4,0,3],
    ["Katana","Innova","distance",13,5,-3,3]
  ];
  const DISCS = RAW.map(([n,b,t,s,g,tu,f]) => ({ id: (b+"-"+n).toLowerCase().replace(/[^a-z0-9]+/g,"-"), n, b, t, s, g, tu, f }));
  const byId = Object.fromEntries(DISCS.map(d => [d.id, d]));
  const id = (brand, name) => DISCS.find(d => d.b === brand && d.n === name).id;

  const EXAMPLE_BAG = [id("Innova","Aviar"), id("Discraft","Buzzz"), id("Innova","Leopard"), id("Innova","Teebird"), id("Innova","Destroyer")];
  const KEY = "flightfit.v1"; // kept so existing Flight Fit bags carry over
  const state = { dist: 260, hand: "RHBH", unit: "ft", bag: EXAMPLE_BAG.slice(), example: true, preview: null, focus: null, q: "", type: "all" };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved) {
      Object.assign(state, { dist: saved.dist ?? 260, hand: saved.hand ?? "RHBH", unit: saved.unit ?? "ft",
        bag: (saved.bag || []).filter(x => byId[x]), example: !!saved.example });
    }
  } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ dist: state.dist, hand: state.hand, unit: state.unit, bag: state.bag, example: state.example })); } catch (e) {} };

  // ---- Flight model -------------------------------------------------------
  // Distance (ft) a thrower needs to bring a disc of speed s fully up to speed.
  const need = s => 150 + 18 * s;
  // Disc speed the user’s arm saturates.
  const optSpeed = D => Math.max(1, (D - 150) / 18);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const half = x => Math.round(x * 2) / 2;

  function fly(d, D = state.dist) {
    const r = clamp(D / need(d.s), 0.3, 1.6);
    let turn, fade;
    if (r < 1) {
      const k = clamp((r - 0.45) / 0.55, 0, 1);
      turn = d.tu * k;                      // underpowered: turn disappears
      fade = d.f + (1 - r) * 2;             // and fade grows
    } else {
      turn = d.tu - (r - 1) * 3;            // overpowered: extra turn
      fade = Math.max(0, d.f - (r - 1) * 0.8);
    }
    const S = turn + fade;                  // effective stability for this arm
    const so = optSpeed(D);
    let est = D * (0.62 + 0.38 * Math.min(d.s, so) / so)
            - Math.max(0, d.s - so) * D * 0.035
            + (d.g - 5) * D * 0.015
            - Math.max(0, S - 3) * D * 0.02;
    est = clamp(est, D * 0.4, D * 1.02);
    return { turn, fade, S, est, overkill: d.s - so };
  }

  const dirSign = () => (state.hand === "RHBH" || state.hand === "LHFH") ? 1 : -1;
  const turnWord = () => dirSign() > 0 ? "right" : "left";
  const fadeWord = () => dirSign() > 0 ? "left" : "right";

  // Lateral offset (ft, + = right as seen from the tee) at fraction t of the flight.
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function lateral(f, t) {
    const turnPart = -f.turn * 9 * smooth(0.12, 0.72, t);
    const fadePart = -f.fade * 12 * Math.pow(clamp((t - 0.58) / 0.42, 0, 1), 2);
    return dirSign() * (turnPart + fadePart);
  }

  function character(S) {
    if (S < -1) return { key: "t-under", label: "Turnover", text: `Curves ${turnWord()} and finishes ${turnWord()}. Great for hyzer-flips and doglegs ${turnWord()}.` };
    if (S < 0.2) return { key: "t-under", label: "Gentle turn", text: `Drifts ${turnWord()} with almost no fade. Easy, floaty distance.` };
    if (S < 1.3) return { key: "t-straight", label: "Straight", text: `Flies straight with a small ${fadeWord()} finish. Your go-to for straight lines.` };
    if (S < 2.5) return { key: "t-straight", label: "Reliable fade", text: `Straight, then a dependable ${fadeWord()} finish. Holds up in light wind.` };
    if (S < 3.6) return { key: "t-over", label: "Overstable", text: `Fights wind and hooks ${fadeWord()} at the end. A utility disc for headwinds and ${fadeWord()} turns.` };
    return { key: "t-vover", label: "Very overstable", text: `Dumps ${fadeWord()} early with your arm speed. Only for big ${fadeWord()} hooks and strong headwinds.` };
  }

  // ---- Units ---------------------------------------------------------------
  const conv = ft => state.unit === "m" ? ft * 0.3048 : ft;
  const fmt = ft => Math.round(conv(ft) / (state.unit === "m" ? 1 : 5)) * (state.unit === "m" ? 1 : 5);
  const u = () => state.unit;

  // ---- Recommendations ------------------------------------------------------
  const SLOTS = [
    { key: "putt", label: "Putter", types: ["putter"], target: 1.2, maxSpeed: 4 },
    { key: "approach", label: "Overstable approach", types: ["putter", "mid"], target: 3.0, maxSpeed: 5 },
    { key: "mid", label: "Straight midrange", types: ["mid"], target: 1.0 },
    { key: "turn", label: "Turnover driver", types: ["fairway", "distance", "mid"], target: -1.2, speedCap: 1 },
    { key: "fair", label: "Straight fairway", types: ["fairway"], target: 1.1, speedCap: 1.5 },
    { key: "fade", label: "Wind / fade driver", types: ["fairway", "distance"], target: 3.0, speedCap: 2 },
    { key: "max", label: "Max distance", types: ["fairway", "distance"], target: 1.0, distance: true, speedCap: 2.5 }
  ];
  function recommend() {
    const D = state.dist, so = optSpeed(D), used = new Set(), out = [];
    for (const slot of SLOTS) {
      let best = null, bestScore = -Infinity;
      for (const d of DISCS) {
        if (!slot.types.includes(d.t) || used.has(d.id)) continue;
        if (slot.maxSpeed && d.s > slot.maxSpeed) continue;
        if (slot.speedCap != null && d.s > so + slot.speedCap) continue;
        const f = fly(d);
        let score;
        if (slot.distance) {
          // Longest controllable disc: anything from gentle turn to reliable fade.
          if (f.S < -0.8 || f.S > 2.6) continue;
          score = f.est - Math.abs(f.S - slot.target) * 2;
        } else {
          score = -Math.abs(f.S - slot.target) * 1.4 + (f.est / D) * 1.5;
        }
        if (score > bestScore) { bestScore = score; best = d; }
      }
      if (best) { used.add(best.id); out.push({ slot, d: best }); }
    }
    return out;
  }

  // ---- Rendering helpers -----------------------------------------------------
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const showN = x => { const h = half(x); return (Object.is(h, -0) ? 0 : h).toString(); };
  function stamp(vals, you, printed) {
    return `<span class="stamp${you ? " you" : ""}" aria-label="${you ? "For your arm" : "Printed"}: speed ${vals[0]}, glide ${vals[1]}, turn ${vals[2]}, fade ${vals[3]}">` +
      vals.map((v, i) => `<span class="${you && printed && String(printed[i]) !== String(v) ? "chg" : ""}">${v}</span>`).join("") + `</span>`;
  }
  const printedVals = d => [d.s, d.g, d.tu, d.f].map(String);
  const youVals = (d, f) => [String(d.s), String(d.g), showN(f.turn), showN(f.fade)];
  const colorFor = i => `var(--c${(i % 8) + 1})`;
  const inBag = idd => state.bag.includes(idd);

  function toggleBag(idd) {
    if (state.example) { state.example = false; }
    if (inBag(idd)) state.bag = state.bag.filter(x => x !== idd);
    else if (state.bag.length < 20) state.bag.push(idd);
    if (state.preview === idd && inBag(idd)) state.preview = null;
    save(); render();
  }
  function setPreview(idd) {
    if (inBag(idd)) { state.focus = state.focus === idd ? null : idd; state.preview = null; }
    else state.preview = state.preview === idd ? null : idd;
    render();
    if (!state.preview && !state.focus) return;
    showSeg("flights");
    if (window.matchMedia("(max-width: 900px)").matches && !document.getElementById("view-bag").hidden) $("#plot").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // Phones show one part of the bag at a time; styles.css shows every part on wide screens.
  function showSeg(v) {
    $("#view-bag").dataset.seg = v;
    document.querySelectorAll("#bagSeg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
  }

  // ---- Flight plot ------------------------------------------------------------
  function renderPlot() {
    const svg = $("#plot"), W = 340, H = 560, top = 26, bottom = 48, cx = W / 2;
    const discs = state.bag.map(x => byId[x]);
    const prev = state.preview ? byId[state.preview] : null;
    const all = prev ? discs.concat([prev]) : discs;
    const maxEst = Math.max(state.dist * 0.75, ...all.map(d => fly(d).est));
    const step = state.unit === "m" ? 50 / 0.3048 : 100;
    const maxD = Math.ceil((maxEst * 1.08) / (step / 2)) * (step / 2);
    const py = (H - top - bottom) / maxD;
    const L = 60, px = (W / 2 - 22) / L;
    const Y = d => H - bottom - d * py, X = l => cx + clamp(l, -L, L) * px;
    let s = `<defs><clipPath id="fw"><rect x="10" y="${top - 8}" width="${W - 20}" height="${H - top - bottom + 16}" rx="14"/></clipPath></defs>`;
    s += `<g clip-path="url(#fw)"><rect x="10" y="${top - 8}" width="${W - 20}" height="${H - top - bottom + 16}" fill="var(--rough)"/>`;
    // Mowing stripes every half-step
    const stripe = step / 2;
    for (let d = 0, i = 0; d < maxD + stripe; d += stripe, i++) {
      s += `<rect x="40" y="${Y(d + stripe)}" width="${W - 80}" height="${stripe * py}" fill="${i % 2 ? "var(--fairway-2)" : "var(--fairway)"}"/>`;
    }
    s += `</g>`;
    // Distance rings
    for (let d = step / 2; d <= maxD; d += step / 2) {
      const major = Math.abs((d / step) - Math.round(d / step)) < 1e-6;
      s += `<path d="M ${X(-L)} ${Y(d)} H ${X(L)}" stroke="var(--line)" stroke-width="${major ? 1.2 : .7}" ${major ? "" : 'stroke-dasharray="3 5"'} fill="none"/>`;
      if (major) s += `<text x="16" y="${Y(d) - 5}" fill="var(--muted)" font-family="IBM Plex Mono, monospace" font-size="11">${fmt(d)} ${u()}</text>`;
    }
    // Centre line + tee pad
    s += `<path d="M ${cx} ${Y(0)} V ${Y(maxD)}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 6" opacity=".6"/>`;
    s += `<rect x="${cx - 16}" y="${H - bottom + 4}" width="32" height="20" rx="3" fill="var(--muted)" opacity=".55"/>`;
    s += `<text x="${cx}" y="${H - 10}" text-anchor="middle" fill="var(--muted)" font-family="Barlow, sans-serif" font-size="11" letter-spacing="1.2">TEE</text>`;
    // Flights
    const paths = [];
    discs.forEach((d, i) => paths.push({ d, color: colorFor(i), kind: state.focus && state.focus !== d.id ? "dim" : "" }));
    if (prev) paths.push({ d: prev, color: "var(--ink)", kind: "preview" });
    paths.sort((a, b) => (a.kind === "dim" ? -1 : 0) - (b.kind === "dim" ? -1 : 0));
    const labs = [];
    for (const p of paths) {
      const f = fly(p.d), pts = [];
      for (let k = 0; k <= 40; k++) { const t = k / 40; pts.push([X(lateral(f, t)), Y(f.est * t)]); }
      const dstr = "M" + pts.map(q => q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" L");
      let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k-1][0], pts[k][1] - pts[k-1][1]);
      const anim = p.kind === "preview" ? "" : ` class="flight draw${p.kind ? " " + p.kind : ""}" style="--len:${len.toFixed(0)};stroke-dasharray:${len.toFixed(0)}"`;
      s += `<path d="${dstr}" stroke="${p.color}"${anim || ` class="flight preview"`}/>`;
      const [ex, ey] = pts[pts.length - 1];
      if (p.kind !== "dim") {
        s += `<circle cx="${ex}" cy="${ey}" r="5" fill="${p.color}" stroke="var(--surface)" stroke-width="2"/>`;
        const right = ex < cx;
        labs.push({ n: p.d.n.length + String(Math.round(f.est)).length, x: ex + (right ? 9 : -9), y: ey + 4, right, h: `${esc(p.d.n)} <tspan fill="var(--muted)" font-family="IBM Plex Mono, monospace" font-size="10" font-weight="500">${fmt(f.est)}</tspan>` });
      }
    }
    const placed = [];
    for (const l of labs.sort((m, n) => m.y - n.y)) {
      const w = l.n * 7 + 34, x0 = l.right ? l.x : l.x - w, x1 = x0 + w;
      for (let k = 0; k < placed.length; k++) {
        const q = placed[k];
        if (x0 < q.x1 && x1 > q.x0 && Math.abs(l.y - q.y) < 16) { l.y = q.y + 16; k = -1; }
      }
      placed.push({ x0, x1, y: l.y });
      s += `<text x="${l.x}" y="${l.y.toFixed(1)}" text-anchor="${l.right ? "start" : "end"}" fill="var(--ink)" stroke="var(--surface)" stroke-width="4" stroke-linejoin="round" paint-order="stroke" font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="14">${l.h}</text>`;
    }
    svg.innerHTML = s;
    const stretch = (px / py);
    $("#plotNote").textContent = `Side-to-side drift is drawn ${stretch.toFixed(1)}× wider than distance so you can see it. ` +
      (discs.length ? "Tap a disc name to highlight its flight." : "Add discs to see their flights.");
    // Legend
    $("#legend").innerHTML = discs.map((d, i) =>
      `<button type="button" data-focus="${d.id}" aria-pressed="${state.focus === d.id}"><i style="background:${colorFor(i)}"></i>${esc(d.n)}</button>`).join("") +
      (prev ? `<button type="button" data-focus="${prev.id}" aria-pressed="false"><i style="background:var(--ink)"></i>${esc(prev.n)} (preview)</button>` : "");
  }

  // ---- Insight ---------------------------------------------------------------
  function renderInsight() {
    const D = state.dist, so = optSpeed(D);
    const bag = state.bag.map(x => byId[x]);
    let title, body;
    const drivers = bag.filter(d => d.t !== "putter");
    if (drivers.length >= 2) {
      const fastest = drivers.reduce((a, b) => b.s > a.s ? b : a);
      const longest = drivers.reduce((a, b) => fly(b).est > fly(a).est ? b : a);
      if (fastest.id !== longest.id && fly(longest).est - fly(fastest).est >= 8) {
        title = `Your ${longest.n} should outdrive your ${fastest.n}.`;
        body = `The ${fastest.n} is a speed ${fastest.s} disc and needs about ${fmt(need(fastest.s))} ${u()} of arm to fly as printed. At ${fmt(D)} ${u()}, the slower ${longest.n} gets farther (about ${fmt(fly(longest).est)} vs ${fmt(fly(fastest).est)} ${u()}).`;
      }
    }
    if (!title) {
      title = `Your arm fully powers discs up to about speed ${Math.max(1, Math.round(so))}.`;
      body = so < 9
        ? `Faster discs will fly shorter and hook ${fadeWord()} harder than their numbers say. Most players gain distance by stepping down in speed.`
        : `You can get full flight from most fairway drivers. Distance drivers will start to behave as printed above about ${fmt(need(12))} ${u()}.`;
    }
    $("#insight").innerHTML = `<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" style="flex:none;margin-top:2px"><circle cx="14" cy="14" r="12" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M14 8v7M14 19v1" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg><div><b>${esc(title)}</b><p>${esc(body)}</p></div>`;
  }

  // ---- Recommendations ---------------------------------------------------------
  function renderRecs() {
    $("#recs").innerHTML = recommend().map(({ slot, d }) => {
      const f = fly(d), c = character(f.S);
      return `<article class="card">
        <div><h3><button type="button" data-preview="${d.id}">${esc(d.n)}</button></h3><div class="by"><span class="slot">${esc(slot.label)}</span> · ${esc(d.b)}</div></div>
        <div class="stamps"><span>Printed</span>${stamp(printedVals(d))}<span>For you</span>${stamp(youVals(d, f), true, printedVals(d))}</div>
        <p class="verdict">${esc(c.text)}</p>
        <div class="meta"><span class="dist num">${fmt(f.est)}<small>${u()} est.</small></span>
          <button type="button" class="btn ${inBag(d.id) ? "on" : ""}" data-bag="${d.id}">${inBag(d.id) ? "In your bag" : "Add to bag"}</button></div>
      </article>`;
    }).join("");
  }

  // ---- Bag map + gaps ------------------------------------------------------------
  function renderBag() {
    const bag = state.bag.map(x => byId[x]);
    $("#bagSub").textContent = state.example ? "Example bag, yours to change" : `${bag.length} disc${bag.length === 1 ? "" : "s"}`;
    $("#baglist").innerHTML = bag.length
      ? bag.map((d, i) => `<span class="chip"><i style="background:${colorFor(i)}"></i>${esc(d.n)}<button type="button" data-bag="${d.id}" aria-label="Remove ${esc(d.n)}">×</button></span>`).join("") +
        (state.example ? `<button type="button" class="btn ghost" id="clearBag">Start from an empty bag</button>` : "")
      : `<p class="empty" style="padding:0">Your bag is empty. Add discs from the starting bag or the library.</p>`;

    // Scatter: x = where it finishes (ft from straight line), y = distance
    const svg = $("#bagmap"), W = 520, H = 340, l = 54, r = 20, t = 18, b = 46;
    const D = state.dist, maxY = Math.ceil(D * 1.05 / 50) * 50, minY = Math.floor(D * 0.45 / 50) * 50;
    const XR = 50;
    const X = v => l + (clamp(v, -XR, XR) + XR) / (2 * XR) * (W - l - r);
    const Y = v => H - b - (clamp(v, minY, maxY) - minY) / (maxY - minY) * (H - t - b);
    let s = "";
    for (let v = minY; v <= maxY; v += 50) {
      s += `<path d="M${l} ${Y(v)} H${W - r}" stroke="var(--line)" stroke-width="1"/>`;
      s += `<text x="${l - 8}" y="${Y(v) + 4}" text-anchor="end" fill="var(--muted)" font-family="IBM Plex Mono, monospace" font-size="11">${fmt(v)}</text>`;
    }
    s += `<path d="M${X(0)} ${t} V${H - b}" stroke="var(--muted)" stroke-dasharray="2 5" stroke-width="1"/>`;
    s += `<text x="${l}" y="${H - 14}" fill="var(--muted)" font-family="Barlow, sans-serif" font-size="12">← Finishes left</text>`;
    s += `<text x="${W - r}" y="${H - 14}" text-anchor="end" fill="var(--muted)" font-family="Barlow, sans-serif" font-size="12">Finishes right →</text>`;
    s += `<text x="${X(0)}" y="${H - 14}" text-anchor="middle" fill="var(--muted)" font-family="Barlow, sans-serif" font-size="12">Straight</text>`;
    s += `<text x="14" y="${t + (H - t - b) / 2}" transform="rotate(-90 14 ${t + (H - t - b) / 2})" text-anchor="middle" fill="var(--muted)" font-family="Barlow, sans-serif" font-size="12">Distance (${u()})</text>`;
    const placed = [];
    bag.forEach((d, i) => {
      const f = fly(d), x = X(lateral(f, 1)), y = Y(f.est);
      s += `<circle cx="${x}" cy="${y}" r="7" fill="${colorFor(i)}" stroke="var(--surface)" stroke-width="2"/>`;
      let ly = y + 4, lx = x + 11, anchor = "start";
      if (x > W - 120) { lx = x - 11; anchor = "end"; }
      while (placed.some(p => Math.abs(p.y - ly) < 13 && Math.abs(p.x - lx) < 70)) ly += 13;
      placed.push({ x: lx, y: ly });
      s += `<text x="${lx}" y="${ly}" text-anchor="${anchor}" fill="var(--ink)" font-family="Barlow Condensed, sans-serif" font-weight="700" font-size="14">${esc(d.n)}</text>`;
    });
    svg.innerHTML = s;
    renderGaps(bag);
  }

  function renderGaps(bag) {
    const D = state.dist, so = optSpeed(D), items = [];
    const inB = new Set(bag.map(d => d.id));
    const pick = (filter, score) => {
      let best = null, bs = -Infinity;
      for (const d of DISCS) { if (inB.has(d.id) || !filter(d, fly(d))) continue; const sc = score(d, fly(d)); if (sc > bs) { bs = sc; best = d; } }
      return best;
    };
    const sugg = d => d ? ` Try the <button type="button" class="inline" data-preview="${d.id}">${esc(d.n)}</button> (${esc(d.b)}).` : "";
    if (!bag.length) {
      items.push(`<li class="gap"><b>Start with three discs</b><span>A putter, a straight midrange and a straight fairway driver cover most holes. The starting bag has one of each.</span></li>`);
    } else {
      // Distance gaps for straight-ish discs
      // Below ~70% of max distance, putters and mids thrown softly cover the shot.
      const stepFt = 30, lo = D * 0.7, hi = D * 0.98;
      const straightish = bag.map(d => ({ d, f: fly(d) })).filter(x => x.f.S > -0.6 && x.f.S < 2.6);
      const gaps = [];
      for (let a = lo; a < hi; a += stepFt) {
        if (!straightish.some(x => x.f.est >= a - 4 && x.f.est < a + stepFt + 4)) {
          if (gaps.length && Math.abs(gaps[gaps.length - 1][1] - a) < 1) gaps[gaps.length - 1][1] = a + stepFt; else gaps.push([a, a + stepFt]);
        }
      }
      for (const [a, z] of gaps.slice(0, 3)) {
        const mid = (a + z) / 2;
        const d = pick((d, f) => f.S > -0.3 && f.S < 2.2 && d.s <= so + 1.5, (d, f) => -Math.abs(f.est - mid) / 10 - Math.abs(f.S - 1));
        items.push(`<li class="gap"><b>No straight disc for ${fmt(a)} to ${fmt(z)} ${u()}</b><span>Shots in this range force you to over- or under-throw another disc.${sugg(d)}</span></li>`);
      }
      const under = bag.filter(d => fly(d).S < 0);
      if (!under.length) {
        const d = pick((d, f) => f.S < -0.4 && f.S > -2.5 && d.t !== "putter" && d.s <= so + 1, (d, f) => f.est / D * 2 - Math.abs(f.S + 1));
        items.push(`<li class="gap"><b>Nothing that turns ${turnWord()}</b><span>An understable disc lets you shape shots ${turnWord()} and gains easy distance on a hyzer-flip.${sugg(d)}</span></li>`);
      } else items.push(`<li class="ok"><b>${turnWord()[0].toUpperCase() + turnWord().slice(1)}-turning shots covered</b><span>${esc(under.map(d => d.n).join(", "))}</span></li>`);
      const over = bag.filter(d => fly(d).S >= 2.6);
      if (!over.length) {
        const d = pick((d, f) => f.S >= 2.6 && f.S < 4 && d.s <= Math.max(5, so + 1), (d, f) => -Math.abs(f.S - 3) + f.est / D);
        items.push(`<li class="gap"><b>No headwind or ${fadeWord()}-hook disc</b><span>An overstable disc stays predictable in wind and hooks ${fadeWord()} around trees.${sugg(d)}</span></li>`);
      } else items.push(`<li class="ok"><b>Wind and ${fadeWord()}-hook shots covered</b><span>${esc(over.map(d => d.n).join(", "))}</span></li>`);
      // Duplicates
      const fl = bag.map(d => ({ d, f: fly(d) }));
      let dupShown = 0;
      for (let i = 0; i < fl.length && dupShown < 2; i++) for (let j = i + 1; j < fl.length && dupShown < 2; j++) {
        if (Math.abs(fl[i].f.est - fl[j].f.est) < 12 && Math.abs(fl[i].f.S - fl[j].f.S) < 0.5) {
          dupShown++;
          items.push(`<li class="dup"><b>${esc(fl[i].d.n)} and ${esc(fl[j].d.n)} fly almost the same for you</b><span>You could swap one for a disc that fills a gap.</span></li>`);
        }
      }
      const heavy = bag.filter(d => fly(d).overkill > 3);
      if (heavy.length) items.push(`<li class="dup"><b>More disc than you need: ${esc(heavy.map(d => d.n).join(", "))}</b><span>These need about ${fmt(need(Math.min(...heavy.map(d => d.s))))} ${u()} or more of arm. With yours, they’ll fly shorter and hook ${fadeWord()} early.</span></li>`);
      if (!gaps.length && under.length && over.length) items.unshift(`<li class="ok"><b>Well-rounded bag</b><span>Straight options at every distance, plus shots that turn both ways.</span></li>`);
    }
    $("#gaps").innerHTML = items.join("");
  }

  // ---- Library ----------------------------------------------------------------------
  function renderLib() {
    const q = state.q.trim().toLowerCase();
    const list = DISCS.filter(d => (state.type === "all" || d.t === state.type) && (!q || (d.n + " " + d.b).toLowerCase().includes(q)))
      .sort((a, b) => a.s - b.s || a.n.localeCompare(b.n));
    $("#libCount").textContent = `${list.length} of ${DISCS.length} discs`;
    $("#lib").innerHTML = list.length ? list.map(d => {
      const f = fly(d), c = character(f.S);
      const warn = f.overkill > 3 ? `<div class="warn">Needs about ${fmt(need(d.s))} ${u()} of arm</div>` : "";
      return `<tr class="${state.preview === d.id ? "preview" : ""}">
        <td><div class="nm"><button type="button" data-preview="${d.id}">${esc(d.n)}</button></div><div class="br">${esc(d.b)}</div></td>
        <td><span class="lab">Printed</span>${stamp(printedVals(d))}</td>
        <td><span class="lab">For your arm</span>${stamp(youVals(d, f), true, printedVals(d))}</td>
        <td><span class="pill ${c.key}">${c.label}</span>${warn}</td>
        <td class="r"><span class="dist num">${fmt(f.est)}</span> <small>${u()}</small></td>
        <td class="r"><button type="button" class="btn ${inBag(d.id) ? "on" : ""}" data-bag="${d.id}" aria-label="${inBag(d.id) ? "Remove" : "Add"} ${esc(d.n)}">${inBag(d.id) ? "In bag" : "Add"}</button></td>
      </tr>`;
    }).join("") : `<tr><td colspan="6" class="empty">No discs match “${esc(state.q)}”. Try a brand name like Innova or Discraft.</td></tr>`;
  }

  // ---- Arm panel ----------------------------------------------------------------------
  function renderArm() {
    const D = state.dist;
    $("#distOut").innerHTML = `${fmt(D)}<small>${u()}</small>`;
    const tier = D < 200 ? "New thrower" : D < 275 ? "Recreational" : D < 350 ? "Intermediate" : D < 425 ? "Advanced" : "Pro-level power";
    $("#tier").textContent = tier;
    $("#chipDist").textContent = `${fmt(D)} ${u()}`;
    $("#chipHand").textContent = $(`#hand [data-v="${state.hand}"]`).textContent;
    $("#dist").value = D;
    $("#dist").setAttribute("aria-valuetext", `${fmt(D)} ${state.unit === "m" ? "meters" : "feet"}, ${tier}`);
    ["#t0", "#t1", "#t2", "#t3"].forEach((sel, i) => $(sel).textContent = fmt([120, 250, 375, 500][i]));
    document.querySelectorAll("#hand button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === state.hand));
    document.querySelectorAll("#unit button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === state.unit));
    document.querySelectorAll("#type button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === state.type));
  }

  function render() { renderArm(); renderPlot(); renderInsight(); renderRecs(); renderBag(); renderLib(); }

  // ---- Events -------------------------------------------------------------------------
  let raf = 0;
  $("#dist").addEventListener("input", e => {
    state.dist = +e.target.value; save();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(render);
  });
  $("#hand").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.hand = b.dataset.v; save(); render(); } });
  $("#unit").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.unit = b.dataset.v; save(); render(); } });
  $("#bagSeg").addEventListener("click", e => { const b = e.target.closest("button"); if (b) showSeg(b.dataset.v); });
  $("#armChip").addEventListener("click", () => {
    const open = $("#view-bag").toggleAttribute("data-arm");
    $("#armChip").setAttribute("aria-expanded", String(open)); $("#chipAct").textContent = open ? "Done" : "Change";
  });
  $("#type").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.type = b.dataset.v; renderArm(); renderLib(); } });
  $("#q").addEventListener("input", e => { state.q = e.target.value; renderLib(); });
  document.addEventListener("click", e => {
    const bagBtn = e.target.closest("[data-bag]"); if (bagBtn) { toggleBag(bagBtn.dataset.bag); return; }
    const pv = e.target.closest("[data-preview]"); if (pv) { setPreview(pv.dataset.preview); return; }
    const fc = e.target.closest("[data-focus]"); if (fc) { setPreview(fc.dataset.focus); return; }
    if (e.target.closest("#clearBag")) { state.bag = []; state.example = false; state.focus = null; save(); render(); }
  });

  render();
  window.FlightTool = { render };
})();
