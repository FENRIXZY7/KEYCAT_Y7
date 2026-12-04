// Pruebas de temas: tabla por defecto, validación, derivación y paleta viva del motor de efectos. Ejecutar: node test/theme.test.js
const assert = require("assert"), fs = require("fs"), path = require("path");
const Theme = require("../public/theme.js"), core = require("../public/fx/core.js");
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log("  ✔", n); } catch (e) { fail++; console.log("  ✘", n, "→", e.message); } };
const HEX = /^#[0-9A-F]{6}$/;

console.log("# Aspecto original");
t("el tema «fenrixz» es EXACTAMENTE la paleta que estaba fija en el código (guarda contra cambios accidentales)", () => {
  const original = { primary: "#FF2A93", secondary: "#9D23D5", accent: "#00E5FF", outline: "#1E1F22", highlight: "#FFFFFF",
    rgb1: "#7A2BFF", rgb2: "#D02BFF", rgb3: "#FF2BD6", rgb4: "#19E3D0", litA: "#FF5CF0", litB: "#9B30FF", litGlow: "#FF6DF2", litEdge: "#FFD6FB", keyText: "#E9DCFF",
    mouthEdge: "#B58CFF", mouthP: "#F944A8", mouthV: "#A240E5", mouthM: "#BE33C0", mouthQ: "#E23CC0", mouthL: "#FF6EC7", mouthW: "#FFF4FC", mouthD: "#1A0B2E",
    spark: "#FFB3E3", earA: "#FF3FA4", earB: "#A83CE8", darkShift: 0, darkSat: 1 };
  assert.deepStrictEqual(Theme.DEFAULT, original); assert.deepStrictEqual(Theme.resolve("fenrixz"), original);
});
t("con el tema por defecto los tonos oscuros de la carcasa no se tocan (giro 0, saturación 1 → identidad exacta)", () => {
  for (const c of ["#2a2437", "#171320", "#5a1f78", "#06040a", "#3b2d58"]) assert.strictEqual(Theme.hueShift(c, 0, 1), c);
});
t("el motor de efectos arranca con los colores originales (C y KIND)", () => {
  assert.deepStrictEqual(core.C, { black: "#1E1F22", purple: "#9D23D5", pink: "#FF2A93", cyan: "#00E5FF", white: "#FFFFFF" });
  assert.deepStrictEqual(core.KIND, { cyan: "#00E5FF", pink: "#FF2A93", purple: "#9D23D5" });
});

console.log("# Temas predefinidos");
t("todos son tablas completas, con colores válidos y ids únicos", () => {
  assert(Theme.THEMES.length >= 4); assert.strictEqual(new Set(Theme.THEME_IDS).size, Theme.THEMES.length);
  for (const th of Theme.THEMES) {
    for (const { key } of Theme.TOKENS) assert(HEX.test(th.tokens[key]), `${th.id}.${key} = ${th.tokens[key]}`);
    for (const k of Object.keys(Theme.NUMS)) assert(Number.isFinite(th.tokens[k]) && th.tokens[k] >= Theme.NUMS[k].min && th.tokens[k] <= Theme.NUMS[k].max, th.id + "." + k);
    assert.deepStrictEqual(Object.keys(th.tokens), Object.keys(Theme.DEFAULT), th.id + ": mismas fichas y mismo orden");
  }
});
t("los temas son distintos entre sí (no hay copias del original)", () => {
  const json = Theme.THEMES.map((x) => JSON.stringify(x.tokens)); assert.strictEqual(new Set(json).size, json.length);
  for (const th of Theme.THEMES.slice(1)) assert.notStrictEqual(th.tokens.primary, Theme.DEFAULT.primary);
});
t("derive() produce colores válidos con 300 paletas aleatorias (también extremos: negro, blanco)", () => {
  const r = () => "#" + Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, "0").toUpperCase();
  const cases = [{ primary: "#000000", secondary: "#000000", accent: "#000000", outline: "#000000", highlight: "#000000" }, { primary: "#FFFFFF", secondary: "#FFFFFF", accent: "#FFFFFF", outline: "#FFFFFF", highlight: "#FFFFFF" }];
  for (let i = 0; i < 300; i++) cases.push({ primary: r(), secondary: r(), accent: r(), outline: r(), highlight: r() });
  for (const b of cases) { const d = Theme.derive(b); for (const { key } of Theme.TOKENS) assert(HEX.test(d[key]), key + " " + d[key]); }
});

console.log("# Validación (el servidor y el panel confían en esto)");
t("sanitize: valores inválidos caen al por defecto; minúsculas → mayúsculas; claves desconocidas se descartan", () => {
  const o = Theme.sanitize({ primary: "#00ff00", secondary: "rojo", accent: "#abc", outline: 5, highlight: null, hack: "<script>", __proto__: { x: 1 }, rgb1: "#12345G" });
  assert.strictEqual(o.primary, "#00FF00"); assert.strictEqual(o.secondary, Theme.DEFAULT.secondary); assert.strictEqual(o.accent, Theme.DEFAULT.accent);
  assert.strictEqual(o.outline, Theme.DEFAULT.outline); assert.strictEqual(o.highlight, Theme.DEFAULT.highlight); assert.strictEqual(o.rgb1, Theme.DEFAULT.rgb1);
  assert(!("hack" in o) && !("x" in o));
});
t("sanitize: los números se recortan a su rango y los no numéricos se ignoran", () => {
  assert.strictEqual(Theme.sanitize({ darkShift: 999 }).darkShift, 180); assert.strictEqual(Theme.sanitize({ darkShift: -999 }).darkShift, -180);
  assert.strictEqual(Theme.sanitize({ darkSat: 9 }).darkSat, 1.5); assert.strictEqual(Theme.sanitize({ darkSat: -1 }).darkSat, 0);
  assert.strictEqual(Theme.sanitize({ darkShift: "12", darkSat: NaN }).darkShift, 0); assert.strictEqual(Theme.sanitize({ darkSat: Infinity }).darkSat, 1);
});
t("sanitize: entradas que no son objeto (null, texto, array, número) devuelven el tema por defecto completo", () => {
  for (const bad of [null, undefined, "x", 5, [], [1, 2]]) assert.deepStrictEqual(Theme.sanitize(bad), Theme.DEFAULT);
});
t("resolve: un id conocido usa su tabla; «custom» o desconocido usa la tabla del usuario saneada; isThemeId", () => {
  assert.strictEqual(Theme.resolve("oceano", {}).primary, Theme.THEMES.find((x) => x.id === "oceano").tokens.primary);
  assert.strictEqual(Theme.resolve("custom", { primary: "#123456" }).primary, "#123456");
  assert.strictEqual(Theme.resolve("nope", { primary: "#123456" }).primary, "#123456");
  assert(Theme.isThemeId("custom") && Theme.isThemeId("bosque") && !Theme.isThemeId("x") && !Theme.isThemeId(null) && !Theme.isThemeId({}));
});

console.log("# Paleta viva del motor de efectos");
t("setTheme actualiza C y KIND en el sitio (los módulos guardan la misma referencia)", () => {
  const { C, KIND, T } = core; const refs = [C, KIND, T];
  core.setTheme(Theme.resolve("oceano")); assert.strictEqual(C.pink, Theme.resolve("oceano").primary); assert.strictEqual(KIND.pink, C.pink); assert.strictEqual(KIND.cyan, C.cyan); assert.strictEqual(T.mouthP, Theme.resolve("oceano").mouthP);
  assert(core.C === refs[0] && core.KIND === refs[1] && core.T === refs[2], "mismas referencias");
  core.setTheme({ primary: "no-es-un-color" }); assert.strictEqual(core.C.pink, Theme.DEFAULT.primary, "un tema inválido no deja colores rotos");
  core.setTheme(Theme.DEFAULT);
});
t("los módulos de efectos ven el cambio (mouth.js y ears.js leen T al construir, no al cargar)", () => {
  const src = (f) => fs.readFileSync(path.join(__dirname, "../public/fx", f), "utf8");
  assert(/readTheme\(\);\s*\n\s*const g = el\("g"/.test(src("mouth.js")), "buildMouth relee el tema");
  for (const f of ["mouth.js", "ears.js"]) assert(!/"#[0-9A-Fa-f]{6}"/.test(src(f).replace('g: "#5E5E5E"', "")), f + " no debe tener colores fijos (salvo el gris neutro)");
});
t("keyboard.js: todos los colores salen del tema; los tonos oscuros pasan por dk(); sólo quedan fijos «#fff» (brillos) y el borde de depuración", () => {
  const src = fs.readFileSync(path.join(__dirname, "../public/keyboard.js"), "utf8");
  const bare = src.replace(/dk\("#[0-9a-f]{6}"\)/gi, "").replace('stroke: "#19e3d0", "stroke-width": 2, "stroke-dasharray"', "");
  assert.deepStrictEqual(bare.match(/"#[0-9a-fA-F]{3,8}"/g) || [], ["\"#fff\"", "\"#fff\""]);
});
t("overlay.js: sin colores fijos (etiquetas flotantes con el tema)", () => {
  assert.deepStrictEqual((fs.readFileSync(path.join(__dirname, "../public/overlay.js"), "utf8").match(/"#[0-9a-fA-F]{3,8}"/g) || []).filter((c) => c !== '"#120e1a"'), []);
});
console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
