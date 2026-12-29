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

  constructor(socket: GameSocket) {
    this.socket = socket;

    socket.on('rtc:offer', async ({ fromUserId, sdp }) => {
      if (!this.localStream) return;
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
    if (this.localStream) return true;
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      this.enabled = true;
      return true;
    } catch {
      this.enabled = false;
      return false;
    }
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
        document.body.appendChild(audioEl);
        this.audioEls.set(targetUserId, audioEl);
      }
      audioEl.srcObject = e.streams[0];
    };

    this.peers.set(targetUserId, pc);
    return pc;
  }
}
