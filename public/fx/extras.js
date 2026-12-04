/*
 * FENRIXZ Y7 · fx/extras.js — destellos de combinaciones, pulso de escritura rápida y partículas
 * Módulo del motor de efectos (ver public/fx.js).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"), require("./logic.js"));
  else { const P = (root.FenrixzFXParts = root.FenrixzFXParts || {}); P.extras = factory(P.core, P.logic); }
})(typeof window !== "undefined" ? window : this, function (core, logic) {
  "use strict";
  const { C, KIND, clamp, easeOut, f2, el } = core;
  const { POOL, util: { comboFor, typingBurst } } = logic;

  /** ctx = { F, layer, back, comp, kb, U, Z, rnd, resolveId(code) }.  El pulso se crea al instante (capa trasera); destellos y partículas en build(). */
  function createExtras(ctx) {
    const { F, layer, back, comp, kb, U, Z, rnd, resolveId } = ctx;
    let lastShiftFlash = -1e9, flashCount = 0, FL = null, PT = null;

    // ── Pulso detrás del teclado ──
    const pulse = { on: false, t0: 0, dur: 1400, last: -1e9, times: [], el: el("ellipse", { cx: comp.caseX + comp.caseW / 2, cy: comp.caseY + comp.caseH / 2, rx: comp.caseW * 0.58, ry: comp.caseH * 0.78, fill: "url(#fxPulse)", display: "none", opacity: 0 }, back) };

    /** Crea los nodos de destellos y partículas (se llama después de la boca y las huellas ambientales: así se conserva el orden de capas). */
    function build() {
    // ── Destellos de combinaciones ──
    FL = [];
    for (let i = 0; i < POOL.flash; i++) {
      const mk = () => ({ glow: el("rect", { fill: "none", "stroke-width": 7, display: "none", opacity: 0 }, layer), line: el("rect", { fill: "none", "stroke-width": 2, display: "none", opacity: 0 }, layer) });
      const sparks = [0, 1, 2].map(() => el("path", { d: "M0 -1 L.22 -.22 L1 0 L.22 .22 L0 1 L-.22 .22 L-1 0 L-.22 -.22Z", fill: C.white, display: "none", opacity: 0 }, layer));
      FL.push({ busy: false, t0: 0, dur: 650, small: false, kind: "cyan", rects: [mk(), mk()], used: 0, geo: [null, null], sparks, name: "" });
    }

    // ── Partículas ──
    PT = { pool: [], nextAt: performance.now() + 1500, count: 0 };
    for (let i = 0; i < POOL.particles; i++) {
      const halo = el("circle", { r: 1, fill: C.white, display: "none", opacity: 0 }, layer), core = el("circle", { r: 1, fill: C.white, display: "none", opacity: 0 }, layer);
      PT.pool.push({ halo, core, busy: false, t0: 0, life: 6000, x: 0, y: 0, vx: 0, vy: 0, r: 2, a: 0.3, ph: 0 });
    }
    }

    function typingTick(now) {
      pulse.times.push(now); if (pulse.times.length > 8) pulse.times.shift();
      if (typingBurst(pulse.times, now, 8, 1400) && now - pulse.last > 4500 && !pulse.on) {
        pulse.on = true; pulse.t0 = now; pulse.last = now;
      }
    }

    function comboTick(code, held, now) {
      const cmb = comboFor(code, held); if (!cmb) return;
      if (cmb.small) { if (now - lastShiftFlash < 1500) return; lastShiftFlash = now; }   // Shift: como mucho una vez cada 1,5 s
      if (FL.some((f) => f.busy && f.name === cmb.name && now - f.t0 < 250)) return;
      let f = FL.find((x) => !x.busy) || FL.reduce((m, x) => (x.t0 < m.t0 ? x : m), FL[0]);
      if (!f.busy) flashCount++;
      const geo = [];
      for (const c of cmb.codes) { const id = resolveId(c); const s = id && kb.keys.get(id); if (s) geo.push(s); }
      if (!geo.length) { if (!f.busy) flashCount--; return; }
      Object.assign(f, { busy: true, t0: now, dur: cmb.small ? 450 : 700, small: cmb.small, kind: cmb.kind, name: cmb.name, used: geo.length, geo: [geo[0], geo[1] || null] });
      f.rects.forEach((r, i) => { const col = KIND[cmb.kind]; r.glow.setAttribute("stroke", col); r.line.setAttribute("stroke", i === geo.length - 1 ? C.white : col); });
    }

    function clearFlashes() { for (const f of FL) if (f.busy) endFlash(f); }
    function clearParticles() { for (const p of PT.pool) if (p.busy) endParticle(p); }

    function endFlash(f) {
      f.busy = false; flashCount--;
      for (const r of f.rects) { r.glow.setAttribute("display", "none"); r.line.setAttribute("display", "none"); }
      for (const s of f.sparks) s.setAttribute("display", "none");
      f.rectsOn = false; f.sparksOn = false;
    }
    function tickFlashes(t) {
      if (!flashCount) return;
      for (const f of FL) {
        if (!f.busy) continue;
        const age = t - f.t0;
        if (age >= f.dur) { endFlash(f); continue; }
        const u = age / f.dur, env = clamp(age / 90, 0, 1) * Math.pow(1 - u, 1.4) * (f.small ? 0.7 : 1);
        const pad = 2 + (f.small ? 5 : 9) * easeOut(u);
        for (let i = 0; i < 2; i++) {
          const s = f.geo[i], r = f.rects[i];
          if (!s || i >= f.used) continue;
          for (const [e, w, a] of [[r.glow, 7, 0.3], [r.line, 2.2 - 1.4 * u, 1]]) {
            e.setAttribute("x", f2(s.x - pad)); e.setAttribute("y", f2(s.y - pad)); e.setAttribute("width", f2(s.w + pad * 2)); e.setAttribute("height", f2(s.h + pad * 2));
            e.setAttribute("rx", f2(Math.max(4, U * 0.17) + pad)); e.setAttribute("stroke-width", f2(w)); e.setAttribute("opacity", (env * a).toFixed(3));
            e.removeAttribute("display");
          }
        }
        const key = f.geo[f.used - 1];
        if (!f.small && key) {
          const base = [[0.18, -2], [0.82, -5], [0.5, -10]];
          for (let i = 0; i < 3; i++) {
            const su = clamp((age - i * 60) / 520, 0, 1), sp = f.sparks[i];
            if (su <= 0 || su >= 1) { sp.setAttribute("display", "none"); continue; }
            const sz = (4.5 + i * 1.2) * Math.sin(su * Math.PI);
            sp.setAttribute("transform", `translate(${f2(key.x + key.w * base[i][0])} ${f2(key.y + base[i][1] - 9 * su)}) rotate(${(su * 90).toFixed(0)}) scale(${f2(sz)})`);
            sp.setAttribute("opacity", Math.sin(su * Math.PI).toFixed(3)); sp.removeAttribute("display");
          }
        }
      }
    }

    function tickPulse(t) {
      if (!pulse.on) return;
      const age = t - pulse.t0;
      if (age >= pulse.dur) { pulse.on = false; pulse.el.setAttribute("display", "none"); return; }
      const u = age / pulse.dur, env = Math.sin(Math.min(1, u * 1.15) * Math.PI) * 0.4 * (F.inten > 1 ? 1.2 : 1);
      const sc = F.anim ? 0.92 + 0.16 * easeOut(u) : 1, cxp = comp.caseX + comp.caseW / 2, cyp = comp.caseY + comp.caseH / 2;
      pulse.el.setAttribute("transform", `translate(${f2(cxp)} ${f2(cyp)}) scale(${f2(sc)}) translate(${f2(-cxp)} ${f2(-cyp)})`);
      pulse.el.setAttribute("opacity", env.toFixed(3)); pulse.el.removeAttribute("display");
    }

    function endParticle(p) { p.busy = false; PT.count--; p.halo.setAttribute("display", "none"); p.core.setAttribute("display", "none"); }
    function tickParticles(dt, t) {
      const cfg = F.cfg;
      if (!(cfg.particles && cfg.effects && F.anim)) return;
      if (t > PT.nextAt) {
        PT.nextAt = t + 1600 + rnd() * 2000;
        const p = PT.count < 5 && PT.pool.find((q) => !q.busy);
        if (p && !document.hidden) {
          const left = rnd() < 0.5, R = left ? Z.left : Z.right;
          p.busy = true; PT.count++; p.t0 = t; p.life = 5000 + rnd() * 3000; p.ph = rnd() * 6.28;
          p.x = R.x0 + rnd() * (R.x1 - R.x0); p.y = R.y0 + 20 + rnd() * (R.y1 - R.y0 - 20);
          p.vy = -(5 + rnd() * 7); p.r = 1.2 + rnd() * 1.4; p.a = 0.18 + rnd() * 0.22;
          const col = [C.white, C.cyan, C.pink, C.purple, C.purple][Math.floor(rnd() * 5)];
          p.core.setAttribute("fill", col); p.halo.setAttribute("fill", col);
          p.core.setAttribute("r", f2(p.r)); p.halo.setAttribute("r", f2(p.r * 3.2));
        }
      }
      if (!PT.count) return;
      for (const p of PT.pool) {
        if (!p.busy) continue;
        const age = t - p.t0;
        if (age >= p.life) { endParticle(p); continue; }
        const u = age / p.life, a = Math.sin(u * Math.PI) * p.a;
        p.y += p.vy * dt; const x = p.x + Math.sin(age / 1700 + p.ph) * 6;
        for (const [e, k] of [[p.halo, 0.35], [p.core, 1]]) {
          e.setAttribute("cx", f2(x)); e.setAttribute("cy", f2(p.y)); e.setAttribute("opacity", (a * k).toFixed(3)); e.removeAttribute("display");
        }
      }
    }

    function applyConfig(cfg) {
      if (!F.extras || !cfg.comboFlashes) clearFlashes();
      if (!F.extras || !cfg.particles || !cfg.effects) clearParticles();
      if (!F.extras || !cfg.typingPulse) { pulse.on = false; pulse.el.setAttribute("display", "none"); }
    }
    return {
      build, typingTick, comboTick, applyConfig,
      tick: (dt, t) => { tickFlashes(t); tickPulse(t); tickParticles(dt, t); },
      flashCount: () => flashCount, pulseOn: () => pulse.on,
      stats: () => ({ flashes: flashCount, particles: PT.count, pulse: pulse.on })
    };
  }
  return { createExtras };
});
