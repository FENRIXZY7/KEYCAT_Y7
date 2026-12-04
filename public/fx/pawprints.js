/*
 * FENRIXZ Y7 · fx/pawprints.js — huellas que reaccionan a las teclas
 *   Huella A: fija en la zona superior (cambia de sitio), reacciona a cada pulsación.
 *   Huella B: centrada sobre la tecla real que se acaba de pulsar (pool).
 * Módulo del motor de efectos (ver public/fx.js).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"), require("./logic.js"), require("./paws.js"));
  else { const P = (root.FenrixzFXParts = root.FenrixzFXParts || {}); P.pawprints = factory(P.core, P.logic, P.paws); }
})(typeof window !== "undefined" ? window : this, function (core, logic, paws) {
  "use strict";
  const { C, clamp, damp, easeOut, easeOutBack, f2, el } = core;
  const { POOL, util: { keyAnchor, pickTopSpot } } = logic;
  const { mkPaw } = paws;

  /** ctx = { F, layer, Z, kb, U, rnd, scatterSpots(), scatterTaken() } */
  function createPawPrints(ctx) {
    const { F, layer, Z, kb, U, rnd, scatterSpots, scatterTaken } = ctx;

    // ── Huella B (pool) ──
    const B = { pool: [], count: 0, n: 0 };
    for (let i = 0; i < POOL.pawB; i++) B.pool.push({ sp: mkPaw(layer), busy: false, keyId: null, t0: 0, dur: 560, peak: 0.9, x: 0, y: 0, size: 20, rot: 0, flashAmt: 1 });

    // ── Huella A ──
    const A = { sp: mkPaw(layer), level: 0, shown: 0, holdUntil: 0, pulse: 0, flash: 0, lastPulse: -1e9, hits: 0, rot: 0, rotT: 0, x: Z.pawA.x, y: Z.pawA.y, size: Z.pawA.size, moveAt: -1e9, moves: 0,
      ring: el("circle", { cx: Z.pawA.x, cy: Z.pawA.y, r: 0, fill: "none", stroke: C.cyan, "stroke-width": 1.6, display: "none", opacity: 0 }, layer), ringOn: false };
    A.sp.style("purple", "url(#fxPawGrad)", 0.95);

    function hitA(now) {
      // Posición aleatoria en la parte superior: cada aparición nueva (o cada ~0,9 s de escritura continua) cambia de sitio.
      if (A.shown < 0.15 || now - A.moveAt > 900) {
        const spots = scatterSpots(), taken = scatterTaken();
        if (spots.length) {
          const c = pickTopSpot(spots, A.moves ? { x: A.x, y: A.y } : null, taken, Z.pawA.size, rnd);
          A.x = c.x; A.y = c.y; A.moves++;
          A.ring.setAttribute("cx", f2(A.x)); A.ring.setAttribute("cy", f2(A.y));
        }
        A.moveAt = now;
      }
      A.level = 1; A.holdUntil = now + 300; A.hits++;
      A.rotT = A.hits % 2 ? 8 : -8;
      A.flash = 1;
      A.pulse = now - A.lastPulse > 120 ? 1 : Math.min(1, A.pulse + 0.25);     // en ráfagas rápidas no se reinicia el anillo cada vez
      A.lastPulse = now;
      A.ring.setAttribute("stroke", A.hits % 2 ? C.cyan : C.pink);
    }

    function hitB(id, now) {
      const s = kb.keys.get(id); if (!s) return;
      let slot = B.pool.find((p) => p.busy && p.keyId === id);                   // misma tecla: se reutiliza su huella
      if (!slot) slot = B.pool.find((p) => !p.busy);
      if (!slot) { slot = B.pool.reduce((m, p) => (p.t0 < m.t0 ? p : m), B.pool[0]); }   // saturación: se recicla la más antigua
      if (!slot.busy) B.count++;
      const crowd = clamp((B.count - 3) / 5, 0, 1);                              // muchas a la vez → más breves y tenues
      const a = keyAnchor(s, U);
      B.n++;
      Object.assign(slot, { busy: true, keyId: id, t0: now, dur: 560 * (1 - 0.4 * crowd), peak: 0.9 - 0.3 * crowd, x: a.x, y: a.y, size: a.size,
        rot: ((B.n * 47) % 29) - 14, flashAmt: 1 - 0.4 * crowd });
      slot.sp.style(B.n % 2 ? "cyan" : "pink", C.white, 0.95);
    }

    function hideRing() { if (A.ringOn) { A.ring.setAttribute("display", "none"); A.ringOn = false; } }

    function tickA(dt, t) {
      if (!A.level && !A.shown && !A.pulse && !A.flash) return;
      if (t > A.holdUntil) { A.level *= Math.exp(-dt * 4); if (A.level < 0.01) A.level = 0; }
      A.shown = damp(A.shown, A.level, A.level > A.shown ? 32 : 60, dt);
      if (A.shown < 0.004 && !A.level) { A.shown = 0; A.pulse = A.flash = 0; A.sp.hide(); hideRing(); return; }
      A.pulse *= Math.exp(-dt * 7); A.flash *= Math.exp(-dt * 8);
      if (A.pulse < 0.01) A.pulse = 0;
      A.rot = damp(A.rot, A.rotT, 14, dt);
      const anim = F.anim, inten = F.inten;
      const sc = anim ? (0.82 + 0.18 * easeOut(A.shown)) * (1 + 0.14 * A.pulse * inten) : 1;
      A.sp.draw(A.x, A.y, Z.pawA.size * sc, anim ? A.rot : 0, A.shown, A.flash * 0.9 + A.shown * 0.25);
      if (anim && A.pulse > 0.02) {                                          // anillo que se expande y se desvanece
        if (!A.ringOn) { A.ring.removeAttribute("display"); A.ringOn = true; }
        A.ring.setAttribute("r", f2(Z.pawA.size * (0.52 + 0.5 * (1 - A.pulse))));
        A.ring.setAttribute("opacity", (A.pulse * 0.55 * A.shown).toFixed(3));
      } else hideRing();
    }

    function tickB(t) {
      if (!B.count) return;
      const anim = F.anim;
      for (const p of B.pool) {
        if (!p.busy) continue;
        const age = t - p.t0;
        if (age >= p.dur) { p.busy = false; p.keyId = null; p.sp.hide(); B.count--; continue; }
        const u = age / p.dur, inT = clamp(age / 70, 0, 1);
        const op = p.peak * easeOut(inT) * (u < 0.3 ? 1 : Math.pow(1 - (u - 0.3) / 0.7, 1.4));
        const sc = anim ? (0.62 + 0.38 * easeOutBack(inT)) * (1 + 0.1 * u) : 1;
        p.sp.draw(p.x, p.y, p.size * sc, anim ? p.rot : 0, op, Math.exp(-age / 95) * p.flashAmt);
      }
    }

    function applyConfig(cfg) {
      if (!cfg.pawPrints) { A.level = A.shown = A.pulse = A.flash = 0; A.sp.hide(); hideRing(); for (const p of B.pool) if (p.busy) { p.busy = false; p.sp.hide(); } B.count = 0; }
    }
    function stats() {
      return {
        pawA: { shown: A.shown, level: A.level, hits: A.hits, x: A.x, y: A.y, size: Z.pawA.size, moves: A.moves },
        pawB: { active: B.count, pool: B.pool.length, shown: B.pool.filter((p) => p.busy).map((p) => ({ id: p.keyId, x: p.x, y: p.y, size: p.size })) }
      };
    }
    return { A, B, hit: (id, now) => { hitA(now); hitB(id, now); }, tick: (dt, t) => { tickA(dt, t); tickB(t); }, applyConfig, stats };
  }
  return { createPawPrints };
});
