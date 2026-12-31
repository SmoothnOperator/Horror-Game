/**
 * THE CURSED HOTEL — Horrific Procedural Soundtrack Engine (Web Audio API).
 * Designed to sound genuinely terrifying on ANY laptop, phone, or headset:
 *
 * 1. Audible dark cathedral organ & detuned cello drone (D2 / Eb2 / A2 / D3)
 * 2. Slow, chilling haunted music-box melody (minor / Phrygian / tritone motif)
 * 3. Eerie pulsing heartbeat (lub-dub ... lub-dub)
 * 4. High dissonant bowed horror string swells (like Insidious / Silent Hill)
 * 5. Cold corridor wind & sudden dark sub-boom + metallic scrape stingers
 *
 * Zero external network calls — never blocked by YouTube embeds or ad-blockers.
 */
export class BgMusic {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private started = false;
  private wantPlay = true; // Auto-arm so first user gesture immediately starts horror BGM
  private muted = false;
  private volume = 0.72;
  private melodyTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private scareTimer: number | null = null;
  private melodyStep = 0;

  // Haunting slow D-Phrygian / tritone hotel music-box melody (Hz, 0 = eerie rest)
  private readonly MELODY_HZ = [
    587.33, // D5
    0,
    622.25, // Eb5 (minor 2nd dread)
    587.33, // D5
    440.0,  // A4
    0,
    415.3,  // Ab4 (tritone!)
    349.23, // F4
    0,
    293.66, // D4
    311.13, // Eb4
    293.66, // D4
    0,
    830.61, // Ab5 (distant high chime)
    0,
    0,
  ];

  private readonly BASS_HZ = [73.42, 73.42, 77.78, 73.42, 55.0, 55.0, 51.91, 73.42]; // D2, Eb2, A1, Ab1

  constructor() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    // Keep checking on user gestures until AudioContext is genuinely running
    const tryUnlock = () => {
      if (this.muted) return;
      this.start();
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', tryUnlock);
        window.removeEventListener('keydown', tryUnlock);
        window.removeEventListener('touchstart', tryUnlock);
      }
    };

    window.addEventListener('pointerdown', tryUnlock, { passive: true });
    window.addEventListener('keydown', tryUnlock, { passive: true });
    window.addEventListener('touchstart', tryUnlock, { passive: true });
  }

  public start(): void {
    this.wantPlay = true;
    if (this.muted) return;
    if (!this.ctx) {
      this.initAudio();
    }
    if (this.ctx && this.ctx.state !== 'running') {
      void this.ctx.resume().then(() => {
        this.applyGain();
      }).catch(() => {});
    }
    this.applyGain();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted && this.wantPlay) {
      this.start();
    } else {
      this.applyGain();
    }
  }

  public setVolume(normalized0to1: number): void {
    this.volume = Math.max(0, Math.min(1, normalized0to1));
    this.applyGain();
  }

  public dispose(): void {
    if (this.melodyTimer) window.clearTimeout(this.melodyTimer);
    if (this.heartbeatTimer) window.clearTimeout(this.heartbeatTimer);
    if (this.scareTimer) window.clearTimeout(this.scareTimer);
    this.melodyTimer = null;
    this.heartbeatTimer = null;
    this.scareTimer = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.started = false;
  }

  private applyGain(): void {
    if (!this.masterGain || !this.ctx) return;
    // Strong, clearly audible horror bed on laptop/phone speakers
    const target = this.muted || !this.wantPlay ? 0.0001 : Math.max(0.05, this.volume * 0.78);
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.18);
  }

  private initAudio(): void {
    if (this.started) return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Dynamics compressor so horror booms feel BIG without clipping
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    comp.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(comp);
    this.masterGain = master;

    // Cavernous haunted hotel reverb
    const reverb = this.createDarkReverb(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.75;
    reverb.connect(wet);
    wet.connect(master);
    this.reverbNode = reverb;

    // 1. Audible dark organ & detuned cello drone (73Hz–220Hz so laptop speakers carry it!)
    this.startHorrorDrone(ctx, master, reverb);

    // 2. High dissonant bowed string cluster (creepy eerie tension)
    this.startHorrorStrings(ctx, reverb);

    // 3. Howling cold corridor wind
    this.startCorridorWind(ctx, master);

    // 4. Slow haunting music-box melody loop
    this.scheduleMelody();

    // 5. Slow eerie heartbeat pulse
    this.scheduleHeartbeat();

    // 6. Occasional chilling metallic screech / horror boom
    this.scheduleScareStinger();

    this.started = true;
    this.applyGain();
  }

  private createDarkReverb(ctx: AudioContext): ConvolverNode {
    const conv = ctx.createConvolver();
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 3.8);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 2.4);
        data[i] = (Math.random() * 2 - 1) * decay;
      }
    }
    conv.buffer = buf;
    return conv;
  }

  private startHorrorDrone(ctx: AudioContext, dry: AudioNode, wet: AudioNode): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 3.8;

    const g = ctx.createGain();
    g.gain.value = 0.34;
    filter.connect(g);
    g.connect(dry);
    g.connect(wet);

    // Slow ominous filter breathing
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 0.09;
    lfoG.gain.value = 160;
    lfo.connect(lfoG);
    lfoG.connect(filter.frequency);
    lfo.start();

    // D2, Eb2 (minor-2nd dread), A2, D3 — clearly audible everywhere
    const freqs = [73.42, 77.78, 110.0, 146.83];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = i === 1 ? -14 : i === 3 ? 12 : 0;
      const og = ctx.createGain();
      og.gain.value = i === 0 ? 0.36 : i === 1 ? 0.2 : 0.18;
      osc.connect(og);
      og.connect(filter);
      osc.start();
    });
  }

  private startHorrorStrings(ctx: AudioContext, wet: AudioNode): void {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 880;
    bp.Q.value = 2.6;

    const g = ctx.createGain();
    g.gain.value = 0.14;
    bp.connect(g);
    g.connect(wet);

    // Unsettling tritone bowed chord (A3 + D#4 + E4 slightly out of tune)
    const freqs = [220.0, 311.13, 329.63, 466.16];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.detune.value = (i - 1.5) * 16;

      const vca = ctx.createGain();
      vca.gain.value = 0.2;

      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 0.055 + i * 0.022;
      lfoG.gain.value = 0.18;
      lfo.connect(lfoG);
      lfoG.connect(vca.gain);
      lfo.start();

      osc.connect(vca);
      vca.connect(bp);
      osc.start();
    });
  }

  private startCorridorWind(ctx: AudioContext, out: AudioNode): void {
    const len = ctx.sampleRate * 2.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      d[i] = last * 3.5;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 520;
    bp.Q.value = 1.8;

    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoG.gain.value = 260;
    lfo.connect(lfoG);
    lfoG.connect(bp.frequency);
    lfo.start();

    const g = ctx.createGain();
    g.gain.value = 0.22;
    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start();
  }

  private scheduleMelody(): void {
    this.melodyTimer = window.setTimeout(() => {
      if (this.ctx && this.masterGain && this.reverbNode && !this.muted && this.ctx.state === 'running') {
        const note = this.MELODY_HZ[this.melodyStep % this.MELODY_HZ.length];
        if (note > 0) this.playMusicBoxNote(note);
        if (this.melodyStep % 2 === 0) {
          const bass = this.BASS_HZ[(this.melodyStep / 2) % this.BASS_HZ.length];
          this.playBassPulse(bass);
        }
        this.melodyStep++;
      }
      this.scheduleMelody();
    }, 880);
  }

  private playMusicBoxNote(freq: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const g = ctx.createGain();

    // Bell-like detuned haunted music box
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.978, now + 2.2);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2.015, now);

    const og = ctx.createGain();
    og.gain.value = 0.35;

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

    osc.connect(g);
    overtone.connect(og);
    og.connect(g);
    g.connect(this.masterGain!);
    g.connect(this.reverbNode!);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 2.5);
    overtone.stop(now + 2.5);
  }

  private playBassPulse(freq: number): void {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
    osc.connect(g);
    g.connect(this.masterGain!);
    osc.start(now);
    osc.stop(now + 1.6);
  }

  private scheduleHeartbeat(): void {
    this.heartbeatTimer = window.setTimeout(() => {
      if (this.ctx && this.masterGain && !this.muted && this.ctx.state === 'running') {
        this.playBeat(0, 0.38);
        this.playBeat(0.26, 0.24);
      }
      this.scheduleHeartbeat();
    }, 2400);
  }

  private playBeat(offset: number, peak: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + offset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(88, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.22);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    osc.connect(g);
    g.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  private scheduleScareStinger(): void {
    const delay = 8500 + Math.random() * 11000;
    this.scareTimer = window.setTimeout(() => {
      if (this.ctx && this.masterGain && this.reverbNode && !this.muted && this.ctx.state === 'running') {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        // Creepy metallic bowed screech sliding down a tritone
        const osc = ctx.createOscillator();
        const f = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(1180, now);
        osc.frequency.exponentialRampToValueAtTime(410, now + 1.8);
        f.type = 'bandpass';
        f.frequency.value = 1050;
        f.Q.value = 7;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.18, now + 0.22);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
        osc.connect(f);
        f.connect(g);
        g.connect(this.reverbNode);
        osc.start(now);
        osc.stop(now + 2.2);
      }
      this.scheduleScareStinger();
    }, delay);
  }
}
