import type { EraId } from '../world/Terrain';
/** Synthesised sound: wind, woodland birds, distant digging and footsteps. Off until asked for. */
export class Ambience {
  private c: AudioContext | null = null; private out!: GainNode; private noise!: AudioBuffer; private wind!: GainNode; private next = 0; private stepAt = 0; on = false; era: EraId = 'present';
  toggle(): boolean { this.on = !this.on; if (this.on && !this.c) this.start(); if (this.c) { if (this.on) void this.c.resume(); this.out.gain.setTargetAtTime(this.on ? 0.7 : 0, this.c.currentTime, 0.4); } return this.on; }
  private start() {
    const c = (this.c = new AudioContext()); this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(c.destination); this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = this.noise.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.12; d[i] = b; }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), l = c.createOscillator(), lg = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.5; this.wind = c.createGain(); this.wind.gain.value = 0.5; l.frequency.value = 0.09; lg.gain.value = 190; l.connect(lg).connect(f.frequency); s.connect(f).connect(this.wind).connect(this.out); s.start(); l.start();
  }
  private burst(f0: number, q: number, len: number, vol: number, pan: number, at = 0) { const c = this.c!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = f0; f.Q.value = q; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + len * 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + len); p.pan.value = pan; s.connect(f).connect(g).connect(p).connect(this.out); s.start(t, Math.random() * 3, len + 0.05); }
  private chirp() { const c = this.c!, n = 2 + ((Math.random() * 5) | 0), f = 2300 + Math.random() * 2400, p = c.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; p.connect(this.out); for (let k = 0; k < n; k++) { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + k * (0.13 + Math.random() * 0.05); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (0.75 + Math.random() * 0.6), t + 0.09); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.022, t + 0.02); g.gain.linearRampToValueAtTime(0, t + 0.1); o.connect(g).connect(p); o.start(t); o.stop(t + 0.12); } }
  update(time: number, moved: number) {
    if (!this.on || !this.c) return; if (moved - this.stepAt > 0.78) { this.stepAt = moved; this.burst(this.era === 'present' ? 2400 : 700, 0.7, 0.16, this.era === 'present' ? 0.9 : 0.5, 0); }
    if (time < this.next) return; this.next = time + 1.6 + Math.random() * 4.5; const dig = this.era === '1938' || this.era === '1984';
    if (dig && Math.random() < 0.6) for (let k = 0; k < 3; k++) this.burst(1700 + Math.random() * 700, 2, 0.24, 0.22, 0.4, k * 0.42); else this.chirp();
  }
}
