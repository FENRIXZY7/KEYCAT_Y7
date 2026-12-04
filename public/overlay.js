/*
 * KEYCAT Y7 · overlay.js — orquestador (Minimal Reactive Overlay)
 * Flujo de una tecla (sin cambios respecto a versiones anteriores):
 *   evento físico (global vía server.js, o local como respaldo)
 *   → código físico normalizado (KeyboardEvent.code)
 *   → FenrixzKeys.resolveKey(distribución activa, code)  [posición y tamaño propios]
 *   → iluminar EXACTAMENTE esa tecla mientras siga pulsada   (keyboard.js)
 *   → además: huellas A y B, destellos y pulso                (fx.js, sólo dibujo: no toca la detección)
 *   → keyup / releaseAll / latido del servidor → apagar
 * Micrófono: mic.js → micLevel(nivel) → boca (fx.js).
 */
(function () {
  "use strict";
  const KM = window.FenrixzKeys, NS = "http://www.w3.org/2000/svg";
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const el = (n, a, p) => { const e = document.createElementNS(NS, n); if (a) for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let cfg = { layout: "auto", autoLayout: "", fit: true, visible: true, scale: 1, x: 50, y: 50, offsetX: 0, offsetY: 0, keyboardReactions: true, animations: true,
    effects: true, particles: true, keyPopups: false, showLogo: false, rgbSpeed: 1, reactionIntensity: 1, voiceDetection: true,
    micSensitivity: 0.5, micThreshold: 0.06, fps: 60, cleanMode: false, diagnostics: false, keyLegends: true, systemLegends: true,
    pawPrints: true, mouth: true, ambientPaws: true, comboFlashes: true, typingPulse: true, ambientMinSec: 90, ambientMaxSec: 180 };
  const cleanQuery = params.get("clean") === "1";
  const forceLocal = params.get("local") === "1";
  const S = { layoutId: "tkl", comp: null, kb: null, fx: null, autoId: null, themeSig: JSON.stringify(window.FenrixzTheme.sanitize(window.FenrixzTheme.DEFAULT)) };   // themeSig: tema con el que está construida la escena
  const seen = new Set();                 // teclas observadas (modo auto)
  let hookActive = null;                  // null = aún sin saber
  let isoHint = false;

  // ───────────────────────── Escena ─────────────────────────
  const svg = $("scene");
  const isClean = () => cfg.cleanMode || cleanQuery;
  function buildScene(layoutId) {
    S.layoutId = layoutId;
    const L = KM.getLayout(layoutId), comp = KM.composition(layoutId);
    S.layout = L; S.comp = comp;
    svg.setAttribute("viewBox", `0 0 ${comp.W} ${comp.H}`);
    for (const id of ["defs", "bgLayer", "kbLayer", "topLayer", "fx"]) $(id).innerHTML = "";
    S.kb = window.FenrixzKeyboard.createKeyboard($("defs"), $("kbLayer"), $("topLayer"), L, comp, { theme: window.FenrixzFX.theme(), brand: cfg.brandName });
    S.brand = cfg.brandName;
    S.fx = window.FenrixzFX.createFX({ defs: $("defs"), back: $("bgLayer"), layer: $("fx"), comp, kb: S.kb,
      resolveId: (code) => { const r = KM.resolveKey(S.layout, code); return r ? r.key.id : null; } });
    S.fx.setConfig(cfg, isClean());
    S.kb.setLegendsVisible(cfg.keyLegends);
    applySystemLegends();
    S.logoBox = { x: comp.caseX + 6, y: comp.stage.y + 4, s: Math.min(110, comp.stage.h - 12) };   // esquina superior izquierda de la zona libre
    S.logo = el("image", { href: "assets/logo.png", x: S.logoBox.x, y: S.logoBox.y, width: S.logoBox.s, height: S.logoBox.s, opacity: 0.92, display: "none" }, $("fx"));
    downCodes.clear(); heldVisual.clear();
    applyFit(); applyLogo();
  }

  function applySystemLegends() {
    if (!cfg.systemLegends || !navigator.keyboard || !navigator.keyboard.getLayoutMap) return;
    navigator.keyboard.getLayoutMap().then((map) => {
      isoHint = map.has("IntlBackslash");
      for (const [code, ch] of map.entries()) if (ch && ch.length === 1 && S.kb) S.kb.setLegend(code, ch.toUpperCase());
    }).catch(() => {});
  }
  function applyLogo() {
    if (!S.logo) return;
    S.logo.setAttribute("display", cfg.showLogo && !isClean() ? "inline" : "none");
  }
  function applyFit() {
    if (!S.comp) return;
    $("stage").style.display = cfg.visible ? "block" : "none";
    if (cfg.fit) {
      svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      svg.style.cssText = `left:0;top:0;width:100%;height:100%;transform:translate(${cfg.offsetX}px,${cfg.offsetY}px) scale(${cfg.scale});transform-origin:50% 50%`;
    } else {
      svg.style.cssText = `left:${cfg.x}px;top:${cfg.y}px;width:${S.comp.W}px;height:${S.comp.H}px;transform:scale(${cfg.scale});transform-origin:0 0`;
    }
  }
  const wantedLayout = () => (cfg.layout === "auto" ? S.autoId || cfg.autoLayout || "tkl" : cfg.layout);   // «auto»: lo detectado ahora, si no lo último guardado, si no TKL
  /** Guarda en el servidor la distribución detectada para no empezar siempre con TKL tras reiniciar. */
  function rememberLayout(id) {
    if (params.get("offline") || cfg.autoLayout === id) return;
    fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ autoLayout: id }) }).catch(() => {});
  }
  function syncLayout() { const id = wantedLayout(); if (id !== S.layoutId || !S.kb) buildScene(id); }

  // ───────────────────────── Teclas ─────────────────────────
  const downCodes = new Map();      // código físico → instante (control de repetición)
  const heldVisual = new Map();     // id visual → Set(códigos físicos que la mantienen)
  const diag = { last: null };

  function handleKey(msg) {
    if (!cfg.keyboardReactions) return;
    const code = KM.normalizeCode(msg.code, msg.key, msg.location);
    if (!code) return;
    const now = performance.now();
    if (msg.down) {
      if (downCodes.has(code)) return;                         // repetición automática
      seen.add(code);
      downCodes.set(code, now);
      if (cfg.layout === "auto" && !KM.resolveKey(S.layout, code)) {   // tecla que esta distribución no tiene
        let id = KM.suggestLayout(seen, S.layoutId);
        if (isoHint && id === "ansi104") id = "iso105";
        if (id !== S.layoutId) { S.autoId = id; syncLayout(); downCodes.set(code, now); rememberLayout(id); }
      }
    } else {
      if (!downCodes.has(code)) return;                        // keyup sin keydown previo
      downCodes.delete(code);
    }
    const r = KM.resolveKey(S.layout, code);
    record(msg, code, r);
    if (msg.down) onPress(code, r, now); else onRelease(code, r, now);
  }

  function onPress(code, r, now) {
    if (r) {
      const id = r.key.id;
      if (!heldVisual.has(id)) heldVisual.set(id, new Set());
      heldVisual.get(id).add(code);
      S.kb.press(id);                                            // iluminación real de la tecla (sin cambios)
      S.fx.keyPress(id, code, now, downCodes);                   // huellas A+B simultáneas, destellos, pulso
      if (cfg.keyPopups && !isClean() && code !== "PrintScreen") popup(r.key);
    } else S.fx.keyPress(null, code, now, downCodes);            // tecla sin posición: sólo huella central
  }
  function onRelease(code, r, now) {
    if (!r) return;
    const id = r.key.id, set = heldVisual.get(id);
    if (set) { set.delete(code); if (!set.size) { heldVisual.delete(id); S.kb.release(id); } }
  }
  function releaseEverything() {
    downCodes.clear(); heldVisual.clear();
    if (S.kb) { S.kb.releaseAll(); S.kb.debugBox(null); }
  }
  /** Latido del servidor: apaga lo que el servidor ya no considera pulsado. */
  function reconcile(list) {
    if (!hookActive || forceLocal) return;
    const server = new Set(list);
    for (const code of [...downCodes.keys()]) if (!server.has(code)) handleKey({ code, down: false });
  }

  // Respaldo local: sólo con foco en esta ventana (el diagnóstico lo advierte).
  function localKey(e, down) {
    if (hookActive && !forceLocal) return;
    if (e.repeat) return;
    handleKey({ code: e.code, key: e.key, location: e.location, down, source: "local", scancode: null });
  }
  window.addEventListener("keydown", (e) => localKey(e, true));
  window.addEventListener("keyup", (e) => localKey(e, false));
  window.addEventListener("blur", () => { if (!hookActive || forceLocal) releaseEverything(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && (!hookActive || forceLocal)) releaseEverything(); });

  // ───────────────────────── Diagnóstico ─────────────────────────
  const hud = $("hud");
  const diagOn = () => !!(cfg.diagnostics || params.get("diag") === "1") && !isClean();
  function record(msg, code, r) {
    const k = r && r.key;
    diag.last = {
      name: k ? k.label || k.id : msg.rawName || msg.key || code, code, key: msg.key == null ? null : msg.key,
      scancode: msg.scancode == null ? null : msg.scancode, rawName: msg.rawName || null, source: msg.source || "global",
      pos: k ? { x: k.x, y: k.y, w: k.w, h: k.h, id: k.id, alias: r.alias } : null, down: !!msg.down
    };
    window.__diag = diag.last;
    if (S.kb) S.kb.debugBox(diagOn() && k && msg.down ? k.id : null);
    renderHud();
  }
  function renderHud() {
    if (!diagOn()) { hud.style.display = "none"; return; }
    hud.style.display = "block";
    const d = diag.last;
    const lines = [`DIAGNÓSTICO · ${S.layout.name}${cfg.layout === "auto" ? " (auto)" : ""}`,
      `Captura: ${hookActive && !forceLocal ? "GLOBAL (proceso auxiliar)" : "LOCAL — sólo con foco en esta ventana"}`, ""];
    if (d) {
      lines.push(`Tecla     ${d.name}`, `code      ${d.code}`, `key       ${d.key == null ? "—" : JSON.stringify(d.key)}`,
        `scancode  ${d.scancode == null ? "—" : d.scancode}${d.rawName ? " (" + d.rawName + ")" : ""}`,
        d.pos ? `posición  x=${d.pos.x}u y=${d.pos.y}u · ${d.pos.w}×${d.pos.h}u${d.pos.alias ? " (alias→" + d.pos.id + ")" : ""}` : "posición  ⚠ SIN POSICIÓN EN ESTA DISTRIBUCIÓN",
        `estado    ${d.down ? "PRESIONADA" : "LIBERADA"}`);
    } else lines.push("Pulsa cualquier tecla…");
    lines.push("", "Pulsadas: " + ([...downCodes.keys()].join(", ") || "—"));
    hud.textContent = lines.join("\n");
  }

  // ───────────────────────── Micrófono ─────────────────────────
  /** Nivel real de audio (RMS 0..1, cada ~50 ms desde mic.js o desde el panel vía WebSocket) → boca. */
  function micLevel(l) {
    if (!cfg.voiceDetection || !cfg.mouth || !S.fx || !Number.isFinite(l)) return;
    const thr = cfg.micThreshold * (1.5 - cfg.micSensitivity);     // umbral de "voz normal" (la sensibilidad lo baja/sube)
    S.fx.mic(l, performance.now(), Math.max(0.005, thr));
  }

  // ───────────────────────── Bucle principal (único) ─────────────────────────
  let lastT = 0, nextDue = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (!S.kb) return;
    // Límite de FPS real (máximo): se conserva la fase para que la media sea exacta aunque el monitor vaya a 144 Hz;
    // si la pestaña se retrasó más de un intervalo, se resincroniza.
    const interval = 1000 / clamp(cfg.fps || 60, 5, 240);
    if (t < nextDue - 1.5) return;                                                       // 1,5 ms de tolerancia por el jitter de requestAnimationFrame
    nextDue = nextDue && t - nextDue < interval ? nextDue + interval : t + interval;
    const dt = clamp((t - (lastT || t - 16)) / 1000, 0.001, 0.05); lastT = t;
    S.kb.tick(dt, t, cfg.effects, cfg.rgbSpeed || 1);
    S.fx.tick(dt, t);
  }

  // ───────────────────────── Etiquetas flotantes (opcional, apagadas por defecto) ─────────────────────────
  function popup(k) {
    const c = S.kb.center(k.id), g = el("g", { opacity: 0 }, $("fx")), T = window.FenrixzFX.theme();
    const txt = k.label || k.id, w = Math.max(30, txt.length * 9 + 14);
    el("rect", { x: -w / 2, y: -13, width: w, height: 26, rx: 7, fill: window.FenrixzTheme.hueShift("#120e1a", T.darkShift, T.darkSat), stroke: T.litGlow, "stroke-width": 2 }, g);
    el("text", { "text-anchor": "middle", y: 5, "font-family": "ui-monospace,Consolas,monospace", "font-weight": 800, "font-size": 14, fill: T.highlight }, g).textContent = txt;
    g.animate([{ opacity: 0, transform: `translate(${c.x}px,${c.top}px)` }, { opacity: 1, offset: 0.15, transform: `translate(${c.x}px,${c.top - 12}px)` }, { opacity: 0, transform: `translate(${c.x}px,${c.top - 52}px)` }], { duration: 900 }).onfinish = () => g.remove();
  }

  // ───────────────────────── Configuración y red ─────────────────────────
  function applyCfg(next) {
    const prev = cfg; cfg = Object.assign({}, cfg, next);
    if (prev.layout !== cfg.layout) { if (cfg.layout !== "auto") S.autoId = null; }
    // Tema: la paleta se lee al construir degradados y sprites, así que un cambio de colores reconstruye la escena (el layout no cambia).
    const sig = cfg.themeTokens ? JSON.stringify(cfg.themeTokens) : S.themeSig;
    if (sig !== S.themeSig) { S.themeSig = sig; window.FenrixzFX.setTheme(cfg.themeTokens); if (S.kb) buildScene(S.layoutId); }
    if (S.kb && cfg.brandName !== S.brand) buildScene(S.layoutId);   // el rótulo se dibuja al construir la escena
    syncLayout(); applyFit(); applyLogo();
    S.fx.setConfig(cfg, isClean());
    S.kb.setLegendsVisible(cfg.keyLegends);
    if (!prev.systemLegends && cfg.systemLegends) applySystemLegends();
    if (!cfg.keyboardReactions) releaseEverything();
    if (!diagOn()) S.kb.debugBox(null);
    renderHud();
  }

  let ws, retry = 500;
  function connect() {
    ws = new WebSocket(`ws://${location.host}`);
    ws.onopen = () => { retry = 500; };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      switch (m.type) {
        case "config": applyCfg(m.config); break;
        case "status": hookActive = !!m.hook.active; renderHud(); break;
        case "key": handleKey(m); break;
        case "keys": reconcile(m.down || []); break;
        case "releaseAll": releaseEverything(); renderHud(); break;
        case "unmapped": diag.last = { name: m.name || "?", code: "(sin asignar)", key: null, scancode: m.scancode, rawName: m.name, source: "global", pos: null, down: m.down }; renderHud(); break;
        case "mic": micLevel(m.level); break;
      }
    };
    ws.onclose = () => { releaseEverything(); renderHud(); setTimeout(connect, (retry = Math.min(retry * 1.6, 4000))); };   // si cae el proceso auxiliar, nada queda encendido
  }

  // API para pruebas y panel
  window.FenrixzOverlay = {
    handleKey, micLevel, releaseEverything, applyCfg,
    getState: () => ({ layout: S.layoutId, held: [...downCodes.keys()], lit: [...S.kb.keys].filter(([, s]) => s.down).map(([id]) => id), hook: hookActive }),
    keyRect: (id) => { const s = S.kb.keys.get(id); return s && { x: s.x, y: s.y, w: s.w, h: s.h }; },
    comp: () => S.comp,
    fxStats: () => S.fx.stats(),
    fxZones: () => S.fx.zones,
    forceAmbient: () => S.fx.forceAmbient()
  };

  document.body.classList.toggle("checker", params.get("bg") === "checker");
  syncLayout();
  if (!params.get("offline")) connect();
  requestAnimationFrame(frame);
  if (params.get("mic") === "1") window.startMic(micLevel).catch((e) => console.warn("mic", e));
})();
