import sys, json
from playwright.sync_api import sync_playwright
layout = sys.argv[1] if len(sys.argv) > 1 else "tkl"
out = sys.argv[2] if len(sys.argv) > 2 else "/home/claude/shot.png"
keys = sys.argv[3].split(",") if len(sys.argv) > 3 and sys.argv[3] else []
emote = sys.argv[4] if len(sys.argv) > 4 else ""
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 760, "height": 660})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto("file://" + __import__('os').path.abspath(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', 'public')) + "/index.html?offline=1&local=1&clean=1")
    pg.evaluate(f"FenrixzOverlay.applyCfg({{layout:'{layout}',particles:false}})")
    if emote: pg.evaluate(f"FenrixzOverlay.setEmote('{emote}',60000)")
    pg.wait_for_timeout(500)
    for k in keys: pg.keyboard.down(k)
    pg.wait_for_timeout(700)
    pg.screenshot(path=out, omit_background=True)
    print("errors:", errs)
    b.close()
