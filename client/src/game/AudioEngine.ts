/**
 * Procedural Web Audio Horror Engine (no external audio files required).
 * Generates ambient drone, Veil whispers, heartbeat scaling with entity distance,
 * Recall Bell resonance, and scare stingers.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private droneGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private lastHeartbeat = 0;
  private lastStep = 0;
  private lastEmfBeep = 0;
  private masterGain: GainNode | null = null;
  private masterVolume = 0.85;
  private muted = false;
  private unlocked = false;

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime);
    }
    return this.muted;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);
    }
  }

  public unlock(): void {
    if (this.unlocked) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    const master = this.ctx.createGain();
    master.gain.value = this.masterVolume;
    master.connect(this.ctx.destination);
    this.masterGain = master;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 46;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 110;

    gain.gain.value = 0.03;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start();

    this.droneOsc = osc;
    this.droneGain = gain;
    this.unlocked = true;
  }

  public setRealm(inVeil: boolean): void {
    if (!this.ctx || !this.droneOsc || !this.droneGain) return;
    const now = this.ctx.currentTime;
    this.droneOsc.frequency.exponentialRampToValueAtTime(inVeil ? 34 : 46, now + 0.6);
    this.droneGain.gain.linearRampToValueAtTime(inVeil ? 0.075 : 0.03, now + 0.6);
  }

  public updateHeartbeat(entityDistance: number): void {
    if (!this.ctx) return;
    const intensity = Math.max(0, Math.min(1, 1 - entityDistance / 16));
    if (intensity <= 0.1) return;

    const intervalMs = 1100 - intensity * 650;
    const nowMs = performance.now();
    if (nowMs - this.lastHeartbeat < intervalMs) return;
    this.lastHeartbeat = nowMs;

    this.playThump(intensity * 0.24, 58);
    setTimeout(() => this.playThump(intensity * 0.16, 48), 160);
  }

  public playFootstep(sprinting: boolean, inVeil: boolean): void {
    if (!this.ctx) return;
    const nowMs = performance.now();
    const intervalMs = sprinting ? 310 : 510;
    if (nowMs - this.lastStep < intervalMs) return;
    this.lastStep = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const base = inVeil ? 68 : 92;
    osc.frequency.setValueAtTime(base + Math.random() * 24, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.08);
    gain.gain.setValueAtTime(sprinting ? 0.14 : 0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public updateEmfBeep(emfLevel: number): void {
    if (!this.ctx || emfLevel < 2) return;
    const nowMs = performance.now();
    const interval = Math.max(110, 950 - emfLevel * 175);
    if (nowMs - this.lastEmfBeep < interval) return;
    this.lastEmfBeep = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620 + emfLevel * 180, now);
    gain.gain.setValueAtTime(0.025 + emfLevel * 0.008, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.masterGain ?? this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playThunder(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(75, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 1.8);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain ?? this.ctx.destination);
    osc.start(now);
    osc.stop(now + 2.1);
  }

  public playBell(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(328, now + 2.4);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 2.6);
  }

  public playStinger(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.85);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.9);
  }

  private playThump(volume: number, freq: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.16);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }
}
