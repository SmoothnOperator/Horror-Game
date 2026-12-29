export class ToastManager {
  private readonly layer: HTMLElement;

  constructor(layer: HTMLElement) {
    this.layer = layer;
  }

  public show(message: string, durationMs = 4200): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    this.layer.appendChild(el);

    while (this.layer.children.length > 3) {
      this.layer.firstElementChild?.remove();
    }

    window.setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      window.setTimeout(() => el.remove(), 260);
    }, durationMs);
  }
}
