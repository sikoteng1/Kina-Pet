// ------------------------------------------------------------
//  NoiseGenerator & AmbientEngine (1:1 dengan FocusTab.swift)
//  Synthesizer DSP real-time di WebAudio tanpa file audio / internet
// ------------------------------------------------------------
class AmbientAudioEngine {
  constructor() {
    this.ctx = null;
    this.proc = null;
    this.kind = 0; // 0:Hujan, 1:Ombak, 2:Api unggun, 3:White, 4:Pink, 5:Brown
    this.target = 0;
    this.gain = 0;

    // State DSP internal (sama persis dengan NoiseGenerator di FocusTab.swift)
    this.seed = 0x9E3779B9 >>> 0;
    this.b0 = 0; this.b1 = 0; this.b2 = 0; this.b3 = 0; this.b4 = 0; this.b5 = 0; this.b6 = 0;
    this.brownState = 0;
    this.lp = 0;
    this.lp2 = 0;
    this.dropEnv = 0;
    this.crackEnv = 0;
    this.phase = 0;
    this.stopTimer = null;
  }

  white() {
    let s = this.seed;
    s ^= (s << 13) >>> 0;
    s ^= (s >>> 17) >>> 0;
    s ^= (s << 5) >>> 0;
    this.seed = s >>> 0;
    return (this.seed * (2.0 / 4294967295.0)) - 1.0;
  }

  pink(w) {
    this.b0 = 0.99886 * this.b0 + w * 0.0555179;
    this.b1 = 0.99332 * this.b1 + w * 0.0750759;
    this.b2 = 0.96900 * this.b2 + w * 0.1538520;
    this.b3 = 0.86650 * this.b3 + w * 0.3104856;
    this.b4 = 0.55000 * this.b4 + w * 0.5329522;
    this.b5 = -0.7616 * this.b5 - w * 0.0168980;
    const p = this.b0 + this.b1 + this.b2 + this.b3 + this.b4 + this.b5 + this.b6 + w * 0.5362;
    this.b6 = w * 0.115926;
    return p * 0.11;
  }

  brown(w) {
    this.brownState = (this.brownState + 0.02 * w) / 1.02;
    return this.brownState * 3.5;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.proc = this.ctx.createScriptProcessor(2048, 0, 2);
      this.proc.onaudioprocess = (e) => {
        const left = e.outputBuffer.getChannelData(0);
        const right = e.outputBuffer.getChannelData(1);
        const frames = left.length;
        const sr = Math.max(this.ctx.sampleRate || 44100, 8000);
        const waveStep = 1.0 / (sr * 9.0);
        const k = this.kind;
        const tgt = this.target;

        for (let i = 0; i < frames; i++) {
          this.gain += (tgt - this.gain) * 0.0004;
          let s = 0;
          if (this.gain > 0.00005) {
            const w = this.white();
            if (k === 0) {
              // Hujan: desis + tetesan acak
              const p = this.pink(w);
              this.lp += 0.12 * (p - this.lp);
              const hiss = (p - this.lp) * 1.5 + p * 0.3;
              if (this.white() > 0.9992) this.dropEnv = 0.35 + 0.5 * Math.abs(this.white());
              this.dropEnv *= 0.994;
              s = hiss * 0.6 + w * this.dropEnv * 0.45;
            } else if (k === 1) {
              // Ombak: brown noise dengan gelombang pelan 9 detik
              this.phase += waveStep;
              if (this.phase > 1) this.phase -= 1;
              const swell = 0.5 - 0.5 * Math.cos(2 * Math.PI * this.phase);
              const shaped = swell * swell;
              s = this.brown(w) * (0.25 + 0.75 * shaped) + this.pink(w) * 0.35 * shaped;
            } else if (k === 2) {
              // Api unggun: gemuruh + letupan kayu
              const b = this.brown(w);
              this.lp2 += 0.02 * (b - this.lp2);
              if (this.white() > 0.9996) this.crackEnv = 0.4 + 0.5 * Math.abs(this.white());
              if (this.white() > 0.99985) this.crackEnv = 1.0;
              this.crackEnv *= 0.985;
              s = this.lp2 * 1.4 + b * 0.25 + w * this.crackEnv * 0.7;
            } else if (k === 3) {
              s = w * 0.3;
            } else if (k === 4) {
              s = this.pink(w);
            } else {
              s = this.brown(w);
            }
            s = Math.max(-1, Math.min(1, s * this.gain));
          }
          left[i] = s;
          right[i] = s;
        }
      };
      this.proc.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  play(kind, volume) {
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this.ensureContext();
    this.kind = kind;
    this.target = volume;
  }

  setVolume(volume) {
    this.target = volume;
  }

  stop() {
    this.target = 0;
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => {
      if (this.target === 0 && this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend();
      }
    }, 900);
  }

  // Efek suara UI "Pop" (saat centang tugas) & "Glass" (saat Pomodoro selesai)
  playPopSound() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const c = this.ctx || new AudioCtx();
      if (c.state === 'suspended') c.resume();
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      const now = c.currentTime;
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.065);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {}
  }

  playGlassSound() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const c = this.ctx || new AudioCtx();
      if (c.state === 'suspended') c.resume();
      const now = c.currentTime;
      [987.77, 1318.51].forEach((freq, idx) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        g.gain.setValueAtTime(0.2, now + idx * 0.08);
        g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.08 + 0.85);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.9);
      });
    } catch {}
  }
}

window.AmbientAudioEngine = AmbientAudioEngine;
