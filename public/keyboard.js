/*
 * KEYCAT Y7 · keyboard.js
 * Dibuja el teclado a partir de una distribución (keymap.js). Cada tecla tiene su propia
 * posición/tamaño y se ilumina por IDENTIDAD FÍSICA (id = KeyboardEvent.code normalizado).
 * La luz de las teclas pulsadas se dibuja en una capa superior para que quede por encima
 * de cualquier efecto que se dibuje bajo ella.
 */
(function (root) {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const FONT = '"Rajdhani","Segoe UI","Inter",system-ui,sans-serif';
  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const mix = (a, b, t) => a + (b - a) * t;

  /**
   * @param {SVGElement} defs      <defs> del SVG principal
   * @param {SVGGElement} layer    capa donde van carcasa y teclas
   * @param {SVGGElement} topLayer capa superior (luz de teclas pulsadas)
   */
  function createKeyboard(defs, layer, topLayer, layout, comp, opts) {
    opts = opts || {};
    // Colores del tema (ver theme.js). Los tonos oscuros estructurales (carcasa, teclas) se tiñen con darkShift/darkSat: con los valores por defecto no cambian.
    const Th = root.FenrixzTheme, TH = opts.theme || Th.DEFAULT;
    const dk = (hex) => Th.hueShift(hex, TH.darkShift, TH.darkSat);
    const KB = { layout, comp, keys: new Map(), held: new Set() };
    const { U, caseX, caseY, caseW, caseH, keysX, keysY, pad, bezel } = comp;
    const gap = Math.max(2, U * 0.075);
    const radius = Math.max(4, U * 0.17);

    // ── degradados ──
    const grads = el("g", {}, defs);
    const rgb = el("linearGradient", { id: "kbRgb", gradientUnits: "userSpaceOnUse", x1: caseX, y1: 0, x2: caseX + caseW * 0.7, y2: 0, spreadMethod: "repeat" }, grads);
    [["0", TH.rgb1], ["0.35", TH.rgb2], ["0.62", TH.rgb3], ["0.82", TH.rgb4], ["1", TH.rgb1]]
      .forEach(([o, c]) => el("stop", { offset: o, "stop-color": c }, rgb));
    KB.rgb = rgb;
    const cap = el("linearGradient", { id: "kbCap", x1: 0, y1: 0, x2: 0, y2: 1 }, grads);
    el("stop", { offset: 0, "stop-color": dk("#2a2437") }, cap); el("stop", { offset: 1, "stop-color": dk("#171320") }, cap);
    const capMod = el("linearGradient", { id: "kbCapMod", x1: 0, y1: 0, x2: 0, y2: 1 }, grads);
    el("stop", { offset: 0, "stop-color": dk("#201a2d") }, capMod); el("stop", { offset: 1, "stop-color": dk("#120e1a") }, capMod);
    const capAcc = el("linearGradient", { id: "kbCapAcc", x1: 0, y1: 0, x2: 0, y2: 1 }, grads);
    el("stop", { offset: 0, "stop-color": dk("#5a1f78") }, capAcc); el("stop", { offset: 1, "stop-color": dk("#2e1040") }, capAcc);
    const caseG = el("linearGradient", { id: "kbCase", x1: 0, y1: 0, x2: 0, y2: 1 }, grads);
    el("stop", { offset: 0, "stop-color": dk("#1c1726") }, caseG); el("stop", { offset: 1, "stop-color": dk("#0a0810") }, caseG);
    const lit = el("linearGradient", { id: "kbLit", x1: 0, y1: 0, x2: 1, y2: 1 }, grads);
    el("stop", { offset: 0, "stop-color": TH.litA }, lit); el("stop", { offset: 1, "stop-color": TH.litB }, lit);

    // ── halo RGB bajo el teclado (capas translúcidas: sin filtros costosos) ──
    KB.halo = el("g", { opacity: 1 }, layer);
    [[22, 0.07], [15, 0.09], [9, 0.12], [4, 0.16]].forEach(([e, o]) =>
      el("rect", { x: caseX - e, y: caseY - e + 8, width: caseW + e * 2, height: caseH + e * 2, rx: 24 + e, fill: "url(#kbRgb)", opacity: o }, KB.halo));

    // ── carcasa ──
    const slab = 11;
    el("rect", { x: caseX, y: caseY + slab, width: caseW, height: caseH, rx: 20, fill: dk("#07050b") }, layer);                 // grosor frontal
    KB.strip = el("rect", { x: caseX + 18, y: caseY + caseH + slab - 5, width: caseW - 36, height: 3, rx: 1.5, fill: "url(#kbRgb)" }, layer);
    el("rect", { x: caseX, y: caseY, width: caseW, height: caseH, rx: 20, fill: "url(#kbCase)", stroke: dk("#3b2d58"), "stroke-width": 1.6 }, layer);
    el("rect", { x: caseX + 3, y: caseY + 3, width: caseW - 6, height: 4, rx: 2, fill: "#fff", opacity: 0.07 }, layer);       // brillo del canto superior
    // reborde trasero (marca del teclado)
    el("rect", { x: caseX + 12, y: caseY + 10, width: caseW - 24, height: bezel - 16, rx: 12, fill: dk("#0e0b15"), stroke: dk("#251c38"), "stroke-width": 1.2 }, layer);
    KB.bezelLine = el("rect", { x: caseX + 22, y: caseY + bezel - 12, width: caseW - 44, height: 2.5, rx: 1.2, fill: "url(#kbRgb)", opacity: 0.9 }, layer);
    const sideLabel = (txt, x, anchor) => {
      const t = el("text", { x, y: caseY + 36, "text-anchor": anchor, "font-family": FONT, "font-weight": 700, "font-size": 15, "letter-spacing": 3, fill: "url(#kbRgb)", opacity: 0.85 }, layer);
      t.textContent = txt;
    };
    sideLabel((opts.brand || "FENRIXZ").toUpperCase(), caseX + 28, "start"); sideLabel("Y7", caseX + caseW - 28, "end");
    // placa de teclas
    el("rect", { x: keysX - 6, y: keysY - 6, width: layout.width * U + 12, height: layout.height * U + 12, rx: 12, fill: dk("#0a0710"), stroke: dk("#1b1428"), "stroke-width": 1 }, layer);

    // ── teclas ──
    const keysG = el("g", { "font-family": FONT, "font-weight": 700, "text-anchor": "middle" }, layer);
    for (const k of layout.keys) {
      const x = keysX + k.x * U, y = keysY + k.y * U, w = k.w * U, h = k.h * U;
      const g = el("g", { "data-key": k.id }, keysG);
      const inner = el("g", {}, g);
      const fill = k.id === "Escape" || k.id === "Enter" || k.id === "NumpadEnter" ? "url(#kbCapAcc)" : k.mod || k.w > 1.2 || /Arrow/.test(k.id) ? "url(#kbCapMod)" : "url(#kbCap)";
      let capEl, sideEl, shineEl;
      if (k.poly) {                                  // Enter ISO en forma de L
        const pts = (dx, dy) => k.poly.map(([px, py]) => `${x + px * U + dx},${y + py * U + dy}`).join(" ");
        sideEl = el("polygon", { points: pts(0, 3), fill: dk("#06040a"), stroke: dk("#06040a"), "stroke-width": gap * 2 + 2, "stroke-linejoin": "round" }, inner);
        capEl = el("polygon", { points: pts(0, 0), fill, stroke: "url(#kbRgb)", "stroke-width": 1.4, "stroke-linejoin": "round" }, inner);
        // inset para separar la L del resto
        capEl.setAttribute("transform", "");
      } else {
        sideEl = el("rect", { x: x + gap / 2, y: y + gap / 2 + 3, width: w - gap, height: h - gap, rx: radius, fill: dk("#06040a") }, inner);
        capEl = el("rect", { x: x + gap / 2, y: y + gap / 2, width: w - gap, height: h - gap - 1, rx: radius, fill, stroke: "url(#kbRgb)", "stroke-width": 1.3 }, inner);
        shineEl = el("rect", { x: x + gap / 2 + 3, y: y + gap / 2 + 2, width: w - gap - 6, height: 2.5, rx: 1.2, fill: "#fff", opacity: 0.08 }, inner);
      }
      const litEl = k.poly
        ? el("polygon", { points: k.poly.map(([px, py]) => `${x + px * U},${y + py * U}`).join(" "), fill: "url(#kbLit)", opacity: 0, "stroke-linejoin": "round" }, inner)
        : el("rect", { x: x + gap / 2, y: y + gap / 2, width: w - gap, height: h - gap - 1, rx: radius, fill: "url(#kbLit)", opacity: 0 }, inner);
      // leyenda
      const label = k.label;
      let text = null;
      if (label) {
        const small = label.length > 1 && !/^[▲▼◄►]$/.test(label);
        const fs = small ? Math.max(8, U * (label.length > 3 ? 0.27 : 0.31)) : U * 0.43;
        const cx = k.poly ? x + (k.w * U) / 2 + 0.1 * U : x + w / 2, cy = k.poly ? y + U * 0.6 : y + h / 2;
        text = el("text", { x: cx, y: cy + fs * 0.35 - 1, "font-size": fs, fill: TH.keyText, opacity: 0.88 }, inner);
        text.textContent = label;
      }
      // capa superior: luz exacta de la tecla pulsada
      const topG = el("g", { opacity: 0, "pointer-events": "none" }, topLayer);
      if (k.poly) {
        const p = k.poly.map(([px, py]) => `${x + px * U},${y + py * U}`).join(" ");
        el("polygon", { points: p, fill: "none", stroke: TH.litGlow, "stroke-width": 7, opacity: 0.28, "stroke-linejoin": "round" }, topG);
        el("polygon", { points: p, fill: TH.litA, "fill-opacity": 0.22, stroke: TH.litEdge, "stroke-width": 2, "stroke-linejoin": "round" }, topG);
      } else {
        el("rect", { x: x - 1, y: y - 1, width: w + 2, height: h + 2, rx: radius + 2, fill: "none", stroke: TH.litGlow, "stroke-width": 7, opacity: 0.28 }, topG);
        el("rect", { x: x + gap / 2, y: y + gap / 2, width: w - gap, height: h - gap, rx: radius, fill: TH.litA, "fill-opacity": 0.22, stroke: TH.litEdge, "stroke-width": 2 }, topG);
      }
      KB.keys.set(k.id, { k, g, inner, litEl, text, topG, v: 0, d: 0, down: false, x, y, w, h });
    }
    KB.dbg = el("rect", { fill: "none", stroke: "#19e3d0", "stroke-width": 2, "stroke-dasharray": "4 3", opacity: 0, rx: 4 }, topLayer);

    // ── API ──
    KB.center = (id) => { const s = KB.keys.get(id); return s ? { x: s.x + s.w / 2, y: s.y + s.h / 2, top: s.y, w: s.w, h: s.h } : null; };
    KB.press = (id) => { const s = KB.keys.get(id); if (!s) return false; s.down = true; s.v = 1; KB.held.add(id); return true; };
    KB.release = (id) => { const s = KB.keys.get(id); if (!s) return false; s.down = false; KB.held.delete(id); return true; };
    KB.releaseAll = () => { for (const [, s] of KB.keys) s.down = false; KB.held.clear(); };
    KB.setLegend = (id, text) => { const s = KB.keys.get(id); if (s && s.text && text) s.text.textContent = text; };
    KB.setLegendsVisible = (v) => { for (const [, s] of KB.keys) if (s.text) s.text.setAttribute("display", v ? "inline" : "none"); };
    KB.debugBox = (id) => {
      const s = id && KB.keys.get(id);
      if (!s) { KB.dbg.setAttribute("opacity", 0); return; }
      KB.dbg.setAttribute("x", s.x - 3); KB.dbg.setAttribute("y", s.y - 3);
      KB.dbg.setAttribute("width", s.w + 6); KB.dbg.setAttribute("height", s.h + 6); KB.dbg.setAttribute("opacity", 1);
    };

    let phase = 0;
    KB.tick = function (dt, t, effects, speed) {
      // onda RGB: un solo gradiente en movimiento
      if (effects) {
        phase = (phase + dt * 70 * speed) % (caseW * 0.7);
        KB.rgb.setAttribute("gradientTransform", `translate(${phase.toFixed(1)} 0)`);
      }
      KB.halo.setAttribute("opacity", effects ? 0.8 + 0.2 * Math.sin(t / 900) : 0.3);
      for (const [, s] of KB.keys) {
        const target = s.down ? 1 : 0;
        // entrada instantánea, salida suave (se nota hasta en pulsaciones muy cortas)
        s.v = s.down ? 1 : s.v * Math.exp(-dt * 9);
        s.d += (target - s.d) * (1 - Math.exp(-dt * 40));
        if (s.v < 0.004 && s.d < 0.004) { if (s.shown) { s.shown = false; s.topG.setAttribute("opacity", 0); s.litEl.setAttribute("opacity", 0); s.inner.setAttribute("transform", ""); if (s.text) s.text.setAttribute("fill", TH.keyText); } continue; }
        s.shown = true;
        s.topG.setAttribute("opacity", Math.min(1, s.v).toFixed(3));
        s.litEl.setAttribute("opacity", (s.v * 0.85).toFixed(3));
        s.inner.setAttribute("transform", `translate(0 ${(s.d * 2.6).toFixed(2)})`);
        if (s.text) s.text.setAttribute("fill", s.v > 0.3 ? TH.highlight : TH.keyText);
      }
    };
    return KB;
  }
  root.FenrixzKeyboard = { createKeyboard };
})(window);
