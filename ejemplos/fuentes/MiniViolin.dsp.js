// Mini Violín — violín monofónico por modelado físico (guía de ondas + fricción de arco).
// Cuerda = dos líneas de retardo (puente y cejuela) con pérdidas; el arco inyecta energía
// mediante una curva de fricción que depende de la velocidad relativa arco-cuerda.
return class {
  constructor(sr) {
    this.sr = sr;
    this.N = 4096;
    this.nb = new Float32Array(this.N);   // línea hacia la cejuela
    this.bb = new Float32Array(this.N);   // línea hacia el puente
    this.w = 0;
    // parámetros (se sobreescriben desde param())
    this.bow = 0.5; this.speed = 0.6; this.pos = 0.13; this.bright = 0.6; this.noise = 0.1;
    this.attack = 60; this.release = 150; this.vibDepth = 25; this.vibRate = 5.5; this.vibDelay = 350;
    this.glide = 80; this.body = 0.5; this.vol = 0.7; this.tune = 0;
    this.gate = false; this.cur = -1; this.vel = 0.8;
    this.f = 440; this.tf = 440; this.env = 0; this.t = 0; this.ph = 0; this.lp = 0; this.idle = true;
    this.rand = 12345;
    // resonancias del cuerpo (filtros pasa-banda)
    this.res = [[275, 7, 1.0], [460, 6, 0.8], [700, 5, 0.6], [1100, 4, 0.5], [2800, 3, 0.5]].map(([fc, q, g]) => {
      const w0 = 2 * Math.PI * fc / sr, al = Math.sin(w0) / (2 * q), a0 = 1 + al;
      return { b0: al / a0, b2: -al / a0, a1: -2 * Math.cos(w0) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0, g };
    });
  }
  param(id, v) { this[id] = v; }
  hz(note) { return 440 * Math.pow(2, (note - 69) / 12); }
  noteOn(note, vel) {
    this.vel = vel; this.cur = note; this.tf = this.hz(note); this.gate = true;
    if (this.env > 0.05 && !this.idle) return;       // legato: se mantiene el arco y la cuerda, solo cambia la altura
    this.f = this.tf; this.t = 0; this.ph = 0;
    if (this.idle) { this.nb.fill(0); this.bb.fill(0); this.lp = 0; }
    this.idle = false;
  }
  noteOff(note) { if (note === this.cur) this.gate = false; }
  glide(note) { this.cur = note; this.tf = this.hz(note); }
  rd(buf, d) {                                       // lectura con retardo fraccionario
    const p = this.w - d, i = Math.floor(p), fr = p - i, N = this.N;
    return buf[(i + N * 4) % N] * (1 - fr) + buf[(i + 1 + N * 4) % N] * fr;
  }
  process(L, R, s, e) {
    if (this.idle) return;
    const sr = this.sr, N = this.N;
    const kA = 1 - Math.exp(-1 / Math.max(1, this.attack * 0.001 * sr * 0.35));
    const kR = 1 - Math.exp(-1 / Math.max(1, this.release * 0.001 * sr * 0.35));
    const kG = this.glide < 1 ? 1 : 1 - Math.exp(-1 / (this.glide * 0.001 * sr * 0.35));
    const c = 0.25 + 0.7 * this.bright, comp = (1 - c) / c;       // filtro de pérdidas y su retardo de fase
    const slope = 5 - 4 * this.bow;
    const bowV = (0.15 + 0.85 * this.speed) * (0.45 + 0.55 * this.vel);
    const wob = this.vibDelay * 0.001 * sr, ramp = 0.3 * sr;
    let peak = 0;
    for (let n = s; n < e; n++) {
      this.f += (this.tf - this.f) * kG;
      // vibrato (aparece tras el retardo) y afinación fina
      this.t++;
      const vd = Math.min(1, Math.max(0, (this.t - wob) / ramp));
      this.ph += 2 * Math.PI * this.vibRate / sr; if (this.ph > 6.2831853) this.ph -= 6.2831853;
      const cents = this.tune + this.vibDepth * vd * Math.sin(this.ph);
      const fr = this.f * Math.pow(2, cents / 1200);
      const Ltot = Math.max(8, sr / fr - comp + 0.1);
      const bD = Math.max(2, Ltot * this.pos), nD = Math.max(2, Ltot - bD);
      // envolvente del arco
      if (this.gate) this.env += (1 - this.env) * kA; else this.env -= this.env * kR;
      // línea del puente -> filtro de pérdidas -> reflexión
      const bo = this.rd(this.bb, bD), no = this.rd(this.nb, nD);
      this.lp += c * (bo - this.lp);
      const loss = this.gate ? 0.9985 : 0.97;                       // al soltar, el dedo/arco amortigua
      const bridgeRefl = -this.lp * loss, nutRefl = -no * 0.9995;
      const sv = bridgeRefl + nutRefl;
      this.rand = (this.rand * 1664525 + 1013904223) | 0;
      const nz = ((this.rand >>> 8) / 8388608 - 1) * this.noise * 0.06;
      const dv = this.env * bowV + nz * this.env - sv;
      let tb = Math.abs((dv + 0.001) * slope) + 0.75; tb = Math.pow(tb, -4); if (tb > 1) tb = 1; if (tb < 0.0001) tb = 0.0001;
      const nv = dv * tb;
      this.nb[this.w] = bridgeRefl + nv;
      this.bb[this.w] = nutRefl + nv;
      this.w = (this.w + 1) % N;
      let y = this.lp * 2.2, bs = 0;
      for (const r of this.res) {                                   // cuerpo del violín
        const o = r.b0 * y + r.b2 * r.x2 - r.a1 * r.y1 - r.a2 * r.y2;
        r.x2 = r.x1; r.x1 = y; r.y2 = r.y1; r.y1 = o; bs += o * r.g;
      }
      y = y * (1 - 0.55 * this.body) + bs * this.body * 2.2;
      y = Math.tanh(y * 1.6) * this.vol * 0.55;
      L[n] += y; R[n] += y;
      const a = Math.abs(y); if (a > peak) peak = a;
    }
    if (!this.gate && this.env < 0.001 && peak < 0.0004) this.idle = true;   // fin de la nota: se apaga el motor
  }
};
