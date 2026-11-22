/* Codificadores de audio de Flora Ensamble: WAV, FLAC (propio), Ogg Opus (WebCodecs) y MP3 (lamejs).
   Entrada: canales Float32 [-1,1]. Todos devuelven Uint8Array / Blob. */
(function () {
  const tick = () => new Promise(r => setTimeout(r, 0));
  function resample(x, from, to) {
    if (from === to) return x;
    const n = Math.floor(x.length * to / from), y = new Float32Array(n), r = from / to;
    for (let i = 0; i < n; i++) { const p = i * r, j = Math.floor(p), f = p - j, a = x[j] || 0, b = x[j + 1] != null ? x[j + 1] : a; y[i] = a + (b - a) * f; }
    return y;
  }
  /* ---------- WAV ---------- */
  function wav(chs, sr, bits) {
    const n = chs[0].length, nc = chs.length, bps = bits / 8, dl = n * nc * bps, buf = new ArrayBuffer(44 + dl), dv = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + dl, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, bits === 32 ? 3 : 1, true); dv.setUint16(22, nc, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * nc * bps, true); dv.setUint16(32, nc * bps, true); dv.setUint16(34, bits, true);
    w(36, 'data'); dv.setUint32(40, dl, true);
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) {
      const v = Math.max(-1, Math.min(1, chs[c][i]));
      if (bits === 32) dv.setFloat32(o, v, true);
      else if (bits === 24) { const q = Math.round(v * 8388607); dv.setUint8(o, q & 255); dv.setUint8(o + 1, (q >> 8) & 255); dv.setUint8(o + 2, (q >> 16) & 255); }
      else dv.setInt16(o, Math.round(v * 32767), true);
      o += bps;
    }
    return new Uint8Array(buf);
  }
  /* ---------- FLAC ---------- */
  class BW {
    constructor() { this.b = new Uint8Array(1 << 16); this.n = 0; this.acc = 0; this.k = 0; }
    byte(v) { if (this.n >= this.b.length) { const t = new Uint8Array(this.b.length * 2); t.set(this.b); this.b = t; } this.b[this.n++] = v; }
    bits(v, k) { // v >= 0, k <= 32
      while (k > 0) { const t = Math.min(k, 8 - this.k), sh = k - t; this.acc = (this.acc << t) | (Math.floor(v / Math.pow(2, sh)) & ((1 << t) - 1)); this.k += t; k -= t; v = v % Math.pow(2, sh); if (this.k === 8) { this.byte(this.acc & 255); this.acc = 0; this.k = 0; } }
    }
    sbits(v, k) { this.bits(v < 0 ? v + Math.pow(2, k) : v, k); }
    unary(q) { while (q >= 8) { this.bits(0, 8); q -= 8; } this.bits(1, q + 1); }
    align() { if (this.k) this.bits(0, 8 - this.k); }
  }
  const CRC8 = new Uint8Array(256), CRC16 = new Uint16Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let j = 0; j < 8; j++) c = c & 128 ? ((c << 1) ^ 0x07) & 255 : (c << 1) & 255; CRC8[i] = c; let d = i << 8; for (let j = 0; j < 8; j++) d = d & 0x8000 ? ((d << 1) ^ 0x8005) & 0xFFFF : (d << 1) & 0xFFFF; CRC16[i] = d; }
  const crc8 = (a, n) => { let c = 0; for (let i = 0; i < n; i++) c = CRC8[c ^ a[i]]; return c; };
  const crc16 = (a, n) => { let c = 0; for (let i = 0; i < n; i++) c = ((c << 8) & 0xFFFF) ^ CRC16[((c >> 8) ^ a[i]) & 255]; return c; };
  function resid(x, ord) {
    const n = x.length, r = new Array(n - ord);
    for (let i = ord; i < n; i++) {
      r[i - ord] = ord === 0 ? x[i] : ord === 1 ? x[i] - x[i - 1] : ord === 2 ? x[i] - 2 * x[i - 1] + x[i - 2]
        : ord === 3 ? x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3] : x[i] - 4 * x[i - 1] + 6 * x[i - 2] - 4 * x[i - 3] + x[i - 4];
    }
    return r;
  }
  const zz = (v) => (v >= 0 ? v * 2 : -v * 2 - 1);
  function planRice(r, n, ord) {                         // mejor orden de partición y parámetros (método RICE2: 5 bits)
    let best = null;
    for (let po = 0; po <= 8; po++) {
      const np = 1 << po; if (n % np !== 0 || (n >> po) <= ord) { if (po === 0) { /* orden 0 siempre válido */ } else break; }
      const ks = []; let bits = 4 + 2; let idx = 0;
      for (let p = 0; p < np; p++) {
        const cnt = (n >> po) - (p === 0 ? ord : 0); let s = 0;
        for (let i = 0; i < cnt; i++) s += zz(r[idx + i]);
        let k = 0; if (cnt > 0 && s > 0) k = Math.max(0, Math.min(30, Math.floor(Math.log2(s / cnt))));
        let cost = 1e18, kk = k;
        for (const cand of [Math.max(0, k - 1), k, Math.min(30, k + 1)]) { let t = 0; for (let i = 0; i < cnt; i++) t += Math.floor(zz(r[idx + i]) / Math.pow(2, cand)) + 1 + cand; if (t < cost) { cost = t; kk = cand; } }
        ks.push(kk); bits += 5 + cost; idx += cnt;
      }
      if (!best || bits < best.bits) best = { po, ks, bits };
    }
    return best;
  }
  function planSub(x, bps) {
    const n = x.length; let same = true; for (let i = 1; i < n; i++) if (x[i] !== x[0]) { same = false; break; }
    if (same) return { type: 'const', bits: 8 + bps };
    let best = { type: 'verb', bits: 8 + n * bps };
    for (let ord = 0; ord <= 4; ord++) {
      if (n <= ord + 1) break;
      const r = resid(x, ord), pl = planRice(r, n, ord), bits = 8 + ord * bps + pl.bits;
      if (bits < best.bits) best = { type: 'fixed', ord, r, pl, bits };
    }
    return best;
  }
  function writeSub(w, x, bps, pl) {
    if (pl.type === 'const') { w.bits(0, 8); w.sbits(x[0], bps); return; }
    if (pl.type === 'verb') { w.bits(2, 8); for (let i = 0; i < x.length; i++) w.sbits(x[i], bps); return; }
    const n = x.length, ord = pl.ord, rp = pl.pl;
    w.bits((8 + ord) << 1, 8);
    for (let i = 0; i < ord; i++) w.sbits(x[i], bps);
    w.bits(1, 2); w.bits(rp.po, 4);
    let idx = 0; const np = 1 << rp.po;
    for (let p = 0; p < np; p++) {
      const cnt = (n >> rp.po) - (p === 0 ? ord : 0), k = rp.ks[p]; w.bits(k, 5);
      for (let i = 0; i < cnt; i++) { const u = zz(pl.r[idx + i]), q = Math.floor(u / Math.pow(2, k)); w.unary(q); if (k) w.bits(u - q * Math.pow(2, k), k); }
      idx += cnt;
    }
  }
  async function flac(chs, sr, bits, onProg) {
    const n = chs[0].length, BS = 4096, mx = Math.pow(2, bits - 1) - 1, out = [];
    const L = new Int32Array(n), R = new Int32Array(n);
    for (let i = 0; i < n; i++) { L[i] = Math.round(Math.max(-1, Math.min(1, chs[0][i])) * mx); R[i] = Math.round(Math.max(-1, Math.min(1, chs[1][i])) * mx); }
    const si = new Uint8Array(42); si.set([0x66, 0x4C, 0x61, 0x43, 0x80, 0, 0, 34]);   // "fLaC" + bloque STREAMINFO (último)
    const sv = new DataView(si.buffer, 8);
    sv.setUint16(0, BS); sv.setUint16(2, BS); sv.setUint8(4, 0); sv.setUint8(5, 0); sv.setUint8(6, 0); sv.setUint8(7, 0); sv.setUint8(8, 0);
    const pk = sr * 2 * 1 /* canales-1 en 3 bits */; // empaquetado: sr(20) ch-1(3) bps-1(5) total(36)
    const hi = Math.floor(n / 4294967296), lo = n >>> 0;
    sv.setUint8(10, (sr >> 12) & 255); sv.setUint8(11, (sr >> 4) & 255);
    sv.setUint8(12, ((sr & 15) << 4) | (1 << 1) | ((bits - 1) >> 4)); sv.setUint8(13, (((bits - 1) & 15) << 4) | (hi & 15));
    sv.setUint32(14, lo);
    out.push(si);
    let frame = 0;
    for (let s0 = 0; s0 < n; s0 += BS, frame++) {
      const e = Math.min(n, s0 + BS), bs = e - s0, l = L.subarray(s0, e), r = R.subarray(s0, e);
      const m = new Array(bs), sd = new Array(bs);
      for (let i = 0; i < bs; i++) { sd[i] = l[i] - r[i]; m[i] = (l[i] + r[i]) >> 1; }
      const pL = planSub(l, bits), pR = planSub(r, bits), pM = planSub(m, bits), pS = planSub(sd, bits + 1);
      const cands = [[1, pL.bits + pR.bits], [8, pL.bits + pS.bits], [9, pS.bits + pR.bits], [10, pM.bits + pS.bits]];
      cands.sort((a, b) => a[1] - b[1]); const as = cands[0][0];
      const w = new BW();
      w.bits(0xFFF8, 16);
      w.bits(bs === BS ? 12 : 7, 4); w.bits(0, 4); w.bits(as, 4); w.bits(0, 3); w.bits(0, 1);
      // número de trama (UTF-8)
      const fn = frame; if (fn < 0x80) w.bits(fn, 8); else if (fn < 0x800) { w.bits(0xC0 | (fn >> 6), 8); w.bits(0x80 | (fn & 63), 8); }
      else if (fn < 0x10000) { w.bits(0xE0 | (fn >> 12), 8); w.bits(0x80 | ((fn >> 6) & 63), 8); w.bits(0x80 | (fn & 63), 8); }
      else { w.bits(0xF0 | (fn >> 18), 8); w.bits(0x80 | ((fn >> 12) & 63), 8); w.bits(0x80 | ((fn >> 6) & 63), 8); w.bits(0x80 | (fn & 63), 8); }
      if (bs !== BS) w.bits(bs - 1, 16);
      w.bits(crc8(w.b, w.n), 8);
      if (as === 1) { writeSub(w, l, bits, pL); writeSub(w, r, bits, pR); }
      else if (as === 8) { writeSub(w, l, bits, pL); writeSub(w, sd, bits + 1, pS); }
      else if (as === 9) { writeSub(w, sd, bits + 1, pS); writeSub(w, r, bits, pR); }
      else { writeSub(w, m, bits, pM); writeSub(w, sd, bits + 1, pS); }
      w.align(); const c = crc16(w.b, w.n); w.bits(c, 16);
      out.push(w.b.slice(0, w.n));
      if (frame % 40 === 0) { if (onProg) onProg(e / n); await tick(); }
    }
    let tot = 0; for (const a of out) tot += a.length; const res = new Uint8Array(tot); let o = 0; for (const a of out) { res.set(a, o); o += a.length; }
    return res;
  }
  /* ---------- MP3 (lamejs) ---------- */
  async function mp3(chs, sr, kbps, onProg) {
    if (!window.lamejs) throw new Error('Codificador MP3 no disponible');
    const n = chs[0].length, enc = new lamejs.Mp3Encoder(2, sr, kbps), parts = [], CH = 1152 * 8;
    const toI16 = (x, a, b) => { const o = new Int16Array(b - a); for (let i = a; i < b; i++) { const v = Math.max(-1, Math.min(1, x[i])); o[i - a] = v < 0 ? v * 32768 : v * 32767; } return o; };
    for (let i = 0; i < n; i += CH) {
      const b = enc.encodeBuffer(toI16(chs[0], i, Math.min(n, i + CH)), toI16(chs[1], i, Math.min(n, i + CH)));
      if (b.length) parts.push(new Uint8Array(b));
      if ((i / CH) % 20 === 0) { if (onProg) onProg(i / n); await tick(); }
    }
    const f = enc.flush(); if (f.length) parts.push(new Uint8Array(f));
    let tot = 0; for (const a of parts) tot += a.length; const res = new Uint8Array(tot); let o = 0; for (const a of parts) { res.set(a, o); o += a.length; }
    return res;
  }
  /* ---------- Ogg Opus (WebCodecs AudioEncoder + contenedor Ogg propio) ---------- */
  const CRC32 = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i << 24; for (let j = 0; j < 8; j++) c = c & 0x80000000 ? ((c << 1) ^ 0x04C11DB7) : (c << 1); CRC32[i] = c >>> 0; }
  function oggPage(packets, flags, granule, serial, seq) {
    const segs = []; for (const p of packets) { let l = p.length; while (l >= 255) { segs.push(255); l -= 255; } segs.push(l); }
    let body = 0; for (const p of packets) body += p.length;
    const buf = new Uint8Array(27 + segs.length + body), dv = new DataView(buf.buffer);
    buf.set([0x4F, 0x67, 0x67, 0x53, 0, flags]); dv.setUint32(6, granule % 4294967296, true); dv.setUint32(10, Math.floor(granule / 4294967296), true);
    dv.setUint32(14, serial, true); dv.setUint32(18, seq, true); buf[26] = segs.length; buf.set(segs, 27);
    let o = 27 + segs.length; for (const p of packets) { buf.set(p, o); o += p.length; }
    let c = 0; for (let i = 0; i < buf.length; i++) c = ((c << 8) ^ CRC32[((c >>> 24) ^ buf[i]) & 255]) >>> 0;
    dv.setUint32(22, c, true); return buf;
  }
  async function opus(chs, sr, kbps, onProg) {
    if (typeof AudioEncoder === 'undefined') throw new Error('Este dispositivo no soporta codificar Opus/OGG');
    const L = resample(chs[0], sr, 48000), R = resample(chs[1], sr, 48000), n = L.length, FR = 960;
    const packets = []; let head = null, err = null;
    const enc = new AudioEncoder({ output: (ch, meta) => { const u = new Uint8Array(ch.byteLength); ch.copyTo(u); packets.push(u); if (!head && meta && meta.decoderConfig && meta.decoderConfig.description) head = new Uint8Array(meta.decoderConfig.description.buffer ? meta.decoderConfig.description.buffer.slice(meta.decoderConfig.description.byteOffset, meta.decoderConfig.description.byteOffset + meta.decoderConfig.description.byteLength) : meta.decoderConfig.description); }, error: (e) => { err = e; } });
    enc.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: kbps * 1000, opus: { frameDuration: 20000, application: 'audio' } });
    const total = Math.ceil(n / FR) * FR;
    for (let i = 0; i < total; i += FR * 25) {
      const len = Math.min(FR * 25, total - i), d = new Float32Array(len * 2);
      d.set(L.subarray(i, Math.min(n, i + len)), 0); d.set(R.subarray(i, Math.min(n, i + len)), len);
      enc.encode(new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round(i / 48000 * 1e6), data: d }));
      if (err) throw err; if (onProg) onProg(i / total); await tick();
      while (enc.encodeQueueSize > 8) await tick();
    }
    await enc.flush(); enc.close(); if (err) throw err;
    let pre = 312;
    if (!head || head.length < 19) { head = new Uint8Array(19); head.set([0x4F, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, 2]); new DataView(head.buffer).setUint16(10, pre, true); new DataView(head.buffer).setUint32(12, 48000, true); }
    else pre = new DataView(head.buffer, head.byteOffset).getUint16(10, true);
    const vendor = new TextEncoder().encode('Flora Ensamble'), tags = new Uint8Array(8 + 4 + vendor.length + 4);
    tags.set([0x4F, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73]); new DataView(tags.buffer).setUint32(8, vendor.length, true); tags.set(vendor, 12);
    const serial = (Math.random() * 4294967295) >>> 0, pages = [oggPage([head], 2, 0, serial, 0), oggPage([tags], 0, 0, serial, 1)];
    let seq = 2, pos = 0, grp = [];
    packets.forEach((p, i) => {
      grp.push(p); pos += FR;
      const last = i === packets.length - 1;
      if (grp.length >= 40 || last) { pages.push(oggPage(grp, last ? 4 : 0, last ? pre + n : pre + pos, serial, seq++)); grp = []; }
    });
    let tot = 0; for (const a of pages) tot += a.length; const res = new Uint8Array(tot); let o = 0; for (const a of pages) { res.set(a, o); o += a.length; }
    return res;
  }
  window.FloraEnc = { wav, flac, mp3, opus, resample };
})();
