"""Panel de control en un navegador real: perfiles, atajos, tema (el overlay se repinta) y OBS. Levanta su propio servidor y un OBS simulado."""
import json, os, subprocess, sys, time, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT, OBS_PORT = 8810, 14457
B = f"http://localhost:{PORT}"
CFG = os.path.join(tempfile.gettempdir(), "fenrixz-panel-test.json")
if os.path.exists(CFG): os.remove(CFG)
env = {**os.environ, "PORT": str(PORT), "FENRIXZ_CONFIG": CFG, "FENRIXZ_HOOK_MODULE": f"{ROOT}/test/fake-uiohook.js", "FAKE_HOOK_PORT": "8811"}
env.setdefault("NODE_PATH", f"/opt/npm-tools/node_modules:{ROOT}/test/shims")
srv = subprocess.Popen(["node", "server.js"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
obs = subprocess.Popen(["node", "test/fake-obs-cli.js", str(OBS_PORT)], cwd=ROOT, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
obs.stdout.readline()
time.sleep(1.2)
ok = bad = 0
def check(name, cond, extra=""):
    global ok, bad
    if cond: ok += 1; print("  ✔", name)
    else: bad += 1; print("  ✘", name, extra)

try:
    with sync_playwright() as p:
        br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1100, "height": 900}, accept_downloads=True)
        errors = []
        page = ctx.new_page(); ov = ctx.new_page()
        for pg in (page, ov):
            pg.on("pageerror", lambda e: errors.append(str(e))); pg.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.on("dialog", lambda d: d.accept())
        cfg = lambda: page.evaluate("fetch('/api/config').then(r=>r.json())")
        post = lambda body: page.evaluate("b=>fetch('/api/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json())", body)
        page.goto(B + "/control.html"); ov.goto(B + "/")
        page.wait_for_selector("#profList .prow"); ov.wait_for_function("window.FenrixzFX && document.querySelectorAll('stop').length>0")
        stops = lambda: ov.evaluate("[...document.querySelectorAll('stop')].map(s=>(s.getAttribute('stop-color')||s.style.stopColor||'').toUpperCase())")
        rows = lambda: page.locator("#profList .prow")
        row = lambda name: rows().nth(page.evaluate("n=>[...document.querySelectorAll('#profList .pname')].map(i=>i.value).indexOf(n)", name))

        print("# Perfiles")
        check("el panel carga sin errores y lista los 3 perfiles de ejemplo", rows().count() == 3 and not errors, errors)
        check("ninguno está activo al principio", page.locator(".prow.active").count() == 0)
        row("Charla").get_by_role("button", name="Aplicar").click()
        page.wait_for_selector(".prow.active"); check("«Aplicar» marca el perfil como ACTIVO", page.locator(".prow.active .pname").input_value() == "Charla" and "ACTIVO" in page.locator(".prow.active").inner_text())
        post({"reactionIntensity": 1.9}); page.wait_for_function("document.querySelector('.prow.active').innerText.includes('sin guardar')")
        check("tocar un ajuste muestra «con cambios sin guardar»", True)
        row("Charla").get_by_role("button", name="Guardar lo actual").click()
        page.wait_for_function("!document.querySelector('.prow.active').innerText.includes('sin guardar')")
        check("«Guardar lo actual» lo guarda y quita el aviso", [x for x in cfg()["profiles"] if x["id"] == "charla"][0]["settings"]["reactionIntensity"] == 1.9)

        page.fill("#profName", "<img src=x onerror=window.__xss=1>"); page.click("#profSave")
        page.wait_for_function("document.querySelectorAll('#profList .prow').length===4")
        check("un nombre con HTML se muestra como texto y no se ejecuta", page.locator("#profList img").count() == 0 and page.evaluate("window.__xss") is None)
        row("<img src=x onerror=window.__xss=1>").get_by_role("button", name="✕").click()
        page.wait_for_function("document.querySelectorAll('#profList .prow').length===3"); check("eliminar con confirmación", True)

        row("Charla").locator("input.hk").click(); page.keyboard.press("Control+Alt+F8")
        page.wait_for_function("fetch('/api/config').then(r=>r.json()).then(c=>c.profiles.find(p=>p.id==='charla').hotkey==='Ctrl+Alt+F8')")
        check("capturar un atajo en el campo lo guarda (Ctrl+Alt+F8)", row("Charla").locator("input.hk").input_value() == "Ctrl+Alt+F8")
        row("Charla").locator("input.hk").click(); page.keyboard.press("Control+Alt+Digit1")
        page.wait_for_selector("#profMsg:visible")
        check("un atajo repetido muestra el error con el nombre de quien lo usa y no cambia nada", "Juego" in page.locator("#profMsg").inner_text() and row("Charla").locator("input.hk").input_value() == "Ctrl+Alt+F8")
        row("Charla").locator("input.hk").click(); page.keyboard.press("Backspace")
        page.wait_for_function("fetch('/api/config').then(r=>r.json()).then(c=>c.profiles.find(p=>p.id==='charla').hotkey==='')"); check("Retroceso quita el atajo", True)
        page.locator("#hkCycle").click(); page.keyboard.press("Control+Alt+Digit0")
        page.wait_for_function("fetch('/api/config').then(r=>r.json()).then(c=>c.profileCycleHotkey==='Ctrl+Alt+0')"); check("atajo «siguiente perfil» desde el panel", True)

        print("# Tema")
        check("el overlay arranca con la banda RGB original", "#7A2BFF" in stops())
        page.select_option("#themeSel", "oceano")
        ov.wait_for_function("!([...document.querySelectorAll('stop')].some(s=>(s.getAttribute('stop-color')||'').toUpperCase()==='#7A2BFF'))")
        oc = [t for t in page.evaluate("FenrixzTheme.THEMES") if t["id"] == "oceano"][0]["tokens"]
        check("elegir «Océano» repinta el overlay (degradados nuevos, original ausente)", oc["rgb1"].upper() in stops() and "#7A2BFF" not in stops())
        check("el selector de color principal muestra el color del tema", page.input_value("#mainColors input[type=color]").upper() == oc["primary"].upper())
        page.select_option("#themeSel", "fenrixz")
        ov.wait_for_function("[...document.querySelectorAll('stop')].some(s=>(s.getAttribute('stop-color')||'').toUpperCase()==='#7A2BFF')")
        check("volver a «Fenrixz» restaura exactamente los degradados originales", "#7A2BFF" in stops() and oc["rgb1"].upper() not in stops())
        page.eval_on_selector("#mainColors input[type=color]", "e=>{e.value='#00ff00';e.dispatchEvent(new Event('input'))}")
        page.wait_for_function("fetch('/api/config').then(r=>r.json()).then(c=>c.theme==='custom'&&c.customTheme.primary==='#00FF00')")
        check("editar un color principal crea «Personalizado» y lo guarda", page.input_value("#themeSel") == "custom")
        ov.wait_for_function("window.FenrixzFX.theme().primary==='#00FF00'"); check("el overlay usa el color nuevo", True)
        check("los tonos derivados se recalcularon (la banda RGB ya no es la original)", "#7A2BFF" not in stops())
        page.click("summary:has-text('Todos los colores')"); page.eval_on_selector("#advColors label:has-text('Boca · rosa claro') input", "e=>{e.value='#123456';e.dispatchEvent(new Event('input'))}")
        page.wait_for_function("fetch('/api/config').then(r=>r.json()).then(c=>c.customTheme.mouthL==='#123456'&&c.customTheme.primary==='#00FF00')")
        check("retocar un color avanzado no recalcula los demás", True)
        page.click("summary:has-text('Exportar')"); page.click("#themeExp"); exported = json.loads(page.input_value("#themeJson"))
        check("exportar da el tema completo en JSON", exported["primary"] == "#00FF00" and exported["mouthL"] == "#123456" and len(exported) == 27)
        page.fill("#themeJson", json.dumps({"primary": "#FF8800", "secondary": "no-color", "x": 1})); page.click("#themeImp")
        page.wait_for_function("fetch('/api/config').then(r=>r.json()).then(c=>c.themeTokens.primary==='#FF8800')")
        c = cfg(); check("importar acepta lo válido e ignora lo inválido", c["themeTokens"]["secondary"] == "#9D23D5")
        page.fill("#themeJson", "esto no es json"); page.click("#themeImp"); check("importar texto inválido avisa sin romper", "JSON" in page.inner_text("#themeMsg"))
        page.select_option("#themeSel", "fenrixz")

        print("# OBS")
        page.fill("#obsPort", str(OBS_PORT)); page.press("#obsPort", "Tab"); page.check("#obsOn")
        page.wait_for_function("document.getElementById('obsStatus').innerText.includes('Conectado')", timeout=8000)
        check("conecta con OBS y muestra la escena en directo", "Juego" in page.inner_text("#obsStatus"))
        page.click("#obsAdd"); check("«Asignar una escena» añade una fila", page.locator(".omap").count() == 1)
        check("las escenas de OBS salen como sugerencias", page.evaluate("[...document.querySelectorAll('#obsScenes option')].map(o=>o.value)") == ["Juego", "Charla", "Solo teclado"])
        page.fill(".omap input", "Charla"); page.select_option(".omap select", label="Charla"); page.press(".omap select", "Tab")
        page.wait_for_function("fetch('/api/config').then(r=>r.json()).then(c=>c.obsMap.length===1)")
        c = cfg(); check("la asignación se guarda", c["obsMap"] == [{"scene": "Charla", "profile": "charla"}])
        row("Juego").get_by_role("button", name="Aplicar").click(); page.wait_for_function("document.querySelector('.prow.active .pname')?.value==='Juego'")
        obs.stdin.write("scene Charla\n"); obs.stdin.flush()
        page.wait_for_function("document.querySelector('.prow.active .pname')?.value==='Charla'", timeout=5000)
        check("cambiar de escena en OBS cambia de perfil y el panel lo refleja solo", "Charla" in page.inner_text("#obsStatus"))
        page.click(".omap button"); page.wait_for_function("fetch('/api/config').then(r=>r.json()).then(c=>c.obsMap.length===0)"); check("quitar la asignación", True)
        page.fill("#obsPass", "secreto"); page.press("#obsPass", "Tab"); page.wait_for_function("document.getElementById('obsPass').placeholder.includes('guardada')")
        check("la contraseña no vuelve a mostrarse: sólo «guardada»", page.input_value("#obsPass") == "" and "secreto" not in page.content())
        page.uncheck("#obsOn"); page.wait_for_function("document.getElementById('obsStatus').innerText.includes('desactivado')"); check("desactivar OBS", True)

        page.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        page.locator("#profSec").screenshot(path="/tmp/panel-perfiles.png"); page.screenshot(path="/tmp/panel-completo.png", full_page=True)
        real = [e for e in errors if "409" not in e]   # el 409 es el conflicto de atajo provocado a propósito
        check("ningún error de consola ni excepción durante toda la prueba (salvo el 409 esperado)", not real, real)
        br.close()
finally:
    srv.kill(); obs.kill()
print(f"\n{ok} correctas, {bad} fallidas"); sys.exit(1 if bad else 0)
