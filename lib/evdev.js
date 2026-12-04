/*
 * Captura de teclado en Linux leyendo /dev/input/event* (evdev). Funciona en Wayland, donde uiohook sólo ve las apps XWayland.
 * Requiere permiso de lectura sobre /dev/input: `sudo usermod -aG input $USER` y volver a iniciar sesión.
 * Sólo lee eventos de teclas (EV_KEY): nada se guarda ni se envía fuera del proceso.
 */
const fs = require("fs");

const EV_KEY = 1;
// Linux input-event-codes.h → KeyboardEvent.code
const LINUX_TO_CODE = (() => {
  const m = { 1: "Escape", 12: "Minus", 13: "Equal", 14: "Backspace", 15: "Tab", 26: "BracketLeft", 27: "BracketRight", 28: "Enter", 29: "ControlLeft",
    39: "Semicolon", 40: "Quote", 41: "Backquote", 42: "ShiftLeft", 43: "Backslash", 51: "Comma", 52: "Period", 53: "Slash", 54: "ShiftRight",
    55: "NumpadMultiply", 56: "AltLeft", 57: "Space", 58: "CapsLock", 69: "NumLock", 70: "ScrollLock", 74: "NumpadSubtract", 78: "NumpadAdd",
    83: "NumpadDecimal", 86: "IntlBackslash", 96: "NumpadEnter", 97: "ControlRight", 98: "NumpadDivide", 99: "PrintScreen", 100: "AltRight",
    102: "Home", 103: "ArrowUp", 104: "PageUp", 105: "ArrowLeft", 106: "ArrowRight", 107: "End", 108: "ArrowDown", 109: "PageDown",
    110: "Insert", 111: "Delete", 119: "Pause", 125: "MetaLeft", 126: "MetaRight", 127: "ContextMenu" };
  "QWERTYUIOP".split("").forEach((c, i) => (m[16 + i] = "Key" + c));
  "ASDFGHJKL".split("").forEach((c, i) => (m[30 + i] = "Key" + c));
  "ZXCVBNM".split("").forEach((c, i) => (m[44 + i] = "Key" + c));
  for (let i = 1; i <= 9; i++) m[1 + i] = "Digit" + i;
  m[11] = "Digit0";
  for (let i = 1; i <= 10; i++) m[58 + i] = "F" + i;
  m[87] = "F11"; m[88] = "F12";
  for (let i = 13; i <= 24; i++) m[170 + i] = "F" + i;                  // KEY_F13 = 183 … KEY_F24 = 194
  [[71, 7], [72, 8], [73, 9], [75, 4], [76, 5], [77, 6], [79, 1], [80, 2], [81, 3], [82, 0]].forEach(([k, n]) => (m[k] = "Numpad" + n));
  return m;
})();

// struct input_event: timeval (2 × long) + u16 type + u16 code + s32 value → 24 bytes en 64 bits, 16 en 32 bits
const EVENT_SIZE = process.arch === "ia32" || process.arch === "arm" ? 16 : 24;

/** Decodifica un buffer de eventos → [{ code, value }] sólo de teclas (value: 0 suelta, 1 pulsa, 2 repetición). Devuelve también el resto incompleto. */
function decodeEvents(buf, size = EVENT_SIZE) {
  const out = []; let off = 0;
  for (; off + size <= buf.length; off += size) {
    const base = off + size - 8;
    if (buf.readUInt16LE(base) !== EV_KEY) continue;
    out.push({ code: buf.readUInt16LE(base + 2), value: buf.readInt32LE(base + 4) });
  }
  return { events: out, rest: buf.subarray(off) };
}

/** /proc/bus/input/devices → rutas de teclados reales (tienen handler kbd y soportan repetición de tecla, como cualquier teclado). */
function parseDevices(text) {
  const out = [];
  for (const block of String(text).split(/\n\s*\n/)) {
    const h = /^H: Handlers=(.*)$/m.exec(block), ev = /^B: EV=([0-9a-f]+)$/m.exec(block);
    if (!h || !ev || !/\bkbd\b/.test(h[1])) continue;
    if ((parseInt(ev[1], 16) & 0x100000) === 0) continue;               // EV_REP: botones de encendido y similares no lo tienen
    const e = /\bevent(\d+)\b/.exec(h[1]);
    if (e) out.push("/dev/input/event" + e[1]);
  }
  return out;
}

const HELP = "Para leer el teclado en Wayland hace falta permiso sobre /dev/input: ejecuta «sudo usermod -aG input $USER» y vuelve a iniciar sesión.";

/**
 * Abre todos los teclados y llama a onKey(linuxCode, isDown, isRepeat). Reescanea cada 5 s (teclados que se conectan después).
 * opts: { listDevices() → rutas, onKey, onWarn(msg) }.  Lanza un Error con instrucciones si no se pudo abrir ninguno.
 * Devuelve { stop(), devices() }.
 */
function createEvdevSource(opts) {
  const listDevices = opts.listDevices || (() => parseDevices(fs.readFileSync("/proc/bus/input/devices", "utf8")));
  const open = new Map();                                               // ruta → stream
  let stopped = false, denied = false, timer = null;

  function attach(path) {
    let stream;
    try { stream = fs.createReadStream(path, { highWaterMark: EVENT_SIZE * 64 }); } catch (e) { denied = denied || e.code === "EACCES"; return false; }
    let rest = Buffer.alloc(0);
    stream.on("data", (chunk) => {
      const r = decodeEvents(Buffer.concat([rest, chunk]));
      rest = r.rest;
      for (const e of r.events) opts.onKey(e.code, e.value !== 0, e.value === 2);
    });
    const drop = (err) => { open.delete(path); if (err && err.code === "EACCES") denied = true; };
    stream.on("error", drop); stream.on("close", () => drop());
    open.set(path, stream);
    return true;
  }
  function scan() {
    let paths = [];
    try { paths = listDevices(); } catch (e) { return; }
    for (const p of paths.slice(0, 8)) if (!open.has(p)) attach(p);
  }

  // El primer escaneo debe abrir al menos un teclado; los errores de permisos llegan de forma asíncrona (stream 'error'): se espera un instante.
  return new Promise((resolve, reject) => {
    scan();
    setTimeout(() => {
      if (!open.size) { reject(new Error(denied ? HELP : "no se encontró ningún teclado en /dev/input" + (opts.listDevices ? "" : ". " + HELP))); return; }
      timer = setInterval(() => { if (!stopped) scan(); }, 5000);
      if (timer.unref) timer.unref();
      resolve({ stop() { stopped = true; clearInterval(timer); for (const s of open.values()) s.destroy(); open.clear(); }, devices: () => [...open.keys()] });
    }, 150);
  });
}

module.exports = { LINUX_TO_CODE, EVENT_SIZE, decodeEvents, parseDevices, createEvdevSource, HELP };
