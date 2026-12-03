# Flora Ensamble — hoja de ruta

Para retomar en una sesión nueva de Claude: escribir **"Seguir"** y apuntar a este repo
(`floraaudio8-lgtm/Floraudition`). Claude lee este archivo y continúa.

## Hecho
- App Android nativa (WebView) con motor Web Audio; APK compilado por GitHub Actions y publicado en Releases.
- Playlist inicial, patterns, tempo (pantalla LCD) y CPU en la barra superior.
- Panel lateral deslizable: Channel Rack, Mixer (visual), Archivos (visual).
- Plugins: SF2 Player (GM por defecto + carga de .sf2) y 3x Osc.
- Piano roll: lápiz, borrar, notas slide, paneles colapsables, zoom con pellizco.
- Patterns de largo libre; la playlist muestra clips con su largo real y vista previa de notas.
- Tema visual estilo FL Studio (color por canal, relieve, LCD naranja).
- Botón FILE: Guardar y Abrir proyecto .FEP; Android ofrece "Flora Ensamble" al abrir archivos .FEP desde el explorador (intent-filter).
- Envolventes en ms (0–1000): SF2 suma sobre la del soundfont (0 = original); 3x Osc parte de su valor por defecto.

## Piano roll: funciones de FL Studio (pedido: "todas las de FL Studio de PC", por tandas)
Hecho (tanda 1): herramienta Seleccionar (rectángulo, mover en grupo), Snap (1/16 … compás), Duplicar, Transponer ±1/±12,
Seleccionar todo, Borrar selección, Deshacer/Rehacer, atajos de teclado (Ctrl+Z/Y/A/D, Supr, flechas).
Pendiente, en este orden sugerido:
- [ ] Velocity por nota + carril de velocity abajo (hoy las notas no guardan `v`; hay que usarlo en `trigger`).
- [ ] Copiar/Pegar entre patterns, Cortar.
- [ ] Cuantizar (Q), cuantizar a % , Humanizar, Aleatorizar.
- [ ] Herramientas: Cortar (navaja), Silenciar nota, Pintar (arrastrar con lápiz), Zoom, Reproducir (preview al arrastrar).
- [x] Escala mayor/menor con resaltado y Scale snap (hecho). Faltan más escalas.
- [ ] Acordes (chord stamp), Arpegiador, Strum, Limpiar notas solapadas.
- [ ] Carriles de control: panning de nota, filtro (cutoff/res), pitch fino.
- [ ] Loop/selección de reproducción, reproducir desde el cursor, ghost notes de otros canales, nombres de nota en las notas.
- [ ] Rango C0–B10 (numeración C5=60 → 0..131).

## Archivos / carpeta de trabajo
- [x] Al iniciar pide elegir o crear una carpeta (selector del sistema, permiso persistente). La sección Archivos lista y navega esa carpeta, crea carpetas, abre .FEP; FILE → Guardar escribe en la carpeta actual. Solo probado con un simulador en navegador; falta probar en teléfono real.
- [ ] Carpetas y proyectos por defecto (el usuario los va a pedir): estructura inicial dentro de la carpeta elegida (ej. Proyectos, Samples, My Soundfonts) y un proyecto de ejemplo.
- [ ] Cargar .sf2 desde la carpeta de trabajo, reproducir/previsualizar audio, renombrar/borrar archivos.

## Plugins nativos (decisión del usuario: reemplazan a los "mini VST", que se quitaron en build-21; siguen en el historial de git)
- [x] Flora Violin (plugin propio incluido en la app): modelado físico por guía de ondas en AudioWorklet, foto del violín con punto por nota, rueda de bend, Pitch ±48 st, rango de bend hasta 48 st, vibrato, legato/portamento, cuerpo. El AudioWorklet no carga desde file:// (WebView de Android), por eso usa un motor de compatibilidad (ScriptProcessorNode) automático. Mejor opción futura: servir los assets con WebViewAssetLoader (https) o pasar el DSP a C++/NDK. Falta probarlo en teléfono real.
- [ ] Flora Violin, mejoras: cuerdas separadas (G D A E) y polifonía, cambios de dirección del arco, pizzicato/col legno, trémolo, sordina, imagen propia elegible para cada plugin.
- [ ] Definir arquitectura: motor de audio nativo (C++/NDK + Oboe) y cómo conviven los plugins nativos con el audio actual (Web Audio).
- [ ] Primer plugin nativo (candidato: violín por modelado físico, portando el DSP que estaba en el commit "Mini Violín").
- [ ] Probar siempre en teléfono real (el sandbox no tiene el SDK de Android; el APK se compila en GitHub Actions).

## Pendiente general (solo cuando el usuario lo pida)
- [ ] Piano roll de C0 a B10 (numeración C5=60 → 0..131; MIDI llega a 127, definir cómo sonar arriba).
- [ ] Motor de audio como servicio nativo (latencia/segundo plano) y, más adelante, versión de escritorio con modo servidor para VST de PC.
- [ ] Cargador de plugins WAM.
- [x] Pistas de la playlist sin límite práctico (crecen al desplazarse; tope 1000).
- [ ] Playlist más allá de 32 compases (los compases siguen fijos en 32).
- [ ] Botón de colapsar en más paneles.
- [ ] Probar el APK en un teléfono real (hasta ahora solo se probó en navegador).

## Comandos útiles
- Servir local: `cd www && python3 -m http.server 8765`
- Compilar: push a `main` → Actions → Release `build-N` (`FloraEnsamble.apk`).

- [x] Files: botón ⬇ Descargar (URL directa → carpeta My Soundfonts del work folder) y tocar un .sf2 lo carga en el primer SF2 Player. Permiso INTERNET agregado. Sin probar en teléfono real.
- [x] Piano roll: carril de velocidad, copiar/cortar/pegar, quantize, legato, invertir, voltear, humanizar, cortar ½, acordes al poner notas (Mayor/Menor/7ma/Min7/Sus4). Pendiente: rango C0–B10, ghost notes, carriles de control, arpegiador, más herramientas.
- [x] Herramienta mano (✋) en piano roll (barra de herramientas) y playlist (botón en la fila del pattern).
- [x] Descargar acepta enlaces de Google Drive (file/d/ID, open?id=, uc?id=); pide el nombre del archivo. El archivo debe estar compartido como 'cualquiera con el enlace'.
- [x] Panel de Samples a la derecha de la playlist (botón ♪): cargar audio (wav/mp3/ogg…), lista, tocar = preview, arrastrar ⠿ a la playlist = clip de audio (suena en modo SONG, toque en el clip lo borra). Los audios se guardan en IndexedDB (no van dentro del .FEP). Pendiente: mover/recortar clips, volumen/pan por clip, samples dentro del .FEP.
- [x] Firma fija (app/flora-debug.jks) y versionCode = número de build: cada APK se instala encima del anterior. La primera vez hay que desinstalar la versión vieja (otra firma); exportar proyectos antes.
- [x] ★ Demo (panel Archivos): proyecto demo incluido en la app (www/demo.js) y descarga del SoundFont. El catálogo en línea (catalog.json en la rama main) se puede editar sin recompilar la app: kind sf2/fep/file, url (acepta Drive), file.
- [x] Piano roll: botones separados 'Vel' (oculta el carril de velocidad) y 'Acciones' (oculta la tercera fila: copiar, quantize, etc.); se recuerdan.
- [x] Mixer real: Master + 16 inserts (volumen, pan, M/S, medidor), 4 slots de efectos por insert y en el master: Flora Delay (sync al tempo, ping-pong) y Flora Reverb. Cada canal elige su Insert en la sección CANAL de la ventana del plugin. Pendiente: sends entre inserts, más efectos (EQ, compresor, chorus), más de 16 inserts, automatización.
- [x] Flora Valve (efecto del mixer, inspirado en ReValver): amp Fender '65 Deluxe Reverb — preamp 12AX7, tonos Fender (Bass/Treble con mid fijo), bright, tremolo 'vibrato' (Speed/Intensity), reverb de resorte, etapa 6V6 y parlante Jensen 12". Pendiente: más amps (Marshall, Vox, Mesa), pedales, cabinets/micrófonos a elección, noise gate, oversampling en worklet.
- [x] Flora Violin: se quitó la saturación de salida (sonaba con overdrive: la onda salía casi cuadrada, crest 1.1; ahora 1.9–2.2, onda natural). Pendiente: afinar timbre (más armónicos agudos, resonancias del cuerpo), pizzicato, sordina.
- [x] Samples: mantener presionado un sample abre menú Duplicar (funcional, copia con su audio) y Editar (solo visual: onda y perillas que todavía no modifican el audio).
- [x] Editar sample funcional: Volumen, Pan, Pitch (±24 st), Tiempo (×0.25–×4), Inicio/Fin (recorte) y modos Resample / Stretch (OLA) / Stretch Pro (WSOLA). No destructivo; el largo del clip en la playlist sigue la duración efectiva. Pendiente: arrastrar los marcadores en la onda, reverse, normalizar, fade in/out, calidad pro con fase (phase vocoder) para material polifónico.
- [x] Automatización: mantener presionada una perilla (plugins, envelopes, canal, inserts, efectos) o un fader del mixer crea su automatización en el panel ♪ > Automatizaciones; se arrastra a la playlist (clip azul con la curva), se edita tocándola (puntos, compases) y suena en modo SONG. El largo de la canción ahora cuenta los clips. Pendiente: tempo/BPM y otros controles fuera de perillas, curvas suaves, varios clips con curvas distintas por parámetro, grabar movimientos, automatizar mute/solo.
- [x] Envolventes: 3x Osc con Attack/Decay/Release desde 0 (curva fina en valores bajos); SF2 Player con modo Envolvente 'Manual (mín. 0)' (ms reales y sustain en %) además del modo SoundFont. Proyectos viejos se migran solos.
- [x] Flora Violin: portamento realista (el dedo recorre la cuerda: lineal en semitonos con arranque/frenado suaves, duración según el intervalo, vibrato en pausa, leve caída de presión del arco, roce del dedo y pasada de afinación al llegar). Portamento hasta 800 ms (por defecto 120).
- [x] Piano roll cómodo: barra de una sola fila (4 herramientas fijas a la izquierda, el resto se desplaza), fila de acciones aparte y ocultable, ayuda como globo que se esconde sola, modo apaisado compacto. Alto de herramientas en teléfono vertical: 263 → 98 px (grilla 420 → 585 px). Ninguna herramienta eliminada.
- [x] Contenido demo: el SoundFont de ejemplo ahora apunta al nuevo archivo de Drive (app.js y catalog.json).
- [x] Archivos: gm.sf2 (el SoundFont GM de la app) se deja solo en la carpeta My Soundfonts del work folder; tocar cualquier .sf2 lo carga en un SF2 Player (lo crea si no hay) y abre su ventana en el Channel Rack.
- [x] Piano roll: rango completo C0–B10 (132 filas, abre centrado en tus notas) y botón 'Fantasma' (muestra tenues las notas de los otros canales del pattern). Pendiente piano roll: carriles de control (pan, cutoff…), arpegiador, herramientas (cortar, pintar, mute de notas), grupos de notas, propiedades por nota.
- Flora Violin pulido: DSP más liviano (sin pow por muestra), ruido de crin + chiff de ataque, brillo según velocity, vibrato/deriva humanizados, cuerpo con 8 resonancias + pasa-altos, sala Schroeder, estéreo, sordina, pizzicato. Pendiente: polifonía y modo legato/poli.
- 3x Osc: nueva interfaz metálica estilo FL (iconos de onda, sliders Phase/Detune, perillas Coarse/Fine/Pan/Level, Phase Rand). Pendiente: AM OSC 3, HQ, más formas (ruido/random).
- 3x Osc: añadidos Ruido y Rounded Saw.
- SF2 Player: nueva interfaz estilo Fruity Soundfont Player (cabecera, patch/bank/name, Reverb/Chorus, faders ADSR, Misc). Pendiente: LFO (DEL/AMT/SPD), HQ rendering, send-to.
- Flora Valve: aspecto Deluxe Reverb (tolex negro, panel de perillas, tela plateada).
- Flora Pedal: multiefecto estilo pedalera (amp 6 tipos, modulación 6, ambiente 5), módulos intercambiables desde el display, bypass y borrar. Pendiente: presets/bancos (display 01), pedal de wah/volumen, más módulos.
- Flora Pedal ahora es un módulo DENTRO de Flora Valve (selector de módulo en el nombre del plugin: Deluxe Reverb / Pedalera). Se migran slots 'pedal' antiguos.
- Importador MIDI: cada instrumento → canal SF2 Player (programa GM, batería banco 128), pattern y pista propia; tempo importado. Carpeta 'My Midis' con MIDI demo al elegir carpeta; botón 🎵 MIDI, File→Importar MIDI y demo en el catálogo. Pendiente: tempo/compás variables, cuantización fina (hoy 1/16), volumen/pan por canal MIDI, inserts por instrumento.
- Metrónomo (botón ♩ en la barra superior, acento en el primer tiempo). Pendiente: cuenta previa, volumen, grabación.
- Piano roll: botones reproducir/pausa y stop en la barra de herramientas.
- Exportar audio (File → Exportar audio): WAV 16/24/32f, MP3 (lamejs), OGG (Opus vía WebCodecs), FLAC (codificador propio, verificado bit a bit); render en tiempo real con barra de compases; se guarda en Exports/ de la carpeta de trabajo. Pendiente: render offline (más rápido que tiempo real), stems por canal, normalizar, MP3 VBR, OGG Vorbis.
- Al abrir un proyecto se recargan My Soundfonts (.sf2: copia en el dispositivo o búsqueda por nombre en la carpeta de trabajo) y samples (búsqueda por nombre si faltan). Si no se encuentran: aviso y ⚠. Antes los .sf2 propios se perdían y volvían a GM. Pendiente: elegir a mano el archivo faltante de un sample; incluir audios dentro del .FEP.
- LFO por canal (apartado propio al final de cada plugin): formas seno/triángulo/sierra/cuadrada/aleatoria, Rate libre o sync al tempo, destino Pitch (st), Pan y Volumen; automatizable. Pendiente: LFO de pitch para el violín, retrigger/fase, más destinos (cutoff).
- Flora Valve: hasta 2 módulos en serie (vacío / Deluxe Reverb / pedalera) con selector y ✕ Quitar por módulo; parámetros independientes por módulo; se migran proyectos con un solo módulo.
- Flora Pedal: pedal de expresión (HEEL–TOE) en modo WAH o VOL, con botón PEDAL FX on/off; posición, on/off y modo automatizables (mantener presionado).
- Escala: botón 'Detectar escala' (analiza las notas del pattern y propone las 4 tonalidades más parecidas) + 10 escalas nuevas (modos, menor armónica/melódica, pentatónicas, blues).
- Proyectos: al elegir carpeta se crea 'My Proyects'; al guardar se pide el nombre y se crea My Proyects/<nombre>/<nombre>.FEP. Pendiente: copiar ahí los samples/SF2 usados.
- Demo Guitar Test: al elegir la carpeta se crea My Proyects/Guitar Test/ con Guitar Test.FEP y .ogg (www/demo_project.js). Requiere ultimate_guitar_kit_2.SF2 en la carpeta.
- Playlist ampliada a 1000 compases (BARS=1000); filas guardadas sin ceros finales.
- File → Nuevo proyecto: pregunta Guardar / No guardar / Cancelar y arranca vacío.
- Flora Pedal: Noise Gate (ON/OFF, Threshold -70..-20 dB, Release 10..200 ms), automatizable, a tasa de audio.
- Noise gate pasó a ser un módulo propio de Flora Valve (opción 'Noise gate' en Módulo 1/2); se quitó de la pedalera.
- Flora Valve: módulos ilimitados (botón + al final; cada módulo con selector y ✕; param mcount, prefijos sN_ para 3+).
- Flora EQ: efecto con bandas ilimitadas (toque crea, doble toque borra, mantener+arrastrar vertical = Q; arriba baja Q). Bandas en s.p.bands; tipos campana/shelf/cortes.
- Automatizaciones: hasta 2 por parámetro (segunda pulsación larga crea «(2)»; tercera avisa del máximo).
- Editor de automatización: botones Snap X (1/4 de compás) y Snap Y (1/16 del rango), se recuerdan.
- Flora Compresor y Flora Limiter (visuales: curva de transferencia con punto en vivo, historial de reducción, medidores E/S/GR; arrastrar = threshold/techo). Compensan el makeup automático del compresor nativo.
- 808 Maker (plugin generativo visual): wave seno→cuadrada, ADSR, Bouncy (pitch de +12 st a 0) y su tiempo; animación en vivo.
- 808 Maker: modo MONO (botón, activado por defecto): cada nota corta a la anterior.
- Flora Sampler: carga un audio por canal (archivo o del panel), recorte con asas, modo Termina al soltar / Audio completo, Resample / Stretch / Stretch Pro por nota (cache), nota base, attack/release. 
- Deshacer/Rehacer global (botones ↶ ↷ en la barra superior, Ctrl+Z / Ctrl+Y): instantáneas del proyecto (80 pasos), agrupadas por el guardado diferido; no incluye ajustes de pantalla ni audio cargado.
- Flora Valve más liviano: reverb de resorte con IR mono de 1 s (antes 2.4 s estéreo; el ConvolverNode era lo más caro al crear y al sonar) y oversampling 2x en vez de 4x. Crear un amp pasó de ~250 ms a ~100 ms (CPU x6 simulada).
- Piano roll: Arpegiador (botón 'Arpegio': patrón arriba/abajo/sube-baja/aleatorio, velocidad 1/16–1/4, 1–3 octavas, largo de nota); convierte cada acorde seleccionado en secuencia.
- Mixer: envíos (+ Envío en el panel de efectos del insert; destino = inserts de número mayor, nivel por slider) y efecto Flora Sidechain (ducking: baja el insert cuando suena otro insert; fuente, umbral, reducción, release). Pendiente: sidechain real dentro del compresor, EQ/compresor fijos por canal.
- Piano roll: grupos de notas (Agrupar / Desagrupar; tocar una nota selecciona todo el grupo y se mueve junto; borde amarillo; copiar/duplicar conservan grupos).
- Audio clips (samples de la playlist): selector 'Insert' en el editor del sample (✎ Editar) para mandarlos a un insert del mixer; se conserva al duplicar.
- Flora Sidechain visual: historial de la fuente (verde), umbral arrastrable (azul), zona roja de reducción, medidores F/GR.
- Flora EQ: espectro en vivo detrás de la curva. Flora Limiter: ondas de entrada (gris) y salida limitada (azul), techo naranja arrastrable en escala lineal, reducción en rojo arriba.
- Importar MIDI con automatizaciones: CC7 (volumen; CC11 si no hay 7) y CC10 (pan). Constantes -> parámetro del canal; con cambios -> automatizaciones (tramos de 16 compases, puntos filtrados) en pistas nuevas de la playlist. No importa: cambios de tempo, pitch bend, otros CC.
- Piano roll: snap hasta 1/64 (1/64, 1/32, 1/16, 1/8, 1/4, 1/2, compás) con notas fraccionarias y grilla fina
- PENDIENTE: Flora Violín realista tipo SWAM (modelado físico: cuerda+arco, vibrato, legato/portamento, polifonía, dinámica, resonancia de cuerpo), sin límite de peso
- Flora Violín: polifonía (parámetro Voces 1-4; 1 = monofónico con legato, >1 voces independientes para acordes y dobles cuerdas)
- Flora Violín: portamento tipo SWAM (solo en notas ligadas o siempre, curva, caída de presión del arco, ataque desde abajo, suavizado mínimo sin clics)
- Flora Violín: portamento solo en notas pegadas (pausa <40 ms); notas separadas con entrada casi sin curva
- Flora Violín: corregidos saltos de octava (velocidad de arco menor, 0 fallos en 410 pruebas) y timbre más brillante (pre-énfasis y resonancias del puente)
- Exportación rápida: render offline (OfflineAudioContext) con violín, automatizaciones, inserts y samples; opción 'Tiempo real' y fallback automático
- Panel Opciones (solo visual) junto a Archivos: apariencia, audio, reproducción, edición y proyecto; pendiente conectarlo
- Opciones de FILE (nuevo, abrir, guardar, exportar, importar MIDI) movidas al panel Archivos; el botón FILE abre ese panel
- Panel Opciones funcional: tema (claro/oscuro/auto), tamaño, animaciones, medidores, frecuencia/latencia, volumen máx, limitador, metrónomo/cuenta previa, seguir cursor, preview de notas, snap por defecto, autoguardado y confirmaciones (guardadas en flora-opts-v1; idioma quitado)
- Traducción al inglés (Opciones > Idioma): capa i18n.js que traduce textos, tooltips y canvas en vivo; español sigue siendo el original
