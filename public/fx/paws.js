/*
 * FENRIXZ Y7 · fx/paws.js — gradientes, silueta y sprite reutilizable de la huella
 * Módulo del motor de efectos (ver public/fx.js). Funciona en navegador (window.FenrixzFXParts.paws) y en Node (require).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"));
  else { const P = (root.FenrixzFXParts = root.FenrixzFXParts || {}); P.paws = factory(P.core); }
})(typeof window !== "undefined" ? window : this, function (core) {
  "use strict";
  const { C, KIND, clamp, f2, el, radial } = core;

  /** Define gradientes y la silueta de la huella (≈100×100 u., centrada en 0,0). */
  function buildDefs(defs) {
    const g = el("g", {}, defs);
    for (const [k, c] of Object.entries(KIND)) radial(g, "fxHalo" + k[0].toUpperCase() + k.slice(1), [[0, c, 0.6], [0.55, c, 0.18], [1, c, 0]]);
    const pg = el("linearGradient", { id: "fxPawGrad", x1: 0, y1: 0, x2: 1, y2: 1 }, g);
    el("stop", { offset: 0, "stop-color": C.purple }, pg); el("stop", { offset: 1, "stop-color": C.pink }, pg);
    radial(g, "fxMouthGlow", [[0, C.pink, 0.55], [0.5, C.pink, 0.2], [1, C.purple, 0]]);
    radial(g, "fxPulse", [[0, C.purple, 0.6], [0.5, C.pink, 0.22], [1, C.cyan, 0]]);
    for (const [id, x1, x2] of [["fxWhiskL", -24, -86], ["fxWhiskR", 24, 86]]) {
      const w = el("linearGradient", { id, gradientUnits: "userSpaceOnUse", x1, y1: 0, x2, y2: 0 }, g);
      el("stop", { offset: 0, "stop-color": C.cyan, "stop-opacity": 1 }, w);
      el("stop", { offset: 0.6, "stop-color": C.cyan, "stop-opacity": 0.65 }, w);
      el("stop", { offset: 1, "stop-color": C.purple, "stop-opacity": 0 }, w);
    }
    // huella: almohadilla central + 4 dedos (sin stroke/fill propios: los hereda cada <use>)
    const paw = el("g", { id: "fxPaw" }, g);
    el("path", { d: "M0 1.5 C-16 1.5 -36 17.5 -36 33.5 C-36 45.5 -26 49.5 -14 45.5 C-8 43.5 -4 42.5 0 42.5 C4 42.5 8 43.5 14 45.5 C26 49.5 36 45.5 36 33.5 C36 17.5 16 1.5 0 1.5Z" }, paw);
    [[-40, -5, 11, 15, -25], [-15, -33, 12, 17, -8], [15, -33, 12, 17, 8], [40, -5, 11, 15, 25]]
      .forEach(([x, y, rx, ry, r]) => el("ellipse", { cx: x, cy: y, rx, ry, transform: `rotate(${r} ${x} ${y})` }, paw));
  }

  /** Sprite de huella reutilizable: sombra · glow · destello · núcleo. */
  function mkPaw(parent) {
    const g = el("g", { display: "none", opacity: 0 }, parent);
    const shadow = el("use", { href: "#fxPaw", fill: "none", stroke: C.black, "stroke-width": 18, "stroke-linejoin": "round", opacity: 0.35 }, g);
    const halo = el("circle", { r: 68, fill: "url(#fxHaloCyan)", opacity: 0 }, g);
    const glow = el("use", { href: "#fxPaw", fill: "none", stroke: C.cyan, "stroke-width": 10, "stroke-linejoin": "round", opacity: 0.55 }, g);
    const core = el("use", { href: "#fxPaw", fill: C.white, "fill-opacity": 0.95 }, g);
    const S = { g, on: false, kind: "cyan", fill: C.white };
    S.style = (kind, fill, fillOpacity) => {
      if (S.kind !== kind) { S.kind = kind; halo.setAttribute("fill", "url(#fxHalo" + kind[0].toUpperCase() + kind.slice(1) + ")"); glow.setAttribute("stroke", KIND[kind]); }
      if (S.fill !== fill) { S.fill = fill; core.setAttribute("fill", fill); }
      if (fillOpacity != null) core.setAttribute("fill-opacity", fillOpacity);
    };
    S.draw = (x, y, size, rot, opacity, flash) => {
      g.setAttribute("transform", `translate(${f2(x)} ${f2(y)}) rotate(${rot.toFixed(1)}) scale(${(size / 100).toFixed(4)})`);
      g.setAttribute("opacity", opacity.toFixed(3));
      halo.setAttribute("opacity", clamp(flash, 0, 1).toFixed(3));
      if (!S.on) { g.removeAttribute("display"); S.on = true; }
    };
    S.hide = () => { if (S.on) { g.setAttribute("display", "none"); S.on = false; } };
    return S;
  }

  return { buildDefs, mkPaw };
});
