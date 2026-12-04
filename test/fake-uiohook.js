// Simula uiohook-napi (misma forma de API y mismos NOMBRES de UiohookKey) para probar server.js sin hardware.
const { EventEmitter } = require("events");
const em = new EventEmitter();
const K = { Escape: 1, Backspace: 14, Tab: 15, Enter: 28, Ctrl: 29, Shift: 42, ShiftRight: 54, Alt: 56, Space: 57, CapsLock: 58,
  Q: 16, W: 17, E: 18, A: 30, S: 31, D: 32, Z: 44, NumLock: 69, Numpad1: 79, IntlBackslash: 86,
  CtrlRight: 0xe01d, AltRight: 0xe038, NumpadEnter: 0xe01c, PrintScreen: 0xe037, ArrowUp: 0xe048, Meta: 0xe05b, F5: 63, P: 25, F12: 88,
  1: 2, 2: 3, 3: 4, 0: 11, O: 24 };   // dígitos y O: atajos de perfiles
module.exports = {
  UiohookKey: K,
  uIOhook: { on: (n, f) => em.on(n, f), start() { this.started = true; }, emit: (n, e) => em.emit(n, e), stop() {} },
  _codes: K
};

// Canal de control para pruebas E2E: GET /emit?type=keydown&name=A
if (process.env.FAKE_HOOK_PORT) {
  require("http").createServer((req, res) => {
    const u = new URL(req.url, "http://x"); const name = u.searchParams.get("name"), type = u.searchParams.get("type");
    const kc = name in K ? K[name] : Number(name);
    module.exports.uIOhook.emit(type, { keycode: kc }); res.end("ok");
  }).listen(Number(process.env.FAKE_HOOK_PORT));
}
