import type { FpsCapMode, QualityMode } from '../game/PerformanceProfile.js';

export interface PauseModalCallbacks {
  onResume: () => void;
  onEnableVoice: (btn: HTMLButtonElement) => void;
  onCopyInvite: (btn: HTMLButtonElement) => void;
  onLeave: () => void;
  onSensitivity: (val: number) => void;
  onVolume: (val: number) => void;
  onBrightness: (val: number) => void;
  onQuality: (mode: QualityMode) => void;
  onFpsCap: (mode: FpsCapMode) => void;
  onCameraMode: (mode: 'first' | 'third') => void;
}

export class PauseModal {
  private readonly el: HTMLDivElement;
  public isOpen = false;

  constructor(callbacks: PauseModalCallbacks) {
    this.el = document.createElement('div');
    this.el.style.cssText = 'position:fixed; inset:0; z-index:30; display:none;';
    this.el.innerHTML = `
      <div class="screen" style="background:rgba(4,4,8,0.72);">
        <div class="card" style="max-width:410px;">
          <div class="title" style="font-size:1.65rem; text-align:center;">Paused</div>
          <div id="pause-save-note" class="subtitle" style="text-align:center;">The house waits for no one.</div>

          <div style="display:flex; flex-direction:column; gap:10px; margin-bottom:14px; font-size:0.78rem; color:#e6e1d7;">
            <label>Mouse Sensitivity <strong id="val-sens" style="float:right; color:#d4a44e;">2.4</strong>
              <input id="opt-sens" type="range" min="1" max="5" step="0.2" value="2.4" style="width:100%; margin-top:4px;" />
            </label>
            <label>Master Volume <strong id="val-vol" style="float:right; color:#d4a44e;">85%</strong>
              <input id="opt-vol" type="range" min="0" max="1" step="0.05" value="0.85" style="width:100%; margin-top:4px;" />
            </label>
            <label>Brightness <strong id="val-bright" style="float:right; color:#d4a44e;">1.25</strong>
              <input id="opt-bright" type="range" min="0.7" max="2.0" step="0.05" value="1.25" style="width:100%; margin-top:4px;" />
            </label>
            <label>Camera View <strong style="float:right; color:#9fc2ff; font-family:var(--font-mono); font-size:0.68rem;">[V] TOGGLE</strong>
              <select id="opt-camera" style="width:100%; margin-top:4px; padding:7px 10px; font-size:0.78rem;">
                <option value="third" selected>3rd Person (Over-the-Shoulder)</option>
                <option value="first">1st Person (Close Horror)</option>
              </select>
            </label>
            <label>Graphics <strong id="val-perf" style="float:right; color:#a8d1a0; font-family:var(--font-mono); font-size:0.68rem;">AUTO</strong>
              <select id="opt-quality" style="width:100%; margin-top:4px; padding:7px 10px; font-size:0.78rem;">
                <option value="auto" selected>Auto (Best for this laptop)</option>
                <option value="ultra">Ultra Low (Fastest / Weak laptops)</option>
                <option value="smooth">Smooth (Low-end / Mobile)</option>
                <option value="balanced">Balanced</option>
                <option value="high">High (Dedicated GPU)</option>
              </select>
            </label>
            <label>FPS Limit <strong id="val-fpscap" style="float:right; color:#a8d1a0; font-family:var(--font-mono); font-size:0.68rem;">AUTO</strong>
              <select id="opt-fpscap" style="width:100%; margin-top:4px; padding:7px 10px; font-size:0.78rem;">
                <option value="auto" selected>Auto (Reduce FPS when needed)</option>
                <option value="24">24 FPS (Maximum Battery / Coolest)</option>
                <option value="30">30 FPS (Smooth Low-End Lock)</option>
                <option value="45">45 FPS (Laptop Balance)</option>
                <option value="60">60 FPS (Uncapped / Smooth)</option>
              </select>
            </label>
            <button id="opt-reset" style="padding:5px 10px; font-size:0.68rem; align-self:flex-end;">Reset Defaults</button>
          </div>

          <div style="display:flex; flex-direction:column; gap:9px;">
            <button id="pause-resume" class="primary">Resume</button>
            <button id="pause-voice">Enable Proximity Voice</button>
            <button id="pause-copy">Copy Invite Link</button>
            <button id="pause-leave">Leave Match</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.el);

    const sensVal = this.el.querySelector('#val-sens') as HTMLElement;
    const volVal = this.el.querySelector('#val-vol') as HTMLElement;
    const brightVal = this.el.querySelector('#val-bright') as HTMLElement;

    (this.el.querySelector('#opt-sens') as HTMLInputElement).addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      sensVal.textContent = v.toFixed(1);
      callbacks.onSensitivity(v);
    });
    (this.el.querySelector('#opt-vol') as HTMLInputElement).addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      volVal.textContent = `${Math.round(v * 100)}%`;
      callbacks.onVolume(v);
    });
    (this.el.querySelector('#opt-bright') as HTMLInputElement).addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      brightVal.textContent = v.toFixed(2);
      callbacks.onBrightness(v);
    });
    (this.el.querySelector('#opt-quality') as HTMLSelectElement).addEventListener('change', (e) => {
      const mode = (e.target as HTMLSelectElement).value as QualityMode;
      callbacks.onQuality(mode);
    });
    (this.el.querySelector('#opt-fpscap') as HTMLSelectElement).addEventListener('change', (e) => {
      const raw = (e.target as HTMLSelectElement).value;
      const mode: FpsCapMode = raw === 'auto' ? 'auto' : (Number(raw) as 24 | 30 | 45 | 60);
      callbacks.onFpsCap(mode);
    });
    (this.el.querySelector('#opt-camera') as HTMLSelectElement).addEventListener('change', (e) => {
      const mode = (e.target as HTMLSelectElement).value as 'first' | 'third';
      callbacks.onCameraMode(mode);
    });
    this.el.querySelector('#opt-reset')?.addEventListener('click', () => {
      this.setControlValues({
        sensitivity: 2.4,
        volume: 0.85,
        brightness: 1.25,
        quality: 'auto',
        fpsCap: 'auto',
        cameraMode: 'third',
      });
      callbacks.onSensitivity(2.4);
      callbacks.onVolume(0.85);
      callbacks.onBrightness(1.25);
      callbacks.onQuality('auto');
      callbacks.onFpsCap('auto');
      callbacks.onCameraMode('third');
    });

    this.el.querySelector('#pause-resume')?.addEventListener('click', () => callbacks.onResume());
    this.el.querySelector('#pause-voice')?.addEventListener('click', (e) =>
      callbacks.onEnableVoice(e.currentTarget as HTMLButtonElement),
    );
    this.el.querySelector('#pause-copy')?.addEventListener('click', (e) =>
      callbacks.onCopyInvite(e.currentTarget as HTMLButtonElement),
    );
    this.el.querySelector('#pause-leave')?.addEventListener('click', () => callbacks.onLeave());
  }

  public setOpen(open: boolean): void {
    this.isOpen = open;
    this.el.style.display = open ? 'block' : 'none';
    if (open) document.exitPointerLock?.();
  }

  public setGuestMode(isGuest: boolean): void {
    const note = this.el.querySelector('#pause-save-note');
    const leaveBtn = this.el.querySelector('#pause-leave');
    if (note) {
      note.textContent = isGuest
        ? 'Guest mode — progress is NOT saved.'
        : 'Auto-save active — resume anytime.';
    }
    if (leaveBtn) {
      leaveBtn.textContent = isGuest ? 'Leave Match (Unsaved)' : 'Save & Leave Match';
    }
  }

  public setPerfBadge(text: string, fpsCapText?: string): void {
    const el = this.el.querySelector('#val-perf');
    if (el) el.textContent = text;
    if (fpsCapText !== undefined) {
      const capEl = this.el.querySelector('#val-fpscap');
      if (capEl) capEl.textContent = fpsCapText;
    }
  }

  public setControlValues(vals: {
    sensitivity?: number;
    volume?: number;
    brightness?: number;
    quality?: QualityMode;
    fpsCap?: FpsCapMode;
    cameraMode?: 'first' | 'third';
  }): void {
    if (typeof vals.sensitivity === 'number') {
      (this.el.querySelector('#opt-sens') as HTMLInputElement).value = String(vals.sensitivity);
      const sv = this.el.querySelector('#val-sens');
      if (sv) sv.textContent = vals.sensitivity.toFixed(1);
    }
    if (typeof vals.volume === 'number') {
      (this.el.querySelector('#opt-vol') as HTMLInputElement).value = String(vals.volume);
      const vv = this.el.querySelector('#val-vol');
      if (vv) vv.textContent = `${Math.round(vals.volume * 100)}%`;
    }
    if (typeof vals.brightness === 'number') {
      (this.el.querySelector('#opt-bright') as HTMLInputElement).value = String(vals.brightness);
      const bv = this.el.querySelector('#val-bright');
      if (bv) bv.textContent = vals.brightness.toFixed(2);
    }
    if (vals.quality) {
      (this.el.querySelector('#opt-quality') as HTMLSelectElement).value = vals.quality;
    }
    if (vals.fpsCap !== undefined) {
      (this.el.querySelector('#opt-fpscap') as HTMLSelectElement).value = String(vals.fpsCap);
    }
    if (vals.cameraMode) {
      (this.el.querySelector('#opt-camera') as HTMLSelectElement).value = vals.cameraMode;
    }
  }
}
