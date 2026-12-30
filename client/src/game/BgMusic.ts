/**
 * Background music player using the official YouTube IFrame API.
 * Loops the user-chosen track seamlessly, syncs with Master Volume & M mute,
 * and unlocks cleanly on the first user interaction (browser autoplay policy).
 */
const VIDEO_ID = 'ffVnV3p0t4A';

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  setVolume(vol: number): void;
  mute(): void;
  unMute(): void;
  getPlayerState(): number;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          height: string | number;
          width: string | number;
          videoId: string;
          playerVars: Record<string, string | number>;
          events: {
            onReady: (e: { target: YTPlayer }) => void;
            onStateChange: (e: { data: number; target: YTPlayer }) => void;
          };
        },
      ) => YTPlayer;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export class BgMusic {
  private player: YTPlayer | null = null;
  private ready = false;
  private wantPlay = false;
  private muted = false;
  private volume = 45; // Subtle background bed (0..100)

  constructor() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const holder = document.createElement('div');
    holder.id = 'yt-bg-music';
    holder.style.cssText =
      'position:fixed; width:1px; height:1px; left:-9999px; top:-9999px; opacity:0; pointer-events:none;';
    document.body.appendChild(holder);

    const initPlayer = () => {
      if (!window.YT?.Player) return;
      this.player = new window.YT.Player(holder, {
        height: '1',
        width: '1',
        videoId: VIDEO_ID,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          loop: 1,
          playlist: VIDEO_ID,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
        },
        events: {
          onReady: (e) => {
            this.ready = true;
            e.target.setVolume(this.volume);
            if (this.muted) e.target.mute();
            else e.target.unMute();
            if (this.wantPlay) e.target.playVideo();
          },
          onStateChange: (e) => {
            // 0 = ended -> replay for seamless loop
            if (e.data === 0 && !this.muted) e.target.playVideo();
          },
        },
      });
    };

    if (window.YT?.Player) {
      initPlayer();
    } else {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        initPlayer();
      };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }

    // Unlock audio cleanly on first click or keypress
    const unlock = () => {
      this.start();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }

  public start(): void {
    this.wantPlay = true;
    if (this.ready && this.player && !this.muted) {
      this.player.playVideo();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ready || !this.player) return;
    if (muted) {
      this.player.mute();
    } else {
      this.player.unMute();
      this.player.setVolume(this.volume);
      if (this.wantPlay) this.player.playVideo();
    }
  }

  public setVolume(normalized0to1: number): void {
    // Keep background track slightly softer than SFX/heartbeat
    this.volume = Math.round(Math.max(0, Math.min(1, normalized0to1)) * 65);
    if (this.ready && this.player) {
      this.player.setVolume(this.volume);
    }
  }
}
