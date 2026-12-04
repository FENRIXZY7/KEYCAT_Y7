/*
 * FENRIXZ Y7 · fx/logic.js — constantes y funciones puras (se prueban en Node sin DOM)
 * Módulo del motor de efectos (ver public/fx.js). Funciona en navegador (window.FenrixzFXParts.logic) y en Node (require).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"));
  else { const P = (root.FenrixzFXParts = root.FenrixzFXParts || {}); P.logic = factory(P.core); }
})(typeof window !== "undefined" ? window : this, function (core) {
  "use strict";
  const { clamp } = core;

  // ───────────────────────── Funciones puras (probadas en Node) ─────────────────────────
  const POOL = { pawB: 8, ambient: 8, scatter: 6, flash: 3, particles: 7 };
  const SCATTER = { maxActive: 4, minDelayMs: 1700, maxDelayMs: 4200, minLifeMs: 4200, maxLifeMs: 6800, minSize: 11, maxSize: 21 };
  // Boca: tras la última voz se mantiene `holdMs` y luego se desvanece despacio (fadeRate: más bajo = más lento). La voz baja se ve más.
  const MOUTH_T = { holdMs: 1300, holdVis: 0.8, fadeRate: 3.2, lowVis: 0.55 };
  const AMBIENT = { minSec: 90, maxSec: 180, retryMinMs: 4000, retryMaxMs: 9000, quietKeyMs: 4000, quietMicMs: 3000 };

  /** Intervalo aleatorio (ms) hasta la siguiente aparición ambiental. */
  function ambientDelay(minSec, maxSec, rnd) {
    const a = Math.max(1, Number(minSec) || AMBIENT.minSec);
    const b = Math.max(a, Number(maxSec) || AMBIENT.maxSec);
    return (a + (b - a) * (rnd ? rnd() : Math.random())) * 1000;
  }

  /**
   * ¿Puede empezar ahora una caminata ambiental? Sólo si ninguna otra animación importante ocupa la escena.
   * st = { now, lastKeyAt, lastMicAt, pawAShown, mouthVis, flashActive, pulseActive, running, hidden }
   */
  function ambientEligible(st) {
    if (st.hidden || st.running) return false;
    if (st.now - st.lastKeyAt < AMBIENT.quietKeyMs) return false;     // escribiendo (o acaba de hacerlo)
    if (st.now - st.lastMicAt < AMBIENT.quietMicMs) return false;     // hablando (o acaba de hacerlo)
    if (st.pawAShown > 0.03 || st.mouthVis > 0.05) return false;
    if (st.flashActive || st.pulseActive) return false;
    return true;
  }

  /**
   * Nivel de micrófono (RMS 0..1) → objetivo visual de la boca.
   * thr = umbral de "voz normal". Bandas: silencio < 0.35·thr ≤ baja < thr ≤ normal < 2.2·thr ≤ fuerte.
   * Devuelve valores continuos 0..1: vis (opacidad), open (apertura), lines (intensidad de las líneas laterales),
   * curl (0 = línea recta, 1 = boca "ω"), size (escala del conjunto).
   */
  function micTargets(l, thr) {
    const gate = thr * 0.35, loud = thr * 2.2, max = thr * 3.5;
    if (!(l >= gate)) return { band: "silence", vis: 0, open: 0, lines: 0, curl: 0, size: 0.5 };
    if (l < thr) {
      const t = (l - gate) / (thr - gate);
      return { band: "low", vis: MOUTH_T.lowVis + 0.25 * t, open: 0, lines: 0.12, curl: 0, size: 0.5 + 0.12 * t };
    }
    if (l < loud) {
      const t = (l - thr) / (loud - thr);
      return { band: "normal", vis: 1, open: 0.14 + 0.4 * t, lines: 0.3 + 0.3 * t, curl: 1, size: 0.86 + 0.1 * t };
    }
    const t = clamp((l - loud) / (max - loud), 0, 1);
    return { band: "loud", vis: 1, open: 0.54 + 0.46 * t, lines: 0.6 + 0.4 * t, curl: 1, size: 0.96 + 0.2 * t };
  }

  /** Tamaño de la huella de tecla: se adapta al espacio disponible (lado menor de la tecla). */
  function pawSize(w, h) { return clamp(Math.min(w, h) * 0.64, 12, 42); }

  /** Centroide (por área) de un polígono [[x,y]…]. */
  function polyCentroid(pts) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length], cr = x0 * y1 - x1 * y0;
      a += cr; cx += (x0 + x1) * cr; cy += (y0 + y1) * cr;
    }
    a *= 0.5;
    return a ? [cx / (6 * a), cy / (6 * a)] : pts[0];
  }

  /** Centro visual y tamaño de huella de una tecla ({x,y,w,h,k} del teclado). U = píxeles por key unit. */
  function keyAnchor(s, U) {
    if (s.k && s.k.poly) {                       // Enter ISO en "L": centro del área, no de la caja
      const [px, py] = polyCentroid(s.k.poly);
      return { x: s.x + px * U, y: s.y + py * U, size: pawSize(s.w - 0.25 * U, U) };
    }
    return { x: s.x + s.w / 2, y: s.y + s.h / 2, size: pawSize(s.w, s.h) };
  }

  const isCtrl = (c) => c === "ControlLeft" || c === "ControlRight";
  const isAlt = (c) => c === "AltLeft";                 // AltRight es AltGr en muchos idiomas: no cuenta
  const isShift = (c) => c === "ShiftLeft" || c === "ShiftRight";
  const COMBO_KEYS = { KeyC: "cyan", KeyV: "pink", KeyX: "purple", KeyZ: "cyan", KeyY: "cyan", KeyS: "purple", KeyA: "pink" };
  /**
   * ¿La pulsación `code` (con las teclas físicas `held` ya pulsadas, incluida ella) es un atajo con destello?
   * → { name, kind, codes:[modificador, tecla], small } | null
   */
  function comboFor(code, held) {
    const codes = held instanceof Map ? [...held.keys()] : [...held];       // acepta Set, Map (código→instante) o array
    const has = (fn) => { for (const c of codes) if (fn(c)) return c; return null; };
    if (isShift(code)) {
      const others = codes.some((c) => c !== code && !isShift(c));
      return others ? null : { name: "Shift", kind: "purple", codes: [code], small: true };
    }
    const ctrl = has(isCtrl), alt = has(isAlt);
    if (ctrl && !alt && COMBO_KEYS[code]) return { name: "Ctrl+" + code.slice(3), kind: COMBO_KEYS[code], codes: [ctrl, code], small: false };
    if (alt && !ctrl && code === "Tab") return { name: "Alt+Tab", kind: "cyan", codes: [alt, code], small: false };
    return null;
  }

  /** Ráfaga de escritura: ¿las últimas `n` pulsaciones caben en `windowMs`? (times = marcas de tiempo, más antigua primero) */
  function typingBurst(times, now, n, windowMs) {
    return times.length >= n && now - times[times.length - n] <= windowMs;
  }

  /**
   * Trayectoria corta y fluida de huellas ("pasos") dentro de una región libre {x0,y0,x1,y1}.
   * rnd = generador 0..1 inyectable (determinista en pruebas).
   */
  function planWalk(R, rnd) {
    const m = 14, span = R.x1 - R.x0;
    const len = Math.max(60, Math.min(span - m * 2, 190 + rnd() * 50));
    const rightward = rnd() < 0.5;
    const free = Math.max(0, span - m * 2 - len);
    const sx = rightward ? R.x0 + m + rnd() * free : R.x1 - m - rnd() * free;
    const ex = sx + (rightward ? len : -len);
    const yMin = R.y0 + 10, yMax = R.y1 - 10;
    const sy = yMin + rnd() * (yMax - yMin);
    const ey = clamp(sy + (rnd() - 0.5) * 70, yMin, yMax);
    const mx = (sx + ex) / 2, my = (sy + ey) / 2, dx = ex - sx, dy = ey - sy, L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L, bend = (rnd() < 0.5 ? -1 : 1) * (14 + rnd() * 18);
    const cx = mx + nx * bend, cy = my + ny * bend;                         // punto de control de la curva
    const n = clamp(Math.round(L / 32) + 1, 4, 7);
    const steps = [];
    let foot = rnd() < 0.5 ? -1 : 1, at = 0;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), iu = 1 - u;
      const bx = iu * iu * sx + 2 * iu * u * cx + u * u * ex, by = iu * iu * sy + 2 * iu * u * cy + u * u * ey;
      const tx = 2 * iu * (cx - sx) + 2 * u * (ex - cx), ty = 2 * iu * (cy - sy) + 2 * u * (ey - cy), tl = Math.hypot(tx, ty) || 1;
      const px = -ty / tl, py = tx / tl;                                     // normal: separa pie izq./der.
      const r = rnd();
      steps.push({
        x: clamp(bx + px * 6 * foot, R.x0, R.x1), y: clamp(by + py * 6 * foot, R.y0, R.y1),
        rot: (Math.atan2(ty, tx) * 180) / Math.PI + 90 + (rnd() - 0.5) * 18,
        size: 14 * (0.85 + rnd() * 0.3), peak: 0.32 + rnd() * 0.23,
        kind: r < 0.5 ? "purple" : r < 0.8 ? "pink" : "cyan", at
      });
      foot = -foot; at += 400 + rnd() * 80;
    }
    return { steps, len: L };
  }


  /**
   * Huellas aleatorias de la zona superior: elige posición, tamaño, giro y color de UNA huella nueva.
   * spots = [{x1,x0,y0,y1}] tramos libres (izq./der. de la boca); taken = [{x,y,size}] huellas ya visibles.
   * Prueba varias posiciones y se queda con la que quede más separada de las demás (no se amontonan).
   */
  function pickScatter(spots, taken, rnd) {
    const total = spots.reduce((a, r) => a + Math.max(0, r.x1 - r.x0), 0) || 1;
    let best = null;
    for (let i = 0; i < 10; i++) {
      let u = rnd() * total, R = spots[spots.length - 1];
      for (const r of spots) { const w = Math.max(0, r.x1 - r.x0); if (u < w) { R = r; break; } u -= w; }
      const size = SCATTER.minSize + (SCATTER.maxSize - SCATTER.minSize) * Math.pow(rnd(), 1.3);   // más pequeñas que grandes
      const c = { x: R.x0 + rnd() * (R.x1 - R.x0), y: R.y0 + rnd() * (R.y1 - R.y0), size };
      let d = Infinity;
      for (const t of taken) d = Math.min(d, Math.hypot(t.x - c.x, t.y - c.y) - (t.size + size) * 0.5);
      if (!best || d > best.d) best = { d, c };
      if (d > 34) break;
    }
    const r = rnd();
    return {
      x: best.c.x, y: best.c.y, size: best.c.size, rot: (rnd() - 0.5) * 70,
      kind: r < 0.45 ? "purple" : r < 0.75 ? "pink" : "cyan",
      peak: 0.26 + rnd() * 0.22, life: SCATTER.minLifeMs + rnd() * (SCATTER.maxLifeMs - SCATTER.minLifeMs)
    };
  }

  /**
   * Huella central: elige un punto aleatorio de la zona superior (tramos libres a ambos lados de la boca).
   * spots = [{x0,x1,y0,y1}]; prev = posición anterior {x,y} (se evita repetir sitio); taken = otras huellas visibles; size = diámetro.
   * Prueba varias posiciones y se queda con la más alejada de la anterior y de las demás.
   */
  function pickTopSpot(spots, prev, taken, size, rnd) {
    const half = size * 0.5, usable = spots.map((r) => ({ x0: r.x0 + half, x1: r.x1 - half, y0: r.y0 + half, y1: r.y1 - half })).filter((r) => r.x1 > r.x0 && r.y1 > r.y0);
    const L = usable.length ? usable : spots.map((r) => ({ x0: (r.x0 + r.x1) / 2, x1: (r.x0 + r.x1) / 2, y0: (r.y0 + r.y1) / 2, y1: (r.y0 + r.y1) / 2 }));
    const total = L.reduce((a, r) => a + Math.max(1, r.x1 - r.x0), 0);
    let best = null;
    for (let i = 0; i < 8; i++) {
      let u = rnd() * total, R = L[L.length - 1];
      for (const r of L) { const w = Math.max(1, r.x1 - r.x0); if (u < w) { R = r; break; } u -= w; }
      const c = { x: R.x0 + rnd() * (R.x1 - R.x0), y: R.y0 + rnd() * (R.y1 - R.y0) };
      let d = prev ? Math.hypot(prev.x - c.x, prev.y - c.y) : 1e3;
      for (const t of taken) d = Math.min(d, Math.hypot(t.x - c.x, t.y - c.y) - (t.size + size) * 0.5 + 40);
      if (!best || d > best.d) best = { d, c };
      if (d > 90) break;
    }
    return best.c;
  }

  return { POOL, SCATTER, MOUTH_T, AMBIENT,
    util: { pickTopSpot, pickScatter, ambientDelay, ambientEligible, micTargets, pawSize, polyCentroid, keyAnchor, comboFor, typingBurst, planWalk } };
});
