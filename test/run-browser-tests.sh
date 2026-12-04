#!/usr/bin/env bash
# Levanta el servidor con el hook de teclado SIMULADO (:8792, control :8793) y ejecuta las pruebas de navegador (Playwright).
# Uso: test/run-browser-tests.sh [e2e|fx|visual|panel|all]   (por defecto all)
cd "$(dirname "$0")/.." || exit 1
[ -d node_modules ] || export NODE_PATH="${NODE_PATH:-/opt/npm-tools/node_modules:$PWD/test/shims}"
which=${1:-all}; rc=0
rm -f /tmp/fenrixz-e2e-config.json
FENRIXZ_HOOK_MODULE="$PWD/test/fake-uiohook.js" FAKE_HOOK_PORT=8793 PORT=8792 FENRIXZ_CONFIG=/tmp/fenrixz-e2e-config.json node server.js >/tmp/fenrixz-e2e.log 2>&1 &
echo $! > /tmp/srv.pid; sleep 1.5
run() { echo; echo "══ $1"; python3 "test/$1" || rc=1; }
[ "$which" = all ] || [ "$which" = fx ] && run fx_e2e.py
[ "$which" = all ] || [ "$which" = visual ] && run visual.py
[ "$which" = all ] || [ "$which" = panel ] && run panel.py     # levanta su propio servidor y un OBS simulado
# e2e.py mata el servidor al final (prueba de caída del proceso): va el último
[ "$which" = all ] || [ "$which" = e2e ] && run e2e.py
kill "$(cat /tmp/srv.pid)" 2>/dev/null
exit $rc
