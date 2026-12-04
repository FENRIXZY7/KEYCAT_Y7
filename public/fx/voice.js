/*
 * FENRIXZ Y7 · fx/voice.js — boca y orejas gobernadas por el micrófono
 * La boca (y las orejas, que se aclaran sin voz) sólo reaccionan al nivel REAL del micrófono; en silencio una oreja se sacude de vez en cuando.
 * Módulo del motor de efectos (ver public/fx.js).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"), require("./logic.js"), require("./mouth.js"), require("./ears.js"));
  else { const P = (root.FenrixzFXParts = root.FenrixzFXParts || {}); P.voice = factory(P.core, P.logic, P.mouth, P.ears); }
})(typeof window !== "undefined" ? window : this, function (core, logic, mouth, ears) {
  "use strict";
  const { clamp, lerp, damp } = core;
  const { MOUTH_T, util: { micTargets } } = logic;
  const { buildMouth } = mouth, { EAR, buildEars } = ears;

  /** ctx = { F, layer, back, Z, rnd, lastKeyAt() } */
  function createVoice(ctx) {
    const { F, layer, back, Z, rnd } = ctx;
    const V = {};
    let lastMicAt = -1e9, lastMicSample = -1e9, hangUntil = 0;
    const HANG = { band: "low", vis: MOUTH_T.holdVis, open: 0, lines: 0.1, curl: 0, size: 0.5 };

    // ── Orejas (capa trasera, sobre la zona libre: nunca tapan huellas ni teclas) ──
    const EA = buildEars(back, Z.ears);
    EA.nextAt = performance.now() + lerp(EAR.band.min, EAR.band.max, rnd());

    // ── Boca ──
    const M = buildMouth(layer, { x: Z.mouth.x, y: Z.mouth.y - 14 });     // el sprite nace en la parte alta de la nariz

    // ───────── Entrada: micrófono ─────────
    V.mic = function (level, now, thr) {
      M.target = micTargets(level, thr);
      lastMicSample = now;
      if (M.target.band !== "silence") { lastMicAt = now; hangUntil = now + MOUTH_T.holdMs; }
      laughTrack(level, thr, now);
    };
    // Risa: ráfagas de voz fuertes, regulares (≈3-8 por segundo) con huecos entre ellas → cara «> ω <» ~1 s.
    // Es una heurística: también se puede forzar con F.cute(ms).
    const LG = { up: false, edges: [] };
    function laughTrack(level, thr, now) {
      const hi = level >= thr * 1.4, lo = level < thr * 0.8;
      if (LG.up && lo) LG.up = false;
      else if (!LG.up && hi) {
        LG.up = true; const e = LG.edges; e.push(now); while (e.length > 6) e.shift();
        if (e.length >= 4 && now - e[e.length - 4] <= 1500) {
          const gaps = [e[e.length - 3] - e[e.length - 4], e[e.length - 2] - e[e.length - 3], e[e.length - 1] - e[e.length - 2]], mean = (gaps[0] + gaps[1] + gaps[2]) / 3;
          if (mean >= 120 && mean <= 330 && gaps.every((x) => Math.abs(x - mean) <= mean * 0.4)) M.laughUntil = now + 1100;
        }
      }
    }
    V.cute = function (ms, now) { M.laughUntil = (now == null ? performance.now() : now) + (ms || 1200); lastMicAt = Math.max(lastMicAt, M.laughUntil - 1000); hangUntil = M.laughUntil; };

    function stopTwitch() { if (EA.tw) { EA.tw = null; EA.pose(EA.L, 0, 0); EA.pose(EA.R, 0, 0); } }

    function tickMouth(dt, t) {
      const cfg = F.cfg;
      if (!cfg.mouth || !cfg.voiceDetection) return;
      let tg = M.target;
      if (t - lastMicSample > 400) tg = M.target = micTargets(0, 1);         // el micrófono dejó de enviar → silencio
      if (tg.band === "silence" && t < hangUntil) tg = HANG;                 // tras la última voz la boca se queda visible ~1,3 s antes de desvanecerse (también si el micrófono deja de enviar)
      if (t < M.laughUntil) tg = { band: "laugh", vis: 1, open: 0, lines: 0.6, curl: 1, size: 0.96 };
      if (!M.shownOn && tg.vis === 0 && M.vis < 0.004) return;
      const gain = Math.sqrt(F.inten);
      M.vis = damp(M.vis, tg.vis, tg.vis > M.vis ? 18 : (tg.band === "silence" ? MOUTH_T.fadeRate : 6), dt);   // tras la pausa de retención la boca y los bigotes se desvanecen despacio a 0 %
      M.open = damp(M.open, clamp(tg.open * gain, 0, 1), tg.open > M.open ? 26 : 12, dt);
      M.lines = damp(M.lines, clamp(tg.lines * gain, 0, 1), tg.lines > M.lines ? 20 : 5, dt);
      M.curl = damp(M.curl, tg.curl, 12, dt);
      M.size = damp(M.size, tg.size, 14, dt);
      EA.bars(clamp(Math.round(M.lines * 4), 0, 4)); EA.fade(M.vis);
      if (M.vis < 0.004 && tg.vis === 0) { M.vis = M.open = M.lines = 0; M.hide(); M.state = ""; M.level = -1; EA.bars(0); EA.fade(0); return; }
      M.draw(t);
      M.sparkle(t, dt, M.target.band !== "silence" || t < M.laughUntil, clamp(0.25 + M.open * 0.45 + M.lines * 0.4, 0, 1), rnd);
    }

    // Orejas: en silencio (y sólo entonces) una oreja se sacude de vez en cuando, a intervalos aleatorios.
    function tickEars(dt, t) {
      const cfg = F.cfg;
      if (!cfg.mouth || cfg.animations === false || cfg.earTwitch === false) return;   // earTwitch:false sólo lo usan las pruebas
      const w = EA.tw;
      if (!w) {
        if (t < EA.nextAt) return;
        if (M.vis > 0.05 || t - lastMicAt < 2500 || t - ctx.lastKeyAt() < 1500) { EA.nextAt = t + 1200; return; }   // sólo si nadie habla ni escribe
        const both = rnd() < 0.25;
        EA.tw = { t0: t, side: both ? 2 : rnd() < 0.5 ? 0 : 1, dir: rnd() < 0.5 ? 1 : -1 }; EA.count++;
        return;
      }
      const u = (t - w.t0) / EAR.dur;
      if (u >= 1) { stopTwitch(); EA.nextAt = t + lerp(EAR.band.min, EAR.band.max, rnd()); return; }
      const env = Math.exp(-3.2 * u), a = EAR.amp * env * Math.sin(2 * Math.PI * 2.5 * u) * w.dir, sp = Math.sin(Math.PI * Math.min(1, u * 1.4)) * (1 - u);
      if (w.side !== 1) EA.pose(EA.L, a, sp);
      if (w.side !== 0) EA.pose(EA.R, -a, sp);
    }

    V.applyConfig = function (cfg) {
      if (!cfg.mouth || !cfg.voiceDetection) { M.target = micTargets(0, 1); M.vis = M.open = M.lines = 0; M.laughUntil = 0; M.hide(); EA.fade(0); }
      EA.show(!!cfg.mouth); if (!cfg.mouth || cfg.animations === false) stopTwitch();
    };
    V.tick = function (dt, t) { tickMouth(dt, t); tickEars(dt, t); };
    V.forceTwitch = function (t, side) { if (!EA.tw) EA.tw = { t0: t == null ? performance.now() : t, side: side == null ? 2 : side, dir: 1 }; };
    V.stats = function () {
      return {
        mouth: { vis: M.vis, open: M.open, lines: M.lines, size: M.size, band: M.target.band, state: M.state, glow: M.glow, sparks: M.sparks },
        ears: { shown: EA.shown, opacity: EA.op, twitching: !!EA.tw, count: EA.count, nextInMs: EA.nextAt - performance.now() }
      };
    };
    Object.defineProperty(V, "lastMicAt", { get: () => lastMicAt });
    V.M = M; V.EA = EA;
    return V;
  }
  return { createVoice };
});
