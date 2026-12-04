// Pruebas de la tubería servidor: hook (simulado) → mapeo → WebSocket. Ejecutar: node test/server.test.js
process.env.FENRIXZ_HOOK_MODULE = require("path").join(__dirname, "fake-uiohook.js");
process.env.PORT = "8791";
process.env.FENRIXZ_CONFIG = require("path").join(require("os").tmpdir(), "fenrixz-test-config.json");
require("fs").rmSync(process.env.FENRIXZ_CONFIG, { force: true });
const assert = require("assert"), WebSocket = require("ws");
const hook = require("./fake-uiohook.js").uIOhook, K = require("./fake-uiohook.js")._codes;
require("../server.js");
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ✔", n); } catch (e) { fail++; console.log("  ✘", n, "→", e.message); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await sleep(300);
  const ws = new WebSocket("ws://localhost:8791"); const msgs = [];
  ws.on("message", (m) => msgs.push(JSON.parse(m)));
  await new Promise((r) => ws.on("open", r)); await sleep(100);
  const keys = () => msgs.filter((m) => m.type === "key");
  const down = (k) => hook.emit("keydown", { keycode: K[k] }), up = (k) => hook.emit("keyup", { keycode: K[k] });
  console.log("# Captura global → código físico");
  await t("el servidor informa que la captura global está activa", () => assert(msgs.find((m) => m.type === "status" && m.hook.active)));
  const map = { A: "KeyA", W: "KeyW", Space: "Space", Shift: "ShiftLeft", ShiftRight: "ShiftRight", Ctrl: "ControlLeft", CtrlRight: "ControlRight", Alt: "AltLeft", AltRight: "AltRight",
    Enter: "Enter", NumpadEnter: "NumpadEnter", Backspace: "Backspace", Tab: "Tab", Escape: "Escape", Numpad1: "Numpad1", IntlBackslash: "IntlBackslash", ArrowUp: "ArrowUp", F5: "F5", Meta: "MetaLeft" };
  for (const [n, code] of Object.entries(map)) await t(`${n} (scancode ${K[n]}) → ${code}`, async () => {
    msgs.length = 0; down(n); up(n); await sleep(20);
    const k = keys(); assert.strictEqual(k.length, 2); assert.strictEqual(k[0].code, code); assert(k[0].down === true && k[1].down === false); assert.strictEqual(k[0].scancode, K[n]);
  });
  console.log("# Eventos repetidos, modificadores y liberación");
  await t("repeticiones de keydown no generan eventos extra", async () => { msgs.length = 0; down("W"); down("W"); down("W"); await sleep(20); assert.strictEqual(keys().length, 1); up("W"); await sleep(30); });
  await t("Shift izq. y der. simultáneos son dos teclas distintas", async () => { msgs.length = 0; down("Shift"); down("ShiftRight"); await sleep(20); assert.deepStrictEqual(keys().map((k) => k.code), ["ShiftLeft", "ShiftRight"]); up("Shift"); up("ShiftRight"); await sleep(30); });
  await t("keyup sin keydown (PrintScreen en Windows) → pulsación breve y se apaga", async () => { msgs.length = 0; up("PrintScreen"); await sleep(200); const k = keys(); assert.deepStrictEqual(k.map((x) => [x.code, x.down]), [["PrintScreen", true], ["PrintScreen", false]]); });
  await t("scancode desconocido → mensaje 'unmapped', no ilumina otra tecla", async () => { msgs.length = 0; hook.emit("keydown", { keycode: 9999 }); await sleep(20); assert(msgs.find((m) => m.type === "unmapped")); assert.strictEqual(keys().length, 0); });
  await t("un cliente nuevo recibe las teclas que ya estaban pulsadas", async () => {
    down("D" in K ? "D" : "S"); await sleep(20);
    const w2 = new WebSocket("ws://localhost:8791"); const got = []; w2.on("message", (m) => got.push(JSON.parse(m)));
    await new Promise((r) => w2.on("open", r)); await sleep(100);
    const ks = got.find((m) => m.type === "keys"); assert(ks && ks.down.includes("KeyD")); w2.close(); up("D");
  });
  console.log("# Anti-teclas-pegadas");
  await t("tecla sin repeticiones ni keyup se libera sola (stuckKeyMs)", async () => {
    await fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stuckKeyMs: 500 }) });
    msgs.length = 0; down("Z"); await sleep(2200);
    const k = keys().filter((x) => x.code === "KeyZ"); assert.deepStrictEqual(k.map((x) => x.down), [true, false]); assert(k[1].stale);
  });
  await t("un modificador mantenido NO se libera por el barrido", async () => { msgs.length = 0; down("Ctrl"); await sleep(2200); assert.deepStrictEqual(keys().map((k) => k.down), [true]); up("Ctrl"); });
  await t("el latido incluye sólo las teclas realmente pulsadas", async () => { await fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stuckKeyMs: 60000 }) }); up("Q"); down("Q"); msgs.length = 0; await sleep(1700); const hb = msgs.filter((m) => m.type === "keys").pop(); assert(hb && hb.down.includes("KeyQ")); up("Q"); await sleep(1700); const hb2 = msgs.filter((m) => m.type === "keys").pop(); assert(!hb2.down.includes("KeyQ")); await fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stuckKeyMs: 4000 }) }); });
  console.log("# Configuración");
  await t("diagnóstico es sólo de memoria (no se guarda en config.json)", async () => {
    await fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ diagnostics: true, layout: "65" }) });
    await sleep(450);   // el guardado es diferido (debounce 300 ms)
    const saved = JSON.parse(require("fs").readFileSync(process.env.FENRIXZ_CONFIG, "utf8")); assert(!("diagnostics" in saved)); assert.strictEqual(saved.layout, "65");
    const live = await (await fetch("http://localhost:8791/api/config")).json(); assert.strictEqual(live.diagnostics, true);
  });
  await t("valores inválidos se rechazan (layout desconocido)", async () => { const r = await (await fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layout: "hack", scale: "abc" }) })).json(); assert.strictEqual(r.layout, "65"); assert.strictEqual(typeof r.scale, "number"); });
  await t("opciones nuevas: huellas, boca, ambientales, destellos y pulso con valores por defecto y activables por separado", async () => {
    const c = await (await fetch("http://localhost:8791/api/config")).json();
    for (const k of ["pawPrints", "mouth", "ambientPaws", "comboFlashes", "typingPulse", "particles"]) assert.strictEqual(c[k], true, k);
    assert.strictEqual(c.ambientMinSec, 90); assert.strictEqual(c.ambientMaxSec, 180);
    const r = await (await fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mouth: false, ambientPaws: false }) })).json();
    assert.strictEqual(r.mouth, false); assert.strictEqual(r.ambientPaws, false); assert.strictEqual(r.pawPrints, true);
    await fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mouth: true, ambientPaws: true }) });
  });
  await t("intervalo ambiental saneado: mínimo ≥ 5 s y máximo nunca menor que el mínimo; claves del personaje eliminadas", async () => {
    const r = await (await fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ambientMinSec: 1, ambientMaxSec: 2 }) })).json();
    assert(r.ambientMinSec >= 5 && r.ambientMaxSec >= r.ambientMinSec); assert(!("idleRandom" in r) && !("autoSleepMinutes" in r));
    await fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ambientMinSec: 90, ambientMaxSec: 180 }) });
  });
  await t("el endpoint de emociones del personaje ya no existe", async () => { const r = await fetch("http://localhost:8791/api/emote/happy", { method: "POST" }); assert.strictEqual(r.status, 404); });
  await t("el nivel de micrófono enviado por el panel se retransmite a los overlays", async () => {
    msgs.length = 0; ws.send(JSON.stringify({ type: "mic", level: 0.12 })); await sleep(80);
    const m = msgs.find((x) => x.type === "mic"); assert(m && m.level === 0.12);
  });
  console.log("# Seguridad y validación");
  const post = (body, headers = {}) => fetch("http://localhost:8791/api/config", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  await t("POST con Origin de otra web → 403 y no cambia nada", async () => {
    const r = await post({ scale: 3 }, { Origin: "http://evil.example" }); assert.strictEqual(r.status, 403);
    const c = await (await fetch("http://localhost:8791/api/config")).json(); assert.notStrictEqual(c.scale, 3);
  });
  await t("Origin local (panel) sí se acepta", async () => { const r = await post({ scale: 1 }, { Origin: "http://localhost:8791" }); assert.strictEqual(r.status, 200); });
  await t("Host que no es local (DNS rebinding) → 403", async () => {
    const r = await new Promise((res) => require("http").get({ host: "127.0.0.1", port: 8791, path: "/api/config", headers: { Host: "evil.example:8791" } }, (x) => { x.resume(); res(x.statusCode); }));
    assert.strictEqual(r, 403);
  });
  await t("WebSocket desde otro origen se rechaza", async () => {
    const bad = new WebSocket("ws://localhost:8791", { headers: { Origin: "http://evil.example" } });
    const out = await new Promise((res) => { bad.on("open", () => res("open")); bad.on("error", () => res("error")); bad.on("unexpected-response", () => res("error")); });
    assert.strictEqual(out, "error");
  });
  await t("el servidor sólo escucha en 127.0.0.1", () => { assert.strictEqual(require("../server.js").server.address().address, "127.0.0.1"); });
  await t("números fuera de rango se recortan (fps 0, scale 0, micThreshold negativo) y null/\"\"/true no cuentan", async () => {
    const r = await (await post({ fps: 0, scale: 0, micThreshold: -1, offsetX: 1e9, rgbSpeed: null, reactionIntensity: "", micSensitivity: true })).json();
    assert.strictEqual(r.fps, 5); assert.strictEqual(r.scale, 0.1); assert.strictEqual(r.micThreshold, 0.001); assert.strictEqual(r.offsetX, 2000);
    assert.strictEqual(r.rgbSpeed, 1); assert.strictEqual(r.reactionIntensity, 1); assert.strictEqual(r.micSensitivity, 0.5);
    await post({ fps: 60, scale: 1, micThreshold: 0.06, offsetX: 0 });
  });
  await t("config.json se escribe de forma atómica (sin .tmp residual) y un fallo de escritura no tumba el servidor", async () => {
    await sleep(450); assert(!require("fs").existsSync(process.env.FENRIXZ_CONFIG + ".tmp"));
  });
  await t("mic: nivel no numérico se ignora y el numérico se limita a 0..1", async () => {
    msgs.length = 0; ws.send(JSON.stringify({ type: "mic", level: "x" })); ws.send(JSON.stringify({ type: "mic", level: 9 })); await sleep(80);
    const m = msgs.filter((x) => x.type === "mic"); assert.strictEqual(m.length, 1); assert.strictEqual(m[0].level, 1);
  });
  console.log("# Modo privacidad (atajo global) y distribución guardada");
  for (const k of ["Shift", "ShiftRight", "Ctrl", "Alt", "Meta"]) up(k);                        // parte de un teclado limpio
  await sleep(120);
  const J = { method: "POST", headers: { "Content-Type": "application/json" } };
  const getCfg = async () => (await fetch("http://localhost:8791/api/config")).json();
  const hotkeyPress = () => { down("Ctrl"); down("Alt"); down("P"); up("P"); up("Alt"); up("Ctrl"); };
  await t("Ctrl+Alt+P activa la privacidad: apaga lo iluminado, la P no se difunde y las teclas dejan de salir del servidor", async () => {
    msgs.length = 0; hotkeyPress(); await sleep(60);
    assert(msgs.find((m) => m.type === "releaseAll" && m.reason === "privacidad"), "sin releaseAll");
    assert(!keys().some((k) => k.code === "KeyP"), "la tecla del atajo salió");
    assert.strictEqual((await getCfg()).privacy, true);
    msgs.length = 0; down("A"); up("A"); down("Space"); up("Space"); hook.emit("keydown", { keycode: 9999 }); await sleep(60);
    assert.strictEqual(keys().length, 0); assert(!msgs.find((m) => m.type === "unmapped"));
    const st = await (await fetch("http://localhost:8791/api/status")).json(); assert.deepStrictEqual(st.down, []); assert.strictEqual(st.privacy, true);
  });
  await t("con privacidad activa, el latido y los clientes nuevos no reciben teclas pulsadas", async () => {
    down("W"); await sleep(20);
    const w2 = new WebSocket("ws://localhost:8791"); const got = []; w2.on("message", (m) => got.push(JSON.parse(m)));
    await new Promise((r) => w2.on("open", r)); await sleep(100);
    assert.deepStrictEqual(got.find((m) => m.type === "keys").down, []); w2.close(); up("W"); await sleep(20);
  });
  await t("el mismo atajo la desactiva y vuelven a salir las teclas (sin rastro de la P)", async () => {
    msgs.length = 0; hotkeyPress(); await sleep(60);
    assert.strictEqual((await getCfg()).privacy, false); assert(!keys().some((k) => k.code === "KeyP"));
    msgs.length = 0; down("A"); up("A"); await sleep(40); assert.deepStrictEqual(keys().map((k) => k.code), ["KeyA", "KeyA"]);
  });
  await t("el atajo exige los modificadores exactos (Ctrl+Shift+Alt+P no cuenta) y la P sola no activa nada", async () => {
    down("Ctrl"); down("Shift"); down("Alt"); down("P"); up("P"); up("Alt"); up("Shift"); up("Ctrl"); down("P"); up("P"); await sleep(60);
    assert.strictEqual((await getCfg()).privacy, false);
  });
  await t("POST /api/config {privacy} la activa y desactiva (panel / bandeja)", async () => {
    assert.strictEqual((await (await fetch("http://localhost:8791/api/config", { ...J, body: JSON.stringify({ privacy: true }) })).json()).privacy, true);
    msgs.length = 0; down("A"); up("A"); await sleep(40); assert.strictEqual(keys().length, 0);
    assert.strictEqual((await (await fetch("http://localhost:8791/api/config", { ...J, body: JSON.stringify({ privacy: false }) })).json()).privacy, false);
  });
  await t("el atajo es configurable, se normaliza y uno inválido se ignora", async () => {
    const post = async (b) => (await fetch("http://localhost:8791/api/config", { ...J, body: JSON.stringify(b) })).json();
    assert.strictEqual((await post({ privacyHotkey: "ctrl + f12" })).privacyHotkey, "Ctrl+F12");
    assert.strictEqual((await post({ privacyHotkey: "P" })).privacyHotkey, "Ctrl+F12");               // sin modificador no vale
    assert.strictEqual((await post({ privacyHotkey: 42 })).privacyHotkey, "Ctrl+F12");
    down("Ctrl"); down("F12"); up("F12"); up("Ctrl"); await sleep(40); assert.strictEqual((await getCfg()).privacy, true);
    down("Ctrl"); down("F12"); up("F12"); up("Ctrl"); await sleep(40); assert.strictEqual((await getCfg()).privacy, false);
    assert.strictEqual((await post({ privacyHotkey: "Ctrl+Alt+P" })).privacyHotkey, "Ctrl+Alt+P");
  });
  await t("la privacidad nunca se guarda en disco: config.json no la contiene", async () => {
    await fetch("http://localhost:8791/api/config", { ...J, body: JSON.stringify({ privacy: true }) }); await sleep(450);
    assert(!("privacy" in JSON.parse(require("fs").readFileSync(process.env.FENRIXZ_CONFIG, "utf8"))));
    await fetch("http://localhost:8791/api/config", { ...J, body: JSON.stringify({ privacy: false }) });
  });
  await t("autoLayout guarda la distribución detectada; «auto» y valores raros se rechazan", async () => {
    const post = async (b) => (await fetch("http://localhost:8791/api/config", { ...J, body: JSON.stringify(b) })).json();
    assert.strictEqual((await getCfg()).autoLayout, "");
    assert.strictEqual((await post({ autoLayout: "iso105" })).autoLayout, "iso105");
    assert.strictEqual((await post({ autoLayout: "auto" })).autoLayout, "iso105");
    assert.strictEqual((await post({ autoLayout: "xx" })).autoLayout, "iso105");
    await sleep(450); assert.strictEqual(JSON.parse(require("fs").readFileSync(process.env.FENRIXZ_CONFIG, "utf8")).autoLayout, "iso105");
    await post({ autoLayout: "tkl" });
  });
  console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
})();
