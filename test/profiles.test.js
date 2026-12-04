// Pruebas de perfiles, temas y OBS contra el servidor real (hook de teclado y OBS simulados). Ejecutar: node test/profiles.test.js
const path = require("path"), os = require("os"), fs = require("fs");
process.env.FENRIXZ_HOOK_MODULE = path.join(__dirname, "fake-uiohook.js");
process.env.PORT = "8795";
process.env.FENRIXZ_CONFIG = path.join(os.tmpdir(), "fenrixz-profiles-test.json");
fs.rmSync(process.env.FENRIXZ_CONFIG, { force: true });
const assert = require("assert"), WebSocket = require("ws"), Theme = require("../public/theme.js");
const hook = require("./fake-uiohook.js").uIOhook, K = require("./fake-uiohook.js")._codes;
const { createFakeObs } = require("./fake-obs");
const srv = require("../server.js");
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ✔", n); } catch (e) { fail++; console.log("  ✘", n, "→", e.message); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await sleep(20); } return false; };
const B = "http://localhost:8795";
const post = async (p, body) => { const r = await fetch(B + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const cfg = async () => (await fetch(B + "/api/config")).json();
const down = (k) => hook.emit("keydown", { keycode: K[k] }), up = (k) => hook.emit("keyup", { keycode: K[k] });
const chord = async (mods, key) => { for (const m of mods) down(m); down(key); await sleep(15); up(key); for (const m of [...mods].reverse()) up(m); await sleep(25); };
const profile = (c, id) => c.profiles.find((p) => p.id === id);

(async () => {
  await sleep(300);
  const ws = new WebSocket("ws://localhost:8795"); const msgs = []; ws.on("message", (m) => msgs.push(JSON.parse(m)));
  await new Promise((r) => ws.on("open", r)); await sleep(100);

  console.log("# Estado inicial");
  await t("arranca con 3 perfiles de ejemplo con atajo, ninguno activo y el tema original", async () => {
    const c = await cfg();
    assert.deepStrictEqual(c.profiles.map((p) => [p.id, p.hotkey]), [["juego", "Ctrl+Alt+1"], ["charla", "Ctrl+Alt+2"], ["solo-teclado", "Ctrl+Alt+3"]]);
    assert.strictEqual(c.activeProfile, ""); assert.strictEqual(c.theme, "fenrixz"); assert.deepStrictEqual(c.themeTokens, Theme.sanitize(Theme.DEFAULT));
    assert.strictEqual(c.profileCycleHotkey, "");
  });
  await t("la contraseña de OBS nunca viaja: ni en /api/config ni por WebSocket (sólo «obsHasPassword»)", async () => {
    const r = await post("/api/config", { obsPassword: "SECRETO-123" }); await sleep(100);
    assert(!("obsPassword" in r.body) && r.body.obsHasPassword === true);
    assert(!JSON.stringify(await cfg()).includes("SECRETO-123"));
    assert(!JSON.stringify(msgs).includes("SECRETO-123"), "tampoco por WebSocket");
    await post("/api/config", { obsPassword: "" });
  });

  console.log("# Aplicar perfiles");
  await t("aplicar «Charla» cambia sus ajustes, lo marca activo y avisa por WebSocket", async () => {
    msgs.length = 0; const r = await post("/api/profile/apply", { id: "charla" });
    assert.strictEqual(r.body.activeProfile, "charla"); assert.strictEqual(r.body.particles, false); assert.strictEqual(r.body.comboFlashes, false); assert.strictEqual(r.body.reactionIntensity, 0.7);
    await sleep(60); const m = msgs.filter((x) => x.type === "config").at(-1); assert.strictEqual(m.config.activeProfile, "charla"); assert.strictEqual(m.config.rgbSpeed, 0.6);
  });
  await t("un perfil NO toca posición, tamaño, puerto, micrófono ni el modo privacidad", async () => {
    await post("/api/config", { x: 123, scale: 1.7, micThreshold: 0.2, privacy: true });
    await post("/api/profile/apply", { id: "juego" }); const c = await cfg();
    assert.strictEqual(c.x, 123); assert.strictEqual(c.scale, 1.7); assert.strictEqual(c.micThreshold, 0.2); assert.strictEqual(c.privacy, true);
    assert.strictEqual(c.pawPrints, true); assert.strictEqual(c.rgbSpeed, 1.5);
    await post("/api/config", { privacy: false, x: 50, scale: 1, micThreshold: 0.06 });
  });
  await t("perfil inexistente → 404 y nada cambia", async () => { const r = await post("/api/profile/apply", { id: "no-existe" }); assert.strictEqual(r.status, 404); assert.strictEqual((await cfg()).activeProfile, "juego"); });

  console.log("# Atajos de teclado");
  await t("Ctrl+Alt+3 cambia a «Solo teclado» y la tecla del atajo NO se muestra en el overlay", async () => {
    msgs.length = 0; await chord(["Ctrl", "Alt"], "3");
    assert.strictEqual((await cfg()).activeProfile, "solo-teclado"); assert.strictEqual((await cfg()).mouth, false);
    assert(!msgs.some((m) => m.type === "key" && m.code === "Digit3"), "Digit3 no debe salir del servidor");
  });
  await t("con un modificador de más (Ctrl+Alt+Shift+3) o de menos (Ctrl+3) NO dispara", async () => {
    await chord(["Ctrl", "Alt", "Shift"], "2"); await chord(["Ctrl"], "2"); assert.strictEqual((await cfg()).activeProfile, "solo-teclado");
  });
  await t("la misma tecla sin modificadores es una pulsación normal (se muestra)", async () => {
    msgs.length = 0; down("2"); up("2"); await sleep(30); assert(msgs.some((m) => m.type === "key" && m.code === "Digit2" && m.down));
  });
  await t("con el modo privacidad ACTIVO el atajo de perfil funciona y no se filtra ninguna tecla", async () => {
    await post("/api/config", { privacy: true }); msgs.length = 0;
    await chord(["Ctrl", "Alt"], "1"); assert.strictEqual((await cfg()).activeProfile, "juego"); assert(!msgs.some((m) => m.type === "key"), "ninguna tecla sale en privacidad");
    await post("/api/config", { privacy: false });
  });
  await t("«siguiente perfil»: recorre la lista en orden y da la vuelta", async () => {
    const r = await post("/api/config", { profileCycleHotkey: "ctrl + alt + 0" }); assert.strictEqual(r.body.profileCycleHotkey, "Ctrl+Alt+0");
    const seq = []; for (let i = 0; i < 4; i++) { await chord(["Ctrl", "Alt"], "0"); seq.push((await cfg()).activeProfile); }
    assert.deepStrictEqual(seq, ["charla", "solo-teclado", "juego", "charla"]);
  });
  await t("un atajo igual al de privacidad se descarta (gana la privacidad)", async () => {
    const r = await post("/api/config", { profileCycleHotkey: "Ctrl+Alt+P" }); assert.strictEqual(r.body.profileCycleHotkey, "");
    await post("/api/config", { profileCycleHotkey: "Ctrl+Alt+0" });
  });

  console.log("# Crear, editar y borrar");
  await t("guardar los ajustes actuales como perfil nuevo: id único sin acentos, queda activo", async () => {
    await post("/api/config", { particles: true, reactionIntensity: 1.9 });
    const a = await post("/api/profile/save", { name: "  Mi stream ñandú  " }); assert.strictEqual(a.status, 200);
    const p = a.body.profiles.at(-1); assert.strictEqual(p.id, "mi-stream-nandu"); assert.strictEqual(p.name, "Mi stream ñandú"); assert.strictEqual(a.body.activeProfile, p.id);
    assert.strictEqual(p.settings.reactionIntensity, 1.9); assert.strictEqual(p.settings.particles, true); assert.strictEqual(p.hotkey, "");
    for (const k of ["x", "y", "scale", "port", "micThreshold", "privacy", "obsPassword"]) assert(!(k in p.settings), k + " no debe guardarse en un perfil");
    const b = await post("/api/profile/save", { name: "Mi stream ñandú" }); assert.strictEqual(b.body.profiles.at(-1).id, "mi-stream-nandu-2");
  });
  await t("nombre vacío, sólo espacios o sólo caracteres de control → 400", async () => {
    for (const name of ["", "   ", "\u0001\u0002", null, 5]) assert.strictEqual((await post("/api/profile/save", { name })).status, 400);
  });
  await t("hay un máximo de 16 perfiles", async () => {
    let last; for (let i = 0; i < 20; i++) last = await post("/api/profile/save", { name: "extra " + i });
    assert.strictEqual(last.status, 400); assert.strictEqual((await cfg()).profiles.length, 16);
    for (const p of (await cfg()).profiles.filter((q) => q.id.startsWith("extra"))) await post("/api/profile/delete", { id: p.id });
  });
  await t("renombrar y cambiar el atajo (y el nuevo atajo funciona, el viejo ya no); limpiar con cadena vacía", async () => {
    let r = await post("/api/profile/update", { id: "charla", name: "Charla con chat", hotkey: "ctrl+shift+f5" }); assert.strictEqual(profile(r.body, "charla").name, "Charla con chat"); assert.strictEqual(profile(r.body, "charla").hotkey, "Ctrl+Shift+F5");
    await post("/api/profile/apply", { id: "juego" }); await chord(["Ctrl", "Alt"], "2"); assert.strictEqual((await cfg()).activeProfile, "juego", "el atajo viejo (Ctrl+Alt+2) ya no hace nada");
    await chord(["Ctrl", "Shift"], "F5"); assert.strictEqual((await cfg()).activeProfile, "charla", "el nuevo sí");
    r = await post("/api/profile/update", { id: "charla", hotkey: "" }); assert.strictEqual(profile(r.body, "charla").hotkey, "");
    await post("/api/profile/apply", { id: "juego" }); await chord(["Ctrl", "Shift"], "F5"); assert.strictEqual((await cfg()).activeProfile, "juego", "sin atajo no responde");
    r = await post("/api/profile/update", { id: "charla", hotkey: "Ctrl+Alt+2" }); assert.strictEqual(profile(r.body, "charla").hotkey, "Ctrl+Alt+2");
  });
  await t("atajos en conflicto → 409 con el nombre de quien lo usa; no válidos → 400", async () => {
    let r = await post("/api/profile/update", { id: "charla", hotkey: "Ctrl+Alt+1" }); assert.strictEqual(r.status, 409); assert(/Juego/.test(r.body.error));
    r = await post("/api/profile/update", { id: "charla", hotkey: "Ctrl+Alt+P" }); assert.strictEqual(r.status, 409); assert(/privacidad/.test(r.body.error));
    r = await post("/api/profile/update", { id: "charla", hotkey: "Ctrl+Alt+0" }); assert.strictEqual(r.status, 409); assert(/siguiente/.test(r.body.error));
    for (const hotkey of ["A", "Ctrl+Banana", "Ctrl+Alt+Shift+Meta+P", 5]) assert.strictEqual((await post("/api/profile/update", { id: "charla", hotkey })).status, 400, String(hotkey));
    assert.strictEqual(profile(await cfg(), "charla").hotkey, "Ctrl+Alt+2");
  });
  await t("«capturar»: sobrescribe el perfil con los ajustes de ahora", async () => {
    await post("/api/config", { rgbSpeed: 2.5, typingPulse: false });
    const r = await post("/api/profile/update", { id: "juego", capture: true }); assert.strictEqual(profile(r.body, "juego").settings.rgbSpeed, 2.5); assert.strictEqual(profile(r.body, "juego").settings.typingPulse, false);
    await post("/api/profile/apply", { id: "charla" }); await post("/api/profile/apply", { id: "juego" }); assert.strictEqual((await cfg()).rgbSpeed, 2.5);
  });
  await t("update de un id inexistente → 404; los perfiles NO se pueden inyectar por /api/config", async () => {
    assert.strictEqual((await post("/api/profile/update", { id: "x", name: "y" })).status, 404);
    const before = JSON.stringify((await cfg()).profiles);
    await post("/api/config", { profiles: [{ id: "hack", name: "hack", settings: {} }], activeProfile: "hack" });
    assert.strictEqual(JSON.stringify((await cfg()).profiles), before); assert.notStrictEqual((await cfg()).activeProfile, "hack");
  });
  await t("borrar el perfil activo deja «ninguno activo»; borrar un inexistente → 404", async () => {
    await post("/api/profile/apply", { id: "mi-stream-nandu-2" }); const r = await post("/api/profile/delete", { id: "mi-stream-nandu-2" });
    assert.strictEqual(r.body.activeProfile, ""); assert(!profile(r.body, "mi-stream-nandu-2")); assert.strictEqual((await post("/api/profile/delete", { id: "mi-stream-nandu-2" })).status, 404);
    await post("/api/profile/delete", { id: "mi-stream-nandu" });
  });
  await t("un perfil borrado ya no responde a su atajo (y antes de borrarlo sí respondía)", async () => {
    await post("/api/profile/save", { name: "Temporal" }); await post("/api/profile/update", { id: "temporal", hotkey: "Ctrl+Alt+O" });
    await post("/api/profile/apply", { id: "juego" }); await chord(["Ctrl", "Alt"], "O"); assert.strictEqual((await cfg()).activeProfile, "temporal");
    await post("/api/profile/apply", { id: "juego" }); await post("/api/profile/delete", { id: "temporal" });
    msgs.length = 0; await chord(["Ctrl", "Alt"], "O"); assert.strictEqual((await cfg()).activeProfile, "juego");
    assert(msgs.some((m) => m.type === "key" && m.code === "KeyO"), "sin perfil, la tecla vuelve a ser una pulsación normal");
  });

  console.log("# Temas");
  await t("elegir un tema predefinido: themeTokens cambia y se difunde por WebSocket", async () => {
    msgs.length = 0; const r = await post("/api/config", { theme: "oceano" });
    assert.deepStrictEqual(r.body.themeTokens, Theme.sanitize(Theme.THEMES.find((x) => x.id === "oceano").tokens)); await sleep(60);
    assert.strictEqual(msgs.filter((m) => m.type === "config").at(-1).config.themeTokens.primary, r.body.themeTokens.primary);
  });
  await t("tema desconocido o de otro tipo se rechaza (queda el anterior)", async () => {
    for (const theme of ["nope", 5, null, {}, "__proto__"]) assert.strictEqual((await post("/api/config", { theme })).body.theme, "oceano");
  });
  await t("tema «custom»: sólo se aceptan colores #RRGGBB válidos y fichas conocidas; el resto cae al original", async () => {
    const r = await post("/api/config", { theme: "custom", customTheme: { primary: "#00ff00", secondary: "javascript:alert(1)", accent: "url(#x)", darkShift: 9999, evil: "x" } });
    assert.strictEqual(r.body.themeTokens.primary, "#00FF00"); assert.strictEqual(r.body.themeTokens.secondary, Theme.DEFAULT.secondary); assert.strictEqual(r.body.themeTokens.accent, Theme.DEFAULT.accent);
    assert.strictEqual(r.body.themeTokens.darkShift, 180); assert(!("evil" in r.body.themeTokens)); assert(!("evil" in r.body.customTheme));
  });
  await t("un perfil puede incluir el tema: al aplicarlo se restaura", async () => {
    await post("/api/config", { theme: "bosque" }); await post("/api/profile/save", { name: "Verde" });
    await post("/api/config", { theme: "fenrixz" }); await post("/api/profile/apply", { id: "juego" }); assert.strictEqual((await cfg()).theme, "fenrixz");
    await post("/api/profile/apply", { id: "verde" }); assert.strictEqual((await cfg()).theme, "bosque");
    await post("/api/profile/delete", { id: "verde" }); await post("/api/config", { theme: "fenrixz" });
  });

  console.log("# OBS: escena → perfil");
  const OBS_PORT = 14456; let obs = createFakeObs({ port: OBS_PORT, current: "Juego" });
  const status = async () => (await (await fetch(B + "/api/status")).json()).obs;
  await t("activar OBS en el panel conecta y devuelve la lista de escenas (también por WebSocket)", async () => {
    msgs.length = 0;
    await post("/api/config", { obsEnabled: true, obsHost: "127.0.0.1", obsPort: OBS_PORT, obsMap: [{ scene: "Charla", profile: "charla" }, { scene: "Juego", profile: "juego" }, { scene: "Solo teclado", profile: "solo-teclado" }, { scene: "Fantasma", profile: "no-existe" }] });
    assert(await until(async () => (await status()).state === "connected")); assert.deepStrictEqual((await status()).scenes, ["Juego", "Charla", "Solo teclado"]);
    assert(msgs.some((m) => m.type === "obs" && m.obs.state === "connected"));
    assert.deepStrictEqual((await cfg()).obsMap.map((m) => m.scene), ["Charla", "Juego", "Solo teclado"], "escena con perfil inexistente descartada");
  });
  await t("al conectar aplica el perfil de la escena que ya está en directo", async () => { await post("/api/profile/apply", { id: "charla" }); await post("/api/config", { obsEnabled: false }); await post("/api/config", { obsEnabled: true }); assert(await until(async () => (await cfg()).activeProfile === "juego")); });
  await t("cambiar de escena en OBS cambia de perfil solo", async () => {
    obs.setScene("Charla"); assert(await until(async () => (await cfg()).activeProfile === "charla")); assert.strictEqual((await cfg()).particles, false);
    obs.setScene("Solo teclado"); assert(await until(async () => (await cfg()).activeProfile === "solo-teclado"));
  });
  await t("una escena SIN perfil asignado no cambia nada", async () => { obs.setScene("Pantalla de espera"); await sleep(200); assert.strictEqual((await cfg()).activeProfile, "solo-teclado"); assert.strictEqual((await status()).scene, "Pantalla de espera"); });
  await t("borrar un perfil elimina su asignación de escena", async () => { await post("/api/profile/delete", { id: "charla" }); assert(!(await cfg()).obsMap.some((m) => m.scene === "Charla")); });
  await t("host de OBS con caracteres raros se rechaza; puerto fuera de rango se recorta", async () => {
    const r = await post("/api/config", { obsHost: "evil.com/../x y", obsPort: 99999 }); assert.strictEqual(r.body.obsHost, "127.0.0.1"); assert.strictEqual(r.body.obsPort, 65535); await post("/api/config", { obsPort: OBS_PORT });
  });
  await t("desactivar OBS desconecta", async () => { await post("/api/config", { obsEnabled: false }); assert(await until(async () => (await status()).state === "disabled")); assert(await until(() => obs.st.clients.size === 0)); });
  await obs.close();
  await t("OBS con contraseña: sin ella o con otra avisa; con la correcta conecta; la contraseña no se devuelve", async () => {
    obs = createFakeObs({ port: OBS_PORT, password: "cl4ve", current: "Juego" });
    await post("/api/config", { obsEnabled: true, obsPassword: "" }); assert(await until(async () => (await status()).state === "error")); assert(/contraseña/i.test((await status()).error));
    await post("/api/config", { obsPassword: "mal" }); assert(await until(async () => /incorrecta/i.test((await status()).error || "")));
    const r = await post("/api/config", { obsPassword: "cl4ve" }); assert(await until(async () => (await status()).state === "connected")); assert(!("obsPassword" in r.body) && r.body.obsHasPassword);
    await post("/api/config", { obsEnabled: false }); await obs.close();
  });

  console.log("# Persistencia");
  await t("todo se guarda en disco con permisos 0600 (puede llevar la contraseña de OBS) y se reconstruye al leerlo", async () => {
    await post("/api/config", { obsPassword: "guardada" }); await sleep(500);
    const f = process.env.FENRIXZ_CONFIG, saved = JSON.parse(fs.readFileSync(f, "utf8"));
    assert.strictEqual(saved.obsPassword, "guardada"); assert(Array.isArray(saved.profiles) && saved.profiles.length >= 2); assert.strictEqual(saved.theme, "fenrixz"); assert("customTheme" in saved);
    if (process.platform !== "win32") assert.strictEqual(fs.statSync(f).mode & 0o777, 0o600);
    await post("/api/config", { obsPassword: "" });
  });

  ws.close(); console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
})();
