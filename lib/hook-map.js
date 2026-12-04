/*
 * Traduce lo que entrega uiohook-napi a identificadores físicos normalizados
 * (los mismos que KeyboardEvent.code). Se resuelve POR NOMBRE usando la propia
 * tabla UiohookKey de la librería (así no dependemos de números que cambian
 * según el sistema operativo) y sólo se usan números como último recurso.
 */
const NAME_TO_CODE = {
  Backspace: "Backspace", Tab: "Tab", Enter: "Enter", CapsLock: "CapsLock", Escape: "Escape", Space: "Space",
  PageUp: "PageUp", PageDown: "PageDown", End: "End", Home: "Home",
  ArrowLeft: "ArrowLeft", ArrowUp: "ArrowUp", ArrowRight: "ArrowRight", ArrowDown: "ArrowDown",
  Insert: "Insert", Delete: "Delete", PrintScreen: "PrintScreen", ScrollLock: "ScrollLock", Pause: "Pause",
  NumLock: "NumLock", ContextMenu: "ContextMenu",
  Semicolon: "Semicolon", Equal: "Equal", Comma: "Comma", Minus: "Minus", Period: "Period", Slash: "Slash",
  Backquote: "Backquote", BracketLeft: "BracketLeft", Backslash: "Backslash", BracketRight: "BracketRight", Quote: "Quote",
  Ctrl: "ControlLeft", CtrlRight: "ControlRight", Alt: "AltLeft", AltRight: "AltRight",
  Shift: "ShiftLeft", ShiftRight: "ShiftRight", Meta: "MetaLeft", MetaRight: "MetaRight",
  NumpadMultiply: "NumpadMultiply", NumpadAdd: "NumpadAdd", NumpadSubtract: "NumpadSubtract",
  NumpadDecimal: "NumpadDecimal", NumpadDivide: "NumpadDivide", NumpadEnter: "NumpadEnter",
  IntlBackslash: "IntlBackslash"
};
for (let i = 0; i <= 9; i++) { NAME_TO_CODE[String(i)] = "Digit" + i; NAME_TO_CODE["Numpad" + i] = "Numpad" + i; }
for (let i = 0; i < 26; i++) { const c = String.fromCharCode(65 + i); NAME_TO_CODE[c] = "Key" + c; }
for (let i = 1; i <= 24; i++) NAME_TO_CODE["F" + i] = "F" + i;

// Último recurso: scancodes set-1 (con prefijo E0 → 0xE0xx y variantes 0x0Exx de libuiohook).
const SCANCODE_FALLBACK = {
  86: "IntlBackslash", 0x0e1c: "NumpadEnter", 0x0e1d: "ControlRight", 0x0e35: "NumpadDivide", 0x0e38: "AltRight",
  0x0e37: "PrintScreen", 0x0e45: "Pause", 0x0e5b: "MetaLeft", 0x0e5c: "MetaRight", 0x0e5d: "ContextMenu",
  0xe01c: "NumpadEnter", 0xe01d: "ControlRight", 0xe035: "NumpadDivide", 0xe038: "AltRight", 0xe037: "PrintScreen",
  0xe05b: "MetaLeft", 0xe05c: "MetaRight", 0xe05d: "ContextMenu"
};

/** Devuelve { byScancode: Map<number,string>, names: Map<number,string> } */
function buildTable(UiohookKey) {
  const byScancode = new Map(), names = new Map();
  for (const [name, sc] of Object.entries(UiohookKey || {})) {
    names.set(sc, name);
    const code = NAME_TO_CODE[name];
    if (code && !byScancode.has(sc)) byScancode.set(sc, code);
  }
  for (const [sc, code] of Object.entries(SCANCODE_FALLBACK)) if (!byScancode.has(+sc)) byScancode.set(+sc, code);
  return { byScancode, names };
}

module.exports = { NAME_TO_CODE, SCANCODE_FALLBACK, buildTable };
