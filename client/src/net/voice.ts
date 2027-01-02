import type { GameSocket } from './socket.js';

interface PeerEntry {
  pc: RTCPeerConnection;
  pendingIce: RTCIceCandidateInit[];
  makingOffer: boolean;
  polite: boolean;
}

/**
 * Reliable WebRTC Mesh Voice Chat Manager (uses server's rtc:offer / rtc:answer / rtc:ice relay).
 * Supports:
 * - Two-way voice in both the Meet-Up Room (lobby) and in-match.
 * - Late joiners & enabling mic AFTER connecting (renegotiates tracks cleanly).
 * - Speaker-only listening (mic muted, speaker ON).
 * - Perfect negotiation (glare handling) + ICE candidate queueing.
 */
export class ProximityVoiceClient {
  private readonly socket: GameSocket;
  private readonly peers = new Map<string, PeerEntry>();
  private readonly audioEls = new Map<string, HTMLAudioElement>();
  private localStream: MediaStream | null = null;
  private rawMicStream: MediaStream | null = null;
  private micCtx: AudioContext | null = null;
  private micGainNode: GainNode | null = null;
  private localUserId: string | null = null;
  public enabled = false;
  public speakerEnabled = true;
  public speakerVolume = 1.0; // 0..1
  public micVolume = 1.0;     // 0..1.5

  private readonly onOffer = async ({ fromUserId, sdp }: { fromUserId: string; sdp: unknown }) => {
    const desc = sdp as RTCSessionDescriptionInit | null;
    if (!desc) return;
    const entry = this.ensurePeer(fromUserId);
    const { pc } = entry;
    try {
      const offerCollision =
        desc.type === 'offer' && (entry.makingOffer || pc.signalingState !== 'stable');
      const ignoreOffer = !entry.polite && offerCollision;
      if (ignoreOffer) return;

      await pc.setRemoteDescription(desc);
      await this.flushPendingIce(entry);

      if (desc.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.socket.emit('rtc:answer', { targetUserId: fromUserId, sdp: pc.localDescription ?? answer });
      }
    } catch {
      // Ignore transient signaling races
    }
  };

  private readonly onAnswer = async ({ fromUserId, sdp }: { fromUserId: string; sdp: unknown }) => {
    const desc = sdp as RTCSessionDescriptionInit | null;
    const entry = this.peers.get(fromUserId);
    if (!entry || !desc) return;
    try {
      if (entry.pc.signalingState === 'have-local-offer') {
        await entry.pc.setRemoteDescription(desc);
        await this.flushPendingIce(entry);
      }
    } catch {
      // Ignore stale answers
    }
  };

  private readonly onIce = async ({ fromUserId, candidate }: { fromUserId: string; candidate: unknown }) => {
    if (!candidate) return;
    const cand = candidate as RTCIceCandidateInit;
    const entry = this.ensurePeer(fromUserId);
    if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
      await entry.pc.addIceCandidate(cand).catch(() => {});
    } else {
      entry.pendingIce.push(cand);
    }
  };

  constructor(socket: GameSocket) {
    this.socket = socket;
    socket.on('rtc:offer', this.onOffer);
    socket.on('rtc:answer', this.onAnswer);
    socket.on('rtc:ice', this.onIce);
  }

  public setLocalUserId(userId: string): void {
    this.localUserId = userId;
  }

  public async enableMic(): Promise<boolean> {
    const res = await this.enableMicWithResult();
    return res.ok;
  }

  public async enableMicWithResult(): Promise<{ ok: boolean; error?: string }> {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = true;
      });
      this.enabled = true;
      this.attachLocalTracksToAllPeers();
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
      let rawStream: MediaStream;
      try {
        rawStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (firstErr) {
        const firstName = firstErr instanceof DOMException ? firstErr.name : '';
        if (firstName === 'NotAllowedError' || firstName === 'PermissionDeniedError' || firstName === 'NotFoundError') {
          throw firstErr;
        }
        // Fallback for headsets/drivers that reject advanced constraints
        rawStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      this.rawMicStream = rawStream;
      this.localStream = this.wrapMicWithGain(rawStream);
      this.enabled = true;
      this.attachLocalTracksToAllPeers();
      return { ok: true };
    } catch (err) {
      this.enabled = false;
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        return {
          ok: false,
          error: 'Microphone blocked. Click the site settings icon in Chrome’s address bar → Allow Microphone.',
        };
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return {
          ok: false,
          error: 'No microphone device found. Connect a mic or headset.',
        };
      }
      if (name === 'NotReadableError' || name === 'TrackStartError') {
        return {
          ok: false,
          error: 'Microphone is busy in another app. Close it and try again.',
        };
      }
      return {
        ok: false,
        error: `Could not access microphone${name ? ` (${name})` : ''}.`,
      };
    }
  }

  public muteMic(): void {
    this.enabled = false;
    this.localStream?.getAudioTracks().forEach((t) => {
      t.enabled = false;
    });
  }

  public setSpeakerVolume(normalized0to1: number): void {
    this.speakerVolume = Math.max(0, Math.min(1, normalized0to1));
    for (const el of this.audioEls.values()) {
      el.volume = this.speakerVolume;
      el.muted = !this.speakerEnabled || this.speakerVolume <= 0.001;
    }
  }

  public setMicVolume(gain0to15: number): void {
    this.micVolume = Math.max(0, Math.min(1.5, gain0to15));
    if (this.micGainNode && this.micCtx) {
      this.micGainNode.gain.setTargetAtTime(this.micVolume, this.micCtx.currentTime, 0.04);
    }
  }

  private wrapMicWithGain(raw: MediaStream): MediaStream {
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return raw;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(raw);
      const gain = ctx.createGain();
      gain.gain.value = this.micVolume;
      const dest = ctx.createMediaStreamDestination();
      src.connect(gain);
      gain.connect(dest);
      this.micCtx = ctx;
      this.micGainNode = gain;
      return dest.stream;
    } catch {
      return raw;
    }
  }

  public setSpeakerEnabled(enabled: boolean): void {
    this.speakerEnabled = enabled;
    for (const el of this.audioEls.values()) {
      el.muted = !enabled;
      if (enabled) {
        el.volume = this.speakerVolume;
        void el.play().catch(() => {});
      }
    }
  }

  public toggleSpeaker(): boolean {
    this.setSpeakerEnabled(!this.speakerEnabled);
    return this.speakerEnabled;
  }

  /**
   * Keeps peer connections in sync with the current room roster.
   * Call whenever a room snapshot arrives so late joiners always connect!
   */
  public syncPeers(peerUserIds: string[]): void {
    const activeSet = new Set(peerUserIds);

    // Clean up peers who left the room
    for (const [uid, entry] of this.peers.entries()) {
      if (!activeSet.has(uid)) {
        entry.pc.close();
        this.peers.delete(uid);
        this.audioEls.get(uid)?.remove();
        this.audioEls.delete(uid);
      }
    }

    // Ensure connections exist for every teammate when mic or speaker is active
    if (!this.enabled && !this.speakerEnabled) return;
    for (const uid of peerUserIds) {
      if (uid === this.localUserId) continue;
      if (!this.peers.has(uid)) {
        void this.callPeer(uid);
      }
    }
  }

  public async callPeer(targetUserId: string): Promise<void> {
    const entry = this.ensurePeer(targetUserId);
    const { pc } = entry;
    this.attachLocalTracks(pc);
    try {
      entry.makingOffer = true;
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
      });
      if (pc.signalingState !== 'stable') return;
      await pc.setLocalDescription(offer);
      this.socket.emit('rtc:offer', { targetUserId, sdp: pc.localDescription ?? offer });
    } catch {
      // Retry happens on next sync/negotiationneeded
    } finally {
      entry.makingOffer = false;
    }
  }

  public resetAllVolumesFull(): void {
    for (const el of this.audioEls.values()) {
      el.muted = !this.speakerEnabled || this.speakerVolume <= 0.001;
      el.volume = this.speakerVolume;
      if (this.speakerEnabled) void el.play().catch(() => {});
    }
  }

  public updateVolume(targetUserId: string, distance: number, sameRealm: boolean): void {
    const el = this.audioEls.get(targetUserId);
    if (!el) return;
    el.muted = !this.speakerEnabled || this.speakerVolume <= 0.001;
    const distGain = Math.max(0, Math.min(1, 1 - distance / 18));
    el.volume = (sameRealm ? distGain : distGain * 0.3) * this.speakerVolume;
  }

  public dispose(): void {
    this.socket.off('rtc:offer', this.onOffer);
    this.socket.off('rtc:answer', this.onAnswer);
    this.socket.off('rtc:ice', this.onIce);
    for (const entry of this.peers.values()) entry.pc.close();
    this.peers.clear();
    for (const el of this.audioEls.values()) el.remove();
    this.audioEls.clear();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.rawMicStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    this.rawMicStream = null;
    if (this.micCtx) {
      void this.micCtx.close().catch(() => {});
      this.micCtx = null;
    }
    this.micGainNode = null;
    this.enabled = false;
  }

  private attachLocalTracksToAllPeers(): void {
    for (const [uid, entry] of this.peers.entries()) {
      const added = this.attachLocalTracks(entry.pc);
      if (added) {
        void this.callPeer(uid);
      }
    }
  }

  private attachLocalTracks(pc: RTCPeerConnection): boolean {
    if (!this.localStream) return false;
    let added = false;
    const existingTracks = new Set(pc.getSenders().map((s) => s.track).filter(Boolean));
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = this.enabled;
      if (!existingTracks.has(track)) {
        pc.addTrack(track, this.localStream);
        added = true;
      }
    }
    return added;
  }

  private async flushPendingIce(entry: PeerEntry): Promise<void> {
    while (entry.pendingIce.length > 0) {
      const cand = entry.pendingIce.shift()!;
      await entry.pc.addIceCandidate(cand).catch(() => {});
    }
  }

  private ensurePeer(targetUserId: string): PeerEntry {
    const existing = this.peers.get(targetUserId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    });

    const polite = this.localUserId ? this.localUserId < targetUserId : true;
    const entry: PeerEntry = { pc, pendingIce: [], makingOffer: false, polite };

    this.attachLocalTracks(pc);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.socket.emit('rtc:ice', { targetUserId, candidate: e.candidate.toJSON() });
      }
    };

    pc.ontrack = (e) => {
      let audioEl = this.audioEls.get(targetUserId);
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.setAttribute('playsinline', 'true');
        audioEl.volume = 1;
        audioEl.muted = !this.speakerEnabled;
        document.body.appendChild(audioEl);
        this.audioEls.set(targetUserId, audioEl);
      }
      audioEl.srcObject = e.streams[0] ?? new MediaStream([e.track]);
      if (this.speakerEnabled) {
        void audioEl.play().catch(() => {});
      }
    };

    this.peers.set(targetUserId, entry);
    return entry;
  }
}
