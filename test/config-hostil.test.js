// Arranca el servidor REAL con archivos de configuración corruptos u hostiles y comprueba que arranca y lo sanea todo. Ejecutar: node test/config-hostil.test.js
const { spawn } = require("child_process"), path = require("path"), os = require("os"), fs = require("fs"), assert = require("assert");
let pass = 0, fail = 0, n = 0;
const t = async (name, f) => { try { await f(); pass++; console.log("  ✔", name); } catch (e) { fail++; console.log("  ✘", name, "→", e.message); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function withConfig(content, fn) {
  const port = 8800 + ++n, file = path.join(os.tmpdir(), `fenrixz-hostil-${process.pid}-${n}.json`);
  fs.writeFileSync(file, content);
  const child = spawn(process.execPath, [path.join(__dirname, "../server.js")], { env: { ...process.env, PORT: String(port), FENRIXZ_CONFIG: file, FENRIXZ_HOOK_MODULE: path.join(__dirname, "fake-uiohook.js") }, stdio: ["ignore", "pipe", "pipe"] });
  let err = ""; child.stderr.on("data", (d) => (err += d));
  try {
    let c = null; for (let i = 0; i < 60 && !c; i++) { try { c = await (await fetch(`http://localhost:${port}/api/config`)).json(); } catch { await sleep(100); } }
    assert(c, "el servidor no arrancó: " + err); await fn(c, port);
  } finally { child.kill(); fs.rmSync(file, { force: true }); }
}
const big = "x".repeat(500);
const HOSTIL = JSON.stringify({
  profiles: [
    { id: "ok", name: "Ok", hotkey: "Ctrl+Alt+1", settings: { mouth: false, port: 1, x: 5, theme: "oceano", particles: "yes", reactionIntensity: 999, privacy: true, obsPassword: "robo", polluted: 1 } },
    { id: "ok", name: "Duplicado" }, { id: "BAD ID!", name: "x" }, { id: "sin-nombre", name: "   " }, { id: "dup-hotkey", name: "Dup", hotkey: "Ctrl+Alt+1" },
    5, null, "str", [], { id: "long", name: big, hotkey: "Banana", settings: "no" }, { id: "../../etc", name: "ruta" }, { id: "x".repeat(40), name: "id largo" }
  ],
  activeProfile: "inexistente", theme: "hack", customTheme: "cadena",
  obsMap: [{ scene: "A", profile: "ok" }, { scene: "A", profile: "long" }, { scene: "B", profile: "nope" }, { scene: 5, profile: "ok" }, { scene: "", profile: "ok" }, null],
  obsHost: "http://evil.com", obsPort: "abc", profileCycleHotkey: "Ctrl+Alt+P", obsEnabled: "sí"
}).replace('"polluted":1', '"__proto__":{"polluted":true},"polluted":1');

(async () => {
  console.log("# Configuración hostil");
  await t("arranca y deja sólo perfiles válidos, ids únicos, nombres cortos, atajos sin duplicados y sin claves ajenas", () => withConfig(HOSTIL, async (c) => {
    assert.deepStrictEqual(c.profiles.map((p) => p.id), ["ok", "dup-hotkey", "long"]);
    const [ok, dup, long] = c.profiles;
    assert.strictEqual(ok.hotkey, "Ctrl+Alt+1"); assert.strictEqual(dup.hotkey, "", "atajo repetido descartado"); assert.strictEqual(long.hotkey, "", "atajo inválido descartado");
    assert.strictEqual(long.name.length, 32); assert.deepStrictEqual(long.settings, {});
    assert.strictEqual(ok.settings.mouth, false); assert.strictEqual(ok.settings.theme, "oceano"); assert.strictEqual(ok.settings.reactionIntensity, 5, "recortado al máximo");
    assert.strictEqual(ok.settings.particles, true, "valor inválido → por defecto");
    for (const k of ["port", "x", "privacy", "obsPassword", "polluted"]) assert(!(k in ok.settings), k + " no pertenece a un perfil");
    assert(!JSON.stringify(c).includes("robo") && !JSON.stringify(c).includes("polluted"));
  }));
  await t("perfil activo inexistente, tema desconocido, tabla de tema corrupta, host/puerto inválidos y atajo repetido → valores seguros", () => withConfig(HOSTIL, async (c) => {
    assert.strictEqual(c.activeProfile, ""); assert.strictEqual(c.theme, "fenrixz"); assert.strictEqual(c.customTheme.primary, "#FF2A93");
    assert.strictEqual(c.obsHost, "127.0.0.1"); assert.strictEqual(c.obsPort, 4455); assert.strictEqual(c.profileCycleHotkey, ""); assert.strictEqual(c.obsEnabled, true, "«sí» es verdadero (como el resto de booleanos)");
    assert.deepStrictEqual(c.obsMap, [{ scene: "A", profile: "ok" }], "sin duplicados, sin escenas vacías ni perfiles inexistentes");
  }));
  console.log("# Archivos rotos");
  for (const [name, content] of [["JSON truncado", '{"profiles": [{"id": "a"'], ["vacío", ""], ["null", "null"], ["un array", "[1,2,3]"], ["un número", "42"], ["basura binaria", "\u0000\u0001\u0002"]]) {
    await t(`${name}: arranca con los valores por defecto (3 perfiles de ejemplo, tema original)`, () => withConfig(content, async (c) => {
      assert.strictEqual(c.profiles.length, 3); assert.strictEqual(c.theme, "fenrixz"); assert.strictEqual(c.port, 8777); assert.strictEqual(c.activeProfile, "");
    }));
  }
  await t("un archivo antiguo (v11, sin perfiles ni tema) recibe los de ejemplo y conserva sus ajustes", () => withConfig(JSON.stringify({ layout: "65", scale: 1.4, mouth: false, privacyHotkey: "Ctrl+Alt+Q" }), async (c) => {
    assert.strictEqual(c.layout, "65"); assert.strictEqual(c.scale, 1.4); assert.strictEqual(c.mouth, false); assert.strictEqual(c.privacyHotkey, "Ctrl+Alt+Q");
    assert.deepStrictEqual(c.profiles.map((p) => p.id), ["juego", "charla", "solo-teclado"]); assert.strictEqual(c.activeProfile, "");
  }));
  await t("un perfil de ejemplo cuyo atajo choca con el de privacidad guardado pierde el atajo (no al revés)", () => withConfig(JSON.stringify({ privacyHotkey: "Ctrl+Alt+1" }), async (c) => {
    assert.strictEqual(c.privacyHotkey, "Ctrl+Alt+1"); assert.strictEqual(c.profiles[0].hotkey, ""); assert.strictEqual(c.profiles[1].hotkey, "Ctrl+Alt+2");
  }));
  console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
})();
