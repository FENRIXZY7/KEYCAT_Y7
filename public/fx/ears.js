/*
 * FENRIXZ Y7 · fx/ears.js — sprite de las orejas y diadema (imágenes) y barras reactivas
 * Módulo del motor de efectos (ver public/fx.js). Funciona en navegador (window.FenrixzFXParts.ears) y en Node (require).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"));
  else { const P = (root.FenrixzFXParts = root.FenrixzFXParts || {}); P.ears = factory(P.core); }
})(typeof window !== "undefined" ? window : this, function (core) {
  "use strict";
  const { C, T, clamp, f2, el } = core;

  const EAR = { gap: 9, w: 14, h: 14, barY: 15, barW: 14, band: { min: 3000, max: 8000 }, dur: 640, amp: 16, idle: 0.55 };   // idle: opacidad de las orejas sin voz (con voz suben a 1 junto con la boca)

  /** Orejas + diadema (sprites recortados de la imagen de referencia, assets/ear-l|band|ear-r.png) + 2 barras cortas (reactivas) + destello de la sacudida. */
  const EAR_SPR = { s: 0.46, cx: 230,                                   // escala (px de escena por px del recorte) y centro horizontal del conjunto
    l: { f: "assets/ear-l.png", x: 9, y: 10, w: 169, h: 142, pivot: [82, 152], tip: [38, 10] },
    b: { f: "assets/band.png", x: 178, y: 69, w: 108, h: 46 },
    r: { f: "assets/ear-r.png", x: 286, y: 10, w: 169, h: 143, pivot: [381, 152], tip: [425, 10] },
    bar: { y: 168, h: 13, w: 91, xl: 15, xr: 358 } };
  function buildEars(parent, at) {
    const S = EAR_SPR, g = el("g", { transform: `translate(${f2(at.x)} ${f2(at.y)}) scale(${S.s}) translate(${-S.cx} 0)`, opacity: EAR.idle }, parent);
    const img = (d, into) => el("image", { href: d.f, x: d.x, y: d.y, width: d.w, height: d.h, preserveAspectRatio: "none" }, into);
    img(S.b, g);
    const mkEar = (d, px) => {
      const eg = el("g", {}, g); img(d, eg);
      const spark = el("path", { d: "M-9 -1.75h18v3.5h-18zM-1.75 -9h3.5v18h-3.5z", fill: C.white, opacity: 0, display: "none" }, eg);
      spark.setAttribute("transform", `translate(${d.tip[0]} ${d.tip[1]})`);
      return { eg, spark, px, pivot: d.pivot, on: false };
    };
    const L = mkEar(S.l, -1), R = mkEar(S.r, 1);
    // barras cortas bajo cada oreja: rosa → morado; la parte rosa crece con la voz
    const bg = (x0, c, o) => el("rect", { x: x0 - 2, y: S.bar.y - 2, width: S.bar.w + 4, height: S.bar.h + 4, fill: c, opacity: o }, g);
    bg(S.bar.xl, C.purple, 0.22); bg(S.bar.xr, C.purple, 0.22);
    const barP = el("path", { d: "", fill: T.earA }, g), barV = el("path", { d: "", fill: T.earB }, g);
    const E = { g, L, R, barLevel: -1, tw: null, nextAt: 0, count: 0, shown: true, op: EAR.idle };
    E.bars = (level) => {                                                    // level 0..4
      if (level === E.barLevel) return; E.barLevel = level;
      const pk = S.bar.w * (0.5 + 0.0625 * level), y = S.bar.y, h = S.bar.h;
      const bar = (x0) => [`M${x0} ${y}h${pk}v${h}h${-pk}z`, `M${x0 + pk} ${y}h${S.bar.w - pk}v${h}h${pk - S.bar.w}z`];
      const a = bar(S.bar.xl), b = bar(S.bar.xr);
      barP.setAttribute("d", a[0] + b[0]); barV.setAttribute("d", a[1] + b[1]);
    };
    E.bars(0);
    E.pose = (ear, deg, spark) => {
      ear.eg.setAttribute("transform", deg ? `rotate(${deg.toFixed(2)} ${ear.pivot[0]} ${ear.pivot[1]})` : "");
      if (spark > 0.02) { ear.spark.setAttribute("opacity", spark.toFixed(3)); if (!ear.on) { ear.spark.removeAttribute("display"); ear.on = true; } }
      else if (ear.on) { ear.spark.setAttribute("display", "none"); ear.on = false; }
    };
    E.fade = (v) => {                                                        // v = visibilidad de la boca 0..1 → orejas entre idle y 1
      const o = EAR.idle + (1 - EAR.idle) * clamp(v, 0, 1);
      if (Math.abs(o - E.op) > 0.004 || (v <= 0 && E.op !== EAR.idle)) { E.op = v <= 0 ? EAR.idle : o; g.setAttribute("opacity", E.op.toFixed(3)); }
    };
    E.show = (v) => { if (v !== E.shown) { E.shown = v; if (v) g.removeAttribute("display"); else g.setAttribute("display", "none"); } };
    return E;
  }

  return { EAR, buildEars };
});
