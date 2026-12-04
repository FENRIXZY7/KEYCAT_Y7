# Cambios

## Sin publicar
- **Rótulo del reborde:** ahora dice «FENRIXZ» y se puede cambiar desde el panel (Teclado → «Nombre en el reborde», hasta 16 caracteres; vacío = «FENRIXZ»). El «Y7» de la derecha no cambia.

## Beta (antes v13)
- **Perfiles:** instantáneas de ajustes (Juego, Charla y Solo teclado de ejemplo) con atajo global propio y «siguiente perfil»; panel, bandeja y atajos los aplican. No tocan posición, micrófono ni privacidad.
- **OBS WebSocket v5:** cada escena en directo puede aplicar un perfil. Reconexión automática; la contraseña se guarda con permisos 0600 y nunca se devuelve al navegador.
- **Colores y temas:** paleta editable en el panel (5 colores principales + tinte de la carcasa), todos los tonos retocables, 5 temas (el original es idéntico) y exportar/importar JSON.
- Los atajos globales pasan a una lista (privacidad, «siguiente», uno por perfil) sin duplicados; la tecla de cualquiera de ellos no se muestra.
- Bandeja: submenú *Perfil* y estado de OBS; el menú se reconstruye por eventos (ya no por sondeo).
- Nuevas pruebas: `theme`, `obs`, `profiles`, `config-hostil`, `tray` y `panel.py` (navegador). Se corrigió un fallo de la primera versión del panel: tras pulsar un botón de la lista, ésta no se refrescaba hasta hacer clic fuera.

## v12.1
- `package.json`: añadidos `author`/`maintainer` (necesarios para que `electron-builder` genere el `.deb`). El sustituto de Express de las pruebas ahora implementa `res.status`.

## v12
- **App de escritorio (Electron):** servidor integrado, icono en la bandeja (panel, URL para OBS, privacidad, iniciar con el sistema) y configuración en la carpeta del usuario. `npm run app` / `npm run dist`.
- **Modo privacidad** con atajo global configurable (`Ctrl+Alt+P`): ninguna pulsación sale del servidor mientras está activo.
- **Wayland:** lectura del teclado desde `/dev/input` (evdev) con aviso en el panel si falta el permiso.
- `fx.js` partido en módulos (`public/fx/`); comportamiento idéntico.
- «Auto» recuerda la última distribución detectada. El límite de FPS es real (fase conservada, hasta 120).
- Se quitaron las pruebas de navegador obsoletas (zona libre transparente, voz fuerte, huellas ambientales, rastro de «orejas») y los archivos sin uso (`docs/`, `resultado-tkl.png`).

## v11
- Las orejas se atenúan (55 %) cuando no se habla, sin desaparecer, y vuelven a opacidad completa con la voz.

## v10
- Logo reducido (con transparencia). Seguridad: sólo `127.0.0.1`, comprobación de `Host`/`Origin`. Rangos válidos para todos los números. Guardado de `config.json` diferido y atómico.
- Micrófono: sin cancelación de eco/ruido/ganancia automática, medición en un Worker y botón «Calibrar ruido de fondo».
