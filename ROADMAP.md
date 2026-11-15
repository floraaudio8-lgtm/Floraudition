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
- Botón FILE (junto al CPU): guardar proyecto como .FEP (selector de guardado de Android vía puente nativo).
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

## Pendiente general (solo cuando el usuario lo pida)
- [ ] Cargar proyecto .FEP (por ahora FILE solo guarda).
- [ ] Piano roll de C0 a B10 (numeración C5=60 → 0..131; MIDI llega a 127, definir cómo sonar arriba).
- [ ] Plugin nativo pequeño (recomendado: WASM en AudioWorklet); falta elegir qué efecto/sintetizador.
- [ ] Cargador de plugins WAM.
- [ ] Playlist más allá de 32 compases.
- [ ] Botón de colapsar en más paneles.
- [ ] Probar el APK en un teléfono real (hasta ahora solo se probó en navegador).

## Comandos útiles
- Servir local: `cd www && python3 -m http.server 8765`
- Compilar: push a `main` → Actions → Release `build-N` (`FloraEnsamble.apk`).
