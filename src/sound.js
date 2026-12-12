// sound.js — tiny synthesized sound effects (no audio files).
export class Sound {
  constructor() { this.ctx = null; }
  unlock() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch { this.ctx = null; }
  }
  tone({ f = 440, f2 = f, t = 0.1, type = 'square', v = 0.15, noise = false }) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    const g = c.createGain();
    g.gain.setValueAtTime(v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + t);
    g.connect(c.destination);
    let src;
    if (noise) {
      const buf = c.createBuffer(1, Math.ceil(c.sampleRate * t), c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      src = c.createBufferSource();
      src.buffer = buf;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = f;
      src.connect(lp).connect(g);
    } else {
      src = c.createOscillator();
      src.type = type;
      src.frequency.setValueAtTime(f, now);
      src.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + t);
      src.connect(g);
    }
    src.start(now);
    src.stop(now + t + 0.02);
  }
  shot(v = 1) { this.tone({ f: 900, f2: 300, t: 0.08, type: 'square', v: 0.06 * v }); }
  hit() { this.tone({ f: 1400, f2: 1800, t: 0.05, type: 'triangle', v: 0.12 }); }
  hurt() { this.tone({ f: 220, f2: 110, t: 0.15, type: 'sawtooth', v: 0.1 }); }
  boom(v = 1) { this.tone({ f: 900, t: 0.45, noise: true, v: 0.35 * v }); }
  bounce(v = 1) { this.tone({ f: 600, f2: 1200, t: 0.06, type: 'sine', v: 0.08 * v }); }
  jump() { this.tone({ f: 300, f2: 600, t: 0.12, type: 'sine', v: 0.08 }); }
  reload() { this.tone({ f: 500, f2: 700, t: 0.06, type: 'triangle', v: 0.06 }); }
  block() { this.tone({ f: 700, f2: 1400, t: 0.12, type: 'sine', v: 0.1 }); }
  deflect(v = 1) { this.tone({ f: 1800, f2: 600, t: 0.15, type: 'triangle', v: 0.15 * v }); }
  creak(v = 1) { this.tone({ f: 120, f2: 70, t: 0.5, type: 'sawtooth', v: 0.07 * v }); }
  snap() { this.tone({ f: 2400, t: 0.12, noise: true, v: 0.25 }); }
  death() { this.tone({ f: 500, f2: 60, t: 0.5, type: 'square', v: 0.1 }); }
}
