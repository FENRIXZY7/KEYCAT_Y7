/*
 * FENRIXZ Y7 · fx.js — Minimal Reactive Overlay
 * ---------------------------------------------------------------------------
 * Sistema de efectos independiente (sin personaje): la identidad visual son sólo gráficos sueltos.
 *
 *   · Huella A  — una huella fija sobre el centro del teclado; reacciona a cada pulsación.
 *   · Huella B  — una huella centrada sobre la tecla real que se acaba de pulsar (de un pool).
 *   · Boca      — nariz + boca + 2 líneas a cada lado, gobernada por el nivel REAL del micrófono.
 *   · Ambiental — pequeñas huellas que "caminan" por la zona libre muy de vez en cuando (90-180 s).
 *   · Extras    — destellos de combinaciones, pulso de escritura rápida, partículas.
 *
 * Rendimiento: TODOS los elementos SVG se crean una sola vez (pools de tamaño fijo) y se reutilizan.
 * No hay setInterval, ni WAAPI, ni nodos nuevos durante el uso: una única llamada `tick(dt, t)` desde el
 * bucle principal calcula todo analíticamente a partir de marcas de tiempo. Lo que no está activo no se dibuja
 * (display:none) y su coste por fotograma es una comprobación.
 *
 * Funciona en navegador (window.FenrixzFX) y en Node (require): las funciones puras de `util` se prueban sin DOM.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory({
    core: require("./fx/core.js"), logic: require("./fx/logic.js"), paws: require("./fx/paws.js"), pawprints: require("./fx/pawprints.js"),
    voice: require("./fx/voice.js"), ambient: require("./fx/ambient.js"), extras: require("./fx/extras.js") });
  else root.FenrixzFX = factory(root.FenrixzFXParts);
})(typeof window !== "undefined" ? window : this, function (P) {
  "use strict";
  // Los módulos viven en public/fx/: core (utilidades SVG), logic (funciones puras), paws (sprite de huella), pawprints (huellas A/B),
  // mouth + ears (sprites) y voice (boca y orejas con el micrófono), ambient (caminatas y huellas aleatorias), extras (destellos, pulso, partículas).
  const { clamp } = P.core, { POOL, SCATTER, MOUTH_T, AMBIENT, util } = P.logic;
  const { buildDefs } = P.paws, { createPawPrints } = P.pawprints, { createVoice } = P.voice, { createAmbient } = P.ambient, { createExtras } = P.extras;

  /**
   * @param {object} o  { defs, back, layer, comp, kb, resolveId(code)→id|null }
   *   back  = grupo detrás del teclado (pulso, orejas)   layer = grupo sobre el teclado (todo lo demás)
   */
  function createFX(o) {
    const { back, layer, comp, kb } = o;
    const U = comp.U, cx = comp.cx;
    const F = { cfg: {}, extras: true, anim: true, inten: 1 };
    const rnd = () => Math.random();
    buildDefs(o.defs);
    layer.setAttribute("pointer-events", "none"); back.setAttribute("pointer-events", "none");

    // Zonas (coordenadas de la escena)
    const stageY = comp.caseY;
    const Z = {
      pawA: { x: cx, y: stageY - 114, size: 62 },
      mouth: { x: cx, y: stageY - 62 },
      ears: { x: cx, y: stageY - 212 },
      left: { x0: comp.caseX + 6, x1: cx - 125, y0: stageY - 150, y1: stageY - 22 },
      right: { x0: cx + 125, x1: comp.caseX + comp.caseW - 6, y0: stageY - 150, y1: stageY - 22 }
    };
    let lastKeyAt = -1e9;

    // Orden de creación = orden de capas en el SVG: back → pulso, orejas · layer → huellas B/A, boca, ambientales, aleatorias, destellos, partículas.
    let PP, AM, V, X;
    X = createExtras({ F, layer, back, comp, kb, U, Z, rnd, resolveId: o.resolveId });
    PP = createPawPrints({ F, layer, Z, kb, U, rnd, scatterSpots: () => AM.scatterSpots(), scatterTaken: () => AM.scatterTaken() });
    V = createVoice({ F, layer, back, Z, rnd, lastKeyAt: () => lastKeyAt });
    AM = createAmbient({ F, layer, comp, Z, rnd, getPawA: () => PP.A,
      activity: () => ({ lastKeyAt, lastMicAt: V.lastMicAt, pawAShown: PP.A.shown, mouthVis: V.M.vis, flashActive: X.flashCount() > 0, pulseActive: X.pulseOn() }) });
    X.build();

    // ───────── Entradas ─────────
    F.keyPress = function (id, code, now, held) {
      lastKeyAt = now;
      const cfg = F.cfg;
      if (cfg.pawPrints) PP.hit(id, now);
      if (F.extras && cfg.typingPulse) X.typingTick(now);
      if (F.extras && cfg.comboFlashes) X.comboTick(code, held, now);
    };
    F.mic = V.mic;
    F.cute = V.cute;

    // ───────── Configuración ─────────
    F.setConfig = function (cfg, clean) {
      const prev = F.cfg;
      F.cfg = cfg; F.extras = !clean; F.anim = cfg.animations !== false; F.inten = clamp(cfg.reactionIntensity == null ? 1 : cfg.reactionIntensity, 0.2, 2);
      PP.applyConfig(cfg); V.applyConfig(cfg); X.applyConfig(cfg); AM.applyConfig(prev, cfg);
    };

    // ───────── Bucle ─────────
    F.tick = function (dt, t) {
      PP.tick(dt, t); V.tick(dt, t);
      if (F.extras) { X.tick(dt, t); AM.tick(dt, t); }
    };

    // ── API de depuración / pruebas ──
    F.forceTwitch = V.forceTwitch;
    F.forceScatter = AM.forceScatter;
    F.forceAmbient = AM.forceAmbient;
    F.stats = function () {
      return Object.assign({}, PP.stats(), V.stats(), AM.stats(), X.stats(), { nodes: layer.querySelectorAll("*").length + back.querySelectorAll("*").length });
    };
    F.zones = Z;
    F.pools = POOL;
    return F;
  }

  return {
    createFX, PALETTE: P.core.C, setTheme: P.core.setTheme, theme: () => P.core.T, POOL, AMBIENT, SCATTER, MOUTH_T, util
  };
});
