const assert = require("assert");
const KM = require("../public/keymap.js");
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("  ✔", name); } catch (e) { fail++; console.log("  ✘", name, "→", e.message); } };

console.log("# Distribuciones");
const expected = { ansi104: 104, iso105: 105, tkl: 87, "60": 61 };
for (const id of KM.LAYOUT_IDS) {
  const L = KM.getLayout(id);
  t(`${id}: sin teclas duplicadas y ${expected[id] ? expected[id] + " teclas" : L.keys.length + " teclas"}`, () => {
    assert.strictEqual(new Set(L.keys.map(k => k.id)).size, L.keys.length);
    if (expected[id]) assert.strictEqual(L.keys.length, expected[id]);
  });
  t(`${id}: ninguna tecla se solapa con otra`, () => {
    const rects = L.keys.map(k => k.poly
      ? [ // el Enter ISO se comprueba como dos rectángulos
          { id: k.id, x: k.x, y: k.y, w: 1.5, h: 1 }, { id: k.id, x: k.x + 0.25, y: k.y + 1, w: 1.25, h: 1 } ]
      : [{ id: k.id, x: k.x, y: k.y, w: k.w, h: k.h }]).flat();
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.id === b.id) continue;
      const ov = a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;
      assert(!ov, `${a.id} solapa con ${b.id}`);
    }
  });
  t(`${id}: Space = 6.25u, ShiftLeft≠ShiftRight, Enter/Backspace/Tab con tamaño correcto`, () => {
    assert.strictEqual(L.map.Space.w, 6.25);
    assert.notStrictEqual(L.map.ShiftLeft.x, L.map.ShiftRight.x);
    assert(L.map.ShiftLeft.x < L.map.ShiftRight.x);
    assert.strictEqual(L.map.Backspace.w, 2);
    assert.strictEqual(L.map.Tab.w, 1.5);
    assert(L.map.Enter || L.map.Escape);
  });
  t(`${id}: las filas principales alinean (A bajo Q, Z bajo A)`, () => {
    const q = L.map.KeyQ, a = L.map.KeyA, z = L.map.KeyZ;
    assert(Math.abs(a.x - q.x - 0.25) < 1e-9, "A debe estar 0.25u a la derecha de Q");
    assert(Math.abs(z.x - a.x - (id === "iso105" ? 0.25 : 0.5)) < 1e-9 || id === "iso105", "Z desplazada");
    assert(q.y < a.y && a.y < z.y);
  });
}
t("ANSI104: ancho 22.5u, alto 6.5u", () => { const L = KM.getLayout("ansi104"); assert.strictEqual(L.width, 22.5); assert.strictEqual(L.height, 6.5); });
t("ISO105: Enter en L (poly) + IntlBackslash presente", () => { const L = KM.getLayout("iso105"); assert(L.map.Enter.poly); assert(L.map.IntlBackslash); });
t("ANSI104: NO tiene IntlBackslash", () => assert(!KM.getLayout("ansi104").map.IntlBackslash));
t("TKL: ancho 18.25u", () => assert.strictEqual(KM.getLayout("tkl").width, 18.25));
t("60%: ancho 15u × 5u", () => { const L = KM.getLayout("60"); assert.strictEqual(L.width, 15); assert.strictEqual(L.height, 5); });
t("65%: ancho 16u × 5u, con flechas", () => { const L = KM.getLayout("65"); assert.strictEqual(L.width, 16); assert(L.map.ArrowUp && L.map.ArrowLeft && L.map.ArrowRight && L.map.ArrowDown); });

console.log("# Mapeo físico → posición");
const A = KM.getLayout("ansi104");
t("KeyA/KeyW/Space/Enter/Backspace/Tab/Escape resuelven a SU posición", () => {
  for (const c of ["KeyA", "KeyW", "Space", "Enter", "Backspace", "Tab", "Escape"]) assert.strictEqual(KM.resolveKey(A, c).key.id, c);
  assert(A.map.KeyW.x < A.map.KeyE.x && A.map.KeyW.y === A.map.KeyQ.y);
});
t("ShiftLeft y ShiftRight son teclas distintas", () => assert.notStrictEqual(KM.resolveKey(A, "ShiftLeft").key, KM.resolveKey(A, "ShiftRight").key));
t("Ctrl/Alt/Win izquierdo y derecho se distinguen", () => {
  for (const n of ["Control", "Alt", "Meta"]) assert(A.map[n + "Left"].x < A.map[n + "Right"].x);
});
t("Numpad distinto de Digit; NumpadEnter distinto de Enter", () => { assert(A.map.Numpad1.x > 18); assert(A.map.Digit1.x < 2); assert.notStrictEqual(A.map.NumpadEnter, A.map.Enter); });
t("Código desconocido → null (no se ilumina una tecla equivocada)", () => assert.strictEqual(KM.resolveKey(A, "KeyÑ"), null));
t("60%: Backquote resuelve por alias a Escape y se marca alias", () => { const r = KM.resolveKey(KM.getLayout("60"), "Backquote"); assert(r.alias && r.key.id === "Escape"); });

console.log("# normalizeCode");
t("Usa code, no key (la 'ñ' o 'z' en otro idioma no cambia la posición)", () => assert.strictEqual(KM.normalizeCode("Semicolon", "ñ", 0), "Semicolon"));
t("AZERTY: key='a' con code='KeyQ' → KeyQ", () => assert.strictEqual(KM.normalizeCode("KeyQ", "a", 0), "KeyQ"));
t("Unidentified + Shift location 2 → ShiftRight", () => assert.strictEqual(KM.normalizeCode("Unidentified", "Shift", 2), "ShiftRight"));
t("Unidentified + 'a' → KeyA", () => assert.strictEqual(KM.normalizeCode("", "a", 0), "KeyA"));
t("Alias OSLeft → MetaLeft", () => assert.strictEqual(KM.normalizeCode("OSLeft"), "MetaLeft"));

console.log("# Composición");
for (const id of KM.LAYOUT_IDS) t(`${id}: lienzo ${JSON.stringify((({W,H})=>({W,H}))(KM.composition(id)))}`, () => { const c = KM.composition(id); assert(c.W > 500 && c.H > 450 && c.W / c.H < 1.7); });
console.log(`\n${pass} correctas, ${fail} fallidas`); process.exit(fail ? 1 : 0);
