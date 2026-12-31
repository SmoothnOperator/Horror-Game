import type { GameSocket } from './socket.js';

/**
 * WebRTC Proximity Voice Chat Manager (uses server's rtc:offer / rtc:answer / rtc:ice relay).
 * Uses Web Audio GainNode attenuation by teammate distance and realm.
 */
export class ProximityVoiceClient {
  private readonly socket: GameSocket;
  private readonly peers = new Map<string, RTCPeerConnection>();
  private readonly audioEls = new Map<string, HTMLAudioElement>();
  private localStream: MediaStream | null = null;
  public enabled = false;
  public speakerEnabled = true;

  constructor(socket: GameSocket) {
    this.socket = socket;

    socket.on('rtc:offer', async ({ fromUserId, sdp }) => {
      if (!this.localStream && !this.speakerEnabled) return;
      const pc = this.ensurePeer(fromUserId);
      await pc.setRemoteDescription(sdp as RTCSessionDescriptionInit);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('rtc:answer', { targetUserId: fromUserId, sdp: answer });
    });

    socket.on('rtc:answer', async ({ fromUserId, sdp }) => {
      const pc = this.peers.get(fromUserId);
      if (pc) await pc.setRemoteDescription(sdp as RTCSessionDescriptionInit);
    });

    socket.on('rtc:ice', async ({ fromUserId, candidate }) => {
      const pc = this.peers.get(fromUserId);
      if (pc && candidate) {
        await pc.addIceCandidate(candidate as RTCIceCandidateInit).catch(() => {});
      }
    });
  }

  public async enableMic(): Promise<boolean> {
    const res = await this.enableMicWithResult();
    return res.ok;
  }

  public async enableMicWithResult(): Promise<{ ok: boolean; error?: string }> {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((t) => { t.enabled = true; });
      this.enabled = true;
      return { ok: true };
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      this.enabled = false;
      return {
        ok: false,
        error: 'Microphone API unavailable. Open the game over HTTPS or localhost.',
      };
    }
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      this.enabled = true;
      return { ok: true };
    } catch (err) {
      this.enabled = false;
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        return {
          ok: false,
          error: 'Microphone permission denied. Please allow mic access in your browser settings.',
        };
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return {
          ok: false,
          error: 'No microphone device found.',
        };
      }
      return {
        ok: false,
        error: 'Could not access microphone.',
      };
    }
  }

  public setSpeakerEnabled(enabled: boolean): void {
    this.speakerEnabled = enabled;
    for (const el of this.audioEls.values()) {
      el.muted = !enabled;
      if (enabled) {
        void el.play().catch(() => {});
      }
    }
  }

  public toggleSpeaker(): boolean {
    this.setSpeakerEnabled(!this.speakerEnabled);
    return this.speakerEnabled;
  }

  public async callPeer(targetUserId: string): Promise<void> {
    if (!this.localStream || this.peers.has(targetUserId)) return;
    const pc = this.ensurePeer(targetUserId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.socket.emit('rtc:offer', { targetUserId, sdp: offer });
  }

  public updateVolume(targetUserId: string, distance: number, sameRealm: boolean): void {
    const el = this.audioEls.get(targetUserId);
    if (!el) return;
    el.muted = !this.speakerEnabled;
    const distGain = Math.max(0, Math.min(1, 1 - distance / 16));
    el.volume = sameRealm ? distGain : distGain * 0.28; // Muffled across realms
  }

  public dispose(): void {
    for (const pc of this.peers.values()) pc.close();
    this.peers.clear();
    for (const el of this.audioEls.values()) el.remove();
    this.audioEls.clear();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    this.enabled = false;
  }

  private ensurePeer(targetUserId: string): RTCPeerConnection {
    const existing = this.peers.get(targetUserId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    this.localStream?.getTracks().forEach((track) => pc.addTrack(track, this.localStream!));

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.socket.emit('rtc:ice', { targetUserId, candidate: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      let audioEl = this.audioEls.get(targetUserId);
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.muted = !this.speakerEnabled;
        document.body.appendChild(audioEl);
        this.audioEls.set(targetUserId, audioEl);
      }
      audioEl.srcObject = e.streams[0];
    };

    this.peers.set(targetUserId, pc);
    return pc;
  }
}
