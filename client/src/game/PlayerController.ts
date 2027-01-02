import type { PlayerInput } from '@tether/shared';

export interface ActionCallbacks {
  onInteract: () => void;
  onProjectAstral: () => void;
  onRingBell: () => void;
  onDropSalt: () => void;
  onShoot: () => void;
  onReload: () => void;
  onToggleCamera: () => void;
  onWatcherAbility: (ability: 'shadow_step' | 'snuff' | 'seal_door') => void;
  onPing: () => void;
  onFirstInput: () => void;
}

export class PlayerController {
  public yaw = 0; // face -Z (north, straight down the Grand Hall toward the Seance Chamber)
  public pitch = 0;
  public lanternOn = true;
  public aiming = false;
  private keys = new Set<string>();
  private pendingJump = false;
  private seq = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private active = false;
  public chatFocused = false;
  public sensitivity = 0.0024;

  constructor(canvas: HTMLCanvasElement, callbacks: ActionCallbacks) {
    canvas.addEventListener('click', () => {
      if (!this.active) return;
      callbacks.onFirstInput();
      if (document.pointerLockElement !== canvas) {
        try {
          const lockResult = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
          lockResult?.catch?.(() => {});
        } catch {
          // Embedded webviews / restricted iframes may reject pointer lock
        }
      }
    });

    canvas.addEventListener('contextmenu', (e) => {
      if (this.active) e.preventDefault();
    });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.active || this.chatFocused) return;
      if (e.button === 2) {
        e.preventDefault();
        this.aiming = true;
        return;
      }
      if (e.button === 0) {
        if (document.pointerLockElement === canvas) {
          callbacks.onShoot();
          return;
        }
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) {
        this.aiming = false;
      } else if (e.button === 0) {
        this.dragging = false;
      }
    });

    // Touch-drag camera look for phones & tablets
    let lookTouchId: number | null = null;
    canvas.addEventListener('touchstart', (e) => {
      if (!this.active || lookTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      callbacks.onFirstInput();
      lookTouchId = t.identifier;
      this.lastX = t.clientX;
      this.lastY = t.clientY;
    }, { passive: true });

    canvas.addEventListener('touchmove', (e) => {
      if (!this.active || lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === lookTouchId) {
          e.preventDefault();
          const dx = t.clientX - this.lastX;
          const dy = t.clientY - this.lastY;
          this.lastX = t.clientX;
          this.lastY = t.clientY;
          this.yaw -= dx * this.sensitivity * 1.9;
          this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy * this.sensitivity * 1.9));
          break;
        }
      }
    }, { passive: false });

    const endLookTouch = (e: TouchEvent) => {
      if (lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === lookTouchId) {
          lookTouchId = null;
          break;
        }
      }
    };
    canvas.addEventListener('touchend', endLookTouch);
    canvas.addEventListener('touchcancel', endLookTouch);

    window.addEventListener('mousemove', (e) => {
      if (!this.active) return;
      const sensitivity = this.sensitivity;
      if (document.pointerLockElement === canvas) {
        // Guard against Chromium pointer-lock spike glitch (±800px single-frame jumps)
        const mx = Math.max(-80, Math.min(80, e.movementX));
        const my = Math.max(-80, Math.min(80, e.movementY));
        this.yaw -= mx * sensitivity;
        this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - my * sensitivity));
      } else if (this.dragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.yaw -= dx * sensitivity * 1.4;
        this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy * sensitivity * 1.4));
      }
    });

    window.addEventListener('keydown', (e) => {
      if (!this.active || this.chatFocused) return;
      const code = e.code;
      this.keys.add(code);

      if (e.repeat) return;
      if (code === 'KeyF') this.lanternOn = !this.lanternOn;
      if (code === 'KeyE') callbacks.onInteract();
      if (code === 'KeyQ') callbacks.onProjectAstral();
      if (code === 'KeyR') callbacks.onRingBell();
      if (code === 'KeyZ') callbacks.onDropSalt();
      if (code === 'KeyG') callbacks.onPing();
      if (code === 'KeyT') callbacks.onReload();
      if (code === 'KeyV') callbacks.onToggleCamera();
      if (code === 'KeyX') callbacks.onShoot();
      if (code === 'Space') {
        e.preventDefault();
        this.pendingJump = true;
      }
      if (code === 'Digit1') callbacks.onWatcherAbility('shadow_step');
      if (code === 'Digit2') callbacks.onWatcherAbility('snuff');
      if (code === 'Digit3') callbacks.onWatcherAbility('seal_door');
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  public setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.keys.clear();
      this.pendingJump = false;
      this.aiming = false;
      if (document.pointerLockElement) document.exitPointerLock?.();
    }
  }

  public sampleInput(): PlayerInput {
    let forward = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;

    const jump = this.pendingJump || this.keys.has('Space');
    this.pendingJump = false;

    return {
      seq: ++this.seq,
      forward,
      right,
      yaw: this.yaw,
      pitch: this.pitch,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      crouch: this.keys.has('KeyC') || this.keys.has('ControlLeft'),
      jump,
      lanternOn: this.lanternOn,
      aiming: this.aiming,
    };
  }
}
