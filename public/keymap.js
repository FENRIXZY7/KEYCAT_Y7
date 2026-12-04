/*
 * KEYCAT Y7 · keymap.js
 * ---------------------------------------------------------------------------
 * Fuente ÚNICA de verdad para:
 *   1. Normalizar identificadores de tecla (KeyboardEvent.code, nombres de uiohook…).
 *   2. Definir las distribuciones físicas (ANSI 104, ISO 105, TKL, 60 %, 65 %)
 *      en "key units" (1u = ancho de una tecla normal).
 *   3. Calcular la composición (tamaño del lienzo) de cada distribución.
 *
 * Funciona en navegador (window.FenrixzKeys) y en Node (require).
 *
 * REGLA DE ORO: la posición visual depende de la IDENTIDAD FÍSICA de la tecla
 * (código tipo "KeyA", "ShiftRight", "Space"), jamás del carácter que escribe
 * ni de un índice consecutivo.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FenrixzKeys = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ───────────────────────── 1. Normalización ─────────────────────────
  const ALIAS = {
    OSLeft: "MetaLeft", OSRight: "MetaRight",   // Firefox antiguo
    Win: "MetaLeft", Command: "MetaLeft",
    Del: "Delete", Return: "Enter", Esc: "Escape",
    Apps: "ContextMenu", Menu: "ContextMenu",
    PrtSc: "PrintScreen", PrintScr: "PrintScreen", SysRq: "PrintScreen",
    Scroll: "ScrollLock", Break: "Pause",
    Left: "ArrowLeft", Right: "ArrowRight", Up: "ArrowUp", Down: "ArrowDown",
    PgUp: "PageUp", PgDn: "PageDown",
    Grave: "Backquote", Tilde: "Backquote",
    NonUSBackslash: "IntlBackslash"
  };

  const NAMED_KEYS = {
    " ": "Space", Enter: "Enter", Tab: "Tab", Escape: "Escape", Backspace: "Backspace",
    CapsLock: "CapsLock", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft",
    ArrowRight: "ArrowRight", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
    Insert: "Insert", Delete: "Delete", ContextMenu: "ContextMenu", PrintScreen: "PrintScreen",
    ScrollLock: "ScrollLock", Pause: "Pause", NumLock: "NumLock"
  };

  /**
   * Convierte lo que nos llegue en un identificador interno normalizado.
   * Prioriza SIEMPRE `code` (identidad física). Sólo si el navegador no lo
   * entrega ("Unidentified"/vacío) se intenta reconstruir desde `key`+`location`.
   * No usa keyCode (obsoleto).
   */
  function normalizeCode(code, key, location) {
    let c = typeof code === "string" ? code.trim() : "";
    if (ALIAS[c]) c = ALIAS[c];
    if (c && c !== "Unidentified") return c;
    const k = typeof key === "string" ? key : "";
    const right = location === 2;
    if (k === "Shift") return right ? "ShiftRight" : "ShiftLeft";
    if (k === "Control") return right ? "ControlRight" : "ControlLeft";
    if (k === "Alt") return right ? "AltRight" : "AltLeft";
    if (k === "AltGraph") return "AltRight";
    if (k === "Meta" || k === "OS") return right ? "MetaRight" : "MetaLeft";
    if (/^[a-z]$/i.test(k)) return "Key" + k.toUpperCase();
    if (/^[0-9]$/.test(k)) return (location === 3 ? "Numpad" : "Digit") + k;
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(k)) return k;
    return NAMED_KEYS[k] || null;
  }

  const MODIFIERS = new Set([
    "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight",
    "AltLeft", "AltRight", "MetaLeft", "MetaRight"
  ]);
  const isModifier = (id) => MODIFIERS.has(id);

  // ───────────────────────── 2. Leyendas ─────────────────────────
  // Leyenda por defecto (QWERTY físico). En el navegador se puede sustituir por
  // la leyenda real del sistema con navigator.keyboard.getLayoutMap().
  const LEGEND = {
    Escape: "Esc", Backspace: "Back", Tab: "Tab", CapsLock: "Caps", Enter: "Enter",
    ShiftLeft: "Shift", ShiftRight: "Shift", ControlLeft: "Ctrl", ControlRight: "Ctrl",
    AltLeft: "Alt", AltRight: "Alt", MetaLeft: "Win", MetaRight: "Win", ContextMenu: "Menu",
    Space: "", PrintScreen: "PrtSc", ScrollLock: "ScrLk", Pause: "Pause",
    Insert: "Ins", Delete: "Del", Home: "Home", End: "End", PageUp: "PgUp", PageDown: "PgDn",
    ArrowUp: "▲", ArrowDown: "▼", ArrowLeft: "◄", ArrowRight: "►",
    NumLock: "Num", NumpadDivide: "/", NumpadMultiply: "*", NumpadSubtract: "-", NumpadAdd: "+",
    NumpadEnter: "Ent", NumpadDecimal: ".",
    Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
    Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", IntlBackslash: "<"
  };
  function legendFor(id) {
    if (LEGEND[id] !== undefined) return LEGEND[id];
    let m;
    if ((m = /^Key([A-Z])$/.exec(id))) return m[1];
    if ((m = /^Digit([0-9])$/.exec(id))) return m[1];
    if ((m = /^Numpad([0-9])$/.exec(id))) return m[1];
    if (/^F\d{1,2}$/.test(id)) return id;
    return id;
  }

  // ───────────────────────── 3. Distribuciones ─────────────────────────
  const K = (id, x, y, w, h, extra) => Object.assign({ id, x, y, w: w || 1, h: h || 1 }, extra || {});

  /** Construye una fila: números = huecos (en u); string = tecla 1u; [id,w] = tecla de ancho w. */
  function row(y, x0, spec) {
    const out = []; let x = x0;
    for (const s of spec) {
      if (typeof s === "number") { x += s; continue; }
      const [id, w] = Array.isArray(s) ? s : [s, 1];
      out.push(K(id, x, y, w, 1));
      x += w;
    }
    return out;
  }
  const LETTERS_Q = ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP"];
  const LETTERS_A = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL"];
  const LETTERS_Z = ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM"];
  const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0"];

  /** Bloque principal (61 teclas ANSI / 62 ISO). `y` = fila de números. */
  function mainBlock(y, o) {
    o = o || {};
    const keys = [];
    // Fila de números
    keys.push(...row(y, 0, [o.escAtBackquote ? "Escape" : "Backquote", ...DIGITS, "Minus", "Equal", ["Backspace", 2]]));
    // Fila Tab
    keys.push(...row(y + 1, 0, [["Tab", 1.5], ...LETTERS_Q, "BracketLeft", "BracketRight", ...(o.iso ? [] : [["Backslash", 1.5]])]));
    // Fila Caps
    keys.push(...row(y + 2, 0, [["CapsLock", 1.75], ...LETTERS_A, "Semicolon", "Quote", ...(o.iso ? ["Backslash"] : [["Enter", 2.25]])]));
    // Enter ISO (forma de L): caja 1.5×2, polígono en coordenadas locales
    if (o.iso) {
      keys.push(K("Enter", 13.5, y + 1, 1.5, 2, {
        poly: [[0, 0], [1.5, 0], [1.5, 2], [0.25, 2], [0.25, 1], [0, 1]]
      }));
    }
    // Fila Shift
    if (o.iso) keys.push(...row(y + 3, 0, [["ShiftLeft", 1.25], "IntlBackslash", ...LETTERS_Z, "Comma", "Period", "Slash", ["ShiftRight", 2.75]]));
    else keys.push(...row(y + 3, 0, [["ShiftLeft", 2.25], ...LETTERS_Z, "Comma", "Period", "Slash", ["ShiftRight", 2.75]]));
    // Fila inferior
    keys.push(...row(y + 4, 0, [["ControlLeft", 1.25], ["MetaLeft", 1.25], ["AltLeft", 1.25], ["Space", 6.25],
      ["AltRight", 1.25], ["MetaRight", 1.25], ["ContextMenu", 1.25], ["ControlRight", 1.25]]));
    return keys;
  }

  function functionRow() {
    return [
      K("Escape", 0, 0, 1, 1),
      ...row(0, 2, ["F1", "F2", "F3", "F4", 0.5, "F5", "F6", "F7", "F8", 0.5, "F9", "F10", "F11", "F12"]),
      ...row(0, 15.25, ["PrintScreen", "ScrollLock", "Pause"])
    ];
  }
  function navCluster(y) {
    return [
      ...row(y, 15.25, ["Insert", "Home", "PageUp"]),
      ...row(y + 1, 15.25, ["Delete", "End", "PageDown"]),
      K("ArrowUp", 16.25, y + 3, 1, 1),
      ...row(y + 4, 15.25, ["ArrowLeft", "ArrowDown", "ArrowRight"])
    ];
  }
  function numpad(y) {
    const x = 18.5;
    return [
      ...row(y, x, ["NumLock", "NumpadDivide", "NumpadMultiply", "NumpadSubtract"]),
      ...row(y + 1, x, ["Numpad7", "Numpad8", "Numpad9"]), K("NumpadAdd", x + 3, y + 1, 1, 2),
      ...row(y + 2, x, ["Numpad4", "Numpad5", "Numpad6"]),
      ...row(y + 3, x, ["Numpad1", "Numpad2", "Numpad3"]), K("NumpadEnter", x + 3, y + 3, 1, 2),
      K("Numpad0", x, y + 4, 2, 1), K("NumpadDecimal", x + 2, y + 4, 1, 1)
    ];
  }

  function build65() {
    const keys = mainBlock(0, { escAtBackquote: true });
    // Retoques del 65 %: ShiftRight 1.75 + ▲, bloque derecho de 1u.
    const byId = (id) => keys.find((k) => k.id === id);
    byId("ShiftRight").w = 1.75;
    for (const id of ["AltRight", "MetaRight", "ContextMenu", "ControlRight"]) keys.splice(keys.indexOf(byId(id)), 1);
    keys.push(K("AltRight", 10, 4, 1, 1), K("MetaRight", 11, 4, 1, 1), K("ControlRight", 12, 4, 1, 1));
    keys.push(K("ArrowLeft", 13, 4, 1, 1), K("ArrowDown", 14, 4, 1, 1), K("ArrowRight", 15, 4, 1, 1));
    keys.push(K("ArrowUp", 14, 3, 1, 1));
    keys.push(K("Delete", 15, 0, 1, 1), K("PageUp", 15, 1, 1, 1), K("PageDown", 15, 2, 1, 1), K("End", 15, 3, 1, 1));
    return keys;
  }

  const DEFS = {
    ansi104: { name: "ANSI 104 teclas", fRow: true, build: () => [...functionRow(), ...mainBlock(1.5), ...navCluster(1.5), ...numpad(1.5)] },
    iso105: { name: "ISO 105 teclas", fRow: true, build: () => [...functionRow(), ...mainBlock(1.5, { iso: true }), ...navCluster(1.5), ...numpad(1.5)] },
    tkl: { name: "TKL (sin teclado numérico)", fRow: true, build: () => [...functionRow(), ...mainBlock(1.5), ...navCluster(1.5)] },
    "60": { name: "60 %", fRow: false, aliases: { Backquote: "Escape" }, build: () => mainBlock(0, { escAtBackquote: true }) },
    "65": { name: "65 %", fRow: false, aliases: { Backquote: "Escape" }, build: build65 }
  };
  const LAYOUT_IDS = Object.keys(DEFS);

  const cache = {};
  function getLayout(id) {
    const key = DEFS[id] ? id : "tkl";
    if (cache[key]) return cache[key];
    const def = DEFS[key];
    const keys = def.build();
    const map = Object.create(null);
    let width = 0, height = 0;
    for (const k of keys) {
      if (map[k.id]) throw new Error(`Tecla duplicada en ${key}: ${k.id}`);
      k.label = legendFor(k.id);
      k.mod = isModifier(k.id);
      map[k.id] = k;
      width = Math.max(width, k.x + k.w);
      height = Math.max(height, k.y + k.h);
    }
    return (cache[key] = { id: key, name: def.name, fRow: def.fRow, aliases: def.aliases || {}, keys, map, width, height });
  }

  /** Busca la tecla visual de un código físico normalizado. Devuelve {key, alias} o null. */
  function resolveKey(layout, code) {
    if (!code) return null;
    if (layout.map[code]) return { key: layout.map[code], alias: false };
    const a = layout.aliases[code];
    if (a && layout.map[a]) return { key: layout.map[a], alias: true };
    return null;
  }

  /** ¿Qué distribución contiene todas estas teclas? (para el modo automático) */
  function suggestLayout(codes, current) {
    const order = ["tkl", "ansi104", "iso105", "65", "60"];
    const ok = (id) => { const L = getLayout(id); return [...codes].every((c) => resolveKey(L, c) && !resolveKey(L, c).alias); };
    if (ok(current)) return current;
    for (const id of order) if (ok(id)) return id;
    return current;
  }

  // ───────────────────────── 4. Composición ─────────────────────────
  /**
   * Geometría de la escena completa (zona de efectos + teclado) en píxeles de diseño.
   * Sobre el teclado se reserva una zona libre ("stage") donde viven la boca reactiva,
   * la huella central y las huellas ambientales; nunca se dibuja sobre las teclas salvo la huella de tecla.
   * El lienzo se ajusta a la composición: márgenes mínimos.
   */
  const STAGE_H = 172;
  function composition(layoutId) {
    const L = getLayout(layoutId);
    const U = Math.min(36, Math.round((660 / L.width) * 10) / 10);   // 1u en px
    const pad = 14, M = 22, Mtop = 6, Mbottom = 30;
    const keysW = L.width * U, keysH = L.height * U, caseW = keysW + pad * 2;
    const bezel = 64;                                                   // reborde trasero (rótulo configurable · Y7)
    const caseH = bezel + keysH + pad;
    const W = Math.round(caseW + M * 2);
    const caseX = M, caseY = Mtop + STAGE_H;
    const H = Math.round(caseY + caseH + Mbottom);
    return {
      W, H, U, pad, bezel, M, caseX, caseY, caseW, caseH,
      keysX: caseX + pad, keysY: caseY + bezel,
      cx: caseX + caseW / 2,                                            // eje central del teclado
      stage: { x: M, y: Mtop, w: caseW, h: STAGE_H }                    // zona libre sobre el teclado
    };
  }

  return {
    LAYOUT_IDS, LAYOUT_NAMES: Object.fromEntries(LAYOUT_IDS.map((i) => [i, DEFS[i].name])),
    normalizeCode, isModifier, legendFor, getLayout, resolveKey, suggestLayout, composition
  };
});
