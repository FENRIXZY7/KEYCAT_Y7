#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js no está instalado. Instálalo con: sudo apt install nodejs npm"
  exit 1
fi
[ -d node_modules ] || npm install --omit=dev
if [ "$XDG_SESSION_TYPE" = "wayland" ]; then
  echo "AVISO: estás en Wayland: el teclado se lee de /dev/input. Si no reacciona, ejecuta una vez: sudo usermod -aG input \$USER  y vuelve a iniciar sesión."
fi
PORT=$(node -p "require('./config.json').port")
(sleep 2; xdg-open "http://localhost:$PORT/control.html" >/dev/null 2>&1) &
exec node server.js
