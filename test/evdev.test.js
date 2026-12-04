// Pruebas de la captura evdev (Wayland): decodificación de eventos, tabla de teclas, detección de teclados y lectura real desde un FIFO
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const E = require("../lib/evdev"), KM = require("../public/keymap.js");
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ✔", n); } catch (e) { fail++; console.log("  ✘", n, "→", e.message); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// struct input_event de 64 bits: 8+8 (timeval) · u16 type · u16 code · s32 value;  de 32 bits: 4+4
const ev = (type, code, value, size = 24) => { const b = Buffer.alloc(size), o = size - 8; b.writeUInt16LE(type, o); b.writeUInt16LE(code, o + 2); b.writeInt32LE(value, o + 4); return b; };

(async () => {
  console.log("# evdev");
  await t("decodeEvents: sólo EV_KEY (ignora EV_SYN/EV_MSC), con valores 0/1/2, en 64 y 32 bits", () => {
    for (const size of [24, 16]) {
      const buf = Buffer.concat([ev(4, 4, 30, size), ev(1, 30, 1, size), ev(1, 30, 2, size), ev(1, 30, 0, size), ev(0, 0, 0, size)]);
      const r = E.decodeEvents(buf, size); assert.deepStrictEqual(r.events, [{ code: 30, value: 1 }, { code: 30, value: 2 }, { code: 30, value: 0 }]); assert.strictEqual(r.rest.length, 0);
    }
  });
  await t("decodeEvents: un evento partido entre dos lecturas se conserva como resto", () => {
    const whole = ev(1, 57, 1), r1 = E.decodeEvents(whole.subarray(0, 10)); assert.strictEqual(r1.events.length, 0); assert.strictEqual(r1.rest.length, 10);
    const r2 = E.decodeEvents(Buffer.concat([r1.rest, whole.subarray(10)])); assert.deepStrictEqual(r2.events, [{ code: 57, value: 1 }]);
  });
  await t("tabla Linux → KeyboardEvent.code: letras, números, F1-F24, numérico, modificadores y flechas", () => {
    const L = E.LINUX_TO_CODE;
    assert.deepStrictEqual([16, 25, 30, 38, 44, 50].map((c) => L[c]), ["KeyQ", "KeyP", "KeyA", "KeyL", "KeyZ", "KeyM"]);
    assert.deepStrictEqual([2, 10, 11].map((c) => L[c]), ["Digit1", "Digit9", "Digit0"]);
    assert.deepStrictEqual([59, 68, 87, 88, 183, 194].map((c) => L[c]), ["F1", "F10", "F11", "F12", "F13", "F24"]);
    assert.deepStrictEqual([71, 82, 83, 96, 98].map((c) => L[c]), ["Numpad7", "Numpad0", "NumpadDecimal", "NumpadEnter", "NumpadDivide"]);
    assert.deepStrictEqual([29, 97, 42, 54, 56, 100, 125, 126].map((c) => L[c]), ["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"]);
    assert.deepStrictEqual([103, 108, 105, 106, 57, 86].map((c) => L[c]), ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "IntlBackslash"]);
  });
  await t("todos los códigos que produce evdev existen como tecla en alguna distribución del overlay", () => {
    const known = new Set(); for (const id of KM.LAYOUT_IDS) for (const k of KM.getLayout(id).keys) { known.add(k.id); for (const a of k.codes || []) known.add(a); }
    const missing = Object.values(E.LINUX_TO_CODE).filter((c) => !/^F(1[3-9]|2[0-4])$/.test(c) && !known.has(c) && !KM.resolveKey(KM.getLayout("ansi104"), c) && !KM.resolveKey(KM.getLayout("iso105"), c));
    assert.deepStrictEqual(missing, []);
  });
  await t("parseDevices: elige teclados reales (kbd + repetición) y descarta botones de encendido y ratones", () => {
    const txt = `I: Bus=0011 Vendor=0001 Product=0001 Version=ab41\nN: Name="AT Translated Set 2 keyboard"\nH: Handlers=sysrq kbd event3 leds\nB: PROP=0\nB: EV=120013\n\nI: Bus=0019 Vendor=0000 Product=0001 Version=0000\nN: Name="Power Button"\nH: Handlers=kbd event0\nB: EV=3\n\nI: Bus=0003 Vendor=046d Product=c52b Version=0111\nN: Name="Logitech USB Receiver"\nH: Handlers=sysrq kbd event5 leds\nB: EV=120013\n\nI: Bus=0003 Vendor=046d Product=c077 Version=0111\nN: Name="Mouse"\nH: Handlers=mouse1 event6\nB: EV=17\n`;
    assert.deepStrictEqual(E.parseDevices(txt), ["/dev/input/event3", "/dev/input/event5"]);
  });
  await t("createEvdevSource lee eventos reales de un dispositivo (FIFO) y los entrega como (código Linux, pulsada, repetición)", async () => {
    const fifo = path.join(os.tmpdir(), "fenrixz-evdev-" + process.pid); fs.rmSync(fifo, { force: true }); execFileSync("mkfifo", [fifo]);
    const got = []; const src = await E.createEvdevSource({ listDevices: () => [fifo], onKey: (c, d, r) => got.push([c, d, r]) });
    assert.deepStrictEqual(src.devices(), [fifo]);
    const fd = fs.openSync(fifo, "w");
    fs.writeSync(fd, Buffer.concat([ev(1, 30, 1), ev(0, 0, 0), ev(1, 30, 2), ev(1, 30, 0), ev(1, 57, 1)])); await sleep(120);
    assert.deepStrictEqual(got, [[30, true, false], [30, true, true], [30, false, false], [57, true, false]]);
    src.stop(); fs.closeSync(fd); fs.rmSync(fifo, { force: true });
  });
  await t("sin teclados legibles: error claro con la instrucción para dar permisos (grupo input)", async () => {
    await assert.rejects(E.createEvdevSource({ listDevices: () => ["/dev/input/no-existe"], onKey() {} }), /no se encontró ningún teclado/);
    assert(/usermod -aG input/.test(E.HELP) && /Wayland/.test(E.HELP));            // el texto que se muestra cuando el permiso es el problema
  });
  console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
})();
