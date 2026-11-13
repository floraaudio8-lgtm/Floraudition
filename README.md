# Mobile DAW (Android)

App Android con:
- **Playlist** como pantalla principal (8 pistas × 32 compases). Tocá una celda para poner el pattern elegido; tocá de nuevo para quitarlo.
- **Barra superior:** play/pausa, stop, modo PAT/SONG, **tempo**, **CPU** (estimada), selector de patterns, **+ Pattern** y renombrar.
- **Panel lateral:** deslizá desde el borde izquierdo (o tocá ☰). Trae **Channel Rack**, **Mixer** y **Archivos**. Mixer y Archivos son solo visuales por ahora.
- **Channel Rack:** pasos de 16 por canal, botón **Agregar plugin** → **SF2 Player** (carga archivos .sf2: lista de patches, pitch, cutoff, resonancia, attack, release, reverb, chorus) y **3x Osc** (3 osciladores con MIX/FM, afinación, envolvente).
- **Piano roll** (botón del canal en el Channel Rack): notas de 1/16 a 1/2 y **notas Slide**. El conmutador NOTA / SLIDE está arriba a la izquierda, como en FL Studio. Una nota slide hace que el tono de la nota que está sonando se deslice hasta ella (ponela justo después de otra nota o sobre su final). Con SLIDE activo, tocar una nota existente la convierte en slide (y viceversa). Con NOTA activo, tocar una nota la borra.

## Obtener el APK

**Opción A, sin instalar nada (GitHub Actions):**
1. Subí esta carpeta completa a un repositorio nuevo de GitHub.
2. Pestaña **Actions** → "Compilar APK" → Run workflow (también corre solo al subir).
3. Al terminar, descargá el artefacto **MobileDAW-apk** (contiene `app-debug.apk`) e instalalo en el celular (permitir "instalar apps desconocidas").

**Opción B, Android Studio:** abrí la carpeta, esperá la sincronización de Gradle y ejecutá en tu dispositivo.

Por línea de comandos: `./gradlew assembleDebug` → `app/build/outputs/apk/debug/app-debug.apk`.

## Estructura
- `www/` interfaz y motor de audio (HTML/CSS/JS, Web Audio). Se empaqueta como assets.
- `app/` contenedor Android nativo (WebView, selector de archivos, botón atrás, pantalla siempre encendida).

## Notas
- El proyecto se guarda solo en el dispositivo. El SoundFont **GM por defecto** (`www/gm.sf2.js`, generado a partir de `gm.sf2`) viene incluido: el SF2 Player lo carga solo al crear un canal y al reabrir el proyecto, y el botón **GM** vuelve a él. Si cargás otro .sf2 propio, **no** se guarda entre sesiones: al reabrir, el canal vuelve al GM por defecto.
- La CPU mostrada es una estimación (voces activas + carga de la interfaz).
- Soporta .sf2 (no .sf3). Los .sf2 muy grandes pueden tardar o agotar memoria.

- Para cambiar el SoundFont por defecto: reemplazá `www/gm.sf2.js` por `window.GM_SF2_B64="<base64 del .sf2>";`. Asegurate de tener derechos para redistribuir el SoundFont si el repositorio es público.
