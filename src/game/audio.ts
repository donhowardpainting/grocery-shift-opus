/** Fully synthesised sound effects. The context is created on the first user gesture. */
class AudioBus {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noiseBuf!: AudioBuffer;
  private rattleGain: GainNode | null = null;
  private humGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer = 0;
  private bar = 0;
  muted = false;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
      return;
    }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      const comp = ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(ctx.destination);
      const len = ctx.sampleRate;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.rattleGain = this.loopNoise(2600, 3, 11);
      this.humGain = this.hum();
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = 0.16;
      this.musicGain.connect(this.master);
      this.musicTimer = window.setInterval(() => this.playBar(), 2400);
      this.playBar();
    } catch {
      this.ctx = null;
    }
  }

  dispose() {
    clearInterval(this.musicTimer);
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.03);
  }

  private loopNoise(freq: number, q: number, trem: number) {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const am = c.createGain();
    am.gain.value = 0.5;
    const lfo = c.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = trem;
    const lg = c.createGain();
    lg.gain.value = 0.5;
    lfo.connect(lg).connect(am.gain);
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(f).connect(am).connect(g).connect(this.master);
    src.start();
    lfo.start();
    return g;
  }

  private hum() {
    const c = this.ctx!;
    const g = c.createGain();
    g.gain.value = 0;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 260;
    for (const hz of [58, 87.5, 117]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      o.connect(f);
      o.start();
    }
    f.connect(g).connect(this.master);
    return g;
  }

  /** 0..1 */
  setRattle(v: number) {
    if (this.ctx && this.rattleGain) this.rattleGain.gain.setTargetAtTime(v * 0.16, this.ctx.currentTime, 0.08);
  }
  setHum(v: number) {
    if (this.ctx && this.humGain) this.humGain.gain.setTargetAtTime(v * 0.09, this.ctx.currentTime, 0.1);
  }

  private tone(freq: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 0.25, to?: number, dest?: AudioNode) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest ?? this.master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private noise(at: number, dur: number, freq: number, vol = 0.3, type: BiquadFilterType = 'bandpass', q = 1) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + at;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 0.5, dur + 0.02);
  }

  beep() {
    this.tone(2350, 0, 0.07, 'square', 0.12);
    this.tone(3130, 0.055, 0.09, 'square', 0.1);
  }
  pop() {
    this.tone(330, 0, 0.09, 'sine', 0.35, 880);
  }
  tick() {
    this.tone(1200, 0, 0.03, 'triangle', 0.12);
  }
  rustle() {
    for (let i = 0; i < 5; i++) this.noise(i * 0.045 + Math.random() * 0.02, 0.06, 3200 + Math.random() * 2500, 0.16, 'bandpass', 1.4);
  }
  crack() {
    this.noise(0, 0.05, 4200, 0.5, 'highpass');
    this.noise(0.05, 0.04, 2500, 0.4);
    this.tone(180, 0.07, 0.22, 'sine', 0.3, 60);
    this.noise(0.09, 0.25, 700, 0.25);
  }
  buzz() {
    this.tone(140, 0, 0.16, 'sawtooth', 0.22);
    this.tone(118, 0.18, 0.26, 'sawtooth', 0.22);
  }
  alarm() {
    for (let i = 0; i < 3; i++) {
      this.tone(880, i * 0.2, 0.1, 'square', 0.13);
      this.tone(587, i * 0.2 + 0.1, 0.1, 'square', 0.13);
    }
  }
  horn() {
    for (const f of [392, 494]) {
      this.tone(f, 0, 0.16, 'sawtooth', 0.14);
      this.tone(f, 0.22, 0.42, 'sawtooth', 0.14);
    }
  }
  crash() {
    this.noise(0, 0.35, 1400, 0.55);
    this.noise(0.03, 0.5, 5200, 0.22);
    this.tone(95, 0, 0.3, 'triangle', 0.5, 40);
    for (let i = 0; i < 4; i++) this.tone(900 + Math.random() * 1600, 0.05 + i * 0.05, 0.12, 'triangle', 0.08);
  }
  latch() {
    this.noise(0, 0.05, 3000, 0.4);
    this.tone(620, 0.02, 0.09, 'triangle', 0.24);
    this.tone(930, 0.08, 0.12, 'triangle', 0.2);
  }
  /** ascending pitch with streak */
  chime(streak: number) {
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const n = scale[Math.min(streak, scale.length - 1)];
    const base = 523.25 * Math.pow(2, n / 12);
    this.tone(base, 0.05, 0.3, 'triangle', 0.2);
    this.tone(base * 1.5, 0.11, 0.38, 'sine', 0.14);
  }
  bell() {
    for (const m of [1, 2.01, 3.02, 4.2]) this.tone(1318 * m, 0, 1.1 / m, 'sine', 0.2 / m);
  }
  fanfare() {
    const seq: [number, number][] = [[523, 0], [659, 0.12], [784, 0.24], [1046, 0.38], [784, 0.54], [1046, 0.66]];
    for (const [f, t] of seq) {
      this.tone(f, t, 0.32, 'triangle', 0.24);
      this.tone(f / 2, t, 0.32, 'square', 0.05);
    }
    this.tone(1318, 0.8, 0.9, 'sine', 0.18);
    this.tone(1046, 0.8, 0.9, 'triangle', 0.18);
  }

  /** soft in-store muzak */
  private playBar() {
    if (!this.ctx || !this.musicGain || this.muted || document.hidden) return;
    const chords = [
      [261.6, 329.6, 392, 493.9],
      [220, 261.6, 329.6, 392],
      [293.7, 349.2, 440, 523.3],
      [196, 246.9, 349.2, 440],
    ];
    const ch = chords[this.bar++ % 4];
    const g = this.musicGain;
    this.tone(ch[0] / 2, 0, 0.7, 'sine', 0.5, undefined, g);
    this.tone(ch[0] / 2, 1.2, 0.6, 'sine', 0.4, undefined, g);
    for (const at of [0.3, 0.9, 1.65, 2.1]) for (const f of ch.slice(1)) this.tone(f, at, 0.38, 'triangle', 0.13, undefined, g);
    for (let i = 0; i < 4; i++) if (Math.random() > 0.35) this.tone(ch[(i * 3 + this.bar) % 4] * 2, i * 0.6 + 0.02, 0.5, 'sine', 0.2, undefined, g);
  }
}

export const audio = new AudioBus();
