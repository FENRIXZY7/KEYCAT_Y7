/*
 * FENRIXZ Y7 · lib/obs.js — cliente mínimo de OBS WebSocket v5 (el que trae OBS Studio 28+ de serie).
 * Sólo necesita saber qué escena está en directo: se suscribe a los eventos de escenas y avisa con onScene(nombre).
 * Protocolo: subprotocolo «obswebsocket.json»; Hello(0) → Identify(1) → Identified(2); Event(5); Request(6) → RequestResponse(7).
 * Autenticación (si OBS tiene contraseña): secret = base64(sha256(contraseña + salt)); respuesta = base64(sha256(secret + challenge)).
 * Reconecta solo con espera creciente; un fallo de contraseña NO reintenta (no tiene sentido y bloquearía el servidor de OBS a golpes).
 */
const crypto = require("crypto");
const WebSocket = require("ws");

const sha256b64 = (s) => crypto.createHash("sha256").update(s).digest("base64");
const authString = (password, salt, challenge) => sha256b64(sha256b64(password + salt) + challenge);
const SCENES_EVENTS = 1 << 2;                      // categoría «Scenes» de eventSubscriptions
const AUTH_FAILED = 4009;                          // código de cierre de OBS cuando la contraseña no es válida
const nameOk = (s) => typeof s === "string" && s.length > 0 && s.length <= 256;

function friendly(err) {
  if (err && err.code === "ECONNREFUSED") return "OBS no responde: ¿está abierto y con el servidor WebSocket activado (Herramientas → Ajustes del servidor WebSocket)?";
  if (err && err.code === "ENOTFOUND") return "No se encuentra el equipo indicado.";
  return (err && err.message) || "error de conexión";
}

function createObsClient(opts = {}) {
  const { onScene = () => {}, onStatus = () => {}, WS = WebSocket, retryMs = [1500, 3000, 6000, 10000], helloTimeoutMs = 5000 } = opts;
  let params = { enabled: false, host: "127.0.0.1", port: 4455, password: "" };
  let ws = null, gen = 0, retryTimer = null, helloTimer = null, attempt = 0, reqId = 0;
  const pending = new Map();
  const state = { state: "disabled", error: null, scene: null, scenes: [], version: null };
  const snapshot = () => ({ state: state.state, error: state.error, scene: state.scene, scenes: state.scenes.slice(), version: state.version });
  const set = (patch) => { Object.assign(state, patch); onStatus(snapshot()); };

  function teardown() {
    gen++; clearTimeout(retryTimer); clearTimeout(helloTimer); retryTimer = helloTimer = null; pending.clear();
    if (ws) { const s = ws; ws = null; try { s.removeAllListeners(); s.on("error", () => {}); s.terminate(); } catch {} }
  }
  function request(type) {
    if (!ws || ws.readyState !== 1) return;
    const id = "r" + ++reqId; pending.set(id, type);
    ws.send(JSON.stringify({ op: 6, d: { requestType: type, requestId: id } }));
  }
  function scheduleRetry(my, why) {
    if (my !== gen) return;
    set({ state: "connecting", error: why || state.error, scene: null });
    const wait = retryMs[Math.min(attempt, retryMs.length - 1)]; attempt++;
    retryTimer = setTimeout(() => { if (my === gen) connect(); }, wait);
  }

  function connect() {
    const my = ++gen; let lastErr = null, permanent = false;
    set({ state: "connecting", error: attempt ? state.error : null });
    let sock;
    try { sock = new WS(`ws://${params.host}:${params.port}`, "obswebsocket.json", { handshakeTimeout: 4000, maxPayload: 1 << 20 }); }
    catch (e) { scheduleRetry(my, friendly(e)); return; }
    ws = sock;
    helloTimer = setTimeout(() => { if (my === gen) { lastErr = lastErr || "OBS no respondió al saludo (¿es OBS WebSocket 5?)"; try { sock.terminate(); } catch {} } }, helloTimeoutMs);

    sock.on("error", (err) => { if (my === gen) lastErr = friendly(err); });
    sock.on("close", (code) => {
      if (my !== gen) return;
      clearTimeout(helloTimer); ws = null; pending.clear();
      if (code === AUTH_FAILED) { set({ state: "error", error: "Contraseña de OBS incorrecta.", scene: null }); return; }
      if (permanent) return;
      scheduleRetry(my, lastErr || state.error || "Conexión con OBS cerrada");
    });
    sock.on("message", (raw) => {
      if (my !== gen) return;
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      if (!m || typeof m !== "object" || !m.d || typeof m.d !== "object") return;
      switch (m.op) {
        case 0: {                                                           // Hello
          clearTimeout(helloTimer);
          const d = { rpcVersion: 1, eventSubscriptions: SCENES_EVENTS };
          if (m.d.authentication) {
            const a = m.d.authentication;
            if (!params.password) { permanent = true; set({ state: "error", error: "OBS pide contraseña: escríbela aquí.", scene: null }); try { sock.close(); } catch {} return; }
            if (typeof a.salt !== "string" || typeof a.challenge !== "string") return;
            d.authentication = authString(params.password, a.salt, a.challenge);
          }
          sock.send(JSON.stringify({ op: 1, d }));
          break;
        }
        case 2:                                                             // Identified: ya estamos dentro
          attempt = 0; set({ state: "connected", error: null, version: typeof m.d.negotiatedRpcVersion === "number" ? m.d.negotiatedRpcVersion : null });
          request("GetSceneList"); request("GetCurrentProgramScene");
          break;
        case 5: {                                                           // Event
          const ev = m.d.eventType, data = m.d.eventData || {};
          if (ev === "CurrentProgramSceneChanged" && nameOk(data.sceneName)) { set({ scene: data.sceneName }); onScene(data.sceneName); }
          else if (ev === "SceneListChanged" || ev === "SceneCreated" || ev === "SceneRemoved" || ev === "SceneNameChanged") request("GetSceneList");
          break;
        }
        case 7: {                                                           // RequestResponse
          const type = pending.get(m.d.requestId); pending.delete(m.d.requestId);
          if (!type || !m.d.requestStatus || !m.d.requestStatus.result) return;
          const r = m.d.responseData || {};
          if (type === "GetSceneList" && Array.isArray(r.scenes)) set({ scenes: r.scenes.map((s) => s && s.sceneName).filter(nameOk).slice(0, 200) });
          else if (type === "GetCurrentProgramScene") { const n = nameOk(r.sceneName) ? r.sceneName : r.currentProgramSceneName; if (nameOk(n)) { set({ scene: n }); onScene(n); } }
          break;
        }
      }
    });
  }

  /** Aplica la configuración: si cambió algo relevante reconecta; si se desactiva, cierra. */
  function configure(p) {
    const next = { enabled: !!p.enabled, host: String(p.host || "127.0.0.1"), port: Number(p.port) || 4455, password: String(p.password || "") };
    const same = next.enabled === params.enabled && next.host === params.host && next.port === params.port && next.password === params.password;
    params = next;
    if (same && (ws || retryTimer || !next.enabled || state.state === "error")) return;
    teardown(); attempt = 0;
    if (!next.enabled) { set({ state: "disabled", error: null, scene: null, scenes: [], version: null }); return; }
    set({ state: "connecting", error: null, scene: null, scenes: [] });
    connect();
  }
  return { configure, close: () => configure({ ...params, enabled: false }), snapshot };
}

module.exports = { createObsClient, authString };
