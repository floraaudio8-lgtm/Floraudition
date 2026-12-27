/* Flora Ensamble — playlist, patterns, Channel Rack, SF2 Player y 3x Osc */
(() => {
'use strict';

/* =============== utilidades =============== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    e.append(kid.nodeType ? kid : document.createTextNode(kid));
  }
  return e;
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const NN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (n) => NN[n % 12] + Math.floor(n / 12);   // 60 = C5 (convención FL)

/* =============== estado =============== */
const STEPS = 16, TRACKS = 8, BARS = 1000, KEY = 'mobile-daw-v1';
const NINS = 16;
const mixDefault = () => ({
  master: { vol: 0.85, fx: [null, null, null, null] },
  ins: Array.from({ length: NINS }, (_, i) => ({ name: 'Insert ' + (i + 1), vol: 1, pan: 0, mute: false, solo: false, fx: [null, null, null, null] }))
});
const defaultState = () => ({
  bpm: 140, mode: 'pat', cur: 1, nextPat: 2, nextCh: 1,
  ui: { top: true, roll: true, rollHint: true, plug: true },
  patterns: { 1: { name: 'Pattern 1', notes: {} } },
  channels: [],
  playlist: Array.from({ length: TRACKS }, () => Array(BARS).fill(0)),
  samples: [], clips: [], nextSmp: 1, autos: [], nextAuto: 1, mixer: mixDefault()
});
let S = defaultState();
const SF = new Map();            // chId -> soundfont cargado (no se guarda)
try {
  const j = localStorage.getItem(KEY);
  if (j) {
    const o = JSON.parse(j);
    if (o && o.patterns && o.playlist && o.patterns[o.cur] && Array.isArray(o.channels)) { S = Object.assign(defaultState(), o); S.ui = Object.assign(defaultState().ui, o.ui || {}); }
  }
} catch (e) { /* sin almacenamiento */ }
if (!S.mixer || !S.mixer.master || !Array.isArray(S.mixer.ins)) S.mixer = mixDefault();
while (S.mixer.ins.length < NINS) S.mixer.ins.push(mixDefault().ins[S.mixer.ins.length]);
S.channels.forEach((c, i) => { if (c.hue == null) c.hue = [200, 28, 135, 330, 52, 268, 8, 172][i % 8]; });
S.channels.forEach(c => {                                   // SF2: envolvente manual (mínimo 0), proyectos viejos
  if (c.type !== 'sf2') return; const p = c.params;
  if (p.envMan == null) p.envMan = false;
  if (p.ma == null) { p.ma = 5; p.md = 250; p.ms = 800; p.mr = 250; }
});
S.channels.forEach(c => {
  const p = c.params;
  if (p.env === 2) return;
  p.env = 2;
  if (c.type === 'osc3') { p.a = clamp(Math.round((p.a || 0.005) * 1000), 5, 1000); p.d = clamp(Math.round((p.d || 0.25) * 1000), 250, 1000); p.s = clamp(Math.round((p.s == null ? 0.6 : p.s) * 1000), 0, 1000); p.r = clamp(Math.round((p.r || 0.25) * 1000), 250, 1000); }
  else { p.a = 0; p.d = 0; p.s = 0; p.r = 0; }   // el SF2 vuelve a su envolvente original
});
let saveT;
const usedTracks = () => { let m = 0; S.playlist.forEach((r, t) => { if (r.some(Boolean)) m = t + 1; }); (S.clips || []).forEach(c => { m = Math.max(m, c.t + 1); }); return m; };
const stateJson = (noUi) => JSON.stringify(Object.assign({}, S, noUi ? { ui: 0 } : {}, { playlist: S.playlist.slice(0, Math.max(TRACKS, usedTracks())).map(r => { let n = r.length; while (n > 0 && !r[n - 1]) n--; return r.slice(0, n); }) }));   // sin ceros finales: la playlist tiene 1000 compases
const padPlaylist = () => { for (const r of S.playlist) while (r.length < BARS) r.push(0); };
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { if (OPT.autosave) { try { localStorage.setItem(KEY, stateJson()); } catch (e) {} } histCommit(); }, 400);
}
/* ---- deshacer / rehacer global: instantáneas del proyecto (sin la configuración de pantalla) ---- */
const hist = { u: [], r: [], cur: null, busy: false }, HMAX = 80;
function histBtns() {
  const u = $('#btnUndo'), r = $('#btnRedo'); if (u) u.disabled = !hist.u.length; if (r) r.disabled = !hist.r.length;
}
function histCommit() {                                   // si el proyecto cambió desde la última instantánea, la anterior pasa a la pila de deshacer
  if (hist.busy) return;
  const k = stateJson(true);
  if (hist.cur === null) { hist.cur = k; histBtns(); return; }
  if (k === hist.cur) return;
  hist.u.push(hist.cur); if (hist.u.length > HMAX) hist.u.shift();
  hist.cur = k; hist.r.length = 0; histBtns();
}
function histGo(dir) {
  clearTimeout(saveT); histCommit();                      // incluye lo último que se hizo, aunque el guardado diferido todavía no corrió
  const from = dir < 0 ? hist.u : hist.r, to = dir < 0 ? hist.r : hist.u;
  if (!from.length) { flash(dir < 0 ? 'No hay nada para deshacer' : 'No hay nada para rehacer'); return; }
  to.push(hist.cur); hist.cur = from.pop();
  hist.busy = true; try { applySnap(hist.cur); } finally { hist.busy = false; }
  try { localStorage.setItem(KEY, stateJson()); } catch (e) {}
  histBtns(); flash(dir < 0 ? 'Deshacer' : 'Rehacer');
}
function applySnap(snap) {
  [...stack].forEach(a => a.close());                     // los paneles abiertos apuntan a datos viejos
  const ui = S.ui; S = Object.assign(defaultState(), JSON.parse(snap), { ui });
  if (ctx) {
    S.channels.forEach(c => { try { routeChannel(c); applyChannel(c); const v = VIO[c.id]; if (v && c.params.v) for (const id in c.params.v) v.port.postMessage({ t: 'param', id, v: c.params.v[id] }); } catch (e) {} });
    for (let i = 0; i <= NINS; i++) {                     // los efectos guardan referencia a sus parámetros: se rearman con los nuevos
      const n = MIXN[i]; if (n) n.fx.forEach((f, k) => { if (f) { try { f.inst.dispose(); } catch (e) {} n.fx[k] = null; } });
      if (n || mixCfg(i).fx.some(Boolean)) rewire(i); else applyInsert(i);
    }
  }
  renderPatSel(); buildPlaylist(); refreshClips(); setBpm(S.bpm); paintMode(); renderRack(); renderSamples();
  if (curPanel === 'mixer') buildMixer(); if (curPanel === 'files') renderFiles();
  for (const sm of S.samples) { if (SMP.has(sm.id)) prepare(sm); }
  if (S.samples.some(sm => !SMP.has(sm.id))) loadSamplesStored();
  S.channels.forEach(c => { if (c.type === 'sf2' && !SF.get(c.id)) restoreSf(c).catch(() => {}); if (c.type === 'sampler' && !SPL.has(c.id)) spRestore(c); });
}

const MAXBARS = 128;                       // tope práctico de compases por pattern
// Largo de un pattern en compases: hasta su última nota, redondeado hacia arriba (mínimo 1), como en FL Studio
function patBars(pat) {
  let m = 0;
  for (const a of Object.values(pat.notes)) for (const n of a) m = Math.max(m, n.s + n.l);
  return clamp(Math.ceil(m / STEPS), 1, MAXBARS);
}

const HUES = [200, 28, 135, 330, 52, 268, 8, 172];   // color de cada canal

const PLUGINS = {
  sf2: { label: 'SF2 Player', cls: 'sf2', desc: 'Instrumentos desde archivos .sf2 (SoundFont)' },
  osc3: { label: '3x Osc', cls: 'osc3', desc: 'Sintetizador de 3 osciladores con FM y envolvente' },
  violin: { label: 'Flora Violin', cls: 'violin', desc: 'Violín por modelado físico: arco, vibrato, legato y bend' },
  sampler: { label: 'Flora Sampler', cls: 'sampler', desc: 'Cargá un sample y tocalo en el piano roll: gate o audio completo, resample / stretch / stretch pro' },
  b808: { label: '808 Maker', cls: 'b808', desc: 'Bajo 808 generativo: forma de onda seno→cuadrada, ADSR y pitch bouncy' }
};
if (S.channels.some(c => !PLUGINS[c.type])) {                 // proyectos con plugins que ya no existen
  const gone = new Set(S.channels.filter(c => !PLUGINS[c.type]).map(c => c.id));
  S.channels = S.channels.filter(c => !gone.has(c.id));
  for (const p of Object.values(S.patterns)) gone.forEach(id => delete p.notes[id]);
}
const WAVES = ['sine', 'triangle', 'sawtooth', 'square', 'rsaw', 'noise'];
function defParams(type) {
  if (type === 'sampler') return { vol: 0.8, pan: 0, rev: 0, chor: 0, name: '', dur: 0, root: 60, play: 'gate', stretch: 'resample', start: 0, end: 1, a: 2, r: 60 };
  if (type === 'b808') return { vol: 0.8, pan: 0, rev: 0, chor: 0, wave: 0.1, a: 3, d: 700, s: 0.55, r: 280, bounce: 7, btime: 70, mono: true };
  if (type === 'violin') return violinParams();
  if (type === 'osc3') return {
    vol: 0.8, pan: 0, rev: 0, chor: 0, env: 2, a: 5, d: 250, s: 600, r: 250,
    osc: [
      { wave: 'sawtooth', coarse: 0, fine: 0, vol: 0.7, pan: -0.3, mode: 'mix' },
      { wave: 'sawtooth', coarse: 0, fine: 7, vol: 0.6, pan: 0.3, mode: 'mix' },
      { wave: 'square', coarse: -12, fine: 0, vol: 0.4, pan: 0, mode: 'mix' }]
  };
  return { vol: 0.8, pan: 0, rev: 0.12, chor: 0, preset: -1, presetName: '', sfName: '', sfDefault: true, pitch: 0, cut: 1, res: 0, env: 2, a: 0, d: 0, s: 0, r: 0, envMan: false, ma: 5, md: 250, ms: 800, mr: 250 };
}
function addChannel(type) {
  const n = S.channels.filter(c => c.type === type).length + 1;
  const ch = { id: S.nextCh++, type, name: PLUGINS[type].label + ' ' + n, mute: false, defPitch: type === 'b808' ? 36 : 60, hue: HUES[S.channels.length % HUES.length], params: defParams(type) };
  S.channels.push(ch); save(); renderRack();
  if (type === 'sf2') useDefaultSf(ch).catch(() => {});
  return ch;
}
/* ---- SoundFont por defecto: gm.sf2 va empaquetado como gm.sf2.js (base64) y se carga bajo demanda ---- */
const DEFAULT_SF_NAME = 'GM (por defecto)';
let gmBuffer = null, gmPromise = null;
const sfPending = new Map();
function loadGmBuffer() {
  if (gmBuffer) return Promise.resolve(gmBuffer);
  if (!gmPromise) gmPromise = new Promise((res, rej) => {
    const decode = () => {
      try {
        const bin = atob(window.GM_SF2_B64), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        window.GM_SF2_B64 = null; gmBuffer = u8.buffer; res(gmBuffer);
      } catch (e) { gmPromise = null; rej(e); }
    };
    if (window.GM_SF2_B64) return decode();
    const sc = document.createElement('script');
    sc.src = 'gm.sf2.js'; sc.onload = decode;
    sc.onerror = () => { gmPromise = null; rej(new Error('No se pudo cargar el SoundFont por defecto')); };
    document.head.append(sc);
  });
  return gmPromise;
}
function useDefaultSf(ch) {
  if (SF.has(ch.id)) return Promise.resolve(SF.get(ch.id));
  if (sfPending.has(ch.id)) return sfPending.get(ch.id);
  const pr = loadGmBuffer().then(buf => {
    const sf = window.SF2.parse(buf), p = ch.params;
    const keep = p.sfDefault !== false && p.preset >= 0 && p.preset < sf.presets.length;
    let i = keep ? p.preset : (sf.order[0] || 0);
    if (p.want) {                                           // importador MIDI: banco/programa GM pedidos
      let j = sf.presets.findIndex(q => q.bank === p.want.bank && q.num === p.want.num);
      if (j < 0 && p.want.bank !== 128) j = sf.presets.findIndex(q => q.bank === 0 && q.num === p.want.num);
      if (j < 0 && p.want.bank === 128) j = sf.presets.findIndex(q => q.bank === 128 && q.num === 0);
      if (j >= 0) i = j; delete p.want;
    }
    sf.zones = sf.resolve(i);
    p.preset = i; p.presetName = sf.presets[i].name; p.sfName = DEFAULT_SF_NAME; p.sfDefault = true;
    if (S.channels.includes(ch)) { SF.set(ch.id, sf); save(); }
    return sf;
  }).finally(() => sfPending.delete(ch.id));
  sfPending.set(ch.id, pr);
  return pr;
}
function removeChannel(ch) {
  S.channels = S.channels.filter(c => c !== ch);
  for (const p of Object.values(S.patterns)) delete p.notes[ch.id];
  SF.delete(ch.id);
  if (VIO[ch.id]) { try { VIO[ch.id].disconnect(); } catch (e) {} delete VIO[ch.id]; }
  const n = CH[ch.id];
  if (n) { try { n.pan.disconnect(); n.send.disconnect(); n.chor.disconnect(); } catch (e) {} delete CH[ch.id]; }
  save(); renderRack();
}

/* =============== audio =============== */
let ctx = null, master, masterComp, analyser, revIn, chorIn, voices = 0;
const CH = {};
function makeIR(sec) {
  const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  return b;
}
/* ---- opciones de la app (globales, no van dentro del proyecto) ---- */
const OPT_DEF = { lang: 0, theme: 0, size: 1, anim: 1, meters: 1, sr: 0, lat: 1, maxvol: 100, limiter: 1, metroPlay: 0, countin: 0, follow: 1, preview: 1, snap: 1, autosave: 1, confirm: 1 };
let OPT = Object.assign({}, OPT_DEF);
try { Object.assign(OPT, JSON.parse(localStorage.getItem('flora-opts-v1') || '{}')); } catch (e) {}
const saveOpt = () => { try { localStorage.setItem('flora-opts-v1', JSON.stringify(OPT)); } catch (e) {} };
const mastVol = (v) => v * (exporting ? 1 : OPT.maxvol / 100);
function applyOpts() {
  const de = document.documentElement;
  const light = OPT.theme === 1 || (OPT.theme === 2 && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
  de.setAttribute('data-theme', light ? 'light' : 'dark');
  de.style.zoom = [0.88, 1, 1.06][OPT.size] || 1;
  if (window.FloraI18n) FloraI18n.setLang(OPT.lang);
  document.body.classList.toggle('noanim', !OPT.anim);
  document.body.classList.toggle('nometers', !OPT.meters);
  if (masterComp && !exporting) { masterComp.threshold.value = OPT.limiter ? -8 : 0; masterComp.ratio.value = OPT.limiter ? 4 : 1; }
  if (ctx && !exporting && master) master.gain.setTargetAtTime(mastVol(S.mixer.master.vol), ctx.currentTime, 0.02);
}
function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  ctx = new AC(Object.assign({ latencyHint: ['interactive', 'balanced', 'playback'][OPT.lat] || 'interactive' }, OPT.sr ? { sampleRate: OPT.sr } : {}));
  buildGraph();
  ctx.resume();
  initWorklet();
  rewire(0);
}
function buildGraph() {                                   // cadena maestra sobre el contexto actual (en vivo o de render rápido)
  master = ctx.createGain(); master.gain.value = 0.85;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = OPT.limiter ? -8 : 0; comp.knee.value = 12; comp.ratio.value = OPT.limiter ? 4 : 1; comp.attack.value = 0.003; comp.release.value = 0.2;
  analyser = ctx.createAnalyser(); analyser.fftSize = 512;
  masterComp = comp; master.connect(comp); comp.connect(ctx.destination); comp.connect(analyser);
  master.gain.value = mastVol(S.mixer.master.vol);
  const conv = ctx.createConvolver(); conv.buffer = makeIR(1.8);
  revIn = ctx.createGain(); const revOut = ctx.createGain(); revOut.gain.value = 0.6;
  revIn.connect(conv); conv.connect(revOut); revOut.connect(master);
  // chorus: delay modulado por LFO
  chorIn = ctx.createGain();
  const dl = ctx.createDelay(0.1); dl.delayTime.value = 0.025;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.8;
  const lg = ctx.createGain(); lg.gain.value = 0.004;
  lfo.connect(lg); lg.connect(dl.delayTime); lfo.start();
  const chOut = ctx.createGain(); chOut.gain.value = 0.7;
  chorIn.connect(dl); dl.connect(chOut); chOut.connect(master);
}

/* ---- LFO por canal: modula tono (cents), pan y volumen; forma, velocidad libre o sincronizada al tempo ---- */
const LFO_SHAPES = ['sine', 'triangle', 'sawtooth', 'square', 'random'];
const LFO_DIVS = [['4 compases', 16], ['2 compases', 8], ['1 compás', 4], ['1/2', 2], ['1/4', 1], ['1/8', 0.5], ['1/16', 0.25]];   // en tiempos (negras)
const lfoCfg = (ch) => ch.params.lfo || (ch.params.lfo = { shape: 'sine', rate: 2, sync: false, div: 4, pitch: 0, pan: 0, vol: 0 });
const lfoHz = (L) => (L.sync ? 1 / (LFO_DIVS[clamp(Math.round(L.div), 0, 6)][1] * 60 / S.bpm) : L.rate);
let randLfoBuf = null;
function lfoBuild(ch, n) {
  const L = {}; n.lfo = L;
  L.pitchG = ctx.createGain(); L.volG = ctx.createGain(); L.panG = ctx.createGain();
  L.volG.connect(n.gain.gain); L.panG.connect(n.pan.pan); L.shape = null; L.src = null;
  L.live = { retune: () => lfoApply(ch) }; fxLive.add(L.live);
}
function lfoApply(ch) {
  const n = CH[ch.id]; if (!ctx || !n || !n.lfo) return;
  const c = lfoCfg(ch), L = n.lfo, t = ctx.currentTime, on = c.pitch > 0 || c.pan > 0 || c.vol > 0;
  if (!on) { if (L.src) { try { L.src.stop(); } catch (e) {} try { L.src.disconnect(); } catch (e) {} L.src = null; L.shape = null; } }
  else if (L.shape !== c.shape || !L.src) {
    if (L.src) { try { L.src.stop(); } catch (e) {} try { L.src.disconnect(); } catch (e) {} }
    let src;
    if (c.shape === 'random') {                                       // sample & hold: 16 valores al azar, uno por ciclo de reloj
      if (!randLfoBuf || randLfoBuf.sampleRate !== ctx.sampleRate) {
        randLfoBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = randLfoBuf.getChannelData(0);
        for (let k = 0; k < 16; k++) { const v = Math.random() * 2 - 1; d.fill(v, Math.floor(k * d.length / 16), Math.floor((k + 1) * d.length / 16)); }
      }
      src = ctx.createBufferSource(); src.buffer = randLfoBuf; src.loop = true;
    } else { src = ctx.createOscillator(); src.type = c.shape; }
    src.connect(L.pitchG); src.connect(L.volG); src.connect(L.panG); src.start(); L.src = src; L.shape = c.shape;
  }
  if (L.src) { const hz = lfoHz(c); if (c.shape === 'random') L.src.playbackRate.setTargetAtTime(hz / 16, t, 0.02); else L.src.frequency.setTargetAtTime(hz, t, 0.02); }
  L.pitchG.gain.setTargetAtTime(c.pitch * 100, t, 0.02);
  L.volG.gain.setTargetAtTime(c.vol * (ch.mute ? 0 : ch.params.vol), t, 0.02);
  L.panG.gain.setTargetAtTime(c.pan, t, 0.02);
}
function lfoVoice(ch, src) {                                        // engancha el LFO de tono al detune de una voz
  const n = CH[ch.id], c = ch.params.lfo; if (!n || !n.lfo || !c || !(c.pitch > 0) || !src.detune) return;
  try { n.lfo.pitchG.connect(src.detune); src.addEventListener('ended', () => { try { n.lfo.pitchG.disconnect(src.detune); } catch (e) {} }); } catch (e) {}
}
function lfoBox(ch) {
  const c = lfoCfg(ch), ap = () => { lfoApply(ch); save(); };
  const shp = { sine: '<path d="M2 12c3-10 7-10 10 0s7 10 10 0"/>', triangle: '<path d="M2 18L8 6l8 12 6-12"/>', sawtooth: '<path d="M2 18L12 6v12L22 6"/>',
    square: '<path d="M3 18V6h7v12h7V6h4"/>', random: '<path d="M2 14h4V6h4v10h4V9h4v8h4"/>' };
  const row = h('div', { class: 'lfoshapes' });
  LFO_SHAPES.forEach(k => { const b = h('button', { class: 'lfosh' + (c.shape === k ? ' on' : ''), 'aria-label': k, onclick: () => { c.shape = k; $$('.lfosh', row).forEach(x => x.classList.toggle('on', x === b)); ap(); } });
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + shp[k] + '</svg>'; row.append(b); });
  const rateK = h('div'), draw = () => { rateK.innerHTML = '';
    rateK.append(c.sync
      ? knob('Div', { min: 0, max: 6, step: 1, value: c.div, def: 4, fmt: v => LFO_DIVS[clamp(Math.round(v), 0, 6)][0], onChange: v => { c.div = v; ap(); } })
      : knob('Rate', { min: 0.05, max: 20, value: c.rate, def: 2, curve: 3, fmt: v => v.toFixed(2) + ' Hz', onChange: v => { c.rate = v; ap(); } })); };
  draw();
  const sync = h('button', { class: 'rchip' + (c.sync ? ' on' : ''), onclick: () => { c.sync = !c.sync; sync.classList.toggle('on', c.sync); draw(); ap(); } }, 'Sync tempo');
  return h('div', { class: 'box lfobox' }, h('h4', {}, 'LFO'), row,
    h('div', { class: 'krow' }, rateK,
      knob('Pitch', { min: 0, max: 12, value: c.pitch, def: 0, fmt: v => v.toFixed(2) + ' st', onChange: v => { c.pitch = v; ap(); } }),
      knob('Pan', { min: 0, max: 1, value: c.pan, def: 0, fmt: pct, onChange: v => { c.pan = v; ap(); } }),
      knob('Volumen', { min: 0, max: 1, value: c.vol, def: 0, fmt: pct, onChange: v => { c.vol = v; ap(); } })),
    h('div', { class: 'lfofoot' }, sync, h('small', {}, 'Pitch en semitonos (±). Violín: solo pan y volumen.')));
}
function chNodes(ch) {
  let n = CH[ch.id];
  if (n) return n;
  n = {};
  n.in = ctx.createGain();
  n.filter = ctx.createBiquadFilter(); n.filter.type = 'lowpass'; n.filter.frequency.value = 20000;
  n.gain = ctx.createGain(); n.pan = ctx.createStereoPanner();
  n.send = ctx.createGain(); n.chor = ctx.createGain();
  n.in.connect(n.filter); n.filter.connect(n.gain); n.gain.connect(n.pan); n.pan.connect(destFor(ch));
  n.gain.connect(n.send); n.send.connect(revIn);
  n.gain.connect(n.chor); n.chor.connect(chorIn);
  CH[ch.id] = n; lfoBuild(ch, n);
  applyChannel(ch);
  return n;
}
const destFor = (ch) => (ch.insert > 0 && ch.insert <= NINS ? mixNodes(ch.insert).in : master);
function routeChannel(ch) { const n = CH[ch.id]; if (!n) return; try { n.pan.disconnect(); } catch (e) {} n.pan.connect(destFor(ch)); }
function applyChannel(ch) {
  if (!ctx) return;
  const n = CH[ch.id]; if (!n) return;
  const p = ch.params, t = ctx.currentTime;
  n.gain.gain.setTargetAtTime(ch.mute ? 0 : p.vol, t, 0.01);
  n.pan.pan.setTargetAtTime(p.pan, t, 0.01);
  n.send.gain.setTargetAtTime(p.rev || 0, t, 0.01);
  n.chor.gain.setTargetAtTime(p.chor || 0, t, 0.01);
  lfoApply(ch);
  const sf = ch.type === 'sf2';
  n.filter.frequency.setTargetAtTime(sf ? 20 * Math.pow(1000, p.cut) : 20000, t, 0.01);
  n.filter.Q.setTargetAtTime(sf ? 0.0001 + p.res * 14 : 0.0001, t, 0.01);
}
function trackVoice(src) { voices++; src.addEventListener('ended', () => { voices = Math.max(0, voices - 1); }); }

const PWC = {};
function phaseWave(wave, ph) {                       // onda con fase inicial (serie de Fourier rotada), en caché
  const key = wave + ':' + Math.round(ph * 64); if (PWC[key]) return PWC[key];
  const N = 48, re = new Float32Array(N + 1), im = new Float32Array(N + 1), phi = 2 * Math.PI * Math.round(ph * 64) / 64;
  for (let n = 1; n <= N; n++) {
    let a = 0;
    if (wave === 'sine') a = n === 1 ? 1 : 0;
    else if (wave === 'rsaw') a = (n % 2 ? 1 : -1) / n * (2 / Math.PI) * -1 * Math.exp(-Math.pow(n / 7, 2));
    else if (wave === 'sawtooth') a = (n % 2 ? 1 : -1) / n * (2 / Math.PI) * -1;
    else if (wave === 'square') a = n % 2 ? 4 / (Math.PI * n) : 0;
    else a = n % 2 ? (8 / (Math.PI * Math.PI)) * (((n - 1) / 2) % 2 ? -1 : 1) / (n * n) : 0;
    re[n] = a * Math.sin(n * phi); im[n] = a * Math.cos(n * phi);
  }
  return (PWC[key] = ctx.createPeriodicWave(re, im));
}
let NOISEBUF = null;
function noiseSrc() {                                // ruido blanco en bucle; 'frequency' es un parámetro ficticio (el ruido no tiene tono)
  if (!NOISEBUF || NOISEBUF.sampleRate !== ctx.sampleRate) {
    NOISEBUF = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = NOISEBUF.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource(); src.buffer = NOISEBUF; src.loop = true;
  src.loopStart = Math.random() * 1.5; src.start0 = src.start;
  const dummy = ctx.createGain(); src.frequency = dummy.gain;
  return src;
}
function play3x(ch, note, t, dur, vel) {
  const p = ch.params, out = chNodes(ch).in;
  const env = ctx.createGain(), g = env.gain;
  const eA = p.a / 1000, eD = p.d / 1000, eS = p.s / 1000, eR = p.r / 1000;
  const A = Math.max(0.002, eA), tOn = t + A;
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(vel, tOn);
  g.setTargetAtTime(vel * eS, tOn, eD / 3 + 0.001);
  const tEnd = Math.max(t + dur, tOn + 0.002);
  g.setTargetAtTime(0, tEnd, eR / 3 + 0.001);
  env.connect(out);
  const freq = (i, n) => 440 * Math.pow(2, (n - 69 + p.osc[i].coarse + (p.osc[i].fine + (p.osc[i].det || 0)) / 100) / 12);
  const setWave = (o, cfg) => { if (cfg.wave === 'rsaw') { o.setPeriodicWave(phaseWave('rsaw', ((cfg.ph || 0) + (p.prand || 0) * Math.random()) % 1)); return; } if (cfg.wave === 'noise') return; const ph = (cfg.ph || 0) + (p.prand || 0) * Math.random(); if (ph > 0.001) o.setPeriodicWave(phaseWave(cfg.wave, ph % 1)); else o.type = cfg.wave; };
  const stopAt = tEnd + eR * 2 + 0.1;
  const mkO = (cfg) => cfg.wave === 'noise' ? noiseSrc() : ctx.createOscillator();
  const o0 = mkO(p.osc[0]);
  setWave(o0, p.osc[0]); o0.frequency.value = freq(0, note);
  const mk = (o, cfg) => {
    const og = ctx.createGain(); og.gain.value = cfg.vol * 0.33;
    const pn = ctx.createStereoPanner(); pn.pan.value = cfg.pan;
    o.connect(og); og.connect(pn); pn.connect(env);
  };
  mk(o0, p.osc[0]);
  const list = [o0], mods = [];
  for (let i = 1; i < 3; i++) {
    const cfg = p.osc[i], o = mkO(cfg);
    setWave(o, cfg); o.frequency.value = freq(i, note);
    if (cfg.mode === 'fm') {
      const mg = ctx.createGain(); mg.gain.value = cfg.vol * freq(0, note) * 3;
      o.connect(mg); mg.connect(o0.frequency);
      mods.push({ mg, vol: cfg.vol });
    } else mk(o, cfg);
    list.push(o);
  }
  trackVoice(o0); list.forEach(o => lfoVoice(ch, o));
  o0.addEventListener('ended', () => env.disconnect());
  for (const o of list) { if (o.loop) o.start(t, Math.random() * 1.5); else o.start(t); o.stop(stopAt); }
  let cur = note;
  return {
    // desliza el tono de la nota que está sonando hasta n2 (slide)
    glide(n2, tg, gd) {
      list.forEach((o, i) => {
        o.frequency.setValueAtTime(freq(i, cur), tg);
        o.frequency.exponentialRampToValueAtTime(freq(i, n2), tg + gd);
      });
      mods.forEach(m => {
        m.mg.gain.setValueAtTime(m.vol * freq(0, cur) * 3, tg);
        m.mg.gain.linearRampToValueAtTime(m.vol * freq(0, n2) * 3, tg + gd);
      });
      cur = n2;
    }
  };
}

function sampleBuf(sf, idx) {
  let b = sf.bufs[idx];
  if (b) return b;
  const s = sf.samples[idx];
  const len = Math.max(2, s.end - s.start);
  const rate = clamp(s.rate, 8000, 96000);
  b = ctx.createBuffer(1, len, rate);
  const d = b.getChannelData(0);
  const base = sf.smplOff + s.start * 2;
  const n = Math.min(len, Math.floor((sf.smplOff + sf.smplLen - base) / 2));
  for (let i = 0; i < n; i++) d[i] = sf.dv.getInt16(base + i * 2, true) / 32768;
  sf.bufs[idx] = b;
  return b;
}
function playSf2(ch, note, t, dur, vel) {
  const sf = SF.get(ch.id);
  if (!sf || !sf.zones) return null;
  const p = ch.params, out = chNodes(ch).in;
  const v = Math.round(vel * 127);
  const perc = sf.presets[p.preset] && sf.presets[p.preset].bank === 128;
  const tc = (x) => Math.pow(2, x / 1200);
  const vs = [];
  for (const z of sf.zones) {
    if (note < z.kr[0] || note > z.kr[1] || v < z.vr[0] || v > z.vr[1]) continue;
    const smp = sf.samples[z.smpIdx];
    const buf = sampleBuf(sf, z.smpIdx);
    const src = ctx.createBufferSource(); src.buffer = buf; lfoVoice(ch, src);
    const cents = (note - z.root) * z.scale + z.cents + p.pitch * 100;
    src.playbackRate.value = Math.pow(2, cents / 1200) * (smp.rate / buf.sampleRate);
    if (z.mode === 1 || z.mode === 3) {
      const ls = (z.loopS - smp.start) / buf.sampleRate, le = (z.loopE - smp.start) / buf.sampleRate;
      if (le > ls && ls >= 0) { src.loop = true; src.loopStart = ls; src.loopEnd = Math.min(le, buf.duration); }
    }
    const man = p.envMan === true;                 // manual: la envolvente la define el plugin (mínimo 0), no el SoundFont
    const A = man ? Math.max(0.002, p.ma / 1000) : Math.max(0.002, tc(z.tcA) + p.a / 1000), H = man ? 0 : tc(z.tcH);
    const D = man ? p.md / 1000 : tc(z.tcD) + p.d / 1000, R = man ? Math.max(0.005, p.mr / 1000) : Math.max(0.01, tc(z.tcR) + p.r / 1000);
    const lvl = Math.pow(10, -clamp(z.att, 0, 1440) / 200) * vel * vel;
    const sus = man ? lvl * clamp(p.ms / 1000, 0, 1) : lvl * Math.pow(10, -clamp(z.sus + p.s, 0, 1440) / 200);
    const g = ctx.createGain(), tOn = t + A, tHold = tOn + H;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(lvl, tOn);
    g.gain.setValueAtTime(lvl, tHold);
    g.gain.setTargetAtTime(sus, tHold, D / 3 + 0.001);
    let tEnd = Math.max(t + dur, tHold + 0.002);
    if (perc && !src.loop) tEnd = t + buf.duration / Math.max(0.01, src.playbackRate.value) + 0.05;   // percusión: one-shot
    g.gain.setTargetAtTime(0, tEnd, R / 3);
    let node = src;
    if (z.fc < 13000) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.value = clamp(8.176 * Math.pow(2, z.fc / 1200), 40, 20000); f.Q.value = clamp(z.q / 10, 0, 30);
      src.connect(f); node = f;
    }
    const pn = ctx.createStereoPanner(); pn.pan.value = clamp(z.pan / 500, -1, 1);
    node.connect(g); g.connect(pn); pn.connect(out);
    trackVoice(src);
    src.addEventListener('ended', () => { try { pn.disconnect(); } catch (e) {} });
    src.start(t); src.stop(tEnd + R * 2 + 0.1);
    vs.push({ src, rate: (n) => Math.pow(2, ((n - z.root) * z.scale + z.cents + p.pitch * 100) / 1200) * (smp.rate / buf.sampleRate) });
  }
  let cur = note;
  return {
    glide(n2, tg, gd) {
      for (const v of vs) {
        v.src.playbackRate.setValueAtTime(v.rate(cur), tg);
        v.src.playbackRate.exponentialRampToValueAtTime(v.rate(n2), tg + gd);
      }
      cur = n2;
    }
  };
}
function trigger(ch, note, t, dur, vel = 0.8) {
  if (!ctx) return null;
  chNodes(ch);
  if (ch.onNote) ch.onNote(note, t, dur);
  if (ch.type === 'violin') return playViolin(ch, note, t, dur, vel);
  if (ch.type === 'b808') return play808(ch, note, t, dur, vel);
  if (ch.type === 'sampler') return playSampler(ch, note, t, dur, vel);
  return (ch.type === 'osc3' ? play3x(ch, note, t, dur, vel) : playSf2(ch, note, t, dur, vel)) || null;
}
function preview(ch, note) { initAudio(); trigger(ch, note, ctx.currentTime + 0.005, 0.4, 0.8); }
function prevEdit(ch, note) { if (OPT.preview) preview(ch, note); }      // al colocar/mover notas (opción «Reproducir al tocar notas»)

/* =============== reproducción =============== */
const sched = { next: 0, step: 0, bar: 0, timer: null, queue: [] };
let schedMs = 0;
const stepDur = () => 60 / S.bpm / 4;
function lastBar() {
  let m = 0;
  for (const row of S.playlist) for (let b = 0; b < BARS; b++) {
    const pid = row[b];
    if (pid && S.patterns[pid]) m = Math.max(m, b + patBars(S.patterns[pid]));
  }
  for (const c of S.clips || []) m = Math.max(m, c.b + Math.ceil(clipBars(c) - 1e-6));
  return clamp(m, 1, BARS);
}
// Agrupa notas en "cadenas": una nota normal + las slides que empiezan mientras suena (o justo al terminar)
function chainsFor(arr) {
  const sorted = arr.slice().sort((a, b) => a.s - b.s || (a.sl ? 1 : 0) - (b.sl ? 1 : 0));
  const chains = [];
  for (const n of sorted) {
    if (n.sl) {
      let best = null;
      for (const c of chains) if (c.end >= n.s && c.head.s <= n.s && (!best || c.head.s >= best.head.s)) best = c;
      if (best) { best.slides.push(n); best.end = Math.max(best.end, n.s + n.l); continue; }
    }
    chains.push({ head: n, slides: [], end: n.s + n.l });
  }
  return chains;
}
// bar = compás del pattern (modo PAT) o de la playlist (modo SONG); step = paso dentro del compás
function scheduleStep(step, bar, t) {
  const items = [];
  if (S.mode === 'pat') items.push({ pat: S.patterns[S.cur], off: bar * STEPS + step });
  else for (const row of S.playlist) {
    for (let b0 = Math.min(bar, BARS - 1); b0 >= 0; b0--) {        // clips que cubren este compás
      const pid = row[b0], pat = pid && S.patterns[pid];
      if (pat && b0 + patBars(pat) > bar) items.push({ pat, off: (bar - b0) * STEPS + step });
    }
  }
  if (S.mode === 'song' && step === 0) for (const c of S.clips) if (c.b === bar && c.sid != null) { const sm = S.samples.find(s => s.id === c.sid); if (sm) playSm(sm, t); }
  const sd = stepDur();
  for (const { pat, off } of items) {
    for (const ch of S.channels) {
      if (ch.mute) continue;
      const arr = pat.notes[ch.id];
      if (!arr || !arr.length) continue;
      for (const c of chainsFor(arr)) {
        if (c.head.s < off - 1e-6 || c.head.s >= off + 1 - 1e-6) continue;                  // la nota empieza dentro de este paso (puede ser fraccionaria: 1/32, 1/64)
        const tn = t + Math.max(0, c.head.s - off) * sd;
        const hnd = trigger(ch, c.head.p, tn, (c.end - c.head.s) * sd * 0.97, c.head.v == null ? 0.8 : c.head.v);
        if (hnd) for (const m of c.slides) hnd.glide(m.p, tn + (m.s - c.head.s) * sd, Math.min(0.1, sd * 0.9));
      }
    }
  }
}
function click(t, accent) {                         // metrónomo: clic corto, más agudo y fuerte en el primer tiempo del compás
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'square'; o.frequency.value = accent ? 1760 : 1175;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(accent ? 0.35 : 0.2, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.06);
}
function tick() {
  const t0 = performance.now();
  while (sched.next < ctx.currentTime + 0.14) {
    if ((S.ui.metro || OPT.metroPlay) && !exporting && sched.step % 4 === 0) click(sched.next, sched.step === 0);
    scheduleStep(sched.step, sched.bar, sched.next);
    sched.queue.push({ t: sched.next, step: sched.step, bar: sched.bar });
    sched.next += stepDur();
    if (++sched.step >= STEPS) {
      sched.step = 0; sched.bar++;
      if (S.mode === 'song' && sched.bar >= lastBar()) sched.bar = 0;
      if (S.mode === 'pat' && sched.bar >= patBars(S.patterns[S.cur])) sched.bar = 0;
    }
  }
  schedMs = performance.now() - t0;
}
let playing = false;
function play() {
  initAudio();
  if (playing) return;
  S.channels.forEach(c => { if (c.type === 'sampler') spWarm(c); });
  playing = true;
  let lead = 0.06;
  if (OPT.countin && !exporting) { const bd = 60 / S.bpm; for (let i = 0; i < 4; i++) click(ctx.currentTime + 0.06 + i * bd, i === 0); lead += 4 * bd; }      // cuenta previa de 1 compás
  sched.next = ctx.currentTime + lead; sched.queue = [];
  sched.timer = setInterval(tick, 25);
  tick(); syncTransport();
}
function pause() {
  stopSamples();
  playing = false; clearInterval(sched.timer); sched.queue = [];
  syncTransport();
}
function stop() {
  pause(); sched.step = 0; sched.bar = 0; uiPos.step = -1; uiPos.bar = 0;
  paintPlayhead();
}
function syncTransport() {
  const b = $('#btnPlay'); b.textContent = playing ? '❚❚' : '▶'; b.classList.toggle('on', playing);
  $$('.rplay').forEach(x => { x.textContent = playing ? '❚❚' : '▶'; x.classList.toggle('on', playing); });
}

/* =============== arriba: tempo, patterns, CPU =============== */
function applyTop() {
  const min = S.ui.top === false;
  $('#top').classList.toggle('min', min);
  $('#topToggle').textContent = min ? '▾' : '▴';
  $('#topToggle').setAttribute('aria-expanded', String(!min));
}
$('#topToggle').onclick = () => { S.ui.top = S.ui.top === false; applyTop(); save(); };
const bpmEl = $('#bpm');
function setBpm(v) {
  S.bpm = clamp(Math.round((parseFloat(v) || 140) * 10) / 10, 40, 300); if (typeof fxLive !== 'undefined') fxLive.forEach(f => f.retune && f.retune());
  bpmEl.value = S.bpm.toFixed(3); save(); if (S.clips && S.clips.length && $('#pgrid')) refreshClips();
}
bpmEl.addEventListener('change', () => setBpm(bpmEl.value));
$('#bpmDn').onclick = () => setBpm(S.bpm - 1);
$('#bpmUp').onclick = () => setBpm(S.bpm + 1);
$('#btnPlay').onclick = () => (playing ? pause() : play());
{ const mb = $('#btnMetro'); const pm = () => mb.classList.toggle('on', !!S.ui.metro);
  mb.addEventListener('click', () => { S.ui.metro = !S.ui.metro; pm(); save(); flash(S.ui.metro ? 'Metrónomo activado' : 'Metrónomo apagado'); }); pm(); }
$('#btnStop').onclick = stop;
$$('#modeSeg button').forEach(b => b.onclick = () => {
  S.mode = b.dataset.m; sched.step = 0; sched.bar = 0; sched.queue = [];
  if (playing && ctx) sched.next = ctx.currentTime + 0.06;
  uiPos.step = -1; paintMode(); paintPlayhead(); save();
});
function paintMode() {
  $$('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === S.mode));
  $('#hint').textContent = S.mode === 'pat' ? 'Suena: ' + S.patterns[S.cur].name : 'Suena: Playlist';
  $('#playhead').style.display = S.mode === 'song' ? 'block' : 'none';
}
function renderPatSel() {
  const sel = $('#patSel'); sel.innerHTML = '';
  for (const [id, p] of Object.entries(S.patterns)) sel.append(h('option', { value: id }, p.name));
  sel.value = String(S.cur);
}
$('#patSel').onchange = (e) => { S.cur = +e.target.value; rackBar = 0; renderRack(); paintMode(); save(); };
$('#patNew').onclick = () => {
  const id = S.nextPat++;
  S.patterns[id] = { name: 'Pattern ' + id, notes: {} };
  S.cur = id; rackBar = 0; renderPatSel(); renderRack(); paintMode(); save();
};
$('#patRename').onclick = async () => {
  const name = await dialog({ title: 'Renombrar pattern', value: S.patterns[S.cur].name, input: true });
  if (name && name.trim()) { S.patterns[S.cur].name = name.trim().slice(0, 24); renderPatSel(); refreshClips(); paintMode(); save(); }
};

let cpuSm = 0, lastF = performance.now(), lastCpuPaint = 0;
function updateCpu(now) {
  const dt = now - lastF; lastF = now;
  const jank = clamp((dt - 20) / 4, 0, 40);
  const est = (playing ? 4 : 1) + voices * 1.2 + schedMs * 6 + jank;
  cpuSm += (clamp(est, 0, 100) - cpuSm) * 0.15;
  if (now - lastCpuPaint > 250) {
    lastCpuPaint = now;
    const v = Math.round(cpuSm);
    $('#cpuFill').style.width = v + '%';
    $('#cpuFill').style.background = v > 80 ? 'var(--red)' : v > 55 ? 'var(--ac)' : 'var(--ac2)';
    $('#cpuTxt').textContent = 'CPU ' + v + '%';
  }
}

/* =============== navegación táctil: un dedo desplaza, pellizcar hace zoom =============== */
// Pellizco vertical -> alto de las filas; horizontal -> ancho de las columnas; en diagonal, ambos.
// El punto entre los dedos queda fijo y moverlos desplaza la vista. Ctrl+rueda = ancho, Alt+rueda = alto.
function touchNav(el, o) {
  const MIN = 36;
  const ptrs = new Map();
  let drag = null, pin = null, suppress = false, raf = 0, vx = 0, vy = 0;
  el.style.touchAction = 'none';
  const pt = () => { const [a, b] = [...ptrs.values()]; return { dx: Math.abs(a.x - b.x), dy: Math.abs(a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
  function zoomAt(nx, ny, mx, my, ux, uy) {
    const r = el.getBoundingClientRect();
    o.setZ(nx, ny);
    el.scrollLeft = ux * nx + o.fixedLeft - (mx - r.left);
    el.scrollTop = uy * ny + o.fixedTop - (my - r.top);
  }
  // un toque que fue desplazamiento o pellizco no debe contar como "clic"
  el.addEventListener('click', (e) => { if (suppress) { e.stopPropagation(); e.preventDefault(); suppress = false; } }, true);
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    cancelAnimationFrame(raf);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) {
      suppress = false;
      if (!o.dragStart || o.dragStart(e)) drag = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop, moved: false, lx: e.clientX, ly: e.clientY, lt: performance.now() };
    } else if (ptrs.size === 2) {
      drag = null; suppress = true;
      const { dx, dy, mx, my } = pt(), z = o.getZ(), r = el.getBoundingClientRect();
      pin = { dx0: dx, dy0: dy, x0: z.x, y0: z.y,
        ax: dx >= MIN && !(dy > 1.6 * dx), ay: dy >= MIN && !(dx > 1.6 * dy),
        ux: (el.scrollLeft + mx - r.left - o.fixedLeft) / z.x, uy: (el.scrollTop + my - r.top - o.fixedTop) / z.y };
    }
  }, true);
  el.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pin && ptrs.size >= 2) {
      const { dx, dy, mx, my } = pt();
      const nx = pin.ax ? clamp(pin.x0 * dx / pin.dx0, o.minX, o.maxX) : pin.x0;
      const ny = pin.ay ? clamp(pin.y0 * dy / pin.dy0, o.minY, o.maxY) : pin.y0;
      zoomAt(nx, ny, mx, my, pin.ux, pin.uy);
    } else if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 8) { drag.moved = true; suppress = true; }
      if (drag.moved) {
        el.scrollLeft = drag.sl - dx; el.scrollTop = drag.st - dy;
        const t = performance.now(), dt = Math.max(1, t - drag.lt);
        vx = (drag.lx - e.clientX) / dt * 16; vy = (drag.ly - e.clientY) / dt * 16;
        drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = t;
      }
    }
  }, true);
  const end = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (pin && ptrs.size < 2) { pin = null; if (o.onEnd) o.onEnd(); }
    if (drag && !ptrs.size) {
      const d = drag; drag = null;
      if (d.moved && performance.now() - d.lt < 90) {                 // inercia al soltar
        const step = () => {
          vx *= 0.94; vy *= 0.94;
          if (Math.abs(vx) < 0.3 && Math.abs(vy) < 0.3) return;
          el.scrollLeft += vx; el.scrollTop += vy; raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      }
    }
  };
  el.addEventListener('pointerup', end, true);
  el.addEventListener('pointercancel', end, true);
  el.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.altKey) return;
    e.preventDefault();
    const f = Math.exp(-e.deltaY * 0.0015), z = o.getZ(), r = el.getBoundingClientRect();
    const ux = (el.scrollLeft + e.clientX - r.left - o.fixedLeft) / z.x, uy = (el.scrollTop + e.clientY - r.top - o.fixedTop) / z.y;
    zoomAt(e.ctrlKey ? clamp(z.x * f, o.minX, o.maxX) : z.x, e.altKey ? clamp(z.y * f, o.minY, o.maxY) : z.y, e.clientX, e.clientY, ux, uy);
    if (o.onEnd) o.onEnd();
  }, { passive: false });
}

/* =============== playlist =============== */
let CELLW = clamp(S.ui.plx || 64, 24, 160), ROWH = clamp(S.ui.ply || 56, 28, 120);
const LABW = 72, RULH = 26;
function plTemplate() {
  const g = $('#pgrid'); if (!g) return;
  g.style.gridTemplateColumns = `${LABW}px repeat(${BARS},${CELLW}px)`;
  g.style.gridTemplateRows = `${RULH}px repeat(${S.playlist.length},${ROWH}px)`;
  layoutClips(); paintPlayhead(); ensureTracks();
}
/* Pistas sin límite práctico: la lista crece sola al desplazarte hacia abajo (como en FL Studio). */
const MAXTRACKS = 1000;
function trackCells(t) {
  const out = [h('div', { class: 'tlabel' }, 'Pista ' + (t + 1))];
  for (let b = 0; b < BARS; b++) out.push(h('div', { class: 'cell' + (b % 4 === 0 ? ' b4' : '') + (b % 2 ? ' alt' : ''), 'data-t': t, 'data-b': b }));
  return out;
}
function addTracks(n) {
  const g = $('#pgrid'); if (!g) return false;
  const add = Math.min(n, MAXTRACKS - S.playlist.length); if (add <= 0) return false;
  const ph = $('#playhead');
  for (let i = 0; i < add; i++) {
    S.playlist.push(Array(BARS).fill(0));
    for (const el of trackCells(S.playlist.length - 1)) g.insertBefore(el, ph);
  }
  g.style.gridTemplateRows = `${RULH}px repeat(${S.playlist.length},${ROWH}px)`;
  return true;
}
function ensureTracks() {                                           // siempre hay pistas de sobra bajo lo que se ve
  const r = $('#playlist'); if (!r || !$('#pgrid')) return;
  for (let guard = 0; guard < 60; guard++) {
    const need = Math.ceil((r.scrollTop + r.clientHeight - RULH) / ROWH) + 4;
    if (S.playlist.length >= need || !addTracks(Math.max(4, need - S.playlist.length))) break;
  }
}
let handOn = false;
function initHand() {
  const el = $('#playlist'), b = $('#btnHand'); let d = null;
  b.addEventListener('click', () => { handOn = !handOn; b.classList.toggle('on', handOn); el.style.cursor = handOn ? 'grab' : ''; flash(handOn ? 'Mano activada: arrastrá para moverte' : 'Mano desactivada'); });
  el.addEventListener('pointerdown', (e) => { if (!handOn || e.pointerType !== 'mouse') return; d = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop }; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; });
  el.addEventListener('pointermove', (e) => { if (d) { el.scrollLeft = d.sl - (e.clientX - d.x); el.scrollTop = d.st - (e.clientY - d.y); } });
  const up = () => { d = null; if (handOn) el.style.cursor = 'grab'; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
function buildPlaylist() {
  padPlaylist();
  const root = $('#playlist'); root.innerHTML = '';
  const grid = h('div', { class: 'pgrid', id: 'pgrid',
    style: `grid-template-columns:${LABW}px repeat(${BARS},${CELLW}px);grid-template-rows:${RULH}px repeat(${S.playlist.length},${ROWH}px)` });
  grid.append(h('div', { class: 'corner' }));
  for (let b = 0; b < BARS; b++) grid.append(h('div', { class: 'ruler' + (b % 4 === 0 ? ' b4' : '') }, String(b + 1)));
  for (let t = 0; t < S.playlist.length; t++) grid.append(...trackCells(t));
  grid.append(h('div', { class: 'playhead', id: 'playhead' }));
  grid.addEventListener('click', (e) => {
    if (handOn) return;
    const c = e.target.closest('.cell'); if (!c) return;
    const t = +c.dataset.t, b = +c.dataset.b, row = S.playlist[t];
    const ai = S.clips.findIndex(k => k.t === t && b >= k.b && b < k.b + Math.max(1, Math.ceil(clipBars(k) - 1e-6)));
    if (ai >= 0) { S.clips.splice(ai, 1); refreshClips(); save(); return; }
    let hit = -1;                                                   // ¿un clip cubre este compás?
    for (let b0 = b; b0 >= 0; b0--) {
      const pid = row[b0];
      if (pid && S.patterns[pid] && b0 + patBars(S.patterns[pid]) > b) { hit = b0; break; }
    }
    if (hit >= 0) row[hit] = 0; else row[b] = S.cur;
    refreshClips(); save();
  });
  root.append(grid);
  refreshClips();
  ensureTracks();
}
// Resumen de un pattern para dibujar su vista previa: todas las notas de todos los canales
function patSummary(pid) {
  const pat = S.patterns[pid]; if (!pat) return null;
  const notes = []; let lo = 127, hi = 0;
  for (const a of Object.values(pat.notes)) for (const n of a) { notes.push(n); lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); }
  return { bars: patBars(pat), notes, lo, hi };
}
// Cada pattern colocado ocupa tantos compases como contiene (sin límite) y muestra sus notas
function refreshClips() {
  const g = $('#pgrid'); if (!g) return;
  $$('.clip', g).forEach(e => e.remove());
  for (let t = 0; t < S.playlist.length; t++) for (let b = 0; b < BARS; b++) {
    const pid = S.playlist[t][b], sm = pid && patSummary(pid);
    if (!sm) continue;
    const total = sm.bars * STEPS, range = Math.max(sm.hi - sm.lo, 11) + 1;
    const prev = h('div', { class: 'cp' });
    for (const n of sm.notes) prev.append(h('i', {
      style: `left:${n.s / total * 100}%;width:${n.l / total * 100}%;top:${(sm.hi - n.p) / range * 100}%;height:${100 / range}%` }));
    g.append(h('div', { class: 'clip', 'data-t': t, 'data-b': b, 'data-bars': sm.bars, style: `--h:${(pid * 67) % 360}` },
      h('span', { class: 'cn' }, S.patterns[pid].name), prev));
  }
  for (const c of S.clips) {
    if (c.aid != null) {
      const a = S.autos.find(x => x.id === c.aid); if (!a) continue;
      const cv = h('canvas', { class: 'cw', width: 240, height: 40 }), x = cv.getContext('2d');
      x.strokeStyle = '#e8f1ff'; x.lineWidth = 2; x.beginPath(); a.pts.forEach(([px, py], i) => { const X = px * 240, Y = 38 - py * 36; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.stroke();
      g.append(h('div', { class: 'clip aclip autoclip', 'data-t': c.t, 'data-b': c.b, 'data-bars': a.len }, h('span', { class: 'cn' }, '∿ ' + a.label), cv));
      continue;
    }
    const sm = S.samples.find(s => s.id === c.sid); if (!sm) continue;
    const cv = h('canvas', { class: 'cw', width: 240, height: 40 });
    const e = SMP.get(c.sid);
    if (e) { const d = edOf(sm), a0 = Math.floor(d.start * 240), pk = e.peaks.slice(a0, Math.max(a0 + 1, Math.ceil(d.end * 240))), x = cv.getContext('2d'); x.fillStyle = '#eafff3'; pk.forEach((v, i) => { const hh = Math.max(1, v * 38); x.fillRect(i * 240 / pk.length, 20 - hh / 2, 240 / pk.length - 0.5, hh); }); }
    g.append(h('div', { class: 'clip aclip', 'data-t': c.t, 'data-b': c.b, 'data-bars': clipBars(c), style: '--h:150' }, h('span', { class: 'cn' }, '♪ ' + sm.name), cv));
  }
  layoutClips();
}
function layoutClips() {
  $$('.clip').forEach(el => {
    const t = +el.dataset.t, b = +el.dataset.b, n = +el.dataset.bars;
    el.style.left = (LABW + b * CELLW + 1) + 'px'; el.style.top = (RULH + t * ROWH + 1) + 'px';
    el.style.width = (Math.min(n, BARS - b) * CELLW - 2) + 'px'; el.style.height = (ROWH - 2) + 'px';
  });
}
const uiPos = { step: -1, bar: 0 };
function paintPlayhead() {
  const ph = $('#playhead'); if (!ph) return;
  const x = LABW + (uiPos.bar + Math.max(0, uiPos.step) / STEPS) * CELLW;
  ph.style.left = x + 'px';
  if (S.mode === 'song' && playing && OPT.follow) {
    const r = $('#playlist');
    if (x > r.scrollLeft + r.clientWidth - 50 || x < r.scrollLeft + LABW) r.scrollLeft = Math.max(0, x - LABW - 20);
  }
  $$('.stp.cur').forEach(e => e.classList.remove('cur'));
  if (uiPos.step >= 0 && S.mode === 'pat' && uiPos.bar === rackBar) $$('.stp[data-s="' + uiPos.step + '"]').forEach(e => e.classList.add('cur'));
}

const ICON_OPTS = '<svg viewBox="0 0 24 24"><path d="M3 6h9M18 6h3M3 12h3M12 12h9M3 18h12M20 18h1" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="15" cy="6" r="2.4"/><circle cx="9" cy="12" r="2.4"/><circle cx="17.5" cy="18" r="2.4"/></svg>';
function optsButton(isShown, toggle, label) {
  const b = h('button', { class: 'ibtn optbtn', 'aria-label': label, title: label, html: ICON_OPTS });
  const paint = () => b.classList.toggle('on', isShown());
  b.onclick = () => { toggle(); paint(); save(); };
  paint();
  return b;
}

/* =============== hojas y diálogos =============== */
const stack = [];
function sheet(title, content, opts = {}) {
  const bg = h('div', { class: 'sbg' });
  const api = { close() { const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1); bg.remove(); opts.onClose && opts.onClose(); } };
  const sh = h('div', { class: 'sheet' + (opts.full ? ' full' : '') },
    h('div', { class: 'shead' }, h('b', {}, title), opts.actions || [], h('button', { class: 'ibtn', onclick: api.close, 'aria-label': 'Cerrar' }, '✕')),
    h('div', { class: 'sbody', style: opts.bodyStyle || '' }, content));
  bg.append(sh);
  bg.addEventListener('click', (e) => { if (e.target === bg) api.close(); });
  $('#overlay').append(bg);
  api.el = sh; stack.push(api);
  return api;
}
function dialog({ title, text, value = '', input = false, ok = 'Aceptar', cancel = 'Cancelar', extra = '' }) {
  return new Promise((res) => {
    const inp = input ? h('input', { class: 'dinp', type: 'text', value }) : null;
    const done = (v) => { bg.remove(); res(v); };
    const bg = h('div', { class: 'dlg' }, h('div', { class: 'dbox' },
      h('b', {}, title), text ? h('p', {}, text) : null, inp,
      h('div', { class: 'dact' },
        cancel ? h('button', { onclick: () => done(null) }, cancel) : null,
        extra ? h('button', { onclick: () => done('extra') }, extra) : null,
        h('button', { class: 'ok', onclick: () => done(input ? inp.value : true) }, ok))));
    $('#overlay').append(bg);
    if (inp) setTimeout(() => { inp.focus(); inp.select(); }, 50);
  });
}

/* =============== knobs y controles =============== */
/* ---- automatización: cada parámetro se registra con un id estable; mantener presionado crea su automatización ---- */
let kctx = null;
const KREG = new Map(), warmed = new Set();
function withK(base, name, fn) { const prev = kctx; kctx = { base, name, seen: {} }; try { return fn(); } finally { kctx = prev; } }
function holdAuto(el, getInfo) {
  let tm = 0, x0 = 0, y0 = 0; const cancel = () => clearTimeout(tm);
  el.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; clearTimeout(tm); tm = setTimeout(() => { if (navigator.vibrate) navigator.vibrate(25); createAuto(getInfo()); }, 650); });
  el.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - x0) > 6 || Math.abs(e.clientY - y0) > 6) cancel(); });
  el.addEventListener('pointerup', cancel); el.addEventListener('pointercancel', cancel);
}
const MAX_AUTOS = 2;                                     // automatizaciones por parámetro
function createAuto(info) {
  const same = S.autos.filter(x => x.pid === info.pid), n = same.length;
  let msg;
  if (n >= MAX_AUTOS) msg = 'Ya tiene ' + MAX_AUTOS + ' automatizaciones: ' + info.label;
  else {
    const u = info.u(), label = n ? info.label + ' (' + (n + 1) + ')' : info.label;
    S.autos.push({ id: S.nextAuto++, pid: info.pid, label, len: 4, pts: [[0, u], [1, u]] }); save(); renderAutos();
    msg = (n ? 'Segunda automatización creada: ' : 'Automatización creada: ') + label;
  }
  flash(msg + ' (panel ♪ › Automatizaciones)');
  const b = $('#btnSamples'); if (b) { b.classList.add('pulse'); setTimeout(() => b.classList.remove('pulse'), 5000); }
}
const interp = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return x1 === x0 ? y1 : y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return pts[pts.length - 1][1]; };
function warmParam(pid) {                                // arma (sin mostrar) la interfaz que contiene el parámetro, para poder automatizarlo
  if (warmed.has(pid)) return; warmed.add(pid);
  try {
    const m = pid.match(/^ch(\d+):/), f = pid.match(/^fx:(\d+):(\d+):/);
    if (m) { const ch = S.channels.find(c => c.id === +m[1]); if (ch) withK('ch' + ch.id, ch.name, () => buildPlug(ch)); }
    else if (f) fxKnobs(+f[1], +f[2]);
  } catch (e) { /* si no se puede, ese parámetro simplemente no se automatiza */ }
}
function runAutos() {
  if (!playing || S.mode !== 'song' || !S.clips.length) return;
  const q0 = sched.queue[0], fr = q0 && ctx ? clamp((ctx.currentTime - q0.t) / stepDur(), 0, 1) : 0;
  const pos = uiPos.bar + (Math.max(0, uiPos.step) + fr) / STEPS;
  for (const c of S.clips) {
    if (c.aid == null) continue;
    const a = S.autos.find(x => x.id === c.aid); if (!a || pos < c.b || pos >= c.b + a.len) continue;
    const r = KREG.get(a.pid); if (!r) { warmParam(a.pid); continue; }
    const u = interp(a.pts, (pos - c.b) / a.len);
    if (r.lastU !== u) { r.lastU = u; r.setU(u); }
  }
}
function knob(label, o) {
  const { min, max, value, onChange, fmt, step = 0, curve = 1, def } = o;
  let v = value;
  const el = h('div', { class: 'knob' }, h('div', { class: 'kn' }, h('i')), h('span', { class: 'kv' }), h('label', {}, label));
  const kn = $('.kn', el), ind = $('i', el), kv = $('.kv', el);
  const toU = (x) => Math.pow(clamp((x - min) / (max - min), 0, 1), 1 / curve);
  const fromU = (u) => min + (max - min) * Math.pow(clamp(u, 0, 1), curve);
  const paint = () => {
    ind.style.transform = `rotate(${-135 + 270 * toU(v)}deg)`;
    kv.textContent = fmt ? fmt(v) : v.toFixed(2);
  };
  const set = (x, fire) => {
    if (step) x = Math.round(x / step) * step;
    v = clamp(x, min, max); paint();
    if (fire) onChange(v);
  };
  let sy = 0, su = 0, lastTap = 0;
  kn.addEventListener('pointerdown', (e) => {
    kn.setPointerCapture(e.pointerId); sy = e.clientY; su = toU(v);
    const now = Date.now();
    if (now - lastTap < 300 && def !== undefined) set(def, true);
    lastTap = now;
  });
  kn.addEventListener('pointermove', (e) => {
    if (!kn.hasPointerCapture(e.pointerId)) return;
    set(fromU(su + (sy - e.clientY) / 160), true);
  });
  paint();
  if (kctx) {
    let pid = kctx.base + ':' + label; const n = kctx.seen[pid] = (kctx.seen[pid] || 0) + 1; if (n > 1) pid += '#' + n;
    const info = { pid, label: kctx.name + ' · ' + label, fmt: fmt || ((x) => x.toFixed(2)), min, max, curve, u: () => toU(v), setU: (u) => set(fromU(u), true), val: (u) => fromU(u) };
    KREG.set(pid, info); holdAuto(kn, () => info); el.autoInfo = info;
  }
  el.setValue = (x, fire) => set(x, fire); el.getValue = () => v;
  return el;
}
function seg(labels, idx, onPick, cls = '') {
  const g = h('div', { class: 'sg ' + cls });
  labels.forEach((l, i) => g.append(h('button', {
    class: i === idx ? 'on' : '', onclick: () => { $$('button', g).forEach((b, j) => b.classList.toggle('on', j === i)); onPick(i); }
  }, l)));
  return g;
}
const fmtS = (v) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s');
const fmtMs = (v) => Math.round(v) + ' ms';
const fmtSf = (v) => (v < 1 ? 'SF2' : '+' + Math.round(v) + ' ms');   // 0 = valor del soundfont
const pct = (v) => Math.round(v * 100) + '%';
const panF = (v) => (Math.abs(v) < 0.02 ? 'C' : (v < 0 ? 'L' : 'R') + Math.round(Math.abs(v) * 100));
function insertSelect(ch, route = routeChannel) {             // sirve para canales y para samples (audio clips)
  const sel = h('select', { class: 'insel', 'aria-label': 'Insert del mixer', onchange: (e) => { ch.insert = +e.target.value; route(ch); save(); if (curPanel === 'mixer') buildMixer(); } },
    h('option', { value: 0 }, 'Master (sin insert)'),
    S.mixer.ins.map((x, i) => h('option', { value: i + 1 }, x.name)));
  sel.value = String(ch.insert || 0);
  return h('div', { class: 'insrow' }, h('label', {}, 'Insert'), sel);
}
function commonKnobs(ch) {
  const p = ch.params, ap = () => { applyChannel(ch); save(); };
  return h('div', {}, commonKnobs0(ch, p, ap), insertSelect(ch));
}
function commonKnobs0(ch, p, ap) {
  return h('div', { class: 'krow' },
    knob('Vol', { min: 0, max: 1, value: p.vol, def: 0.8, fmt: pct, onChange: v => { p.vol = v; ap(); } }),
    knob('Pan', { min: -1, max: 1, value: p.pan, def: 0, fmt: panF, onChange: v => { p.pan = v; ap(); } }),
    knob('Reverb', { min: 0, max: 1, value: p.rev || 0, def: 0, fmt: pct, onChange: v => { p.rev = v; ap(); } }),
    knob('Chorus', { min: 0, max: 1, value: p.chor || 0, def: 0, fmt: pct, onChange: v => { p.chor = v; ap(); } }),
    knob('Nota pasos', { min: 24, max: 96, step: 1, value: ch.defPitch, def: 60, fmt: noteName, onChange: v => { ch.defPitch = v; save(); } }));
}
function keyboard(ch) {
  let oct = 5;
  const wrap = h('div', {});
  const kb = h('div', { class: 'kb' });
  const lab = h('span', {});
  function build() {
    kb.innerHTML = '';
    const base = oct * 12, W = 100 / 15;
    let wi = -1;
    for (let i = 0; i <= 24; i++) {
      const n = base + i, pc = i % 12, black = [1, 3, 6, 8, 10].includes(pc);
      let el;
      if (!black) { wi++; el = h('div', { class: 'w', style: `left:${wi * W}%;width:${W}%` }); }
      else el = h('div', { class: 'k', style: `left:${(wi + 1) * W - W * 0.3}%;width:${W * 0.6}%` });
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('d'); preview(ch, n); });
      const up = () => el.classList.remove('d');
      el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
      kb.append(el);
    }
    lab.textContent = noteName(base) + ' – ' + noteName(base + 24);
  }
  build();
  wrap.append(
    h('div', { class: 'kbc' },
      h('button', { onclick: () => { oct = Math.max(1, oct - 1); build(); } }, 'Oct −'),
      lab,
      h('button', { onclick: () => { oct = Math.min(8, oct + 1); build(); } }, 'Oct +')),
    kb);
  return wrap;
}

/* =============== plugin: 3x Osc =============== */
function build3x(ch) {
  const p = ch.params, ap = () => { applyChannel(ch); save(); };
  const root = h('div', { class: 'plug' });
  const WI = {
    sine: '<path d="M2 12c3-10 7-10 10 0s7 10 10 0"/>', square: '<path d="M3 18V6h7v12h7V6h4"/>',
    triangle: '<path d="M2 18L8 6l8 12 6-12"/>', rsaw: '<path d="M2 18C6 18 9 6 12 6v12c3 0 6-12 10-12"/>', noise: '<path d="M2 12l2-6 2 12 2-9 2 8 2-12 2 14 2-10 2 7 2-5"/>', sawtooth: '<path d="M2 18L12 6v12L22 6"/>' };
  const wsvg = (w) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + WI[w] + '</svg>';
  const slider = (label, o, key, min, max, fmtF) => {
    const inp = h('input', { type: 'range', class: 'vsl', min, max, step: key === 'ph' ? 0.01 : 1, value: o[key] || 0, 'aria-label': label });
    inp.addEventListener('input', () => { o[key] = +inp.value; save(); });
    inp.addEventListener('dblclick', () => { inp.value = 0; o[key] = 0; save(); });
    return h('div', { class: 'vslw' }, inp, h('label', {}, label));
  };
  const panel = h('div', { class: 'o3skin' });
  p.osc.forEach((o, i) => {
    const waves = h('div', { class: 'o3w' });
    WAVES.forEach((w) => {
      const b = h('button', { class: 'o3wb' + (o.wave === w ? ' on' : ''), 'aria-label': w });
      b.innerHTML = wsvg(w);
      b.onclick = () => { o.wave = w; save(); $$('.o3wb', waves).forEach(x => x.classList.toggle('on', x === b)); };
      waves.append(b);
    });
    const big = (lab, opt) => { const k = knob(lab, opt); k.classList.add('big'); return k; };
    const row = h('div', { class: 'o3row' },
      h('div', { class: 'o3tab' }, String(i + 1)),
      waves,
      h('div', { class: 'o3sl' }, slider('PHASE', o, 'ph', 0, 1), slider('DETUN', o, 'det', -100, 100)),
      h('div', { class: 'o3kn' },
        big('COARSE', { min: -24, max: 24, value: o.coarse, step: 1, def: 0, fmt: v => (v > 0 ? '+' : '') + v, onChange: v => { o.coarse = v; save(); } }),
        knob('FINE', { min: -100, max: 100, value: o.fine, step: 1, def: 0, fmt: v => String(v), onChange: v => { o.fine = v; save(); } }),
        knob('PAN', { min: -1, max: 1, value: o.pan, def: 0, fmt: panF, onChange: v => { o.pan = v; save(); } }),
        big('LEVEL', { min: 0, max: 1, value: o.vol, def: 0.6, fmt: pct, onChange: v => { o.vol = v; save(); } })));
    if (i > 0) waves.append(h('div', { class: 'o3fm' }, seg(['MIX', 'FM'], o.mode === 'fm' ? 1 : 0, (k) => { o.mode = k ? 'fm' : 'mix'; save(); })));
    panel.append(row);
  });
  panel.append(h('div', { class: 'o3foot' },
    h('div', { class: 'o3rand' }, knob('PHASE RAND', { min: 0, max: 1, value: p.prand || 0, def: 0, fmt: pct, onChange: v => { p.prand = v; save(); } })),
    h('div', { class: 'o3logo' }, '3x Osc', h('small', {}, 'Flora'))));
  root.append(panel);
  root.append(h('div', { class: 'box' }, h('h4', {}, 'ENVOLVENTE'),
    h('div', { class: 'krow' },
      knob('Attack', { min: 0, max: 1000, step: 1, curve: 2, value: p.a, def: 5, fmt: fmtMs2, onChange: v => { p.a = v; save(); } }),
      knob('Decay', { min: 0, max: 1000, step: 1, curve: 2, value: p.d, def: 250, fmt: fmtMs2, onChange: v => { p.d = v; save(); } }),
      knob('Sustain', { min: 0, max: 1000, step: 1, value: p.s, def: 600, fmt: v => String(Math.round(v)), onChange: v => { p.s = v; save(); } }),
      knob('Release', { min: 0, max: 1000, step: 1, curve: 2, value: p.r, def: 250, fmt: fmtMs2, onChange: v => { p.r = v; save(); } }))));
  root.append(h('div', { class: 'box' }, h('h4', {}, 'CANAL'), commonKnobs(ch)));
  root.append(keyboard(ch));
  return root;
}

/* =============== plugin: SF2 Player =============== */
function buildSf2(ch) {
  const p = ch.params, ap = () => { applyChannel(ch); save(); };
  const root = h('div', { class: 'plug' });
  const fileIn = h('input', { type: 'file', accept: '*/*', style: 'display:none' });
  const name = h('div', { class: 'sfname' }, SF.get(ch.id) ? p.sfName : 'Cargando SoundFont…');
  const status = h('div', { class: 'sfst' });
  const list = h('div', { class: 'plst' });
  const filter = h('input', { class: 'search', type: 'text', placeholder: 'Buscar patch…', style: 'margin:8px 0 0' });

  function renderList() {
    list.innerHTML = '';
    const sf = SF.get(ch.id);
    if (!sf) { list.append(h('div', { class: 'pr' }, 'Cargá un archivo .sf2 para ver sus patches.')); return; }
    const q = filter.value.trim().toLowerCase();
    for (const i of sf.order) {
      const pr = sf.presets[i];
      if (q && !(pr.name.toLowerCase().includes(q) || String(pr.bank).includes(q))) continue;
      const row = h('div', { class: 'pr' + (i === p.preset ? ' on' : ''), 'data-i': i,
        onclick: () => { choose(i); preview(ch, 60); } },
        h('em', {}, String(pr.bank).padStart(3, '0') + ':' + String(pr.num).padStart(3, '0')), pr.name);
      list.append(row);
    }
  }
  function choose(i) {
    const sf = SF.get(ch.id); if (!sf) return;
    p.preset = i; p.presetName = sf.presets[i].name;
    sf.zones = sf.resolve(i); paintPatch();
    $$('.pr', list).forEach(r => r.classList.toggle('on', +r.dataset.i === i));
    status.textContent = sf.presets[i].name + ' — ' + sf.zones.length + ' zonas';
    save();
  }
  async function load(file) {
    status.textContent = 'Leyendo ' + file.name + '…';
    try {
      const buf = await file.arrayBuffer();
      const sf = window.SF2.parse(buf);
      initAudio();
      SF.set(ch.id, sf);
      p.sfName = file.name; p.sfDefault = false; name.textContent = file.name; cacheSf(ch, file.name, buf);
      const first = p.preset >= 0 && p.preset < sf.presets.length ? p.preset : (sf.order[0] || 0);
      renderList(); choose(first);
      const row = $('.pr.on', list); if (row) row.scrollIntoView({ block: 'center' });
    } catch (e) { status.textContent = 'Error: ' + e.message; }
  }
  fileIn.addEventListener('change', () => { if (fileIn.files[0]) load(fileIn.files[0]); fileIn.value = ''; });
  filter.addEventListener('input', renderList);

  const mkDisp = (cls) => h('div', { class: 'sfdisp ' + cls });
  const dPatch = mkDisp('num'), dBank = mkDisp('num'), dName = mkDisp('nm');
  const paintPatch = () => {
    const sf = SF.get(ch.id), pr = sf && sf.presets[p.preset];
    dPatch.textContent = pr ? pr.num : '–'; dBank.textContent = pr ? pr.bank : '–'; dName.textContent = pr ? pr.name : (p.presetName || '—');
  };
  const fld = (lab, d) => h('div', { class: 'sffld' }, h('span', {}, lab), d);
  const sfPanel = (title, ...kids) => h('div', { class: 'sfp' }, h('div', { class: 'sfpt' }, title), ...kids);
  const led = (label, on, fn) => { const b = h('button', { class: 'sfled' + (on ? ' on' : ''), onclick: () => { b.classList.toggle('on'); fn && fn(b.classList.contains('on')); } }, h('i'), label); return b; };
  const bigK = (lab, o) => { const k = knob(lab, o); k.classList.add('sfk'); return k; };
  const fader = (lab, o) => {
    const fill = h('div', { class: 'sfffill' }), hd = h('div', { class: 'sffhd' }), tr = h('div', { class: 'sfftr' }, h('div', { class: 'sffticks' }), fill, hd);
    const val = h('div', { class: 'sffval' });
    let v = o.value;
    const toU = (x) => Math.pow(clamp(x / 1000, 0, 1), 1 / o.curve), fromU = (u) => 1000 * Math.pow(clamp(u, 0, 1), o.curve);
    const paint = () => { const u = toU(v); fill.style.height = (u * 100) + '%'; hd.style.bottom = 'calc(' + (u * 100) + '% - 7px)'; val.textContent = o.fmt(v); };
    const move = (e) => { const r = tr.getBoundingClientRect(); v = Math.round(fromU(1 - (e.clientY - r.top) / r.height)); paint(); o.onChange(v); };
    tr.addEventListener('pointerdown', (e) => { tr.setPointerCapture(e.pointerId); move(e); });
    tr.addEventListener('pointermove', (e) => { if (tr.hasPointerCapture(e.pointerId)) move(e); });
    tr.addEventListener('dblclick', () => { v = o.def; paint(); o.onChange(v); });
    paint();
    return h('div', { class: 'sfxf' }, val, tr, h('label', {}, lab));
  };
  const faders = h('div', { class: 'sffaders' });
  const paintEnv = () => {
    faders.innerHTML = '';
    const man = p.envMan, k = man ? ['ma', 'md', 'ms', 'mr'] : ['a', 'd', 's', 'r'], dflt = man ? [5, 250, 800, 250] : [0, 0, 0, 0];
    const ms = (v) => man ? fmtMs2(v) : fmtSf(v);
    [['A', 0, 2, ms], ['D', 1, 2, ms], ['S', 2, 1, man ? (v) => Math.round(v / 10) + '%' : (v) => v < 1 ? 'SF2' : '-' + (v / 10).toFixed(1) + ' dB'], ['R', 3, 2, ms]].forEach(([lab, j, curve, fmt]) =>
      faders.append(fader(lab, { value: p[k[j]], def: dflt[j], curve, fmt, onChange: v => { p[k[j]] = v; save(); } })));
  };
  root.append(h('div', { class: 'sfskin' },
    h('div', { class: 'sfhead' },
      h('button', { class: 'sfico', 'aria-label': 'Cargar .sf2', onclick: () => fileIn.click() }, '📂'), name,
      h('button', { class: 'sfico', title: 'Volver al SoundFont GM por defecto', onclick: () => { SF.delete(ch.id); p.sfDefault = true; p.preset = -1; status.textContent = 'Cargando…'; startDefault(); } }, 'GM'), fileIn),
    h('div', { class: 'sfrow' }, fld('PATCH', dPatch), fld('BANK', dBank), fld('NAME', dName)),
    h('div', { class: 'sfgrid2' },
      sfPanel('REVERB', h('div', { class: 'sfrv' }, led('BUILT-IN', true), bigK('LEVEL', { min: 0, max: 1, value: p.rev || 0, def: 0.12, fmt: pct, onChange: v => { p.rev = v; ap(); } }))),
      sfPanel('CHORUS', h('div', { class: 'sfrv' }, led('BUILT-IN', true), bigK('LEVEL', { min: 0, max: 1, value: p.chor || 0, def: 0, fmt: pct, onChange: v => { p.chor = v; ap(); } })))),
    h('div', { class: 'sfgrid2' },
      sfPanel('ENVELOPE', faders, h('div', { class: 'envtog' }, seg(['SoundFont', 'Manual'], p.envMan ? 1 : 0, (i) => { p.envMan = i === 1; paintEnv(); save(); }))),
      sfPanel('MISC', h('div', { class: 'sfmisc' },
        bigK('CUT', { min: 0, max: 1, value: p.cut, def: 1, fmt: v => { const f = Math.round(20 * Math.pow(1000, v)); return f >= 1000 ? (f / 1000).toFixed(1) + 'k' : f + ''; }, onChange: v => { p.cut = v; ap(); } }),
        bigK('RES', { min: 0, max: 1, value: p.res, def: 0, fmt: pct, onChange: v => { p.res = v; ap(); } }),
        bigK('PITCH', { min: -12, max: 12, step: 1, value: p.pitch, def: 0, fmt: v => (v > 0 ? '+' : '') + v, onChange: v => { p.pitch = v; save(); } })),
        h('div', { class: 'sflogo' }, 'SOUNDFONT ', h('b', {}, 'PLAYER')))),
    h('div', { class: 'sfpl' }, status, filter, list)));
  paintEnv();
  root.append(h('div', { class: 'box' }, h('h4', {}, 'CANAL'), h('div', { class: 'krow' },
    knob('Vol', { min: 0, max: 1, value: p.vol, def: 0.8, fmt: pct, onChange: v => { p.vol = v; ap(); } }),
    knob('Pan', { min: -1, max: 1, value: p.pan, def: 0, fmt: panF, onChange: v => { p.pan = v; ap(); } }),
    knob('Nota pasos', { min: 24, max: 96, step: 1, value: ch.defPitch, def: 60, fmt: noteName, onChange: v => { ch.defPitch = v; save(); } })), insertSelect(ch)));
  root.append(keyboard(ch));
  function showLoaded() {
    const sf = SF.get(ch.id); if (!sf) return;
    name.textContent = p.sfName;
    renderList(); paintPatch();
    status.textContent = (p.presetName || '') + (sf.zones ? ' — ' + sf.zones.length + ' zonas' : '');
    const row = $('.pr.on', list); if (row) row.scrollIntoView({ block: 'center' });
  }
  function startDefault() {
    name.textContent = 'Cargando SoundFont…';
    useDefaultSf(ch).then(showLoaded).catch(e => { name.textContent = 'Sin SoundFont'; status.textContent = 'Error: ' + e.message; });
  }
  renderList();
  if (SF.get(ch.id)) showLoaded();
  else if (p.sfDefault === false) { name.textContent = p.sfName || 'Sin SoundFont'; status.textContent = '⚠ No se encontró «' + (p.sfName || '') + '». Ponelo en tu carpeta de trabajo o tocá 📂 para elegirlo.'; }
  else startDefault();
  return root;
}
function openPlugin(ch) {
  const root = withK('ch' + ch.id, ch.name, () => buildPlug(ch));
  withK('lfo' + ch.id, ch.name + ' · LFO', () => root.append(lfoBox(ch)));
  $$('.box', root).forEach(b => { if ($('.krow', b)) b.classList.add('opt'); });
  const apply = () => root.classList.toggle('nopts', S.ui.plug === false);
  apply();
  const btn = optsButton(() => S.ui.plug !== false, () => { S.ui.plug = S.ui.plug === false; apply(); }, 'Mostrar u ocultar controles');
  sheet(ch.name, root,
    { onClose: renderRack, actions: [btn] });
}

/* =====================================================================
   Flora Violin: violín monofónico por modelado físico (guía de ondas con
   fricción de arco). El DSP corre en un AudioWorklet; la ventana muestra
   la foto del violín y un punto donde cae cada nota.
   ===================================================================== */
const FLORA_DSP = `
class FloraVoiceDsp {
  constructor(sr) {
    this.sr = sr;
    this.N = 4096;
    this.nb = new Float32Array(this.N);   // línea hacia la cejuela
    this.bb = new Float32Array(this.N);   // línea hacia el puente
    this.w = 0;
    // parámetros (se sobreescriben desde param())
    this.bow = 0.5; this.speed = 0.6; this.pos = 0.13; this.bright = 0.6; this.noise = 0.1;
    this.attack = 60; this.release = 150; this.vibDepth = 25; this.vibRate = 5.5; this.vibDelay = 350;
    this.mute = 0; this.room = 0.2; this.pizz = 0; this.width = 0.5; this.human = 0.5; this.glide = 80; this.body = 0.5; this.vol = 0.7; this.tune = 0;
    this.portaMode = 0; this.portaCurve = 0; this.portaDip = 0.5; this.scoop = 0; this.offT = 1e9; this.poly = 0; this.pitch = 0; this.bend = 0; this.bendRange = 2;      // transposición (st), rueda de bend (-1..1) y su rango (st, sin límite fijo)
    this.gate = false; this.cur = -1; this.vel = 0.8;
    this.f = 440; this.sn = 69; this.s0 = 69; this.sd = 0; this.sp = 1; this.sinc = 0; this.sa = 0; this.ov = 0; this.ovp = 0; this.env = 0; this.t = 0; this.ph = 0; this.lp = 0; this.idle = true;
    this.rand = 12345;
    // resonancias del cuerpo (filtros pasa-banda)
    this.dr = 0; this.dr2 = 0; this.dl = 0; this.drift = 0; this.vj = 0; this.hp = 0; this.hx = 0; this.nzl = 0; this.pl = 0; this.mu = 0; this.chiff = 0;
    this.rv = [[1116, 0.84], [1356, 0.83], [1422, 0.82], [1617, 0.81]].map(([d, g]) => ({ b: new Float32Array(Math.round(d * sr / 44100)), i: 0, g, z: 0 }));
    this.ap = [[225, 0.5], [556, 0.5]].map(([d, g]) => ({ b: new Float32Array(Math.round(d * sr / 44100)), i: 0, g }));
    this.wd = new Float32Array(Math.round(0.011 * sr)); this.wi = 0;
    this.res = [[275, 7, 0.8], [405, 6, 0.4], [460, 6, 0.5], [560, 5, 0.45], [700, 5, 0.6], [1100, 4, 0.6], [1800, 3, 0.7], [2600, 2.5, 0.9], [3200, 3, 0.7]].map(([fc, q, g]) => {
      const w0 = 2 * Math.PI * fc / sr, al = Math.sin(w0) / (2 * q), a0 = 1 + al;
      return { b0: al / a0, b2: -al / a0, a1: -2 * Math.cos(w0) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0, g };
    });
  }
  param(id, v) { this[id] = v; }
  hz(note) { return 440 * Math.pow(2, (note - 69) / 12); }
  noteOn(note, vel) {
    this.vel = vel; this.cur = note; this.gate0 = this.gate; this.gate = true;
    const linked = this.portaMode > 0.5 ? this.env > 0.05 : (this.gate0 || this.offT < 0.04 * this.sr) && this.env > 0.05;
    this.gate0 = false;
    if (this.pizz < 0.5 && !this.poly && linked && !this.idle) { this.setTarget(note); return; }       // legato: se mantiene el arco y la cuerda, el dedo desliza hasta la nueva nota
    this.setTarget(note, true); this.t = 0; this.ph = 0;
    if (this.scoop > 0.01 && this.pizz < 0.5) { this.sn = note - 0.45 * this.scoop; this.setTarget(note, false, 35); }      // entrada apenas por debajo (muy sutil) en notas separadas
    if (this.idle) { this.nb.fill(0); this.bb.fill(0); this.lp = 0; }
    this.idle = false;
    this.chiff = 1;
    if (this.pizz > 0.5) {                          // pizzicato: cuerda pulsada, sin arco
      const Ltot = Math.max(8, this.sr / this.hz(note)), k = Math.min(this.N - 1, Math.floor(Ltot));
      let lp = 0; for (let i = 0; i < k; i++) { this.rand = (this.rand * 1664525 + 1013904223) | 0; const r = (this.rand >>> 8) / 8388608 - 1; lp += 0.5 * (r - lp);
        const sh = Math.sin(Math.PI * i / k); const v = lp * sh * (1.2 + 1.5 * vel); this.nb[(this.w - 1 - i + this.N * 2) % this.N] += v; this.bb[(this.w - 1 - i + this.N * 2) % this.N] += v; }
      this.env = 0; this.gate = false;
    }
  }
  noteOff(note) { if (note === this.cur) { this.gate = false; this.offT = 0; } }
  slideTo(note) { this.cur = note; this.setTarget(note); }
  setTarget(note, instant, fixedMs) {                         // portamento: el dedo recorre la cuerda (lineal en semitonos, con arranque y frenado suaves)
    if (instant) { this.sn = note; this.sp = 1; this.sa = 0; this.ov = 0; return; }
    const d = note - this.sn; if (Math.abs(d) < 0.001) return;
    const T = fixedMs || (this.glide < 1 ? 12 : this.glide * (0.6 + 0.4 * Math.min(1, Math.abs(d) / 12)));      // los saltos grandes tardan un poco más
    this.s0 = this.sn; this.sd = d; this.sp = 0; this.sinc = 1 / Math.max(1, T * 0.001 * this.sr);
    this.ovs = Math.sign(d) * 14 * Math.min(1, Math.abs(d) / 3);              // pasada de afinación (cents) al llegar
  }
  rd(buf, d) {                                       // lectura con retardo fraccionario
    const p = this.w - d, i = Math.floor(p), fr = p - i, N = this.N;
    return buf[(i + N * 4) % N] * (1 - fr) + buf[(i + 1 + N * 4) % N] * fr;
  }
  process(L, R, s, e) {
    if (this.idle) return;
    const sr = this.sr, N = this.N;
    const kA = 1 - Math.exp(-1 / Math.max(1, this.attack * 0.001 * sr * 0.35));
    const kR = 1 - Math.exp(-1 / Math.max(1, this.release * 0.001 * sr * 0.35));
    const ovDec = Math.exp(-1 / (0.09 * sr)), ovW = 2 * Math.PI * 6.5 / sr;
    const br = this.bright * (0.6 + 0.4 * this.vel) * (1 - 0.6 * this.mute);
    const c = 0.25 + 0.7 * br, comp = (1 - c) / c;       // filtro de pérdidas y su retardo de fase
    const slope = 5 - 4 * this.bow, hu = this.human, sw = this.width;
    const kd = 1 - Math.exp(-1 / (0.7 * sr)), kn = 1 - Math.exp(-6.28 * 1800 / sr), kh = 1 - Math.exp(-6.28 * 150 / sr);
    const cd = Math.exp(-1 / (0.04 * sr)), pz = this.pizz > 0.5;
    const bowV = 0.2 * (0.15 + 0.85 * this.speed) * (0.45 + 0.55 * this.vel);      // velocidad baja: mantiene el movimiento de Helmholtz (sin saltos a armónicos)
    const wob = this.vibDelay * 0.001 * sr, ramp = 0.3 * sr;
    let peak = 0;
    for (let n = s; n < e; n++) {
      if (this.sp < 1) {
        this.sp = Math.min(1, this.sp + this.sinc); const q = this.sp;
        const sm = q * q * q * (q * (q * 6 - 15) + 10), ea = 1 - (1 - q) * (1 - q) * (1 - q); this.sn = this.s0 + this.sd * (sm + (ea - sm) * this.portaCurve); this.sa = Math.sin(Math.PI * q);
        if (this.sp >= 1) { this.sa = 0; this.ov = this.ovs; this.ovp = 0; }
      } else if (this.ov) { this.ov *= ovDec; this.ovp += ovW; if (Math.abs(this.ov) < 0.05) this.ov = 0; }
      this.f = 440 * Math.exp((this.sn - 69) * 0.05776226504666211);
      // vibrato (aparece tras el retardo) y afinación fina
      this.t++;
      const vd = Math.min(1, Math.max(0, (this.t - wob) / ramp)) * (1 - this.sa);   // el vibrato se detiene mientras el dedo se desliza
      this.vj += ((((this.rand = (this.rand * 1664525 + 1013904223) | 0) >>> 8) / 8388608 - 1) - this.vj) * 0.0004;   // irregularidad humana
      this.drift += ((((this.rand >>> 3) & 1023) / 512 - 1) * 4 * hu - this.drift) * 0.00003;
      this.ph += 2 * Math.PI * this.vibRate * (1 + 0.18 * hu * this.vj * 8) / sr; if (this.ph > 6.2831853) this.ph -= 6.2831853;
      const cents = this.tune + this.pitch * 100 + this.bend * this.bendRange * 100 + this.drift + this.vibDepth * vd * (1 + 0.25 * hu * this.vj * 6) * Math.sin(this.ph) + (this.ov ? this.ov * Math.cos(this.ovp) : 0);
      const fr = this.f * Math.exp(cents * 0.0005776226504666211);
      const Ltot = Math.max(8, sr / fr - comp + 0.1);
      const bD = Math.max(2, Ltot * this.pos), nD = Math.max(2, Ltot - bD);
      // envolvente del arco
      if (!this.gate && this.offT < 1e9) this.offT++;
      if (this.gate) this.env += (1 - this.env) * kA; else this.env -= this.env * kR;
      const slideAmp = 1 - 0.32 * this.portaDip * this.sa;                          // el arco pierde un poco de presión mientras el dedo se mueve
      // línea del puente -> filtro de pérdidas -> reflexión
      const bo = this.rd(this.bb, bD), no = this.rd(this.nb, nD);
      this.lp += c * (bo - this.lp);
      const loss = pz ? 0.9993 : this.gate ? 0.9985 : 0.97;                       // al soltar, el dedo/arco amortigua
      const bridgeRefl = -this.lp * loss, nutRefl = -no * 0.9995;
      const sv = bridgeRefl + nutRefl;
      this.rand = (this.rand * 1664525 + 1013904223) | 0;
      const nz = ((this.rand >>> 8) / 8388608 - 1) * this.noise * 0.06 * (1 + 5 * this.sa);   // roce del dedo sobre la cuerda
      this.rand = (this.rand * 1664525 + 1013904223) | 0; const wn = (this.rand >>> 8) / 8388608 - 1;
      this.nzl += kn * (wn - this.nzl);
      this.chiff *= cd;
      const hair = this.nzl * this.env * this.noise * 0.05 * (0.4 + bowV) + wn * this.chiff * 0.05 * this.bow;   // crin del arco + 'chiff' de ataque
      const dv = this.env * slideAmp * bowV + nz * this.env + hair - sv;
      let tb = Math.abs((dv + 0.001) * slope) + 0.75; tb *= tb; tb = 1 / (tb * tb); if (tb > 1) tb = 1; if (tb < 0.0001) tb = 0.0001;
      const nv = pz ? 0 : dv * tb;
      this.nb[this.w] = bridgeRefl + nv;
      this.bb[this.w] = nutRefl + nv;
      this.w = (this.w + 1) % N;
      let y = (this.lp - 0.85 * this.pl) * 7.5, bs = 0; this.pl = this.lp;      // pre-énfasis: armónicos agudos más presentes
      for (const r of this.res) {                                   // cuerpo del violín
        const o = r.b0 * y + r.b2 * r.x2 - r.a1 * r.y1 - r.a2 * r.y2;
        r.x2 = r.x1; r.x1 = y; r.y2 = r.y1; r.y1 = o; bs += o * r.g;
      }
      y = y * (1 - 0.55 * this.body) + bs * this.body * 2.2;
      this.hx += kh * (y - this.hx); y -= this.hx;                       // pasa-altos bajo la cuerda G
      this.mu += 0.25 * (y - this.mu); y += (this.mu - y) * this.mute * 0.9;   // sordina: apaga los agudos
      y = Math.tanh(y * this.vol * (pz ? 0.5 : 0.4));               // nivel lineal; tanh solo como limitador de seguridad
      // sala (Schroeder) y estéreo
      let rs = 0; for (const c2 of this.rv) { const o = c2.b[c2.i]; c2.z += 0.3 * (o - c2.z); c2.b[c2.i] = y * 0.25 + c2.z * c2.g; if (++c2.i >= c2.b.length) c2.i = 0; rs += o; }
      for (const a of this.ap) { const o = a.b[a.i]; const x = rs; rs = o - a.g * x; a.b[a.i] = x + a.g * o; if (++a.i >= a.b.length) a.i = 0; }
      const wv = this.wd[this.wi]; this.wd[this.wi] = y; if (++this.wi >= this.wd.length) this.wi = 0;
      const o1 = y + rs * this.room * 0.9;
      L[n] += o1 * (1 - 0.25 * sw) + wv * 0.25 * sw; R[n] += o1 * (1 - 0.25 * sw) - wv * 0.25 * sw + (wv - wv) ;
      const a = Math.abs(y); if (a > peak) peak = a;
    }
    if (!this.gate && this.env < 0.001 && peak < (pz ? 0.00008 : 0.0004) && (!pz || this.t > 0.3 * sr)) this.idle = true;   // fin de la nota: se apaga el motor
  }
}
class FloraViolinDsp {                               // polifonía: hasta 4 voces independientes (1 = monofónico con legato)
  constructor(sr) { this.sr = sr; this.vs = []; this.pr = {}; this.nv = 1; this.age = []; this.tick = 0; this.last = 0; this.voice(0); }
  voice(i) { if (!this.vs[i]) { const v = new FloraVoiceDsp(this.sr); for (const k in this.pr) v.param(k, this.pr[k]); v.poly = this.nv > 1 ? 1 : 0; this.vs[i] = v; this.age[i] = 0; } return this.vs[i]; }
  param(id, v) {
    if (id === 'voices') { this.nv = Math.max(1, Math.min(4, Math.round(v))); for (const x of this.vs) if (x) x.poly = this.nv > 1 ? 1 : 0; return; }
    this.pr[id] = v; for (const x of this.vs) if (x) x.param(id, v);
  }
  noteOn(note, vel) {
    let k = 0;
    if (this.nv > 1) {
      k = -1;
      for (let i = 0; i < this.nv; i++) { const x = this.vs[i]; if (x && x.cur === note && x.gate) { k = i; break; } }
      if (k < 0) for (let i = 0; i < this.nv; i++) { if (!this.vs[i] || this.vs[i].idle) { k = i; break; } }
      if (k < 0) for (let i = 0; i < this.nv; i++) if (!this.vs[i].gate && (k < 0 || this.age[i] < this.age[k])) k = i;
      if (k < 0) { k = 0; for (let i = 1; i < this.nv; i++) if (this.age[i] < this.age[k]) k = i; }
    }
    this.voice(k).noteOn(note, vel); this.age[k] = ++this.tick; this.last = k;
  }
  noteOff(note) { for (const x of this.vs) if (x && x.gate && x.cur === note) x.noteOff(note); }
  slideTo(note) { this.voice(this.last).slideTo(note); }
  process(L, R, s, e) { for (const x of this.vs) if (x) x.process(L, R, s, e); }
}`;
const FLORA_WORKLET = FLORA_DSP + `
class FloraHost extends AudioWorkletProcessor {
  constructor() {
    super();
    this.q = []; this.plug = new FloraViolinDsp(sampleRate);
    this.port.onmessage = (ev) => {
      const m = ev.data;
      if (m.t === 'param') { this.plug.param(m.id, m.v); return; }
      this.q.push(m); this.q.sort((a, b) => a.time - b.time);
    };
  }
  apply(m) {
    const p = this.plug;
    if (m.t === 'on') p.noteOn(m.note, m.vel); else if (m.t === 'off') p.noteOff(m.note); else if (m.t === 'slide') p.slideTo(m.note);
  }
  process(inputs, outputs) {
    const out = outputs[0], L = out[0], R = out[1] || out[0], n = L.length;
    let pos = 0;
    while (pos < n) {
      let next = n;
      while (this.q.length) {
        const off = Math.round((this.q[0].time - currentTime) * sampleRate);
        if (off <= pos) this.apply(this.q.shift()); else { next = Math.min(n, off); break; }
      }
      if (next > pos) { this.plug.process(L, R, pos, next); pos = next; }
    }
    return true;
  }
}
registerProcessor('flora-violin', FloraHost);`;
let workletReady = false, workletErr = '', engineMode = '', engineP = null;
function initWorklet() {
  if (engineP) return;
  const fallback = (why) => { engineMode = 'compat'; workletErr = ''; workletReady = true; engineWhy = why; };
  if (!ctx.audioWorklet || window.__forceSpn) { fallback('sin AudioWorklet'); engineP = Promise.resolve(); return; }
  const url = URL.createObjectURL(new Blob([FLORA_WORKLET], { type: 'text/javascript' }));
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('tiempo agotado')), 2500));
  engineP = Promise.race([ctx.audioWorklet.addModule(url), timeout])
    .then(() => { engineMode = 'worklet'; workletReady = true; URL.revokeObjectURL(url); })
    .catch((e) => fallback('AudioWorklet falló: ' + (e && e.message || e)));
}
let engineWhy = '';
const VIO = {};                    // chId -> nodo del motor (AudioWorkletNode o compatibilidad)
let floraDspClass = null;
function dspClass() { return floraDspClass || (floraDspClass = new Function(FLORA_DSP + '; return FloraViolinDsp;')()); }
/* Motor de compatibilidad: el mismo DSP en un ScriptProcessorNode (hilo principal). Misma interfaz que el worklet. */
function compatNode(ch) {
  const plug = new (dspClass())(ctx.sampleRate), q = [];
  const node = ctx.createScriptProcessor(2048, 1, 2);
  node.onaudioprocess = (e) => {
    const L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1), n = L.length, sr = ctx.sampleRate;
    L.fill(0); R.fill(0);
    const t0 = e.playbackTime || ctx.currentTime;
    let pos = 0;
    while (pos < n) {
      let next = n;
      while (q.length) {
        const off = Math.round((q[0].time - t0) * sr);
        if (off <= pos) { const m = q.shift(); if (m.t === 'on') plug.noteOn(m.note, m.vel); else if (m.t === 'off') plug.noteOff(m.note); else plug.slideTo(m.note); }
        else { next = Math.min(n, off); break; }
      }
      if (next > pos) { plug.process(L, R, pos, next); pos = next; }
    }
  };
  node.port = { postMessage: (m) => { if (m.t === 'param') plug.param(m.id, m.v); else { q.push(m); q.sort((a, b) => a.time - b.time); } } };
  return node;
}
const VIOLIN_PARAMS = [
  // id, nombre, min, max, def, unidad, curva, paso
  ['bow', 'Presión arco', 0, 1, 0.5, '%'], ['speed', 'Veloc. arco', 0, 1, 0.6, '%'],
  ['pos', 'Pos. arco', 0.05, 0.5, 0.13, ''], ['noise', 'Ruido arco', 0, 1, 0.1, '%'],
  ['bright', 'Brillo', 0, 1, 0.6, '%'], ['body', 'Cuerpo', 0, 1, 0.5, '%'],
  ['vibDepth', 'Profundidad', 0, 100, 25, 'ct'], ['vibRate', 'Velocidad', 2, 9, 5.5, 'Hz'], ['vibDelay', 'Retardo', 0, 1500, 350, 'ms'],
  ['attack', 'Ataque', 5, 500, 60, 'ms', 2], ['release', 'Release', 20, 1000, 150, 'ms', 2], ['glide', 'Portamento', 0, 800, 120, 'ms', 2],
  ['tune', 'Afinación', -50, 50, 0, 'ct'], ['pitch', 'Pitch', -48, 48, 0, 'st', 1, 1], ['bendRange', 'Rango bend', 1, 48, 2, 'st', 1, 1],
  ['pizz', 'Pizzicato', 0, 1, 0, '', 1, 1], ['mute', 'Sordina', 0, 1, 0, '%'], ['room', 'Sala', 0, 1, 0.2, '%'], ['width', 'Estéreo', 0, 1, 0.5, '%'], ['human', 'Humanizar', 0, 1, 0.5, '%'],
  ['vol', 'Nivel', 0, 1, 0.7, '%'], ['voices', 'Voces', 1, 4, 1, '', 1, 1],
  ['portaMode', 'Modo porta', 0, 1, 0, '', 1, 1], ['portaCurve', 'Curva', 0, 1, 0, '%'], ['portaDip', 'Caída arco', 0, 1, 0.5, '%'], ['scoop', 'Ataque desde abajo', 0, 1, 0, '%']
].map(([id, name, min, max, def, unit, curve = 1, step = 0]) => ({ id, name, min, max, def, unit, curve, step }));
function violinParams() {
  const v = { bend: 0 }; VIOLIN_PARAMS.forEach(q => { v[q.id] = q.def; });
  return { vol: 0.8, pan: 0, rev: 0.15, chor: 0, v };
}
function violinNode(ch) {
  if (VIO[ch.id]) return VIO[ch.id];
  if (!workletReady) return null;
  const node = engineMode === 'compat' ? compatNode(ch)
    : new AudioWorkletNode(ctx, 'flora-violin', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  node.connect(chNodes(ch).in);
  VIOLIN_PARAMS.forEach(q => { if (ch.params.v[q.id] === undefined) ch.params.v[q.id] = q.def; });
  for (const id in ch.params.v) node.port.postMessage({ t: 'param', id, v: ch.params.v[id] });
  VIO[ch.id] = node;
  return node;
}
function playViolin(ch, note, t, dur, vel) {
  const node = violinNode(ch);
  if (!node) {
    if (engineP && !workletReady) engineP.then(() => { const n = violinNode(ch); if (n) { n.port.postMessage({ t: 'on', time: t, note, vel }); n.port.postMessage({ t: 'off', time: t + dur, note }); } });
    return null;
  }
  node.port.postMessage({ t: 'on', time: t, note, vel });
  node.port.postMessage({ t: 'off', time: t + dur, note });
  return { glide: (nn, tt) => { node.port.postMessage({ t: 'slide', time: tt, note: nn }); if (ch.onNote) ch.onNote(nn, tt, 0.4); } };
}
/* Posición del punto sobre la foto (coordenadas de la imagen recortada 220x550): cuerda más alta cuya
   cuerda al aire está por debajo de la nota, y posición del dedo según la longitud de cuerda. */
const VIO_IMG = { w: 220, h: 550, nutY: 103, bridgeY: 397, open: [55, 62, 69, 76],      // recorte (105,10) de la foto original
  nutX: [100, 105.5, 111, 116], bridgeX: [95, 104, 113, 122] };
function violinDot(note) {
  let s = 0;
  for (let i = 0; i < 4; i++) if (note >= VIO_IMG.open[i]) s = i;
  const f = clamp(1 - Math.pow(2, -(note - VIO_IMG.open[s]) / 12), 0.012, 0.93);
  const x = VIO_IMG.nutX[s] + (VIO_IMG.bridgeX[s] - VIO_IMG.nutX[s]) * f;
  const y = VIO_IMG.nutY + (VIO_IMG.bridgeY - VIO_IMG.nutY) * f;
  return { x: x / VIO_IMG.w * 100, y: y / VIO_IMG.h * 100, s, f };
}
function buildViolin(ch) {
  const p = ch.params, V = p.v;
  VIOLIN_PARAMS.forEach(q => { if (V[q.id] === undefined) V[q.id] = q.def; });
  const root = h('div', { class: 'plug' });
  const post = (id, v) => { if (VIO[ch.id]) VIO[ch.id].port.postMessage({ t: 'param', id, v }); };
  const status = h('div', { class: 'sfst' });
  const showEngine = () => { status.textContent = workletErr || (engineMode === 'worklet' ? 'Motor: AudioWorklet' : engineMode === 'compat' ? 'Motor: compatibilidad (' + engineWhy + ')' : 'Motor: se inicia al reproducir…'); };
  showEngine(); const engT = setInterval(() => { if (!status.isConnected) clearInterval(engT); else showEngine(); }, 700);
  // --- imagen central con los puntos de nota
  const dots = h('div', { class: 'vdots' });
  const img = h('div', { class: 'vimg' }, h('img', { src: 'img/flora-violin.png', alt: 'Violín', draggable: 'false' }), dots);
  ch.onNote = (note, t, dur) => {
    const wait = Math.max(0, (t - (ctx ? ctx.currentTime : 0)) * 1000);
    setTimeout(() => {
      const d = violinDot(note);
      const el = h('div', { class: 'vdot', style: `left:${d.x}%;top:${d.y}%` });
      dots.append(el);
      setTimeout(() => el.classList.add('off'), Math.max(120, dur * 1000));
      setTimeout(() => el.remove(), Math.max(120, dur * 1000) + 320);
    }, wait);
  };
  root.append(h('div', { class: 'box vbox' }, h('h4', {}, 'FLORA VIOLIN'), img, status));
  // --- rueda de bend (vuelve al centro al soltar)
  const wheel = h('input', { type: 'range', class: 'bendwheel', min: -1, max: 1, step: 0.01, value: 0, 'aria-label': 'Pitch bend' });
  const bendTxt = h('span', { class: 'bendtxt' }, '0 st');
  const setBend = (b) => { V.bend = b; post('bend', b); bendTxt.textContent = (b > 0 ? '+' : '') + (b * V.bendRange).toFixed(1).replace(/\.0$/, '') + ' st'; };
  wheel.addEventListener('input', () => setBend(+wheel.value));
  const release = () => { wheel.value = 0; setBend(0); };
  ['pointerup', 'pointercancel', 'touchend', 'mouseup', 'change'].forEach(ev => wheel.addEventListener(ev, release));
  root.append(h('div', { class: 'box' }, h('h4', {}, 'PITCH BEND'), h('div', { class: 'bendrow' }, wheel, bendTxt)));
  // --- controles agrupados
  const fmt = (q) => (v) => q.unit === '%' ? Math.round(((v - q.min) / (q.max - q.min)) * 100) + '%'
    : String(parseFloat(v.toFixed(Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2))) + (q.unit ? ' ' + q.unit : '');
  const kn = (id) => { const q = VIOLIN_PARAMS.find(x => x.id === id);
    return knob(q.name, { min: q.min, max: q.max, curve: q.curve, step: q.step, value: V[id], def: q.def, fmt: fmt(q),
      onChange: v => { V[id] = v; save(); post(id, v); if (id === 'bendRange') setBend(V.bend); } }); };
  const group = (title, ids) => root.append(h('div', { class: 'box opt' }, h('h4', {}, title), h('div', { class: 'krow' }, ids.map(kn))));
  group('ARCO', ['bow', 'speed', 'pos', 'noise']);
  group('TIMBRE', ['bright', 'body', 'mute', 'vol']);
  group('ESPACIO', ['room', 'width', 'human', 'pizz']);
  group('VIBRATO', ['vibDepth', 'vibRate', 'vibDelay']);
  group('PORTAMENTO', ['glide', 'portaMode', 'portaCurve', 'portaDip', 'scoop']);
  group('NOTA', ['voices', 'attack', 'release', 'tune', 'pitch', 'bendRange']);
  root.append(h('div', { class: 'box opt' }, h('h4', {}, 'CANAL'), commonKnobs(ch)));
  root.append(keyboard(ch));
  return root;
}

/* =============== 808 Maker: bajo generativo (onda seno→cuadrada, ADSR y pitch «bouncy») =============== */
const B8_N = 40;
const b808Harm = (m) => {                                          // espectro interpolado entre seno (m=0) y cuadrada (m=1), con factor sigma contra el rizado
  const out = new Float32Array(B8_N + 1);
  for (let n = 1; n <= B8_N; n++) { const sq = n % 2 ? 4 / Math.PI / n : 0, v = (1 - m) * (n === 1 ? 1 : 0) + m * sq, sg = n === 1 ? 1 : Math.sin(Math.PI * n / (B8_N + 1)) / (Math.PI * n / (B8_N + 1)); out[n] = v * sg; }
  return out;
};
const B8C = {};
function b808Wave(m) {
  const k = Math.round(clamp(m, 0, 1) * 100); if (B8C[k]) return B8C[k];
  const im = b808Harm(k / 100); return (B8C[k] = ctx.createPeriodicWave(new Float32Array(B8_N + 1), im));
}
function play808(ch, note, t, dur, vel) {
  const p = ch.params, out = chNodes(ch).in, f0 = 440 * Math.pow(2, (note - 69) / 12);
  const o = ctx.createOscillator(), env = ctx.createGain(), g = env.gain;
  o.setPeriodicWave(b808Wave(p.wave));
  const A = Math.max(0.002, p.a / 1000), D = Math.max(0.005, p.d / 1000), R = Math.max(0.01, p.r / 1000), S8 = clamp(p.s, 0, 1), tOn = t + A, tEnd = Math.max(t + dur, tOn + 0.002);
  g.setValueAtTime(0, t); g.linearRampToValueAtTime(vel, tOn); g.setTargetAtTime(vel * S8, tOn, D / 3);
  g.setTargetAtTime(0, tEnd, R / 3 + 0.001);
  const bounce = clamp(p.bounce || 0, 0, 12), bt = Math.max(0.005, (p.btime || 70) / 1000);      // pitch envelope: de +bounce semitonos a 0
  o.frequency.setValueAtTime(f0 * Math.pow(2, bounce / 12), t);
  if (bounce > 0) o.frequency.exponentialRampToValueAtTime(f0, t + bt);
  o.connect(env); env.connect(out);
  trackVoice(o); lfoVoice(ch, o);
  o.addEventListener('ended', () => env.disconnect());
  const last = ch.v808;                                            // modo mono: la nota nueva corta a la anterior (como un 808 real)
  if (p.mono !== false && last && last.t0 < t && last.end > t) { try { last.g.cancelScheduledValues(t); last.g.setTargetAtTime(0, t, 0.006); last.o.stop(t + 0.05); } catch (e) {} }
  ch.v808 = { o, g, t0: t, end: tEnd + R * 2 };
  o.start(t); o.stop(tEnd + R * 2 + 0.1);
  let cur = note;
  return { glide(n2, tg, gd) { o.frequency.cancelScheduledValues(tg); o.frequency.setValueAtTime(440 * Math.pow(2, (cur - 69) / 12), tg); o.frequency.exponentialRampToValueAtTime(440 * Math.pow(2, (n2 - 69) / 12), tg + gd); cur = n2; } };
}
function build808(ch) {
  const p = ch.params, root = h('div', { class: 'plug' });
  const cv = h('canvas', { class: 'b8cv' }), hint = h('small', { class: 'shint' }, 'Izquierda: forma de onda. Derecha: envolvente de volumen (ADSR, naranja) y curva de pitch bouncy (verde).');
  root.append(h('div', { class: 'box b8box' }, h('h4', {}, '808 MAKER'), cv, hint));
  let play = null, raf = 0;                                       // animación de la nota que suena
  ch.onNote = (note, t, dur) => { const wait = Math.max(0, (t - (ctx ? ctx.currentTime : 0)) * 1000); setTimeout(() => { play = { t0: performance.now(), dur: Math.max(0.15, dur) }; draw(); }, wait); };
  const draw = () => {
    if (!cv.isConnected) { play = null; return; }
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.max(200, r.width || 320), H = 170;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#12161a'; c.fillRect(0, 0, W, H);
    const wW = Math.min(150, W * 0.38), ex = wW + 14, eW = W - ex - 8, top = 12, bot = H - 14;
    // onda (un ciclo)
    const hs = b808Harm(p.wave), N = 120, ys = new Float32Array(N + 1); let mx = 0.0001;
    for (let q = 0; q <= N; q++) { let v = 0; for (let n = 1; n <= B8_N; n++) if (hs[n]) v += hs[n] * Math.sin(2 * Math.PI * n * q / N); ys[q] = v; mx = Math.max(mx, Math.abs(v)); }
    c.strokeStyle = '#242c34'; c.lineWidth = 1; c.strokeRect(4.5, top - 4.5, wW + 1, bot - top + 9); c.beginPath(); c.moveTo(4, (top + bot) / 2); c.lineTo(wW + 6, (top + bot) / 2); c.stroke();
    c.strokeStyle = '#6fb1ff'; c.lineWidth = 2.4; c.beginPath(); ys.forEach((v, q) => { const x = 6 + q / N * (wW - 2), y = (top + bot) / 2 - v / mx * (bot - top) / 2 * 0.92; q ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke();
    c.fillStyle = '#8a96a2'; c.font = '10px sans-serif'; c.fillText(p.wave < 0.02 ? 'Seno' : p.wave > 0.98 ? 'Cuadrada' : 'Seno→Cuad ' + Math.round(p.wave * 100) + '%', 8, H - 2);
    // envolvente (naranja) + pitch (verde) sobre un eje de tiempo común
    const hold = Math.max(0.25, (p.a + p.d) / 1000 * 0.6), total = (p.a + p.d) / 1000 + hold + p.r / 1000, X = (tt) => ex + tt / total * eW, Y = (v) => bot - v * (bot - top);
    const A = p.a / 1000, D = p.d / 1000, tr = (p.a + p.d) / 1000 + hold;
    const gainAt = (tt) => tt < A ? tt / Math.max(A, 1e-3) : tt < tr ? p.s + (1 - p.s) * Math.exp(-(tt - A) / (D / 3)) : (p.s + (1 - p.s) * Math.exp(-(tr - A) / (D / 3))) * Math.exp(-(tt - tr) / (p.r / 3000));
    c.strokeStyle = '#242c34'; c.beginPath(); c.moveTo(ex, bot); c.lineTo(ex + eW, bot); c.moveTo(X(tr), top); c.lineTo(X(tr), bot); c.stroke();
    c.beginPath(); for (let q = 0; q <= 200; q++) { const tt = q / 200 * total, x = X(tt), y = Y(gainAt(tt)); q ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.strokeStyle = '#ffb347'; c.lineWidth = 2.4; c.stroke(); c.lineTo(ex + eW, bot); c.lineTo(ex, bot); c.closePath(); c.fillStyle = 'rgba(255,179,71,.13)'; c.fill();
    const pitchAt = (tt) => (p.bounce || 0) * Math.max(0, 1 - tt / Math.max(0.005, (p.btime || 70) / 1000));       // la rampa exponencial de frecuencia es lineal en semitonos
    c.beginPath(); for (let q = 0; q <= 200; q++) { const tt = q / 200 * total, x = X(tt), y = bot - clamp(pitchAt(tt) / 12, 0, 1) * (bot - top); q ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.strokeStyle = '#6fe08a'; c.lineWidth = 2; c.setLineDash([5, 3]); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#ffd9a0'; c.fillText('ADSR', ex + 2, top + 8); c.fillStyle = '#6fe08a'; c.fillText('Pitch +' + (p.bounce || 0).toFixed(1).replace(/\.0$/, '') + ' st', ex + 44, top + 8);
    if (play) {                                                     // cabezal y pelota que rebota
      const tt = (performance.now() - play.t0) / 1000;
      if (tt > total + 0.1) play = null;
      else { const x = X(Math.min(tt, total)); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, top); c.lineTo(x, bot); c.stroke();
        c.fillStyle = '#6fe08a'; c.beginPath(); c.arc(x, bot - clamp(pitchAt(tt) / 12, 0, 1) * (bot - top), 5, 0, 7); c.fill();
        c.fillStyle = '#ffb347'; c.beginPath(); c.arc(x, Y(gainAt(tt)), 4, 0, 7); c.fill(); }
    }
    cancelAnimationFrame(raf); if (play) raf = requestAnimationFrame(draw);
  };
  const K = (label, key, min, max, def, fmt, curve = 1, step = 0) => knob(label, { min, max, value: p[key], def, fmt, curve, step, onChange: v => { p[key] = v; save(); draw(); } });
  const ms = (v) => (v >= 1000 ? (v / 1000).toFixed(2) + ' s' : Math.round(v) + ' ms');
  const mono = h('button', { class: 'rchip' + (p.mono !== false ? ' on' : ''), onclick: () => { p.mono = p.mono === false; mono.classList.toggle('on', p.mono !== false); mono.textContent = p.mono !== false ? 'MONO: ON' : 'MONO: OFF'; save(); } }, p.mono !== false ? 'MONO: ON' : 'MONO: OFF');
  root.append(h('div', { class: 'box opt' }, h('h4', {}, 'FORMA DE ONDA'), h('div', { class: 'krow' }, K('Wave', 'wave', 0, 1, 0.1, (v) => v < 0.02 ? 'Seno' : v > 0.98 ? 'Cuadrada' : Math.round(v * 100) + '% cuad.'), mono)));
  root.append(h('div', { class: 'box opt' }, h('h4', {}, 'ENVOLVENTE'), h('div', { class: 'krow' },
    K('Attack', 'a', 1, 500, 3, ms, 2.5), K('Decay', 'd', 20, 3000, 700, ms, 2.2), K('Sustain', 's', 0, 1, 0.55, pct), K('Release', 'r', 10, 3000, 280, ms, 2.2))));
  root.append(h('div', { class: 'box opt' }, h('h4', {}, 'BOUNCY (PITCH)'), h('div', { class: 'krow' },
    K('Bouncy', 'bounce', 0, 12, 7, (v) => (v < 0.05 ? '0 st' : '+' + v.toFixed(1).replace(/\.0$/, '') + ' st'), 1, 0.1), K('Tiempo', 'btime', 5, 500, 70, ms, 2.2))));
  root.append(h('div', { class: 'box opt' }, h('h4', {}, 'CANAL'), commonKnobs(ch)));
  root.append(keyboard(ch));
  setTimeout(draw, 0); new ResizeObserver(() => draw()).observe(cv);
  return root;
}
/* =============== Flora Sampler: un sample por canal, tocado desde el piano roll =============== */
const SPL = new Map();                                              // id de canal -> { buf, peaks }
const spKey = (ch) => 'sp' + ch.id;
async function spLoad(ch, ab, name) {
  const copy = ab.slice(0), e = await decodeSample(ab), p = ch.params;
  SPL.set(ch.id, e); p.name = name; p.dur = e.buf.duration; p.start = 0; p.end = 1; ch._spc = null; ch._spp = null;
  await idbOp('readwrite', st => st.put(copy, spKey(ch)));
  save(); spWarm(ch);
}
async function spRestore(ch) {
  try { const ab = await idbOp('readonly', st => st.get(spKey(ch))); if (ab) SPL.set(ch.id, await decodeSample(ab)); } catch (e) {}
  if (!SPL.has(ch.id) && ch.params.name) {                             // no está en el dispositivo: se busca por nombre en la carpeta de trabajo
    try { const it = fsFind(ch.params.name), t = it && FS().readFile(it.id);
      if (t) { const ab = b64ToU8(t).buffer.slice(0); SPL.set(ch.id, await decodeSample(ab.slice(0))); await idbOp('readwrite', st => st.put(ab, spKey(ch))); flash('Audio recuperado: ' + ch.params.name); } } catch (e) {}
  }
}
function spBuf(ch, note) {                                           // Stretch / Stretch Pro: versión del audio ya estirada para esta nota (null mientras se procesa)
  const p = ch.params, e = SPL.get(ch.id); if (!e) return null;
  const semis = clamp(Math.round(note - p.root), -36, 36), key = [semis, p.start, p.end, p.stretch].join('|');
  const cache = ch._spc || (ch._spc = new Map()), hit = cache.get(semis); if (hit && hit.key === key) return hit.buf;
  const pend = ch._spp || (ch._spp = new Set()); if (pend.has(key)) return null; pend.add(key);
  const B = e.buf, a = Math.floor(p.start * B.length), b = Math.max(a + 64, Math.min(B.length, Math.floor(p.end * B.length)));
  const chans = []; for (let c = 0; c < B.numberOfChannels; c++) chans.push(B.getChannelData(c).subarray(a, b));
  stretchChans(chans, Math.pow(2, semis / 12), p.stretch === 'pro').then((out) => {
    pend.delete(key); const buf = new AudioBuffer({ numberOfChannels: out.length, length: out[0].length, sampleRate: B.sampleRate }); out.forEach((x, c) => buf.copyToChannel(x, c));
    cache.set(semis, { key, buf }); if (cache.size > 36) cache.delete(cache.keys().next().value);
  }).catch(() => pend.delete(key));
  return null;
}
function spWarm(ch) {                                                // pre-procesa las notas que usa el canal en los patterns
  const p = ch.params; if (p.stretch === 'resample' || !SPL.has(ch.id)) return;
  const used = new Set(); for (const pat of Object.values(S.patterns)) for (const n of (pat.notes && pat.notes[ch.id]) || []) used.add(n.p);
  [...used].slice(0, 48).forEach(n => { if (Math.round(n - p.root) !== 0) spBuf(ch, n); });
}
function playSampler(ch, note, t, dur, vel) {
  const e = SPL.get(ch.id); if (!e) return null;
  const p = ch.params, out = chNodes(ch).in, semis = note - p.root, pr = Math.pow(2, semis / 12), B = e.buf;
  let buf = B, off = p.start * B.duration, len = Math.max(0.01, (p.end - p.start) * B.duration);
  if (p.stretch !== 'resample' && Math.round(semis) !== 0) { const pb = spBuf(ch, note); if (pb) { buf = pb; off = 0; len = pb.duration; } }   // mientras se procesa suena en modo resample
  const src = ctx.createBufferSource(), env = ctx.createGain(), g = env.gain;
  src.buffer = buf; src.playbackRate.value = pr;
  const A = Math.max(0.002, (p.a || 0) / 1000), R = Math.max(0.005, (p.r || 0) / 1000), nat = len / pr;     // nat: duración real de reproducción
  g.setValueAtTime(0, t); g.linearRampToValueAtTime(vel, t + A);
  let tStop = t + nat + 0.05;
  if (p.play !== 'full') {                                           // gate: el audio termina al soltar la nota
    const tEnd = Math.min(Math.max(t + dur, t + A + 0.002), t + nat);
    if (tEnd < t + nat - 0.001) { g.setTargetAtTime(0, tEnd, R / 3 + 0.001); tStop = tEnd + R * 2 + 0.05; }
  }                                                                  // completo: sigue hasta el final del audio
  src.connect(env); env.connect(out); trackVoice(src); lfoVoice(ch, src);
  src.addEventListener('ended', () => env.disconnect());
  src.start(t, off, len); src.stop(tStop);
  let cur = note;
  return { glide(n2, tg, gd) { src.playbackRate.setValueAtTime(Math.pow(2, (cur - p.root) / 12), tg); src.playbackRate.exponentialRampToValueAtTime(Math.pow(2, (n2 - p.root) / 12), tg + gd); cur = n2; } };
}
function buildSampler(ch) {
  const p = ch.params, root = h('div', { class: 'plug' });
  const cv = h('canvas', { class: 'spcv' }), info = h('div', { class: 'tag' }, '');
  const file = h('input', { type: 'file', accept: 'audio/*', style: 'display:none' });
  let play = null, raf = 0;
  const paintInfo = () => { const e = SPL.get(ch.id);
    info.textContent = e ? p.name + ' · ' + e.buf.duration.toFixed(2) + ' s · recorte ' + (p.start * e.buf.duration).toFixed(2) + '–' + (p.end * e.buf.duration).toFixed(2) + ' s' + (p.stretch !== 'resample' && ch._spp && ch._spp.size ? ' · procesando ' + ch._spp.size + '…' : '')
      : p.name ? '⚠ No se encontró «' + p.name + '». Ponelo en tu carpeta de trabajo o cargalo de nuevo.' : 'Sin audio: tocá «Cargar audio».'; };
  const draw = () => {
    if (!cv.isConnected) { play = null; return; }
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.max(200, r.width || 320), H = 150;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#12161a'; c.fillRect(0, 0, W, H);
    const e = SPL.get(ch.id);
    c.strokeStyle = '#242c34'; c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
    if (e) {
      c.fillStyle = '#3fb27f'; const pk = e.peaks; pk.forEach((v, i) => { const hh = Math.max(1, v * (H - 14)); c.fillRect(i * W / pk.length, H / 2 - hh / 2, W / pk.length - 0.5, hh); });
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, 0, p.start * W, H); c.fillRect(p.end * W, 0, W, H);
      c.fillStyle = '#ffa534'; c.fillRect(p.start * W - 1, 0, 3, H); c.fillRect(p.end * W - 2, 0, 3, H);
      c.beginPath(); c.arc(p.start * W + 0.5, 8, 6, 0, 7); c.arc(p.end * W - 0.5, 8, 6, 0, 7); c.fill();
      if (play) { const tt = (performance.now() - play.t0) / 1000;
        if (tt > play.nat) play = null; else { const x = (p.start + (tt / play.nat) * (p.end - p.start)) * W; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } }
    } else { c.fillStyle = '#8a96a2'; c.font = '13px sans-serif'; c.textAlign = 'center'; c.fillText('Cargá un audio para empezar', W / 2, H / 2 - 8); }
    paintInfo(); cancelAnimationFrame(raf); if (play) raf = requestAnimationFrame(draw);
  };
  ch.onNote = (note, t, dur) => { const e = SPL.get(ch.id); if (!e) return; const pr = Math.pow(2, (note - p.root) / 12), nat = Math.max(0.05, (p.end - p.start) * e.buf.duration / pr), wait = Math.max(0, (t - (ctx ? ctx.currentTime : 0)) * 1000);
    setTimeout(() => { play = { t0: performance.now(), nat: p.play === 'full' ? nat : Math.min(nat, Math.max(0.05, dur + (p.r || 0) / 1000)) }; draw(); }, wait); };
  let drag = null;                                                   // asas de inicio y fin del recorte
  cv.addEventListener('pointerdown', (e) => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, ds = Math.abs(x - p.start) * r.width, de = Math.abs(x - p.end) * r.width;
    if (Math.min(ds, de) > 24 || !SPL.has(ch.id)) return; drag = ds <= de ? 'start' : 'end'; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (!drag) return; const r = cv.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1);
    if (drag === 'start') p.start = Math.min(x, p.end - 0.02); else p.end = Math.max(x, p.start + 0.02); draw(); });
  const endDrag = () => { if (!drag) return; drag = null; ch._spc = null; ch._spp = null; save(); spWarm(ch); };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
  const load = async (ab, name) => { try { await spLoad(ch, ab, name); flash('Sample cargado: ' + name); } catch (er) { flash('No se pudo leer el audio: ' + name); } draw(); };
  file.onchange = async () => { const f = file.files && file.files[0]; if (f) await load(await f.arrayBuffer(), f.name); file.value = ''; };
  const pick = h('button', { class: 'rchip', onclick: () => file.click() }, '📂 Cargar audio');
  const fromPanel = h('button', { class: 'rchip', onclick: () => {
    if (!S.samples.length) return flash('No hay samples en el panel ♪');
    const sh = sheet('Samples del panel', h('div', { class: 'plist' }, S.samples.map(sm => h('button', { class: 'pitem', onclick: async () => {
      const ab = await idbOp('readonly', st => st.get(sm.id)); sh.close(); if (ab) load(ab.slice(0), sm.name); else flash('Ese sample no está disponible'); } }, h('b', {}, sm.name), h('small', {}, sm.dur.toFixed(2) + ' s')))));
  } }, '♪ Del panel');
  root.append(h('div', { class: 'box spbox' }, h('h4', {}, 'FLORA SAMPLER'), cv, info, h('div', { class: 'mxh' }, pick, fromPanel, file), h('small', { class: 'shint' }, 'Arrastrá las asas naranjas para recortar inicio y fin del audio.')));
  const seg2 = (title, key, opts, hint, after) => { const bs = opts.map(([id, l]) => h('button', { class: 'rchip' + (p[key] === id ? ' on' : ''), onclick: () => { p[key] = id; bs.forEach((b, k) => b.classList.toggle('on', opts[k][0] === id)); ch._spc = null; ch._spp = null; save(); if (after) after(); draw(); } }, l));
    return h('div', { class: 'box opt' }, h('h4', {}, title), h('div', { class: 'mxh' }, bs), h('small', { class: 'shint' }, hint)); };
  root.append(seg2('AL SOLTAR LA NOTA', 'play', [['gate', 'Termina al soltar'], ['full', 'Audio completo']], 'Termina al soltar: el audio se corta (con el release) cuando termina la nota. Audio completo: suena hasta el final aunque la nota sea corta.'));
  root.append(seg2('TIEMPO', 'stretch', [['resample', 'Resample'], ['stretch', 'Stretch'], ['pro', 'Stretch Pro']], 'Resample: el tono y la duración cambian juntos. Stretch / Stretch Pro: cambia el tono sin cambiar la duración (Pro es más fiel, pero procesa más).', () => spWarm(ch)));
  const K = (label, key, min, max, def, fmt, curve = 1, step = 0) => knob(label, { min, max, value: p[key], def, fmt, curve, step, onChange: v => { p[key] = v; if (key === 'root') { ch._spc = null; ch._spp = null; spWarm(ch); } save(); draw(); } });
  root.append(h('div', { class: 'box opt' }, h('h4', {}, 'NOTA Y ENVOLVENTE'), h('div', { class: 'krow' },
    K('Nota base', 'root', 0, 131, 60, (v) => noteName(Math.round(v)), 1, 1), K('Attack', 'a', 1, 1000, 2, (v) => Math.round(v) + ' ms', 3), K('Release', 'r', 5, 3000, 60, (v) => Math.round(v) + ' ms', 3))));
  root.append(h('div', { class: 'box opt' }, h('h4', {}, 'CANAL'), commonKnobs(ch)));
  root.append(keyboard(ch));
  setTimeout(draw, 0); new ResizeObserver(() => draw()).observe(cv);
  return root;
}
function buildPlug(ch) { return ch.type === 'osc3' ? build3x(ch) : ch.type === 'violin' ? buildViolin(ch) : ch.type === 'b808' ? build808(ch) : ch.type === 'sampler' ? buildSampler(ch) : buildSf2(ch); }

/* =============== piano roll =============== */
const ICON_PENCIL = '<svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zM20.7 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
const ICON_SELECT = '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="1" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2.5"/><path d="M10 10l1 7 2-2.5 3 .5z"/></svg>';
const ICON_HAND = '<svg viewBox="0 0 24 24"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10h.5V4a1.5 1.5 0 0 1 3 0v6h.5V6a1.5 1.5 0 0 1 3 0v8.5c0 4-2.5 7-6.5 7-3 0-4.5-1.5-6-4l-2-3.5a1.4 1.4 0 0 1 2.3-1.5L9 14z"/></svg>';
const ICON_ERASER = '<svg viewBox="0 0 24 24"><path d="M15.1 3.5a2 2 0 0 1 2.8 0l3.6 3.6a2 2 0 0 1 0 2.8L12 19.4H20v2H8.2l-4.6-4.6a2 2 0 0 1 0-2.8L15.1 3.5zM6 15.2l3.2 3.2 5.2-5.2-3.2-3.2L6 15.2z"/></svg>';
function openRoll(ch) {
  const LO = 0, HI = 131, KEYW = 56, RULH = 24, NROWS = HI - LO + 1, HANDLE = 18, MAXSTEPS = MAXBARS * STEPS;
  let COLW = clamp(S.ui.rx || 42, 16, 140), ROWH2 = clamp(S.ui.ry || 26, 14, 60);
  let tool = 'pencil', slide = false, len = OPT.snap, snap = OPT.snap, lastVel = 0.8, chord = 0, clip = [];
  const CHORDS = [['Acorde', []], ['Mayor', [4, 7]], ['Menor', [3, 7]], ['7ma', [4, 7, 10]], ['Min7', [3, 7, 10]], ['Sus4', [5, 7]]];
  const sel = new Set();                                              // notas seleccionadas
  /* escala: S.ui.scale = { root: 0..11 (C=0), type: 'off'|'maj'|'min', snap: bool } */
  const SCALES = { maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10], dor: [0, 2, 3, 5, 7, 9, 10], phr: [0, 1, 3, 5, 7, 8, 10], lyd: [0, 2, 4, 6, 7, 9, 11], mix: [0, 2, 4, 5, 7, 9, 10],
    loc: [0, 1, 3, 5, 6, 8, 10], hmin: [0, 2, 3, 5, 7, 8, 11], mmin: [0, 2, 3, 5, 7, 9, 11], pmaj: [0, 2, 4, 7, 9], pmin: [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10] };
  const SCALE_NAMES = { maj: 'Mayor', min: 'Menor', dor: 'Dórica', phr: 'Frigia', lyd: 'Lidia', mix: 'Mixolidia', loc: 'Locria', hmin: 'Menor armónica', mmin: 'Menor melódica', pmaj: 'Pentatónica mayor', pmin: 'Pentatónica menor', blues: 'Blues' };
  function detectScale(list) {                         // histograma de alturas (por duración y velocity) → escala/tonalidad más parecida
    const hist = new Array(12).fill(0); let tot = 0;
    for (const n of list) { const w = Math.max(0.25, n.l) * (0.5 + (n.v == null ? 0.8 : n.v) * 0.5); hist[((n.p % 12) + 12) % 12] += w; tot += w; }
    if (!tot) return [];
    const res = [];
    for (let r = 0; r < 12; r++) for (const k in SCALES) {
      const set = new Set(SCALES[k].map(x => (x + r) % 12)); let inn = 0; for (let pc = 0; pc < 12; pc++) if (set.has(pc)) inn += hist[pc];
      const tonic = hist[r] / tot, fifth = hist[(r + 7) % 12] / tot, third = Math.max(hist[(r + 3) % 12], hist[(r + 4) % 12]) / tot;
      const pen = k === 'maj' || k === 'min' ? 0 : 0.035 + (SCALES[k].length < 7 ? 0.02 : 0);   // a igualdad de ajuste se prefiere mayor/menor
      res.push({ root: r, type: k, fit: inn / tot, score: inn / tot + 0.25 * tonic + 0.1 * fifth + 0.08 * third - pen });
    }
    return res.sort((a, b) => b.score - a.score).slice(0, 4);
  }
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const sc = () => S.ui.scale || (S.ui.scale = { root: 0, type: 'off', snap: false });
  const scaleOn = () => sc().type !== 'off';
  const inScale = (p) => !scaleOn() || SCALES[sc().type].includes((((p - sc().root) % 12) + 12) % 12);
  function snapP(p) {                                                  // nota más cercana dentro de la escala
    if (!sc().snap || !scaleOn() || inScale(p)) return p;
    for (let d = 1; d < 12; d++) {
      if (p - d >= LO && inScale(p - d)) return p - d;
      if (p + d <= HI && inScale(p + d)) return p + d;
    }
    return p;
  }
  function stepP(p, d) {                                               // mover ±d (con snap: al siguiente grado)
    let q = p + d;
    if (Math.abs(d) === 1 && sc().snap && scaleOn()) while (q >= LO && q <= HI && !inScale(q)) q += d;
    return q;
  }
  const undoS = [], redoS = [];
  const snapArr = () => JSON.stringify(arr());
  const snapLen = (s0, sEnd) => Math.max(snap, (Math.floor(sEnd / snap) + 1) * snap - s0);
  const pat = S.patterns[S.cur];
  const arr = () => pat.notes[ch.id] || (pat.notes[ch.id] = []);
  const isBlack = (p) => [1, 3, 6, 8, 10].includes(p % 12);
  let nsteps = Math.max(2, patBars(pat) + 1) * STEPS;               // el contenido + un compás libre a la derecha

  /* --- estructura: esquina, regla, teclas y área de notas (sin celdas: las líneas son fondo) --- */
  const grid = h('div', { class: 'rgrid', style: '--h:' + (ch.hue || 200) });
  const ruler = h('div', { class: 'rrul2' });
  const keys = h('div', { class: 'rkeys' });
  for (let p = HI; p >= LO; p--) keys.append(h('div', { class: 'rkey' + (isBlack(p) ? ' blk' : ''), 'data-p': p }, p % 12 === 0 ? noteName(p) : ''));
  const stripes = h('div', { class: 'rstripes' });
  const ghostEl = h('div', { class: 'rghost' });
  const notesEl = h('div', { class: 'rnotes' });
  const band = h('div', { class: 'rband' });
  const area = h('div', { class: 'rarea' }, stripes, ghostEl, notesEl, band);
  grid.append(h('div', { class: 'rcorner' }), ruler, keys, area);
  const V = 'linear-gradient(to right,#5a6573 1px,transparent 1px),linear-gradient(to right,#39424d 1px,transparent 1px),linear-gradient(to right,#1a2026 1px,transparent 1px)';

  let draw = function () {
    ghostEl.innerHTML = '';                                   // notas fantasma: los otros canales del pattern, tenues y sin interacción
    if (S.ui.rollGhost) for (const o of S.channels) {
      if (o.id === ch.id) continue;
      for (const n of (pat.notes[o.id] || [])) if (n.p >= LO && n.p <= HI)
        ghostEl.append(h('div', { class: 'rgn', style: `left:${n.s * COLW}px;top:${(HI - n.p) * ROWH2}px;width:${n.l * COLW - 1}px;height:${ROWH2 - 1}px;--h:${o.hue || 200}` }));
    }
    notesEl.innerHTML = '';
    for (const n of arr()) {
      if (n.p < LO || n.p > HI) continue;
      notesEl.append(h('div', { class: 'rn' + (n.sl ? ' sl' : '') + (n.g ? ' grp' : '') + (sel.has(n) ? ' sel' : ''),
        style: `left:${n.s * COLW}px;top:${(HI - n.p) * ROWH2}px;width:${n.l * COLW - 1}px;height:${ROWH2 - 1}px;opacity:${0.45 + 0.55 * (n.v == null ? 0.8 : n.v)}` },
        (n.sl ? '↗ ' : '') + noteName(n.p)));
    }
  };
  function layout() {
    const w = nsteps * COLW, ht = NROWS * ROWH2;
    grid.style.setProperty('--rh', ROWH2 + 'px');
    area.style.width = w + 'px'; area.style.height = ht + 'px';
    const fine = snap < 1;                                              // con snap fino se dibuja también la grilla de 1/32 o 1/64
    area.style.backgroundImage = V + (fine ? ',linear-gradient(to right,#161c22 1px,transparent 1px)' : '') + ',linear-gradient(to bottom,#1a2026 1px,transparent 1px)';
    area.style.backgroundSize = `${16 * COLW}px 100%,${4 * COLW}px 100%,${COLW}px 100%,${fine ? COLW * snap + 'px 100%,' : ''}100% ${ROWH2}px`;
    ruler.style.width = w + 'px';
    ruler.style.backgroundImage = V;
    ruler.style.backgroundSize = `${16 * COLW}px 100%,${4 * COLW}px 100%,${COLW}px 100%`;
    keys.style.height = ht + 'px';
    ruler.innerHTML = '';
    for (let s = 0; s < nsteps; s += 4) {
      const bar = s % 16 === 0;
      ruler.append(h('span', { class: 'rl' + (bar ? ' b' : ''), style: `left:${s * COLW + 4}px` }, bar ? String(s / 16 + 1) : String((s % 16) / 4 + 1)));
    }
    paintRows();
    draw();
  }
  const _draw0 = draw;
  function paintRows() {
    stripes.innerHTML = '';
    const on = scaleOn();
    for (let p = HI; p >= LO; p--) {
      const cls = on ? (inScale(p) ? ((p - sc().root) % 12 === 0 ? 'in root' : 'in') : 'out') : (isBlack(p) ? 'out0' : '');
      if (cls) stripes.append(h('div', { class: cls, style: `top:${(HI - p) * ROWH2}px;height:${ROWH2}px` }));
    }
    keys.querySelectorAll('.rkey').forEach(k => {
      const p = +k.dataset.p;
      k.classList.toggle('outsc', on && !inScale(p));
      k.classList.toggle('rootsc', on && inScale(p) && (((p - sc().root) % 12) + 12) % 12 === 0);
    });
  }
  // el pattern crece solo: siempre queda un compás libre después de la última nota
  function fit() {
    const want = Math.min(MAXBARS + 1, Math.max(2, patBars(pat) + 1)) * STEPS;
    if (want > nsteps) { nsteps = want; layout(); } else draw();
  }

  /* --- coordenadas -> celda (s = paso, p = altura); sin tope a la derecha al arrastrar --- */
  function cellAt(e, free) {
    const r = area.getBoundingClientRect();
    let x = e.clientX - r.left, y = e.clientY - r.top;
    if (!free && (x < 0 || y < 0 || x >= nsteps * COLW || y >= NROWS * ROWH2)) return null;
    x = Math.max(0, x); y = clamp(y, 0, NROWS * ROWH2 - 1);
    return { s: Math.min(MAXSTEPS - 1, Math.floor(x / COLW)), sf: Math.min(MAXSTEPS - 1e-3, x / COLW), p: HI - Math.floor(y / ROWH2), x };
  }
  const noteAt = (s, p) => arr().find(n => n.p === p && s >= n.s && s < n.s + n.l);
  function setLen(n, l) { n.l = clamp(l, 0.25, MAXSTEPS - n.s); len = n.l; fit(); }
  function place(s, p) {
    const n = { s, p, l: Math.min(Math.max(len, snap), MAXSTEPS - s), v: lastVel };
    if (slide) n.sl = true;
    arr().push(n); prevEdit(ch, p);
    for (const iv of CHORDS[chord][1]) if (p + iv <= HI) arr().push({ s, p: p + iv, l: n.l, v: lastVel });
    fit();
    return n;
  }
  function eraseAt(c) {
    const a = arr(), keep = a.filter(n => !(n.p === c.p && c.sf >= n.s && c.sf < n.s + n.l));
    if (keep.length !== a.length) { pat.notes[ch.id] = keep; fit(); }
  }

  /* --- gestos: lápiz / borrar; dos dedos = desplazar y pellizcar (touchNav) --- */
  const wrap = h('div', { class: 'rwrap' }, grid);
  const ptrs = new Map();
  let op = null, lastE = null, auto = 0;
  function dragUpdate(e) {
    if (!op) return;
    if (op.type === 'pan') { wrap.scrollLeft = op.sl - (e.clientX - op.x); wrap.scrollTop = op.st - (e.clientY - op.y); return; }
    const c = cellAt(e, true);
    if (op.type === 'new') {
      if (!op.note && Math.abs(e.clientX - op.x0) > 6) op.note = place(op.s, op.p);
      if (op.note) setLen(op.note, snapLen(op.s, c.sf));
    } else if (op.type === 'resize') { op.moved = true; setLen(op.n, snapLen(op.n.s, c.sf)); }
    else if (op.type === 'move') {
      let ds = Math.round((c.sf - op.s0) / snap) * snap, dp = c.p - op.p0;
      dp = snapP(op.orig[0].p + dp) - op.orig[0].p;
      for (const o of op.orig) {
        ds = clamp(ds, -o.s, MAXSTEPS - o.l - o.s); dp = clamp(dp, LO - o.p, HI - o.p);
      }
      if (ds !== op.ds || dp !== op.dp) {
        op.moved = true; op.ds = ds; op.dp = dp;
        for (const o of op.orig) { o.n.s = o.s + ds; o.n.p = o.p + dp; }
        if (dp !== op.lastP) { op.lastP = dp; prevEdit(ch, op.orig[0].n.p); }
        fit();
      }
    } else if (op.type === 'band') {
      const r = area.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      op.x1 = x; op.y1 = y; op.moved = true;
      Object.assign(band.style, { display: 'block', left: Math.min(op.x0, x) + 'px', top: Math.min(op.y0, y) + 'px',
        width: Math.abs(x - op.x0) + 'px', height: Math.abs(y - op.y0) + 'px' });
    }
  }
  // al arrastrar cerca del borde, la vista avanza sola para poder seguir alargando la nota
  function stopAuto() { clearInterval(auto); auto = 0; }
  function startAuto() {
    stopAuto();
    auto = setInterval(() => {
      if (!op || !lastE) return stopAuto();
      const r = wrap.getBoundingClientRect();
      if (lastE.clientX > r.right - 48) { wrap.scrollLeft += 14; dragUpdate(lastE); }
      else if (lastE.clientX < r.left + KEYW + 24 && wrap.scrollLeft > 0) { wrap.scrollLeft -= 14; dragUpdate(lastE); }
    }, 30);
  }
  grid.addEventListener('contextmenu', (e) => e.preventDefault());
  grid.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.rkey,.rrul2,.rcorner')) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size >= 2) { op = null; stopAuto(); return; }          // segundo dedo: pellizco / desplazar (lo maneja touchNav)
    const c = cellAt(e); if (!c) return;
    try { grid.setPointerCapture(e.pointerId); } catch (_) {}
    lastE = { clientX: e.clientX, clientY: e.clientY };
    if (tool === 'hand') { op = { type: 'pan', x: e.clientX, y: e.clientY, sl: wrap.scrollLeft, st: wrap.scrollTop }; wrap.style.cursor = 'grabbing'; return; }
    if (tool === 'erase' || (e.pointerType === 'mouse' && e.button === 2)) { op = { type: 'erase', before: snapArr() }; eraseAt(c); return; }
    const n = noteAt(c.sf, c.p);
    if (tool === 'select') {
      if (n && c.x >= (n.s + n.l) * COLW - HANDLE) op = { type: 'resize', n };
      else if (n) {
        if (!sel.has(n)) { sel.clear(); sel.add(n); if (n.g) arr().forEach(m => { if (m.g === n.g) sel.add(m); }); draw(); updSel(); }      // un grupo se selecciona entero
        op = { type: 'move', s0: c.sf, p0: c.p, ds: 0, dp: 0, lastP: 0, orig: [...sel].map(m => ({ n: m, s: m.s, p: m.p, l: m.l })) };
        prevEdit(ch, n.p);
      } else {
        const r = area.getBoundingClientRect();
        op = { type: 'band', x0: e.clientX - r.left, y0: e.clientY - r.top, x1: 0, y1: 0 };
      }
    } else if (n) op = { type: c.x >= (n.s + n.l) * COLW - HANDLE ? 'resize' : 'tap', n };
    else op = { type: 'new', s: Math.floor(c.sf / snap + 1e-9) * snap, p: snapP(c.p), x0: e.clientX, note: null };
    op.before = snapArr();
    if (op.type !== 'tap' && op.type !== 'band') startAuto();
  });
  grid.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size >= 2 || !op) return;
    lastE = { clientX: e.clientX, clientY: e.clientY };
    if (op.type === 'erase') { eraseAt(cellAt(e, true)); return; }
    dragUpdate(e);
  });
  const end = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    stopAuto();
    if (op && op.type === 'pan') { op = null; if (tool === 'hand') wrap.style.cursor = 'grab'; return; }
    if (op && op.type === 'band') {
      band.style.display = 'none';
      if (e.type === 'pointerup') {
        if (!op.moved) { if (sel.size) { sel.clear(); draw(); updSel(); } }
        else {
          const x0 = Math.min(op.x0, op.x1), x1 = Math.max(op.x0, op.x1), y0 = Math.min(op.y0, op.y1), y1 = Math.max(op.y0, op.y1);
          sel.clear();
          for (const n of arr()) {
            const nx0 = n.s * COLW, nx1 = (n.s + n.l) * COLW, ny0 = (HI - n.p) * ROWH2, ny1 = ny0 + ROWH2;
            if (nx1 > x0 && nx0 < x1 && ny1 > y0 && ny0 < y1) sel.add(n);
          }
          draw(); updSel();
        }
      }
      op = null; return;
    }
    if (op && op.before !== undefined && snapArr() !== op.before) { undoS.push(op.before); if (undoS.length > 80) undoS.shift(); redoS.length = 0; updSel(); }
    if (op && e.type === 'pointerup') {
      if (op.type === 'new' && !op.note) place(op.s, op.p);
      else if (op.type === 'tap' || (op.type === 'resize' && !op.moved)) {
        if (slide) { if (op.n.sl) delete op.n.sl; else op.n.sl = true; draw(); }   // convertir nota <-> slide
        else prevEdit(ch, op.n.p);
      }
      save();
    }
    op = null;
  };
  grid.addEventListener('click', (e) => { const k = e.target.closest('.rkey'); if (k) preview(ch, +k.dataset.p); });
  touchNav(wrap, {
    getZ: () => ({ x: COLW, y: ROWH2 }),
    setZ: (x, y) => { COLW = x; ROWH2 = y; layout(); },
    minX: 16, maxX: 140, minY: 14, maxY: 60, fixedLeft: KEYW, fixedTop: RULH,
    dragStart: (e) => !e.target.closest('.rarea'),
    onEnd: () => { S.ui.rx = Math.round(COLW); S.ui.ry = Math.round(ROWH2); save(); }
  });
  grid.addEventListener('pointerup', end);
  grid.addEventListener('pointercancel', end);

  /* --- barra de herramientas (arriba a la izquierda, como en FL) --- */
  const hintTxt = h('span', {});
  const hint = h('div', { class: 'rhint' }, hintTxt,
    h('button', { class: 'hx', 'aria-label': 'Quitar ayuda', onclick: () => { S.ui.rollHint = false; hint.classList.remove('show'); applyRoll(); save(); } }, '✕'));
  let hintTm = 0;
  const showHint = (force) => {                      // la ayuda aparece unos segundos como globo sobre la grilla y se esconde sola
    if (!force && S.ui.rollHint === false) return;
    hint.classList.add('show'); clearTimeout(hintTm); hintTm = setTimeout(() => hint.classList.remove('show'), 5000);
  };
  const setHint = () => {
    hintTxt.textContent = (tool === 'pencil'
      ? 'Lápiz: tocá para poner una nota; arrastrá hacia los lados para darle largo, o arrastrá el borde derecho de una nota para cambiarle el tamaño.'
      : tool === 'select'
        ? 'Seleccionar: arrastrá en vacío para marcar con un rectángulo; arrastrá una nota marcada para moverla (todas juntas). Abajo: duplicar, transponer, borrar.'
        : tool === 'hand' ? 'Mano: arrastrá para desplazarte por el piano roll sin tocar las notas.'
        : 'Borrar: tocá o arrastrá sobre las notas para eliminarlas.')
      + (slide ? ' Slide activo: las notas nuevas se deslizan desde la nota que suena (tocá una nota para convertirla).' : '')
      + ' El pattern crece solo: no tiene límite de largo. Dos dedos: desplazar y pellizcar para hacer zoom.';
    if (typeof showHint === 'function') showHint();
  };
  const bPencil = h('button', { class: 'rtool on', 'aria-label': 'Lápiz', html: ICON_PENCIL });
  const bErase = h('button', { class: 'rtool', 'aria-label': 'Borrar', html: ICON_ERASER });
  const bSelT = h('button', { class: 'rtool', 'aria-label': 'Seleccionar', html: ICON_SELECT });
  const bHandT = h('button', { class: 'rtool', 'aria-label': 'Mano', html: ICON_HAND });
  const pick = (t) => { tool = t; bPencil.classList.toggle('on', t === 'pencil'); bErase.classList.toggle('on', t === 'erase'); bSelT.classList.toggle('on', t === 'select'); bHandT.classList.toggle('on', t === 'hand'); wrap.style.cursor = t === 'hand' ? 'grab' : ''; setHint(); };
  bPencil.onclick = () => pick('pencil'); bErase.onclick = () => pick('erase'); bSelT.onclick = () => pick('select'); bHandT.onclick = () => pick('hand');
  const bVel = h('button', { class: 'rchip on', 'aria-label': 'Mostrar u ocultar velocidad', onclick: () => { S.ui.rollVel = S.ui.rollVel === false; applyRoll(); save(); } }, 'Vel');
  const bRow3 = h('button', { class: 'rchip on', 'aria-label': 'Mostrar u ocultar acciones de selección', onclick: () => { S.ui.rollRow3 = S.ui.rollRow3 === false; applyRoll(); save(); } }, 'Acciones');
  const bGhost = h('button', { class: 'rchip', 'aria-label': 'Notas fantasma de otros canales', onclick: () => { S.ui.rollGhost = !S.ui.rollGhost; applyRoll(); draw(); save(); } }, 'Fantasma');
  const bHelp = h('button', { class: 'rchip', 'aria-label': 'Mostrar ayuda', onclick: () => { S.ui.rollHint = true; save(); showHint(true); } }, '?');
  const bSlide = h('button', { class: 'rchip', onclick: () => { slide = !slide; bSlide.classList.toggle('on', slide); setHint(); } }, '↗ SLIDE');
  setHint();
  /* --- snap, deshacer y acciones sobre la selección --- */
  function pushUndo() { undoS.push(snapArr()); redoS.length = 0; }
  function restore(json) { pat.notes[ch.id] = JSON.parse(json); sel.clear(); fit(); save(); updSel(); }
  function undo() { if (!undoS.length) return; redoS.push(snapArr()); restore(undoS.pop()); }
  function redo() { if (!redoS.length) return; undoS.push(snapArr()); restore(redoS.pop()); }
  const act = (fn) => () => { if (!sel.size) return; pushUndo(); fn([...sel]); fit(); save(); updSel(); };
  function selectAll() { sel.clear(); arr().forEach(n => sel.add(n)); draw(); updSel(); }
  const shift = (d) => act((ns) => {
    const tg = ns.map(n => stepP(n.p, d));
    if (tg.some(p => p < LO || p > HI)) return;
    ns.forEach((n, i) => { n.p = tg[i]; }); prevEdit(ch, ns[0].p);
  });
  const dup = act((ns) => {
    const a = Math.min(...ns.map(n => n.s)), b = Math.max(...ns.map(n => n.s + n.l));
    const span = Math.ceil((b - a) / snap) * snap, copies = [];
    const gm = new Map(); let g0 = nextG();
    for (const n of ns) if (n.s + span + n.l <= MAXSTEPS) { const c2 = Object.assign({}, n, { s: n.s + span }); if (c2.g) { if (!gm.has(c2.g)) gm.set(c2.g, g0++); c2.g = gm.get(c2.g); } copies.push(c2); }
    sel.clear(); copies.forEach(n => { arr().push(n); sel.add(n); });
  });
  const copy = () => { if (!sel.size) return; const ns = [...sel], a = Math.min(...ns.map(n => n.s)); clip = ns.map(n => Object.assign({}, n, { s: n.s - a })); flash('Copiado: ' + clip.length + ' notas'); };
  const cut = () => { copy(); del(); };
  const paste = () => {
    if (!clip.length) return; pushUndo();
    const a = Math.round(wrap.scrollLeft / COLW / snap) * snap; sel.clear();
    const gm = new Map(); let g0 = nextG();
    for (const c of clip) if (a + c.s + c.l <= MAXSTEPS) { const n = Object.assign({}, c, { s: a + c.s }); if (n.g) { if (!gm.has(n.g)) gm.set(n.g, g0++); n.g = gm.get(n.g); } arr().push(n); sel.add(n); }
    fit(); save(); updSel();
  };
  const target = (fn) => () => { const ns = sel.size ? [...sel] : arr(); if (!ns.length) return; pushUndo(); fn(ns); fit(); save(); updSel(); };
  const quant = target((ns) => ns.forEach(n => { n.s = clamp(Math.round(n.s / snap) * snap, 0, MAXSTEPS - n.l); }));
  const legato = target((ns) => { const a = arr().slice().sort((x, y) => x.s - y.s); ns.forEach(n => { const nx = a.find(m => m.s > n.s && m.p === n.p); if (nx) n.l = nx.s - n.s; }); });
  const reverse = target((ns) => { const a = Math.min(...ns.map(n => n.s)), b = Math.max(...ns.map(n => n.s + n.l)); ns.forEach(n => { n.s = a + b - n.s - n.l; }); });
  const flip = target((ns) => { const a = Math.min(...ns.map(n => n.p)), b = Math.max(...ns.map(n => n.p)); ns.forEach(n => { n.p = a + b - n.p; }); });
  const humanize = target((ns) => ns.forEach(n => { n.v = clamp((n.v == null ? 0.8 : n.v) + (Math.random() - 0.5) * 0.3, 0.1, 1); }));
  const chop = target((ns) => { ns.slice().forEach(n => { if (n.l >= 2 * snap) { const h2 = Math.floor(n.l / 2 / snap) * snap || snap; const b = Object.assign({}, n, { s: n.s + h2, l: n.l - h2 }); n.l = h2; arr().push(b); if (sel.has(n)) sel.add(b); } }); });
  const ARP = { pat: [['up', 'Arriba'], ['down', 'Abajo'], ['ud', 'Sube y baja'], ['rnd', 'Aleatorio']], rate: [[1, '1/16'], [2, '1/8'], [4, '1/4']] };
  const arpApply = target((ns) => {                                   // convierte cada acorde (notas que empiezan juntas) en una secuencia arpegiada
    const A = Object.assign({ pat: 'up', rate: 1, oct: 1, gate: 0.9 }, S.ui.arp || {}), groups = new Map();
    for (const n of ns) { const k = n.s + ':' + n.l; (groups.get(k) || groups.set(k, []).get(k)).push(n); }
    let made = 0;
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      const base = g.map(n => n.p).sort((a, b) => a - b), pitches = []; for (let o = 0; o < A.oct; o++) base.forEach(x => pitches.push(x + 12 * o));
      let seq = pitches.slice(); if (A.pat === 'down') seq.reverse(); else if (A.pat === 'ud') seq = pitches.concat(pitches.slice(1, -1).reverse());
      const s0 = g[0].s, L = g[0].l, vel = g[0].v, cnt = Math.max(1, Math.floor(L / A.rate)), nl = Math.max(1, Math.round(A.rate * A.gate));
      pat.notes[ch.id] = arr().filter(n => !g.includes(n)); g.forEach(n => sel.delete(n));
      for (let k = 0; k < cnt; k++) { const pp = A.pat === 'rnd' ? pitches[Math.floor(Math.random() * pitches.length)] : seq[k % seq.length]; const nn = { s: s0 + k * A.rate, p: pp, l: nl, v: vel }; arr().push(nn); sel.add(nn); }
      made++;
    }
    if (!made) flash('Seleccioná un acorde: notas que empiecen juntas (usá el botón Acorde para ponerlos)');
  });
  const arpOpen = () => {
    const A = S.ui.arp = Object.assign({ pat: 'up', rate: 1, oct: 1, gate: 0.9 }, S.ui.arp || {});
    const grp = (title, key, opts) => { const bs = opts.map(([v, t]) => h('button', { class: 'rchip' + (A[key] === v ? ' on' : ''), onclick: () => { A[key] = v; bs.forEach((b, k) => b.classList.toggle('on', opts[k][0] === v)); save(); } }, t)); return [h('small', {}, title), h('div', { class: 'srow' }, bs)]; };
    const sh2 = sheet('Arpegiador', h('div', { class: 'scalebox' }, ...grp('Patrón', 'pat', ARP.pat), ...grp('Velocidad', 'rate', ARP.rate), ...grp('Octavas', 'oct', [[1, '1'], [2, '2'], [3, '3']]), ...grp('Largo de cada nota', 'gate', [[0.5, 'Corto'], [0.9, 'Normal'], [1, 'Legato']]),
      h('small', {}, 'Se aplica a los acordes seleccionados (o a todo el pattern si no hay selección): cada acorde se reemplaza por una secuencia de notas.'),
      h('div', { class: 'srow' }, h('button', { class: 'rchip on', onclick: () => { sh2.close(); arpApply(); } }, 'Aplicar'))));
  };
  const nextG = () => arr().reduce((m, n) => Math.max(m, n.g || 0), 0) + 1;
  const group = act((ns) => { if (ns.length < 2) { flash('Seleccioná al menos 2 notas para agrupar'); return; } const g = nextG(); ns.forEach(n => { n.g = g; }); flash('Grupo creado: ' + ns.length + ' notas se mueven juntas'); });
  const ungroup = act((ns) => { ns.forEach(n => { delete n.g; }); });
  const del = act((ns) => { pat.notes[ch.id] = arr().filter(n => !sel.has(n)); sel.clear(); });
  const snapSel = h('select', { class: 'rsnap', 'aria-label': 'Snap (cuadrícula)',
    onchange: (e) => { snap = +e.target.value; len = snap; layout(); } },
    [['0.25', 'Snap 1/64'], ['0.5', 'Snap 1/32'], ['1', 'Snap 1/16'], ['2', 'Snap 1/8'], ['4', 'Snap 1/4'], ['8', 'Snap 1/2'], ['16', 'Snap compás']].map(([v, t]) => h('option', { value: v }, t)));
  snapSel.value = String(snap);
  const bScale = h('button', { class: 'rchip', 'aria-label': 'Escala', onclick: () => openScale() }, 'Escala');
  const bScSnap = h('button', { class: 'rchip', 'aria-label': 'Scale snap', onclick: () => { sc().snap = !sc().snap; save(); updScale(); } }, 'Scale snap');
  function updScale() {
    const c = sc();
    bScale.textContent = scaleOn() ? NOTE_NAMES[c.root] + ' ' + (SCALE_NAMES[c.type] || '').toLowerCase() : 'Escala';
    bScale.classList.toggle('on', scaleOn());
    bScSnap.classList.toggle('on', !!c.snap);
    bScSnap.disabled = !scaleOn();
  }
  function openScale() {
    const rootBtns = NOTE_NAMES.map((n, i) => h('button', { class: 'rchip' + (sc().root === i ? ' on' : ''), onclick: () => { sc().root = i; if (!scaleOn()) sc().type = 'maj'; refresh(); } }, n));
    const typeBtns = [['off', 'Sin escala'], ...Object.entries(SCALE_NAMES)].map(([v, t]) =>
      h('button', { class: 'rchip' + (sc().type === v ? ' on' : ''), onclick: () => { sc().type = v; refresh(); } }, t));
    const detOut = h('div', { class: 'srow detout' });
    const detBtn = h('button', { class: 'rchip det', onclick: () => {
      const r = detectScale(arr().slice()); detOut.innerHTML = '';
      if (!r.length) { detOut.append(h('small', {}, 'No hay notas en este pattern para analizar.')); return; }
      r.forEach((c, i) => detOut.append(h('button', { class: 'rchip' + (i === 0 ? ' on' : ''), onclick: () => { sc().root = c.root; sc().type = c.type; refresh(); } },
        NOTE_NAMES[c.root] + ' ' + SCALE_NAMES[c.type].toLowerCase() + ' · ' + Math.round(c.fit * 100) + '%')));
      detOut.append(h('small', {}, 'Tocá una opción para aplicarla (la primera es la más parecida).'));
    } }, '🔍 Detectar escala');
    const snapBtn = h('button', { class: 'rchip' + (sc().snap ? ' on' : ''), onclick: () => { sc().snap = !sc().snap; refresh(); } }, 'Scale snap: ' + (sc().snap ? 'sí' : 'no'));
    const box = h('div', { class: 'scalebox' },
      h('small', {}, 'Tonalidad'), h('div', { class: 'srow roots' }, rootBtns),
      h('small', {}, 'Escala'), h('div', { class: 'srow' }, typeBtns),
      h('small', {}, 'Detectar escala'), h('div', { class: 'srow' }, detBtn), detOut,
      h('small', {}, 'Las notas de la escala se ven más brillantes y las de afuera más oscuras. Scale snap hace que las notas que ponés o movés caigan dentro de la escala.'),
      h('div', { class: 'srow' }, snapBtn));
    const sh2 = sheet('Escala', box);
    function refresh() { save(); paintRows(); updScale(); sh2.close(); openScale(); }
  }
  const bChord = h('button', { class: 'rchip', 'aria-label': 'Acordes', onclick: () => { chord = (chord + 1) % CHORDS.length; bChord.textContent = CHORDS[chord][0]; bChord.classList.toggle('on', !!chord); } }, 'Acorde');
  const bUndo = h('button', { class: 'rchip', 'aria-label': 'Deshacer', onclick: undo }, '↶');
  const bRedo = h('button', { class: 'rchip', 'aria-label': 'Rehacer', onclick: redo }, '↷');
  const selBtns = [['Todo', selectAll, false], ['Copiar', copy, true], ['Cortar', cut, true], ['Pegar', paste, false], ['Quantize', quant, false], ['Legato', legato, false], ['Invertir ↔', reverse, false], ['Voltear ↕', flip, false], ['Arpegio', arpOpen, false], ['Agrupar', group, true], ['Desagrupar', ungroup, true], ['Humanizar', humanize, false], ['Cortar ½', chop, false], ['Dup', dup, true], ['+1', shift(1), true], ['−1', shift(-1), true],
    ['+12', shift(12), true], ['−12', shift(-12), true], ['Supr', del, true]]
    .map(([t, fn, needs]) => { const b = h('button', { class: 'rchip', onclick: fn }, t); b.dataset.needs = needs ? '1' : ''; return b; });
  function updSel() {
    bUndo.disabled = !undoS.length; bRedo.disabled = !redoS.length;
    selBtns.forEach(b => { b.disabled = !!b.dataset.needs && !sel.size; });
  }
  updScale();
  const sep = () => h('span', { class: 'rsep' });
  const bRPlay = h('button', { class: 'rplay' + (playing ? ' on' : ''), 'aria-label': 'Reproducir / pausa', onclick: () => (playing ? pause() : play()) }, playing ? '❚❚' : '▶');
  const bRStop = h('button', { 'aria-label': 'Detener', onclick: stop }, '■');
  const bClear = h('button', { onclick: async () => {
    if (!OPT.confirm || await dialog({ title: 'Borrar notas', text: 'Se borran todas las notas de este canal en ' + pat.name + '.', ok: 'Borrar' })) { pushUndo(); pat.notes[ch.id] = []; sel.clear(); fit(); save(); updSel(); }
  } }, 'Limpiar');
  /* una sola fila: las 4 herramientas quedan fijas a la izquierda y el resto se desplaza con el dedo */
  const bar = h('div', { class: 'rbar rbar2 rmain' },
    h('div', { class: 'rtools' }, bRPlay, bRStop, bPencil, bErase, bSelT, bHandT),
    bSlide, sep(), bUndo, bRedo, sep(), snapSel, sep(), bChord, bScale, bScSnap, sep(), bVel, bRow3, bGhost, bHelp, bClear);
  const bar3 = h('div', { class: 'rbar rbar2 racc' }, selBtns);
  const ropts = h('div', { class: 'ropts' }, bar, bar3);
  function applyRoll() {
    ropts.style.display = S.ui.roll === false ? 'none' : '';
    bar3.style.display = S.ui.rollRow3 === false ? 'none' : '';
    bRow3.classList.toggle('on', S.ui.rollRow3 !== false);
    vlane.style.display = S.ui.rollVel === false ? 'none' : '';
    bVel.classList.toggle('on', S.ui.rollVel !== false);
    bGhost.classList.toggle('on', !!S.ui.rollGhost);
  }
  const bOpts = optsButton(() => S.ui.roll !== false, () => { S.ui.roll = S.ui.roll === false; applyRoll(); }, 'Mostrar u ocultar herramientas');
  /* barras para moverse por el pattern: arriba y abajo (tiempo) y a la derecha (notas) */
  const mkBar = (vert) => {
    const thumb = h('div', { class: 'sthumb' }), bar = h('div', { class: 'sbar ' + (vert ? 'v' : 'hz') }, thumb);
    const dim = () => vert
      ? { view: wrap.clientHeight, all: wrap.scrollHeight, pos: wrap.scrollTop, len: bar.clientHeight }
      : { view: wrap.clientWidth, all: wrap.scrollWidth, pos: wrap.scrollLeft, len: bar.clientWidth };
    const upd = () => {
      const d = dim(), tl = Math.max(36, d.len * d.view / Math.max(1, d.all));
      const room = Math.max(0, d.len - tl), maxS = Math.max(1, d.all - d.view);
      thumb.style[vert ? 'height' : 'width'] = tl + 'px';
      thumb.style[vert ? 'top' : 'left'] = (room * d.pos / maxS) + 'px';
      bar.classList.toggle('off', d.all <= d.view + 1);
    };
    const setPos = (px) => {
      const d = dim(), tl = Math.max(36, d.len * d.view / Math.max(1, d.all)), room = Math.max(1, d.len - tl);
      const v = clamp(px, 0, room) / room * (d.all - d.view);
      if (vert) wrap.scrollTop = v; else wrap.scrollLeft = v;
    };
    let off = 0;
    bar.addEventListener('pointerdown', (e) => {
      bar.setPointerCapture(e.pointerId);
      const r = bar.getBoundingClientRect(), t = thumb.getBoundingClientRect();
      const p = vert ? e.clientY - r.top : e.clientX - r.left, ts = vert ? t.top - r.top : t.left - r.left, tl = vert ? t.height : t.width;
      off = (p >= ts && p <= ts + tl) ? p - ts : tl / 2;     // tocar fuera del control salta hasta ahí
      setPos(p - off);
    });
    bar.addEventListener('pointermove', (e) => {
      if (!bar.hasPointerCapture(e.pointerId)) return;
      const r = bar.getBoundingClientRect(); setPos((vert ? e.clientY - r.top : e.clientX - r.left) - off);
    });
    return { bar, upd };
  };
  const bars = [mkBar(false), mkBar(true)];
  const updBars = () => bars.forEach(b => b.upd());
  wrap.addEventListener('scroll', updBars, { passive: true });
  if (window.ResizeObserver) { const ro = new ResizeObserver(updBars); ro.observe(wrap); ro.observe(grid); }
  function onKey(e) {
    if (/INPUT|SELECT|TEXTAREA/.test((e.target.tagName || ''))) return;
    const k = e.key.toLowerCase(), m = e.ctrlKey || e.metaKey;
    if (m && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (m && k === 'y') { e.preventDefault(); redo(); }
    else if (m && k === 'a') { e.preventDefault(); selectAll(); }
    else if (m && k === 'd') { e.preventDefault(); dup(); }
    else if (m && k === 'c') { e.preventDefault(); copy(); }
    else if (m && k === 'x') { e.preventDefault(); cut(); }
    else if (m && k === 'v') { e.preventDefault(); paste(); }
    else if (m && k === 'q') { e.preventDefault(); quant(); }
    else if (k === 'delete' || k === 'backspace') { e.preventDefault(); del(); }
    else if (k === 'arrowup') { e.preventDefault(); shift(e.shiftKey ? 12 : 1)(); }
    else if (k === 'arrowdown') { e.preventDefault(); shift(e.shiftKey ? -12 : -1)(); }
  }
  updSel();
  const vin = h('div', { class: 'vlin' }), vlane = h('div', { class: 'vlane' }, h('span', { class: 'vlbl' }, 'Velocidad'), vin);
  function drawVel() {
    vin.innerHTML = ''; vin.style.width = (KEYW + nsteps * COLW) + 'px';
    for (const n of arr()) { const v = n.v == null ? 0.8 : n.v;
      vin.append(h('div', { class: 'vb' + (sel.has(n) ? ' sel' : ''), style: `left:${KEYW + n.s * COLW + 1}px;width:${Math.max(5, Math.min(COLW - 2, 14))}px;height:${Math.round(v * 100)}%;--h:${ch.hue || 200}` })); }
    vlane.scrollLeft = wrap.scrollLeft;
  }
  let vdrag = false;
  const vset = (e) => {
    const r = vlane.getBoundingClientRect(), x = e.clientX - r.left + vlane.scrollLeft - KEYW, v = clamp(1 - (e.clientY - r.top - 14) / Math.max(1, r.height - 18), 0.05, 1);
    const hit = arr().filter(n => x >= n.s * COLW - 2 && x <= n.s * COLW + 16);
    if (!hit.length) return; hit.forEach(n => { n.v = v; }); lastVel = v; drawVel(); draw();
  };
  vlane.addEventListener('pointerdown', (e) => { vdrag = true; vlane.setPointerCapture(e.pointerId); pushUndo(); vset(e); });
  vlane.addEventListener('pointermove', (e) => { if (vdrag) vset(e); });
  vlane.addEventListener('pointerup', () => { vdrag = false; save(); });
  wrap.addEventListener('scroll', () => { vlane.scrollLeft = wrap.scrollLeft; }, { passive: true });
  const _d1 = draw; draw = function () { _d1(); drawVel(); };
  applyRoll();
  wrap.addEventListener('pointerdown', () => hint.classList.remove('show'), true);          // la ayuda se va apenas empezás a tocar
  const mid = h('div', { class: 'rmid' }, wrap, bars[1].bar, hint);
  const body = h('div', { style: 'display:flex;flex-direction:column;flex:1;min-height:0;margin:-12px' }, ropts, mid, vlane, bars[0].bar);
  sheet('Piano roll · ' + ch.name + ' · ' + pat.name, body, { full: true, bodyStyle: 'padding:12px', onClose: () => { stopAuto(); document.removeEventListener('keydown', onKey); renderRack(); refreshClips(); }, actions: [bOpts] });
  document.addEventListener('keydown', onKey);
  layout();
  requestAnimationFrame(() => { const ns = arr().filter(n => n.p >= LO && n.p <= HI), top = ns.length ? Math.max(...ns.map(n => n.p)) + 4 : 76; wrap.scrollTop = Math.max(0, (HI - top) * ROWH2); updBars(); });
}

const ICON_ROLL = '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="6" y="7" width="7" height="3"/><rect x="11" y="13" width="7" height="3"/></svg>';
/* =============== Channel Rack =============== */
let rackBar = 0;                                // compás del pattern que muestran los 16 pasos del rack
function updateRackBar() {
  const n = patBars(S.patterns[S.cur]), top = Math.min(n, MAXBARS - 1);
  rackBar = clamp(rackBar, 0, top);
  $('#rbLbl').textContent = 'Compás ' + (rackBar + 1) + ' de ' + n + (rackBar >= n ? ' (nuevo)' : '');
  $('#rbPrev').disabled = rackBar <= 0;
  $('#rbNext').disabled = rackBar >= top;
}
$('#rbPrev').onclick = () => { rackBar--; renderRack(); };
$('#rbNext').onclick = () => { rackBar++; renderRack(); };
function chCard(ch) {
  const pat = S.patterns[S.cur];
  const card = h('div', { class: 'chcard ' + PLUGINS[ch.type].cls, style: '--chh:' + (ch.hue || 200) });
  card.append(h('div', { class: 'chhead' },
    h('button', { class: 'led' + (ch.mute ? '' : ' on'), 'aria-label': 'Silenciar',
      onclick: (e) => { ch.mute = !ch.mute; e.currentTarget.classList.toggle('on', !ch.mute); applyChannel(ch); save(); } }),
    h('button', { class: 'chname', onclick: () => openPlugin(ch) }, ch.name, h('small', {}, PLUGINS[ch.type].label)),
    h('button', { class: 'ibtn', 'aria-label': 'Piano roll', html: ICON_ROLL, onclick: () => openRoll(ch) }),
    h('button', { class: 'ibtn', 'aria-label': 'Quitar canal', onclick: async () => {
      if (!OPT.confirm || await dialog({ title: 'Quitar canal', text: '¿Quitar "' + ch.name + '" y sus notas?', ok: 'Quitar' })) removeChannel(ch);
    } }, '✕')));
  const steps = h('div', { class: 'steps' });
  const notes = () => pat.notes[ch.id] || (pat.notes[ch.id] = []);
  for (let s = 0; s < STEPS; s++) {
    const abs = rackBar * STEPS + s;
    const on = notes().some(n => n.s === abs);
    steps.append(h('button', {
      class: 'stp' + (on ? ' act' : '') + (Math.floor(s / 4) % 2 ? ' g' : ''), 'data-s': s, 'aria-label': 'Paso ' + (s + 1),
      onclick: (e) => {
        const a = notes(), b = e.currentTarget;
        if (a.some(n => n.s === abs)) { pat.notes[ch.id] = a.filter(n => n.s !== abs); b.classList.remove('act'); }
        else { a.push({ s: abs, p: ch.defPitch, l: 1 }); b.classList.add('act'); prevEdit(ch, ch.defPitch); }
        save(); updateRackBar(); refreshClips();
      }
    }));
  }
  card.append(steps);
  return card;
}
function renderRack() {
  const box = $('#rackList'); if (!box) return;
  updateRackBar();
  box.innerHTML = '';
  if (!S.channels.length) box.append(h('div', { class: 'empty' }, 'El Channel Rack está vacío.', h('br'), 'Tocá “Agregar plugin” para empezar.'));
  S.channels.forEach(ch => box.append(chCard(ch)));
}
$('#rackAdd').onclick = () => {
  const mk = (type) => h('button', { class: 'pitem', onclick: () => { s.close(); openPlugin(addChannel(type)); } },
    h('b', {}, PLUGINS[type].label), h('small', {}, PLUGINS[type].desc));
  const s = sheet('Agregar plugin', h('div', { class: 'plist' }, mk('sf2'), mk('osc3'), mk('violin'), mk('b808'), mk('sampler')));
};

/* =============== Mixer y Archivos (solo visual) =============== */
function buildMixer() { renderMixer(); }
function buildFilesDemo() {
  const f = (t) => h('div', { class: 'fi' }, t);
  const d = (t, kids, open) => h('details', open ? { open: '' } : {}, h('summary', {}, t), kids);
  $('#filesBody').append(
    h('input', { class: 'search', type: 'text', placeholder: 'Buscar archivos…' }),
    d('📁 Proyectos recientes', [f('Mi primera canción.flp'), f('Beat trap 140.flp'), f('Demo guitarra.flp')], true),
    d('📁 Packs', [d('Drums', [f('Kick 01.wav'), f('Snare 02.wav'), f('HiHat closed.wav'), f('Clap 03.wav')]), d('Bass', [f('808 long.wav'), f('Sub bass.wav')]), d('Vocales', [f('Vox chop 01.wav')])]),
    d('📁 Samples', [f('Percusión'), f('Efectos'), f('Loops')]),
    d('📁 My Soundfonts', [f('GeneralUser GS.sf2'), f('Piano.sf2')]),
    d('📁 Base de datos de plugins', [d('Generadores', [f('SF2 Player'), f('3x Osc')]), d('Efectos', [f('Reverb'), f('Delay'), f('Ecualizador')])]));
}

/* =============== Archivos: carpeta de trabajo real (solo en la app de Android) =============== */
const FS = () => window.AndroidFiles || null;
let fsRoot = null, fsPath = [];                       // carpeta elegida y ruta actual [{id,name}]
function fsLoadRoot() {
  const f = FS(); if (!f) return null;
  let r = null; try { const t = f.getRoot(); r = t ? JSON.parse(t) : null; } catch (e) { r = null; }
  fsRoot = r;
  if (!r) fsPath = []; else if (!fsPath.length || fsPath[0].id !== r.id) fsPath = [r];
  return r;
}
function fsList(id) {
  try { const t = FS().listDir(id); return t === 'ERR' ? null : JSON.parse(t).sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name)); }
  catch (e) { return null; }
}
function flash(msg) {
  const el = h('div', { class: 'flash' }, msg); $('#overlay').append(el);
  setTimeout(() => el.classList.add('off'), 2000); setTimeout(() => el.remove(), 2400);
}
const fmtSize = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
function b64ToText(b64) { const bin = atob(b64); return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))); }
let gmChecked = false;
async function ensureGmFile() {                           // deja gm.sf2 (el SoundFont GM de la app) dentro de la carpeta My Soundfonts del work folder
  if (gmChecked || !FS() || !fsLoadRoot()) return; gmChecked = true;
  try {
    const dir = FS().createFolder(fsRoot.id, 'My Soundfonts'); if (!dir) return;
    const l = fsList(dir); if (l && l.some(x => x.name.toLowerCase() === 'gm.sf2')) return;
    const u8 = new Uint8Array(await loadGmBuffer()); let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    if (FS().writeFile(dir, 'gm.sf2', btoa(s))) renderFiles();
  } catch (e) { gmChecked = false; }
}
function openSf2File(it) {                                // tocar un .sf2: se carga en un SF2 Player (se crea si no hay) y se abre en el Channel Rack
  let ch = S.channels.find(c => c.type === 'sf2'); if (!ch) ch = addChannel('sf2');
  const p = ch.params;
  if (it.name.toLowerCase() === 'gm.sf2') {
    SF.delete(ch.id); p.sfDefault = true; p.preset = -1; save();
    useDefaultSf(ch).catch(() => {});
  } else {
    const t = FS().readFile(it.id); if (!t) return flash('No se pudo leer (máx 64 MB)');
    try {
      const bin = atob(t), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const sf = window.SF2.parse(u8.buffer), i0 = sf.order[0] || 0; sf.zones = sf.resolve(i0);
      initAudio(); SF.set(ch.id, sf); cacheSf(ch, it.name, u8.buffer);
      p.preset = i0; p.presetName = sf.presets[i0].name; p.sfName = it.name; p.sfDefault = false; save();
    } catch (e) { return flash('Error: ' + e.message); }
  }
  flash(it.name + ' → ' + ch.name);
  setPanel('rack'); renderRack(); openPlugin(ch);
}
function fileActions() {
  const it = (t, d, fn) => h('button', { onclick: fn }, h('b', {}, t), h('small', {}, d));
  return h('div', { class: 'fmenu fileacts' },
    it('Nuevo proyecto', 'Empezar uno vacío (te pregunta si guardar el actual)', () => newProject()),
    it('Abrir proyecto', 'Elegir un archivo .FEP', () => openProject()),
    it('Guardar proyecto', 'Archivo .FEP (Flora Ensamble Project)', () => saveProject()),
    it('Exportar audio', 'WAV, MP3, OGG o FLAC', () => exportDialog()),
    it('Importar MIDI', 'Un archivo .mid → un canal, pattern y pista por instrumento', () => openMidiPicker()));
}
function renderFiles() {
  const box = $('#filesBody'); if (!box) return;
  box.innerHTML = '';
  box.append(fileActions());
  if (!FS()) { buildFilesDemo(); return; }
  setTimeout(ensureGmFile, 300); setTimeout(ensureMyMidis, 500); setTimeout(ensureMyProjects, 700);
  fsLoadRoot();
  if (!fsRoot) {
    box.append(h('div', { class: 'fempty' },
      h('b', {}, 'Elegí una carpeta para Flora Ensamble'),
      h('p', {}, 'Ahí van a quedar tus proyectos y archivos. En el selector podés crear una carpeta nueva.'),
      h('button', { class: 'addbtn', onclick: () => FS().pickRoot() }, '📁 Elegir o crear carpeta')));
    return;
  }
  const cur = fsPath[fsPath.length - 1];
  box.append(
    h('div', { class: 'fcrumbs' }, fsPath.map((p, i) => h('button', { class: 'fcrumb' + (i === fsPath.length - 1 ? ' on' : ''),
      onclick: () => { fsPath = fsPath.slice(0, i + 1); renderFiles(); } }, i === 0 ? '📁 ' + p.name : p.name))),
    h('div', { class: 'ftools' },
      h('button', { onclick: async () => {
        const name = await dialog({ title: 'Nueva carpeta', input: true, value: '', ok: 'Crear' });
        if (!name || !name.trim()) return;
        const id = FS().createFolder(cur.id, name.trim().replace(/[\\/:*?"<>|]+/g, ''));
        id ? renderFiles() : flash('No se pudo crear la carpeta');
      } }, '＋ Carpeta'),
      h('button', { onclick: async () => {
        const url = await dialog({ title: 'Descargar archivo (URL directa)', input: true, value: 'https://', ok: 'Descargar' });
        if (!url || !/^https?:\/\/./.test(url.trim())) return;
        let u = url.trim(), nm0 = '';
        const gd = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/) || u.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]+)/);
        if (gd) { u = 'https://drive.usercontent.google.com/download?id=' + gd[1] + '&export=download&confirm=t'; nm0 = await dialog({ title: 'Nombre del archivo', input: true, value: 'soundfont.sf2', ok: 'Descargar' }); if (!nm0) return; }
        let nm = nm0 ? nm0.trim().replace(/[\\/:*?"<>|]+/g, '') : decodeURIComponent((u.split('?')[0].split('/').pop() || 'descarga'));
        if (!/\.\w{2,4}$/.test(nm)) nm += '.sf2';
        let dir = cur.id;
        if (/\.sf2$/i.test(nm)) dir = FS().createFolder(fsPath[0].id, 'My Soundfonts') || dir;
        flash('Descargando ' + nm + '…');
        FS().downloadFile(u, dir, nm);
      } }, '⬇ Descargar'),
      h('button', { onclick: openMidiPicker }, '🎵 MIDI'),
      h('button', { onclick: openDemo }, '★ Demo'),
      h('button', { onclick: renderFiles }, '⟳'),
      h('button', { onclick: () => FS().pickRoot() }, 'Cambiar carpeta')));
  const list = fsList(cur.id);
  if (!list) { box.append(h('div', { class: 'fempty' }, h('p', {}, 'No se pudo leer la carpeta. Probá elegirla de nuevo.'))); return; }
  if (!list.length) box.append(h('div', { class: 'fempty' }, h('p', {}, 'Carpeta vacía.')));
  box.append(h('div', { class: 'flist' }, list.map(it => {
    const ext = (it.name.split('.').pop() || '').toLowerCase();
    const icon = it.dir ? '📁' : ext === 'fep' ? '🎼' : ['mid', 'midi', 'smf'].includes(ext) ? '🎵' : ext === 'sf2' ? '🎹' : ext === 'wav' || ext === 'mp3' || ext === 'ogg' ? '🔊' : '📄';
    return h('button', { class: 'fitem', onclick: () => {
      if (it.dir) { fsPath.push({ id: it.id, name: it.name }); renderFiles(); }
      else if (ext === 'sf2') openSf2File(it);
      else if (['wav', 'mp3', 'ogg', 'flac', 'm4a', 'aac'].includes(ext)) {
        const t = FS().readFile(it.id); if (!t) return flash('No se pudo leer (máx 64 MB)');
        const bin = atob(t), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        addSample(it.name, u8.buffer);
      }
      else if (['mid', 'midi', 'smf'].includes(ext)) openMidiFile(it);
      else if (ext === 'fep') { const t = FS().readFile(it.id); t ? importProject(b64ToText(t), it.name) : flash('No se pudo leer el archivo'); }
    } }, h('span', { class: 'fic' }, icon), h('span', { class: 'fnm' }, it.name), h('small', {}, it.dir ? '' : fmtSize(it.size)));
  })));
}
function buildFiles() { renderFiles(); }
const CATALOG_URL = 'https://raw.githubusercontent.com/floraaudio8-lgtm/Floraudition/main/catalog.json';
const DEMO_ITEMS = [
  { name: 'MIDI demo: Basics in Behavior', desc: '10 instrumentos, cada uno con su canal, pattern y pista (se importa como proyecto).', kind: 'localmid' },
  { name: 'Proyecto demo', desc: 'Acordes, bajo y melodía listos para tocar (en modo SONG).', kind: 'local' },
  { name: 'SoundFont demo', desc: 'Se descarga a la carpeta My Soundfonts (necesita internet).', kind: 'sf2', file: 'soundfont_demo.sf2',
    url: 'https://drive.google.com/file/d/1TTXeokZukBcFtWTY8PTzANzVTTKr5GVN/view?usp=drivesdk' }
];
const driveUrl = (u) => { const g = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/) || u.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]+)/); return g ? 'https://drive.usercontent.google.com/download?id=' + g[1] + '&export=download&confirm=t' : u; };
async function openDemo() {
  let items = DEMO_ITEMS.slice();
  const box = h('div', { class: 'demobox' }), sh = sheet('Contenido demo', box);
  const draw = () => {
    box.innerHTML = '';
    for (const it of items) box.append(h('div', { class: 'ditem' },
      h('div', { class: 'dtx' }, h('b', {}, it.name), h('small', {}, it.desc || '')),
      h('button', { class: 'addbtn', onclick: () => getDemo(it, sh) }, it.kind === 'local' || it.kind === 'localmid' ? 'Abrir' : '⬇ Descargar')));
  };
  draw();
  try {                                           // el catálogo en línea puede sumar o cambiar items sin recompilar la app
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(CATALOG_URL, { signal: ctl.signal }); clearTimeout(to);
    const list = await r.json();
    if (Array.isArray(list)) { for (const c of list) if (c && c.name && c.url) { const i = items.findIndex(x => x.name === c.name); i >= 0 ? items[i] = c : items.push(c); } draw(); }
  } catch (e) { /* sin internet: queda lo incluido en la app */ }
}
function getDemo(it, sh) {
  if (it.kind === 'localmid') { sh.close(); importMidi(b64ToU8(window.DEMO_MID_B64), window.DEMO_MID_NAME); return; }
  if (it.kind === 'local') { sh.close(); importProject(window.FLORA_DEMO, it.name); return; }
  if (!FS() || !fsLoadRoot()) { flash('Primero elegí tu carpeta de trabajo (panel Archivos)'); return; }
  const top = fsPath[0], file = (it.file || 'descarga').replace(/[\\/:*?"<>|]+/g, '');
  const dir = it.kind === 'sf2' ? (FS().createFolder(top.id, 'My Soundfonts') || top.id) : it.kind === 'fep' ? (FS().createFolder(top.id, 'My Proyects') || top.id) : top.id;
  flash('Descargando ' + file + '…'); sh.close();
  FS().downloadFile(driveUrl(it.url), dir, file);
}
window.onDownloaded = (ok, msg) => { flash(ok ? 'Descargado: ' + msg : 'Falló la descarga: ' + msg); if (ok) renderFiles(); };
window.onRootPicked = () => { S.ui.rootAsked = 2; save(); fsPath = []; renderFiles(); if (fsRoot) flash('Carpeta lista: ' + fsRoot.name); };

/* =============== panel lateral (deslizar) =============== */
const drawer = $('#drawer');
let drawerOpen = false, curPanel = null;
function setDrawer(open) {
  drawerOpen = open;
  drawer.classList.toggle('open', open);
  $('#scrim').classList.toggle('on', open);
  $('#grip').style.opacity = open ? 0 : 0.55;
}
function setPanel(p) {
  curPanel = p;
  $$('#rail button').forEach(b => b.classList.toggle('on', b.dataset.p === p));
  $$('.panel').forEach(el => el.classList.toggle('show', el.id === 'pn-' + p));
  if (p === 'files') renderFiles();
}
/* Opciones */
function buildOptions() {
  const body = $('#optBody'); body.innerHTML = '';
  const chg = (k, v, note) => { OPT[k] = v; saveOpt(); applyOpts(); if (note) flash(note); };
  const tog = (k, lab, desc) => { const sw = h('button', { class: 'optsw' + (OPT[k] ? ' on' : ''), role: 'switch', 'aria-checked': String(!!OPT[k]), onclick: () => { chg(k, OPT[k] ? 0 : 1); sw.classList.toggle('on', !!OPT[k]); sw.setAttribute('aria-checked', String(!!OPT[k])); } }, h('i'));
    return h('div', { class: 'optrow' }, h('div', { class: 'optlb' }, h('b', {}, lab), desc ? h('small', {}, desc) : null), sw); };
  const pick = (k, lab, desc, labels, vals, note) => h('div', { class: 'optrow col' }, h('div', { class: 'optlb' }, h('b', {}, lab), desc ? h('small', {}, desc) : null),
    seg(labels, Math.max(0, vals.indexOf(OPT[k])), (i) => chg(k, vals[i], note)));
  const sld = (k, lab, min, max, unit) => { const v = h('span', { class: 'optv' }, OPT[k] + unit), r = h('input', { type: 'range', min, max, value: OPT[k], oninput: () => { v.textContent = r.value + unit; chg(k, +r.value); } });
    return h('div', { class: 'optrow col' }, h('div', { class: 'optlb' }, h('b', {}, lab), v), r); };
  const grp = (t, ...rows) => h('div', { class: 'optgrp' }, h('h4', {}, t), ...rows);
  const RS = 'Se aplica al reiniciar la app';
  body.append(
    grp('APARIENCIA', pick('lang', 'Idioma', null, ['Español', 'English'], [0, 1]), pick('theme', 'Tema', null, ['Oscuro', 'Claro', 'Auto'], [0, 1, 2]), pick('size', 'Tamaño de la interfaz', null, ['Compacta', 'Normal', 'Grande'], [0, 1, 2]), tog('anim', 'Animaciones', 'Transiciones y efectos visuales'), tog('meters', 'Medidores de nivel', 'Mostrar el nivel en el mixer')),
    grp('AUDIO', pick('sr', 'Frecuencia de muestreo', 'Se aplica al reiniciar la app', ['Auto', '44,1 kHz', '48 kHz'], [0, 44100, 48000], RS), pick('lat', 'Latencia', 'Menos latencia = más carga de CPU. Se aplica al reiniciar la app', ['Baja', 'Media', 'Alta'], [0, 1, 2], RS), sld('maxvol', 'Volumen máximo del master', 10, 100, '%'), tog('limiter', 'Limitador de seguridad', 'Evita picos fuertes al reproducir')),
    grp('REPRODUCCIÓN', tog('metroPlay', 'Metrónomo al reproducir', 'Suena siempre que se reproduce, sin tocar el botón ♩'), tog('countin', 'Cuenta previa de 1 compás', 'Cuatro clics antes de empezar'), tog('follow', 'Seguir el cursor', 'La playlist acompaña la reproducción'), tog('preview', 'Reproducir al tocar notas', 'Escuchar la nota al colocarla o moverla en el piano roll')),
    grp('EDICIÓN', pick('snap', 'Snap por defecto', 'Piano roll (al abrirlo)', ['1/64', '1/32', '1/16', '1/8', '1/4'], [0.25, 0.5, 1, 2, 4]), tog('autosave', 'Guardado automático', 'Si lo apagás, los cambios no se conservan al cerrar: usá Guardar proyecto'), tog('confirm', 'Confirmar al borrar', 'Pregunta antes de quitar canales, samples, automatizaciones o notas')),
    grp('OPCIONES', h('div', { class: 'optrow' }, h('div', { class: 'optlb' }, h('b', {}, 'Restablecer opciones'), h('small', {}, 'Vuelve a los valores de fábrica')), h('button', { class: 'optbtn', onclick: () => { OPT = Object.assign({}, OPT_DEF); saveOpt(); applyOpts(); buildOptions(); flash('Opciones restablecidas'); } }, 'Restablecer'))));
}
buildOptions(); applyOpts();
if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener && matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (OPT.theme === 2) applyOpts(); });
$$('#rail button').forEach(b => b.onclick = () => setPanel(curPanel === b.dataset.p ? null : b.dataset.p));
$$('.pclose').forEach(b => b.onclick = () => setPanel(null));
$('#btnMenu').onclick = () => setDrawer(!drawerOpen);
$('#scrim').onclick = () => setDrawer(false);

function swipe(el, { onRight, onLeft, startOnly }) {
  let sx = 0, sy = 0, active = false;
  el.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; active = true; });
  el.addEventListener('pointermove', (e) => {
    if (!active) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) { try { el.setPointerCapture(e.pointerId); } catch (_) {} }
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      active = false;
      if (dx > 0 && onRight) onRight(); else if (dx < 0 && onLeft) onLeft();
    }
  });
  const end = () => { active = false; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
swipe($('#edge'), { onRight: () => setDrawer(true) });
swipe($('#rail'), { onLeft: () => setDrawer(false) });
swipe($('#scrim'), { onLeft: () => setDrawer(false) });
swipe($('#pn-rack'), { onLeft: () => setDrawer(false) });
swipe($('#pn-files'), { onLeft: () => setDrawer(false) });
swipe($('.phead', $('#pn-mixer')), { onLeft: () => setDrawer(false) });

// Botón "atrás" de Android: cierra lo que esté arriba; devuelve true si lo manejó
window.onAndroidBack = () => {
  const dl = $('.dlg'); if (dl) { dl.remove(); return true; }
  if (stack.length) { stack[stack.length - 1].close(); return true; }
  if (drawerOpen) { if (curPanel) setPanel(null); else setDrawer(false); return true; }
  return false;
};

/* =============== bucle de interfaz =============== */
const lvl = new Uint8Array(256);
function frame(now) {
  if (ctx && playing) {
    const q = sched.queue;
    while (q.length > 1 && q[1].t <= ctx.currentTime) q.shift();
    if (q.length && q[0].t <= ctx.currentTime && (q[0].step !== uiPos.step || q[0].bar !== uiPos.bar)) {
      uiPos.step = q[0].step; uiPos.bar = q[0].bar; paintPlayhead();
    }
  }
  runAutos();
  if (ctx && OPT.meters && drawerOpen && curPanel === 'mixer') for (const k in MIXN) { const n = MIXN[k]; if (!n.an) continue;
    n.an.getByteTimeDomainData(n.buf); let mx = 0; for (let q = 0; q < n.buf.length; q += 2) mx = Math.max(mx, Math.abs(n.buf[q] - 128));
    const m = document.querySelector('.meter[data-i="' + k + '"]'); if (m) m.style.setProperty('--l', Math.min(100, mx / 128 * 130) + '%'); }
  if (analyser && OPT.meters && drawerOpen && curPanel === 'mixer') {
    analyser.getByteTimeDomainData(lvl);
    let mx = 0; for (let i = 0; i < lvl.length; i++) mx = Math.max(mx, Math.abs(lvl[i] - 128));
    const m = $('#mMeter'); if (m) m.style.setProperty('--l', Math.min(100, mx / 128 * 130) + '%');
  }
  updateCpu(now);
  requestAnimationFrame(frame);
}

/* =============== mixer: inserts, efectos Flora Delay y Flora Reverb =============== */
const MIXN = {};                                         // 0 = master, 1..NINS = inserts
const fxLive = new Set();
const fmtHz = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz');
const fmtDb = (g) => (g < 0.002 ? '-∞' : (20 * Math.log10(g)).toFixed(1));
const g2u = (g) => Math.sqrt(Math.max(0, g) / 1.4), u2g = (u) => (u < 0.02 ? 0 : 1.4 * u * u);
function makeIR2(size, diff, decay) {
  const sr = ctx.sampleRate, len = Math.floor(sr * (0.2 + size * 3.3)), b = ctx.createBuffer(2, len, sr), k = 8 - 6 * decay, dens = 0.04 + 0.96 * diff;
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = Math.random() < dens ? (Math.random() * 2 - 1) * Math.exp(-i / len * k * 1.5) : 0;
  }
  return b;
}
/* Flora Valve: simulador de amplificador (cadena inspirada en un Fender '65 Deluxe Reverb: preamp 12AX7, tonos Fender,
   etapa de potencia 6V6, parlante Jensen de 12" y reverb de resorte, con el tremolo "vibrato" del canal). */
const tubeCurve = (bias, k) => { const n = 4096, c = new Float32Array(n), off = Math.tanh(bias), nrm = 0.85 / (1 + Math.abs(off)); for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 4; c[i] = (Math.tanh(k * x + bias) - off) * nrm; } return c; };
let springIRc = null;
function springIR() {                                    // IR corta y mono (el resorte real es mono): el ConvolverNode cuesta mucho al crearse y al sonar
  if (springIRc && springIRc.sampleRate === ctx.sampleRate) return springIRc;
  const sr = ctx.sampleRate, len = Math.floor(sr * 1.0), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
  for (let k = 0; k < 30; k++) {                         // "gotas" repetidas del resorte, cada ~33 ms
    const t0 = k * 0.033 + Math.random() * 0.002, a = Math.exp(-t0 / 0.5) * (k % 2 ? -1 : 1);
    for (let j = 0, nn = Math.floor(sr * 0.012); j < nn; j++) {
      const dt = j / sr, i = Math.floor(t0 * sr) + j; if (i >= len) break;
      d[i] += a * Math.sin(6.2832 * (350 * dt + 0.5 * 110000 * dt * dt)) * Math.exp(-dt / 0.003);
    }
  }
  let z = 0;
  for (let i = 0; i < len; i++) { z += 0.3 * ((Math.random() * 2 - 1) - z); d[i] += z * 0.25 * Math.exp(-i / sr / 0.4); }
  const f0 = Math.floor(len * 0.7); for (let i = f0; i < len; i++) d[i] *= 0.5 + 0.5 * Math.cos(Math.PI * (i - f0) / (len - f0));   // cierre suave
  return (springIRc = b);
}

/* Flora Pedal: multiefecto de pedalera (amp + modulación + ambiente) con módulos intercambiables */
const PED_AMPS = ['Apagado', 'Clean', 'Crunch', 'Lead', 'Fuzz', 'Acoustic', 'Comp'];
const PED_MODS = ['Apagado', 'Chorus', 'Flanger', 'Phaser', 'Tremolo', 'Auto-Wah', 'Vibrato'];
const PED_AMBS = ['Apagado', 'Delay', 'Echo', 'Room', 'Hall', 'Spring'];
function pedMod(type, P) {
  const g = () => ctx.createGain(), i = g(), o = g(), all = [i, o];
  const lfo = ctx.createOscillator(), lg = g(); lfo.type = type === 4 ? 'sine' : 'triangle'; lfo.connect(lg); lfo.start(); all.push(lg);
  const nd = (n) => { all.push(n); return n; };
  let upd = () => {};
  const dryw = (wetGain, dryGain, core, coreOut) => { const d = nd(g()), w = nd(g()); d.gain.value = dryGain; w.gain.value = wetGain; i.connect(d); d.connect(o); i.connect(core); coreOut.connect(w); w.connect(o); };
  const dep = () => clamp(P.depthM, 0, 1);
  if (type === 1 || type === 2 || type === 6) {          // chorus / flanger / vibrato: retardo modulado
    const d = nd(ctx.createDelay(0.1)); lg.connect(d.delayTime);
    const base = type === 1 ? 0.025 : type === 2 ? 0.004 : 0.01, amt = type === 1 ? 0.006 : type === 2 ? 0.003 : 0.004;
    d.delayTime.value = base;
    if (type === 6) { i.connect(d); d.connect(o); } else dryw(type === 1 ? 0.7 : 0.8, 1, d, d);
    if (type === 2) { const fb = nd(g()); fb.gain.value = 0.55; d.connect(fb); fb.connect(d); }
    upd = () => { lg.gain.value = dep() * amt; };
  } else if (type === 3) {                                // phaser: 4 pasa-todo con LFO
    let prev = null, first = null;
    const aps = [0, 1, 2, 3].map(() => { const a = nd(ctx.createBiquadFilter()); a.type = 'allpass'; a.frequency.value = 900; a.Q.value = 0.8; lg.connect(a.frequency); if (prev) prev.connect(a); else first = a; prev = a; return a; });
    dryw(0.9, 1, first, prev);
    upd = () => { lg.gain.value = dep() * 700; };
  } else if (type === 4) {                                // trémolo
    const t = nd(g()); i.connect(t); t.connect(o); lg.connect(t.gain);
    upd = () => { t.gain.value = 1 - dep() * 0.5; lg.gain.value = dep() * 0.5; };
  } else if (type === 5) {                                // auto-wah
    const b = nd(ctx.createBiquadFilter()); b.type = 'bandpass'; b.frequency.value = 900; b.Q.value = 5; lg.connect(b.frequency);
    dryw(1.8, 0.3, b, b);
    upd = () => { lg.gain.value = dep() * 750; };
  } else { i.connect(o); }
  const inst = { in: i, out: o,
    update() { lfo.frequency.setTargetAtTime(0.1 * Math.pow(120, clamp(P.speedM, 0, 1)), ctx.currentTime, 0.02); upd(); },
    dispose() { try { lfo.stop(); } catch (e) {} all.forEach(n => { try { n.disconnect(); } catch (e) {} }); try { lfo.disconnect(); } catch (e) {} } };
  inst.update(); return inst;
}
function pedAmb(type, P) {
  const g = () => ctx.createGain(), i = g(), o = g(), dry = g(), wet = g(), all = [i, o, dry, wet];
  const nd = (n) => { all.push(n); return n; };
  i.connect(dry); dry.connect(o); wet.connect(o);
  let ret = () => {};
  if (type === 1 || type === 2) {                         // delay (corchea con puntillo) / eco largo
    const d = nd(ctx.createDelay(3)), fb = nd(g()), lp = nd(ctx.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = type === 1 ? 5500 : 3500;
    fb.gain.value = type === 1 ? 0.38 : 0.55; i.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet);
    ret = () => d.delayTime.setTargetAtTime(clamp(type === 1 ? stepDur() * 3 : stepDur() * 6, 0.02, 2.9), ctx.currentTime, 0.02);
  } else if (type >= 3) {                                 // room / hall / spring
    const cv = nd(ctx.createConvolver()); i.connect(cv); cv.connect(wet);
    setTimeout(() => { try { cv.buffer = type === 5 ? springIR() : type === 3 ? makeIR2(0.2, 0.7, 0.3) : makeIR2(0.8, 0.85, 0.6); } catch (e) {} }, 0);
  }
  const inst = { in: i, out: o, retune() { ret(); },
    update() { const d = clamp(P.depthA, 0, 1), rv = type >= 3; wet.gain.setTargetAtTime(d * (rv ? 1.3 : 0.8), ctx.currentTime, 0.02); dry.gain.setTargetAtTime(1 - (rv ? 0.3 : 0.1) * d, ctx.currentTime, 0.02); ret(); },
    dispose() { fxLive.delete(inst); all.forEach(n => { try { n.disconnect(); } catch (e) {} }); } };
  fxLive.add(inst); inst.update(); return inst;
}
const PED_KN = (id, label, d) => [id, label, 0, 1, d, (v) => (v * 10).toFixed(1), 1, 0];
const FXTYPES = {
  valve: {
    label: 'Flora Valve', skin: 'amp', subtitle: "Fender '65 Deluxe Reverb",
    params: [['vol', 'Volume', 0, 1, 0.5, (v) => (v * 10).toFixed(1), 1, 0], ['treble', 'Treble', 0, 1, 0.55, (v) => (v * 10).toFixed(1), 1, 0],
      ['bass', 'Bass', 0, 1, 0.4, (v) => (v * 10).toFixed(1), 1, 0], ['reverb', 'Reverb', 0, 1, 0.25, (v) => (v * 10).toFixed(1), 1, 0],
      ['speed', 'Speed', 0, 1, 0.4, (v) => (v * 10).toFixed(1), 1, 0], ['intens', 'Intensity', 0, 1, 0, (v) => (v * 10).toFixed(1), 1, 0],
      ['gain', 'Entrada', 0, 1, 0.35, pct, 1, 0], ['bright', 'Bright', 0, 1, 0, (v) => (v ? 'ON' : 'OFF'), 1, 1], ['mix', 'Mix', 0, 1, 1, pct, 1, 0]],
    make(P) {
      const mk = (ty, f, q, g) => { const n = ctx.createBiquadFilter(); n.type = ty; if (f) n.frequency.value = f; if (q != null) n.Q.value = q; if (g != null) n.gain.value = g; return n; };
      const i = ctx.createGain(), o = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
      const inHp = mk('highpass', 40, 0.7), pre = ctx.createGain(), ws1 = ctx.createWaveShaper(), cHp = mk('highpass', 90, 0.7), lp1 = mk('lowpass', 9000, 0.7);
      const bright = mk('highshelf', 2200, 0.7, 0), bass = mk('lowshelf', 110, 0.7, 0), mid = mk('peaking', 450, 0.7, -6.5), treb = mk('highshelf', 3200, 0.7, 0);
      const tsMk = ctx.createGain(), vol = ctx.createGain(), ws2 = ctx.createWaveShaper(), trem = ctx.createGain(), lfo = ctx.createOscillator(), lfoG = ctx.createGain();
      const pw = ctx.createGain(), ws3 = ctx.createWaveShaper(), dcHp = mk('highpass', 30, 0.7);
      const cab = [mk('highpass', 80, 0.75), mk('peaking', 110, 1.1, 3.5), mk('peaking', 700, 0.8, -2), mk('peaking', 2400, 0.9, 3), mk('lowpass', 5200, 0.6), mk('lowpass', 6800, 0.6)];
      const sHp = mk('highpass', 200, 0.7), sLp = mk('lowpass', 3500, 0.7), sPre = ctx.createGain(), sConv = ctx.createConvolver(), sG = ctx.createGain();
      ws1.curve = tubeCurve(0.25, 1); ws2.curve = tubeCurve(0.12, 1); ws3.curve = tubeCurve(0, 0.8);
      ws1.oversample = ws2.oversample = ws3.oversample = '2x';
      tsMk.gain.value = 2.2; pw.gain.value = 0.4; lfo.type = 'sine'; sConv.buffer = springIR(); sPre.gain.value = 0.5;
      i.connect(dry); dry.connect(o);
      i.connect(inHp); inHp.connect(pre); pre.connect(ws1); ws1.connect(cHp); cHp.connect(lp1); lp1.connect(bright); bright.connect(bass); bass.connect(mid); mid.connect(treb); treb.connect(tsMk);
      tsMk.connect(vol);                                          // el reverb se mezcla antes de la etapa de potencia, como en el amp real
      tsMk.connect(sPre); sPre.connect(sHp); sHp.connect(sLp); sLp.connect(sConv); sConv.connect(sG); sG.connect(vol);
      vol.connect(ws2); ws2.connect(trem); lfo.connect(lfoG); lfoG.connect(trem.gain); lfo.start();
      trem.connect(pw); pw.connect(ws3); ws3.connect(dcHp);
      let prev = dcHp; for (const f of cab) { prev.connect(f); prev = f; }
      prev.connect(wet); wet.connect(o);
      const all = [i, o, dry, wet, inHp, pre, ws1, cHp, lp1, bright, bass, mid, treb, tsMk, vol, ws2, trem, lfoG, pw, ws3, dcHp, sHp, sLp, sPre, sConv, sG, ...cab];
      const inst = {
        in: i, out: o,
        retune() { const t = ctx.currentTime, T = 0.02, sp = (a, v) => a.setTargetAtTime(v, t, T);
          sp(pre.gain, (1 + 24 * P.gain * P.gain) / 4);
          sp(vol.gain, (0.25 + 2.4 * P.vol * P.vol) / 4);
          sp(bass.gain, (P.bass - 0.5) * 24); sp(treb.gain, (P.treble - 0.5) * 28); sp(bright.gain, P.bright >= 0.5 ? 6 : 0);
          sp(sG.gain, P.reverb * 1.4);
          const depth = P.intens * 0.5; sp(lfo.frequency, 0.5 + P.speed * 9); sp(lfoG.gain, depth * 0.5); sp(trem.gain, 1 - depth * 0.5);
          sp(wet.gain, P.mix); sp(dry.gain, 1 - P.mix); },
        set(id, v) { P[id] = v; inst.retune(); },
        dispose() { fxLive.delete(inst); try { lfo.stop(); } catch (e) {} try { lfo.disconnect(); } catch (e) {} all.forEach(n => { try { n.disconnect(); } catch (e) {} }); }
      };
      fxLive.add(inst); inst.retune(); return inst;
    }
  },

  pedal: {
    label: 'Flora Pedal', skin: 'pedal', subtitle: 'Multiefecto de pedalera',
    params: [PED_KN('gain', 'Gain', 0.5), PED_KN('treble', 'Treble', 0.5), PED_KN('middle', 'Middle', 0.5), PED_KN('bass', 'Bass', 0.5), PED_KN('volume', 'Volume', 0.6),
      ['amp', 'Amp type', 0, 6, 2, (v) => PED_AMPS[v], 1, 1], ['mod', 'Modulation', 0, 6, 1, (v) => PED_MODS[v], 1, 1], ['amb', 'Ambience', 0, 5, 4, (v) => PED_AMBS[v], 1, 1],
      PED_KN('depthM', 'Depth', 0.5), PED_KN('speedM', 'Speed', 0.4), PED_KN('depthA', 'Depth', 0.35),
      ['pedPos', 'Pedal', 0, 1, 0.5, pct, 1, 0], ['pedOn', 'Pedal FX', 0, 1, 0, (v) => (v ? 'ON' : 'OFF'), 1, 1], ['pedMode', 'Modo pedal', 0, 1, 0, (v) => (v ? 'VOL' : 'WAH'), 1, 1]],
    make(P) {
      const g = () => ctx.createGain(), bq = (t, f) => { const n = ctx.createBiquadFilter(); n.type = t; n.frequency.value = f; return n; };
      const i = g(), o = g(), pre = g(), ws = ctx.createWaveShaper(), comp = ctx.createDynamicsCompressor(), body = bq('peaking', 220), hp = bq('highpass', 60);
      const bass = bq('lowshelf', 120), mid = bq('peaking', 800), treb = bq('highshelf', 3200), vol = g(), modH = g(), ambH = g(), lpc = bq('lowpass', 6000);
      ws.oversample = '2x'; mid.Q.value = 0.8;
      const ex = { in: g(), out: g(), bp: bq('bandpass', 800), mk: g(), vg: g(), on: -1 }; ex.bp.Q.value = 5; ex.mk.gain.value = 2.4;
      i.connect(ex.in); ex.out.connect(hp); hp.connect(comp); comp.connect(pre); pre.connect(ws); ws.connect(lpc); lpc.connect(body); body.connect(bass); bass.connect(mid); mid.connect(treb); treb.connect(vol); vol.connect(modH);
      const base = [ex.in, ex.out, ex.bp, ex.mk, ex.vg, i, o, pre, ws, comp, body, hp, bass, mid, treb, vol, modH, ambH, lpc];
      let mod = null, amb = null, mT = -1, aT = -1;
      const secs = () => {
        const mt = Math.round(P.mod), at = Math.round(P.amb);
        if (mt !== mT) { try { modH.disconnect(); } catch (e) {} if (mod) mod.dispose(); mod = mt ? pedMod(mt, P) : null; mT = mt;
          if (mod) { modH.connect(mod.in); mod.out.connect(ambH); } else modH.connect(ambH); }
        if (at !== aT) { try { ambH.disconnect(); } catch (e) {} if (amb) amb.dispose(); amb = at ? pedAmb(at, P) : null; aT = at;
          if (amb) { ambH.connect(amb.in); amb.out.connect(o); } else ambH.connect(o); }
      };
      const CURVE = { 1: [0.05, 1.6, 0.8], 2: [0.12, 4, 1.4], 3: [0.2, 10, 2.2], 4: [0.3, 28, 3.2] };
      const inst = { in: i, out: o,
        retune() { const t = ctx.currentTime, a = Math.round(P.amp), c = CURVE[a];
          if (c) { ws.curve = tubeCurve(c[0], c[1]); pre.gain.setTargetAtTime(0.4 + P.gain * c[2] * 3, t, 0.02); } else { ws.curve = null; pre.gain.setTargetAtTime(a === 5 ? 1.2 : 1, t, 0.02); }
          if (a === 6) { comp.threshold.value = -34; comp.ratio.value = 10; comp.attack.value = 0.005; comp.release.value = 0.2; comp.knee.value = 8; } else { comp.threshold.value = 0; comp.ratio.value = 1; }
          body.gain.setTargetAtTime(a === 5 ? 5 : 0, t, 0.02); body.Q.value = 1.2; lpc.frequency.setTargetAtTime(a === 4 ? 3800 : a === 3 ? 4800 : a === 5 ? 12000 : 7500, t, 0.02);
          bass.gain.setTargetAtTime((P.bass - 0.5) * 24, t, 0.02); mid.gain.setTargetAtTime((P.middle - 0.5) * 20, t, 0.02); treb.gain.setTargetAtTime((P.treble - 0.5) * 24, t, 0.02);
          vol.gain.setTargetAtTime(P.volume * 1.15 / (c ? 1 + P.gain * c[2] * 0.7 : 1), t, 0.02);
          const em = P.pedOn >= 0.5 ? (P.pedMode >= 0.5 ? 2 : 1) : 0;                  // pedal de expresión: 0 apagado, 1 wah, 2 volumen
          if (em !== ex.on) { try { ex.in.disconnect(); ex.bp.disconnect(); ex.vg.disconnect(); ex.mk.disconnect(); } catch (e) {} ex.on = em;
            if (em === 1) { ex.in.connect(ex.bp); ex.bp.connect(ex.mk); ex.mk.connect(ex.out); } else if (em === 2) { ex.in.connect(ex.vg); ex.vg.connect(ex.out); } else ex.in.connect(ex.out); }
          ex.bp.frequency.setTargetAtTime(350 * Math.pow(2, clamp(P.pedPos, 0, 1) * 3.3), t, 0.015);
          ex.vg.gain.setTargetAtTime(Math.pow(clamp(P.pedPos, 0, 1), 1.6) * 1.25, t, 0.015);
          secs(); if (mod) mod.update(); if (amb) amb.update(); },
        set(id, v) { P[id] = v; inst.retune(); },
        dispose() { if (mod) mod.dispose(); if (amb) amb.dispose(); fxLive.delete(inst); base.forEach(n => { try { n.disconnect(); } catch (e) {} }); }
      };
      fxLive.add(inst); inst.retune(); return inst;
    }
  },
  delay: {
    label: 'Flora Delay',
    params: [['time', 'Delay', 1, 16, 3, (v) => Math.round(v) + '/16', 1, 1], ['fb', 'Feedback', 0, 0.95, 0.4, pct, 1, 0],
      ['cut', 'Cutoff', 200, 20000, 6000, fmtHz, 3, 0], ['stereo', 'Stereo', 0, 1, 0.7, pct, 1, 0], ['mix', 'Mix', 0, 1, 0.35, pct, 1, 0]],
    make(P) {
      const i = ctx.createGain(), o = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
      const dl = ctx.createDelay(5), dr = ctx.createDelay(5), fl = ctx.createBiquadFilter(), fr = ctx.createBiquadFilter();
      const gl = ctx.createGain(), gr = ctx.createGain(), pl = ctx.createStereoPanner(), pr = ctx.createStereoPanner();
      fl.type = fr.type = 'lowpass';
      i.connect(dry); dry.connect(o); i.connect(dl); dl.connect(fl); fl.connect(pl); pl.connect(wet); fl.connect(gl); gl.connect(dr);
      dr.connect(fr); fr.connect(pr); pr.connect(wet); fr.connect(gr); gr.connect(dl); wet.connect(o);
      const all = [i, o, dry, wet, dl, dr, fl, fr, gl, gr, pl, pr];
      const inst = {
        in: i, out: o,
        retune() { const t = ctx.currentTime, d = clamp(P.time * stepDur(), 0.001, 4.9);
          dl.delayTime.setTargetAtTime(d, t, 0.02); dr.delayTime.setTargetAtTime(d, t, 0.02);
          gl.gain.setTargetAtTime(P.fb, t, 0.02); gr.gain.setTargetAtTime(P.fb, t, 0.02);
          fl.frequency.setTargetAtTime(P.cut, t, 0.02); fr.frequency.setTargetAtTime(P.cut, t, 0.02);
          pl.pan.setTargetAtTime(-P.stereo, t, 0.02); pr.pan.setTargetAtTime(P.stereo, t, 0.02); wet.gain.setTargetAtTime(P.mix, t, 0.02); },
        set(id, v) { P[id] = v; inst.retune(); },
        dispose() { fxLive.delete(inst); all.forEach(n => { try { n.disconnect(); } catch (e) {} }); }
      };
      fxLive.add(inst); inst.retune(); return inst;
    }
  },
  reverb: {
    label: 'Flora Reverb',
    params: [['low', 'Low cut', 20, 1000, 20, fmtHz, 3, 0], ['high', 'High cut', 1000, 20000, 10000, fmtHz, 2, 0], ['pre', 'Predelay', 0, 200, 10, (v) => Math.round(v) + ' ms', 1, 0],
      ['size', 'Size', 0, 1, 0.55, pct, 1, 0], ['diff', 'Diffusion', 0, 1, 0.8, pct, 1, 0], ['decay', 'Decay', 0, 1, 0.5, pct, 1, 0], ['mix', 'Mix', 0, 1, 0.3, pct, 1, 0]],
    make(P) {
      const i = ctx.createGain(), o = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
      const hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), pd = ctx.createDelay(0.5), cv = ctx.createConvolver();
      hp.type = 'highpass'; lp.type = 'lowpass';
      i.connect(dry); dry.connect(o); i.connect(hp); hp.connect(lp); lp.connect(pd); pd.connect(cv); cv.connect(wet); wet.connect(o);
      const all = [i, o, dry, wet, hp, lp, pd, cv];
      let irT = 0, irKey = '';
      const inst = {
        in: i, out: o,
        retune() { const t = ctx.currentTime;
          dry.gain.setTargetAtTime(1 - P.mix * 0.5, t, 0.02); wet.gain.setTargetAtTime(P.mix * 1.2, t, 0.02);
          hp.frequency.setTargetAtTime(P.low, t, 0.02); lp.frequency.setTargetAtTime(P.high, t, 0.02); pd.delayTime.setTargetAtTime(P.pre / 1000, t, 0.02);
          const key = [P.size, P.diff, P.decay].join('|');
          if (key !== irKey) { irKey = key; clearTimeout(irT); irT = setTimeout(() => { try { cv.buffer = makeIR2(P.size, P.diff, P.decay); } catch (e) {} }, cv.buffer ? 150 : 0); } },
        set(id, v) { P[id] = v; inst.retune(); },
        dispose() { clearTimeout(irT); fxLive.delete(inst); all.forEach(n => { try { n.disconnect(); } catch (e) {} }); }
      };
      fxLive.add(inst); inst.retune(); return inst;
    }
  }
};
const PEDAL = FXTYPES.pedal; delete FXTYPES.pedal;
/* Noise gate como módulo propio de Flora Valve: detector de envolvente a tasa de audio (|x| → filtro → umbral → suavizado) que controla una ganancia */
const GATE = {
  params: [['gthr', 'Threshold', 0, 1, 0.4, (v) => Math.round(-70 + v * 50) + ' dB', 1, 0], ['grel', 'Release', 0, 1, 0.4, (v) => Math.round(10 + v * 190) + ' ms', 1, 0]],
  make(P) {
    const g = () => ctx.createGain(), bq = (f) => { const n = ctx.createBiquadFilter(); n.type = 'lowpass'; n.frequency.value = f; n.Q.value = 0.5; return n; };
    const i = g(), o = g(), vca = g(), env = ctx.createWaveShaper(), amp = g(), lpF = bq(300), lpS = bq(20), thr = ctx.createWaveShaper(), thr2 = ctx.createWaveShaper(), sum = g(), lim = ctx.createWaveShaper();
    vca.gain.value = 0; env.curve = new Float32Array([1, 0, 1]); amp.gain.value = 30; lim.curve = new Float32Array([0, 0, 1]);
    i.connect(env); env.connect(amp); amp.connect(lpF); amp.connect(lpS); lpF.connect(thr); lpS.connect(thr2); thr.connect(sum); thr2.connect(sum); sum.connect(lim); lim.connect(vca.gain);
    i.connect(vca); vca.connect(o);
    const all = [i, o, vca, env, amp, lpF, lpS, thr, thr2, sum, lim]; let key = '';
    const inst = { in: i, out: o,
      retune() { const t = ctx.currentTime, k = String(P.gthr);
        if (k !== key) { key = k; const lin = Math.pow(10, (-70 + clamp(P.gthr, 0, 1) * 50) / 20) * 0.64 * 30, N = 4096, c = new Float32Array(N);
          for (let q = 0; q < N; q++) { const x = (q / (N - 1)) * 2 - 1; c[q] = x <= 0 ? 0 : clamp((x - lin * 0.85) / (lin * 0.3), 0, 1); } thr.curve = c; thr2.curve = c; }
        lpS.frequency.setTargetAtTime(1 / (2 * Math.PI * (0.01 + clamp(P.grel, 0, 1) * 0.19)), t, 0.02); },
      set(id, v) { P[id] = v; inst.retune(); },
      dispose() { all.forEach(n => { try { n.disconnect(); } catch (e) {} }); } };
    inst.retune(); return inst;
  }
};
const VALVE_SLOT = ['Vacío', "Fender '65 Deluxe Reverb", 'Pedalera multiefecto', 'Noise gate'];
const VALVE_MODS = ["Fender '65 Deluxe Reverb", 'Pedalera multiefecto'];
const AMP_PARAMS = FXTYPES.valve.params.slice();
FXTYPES.valve.params.push(['module', 'Módulo', 0, 1, 0, (v) => VALVE_MODS[v], 1, 1]);
FXTYPES.valve.params.push(['m1', 'Módulo 1', 0, 3, 1, (v) => VALVE_SLOT[v], 1, 1], ['m2', 'Módulo 2', 0, 3, 0, (v) => VALVE_SLOT[v], 1, 1]);
for (const q of PEDAL.params) FXTYPES.valve.params.push(['p_' + q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]]);
for (const q of AMP_PARAMS) FXTYPES.valve.params.push(['b_' + q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]]);
for (const q of GATE.params) FXTYPES.valve.params.push(['g_' + q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]], ['b_g_' + q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]]);
for (const q of PEDAL.params) FXTYPES.valve.params.push(['b_p_' + q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]]);
FXTYPES.valve.params.push(['mcount', 'Módulos', 2, 999, 2, (v) => String(Math.round(v)), 1, 1]);
const slotPre = (n) => n === 1 ? ['', 'p_', 'g_'] : n === 2 ? ['b_', 'b_p_', 'b_g_'] : ['s' + n + '_', 's' + n + '_p_', 's' + n + '_g_'];   // prefijos de parámetros de cada módulo
const fillSlot = (P, n) => { if (n < 3) return; const [a, pd, g] = slotPre(n);          // módulos 3+: sus parámetros se crean al usarlos
  for (const q of AMP_PARAMS) if (P[a + q[0]] === undefined) P[a + q[0]] = q[4];
  for (const q of PEDAL.params) if (P[pd + q[0]] === undefined) P[pd + q[0]] = q[4];
  for (const q of GATE.params) if (P[g + q[0]] === undefined) P[g + q[0]] = q[4]; };
const _ampMake = FXTYPES.valve.make;
FXTYPES.valve.make = function (P) {                      // Flora Valve: hasta 2 módulos en serie (cada uno: vacío / amp Deluxe Reverb / pedalera)
  if (P.m1 === undefined) P.m1 = Math.round(P.module || 0) + 1;       // proyectos viejos: un solo módulo
  for (const q of FXTYPES.valve.params) if (P[q[0]] === undefined) P[q[0]] = q[4];
  const view = (pre) => new Proxy(P, { get: (t, k) => t[pre + k], set: (t, k, v) => { t[pre + k] = v; return true; } });
  const i = ctx.createGain(), o = ctx.createGain();
  const slots = [];
  const mkSlot = (n) => {
    const [ampPre, pedPre, gatePre] = slotPre(n); fillSlot(P, n);
    const sl = { n, ampPre, pedPre, gatePre, in: ctx.createGain(), out: ctx.createGain(), inst: null, type: 0 };
    sl.build = () => {
      const t = clamp(Math.round(P['m' + n] || 0), 0, 3);
      if (sl.inst) { sl.inst.dispose(); sl.inst = null; } try { sl.in.disconnect(); } catch (e) {}
      sl.type = t;
      if (t === 1) sl.inst = _ampMake(view(ampPre)); else if (t === 2) sl.inst = PEDAL.make(view(pedPre)); else if (t === 3) sl.inst = GATE.make(view(gatePre));
      if (sl.inst) { sl.in.connect(sl.inst.in); sl.inst.out.connect(sl.out); } else sl.in.connect(sl.out);
    };
    sl.build(); return sl;
  };
  const link = () => {                                   // cadena en serie: entrada → módulo 1 → módulo 2 → … → salida
    try { i.disconnect(); } catch (e) {} slots.forEach(sl => { try { sl.out.disconnect(); } catch (e) {} });
    let prev = i; slots.forEach(sl => { prev.connect(sl.in); prev = sl.out; }); prev.connect(o);
  };
  const sync = () => {                                   // crea o quita módulos según 'mcount' (mínimo 2)
    const want = Math.max(2, Math.round(P.mcount || 2));
    while (slots.length < want) slots.push(mkSlot(slots.length + 1));
    while (slots.length > want) { const sl = slots.pop(); sl.inst && sl.inst.dispose(); [sl.in, sl.out].forEach(n => { try { n.disconnect(); } catch (e) {} }); }
    link();
  };
  sync();
  return { in: i, o: 0, out: o,
    set(id, v) {
      P[id] = v;
      if (id === 'mcount') return sync();
      const mm = /^m(\d+)$/.exec(id); if (mm) { const sl = slots[+mm[1] - 1]; return sl && sl.build(); }
      let n = 1, rest = id; const sm = /^s(\d+)_(.*)$/.exec(id);
      if (sm) { n = +sm[1]; rest = sm[2]; } else if (id.startsWith('b_')) { n = 2; rest = id.slice(2); }
      const sl = slots[n - 1]; if (!sl || !sl.inst) return;
      if (rest.startsWith('g_')) { if (sl.type === 3) sl.inst.set(rest.slice(2), v); } else if (rest.startsWith('p_')) { if (sl.type === 2) sl.inst.set(rest.slice(2), v); } else if (sl.type === 1 && rest !== 'module') sl.inst.set(rest, v);
    },
    dispose() { slots.forEach(sl => { sl.inst && sl.inst.dispose(); [sl.in, sl.out].forEach(n => { try { n.disconnect(); } catch (e) {} }); }); try { i.disconnect(); o.disconnect(); } catch (e) {} } };
};
/* =============== Flora Sidechain: baja el volumen de este insert cuando suena otro (por ejemplo, el bajo al sonar el bombo) =============== */
FXTYPES.duck = {
  label: 'Flora Sidechain', skin: 'dyn', dyn: 'duck', subtitle: 'Ducking por sidechain',
  params: [['src', 'Fuente', 0, NINS, 0, (v) => (Math.round(v) ? mixCfg(Math.round(v)).name : 'Ninguna'), 1, 1], ['thr', 'Umbral', 0, 1, 0.35, (v) => Math.round(-60 + v * 50) + ' dB', 1, 0],
    ['amt', 'Reducción', 0, 1, 0.8, pct, 1, 0], ['rel', 'Release', 20, 800, 180, (v) => Math.round(v) + ' ms', 2, 0]],
  make(P) {
    const g = () => ctx.createGain(), bq = (f) => { const n = ctx.createBiquadFilter(); n.type = 'lowpass'; n.frequency.value = f; n.Q.value = 0.5; return n; };
    const i = g(), o = g(), vca = g(), det = g(), env = ctx.createWaveShaper(), amp = g(), lpF = bq(250), lpS = bq(8), thr = ctx.createWaveShaper(), thr2 = ctx.createWaveShaper(), sum = g(), lim = ctx.createWaveShaper(), depth = g();
    vca.gain.value = 1; env.curve = new Float32Array([1, 0, 1]); amp.gain.value = 30; lim.curve = new Float32Array([0, 0, 1]);
    i.connect(vca); vca.connect(o);
    det.connect(env); env.connect(amp); amp.connect(lpF); amp.connect(lpS); lpF.connect(thr); lpS.connect(thr2); thr.connect(sum); thr2.connect(sum); sum.connect(lim); lim.connect(depth); depth.connect(vca.gain);
    const anS = ctx.createAnalyser(), anC = ctx.createAnalyser(); anS.fftSize = anC.fftSize = 1024; det.connect(anS); lim.connect(anC);
    const bs = new Float32Array(1024), bc = new Float32Array(1024);
    const all = [i, o, vca, det, env, amp, lpF, lpS, thr, thr2, sum, lim, depth, anS, anC]; let key = '', tap = null;
    const inst = { in: i, out: o,
      meter() {                                                   // nivel de la fuente (dB) y cuánto se está bajando este insert
        anS.getFloatTimeDomainData(bs); let m = 0; for (let q = 0; q < bs.length; q++) { const a = Math.abs(bs[q]); if (a > m) m = a; }
        anC.getFloatTimeDomainData(bc); let c = 0; for (let q = 0; q < bc.length; q++) c += bc[q]; c = clamp(c / bc.length, 0, 1);
        const gain = 1 - c * clamp(P.amt, 0, 1);
        return { inDb: dB2(m), outDb: -90, gr: Math.max(-24, 20 * Math.log10(Math.max(gain, 0.001))), duck: c * clamp(P.amt, 0, 1) }; },
      retune() { const t = ctx.currentTime, src = Math.round(P.src || 0), k = String(P.thr);
        const want = src > 0 && src <= NINS ? mixNodes(src).pan : null;                    // la fuente se toma después del fader del insert elegido
        if (want !== tap) { try { if (tap) tap.disconnect(det); } catch (e) {} tap = want; if (tap) tap.connect(det); }
        if (k !== key) { key = k; const lin = Math.pow(10, (-60 + clamp(P.thr, 0, 1) * 50) / 20) * 0.64 * 30, N = 4096, c = new Float32Array(N);
          for (let q = 0; q < N; q++) { const x = (q / (N - 1)) * 2 - 1; c[q] = x <= 0 ? 0 : clamp((x - lin * 0.85) / (lin * 0.3), 0, 1); } thr.curve = c; thr2.curve = c; }
        depth.gain.setTargetAtTime(-clamp(P.amt, 0, 1), t, 0.01);
        lpS.frequency.setTargetAtTime(1 / (2 * Math.PI * (clamp(P.rel, 20, 800) / 1000)), t, 0.02); },
      set(id, v) { P[id] = v; inst.retune(); },
      dispose() { try { if (tap) tap.disconnect(det); } catch (e) {} all.forEach(n => { try { n.disconnect(); } catch (e) {} }); } };
    inst.retune(); return inst;
  }
};
/* =============== Flora EQ: ecualizador con bandas ilimitadas (toque = crear, doble toque = borrar, mantener + arrastrar vertical = Q) =============== */
const EQ_TYPES = [['peaking', 'Campana'], ['lowshelf', 'Shelf grave'], ['highshelf', 'Shelf agudo'], ['highpass', 'Corte graves'], ['lowpass', 'Corte agudos']];
const EQ_F0 = 20, EQ_F1 = 20000, EQ_DB = 18;
FXTYPES.eq = {
  label: 'Flora EQ', skin: 'eq', subtitle: 'Ecualizador de bandas ilimitadas',
  params: [['out', 'Salida', -12, 12, 0, (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB', 1, 0]],
  make(P) {
    if (!Array.isArray(P.bands)) P.bands = [];
    if (P.out === undefined) P.out = 0;
    const i = ctx.createGain(), o = ctx.createGain(), an = ctx.createAnalyser(); let nodes = [];
    an.fftSize = 4096; an.smoothingTimeConstant = 0.82; o.connect(an); const sp = new Float32Array(an.frequencyBinCount);
    const inst = { in: i, out: o,
      spectrum() { an.getFloatFrequencyData(sp); return { db: sp, sr: ctx.sampleRate }; },
      rebuild() {                                                      // cambia la cantidad/tipo de bandas: rearma la cadena de filtros
        try { i.disconnect(); } catch (e) {} nodes.forEach(n => { try { n.disconnect(); } catch (e) {} });
        nodes = P.bands.map(b => { const n = ctx.createBiquadFilter(); n.type = b.t || 'peaking'; return n; });
        let prev = i; nodes.forEach(n => { prev.connect(n); prev = n; }); prev.connect(o);
        inst.retune();
      },
      retune() { const t = ctx.currentTime;
        P.bands.forEach((b, q) => { const n = nodes[q]; if (!n) return;
          n.frequency.setTargetAtTime(clamp(b.f, EQ_F0, EQ_F1), t, 0.01); n.Q.setTargetAtTime(clamp(b.q || 1, 0.1, 18), t, 0.01);
          n.gain.setTargetAtTime(b.t === 'highpass' || b.t === 'lowpass' ? 0 : clamp(b.g || 0, -EQ_DB, EQ_DB), t, 0.01); });
        o.gain.setTargetAtTime(Math.pow(10, (P.out || 0) / 20), t, 0.01); },
      response(freqs) {                                                // curva total en dB
        const out = new Float32Array(freqs.length), m = new Float32Array(freqs.length), ph = new Float32Array(freqs.length);
        nodes.forEach((n, q) => { const b = P.bands[q]; if (!b) return;
          const T = b.t || 'peaking'; if (n.type !== T) n.type = T;
          n.frequency.value = clamp(b.f, EQ_F0, EQ_F1); n.Q.value = clamp(b.q || 1, 0.1, 18); n.gain.value = T === 'highpass' || T === 'lowpass' ? 0 : clamp(b.g || 0, -EQ_DB, EQ_DB);
          n.getFrequencyResponse(freqs, m, ph); for (let z = 0; z < freqs.length; z++) out[z] += 20 * Math.log10(Math.max(m[z], 1e-6)); });
        return out; },
      set(id, v) { P[id] = v; inst.retune(); },
      dispose() { nodes.forEach(n => { try { n.disconnect(); } catch (e) {} }); [i, o, an].forEach(n => { try { n.disconnect(); } catch (e) {} }); }
    };
    inst.rebuild(); return inst;
  }
};
function eqUI(i, k, s) {
  const P = s.p; if (!Array.isArray(P.bands)) P.bands = [];
  const inst = () => { const f = MIXN[i] && MIXN[i].fx[k]; return f && f.inst; };
  const wrap = h('div', { class: 'eqbox' }), cv = h('canvas', { class: 'eqcv' }), info = h('div', { class: 'eqinfo' });
  const FR = new Float32Array(220).map((_, q) => EQ_F0 * Math.pow(EQ_F1 / EQ_F0, q / 219));
  let sel = -1, W = 300, H = 220;
  const fx = (f) => Math.log(f / EQ_F0) / Math.log(EQ_F1 / EQ_F0) * W, xf = (x) => EQ_F0 * Math.pow(EQ_F1 / EQ_F0, clamp(x / W, 0, 1));
  const gy = (g) => H / 2 - g / EQ_DB * (H / 2 - 10), yg = (y) => clamp((H / 2 - y) / (H / 2 - 10) * EQ_DB, -EQ_DB, EQ_DB);
  const push = (rebuild) => { const n = inst(); if (n) { rebuild ? n.rebuild() : n.retune(); } save(); draw(); };
  let looping = false, rafE = 0;
  const draw = () => {
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; W = Math.max(100, r.width || 300); H = 220;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    c.fillStyle = '#12161a'; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#242c34'; c.lineWidth = 1; c.fillStyle = '#6d7985'; c.font = '10px sans-serif';
    for (const f of [30, 50, 100, 200, 500, 1000, 2000, 5000, 10000]) { const x = fx(f); c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); if ([100, 1000, 10000].includes(f)) c.fillText(f >= 1000 ? f / 1000 + 'k' : f, x + 3, H - 4); }
    for (const g of [-12, -6, 0, 6, 12]) { const y = gy(g); c.strokeStyle = g === 0 ? '#3b4650' : '#1d242b'; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); c.fillText((g > 0 ? '+' : '') + g, 3, y - 2); }
    const n = inst(), db = n && n.response ? n.response(FR) : null;
    const spc = n && n.spectrum ? n.spectrum() : null;
    if (spc) {                                                          // espectro en vivo detrás de la curva
      const bw = spc.sr / 2 / spc.db.length; c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W; x += 2) { const f = xf(x), bi = Math.min(spc.db.length - 1, Math.round(f / bw)); let v = spc.db[bi]; if (!isFinite(v)) v = -120; c.lineTo(x, H - clamp((v + 100) / 80, 0, 1) * (H - 16)); }
      c.lineTo(W, H); c.closePath(); c.fillStyle = 'rgba(111,176,255,.28)'; c.fill(); c.strokeStyle = 'rgba(140,200,255,.7)'; c.lineWidth = 1; c.stroke();
    }
    if (db) { c.beginPath(); FR.forEach((f, q) => { const x = fx(f), y = gy(clamp(db[q], -EQ_DB, EQ_DB)); q ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.strokeStyle = '#ffb347'; c.lineWidth = 2.2; c.stroke(); c.lineTo(W, gy(0)); c.lineTo(0, gy(0)); c.closePath(); c.fillStyle = 'rgba(255,179,71,.14)'; c.fill(); }
    P.bands.forEach((b, q) => { const x = fx(b.f), y = gy(b.t === 'highpass' || b.t === 'lowpass' ? 0 : b.g);
      c.beginPath(); c.arc(x, y, q === sel ? 13 : 11, 0, 7); c.fillStyle = q === sel ? '#ffb347' : '#2b3946'; c.fill(); c.lineWidth = 2; c.strokeStyle = q === sel ? '#fff' : '#ffb347'; c.stroke();
      c.fillStyle = q === sel ? '#1a1208' : '#ffd9a0'; c.font = 'bold 11px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(q + 1), x, y + 0.5); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; });
    if (!P.bands.length) { c.fillStyle = '#8a96a2'; c.font = '13px sans-serif'; c.textAlign = 'center'; c.fillText('Tocá para crear una banda', W / 2, H / 2 - 14); c.textAlign = 'left'; }
    if (!looping) paintInfo();
  };
  const frameE = () => { if (!cv.isConnected) { looping = false; return; } looping = true; draw(); looping = false; rafE = requestAnimationFrame(frameE); };
  const fmtQ = (q) => q.toFixed(q < 1 ? 2 : 1);
  const paintInfo = () => {
    info.innerHTML = '';
    const b = P.bands[sel];
    if (!b) { info.append(h('small', {}, 'Tocar: crear banda · Doble toque: borrarla · Mantener y subir/bajar: Q (arriba = más ancha, abajo = más angosta)')); return; }
    const ty = h('select', { class: 'ampmod', 'aria-label': 'Tipo de banda' }, EQ_TYPES.map(([id, nm]) => h('option', { value: id }, nm)));
    ty.value = b.t || 'peaking'; ty.onchange = () => { b.t = ty.value; if (b.t === 'highpass' || b.t === 'lowpass') b.g = 0; push(true); };
    info.append(h('b', {}, 'Banda ' + (sel + 1)), ty, h('span', {}, fmtHz(b.f)), h('span', {}, (b.g > 0 ? '+' : '') + (b.g || 0).toFixed(1) + ' dB'), h('span', {}, 'Q ' + fmtQ(b.q || 1)));
  };
  // gestos
  let drag = null, lastTap = { t: 0, q: -1 };
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const hit = (x, y) => { let best = -1, bd = 22; P.bands.forEach((b, q) => { const d = Math.hypot(fx(b.f) - x, gy(b.t === 'highpass' || b.t === 'lowpass' ? 0 : b.g) - y); if (d < bd) { bd = d; best = q; } }); return best; };
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId); const [x, y] = pos(e), q = hit(x, y);
    drag = { q, x0: x, y0: y, moved: false, qmode: false, q0: q >= 0 ? (P.bands[q].q || 1) : 1, timer: null };
    if (q >= 0) { sel = q; drag.timer = setTimeout(() => { if (drag && !drag.moved) { drag.qmode = true; drag.y0 = drag.ly || drag.y0; if (navigator.vibrate) try { navigator.vibrate(15); } catch (er) {} draw(); } }, 380); draw(); }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return; const [x, y] = pos(e); drag.ly = y;
    if (drag.q < 0) return;
    const b = P.bands[drag.q]; if (!b) return;
    if (drag.qmode) { b.q = clamp(drag.q0 * Math.pow(2, (y - drag.y0) / 50), 0.1, 18); push(false); return; }   // hacia arriba baja la Q, hacia abajo la sube
    if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) < 6) return;
    drag.moved = true; clearTimeout(drag.timer);
    b.f = xf(x); if (b.t !== 'highpass' && b.t !== 'lowpass') b.g = Math.round(yg(y) * 10) / 10; push(false);
  });
  const end = (e) => {
    if (!drag) return; clearTimeout(drag.timer); const d = drag; drag = null;
    if (d.moved || d.qmode) { push(false); return; }
    const [x, y] = pos(e), now = Date.now();
    if (d.q >= 0) {
      if (lastTap.q === d.q && now - lastTap.t < 320) { P.bands.splice(d.q, 1); sel = -1; lastTap = { t: 0, q: -1 }; push(true); return; }   // doble toque: borrar
      lastTap = { t: now, q: d.q }; sel = d.q; draw(); return;
    }
    P.bands.push({ f: Math.round(xf(x)), g: Math.round(yg(y) * 10) / 10, q: 1, t: 'peaking' });   // toque en vacío: crear
    sel = P.bands.length - 1; lastTap = { t: now, q: sel }; push(true);
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', () => { if (drag) { clearTimeout(drag.timer); drag = null; } });
  const out = withK('fx:' + i + ':' + k + ':eq', 'Flora EQ', () => { const q = FXTYPES.eq.params[0];
    return knob(q[1], { min: q[2], max: q[3], value: P.out === undefined ? 0 : P.out, def: q[4], fmt: q[5], step: q[7], onChange: v => { P.out = v; const n = inst(); if (n) n.set('out', v); save(); } }); });
  wrap.append(cv, info, h('div', { class: 'krow' }, out));
  new ResizeObserver(() => draw()).observe(cv); setTimeout(frameE, 0);
  return wrap;
}
/* =============== Flora Compresor y Flora Limiter (visuales) =============== */
const fmtDbv = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB', fmtMs2 = (v) => (v >= 100 ? Math.round(v) : v.toFixed(1)) + ' ms';
const dB2 = (x) => 20 * Math.log10(Math.max(x, 1e-5));
const dynCurve = (x, T, R, K) => {                                   // curva de transferencia estática (dB) con rodilla suave
  if (2 * (x - T) < -K) return x; if (2 * Math.abs(x - T) <= K) return x + (1 / R - 1) * Math.pow(x - T + K / 2, 2) / (2 * K); return T + (x - T) / R; };
const dynAuto = (T, R, K) => 0.6 * dynCurve(0, T, R, K);               // el compresor nativo suma un makeup automático (-0.6 × la salida a 0 dBFS): se compensa para que el nivel sea fiel
function dynCore(P, kind) {                                          // nodos comunes: medidores de entrada/salida + compresor nativo
  const g = () => ctx.createGain(), i = g(), o = g(), comp = ctx.createDynamicsCompressor();
  const anI = ctx.createAnalyser(), anO = ctx.createAnalyser(); anI.fftSize = anO.fftSize = 1024;
  const bi = new Float32Array(1024), bo = new Float32Array(1024), peak = (an, b) => { an.getFloatTimeDomainData(b); let m = 0; for (let q = 0; q < b.length; q++) { const a = Math.abs(b[q]); if (a > m) m = a; } return dB2(m); };
  i.connect(anI); o.connect(anO);
  return { i, o, comp, g, all: [i, o, comp, anI, anO], meter: () => ({ inDb: peak(anI, bi), outDb: peak(anO, bo), gr: comp.reduction }) };
}
FXTYPES.comp = {
  label: 'Flora Compresor', skin: 'dyn', dyn: 'comp', subtitle: 'Compresor visual',
  params: [['thr', 'Threshold', -60, 0, -24, fmtDbv, 1, 0], ['ratio', 'Ratio', 1, 20, 4, (v) => v.toFixed(1) + ':1', 2, 0], ['att', 'Attack', 0.1, 200, 10, fmtMs2, 2.5, 0], ['rel', 'Release', 10, 1000, 120, fmtMs2, 2, 0],
    ['knee', 'Knee', 0, 40, 6, fmtDbv, 1, 0], ['makeup', 'Makeup', 0, 24, 0, fmtDbv, 1, 0], ['mix', 'Mix', 0, 1, 1, pct, 1, 0]],
  make(P) {
    const c = dynCore(P, 'comp'), cg = c.g(), mk = c.g(), dry = c.g(), wet = c.g(), dl = ctx.createDelay(0.05);
    c.i.connect(c.comp); c.comp.connect(cg); cg.connect(mk); mk.connect(wet); wet.connect(c.o); c.i.connect(dl); dl.connect(dry); dry.connect(c.o); dl.delayTime.value = 0.006;   // la ruta seca se retrasa lo mismo que el lookahead del compresor
    const inst = { in: c.i, out: c.o, meter: c.meter,
      retune() { const t = ctx.currentTime, k = c.comp;
        k.threshold.setTargetAtTime(P.thr, t, 0.01); k.ratio.setTargetAtTime(P.ratio, t, 0.01); k.knee.setTargetAtTime(P.knee, t, 0.01);
        k.attack.setTargetAtTime(P.att / 1000, t, 0.01); k.release.setTargetAtTime(P.rel / 1000, t, 0.01);
        cg.gain.setTargetAtTime(Math.pow(10, dynAuto(P.thr, P.ratio, P.knee) / 20), t, 0.01);
        mk.gain.setTargetAtTime(Math.pow(10, P.makeup / 20), t, 0.01); wet.gain.setTargetAtTime(P.mix, t, 0.01); dry.gain.setTargetAtTime(1 - P.mix, t, 0.01); },
      set(id, v) { P[id] = v; inst.retune(); },
      dispose() { [...c.all, cg, mk, dry, wet, dl].forEach(n => { try { n.disconnect(); } catch (e) {} }); } };
    inst.retune(); return inst;
  }
};
FXTYPES.limiter = {
  label: 'Flora Limiter', skin: 'dyn', dyn: 'limiter', subtitle: 'Limitador visual',
  params: [['gain', 'Gain', 0, 24, 0, fmtDbv, 1, 0], ['ceil', 'Ceiling', -12, 0, -1, fmtDbv, 1, 0], ['rel', 'Release', 10, 500, 80, fmtMs2, 2, 0]],
  make(P) {
    const c = dynCore(P, 'limiter'), cg = c.g(), gin = c.g(), clip = ctx.createWaveShaper(); let ck = '';
    gin.gain.value = 1; c.i.connect(gin); gin.connect(c.comp); c.comp.connect(cg); cg.connect(clip); clip.connect(c.o);
    const inst = { in: c.i, out: c.o, meter: c.meter,
      retune() { const t = ctx.currentTime, k = c.comp, ceil = Math.pow(10, P.ceil / 20);
        gin.gain.setTargetAtTime(Math.pow(10, P.gain / 20), t, 0.01); cg.gain.setTargetAtTime(Math.pow(10, dynAuto(P.ceil - 0.5, 20, 0) / 20), t, 0.01);
        k.threshold.setTargetAtTime(P.ceil - 0.5, t, 0.005); k.ratio.value = 20; k.knee.value = 0; k.attack.value = 0; k.release.setTargetAtTime(P.rel / 1000, t, 0.01);
        if (String(P.ceil) !== ck) { ck = String(P.ceil); const N = 2049, cv = new Float32Array(N); for (let q = 0; q < N; q++) cv[q] = clamp((q / (N - 1)) * 2 - 1, -ceil, ceil); clip.curve = cv; } },   // techo duro por si algún pico se escapa
      set(id, v) { P[id] = v; inst.retune(); },
      dispose() { [...c.all, cg, gin, clip].forEach(n => { try { n.disconnect(); } catch (e) {} }); } };
    inst.retune(); return inst;
  }
};
function dynUI(i, k, s) {
  const def = FXTYPES[s.type], kind = def.dyn, P = s.p, inst = () => { const f = MIXN[i] && MIXN[i].fx[k]; return f && f.inst; };
  const cv = h('canvas', { class: 'dyncv' }), wrap = h('div', { class: 'dynbox' }, cv);
  const row = h('div', { class: 'krow' });
  let knobs = {};
  withK('fx:' + i + ':' + k + ':' + s.type, (i === 0 ? 'Master' : mixCfg(i).name) + ' · ' + def.label, () => {
    for (const [id, label, min, max, d, fmt, curve, step] of def.params)
      knobs[id] = row.append(knob(label, { min, max, value: P[id], def: d, fmt, curve, step, onChange: v => { P[id] = v; const f = inst(); if (f) f.set(id, v); save(); } }));
  });
  const ks = [...row.children]; def.params.forEach((q, n) => { knobs[q[0]] = ks[n]; });
  let W = 300, H = 230; const hist = []; let sm = { inDb: -90, outDb: -90 }, raf = 0;
  const L = { lo: -60, hi: 0 };
  const dx = (db) => 10 + (db - L.lo) / (L.hi - L.lo) * (W - 20), dy = (db) => H - 10 - (db - L.lo) / (L.hi - L.lo) * (H - 20);
  const curveOut = (x) => dynCurve(x, P.thr, P.ratio, P.knee);
  const frame = () => {
    if (!cv.isConnected) { cancelAnimationFrame(raf); return; }
    raf = requestAnimationFrame(frame);
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; W = Math.max(120, r.width || 300);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const f = inst(), m = f && f.meter ? f.meter() : { inDb: -90, outDb: -90, gr: 0 };
    sm.inDb = Math.max(m.inDb, sm.inDb - 1.2); sm.outDb = Math.max(m.outDb, sm.outDb - 1.2);
    c.fillStyle = '#12161a'; c.fillRect(0, 0, W, H); c.font = '10px sans-serif'; c.textBaseline = 'alphabetic';
    const grW = 26, plotW = W - grW - 8;
    c.save(); c.beginPath(); c.rect(0, 0, plotW, H); c.clip();
    if (kind === 'comp') {
      c.strokeStyle = '#242c34'; c.fillStyle = '#6d7985'; c.lineWidth = 1;
      for (let d = -60; d <= 0; d += 12) { const x = 10 + (d + 60) / 60 * (plotW - 20), y = dy(d); c.beginPath(); c.moveTo(x, 8); c.lineTo(x, H - 8); c.moveTo(10, y); c.lineTo(plotW - 10, y); c.stroke(); c.fillText(d, x + 2, H - 12); }
      const X = (db) => 10 + (db + 60) / 60 * (plotW - 20), Y = (db) => H - 10 - (db + 60) / 60 * (H - 20);
      c.strokeStyle = '#3b4650'; c.beginPath(); c.moveTo(X(-60), Y(-60)); c.lineTo(X(0), Y(0)); c.stroke();                // sin compresión
      c.strokeStyle = '#ffb347'; c.lineWidth = 2.4; c.beginPath();
      for (let d = -60; d <= 0; d += 1) { const o = clamp(curveOut(d) + P.makeup, -60, 6); d === -60 ? c.moveTo(X(d), Y(o)) : c.lineTo(X(d), Y(o)); } c.stroke();
      const tx = X(P.thr), ty = Y(clamp(curveOut(P.thr) + P.makeup, -60, 6));
      c.strokeStyle = 'rgba(255,179,71,.35)'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(tx, 8); c.lineTo(tx, H - 8); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#ffb347'; c.beginPath(); c.arc(tx, ty, 9, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();     // asa: arrastrar = threshold
      const di = clamp(sm.inDb, -60, 0), dox = X(di), doy = Y(clamp(curveOut(di) + P.makeup, -60, 6));
      c.fillStyle = '#6fe08a'; c.beginPath(); c.arc(dox, doy, 5, 0, 7); c.fill();                                              // punto en vivo
      c.fillStyle = '#8a96a2'; c.fillText('entrada (dB) →', plotW - 82, H - 26); c.fillText('salida', 12, 20);
    } else if (kind === 'duck') {
      const hn = Math.max(60, Math.round(plotW / 2)); hist.push([clamp(m.inDb, -60, 0), clamp(m.duck || 0, 0, 1)]); while (hist.length > hn) hist.shift();
      c.strokeStyle = '#242c34'; c.fillStyle = '#6d7985'; c.lineWidth = 1;
      for (let d = -60; d <= 0; d += 12) { const y = dy(d); c.beginPath(); c.moveTo(0, y); c.lineTo(plotW, y); c.stroke(); c.fillText(d, 3, y - 2); }
      const X = (q) => plotW - (hist.length - q) * 2;
      c.beginPath(); c.moveTo(X(0), H - 10); hist.forEach((v, q) => c.lineTo(X(q), H - 10 - v[1] * (H - 20) * 0.5)); c.lineTo(X(hist.length - 1), H - 10); c.closePath(); c.fillStyle = 'rgba(255,90,70,.55)'; c.fill();   // zona roja: cuánto baja este insert
      c.beginPath(); hist.forEach((v, q) => { const y = dy(v[0]); q ? c.lineTo(X(q), y) : c.moveTo(X(q), y); }); c.strokeStyle = '#6fe08a'; c.lineWidth = 2; c.stroke();                                          // verde: sonido de la fuente
      const ty = dy(-60 + clamp(P.thr, 0, 1) * 50);
      c.strokeStyle = '#6fb1ff'; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(0, ty); c.lineTo(plotW, ty); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#6fb1ff'; c.fillText('umbral', plotW - 44, ty - 4); c.fillStyle = '#8a96a2'; c.fillText(Math.round(P.src || 0) ? 'fuente: ' + mixCfg(Math.round(P.src)).name : '⚠ elegí una fuente (perilla Fuente)', 6, H - 14);
    } else {
      const hn = Math.max(60, Math.round(plotW / 2)); hist.push([m.inDb, m.outDb, clamp(-m.gr, 0, 24)]); while (hist.length > hn) hist.shift();
      const mid = H / 2, rr = H / 2 - 12, lin = (db) => clamp(Math.pow(10, db / 20), 0, 1), X = (q) => plotW - (hist.length - q) * 2;
      c.strokeStyle = '#242c34'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, mid); c.lineTo(plotW, mid); c.stroke();
      c.fillStyle = 'rgba(160,170,180,.35)'; hist.forEach((v, q) => { const a = lin(v[0]) * rr; c.fillRect(X(q), mid - a, 2, a * 2); });                  // gris: onda de entrada
      c.fillStyle = '#4aa3ff'; hist.forEach((v, q) => { const a = lin(v[1]) * rr; c.fillRect(X(q), mid - a, 2, a * 2); });                                // azul: onda de salida (limitada)
      const cl = lin(P.ceil) * rr; c.strokeStyle = '#ffb347'; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(0, mid - cl); c.lineTo(plotW, mid - cl); c.moveTo(0, mid + cl); c.lineTo(plotW, mid + cl); c.stroke(); c.setLineDash([]);   // techo
      c.fillStyle = 'rgba(255,90,70,.8)'; hist.forEach((v, q) => { c.fillRect(X(q), 0, 2, v[2] / 24 * 36); });                                                 // rojo (arriba): reducción
      c.fillStyle = '#8a96a2'; c.fillText('gris: entrada · azul: salida · naranja: techo · rojo: reducción', 6, H - 4);
    }
    c.restore();
    // medidores: entrada y salida (barra fina) + reducción de ganancia
    const bar = (x, w, db, col) => { const hh = clamp((db + 60) / 60, 0, 1) * (H - 20); c.fillStyle = '#1b2127'; c.fillRect(x, 10, w, H - 20); c.fillStyle = col; c.fillRect(x, H - 10 - hh, w, hh); };
    bar(plotW + 4, 5, sm.inDb, '#6fe08a'); if (kind !== 'duck') bar(plotW + 11, 5, sm.outDb, sm.outDb > -1 ? '#ff5a46' : '#4aa3ff');
    const gh = clamp(-m.gr / 24, 0, 1) * (H - 20); c.fillStyle = '#1b2127'; c.fillRect(plotW + 18, 10, 8, H - 20); c.fillStyle = '#ff7a5a'; c.fillRect(plotW + 18, 10, 8, gh);
    c.fillStyle = '#aeb8c2'; c.font = '8px sans-serif'; c.textAlign = 'center'; c.fillText(kind === 'duck' ? 'F' : 'E', plotW + 6.5, 8); if (kind !== 'duck') c.fillText('S', plotW + 13.5, 8); c.fillText('GR', plotW + 22, 8); c.textAlign = 'left';
  };
  // arrastrar el threshold (compresor) o el techo (limiter)
  const key = kind === 'comp' || kind === 'duck' ? 'thr' : 'ceil', q = def.params.find(x => x[0] === key);
  const setVal = (v) => { v = kind === 'duck' ? clamp(Math.round((v + 60) / 50 * 100) / 100, 0, 1) : clamp(Math.round(v * 2) / 2, q[2], q[3]); const kn = knobs[key]; if (kn && kn.setValue) kn.setValue(v, true); else { P[key] = v; const f = inst(); if (f) f.set(key, v); save(); } };
  let dragging = false;
  const fromEv = (e) => { const r = cv.getBoundingClientRect(), plotW = r.width - 34;
    if (kind === 'limiter') return 20 * Math.log10(clamp(Math.abs(e.clientY - r.top - H / 2) / (H / 2 - 12), 0.003, 1));            // altura lineal respecto al centro de la onda
    return kind === 'comp' ? ((e.clientX - r.left - 10) / (plotW - 20)) * 60 - 60 : (1 - (e.clientY - r.top - 10) / (H - 20)) * 60 - 60; };      // limiter y sidechain: la altura marca el nivel
  cv.addEventListener('pointerdown', (e) => { dragging = true; cv.setPointerCapture(e.pointerId); setVal(fromEv(e)); });
  cv.addEventListener('pointermove', (e) => { if (dragging) setVal(fromEv(e)); });
  cv.addEventListener('pointerup', () => { dragging = false; }); cv.addEventListener('pointercancel', () => { dragging = false; });
  wrap.append(row, h('small', { class: 'shint' }, kind === 'comp' ? 'Arrastrá sobre el gráfico para mover el threshold. Punto verde = nivel de entrada en vivo; barra roja = reducción.' : kind === 'duck' ? 'Verde: sonido del insert fuente. Línea azul: umbral (arrastrá en vertical para moverlo). Zona roja: cuánto baja este insert cuando la fuente pasa el umbral.' : 'Arrastrá en vertical sobre el gráfico para mover el techo (línea naranja). Se ve la onda que entra (gris), la que sale limitada (azul) y cuánto baja el limiter (rojo arriba).'));
  setTimeout(frame, 0);
  return wrap;
}
const mixCfg = (i) => (i === 0 ? S.mixer.master : S.mixer.ins[i - 1]);
function mixNodes(i) {
  if (MIXN[i]) return MIXN[i];
  const n = MIXN[i] = { fx: [] };
  if (i === 0) { n.in = master; }
  else {
    n.in = ctx.createGain(); n.fader = ctx.createGain(); n.pan = ctx.createStereoPanner();
    n.an = ctx.createAnalyser(); n.an.fftSize = 256; n.buf = new Uint8Array(n.an.fftSize);
    n.fader.connect(n.pan); n.pan.connect(master); n.pan.connect(n.an);
    rewire(i);
  }
  return n;
}
function rewire(i) {                                      // arma la cadena de efectos de un insert (o del master)
  if (!ctx) return;
  const n = i === 0 ? (MIXN[0] || (MIXN[0] = { fx: [], in: master })) : mixNodes(i), cfg = mixCfg(i), dst = i === 0 ? masterComp : n.fader;
  try { n.in.disconnect(); } catch (e) {}
  cfg.fx.forEach((s) => { if (s && s.type === 'pedal') { const np = Object.fromEntries(FXTYPES.valve.params.map(q => [q[0], q[4]])); for (const key in s.p) np['p_' + key] = s.p[key]; np.m1 = 2; np.module = 1; s.type = 'valve'; s.p = np; } });
  cfg.fx.forEach((s, k) => {
    const cur = n.fx[k];
    if (cur && (!s || cur.type !== s.type)) { cur.inst.dispose(); n.fx[k] = null; }
    if (s && !n.fx[k]) n.fx[k] = { type: s.type, inst: FXTYPES[s.type].make(s.p) };
  });
  let prev = n.in;
  cfg.fx.forEach((s, k) => { if (s && s.on && n.fx[k]) { prev.connect(n.fx[k].inst.in); prev = n.fx[k].inst.out; } });
  prev.connect(dst);
  applyInsert(i);
}
function applyInsert(i) {
  if (!ctx) return;
  const cfg = mixCfg(i), t = ctx.currentTime;
  if (i === 0) { master.gain.setTargetAtTime(mastVol(cfg.vol), t, 0.01); return; }
  const n = MIXN[i]; if (!n) return;
  const anySolo = S.mixer.ins.some(x => x.solo);
  n.fader.gain.setTargetAtTime(cfg.mute || (anySolo && !cfg.solo) ? 0 : cfg.vol, t, 0.01);
  n.pan.pan.setTargetAtTime(cfg.pan, t, 0.01);
  applySends(i);
}
function applySends(i) {                                  // envíos: salida post-fader del insert hacia inserts de número mayor (sin bucles)
  if (!ctx || i === 0) return; const n = MIXN[i]; if (!n) return;
  const cfg = mixCfg(i), snd = n.snd || (n.snd = {}), want = new Map((cfg.sends || []).filter(x => x.to > i && x.to <= NINS).map(x => [x.to, x.lvl])), t = ctx.currentTime;
  for (const to of Object.keys(snd)) if (!want.has(+to)) { try { snd[to].disconnect(); } catch (e) {} delete snd[to]; }
  for (const [to, lvl] of want) { let g = snd[to]; if (!g) { g = ctx.createGain(); g.gain.value = 0; n.pan.connect(g); g.connect(mixNodes(to).in); snd[to] = g; } g.gain.setTargetAtTime(lvl, t, 0.01); }
}
const applyAllInserts = () => { for (let i = 1; i <= NINS; i++) applyInsert(i); };
let mixSel = 0;
function renderMixer() {
  const box = $('#mixerBody'); if (!box) return;
  box.innerHTML = '';
  const used = new Set(S.channels.map(c => c.insert || 0));
  for (let i = 0; i <= NINS; i++) {
    const cfg = mixCfg(i);
    const u0 = g2u(cfg.vol), fader = h('div', { class: 'fader', style: `--y:${98 - u0 * 96}%` }, h('i'));
    const meter = h('div', { class: 'meter', 'data-i': i, style: '--l:0%' }, h('i'));
    if (i === 0) meter.id = 'mMeter';
    const db = h('div', { class: 'db' }, fmtDb(cfg.vol));
    let drag = false;
    const move = (e) => {
      const r = fader.getBoundingClientRect(), pcy = clamp((e.clientY - r.top) / r.height * 100, 2, 98), u = (98 - pcy) / 96;
      cfg.vol = Math.round(u2g(u) * 1000) / 1000; fader.style.setProperty('--y', pcy + '%'); db.textContent = fmtDb(cfg.vol); applyInsert(i);
    };
    fader.addEventListener('pointerdown', (e) => { drag = true; fader.setPointerCapture(e.pointerId); move(e); });
    fader.addEventListener('pointermove', (e) => { if (drag) move(e); });
    fader.addEventListener('pointerup', () => { drag = false; save(); });
    fader.addEventListener('dblclick', () => { cfg.vol = i === 0 ? 0.85 : 1; applyInsert(i); save(); renderMixer(); });
    { const pid = 'mix' + i + ':vol', nmx = i === 0 ? 'Master' : cfg.name;
      KREG.set(pid, { pid, label: nmx + ' · Volumen', fmt: (u) => fmtDb(u2g(u)) + ' dB', min: 0, max: 1, curve: 1, u: () => g2u(cfg.vol),
        setU: (u) => { cfg.vol = Math.round(u2g(u) * 1000) / 1000; fader.style.setProperty('--y', (98 - u * 96) + '%'); db.textContent = fmtDb(cfg.vol); applyInsert(i); }, val: (u) => u });
      holdAuto(fader, () => KREG.get(pid)); }
    const nm = h('button', { class: 'nm', onclick: () => { mixSel = i; renderMixer(); } }, i === 0 ? 'Master' : cfg.name, used.has(i) && i ? h('b', { class: 'dot' }, '●') : '');
    const kids = [nm];
    if (i > 0) kids.push(withK('mix' + i, cfg.name, () => knob('Pan', { min: -1, max: 1, value: cfg.pan, def: 0, fmt: panF, onChange: v => { cfg.pan = v; applyInsert(i); save(); } })));
    else kids.push(h('div', { style: 'height:58px' }));
    kids.push(h('div', { class: 'fwrap' }, meter, fader), db);
    if (i > 0) {
      const mb = h('span', { class: cfg.mute ? 'on' : '', onclick: () => { cfg.mute = !cfg.mute; mb.classList.toggle('on', cfg.mute); applyAllInserts(); save(); } }, 'M');
      const sb = h('span', { class: cfg.solo ? 'on' : '', onclick: () => { cfg.solo = !cfg.solo; applyAllInserts(); save(); renderMixer(); } }, 'S');
      kids.push(h('div', { class: 'mini' }, mb, sb));
    }
    box.append(h('div', { class: 'strip' + (i === 0 ? ' master' : '') + (mixSel === i ? ' sel' : '') }, kids));
  }
  renderMixFx();
}
function renderMixFx() {
  const box = $('#mixFx'); if (!box) return;
  box.innerHTML = '';
  const cfg = mixCfg(mixSel), title = mixSel === 0 ? 'Master' : cfg.name;
  box.append(h('div', { class: 'mxh' }, h('b', {}, 'Efectos · ' + title),
    mixSel > 0 ? h('button', { class: 'rchip', onclick: async () => { const v = await dialog({ title: 'Nombre del insert', input: true, value: cfg.name, ok: 'Guardar' }); if (v && v.trim()) { cfg.name = v.trim().slice(0, 14); save(); renderMixer(); } } }, '✎ Nombre') : ''));
  cfg.fx.forEach((s, k) => {
    const sel = h('select', { class: 'insel', 'aria-label': 'Efecto ' + (k + 1), onchange: (e) => {
      const ty = e.target.value;
      cfg.fx[k] = ty ? { type: ty, on: true, p: Object.fromEntries(FXTYPES[ty].params.map(q => [q[0], q[4]])) } : null;
      rewire(mixSel); save(); renderMixFx();
    } }, h('option', { value: '' }, '— Vacío —'), Object.entries(FXTYPES).map(([id, f]) => h('option', { value: id }, f.label)));
    sel.value = s ? s.type : '';
    const row = h('div', { class: 'slot' }, h('span', { class: 'sn' }, String(k + 1)), sel);
    if (s) {
      const pw = h('button', { class: 'rchip' + (s.on ? ' on' : ''), 'aria-label': 'Activar efecto', onclick: () => { s.on = !s.on; rewire(mixSel); save(); pw.classList.toggle('on', s.on); } }, '⏻');
      row.append(pw, h('button', { class: 'rchip', onclick: () => openFx(mixSel, k) }, 'Editar'));
    }
    box.append(row);
  });
  if (mixSel > 0) {                                                   // envíos a otros inserts (solo hacia números mayores)
    const sends = cfg.sends || (cfg.sends = []);
    const hd = h('div', { class: 'mxh' }, h('b', {}, 'Envíos'));
    const targets = []; for (let t = mixSel + 1; t <= NINS; t++) targets.push(t);
    if (targets.length) hd.append(h('button', { class: 'rchip', onclick: () => { const free = targets.find(t => !sends.some(x => x.to === t)); if (free == null) return flash('Ya enviás a todos los inserts posibles'); sends.push({ to: free, lvl: 0.5 }); applySends(mixSel); save(); renderMixFx(); } }, '+ Envío'));
    box.append(hd);
    if (!sends.length) box.append(h('small', { class: 'shint' }, 'Un envío manda una copia de este insert a otro (por ejemplo, a un insert con reverb). Solo hacia inserts de número mayor.'));
    sends.forEach((sd, q) => {
      const sel = h('select', { class: 'insel', 'aria-label': 'Destino del envío', onchange: (e) => { sd.to = +e.target.value; applySends(mixSel); save(); renderMixFx(); } }, targets.map(t => h('option', { value: t }, mixCfg(t).name)));
      sel.value = sd.to;
      const lv = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: sd.lvl, class: 'sndlvl', 'aria-label': 'Nivel del envío', oninput: (e) => { sd.lvl = +e.target.value; applySends(mixSel); save(); } });
      box.append(h('div', { class: 'slot' }, h('span', { class: 'sn' }, '→'), sel, lv, h('button', { class: 'rchip', 'aria-label': 'Quitar envío', onclick: () => { sends.splice(q, 1); applySends(mixSel); save(); renderMixFx(); } }, '✕')));
    });
  }
}

let curFxSheet = null;
function pedalUI(i, k, s, pre, onRemove) {
  pre = pre || '';
  const cfg = mixCfg(i), P = s.p, wrap = h('div', { class: 'pedal' });
  const live = (id, v) => { P[pre + 'p_' + id] = v; const f = MIXN[i] && MIXN[i].fx[k]; if (f) f.inst.set(pre + 'p_' + id, v); save(); };
  const kn = (id, label) => { const q = PEDAL.params.find(x => x[0] === id);
    return knob(label || q[1], { min: q[2], max: q[3], value: P[pre + 'p_' + id], def: q[4], fmt: q[5], curve: q[6], step: q[7], onChange: v => live(id, v) }); };
  const module = (title, id, names, extra) => {
    const sel = h('select', { class: 'pdisp', 'aria-label': title }, names.map((n, j) => h('option', { value: j }, n)));
    const paint = () => { sel.value = String(Math.round(P[pre + 'p_' + id])); };
    sel.onchange = () => { live(id, +sel.value); };
    const step = (d) => { live(id, (Math.round(P[pre + 'p_' + id]) + d + names.length) % names.length); paint(); };
    paint();
    return h('div', { class: 'pmod' }, h('div', { class: 'ptit' }, h('i'), title),
      h('div', { class: 'pdial' }, sel),
      h('div', { class: 'parr' }, h('button', { onclick: () => step(-1), 'aria-label': 'Anterior' }, '▼'), h('button', { onclick: () => step(1), 'aria-label': 'Siguiente' }, '▲')),
      h('div', { class: 'pkn' }, extra));
  };
  const pk = (id) => { const q = PEDAL.params.find(x => x[0] === id), key = pre + 'p_' + id; let ref;
    const k = knob(q[1], { min: q[2], max: q[3], value: P[key], def: q[4], fmt: q[5], step: q[7], onChange: v => { live(id, v); ref && ref(v); } });
    k.classList.add('pexhid'); return { k, bind: (f) => { ref = f; } }; };
  const kPos = pk('pedPos'), kOn = pk('pedOn'), kMode = pk('pedMode');
  const pedBar = h('div', { class: 'pedx' }, h('div', { class: 'pedxfill' }), h('div', { class: 'pedxtoe' }), h('span', { class: 'pedxl' }, 'HEEL'), h('span', { class: 'pedxr' }, 'TOE'));
  const paintPos = (v) => { pedBar.style.setProperty('--pos', (v * 100) + '%'); };
  paintPos(kPos.k.getValue()); kPos.bind(paintPos);
  const moveBar = (e) => { const r = pedBar.getBoundingClientRect(); kPos.k.setValue(clamp((e.clientX - r.left) / r.width, 0, 1), true); };
  pedBar.addEventListener('pointerdown', (e) => { pedBar.setPointerCapture(e.pointerId); moveBar(e); });
  pedBar.addEventListener('pointermove', (e) => { if (pedBar.hasPointerCapture(e.pointerId)) moveBar(e); });
  holdAuto(pedBar, () => kPos.k.autoInfo);
  const onBtn = h('button', { class: 'pled2' + (kOn.k.getValue() >= 0.5 ? ' on' : ''), onclick: () => kOn.k.setValue(kOn.k.getValue() >= 0.5 ? 0 : 1, true) }, h('i'), 'PEDAL FX');
  const modeBtn = h('button', { class: 'pmode', onclick: () => kMode.k.setValue(kMode.k.getValue() >= 0.5 ? 0 : 1, true) });
  const paintOn = () => { onBtn.classList.toggle('on', kOn.k.getValue() >= 0.5); modeBtn.textContent = kMode.k.getValue() >= 0.5 ? 'VOL' : 'WAH'; pedBar.classList.toggle('off', kOn.k.getValue() < 0.5); };
  kOn.bind(paintOn); kMode.bind(paintOn); paintOn();
  holdAuto(onBtn, () => kOn.k.autoInfo); holdAuto(modeBtn, () => kMode.k.autoInfo);
  const expRow = h('div', { class: 'pexp' }, h('div', { class: 'pexc' }, onBtn, modeBtn), pedBar, kPos.k, kOn.k, kMode.k);
  const power = h('button', { class: 'ppad' + (s.on ? ' on' : ''), onclick: () => { s.on = !s.on; rewire(i); save(); power.classList.toggle('on', s.on); } }, 'BYPASS', h('small', {}, 'activar / saltear'));
  wrap.append(
    h('div', { class: 'ptop' }, h('div', { class: 'pled' }, String(k + 1).padStart(2, '0')),
      h('div', { class: 'pknobs' }, kn('gain'), kn('treble'), kn('middle'), kn('bass'), kn('volume'))),
    h('div', { class: 'pmods' },
      module('AMP TYPE', 'amp', PED_AMPS, []),
      module('MODULATION', 'mod', PED_MODS, [kn('depthM', 'Depth'), kn('speedM', 'Speed')]),
      module('AMBIENCE', 'amb', PED_AMBS, [kn('depthA', 'Depth')])),
    expRow,
    h('div', { class: 'pfoot' }, h('div', { class: 'plogo' }, 'Flora', h('b', {}, 'Pedal')), power));
  return wrap;
}
function fxKnobs(i, k, rebuild) {
  const cfg = mixCfg(i), s = cfg.fx[k]; if (!s) return h('div');
  const def = FXTYPES[s.type], nm = (i === 0 ? 'Master' : cfg.name) + ' · ';
  if (def.skin === 'eq') return eqUI(i, k, s);
  if (def.skin === 'dyn') return dynUI(i, k, s);
  if (def.skin !== 'amp') {
    const row = h('div', { class: 'krow' });
    withK('fx:' + i + ':' + k + ':' + s.type, nm + def.label, () => {
      for (const [id, label, min, max, d, fmt, curve, step] of def.params)
        row.append(knob(label, { min, max, value: s.p[id], def: d, fmt, curve, step, onChange: v => { s.p[id] = v; const f = MIXN[i] && MIXN[i].fx[k]; if (f) f.inst.set(id, v); save(); } }));
    });
    return row;
  }
  if (s.p.m1 === undefined) { s.p.m1 = Math.round(s.p.module || 0) + 1; if (s.p.m2 === undefined) s.p.m2 = 0; }
  const live = (id, v) => { s.p[id] = v; const f = MIXN[i] && MIXN[i].fx[k]; if (f) f.inst.set(id, v); save(); };
  const wrap = h('div', { class: 'fxbody' });
  const cnt = Math.max(2, Math.round(s.p.mcount || 2));
  for (let n = 1; n <= cnt; n++) {
    fillSlot(s.p, n);
    const t = Math.round(s.p['m' + n] || 0), [ampPre, pedPre, gatePre] = slotPre(n), sfx = n === 1 ? '' : n === 2 ? 's2' : 's' + n;
    const sel = h('select', { class: 'ampmod', 'aria-label': 'Módulo ' + n }, VALVE_SLOT.map((x, j) => h('option', { value: j }, x)));
    sel.value = String(t);
    const setT = (v) => { live('m' + n, v); rebuild && rebuild(); };
    const quit = () => {                                  // ✕: vacía el módulo; si es de los agregados y queda al final, desaparece la sección
      live('m' + n, 0); let c = cnt; while (c > 2 && !Math.round(s.p['m' + c] || 0)) c--;
      if (c !== cnt) live('mcount', c); rebuild && rebuild(); };
    sel.onchange = () => setT(+sel.value);
    const head = h('div', { class: 'modsw' }, h('small', {}, 'MÓDULO ' + n), sel, (t || n > 2) ? h('button', { class: 'modx', 'aria-label': 'Quitar módulo', onclick: quit }, '✕') : null);
    let body;
    if (t === 1) {
      const row = h('div', { class: 'krow' });
      withK('fx:' + i + ':' + k + ':' + s.type + (n === 1 ? '' : ':' + sfx + 'a'), nm + 'Flora Valve ' + n, () => {
        for (const [id, label, min, max, d, fmt, curve, step] of AMP_PARAMS) { const key = ampPre + id;
          row.append(knob(label, { min, max, value: s.p[key], def: d, fmt, curve, step, onChange: v => live(key, v) })); }
      });
      body = h('div', { class: 'ampface' }, h('div', { class: 'amphead' }, h('small', {}, 'FLORA VALVE'), h('i', {}, VALVE_SLOT[1]), h('span', { class: 'amplamp' })),
        h('div', { class: 'amppanel' }, row), h('div', { class: 'ampgrille' }, h('div', { class: 'amplogo' }, 'Flora')));
    } else if (t === 2) {
      body = withK('fx:' + i + ':' + k + ':' + s.type + (n === 1 ? ':ped' : ':' + sfx + 'p'), nm + 'Pedalera ' + n, () => pedalUI(i, k, s, ampPre, () => setT(0)));
    } else if (t === 3) {
      const gp = gatePre, row = h('div', { class: 'krow' });
      withK('fx:' + i + ':' + k + ':' + s.type + (n === 1 ? ':gate' : ':' + sfx + 'g'), nm + 'Noise gate ' + n, () => {
        for (const [id, label, min, max, d, fmt, curve, step] of GATE.params) { const key = gp + id;
          row.append(knob(label, { min, max, value: s.p[key], def: d, fmt, curve, step, onChange: v => live(key, v) })); }
      });
      body = h('div', { class: 'gatebox' }, h('div', { class: 'ptit' }, h('i'), 'FLORA NOISE GATE'), row, h('small', {}, 'Silencia la señal por debajo del umbral (corta zumbidos y ruido entre notas)'));
    } else body = h('div', { class: 'modempty' }, 'Módulo vacío: elegí un amplificador, la pedalera o el noise gate.');
    wrap.append(h('div', { class: 'modslot' }, head, body));
  }
  wrap.append(h('button', { class: 'modadd', 'aria-label': 'Agregar módulo', onclick: () => { live('mcount', cnt + 1); rebuild && rebuild(); } }, '+'));
  return wrap;
}
function openFx(i, k) {
  const cfg = mixCfg(i), s = cfg.fx[k]; if (!s) return;
  const def = FXTYPES[s.type], body = h('div', { class: 'fxbody' });
  const render = () => { body.innerHTML = ''; const c = fxKnobs(i, k, render); body.append(def.skin === 'amp' ? c : h('div', { class: 'box' }, c)); };
  render();
  curFxSheet = sheet(def.label + ' · ' + (i === 0 ? 'Master' : cfg.name), body);
}

/* =============== samples (panel derecho) =============== */
const SMP = new Map();                                    // id -> { buf, peaks }
const defEd = () => ({ vol: 0.8, pan: 0, pitch: 0, st: 0, start: 0, end: 1, mode: 'resample' });   // st = log2(factor de tiempo)
const edOf = (sm) => sm.ed || (sm.ed = defEd());
const edKey = (sm) => { const d = edOf(sm); return [d.pitch, d.st, d.start, d.end, d.mode].join('|'); };
const effDur = (sm) => { const d = edOf(sm), tr = (d.end - d.start) * sm.dur, r = Math.pow(2, d.st), pr = Math.pow(2, d.pitch / 12); return d.mode === 'resample' ? tr * r / pr : tr * r; };
const clipBars = (c) => { if (c.aid != null) { const a = S.autos.find(x => x.id === c.aid); return a ? a.len : 1; } const s = S.samples.find(x => x.id === c.sid); return s ? Math.max(0.25, effDur(s) / (STEPS * stepDur())) : 1; };
const PREP = new Map();                                   // id -> { key, buf, rate }: audio ya procesado (resample / stretch / stretch pro)
async function stretchChans(ch, ratio, pro) {             // estiramiento de tiempo sin cambiar el tono: OLA (Stretch) o WSOLA (Stretch Pro)
  const n = ch[0].length, G = pro ? 2048 : 1536, Hs = G >> 1, Ha = Hs / ratio, nout = Math.ceil(n * ratio) + G;
  const outs = ch.map(() => new Float32Array(nout)), norm = new Float32Array(nout), win = new Float32Array(G);
  for (let i = 0; i < G; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / G);
  const mono = ch.length > 1 ? ch[0].map((v, i) => (v + ch[1][i]) * 0.5) : ch[0], Dl = pro ? 384 : 0;
  let prev = 0, k = 0;
  for (let o = 0; o + G <= nout; o += Hs, k++) {
    let p = Math.round(k * Ha); if (p >= n) break;
    if (pro && k > 0) {
      const nat = prev + Hs; let best = -1e30, bo = 0;
      if (nat + Hs < n) for (let off = -Dl; off <= Dl; off += 2) { const q = p + off; if (q < 0 || q + Hs >= n) continue; let c = 0; for (let i = 0; i < Hs; i += 4) c += mono[nat + i] * mono[q + i]; if (c > best) { best = c; bo = off; } }
      p = Math.max(0, p + bo);
    }
    for (let i = 0; i < G; i++) { const w = win[i]; norm[o + i] += w; const idx = p + i; if (idx < n) for (let c = 0; c < ch.length; c++) outs[c][o + i] += ch[c][idx] * w; }
    prev = p;
    if (k % 30 === 0) await new Promise(r => setTimeout(r, 0));
  }
  const L = Math.max(1, Math.floor(n * ratio));
  return outs.map(a => { const r = new Float32Array(L); for (let i = 0; i < L; i++) r[i] = norm[i] > 0.05 ? a[i] / norm[i] : a[i]; return r; });
}
async function prepare(sm) {
  const e = SMP.get(sm.id); if (!e) return null;
  const d = edOf(sm), key = edKey(sm), cur = PREP.get(sm.id); if (cur && cur.key === key) return cur;
  const B = e.buf, a = Math.floor(d.start * B.length), b = Math.max(a + 64, Math.floor(d.end * B.length));
  const r = Math.pow(2, d.st), pr = Math.pow(2, d.pitch / 12);
  let buf, rate;
  if (d.mode === 'resample') {
    rate = pr / r;
    if (a === 0 && b >= B.length) buf = B;
    else { buf = new AudioBuffer({ numberOfChannels: B.numberOfChannels, length: Math.min(b, B.length) - a, sampleRate: B.sampleRate }); for (let c = 0; c < B.numberOfChannels; c++) buf.copyToChannel(B.getChannelData(c).subarray(a, Math.min(b, B.length)), c); }
  } else {
    rate = pr;
    const chans = []; for (let c = 0; c < B.numberOfChannels; c++) chans.push(B.getChannelData(c).subarray(a, Math.min(b, B.length)));
    const out = await stretchChans(chans, r * pr, d.mode === 'pro');
    if (edKey(sm) !== key) return prepare(sm);          // los parámetros cambiaron mientras se procesaba
    buf = new AudioBuffer({ numberOfChannels: out.length, length: out[0].length, sampleRate: B.sampleRate }); out.forEach((x, c) => buf.copyToChannel(x, c));
  }
  const res = { key, buf, rate }; PREP.set(sm.id, res); return res;
}
function playSm(sm, t) {
  const pr = PREP.get(sm.id);
  if (!pr || pr.key !== edKey(sm)) { prepare(sm); return; }
  const d = edOf(sm), src = ctx.createBufferSource(), g = ctx.createGain(), pn = ctx.createStereoPanner();
  src.buffer = pr.buf; src.playbackRate.value = pr.rate; g.gain.value = d.vol * 1.25; pn.pan.value = d.pan;
  src.connect(g); g.connect(pn); pn.connect(sm.insert > 0 && sm.insert <= NINS ? mixNodes(sm.insert).in : master); liveSrc.add(src); src.onended = () => liveSrc.delete(src); src.start(t);
}
const liveSrc = new Set();
function playSampleAt(buf, t) {
  const src = ctx.createBufferSource(); src.buffer = buf; src.connect(master);
  liveSrc.add(src); src.onended = () => liveSrc.delete(src); src.start(t);
}
function stopSamplesX() {}
function stopSamples() { liveSrc.forEach(s => { try { s.stop(); } catch (e) {} }); liveSrc.clear(); }
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('flora-samples', 1); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idbOp = async (mode, fn) => { const d = await idb(); return new Promise((res, rej) => { const tx = d.transaction('a', mode), rq = fn(tx.objectStore('a')); tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => rej(tx.error); }); };
async function decodeSample(ab) {
  const oc = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
  const buf = await new Promise((res, rej) => oc.decodeAudioData(ab, res, rej));
  const d = buf.getChannelData(0), N = 240, step = Math.max(1, Math.floor(d.length / N)), peaks = [];
  for (let i = 0; i < N; i++) { let m = 0; for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += Math.max(1, step >> 4)) m = Math.max(m, Math.abs(d[j])); peaks.push(m); }
  return { buf, peaks };
}
async function addSample(name, ab) {
  try {
    const copy = ab.slice(0), e = await decodeSample(ab), id = S.nextSmp++;
    SMP.set(id, e); await idbOp('readwrite', st => st.put(copy, id));
    S.samples.push({ id, name, dur: e.buf.duration }); await prepare(S.samples[S.samples.length - 1]); save(); renderSamples(); flash('Sample cargado: ' + name);
  } catch (err) { flash('No se pudo leer el audio: ' + name); }
}

/* ---- recarga de archivos externos al abrir un proyecto: SoundFonts (.sf2) y samples ---- */
function fsFind(name, prefer) {                            // busca un archivo por nombre en la carpeta de trabajo (hasta 4 niveles; primero la carpeta preferida)
  if (!FS() || !fsLoadRoot() || !name) return null;
  const want = name.toLowerCase(); let queue = [fsRoot.id], depth = 0, seen = 0;
  const top = fsList(fsRoot.id) || [], pf = prefer && top.find(x => x.dir && x.name.toLowerCase() === prefer.toLowerCase());
  if (pf) { const hit = (fsList(pf.id) || []).find(x => !x.dir && x.name.toLowerCase() === want); if (hit) return hit; }
  while (queue.length && depth < 4) {
    const next = [];
    for (const id of queue) for (const it of (id === fsRoot.id ? top : fsList(id) || [])) {
      if (++seen > 3000) return null;
      if (!it.dir && it.name.toLowerCase() === want) return it;
      if (it.dir) next.push(it.id);
    }
    queue = next; depth++;
  }
  return null;
}
async function cacheSf(ch, name, ab) {                     // guarda una copia del .sf2 en el dispositivo para reabrirlo sin buscarlo
  const key = 'sf:' + name + ':' + ab.byteLength;
  try { await idbOp('readwrite', st => st.put(ab.slice(0), key)); ch.params.sfKey = key; ch.params.sfMissing = false; save(); } catch (e) {}
}
async function restoreSf(ch) {
  const p = ch.params; let ab = null;
  try { if (p.sfKey) ab = await idbOp('readonly', st => st.get(p.sfKey)); } catch (e) {}
  if (!ab) {
    const it = fsFind(p.sfName, 'My Soundfonts');
    const t = it && FS().readFile(it.id);
    if (t) { ab = b64ToU8(t).buffer; cacheSf(ch, p.sfName, ab); }
  }
  if (!ab) { p.sfMissing = true; return false; }
  try {
    const sf = window.SF2.parse(ab), i = p.preset >= 0 && p.preset < sf.presets.length ? p.preset : (sf.order[0] || 0);
    sf.zones = sf.resolve(i); p.preset = i; p.presetName = sf.presets[i].name; p.sfMissing = false; SF.set(ch.id, sf); return true;
  } catch (e) { p.sfMissing = true; return false; }
}
async function restoreSfAll() {
  let miss = [];
  for (const c of S.channels) if (c.type === 'sf2') {
    if (c.params.sfDefault !== false) { useDefaultSf(c).catch(() => {}); continue; }
    if (!await restoreSf(c)) miss.push(c.params.sfName || c.name);
  }
  if (miss.length) flash('Falta el SoundFont: ' + [...new Set(miss)].join(', ') + ' (ponelo en tu carpeta de trabajo o elegilo en el SF2 Player)');
  renderRack();
}
async function loadSamplesStored() {
  for (const sm of S.samples.slice()) {
    try { const ab = await idbOp('readonly', st => st.get(sm.id)); if (ab) SMP.set(sm.id, await decodeSample(ab)); } catch (e) {}
    if (!SMP.has(sm.id)) {                                  // no está en el dispositivo (p. ej. proyecto abierto desde otro lado): se busca por nombre en la carpeta de trabajo
      try { const it = fsFind(sm.name); const t = it && FS().readFile(it.id);
        if (t) { const ab = b64ToU8(t).buffer.slice(0); SMP.set(sm.id, await decodeSample(ab.slice(0))); await idbOp('readwrite', st => st.put(ab, sm.id)); flash('Audio recuperado: ' + sm.name); } } catch (e) {}
    }
  }
  for (const sm of S.samples) await prepare(sm);
  for (const c of S.channels) if (c.type === 'sampler') { await spRestore(c); spWarm(c); }
  renderSamples(); refreshClips();
}
function renderSamples() {
  const box = $('#smpList'); if (!box) return; box.innerHTML = ''; renderAutos();
  if (!S.samples.length) box.append(h('div', { class: 'fempty' }, h('p', {}, 'Todavía no hay samples. Cargá un archivo de audio y arrastrá el ⠿ hasta la playlist.')));
  for (const sm of S.samples) {
    const grip = h('span', { class: 'sgrip' + (SMP.has(sm.id) ? '' : ' miss'), title: SMP.has(sm.id) ? 'Arrastrar a la playlist' : 'Falta el archivo de audio: ponelo en tu carpeta de trabajo y reabrí el proyecto' }, SMP.has(sm.id) ? '⠿' : '⚠');
    grip.addEventListener('pointerdown', (e) => startSmpDrag(e, sm, grip));
    box.append(h('div', { class: 'sitem' }, grip,
      smpName(sm),
      h('button', { class: 'sdel', 'aria-label': 'Quitar', onclick: async () => {
        if (OPT.confirm && !await dialog({ title: 'Quitar sample', text: sm.name + ' y sus clips en la playlist.', ok: 'Quitar' })) return;
        S.samples = S.samples.filter(x => x.id !== sm.id); S.clips = S.clips.filter(c => c.sid !== sm.id); SMP.delete(sm.id); PREP.delete(sm.id);
        try { await idbOp('readwrite', st => st.delete(sm.id)); } catch (e) {}
        save(); renderSamples(); refreshClips();
      } }, '✕')));
  }
}
function renderAutos() {
  const box = $('#autoList'); if (!box) return; box.innerHTML = '';
  if (!S.autos.length) box.append(h('div', { class: 'fempty' }, h('p', {}, 'Mantené presionado cualquier perilla o fader para crear su automatización, y arrastrala a la playlist.')));
  for (const a of S.autos) {
    const grip = h('span', { class: 'sgrip', title: 'Arrastrar a la playlist' }, '∿');
    grip.addEventListener('pointerdown', (e) => startSmpDrag(e, { aid: a.id, name: a.label }, grip));
    box.append(h('div', { class: 'sitem auto' }, grip,
      h('button', { class: 'snm', onclick: () => editAuto(a) }, a.label, h('small', {}, a.len + ' compases · ' + a.pts.length + ' puntos')),
      h('button', { class: 'sdel', 'aria-label': 'Quitar', onclick: async () => {
        if (OPT.confirm && !await dialog({ title: 'Quitar automatización', text: a.label + ' y sus clips en la playlist.', ok: 'Quitar' })) return;
        S.autos = S.autos.filter(x => x.id !== a.id); S.clips = S.clips.filter(c => c.aid !== a.id); save(); renderAutos(); refreshClips();
      } }, '✕')));
  }
}
function editAuto(a) {
  const W = 480, H = 220, cv = h('canvas', { class: 'sedit aedit', width: W, height: H }), info = h('div', { class: 'tag' }, '');
  let erase = false, sel = -1;
  const reg = () => KREG.get(a.pid);
  const sn = { x: !!S.ui.asx, y: !!S.ui.asy };                      // snap a la grilla: X = 1/4 de compás, Y = 1/16 del rango
  const snX = (v) => sn.x ? clamp(Math.round(v * a.len * 4) / (a.len * 4), 0, 1) : v, snY = (v) => sn.y ? clamp(Math.round(v * 16) / 16, 0, 1) : v;
  const draw = () => {
    const x = cv.getContext('2d'); x.clearRect(0, 0, W, H);
    x.strokeStyle = '#2a3139'; x.lineWidth = 1; x.beginPath();
    for (let i = 1; i < a.len * 4; i++) { const X = i / (a.len * 4) * W; x.moveTo(X, 0); x.lineTo(X, H); }
    for (let i = 1; i < 4; i++) { x.moveTo(0, i * H / 4); x.lineTo(W, i * H / 4); } x.stroke();
    x.strokeStyle = '#3a4550'; x.beginPath(); for (let i = 1; i < a.len; i++) { const X = i / a.len * W; x.moveTo(X, 0); x.lineTo(X, H); } x.stroke();
    x.strokeStyle = '#6fb1ff'; x.lineWidth = 3; x.beginPath(); a.pts.forEach(([px, py], i) => { const X = px * W, Y = (1 - py) * H; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.stroke();
    a.pts.forEach(([px, py], i) => { x.fillStyle = i === sel ? '#ffa534' : '#fff'; x.beginPath(); x.arc(px * W, (1 - py) * H, i === sel ? 9 : 7, 0, 7); x.fill(); });
    const r = reg(), p = a.pts[sel];
    info.textContent = a.label + (p && r ? ' · ' + r.fmt(r.val(p[1])) : '') + (erase ? ' · modo borrar' : '');
  };
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp(1 - (e.clientY - r.top) / r.height, 0, 1), r]; };
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId); const [x, y, r] = pos(e);
    let best = -1, bd = 1e9; a.pts.forEach(([px, py], i) => { const d = Math.hypot((px - x) * r.width, (py - y) * r.height); if (d < bd) { bd = d; best = i; } });
    if (bd < 22) { if (erase) { if (a.pts.length > 2 && best > 0 && best < a.pts.length - 1) a.pts.splice(best, 1); sel = -1; } else sel = best; }
    else if (!erase) { const sx = clamp(snX(x), 0.002, 0.998), i = a.pts.findIndex(p => p[0] > sx); const at = i < 0 ? a.pts.length : i; a.pts.splice(at, 0, [sx, snY(y)]); sel = at; }
    draw();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!cv.hasPointerCapture(e.pointerId) || sel < 0 || !a.pts[sel]) return; const [x, y] = pos(e), last = a.pts.length - 1;
    a.pts[sel][1] = snY(y);
    if (sel > 0 && sel < last) a.pts[sel][0] = clamp(snX(x), a.pts[sel - 1][0] + 0.002, a.pts[sel + 1][0] - 0.002);
    draw();
  });
  cv.addEventListener('pointerup', () => { save(); refreshClips(); renderAutos(); });
  const be = h('button', { class: 'rchip', onclick: () => { erase = !erase; be.classList.toggle('on', erase); draw(); } }, 'Borrar puntos');
  const mkSnap = (ax, label, key) => { const b = h('button', { class: 'rchip' + (sn[ax] ? ' on' : ''), 'aria-label': 'Snap ' + label, onclick: () => { sn[ax] = !sn[ax]; S.ui[key] = sn[ax]; b.classList.toggle('on', sn[ax]); save(); } }, 'Snap ' + label); return b; };
  const snapX = mkSnap('x', 'X', 'asx'), snapY = mkSnap('y', 'Y', 'asy');
  const len = h('b', { class: 'alen' }, a.len + ' compases');
  const setLen = (d) => { a.len = clamp(a.len + d, 1, 32); len.textContent = a.len + ' compases'; draw(); save(); refreshClips(); renderAutos(); };
  const flat = h('button', { class: 'rchip', onclick: () => { const u = a.pts[0][1]; a.pts = [[0, u], [1, u]]; sel = -1; draw(); save(); refreshClips(); renderAutos(); } }, 'Plano');
  draw();
  sheet('Automatización', h('div', { class: 'box' }, info, cv,
    h('div', { class: 'mxh' }, snapX, snapY, be, flat, h('span', { class: 'alr' }, h('button', { class: 'rchip', onclick: () => setLen(-1) }, '−'), len, h('button', { class: 'rchip', onclick: () => setLen(1) }, '+'))),
    h('small', { class: 'shint' }, 'Tocá para agregar un punto, arrastrá para moverlo. Sonará cuando la arrastres a la playlist y reproduzcas en modo SONG.')));
}
function smpName(sm) {                                   // tocar = escuchar; mantener presionado = menú (Duplicar / Editar)
  let timer = 0, long = false, x0 = 0, y0 = 0;
  const b = h('button', { class: 'snm', onclick: () => { if (long) { long = false; return; } initAudio(); prepare(sm).then(() => playSm(sm, ctx.currentTime + 0.01)); } }, sm.name, h('small', {}, effDur(sm).toFixed(2) + ' s'));
  const cancel = () => clearTimeout(timer);
  b.addEventListener('pointerdown', (e) => { long = false; x0 = e.clientX; y0 = e.clientY; clearTimeout(timer); timer = setTimeout(() => { long = true; smpMenu(sm, b); }, 480); });
  b.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - x0) > 8 || Math.abs(e.clientY - y0) > 8) cancel(); });
  b.addEventListener('pointerup', cancel); b.addEventListener('pointercancel', cancel);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  return b;
}
function smpMenu(sm, anchor) {
  document.querySelectorAll('.smenu').forEach(m => m.remove());
  const r = anchor.getBoundingClientRect();
  const close = () => { m.remove(); document.removeEventListener('pointerdown', away, true); };
  const away = (e) => { if (!m.contains(e.target)) close(); };
  const m = h('div', { class: 'smenu', style: `left:${Math.max(8, r.left)}px;top:${Math.min(innerHeight - 100, r.bottom - 4)}px` },
    h('button', { onclick: () => { close(); dupSample(sm); } }, '⧉ Duplicar'),
    h('button', { onclick: () => { close(); editSample(sm); } }, '✎ Editar'));
  document.body.append(m);
  setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
}
async function dupSample(sm) {
  const e = SMP.get(sm.id); if (!e) return flash('El sample todavía no se cargó');
  const id = S.nextSmp++;
  try {
    const ab = await idbOp('readonly', st => st.get(sm.id));
    if (ab) await idbOp('readwrite', st => st.put(ab.slice(0), id));
    SMP.set(id, e);
    const i = S.samples.findIndex(x => x.id === sm.id);
    S.samples.splice(i + 1, 0, { id, name: sm.name.replace(/(\.\w+)?$/, ' (copia)$1'), dur: sm.dur, insert: sm.insert, ed: sm.ed ? Object.assign({}, sm.ed) : undefined });
    prepare(S.samples[i + 1]); save(); renderSamples(); flash('Sample duplicado');
  } catch (err) { flash('No se pudo duplicar'); }
}
function editSample(sm) {
  const e = SMP.get(sm.id), d = edOf(sm), cv = h('canvas', { class: 'sedit', width: 480, height: 110 }), st = h('div', { class: 'tag' }, '');
  const draw = () => {
    const x = cv.getContext('2d'); x.clearRect(0, 0, 480, 110);
    if (e) { x.fillStyle = '#3fb27f'; e.peaks.forEach((v, i) => { const hh = Math.max(1, v * 100); x.fillRect(i * 480 / e.peaks.length, 55 - hh / 2, 480 / e.peaks.length - 0.5, hh); }); }
    x.fillStyle = '#0009'; x.fillRect(0, 0, d.start * 480, 110); x.fillRect(d.end * 480, 0, 480, 110);
    x.fillStyle = '#ffa534'; x.fillRect(d.start * 480, 0, 2, 110); x.fillRect(d.end * 480 - 2, 0, 2, 110);
  };
  let tm = 0;
  const changed = (redo) => {
    draw(); refreshClips(); save(); renderSamples();
    st.textContent = d.mode === 'resample' ? 'Duración: ' + effDur(sm).toFixed(2) + ' s' : 'Procesando…';
    clearTimeout(tm);
    tm = setTimeout(async () => { await prepare(sm); st.textContent = 'Listo · ' + effDur(sm).toFixed(2) + ' s'; }, redo ? 350 : 0);
  };
  const MODES = [['resample', 'Resample'], ['stretch', 'Stretch'], ['pro', 'Stretch Pro']];
  const mb = MODES.map(([id, l]) => h('button', { class: 'rchip' + (d.mode === id ? ' on' : ''), onclick: () => { d.mode = id; mb.forEach((b, k) => b.classList.toggle('on', MODES[k][0] === id)); changed(false); } }, l));
  const kn = (l, o, key, conv) => knob(l, Object.assign({ onChange: (v) => { d[key] = key === 'start' ? Math.min(v, d.end - 0.02) : key === 'end' ? Math.max(v, d.start + 0.02) : v; changed(true); } }, o));
  const hint = h('small', { class: 'shint' }, 'Resample: el tiempo y el tono cambian juntos. Stretch / Stretch Pro: cambian el tiempo sin tocar el tono (Pro es más fiel).');
  draw(); st.textContent = 'Duración: ' + effDur(sm).toFixed(2) + ' s';
  sheet('Editar · ' + sm.name, h('div', { class: 'box' }, cv, st, h('div', { class: 'mxh' }, mb), hint, insertSelect(sm, () => {}),
    h('div', { class: 'krow' },
      kn('Volumen', { min: 0, max: 1, value: d.vol, def: 0.8, fmt: pct }, 'vol'), kn('Pan', { min: -1, max: 1, value: d.pan, def: 0, fmt: panF }, 'pan'),
      kn('Pitch', { min: -24, max: 24, value: d.pitch, def: 0, fmt: (v) => (v > 0 ? '+' : '') + Math.round(v) + ' st', step: 1 }, 'pitch'),
      kn('Tiempo', { min: -2, max: 2, value: d.st, def: 0, fmt: (v) => '×' + Math.pow(2, v).toFixed(2) }, 'st'),
      kn('Inicio', { min: 0, max: 0.98, value: d.start, def: 0, fmt: pct }, 'start'), kn('Fin', { min: 0.02, max: 1, value: d.end, def: 1, fmt: pct }, 'end'))));
}
function startSmpDrag(e, sm, grip) {
  e.preventDefault(); grip.setPointerCapture(e.pointerId);
  const ghost = h('div', { class: 'sghost' }, '♪ ' + sm.name), panel = $('#samples');
  document.body.append(ghost); panel.classList.add('drag');
  const mv = (ev) => { ghost.style.left = ev.clientX + 8 + 'px'; ghost.style.top = ev.clientY - 14 + 'px'; };
  mv(e);
  const end = (ev) => {
    grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', cancel);
    ghost.remove(); panel.classList.remove('drag');
  };
  const cancel = (ev) => end(ev);
  const up = (ev) => {
    end(ev);
    const pl = $('#playlist'), r = pl.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
    const b = Math.floor((ev.clientX - r.left + pl.scrollLeft - LABW) / CELLW), t = Math.floor((ev.clientY - r.top + pl.scrollTop - RULH) / ROWH);
    if (b < 0 || t < 0 || b >= BARS) { flash('Soltalo sobre una celda de la playlist'); return; }
    while (S.playlist.length <= t) S.playlist.push(Array(BARS).fill(0));
    S.clips = S.clips.filter(c => !(c.t === t && c.b === b));
    S.clips.push(sm.aid != null ? { aid: sm.aid, t, b } : { sid: sm.id, t, b }); refreshClips(); save(); flash((sm.aid != null ? 'Automatización' : 'Sample') + ' en pista ' + (t + 1) + ', compás ' + (b + 1));
  };
  grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', cancel);
}
$('#btnSamples').onclick = () => $('#samples').classList.toggle('open');
$('#smpClose').onclick = () => $('#samples').classList.remove('open');
$('#smpAdd').onclick = () => $('#smpFile').click();
$('#smpFile').addEventListener('change', async (e) => { for (const f of [...e.target.files]) await addSample(f.name, await f.arrayBuffer()); e.target.value = ''; });
renderSamples(); loadSamplesStored();

/* =============== inicio =============== */
buildPlaylist(); buildMixer(); buildFiles(); initHand();
$('#playlist').addEventListener('scroll', ensureTracks, { passive: true });
window.addEventListener('resize', ensureTracks);
touchNav($('#playlist'), {
  getZ: () => ({ x: CELLW, y: ROWH }),
  setZ: (x, y) => { CELLW = x; ROWH = y; plTemplate(); },
  minX: 24, maxX: 160, minY: 28, maxY: 120, fixedLeft: LABW, fixedTop: RULH,
  onEnd: () => { S.ui.plx = Math.round(CELLW); S.ui.ply = Math.round(ROWH); save(); }
});
renderPatSel(); renderRack(); setBpm(S.bpm); paintMode(); syncTransport(); applyTop();
restoreSfAll();
histCommit();
$('#btnUndo').onclick = () => histGo(-1); $('#btnRedo').onclick = () => histGo(1);
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) { const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); histGo(e.shiftKey ? 1 : -1); } else if (k === 'y') { e.preventDefault(); histGo(1); } } });
requestAnimationFrame(frame);
function saveNow() { clearTimeout(saveT); try { localStorage.setItem(KEY, stateJson()); } catch (e) {} histCommit(); }
window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) { saveNow(); if (playing) pause(); } });
window.__spLoad = spLoad; window.__addSample = addSample; window.__playSm = playSm; window.__daw = { importProject, get KREG() { return KREG; }, renderOffline, get masterComp() { return masterComp; }, applySends, mixNodes, MIXN, save, histGo, hist, histCommit, editAuto, newProject, saveProject, applyChannel, runExport, exportDialog, importMidi, parseMidi, openFx, prepare, PREP, edOf, effDur, FXTYPES, rewire, routeChannel, openDemo, get S() { return S; }, SF, get ctx() { return ctx; }, get analyser() { return analyser; }, get voices() { return voices; }, initAudio, play, stop, addChannel, trigger, chainsFor, openPlugin, openRoll, setDrawer, setPanel };

/* =============== Archivo: guardar proyecto (.FEP) =============== */
function projectFileName() {
  const n = ((S.patterns[S.cur] && S.patterns[S.cur].name) || 'Proyecto').replace(/[\\/:*?"<>|]+/g, '').trim() || 'Proyecto';
  return 'Flora Ensamble - ' + n + '.FEP';
}

/* =============== exportar audio (WAV / MP3 / OGG / FLAC) =============== */
let exporting = false;
const EXP_DEF = { rt: 0, fmt: 0, range: 0, sr: 0, wavBits: 16, flacBits: 16, mp3: 192, ogg: 160, tail: 2 };
function exportDialog() {
  if (exporting) return;
  const o = Object.assign({}, EXP_DEF, S.ui.exp || {}), FMTS = ['wav', 'mp3', 'ogg', 'flac'];
  const row = (lab, el) => h('div', { class: 'xrow' }, h('span', {}, lab), el);
  const opts = h('div', { class: 'xopts' });
  const nameIn = h('input', { class: 'dinp', type: 'text', value: projectFileName().replace(/\.FEP$/, '').replace(/^Flora Ensamble - /, '') });
  const choice = (arr, cur, key, fmt) => seg(arr.map(fmt), Math.max(0, arr.indexOf(cur)), (i) => { o[key] = arr[i]; });
  const draw = () => {
    opts.innerHTML = '';
    const f = FMTS[o.fmt];
    opts.append(row('Render', seg(['Rápido', 'Tiempo real'], o.rt ? 1 : 0, (i) => { o.rt = i; })));
    opts.append(row('Rango', seg(['Canción (playlist)', 'Pattern actual'], o.range, (i) => { o.range = i; })));
    opts.append(row('Frecuencia', choice([0, 44100, 48000], o.sr, 'sr', v => v ? (v / 1000) + ' kHz' : 'Auto')));
    if (f === 'wav') opts.append(row('Profundidad', choice([16, 24, 32], o.wavBits, 'wavBits', v => v === 32 ? '32 float' : v + ' bit')));
    if (f === 'flac') opts.append(row('Profundidad', choice([16, 24], o.flacBits, 'flacBits', v => v + ' bit')));
    if (f === 'mp3') opts.append(row('Calidad', choice([128, 192, 256, 320], o.mp3, 'mp3', v => v + ' kbps')));
    if (f === 'ogg') opts.append(row('Calidad', choice([96, 128, 160, 256], o.ogg, 'ogg', v => v + ' kbps')));
    opts.append(row('Cola final', choice([0, 2, 5], o.tail, 'tail', v => v + ' s')));
  };
  draw();
  const bg = h('div', { class: 'dlg' }), close = () => bg.remove();
  bg.append(h('div', { class: 'dbox xbox' },
    h('b', {}, 'Exportar audio'),
    h('div', { class: 'xfmts' }, seg(['WAV', 'MP3', 'OGG', 'FLAC'], o.fmt, (i) => { o.fmt = i; draw(); })),
    opts, row('Nombre', nameIn),
    h('p', { class: 'xnote' }, 'Rápido: se renderiza sin esperar la duración de la canción. Si falla, se usa tiempo real automáticamente (tarda lo que dura la canción).'),
    h('div', { class: 'dact' }, h('button', { onclick: close }, 'Cancelar'),
      h('button', { class: 'ok', onclick: () => { S.ui.exp = o; save(); close(); runExport(o, (nameIn.value || 'Exportación').replace(/[\\/:*?"<>|]+/g, '').trim() || 'Exportación'); } }, 'Exportar'))));
  $('#overlay').append(bg);
}
/* Render rápido: el mismo motor y los mismos canales sobre un OfflineAudioContext (mucho más rápido que el tiempo real).
   Se intercambian temporalmente el contexto y las cachés de nodos; al terminar se restauran. */
async function renderOffline(o, totalBars, setP, isCanceled) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) throw new Error('sin OfflineAudioContext');
  // 1) audio que se procesa de forma asíncrona: se espera antes de empezar
  for (const c of S.clips || []) if (c.sid != null) { const sm = S.samples.find(x => x.id === c.sid); if (sm) await prepare(sm); }
  S.channels.forEach(c => { if (c.type === 'sampler') spWarm(c); });
  for (let w = 0; w < 600 && S.channels.some(c => c._spp && c._spp.size); w++) await new Promise(r => setTimeout(r, 100));
  const sd = stepDur(), barDur = STEPS * sd, dur = totalBars * barDur, need = dur + o.tail;
  const sr = o.sr || ctx.sampleRate, frames = Math.max(128, Math.ceil(need * sr));
  const keep = { ctx, master, masterComp, analyser, revIn, chorIn, voices, engineP, workletReady, engineMode, engineWhy, workletErr };
  const stash = (obj) => { const c = Object.assign({}, obj); for (const k in obj) delete obj[k]; return c; };
  const unstash = (obj, c) => { for (const k in obj) delete obj[k]; Object.assign(obj, c); };
  const sCH = stash(CH), sMIX = stash(MIXN), sVIO = stash(VIO), sPWC = stash(PWC), sB8 = stash(B8C), sFx = [...fxLive], sKR = [...KREG], sWarm = [...warmed];
  fxLive.clear(); KREG.clear(); warmed.clear();
  const sOn = S.channels.map(c => c.onNote); S.channels.forEach(c => { c.onNote = null; });
  const wasExp = exporting; exporting = true;
  try {
    ctx = new OAC({ numberOfChannels: 2, length: frames, sampleRate: sr });
    buildGraph(); voices = 0;
    rewire(0);
    // violín: el DSP se calcula en el hilo principal por tramos y se reproduce como buffers (no depende de AudioWorklet)
    let nowT = 0; const vio = [];
    S.channels.filter(c => c.type === 'violin').forEach(ch => {
      VIOLIN_PARAMS.forEach(q => { if (ch.params.v[q.id] === undefined) ch.params.v[q.id] = q.def; });
      const dsp = new (dspClass())(sr), out = ctx.createGain(); out.connect(chNodes(ch).in);
      for (const id in ch.params.v) dsp.param(id, ch.params.v[id]);
      const st = { dsp, out, ev: [], pos: 0 };
      st.port = { postMessage: (m) => { st.ev.push(m.t === 'param' ? Object.assign({ time: nowT }, m) : m); } };
      VIO[ch.id] = st; vio.push(st);
    });
    const renderVio = (tEnd) => {
      const end = Math.min(frames, Math.floor(tEnd * sr));
      for (const st of vio) {
        const n = end - st.pos; if (n <= 0) continue;
        const L = new Float32Array(n), R = new Float32Array(n);
        st.ev.sort((a, b) => a.time - b.time);
        let pos = 0;
        while (pos < n) {
          let next = n;
          while (st.ev.length) {
            const off = Math.round(st.ev[0].time * sr) - st.pos;
            if (off <= pos) { const m = st.ev.shift(); if (m.t === 'param') st.dsp.param(m.id, m.v); else if (m.t === 'on') st.dsp.noteOn(m.note, m.vel); else if (m.t === 'off') st.dsp.noteOff(m.note); else if (m.t === 'slide') st.dsp.slideTo(m.note); }
            else { next = Math.min(n, off); break; }
          }
          if (next > pos) { st.dsp.process(L, R, pos, next); pos = next; }
        }
        const b = ctx.createBuffer(2, n, sr); b.copyToChannel(L, 0); b.copyToChannel(R, 1);
        const src = ctx.createBufferSource(); src.buffer = b; src.connect(st.out); src.start(st.pos / sr);
        st.pos = end;
      }
    };
    for (let i = 1; i <= NINS; i++) if (mixCfg(i).fx.some(Boolean) || S.channels.some(c => c.insert === i)) mixNodes(i);
    S.channels.forEach(c => chNodes(c));
    const autoClips = (S.mode === 'song' ? S.clips : []).filter(c => c.aid != null);
    autoClips.forEach(c => { const a = S.autos.find(x => x.id === c.aid); if (a) warmParam(a.pid); });
    const autosAt = (pos) => {
      for (const c of autoClips) {
        const a = S.autos.find(x => x.id === c.aid); if (!a || pos < c.b || pos >= c.b + a.len) continue;
        const r = KREG.get(a.pid); if (!r) continue;
        const u = interp(a.pts, (pos - c.b) / a.len); if (r.lastU !== u) { r.lastU = u; r.setU(u); }
      }
    };
    const per = autoClips.length ? 1 : STEPS;                     // con automatizaciones se programa y actualiza paso a paso (como en vivo); sin ellas, compás a compás
    const totalSteps = totalBars * STEPS, nUnits = Math.ceil(totalSteps / per);
    const doUnit = (k) => { for (let st = k * per; st < Math.min((k + 1) * per, totalSteps); st++) scheduleStep(st % STEPS, Math.floor(st / STEPS), st * sd); };
    const horizon = (k) => (k + 1 >= nUnits ? need : (k + 1) * per * sd);
    autosAt(0); doUnit(0); renderVio(horizon(0));
    for (let k = 1; k < nUnits; k++) {
      const tt = k * per * sd;
      ctx.suspend(tt).then(() => {
        if (!isCanceled()) { nowT = tt; autosAt(tt / barDur); doUnit(k); renderVio(horizon(k)); if (k % STEPS === 0 || per === STEPS) setP(tt / need, 'Compás ' + Math.floor(tt / barDur) + ' de ' + totalBars, 'Renderizando (rápido)'); }
        ctx.resume();
      });
    }
    setP(0, 'Compás 0 de ' + totalBars, 'Renderizando (rápido)');
    await new Promise(r => setTimeout(r, 120));                    // deja que los mensajes al worklet lleguen antes de arrancar
    const buf = await ctx.startRendering();
    setP(1, 'Compás ' + totalBars + ' de ' + totalBars, 'Render listo');
    return { L: new Float32Array(buf.getChannelData(0)), R: new Float32Array(buf.getChannelData(1)), sr };
  } finally {
    unstash(CH, sCH); unstash(MIXN, sMIX); unstash(VIO, sVIO); unstash(PWC, sPWC); unstash(B8C, sB8);
    fxLive.clear(); sFx.forEach(x => fxLive.add(x)); KREG.clear(); sKR.forEach(([k, v]) => KREG.set(k, v)); warmed.clear(); sWarm.forEach(x => warmed.add(x));
    S.channels.forEach((c, i) => { c.onNote = sOn[i]; });
    ({ ctx, master, masterComp, analyser, revIn, chorIn, voices, engineP, workletReady, engineMode, engineWhy, workletErr } = keep);
    exporting = wasExp;
  }
}
async function runExport(o, base) {
  initAudio(); if (ctx.state === 'suspended') await ctx.resume();
  stop(); exporting = true; applyInsert(0);
  const prevMode = S.mode, FMT = ['wav', 'mp3', 'ogg', 'flac'][o.fmt];
  S.mode = o.range === 1 ? 'pat' : 'song';
  const totalBars = S.mode === 'pat' ? patBars(S.patterns[S.cur]) : Math.max(1, lastBar());
  const chunks = [], sp = ctx.createScriptProcessor(4096, 2, 2);
  let t0 = null, canceled = false, firstT = null, rendered = 0, phase = 'Renderizando';
  sp.onaudioprocess = (e) => { if (firstT == null) firstT = e.playbackTime; chunks.push([new Float32Array(e.inputBuffer.getChannelData(0)), new Float32Array(e.inputBuffer.getChannelData(1))]); };
  masterComp.connect(sp); sp.connect(ctx.destination);
  const bar = h('i'), txt = h('div', { class: 'xtxt' }), sub = h('small', {});
  const bg = h('div', { class: 'dlg' }, h('div', { class: 'dbox xbox' }, h('b', {}, 'Exportando ' + base + '.' + FMT), h('div', { class: 'xbar' }, bar), txt, sub,
    h('div', { class: 'dact' }, h('button', { onclick: () => { canceled = true; } }, 'Cancelar'))));
  $('#overlay').append(bg);
  const setP = (frac, t, s2) => { bar.style.width = Math.round(clamp(frac, 0, 1) * 100) + '%'; txt.textContent = t; sub.textContent = s2 || ''; };
  const cleanup = () => { try { sp.disconnect(); masterComp.disconnect(sp); } catch (e) {} sp.onaudioprocess = null; S.mode = prevMode; exporting = false; applyInsert(0); bg.remove(); stop(); };
  try {
    let fast = null;
    if (!o.rt) {
      try { fast = await renderOffline(o, totalBars, setP, () => canceled); }
      catch (e) { console.warn('render rápido falló:', e); flash('Render rápido no disponible: se usa tiempo real'); }
      if (canceled) { cleanup(); flash('Exportación cancelada'); return; }
    }
    if (!fast) { play(); t0 = sched.queue.length ? sched.queue[0].t : ctx.currentTime; }
    const barDur = () => STEPS * stepDur(), dur = totalBars * barDur(), need = dur + o.tail;
    if (!fast) setP(0, 'Compás 0 de ' + totalBars, 'Renderizando');
    while (!canceled && !fast) {
      const el = ctx.currentTime - t0; rendered = clamp(Math.floor(el / barDur()), 0, totalBars);
      setP(el / need, 'Compás ' + rendered + ' de ' + totalBars, el >= dur ? 'Cola final…' : 'Renderizando');
      if (el >= need) break;
      await new Promise(r => setTimeout(r, 100));
    }
    pause(); try { sp.disconnect(); masterComp.disconnect(sp); } catch (e) {}
    if (canceled) { cleanup(); flash('Exportación cancelada'); return; }
    let L, R, sr;
    if (fast) { L = fast.L; R = fast.R; sr = fast.sr; }
    else {
    const csr = ctx.sampleRate; let n0 = 0; for (const c of chunks) n0 += c[0].length;
    const all = [new Float32Array(n0), new Float32Array(n0)]; let q = 0; for (const c of chunks) { all[0].set(c[0], q); all[1].set(c[1], q); q += c[0].length; }
    chunks.length = 0;
    const skip = Math.max(0, Math.round((t0 - firstT) * csr)), len = Math.min(n0 - skip, Math.round(need * csr));
    L = all[0].subarray(skip, skip + len); R = all[1].subarray(skip, skip + len); sr = csr;
    }
    if (o.sr && o.sr !== sr) { L = FloraEnc.resample(L, sr, o.sr); R = FloraEnc.resample(R, sr, o.sr); sr = o.sr; }
    if (FMT === 'ogg' && sr !== 48000) { L = FloraEnc.resample(L, sr, 48000); R = FloraEnc.resample(R, sr, 48000); sr = 48000; }
    let pk = 0; for (let i = 0; i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
    setP(0, 'Codificando ' + FMT.toUpperCase() + '…', 'Compás ' + totalBars + ' de ' + totalBars + ' renderizados');
    const prog = (f) => { bar.style.width = Math.round(f * 100) + '%'; };
    let bytes;
    if (FMT === 'wav') bytes = FloraEnc.wav([L, R], sr, o.wavBits);
    else if (FMT === 'flac') bytes = await FloraEnc.flac([L, R], sr, o.flacBits, prog);
    else if (FMT === 'mp3') bytes = await FloraEnc.mp3([L, R], sr, o.mp3, prog);
    else bytes = await FloraEnc.opus([L, R], sr, o.ogg, prog);
    cleanup();
    saveExported(bytes, base + '.' + FMT, FMT);
    if (pk > 1) flash('Aviso: el audio superó 0 dB (se recortó); bajá el volumen del master');
  } catch (e) { cleanup(); await dialog({ title: 'No se pudo exportar', text: String(e.message || e), ok: 'Entendido', cancel: '' }); }
}
function saveExported(bytes, name, fmt) {
  const MIME = { wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac' }[fmt];
  const b64 = () => { let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(bin); };
  try {
    if (FS() && fsLoadRoot()) {
      const dir = FS().createFolder(fsRoot.id, 'Exports') || fsRoot.id;
      if (FS().writeFile(dir, name, b64())) { flash('Exportado en «Exports/' + name + '» (' + fmtSize(bytes.length) + ')'); if (curPanel === 'files') renderFiles(); return; }
    }
    if (window.AndroidBridge && AndroidBridge.saveFile) { AndroidBridge.saveFile(name, b64()); return true; }
  } catch (e) { /* cae al método de descarga */ }
  const a = h('a', { href: URL.createObjectURL(new Blob([bytes], { type: MIME })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  flash('Exportado: ' + name);
}
let projectsChecked = false;
function ensureMyProjects() {                              // al elegir la carpeta de trabajo: crea «My Proyects» (acá van los .FEP, cada uno en su carpeta)
  if (projectsChecked || !FS() || !fsLoadRoot()) return; projectsChecked = true;
  try {
    const base = FS().createFolder(fsRoot.id, 'My Proyects'); if (!base) return;
    const D = window.DEMO_PROJECT;                                   // proyecto demo «Guitar Test»: .FEP + audio de referencia
    if (D) { const dir = FS().createFolder(base, D.name), l = dir && fsList(dir);
      if (dir && l && !l.some(x => x.name === D.name + '.FEP')) { FS().writeFile(dir, D.name + '.FEP', D.fep); FS().writeFile(dir, D.name + '.ogg', D.ogg); } }
    if (curPanel === 'files') renderFiles();
  } catch (e) { projectsChecked = false; }
}
const cleanName = (n) => String(n || '').replace(/[\\/:*?"<>|]+/g, '').replace(/\.fep$/i, '').trim();
async function saveProject() {
  const def = cleanName(S.projName) || cleanName(S.patterns[S.cur] && S.patterns[S.cur].name) || 'Proyecto';
  const asked = await dialog({ title: 'Guardar proyecto', text: FS() && fsLoadRoot() ? 'Se crea una carpeta con este nombre dentro de «My Proyects» y el .FEP va adentro.' : 'Nombre del proyecto:', value: def, input: true, ok: 'Guardar' });
  if (asked == null) return false;
  const pname = cleanName(asked) || def; S.projName = pname; save();
  const json = JSON.stringify({ fep: 1, app: 'Flora Ensamble', saved: new Date().toISOString(), project: JSON.parse(stateJson()) }, null, 1);
  const name = pname + '.FEP';
  const bytes = new TextEncoder().encode(json);
  const b64 = () => { let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(bin); };
  if (FS() && fsLoadRoot()) {                                         // carpeta de trabajo elegida: My Proyects / <nombre> / <nombre>.FEP
    try {
      const base = FS().createFolder(fsRoot.id, 'My Proyects') || fsRoot.id, dir = FS().createFolder(base, pname);
      if (dir && FS().writeFile(dir, name, b64())) { flash('Guardado en «My Proyects/' + pname + '»'); if (curPanel === 'files') renderFiles(); return true; }
    } catch (e) { /* cae al guardado manual */ }
    flash('No se pudo guardar en la carpeta; elegí dónde guardarlo');
  }
  if (window.AndroidBridge && AndroidBridge.saveFile) { AndroidBridge.saveFile(name, b64()); return; }   // selector de guardado del sistema
  const a = h('a', { href: URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  return true;
}
async function newProject() {
  const a = await dialog({ title: 'Nuevo proyecto', text: '¿Querés guardar el proyecto actual antes de empezar uno vacío?', ok: 'Guardar', extra: 'No guardar', cancel: 'Cancelar' });
  if (a == null) return;
  if (a === true && !await saveProject()) return;            // si cancela el guardado, no se borra nada
  stop();
  S = defaultState(); S.projName = '';
  saveNow();
  location.reload();
}
async function importProject(text, name) {
  let o;
  try { o = JSON.parse(text); } catch (e) { o = null; }
  const pr = o && o.fep && o.project;
  if (!pr || !pr.patterns || !pr.playlist || !pr.patterns[pr.cur] || !Array.isArray(pr.channels)) {
    await dialog({ title: 'No se pudo abrir', text: 'El archivo no es un proyecto de Flora Ensamble válido (.FEP).', ok: 'Entendido', cancel: '' });
    return;
  }
  if (!await dialog({ title: 'Abrir proyecto', text: '«' + (name || 'proyecto') + '» reemplaza el proyecto actual. ¿Continuar?', ok: 'Abrir' })) return;
  stop();
  S = Object.assign(defaultState(), pr);
  S.ui = Object.assign(defaultState().ui, pr.ui || {});
  saveNow();
  location.reload();                       // arranca limpio con el proyecto cargado
}

/* =============== importador MIDI (.mid): cada instrumento → su canal SF2 Player, su pattern y su pista de playlist =============== */
const GM_NAMES = ('Piano de cola,Piano brillante,Piano eléctrico de cola,Piano honky-tonk,Piano eléctrico 1,Piano eléctrico 2,Clavecín,Clavinet,Celesta,Glockenspiel,Caja de música,Vibráfono,Marimba,Xilófono,Campanas tubulares,Dulcimer,' +
  'Órgano Hammond,Órgano percusivo,Órgano de rock,Órgano de iglesia,Órgano de lengüeta,Acordeón,Armónica,Bandoneón,Guitarra nylon,Guitarra acero,Guitarra jazz,Guitarra limpia,Guitarra muteada,Guitarra overdrive,Guitarra distorsión,Armónicos de guitarra,' +
  'Bajo acústico,Bajo eléctrico dedos,Bajo eléctrico púa,Bajo fretless,Slap bass 1,Slap bass 2,Bajo sintético 1,Bajo sintético 2,Violín,Viola,Violonchelo,Contrabajo,Cuerdas tremolo,Cuerdas pizzicato,Arpa,Timbales,' +
  'Cuerdas 1,Cuerdas 2,Cuerdas sintéticas 1,Cuerdas sintéticas 2,Coro aahs,Voz oohs,Voz sintética,Golpe de orquesta,Trompeta,Trombón,Tuba,Trompeta con sordina,Corno francés,Sección de metales,Metales sintéticos 1,Metales sintéticos 2,' +
  'Sax soprano,Sax alto,Sax tenor,Sax barítono,Oboe,Corno inglés,Fagot,Clarinete,Piccolo,Flauta,Flauta dulce,Flauta de pan,Botella soplada,Shakuhachi,Silbato,Ocarina,' +
  'Lead cuadrada,Lead diente de sierra,Lead calíope,Lead chiff,Lead charang,Lead voz,Lead quintas,Lead bajo+lead,Pad new age,Pad cálido,Pad polisintético,Pad coro,Pad arco,Pad metálico,Pad halo,Pad barrido,' +
  'FX lluvia,FX banda sonora,FX cristales,FX atmósfera,FX brillo,FX duendes,FX ecos,FX ciencia ficción,Sitar,Banjo,Shamisen,Koto,Kalimba,Gaita,Violín folk,Shanai,' +
  'Campanillas,Agogó,Tambor metálico,Taiko,Tom melódico,Tom sintético,Platillo invertido,Ruido de traste,Ruido de respiración,Orilla de mar,Pájaros,Teléfono,Helicóptero,Aplauso,Disparo').split(',');
function parseMidi(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const tag = (p) => String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
  if (u8.length < 14 || tag(0) !== 'MThd') throw new Error('No es un archivo MIDI');
  const ntr = dv.getUint16(10), div = dv.getUint16(12);
  if (div & 0x8000) throw new Error('MIDI con tiempo SMPTE no soportado');
  let pos = 8 + dv.getUint32(4); const insts = new Map(), tempos = []; let ts = [4, 4];
  for (let t = 0; t < ntr && pos + 8 <= u8.length; t++) {
    if (tag(pos) !== 'MTrk') break;
    const end = Math.min(u8.length, pos + 8 + dv.getUint32(pos + 4)); let p = pos + 8, tick = 0, rs = 0, tname = '';
    const bank = {}, prog = {}, open = new Map();
    const vl = () => { let v = 0, c; do { c = u8[p++]; v = (v << 7) | (c & 127); } while (c & 128 && p < end); return v; };
    const get = (ch) => { const k = t + ':' + ch; if (!insts.has(k)) insts.set(k, { ch, track: t, tname: '', notes: [], bank: 0, prog: 0, progSet: false }); return insts.get(k); };
    while (p < end) {
      tick += vl(); let st = u8[p];
      if (st === 0xFF) { const ty = u8[p + 1]; p += 2; const ln = vl(), d = u8.subarray(p, p + ln); p += ln;
        if (ty === 3 && !tname) tname = new TextDecoder().decode(d); else if (ty === 0x51 && ln === 3) tempos.push([tick, (d[0] << 16) | (d[1] << 8) | d[2]]); else if (ty === 0x58 && ln >= 2 && !tempos.ts) { tempos.ts = 1; ts = [d[0], 1 << d[1]]; } continue; }
      if (st === 0xF0 || st === 0xF7) { p++; p += vl(); continue; }
      if (st & 128) { rs = st; p++; } st = rs; const k = st & 0xF0, ch = st & 15;
      if (k === 0xC0 || k === 0xD0) { const a = u8[p++]; if (k === 0xC0) { prog[ch] = a; const ins = [...insts.values()].find(x => x.track === t && x.ch === ch); if (ins && !ins.progSet && !ins.notes.length) { ins.prog = a; ins.progSet = true; } } continue; }
      const a = u8[p], b = u8[p + 1]; p += 2;
      if (k === 0xB0) { if (a === 0) bank[ch] = b; else if (a === 7 || a === 10 || a === 11) { const ins = get(ch); (ins['cc' + a] || (ins['cc' + a] = [])).push({ t: tick, v: b }); } continue; }   // volumen, pan y expresión se vuelven automatizaciones
      if (k === 0x90 && b > 0) { const key = ch + ':' + a; if (open.has(key)) { const o = open.get(key); o.d = tick - o.t; } const ins = get(ch);
        if (!ins.notes.length) { ins.bank = bank[ch] || 0; if (!ins.progSet && prog[ch] != null) { ins.prog = prog[ch]; ins.progSet = true; } } if (!ins.tname) ins.tname = tname;
        const n = { t: tick, d: 0, p: a, v: b / 127 }; ins.notes.push(n); open.set(key, n); }
      else if (k === 0x80 || k === 0x90) { const key = ch + ':' + a, o = open.get(key); if (o) { o.d = tick - o.t; open.delete(key); } }
    }
    for (const o of open.values()) o.d = Math.max(1, tick - o.t);
    pos = end;
  }
  return { div, ts, tempo: tempos.length ? Math.round(6e7 / tempos[0][1] * 10) / 10 : 120, insts: [...insts.values()].filter(x => x.notes.length) };
}
async function importMidi(u8, fname) {
  let m; try { m = parseMidi(u8); } catch (e) { await dialog({ title: 'No se pudo importar', text: e.message, ok: 'Entendido', cancel: '' }); return; }
  if (!m.insts.length) { await dialog({ title: 'MIDI vacío', text: 'El archivo no tiene notas.', ok: 'Entendido', cancel: '' }); return; }
  if (!await dialog({ title: 'Importar MIDI', text: '«' + fname + '»: ' + m.insts.length + ' instrumentos, cada uno con su canal (SF2 Player), su pattern y su pista en la playlist. Reemplaza el proyecto actual. ¿Continuar?', ok: 'Importar' })) return;
  stop();
  const st = defaultState(), stepT = m.div / 4, maxS = MAXBARS * STEPS; let cut = false;
  st.bpm = clamp(m.tempo, 40, 300); st.patterns = {}; st.channels = []; st.playlist = Array.from({ length: Math.max(TRACKS, m.insts.length) }, () => Array(BARS).fill(0));
  const used = {};
  m.insts.forEach((ins, i) => {
    const perc = ins.ch === 9, id = st.nextCh++, pid = st.nextPat++;
    let nm = perc ? 'Batería' : (GM_NAMES[ins.prog] || 'Instrumento'); used[nm] = (used[nm] || 0) + 1; if (used[nm] > 1) nm += ' ' + used[nm];
    const ch = { id, type: 'sf2', name: nm, mute: false, defPitch: perc ? 36 : 60, hue: HUES[i % HUES.length], params: defParams('sf2') };
    ch.params.want = { bank: perc ? 128 : ins.bank === 128 ? 0 : ins.bank, num: perc ? (ins.prog || 0) : ins.prog };
    st.channels.push(ch);
    const seen = new Set(), arr = [];
    for (const n of ins.notes.sort((a, b) => a.t - b.t || a.p - b.p)) {
      const s = Math.round(n.t / stepT); if (s >= maxS) { cut = true; continue; }
      const key = s + ':' + n.p; if (seen.has(key)) continue; seen.add(key);
      arr.push({ s, p: n.p, l: clamp(Math.round(n.d / stepT), 1, maxS - s), v: Math.round(clamp(n.v, 0.05, 1) * 100) / 100 });
    }
    st.patterns[pid] = { name: nm, notes: { [id]: arr } };
    st.playlist[i][0] = pid;
    ins._ch = ch;
  });
  // CC de volumen (7, o expresión 11 si no hay 7) y pan (10): constantes -> parámetro del canal; con cambios -> automatizaciones en pistas nuevas
  const barT = stepT * STEPS, songBars = Math.min(MAXBARS, Math.max(1, Math.ceil(Math.max(0, ...m.insts.map(x => Math.max(0, ...x.notes.map(n => n.t + n.d)))) / barT))), SEG = 16;
  let nAuto = 0, aTrack = m.insts.length;
  const lanes = [];
  for (const ins of m.insts) {
    if (ins.cc7 || ins.cc11) lanes.push([ins, 'Vol', 'Volumen', (ins.cc7 || ins.cc11).slice().sort((a, b) => a.t - b.t)]);
    if (ins.cc10) lanes.push([ins, 'Pan', 'Pan', ins.cc10.slice().sort((a, b) => a.t - b.t)]);
  }
  for (const [ins, key, lab, ev] of lanes) {
    const ch = ins._ch, toU = (v) => v / 127;
    if (ev.every(e => e.v === ev[0].v)) { if (key === 'Vol') ch.params.vol = Math.round(toU(ev[0].v) * 100) / 100; else ch.params.pan = Math.round((toU(ev[0].v) * 2 - 1) * 100) / 100; continue; }
    const row = aTrack++;
    while (st.playlist.length <= row) st.playlist.push(Array(BARS).fill(0));
    for (let b0 = 0; b0 < songBars; b0 += SEG) {
      const len = Math.min(SEG, songBars - b0), t0 = b0 * barT, t1 = (b0 + len) * barT;
      let cur = ev.filter(e => e.t <= t0).pop(); const first = cur ? cur.v : ev[0].v;
      const inSeg = ev.filter(e => e.t > t0 && e.t < t1);
      if (!inSeg.length && b0 > 0) continue;                     // un tramo sin cambios conserva el valor del anterior: no necesita clip
      const pts = [[0, toU(first)]]; let last = toU(first);
      for (const e of inSeg) { const u = toU(e.v); if (Math.abs(u - last) < 0.008) continue; pts.push([clamp((e.t - t0) / (t1 - t0), 0.001, 0.999), u]); last = u; }
      pts.push([1, last]);
      if (pts.length <= 2 && Math.abs(pts[0][1] - pts[1][1]) < 1e-6 && b0 > 0) continue;
      const aid = st.nextAuto++; st.autos.push({ id: aid, pid: 'ch' + ch.id + ':' + key, label: ch.name + ' · ' + lab, len, pts }); st.clips.push({ aid, t: row, b: b0 }); nAuto++;
    }
  }
  st.cur = +Object.keys(st.patterns)[0]; st.mode = 'song';
  S = st; saveNow();
  if (cut) flash('Se recortó lo que pasaba de ' + MAXBARS + ' compases');
  location.reload();
}
function openMidiPicker() {
  const inp = h('input', { type: 'file', accept: '.mid,.midi,.smf,audio/midi', style: 'display:none' });
  inp.addEventListener('change', async () => { const f = inp.files && inp.files[0]; inp.remove(); if (f) importMidi(new Uint8Array(await f.arrayBuffer()), f.name); });
  document.body.append(inp); inp.click();
}
const b64ToU8 = (b64) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
let midisChecked = false;
function ensureMyMidis() {                                 // al elegir la carpeta de trabajo: crea «My Midis» con el MIDI demo
  if (midisChecked || !FS() || !fsLoadRoot() || !window.DEMO_MID_B64) return; midisChecked = true;
  try {
    const dir = FS().createFolder(fsRoot.id, 'My Midis'); if (!dir) return;
    const l = fsList(dir); if (l && l.some(x => x.name === window.DEMO_MID_NAME)) return;
    if (FS().writeFile(dir, window.DEMO_MID_NAME, window.DEMO_MID_B64)) renderFiles();
  } catch (e) { midisChecked = false; }
}
function openMidiFile(it) { const t = FS().readFile(it.id); t ? importMidi(b64ToU8(t), it.name) : flash('No se pudo leer el archivo'); }
function openProject() {
  const inp = h('input', { type: 'file', accept: '.fep,.FEP', style: 'display:none' });
  inp.addEventListener('change', async () => {
    const f = inp.files && inp.files[0]; inp.remove();
    if (f) importProject(await f.text(), f.name);
  });
  document.body.append(inp); inp.click();
}
// archivo .FEP abierto desde el explorador de Android
window.checkIncoming = () => {
  if (!window.AndroidIncoming) return;
  const r = AndroidIncoming.takeIncoming();
  if (!r) return;
  const i = r.indexOf('\n'), name = r.slice(0, i), bin = atob(r.slice(i + 1));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  importProject(new TextDecoder().decode(bytes), name);
};
setTimeout(() => window.checkIncoming(), 400);
setTimeout(async () => {                                            // primer inicio: elegir/crear la carpeta de trabajo
  if (!FS() || fsLoadRoot() || S.ui.rootAsked === 2) return;
  const ok = await dialog({ title: 'Carpeta de Flora Ensamble', ok: 'Elegir carpeta', cancel: 'Más tarde',
    text: 'Elegí o creá una carpeta donde van a guardarse tus proyectos y archivos. En el selector podés crear una carpeta nueva.' });
  if (ok) FS().pickRoot();
}, 900);
$('#btnFile').addEventListener('click', () => { setDrawer(true); setPanel('files'); });      // las opciones de File ahora viven en el panel Archivos

/* Teclado del ordenador como controlador MIDI (distribución de FL Studio).
   Z S X D C V G B H N J M = octava baja; Q 2 W 3 E R 5 T 6 Y 7 U I 9 O 0 P = octava alta.
   ↑ / ↓ cambian de octava; espacio = reproducir/pausa. Suena el último canal abierto. */
(() => {
  const map = {};
  const fila = (codes, from) => codes.split(' ').forEach((c, i) => { if (c !== '-') map[c] = from + i; });
  fila('KeyZ KeyS KeyX KeyD KeyC KeyV KeyG KeyB KeyH KeyN KeyJ KeyM Comma KeyL Period Semicolon Slash', 0);
  fila('KeyQ Digit2 KeyW Digit3 KeyE KeyR Digit5 KeyT Digit6 KeyY Digit7 KeyU KeyI Digit9 KeyO Digit0 KeyP', 12);

  let base = 48, activo = null;
  const sonando = new Map();                      // e.code -> función para soltar

  const plug = openPlugin, roll = openRoll;
  openPlugin = (ch) => { activo = ch.id; return plug(ch); };
  openRoll = (ch) => { activo = ch.id; return roll(ch); };
  const canal = () => S.channels.find(c => c.id === activo) || S.channels[0];

  function tocar(ch, note) {
    initAudio();
    const t = ctx.currentTime + 0.005;
    if (ch.type === 'violin') {
      const node = violinNode(ch); if (!node) return () => {};
      node.port.postMessage({ t: 'on', time: t, note, vel: 0.8 });
      return () => node.port.postMessage({ t: 'off', time: ctx.currentTime, note });
    }
    // salida propia para esta nota, así se puede cortar al soltar la tecla
    const n = chNodes(ch), real = n.in, g = ctx.createGain(), fuentes = [], track = trackVoice;
    g.connect(real);
    n.in = g; trackVoice = (s) => { fuentes.push(s); return track(s); };
    try { trigger(ch, note, t, 30, 0.8); } finally { n.in = real; trackVoice = track; }
    return () => {
      if (ch.type === 'sampler' && ch.params.play === 'full') return;
      const now = ctx.currentTime;
      g.gain.setTargetAtTime(0, now + 0.01, 0.04);
      fuentes.forEach(s => { try { s.stop(now + 0.35); } catch (e) {} });
      setTimeout(() => g.disconnect(), 500);
    };
  }
  const soltar = (code) => { const off = sonando.get(code); if (off) { sonando.delete(code); off(); } };

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target || {};
    if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type !== 'range')) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) document.getElementById('btnPlay').click(); return; }
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); base = Math.max(0, Math.min(96, base + (e.code === 'ArrowUp' ? 12 : -12))); flash('Teclado: ' + noteName(base)); return; }
    if (!(e.code in map)) return;
    e.preventDefault(); e.stopPropagation();
    const ch = canal();
    if (e.repeat || sonando.has(e.code) || !ch) return;
    sonando.set(e.code, tocar(ch, base + map[e.code]));
  }, true);
  window.addEventListener('keyup', (e) => soltar(e.code), true);
  window.addEventListener('blur', () => [...sonando.keys()].forEach(soltar));
})();
})();

