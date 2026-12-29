export class ChatOverlay {
  private readonly bar: HTMLDivElement;
  private readonly input: HTMLInputElement;
  public isFocused = false;

  constructor(onSend: (text: string) => void, onFocusChange: (focused: boolean) => void) {
    this.bar = document.createElement('div');
    this.bar.style.cssText =
      'position:fixed; bottom:94px; left:20px; width:260px; display:none; z-index:20; pointer-events:auto;';
    this.bar.innerHTML = `<input id="ingame-chat-input" placeholder="Press Enter to send..." maxlength="160" style="width:100%; padding:7px 10px; font-size:0.8rem;" />`;
    document.body.appendChild(this.bar);
    this.input = this.bar.querySelector('#ingame-chat-input') as HTMLInputElement;

    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.input.value.trim();
        if (text) onSend(text);
        this.close(onFocusChange);
      } else if (e.key === 'Escape') {
        this.close(onFocusChange);
      }
    });
  }

  public open(onFocusChange: (focused: boolean) => void): void {
    this.isFocused = true;
    onFocusChange(true);
    this.bar.style.display = 'block';
    document.exitPointerLock?.();
    this.input.focus();
  }

  public close(onFocusChange: (focused: boolean) => void): void {
    this.isFocused = false;
    onFocusChange(false);
    this.bar.style.display = 'none';
    this.input.value = '';
    this.input.blur();
  }
}
