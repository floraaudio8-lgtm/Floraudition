# Flora Ensamble (Android)

App Android con:
- **Playlist** como pantalla principal (8 pistas × 32 compases). Tocá una celda para poner el pattern elegido (ocupa tantos compases como contiene); tocá el clip para quitarlo.
- **Barra superior:** play/pausa, stop, modo PAT/SONG, **tempo**, **CPU** (estimada), selector de patterns, **+ Pattern** y renombrar.
- **Panel lateral:** deslizá desde el borde izquierdo (o tocá ☰). Trae **Channel Rack**, **Mixer** y **Archivos**. Mixer y Archivos son solo visuales por ahora.
- **Channel Rack:** pasos de 16 por canal, botón **Agregar plugin** → **SF2 Player** (carga archivos .sf2: lista de patches, pitch, cutoff, resonancia, attack, release, reverb, chorus) y **3x Osc** (3 osciladores con MIX/FM, afinación, envolvente).
- **Piano roll** (botón del canal en el Channel Rack), con regla de compases y teclado. Herramientas arriba a la izquierda: **Lápiz** (tocá para poner una nota; arrastrá hacia los lados para darle largo; arrastrá el borde derecho de una nota para cambiarle el tamaño; la nota siguiente usa el último largo) y **Borrar** (tocá o arrastrá sobre las notas). **Dos dedos** desplazan la vista y, al pellizcar, hacen zoom (ver abajo). El interruptor **↗ SLIDE** hace que las notas nuevas sean slide: el tono de la nota que suena se desliza hasta ellas (con SLIDE activo, tocar una nota existente la convierte).

## Obtener el APK

**Opción A, sin instalar nada (GitHub Actions):**
1. Subí esta carpeta completa a un repositorio nuevo de GitHub.
2. Pestaña **Actions** → "Compilar APK" → Run workflow (también corre solo al subir).
3. Al terminar, descargá el artefacto **FloraEnsamble-apk** (contiene `app-debug.apk`) e instalalo en el celular (permitir "instalar apps desconocidas").

**Opción B, Android Studio:** abrí la carpeta, esperá la sincronización de Gradle y ejecutá en tu dispositivo.

Por línea de comandos: `./gradlew assembleDebug` → `app/build/outputs/apk/debug/app-debug.apk`.

- **Paneles de opciones plegables:** la barra superior (pestaña ▴/▾ bajo ella), las ventanas de plugin (botón de opciones en el encabezado, oculta las perillas y deja la lista de patches y el teclado) y el piano roll (botón de opciones: oculta las herramientas). En el piano roll, la ✕ del texto de ayuda lo quita junto con su espacio; el botón **?** lo vuelve a mostrar. El estado se guarda con el proyecto.

- **Zoom táctil (playlist y piano roll):** pellizcá **horizontalmente** para hacer las columnas más anchas o angostas, **verticalmente** para hacer las filas más altas o bajas, y en diagonal para ambos. El punto entre tus dedos queda fijo y moverlos desplaza la vista. Un dedo desplaza con inercia (en el piano roll, sobre la rejilla dibuja con el lápiz). El zoom se guarda con el proyecto. Con mouse: Ctrl + rueda = ancho, Alt + rueda = alto.

- **Patterns de largo libre (como en FL Studio):** un pattern no tiene límite de largo; mide hasta su última nota, redondeado a compases, y siempre queda un compás libre a la derecha para seguir escribiendo. Arrastrar una nota cerca del borde derecho hace avanzar la vista sola. En la **playlist** cada pattern aparece con el largo real de su contenido y una vista previa de sus notas; tocar dentro de un clip lo quita. En el **Channel Rack**, las flechas ‹ › cambian el compás que editan los 16 pasos. En modo PAT el pattern se repite completo; en SONG cada clip suena en su compás.

## Estructura
- `www/` interfaz y motor de audio (HTML/CSS/JS, Web Audio). Se empaqueta como assets.
- `app/` contenedor Android nativo (WebView, selector de archivos, botón atrás, pantalla siempre encendida).

## Notas
- El proyecto se guarda solo en el dispositivo. El SoundFont **GM por defecto** (`www/gm.sf2.js`, generado a partir de `gm.sf2`) viene incluido: el SF2 Player lo carga solo al crear un canal y al reabrir el proyecto, y el botón **GM** vuelve a él. Si cargás otro .sf2 propio, **no** se guarda entre sesiones: al reabrir, el canal vuelve al GM por defecto.
- La CPU mostrada es una estimación (voces activas + carga de la interfaz).
- Soporta .sf2 (no .sf3). Los .sf2 muy grandes pueden tardar o agotar memoria.

- Para cambiar el SoundFont por defecto: reemplazá `www/gm.sf2.js` por `window.GM_SF2_B64="<base64 del .sf2>";`. Asegurate de tener derechos para redistribuir el SoundFont si el repositorio es público.

> El identificador interno de la app (`com.mobiledaw.studio`) y la clave de guardado se mantienen para que las actualizaciones se instalen encima de la versión anterior y no se pierdan los proyectos.

## Aspecto
Tema inspirado en FL Studio: grises azulados con relieve, tempo en pantalla LCD naranja, color propio por canal (botón y notas) y clips con cabecera en la playlist.

## Carpeta de trabajo
Al primer inicio la app pide elegir o crear una carpeta; la sección Archivos muestra y administra su contenido, y FILE → Guardar escribe ahí los proyectos .FEP.
