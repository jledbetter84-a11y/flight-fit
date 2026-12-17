/* Pine & Chain motion: photo heroes, the bar title, swipe between holes, drag-down sheets, discs on the bag lines.
   Everything here is extra: the app works the same if this file never loads. */
(() => {
  "use strict";
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = s => document.querySelector(s);
  const scrollEvents = [];

  // Photos fade in when they arrive, and leave the drawn contours in place when they can't.
  document.addEventListener("load", e => {
    const i = e.target; if (!i.matches?.("img.ph, img.tl")) return;
    i.classList.add("on"); const h = i.closest(".hero-ph"); if (h) h.classList.add("ready");
  }, true);
  document.addEventListener("error", e => { const i = e.target; if (i.matches?.("img.ph, img.tl")) i.remove(); }, true);

  // A critically damped spring that starts from the finger's speed. Returns a function that stops it mid-flight.
  function spring(from, to, v, set, done, response = .32) {
    const w = 2 * Math.PI / response, x0 = from - to, t0 = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      const t = Math.max(0, (now - t0) / 1000), x = (x0 + (v + w * x0) * t) * Math.exp(-w * t);
      if (t > .1 && Math.abs(x) < .5) { set(to); done && done(); return; }
      set(to + x); id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }
  const project = v => v / 1000 * .99 / (1 - .99);
  const speed = hist => {
    const a = hist[0], b = hist[hist.length - 1];
    return b && b.t > a.t && performance.now() - b.t < 80 ? (b.p - a.p) / (b.t - a.t) * 1000 : 0;
  };
  const track = (hist, p) => { const t = performance.now(); hist.push({ p, t }); while (hist.length > 2 && t - hist[0].t > 100) hist.shift(); };

  // ---------- Swipe the tee sign to change holes ----------
  // It only moves between holes, through the same buttons as the hole strip. It never records a score.
  const sign = $("#live .sign-in");
  if (sign) {
    let drag = null, stop = null, x = 0, eat = false;
    const set = v => { x = v; sign.style.transform = v ? `translate3d(${v}px,0,0)` : ""; sign.style.opacity = v ? String(1 - Math.min(.6, Math.abs(v) / 600)) : ""; };
    const holeBtn = d => { const cur = $("#strip .cur"); return cur && $(`#strip [data-hole="${+cur.dataset.hole + d}"]`); };
    sign.addEventListener("pointerdown", e => {
      eat = false;
      if (!e.isPrimary || e.button > 0) return;
      stop && stop();
      drag = { id: e.pointerId, x: e.clientX - x, sx: e.clientX, sy: e.clientY, on: false, hist: [] };
    });
    sign.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.on) {
        const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
        if (Math.abs(dx) < 10) return;
        drag.on = true; drag.x += dx > 0 ? 10 : -10; sign.setPointerCapture(e.pointerId);
      }
      let v = e.clientX - drag.x;
      if (!holeBtn(v < 0 ? 1 : -1)) v = v * 120 * .55 / (120 + .55 * Math.abs(v)); // nothing that way: give a little, then hold
      set(v); track(drag.hist, e.clientX);
    });
    const up = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      if (!d.on) { if (x) stop = spring(x, 0, 0, set); return; }
      eat = true;
      const v = speed(d.hist), end = x + project(v), dir = end < 0 ? 1 : -1;
      const b = e.type === "pointerup" && Math.abs(end) > 110 && Math.sign(end) === Math.sign(x) && holeBtn(dir);
      if (!b) { stop = spring(x, 0, v, set); return; }
      b.click(); // redraws the sign with the new hole
      if (calm()) set(0); else { set(dir * 150); stop = spring(x, 0, Math.max(-900, Math.min(900, v)), set); }
    };
    sign.addEventListener("pointerup", up);
    sign.addEventListener("pointercancel", up);
    // A swipe that started on a button must not also press it.
    sign.addEventListener("click", e => { if (eat && e.isTrusted) { eat = false; e.stopPropagation(); e.preventDefault(); } }, true);
  }

  // ---------- Pull a bottom sheet down to close it ----------
  const wrap = $("#sheet");
  if (wrap) {
    let drag = null, stop = null, y = 0;
    let card = null;
    const set = v => { y = v; card.style.transform = v ? `translateY(${v}px)` : ""; };
    wrap.addEventListener("pointerdown", e => {
      const c = e.target.closest(".sheetcard");
      if (!c || !e.isPrimary || c.scrollTop > 0 || !(e.target.closest(".grab, h2") || e.clientY - c.getBoundingClientRect().top < 48)) return;
      stop && stop(); if (c !== card) y = 0; card = c;
      drag = { id: e.pointerId, y: e.clientY - y, hist: [] };
      card.style.transition = "none"; card.setPointerCapture(e.pointerId);
    });
    wrap.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.id) return;
      const v = e.clientY - drag.y; set(v < 0 ? v * 40 * .55 / (40 + .55 * -v) : v); track(drag.hist, e.clientY);
    });
    const up = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const v = speed(drag.hist); drag = null;
      card.style.transition = "";
      if (e.type === "pointerup" && y + project(v) > card.offsetHeight * .45) { card.style.transform = ""; y = 0; wrap.click(); return; }
      card.style.transition = "none";
      stop = spring(y, 0, v, set, () => { card.style.transition = ""; });
    };
    wrap.addEventListener("pointerup", up);
    wrap.addEventListener("pointercancel", up);
  }

  // ---------- The page title moves up into the bar as you scroll past it ----------
  const barTitle = $("#barTitle");
  function onScroll() {
    const view = document.querySelector(".view:not([hidden])"), bar = $(".bar");
    if (!view || !bar) return;
    const h = [...view.querySelectorAll(".band h1, .band .hname, .band .verdict")].find(n => n.offsetParent);
    const y = window.scrollY;
    const gone = h && h.getBoundingClientRect().bottom < bar.offsetHeight + 4;
    if (barTitle) { if (gone) barTitle.textContent = h.textContent; barTitle.classList.toggle("on", !!gone); }
    bar.classList.toggle("scrolled", y > 24);
    if (!calm()) view.querySelectorAll(".hero-ph").forEach(p => { p.style.transform = y < 700 ? `translate3d(0,${(y * .3).toFixed(1)}px,0)` : ""; });
  }
  let queued = 0;
  const later = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; onScroll(); scrollEvents.forEach(f => f()); }); };
  addEventListener("scroll", later, { passive: true });
  addEventListener("hashchange", () => setTimeout(later, 60));
  later();

  // ---------- Bag: a disc rides each flight line and rests where it lands ----------
  const plot = $("#plot");
  if (plot) {
    let seen = false, run = 0;
    const fly = () => {
      if (!seen) return;
      const me = ++run;
      plot.querySelectorAll(".landed").forEach(n => n.remove());
      const lines = [...plot.querySelectorAll("path.flight:not(.dim)")].map(p => {
        const c = document.createElementNS("http://www.w3.org/2000/svg", "ellipse");
        c.setAttribute("rx", "6"); c.setAttribute("ry", "3.6"); c.setAttribute("class", "landed");
        c.style.fill = getComputedStyle(p).stroke; plot.appendChild(c);
        return { p, c, len: p.getTotalLength() };
      });
      const t0 = performance.now();
      const tick = now => {
        if (me !== run) return;
        const k = calm() ? 1 : Math.min(1, Math.max(0, (now - t0) / 1100)), e = 1 - Math.pow(1 - k, 2.2);
        lines.forEach(({ p, c, len }) => { const q = p.getPointAtLength(len * e); c.setAttribute("cx", q.x); c.setAttribute("cy", q.y); });
        if (k < 1) requestAnimationFrame(tick);
      };
      tick(t0);
    };
    new MutationObserver(m => { if (m.some(r => [...r.addedNodes].some(n => !n.classList?.contains("landed")))) requestAnimationFrame(fly); }).observe(plot, { childList: true });
    new IntersectionObserver(([en]) => { const was = seen; seen = en.isIntersecting; if (seen && !was) fly(); }, { threshold: .35 }).observe(plot);
  }
})();
