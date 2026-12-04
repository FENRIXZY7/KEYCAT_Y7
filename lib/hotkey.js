/*
 * Atajos globales («Ctrl+Alt+P»): texto ⇄ { ctrl, alt, shift, meta, code } con los mismos códigos físicos que KeyboardEvent.code.
 * Un atajo necesita al menos un modificador, salvo las teclas que no se usan al escribir (F1-F24, Pause, ScrollLock…).
 */
const MODS = { ctrl: "ctrl", control: "ctrl", alt: "alt", option: "alt", shift: "shift", meta: "meta", win: "meta", super: "meta", cmd: "meta" };
const NAMED = {
  space: "Space", enter: "Enter", tab: "Tab", esc: "Escape", escape: "Escape", backspace: "Backspace", delete: "Delete", del: "Delete", insert: "Insert",
  home: "Home", end: "End", pageup: "PageUp", pagedown: "PageDown", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight",
  arrowup: "ArrowUp", arrowdown: "ArrowDown", arrowleft: "ArrowLeft", arrowright: "ArrowRight", pause: "Pause", scrolllock: "ScrollLock",
  printscreen: "PrintScreen", numlock: "NumLock"
};
const FREE_KEYS = /^(F([1-9]|1\d|2[0-4])|Pause|ScrollLock|PrintScreen)$/;   // válidas sin modificador
const MOD_CODES = {
  ctrl: ["ControlLeft", "ControlRight"], alt: ["AltLeft", "AltRight"], shift: ["ShiftLeft", "ShiftRight"], meta: ["MetaLeft", "MetaRight"]
};

/** "Ctrl+Alt+P" → { ctrl, alt, shift, meta, code } | null si no es válido. */
function parseHotkey(text) {
  if (typeof text !== "string") return null;
  const parts = text.split("+").map((s) => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const hk = { ctrl: false, alt: false, shift: false, meta: false, code: null };
  for (const raw of parts) {
    const low = raw.toLowerCase();
    if (MODS[low]) { if (hk[MODS[low]]) return null; hk[MODS[low]] = true; continue; }
    if (hk.code) return null;                                    // sólo una tecla principal
    if (/^[a-z]$/i.test(raw)) hk.code = "Key" + raw.toUpperCase();
    else if (/^[0-9]$/.test(raw)) hk.code = "Digit" + raw;
    else if (/^f([1-9]|1\d|2[0-4])$/i.test(raw)) hk.code = raw.toUpperCase();
    else if (NAMED[low]) hk.code = NAMED[low];
    else return null;
  }
  if (!hk.code) return null;
  if (!(hk.ctrl || hk.alt || hk.shift || hk.meta) && !FREE_KEYS.test(hk.code)) return null;   // una letra suelta se dispararía al escribir
  return hk;
}

/** { ctrl, alt, shift, meta, code } → "Ctrl+Alt+P" (forma canónica). */
function formatHotkey(hk) {
  const key = /^Key[A-Z]$/.test(hk.code) ? hk.code.slice(3) : /^Digit\d$/.test(hk.code) ? hk.code.slice(5) : hk.code;
  return [hk.ctrl && "Ctrl", hk.alt && "Alt", hk.shift && "Shift", hk.meta && "Meta", key].filter(Boolean).join("+");
}

/** ¿`code` (recién pulsada) con las teclas físicas `held` (Map o Set de códigos) activa este atajo? Los modificadores deben coincidir exactamente. */
function matchesHotkey(hk, code, held) {
  if (!hk || code !== hk.code) return false;
  const has = (list) => list.some((c) => held.has(c));
  return has(MOD_CODES.ctrl) === hk.ctrl && has(MOD_CODES.alt) === hk.alt && has(MOD_CODES.shift) === hk.shift && has(MOD_CODES.meta) === hk.meta;
}

module.exports = { parseHotkey, formatHotkey, matchesHotkey };
