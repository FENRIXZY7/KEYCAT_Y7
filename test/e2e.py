"""E2E con navegador real. Requiere el servidor en :8792 (hook simulado, control en :8793)."""
import sys, io, json, urllib.request, time
from PIL import Image
from playwright.sync_api import sync_playwright
BASE = "http://localhost:8792"
ok = fail = 0
def check(name, cond, extra=""):
    global ok, fail
    if cond: ok += 1; print("  ✔", name)
    else: fail += 1; print("  ✘", name, extra)
def emit(t, n): urllib.request.urlopen(f"http://localhost:8793/emit?type={t}&name={n}").read()
def cfg(**kw):
    req = urllib.request.Request(BASE + "/api/config", json.dumps(kw).encode(), {"Content-Type": "application/json"}); urllib.request.urlopen(req).read()

def pink_count(img, r):
    x0, y0, x1, y1 = [int(v) for v in r]
    c = 0
    px = img.load()
    for y in range(max(0, y0), min(img.height, y1)):
        for x in range(max(0, x0), min(img.width, x1)):
            R, G, B, A = px[x, y]
            if A > 200 and R > 240 and 185 < G < 232 and B > 232: c += 1
    return c

with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    print("# Todas las teclas de todas las distribuciones (píxeles)")
    pg = b.new_page(viewport={"width": 900, "height": 700})
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE + "/index.html?offline=1&local=1&clean=1")
    for lid in ["tkl", "ansi104", "iso105", "60", "65"]:
        pg.evaluate(f"FenrixzOverlay.applyCfg({{layout:'{lid}',particles:false,effects:false}})")
        pg.wait_for_timeout(300)
        ids = pg.evaluate("[...document.querySelectorAll('[data-key]')].map(e=>e.dataset.key)")
        rects = pg.evaluate("Object.fromEntries([...document.querySelectorAll('[data-key]')].map(e=>{const r=e.getBoundingClientRect();return [e.dataset.key,[r.left,r.top,r.right,r.bottom]]}))")
        wrong = []
        for kid in ids:
            pg.evaluate(f"FenrixzOverlay.handleKey({{code:'{kid}',down:true}})")
            pg.wait_for_timeout(110)
            st = pg.evaluate("FenrixzOverlay.getState()")
            img = Image.open(io.BytesIO(pg.screenshot(omit_background=True))).convert("RGBA")
            counts = {k: pink_count(img, r) for k, r in rects.items()}
            best = max(counts, key=counts.get)
            if st["lit"] != [kid] or best != kid or counts[kid] < 15: wrong.append((kid, st["lit"], best, counts[kid]))
            pg.evaluate(f"FenrixzOverlay.handleKey({{code:'{kid}',down:false}})")
            pg.wait_for_timeout(20)
        check(f"{lid}: las {len(ids)} teclas iluminan SU tecla (y sólo ella)", not wrong, str(wrong[:4]))
        pg.wait_for_timeout(700)
        check(f"{lid}: tras soltar todo, no queda ninguna tecla encendida", pg.evaluate("FenrixzOverlay.getState().lit.length") == 0 and pg.evaluate("[...document.querySelectorAll('#topLayer > g')].every(g=>+g.getAttribute('opacity')<0.02)"))
    pg.close()

    print("# Pipeline GLOBAL (servidor + hook simulado) con la ventana SIN foco")
    pg = b.new_page(viewport={"width": 900, "height": 700})
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE + "/index.html"); pg.wait_for_timeout(600)
    cfg(layout="ansi104", diagnostics=False); pg.wait_for_timeout(400)
    pg.evaluate("window.blur(); document.activeElement && document.activeElement.blur()")
    check("la mascota sabe que la captura global está activa", pg.evaluate("FenrixzOverlay.getState().hook") is True)
    for name, vis in [("A","KeyA"),("W","KeyW"),("Space","Space"),("Shift","ShiftLeft"),("ShiftRight","ShiftRight"),("Enter","Enter"),("NumpadEnter","NumpadEnter"),("CtrlRight","ControlRight"),("ArrowUp","ArrowUp"),("Numpad1","Numpad1")]:
        emit("keydown", name); pg.wait_for_timeout(120)
        lit = pg.evaluate("FenrixzOverlay.getState().lit")
        emit("keyup", name); pg.wait_for_timeout(120)
        after = pg.evaluate("FenrixzOverlay.getState().lit")
        check(f"global {name} → ilumina {vis} y se apaga al soltar", lit == [vis] and after == [], f"{lit} / {after}")
    emit("keydown", "Shift"); emit("keydown", "ShiftRight"); emit("keydown", "A"); pg.wait_for_timeout(150)
    check("Shift izq + Shift der + A a la vez = 3 teclas distintas", sorted(pg.evaluate("FenrixzOverlay.getState().lit")) == ["KeyA","ShiftLeft","ShiftRight"])
    emit("keyup", "Shift"); pg.wait_for_timeout(100)
    check("soltar Shift izquierdo deja encendido el derecho", sorted(pg.evaluate("FenrixzOverlay.getState().lit")) == ["KeyA","ShiftRight"])
    emit("keyup", "ShiftRight"); emit("keyup", "A"); pg.wait_for_timeout(100)
    emit("keydown", "S"); emit("keydown", "S"); emit("keydown", "S"); pg.wait_for_timeout(100)
    check("repeticiones de teclado no duplican ni bloquean", pg.evaluate("FenrixzOverlay.getState().held") == ["KeyS"]); emit("keyup", "S")
    pg.wait_for_timeout(100)
    emit("keydown", "D"); pg.wait_for_timeout(100)
    pg.evaluate("FenrixzOverlay.getState().lit")  # sincroniza
    # Auto-distribución
    cfg(layout="auto"); pg.wait_for_timeout(400)
    emit("keyup", "D"); pg.wait_for_timeout(100)
    check("modo auto arranca en TKL", pg.evaluate("FenrixzOverlay.getState().layout") == "tkl")
    emit("keydown", "Numpad1"); pg.wait_for_timeout(300)
    check("modo auto: una tecla del numérico cambia a ANSI 104 y la ilumina", pg.evaluate("FenrixzOverlay.getState().layout") == "ansi104" and pg.evaluate("FenrixzOverlay.getState().lit") == ["Numpad1"])
    emit("keyup", "Numpad1"); pg.wait_for_timeout(100)
    emit("keydown", "IntlBackslash"); pg.wait_for_timeout(300); emit("keyup", "IntlBackslash")
    check("modo auto: IntlBackslash (ISO) cambia a ISO 105", pg.evaluate("FenrixzOverlay.getState().layout") == "iso105")
    cfg(layout="tkl"); pg.wait_for_timeout(300)

    print("# Seguridad: nada queda pegado")
    emit("keydown", "W"); emit("keydown", "Ctrl"); pg.wait_for_timeout(150)
    check("W + Ctrl encendidas", len(pg.evaluate("FenrixzOverlay.getState().lit")) == 2)
    pg.evaluate("window.__ws_close = true")
    pg.wait_for_timeout(1800)
    check("el latido del servidor mantiene encendidas las que siguen pulsadas", len(pg.evaluate("FenrixzOverlay.getState().lit")) == 2)
    emit("keyup", "W"); emit("keyup", "Ctrl"); pg.wait_for_timeout(150)
    check("soltadas → todo apagado", pg.evaluate("FenrixzOverlay.getState().lit") == [])
    print("# Diagnóstico oculto por defecto / visible al activarlo")
    check("HUD oculto en funcionamiento normal", pg.evaluate("getComputedStyle(document.getElementById('hud')).display") == "none")
    cfg(diagnostics=True); pg.wait_for_timeout(400)
    emit("keydown", "ShiftRight"); pg.wait_for_timeout(150)
    hud = pg.evaluate("document.getElementById('hud').textContent")
    check("HUD visible con nombre, code, scancode, posición y estado", all(s in hud for s in ["ShiftRight", "scancode  54", "posición", "PRESIONADA", "GLOBAL"]), hud)
    emit("keyup", "ShiftRight"); pg.wait_for_timeout(150)
    check("HUD indica LIBERADA", "LIBERADA" in pg.evaluate("document.getElementById('hud').textContent"))
    cfg(diagnostics=False); pg.wait_for_timeout(300)
    check("HUD vuelve a ocultarse", pg.evaluate("getComputedStyle(document.getElementById('hud')).display") == "none")
    emit("keydown", "E"); emit("keydown", "ShiftRight"); pg.wait_for_timeout(150)
    check("antes de matar el servidor hay 2 teclas encendidas", len(pg.evaluate("FenrixzOverlay.getState().lit")) == 2)
    import subprocess; subprocess.run(["kill", open("/tmp/srv.pid").read().strip()]); pg.wait_for_timeout(1200)
    check("si el proceso auxiliar muere con teclas pulsadas, se apagan todas", pg.evaluate("FenrixzOverlay.getState().lit") == [] and pg.evaluate("FenrixzOverlay.getState().held") == [])
    pg.close()
    check("sin errores de JavaScript en la página", not errors, str(errors[:3]))
    b.close()
print(f"\n{ok} correctas, {fail} fallidas"); sys.exit(1 if fail else 0)
