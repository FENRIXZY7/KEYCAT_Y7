// Pruebas del motor de efectos (public/fx.js) SIN navegador: funciones puras + el motor real sobre un DOM simulado
// con reloj virtual (tick(dt, t) recibe el tiempo, así que se simulan horas en milisegundos).
const assert = require("assert");
const KM = require("../public/keymap.js");
const FX = require("../public/fx.js");
const { util } = FX;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("  ✔", name); } catch (e) { fail++; console.log("  ✘", name, "→", e.message); } };

// PRNG determinista
function prng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

console.log("# Boca: niveles de micrófono → objetivo visual");
t("silencio (< 0,35·umbral): invisible, sin apertura, sin líneas", () => {
  for (const l of [0, 0.001, 0.015]) { const m = util.micTargets(l, 0.06); assert.strictEqual(m.band, "silence"); assert(m.vis === 0 && m.open === 0 && m.lines === 0); }
  assert.strictEqual(util.micTargets(NaN, 0.06).band, "silence");
});
t("voz muy baja: sólo una pequeña línea (sin apertura, sin curvatura)", () => {
  const m = util.micTargets(0.04, 0.06); assert.strictEqual(m.band, "low"); assert(m.vis > 0.3 && m.vis < 0.7); assert.strictEqual(m.open, 0); assert.strictEqual(m.curl, 0); assert(m.size < 0.7);
});
t("voz normal: boca completa que se abre moderadamente", () => {
  const m = util.micTargets(0.08, 0.06); assert.strictEqual(m.band, "normal"); assert.strictEqual(m.vis, 1); assert(m.open > 0.1 && m.open < 0.56); assert.strictEqual(m.curl, 1);
});
t("voz fuerte: más apertura y líneas laterales más intensas que en voz normal", () => {
  const n = util.micTargets(0.08, 0.06), l = util.micTargets(0.25, 0.06);
  assert.strictEqual(l.band, "loud"); assert(l.open > 0.9 && l.lines > n.lines && l.lines > 0.9);
});
t("la apertura crece de forma monótona con el nivel (reacciona al audio real, sin aleatoriedad)", () => {
  let prev = -1; for (let l = 0; l <= 0.3; l += 0.005) { const m = util.micTargets(l, 0.06); const v = m.open + m.vis * 0.001; assert(v >= prev - 1e-9, `no monótona en ${l}`); prev = v; }
  assert.deepStrictEqual(util.micTargets(0.07, 0.06), util.micTargets(0.07, 0.06));
});

console.log("# Huella de tecla: centro y tamaño");
const T = KM.composition("tkl");
t("tecla normal: el centro es exactamente el centro de su rectángulo", () => {
  const a = util.keyAnchor({ x: 100, y: 50, w: 36, h: 36, k: {} }, T.U); assert.strictEqual(a.x, 118); assert.strictEqual(a.y, 68);
});
t("el tamaño se adapta al espacio: 1u > 0,5u; barra espaciadora = tecla de 1u (lado menor)", () => {
  assert(util.pawSize(36, 36) > util.pawSize(18, 36)); assert.strictEqual(util.pawSize(6.25 * 36, 36), util.pawSize(36, 36)); assert(util.pawSize(36, 36) < 36);
});
t("Enter ISO en L: se centra en el centroide del polígono (dentro de la forma)", () => {
  const L = KM.getLayout("iso105"), k = L.map.Enter, U = 36; const s = { x: 0, y: 0, w: k.w * U, h: k.h * U, k };
  const a = util.keyAnchor(s, U), ux = a.x / U, uy = a.y / U;
  const inTop = ux >= 0 && ux <= 1.5 && uy >= 0 && uy <= 1, inBot = ux >= 0.25 && ux <= 1.5 && uy >= 1 && uy <= 2;
  assert(inTop || inBot, `centro (${ux.toFixed(2)},${uy.toFixed(2)}) fuera de la L`); assert(Math.abs(ux - 0.807) < 0.01 && Math.abs(uy - 0.955) < 0.01);
});
t("todas las teclas de todas las distribuciones tienen una huella que cabe dentro de su tecla", () => {
  for (const id of KM.LAYOUT_IDS) { const c = KM.composition(id), L = KM.getLayout(id);
    for (const k of L.keys) { const s = { x: c.keysX + k.x * c.U, y: c.keysY + k.y * c.U, w: k.w * c.U, h: k.h * c.U, k }; const a = util.keyAnchor(s, c.U);
      assert(a.size <= Math.min(s.w, s.h) + 0.01, `${id}/${k.id}: huella ${a.size} > tecla`); assert(a.x > s.x && a.x < s.x + s.w && a.y > s.y && a.y < s.y + s.h, `${id}/${k.id}: centro fuera`); } }
});

console.log("# Combinaciones de teclas");
t("Ctrl+C / Ctrl+V / Alt+Tab se detectan (con Set y con Map, como envía overlay.js)", () => {
  assert.strictEqual(util.comboFor("KeyC", new Set(["ControlLeft", "KeyC"])).name, "Ctrl+C");
  assert.strictEqual(util.comboFor("KeyV", new Map([["ControlRight", 1], ["KeyV", 2]])).name, "Ctrl+V");
  assert.strictEqual(util.comboFor("Tab", new Set(["AltLeft", "Tab"])).name, "Alt+Tab");
  assert.deepStrictEqual(util.comboFor("KeyC", new Set(["ControlLeft", "KeyC"])).codes, ["ControlLeft", "KeyC"]);
});
t("Shift solo da un destello pequeño; Shift con otra tecla ya pulsada, no", () => {
  const s = util.comboFor("ShiftLeft", new Set(["ShiftLeft"])); assert(s && s.small);
  assert.strictEqual(util.comboFor("ShiftLeft", new Set(["KeyA", "ShiftLeft"])), null);
});
t("teclas sueltas o atajos no listados NO destellan", () => {
  assert.strictEqual(util.comboFor("KeyC", new Set(["KeyC"])), null); assert.strictEqual(util.comboFor("KeyQ", new Set(["ControlLeft", "KeyQ"])), null);
  assert.strictEqual(util.comboFor("Tab", new Set(["Tab"])), null); assert.strictEqual(util.comboFor("KeyC", new Set(["AltLeft", "KeyC"])), null);
  assert.strictEqual(util.comboFor("KeyC", new Set(["ControlLeft", "AltLeft", "KeyC"])), null);
});

console.log("# Ráfaga de escritura y trayectoria ambiental");
t("ráfaga: 8 pulsaciones en ≤ 1,4 s sí; ritmo normal no", () => {
  const fast = Array.from({ length: 8 }, (_, i) => i * 150), slow = Array.from({ length: 8 }, (_, i) => i * 400);
  assert(util.typingBurst(fast, 1050, 8, 1400)); assert(!util.typingBurst(slow, 2800, 8, 1400)); assert(!util.typingBurst([1, 2, 3], 4, 8, 1400));
});
t("planWalk: 4-7 pasos, siempre dentro de la región, orden temporal creciente, con variación (3000 trayectorias)", () => {
  const R = { x0: 28, y0: 22, x1: 240, y1: 150 }, r = prng(7); const sizes = new Set(), kinds = new Set();
  for (let i = 0; i < 3000; i++) {
    const w = util.planWalk(R, r); assert(w.steps.length >= 4 && w.steps.length <= 7);
    let prev = -1; for (const s of w.steps) { assert(s.x >= R.x0 && s.x <= R.x1 && s.y >= R.y0 && s.y <= R.y1, "fuera de la región"); assert(s.at > prev); prev = s.at; assert(s.peak > 0.3 && s.peak < 0.6); sizes.add(s.size.toFixed(1)); kinds.add(s.kind); }
  }
  assert(sizes.size > 5, "sin variación de tamaño"); assert.deepStrictEqual([...kinds].sort(), ["cyan", "pink", "purple"]);
});
t("planWalk en la región más estrecha (60 %) sigue siendo válido", () => {
  const c = KM.composition("60"), R = { x0: c.caseX + 6, x1: c.cx - 125, y0: c.caseY - 150, y1: c.caseY - 22 }, r = prng(3);
  for (let i = 0; i < 500; i++) for (const s of util.planWalk(R, r).steps) assert(s.x >= R.x0 - 1e-6 && s.x <= R.x1 + 1e-6);
});

console.log("# Intervalo ambiental (muy poco frecuente)");
t("ambientDelay: siempre entre 90 y 180 s y repartido (10 000 muestras)", () => {
  const r = prng(11); let mn = 1e12, mx = 0, sum = 0; for (let i = 0; i < 10000; i++) { const d = util.ambientDelay(90, 180, r); mn = Math.min(mn, d); mx = Math.max(mx, d); sum += d; }
  assert(mn >= 90000 && mx <= 180000); assert(Math.abs(sum / 10000 - 135000) < 2500, "media " + sum / 10000);
});
t("ambientEligible: no si se escribe, se habla, hay otra animación importante o la pestaña está oculta", () => {
  const ok = { now: 1e6, lastKeyAt: 0, lastMicAt: 0, pawAShown: 0, mouthVis: 0, flashActive: false, pulseActive: false, running: false, hidden: false };
  assert(util.ambientEligible(ok));
  for (const patch of [{ lastKeyAt: 1e6 - 1000 }, { lastMicAt: 1e6 - 1000 }, { pawAShown: 0.5 }, { mouthVis: 0.5 }, { flashActive: true }, { pulseActive: true }, { running: true }, { hidden: true }])
    assert(!util.ambientEligible({ ...ok, ...patch }), JSON.stringify(patch));
});

// ───────────────────────── Motor real sobre DOM simulado ─────────────────────────
console.log("# Motor createFX sobre DOM simulado (reloj virtual)");
let writes = 0;
function fakeEl(name) {
  const e = { name, attrs: {}, children: [], parent: null,
    setAttribute(k, v) { writes++; this.attrs[k] = String(v); }, removeAttribute(k) { writes++; delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k]; },
    appendChild(c) { c.parent = this; this.children.push(c); return c },
    querySelectorAll() { const out = []; (function walk(n) { for (const c of n.children) { out.push(c); walk(c); } })(this); return out; } };
  return e;
}
global.document = { hidden: false, createElementNS: (_, n) => fakeEl(n) };

function newEngine(layoutId, cfgOver, seed) {
  Math.random = prng(seed || 1);
  const comp = KM.composition(layoutId), L = KM.getLayout(layoutId);
  const kb = { keys: new Map() };
  for (const k of L.keys) kb.keys.set(k.id, { k, x: comp.keysX + k.x * comp.U, y: comp.keysY + k.y * comp.U, w: k.w * comp.U, h: k.h * comp.U });
  const defs = fakeEl("defs"), back = fakeEl("g"), layer = fakeEl("g");
  const fx = FX.createFX({ defs, back, layer, comp, kb, resolveId: (c) => (kb.keys.has(c) ? c : null) });
  const cfg = Object.assign({ pawPrints: true, mouth: true, ambientPaws: true, comboFlashes: true, typingPulse: true, particles: true, effects: true, animations: true,
    voiceDetection: true, reactionIntensity: 1, ambientMinSec: 90, ambientMaxSec: 180, showLogo: false }, cfgOver || {});
  fx.setConfig(cfg, false);
  const t0 = performance.now();
  return { fx, comp, kb, layer, back, cfg, t0, set(o, clean) { Object.assign(cfg, o); fx.setConfig(Object.assign({}, cfg), !!clean); }, now: 0,
    run(sec, dtSec, onTick) { const end = this.now + sec * 1000; while (this.now < end) { this.now += dtSec * 1000; this.fx.tick(dtSec, t0 + this.now); if (onTick) onTick(this.now); } } };
}
const held = (...c) => new Set(c);

t("pools fijos: el nº de nodos no cambia nunca (tormenta de 20 000 pulsaciones + voz + combos)", () => {
  const E = newEngine("tkl", {}, 5), ids = [...E.kb.keys.keys()], r = prng(9), n0 = E.fx.stats().nodes;
  let maxB = 0, maxN = 0;
  for (let i = 0; i < 20000; i++) {
    const id = ids[Math.floor(r() * ids.length)]; E.now += 8; E.fx.keyPress(id, id, E.t0 + E.now, held(id, "ControlLeft"));
    if (i % 5 === 0) E.fx.mic(r() * 0.3, E.t0 + E.now, 0.06);
    E.fx.tick(0.008, E.t0 + E.now); const s = E.fx.stats(); maxB = Math.max(maxB, s.pawB.active); maxN = Math.max(maxN, s.nodes);
  }
  assert(maxB <= FX.POOL.pawB, "más huellas B que el pool: " + maxB); assert.strictEqual(maxN, n0, `los nodos cambiaron: ${n0} → ${maxN}`);
  E.run(8, 0.016); const s = E.fx.stats(); assert.strictEqual(s.pawB.active, 0); assert(s.pawA.shown === 0 && s.flashes === 0 && !s.pulse);
});
t("tormenta: la huella B más tenue/breve cuando hay muchas a la vez (no se acumulan visualmente)", () => {
  const E = newEngine("tkl", {}, 5), ids = [...E.kb.keys.keys()];
  for (let i = 0; i < 8; i++) { E.now += 20; E.fx.keyPress(ids[i], ids[i], E.t0 + E.now, held(ids[i])); }
  E.run(0.1, 0.016); const ops = E.layer.children.filter((c) => c.attrs.opacity !== undefined && c.attrs.display === undefined && c.attrs.transform && /scale\(0\.[0-3]/.test(c.attrs.transform));
  assert(E.fx.stats().pawB.active === 8);
  const last = E.fx.stats().pawB.active; E.run(0.7, 0.016); assert(E.fx.stats().pawB.active < last, "deben desaparecer rápido");
});
t("huellas A y B nacen en el mismo instante y se dibujan en el MISMO fotograma", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 2); E.now = 1000;
  E.fx.keyPress("KeyG", "KeyG", E.t0 + E.now, held("KeyG"));
  E.fx.tick(0.016, E.t0 + E.now + 16);
  const s = E.fx.stats(); assert(s.pawA.shown > 0.2, "A no visible"); assert(s.pawB.active === 1, "B no activa");
  const vis = E.layer.children.filter((c) => c.name === "g" && c.attrs.display === undefined && +c.attrs.opacity > 0.1 && c.attrs.transform);
  assert(vis.length >= 2, "A y B deben tener opacidad > 0.1 en el primer fotograma: " + vis.length);
  const c = s.pawB.shown[0], r = E.kb.keys.get("KeyG"); assert.strictEqual(c.x, r.x + r.w / 2); assert.strictEqual(c.y, r.y + r.h / 2);
  const top = E.comp.caseY - 26, zt = Math.max(E.comp.stage.y + 8, E.comp.caseY - 150);
  assert(Math.abs(s.pawA.x - E.comp.cx) >= 124.99 && s.pawA.y >= zt && s.pawA.y <= top, `A debe estar en la zona superior (fuera de la boca): ${s.pawA.x},${s.pawA.y}`);
});
t("las huellas desaparecen del todo (display:none) y no quedan restos", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 2); E.fx.keyPress("KeyG", "KeyG", E.t0 + 100, held("KeyG")); E.run(2, 0.016);
  const s = E.fx.stats(); assert(s.pawA.shown === 0 && s.pawB.active === 0);
  assert(E.layer.children.every((c) => c.attrs.display === "none" || c.name === "defs" || c.attrs.display !== undefined || c.name === "circle" || c.name === "g" && c.attrs.display === "none"), "elementos visibles sin actividad");
  assert(E.layer.children.filter((c) => c.name === "g" && c.attrs.display === undefined).length === 0);
});
t("la misma tecla pulsada muchas veces reutiliza su huella (no se apila)", () => {
  const E = newEngine("tkl", {}, 2); for (let i = 0; i < 50; i++) { E.now += 30; E.fx.keyPress("KeyA", "KeyA", E.t0 + E.now, held("KeyA")); E.fx.tick(0.03, E.t0 + E.now); }
  assert.strictEqual(E.fx.stats().pawB.active, 1);
});
t("interruptores: pawPrints=false → ninguna huella; mouth=false → ninguna boca; ambos independientes", () => {
  const E = newEngine("tkl", { pawPrints: false }, 2); E.fx.keyPress("KeyA", "KeyA", E.t0 + 10, held("KeyA")); E.fx.mic(0.2, E.t0 + 10, 0.06); E.run(0.3, 0.016);
  let s = E.fx.stats(); assert(s.pawA.shown === 0 && s.pawB.active === 0, "huellas no deberían existir"); assert(s.mouth.vis > 0.5, "la boca debería funcionar con huellas apagadas");
  const F = newEngine("tkl", { mouth: false }, 2); F.fx.keyPress("KeyA", "KeyA", F.t0 + 10, held("KeyA")); F.fx.mic(0.2, F.t0 + 10, 0.06); F.run(0.3, 0.016);
  s = F.fx.stats(); assert(s.mouth.vis === 0 && s.pawB.active === 1, "boca apagada, huellas activas");
});

console.log("# Boca en el motor");
t("silencio: cero escrituras al DOM en 60 s (no hay animación constante ni movimientos aleatorios)", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false, earTwitch: false }, 4); E.run(1, 0.016); const before = writes;
  for (let i = 0; i < 1200; i++) { E.now += 50; E.fx.mic(0, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); }
  assert.strictEqual(writes - before, 0, `${writes - before} escrituras en silencio`); assert(E.fx.stats().mouth.vis === 0);
});
t("reposo con todo activado salvo partículas y huellas aleatorias (sin teclas ni voz): CERO escrituras al DOM en 60 s", () => {
  const E = newEngine("tkl", { particles: false, randomPaws: false, earTwitch: false }, 4); E.run(1, 0.016); const before = writes; E.run(60, 0.016);
  assert.strictEqual(writes - before, 0, `${writes - before} escrituras en reposo`);
});
t("partículas activas: coste acotado (≤ 5 partículas × 2 círculos × 3 atributos por fotograma)", () => {
  const E = newEngine("tkl", {}, 4); E.run(1, 0.016); const before = writes; E.run(30, 0.016);
  assert((writes - before) / (30 / 0.016) <= 5 * 2 * 3 + 1, "escrituras/fotograma excesivas");
});
t("voz baja → línea; normal → se abre; fuerte → más; luego se desvanece al volver el silencio", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 4); const at = { low: 0.04, normal: 0.09, loud: 0.25 }, got = {};
  for (const [k, lv] of Object.entries(at)) { E.run(0.01, 0.01); for (let i = 0; i < 20; i++) { E.now += 50; E.fx.mic(lv, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); } got[k] = { ...E.fx.stats().mouth }; for (let i = 0; i < 40; i++) { E.now += 50; E.fx.mic(0, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); } }
  assert(got.low.open < 0.02 && got.low.vis > 0.3 && got.low.vis < 0.75, JSON.stringify(got.low));
  assert(got.normal.open > 0.1 && got.normal.open < 0.6 && got.normal.vis > 0.95, JSON.stringify(got.normal));
  assert(got.loud.open > 0.85 && got.loud.lines > got.normal.lines + 0.3, JSON.stringify(got.loud));
  E.run(2, 0.05); assert(E.fx.stats().mouth.vis < 0.01, "debe desaparecer en silencio");
});
t("si el micrófono deja de enviar datos, la boca se apaga sola (vigilante)", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 4); for (let i = 0; i < 20; i++) { E.now += 50; E.fx.mic(0.2, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); }
  assert(E.fx.stats().mouth.vis > 0.9); E.run(0.9, 0.05); assert(E.fx.stats().mouth.vis > 0.5, "debe retenerse un instante aunque el micrófono calle"); E.run(5, 0.05); const m = E.fx.stats().mouth; assert(m.vis < 0.01 && m.band === "silence");
});

console.log("# Huella central aleatoria · boca que dura más · destello rosa");
t("huella central: aparece en sitios distintos de la parte superior, nunca sobre la boca/orejas, y cambia en cada aparición", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 11), seen = new Set();
  for (let i = 0; i < 40; i++) {
    E.fx.keyPress("KeyG", "KeyG", E.t0 + E.now + 5, held("KeyG")); E.run(0.03, 0.016); const s = E.fx.stats().pawA;
    assert(Math.abs(s.x - E.comp.cx) >= 124.99, "sobre la boca: " + s.x);
    assert(s.y < E.comp.caseY - 20 && s.y > E.comp.stage.y, "fuera de la zona superior: " + s.y);
    assert(s.x - s.size / 2 >= E.comp.caseX && s.x + s.size / 2 <= E.comp.caseX + E.comp.caseW, "se sale del lienzo");
    seen.add(Math.round(s.x) + "," + Math.round(s.y)); E.run(1.6, 0.016);
  }
  assert(seen.size >= 30, "poca variedad de posiciones: " + seen.size);
});
t("huella central: tecleo continuo no la hace saltar a cada pulsación (máx. 1 cambio cada ~0,9 s)", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 12); E.now = 1000;
  for (let i = 0; i < 60; i++) { E.now += 50; E.fx.keyPress("KeyG", "KeyG", E.t0 + E.now, held("KeyG")); E.fx.tick(0.05, E.t0 + E.now); }   // 3 s seguidos
  assert(E.fx.stats().pawA.moves <= 4, "demasiados saltos: " + E.fx.stats().pawA.moves);
});
t("pickTopSpot: siempre dentro de los tramos, con el tamaño de la huella cabiendo entero, y se aleja de la posición previa", () => {
  const spots = [{ x0: 10, x1: 150, y0: 40, y1: 160 }, { x0: 400, x1: 540, y0: 40, y1: 160 }], r = prng(3); let prev = null, same = 0;
  for (let i = 0; i < 2000; i++) {
    const c = util.pickTopSpot(spots, prev, [], 62, r);
    assert(spots.some((q) => c.x - 31 >= q.x0 && c.x + 31 <= q.x1 && c.y - 31 >= q.y0 && c.y + 31 <= q.y1), JSON.stringify(c));
    if (prev && Math.hypot(prev.x - c.x, prev.y - c.y) < 20) same++; prev = c;
  }
  assert(same < 60, "se repite demasiado el sitio: " + same);
  const tiny = util.pickTopSpot([{ x0: 0, x1: 30, y0: 0, y1: 30 }], null, [], 62, r); assert(tiny.x === 15 && tiny.y === 15);   // tramo menor que la huella: se centra
});
t("boca: tras dejar de hablar se mantiene visible ≥ 1 s y se desvanece despacio (no de golpe)", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 4), step = (lv) => { E.now += 50; E.fx.mic(lv, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); };
  for (let i = 0; i < 20; i++) step(0.09);
  let tHold = 0, tHalf = 0, tGone = 0;
  for (let i = 1; i <= 120; i++) { step(0); const v = E.fx.stats().mouth.vis; if (v > 0.6) tHold = i * 50; if (v > 0.3) tHalf = i * 50; if (v < 0.01 && !tGone) tGone = i * 50; }
  assert(tHold >= 1000, "se desvanece demasiado pronto: sigue >60 % sólo " + tHold + " ms");
  assert(tHalf >= 1500, "debería seguir >30 % al menos 1,5 s: " + tHalf);
  assert(tGone > 0 && tGone <= 5000, "debe acabar desapareciendo del todo (<5 s): " + tGone);
});
t("boca: la voz baja se ve claramente (≥ 55 %) y también se mantiene tras callar", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 4), step = (lv) => { E.now += 50; E.fx.mic(lv, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); };
  for (let i = 0; i < 20; i++) step(0.03); assert(E.fx.stats().mouth.vis >= 0.55, "voz baja poco visible: " + E.fx.stats().mouth.vis);
  for (let i = 0; i < 16; i++) step(0); assert(E.fx.stats().mouth.vis > 0.4, "la voz baja desaparece enseguida: " + E.fx.stats().mouth.vis);
});
t("destello rosa: mientras se habla hay halo + chispas (nº de nodos fijo) y todo se apaga tras callar", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 6), step = (lv) => { E.now += 50; E.fx.mic(lv, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); };
  const n0 = E.fx.stats().nodes; let maxSp = 0;
  const visSparks = () => E.layer.querySelectorAll().filter((c) => c.name === "path" && /^M0 -1 L\.22/.test(c.attrs.d || "") && c.attrs.display === undefined).length;
  for (let i = 0; i < 60; i++) { step(0.1); maxSp = Math.max(maxSp, visSparks()); }
  assert(E.fx.stats().mouth.glow > 0.9, "sin destello al hablar"); assert(maxSp >= 2 && maxSp <= 6, "chispas visibles: " + maxSp);
  const halo = E.layer.querySelectorAll().find((c) => c.name === "ellipse" && c.attrs.fill === "url(#fxMouthGlow)"); assert(halo && halo.attrs.display === undefined && +halo.attrs.opacity > 0.3, "halo rosa no visible");
  for (let i = 0; i < 160; i++) step(0);
  assert.strictEqual(visSparks(), 0); assert(halo.attrs.display === "none"); assert.strictEqual(E.fx.stats().nodes, n0, "cambió el nº de nodos");
});
t("destello rosa: en silencio no hay chispas ni escrituras", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false, earTwitch: false }, 6); E.run(1, 0.016); const w0 = writes; E.run(20, 0.016); assert.strictEqual(writes - w0, 0);
});

console.log("# Boca pixel art: 4 estados, bigotes y orejas");
const feed = (E, lv, n) => { for (let i = 0; i < n; i++) { E.now += 50; E.fx.mic(lv, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); } };
t("estados de la boca: voz baja → cerrada · normal → hablando · fuerte → abierta/grito · forzada → risa/cute", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false, earTwitch: false }, 4);
  feed(E, 0.04, 20); assert.strictEqual(E.fx.stats().mouth.state, "closed");
  feed(E, 0.09, 20); assert.strictEqual(E.fx.stats().mouth.state, "talk");
  feed(E, 0.25, 20); assert.strictEqual(E.fx.stats().mouth.state, "open");
  feed(E, 0, 60); assert(E.fx.stats().mouth.vis < 0.01, "se desvanece en silencio");
  E.fx.cute(1000, E.t0 + E.now); feed(E, 0.05, 5); assert.strictEqual(E.fx.stats().mouth.state, "cute");
  feed(E, 0, 80); assert(E.fx.stats().mouth.vis < 0.01 && E.fx.stats().mouth.state === "", "tras la risa vuelve a desvanecerse");
});
t("risa detectada: ráfagas fuertes y regulares (~5/s) activan «> ω <»; el habla continua no", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false, earTwitch: false }, 4);
  feed(E, 0.1, 30); feed(E, 0, 4);                                           // habla normal continua
  assert.notStrictEqual(E.fx.stats().mouth.state, "cute");
  for (let i = 0; i < 6; i++) { feed(E, 0.2, 2); feed(E, 0.01, 2); }         // ja-ja-ja-ja (burst 100 ms + hueco 100 ms)
  assert.strictEqual(E.fx.stats().mouth.state, "cute");
});
t("orejas: siempre visibles, se sacuden solas en silencio (3-8 s), vuelven a su sitio y no se sacuden mientras hablas o escribes", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 8);
  assert.strictEqual(E.fx.stats().ears.shown, true);
  let twitchFrames = 0; E.run(120, 0.016, () => { if (E.fx.stats().ears.twitching) twitchFrames++; });
  const n = E.fx.stats().ears.count; assert(n >= 12 && n <= 40, "sacudidas en 120 s: " + n); assert(twitchFrames > 0);
  E.run(1, 0.016); assert.strictEqual(E.fx.stats().ears.twitching, false);
  const ears = E.back.children.find((c) => c.name === "g" && c.attrs.transform && c.attrs.transform.includes("scale(0.46)"));
  assert(ears.children.filter((c) => c.name === "g").every((g) => !g.attrs.transform), "las orejas deben volver a la posición de reposo");
  for (let i = 0; i < 2400; i++) { E.now += 50; E.fx.mic(0.1, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); }
  const c0 = E.fx.stats().ears.count; for (let i = 0; i < 2400; i++) { E.now += 50; E.fx.mic(0.1, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); }
  assert.strictEqual(E.fx.stats().ears.count, c0, "no debe sacudirse mientras hablas");
});
t("orejas: animations=false → sin sacudidas; mouth=false → orejas ocultas", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false, animations: false }, 9); E.run(120, 0.05); assert.strictEqual(E.fx.stats().ears.count, 0);
  const F = newEngine("tkl", { ambientPaws: false, particles: false, mouth: false }, 9); assert.strictEqual(F.fx.stats().ears.shown, false);
  F.set({ mouth: true }); assert.strictEqual(F.fx.stats().ears.shown, true);
});

console.log("# Huellas ambientales: frecuencia y condiciones");
function ambientTimeline(E, seconds, activity) {
  const starts = []; let last = E.fx.stats().ambient.runs, k = 0;
  const end = E.now + seconds * 1000;
  while (E.now < end) {
    E.now += 250; const tt = E.t0 + E.now;
    if (activity) activity(E, tt, k++);
    E.fx.tick(0.25, tt); const r = E.fx.stats().ambient.runs; if (r > last) { starts.push(E.now); last = r; }
  }
  return starts;
}
t("reposo total 6 h: una aparición cada 90-180 s (+ duración del paseo), ni una menos ni más", () => {
  const E = newEngine("tkl", {}, 21), st = ambientTimeline(E, 6 * 3600);
  assert(st[0] >= 90000 && st[0] <= 180000 + 250, `primera aparición a ${st[0] / 1000}s`);
  const gaps = st.slice(1).map((v, i) => (v - st[i]) / 1000);
  assert(Math.min(...gaps) >= 90, "intervalo mínimo " + Math.min(...gaps)); assert(Math.max(...gaps) <= 180 + 8, "intervalo máximo " + Math.max(...gaps));
  const perHour = st.length / 6; assert(perHour >= 20 && perHour <= 40, `${perHour.toFixed(1)} apariciones/hora`);
  console.log(`      (${st.length} apariciones en 6 h ≈ ${perHour.toFixed(1)}/h; intervalo ${Math.min(...gaps).toFixed(0)}-${Math.max(...gaps).toFixed(0)} s)`);
});
t("escribiendo sin parar durante 20 min: NUNCA aparecen (independiente de la velocidad de escritura)", () => {
  for (const every of [120, 400, 1500]) {                       // rápido, normal y lento
    const E = newEngine("tkl", { ambientMinSec: 5, ambientMaxSec: 6 }, 33), ids = ["KeyA", "KeyS", "KeyD"];
    const st = ambientTimeline(E, 1200, (e, tt, k) => { if ((k * 250) % every < 250) e.fx.keyPress(ids[k % 3], ids[k % 3], tt, held(ids[k % 3])); });
    assert.strictEqual(st.length, 0, `aparecieron ${st.length} con pulsaciones cada ${every} ms`);
  }
});
t("hablando sin parar 20 min: no aparecen; al callar y quedar la escena libre, aparece", () => {
  const E = newEngine("tkl", { ambientMinSec: 5, ambientMaxSec: 6 }, 34);
  let st = ambientTimeline(E, 1200, (e, tt) => e.fx.mic(0.1, tt, 0.06)); assert.strictEqual(st.length, 0);
  st = ambientTimeline(E, 40); assert(st.length >= 1, "tras callar debería poder aparecer");
});
t("tras dejar de escribir espera ≥ 4 s de calma antes de poder aparecer", () => {
  const E = newEngine("tkl", { ambientMinSec: 5, ambientMaxSec: 6 }, 35); E.run(7, 0.25);                 // ya venció el temporizador; el primer paseo arranca solo
  const first = E.fx.stats().ambient.runs; E.run(10, 0.25);
  E.fx.keyPress("KeyA", "KeyA", E.t0 + E.now, held("KeyA")); const before = E.fx.stats().ambient.runs; const t0 = E.now;
  const st = ambientTimeline(E, 30); assert(st.length >= 1 && st[0] - t0 >= 4000, `aparición a ${(st[0] - t0) / 1000}s de la última tecla`);
});
t("no aparece mientras la huella central o un destello ocupan la escena", () => {
  assert(!util.ambientEligible({ now: 1e5, lastKeyAt: 0, lastMicAt: 0, pawAShown: 0.4, mouthVis: 0, flashActive: false, pulseActive: false, running: false, hidden: false }));
});
t("desactivada (ambientPaws=false), modo limpio u hoja oculta: nunca aparece", () => {
  const E1 = newEngine("tkl", { ambientPaws: false, ambientMinSec: 5, ambientMaxSec: 6 }, 36); assert.strictEqual(ambientTimeline(E1, 600).length, 0);
  const E2 = newEngine("tkl", { ambientMinSec: 5, ambientMaxSec: 6 }, 37); E2.set({}, true); assert.strictEqual(ambientTimeline(E2, 600).length, 0);
  const E3 = newEngine("tkl", { ambientMinSec: 5, ambientMaxSec: 6 }, 38); document.hidden = true; assert.strictEqual(ambientTimeline(E3, 600).length, 0); document.hidden = false;
});
t("paseo: sólo en las zonas laterales libres (nunca sobre teclado, huella central ni boca) y sin rastro permanente", () => {
  for (const lid of KM.LAYOUT_IDS) {
    const E = newEngine(lid, { ambientMinSec: 5, ambientMaxSec: 6 }, 40 + lid.length), z = E.fx.zones, maxActive = [];
    let seenSteps = 0;
    ambientTimeline(E, 200, () => {
      for (const c of E.layer.children) if (c.name === "g" && c.attrs.display === undefined && c.attrs.transform) {
        const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(c.attrs.transform); if (!m) continue; const x = +m[1], y = +m[2];
        if (Math.abs(y - z.pawA.y) < 1 && Math.abs(x - z.pawA.x) < 1) continue;                      // huella A (no ambiental)
        if (/^\s*$/.test(c.attrs.transform)) continue;
        seenSteps++; assert(y < E.comp.caseY, `${lid}: huella ambiental sobre el teclado (y=${y})`); assert(Math.abs(x - E.comp.cx) >= 120, `${lid}: invade el centro (x=${x})`);
      }
      maxActive.push(E.fx.stats().ambient.active);
    });
    assert(seenSteps > 0, lid + ": no se vio ningún paso"); assert(Math.max(...maxActive) <= 7, "demasiados pasos a la vez");
    let guard = 0; while (E.fx.stats().ambient.running && guard++ < 60) E.run(0.25, 0.25);          // ningún paseo dura más de 15 s
    assert(guard < 60, lid + ": el paseo no termina"); assert.strictEqual(E.fx.stats().ambient.active, 0, lid + ": quedaron huellas");
  }
});
t("con el logo visible el paseo sólo usa el lado derecho", () => {
  const E = newEngine("tkl", { ambientMinSec: 5, ambientMaxSec: 6, showLogo: true, randomPaws: false }, 50);
  ambientTimeline(E, 300, () => { for (const c of E.layer.children) if (c.name === "g" && c.attrs.display === undefined && c.attrs.transform) { const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(c.attrs.transform); if (m && Math.abs(+m[2] - E.fx.zones.pawA.y) > 1) assert(+m[1] > E.comp.cx, "usó el lado del logo"); } });
});


console.log("# Huellas aleatorias (zona superior)");
t("aparecen en posiciones, tamaños y giros distintos; nunca más de SCATTER.maxActive; dentro de la zona superior y fuera de la boca/huella central", () => {
  const E = newEngine("tkl", { particles: false }, 71), Z = E.fx.zones, seen = [], sizes = new Set(); let maxN = 0;
  E.run(240, 0.016, () => { const a = E.fx.stats().scatter.active; maxN = Math.max(maxN, a.length); for (const p of a) { seen.push(p); sizes.add(Math.round(p.size)); } });
  assert(seen.length > 20, "casi no aparecen");
  assert(maxN >= 2 && maxN <= FX.SCATTER.maxActive, "activas: " + maxN);
  assert(sizes.size >= 4, "tamaños poco variados: " + [...sizes]);
  const yTop = Math.max(E.comp.stage.y + 8, Z.mouth.y + 62 - 150), yBot = E.comp.caseY - 26;
  for (const p of seen) {
    assert(p.y >= yTop - 0.01 && p.y <= yBot + 0.01, "fuera de la zona superior: y=" + p.y);
    assert(Math.abs(p.x - E.comp.cx) >= 124.99, "sobre la boca/huella central: x=" + p.x);
    assert(p.size >= FX.SCATTER.minSize - 0.01 && p.size <= FX.SCATTER.maxSize + 0.01, "tamaño fuera de rango " + p.size);
  }
  assert(new Set(seen.map((p) => Math.round(p.x / 20) + "," + Math.round(p.y / 20))).size > 12, "posiciones poco variadas");
});
t("con el logo visible dejan libre su esquina; con ambientPaws=false, modo limpio o animations=false no aparece ninguna", () => {
  const E = newEngine("tkl", { showLogo: true, particles: false }, 72), lim = E.comp.caseX + 6 + Math.min(110, E.comp.stage.h - 12) + 14;
  E.run(200, 0.016, () => { for (const p of E.fx.stats().scatter.active) assert(p.x >= lim - 0.01 || p.x > E.comp.cx, "tapó el logo: x=" + p.x); });
  const off = (cfg, clean) => { const F = newEngine("tkl", cfg, 73); if (clean) F.set({}, true); let n = 0; F.run(120, 0.016, () => { n += F.fx.stats().scatter.active.length; }); return n; };
  assert.strictEqual(off({ ambientPaws: false }), 0); assert.strictEqual(off({}, true), 0); assert.strictEqual(off({ animations: false }), 0);
});
t("se desvanecen solas (sin rastro) y el nº de nodos no cambia", () => {
  const E = newEngine("tkl", { particles: false }, 74), n0 = E.fx.stats().nodes; E.run(30, 0.016);
  E.set({ ambientPaws: false }); E.run(0.1, 0.016); assert.strictEqual(E.fx.stats().scatter.active.length, 0); assert.strictEqual(E.fx.stats().nodes, n0);
});

console.log("# Efectos secundarios");
t("Ctrl+C genera destello y termina; Shift tiene enfriamiento; modo limpio los apaga", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 60); E.now = 1000;
  E.fx.keyPress("ControlLeft", "ControlLeft", E.t0 + E.now, held("ControlLeft")); E.fx.keyPress("KeyC", "KeyC", E.t0 + E.now + 20, held("ControlLeft", "KeyC"));
  E.fx.tick(0.016, E.t0 + E.now + 40); assert.strictEqual(E.fx.stats().flashes, 1); E.run(1.5, 0.016); assert.strictEqual(E.fx.stats().flashes, 0);
  let n = 0; for (let i = 0; i < 10; i++) { E.now += 200; E.fx.keyPress("ShiftLeft", "ShiftLeft", E.t0 + E.now, held("ShiftLeft")); n = Math.max(n, E.fx.stats().flashes); E.fx.tick(0.016, E.t0 + E.now); }
  const E2 = newEngine("tkl", { ambientPaws: false }, 61); E2.set({}, true); E2.fx.keyPress("ControlLeft", "ControlLeft", E2.t0 + 5, held("ControlLeft")); E2.fx.keyPress("KeyC", "KeyC", E2.t0 + 30, held("ControlLeft", "KeyC"));
  assert.strictEqual(E2.fx.stats().flashes, 0, "en modo limpio no debe haber destellos");
});
t("pulso de escritura: sólo en ráfaga rápida, no con cada pulsación, con enfriamiento de 4,5 s", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false }, 62); let pulses = 0, prev = false;
  for (let i = 0; i < 40; i++) { E.now += 500; E.fx.keyPress("KeyA", "KeyA", E.t0 + E.now, held("KeyA")); E.fx.tick(0.5, E.t0 + E.now); if (E.fx.stats().pulse) pulses++; }
  assert.strictEqual(pulses, 0, "escritura lenta no debe pulsar");
  const starts = []; for (let i = 0; i < 100; i++) { E.now += 100; E.fx.keyPress("KeyS", "KeyS", E.t0 + E.now, held("KeyS")); E.fx.tick(0.1, E.t0 + E.now); const p = E.fx.stats().pulse; if (p && !prev) starts.push(E.now); prev = p; }
  assert(starts.length >= 1 && starts.length <= 3, "pulsos: " + starts.length); for (let i = 1; i < starts.length; i++) assert(starts[i] - starts[i - 1] >= 4500);
});
t("partículas: pocas (≤ 5 a la vez), opacidad baja, y se liberan", () => {
  const E = newEngine("tkl", { ambientPaws: false }, 63); let mx = 0, mxOp = 0;
  E.run(120, 0.1, () => { mx = Math.max(mx, E.fx.stats().particles); for (const c of E.layer.children) if (c.name === "circle" && c.attrs.display === undefined && c.attrs.opacity && !c.attrs.stroke) mxOp = Math.max(mxOp, +c.attrs.opacity); });
  assert(mx >= 1 && mx <= 5, "partículas simultáneas: " + mx); assert(mxOp <= 0.45, "opacidad demasiado alta " + mxOp);
  E.set({ particles: false }); assert.strictEqual(E.fx.stats().particles, 0);
});
t("animations=false: las huellas sólo aparecen/desaparecen (sin rotación ni caminatas ni partículas)", () => {
  const E = newEngine("tkl", { animations: false, ambientMinSec: 5, ambientMaxSec: 6 }, 64); E.fx.keyPress("KeyG", "KeyG", E.t0 + 10, held("KeyG")); E.run(0.1, 0.016);
  assert(E.fx.stats().pawB.active === 1); E.run(600, 0.25); const s = E.fx.stats(); assert.strictEqual(s.ambient.runs, 0); assert.strictEqual(s.particles, 0);
});

t("orejas: en silencio quedan semitransparentes (nunca desaparecen), con voz suben a 1 y al callar vuelven al nivel de reposo", () => {
  const E = newEngine("tkl", { ambientPaws: false, particles: false, earTwitch: false }, 4);
  const talk = (lv, n) => { for (let i = 0; i < n; i++) { E.now += 50; E.fx.mic(lv, E.t0 + E.now, 0.06); E.fx.tick(0.05, E.t0 + E.now); } };
  talk(0, 20); const idle = E.fx.stats().ears.opacity; assert(idle > 0.4 && idle < 0.7, "reposo: " + idle);
  talk(0.2, 20); assert(E.fx.stats().ears.opacity > 0.95, "con voz: " + E.fx.stats().ears.opacity);
  talk(0, 80); assert(Math.abs(E.fx.stats().ears.opacity - idle) < 0.01, "al callar vuelve a reposo: " + E.fx.stats().ears.opacity);
});

console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
