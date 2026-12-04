/*
 * FENRIXZ Y7 · theme.js — paleta editable y temas
 * Un tema es una tabla PLANA de «fichas» (tokens): colores #RRGGBB y dos números para teñir la carcasa del teclado.
 * El tema «fenrixz» reproduce exactamente los colores que antes estaban fijos en el código.
 * Los demás se generan con derive() a partir de 5 colores principales y quedan congelados como tablas completas.
 * Funciona en navegador (window.FenrixzTheme) y en Node (require): el servidor lo usa para validar, el overlay y el panel para pintar.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FenrixzTheme = factory();
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";
  const HEX = /^#[0-9a-f]{6}$/i;
  const parse = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const toHex = (a) => "#" + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();
  const mix = (a, b, t) => { const A = parse(a), B = parse(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };

  /** Gira el tono (grados) y escala la saturación de un color. Con (0, 1) devuelve el mismo color sin tocarlo. */
  function hueShift(hex, deg, sat) {
    deg = deg || 0; sat = sat == null ? 1 : sat;
    if (deg === 0 && sat === 1) return hex;
    const [r, g, b] = parse(hex).map((v) => v / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    let h = 0, s = 0;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    h = (((h + deg / 360) % 1) + 1) % 1; s = Math.max(0, Math.min(1, s * sat));
    if (s === 0) return toHex([l * 255, l * 255, l * 255]);
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const ch = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return toHex([ch(h + 1 / 3), ch(h), ch(h - 1 / 3)].map((v) => v * 255));
  }

  // Fichas: grupo «main» = los 5 colores que se editan primero; el resto se recalcula a partir de ellos (y se puede retocar uno a uno).
  const TOKENS = [
    { key: "primary", label: "Principal (rosa)", group: "main" },
    { key: "secondary", label: "Secundario (morado)", group: "main" },
    { key: "accent", label: "Acento (cian)", group: "main" },
    { key: "outline", label: "Contorno y sombras", group: "main" },
    { key: "highlight", label: "Brillos (blanco)", group: "main" },
    { key: "rgb1", label: "Banda RGB · color 1", group: "kb" },
    { key: "rgb2", label: "Banda RGB · color 2", group: "kb" },
    { key: "rgb3", label: "Banda RGB · color 3", group: "kb" },
    { key: "rgb4", label: "Banda RGB · color 4", group: "kb" },
    { key: "litA", label: "Tecla pulsada · degradado (inicio)", group: "kb" },
    { key: "litB", label: "Tecla pulsada · degradado (final)", group: "kb" },
    { key: "litGlow", label: "Tecla pulsada · halo", group: "kb" },
    { key: "litEdge", label: "Tecla pulsada · borde", group: "kb" },
    { key: "keyText", label: "Letras de las teclas", group: "kb" },
    { key: "mouthEdge", label: "Boca · contorno de la nariz", group: "mouth" },
    { key: "mouthP", label: "Boca · rosa", group: "mouth" },
    { key: "mouthV", label: "Boca · violeta", group: "mouth" },
    { key: "mouthM", label: "Boca · magenta", group: "mouth" },
    { key: "mouthQ", label: "Boca · rosa intenso", group: "mouth" },
    { key: "mouthL", label: "Boca · rosa claro", group: "mouth" },
    { key: "mouthW", label: "Boca · blanco rosado", group: "mouth" },
    { key: "mouthD", label: "Boca · interior oscuro", group: "mouth" },
    { key: "spark", label: "Destellos de la boca", group: "mouth" },
    { key: "earA", label: "Orejas · barra (color 1)", group: "mouth" },
    { key: "earB", label: "Orejas · barra (color 2)", group: "mouth" }
  ];
  const NUMS = { darkShift: { min: -180, max: 180, def: 0 }, darkSat: { min: 0, max: 1.5, def: 1 } };

  // Tema por defecto = los valores que había en el código (no cambiar sin avisar: es el aspecto original).
  const DEFAULT = {
    primary: "#FF2A93", secondary: "#9D23D5", accent: "#00E5FF", outline: "#1E1F22", highlight: "#FFFFFF",
    rgb1: "#7A2BFF", rgb2: "#D02BFF", rgb3: "#FF2BD6", rgb4: "#19E3D0",
    litA: "#FF5CF0", litB: "#9B30FF", litGlow: "#FF6DF2", litEdge: "#FFD6FB", keyText: "#E9DCFF",
    mouthEdge: "#B58CFF", mouthP: "#F944A8", mouthV: "#A240E5", mouthM: "#BE33C0", mouthQ: "#E23CC0", mouthL: "#FF6EC7", mouthW: "#FFF4FC", mouthD: "#1A0B2E",
    spark: "#FFB3E3", earA: "#FF3FA4", earB: "#A83CE8",
    darkShift: 0, darkSat: 1
  };

  /** Calcula una tabla completa a partir de los 5 colores principales (+ giro y saturación de la carcasa). */
  function derive(base, opts) {
    opts = opts || {};
    const P = base.primary, S = base.secondary, A = base.accent, O = base.outline, H = base.highlight;
    return {
      primary: P, secondary: S, accent: A, outline: O, highlight: H,
      rgb1: S, rgb2: mix(S, P, 0.5), rgb3: P, rgb4: A,
      litA: mix(P, H, 0.35), litB: S, litGlow: mix(P, H, 0.4), litEdge: mix(P, H, 0.8), keyText: mix(H, S, 0.14),
      mouthEdge: mix(S, H, 0.45), mouthP: mix(P, H, 0.1), mouthV: mix(S, H, 0.1), mouthM: mix(S, P, 0.55), mouthQ: mix(S, P, 0.78),
      mouthL: mix(P, H, 0.35), mouthW: mix(P, H, 0.92), mouthD: mix(S, "#000000", 0.85),
      spark: mix(P, H, 0.65), earA: mix(P, H, 0.08), earB: mix(S, H, 0.12),
      darkShift: opts.darkShift == null ? 0 : opts.darkShift, darkSat: opts.darkSat == null ? 1 : opts.darkSat
    };
  }

  const mk = (id, name, base, opts) => ({ id, name, tokens: derive(base, opts) });
  const THEMES = [
    { id: "fenrixz", name: "Fenrixz (magenta y morado)", tokens: DEFAULT },
    mk("oceano", "Océano", { primary: "#2BA8FF", secondary: "#5B4BFF", accent: "#2DFFD0", outline: "#0F1F2E", highlight: "#FFFFFF" }, { darkShift: -55 }),
    mk("bosque", "Bosque", { primary: "#4CFF8A", secondary: "#1FA85B", accent: "#E6FF4D", outline: "#14231A", highlight: "#FFFFFF" }, { darkShift: -125 }),
    mk("atardecer", "Atardecer", { primary: "#FF7A2B", secondary: "#D6213C", accent: "#FFD23F", outline: "#241418", highlight: "#FFFFFF" }, { darkShift: 115 }),
    mk("monocromo", "Monocromo", { primary: "#E6E6EA", secondary: "#8C8C96", accent: "#FFFFFF", outline: "#1E1F22", highlight: "#FFFFFF" }, { darkSat: 0 })
  ];
  const THEME_IDS = THEMES.map((t) => t.id);

  /** Valida una tabla (cualquier entrada): sólo fichas conocidas; lo inválido o ausente cae al valor por defecto. Siempre devuelve una tabla completa y en el mismo orden. */
  function sanitize(input, fallback) {
    const base = fallback || DEFAULT, src = input && typeof input === "object" && !Array.isArray(input) ? input : {}, out = {};
    for (const { key } of TOKENS) out[key] = typeof src[key] === "string" && HEX.test(src[key]) ? src[key].toUpperCase() : base[key];
    for (const key of Object.keys(NUMS)) {
      const n = typeof src[key] === "number" && Number.isFinite(src[key]) ? src[key] : base[key];
      out[key] = Math.min(NUMS[key].max, Math.max(NUMS[key].min, n));
    }
    return out;
  }
  /** Tema activo: uno de los predefinidos o «custom» (la tabla guardada por el usuario). */
  function resolve(id, custom) {
    const t = THEMES.find((x) => x.id === id);
    return t ? sanitize(t.tokens) : sanitize(custom);
  }
  const isThemeId = (id) => id === "custom" || THEME_IDS.includes(id);

  return { TOKENS, NUMS, DEFAULT, THEMES, THEME_IDS, derive, sanitize, resolve, isThemeId, mix, hueShift, parse, toHex, HEX };
});
