// OBS WebSocket v5 SIMULADO para las pruebas (protocolo según la especificación de obs-websocket 5.x).
// La autenticación se calcula aquí por separado (no se importa de lib/obs.js) para que la prueba sea independiente.
const crypto = require("crypto"), { WebSocketServer } = require("ws");
const b64sha = (s) => crypto.createHash("sha256").update(s).digest("base64");

function createFakeObs({ port, password = "", scenes = ["Juego", "Charla", "Solo teclado"], current = "Juego" } = {}) {
  const st = { connections: 0, identifies: [], protocols: [], current, scenes: scenes.slice(), clients: new Set() };
  const wss = new WebSocketServer({ port, host: "127.0.0.1", handleProtocols: (set) => (set.has("obswebsocket.json") ? "obswebsocket.json" : false) });
  const send = (ws, op, d) => ws.readyState === 1 && ws.send(JSON.stringify({ op, d }));
  wss.on("connection", (ws) => {
    st.connections++; st.protocols.push(ws.protocol);
    const salt = crypto.randomBytes(12).toString("base64"), challenge = crypto.randomBytes(12).toString("base64");
    ws.identified = false;
    send(ws, 0, { obsWebSocketVersion: "5.5.0", rpcVersion: 1, ...(password ? { authentication: { challenge, salt } } : {}) });
    ws.on("message", (raw) => {
      let m; try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m.op === 1) {
        st.identifies.push(m.d);
        if (password && m.d.authentication !== b64sha(b64sha(password + salt) + challenge)) return ws.close(4009, "Authentication failed.");
        ws.identified = true; st.clients.add(ws);
        send(ws, 2, { negotiatedRpcVersion: 1 });
      } else if (m.op === 6 && ws.identified) {
        const ok = (data) => send(ws, 7, { requestType: m.d.requestType, requestId: m.d.requestId, requestStatus: { result: true, code: 100 }, responseData: data });
        if (m.d.requestType === "GetSceneList") ok({ currentProgramSceneName: st.current, scenes: st.scenes.map((sceneName, i) => ({ sceneName, sceneIndex: i })) });
        else if (m.d.requestType === "GetCurrentProgramScene") ok({ sceneName: st.current, currentProgramSceneName: st.current });
        else send(ws, 7, { requestType: m.d.requestType, requestId: m.d.requestId, requestStatus: { result: false, code: 204 } });
      }
    });
    ws.on("close", () => st.clients.delete(ws));
  });
  const each = (f) => { for (const c of st.clients) f(c); };
  return {
    st,
    setScene(name) { st.current = name; each((c) => send(c, 5, { eventType: "CurrentProgramSceneChanged", eventIntent: 4, eventData: { sceneName: name } })); },
    setScenes(list) { st.scenes = list; each((c) => send(c, 5, { eventType: "SceneListChanged", eventIntent: 4, eventData: { scenes: [] } })); },
    raw(text) { each((c) => c.send(text)); },                       // para probar mensajes basura
    dropClients() { for (const c of [...wss.clients]) c.terminate(); },
    close: () => new Promise((r) => { for (const c of wss.clients) c.terminate(); wss.close(() => r()); })
  };
}
module.exports = { createFakeObs };
