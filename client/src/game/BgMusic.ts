/**
 * Procedural Dark Horror Background Music Engine (Web Audio API).
 * Zero external dependencies, never blocked by ad-blockers or autoplay embeds.
 *
 * Layers:
 * - Abyssal sub-bass drone (detuned low saws/sines pulsing through resonant lowpass)
 * - Eerie tritone / minor-second bowed horror pad
 * - Whispering cold corridor wind (slowly panning filtered noise)
 * - Sparse haunted music-box / detuned piano stingers in dark cavernous reverb
 * - Occasional distant metallic creak & deep sub-boom thud
 */
export class BgMusic {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private started = false;
  private wantPlay = false;
  private muted = false;
  private volume = 0.55;
  private stingerTimer: number | null = null;
  private boomTimer: number | null = null;

  constructor() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const unlock = () => {
      this.start();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }

  public start(): void {
    this.wantPlay = true;
    if (this.muted) return;
    if (!this.ctx) {
      this.initAudio();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.applyGain();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted && this.wantPlay) {
      if (!this.ctx) this.initAudio();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    }
    this.applyGain();
  }

  public setVolume(normalized0to1: number): void {
    this.volume = Math.max(0, Math.min(1, normalized0to1));
    this.applyGain();
  }

  public dispose(): void {
    if (this.stingerTimer) window.clearTimeout(this.stingerTimer);
    if (this.boomTimer) window.clearTimeout(this.boomTimer);
    this.stingerTimer = null;
    this.boomTimer = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.started = false;
  }

  private applyGain(): void {
    if (!this.masterGain || !this.ctx) return;
    const target = this.muted || !this.wantPlay ? 0.0001 : this.volume * 0.42;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  private initAudio(): void {
    if (this.started) return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Dark cavernous reverb via stereo feedback delay + lowpass
    const convolver = this.createDarkReverb(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.62;
    convolver.connect(wet);
    wet.connect(master);
    this.wetGain = wet;

    // 1. Deep sub-bass horror drone (D1 ~36.7Hz + eerie detuned Eb1 ~38.9Hz)
    this.startDrone(ctx, master, convolver);

    // 2. Dissonant tritone string swell (A2 + Eb3 + Bb2)
    this.startDissonantPad(ctx, convolver);

    // 3. Cold wind / distant hotel corridor draft
    this.startCorridorWind(ctx, master);

    // 4. Random eerie music-box / haunted piano stingers
    this.scheduleStinger();

    // 5. Occasional deep sub-boom & metallic creak
    this.scheduleHorrorBoom();

    this.started = true;
    this.applyGain();
  }

  private createDarkReverb(ctx: AudioContext): ConvolverNode {
    const conv = ctx.createConvolver();
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 4.2);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 2.7);
        data[i] = (Math.random() * 2 - 1) * decay;
      }
    }
    conv.buffer = buf;
    return conv;
  }

  private startDrone(ctx: AudioContext, dry: AudioNode, wet: AudioNode): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 135;
    filter.Q.value = 5.5;

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.28;

    filter.connect(droneGain);
    droneGain.connect(dry);
    droneGain.connect(wet);

    // Slowly breathe the filter cutoff for unsettling motion
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.065;
    lfoGain.gain.value = 62;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    const freqs = [36.71, 38.89, 55.0]; // D1, Eb1 (minor 2nd dread), A1
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = i === 1 ? -9 : i === 2 ? 7 : 0;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.55 : 0.3;
      osc.connect(g);
      g.connect(filter);
      osc.start();
    });
  }

  private startDissonantPad(ctx: AudioContext, wet: AudioNode): void {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 420;
    bp.Q.value = 2.2;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.06;
    bp.connect(padGain);
    padGain.connect(wet);

    // Tritone + minor second bowed cluster
    const notes = [110.0, 155.56, 233.08]; // A2, D#3, Bb3
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.detune.value = (i - 1) * 11;
      const swell = ctx.createOscillator();
      const swellGain = ctx.createGain();
      swell.frequency.value = 0.04 + i * 0.017;
      swellGain.gain.value = 0.25;
      const vca = ctx.createGain();
      vca.gain.value = 0.28;
      swell.connect(swellGain);
      swellGain.connect(vca.gain);
      osc.connect(vca);
      vca.connect(bp);
      osc.start();
      swell.start();
    });
  }

  private startCorridorWind(ctx: AudioContext, out: AudioNode): void {
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      d[i] = last * 3.0;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 280;
    filter.Q.value = 1.4;

    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 0.11;
    lfoG.gain.value = 140;
    lfo.connect(lfoG);
    lfoG.connect(filter.frequency);
    lfo.start();

    const g = ctx.createGain();
    g.gain.value = 0.16;
    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start();
  }

  private scheduleStinger(): void {
    const delayMs = 3400 + Math.random() * 5200;
    this.stingerTimer = window.setTimeout(() => {
      if (this.ctx && this.wetGain && !this.muted && this.wantPlay && this.ctx.state === 'running') {
        this.playEerieNote();
      }
      this.scheduleStinger();
    }, delayMs);
  }

  private playEerieNote(): void {
    const ctx = this.ctx!;
    const out = this.wetGain!;
    // Haunted Phrygian / tritone music-box pitches
    const scale = [293.66, 311.13, 415.3, 440.0, 587.33, 622.25, 830.61];
    const base = scale[Math.floor(Math.random() * scale.length)];
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    // Creepy slight pitch droop as the note decays
    osc.frequency.exponentialRampToValueAtTime(base * 0.965, now + 2.6);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(base * 2.012, now);

    const overGain = ctx.createGain();
    overGain.gain.value = 0.22;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(out);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 3.3);
    overtone.stop(now + 3.3);
  }

  private scheduleHorrorBoom(): void {
    const delayMs = 9500 + Math.random() * 14000;
    this.boomTimer = window.setTimeout(() => {
      if (this.ctx && this.masterGain && this.wetGain && !this.muted && this.wantPlay && this.ctx.state === 'running') {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(92, now);
        osc.frequency.exponentialRampToValueAtTime(24, now + 1.8);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.42, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
        osc.connect(g);
        g.connect(this.masterGain);
        g.connect(this.wetGain);
        osc.start(now);
        osc.stop(now + 2.2);
      }
      this.scheduleHorrorBoom();
    }, delayMs);
  }
}
