"""Transparencia real, composición, elementos de depuración y rendimiento (Chromium sin GPU). No necesita servidor."""
import io, os, sys
from PIL import Image
from playwright.sync_api import sync_playwright
PUB = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public"))
URL = f"file://{PUB}/index.html?offline=1&local=1"
ok = fail = 0
def check(n, c, x=""):
    global ok, fail
    if c: ok += 1; print("  ✔", n)
    else: fail += 1; print("  ✘", n, x)
def bbox(img): return img.split()[3].point(lambda a: 255 if a > 8 else 0).getbbox()
def shot(pg): return Image.open(io.BytesIO(pg.screenshot(omit_background=True))).convert("RGBA")

with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    print("# Transparencia y composición (fondo alfa=0; el teclado es el protagonista)")
    for lid in ["tkl", "ansi104", "iso105", "60", "65"]:
        pg = b.new_page(viewport={"width": 800, "height": 700}); pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL + "&clean=1")
        pg.evaluate(f"FenrixzOverlay.applyCfg({{layout:'{lid}',particles:false,ambientPaws:false}})")
        comp = pg.evaluate("FenrixzOverlay.comp()")
        pg.set_viewport_size({"width": comp["W"], "height": comp["H"]}); pg.wait_for_timeout(500)
        img = shot(pg)
        corners = [img.getpixel(c)[3] for c in [(0, 0), (img.width - 1, 0), (0, img.height - 1), (img.width - 1, img.height - 1)]]
        check(f"{lid}: las 4 esquinas son alfa=0 (sin fondo blanco ni negro)", corners == [0, 0, 0, 0], str(corners))
        bb = bbox(img); pad = (bb[0], bb[1], img.width - bb[2], img.height - bb[3])
        check(f"{lid}: lienzo {comp['W']}×{comp['H']}; el teclado ocupa todo el ancho y el fondo (márgenes izq/der/abajo {pad[0]}/{pad[2]}/{pad[3]})", max(pad[0], pad[2], pad[3]) < 70 and abs((bb[0]+bb[2])/2 - img.width/2) < 12)
        stage = img.crop((0, 0, img.width, int(comp["caseY"] - 30)))
        pg.set_viewport_size({"width": 1920, "height": 1080}); pg.wait_for_timeout(300)
        img2 = shot(pg); bb2 = bbox(img2); sc = min(1920 / comp["W"], 1080 / comp["H"])
        check(f"{lid}: en 1920×1080 escala proporcional (x{sc:.2f}) y centrada", abs((bb2[2]-bb2[0])/sc - comp["W"]) < comp["W"]*0.03 and abs((bb2[0]+bb2[2])/2 - 960) < 15)
        pg.close()
    print("# Elementos de depuración y residuos del personaje anterior")
    pg = b.new_page(viewport={"width": 760, "height": 560}); pg.on("pageerror", lambda e: errs.append(str(e))); pg.goto(URL); pg.wait_for_timeout(300)
    check("sin HUD ni texto de depuración en uso normal", pg.evaluate("getComputedStyle(document.getElementById('hud')).display") == "none")
    pg.keyboard.down("PrintScreen"); pg.wait_for_timeout(200)
    check("pulsar PrintScreen no crea etiquetas flotantes", pg.evaluate("document.querySelectorAll('#fx text').length") == 0); pg.keyboard.up("PrintScreen")
    check("no existe ningún <g id=char*> ni capa de personaje en el DOM", pg.evaluate("document.querySelectorAll('[id^=char], #charLayer').length") == 0)
    check("no se carga character.js ni FenrixzCharacter/FenrixzMascot", pg.evaluate("typeof window.FenrixzCharacter === 'undefined' && typeof window.FenrixzMascot === 'undefined' && ![...document.scripts].some(s=>/character|mascot/.test(s.src))"))
    print("# Rendimiento (software rendering, sin GPU: cifras pesimistas)")
    pg.evaluate("FenrixzOverlay.applyCfg({fps:60,particles:true})")
    fps = lambda: pg.evaluate("new Promise(r=>{let c=0;const s=performance.now();function f(){c++;if(performance.now()-s>3000)r(c/3);else requestAnimationFrame(f)}requestAnimationFrame(f)})")
    idle = fps(); check(f"~{idle:.0f} fps en reposo", idle > 25)
    pg.evaluate("""window.__storm=setInterval(()=>{const ks=['KeyA','KeyS','KeyD','KeyF','KeyJ','KeyK','KeyL','KeyQ','KeyW','Space','Enter','ShiftLeft'];const c=ks[Math.floor(Math.random()*ks.length)];FenrixzOverlay.handleKey({code:c,down:true});FenrixzOverlay.handleKey({code:c,down:false});FenrixzOverlay.micLevel(Math.random()*0.25)},35)""")
    storm = fps(); pg.evaluate("clearInterval(window.__storm)")
    check(f"~{storm:.0f} fps escribiendo a ~28 pulsaciones/s con voz (caída {100*(1-storm/idle):.0f}% respecto al reposo)", storm > 20 and storm > idle * 0.5)
    print(f"  nodos SVG totales (TKL): {pg.evaluate('document.querySelectorAll(\"#scene *\").length')}  (la versión con personaje tenía 1219, 302 sólo del personaje)")
    check("sin errores de JavaScript", not errs, str(errs[:3]))
    b.close()
print(f"\n{ok} correctas, {fail} fallidas"); sys.exit(1 if fail else 0)
