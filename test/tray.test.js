// Menú de la bandeja de la app de escritorio, con un «electron» simulado: perfiles, privacidad y estado de OBS. Ejecutar: node test/tray.test.js
const path = require("path"), os = require("os"), fs = require("fs"), Module = require("module"), assert = require("assert");
process.env.PORT = "8799"; process.env.FENRIXZ_HOOK_MODULE = path.join(__dirname, "fake-uiohook.js");
process.env.FENRIXZ_CONFIG = path.join(os.tmpdir(), "fenrixz-tray-test.json"); fs.rmSync(process.env.FENRIXZ_CONFIG, { force: true });
let menu = null, tooltip = "";
const electron = {
  app: { requestSingleInstanceLock: () => true, getPath: () => os.tmpdir(), whenReady: () => Promise.resolve(), on() {}, quit() {}, getLoginItemSettings: () => ({ openAtLogin: false }), setLoginItemSettings() {} },
  Tray: class { constructor() {} on() {} setContextMenu(m) { menu = m; } setToolTip(t) { tooltip = t; } },
  Menu: { buildFromTemplate: (t) => t }, BrowserWindow: class { loadURL() {} on() {} show() {} focus() {} }, clipboard: { writeText() {} },
  nativeImage: { createFromPath: () => ({}) }, session: { defaultSession: { setPermissionRequestHandler() {} } }, dialog: { showErrorBox() {} }
};
const orig = Module._load; Module._load = function (req, ...a) { return req === "electron" ? electron : orig.call(this, req, ...a); };
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ✔", n); } catch (e) { fail++; console.log("  ✘", n, "→", e.message); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const find = (label) => menu.find((i) => i.label && i.label.startsWith(label));
(async () => {
  process.argv.push("--hidden"); require("../electron/main.js"); await sleep(400);
  const srv = require("../server.js");
  await t("el menú tiene un submenú «Perfil» con un radio por perfil y su atajo; ninguno marcado al principio", () => {
    const sub = find("Perfil").submenu; assert.deepStrictEqual(sub.map((i) => i.label), ["Juego\tCtrl+Alt+1", "Charla\tCtrl+Alt+2", "Solo teclado\tCtrl+Alt+3"]);
    assert(sub.every((i) => i.type === "radio" && i.checked === false));
  });
  await t("sin OBS activo no aparece la línea de estado de OBS", () => assert(!find("OBS")));
  await t("elegir un perfil en la bandeja lo aplica y el menú marca el nuevo", async () => {
    find("Perfil").submenu[1].click(); await sleep(250);
    assert.strictEqual(srv.getConfig().activeProfile, "charla"); assert.deepStrictEqual(find("Perfil").submenu.map((i) => i.checked), [false, true, false]);
  });
  await t("un cambio de perfil por otra vía (atajo, panel, OBS) reconstruye el menú solo", async () => {
    srv.applyProfile("solo-teclado"); await sleep(250); assert.deepStrictEqual(find("Perfil").submenu.map((i) => i.checked), [false, false, true]);
  });
  await t("el modo privacidad (también por atajo) actualiza la casilla y el tooltip", async () => {
    srv.setPrivacy(true, "test"); await sleep(250); assert.strictEqual(find("Modo privacidad").checked, true); assert(/ACTIVA/.test(tooltip));
    srv.setPrivacy(false, "test"); await sleep(250); assert.strictEqual(find("Modo privacidad").checked, false);
  });
  await t("si OBS está activado el menú muestra su estado (no clicable)", async () => {
    await fetch("http://localhost:8799/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ obsEnabled: true, obsPort: 14999 }) }); await sleep(400);
    const o = find("OBS"); assert(o && o.enabled === false && /OBS:/.test(o.label), o && o.label);
    await fetch("http://localhost:8799/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ obsEnabled: false }) }); await sleep(300); assert(!find("OBS"));
  });
  console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
})();
