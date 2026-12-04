/*
 * FENRIXZ Y7 · fx/ambient.js — huellas ambientales
 *   Caminatas: pequeñas huellas que "caminan" por la zona libre muy de vez en cuando (90-180 s) y sólo si nadie escribe ni habla.
 *   Aleatorias: huellas sutiles que aparecen y se desvanecen solas en la zona superior.
 * Módulo del motor de efectos (ver public/fx.js).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"), require("./logic.js"), require("./paws.js"));
  else { const P = (root.FenrixzFXParts = root.FenrixzFXParts || {}); P.ambient = factory(P.core, P.logic, P.paws); }
})(typeof window !== "undefined" ? window : this, function (core, logic, paws) {
  "use strict";
  const { KIND, clamp, easeOut } = core;
  const { POOL, SCATTER, AMBIENT, util: { ambientDelay, ambientEligible, planWalk, pickScatter } } = logic;
  const { mkPaw } = paws;

  /** ctx = { F, layer, comp, Z, rnd, activity() → {lastKeyAt,lastMicAt,pawAShown,mouthVis,flashActive,pulseActive}, getPawA() } */
  function createAmbient(ctx) {
    const { F, layer, comp, Z, rnd, activity, getPawA } = ctx;
    const stageY = comp.caseY, cx = comp.cx;

    // ── Ambiental ──
    const AMB = { pool: [], run: null, nextAt: 0, runs: 0, lastRunAt: -1, started: 0 };
    for (let i = 0; i < POOL.ambient; i++) AMB.pool.push({ sp: mkPaw(layer), busy: false, t0: 0, life: 2600, step: null });
    AMB.nextAt = performance.now() + ambientDelay(F.cfg.ambientMinSec, F.cfg.ambientMaxSec);

    // ── Huellas aleatorias (zona superior) ──
    const SC = { pool: [], nextAt: performance.now() + 1200, shown: 0 };
    for (let i = 0; i < POOL.scatter; i++) SC.pool.push({ sp: mkPaw(layer), busy: false, t0: 0, life: 5000, x: 0, y: 0, size: 14, rot: 0, peak: 0.35 });

    function stopAmbient() {
      for (const p of AMB.pool) if (p.busy) { p.busy = false; p.sp.hide(); }
      AMB.run = null;
    }

    // ── Ambiental: huellas que caminan ──
    function ambientCtx(t) {
      const a = activity();
      return { now: t, lastKeyAt: a.lastKeyAt, lastMicAt: a.lastMicAt, pawAShown: a.pawAShown, mouthVis: a.mouthVis, flashActive: a.flashActive, pulseActive: a.pulseActive, running: !!AMB.run, hidden: document.hidden };
    }
    function startWalk(t) {
      const sides = F.cfg.showLogo && F.extras ? [Z.right] : [Z.left, Z.right];       // si el logo está visible, el lado izquierdo se reserva
      const R = sides[Math.floor(rnd() * sides.length)];
      const plan = planWalk(R, rnd);
      AMB.run = { t0: t, steps: plan.steps.map((s) => Object.assign({ started: false }, s)) };
      AMB.runs++; AMB.lastRunAt = t;
    }
    function tickAmbient(t) {
      const cfg = F.cfg;
      if (!cfg.ambientPaws || !F.anim) { if (AMB.run) stopAmbient(); return; }
      if (!AMB.run && t >= AMB.nextAt) {
        if (ambientEligible(ambientCtx(t))) startWalk(t);
        else AMB.nextAt = t + AMBIENT.retryMinMs + rnd() * (AMBIENT.retryMaxMs - AMBIENT.retryMinMs);   // reintento corto; no cuenta como aparición
      }
      const run = AMB.run;
      if (!run && !AMB.pool.some((p) => p.busy)) return;
      if (run) for (const s of run.steps) {
        if (s.started || t - run.t0 < s.at) continue;
        const p = AMB.pool.find((q) => !q.busy);
        if (!p) break;
        s.started = true; p.busy = true; p.t0 = t; p.life = 2600; p.step = s;
        p.sp.style(s.kind, KIND[s.kind], 0.9);
      }
      for (const p of AMB.pool) {
        if (!p.busy) continue;
        const age = t - p.t0;
        if (age >= p.life) { p.busy = false; p.sp.hide(); continue; }
        const s = p.step, u = age / p.life, fin = easeOut(age / 280), fout = u > 0.35 ? Math.pow(1 - (u - 0.35) / 0.65, 1.6) : 1;
        p.sp.draw(s.x, s.y, s.size * (0.78 + 0.22 * fin) * (1 + 0.08 * u), s.rot, s.peak * fin * fout, 0);
      }
      if (run && run.steps.every((s) => s.started) && !AMB.pool.some((p) => p.busy)) {
        AMB.run = null;
        AMB.nextAt = t + ambientDelay(cfg.ambientMinSec, cfg.ambientMaxSec);          // siguiente aparición: 90-180 s al azar
      }
    }


    // ── Huellas aleatorias: aparecen y se desvanecen solas en la zona superior (sutiles, nunca más de SCATTER.maxActive) ──
    function scatterSpots() {
      const x0 = comp.caseX + 6, x1 = comp.caseX + comp.caseW - 6;
      const y0 = Math.max(comp.stage.y + 8, stageY - 150), y1 = stageY - 26;
      const logoW = F.cfg.showLogo ? Math.min(110, comp.stage.h - 12) + 14 : 0;           // si el logo está visible, su esquina queda libre
      return [{ x0: x0 + logoW, x1: cx - 125, y0, y1 }, { x0: cx + 125, x1, y0, y1 }].filter((r) => r.x1 - r.x0 > 20);
    }
    function stopScatter() { for (const p of SC.pool) if (p.busy) { p.busy = false; p.sp.hide(); } SC.shown = 0; }
    function spawnScatter(t) {
      const p = SC.pool.find((q) => !q.busy), spots = scatterSpots();
      if (!p || !spots.length) return;
      const taken = SC.pool.filter((q) => q.busy);
      const A = getPawA(); if (A.shown > 0.1) taken.push({ x: A.x, y: A.y, size: Z.pawA.size });
      const c = pickScatter(spots, taken, rnd);
      p.busy = true; p.t0 = t; p.life = c.life; p.x = c.x; p.y = c.y; p.size = c.size; p.rot = c.rot; p.peak = c.peak;
      p.sp.style(c.kind, KIND[c.kind], 0.55);
    }
    function tickScatter(t) {
      const cfg = F.cfg;
      if (!cfg.ambientPaws || cfg.randomPaws === false || !F.anim) { if (SC.shown) stopScatter(); SC.nextAt = t + 1200; return; }
      if (t >= SC.nextAt) {
        if (SC.pool.filter((q) => q.busy).length < SCATTER.maxActive && !document.hidden) spawnScatter(t);
        SC.nextAt = t + SCATTER.minDelayMs + rnd() * (SCATTER.maxDelayMs - SCATTER.minDelayMs);
      }
      let n = 0;
      for (const p of SC.pool) {
        if (!p.busy) continue;
        const age = t - p.t0;
        if (age >= p.life) { p.busy = false; p.sp.hide(); continue; }
        n++;
        const u = age / p.life, fin = easeOut(age / 700), fout = u > 0.45 ? Math.pow(1 - (u - 0.45) / 0.55, 1.5) : 1;
        const breathe = 0.9 + 0.1 * Math.sin(age / 520 + p.x);                             // respiración muy leve del neón
        p.sp.draw(p.x, p.y, p.size * (0.8 + 0.2 * fin), p.rot, p.peak * fin * fout * breathe, 0.22 * fin * fout);
      }
      SC.shown = n;
    }

    let forceScatter, forceAmbient;
    forceScatter = function (t) { spawnScatter(t == null ? performance.now() : t); };
    forceAmbient = function (t) { if (!AMB.run) startWalk(t == null ? performance.now() : t); };

    function applyConfig(prev, cfg) {
      if (!F.extras || !cfg.ambientPaws) { stopAmbient(); stopScatter(); }
      if (prev.ambientMinSec !== cfg.ambientMinSec || prev.ambientMaxSec !== cfg.ambientMaxSec || (!prev.ambientPaws && cfg.ambientPaws))
        AMB.nextAt = performance.now() + ambientDelay(cfg.ambientMinSec, cfg.ambientMaxSec);
    }
    function stats() {
      return {
        scatter: { active: SC.pool.filter((p) => p.busy).map((p) => ({ x: p.x, y: p.y, size: p.size })) },
        ambient: { running: !!AMB.run, runs: AMB.runs, active: AMB.pool.filter((p) => p.busy).length, nextInMs: AMB.nextAt - performance.now() }
      };
    }
    return { scatterSpots, scatterTaken: () => SC.pool.filter((q) => q.busy), tick: (dt, t) => { tickAmbient(t); tickScatter(t); }, applyConfig, forceScatter, forceAmbient, stats };
  }
  return { createAmbient };
});
