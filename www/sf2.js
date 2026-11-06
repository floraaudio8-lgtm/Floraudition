/* Lector de SoundFont 2 (.sf2). Sin dependencias de audio. Expone window.SF2 */
(function (root) {
  'use strict';

  function parse(buf) {
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    const id4 = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    const str = (o, n) => {
      let s = '';
      for (let i = 0; i < n; i++) { const c = u8[o + i]; if (!c) break; s += String.fromCharCode(c); }
      return s.trim();
    };
    if (buf.byteLength < 12 || id4(0) !== 'RIFF' || id4(8) !== 'sfbk') {
      throw new Error('No es un archivo SF2 válido');
    }

    let smplOff = 0, smplLen = 0, major = 2;
    const P = {};
    const riffEnd = Math.min(buf.byteLength, 8 + dv.getUint32(4, true));
    let o = 12;
    while (o + 8 <= riffEnd) {
      const id = id4(o), size = dv.getUint32(o + 4, true);
      if (id === 'LIST') {
        const type = id4(o + 8);
        let q = o + 12;
        const end = Math.min(o + 8 + size, buf.byteLength);
        while (q + 8 <= end) {
          const sid = id4(q), ss = dv.getUint32(q + 4, true);
          if (type === 'INFO' && sid === 'ifil') major = dv.getUint16(q + 8, true);
          else if (type === 'sdta' && sid === 'smpl') { smplOff = q + 8; smplLen = Math.min(ss, buf.byteLength - (q + 8)); }
          else if (type === 'pdta') P[sid] = [q + 8, ss];
          q += 8 + ss + (ss & 1);
        }
      }
      o += 8 + size + (size & 1);
    }
    if (major >= 3) throw new Error('SF3 (comprimido) no soportado. Usá un .sf2');
    if (!smplLen || !P.phdr || !P.shdr || !P.pbag || !P.pgen || !P.inst || !P.ibag || !P.igen) {
      throw new Error('SF2 incompleto o dañado');
    }

    const rec = (name, size) => ({ off: P[name][0], n: Math.floor(P[name][1] / size) });
    const phdr = rec('phdr', 38), pbag = rec('pbag', 4), pgen = rec('pgen', 4);
    const inst = rec('inst', 22), ibag = rec('ibag', 4), igen = rec('igen', 4), shdr = rec('shdr', 46);

    const readGens = (g, from, to) => {
      const m = {};
      for (let i = from; i < to && i < g.n; i++) {
        const q = g.off + i * 4, op = dv.getUint16(q, true);
        if (op === 43 || op === 44) m[op] = [u8[q + 2], u8[q + 3]];
        else m[op] = dv.getInt16(q + 2, true);
      }
      return m;
    };
    // devuelve {glob, zs}: zona global (si existe) y zonas normales
    const getZones = (b0, b1, bag, gen, linkOp) => {
      let glob = null; const zs = [];
      for (let b = b0; b < b1 && b + 1 < bag.n + 1; b++) {
        const g0 = dv.getUint16(bag.off + b * 4, true);
        const g1 = dv.getUint16(bag.off + (b + 1) * 4, true);
        const gens = readGens(gen, g0, g1);
        if (gens[linkOp] === undefined) { if (b === b0) glob = gens; } else zs.push(gens);
      }
      return { glob, zs };
    };

    const presets = [];
    for (let i = 0; i < phdr.n - 1; i++) {
      const q = phdr.off + i * 38;
      presets.push({
        name: str(q, 20), num: dv.getUint16(q + 20, true), bank: dv.getUint16(q + 22, true),
        b0: dv.getUint16(q + 24, true), b1: dv.getUint16(q + 38 + 24, true)
      });
    }
    const samples = [];
    for (let i = 0; i < shdr.n - 1; i++) {
      const q = shdr.off + i * 46;
      samples.push({
        name: str(q, 20), start: dv.getUint32(q + 20, true), end: dv.getUint32(q + 24, true),
        loopS: dv.getUint32(q + 28, true), loopE: dv.getUint32(q + 32, true),
        rate: dv.getUint32(q + 36, true) || 44100, root: u8[q + 40], corr: dv.getInt8(q + 41),
        type: dv.getUint16(q + 44, true)
      });
    }
    const order = presets.map((_, i) => i).sort((a, b) =>
      (presets[a].bank - presets[b].bank) || (presets[a].num - presets[b].num));

    const sf = {
      dv, smplOff, smplLen, presets, samples, order, bufs: {}, zones: null,
      resolve(idx) {
        const pr = presets[idx];
        const out = [];
        if (!pr) return out;
        const inter = (a, b) => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
        const pz = getZones(pr.b0, pr.b1, pbag, pgen, 41);
        for (const pzone of pz.zs) {
          const pm = Object.assign({}, pz.glob || {}, pzone);
          const ii = pm[41];
          if (ii === undefined || ii >= inst.n - 1) continue;
          const ib0 = dv.getUint16(inst.off + ii * 22 + 20, true);
          const ib1 = dv.getUint16(inst.off + (ii + 1) * 22 + 20, true);
          const iz = getZones(ib0, ib1, ibag, igen, 53);
          for (const izone of iz.zs) {
            const im = Object.assign({}, iz.glob || {}, izone);
            const smp = samples[im[53]];
            if (!smp || (smp.type & 0x8000) || smp.end <= smp.start) continue;
            const kr = inter(im[43] || [0, 127], pm[43] || [0, 127]);
            const vr = inter(im[44] || [0, 127], pm[44] || [0, 127]);
            if (kr[0] > kr[1] || vr[0] > vr[1]) continue;
            const g = (k, d) => (im[k] !== undefined ? im[k] : d) + (pm[k] || 0);
            out.push({
              kr, vr, smpIdx: im[53],
              root: (im[58] !== undefined && im[58] >= 0) ? im[58] : (smp.root === 255 ? 60 : smp.root),
              cents: g(51, 0) * 100 + g(52, 0) + smp.corr,
              scale: im[56] !== undefined ? im[56] : 100,
              mode: (im[54] || 0) & 3,
              att: g(48, 0), pan: g(17, 0),
              tcA: g(34, -12000), tcH: g(35, -12000), tcD: g(36, -12000), sus: g(37, 0), tcR: g(38, -12000),
              fc: g(8, 13500), q: g(9, 0),
              loopS: smp.loopS + (im[2] || 0) + (im[45] || 0) * 32768,
              loopE: smp.loopE + (im[3] || 0) + (im[50] || 0) * 32768
            });
          }
        }
        return out;
      }
    };
    return sf;
  }

  root.SF2 = { parse };
})(typeof window !== 'undefined' ? window : globalThis);
