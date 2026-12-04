/*
 * FENRIXZ Y7 · fx/core.js — paleta, utilidades matemáticas y creación de nodos SVG
 * Módulo del motor de efectos (ver public/fx.js). Funciona en navegador (window.FenrixzFXParts.core) y en Node (require).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("../theme.js"));
  else { const P = (root.FenrixzFXParts = root.FenrixzFXParts || {}); P.core = factory(root.FenrixzTheme); }
})(typeof window !== "undefined" ? window : this, function (Theme) {
  "use strict";
  // Paleta viva: los módulos guardan estas MISMAS referencias (C, KIND, T) y leen los colores al construir la escena.
  // setTheme() las actualiza en el sitio; después el overlay reconstruye la escena para que los degradados y sprites los recojan.
  const T = Object.assign({}, Theme.DEFAULT);
  const C = {}, KIND = {};
  function setTheme(tokens) {
    Object.assign(T, Theme.sanitize(tokens));
    C.black = T.outline; C.purple = T.secondary; C.pink = T.primary; C.cyan = T.accent; C.white = T.highlight;
    KIND.cyan = C.cyan; KIND.pink = C.pink; KIND.purple = C.purple;
  }
  setTheme(Theme.DEFAULT);

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const easeOutBack = (x) => { x = clamp(x, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const f2 = (n) => n.toFixed(2);

  const NS = "http://www.w3.org/2000/svg";
  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function radial(parent, id, stops) {
    const g = el("radialGradient", { id }, parent);
    stops.forEach(([o, c, a]) => el("stop", { offset: o, "stop-color": c, "stop-opacity": a }, g));
  }

  return { C, KIND, T, setTheme, clamp, lerp, damp, easeOut, easeOutBack, f2, el, radial };
});
