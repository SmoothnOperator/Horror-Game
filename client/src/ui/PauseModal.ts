export interface PauseModalCallbacks {
  onResume: () => void;
  onEnableVoice: (btn: HTMLButtonElement) => void;
  onCopyInvite: (btn: HTMLButtonElement) => void;
  onLeave: () => void;
  onSensitivity: (val: number) => void;
  onVolume: (val: number) => void;
  onBrightness: (val: number) => void;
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

          <div style="display:flex; flex-direction:column; gap:10px; margin-bottom:16px; font-size:0.82rem; color:#c8c2cc;">
            <label>Mouse Sensitivity
              <input id="opt-sens" type="range" min="1" max="5" step="0.2" value="2.4" style="width:100%; margin-top:4px;" />
            </label>
            <label>Master Volume
              <input id="opt-vol" type="range" min="0" max="1" step="0.05" value="0.85" style="width:100%; margin-top:4px;" />
            </label>
            <label>Brightness
              <input id="opt-bright" type="range" min="0.7" max="1.8" step="0.05" value="1.08" style="width:100%; margin-top:4px;" />
            </label>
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

    (this.el.querySelector('#opt-sens') as HTMLInputElement).addEventListener('input', (e) => {
      callbacks.onSensitivity(Number((e.target as HTMLInputElement).value));
    });
    (this.el.querySelector('#opt-vol') as HTMLInputElement).addEventListener('input', (e) => {
      callbacks.onVolume(Number((e.target as HTMLInputElement).value));
    });
    (this.el.querySelector('#opt-bright') as HTMLInputElement).addEventListener('input', (e) => {
      callbacks.onBrightness(Number((e.target as HTMLInputElement).value));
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

  public setControlValues(vals: { sensitivity?: number; volume?: number; brightness?: number }): void {
    if (typeof vals.sensitivity === 'number') {
      (this.el.querySelector('#opt-sens') as HTMLInputElement).value = String(vals.sensitivity);
    }
    if (typeof vals.volume === 'number') {
      (this.el.querySelector('#opt-vol') as HTMLInputElement).value = String(vals.volume);
    }
    if (typeof vals.brightness === 'number') {
      (this.el.querySelector('#opt-bright') as HTMLInputElement).value = String(vals.brightness);
    }
  }
}
