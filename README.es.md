# Atelier Terminal

[English](README.md) · [Español](README.es.md)

Una terminal para macOS minimalista, pensada para usar con el teclado, con interfaz negra, espacios de trabajo, paneles divididos, colores personalizables y ajustes locales. Inspirada en la idea de la terminal personal de Midudev; esta implementación es independiente.

Rust gestiona las sesiones reales de pseudoterminal (PTY), Tauri proporciona la ventana de escritorio y TypeScript, CSS y xterm.js se encargan de la interfaz y la emulación de terminal.

## Primeros pasos

Requisitos: macOS, Node.js 22.12+ o una versión posterior compatible, Rust/Cargo y las herramientas de línea de comandos de Xcode (`xcode-select --install` si hacen falta).

```sh
npm ci
npm run desktop
```

La aplicación utiliza tu shell de inicio de sesión (`$SHELL`, con `/bin/zsh` como alternativa) y su configuración. Usa **New workspace** para crear un espacio con nombre y una carpeta inicial mediante una ruta absoluta o `~/proyecto`.

```sh
npm run desktop:build
open src-tauri/target/release/bundle/macos/Atelier.app
```

Puedes copiar la aplicación compilada a Aplicaciones. Las compilaciones no están firmadas con un certificado de distribución ni notarizadas. Cierra y vuelve a abrir la aplicación recién compilada para utilizar los cambios; las ventanas abiertas no se actualizan automáticamente.

`npm run dev` inicia una vista previa en `http://127.0.0.1:1420` que no ejecuta comandos de shell. Detén cualquier servidor de vista previa antes de ejecutar `npm run desktop`, que utiliza el mismo puerto.

## Funciones

- Barra superior unificada de macOS con controles nativos de ventana, pestañas de espacios y acciones. Arrastra el espacio vacío superior para mover la ventana.
- Espacios con nombres de terminal únicos (los nombres personalizados se usan exactamente tal cual, sin añadir números detrás, mientras que las terminales creadas por defecto siguen numerándose como `Terminal 1`, `Terminal 2`, …), renombrado desde el menú contextual al hacer clic derecho en cualquier pestaña o cabecera de panel (o desde la paleta de comandos) y hasta cuatro paneles de shell independientes por espacio.
- Colores ANSI, Unicode, historial de salida, programas interactivos, redimensionado y Ctrl+C.
- Paleta de comandos global (⌘ P / Ctrl+P fuera de macOS, o el botón de búsqueda de la barra superior) para cambiar entre terminales abiertas por nombre, recuperar terminales cerradas recientemente, crear terminales e ir directo a ajustes.
- Recuperación de terminales cerradas recientemente durante la sesión actual con ⌘ ⇧ T (Ctrl+Shift+T fuera de macOS), el menú de cerradas recientes de la barra superior, el menú contextual de pestañas o la paleta de comandos: mantiene las sesiones cerradas activas en segundo plano para restaurar exactamente la shell o CLI en ejecución (como agentes de programación, editores o TUIs interactivos), la carpeta actual, la posición de desplazamiento, el historial, el nombre y la posición en la vista dividida sin reiniciar, o restaura la salida previa junto con una shell nueva en su última carpeta si el proceso ya había terminado. Usa **Clear recently closed** (o sal de Atelier) para finalizar las sesiones guardadas.
- Terminales **Archived** en la parte inferior de la barra lateral: cada terminal cerrada se guarda (nombre, carpeta, agente e historial de salida) y sobrevive a los reinicios. Abre el archivo para buscar, restaurar una terminal (su salida guardada más una shell nueva en su carpeta, o la propia sesión activa si sigue en reserva en Recently closed), eliminar entradas o vaciarlo.
- Una fila con las CLIs de agentes de programación instaladas (Claude Code, Codex, Gemini CLI, Antigravity `agy`, Qwen Code, opencode, Kimi CLI, Cursor Agent) encima de **Archived**. Pasa el cursor o llega con las flechas a un icono para ver el uso que esas CLIs registran localmente. Mantén pulsado un icono y arrástralo para reordenar la fila (⌥ ← / ⌥ → sobre un icono enfocado hace lo mismo); el orden se guarda localmente.
- Búsqueda dentro de la terminal activa (⌘ F / Ctrl+F fuera de macOS, o el botón de búsqueda de cada panel) y copiar/pegar nativo.
- Barra lateral ocultable, ajustes separados de tamaño de texto y zoom general, color principal personalizable de la terminal (con superficies, bordes y texto derivados automáticamente) indicadores opcionales de estado de agentes para `agy` (Gemini), `claude` y `codex`, y un ajuste opcional **Restore terminals on launch**, todo guardado localmente.
- Navegación por teclado entre espacios, acciones de la barra lateral, herramientas y controles de paneles.
- Confirmación antes de cerrar paneles activos y limpieza de las PTY al finalizar sesiones o salir.

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| ⌘ T | Crear un espacio en la carpeta conocida del panel activo |
| ⌘ ⇧ T (Ctrl+Shift+T fuera de macOS) | Recuperar la última terminal cerrada (retoma su shell/CLI activa en la misma carpeta y punto exacto, o restaura su historial con una shell nueva en su última carpeta si ya terminó) |
| ⌘ D | Dividir terminal a la derecha (lado a lado) |
| ⌘ ⇧ D | Dividir terminal debajo (bajo la pestaña activa) |
| ⌘ W | Cerrar el panel activo, con confirmación si la shell sigue activa (cierra Atelier al cerrar la última terminal abierta) |
| ⌘ 1–9 | Cambiar de terminal según el orden de pestañas |
| ⌘ B | Ocultar/mostrar la barra lateral |
| ⌘ P (Ctrl+P fuera de macOS) | Abrir la paleta de comandos global (cambiar de terminal, crear terminales, ir a ajustes) |
| ⌘ F (Ctrl+F fuera de macOS) | Buscar en la salida de la terminal activa |
| Enter / Mayús+Enter en búsqueda | Coincidencia siguiente / anterior |
| ⌘ Delete (Retroceso) | Enviar Ctrl+U a la shell enfocada para borrar la línea de comando (según sus atajos configurados) |
| ⌘ K | Limpiar el historial de salida |
| ⌘ + o ⌘ = / ⌘ − | Aumentar / reducir zoom |
| ⌘ 0 | Restablecer el modo de zoom actual |
| ⌘ , | Abrir Settings |
| ⌥ ← / ⌥ → sobre un icono de agente enfocado | Moverlo antes / después en la fila de agentes |

### Foco y navegación con flechas

La navegación por teclado es un requisito fundamental. Al escribir dentro de la terminal, las flechas pertenecen a la shell o al programa activo.

Haz clic en una zona vacía fuera de la entrada para situar la navegación en el espacio activo, o en el panel activo si la barra lateral está oculta. La primera flecha resalta esa terminal; después, Abajo/Derecha avanza y Arriba/Izquierda retrocede entre los controles visibles de forma circular. Enter activa el control enfocado. Enter sobre un espacio lo selecciona y enfoca su shell; sobre la cabecera de un panel enfoca ese panel. Al pulsar un botón con el ratón, la navegación comienza desde ese botón. Los clics eliminan el resaltado de navegación. También se puede utilizar Tab.

En la **paleta de comandos** (⌘ P / Ctrl+P fuera de macOS), escribe para filtrar terminales abiertas por nombre, crear nuevas terminales o divisiones e ir directamente a ajustes específicos (como Terminal font size, App zoom, Main color, visibilidad de la barra lateral o Keyboard shortcuts). Arriba/Abajo recorren los resultados de forma circular; Enter ejecuta la opción resaltada; Escape, hacer clic fuera o volver a pulsar ⌘ P cierra la paleta y restaura el foco.

En **New workspace**, Arriba/Abajo recorre Name, Starting folder, Cancel y Create workspace sin cambiar el texto. Izquierda/Derecha permite editarlo normalmente. Enter activa el botón enfocado o envía el formulario desde un campo; Escape cancela. Los nombres personalizados se usan exactamente tal cual y deben ser únicos entre las terminales abiertas.

En **Rename terminal** (clic derecho en cualquier pestaña de la barra lateral, pestaña superior o barra superior del panel de terminal, o mediante **Rename terminal…** en la paleta de comandos), Arriba/Abajo recorre Name, Cancel y Rename sin cambiar el texto, Izquierda/Derecha edita el texto en Name o alterna entre Cancel y Rename, Enter envía o activa el botón enfocado y Escape o hacer clic fuera cancela. Los nombres deben ser únicos entre las terminales abiertas.

En **Settings**, Arriba/Abajo recorre Terminal font size, App zoom, la paleta de Main color (y su botón Reset y deslizadores Hue/Color/Tone y campo Hex al desplegarla), Agent status, Restore terminals on launch y Done sin modificar valores. Izquierda/Derecha ajusta el deslizador seleccionado, edita el texto Hex o desactiva/activa los interruptores Agent status y Restore terminals on launch. Enter activa el botón enfocado (o abre/cierra la paleta o alterna el interruptor enfocado); Escape contrae la paleta si el foco está dentro, o cierra el diálogo.

En la **confirmación de cierre**, las flechas alternan entre Keep open y Close terminal (o Close & quit en la última terminal abierta). Keep open tiene el foco inicial. Enter activa el botón seleccionado y Escape cancela.

Los iconos de agentes y el botón **Archived** del pie de la barra lateral forman parte del mismo orden de flechas. Enfocar un icono de agente con el teclado muestra su tarjeta de uso (igual que al pasar el cursor); Enter vuelve a leer su uso. Opción+Izquierda/Arriba y Opción+Derecha/Abajo mueven el icono de agente enfocado un puesto antes o después y mantienen el foco en él. Con el ratón, mantén pulsado un icono medio segundo hasta que se eleve, arrástralo a su nuevo sitio y suéltalo; Escape durante el arrastre lo cancela. Enter sobre **Archived** abre el archivo.

En **Archived terminals**, escribe para filtrar por nombre, carpeta o agente. Arriba/Abajo recorren las entradas de forma circular; Enter restaura la terminal resaltada; ⌘ Delete (Backspace) la elimina cuando el campo de búsqueda está vacío (si no, edita el texto con normalidad). **Clear archive** (accesible con Tab) pide una segunda pulsación antes de borrarlo todo. Escape, hacer clic fuera o el botón de cerrar lo descartan y restauran el foco.

### Zoom, colores y barra lateral

Dentro de la entrada de terminal, los atajos de zoom cambian el texto de todos los paneles (10–24 px; se restablece a 12 px). Tras hacer clic fuera, cambian el zoom de toda la interfaz (80–160%, en pasos del 10%; se restablece al 100%). Ambos ajustes se guardan por separado y están disponibles en **Settings**. La aplicación utiliza el zoom nativo de la vista web; la vista previa lo aproxima mediante CSS. La barra superior mantiene una altura y un espacio reservados para los botones nativos de macOS. En ventanas estrechas, las acciones muestran iconos y las pestañas se desplazan para mantener visible la seleccionada.

En **Settings** (⌘ ,), abre la **Color palette** de **Main color** para elegir cualquier color y tono principal mediante el panel 2D de color/tono, los deslizadores Hue/Color/Tone o el campo Hex. Las superficies, paneles, bordes, textos y colores derivados de la terminal se adaptan automáticamente respetando las diferencias de tono y el contraste legible. Usa **Reset** (o **Reset main color** en la paleta de comandos) para restaurar el tema `#000000` por defecto.

El botón superior izquierdo o ⌘ B oculta/muestra la barra lateral. La elección se guarda y los paneles visibles se redimensionan para aprovechar el ancho disponible.

### Indicadores de agentes de programación

Cuando **Agent status** está activado en **Settings** (⌘ ,) o se alterna desde la paleta de comandos (⌘ P), Atelier inspecciona el árbol de procesos de cada terminal (y los metadatos de título en sesiones remotas) para detectar `agy` / `gemini` (Gemini), `claude` (Claude) y `codex` (Codex). El icono de la terminal en la barra lateral, las pestañas superiores, la cabecera del panel, la vista previa de arrastre y la paleta de comandos cambia al icono del agente junto con un indicador de actividad en vivo:

- **Thinking** (ruedecita animada): el agente está trabajando en un prompt (muestra su indicador de actividad en el título o el aviso para interrumpir). Escribir en el prompt del agente nunca lo activa.
- **Just responded** (verde): el agente terminó su turno. Sigue en verde hasta que haces clic, enfocas o escribes en esa terminal.
- **Needs confirmation** (amarillo): el agente está bloqueado en una solicitud de permiso o aprobación (por ejemplo, “Do you want to proceed?” de Claude Code, “Would you like to run…” de Codex o el ✋ de Gemini). Sigue en amarillo hasta que respondas. Las terminales inactivas no muestran indicador.

Desactivar **Agent status** restaura el icono estándar de terminal en toda la interfaz y detiene el sondeo de estado de agentes en segundo plano.

Estos estados se deducen de la actividad del proceso y de la salida de la terminal. Para estados exactos, puedes añadir opcionalmente hooks de ciclo de vida a Claude Code (y un comando `notify` a Codex) que informan directamente a Atelier de pensando, necesita confirmación y terminado. Atelier nunca modifica la configuración de los agentes; consulta [docs/agent-hooks.md](docs/agent-hooks.md) para los fragmentos.

### Terminales archivadas y uso de agentes

Al cerrar una terminal se guarda en **Archived** además de en Recently closed. Una terminal que sigue en ejecución se archiva con su salida en el momento de cerrarla, y la instantánea se actualiza cuando termina, cuando sale de Recently closed o cuando sales de Atelier desde la última terminal. Restaurar desde el archivo elimina la entrada; recuperarla desde Recently closed también. El archivo conserva las 500 terminales más recientes y hasta aproximadamente 1 MB de salida de cada una, en la carpeta de datos de Atelier (`~/Library/Application Support/<app id>/archive`) con permisos solo para tu usuario. Las terminales que siguen abiertas al salir con ⌘ Q no se cierran, así que no se archivan.

La fila de agentes muestra las CLIs encontradas en el `PATH` de tu shell de inicio de sesión (y en carpetas de instalación habituales). Las tarjetas de uso solo leen archivos que las CLIs ya escriben; Atelier no hace peticiones de red ni lee credenciales ni elementos del Llavero:

- **Codex**: el plan y los límites de 5 horas y semanal (porcentaje usado, porcentaje restante, hora de reinicio) del registro más reciente de `~/.codex/sessions`. Los datos corresponden a tu última actividad en Codex; una ventana cuya hora de reinicio ya pasó aparece como reiniciada.
- **Claude Code**: los límites del plan de 5 horas y semanal (porcentaje usado, porcentaje restante, hora de reinicio) de la caché de uso que Claude Code guarda en `~/.claude.json`, además de tokens (entrada, salida y escrituras de caché; sin lecturas de caché) y respuestas de las últimas 5 horas y 7 días, a partir de las transcripciones de `~/.claude/projects`. Los límites corresponden a la última comprobación de uso de Claude Code (`/usage` los actualiza) y abarcan toda tu cuenta de Claude, no solo Claude Code. La caché es un formato interno de Claude Code; si falta o cambia, la tarjeta muestra solo los tokens.
- **Antigravity (`agy`)**: tokens (entrada y salida; sin lecturas de caché) y respuestas de las últimas 5 horas y 7 días, a partir de las transcripciones de `~/.gemini/antigravity-cli/brain`. Antigravity no guarda localmente la asignación restante del plan, así que la tarjeta no muestra un porcentaje.
- **Gemini CLI, Qwen Code, opencode, Kimi CLI, Cursor Agent**: aparecen como instaladas (con el estado de sesión cuando un archivo local lo indica); estas CLIs no registran su cuota localmente.

## Desarrollo

Lee [AGENTS.md](AGENTS.md) antes de modificar el código. [CONTRIBUTING.md](CONTRIBUTING.md) describe el flujo de trabajo y la [lista de comprobación del teclado](docs/keyboard-checklist.md) cubre las regresiones de interacción. Estas instrucciones técnicas están en inglés.

```sh
npm run build
npm run test:backend
cargo fmt --manifest-path src-tauri/Cargo.toml --check
```

Las pruebas del backend inician una shell real y verifican entrada, Unicode, dimensiones, código de salida y limpieza, además de rechazar dimensiones inválidas y carpetas inexistentes. La vista previa permite comprobar la interfaz; verifica también los atajos nativos en la aplicación de macOS. Compilar correctamente no demuestra que el teclado funcione.

| Ruta | Función |
| --- | --- |
| `src/main.ts` | Espacios, terminales, teclado, foco e IPC de Tauri |
| `src/layout.ts` | Funciones puras del árbol de splits y geometría de soltado |
| `src/menus.ts` | Alternativas de popover/focusgroup para menús, movimiento por teclado y cierre |
| `src/app-markup.ts`, `src/icons.ts` | Marcado estático de la app e iconos de la interfaz |
| `src/types.ts`, `src/platform.ts` | Tipos compartidos de espacios/paneles y utilidades de atajos por plataforma |
| `src/agent.ts` | Iconos de agentes y máquina de estados pensando/respondido/necesita confirmación |
| `src/color.ts` | Conversión de color, contraste y paletas derivadas de tema y splits |
| `src/color-picker.ts` | Selector reutilizable en línea de paleta de color y tono |
| `src/palette.ts` | Paleta de comandos global, filtrado e interacción por teclado (también usada por Archived terminals) |
| `src/archive.ts` | Almacén de terminales archivadas (escritorio: backend Rust en disco; vista previa en navegador: solo memoria) |
| `src/agent-bar.ts` | Iconos de agentes instalados y tarjetas de uso local |
| `src/transcript.ts` | Serialización en memoria del búfer normal de xterm para recuperar terminales cerradas |
| `src/style.css` | Interfaz compacta personalizable (negro y grises por defecto) |
| `src-tauri/src/main.rs` | Sesiones PTY, salida en bytes, entrada, dimensiones y ciclo de vida |
| `src-tauri/src/archive.rs` | Archivo en disco de terminales cerradas |
| `src-tauri/src/agents.rs` | Detección de agentes instalados y lectura de uso local |
| `src-tauri/tauri.conf.json` | Ventana, empaquetado y política de seguridad de contenido |
| `src-tauri/capabilities/` | Permisos de las API de escritorio |

## Privacidad y límites actuales

Sin analítica de aplicación, cuentas, fuentes remotas ni telemetría. Los comandos que ejecutes pueden usar la red normalmente. El historial depende de la configuración de la shell; Atelier conserva el estado de terminales cerradas (sesiones activas en reserva e instantáneas de salida de sesiones terminadas) únicamente en memoria durante la sesión actual (se finalizan y borran con **Clear recently closed**, al superar 15 entradas o al salir). **Archived** es la excepción: los nombres, carpetas e historial de salida de las terminales cerradas se escriben en la carpeta de datos de la app (con permisos solo para tu usuario) para que sobrevivan a los reinicios, hasta que las elimines o uses **Clear archive**. Las tarjetas de uso de agentes solo leen archivos locales escritos por las CLIs. **Restore terminals on launch** está desactivado por defecto; al activarlo, Atelier guarda solo los nombres de las terminales, la distribución de splits, los nombres/colores de grupos y la carpeta de cada terminal en el almacenamiento local de la app, y en el siguiente inicio abre shells nuevas allí (o en tu carpeta personal si la carpeta ya no existe). Nunca se guardan programas en ejecución, salida ni historial. Desactivar el ajuste borra la distribución guardada al instante, y cerrar todas las terminales también la borra. Puedes utilizar herramientas de agentes de programación en los paneles, pero Atelier no las instala ni las coordina.

La versión actual está orientada a macOS. La distribución de paneles y las sesiones no sobreviven al reinicio; salir termina todas las sesiones abiertas y en reserva. Los procesos desacoplados siguen el comportamiento de la shell. Arrastra el borde lateral o los divisores entre terminales para cambiar su tamaño. Haz doble clic para restablecerlo. Las proporciones se conservan por espacio durante la sesión. No se han implementado paneles de Git ni la restauración de sesiones activas tras reiniciar; el archivo restaura la salida guardada con una shell nueva.

Los paneles nuevos y la recuperación de terminales siguen la carpeta de trabajo activa mediante OSC 7 e inspección de procesos de macOS (`proc_pidinfo` / grupo de procesos en primer plano), por lo que cambiar de carpeta funciona incluso si la shell no emite OSC 7. No se han medido el consumo de memoria ni el rendimiento con salida sostenida de gran volumen.

### Pestañas y arrastre

Cada pestaña superior representa una shell. Dividir a la derecha (⌘ D) crea otra shell al lado de la terminal activa, y dividir debajo (⌘ ⇧ D) la crea debajo de ella. Usa el selector de opciones junto a **Split**, haz clic derecho en cualquier pestaña de la barra lateral, la barra superior o la cabecera del panel de terminal (para **Rename terminal…**, opciones de división, recuperación y cierre), o ejecuta **Rename terminal…**, **Split terminal right**, **Split terminal below** o **Stack split vertically / Place split side by side** en la paleta de comandos para gestionar terminales y distribuciones lado a lado o apiladas (hasta cuatro terminales por vista dividida).

Arrastra las pestañas en la barra lateral o superior para ordenarlas. Arrastra una pestaña —o mantén pulsada y arrastra directamente la barra superior del propio panel de terminal— sobre el borde izquierdo, derecho, superior o inferior de otro panel para colocar su sesión al lado, encima o debajo de esa terminal. También puedes arrastrar la cabecera de un panel o una pestaña del mismo split sobre el borde de otro panel para cambiarla de lado a debajo sin reiniciar su shell. Mover terminales conserva las shells activas y su salida. Durante el arrastre, el split visible se reorganiza en vivo con la distribución que quedaría al soltar, y un resaltado marca el área que ocupará la terminal (las terminales solo se redimensionan al soltar); no se ofrecen posiciones que dejarían la distribución igual (por ejemplo, la mitad derecha del panel izquierdo cuando la terminal arrastrada ya está a la derecha). En splits con tres o más terminales, soltar justo en el borde exterior de la vista coloca la terminal a lo largo de todo ese borde.

La barra lateral y las pestañas muestran las mismas terminales en el mismo orden. Arrastra desde cualquiera de ellas o desde la cabecera del panel para ordenar, reorganizar divisiones o separar; ambas listas se sincronizan. Mantener pulsada una terminal muestra una etiqueta compacta con icono, nombre e indicador de dirección al pasar sobre un borde. Las pestañas superiores aparecen solo cuando la barra lateral está oculta, con los mismos iconos de terminal. Escape cancela el arrastre. ⌘ 1–9 sigue el orden compartido de terminales.

Las terminales divididas comparten un grupo con borde en la barra lateral y las pestañas superiores. Dentro del grupo se ordenan individualmente; al arrastrar a la posición de otro grupo se mueve el grupo completo. Arrastrar sobre un panel mueve esa sesión al borde elegido del split. Haz clic en la cabecera de un grupo (o llega a ella con las flechas y pulsa Enter, o usa **Edit split group…** en la paleta de comandos) para renombrarlo, elegir un acento predefinido o abrir **Custom color palette** para seleccionar cualquier color y tono para su borde, cabecera y paneles divididos, o cambiar su distribución principal entre **Side by side** y **Stacked**. Deja el nombre vacío para restaurar **Split**, o elige **Default** para volver a los tonos neutros del tema. El grupo desaparece cuando queda una sola terminal.

Para separar una terminal, arrástrala desde su grupo en la barra lateral, la barra superior o la cabecera del propio panel hasta **Drop to unsplit** en la barra lateral (o superior si la lateral está oculta). También puedes usar **Unsplit terminal**, junto al botón de cierre del panel (accesible con flechas y Enter) o en el menú contextual de la pestaña. Se conservan la misma shell y su salida, sin reiniciar procesos.
