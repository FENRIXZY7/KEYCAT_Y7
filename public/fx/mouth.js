/*
 * FENRIXZ Y7 · fx/mouth.js — sprite de la boca (pixel art): nariz, boca, bigotes, destellos
 * Módulo del motor de efectos (ver public/fx.js). Funciona en navegador (window.FenrixzFXParts.mouth) y en Node (require).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"), require("./logic.js"));
  else { const P = (root.FenrixzFXParts = root.FenrixzFXParts || {}); P.mouth = factory(P.core, P.logic); }
})(typeof window !== "undefined" ? window : this, function (core, logic) {
  "use strict";
  const { C, T, clamp, damp, f2, el } = core;
  const { micTargets } = logic.util;

  const PX = 5.6;                                               // lado de un píxel del sprite de la boca en px de escena
  // Colores del sprite: salen del tema y se leen al construir la boca (buildMouth), no al cargar el módulo.
  // EDGE = contorno de la nariz (el negro del sprite se ve sobre cualquier fondo de OBS); g = gris neutro del brillo.
  let EDGE = T.mouthEdge, PIX = null;
  const readTheme = () => { EDGE = T.mouthEdge; PIX = { k: C.black, p: T.mouthP, v: T.mouthV, m: T.mouthM, q: T.mouthQ, l: T.mouthL, w: T.mouthW, g: "#5E5E5E", d: T.mouthD }; };
  readTheme();
  // ── Boca: dibujada a partir de las imágenes de referencia. Unidad = 1 «bloque» del arte (≈ 45 px en la referencia);
  //    rectángulos [x, y, ancho, alto, color] con origen en el centro de la nariz (x) y su borde superior (y). ──
  const mirR = (list) => list.map(([x, y, w, h, c]) => [-x - w, y, w, h, c]);
  const NOSE = [[-2.25, 0, 4.5, 2, "k"], [-0.75, 2, 1.5, 1.5, "k"], [-1.75, 0.25, 1, 1, "g"]];   // negro con brillo gris
  const MOUTH = {
    // 1 · cerrada: ω ancha, dos colmillos blancos y barbilla
    closed: { half: [[-6, 3, 1, 1.6, "p"], [-5, 4.65, 4.2, 1.15, "p"], [-3.8, 5.8, 1.5, 1.1, "w"], [-3.4, 6.9, 0.5, 0.6, "w"]],
      full: [[-0.75, 3.5, 1.5, 1.2, "p"], [-2.25, 7.85, 3.2, 1.05, "p"], [0.95, 7.85, 1.3, 1.05, "q"]] },
    // 2 · hablando: se entreabre (colmillos pequeños + sonrisa inferior)
    talk: { half: [[-5.4, 3.15, 0.85, 1.2, "p"], [-4.33, 4.4, 3.5, 1.05, "p"], [-3.5, 5.45, 0.85, 0.7, "w"]],
      full: [[-0.67, 3.35, 1.33, 1.1, "p"], [-2.83, 6.5, 0.8, 0.7, "p"], [2.03, 6.5, 0.8, 0.7, "l"], [-2, 7.2, 4, 0.9, "p"]] },
    // 3 · abierta / grito: óvalo abierto con dos dientes
    open: { half: [[-4.85, 3, 0.85, 1.1, "p"], [-3.85, 4.2, 3.05, 1, "p"], [-3.85, 4.2, 0.85, 4.3, "p"], [-2.6, 5.1, 0.75, 1.2, "w"], [-2.85, 8.3, 0.8, 1.1, "p"]],
      full: [[-0.55, 3.15, 1.1, 0.9, "p"], [-1.92, 9.4, 3.84, 0.8, "p"]] },
    // 4 · risa / cute: > ω <
    cute: { half: [[-7.1, 0.7, 1, 0.8, "p"], [-6.1, 1.6, 1, 0.8, "p"], [-5.1, 2.4, 1, 0.8, "p"], [-6.1, 3.3, 1, 0.8, "p"], [-7.1, 4.1, 1, 0.8, "p"], [-3.1, 4.2, 0.85, 1.8, "p"], [-2.3, 6.1, 1.8, 1, "p"]],
      full: [[-0.4, 5, 0.9, 1, "p"]] }
  };
  const mouthRects = (st) => { const m = MOUTH[st]; return NOSE.concat(m.half, mirR(m.half), m.full); };
  // Bigotes (fijos, 3 por lado): morado fuera → rosa junto a la cara. Fiel a la referencia.
  const hexMix = (a, b, t) => { const f = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const A = f(a), B = f(b); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
  const WHISK_L = [[-15.25, 0.4, 2, 0.95, "v"], [-13.25, 1.35, 2, 0.95, "m"], [-11.25, 2.3, 2, 0.95, "p"],
    [-15.25, 7.95, 2, 0.95, "v"], [-13.25, 7.05, 2, 0.95, "m"], [-11.25, 6.15, 2, 0.95, "p"]];
  const WHISK_MID = { x: -16.3, w: 7.1, y: 4.2, h: 1 };
  const rectsToD = (list) => { const o = {}; for (const [x, y, w, h, c] of list) (o[c] = o[c] || []).push(`M${x} ${y}h${w}v${h}h${-w}z`); for (const k in o) o[k] = o[k].join(""); return o; };
  const pathsFor = (parent, colors) => { const o = {}; for (const k of colors) o[k] = el("path", { fill: PIX[k], d: "", "shape-rendering": "crispEdges" }, parent); return o; };

  function buildMouth(parent, at) {
    readTheme();
    const g = el("g", { display: "none", opacity: 0 }, parent);
    // halo rosa que late mientras se habla (detrás de todo)
    const halo = el("ellipse", { cx: 0, cy: 5.2, rx: 13, ry: 8.5, fill: "url(#fxMouthGlow)", opacity: 0, display: "none" }, g);
    // resplandor neón (copia ensanchada de los píxeles rosa/morado)
    const glowW = el("path", { fill: "none", stroke: C.purple, "stroke-width": 0.3, "stroke-linejoin": "round", opacity: 0.35, d: "" }, g);
    const glowF = el("path", { fill: "none", stroke: C.pink, "stroke-width": 0.25, "stroke-linejoin": "round", opacity: 0.3, d: "" }, g);
    // bigotes: estáticos, degradado suave (morado → rosa) como en la referencia
    const wd = [];
    const whisk = (x, y, w, h, fill) => { el("rect", { x: x, y: y, width: w, height: h, fill, "shape-rendering": "crispEdges" }, g); wd.push(`M${x} ${y}h${w}v${h}h${-w}z`); };
    for (const [x, y, w, h, c] of WHISK_L) { whisk(x, y, w, h, PIX[c]); whisk(-x - w, y, w, h, PIX[c]); }
    { const n = 14, sw = WHISK_MID.w / n;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1), col = t < 0.7 ? hexMix(PIX.v, PIX.q, t / 0.7) : hexMix(PIX.q, PIX.p, (t - 0.7) / 0.3), x = WHISK_MID.x + i * sw;
        whisk(x, WHISK_MID.y, sw + 0.02, WHISK_MID.h, col); whisk(-x - sw - 0.02, WHISK_MID.y, sw + 0.02, WHISK_MID.h, col);
      } }
    glowW.setAttribute("d", wd.join(""));
    const noseD = rectsToD(NOSE);
    el("path", { d: noseD.k, fill: "none", stroke: EDGE, "stroke-width": 0.18, "stroke-linejoin": "round", opacity: 0.85 }, g);   // contorno de la nariz
    const fp = pathsFor(g, ["d", "k", "g", "v", "m", "q", "l", "p", "w"]);   // nariz + boca (orden = capas)
    const FRAMES = {};
    for (const st of Object.keys(MOUTH)) {
      const d = rectsToD(mouthRects(st));
      FRAMES[st] = { d, glow: (d.p || "") + (d.l || "") + (d.q || "") };
    }
    const M = { g, vis: 0, open: 0, lines: 0, curl: 0, size: 0.5, target: micTargets(0, 1), shownOn: false, state: "", level: -1, laughUntil: 0 };
    M.hide = () => {
      if (M.shownOn) { g.setAttribute("display", "none"); M.shownOn = false; }
      for (const q of SP) { q.busy = false; q.on = false; q.el.setAttribute("display", "none"); }
      M.glow = 0; M.haloOn = false; halo.setAttribute("display", "none");
    };
    // Destello rosa al hablar: halo pulsante + chispas pixel (pool fijo de 6) que centellean alrededor de la boca y los bigotes.
    const SP = [];
    for (let i = 0; i < 6; i++) SP.push({ el: el("path", { d: "M0 -1 L.22 -.22 L1 0 L.22 .22 L0 1 L-.22 .22 L-1 0 L-.22 -.22Z", fill: C.white, display: "none", opacity: 0 }, g), busy: false, on: false, t0: 0, life: 600, x: 0, y: 0, size: 1, spin: 1 });
    M.glow = 0; M.haloOn = false; M.nextSpark = 0; M.sparks = 0;
    const SPARK_COL = [T.spark, T.mouthL, C.white, C.pink];
    M.sparkle = (now, dt, speaking, energy, rnd) => {
      M.glow = damp(M.glow, speaking ? 1 : 0, speaking ? 16 : 3, dt);
      const gl = M.glow;
      if (gl > 0.01) {
        const pul = 0.5 + 0.5 * Math.sin(now / 95);
        halo.setAttribute("opacity", (gl * (0.5 + 0.3 * energy + 0.15 * pul)).toFixed(3));
        halo.setAttribute("transform", `translate(0 5.2) scale(${f2(0.92 + 0.2 * energy + 0.06 * pul)}) translate(0 -5.2)`);
        glowF.setAttribute("opacity", (0.3 + 0.5 * gl * (0.7 + 0.3 * pul)).toFixed(3)); glowF.setAttribute("stroke-width", f2(0.25 + 0.3 * gl * energy));
        glowW.setAttribute("opacity", (0.35 + 0.35 * gl).toFixed(3));
        if (!M.haloOn) { halo.removeAttribute("display"); M.haloOn = true; }
      } else if (M.haloOn) { M.haloOn = false; halo.setAttribute("display", "none"); glowF.setAttribute("opacity", 0.3); glowF.setAttribute("stroke-width", 0.25); glowW.setAttribute("opacity", 0.35); }
      if (speaking && now >= M.nextSpark) {
        M.nextSpark = now + 140 - 70 * energy + rnd() * 120;
        const q = SP.find((x) => !x.busy);
        if (q) {
          const side = rnd() < 0.5 ? -1 : 1;
          q.busy = true; q.t0 = now; q.life = 480 + rnd() * 380; q.size = 0.85 + rnd() * 1.15; q.spin = rnd() < 0.5 ? 1 : -1;
          q.x = side * (1.2 + rnd() * 10.5); q.y = 0.3 + rnd() * 9.5; M.sparks++;
          q.el.setAttribute("fill", SPARK_COL[Math.floor(rnd() * SPARK_COL.length)]);
        }
      }
      for (const q of SP) {
        if (!q.busy) continue;
        const u = (now - q.t0) / q.life;
        if (u >= 1) { q.busy = false; if (q.on) { q.el.setAttribute("display", "none"); q.on = false; } continue; }
        const s = Math.sin(u * Math.PI);
        q.el.setAttribute("transform", `translate(${f2(q.x)} ${f2(q.y - 1.2 * u)}) rotate(${(u * 90 * q.spin).toFixed(0)}) scale(${f2(q.size * s)})`);
        q.el.setAttribute("opacity", s.toFixed(3));
        if (!q.on) { q.el.removeAttribute("display"); q.on = true; }
      }
    };
    M.pick = (now) => {                                                      // histéresis: no parpadea entre estados
      if (now < M.laughUntil) return "cute";
      const o = M.open, s = M.state;
      if (s === "open") return o < 0.5 ? (o < 0.04 ? "closed" : "talk") : "open";
      if (o >= 0.6) return "open";
      if (s === "talk") return o < 0.02 ? "closed" : "talk";
      return o > 0.05 ? "talk" : "closed";
    };
    M.draw = (now) => {
      g.setAttribute("transform", `translate(${f2(at.x)} ${f2(at.y)}) scale(${PX})`);   // tamaño fijo: el arte es el de la referencia
      g.setAttribute("opacity", clamp(M.vis, 0, 1).toFixed(3));
      const st = M.pick(now);
      if (st !== M.state) {
        M.state = st; const F0 = FRAMES[st];
        for (const k in fp) fp[k].setAttribute("d", F0.d[k] || "");
        glowF.setAttribute("d", F0.glow);
      }
      if (!M.shownOn) { g.removeAttribute("display"); M.shownOn = true; }
    };
    return M;
  }

  return { buildMouth };
});
