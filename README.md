# KEYCAT Y7 · Mascota y teclado interactivo para overlay de OBS (Beta)

Un teclado futurista con pequeñas manifestaciones visuales de personalidad: **huellas luminosas** al pulsar, una **boca y orejas de gato en pixel art, reactivas al micrófono**, huellas ambientales muy ocasionales, destellos y partículas discretas.

<img width="988" height="706" alt="image" src="https://github.com/user-attachments/assets/f3930f36-70fc-46b3-a8be-011ff9a79bc6" />


## Inicio rápido
Linux/macOS: `./iniciar.sh` · Windows: doble clic en `iniciar.bat`
(instala dependencias la primera vez, arranca el servidor y abre el panel).

Manual: Node.js 18+ → `npm install --omit=dev` → `npm start`

**App de escritorio** (sin Node para quien la use): `npm install` → `npm run app` la abre con icono en la bandeja (abrir panel, copiar URL para OBS,
modo privacidad, iniciar con el sistema en Windows/macOS y salir). `npm run dist` genera el instalador de tu sistema en `dist/` (NSIS en Windows,
AppImage y .deb en Linux, .dmg en macOS; cada instalador se construye en su propio sistema). La configuración se guarda en la carpeta de datos del usuario.
Overlay: http://localhost:8777/ · Panel: http://localhost:8777/control.html

## Qué hace (efectos)
| Efecto | Comportamiento |
|---|---|
| **Huella A** (grande) | Aparece en un punto **aleatorio de la parte superior** (a izquierda o derecha de la boca, nunca encima de ella ni de las orejas) y cambia de sitio en cada aparición (o cada ~0,9 s si escribes sin parar): se expande con brillo y se desvanece (~1 s). |
| **Huella B** (tecla) | Al mismo tiempo, una huella centrada sobre la tecla real pulsada (tamaño = lado menor de la tecla) con destello cian/rosa. Máx. 8 a la vez; si se escribe muy rápido, las nuevas son más breves y tenues. |
| **Huellas aleatorias** | En la zona superior aparecen solas huellas tenues (máx. 4 a la vez), de tamaño, giro y posición distintos, con neón sutil; se desvanecen sin dejar rastro. Se controlan con «Huellas ambientales». |
| **Boca y orejas** (pixel art) | Módulo «Orejas y Boca» (las orejas son un sprite PNG recortado de la imagen de referencia: public/assets/ear-l.png, band.png, ear-r.png), sobre el teclado. **Orejas** con diadema y dos barras cortas rosa→morado: siempre visibles; en silencio, de vez en cuando (3-8 s, al azar) una oreja se **sacude** con un destello, sólo si no hablas ni escribes. **Nariz + boca + 3 bigotes por lado (arte fiel a las imágenes de referencia)** que siguen tu micrófono real: silencio → la boca y los bigotes se desvanecen al 0 % (quedan sólo las orejas) · voz baja → **1 Cerrada** (ω con colmillos) · voz normal → **2 Hablando** · voz fuerte → **3 Abierta / grito** · ráfagas de voz regulares (risa) → **4 Risa / cute** «> ω <» durante ~1 s. Los bigotes y las barras bajo las orejas se alargan con el volumen. **Destello rosa al hablar**: halo rosa pulsante tras la boca + chispas pixel que centellean alrededor mientras hay voz. **Al callar** la boca se queda ~1,3 s y se desvanece despacio (~1,5 s más); la voz baja se ve más (≥ 55 %). Se ajusta en `MOUTH_T` (`fx.js`). |
| **Huellas ambientales** | Pequeños «pasos» que cruzan la zona libre lateral. Una vez cada **90-180 s** al azar, sólo si no escribes (4 s) ni hablas (3 s), sin tocar el teclado ni la huella/boca centrales, sin dejar rastro. |
| **Destellos** | Ctrl+C/V/X/Z/Y/S/A, Alt+Tab y Shift (con enfriamiento): contorno luminoso de las teclas implicadas. |
| **Pulso** | Un resplandor suave detrás del teclado tras una ráfaga rápida de escritura (máx. 1 cada 4,5 s). |
| **Partículas** | Muy pocas (≤ 5), lentas y tenues. |

Cada familia se activa por separado en el panel (*Huellas y boca*, *Efectos secundarios*). El intervalo de las ambientales es configurable (por defecto 90-180 s).
Paleta: `#1E1F22` negro · `#9D23D5` morado · `#FF2A93` rosa · `#00E5FF` cian · `#FFFFFF` blanco.

## Añadir a OBS
Fuentes → + → Navegador → URL `http://localhost:8777/` (añade `?mic=1` si quieres que OBS use el micrófono).
- **Tamaño de la fuente**: el panel muestra el tamaño recomendado para tu distribución (p. ej. TKL ≈ 729×520).
  El lienzo incluye una **zona libre sobre el teclado** (transparente en reposo) donde viven la boca y las huellas; se escala
  proporcionalmente, así que cualquier tamaño con esa proporción se ve nítido. Borra el CSS personalizado por defecto de OBS. El fondo es transparente real (alfa).
- **Posición y tamaño**: mueve/escala la fuente en OBS, o usa «Tamaño» y «Desplazamiento» en el panel.
  Desmarca «Ajustar al lienzo» para el modo libre (x, y en píxeles).
- **Modo limpio**: «Solo teclado, huellas y boca» (o `?clean=1`) apaga logo, diagnóstico y los extras (ambientales, destellos, pulso, partículas).

## Elegir la distribución de teclado correcta
Panel → Teclado → *Distribución física*. Mira tu teclado y elige:
| Si tu teclado tiene… | Elige |
|---|---|
| Teclado numérico a la derecha, Enter rectangular, Shift izq. largo | **ANSI 104** |
| Numérico, Enter «en L» y una tecla extra `<` `>` junto al Shift izq. (típico en español/latino/europeo) | **ISO 105** |
| Fila F1–F12 y flechas, sin numérico | **TKL** |
| Sin fila F ni flechas | **60 %** |
| Sin fila F pero con flechas y 4 teclas a la derecha (Supr, RePág…) | **65 %** |

«Auto» (valor inicial) arranca como TKL y cambia sola si pulsas una tecla que esa distribución no tiene
(numérico → ANSI 104; la tecla `<` → ISO 105). Un navegador no puede conocer el tamaño físico de tu teclado,
por lo que **elegirlo a mano es lo más exacto**. Las letras dibujadas en las teclas se toman de tu idioma cuando el
navegador lo permite; la **posición** siempre es la de la tecla física (QWERTY), da igual si tu teclado es AZERTY o español.

## Modo de diagnóstico
Panel → *Modo de diagnóstico* → activar. Muestra, sobre el overlay y en el registro del panel: nombre de la tecla,
`code` físico, `scancode`, posición asignada (u) y estado PRESIONADA/LIBERADA, y marca con un recuadro la tecla iluminada.
Si una tecla no tiene posición en la distribución elegida te lo avisa. **No se guarda**: al reiniciar el servidor vuelve a estar apagado.

## Cómo funciona la detección de teclas (arquitectura)
`uiohook-napi` (proceso auxiliar dentro de `server.js`, captura global) → `lib/hook-map.js` convierte cada tecla en un
código físico normalizado (`KeyA`, `ShiftRight`, `Space`…) usando la tabla propia de la librería → WebSocket →
`public/keymap.js` busca ese código en la distribución elegida (cada tecla tiene x, y, ancho y alto en *key units*) →
`public/keyboard.js` ilumina exactamente esa tecla mientras siga pulsada; en paralelo `public/fx.js` dibuja las huellas (sólo dibujo: no interviene en la detección).
Protecciones: ignora repeticiones; PrintScreen (que Windows sólo envía al soltar) hace una pulsación breve; el servidor
libera teclas sin actividad (`stuckKeyMs`, no afecta a modificadores) y envía un latido cada 1,5 s con las teclas realmente
pulsadas para que el overlay apague las demás; si cae la conexión o el servidor, todo se apaga. Si la captura global no
estuviera disponible, la página usa el teclado local (sólo con foco) y el diagnóstico lo indica.
- **Linux X11, Windows, macOS:** `uiohook-napi`. macOS pide permiso de Accesibilidad; Windows no necesita nada extra.
- **Linux con Wayland:** `uiohook` sólo ve las apps XWayland, así que se lee el teclado de `/dev/input` (`lib/evdev.js`, sólo eventos de teclas). Hace falta pertenecer al
  grupo `input`: `sudo usermod -aG input $USER` y volver a iniciar sesión (ten en cuenta que cualquier programa de tu usuario podría leer el teclado igual). Si falta el permiso,
  el panel muestra un aviso con esa instrucción. `FENRIXZ_INPUT=evdev|uiohook` fuerza una fuente.

## Modo privacidad
Panel → Privacidad, el icono de la bandeja o el **atajo global** (por defecto `Ctrl+Alt+P`, editable en el panel: clic en el campo y pulsa la combinación;
necesita un modificador salvo F1–F24). Mientras está activo **ninguna pulsación sale del servidor** (ni hacia OBS ni hacia el panel), todo lo iluminado se
apaga y la tecla del atajo no se muestra. Siempre arranca desactivado y no se guarda en disco.

## Perfiles y cambio rápido
Un **perfil** es una instantánea de lo que cambia el aspecto y el comportamiento: overlay visible, modo limpio, logo, letras, teclas flotantes, reacciones, detección de voz,
efectos, animaciones, partículas, huellas, boca, huellas ambientales, destellos, pulso al teclear, intensidad, velocidad RGB y tema de color. **No** guarda posición, tamaño,
micrófono, puerto ni el modo privacidad. Trae tres de ejemplo (**Juego** `Ctrl+Alt+1`, **Charla** `Ctrl+Alt+2`, **Solo teclado** `Ctrl+Alt+3`) que no se aplican solos.
- **Panel → Perfiles:** *Aplicar*, *Guardar lo actual* (sobrescribe el perfil con tus ajustes de ahora), renombrar, eliminar (máx. 16), y *Guardar ajustes actuales como perfil* para crear otro.
  El activo muestra «con cambios sin guardar» si has movido algo desde que lo aplicaste.
- **Atajos globales:** uno por perfil y un «siguiente perfil» opcional (clic en el campo y pulsa; Retroceso lo quita). Un atajo no puede repetirse: gana el de privacidad, luego
  «siguiente perfil», luego el primer perfil (el panel avisa con un 409 si intentas repetirlo). Como todos los atajos globales, **no bloquean la tecla en otros programas**; la tecla del
  atajo no se muestra en el overlay. También funcionan con el modo privacidad activo.
- **Bandeja** (app de escritorio): submenú *Perfil* con el activo marcado y, si OBS está conectado, su estado.

## OBS: cambio automático por escena
Panel → OBS: activa **Herramientas → Ajustes del servidor WebSocket → Activar** en OBS (28 o superior), pon equipo, puerto y contraseña (si tiene) y asigna escenas a perfiles.
Al pasar una escena a directo se aplica su perfil; una escena sin asignar no cambia nada, y al conectar se aplica la de la escena que ya esté en directo. Se usa el protocolo
WebSocket v5 (subprotocolo `obswebsocket.json`) y sólo se suscribe a eventos de escenas. Reconecta solo con espera creciente; con contraseña incorrecta **no** reintenta.
La contraseña se guarda en `config.json` (permisos `0600`) y **nunca** sale del servidor: ni `/api/config` ni el WebSocket la devuelven (sólo «hay una guardada»).

## Colores y temas
Panel → Colores y tema. Temas incluidos: **Fenrixz** (el aspecto original, idéntico), Océano, Bosque, Atardecer y Monocromo. Al editar un color pasa a **Personalizado**:
cinco colores principales (rosa, morado, cian, contorno, brillos) y dos controles de la carcasa (tinte y saturación). Cambiar un color principal recalcula los tonos derivados
(banda RGB, teclas pulsadas, boca, orejas); en *Todos los colores* se retoca cada uno por separado. *Exportar / importar* pasa un tema como JSON a otra persona. Un tema
es una tabla plana de fichas (`public/theme.js`); lo inválido se descarta y cae al valor original. El overlay se reconstruye al cambiar el tema (los colores se leen al crear degradados y sprites).

## Seguridad y privacidad
El overlay lee tus pulsaciones de forma global, así que el servidor está cerrado por defecto: escucha solo en `127.0.0.1` y rechaza
peticiones y WebSockets cuyo `Host` u `Origin` no sean locales (ni otro equipo de la red ni una web abierta en tu navegador pueden leer tus teclas
o cambiar la configuración). Nada se guarda ni se envía fuera de tu PC. Si OBS corre en **otro** ordenador, arranca con
`FENRIXZ_HOST=0.0.0.0 npm start` (el servidor avisa en consola: en ese modo cualquiera de tu red podría ver tus pulsaciones).
Los valores numéricos de la configuración se recortan a rangos válidos y `config.json` se guarda de forma atómica y diferida.

## Micrófono
`mic.js` pide el audio sin cancelación de eco, supresión de ruido ni ganancia automática (nivel real, igual en cualquier navegador) y mide en un Worker,
así que el panel en segundo plano no frena la boca. Panel → Micrófono → **Calibrar ruido de fondo**: 3 s en silencio y se ajusta el umbral solo.

## Rendimiento
Todos los elementos SVG de los efectos se crean **una sola vez** (pools fijos) y se reutilizan; no hay temporizadores propios ni creación de nodos
durante el uso. Un único bucle (`requestAnimationFrame`, con límite de FPS real: 60 = máximo 60 aunque el monitor sea de 144 Hz) calcula todo; lo que no está activo no se dibuja y, en reposo,
el motor no escribe nada en el DOM. Se prueba el recuento de nodos constante, la ausencia de fugas y 0 escrituras en silencio.

## Pruebas
- `npm test` — distribuciones y mapeo (`keymap.test.js`), atajos (`hotkey.test.js`), captura evdev con un FIFO como dispositivo (`evdev.test.js`),
  motor de efectos con DOM simulado y reloj virtual (`fx.test.js`, incluye 6 h simuladas de frecuencia ambiental) y servidor con hook simulado
  (`server.test.js`: seguridad, rangos, privacidad, atajo, distribución guardada),
  temas (`theme.test.js`), cliente OBS contra un OBS simulado con autenticación (`obs.test.js`), perfiles/atajos/OBS integrados (`profiles.test.js`), configuraciones
  corruptas u hostiles (`config-hostil.test.js`) y menú de la bandeja con un `electron` simulado (`tray.test.js`).
- `test/run-browser-tests.sh [fx|visual|e2e|panel|all]` — Playwright con Chromium real: `fx_e2e.py` (huellas centradas por píxeles, sincronía, boca con micrófono
  real simulado, ambientales, extras, interruptores, OBS, panel), `visual.py` (transparencia, composición, rendimiento), `e2e.py` (captura global y
  iluminación de todas las teclas de todas las distribuciones), `panel.py` (perfiles, atajos, tema repintando el overlay y OBS en el panel real).

## Estructura
`server.js` · `lib/` (`hook-map.js` uiohook, `evdev.js` Wayland, `hotkey.js` atajos, `obs.js` cliente OBS WebSocket) · `electron/` (app de escritorio) · `config.json` · `public/index.html` ·
`public/theme.js` (paleta y temas, compartido por servidor, overlay y panel) · `public/keymap.js` (distribuciones, mapeo y composición) · `public/keyboard.js` (teclado) · `public/overlay.js` (orquestación: teclas, micrófono, configuración, diagnóstico) ·
`public/mic.js` · `public/control.html` · `public/assets/` · `test/` · `CHANGELOG.md`

**Motor de efectos** — `public/fx.js` (orquesta) + `public/fx/`: `core.js` (paleta viva `C`/`T` + `setTheme`, utilidades SVG) · `logic.js` (funciones puras) · `paws.js` (sprite de huella) ·
`pawprints.js` (huellas A y B) · `mouth.js` y `ears.js` (sprites) · `voice.js` (boca y orejas con el micrófono) · `ambient.js` (caminatas y huellas aleatorias) ·
`extras.js` (destellos, pulso, partículas). El orden de creación de los nodos SVG fija las capas: no lo cambies sin mirar `createFX`.

## Licencia
**Y7 License**: puedes usar, copiar, modificar y compartir el proyecto libremente (incluido para hacer stream, aunque lo monetices).
Si **vendes** el software o una versión modificada, el **10 %** de lo que cobres por esas ventas corresponde al creador original. Detalles en [LICENSE](LICENSE).
Creado por FENRIXZ · Contacto: FENRIXZY7@gmail.com
