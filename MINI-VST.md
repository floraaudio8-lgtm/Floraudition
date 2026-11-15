# Mini VST (.fmv) — formato de plugins de Flora Ensamble

Un mini VST es **un solo archivo `.fmv`** (JSON) con tres cosas: datos del plugin, la lista de parámetros y el código de audio.
La app genera la interfaz (perillas) sola y ejecuta el código en un **AudioWorklet**, aislado de la app.
Se carga desde *Channel Rack → Agregar plugin → Cargar mini VST (.fmv)*. Ejemplo completo: `ejemplos/MiniPluck.fmv`.

```json
{
  "fmv": 1,
  "name": "Mi Plugin",
  "author": "Yo",
  "kind": "instrument",
  "desc": "Texto corto",
  "params": [
    { "id": "amp", "name": "Nivel", "min": 0, "max": 1, "def": 0.5, "unit": "%", "curve": 1 }
  ],
  "dsp": "return class { ... }"
}
```

- `fmv`: siempre `1`. `kind`: por ahora solo `"instrument"` (los efectos son el siguiente paso).
- `params`: hasta 24. `id` (letras, números y `_`), `name` (máx. 14 letras), `min`, `max`, `def`; `unit` opcional (`"%"` muestra porcentaje); `curve` opcional (>1 afina los valores bajos).

## Código `dsp`
Es el cuerpo de una función con `sampleRate` disponible, y **devuelve una clase**:

```js
return class {
  constructor(sampleRate) { }          // se crea una vez
  param(id, valor) { }                 // cuando se mueve una perilla (y al crear el plugin)
  noteOn(nota, velocidad) { }          // nota = número MIDI (60 = C5 de la app), velocidad 0..1
  noteOff(nota) { }
  glide(nota) { }                      // opcional: notas "slide" del piano roll
  process(L, R, desde, hasta) { }      // SUMAR el audio en L[i] y R[i] para i en [desde, hasta)
};
```

Reglas: `process` debe **sumar** (`+=`) a los buffers `L` y `R`; no hay acceso a la pantalla ni a la red.
Si el código falla, el plugin se detiene y la ventana muestra el error; la app sigue funcionando.
Las notas llegan con precisión de muestra: el motor parte cada bloque en el instante exacto de cada evento.

## Límites de la versión 1
- Solo instrumentos (sin entrada de audio). Sin cambios de código en caliente. Código de hasta 200 000 caracteres.
- Probado en navegador; el AudioWorklet dentro del WebView de Android aún no se probó en un teléfono real.

## Plugins incluidos
- **Mini Pluck**: cuerda pulsada (Karplus-Strong), polifónica.
- **Mini Violín**: violín monofónico por modelado físico propio (guía de ondas con fricción de arco, vibrato con retardo, legato con portamento, resonancias de cuerpo). No es una copia de ningún producto comercial. Si una nota empieza mientras suena otra, hace legato en vez de re-atacar.
Las fuentes están en `ejemplos/fuentes/*.dsp.js`; `python3 tools/embed_minis.py` genera los `.fmv` y los incluye en la app.
