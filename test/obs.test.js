// Pruebas del cliente de OBS WebSocket v5 contra un OBS simulado. Ejecutar: node test/obs.test.js
const assert = require("assert"), { createObsClient, authString } = require("../lib/obs");
const { createFakeObs } = require("./fake-obs");
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ✔", n); } catch (e) { fail++; console.log("  ✘", n, "→", e.message); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(20); } return false; };
const PORT = 14455;
const mk = () => { const scenes = [], status = []; const c = createObsClient({ onScene: (n) => scenes.push(n), onStatus: (s) => status.push(s), retryMs: [60, 120], helloTimeoutMs: 400 }); return { c, scenes, status }; };

(async () => {
  console.log("# Autenticación (fórmula de la especificación)");
  await t("authString coincide con el cálculo de referencia", () => {
    const crypto = require("crypto"), h = (s) => crypto.createHash("sha256").update(s).digest("base64");
    assert.strictEqual(authString("secreto", "SAL", "RETO"), h(h("secretoSAL") + "RETO"));
  });

  console.log("# Conexión sin contraseña");
  let obs = createFakeObs({ port: PORT });
  await t("conecta, negocia el subprotocolo y se suscribe sólo a eventos de escenas", async () => {
    const { c } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT });
    assert(await until(() => c.snapshot().state === "connected"));
    assert.strictEqual(obs.st.protocols[0], "obswebsocket.json");
    assert.strictEqual(obs.st.identifies[0].rpcVersion, 1); assert.strictEqual(obs.st.identifies[0].eventSubscriptions, 4);
    assert(!("authentication" in obs.st.identifies[0]));
    c.close();
  });
  await t("al conectar informa de la escena actual y de la lista de escenas", async () => {
    const { c, scenes } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT });
    assert(await until(() => scenes.length >= 1 && c.snapshot().scenes.length === 3));
    assert.strictEqual(scenes[0], "Juego"); assert.deepStrictEqual(c.snapshot().scenes, ["Juego", "Charla", "Solo teclado"]);
    c.close();
  });
  await t("un cambio de escena en directo avisa con su nombre", async () => {
    const { c, scenes } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT });
    await until(() => scenes.length >= 1); obs.setScene("Charla");
    assert(await until(() => scenes.includes("Charla"))); assert.strictEqual(c.snapshot().scene, "Charla"); c.close();
  });
  await t("si cambia la lista de escenas en OBS, se actualiza", async () => {
    const { c } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT });
    await until(() => c.snapshot().scenes.length === 3); obs.setScenes(["A", "B"]);
    assert(await until(() => c.snapshot().scenes.join() === "A,B")); obs.setScenes(["Juego", "Charla", "Solo teclado"]); c.close();
  });
  await t("mensajes basura y nombres de escena inválidos se ignoran sin romper nada", async () => {
    const { c, scenes } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT });
    await until(() => scenes.length >= 1); const n0 = scenes.length;
    obs.raw("no es json"); obs.raw("{}"); obs.raw(JSON.stringify({ op: 5, d: { eventType: "CurrentProgramSceneChanged", eventData: { sceneName: 42 } } }));
    obs.raw(JSON.stringify({ op: 5, d: { eventType: "CurrentProgramSceneChanged", eventData: { sceneName: "" } } })); obs.raw(JSON.stringify({ op: 99, d: {} }));
    await sleep(150); assert.strictEqual(scenes.length, n0); assert.strictEqual(c.snapshot().state, "connected");
    obs.setScene("Juego"); assert(await until(() => scenes.length === n0 + 1)); c.close();
  });
  await t("desactivar cierra la conexión y limpia el estado", async () => {
    const { c } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT }); await until(() => c.snapshot().state === "connected");
    c.configure({ enabled: false, host: "127.0.0.1", port: PORT });
    assert.strictEqual(c.snapshot().state, "disabled"); assert(await until(() => obs.st.clients.size === 0));
  });
  await t("reconecta solo si OBS corta la conexión y vuelve a informar de la escena", async () => {
    const { c, scenes } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT });
    await until(() => scenes.length >= 1); const conns = obs.st.connections, n0 = scenes.length;
    obs.dropClients();
    assert(await until(() => obs.st.connections === conns + 1 && c.snapshot().state === "connected"));
    assert(await until(() => scenes.length > n0)); c.close();
  });
  await obs.close();

  console.log("# Contraseña");
  obs = createFakeObs({ port: PORT, password: "clave-123" });
  await t("con la contraseña correcta se autentica", async () => {
    const { c } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT, password: "clave-123" });
    assert(await until(() => c.snapshot().state === "connected")); assert(obs.st.identifies.at(-1).authentication); c.close();
  });
  await t("con contraseña incorrecta: error claro y NO reintenta", async () => {
    const { c } = mk(); const before = obs.st.connections; c.configure({ enabled: true, host: "127.0.0.1", port: PORT, password: "mala" });
    assert(await until(() => c.snapshot().state === "error")); assert(/incorrecta/i.test(c.snapshot().error));
    await sleep(500); assert.strictEqual(obs.st.connections, before + 1); c.close();
  });
  await t("sin contraseña cuando OBS la pide: error claro y NO reintenta; al escribirla conecta", async () => {
    const { c } = mk(); const before = obs.st.connections; c.configure({ enabled: true, host: "127.0.0.1", port: PORT, password: "" });
    assert(await until(() => c.snapshot().state === "error")); assert(/contraseña/i.test(c.snapshot().error));
    await sleep(400); assert.strictEqual(obs.st.connections, before + 1);
    c.configure({ enabled: true, host: "127.0.0.1", port: PORT, password: "clave-123" });
    assert(await until(() => c.snapshot().state === "connected")); c.close();
  });
  await obs.close();

  console.log("# OBS apagado o inalcanzable");
  await t("sin OBS escuchando: queda «conectando» con un mensaje útil y conecta cuando OBS aparece", async () => {
    const { c } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT });
    assert(await until(() => c.snapshot().state === "connecting" && /WebSocket/.test(c.snapshot().error || "")));
    obs = createFakeObs({ port: PORT });
    assert(await until(() => c.snapshot().state === "connected", 4000)); c.close(); await obs.close();
  });
  await t("un servidor que no habla OBS (no manda Hello) se descarta por tiempo y se reintenta", async () => {
    const { WebSocketServer } = require("ws"); const w = new WebSocketServer({ port: PORT, host: "127.0.0.1", handleProtocols: () => "obswebsocket.json" }); let n = 0; w.on("connection", () => n++);
    const { c } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT });
    assert(await until(() => n >= 2, 3000)); assert.notStrictEqual(c.snapshot().state, "connected"); c.close(); for (const x of w.clients) x.terminate(); await new Promise((r) => w.close(r));
  });
  await t("configurar dos veces igual no abre conexiones nuevas", async () => {
    obs = createFakeObs({ port: PORT }); const { c } = mk(); c.configure({ enabled: true, host: "127.0.0.1", port: PORT });
    await until(() => c.snapshot().state === "connected"); const n = obs.st.connections;
    c.configure({ enabled: true, host: "127.0.0.1", port: PORT }); c.configure({ enabled: true, host: "127.0.0.1", port: PORT }); await sleep(200);
    assert.strictEqual(obs.st.connections, n); c.close(); await obs.close();
  });
  console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
})();
