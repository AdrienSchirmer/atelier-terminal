# Atelier Terminal

[English](README.md) · [Español](README.es.md)

Una terminal para macOS minimalista, pensada para usar con el teclado, con interfaz negra, espacios de trabajo, paneles divididos y preferencias locales. Inspirada en la idea de la terminal personal de Midudev; esta implementación es independiente.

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
- Espacios con nombre y hasta cuatro paneles de shell independientes por espacio.
- Colores ANSI, Unicode, historial de salida, programas interactivos, redimensionado y Ctrl+C.
- Paleta de comandos global (⌘ P / Ctrl+P fuera de macOS, o el botón de búsqueda de la barra superior) para cambiar entre terminales abiertas por nombre, crear terminales e ir directo a ajustes.
- Búsqueda dentro de la terminal activa (⌘ F / Ctrl+F fuera de macOS, o el botón de búsqueda de cada panel) y copiar/pegar nativo.
- Barra lateral ocultable y preferencias separadas de tamaño de texto y zoom general, guardadas localmente.
- Navegación por teclado entre espacios, acciones de la barra lateral, herramientas y controles de paneles.
- Confirmación antes de cerrar paneles activos y limpieza de las PTY al finalizar sesiones o salir.

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| ⌘ T | Crear un espacio en la carpeta conocida del panel activo |
| ⌘ D | Dividir el espacio |
| ⌘ W | Cerrar el panel activo, con confirmación si la shell sigue activa |
| ⌘ 1–9 | Cambiar de terminal según el orden de pestañas |
| ⌘ B | Ocultar/mostrar la barra lateral |
| ⌘ P (Ctrl+P fuera de macOS) | Abrir la paleta de comandos global (cambiar de terminal, crear terminales, ir a ajustes) |
| ⌘ F (Ctrl+F fuera de macOS) | Buscar en la salida de la terminal activa |
| Enter / Mayús+Enter en búsqueda | Coincidencia siguiente / anterior |
| ⌘ Delete (Retroceso) | Enviar Ctrl+U a la shell enfocada para borrar la línea de comando (según sus atajos configurados) |
| ⌘ K | Limpiar el historial de salida |
| ⌘ + o ⌘ = / ⌘ − | Aumentar / reducir zoom |
| ⌘ 0 | Restablecer el modo de zoom actual |
| ⌘ , | Abrir Preferencias |

### Foco y navegación con flechas

La navegación por teclado es un requisito fundamental. Al escribir dentro de la terminal, las flechas pertenecen a la shell o al programa activo.

Haz clic en una zona vacía fuera de la entrada para situar la navegación en el espacio activo, o en el panel activo si la barra lateral está oculta. La primera flecha resalta esa terminal; después, Abajo/Derecha avanza y Arriba/Izquierda retrocede entre los controles visibles de forma circular. Enter activa el control enfocado. Enter sobre un espacio lo selecciona y enfoca su shell; sobre la cabecera de un panel enfoca ese panel. Al pulsar un botón con el ratón, la navegación comienza desde ese botón. Los clics eliminan el resaltado de navegación. También se puede utilizar Tab.

En la **paleta de comandos** (⌘ P / Ctrl+P fuera de macOS), escribe para filtrar terminales abiertas por nombre, crear nuevas terminales o divisiones e ir directamente a ajustes específicos (como Terminal font size, App zoom, visibilidad de la barra lateral o Keyboard shortcuts). Arriba/Abajo recorren los resultados de forma circular; Enter ejecuta la opción resaltada; Escape, hacer clic fuera o volver a pulsar ⌘ P cierra la paleta y restaura el foco.

En **New workspace**, Arriba/Abajo recorre Name, Starting folder, Cancel y Create workspace sin cambiar el texto. Izquierda/Derecha permite editarlo normalmente. Enter activa el botón enfocado o envía el formulario desde un campo; Escape cancela.

En **Preferences**, Arriba/Abajo recorre Font size, App zoom y Done sin modificar valores. Izquierda/Derecha ajusta el deslizador seleccionado. Enter activa Done y Escape cierra el diálogo.

En la **confirmación de cierre**, las flechas alternan entre Keep open y Close terminal. Keep open tiene el foco inicial. Enter activa el botón seleccionado y Escape cancela.

### Zoom y barra lateral

Dentro de la entrada de terminal, los atajos de zoom cambian el texto de todos los paneles (10–24 px; se restablece a 12 px). Tras hacer clic fuera, cambian el zoom de toda la interfaz (80–160%, en pasos del 10%; se restablece al 100%). Ambos ajustes se guardan por separado y están disponibles en Preferencias. La aplicación utiliza el zoom nativo de la vista web; la vista previa lo aproxima mediante CSS. La barra superior mantiene una altura y un espacio reservados para los botones nativos de macOS. En ventanas estrechas, las acciones muestran iconos y las pestañas se desplazan para mantener visible la seleccionada.

El botón superior izquierdo o ⌘ B oculta/muestra la barra lateral. La elección se guarda y los paneles visibles se redimensionan para aprovechar el ancho disponible.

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
| `src/palette.ts` | Paleta de comandos global, filtrado e interacción por teclado |
| `src/style.css` | Interfaz compacta en negro y grises |
| `src-tauri/src/main.rs` | Sesiones PTY, salida en bytes, entrada, dimensiones y ciclo de vida |
| `src-tauri/tauri.conf.json` | Ventana, empaquetado y política de seguridad de contenido |
| `src-tauri/capabilities/` | Permisos de las API de escritorio |

## Privacidad y límites actuales

Sin analítica de aplicación, cuentas, fuentes remotas ni telemetría. Los comandos que ejecutes pueden usar la red normalmente. El historial depende de la configuración de la shell; Atelier no guarda por separado la salida de terminal. Puedes utilizar herramientas de agentes de programación en los paneles, pero Atelier no las instala ni las coordina.

La versión actual está orientada a macOS. La distribución de paneles y las sesiones no sobreviven al reinicio; salir termina las sesiones conectadas. Los procesos desacoplados siguen el comportamiento de la shell. Arrastra el borde lateral o los divisores entre terminales para cambiar su tamaño. Haz doble clic para restablecerlo. Las proporciones se conservan por espacio durante la sesión. No se han implementado estado de agentes, recuento de tokens, paneles de Git, restauración de sesiones.

Los paneles nuevos heredan la carpeta conocida: inicialmente la carpeta de inicio, actualizada si la shell emite OSC 7. Sin OSC 7 se mantiene la carpeta original. No se han medido el consumo de memoria ni el rendimiento con salida sostenida de gran volumen.

### Pestañas y arrastre

Cada pestaña superior representa una shell. Split (⌘ D) crea otra shell con su propia pestaña en la vista dividida. Arrastra las pestañas a izquierda o derecha en la barra superior para ordenarlas. Arrastra una pestaña sobre la mitad izquierda o derecha de otra terminal para mover la sesión a esa vista dividida (hasta cuatro terminales). La barra lateral muestra las mismas terminales que la barra superior e indica cuáles pertenecen a un split. Mover pestañas no reinicia las shells.

La barra lateral y las pestañas muestran las mismas terminales en el mismo orden. Arrastra desde cualquiera para ordenar o dividir; ambas se sincronizan. Mantener pulsada una terminal muestra una etiqueta compacta con icono y nombre que sigue al cursor. Las pestañas superiores aparecen solo cuando la barra lateral está oculta, con los mismos iconos de terminal. No se puede añadir de nuevo una terminal que ya pertenece al split de destino. Escape cancela el arrastre. ⌘ 1–9 sigue el orden compartido de terminales.

Las terminales divididas comparten un grupo con borde en la barra lateral y las pestañas superiores. Dentro del grupo se ordenan individualmente; al arrastrar a la posición de otro grupo se mueve el grupo completo. Arrastrar sobre un panel sigue moviendo solo esa sesión al split. Haz clic en la cabecera de un grupo (o llega a ella con las flechas y pulsa Enter, o usa **Edit split group…** en la paleta de comandos) para renombrarlo o elegir un color de acento para su borde, cabecera y paneles divididos. Deja el nombre vacío para restaurar **Split**, o elige **Default** para volver a escala de grises. El grupo desaparece cuando queda una sola terminal.

Para separar una terminal, arrástrala desde su grupo hasta **Drop to unsplit** en la barra lateral (o superior si la lateral está oculta). También puedes usar **Unsplit terminal**, junto al botón de cierre del panel, accesible con flechas y Enter. Se conservan la misma shell y su salida, sin reiniciar procesos.
