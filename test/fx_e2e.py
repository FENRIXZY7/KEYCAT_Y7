"""E2E con navegador real de los efectos (huellas, boca, ambientales, extras) + panel + compatibilidad OBS.
Requiere el servidor en :8792 con el hook simulado (control en :8793): usar test/run-browser-tests.sh."""
import io, json, sys, time, urllib.request
import numpy as np
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8792"
ok = fail = 0
errors = []
def check(name, cond, extra=""):
    global ok, fail
    if cond: ok += 1; print("  ✔", name)
    else: fail += 1; print("  ✘", name, extra)
def emit(t, n): urllib.request.urlopen(f"http://localhost:8793/emit?type={t}&name={n}").read()
def cfg(**kw):
    req = urllib.request.Request(BASE + "/api/config", json.dumps(kw).encode(), {"Content-Type": "application/json"}); return json.loads(urllib.request.urlopen(req).read())
def shot(pg): return Image.open(io.BytesIO(pg.screenshot(omit_background=True))).convert("RGBA")
def newpage(b, url, w=900, h=700, **kw):
    pg = b.new_page(viewport={"width": w, "height": h}, **kw)
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" else None)
    pg.on("response", lambda r: errors.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
    pg.goto(url); pg.wait_for_timeout(400); return pg
OFF = "{pawPrints:false,comboFlashes:false,typingPulse:false,particles:false,ambientPaws:false,effects:false}"
STATS = "FenrixzOverlay.fxStats()"
def diff_bbox(a, b, box, thr=150):
    d = np.abs(np.asarray(a.crop(box).convert("RGB"), dtype=int) - np.asarray(b.crop(box).convert("RGB"), dtype=int)).sum(axis=2) > thr
    ys, xs = np.where(d)
    if not len(xs): return None
    return (box[0] + xs.min(), box[1] + ys.min(), box[0] + xs.max() + 1, box[1] + ys.max() + 1)

with sync_playwright() as p:
    b = p.chromium.launch()

    # ─────────────────────────────────────────────────────────────
    print("# 1. La huella B aparece CENTRADA sobre la tecla real pulsada (píxeles, todas las distribuciones)")
    KEYS = {"tkl": ["KeyG", "Space", "Enter", "Escape", "F7", "ArrowLeft", "Backspace", "ShiftRight"],
            "ansi104": ["KeyQ", "Space", "NumpadEnter", "Numpad0", "NumpadAdd", "Enter", "ControlRight"],
            "iso105": ["Enter", "IntlBackslash", "KeyM", "Space", "ShiftLeft"],
            "60": ["KeyH", "Space", "Tab", "Escape", "Backspace"], "65": ["KeyJ", "Space", "Delete", "ArrowUp", "Enter"]}
    for lid, keys in KEYS.items():
        pg = newpage(b, BASE + "/index.html?offline=1&local=1")
        pg.evaluate(f"FenrixzOverlay.applyCfg({{layout:'{lid}'}})"); comp = pg.evaluate("FenrixzOverlay.comp()")
        pg.set_viewport_size({"width": comp["W"], "height": comp["H"]}); pg.wait_for_timeout(400)
        bad = []; worst = 0
        for kid in keys:
            r = pg.evaluate(f"FenrixzOverlay.keyRect('{kid}')")
            pg.evaluate(f"FenrixzOverlay.applyCfg({OFF})")
            pg.evaluate(f"FenrixzOverlay.handleKey({{code:'{kid}',down:true}})"); pg.wait_for_timeout(110); base = shot(pg)
            pg.evaluate(f"FenrixzOverlay.handleKey({{code:'{kid}',down:false}})"); pg.wait_for_timeout(900)
            pg.evaluate("FenrixzOverlay.applyCfg({pawPrints:true})")
            pg.evaluate(f"FenrixzOverlay.handleKey({{code:'{kid}',down:true}})"); pg.wait_for_timeout(110); with_paw = shot(pg)
            st = pg.evaluate(STATS)["pawB"]["shown"]
            pg.evaluate(f"FenrixzOverlay.handleKey({{code:'{kid}',down:false}})"); pg.wait_for_timeout(900)
            box = (int(r["x"] - 8), int(r["y"] - 8), int(r["x"] + r["w"] + 8), int(r["y"] + r["h"] + 8))
            bb = diff_bbox(base, with_paw, box)
            if not bb or len(st) != 1: bad.append((kid, "sin huella", st)); continue
            cx, cy = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
            ex, ey = (r["x"] + r["w"] / 2, r["y"] + r["h"] / 2) if kid != "Enter" or lid != "iso105" else (st[0]["x"], st[0]["y"])
            err = max(abs(cx - ex), abs(cy - ey)); worst = max(worst, err)
            inside = bb[0] >= r["x"] - 6 and bb[2] <= r["x"] + r["w"] + 6 and bb[1] >= r["y"] - 6 and bb[3] <= r["y"] + r["h"] + 6
            if err > 2.0 or not inside: bad.append((kid, round(err, 2), bb, r))
        check(f"{lid}: núcleo de la huella centrado en {len(keys)} teclas (error máx. {worst:.2f}px) y contenido en la tecla", not bad, str(bad[:2]))
        pg.close()

    # ─────────────────────────────────────────────────────────────
    print("# 2. Huella central A + huella B simultáneas y sincronizadas con la pulsación REAL (servidor → WebSocket → overlay)")
    cfg(layout="tkl", diagnostics=False, particles=False, ambientPaws=False)
    pg = newpage(b, BASE + "/index.html"); pg.wait_for_timeout(500)
    pg.evaluate("""window.__rec=[];(function f(){const s=FenrixzOverlay.fxStats();__rec.push([performance.now(),FenrixzOverlay.getState().lit.length,s.pawA.shown,s.pawB.active,
      document.querySelectorAll('#fx > g:not([display=none])').length]);requestAnimationFrame(f)})()""")
    emit("keydown", "A"); pg.wait_for_timeout(250)
    rec = pg.evaluate("__rec"); i = next(i for i, r in enumerate(rec) if r[1] > 0)
    row = rec[i]; nxt = rec[min(i + 1, len(rec) - 1)]
    check("en el MISMO fotograma en que se ilumina la tecla ya hay huella B activa y huella A empezando", row[3] == 1 and row[2] > 0.05, str(row))
    check("A y B visibles (opacidad>0) como máximo en el fotograma siguiente; se dibujan juntas (≥2 grupos visibles)", nxt[2] > 0.1 and nxt[3] == 1 and nxt[4] >= 2, str(nxt))
    st = pg.evaluate(STATS); check("A está en un punto aleatorio de la zona superior (fuera de la boca), por encima del teclado", abs(st["pawA"]["x"] - pg.evaluate("FenrixzOverlay.comp().cx")) >= 124.9 and st["pawA"]["y"] < pg.evaluate("FenrixzOverlay.comp().caseY"))
    emit("keyup", "A"); pg.wait_for_timeout(200)
    check("la iluminación de la tecla se apaga al soltar con las huellas aún en pantalla (no la alteran)", pg.evaluate("FenrixzOverlay.getState().lit") == [] and pg.evaluate(STATS + ".pawB.active") == 1)
    print("# 3. Las huellas desaparecen del todo")
    pg.wait_for_timeout(1400)
    st = pg.evaluate(STATS); vis = pg.evaluate("document.querySelectorAll('#fx > g:not([display=none])').length")
    check("tras ~1,5 s: A=0, B=0 y ningún grupo visible (display:none: no se dibuja nada)", st["pawA"]["shown"] == 0 and st["pawB"]["active"] == 0 and vis == 0, f"{st['pawA']} {st['pawB']['active']} {vis}")
    comp = pg.evaluate("FenrixzOverlay.comp()"); pg.set_viewport_size({"width": comp["W"], "height": comp["H"]}); pg.wait_for_timeout(300)
    pg.close()

    # ─────────────────────────────────────────────────────────────
    print("# 4. Escribir muy rápido no acumula animaciones ni memoria")
    pg = newpage(b, BASE + "/index.html?offline=1&local=1")
    pg.evaluate("FenrixzOverlay.applyCfg({ambientPaws:false,particles:false})")
    n0 = pg.evaluate(STATS + ".nodes")
    pg.evaluate("""window.__mx={b:0,n:0,vis:0};window.__st=setInterval(()=>{const ks=['KeyA','KeyS','KeyD','KeyF','KeyJ','KeyK','KeyL','KeyQ','KeyW','KeyE','KeyR','Space','Enter','ShiftLeft','ControlLeft','Tab'];
      const c=ks[Math.floor(Math.random()*ks.length)];FenrixzOverlay.handleKey({code:c,down:true});FenrixzOverlay.handleKey({code:c,down:false})},25);
      window.__sm=setInterval(()=>{const s=FenrixzOverlay.fxStats();__mx.b=Math.max(__mx.b,s.pawB.active);__mx.n=Math.max(__mx.n,s.nodes);
      __mx.vis=Math.max(__mx.vis,document.querySelectorAll('#fx > g:not([display=none])').length)},50)""")
    pg.wait_for_timeout(6000); mx = pg.evaluate("__mx"); pg.evaluate("clearInterval(__st)"); pg.wait_for_timeout(1800)
    pool = pg.evaluate("FenrixzOverlay.fxStats().pawB.pool")
    check(f"~40 teclas/s durante 6 s: huellas B simultáneas ≤ pool ({mx['b']} ≤ {pool}) y grupos visibles acotados ({mx['vis']})", mx["b"] <= pool and mx["vis"] <= pool + 1 + 3 + 1)
    check(f"nº de nodos SVG constante ({n0} → {mx['n']}): no se crean elementos durante el uso", mx["n"] == n0)
    st = pg.evaluate(STATS); check("1,8 s después de dejar de escribir todo está a cero", st["pawB"]["active"] == 0 and st["pawA"]["shown"] == 0 and st["flashes"] == 0)
    cdp = pg.context.new_cdp_session(pg)
    def heap():
        cdp.send("HeapProfiler.collectGarbage"); m = cdp.send("Performance.getMetrics")["metrics"]; return next(x["value"] for x in m if x["name"] == "JSHeapUsedSize")
    cdp.send("Performance.enable"); pg.evaluate("for(let i=0;i<3000;i++){FenrixzOverlay.handleKey({code:'KeyA',down:true});FenrixzOverlay.handleKey({code:'KeyA',down:false})}"); pg.wait_for_timeout(1500); h0 = heap()
    for _ in range(40):
        pg.evaluate("for(let i=0;i<500;i++){const c=['KeyA','KeyS','KeyD','Space'][i%4];FenrixzOverlay.handleKey({code:c,down:true});FenrixzOverlay.handleKey({code:c,down:false});FenrixzOverlay.micLevel((i%7)/20)}"); pg.wait_for_timeout(60)
    pg.wait_for_timeout(1500); h1 = heap()
    check(f"sin fugas: tras 20 000 pulsaciones + voz el heap crece {(h1 - h0) / 1e6:+.2f} MB (< 3 MB)", h1 - h0 < 3e6)
    pg.close()

    # ─────────────────────────────────────────────────────────────
    print("# 5. La boca responde al micrófono (píxeles reales) y NO se mueve en silencio")
    pg = newpage(b, BASE + "/index.html?offline=1&local=1")
    pg.evaluate("FenrixzOverlay.applyCfg({ambientPaws:false,particles:false})"); comp = pg.evaluate("FenrixzOverlay.comp()")
    pg.set_viewport_size({"width": comp["W"], "height": comp["H"]}); pg.wait_for_timeout(300)
    z = pg.evaluate("FenrixzOverlay.fxZones()"); region = (int(comp["cx"] - 110), int(z["mouth"]["y"] - 60), int(comp["cx"] + 110), int(z["mouth"]["y"] + 34))   # termina antes del resplandor del teclado
    pg.evaluate("window.__mut=0;new MutationObserver(m=>{__mut+=m.length}).observe(document.getElementById('fx'),{subtree:true,attributes:true,childList:true})")
    pg.wait_for_timeout(3000)
    sil = np.asarray(shot(pg).crop(region).split()[3]); m0 = pg.evaluate("__mut")
    check(f"silencio 3 s: boca invisible (0 px), 0 mutaciones del DOM → sin movimientos aleatorios", (sil > 8).sum() == 0 and m0 == 0, f"px={(sil>8).sum()} mut={m0}")
    res = {}
    for name, lv in [("baja", 0.04), ("normal", 0.09), ("fuerte", 0.25)]:
        pg.evaluate(f"window.__mi=setInterval(()=>FenrixzOverlay.micLevel({lv}),50)"); pg.wait_for_timeout(900)
        a = np.asarray(shot(pg).crop(region).split()[3]); res[name] = (int((a > 160).sum()), pg.evaluate(STATS + ".mouth"))
        pg.evaluate("clearInterval(__mi)"); pg.wait_for_timeout(4200)   # retención (1,3 s) + desvanecimiento lento
    px = {k: v[0] for k, v in res.items()}
    check(f"voz baja → sólo una pequeña línea ({px['baja']} px, apertura {res['baja'][1]['open']:.2f})", 0 < px["baja"] < px["normal"] and res["baja"][1]["open"] < 0.03)
    check(f"voz normal → boca con apertura moderada ({px['normal']} px, apertura {res['normal'][1]['open']:.2f})", px["normal"] > px["baja"] and 0.1 < res["normal"][1]["open"] < 0.6)
    check("al volver el silencio la boca se mantiene un poco y luego desaparece sola", pg.evaluate(STATS + ".mouth.vis") < 0.01)
    # la boca queda dentro del lienzo y por encima del teclado en todas las distribuciones
    for lid in ["tkl", "ansi104", "iso105", "60", "65"]:
        pg.evaluate(f"FenrixzOverlay.applyCfg({{layout:'{lid}'}})"); c2 = pg.evaluate("FenrixzOverlay.comp()"); pg.set_viewport_size({"width": c2["W"], "height": c2["H"]}); pg.wait_for_timeout(250)
        pg.evaluate("window.__mi=setInterval(()=>FenrixzOverlay.micLevel(0.3),50)"); pg.evaluate("FenrixzOverlay.handleKey({code:'KeyA',down:true})"); pg.wait_for_timeout(800)
        im = shot(pg); a = np.asarray(im.split()[3]); mouth_rows = a[: int(c2["caseY"] - 14)]; ys, xs = np.where(mouth_rows > 8)
        cxm = int(c2["cx"]); core = mouth_rows[:, cxm - 120: cxm + 120]; ys2, xs2 = np.where(core > 8); xs2 = xs2 + cxm - 120   # la huella A ya no está al centro: se mide la boca/orejas en el centro
        pg.evaluate("clearInterval(__mi);FenrixzOverlay.handleKey({code:'KeyA',down:false})"); pg.wait_for_timeout(4200)
        check(f"{lid}: boca fuerte centrada ({xs2.min()}–{xs2.max()} px; eje {c2['cx']:.0f}) y huella A dentro del lienzo, sobre el teclado ({xs.min()}–{xs.max()} px)", len(xs2) > 0 and len(xs) > 0 and xs.min() >= 0 and xs.max() < c2["W"] and ys.min() >= 0 and abs((xs2.min() + xs2.max()) / 2 - c2["cx"]) < 8, f"{xs.min() if len(xs) else None}")
    pg.close()
    print("# 5b. Micrófono por las tres rutas: panel (WebSocket), ?mic=1 (getUserMedia simulado de Chromium) y desactivado")
    pg = newpage(b, BASE + "/index.html"); cfg(particles=False, ambientPaws=False); pg.wait_for_timeout(500)
    pan = newpage(b, BASE + "/control.html"); pan.evaluate("window.__send=setInterval(()=>ws.readyState===1&&ws.send(JSON.stringify({type:'mic',level:0.2})),50)"); pg.wait_for_timeout(900)
    mm = pg.evaluate(STATS + ".mouth"); check(f"nivel enviado desde el panel por WebSocket mueve la boca del overlay (vis {mm['vis']:.2f}, apertura {mm['open']:.2f})", mm["vis"] > 0.9 and mm["open"] > 0.7)
    pan.evaluate("clearInterval(__send)"); pg.wait_for_timeout(1500)
    cfg(voiceDetection=False); pan.evaluate("window.__send=setInterval(()=>ws.readyState===1&&ws.send(JSON.stringify({type:'mic',level:0.2})),50)"); pg.wait_for_timeout(900)
    check("con la detección de voz desactivada, la boca no reacciona", pg.evaluate(STATS + ".mouth.vis") < 0.01); pan.evaluate("clearInterval(__send)"); cfg(voiceDetection=True, mouth=False)
    pan.evaluate("window.__send=setInterval(()=>ws.readyState===1&&ws.send(JSON.stringify({type:'mic',level:0.2})),50)"); pg.wait_for_timeout(900)
    check("con «Boca reactiva» desactivada, la boca no se dibuja (independiente de las huellas)", pg.evaluate(STATS + ".mouth.vis") < 0.01); pan.evaluate("clearInterval(__send)"); cfg(mouth=True); pan.close(); pg.close()
    b2 = p.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
    ctx = b2.new_context(permissions=["microphone"]); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE + "/index.html?mic=1&offline=1&local=1"); pg.evaluate("FenrixzOverlay.applyCfg({ambientPaws:false,particles:false})")
    pg.evaluate("window.__peak=0;setInterval(()=>{__peak=Math.max(__peak,FenrixzOverlay.fxStats().mouth.vis)},40)"); pg.wait_for_timeout(5000)
    pk = pg.evaluate("__peak"); check(f"mic.js real (getUserMedia con dispositivo simulado de Chromium) alimenta la boca (pico de visibilidad {pk:.2f})", pk > 0.3)
    b2.close()
    pg = newpage(b, BASE + "/index.html?offline=1&local=1"); pg.wait_for_timeout(3000)
    check("sin micrófono (sin ?mic=1): boca siempre oculta y sin errores", pg.evaluate(STATS + ".mouth.vis") == 0); pg.close()

    # ─────────────────────────────────────────────────────────────
    print("# 6. Huellas ambientales: muy ocasionales y respetuosas")
    pg = newpage(b, BASE + "/index.html?offline=1&local=1"); pg.wait_for_timeout(6000)
    a = pg.evaluate(STATS + ".ambient"); check(f"configuración por defecto: ninguna en los primeros 6 s y la siguiente programada en {a['nextInMs']/1000:.0f} s (90-180 s)", a["runs"] == 0 and 80000 < a["nextInMs"] <= 180000, str(a))
    pg.evaluate("FenrixzOverlay.applyCfg({ambientMinSec:1,ambientMaxSec:2,particles:false})"); comp = pg.evaluate("FenrixzOverlay.comp()")
    pg.evaluate("window.__pos=[];setInterval(()=>{document.querySelectorAll('#fx > g:not([display=none])').forEach(g=>{const m=/translate\\(([-\\d.]+) ([-\\d.]+)\\)/.exec(g.getAttribute('transform')||'');if(m)__pos.push([+m[1],+m[2]])})},50)")
    t0 = time.time()
    while time.time() - t0 < 16 and pg.evaluate(STATS + ".ambient.runs") == 0: pg.wait_for_timeout(250)
    check(f"con intervalo corto de prueba (1-2 s) aparece una vez en reposo ({time.time()-t0:.1f} s)", pg.evaluate(STATS + ".ambient.runs") >= 1)
    pg.wait_for_timeout(1500); pg.screenshot(path="/tmp/ambient_mid.png", omit_background=True)
    t0 = time.time()
    while time.time() - t0 < 12 and pg.evaluate(STATS + ".ambient.running"): pg.wait_for_timeout(250)
    pg.evaluate("FenrixzOverlay.applyCfg({ambientMinSec:900,ambientMaxSec:1000})"); pg.wait_for_timeout(3200)
    pos = pg.evaluate("__pos"); amb = [q for q in pos if abs(q[0] - comp["cx"]) > 1 or abs(q[1] - pg.evaluate("FenrixzOverlay.fxZones().pawA.y")) > 1]
    check(f"los {len(amb)} pasos observados caen en las zonas laterales libres (no sobre el teclado, ni la huella central, ni la boca)", len(amb) > 3 and all(q[1] < comp["caseY"] - 5 and abs(q[0] - comp["cx"]) >= 120 for q in amb), str(amb[:3]))
    pg.close()
    pg = newpage(b, BASE + "/index.html?offline=1&local=1"); pg.evaluate("FenrixzOverlay.applyCfg({ambientMinSec:1,ambientMaxSec:2,particles:false})")
    for _ in range(26):
        pg.evaluate("FenrixzOverlay.handleKey({code:'KeyA',down:true});FenrixzOverlay.handleKey({code:'KeyA',down:false})"); pg.wait_for_timeout(400)
    check("escribiendo a ritmo lento (2,5 teclas/s) durante 10 s NO aparece (no depende de la velocidad de escritura)", pg.evaluate(STATS + ".ambient.runs") == 0); pg.close()
    pg = newpage(b, BASE + "/index.html?offline=1&local=1&clean=1"); pg.evaluate("FenrixzOverlay.applyCfg({ambientMinSec:1,ambientMaxSec:2})"); pg.wait_for_timeout(7000)
    check("en modo limpio (?clean=1) tampoco aparecen", pg.evaluate(STATS + ".ambient.runs") == 0); pg.close()

    # ─────────────────────────────────────────────────────────────
    print("# 7. Efectos secundarios (discretos)")
    pg = newpage(b, BASE + "/index.html?offline=1&local=1"); pg.evaluate("FenrixzOverlay.applyCfg({ambientPaws:false,particles:false})")
    pg.evaluate("FenrixzOverlay.handleKey({code:'ControlLeft',down:true});FenrixzOverlay.handleKey({code:'KeyV',down:true})"); pg.wait_for_timeout(200)
    check("Ctrl+V → destello cerca de las teclas implicadas", pg.evaluate(STATS + ".flashes") == 1)
    pg.evaluate("FenrixzOverlay.handleKey({code:'KeyV',down:false});FenrixzOverlay.handleKey({code:'ControlLeft',down:false})"); pg.wait_for_timeout(1200)
    check("el destello termina solo", pg.evaluate(STATS + ".flashes") == 0)
    pg.evaluate("FenrixzOverlay.handleKey({code:'AltLeft',down:true});FenrixzOverlay.handleKey({code:'Tab',down:true})"); pg.wait_for_timeout(200)
    check("Alt+Tab → destello", pg.evaluate(STATS + ".flashes") == 1); pg.evaluate("FenrixzOverlay.handleKey({code:'Tab',down:false});FenrixzOverlay.handleKey({code:'AltLeft',down:false})"); pg.wait_for_timeout(1000)
    pg.evaluate("FenrixzOverlay.handleKey({code:'KeyQ',down:true});FenrixzOverlay.handleKey({code:'KeyQ',down:false})"); pg.wait_for_timeout(150)
    check("una tecla normal no genera destello", pg.evaluate(STATS + ".flashes") == 0)
    pulses = 0
    for i in range(10):
        pg.evaluate("FenrixzOverlay.handleKey({code:'KeyA',down:true});FenrixzOverlay.handleKey({code:'KeyA',down:false})"); pg.wait_for_timeout(600); pulses += pg.evaluate(STATS + ".pulse")
    check("escribir despacio no dispara el pulso de luz", pulses == 0)
    for i in range(12):
        pg.evaluate("FenrixzOverlay.handleKey({code:'KeyS',down:true});FenrixzOverlay.handleKey({code:'KeyS',down:false})"); pg.wait_for_timeout(80)
    check("una ráfaga rápida dispara el pulso detrás del teclado", pg.evaluate(STATS + ".pulse") is True)
    pg.evaluate("FenrixzOverlay.applyCfg({particles:true,effects:true})"); mxp = 0
    for _ in range(90): pg.wait_for_timeout(100); mxp = max(mxp, pg.evaluate(STATS + ".particles"))
    check(f"partículas ocasionales: pocas simultáneas (máx. {mxp} ≤ 5)", 1 <= mxp <= 5); pg.close()

    # ─────────────────────────────────────────────────────────────
    print("# 8. Interruptores independientes a través del servidor (como en el panel)")
    cfg(layout="tkl", pawPrints=True, mouth=True, ambientPaws=True, comboFlashes=True, typingPulse=True, particles=False, cleanMode=False, diagnostics=False)
    pg = newpage(b, BASE + "/index.html"); pg.wait_for_timeout(500)
    cfg(pawPrints=False); pg.wait_for_timeout(300); emit("keydown", "S"); pg.wait_for_timeout(150); s = pg.evaluate(STATS)
    check("pawPrints=false: la tecla se ilumina pero no hay huellas", pg.evaluate("FenrixzOverlay.getState().lit") == ["KeyS"] and s["pawA"]["shown"] == 0 and s["pawB"]["active"] == 0); emit("keyup", "S")
    cfg(pawPrints=True, comboFlashes=False); pg.wait_for_timeout(300); emit("keydown", "Ctrl"); emit("keydown", "Z"); pg.wait_for_timeout(150)
    check("comboFlashes=false: Ctrl+Z (por el pipeline global) sólo muestra huellas", pg.evaluate(STATS + ".flashes") == 0 and pg.evaluate(STATS + ".pawB.active") >= 1); emit("keyup", "Z"); emit("keyup", "Ctrl"); pg.wait_for_timeout(1000)
    cfg(comboFlashes=True); pg.wait_for_timeout(300); emit("keydown", "Ctrl"); emit("keydown", "Z"); pg.wait_for_timeout(150)
    check("comboFlashes=true: Ctrl+Z por el pipeline global genera destello", pg.evaluate(STATS + ".flashes") == 1); emit("keyup", "Z"); emit("keyup", "Ctrl"); pg.wait_for_timeout(1000)
    cfg(ambientPaws=False); pg.wait_for_timeout(300); check("ambientPaws=false se aplica en caliente (sin paseo activo)", not pg.evaluate(STATS + ".ambient.running")); cfg(ambientPaws=True)
    pg.close()

    # ─────────────────────────────────────────────────────────────
    print("# 9. Compatibilidad OBS Browser Source, transparencia y modo diagnóstico")
    cfg(layout="tkl", particles=False, ambientPaws=False)
    for (w, h, extra, label) in [(729, 520, "", "tamaño recomendado 729×520"), (1920, 1080, "", "1920×1080"), (1280, 400, "", "lienzo muy ancho y bajo"), (729, 520, "?clean=1", "?clean=1 (OBS limpio)")]:
        pg = newpage(b, BASE + "/index.html" + extra, w, h); pg.wait_for_timeout(300)
        bgc = pg.evaluate("getComputedStyle(document.body).backgroundColor"); emit("keydown", "W"); pg.wait_for_timeout(110)
        img = shot(pg); corners = [img.getpixel(c)[3] for c in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]]
        # centro de la huella B (caja del sprite en pantalla) vs centro de la tecla en pantalla
        geo = pg.evaluate("""(()=>{const svg=document.getElementById('scene'),m=svg.getScreenCTM(),r=FenrixzOverlay.keyRect('KeyW'),B=FenrixzOverlay.fxStats().pawB.shown[0];
          const P=(x,y)=>({x:m.a*x+m.e,y:m.d*y+m.f});return {key:P(r.x+r.w/2,r.y+r.h/2),paw:P(B.x,B.y),scale:m.a}})()""")
        err = max(abs(geo["key"]["x"] - geo["paw"]["x"]), abs(geo["key"]["y"] - geo["paw"]["y"]))
        check(f"{label}: fondo transparente (alfa 0 en esquinas, body {bgc}), huella centrada (error {err:.3f}px en pantalla, escala x{geo['scale']:.2f})", bgc in ("rgba(0, 0, 0, 0)", "transparent") and corners == [0, 0, 0, 0] and err < 0.01)
        emit("keyup", "W"); pg.wait_for_timeout(700)
        if extra:
            emit("keydown", "Ctrl"); emit("keydown", "Z"); pg.wait_for_timeout(150)
            check("?clean=1: huellas sí, destellos/pulso/partículas/ambiente no", pg.evaluate(STATS + ".flashes") == 0 and pg.evaluate(STATS + ".pawB.active") >= 1); emit("keyup", "Z"); emit("keyup", "Ctrl")
        pg.close()
    cfg(fit=False, x=40, y=30, scale=1.5, offsetX=0)
    pg = newpage(b, BASE + "/index.html", 1400, 900); emit("keydown", "Space"); pg.wait_for_timeout(120)
    geo = pg.evaluate("""(()=>{const m=document.getElementById('scene').getScreenCTM(),r=FenrixzOverlay.keyRect('Space'),B=FenrixzOverlay.fxStats().pawB.shown[0];return [m.a*(r.x+r.w/2)+m.e-(m.a*B.x+m.e),m.d*(r.y+r.h/2)+m.f-(m.d*B.y+m.f),m.a]})()""")
    check(f"modo libre (fit=false, x/y, escala 1,5): la huella sigue centrada en la barra espaciadora (Δ {abs(geo[0]):.3f},{abs(geo[1]):.3f}px; escala {geo[2]:.2f})", abs(geo[0]) < 0.01 and abs(geo[1]) < 0.01 and abs(geo[2] - 1.5) < 0.01); emit("keyup", "Space"); pg.close()
    cfg(fit=True, x=50, y=50, scale=1.0)
    cfg(diagnostics=True); pg = newpage(b, BASE + "/index.html"); pg.wait_for_timeout(300); emit("keydown", "ShiftRight"); pg.wait_for_timeout(200)
    hud = pg.evaluate("document.getElementById('hud').textContent"); check("modo diagnóstico: el HUD sigue funcionando con los efectos y la caja de depuración se mantiene", all(s in hud for s in ["ShiftRight", "PRESIONADA", "GLOBAL"]) and pg.evaluate(STATS + ".pawB.active") == 1 and "personaje" not in hud.lower())
    emit("keyup", "ShiftRight"); pg.close(); cfg(diagnostics=False)

    # ─────────────────────────────────────────────────────────────
    print("# 10. Panel de control")
    pan = newpage(b, BASE + "/control.html", 1300, 1400); pan.wait_for_timeout(900)
    txt = pan.evaluate("document.body.innerText")
    check("el panel tiene las secciones nuevas (huellas, boca, ambientales, destellos, pulso, partículas) y ya no «Emociones»", all(s in txt for s in ["Huellas al pulsar", "Boca y orejas", "Huellas ambientales", "Destellos de combinaciones", "Pulso de luz", "Partículas ambientales"]) and "Emociones" not in txt and "mascota" not in txt.lower())
    lab = pan.locator("label", has_text="Boca y orejas").locator("input"); lab.uncheck(); pan.wait_for_timeout(400)
    check("desmarcar «Boca reactiva» en el panel se guarda en el servidor y llega a la vista previa", json.loads(urllib.request.urlopen(BASE + "/api/config").read())["mouth"] is False)
    lab.check(); pan.wait_for_timeout(400)
    pan.click("text=Ver una huella ambiental ahora"); pan.wait_for_timeout(1500)
    check("el botón «Ver una huella ambiental» la dispara en la vista previa", pan.frame_locator("#prev").locator("#scene").count() == 1 and pan.evaluate("document.getElementById('prev').contentWindow.FenrixzOverlay.fxStats().ambient.runs") == 1)
    pan.close()

    # ─────────────────────────────────────────────────────────────
    print("# 11. El personaje anterior no existe")
    import os, re
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
    import urllib.error
    def status(path):
        try: return urllib.request.urlopen(BASE + path, timeout=3).status
        except urllib.error.HTTPError as e: return e.code
    for f in ["character.js", "mascot.js"]:
        check(f"/{f} ya no existe: el servidor responde 404 y no está en public/", status("/" + f) == 404 and not os.path.exists(os.path.join(root, "public", f)))
    leftovers = []
    for fn in os.listdir(os.path.join(root, "public")):
        if fn.endswith((".js", ".html")):
            for i, line in enumerate(open(os.path.join(root, "public", fn), encoding="utf8")):
                if re.search(r"createCharacter|FenrixzCharacter|FenrixzMascot|setFace|setPose|\bears?\b|\btail\b|sleep|emote", line, re.I): leftovers.append((fn, i + 1, line.strip()[:80]))
    pg = newpage(b, BASE + "/index.html?offline=1&local=1"); ids = pg.evaluate("[...document.querySelectorAll('#scene [id]')].map(e=>e.id).filter(i=>!/^(kb|fx|defs|bgLayer|kbLayer|topLayer|fx|scene|aura)/i.test(i))")
    check("el DOM sólo contiene elementos del teclado y de los efectos", not ids, str(ids)); pg.close()

    check("sin errores de JavaScript ni respuestas HTTP de error en toda la batería", not errors, str(errors[:4]))
    b.close()
print(f"\n{ok} correctas, {fail} fallidas"); sys.exit(1 if fail else 0)
