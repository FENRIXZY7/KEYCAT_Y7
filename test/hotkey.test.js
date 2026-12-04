// Pruebas del analizador de atajos globales (lib/hotkey.js)
const assert = require("assert");
const { parseHotkey, formatHotkey, matchesHotkey } = require("../lib/hotkey");
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log("  ✔", n); } catch (e) { fail++; console.log("  ✘", n, "→", e.message); } };

t("«Ctrl+Alt+P» → modificadores + KeyP, y vuelve a texto igual", () => {
  const hk = parseHotkey("Ctrl+Alt+P"); assert.deepStrictEqual(hk, { ctrl: true, alt: true, shift: false, meta: false, code: "KeyP" }); assert.strictEqual(formatHotkey(hk), "Ctrl+Alt+P");
});
t("mayúsculas, espacios y alias: «control + SHIFT + f12», «Win+Esc», «Ctrl+5», «Alt+Up»", () => {
  assert.strictEqual(formatHotkey(parseHotkey("control + SHIFT + f12")), "Ctrl+Shift+F12");
  assert.strictEqual(formatHotkey(parseHotkey("Win+Esc")), "Meta+Escape");
  assert.strictEqual(parseHotkey("Ctrl+5").code, "Digit5");
  assert.strictEqual(parseHotkey("Alt+Up").code, "ArrowUp");
});
t("una letra o número suelto NO es válido (se dispararía al escribir); F1-F24, Pause y ScrollLock sí", () => {
  for (const bad of ["P", "5", "Space", "Shift+", "Enter"]) assert.strictEqual(parseHotkey(bad), null, bad);
  for (const ok of ["F12", "F24", "Pause", "ScrollLock"]) assert(parseHotkey(ok), ok);
});
t("entradas inválidas: vacío, dos teclas principales, modificador repetido, tecla desconocida, tipos raros", () => {
  for (const bad of ["", "   ", "Ctrl+A+B", "Ctrl+Ctrl+A", "Ctrl+Banana", "Ctrl+F25", "Ctrl+Alt+Shift+Meta+P", null, undefined, 42, {}]) assert.strictEqual(parseHotkey(bad), null, String(bad));
});
t("matchesHotkey: modificadores exactos (izquierdo o derecho valen) y tecla principal", () => {
  const hk = parseHotkey("Ctrl+Alt+P");
  assert(matchesHotkey(hk, "KeyP", new Set(["ControlLeft", "AltLeft", "KeyP"])));
  assert(matchesHotkey(hk, "KeyP", new Map([["ControlRight", 1], ["AltRight", 1], ["KeyP", 1]])));
  assert(!matchesHotkey(hk, "KeyP", new Set(["ControlLeft", "KeyP"])), "falta Alt");
  assert(!matchesHotkey(hk, "KeyP", new Set(["ControlLeft", "AltLeft", "ShiftLeft", "KeyP"])), "sobra Shift");
  assert(!matchesHotkey(hk, "KeyO", new Set(["ControlLeft", "AltLeft", "KeyO"])), "otra tecla");
  assert(!matchesHotkey(null, "KeyP", new Set()));
  assert(matchesHotkey(parseHotkey("F12"), "F12", new Set(["F12"])));
});
console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
