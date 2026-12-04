// Cada teclado leído por evdev ocupa un hilo del pool de libuv mientras espera eventos: se amplía antes de que se inicialice.
if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = "16";
const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");
const { buildTable } = require("./lib/hook-map");
const { parseHotkey, formatHotkey, matchesHotkey } = require("./lib/hotkey");
const { LINUX_TO_CODE, createEvdevSource } = require("./lib/evdev");
const { createObsClient } = require("./lib/obs");
const Theme = require("./public/theme");              // el mismo módulo que usan el overlay y el panel: validación y tema activo
const { EventEmitter } = require("events");

// ───────────────────────── Configuración ─────────────────────────
const CFG = process.env.FENRIXZ_CONFIG || path.join(__dirname, "config.json");
// Perfiles: instantáneas de ajustes que se aplican de golpe (panel, bandeja, atajo de teclado o escena de OBS).
// Sólo guardan lo que cambia el aspecto/comportamiento; nunca posición, puerto, micrófono ni el modo privacidad.
const PROFILE_KEYS = ["visible", "cleanMode", "showLogo", "keyLegends", "keyPopups", "keyboardReactions", "voiceDetection", "effects", "animations", "particles",
  "pawPrints", "mouth", "ambientPaws", "comboFlashes", "typingPulse", "reactionIntensity", "rgbSpeed", "theme"];
const MAX_PROFILES = 16, MAX_OBS_MAP = 64;
// Perfiles de ejemplo (sólo se crean si la configuración no tiene perfiles; no se aplican solos).
const SEED_PROFILES = [
  { id: "juego", name: "Juego", hotkey: "Ctrl+Alt+1", settings: { visible: true, cleanMode: false, keyboardReactions: true, effects: true, animations: true, particles: true, pawPrints: true, mouth: true,
    ambientPaws: true, comboFlashes: true, typingPulse: true, voiceDetection: true, reactionIntensity: 1.3, rgbSpeed: 1.5 } },
  { id: "charla", name: "Charla", hotkey: "Ctrl+Alt+2", settings: { visible: true, cleanMode: false, keyboardReactions: true, effects: true, animations: true, particles: false, pawPrints: true, mouth: true,
    ambientPaws: true, comboFlashes: false, typingPulse: false, voiceDetection: true, reactionIntensity: 0.7, rgbSpeed: 0.6 } },
  { id: "solo-teclado", name: "Solo teclado", hotkey: "Ctrl+Alt+3", settings: { visible: true, cleanMode: false, keyboardReactions: true, effects: true, animations: true, particles: false, pawPrints: false, mouth: false,
    ambientPaws: false, comboFlashes: false, typingPulse: false, voiceDetection: false, reactionIntensity: 1, rgbSpeed: 1 } }
];
const BRAND_DEFAULT = "FENRIXZ";                // rótulo por defecto del reborde del teclado
const DEFAULTS = {
  port: 8777, visible: true,
  fit: true, offsetX: 0, offsetY: 0,           // modo "ajustar al lienzo" (recomendado para OBS)
  x: 50, y: 50, scale: 1,                      // modo libre (px) y multiplicador de escala
  layout: "auto",                               // auto | ansi104 | iso105 | tkl | 60 | 65
  brandName: BRAND_DEFAULT,                     // rótulo del reborde trasero del teclado (1-16 caracteres)
  keyLegends: true, systemLegends: true,
  keyboardReactions: true, voiceDetection: true, micSensitivity: 0.5, micThreshold: 0.06,
  reactionIntensity: 1, animations: true, keyPopups: false, effects: true,
  particles: true, showLogo: false, rgbSpeed: 1, cleanMode: false,
  // Minimal Reactive Overlay: cada familia de efectos se activa por separado
  pawPrints: true, mouth: true, ambientPaws: true, comboFlashes: true, typingPulse: true,
  ambientMinSec: 90, ambientMaxSec: 180,        // intervalo aleatorio entre huellas ambientales (muy poco frecuentes)
  fps: 60, stuckKeyMs: 4000,
  privacyHotkey: "Ctrl+Alt+P",                  // atajo global del modo privacidad (activar/desactivar)
  autoLayout: "",                               // última distribución detectada en modo «auto» (la guarda el overlay)
  theme: "fenrixz", customTheme: Theme.DEFAULT, // colores: un tema predefinido o «custom» (la tabla de customTheme)
  profiles: SEED_PROFILES, activeProfile: "", profileCycleHotkey: "",   // perfiles y atajo «siguiente perfil» (vacío = sin atajo)
  obsEnabled: false, obsHost: "127.0.0.1", obsPort: 4455, obsPassword: "", obsMap: []   // OBS WebSocket: [{ scene, profile }] cambia de perfil por escena
};
const NUMERIC = ["port", "offsetX", "offsetY", "x", "y", "scale", "micSensitivity", "micThreshold", "reactionIntensity", "rgbSpeed", "fps", "stuckKeyMs", "ambientMinSec", "ambientMaxSec", "obsPort"];
// Rango válido de cada número: fuera de él se recorta (un fps de 0 o una escala de 0 dejarían el overlay sin dibujar).
const RANGES = {
  port: [1024, 65535], offsetX: [-2000, 2000], offsetY: [-2000, 2000], x: [-5000, 5000], y: [-5000, 5000], scale: [0.1, 5],
  micSensitivity: [0, 1], micThreshold: [0.001, 1], reactionIntensity: [0, 5], rgbSpeed: [0, 10], fps: [5, 240],
  stuckKeyMs: [0, 60000], ambientMinSec: [5, 3600], ambientMaxSec: [5, 7200], obsPort: [1, 65535]
};
const cleanBrand = (v, fb) => { if (typeof v !== "string") return fb; const t = v.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16); return t || fb; };   // rótulo del reborde: 1-16 caracteres, sin control; vacío → el valor por defecto
const LAYOUTS = ["auto", "ansi104", "iso105", "tkl", "60", "65"];

const cleanName = (v) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 32) : "");
function sanitizeSettings(obj) {                                              // sólo claves de PROFILE_KEYS, cada una validada como cualquier otro ajuste
  const src = obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {}, picked = {};
  for (const k of PROFILE_KEYS) if (k in src) picked[k] = src[k];
  const clean = sanitize(picked, DEFAULTS), out = {};
  for (const k of Object.keys(picked)) out[k] = clean[k];
  return out;
}
function sanitizeProfiles(v, fallback) {
  if (!Array.isArray(v)) return fallback;
  const out = [], seen = new Set();
  for (const p of v) {
    if (!p || typeof p !== "object" || out.length >= MAX_PROFILES) continue;
    const id = typeof p.id === "string" && /^[a-z0-9_-]{1,32}$/.test(p.id) ? p.id : null, name = cleanName(p.name);
    if (!id || !name || seen.has(id)) continue;
    const hk = p.hotkey ? parseHotkey(p.hotkey) : null;
    seen.add(id); out.push({ id, name, hotkey: hk ? formatHotkey(hk) : "", settings: sanitizeSettings(p.settings) });
  }
  return out;
}
function sanitizeObsMap(v) {
  if (!Array.isArray(v)) return [];
  const out = [], seen = new Set();
  for (const m of v) {
    if (!m || typeof m.scene !== "string" || typeof m.profile !== "string" || !m.scene || m.scene.length > 256 || seen.has(m.scene) || out.length >= MAX_OBS_MAP) continue;
    seen.add(m.scene); out.push({ scene: m.scene, profile: m.profile });
  }
  return out;
}
function loadConfig() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(CFG, "utf8")); } catch {}
  return sanitize({ ...DEFAULTS, ...saved }, DEFAULTS);
}
function sanitize(input, base) {
  const out = { ...base };
  for (const k of Object.keys(DEFAULTS)) {
    if (!(k in input)) continue;
    const v = input[k];
    if (typeof DEFAULTS[k] === "boolean") out[k] = !!v;
    else if (NUMERIC.includes(k)) {
      if (typeof v !== "number" && !(typeof v === "string" && v.trim() !== "")) continue;   // null, true, "" … no cuentan como número
      const n = Number(v);
      if (Number.isFinite(n)) out[k] = Math.min(RANGES[k][1], Math.max(RANGES[k][0], n));
    }
    else if (k === "brandName") out[k] = cleanBrand(v, BRAND_DEFAULT);
    else if (k === "layout") out[k] = LAYOUTS.includes(v) ? v : base.layout;
    else if (k === "autoLayout") out[k] = LAYOUTS.includes(v) && v !== "auto" ? v : base.autoLayout;
    else if (k === "privacyHotkey") { const hk = parseHotkey(v); out[k] = hk ? formatHotkey(hk) : base.privacyHotkey; }
    else if (k === "profileCycleHotkey") { const hk = v === "" ? null : parseHotkey(v); out[k] = v === "" ? "" : hk ? formatHotkey(hk) : base.profileCycleHotkey; }
    else if (k === "theme") out[k] = Theme.isThemeId(v) ? v : base.theme;
    else if (k === "customTheme") out[k] = Theme.sanitize(v, base.customTheme);
    else if (k === "profiles") out[k] = sanitizeProfiles(v, base.profiles);
    else if (k === "activeProfile") out[k] = typeof v === "string" ? v : "";
    else if (k === "obsHost") out[k] = typeof v === "string" && /^[A-Za-z0-9._:\[\]-]{1,253}$/.test(v.trim()) ? v.trim() : base.obsHost;
    else if (k === "obsPassword") out[k] = typeof v === "string" ? v.slice(0, 128) : base.obsPassword;
    else if (k === "obsMap") out[k] = sanitizeObsMap(v);
  }
  // Coherencia entre atajos y perfiles: un atajo no puede repetirse (gana el de privacidad, luego «siguiente», luego el primer perfil);
  // el perfil activo y las escenas de OBS sólo pueden apuntar a perfiles que existen.
  const used = new Set([out.privacyHotkey]);
  if (out.profileCycleHotkey) { if (used.has(out.profileCycleHotkey)) out.profileCycleHotkey = ""; else used.add(out.profileCycleHotkey); }
  out.profiles = out.profiles.map((p) => { if (!p.hotkey) return p; if (used.has(p.hotkey)) return { ...p, hotkey: "" }; used.add(p.hotkey); return p; });
  const ids = new Set(out.profiles.map((p) => p.id));
  if (!ids.has(out.activeProfile)) out.activeProfile = "";
  out.obsMap = out.obsMap.filter((m) => ids.has(m.profile));
  out.ambientMinSec = Math.max(5, out.ambientMinSec);                       // nunca por debajo de 5 s (evita convertirlo en ruido)
  out.ambientMaxSec = Math.max(out.ambientMinSec, out.ambientMaxSec);
  return out;
}
// Guardado diferido (los sliders disparan muchas peticiones seguidas) y atómico: se escribe a un temporal y se renombra.
// Si falla (disco lleno, permisos) sólo se avisa: el overlay sigue funcionando con la configuración en memoria.
let saveTimer = null;
function writeConfig() {
  clearTimeout(saveTimer); saveTimer = null;
  try { const tmp = CFG + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(config, null, 2), { mode: 0o600 }); fs.renameSync(tmp, CFG); }   // 0600: puede contener la contraseña de OBS
  catch (err) { console.warn("[config] no se pudo guardar:", err.message); }
}
function saveConfig() { clearTimeout(saveTimer); saveTimer = setTimeout(writeConfig, 300); }
let config = loadConfig();
// El modo diagnóstico NO se guarda en disco: siempre arranca apagado para que nunca salga en directo por error.
// Tampoco el modo privacidad: arranca siempre desactivado.
let runtime = { diagnostics: false, privacy: false, hook: { active: false, error: null, source: null, warning: null } };
// La contraseña de OBS nunca sale del servidor (ni por /api/config ni por WebSocket): sólo se informa de si hay una guardada.
const publicConfig = () => {
  const { obsPassword, ...rest } = config;
  return { ...rest, obsHasPassword: !!obsPassword, themeTokens: Theme.resolve(config.theme, config.customTheme), diagnostics: runtime.diagnostics, privacy: runtime.privacy };
};
const events = new EventEmitter();                          // «change»: la app de escritorio reconstruye la bandeja
const changed = () => events.emit("change");

// ───────────────────────── HTTP + WebSocket ─────────────────────────
// Seguridad: el servidor sólo escucha en 127.0.0.1 (FENRIXZ_HOST=0.0.0.0 para abrirlo a la red, p. ej. OBS en otro PC) y rechaza
// peticiones y WebSockets cuyo Host u Origin no sean locales. Así ni otro equipo de la red ni una página web abierta en tu
// navegador pueden leer tus pulsaciones (el WebSocket las difunde) ni cambiar la configuración (CSRF / DNS rebinding).
const HOST = process.env.FENRIXZ_HOST || "127.0.0.1";
const isLoop = (h) => /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(h);
const LOCAL_ONLY = isLoop(HOST);
const hostOf = (h) => String(h || "").replace(/:\d+$/, "");
function allowed(req) {
  const host = hostOf(req.headers.host);
  if (LOCAL_ONLY && !isLoop(host)) return false;                  // DNS rebinding: Host debe ser local
  const origin = req.headers.origin;
  if (!origin) return true;                                       // navegación directa, OBS, curl, pruebas
  try { const o = new URL(origin).hostname; return LOCAL_ONLY ? isLoop(o) : o === host; } catch { return false; }
}
const app = express();
app.use((req, res, next) => (allowed(req) ? next() : res.status(403).end("Forbidden")));
app.use(express.json({ limit: "10kb" }));
app.use(express.static(path.join(__dirname, "public")));
app.get("/api/config", (_, res) => res.json(publicConfig()));
app.post("/api/config", (req, res) => {
  const body = { ...(req.body || {}) };
  delete body.profiles; delete body.activeProfile;               // los perfiles sólo se tocan con /api/profile/* (validan nombre, atajo y conflictos)
  if ("diagnostics" in body) { runtime.diagnostics = !!body.diagnostics; }
  if ("privacy" in body) setPrivacy(!!body.privacy, "panel");
  config = sanitize({ ...config, ...body }, config);
  rebuildHotkeys(); syncObs();
  saveConfig();
  broadcast({ type: "config", config: publicConfig() });
  changed();
  res.json(publicConfig());
});

// ── Perfiles ──
const findProfile = (id) => config.profiles.find((p) => p.id === id);
const snapshotSettings = () => { const o = {}; for (const k of PROFILE_KEYS) o[k] = config[k]; return o; };
const slug = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "perfil";
function uniqueId(name) { const b = slug(name); let id = b, n = 2; while (findProfile(id)) id = `${b}-${n++}`; return id; }
function commit(patch) {                                       // aplica un cambio de perfiles pasando por sanitize (atajos sin duplicados, referencias válidas)
  config = sanitize({ ...config, ...patch }, config);
  rebuildHotkeys(); saveConfig(); broadcast({ type: "config", config: publicConfig() }); changed();
}
function applyProfile(id, why) {
  const p = findProfile(id); if (!p) return false;
  config = sanitize({ ...config, ...p.settings, activeProfile: p.id }, config);
  console.log(`[perfil] «${p.name}»${why ? " (" + why + ")" : ""}`);
  saveConfig(); broadcast({ type: "config", config: publicConfig() }); changed();
  return true;
}
function cycleProfile(why) {
  if (!config.profiles.length) return;
  const i = config.profiles.findIndex((p) => p.id === config.activeProfile);
  applyProfile(config.profiles[(i + 1) % config.profiles.length].id, why);
}
const bad = (res, code, error) => res.status(code).json({ error });
app.post("/api/profile/save", (req, res) => {                  // crea un perfil nuevo con los ajustes de ahora mismo
  const name = cleanName((req.body || {}).name);
  if (!name) return bad(res, 400, "Escribe un nombre para el perfil.");
  if (config.profiles.length >= MAX_PROFILES) return bad(res, 400, `Máximo ${MAX_PROFILES} perfiles.`);
  const id = uniqueId(name);
  commit({ profiles: [...config.profiles, { id, name, hotkey: "", settings: snapshotSettings() }], activeProfile: id });
  res.json(publicConfig());
});
app.post("/api/profile/update", (req, res) => {                // renombrar, cambiar atajo o sobrescribir con los ajustes actuales
  const b = req.body || {}, p = typeof b.id === "string" && findProfile(b.id);
  if (!p) return bad(res, 404, "Ese perfil no existe.");
  const next = { ...p };
  if ("name" in b) { const n = cleanName(b.name); if (!n) return bad(res, 400, "El nombre no puede estar vacío."); next.name = n; }
  if ("hotkey" in b) {
    const hk = b.hotkey === "" ? null : parseHotkey(b.hotkey);
    if (b.hotkey !== "" && !hk) return bad(res, 400, "Atajo no válido: necesita un modificador (Ctrl, Alt, Shift o Meta), salvo F1–F24.");
    const txt = hk ? formatHotkey(hk) : "";
    if (txt) {
      const owner = txt === config.privacyHotkey ? "el modo privacidad" : txt === config.profileCycleHotkey ? "«siguiente perfil»" : (config.profiles.find((q) => q.id !== p.id && q.hotkey === txt) || {}).name;
      if (owner) return bad(res, 409, `Ese atajo ya lo usa ${owner}.`);
    }
    next.hotkey = txt;
  }
  if (b.capture === true) next.settings = snapshotSettings();
  commit({ profiles: config.profiles.map((q) => (q.id === p.id ? next : q)) });
  res.json(publicConfig());
});
app.post("/api/profile/apply", (req, res) => (applyProfile((req.body || {}).id, "panel") ? res.json(publicConfig()) : bad(res, 404, "Ese perfil no existe.")));
app.post("/api/profile/delete", (req, res) => {
  const id = (req.body || {}).id;
  if (!findProfile(id)) return bad(res, 404, "Ese perfil no existe.");
  commit({ profiles: config.profiles.filter((p) => p.id !== id) });
  res.json(publicConfig());
});
app.post("/api/reset", (_, res) => {
  config = { ...config, x: 50, y: 50, scale: 1, offsetX: 0, offsetY: 0, visible: true };
  saveConfig();
  broadcast({ type: "config", config: publicConfig() });
  res.json(publicConfig());
});
app.get("/api/status", (_, res) => res.json({ hook: runtime.hook, down: visibleDown(), privacy: runtime.privacy, obs: obs.snapshot() }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, verifyClient: (info) => allowed(info.req) });
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const c of wss.clients) if (c.readyState === 1) c.send(data);
}
wss.on("connection", (ws) => {
  ws.send(JSON.stringify({ type: "config", config: publicConfig() }));
  ws.send(JSON.stringify({ type: "status", hook: runtime.hook }));
  ws.send(JSON.stringify({ type: "keys", down: visibleDown() }));   // sincroniza teclas ya pulsadas
  ws.send(JSON.stringify({ type: "obs", obs: obs.snapshot() }));
  ws.on("message", (m) => {
    try {
      const msg = JSON.parse(m);
      if (msg.type === "mic" && Number.isFinite(msg.level)) broadcast({ type: "mic", level: Math.min(1, Math.max(0, msg.level)) });   // nivel de micrófono desde el panel
    } catch {}
  });
});

// ───────────────────────── Captura global de teclado ─────────────────────────
// `down`: código físico → { scancode, last } (estado real de teclas pulsadas)
const down = new Map();
const MOD = new Set(["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"]);
const swallowed = new Set();                                 // tecla principal del atajo de privacidad: ni su pulsación ni su suelta llegan a los clientes
let hotkeys = [];                                              // atajos globales: [{ hk, run }] (privacidad, «siguiente perfil», un atajo por perfil)
function rebuildHotkeys() {
  hotkeys = [{ hk: parseHotkey(config.privacyHotkey), run: () => setPrivacy(!runtime.privacy, "atajo " + config.privacyHotkey) },
    { hk: parseHotkey(config.profileCycleHotkey), run: () => cycleProfile("atajo " + config.profileCycleHotkey) },
    ...config.profiles.map((p) => ({ hk: parseHotkey(p.hotkey), run: () => applyProfile(p.id, "atajo " + p.hotkey) }))].filter((h) => h.hk);
}
rebuildHotkeys();
const visibleDown = () => (runtime.privacy ? [] : [...down.keys()]);

function emitKey(code, isDown, extra) {
  broadcast({ type: "key", code, down: isDown, ts: Date.now(), source: "global", ...extra });
}
function releaseAll(reason) {
  const codes = [...down.keys()];
  down.clear();
  if (codes.length) console.log(`[teclado] liberando ${codes.length} tecla(s): ${reason}`);
  broadcast({ type: "releaseAll", reason, codes });
}

// Modo privacidad: mientras está activo NINGUNA pulsación sale del servidor (los clientes ni se enteran) y todo lo iluminado se apaga.
// El servidor sigue anotando qué teclas están pulsadas sólo para detectar el atajo.
function setPrivacy(on, reason) {
  on = !!on;
  if (runtime.privacy === on) return on;
  runtime.privacy = on;
  console.log(`[privacidad] ${on ? "ACTIVADA" : "desactivada"}${reason ? " (" + reason + ")" : ""}`);
  if (on) broadcast({ type: "releaseAll", reason: "privacidad", codes: [...down.keys()] });
  broadcast({ type: "config", config: publicConfig() });
  changed();
  return on;
}

// Entrada común a todas las fuentes de teclado (uiohook, evdev…): código físico normalizado + scancode.
function keyDown(code, scancode, rawName) {
  const now = Date.now(), st = down.get(code);
  if (st) { st.last = now; return; }                      // repetición automática: se ignora, sólo renueva el temporizador
  down.set(code, { scancode, last: now });
  if (!MOD.has(code)) { const hit = hotkeys.find((h) => matchesHotkey(h.hk, code, down)); if (hit) { swallowed.add(code); hit.run(); return; } }   // la tecla del atajo no se muestra
  if (runtime.privacy) return;
  emitKey(code, true, { scancode, rawName });
}
function keyUp(code, scancode, rawName) {
  const had = down.delete(code);
  if (swallowed.delete(code) || runtime.privacy) return;
  if (!had) {
    // Teclas que sólo envían keyup (p. ej. PrintScreen en Windows): se emite una pulsación breve.
    emitKey(code, true, { scancode, rawName, synthetic: true });
    setTimeout(() => emitKey(code, false, { scancode, rawName, synthetic: true }), 90);
    return;
  }
  emitKey(code, false, { scancode, rawName });
}
function unmappedKey(scancode, name, isDown) { if (!runtime.privacy) broadcast({ type: "unmapped", scancode, name, down: isDown }); }

// Wayland: uiohook sólo ve las apps XWayland, así que ahí se lee el teclado directamente de /dev/input (evdev).
function startEvdev() {
  const unknown = new Set();
  return createEvdevSource({
    onKey(linux, isDown) {
      const code = LINUX_TO_CODE[linux];
      if (!code) { if (!unknown.has(linux)) { unknown.add(linux); console.warn(`[teclado] código evdev sin asignar: ${linux}`); } unmappedKey(linux, null, isDown); return; }
      if (isDown) keyDown(code, linux, "evdev " + linux); else keyUp(code, linux, "evdev " + linux);
    }
  });
}

function startUiohook(warning) {
  try {
    if (process.env.NO_KEYS) throw new Error("desactivada (NO_KEYS=1)");
    const mod = require(process.env.FENRIXZ_HOOK_MODULE || "uiohook-napi");   // la variable sólo la usan las pruebas
    const { uIOhook, UiohookKey } = mod;
    const { byScancode, names } = buildTable(UiohookKey);
    const unknown = new Set();

    const resolve = (e) => {
      const code = byScancode.get(e.keycode);
      if (!code && !unknown.has(e.keycode)) { unknown.add(e.keycode); console.warn(`[teclado] scancode sin asignar: ${e.keycode} (${names.get(e.keycode) || "?"})`); }
      return code || null;
    };

    uIOhook.on("keydown", (e) => {
      const code = resolve(e);
      if (!code) { unmappedKey(e.keycode, names.get(e.keycode) || null, true); return; }
      keyDown(code, e.keycode, names.get(e.keycode) || null);
    });
    uIOhook.on("keyup", (e) => {
      const code = resolve(e);
      if (!code) { unmappedKey(e.keycode, names.get(e.keycode) || null, false); return; }
      keyUp(code, e.keycode, names.get(e.keycode) || null);
    });
    uIOhook.start();
    runtime.hook = { active: true, error: null, source: "uiohook", warning: warning || null };
    console.log("[teclado] captura global activa" + (warning ? " (limitada: " + warning + ")" : ""));
  } catch (err) {
    runtime.hook = { active: false, error: err.message, source: null, warning: null };
    console.warn("[teclado] captura global NO disponible:", err.message);
  }
  broadcast({ type: "status", hook: runtime.hook });
}

// FENRIXZ_INPUT=evdev|uiohook fuerza la fuente; por defecto evdev en Linux con Wayland y uiohook en el resto.
function startHook() {
  const forced = process.env.FENRIXZ_INPUT;
  const wayland = process.platform === "linux" && process.env.XDG_SESSION_TYPE === "wayland";
  const useEvdev = !process.env.FENRIXZ_HOOK_MODULE && !process.env.NO_KEYS && process.platform === "linux" && (forced === "evdev" || (wayland && forced !== "uiohook"));
  if (!useEvdev) { startUiohook(null); return; }
  startEvdev().then((src) => {
    runtime.hook = { active: true, error: null, source: "evdev", warning: null };
    console.log(`[teclado] captura global activa (evdev: ${src.devices().join(", ")})`);
    broadcast({ type: "status", hook: runtime.hook });
  }).catch((err) => {
    console.warn("[teclado] evdev no disponible:", err.message);
    startUiohook("Wayland: " + err.message + " Mientras tanto sólo se ven las teclas de apps XWayland.");
  });
}

// Barrido anti-teclas-pegadas + latido de sincronización para los clientes.
setInterval(() => {
  const now = Date.now();
  const limit = config.stuckKeyMs;
  if (limit > 0) {
    for (const [code, st] of down) {
      if (MOD.has(code)) continue;                           // los modificadores no generan repeticiones
      if (now - st.last > limit) {
        down.delete(code);
        console.log(`[teclado] ${code} sin actividad ${limit} ms → liberada`);
        swallowed.delete(code);
        if (!runtime.privacy) emitKey(code, false, { scancode: st.scancode, stale: true });
      }
    }
  }
  broadcast({ type: "keys", down: visibleDown() });          // los clientes apagan lo que no esté en esta lista
}, 1500);

for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { releaseAll("servidor detenido"); if (saveTimer) writeConfig(); process.exit(0); });

// OBS WebSocket: una escena asignada a un perfil lo aplica sola; las demás escenas no tocan nada.
const obs = createObsClient({
  onScene(name) {
    const m = config.obsMap.find((x) => x.scene === name);
    if (m && m.profile !== config.activeProfile) applyProfile(m.profile, `escena de OBS «${name}»`);
  },
  onStatus(s) { broadcast({ type: "obs", obs: s }); changed(); }
});
function syncObs() { obs.configure({ enabled: config.obsEnabled, host: config.obsHost, port: config.obsPort, password: config.obsPassword }); }
syncObs();

startHook();
const PORT = Number(process.env.PORT) || config.port;
server.on("error", (err) => {
  console.error(err.code === "EADDRINUSE" ? `[servidor] el puerto ${PORT} ya está en uso (¿hay otra copia abierta?). Cámbialo con PORT=… o en config.json.` : "[servidor] " + err.message);
  if (require.main === module) process.exit(1);
});
server.listen(PORT, HOST, () => {
  if (!LOCAL_ONLY) console.warn(`[seguridad] escuchando en ${HOST}: cualquiera en tu red puede ver tus pulsaciones`);
  console.log(`Overlay (OBS): http://localhost:${PORT}/`);
  console.log(`Panel:         http://localhost:${PORT}/control.html`);
});
module.exports = {
  server, setPrivacy, getPrivacy: () => runtime.privacy, getConfig: publicConfig, port: PORT, events,
  getProfiles: () => ({ active: config.activeProfile, list: config.profiles.map((p) => ({ id: p.id, name: p.name, hotkey: p.hotkey })) }),
  applyProfile: (id) => applyProfile(id, "bandeja"), getObs: () => obs.snapshot()
};   // pruebas y app de escritorio
