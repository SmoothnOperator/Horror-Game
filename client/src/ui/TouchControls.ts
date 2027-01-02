/**
 * Lightweight touch controls overlay for mobile/tablet gameplay.
 * Dispatches standard KeyboardEvent codes to `window` so it reuses
 * PlayerController's exact input handling without duplicating logic.
 */
export class TouchControls {
  private el: HTMLElement;
  private knob: HTMLElement;
  private activeKeys = new Set<string>();
  private stickId: number | null = null;
  private centerX = 0;
  private centerY = 0;
  private isTouchCapable: boolean;

  constructor(parent: HTMLElement) {
    this.isTouchCapable =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)').matches);

    this.el = document.createElement('div');
    this.el.id = 'touch-controls';
    this.el.style.display = 'none';
    this.el.innerHTML = `
      <div class="touch-pad" aria-label="Move">
        <div class="touch-stick"></div>
      </div>
      <div class="touch-actions">
        <button type="button" class="touch-btn touch-fire" data-code="KeyX">FIRE<span>Shoot</span></button>
        <button type="button" class="touch-btn" data-code="Space">JMP<span>Jump</span></button>
        <button type="button" class="touch-btn" data-code="KeyC">C<span>Crouch</span></button>
        <button type="button" class="touch-btn" data-code="KeyT">T<span>Load</span></button>
        <button type="button" class="touch-btn" data-code="KeyE">E<span>Use</span></button>
        <button type="button" class="touch-btn" data-code="KeyV">V<span>View</span></button>
        <button type="button" class="touch-btn" data-code="KeyF">F<span>Light</span></button>
        <button type="button" class="touch-btn" data-code="KeyQ">Q<span>Veil</span></button>
        <button type="button" class="touch-btn" data-code="KeyR">R<span>Bell</span></button>
        <button type="button" class="touch-btn" data-code="KeyZ">Z<span>Salt</span></button>
      </div>
    `;
    parent.appendChild(this.el);

    this.knob = this.el.querySelector('.touch-stick') as HTMLElement;
    const pad = this.el.querySelector('.touch-pad') as HTMLElement;

    const releaseAllMove = () => {
      for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) {
        this.setKey(code, false);
      }
      this.knob.style.transform = 'translate(0px, 0px)';
    };

    const updateStick = (touch: Touch) => {
      const dx = touch.clientX - this.centerX;
      const dy = touch.clientY - this.centerY;
      const maxR = 38;
      const dist = Math.hypot(dx, dy);
      const clamped = dist > maxR ? maxR / dist : 1;
      const kx = dx * clamped;
      const ky = dy * clamped;
      this.knob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;

      const threshold = 14;
      this.setKey('KeyW', ky < -threshold);
      this.setKey('KeyS', ky > threshold);
      this.setKey('KeyA', kx < -threshold);
      this.setKey('KeyD', kx > threshold);
    };

    pad.addEventListener('touchstart', (e) => {
      if (this.stickId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      e.preventDefault();
      this.stickId = t.identifier;
      const rect = pad.getBoundingClientRect();
      this.centerX = rect.left + rect.width / 2;
      this.centerY = rect.top + rect.height / 2;
      updateStick(t);
    }, { passive: false });

    pad.addEventListener('touchmove', (e) => {
      if (this.stickId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.stickId) {
          e.preventDefault();
          updateStick(t);
          break;
        }
      }
    }, { passive: false });

    const endStick = (e: TouchEvent) => {
      if (this.stickId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.stickId) {
          this.stickId = null;
          releaseAllMove();
          break;
        }
      }
    };
    pad.addEventListener('touchend', endStick);
    pad.addEventListener('touchcancel', endStick);

    this.el.querySelectorAll<HTMLButtonElement>('.touch-btn').forEach((btn) => {
      const code = btn.dataset.code || '';
      if (!code) return;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        btn.classList.add('pressed');
        this.setKey(code, true);
      }, { passive: false });
      const release = () => {
        btn.classList.remove('pressed');
        this.setKey(code, false);
      };
      btn.addEventListener('touchend', release);
      btn.addEventListener('touchcancel', release);
    });
  }

  private setKey(code: string, pressed: boolean): void {
    if (pressed && !this.activeKeys.has(code)) {
      this.activeKeys.add(code);
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    } else if (!pressed && this.activeKeys.has(code)) {
      this.activeKeys.delete(code);
      window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    }
  }

  public setVisible(visible: boolean): void {
    if (!this.isTouchCapable) {
      this.el.style.display = 'none';
      return;
    }
    this.el.style.display = visible ? 'block' : 'none';
    if (!visible) {
      this.stickId = null;
      this.knob.style.transform = 'translate(0px, 0px)';
      for (const code of Array.from(this.activeKeys)) {
        this.setKey(code, false);
      }
    }
  }
}
