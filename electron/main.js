// FENRIXZ Y7 · app de escritorio (Electron): arranca el servidor dentro de la app, icono en la bandeja y panel en una ventana.
if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = "16";   // cada teclado evdev ocupa un hilo
const { app, Tray, Menu, BrowserWindow, clipboard, nativeImage, session, dialog } = require("electron");
const path = require("path");

if (!app.requestSingleInstanceLock()) { app.quit(); return; }

let tray = null, win = null, srv = null, menuTimer = null;

// La config va a la carpeta de datos del usuario (el directorio de la app es de sólo lectura al instalarla).
process.env.FENRIXZ_CONFIG = process.env.FENRIXZ_CONFIG || path.join(app.getPath("userData"), "config.json");

function openPanel() {
  if (win) { win.show(); win.focus(); return; }
  win = new BrowserWindow({
    width: 1100, height: 900, title: "FENRIXZ Y7 · Panel", icon: path.join(__dirname, "icon.png"), autoHideMenuBar: true,
    webPreferences: { backgroundThrottling: false }                      // el micrófono del panel sigue midiendo aunque la ventana quede oculta
  });
  win.loadURL(`http://localhost:${srv.port}/control.html`);
  win.on("close", (e) => { if (!app.isQuitting) { e.preventDefault(); win.hide(); } });   // cerrar = ocultar; el overlay sigue funcionando
  win.on("closed", () => { win = null; });
}

function buildMenu() {
  const items = [
    { label: "Abrir panel", click: openPanel },
    { label: "Copiar URL para OBS", click: () => clipboard.writeText(`http://localhost:${srv.port}/`) },
    { type: "separator" },
    { label: "Modo privacidad (no mostrar teclas)", type: "checkbox", checked: srv.getPrivacy(), click: (m) => srv.setPrivacy(m.checked, "bandeja") }
  ];
  const prof = srv.getProfiles();                                         // perfiles: un radio por perfil (con su atajo) y, si OBS está activo, su estado
  if (prof.list.length) items.push({ label: "Perfil", submenu: prof.list.map((p) => ({ label: p.hotkey ? `${p.name}\t${p.hotkey}` : p.name, type: "radio", checked: p.id === prof.active, click: () => srv.applyProfile(p.id) })) });
  const obs = srv.getObs();
  if (obs.state !== "disabled") items.push({ label: obs.state === "connected" ? `OBS: conectado${obs.scene ? " · " + obs.scene : ""}` : obs.state === "error" ? "OBS: error (ver panel)" : "OBS: conectando…", enabled: false });
  if (process.platform !== "linux") {                                    // Electron no gestiona el autoarranque en Linux
    items.push({ label: "Iniciar con el sistema", type: "checkbox", checked: app.getLoginItemSettings().openAtLogin, click: (m) => app.setLoginItemSettings({ openAtLogin: m.checked }) });
  }
  items.push({ type: "separator" }, { label: "Salir", click: () => { app.isQuitting = true; app.quit(); } });
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.setToolTip(srv.getPrivacy() ? "FENRIXZ Y7 · privacidad ACTIVA" : "FENRIXZ Y7");
}

app.on("second-instance", () => openPanel());
app.on("window-all-closed", () => { /* sigue en la bandeja */ });
app.on("before-quit", () => { app.isQuitting = true; });

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === "media" && /^http:\/\/localhost:/.test(wc.getURL())));   // micrófono sólo para el panel local
  srv = require("../server.js");
  srv.server.on("error", (err) => {
    dialog.showErrorBox("FENRIXZ Y7", err.code === "EADDRINUSE" ? `El puerto ${srv.port} ya está en uso (¿hay otra copia abierta?).` : err.message);
    app.isQuitting = true; app.quit();
  });
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "tray.png")));
  tray.on("click", openPanel);
  buildMenu();
  srv.events.on("change", () => { clearTimeout(menuTimer); menuTimer = setTimeout(buildMenu, 100); });   // privacidad (también por atajo), perfiles y OBS reconstruyen el menú
  if (!process.argv.includes("--hidden")) openPanel();
});
