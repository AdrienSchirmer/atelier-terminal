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

- Espacios con nombre y hasta cuatro paneles de shell independientes por espacio.
- Colores ANSI, Unicode, historial de salida, programas interactivos, redimensionado y Ctrl+C.
- Búsqueda en la terminal y copiar/pegar nativo.
- Barra lateral ocultable y preferencias separadas de tamaño de texto y zoom general, guardadas localmente.
- Navegación por teclado entre espacios, acciones de la barra lateral, herramientas y controles de paneles.
- Confirmación antes de cerrar paneles activos y limpieza de las PTY al finalizar sesiones o salir.

## Atajos de teclado

| Atajo | Acción |
| --- | --- |
| ⌘ T | Crear un espacio en la carpeta conocida del panel activo |
| ⌘ D | Dividir el espacio |
| ⌘ W | Cerrar el panel activo, con confirmación si la shell sigue activa |
| ⌘ 1–9 | Cambiar de espacio |
| ⌘ B | Ocultar/mostrar la barra lateral |
| ⌘ F | Buscar en la salida de la terminal |
| Enter / Mayús+Enter en búsqueda | Coincidencia siguiente / anterior |
| ⌘ K | Limpiar el historial de salida |
| ⌘ + o ⌘ = / ⌘ − | Aumentar / reducir zoom |
| ⌘ 0 | Restablecer el modo de zoom actual |
| ⌘ , | Abrir Preferencias |

### Foco y navegación con flechas

La navegación por teclado es un requisito fundamental. Al escribir dentro de la terminal, las flechas pertenecen a la shell o al programa activo.

Haz clic en una zona vacía fuera de la entrada para situar la navegación en el espacio activo, o en el panel activo si la barra lateral está oculta. La primera flecha resalta esa terminal; después, Abajo/Derecha avanza y Arriba/Izquierda retrocede entre los controles visibles de forma circular. Enter activa el control enfocado. Enter sobre un espacio lo selecciona y enfoca su shell; sobre la cabecera de un panel enfoca ese panel. Al pulsar un botón con el ratón, la navegación comienza desde ese botón. Los clics eliminan el resaltado de navegación. También se puede utilizar Tab.

En **Preferences**, Arriba/Abajo recorre Font size, App zoom y Done sin modificar valores. Izquierda/Derecha ajusta el deslizador seleccionado. Enter activa Done y Escape cierra el diálogo.

En la **confirmación de cierre**, las flechas alternan entre Keep open y Close terminal. Keep open tiene el foco inicial. Enter activa el botón seleccionado y Escape cancela.

### Zoom y barra lateral

Dentro de la entrada de terminal, los atajos de zoom cambian el texto de todos los paneles (10–24 px; se restablece a 12 px). Tras hacer clic fuera, cambian el zoom de toda la interfaz (80–160%, en pasos del 10%; se restablece al 100%). Ambos ajustes se guardan por separado y están disponibles en Preferencias. La aplicación utiliza el zoom nativo de la vista web; la vista previa lo aproxima mediante CSS.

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
| `src/style.css` | Interfaz compacta en negro y grises |
| `src-tauri/src/main.rs` | Sesiones PTY, salida en bytes, entrada, dimensiones y ciclo de vida |
| `src-tauri/tauri.conf.json` | Ventana, empaquetado y política de seguridad de contenido |
| `src-tauri/capabilities/` | Permisos de las API de escritorio |

## Privacidad y límites actuales

Sin analítica de aplicación, cuentas, fuentes remotas ni telemetría. Los comandos que ejecutes pueden usar la red normalmente. El historial depende de la configuración de la shell; Atelier no guarda por separado la salida de terminal. Puedes utilizar herramientas de agentes de programación en los paneles, pero Atelier no las instala ni las coordina.

La versión actual está orientada a macOS. La distribución de paneles y las sesiones no sobreviven al reinicio; salir termina las sesiones conectadas. Los procesos desacoplados siguen el comportamiento de la shell. Los paneles tienen tamaños uniformes. No se han implementado estado de agentes, recuento de tokens, paneles de Git, redimensionado por arrastre ni restauración de sesiones.

Los paneles nuevos heredan la carpeta conocida: inicialmente la carpeta de inicio, actualizada si la shell emite OSC 7. Sin OSC 7 se mantiene la carpeta original. No se han medido el consumo de memoria ni el rendimiento con salida sostenida de gran volumen.
