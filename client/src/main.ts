import type { ChatMessage, Difficulty, LeaderboardEntry, RoomSnapshot } from '@tether/shared';
import './styles.css';
import { AudioEngine } from './game/AudioEngine.js';
import { BgMusic } from './game/BgMusic.js';
import {
  WORLD_LORE_SPOTS,
  syncDoorMeshes,
  syncHouseVisuals,
  updateCursedDollAnimation,
} from './game/HouseBuilder.js';
import { PlayerController } from './game/PlayerController.js';
import { RemoteEntities } from './game/RemoteEntities.js';
import { SceneManager } from './game/SceneManager.js';
import { ProximityVoiceClient } from './net/voice.js';
import {
  connectSocket,
  createRoomAsync,
  fetchAchievements,
  fetchLeaderboard,
  fetchLoreNotes,
  fetchMatchEvents,
  fetchOpenRooms,
  joinRoomAsync,
  loadSavedSession,
  loginAsGuest,
  loginWithEmail,
  registerUser,
  unlockLoreOnServer,
  type AchievementItem,
  type AuthSession,
  type GameSocket,
  type LoreNoteItem,
  type MatchTimelineEvent,
  type OpenRoomInfo,
} from './net/socket.js';
import { ChatOverlay } from './ui/ChatOverlay.js';
import { HudView } from './ui/HudView.js';
import { LobbyView, type LobbyHandlers } from './ui/LobbyView.js';
import { PauseModal } from './ui/PauseModal.js';
import { ToastManager } from './ui/ToastManager.js';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;
const vignette = document.getElementById('vignette') as HTMLElement;
const bloodSplatter = document.getElementById('blood-splatter') as HTMLElement;
const HERO_GRADIENT =
  'linear-gradient(90deg, rgba(4,5,4,0.9) 0%, rgba(4,5,4,0.48) 36%, rgba(4,5,4,0.08) 72%, rgba(4,5,4,0.32) 100%), linear-gradient(180deg, rgba(4,5,4,0.4) 0%, transparent 24%, transparent 72%, rgba(4,5,4,0.72) 100%)';
const HERO_IMG_1 = `${HERO_GRADIENT}, url('${import.meta.env.BASE_URL}hero-haunted.jpg')`;
const HERO_IMG_2 = `${HERO_GRADIENT}, url('${import.meta.env.BASE_URL}hallway-ghost.jpg')`;
const ghostBackdrop = document.getElementById('ghost-backdrop') as HTMLElement;
ghostBackdrop.style.backgroundImage = HERO_IMG_1;
let currentHeroBg = HERO_IMG_1;
const ghostVideo = document.getElementById('ghost-video') as HTMLVideoElement;
ghostVideo.src = `${import.meta.env.BASE_URL}ghost-face.mp4`;
const toasts = new ToastManager(document.getElementById('toast-layer') as HTMLElement);
let lastDollScareAt = 0;
let camLookX = 1.65;
let camLookY = 0.9;
let camLookZ = 5.65;

const sceneManager = new SceneManager(canvas);
const remoteEntities = new RemoteEntities(sceneManager.scene);
const audio = new AudioEngine();
const bgMusic = new BgMusic();
const lobbyView = new LobbyView();
const hudView = new HudView();

let session: AuthSession | null = loadSavedSession();
let socket: GameSocket | null = null;
let voiceClient: ProximityVoiceClient | null = null;
let snapshot: RoomSnapshot | null = null;
let leaderboard: LeaderboardEntry[] = [];
let openRooms: OpenRoomInfo[] = [];
let loreNotes: LoreNoteItem[] = [];
let achievements: AchievementItem[] = [];
let matchTimeline: MatchTimelineEvent[] = [];
let activeTab: 'lobbies' | 'journal' | 'achievements' = 'lobbies';
let uiError = '';
let alertText = '';
let alertTimer: number | null = null;
let rttMs: number | null = null;
let lastPingCheck = 0;
let chatMessages: ChatMessage[] = [];
let spectateIndex = 0;
let lastFrame = performance.now();
let lastInputSend = 0;
let isMovingLocally = false;
const pauseModal = new PauseModal({
  onResume: () => pauseModal.setOpen(false),
  onEnableVoice: async (btn) => {
    if (!voiceClient) return;
    const ok = await voiceClient.enableMic();
    btn.textContent = ok ? 'Voice Enabled' : 'Mic Blocked';
    if (ok && snapshot && session) {
      for (const p of snapshot.players) {
        if (p.userId !== session.user.id) void voiceClient.callPeer(p.userId);
      }
    }
  },
  onCopyInvite: async (btn) => {
    if (!snapshot) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${snapshot.roomCode}`;
    await navigator.clipboard.writeText(url).catch(() => {});
    btn.textContent = 'Invite Copied!';
  },
  onLeave: () => {
    pauseModal.setOpen(false);
    socket?.emit('room:leave');
    snapshot = null;
    chatOverlay.close((f) => { controller.chatFocused = f; });
    controller.setActive(false);
    void refreshHomeData().then(() => renderUI());
  },
  onSensitivity: (val) => { controller.sensitivity = val * 0.001; },
  onVolume: (val) => {
    audio.setMasterVolume(val);
    bgMusic.setVolume(val);
  },
  onBrightness: (val) => { sceneManager.renderer.toneMappingExposure = val; },
});

const chatOverlay = new ChatOverlay(
  (text) => socket?.emit('chat:send', { text }),
  (focused) => { controller.chatFocused = focused; },
);

window.addEventListener('keydown', (e) => {
  if (snapshot?.status !== 'playing') return;
  if (e.key === 'Enter' && !controller.chatFocused && !pauseModal.isOpen) {
    e.preventDefault();
    chatOverlay.open((f) => { controller.chatFocused = f; });
  } else if (e.key === 'Escape') {
    if (controller.chatFocused) {
      chatOverlay.close((f) => { controller.chatFocused = f; });
    } else {
      pauseModal.setOpen(!pauseModal.isOpen);
    }
  } else if ((e.key === 'm' || e.key === 'M') && !controller.chatFocused) {
    const isMuted = audio.toggleMute();
    bgMusic.setMuted(isMuted);
    showAlert(isMuted ? 'Audio muted (M)' : 'Audio unmuted (M)', 1800);
  } else if (e.key === 'ArrowRight') {
    spectateIndex++;
  } else if (e.key === 'ArrowLeft') {
    spectateIndex = Math.max(0, spectateIndex - 1);
  }
});

const controller = new PlayerController(canvas, {
  onFirstInput: () => audio.unlock(),
  onInteract: () => {
    const me = snapshot?.players.find((p) => p.userId === session?.user.id);
    if (me && session) {
      for (const spot of WORLD_LORE_SPOTS) {
        if (Math.hypot(spot.x - me.x, spot.z - me.z) <= 2.4) {
          const existing = loreNotes.find((n) => n.id === spot.id);
          if (!existing?.unlocked) {
            void unlockLoreOnServer(session.token, spot.id).then((ok) => {
              if (ok) {
                showAlert(`Lore unlocked: "${spot.title}" (check Journal in Lobby)`, 4200);
                const mesh = sceneManager.house.loreMeshes.get(spot.id);
                if (mesh) mesh.visible = false;
                void refreshHomeData();
              }
            });
          }
          break;
        }
      }
    }
    socket?.emit('action:interact');
  },
  onProjectAstral: () => socket?.emit('action:project_astral'),
  onRingBell: () => socket?.emit('action:ring_bell'),
  onDropSalt: () => socket?.emit('action:drop_salt'),
  onWatcherAbility: (ability) => socket?.emit('action:watcher_ability', { ability }),
  onPing: () => {
    const me = snapshot?.players.find((p) => p.userId === session?.user.id);
    if (me) {
      socket?.emit('action:ping', { type: 'come_here', x: me.x, y: 0, z: me.z });
    }
  },
});

function showAlert(msg: string, ms = 4200): void {
  alertText = msg;
  toasts.show(msg, ms);
  if (alertTimer) window.clearTimeout(alertTimer);
  alertTimer = window.setTimeout(() => {
    alertText = '';
  }, ms);
}

async function refreshHomeData(): Promise<void> {
  const tasks: Promise<unknown>[] = [
    fetchLeaderboard().then((d) => { leaderboard = d; }).catch(() => {}),
    fetchOpenRooms().then((d) => { openRooms = d; }).catch(() => {}),
  ];
  if (session) {
    tasks.push(fetchLoreNotes(session.token).then((d) => { loreNotes = d; }).catch(() => {}));
    tasks.push(fetchAchievements(session.user.id).then((d) => { achievements = d; }).catch(() => {}));
  }
  await Promise.all(tasks);
}

const lobbyHandlers: LobbyHandlers = {
  onLogin: async (username: string) => {
    try {
      uiError = '';
      session = await loginAsGuest(username);
      initSocket();
      await refreshHomeData();
      renderUI();
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Login failed.';
      renderUI();
    }
  },
  onRegister: async (username: string, email: string, password: string) => {
    try {
      uiError = '';
      session = await registerUser(username, email, password);
      initSocket();
      await refreshHomeData();
      renderUI();
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Registration failed.';
      renderUI();
    }
  },
  onLoginEmail: async (email: string, password: string) => {
    try {
      uiError = '';
      session = await loginWithEmail(email, password);
      initSocket();
      await refreshHomeData();
      renderUI();
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Sign in failed.';
      renderUI();
    }
  },
  onCreateRoom: async (difficulty: Difficulty) => {
    if (!socket) return;
    try {
      uiError = '';
      await createRoomAsync(socket, difficulty);
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Could not create room.';
      renderUI();
    }
  },
  onJoinRoom: async (code: string) => {
    if (!socket) return;
    try {
      uiError = '';
      await joinRoomAsync(socket, code);
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Could not join room.';
      renderUI();
    }
  },
  onToggleReady: (ready: boolean) => {
    socket?.emit('room:ready', { ready });
  },
  onToggleRole: (role: 'investigator' | 'watcher') => {
    socket?.emit('room:set_role', { role });
  },
  onKickPlayer: (targetUserId: string) => {
    socket?.emit('room:kick', { targetUserId });
  },
  onSetMutators: (mutators) => {
    socket?.emit('room:set_mutators', { mutators });
  },
  onSendLobbyChat: (text: string) => {
    socket?.emit('chat:send', { text });
  },
  onStartMatch: () => {
    socket?.emit('room:start', (res) => {
      if (!res.ok && res.error) {
        uiError = res.error;
        renderUI();
      }
    });
  },
  onLeaveRoom: () => {
    socket?.emit('room:leave');
    snapshot = null;
    chatOverlay.close((f) => { controller.chatFocused = f; });
    controller.setActive(false);
    void refreshHomeData().then(() => renderUI());
  },
  onRefreshLeaderboard: async () => {
    await refreshHomeData();
    renderUI();
  },
  onSetTab: (tab: 'lobbies' | 'journal' | 'achievements') => {
    activeTab = tab;
    renderUI();
  },
  onSignOut: () => {
    voiceClient?.dispose();
    socket?.disconnect();
    socket = null;
    session = null;
    snapshot = null;
    uiError = '';
    localStorage.removeItem('the_tether_session');
    renderUI();
  },
};

function initSocket(): void {
  if (!session) return;
  voiceClient?.dispose();
  socket?.disconnect();
  socket = connectSocket(session.token);
  voiceClient = new ProximityVoiceClient(socket);

  socket.on('room:state', (next) => {
    const prevStatus = snapshot?.status;
    snapshot = next;
    if (next.status === 'playing' && prevStatus !== 'playing') {
      ghostBackdrop.classList.remove('visible');
      ghostVideo.classList.remove('visible');
      ghostVideo.pause();
      audio.unlock();
      controller.setActive(true);
    } else if (next.status !== 'playing') {
      controller.setActive(false);
    }
    if (next.status !== 'playing') {
      renderUI();
    }
  });

  socket.on('realm:switch', ({ realm, reason }) => {
    showAlert(reason, 4500);
    if (realm === 'veil') audio.playStinger();
  });

  socket.on('world:alert', (alert) => {
    showAlert(alert.message, 4200);
    if (alert.kind === 'bell') audio.playBell();
    if (alert.kind === 'entity_hunt' || alert.kind === 'player_down') audio.playStinger();
    if (alert.kind === 'lightning_flash') {
      sceneManager.triggerLightningFlash();
      audio.playThunder();
    }
    if (alert.kind === 'shadow_runner') {
      remoteEntities.triggerShadowRunner();
      audio.playStinger();
    }
  });

  socket.on('error:notice', ({ message }) => {
    showAlert(message, 3200);
  });

  socket.on('chat:message', (msg) => {
    chatMessages = [...chatMessages.slice(-14), msg];
    if (snapshot?.status === 'lobby') renderUI();
  });

  socket.on('match:ended', async ({ matchId }) => {
    controller.setActive(false);
    leaderboard = await fetchLeaderboard();
    matchTimeline = await fetchMatchEvents(matchId).catch(() => []);
    renderUI();
  });

  socket.on('connect_error', (err) => {
    if (err.message?.toLowerCase().includes('unauthorized')) {
      localStorage.removeItem('the_tether_session');
      socket?.disconnect();
      socket = null;
      session = null;
      snapshot = null;
      uiError = 'Server restarted — please sign in again.';
      renderUI();
      return;
    }
    uiError = 'Disconnected from server. Sign in again if session expired.';
    renderUI();
  });
}

function renderUI(): void {
  if (!session) {
    vignette.className = '';
    ghostBackdrop.classList.add('visible');
    lobbyView.renderAuth(uiRoot, uiError, lobbyHandlers);
    return;
  }

  if (!snapshot) {
    vignette.className = '';
    ghostBackdrop.classList.add('visible');
    lobbyView.renderHome(
      uiRoot,
      session.user.username,
      leaderboard,
      openRooms,
      loreNotes,
      achievements,
      activeTab,
      uiError,
      lobbyHandlers,
    );
    return;
  }

  if (snapshot.status === 'lobby') {
    vignette.className = '';
    ghostBackdrop.classList.add('visible');
    lobbyView.renderWaitingRoom(uiRoot, snapshot, session.user.id, chatMessages, uiError, lobbyHandlers);
    return;
  }

  ghostBackdrop.classList.remove('visible');
  ghostVideo.classList.remove('visible');
  ghostVideo.pause();

  if (snapshot.status === 'ended') {
    vignette.className = '';
    hudView.renderEnded(
      uiRoot,
      snapshot,
      matchTimeline,
      () => {
        matchTimeline = [];
        socket?.emit('room:rematch');
      },
      () => {
        socket?.emit('room:leave');
        snapshot = null;
        matchTimeline = [];
        renderUI();
      },
    );
    return;
  }
}

function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (snapshot && session && snapshot.status === 'playing') {
    const me = snapshot.players.find((p) => p.userId === session!.user.id);
    if (me) {
      // Send player input at ~20 Hz
      if (now - lastInputSend >= 48) {
        lastInputSend = now;
        const inp = controller.sampleInput();
        isMovingLocally = Math.hypot(inp.forward, inp.right) > 0.1;
        socket?.emit('player:input', inp);
        if (isMovingLocally) {
          audio.playFootstep(inp.sprint, me.realm === 'veil');
        }
      }

      // Measure RTT ping every 3 seconds
      if (now - lastPingCheck >= 3000) {
        lastPingCheck = now;
        const sentAt = Date.now();
        socket?.emit('net:ping', sentAt, () => {
          rttMs = Date.now() - sentAt;
        });
      }

      // Spectator camera when downed (cycles alive teammates with Arrow keys)
      const aliveTeammates = snapshot.players.filter((p) => p.alive && p.userId !== me.userId);
      const camTarget = !me.alive && aliveTeammates.length > 0
        ? aliveTeammates[spectateIndex % aliveTeammates.length]
        : me;

      const bob = me.alive && isMovingLocally
        ? Math.sin(now * (me.sprinting ? 0.015 : 0.01)) * (me.sprinting ? 0.065 : 0.032)
        : Math.sin(now * 0.0022) * 0.012;
      const eyeY = (camTarget.crouching ? 1.05 : 1.62) + bob;
      sceneManager.camera.position.x += (camTarget.x - sceneManager.camera.position.x) * Math.min(1, dt * 14);
      sceneManager.camera.position.y += (eyeY - sceneManager.camera.position.y) * Math.min(1, dt * 10);
      sceneManager.camera.position.z += (camTarget.z - sceneManager.camera.position.z) * Math.min(1, dt * 14);
      sceneManager.camera.rotation.order = 'YXZ';
      sceneManager.camera.rotation.y = me.alive ? controller.yaw : camTarget.yaw;
      sceneManager.camera.rotation.x = me.alive ? controller.pitch : camTarget.pitch;

      const entityDist = Math.hypot(snapshot.entity.x - camTarget.x, snapshot.entity.z - camTarget.z);
      const emfLevel =
        entityDist < 4 ? 5 : entityDist < 7 ? 4 : entityDist < 11 ? 3 : entityDist < 15 ? 2 : 1;
      sceneManager.setRealmVisuals(camTarget.realm);
      sceneManager.ambientLight.intensity = !snapshot.powerOn
        ? 0.08
        : camTarget.realm === 'veil'
          ? 0.32
          : 0.52;
      sceneManager.updateAtmosphere(now * 0.001, controller.lanternOn && me.battery > 0.5, entityDist);
      audio.setRealm(camTarget.realm === 'veil');
      audio.updateHeartbeat(entityDist);
      audio.updateEmfBeep(emfLevel);
      if (voiceClient?.enabled) {
        for (const other of snapshot.players) {
          if (other.userId !== session.user.id) {
            const d = Math.hypot(other.x - camTarget.x, other.z - camTarget.z);
            voiceClient.updateVolume(other.userId, d, other.realm === camTarget.realm);
          }
        }
      }

      syncDoorMeshes(sceneManager.house, snapshot.doors, dt);
      syncHouseVisuals(
        sceneManager.house,
        snapshot.relicsDeposited,
        now * 0.001,
        snapshot.entity.aiState === 'hunt',
      );
      updateCursedDollAnimation(sceneManager.house, now * 0.001, dt, {
        x: camTarget.x,
        z: camTarget.z,
      });
      // Close encounter blood splatter + FOV snap when stepping near the doll
      const dollDist = Math.hypot(
        camTarget.x - sceneManager.house.cursedDollRoot.position.x,
        camTarget.z - sceneManager.house.cursedDollRoot.position.z,
      );
      if (dollDist < 2.4 && now - lastDollScareAt > 6500) {
        lastDollScareAt = now;
        bloodSplatter.classList.add('active');
        audio.playStinger();
        sceneManager.camera.fov = 56;
        sceneManager.camera.updateProjectionMatrix();
        window.setTimeout(() => {
          bloodSplatter.classList.remove('active');
          sceneManager.camera.fov = 72;
          sceneManager.camera.updateProjectionMatrix();
        }, 1450);
      }
      remoteEntities.sync(snapshot, session.user.id, camTarget.realm, dt);

      vignette.className = entityDist < 8 ? 'danger' : camTarget.realm === 'veil' ? 'veil' : '';
      hudView.renderPlaying(uiRoot, snapshot, session.user.id, alertText, rttMs, chatMessages, emfLevel);
    }
  } else {
    // 22s looping intro: (0-4s) Haunted Doll Photo -> (4-8s) Hallway Ghost Photo -> (8-13s) Ghost Face Video -> (13-18.5s) 3D Doll Walks -> (18.5-22s) Face Zoom + Blood Split
    const elapsed = now * 0.001;
    updateCursedDollAnimation(sceneManager.house, elapsed, dt);

    const cycle = elapsed % 22.0;
    const isPhoto1 = cycle < 4.0;
    const isPhoto2 = cycle >= 4.0 && cycle < 8.0;
    const isVideoPhase = cycle >= 8.0 && cycle < 13.0;
    const isZoomPhase = cycle >= 18.5;

    if (isPhoto1 || isPhoto2) {
      const wantBg = isPhoto1 ? HERO_IMG_1 : HERO_IMG_2;
      if (currentHeroBg !== wantBg) {
        currentHeroBg = wantBg;
        ghostBackdrop.style.backgroundImage = wantBg;
      }
      if (!ghostBackdrop.classList.contains('visible')) ghostBackdrop.classList.add('visible');
      if (ghostVideo.classList.contains('visible')) {
        ghostVideo.classList.remove('visible');
        ghostVideo.pause();
      }
      if (bloodSplatter.classList.contains('active')) bloodSplatter.classList.remove('active');
    } else if (isVideoPhase) {
      if (ghostBackdrop.classList.contains('visible')) ghostBackdrop.classList.remove('visible');
      if (!ghostVideo.classList.contains('visible')) {
        ghostVideo.classList.add('visible');
        void ghostVideo.play().catch(() => {});
      }
      if (bloodSplatter.classList.contains('active')) bloodSplatter.classList.remove('active');
    } else {
      if (ghostBackdrop.classList.contains('visible')) ghostBackdrop.classList.remove('visible');
      if (ghostVideo.classList.contains('visible')) {
        ghostVideo.classList.remove('visible');
        ghostVideo.pause();
      }

      const doll = sceneManager.house.cursedDollRoot;
      const dx = doll.position.x;
      const dz = doll.position.z;
      const ry = doll.rotation.y;

      if (isZoomPhase) {
        const zoomX = dx + Math.sin(ry) * 1.35;
        const zoomZ = dz + Math.cos(ry) * 1.35;
        sceneManager.camera.position.x += (zoomX - sceneManager.camera.position.x) * Math.min(1, dt * 3.2);
        sceneManager.camera.position.y += (1.02 - sceneManager.camera.position.y) * Math.min(1, dt * 3.2);
        sceneManager.camera.position.z += (zoomZ - sceneManager.camera.position.z) * Math.min(1, dt * 3.2);
        camLookX += (dx - camLookX) * Math.min(1, dt * 5);
        camLookY += (0.95 - camLookY) * Math.min(1, dt * 5);
        camLookZ += (dz - camLookZ) * Math.min(1, dt * 5);
        sceneManager.camera.lookAt(camLookX, camLookY, camLookZ);

        const nextFov = sceneManager.camera.fov + (50 - sceneManager.camera.fov) * Math.min(1, dt * 3.5);
        if (Math.abs(nextFov - sceneManager.camera.fov) > 0.08) {
          sceneManager.camera.fov = nextFov;
          sceneManager.camera.updateProjectionMatrix();
        }
        if (!bloodSplatter.classList.contains('active')) bloodSplatter.classList.add('active');
      } else {
        const followX = dx - Math.sin(ry) * 2.85;
        const followZ = dz - Math.cos(ry) * 2.85;
        sceneManager.camera.position.x += (followX - sceneManager.camera.position.x) * Math.min(1, dt * 2.2);
        sceneManager.camera.position.y += (1.35 - sceneManager.camera.position.y) * Math.min(1, dt * 2.2);
        sceneManager.camera.position.z += (followZ - sceneManager.camera.position.z) * Math.min(1, dt * 2.2);
        camLookX += (dx - camLookX) * Math.min(1, dt * 3.8);
        camLookY += (0.88 - camLookY) * Math.min(1, dt * 3.8);
        camLookZ += (dz - camLookZ) * Math.min(1, dt * 3.8);
        sceneManager.camera.lookAt(camLookX, camLookY, camLookZ);

        const nextFov = sceneManager.camera.fov + (72 - sceneManager.camera.fov) * Math.min(1, dt * 2.5);
        if (Math.abs(nextFov - sceneManager.camera.fov) > 0.08) {
          sceneManager.camera.fov = nextFov;
          sceneManager.camera.updateProjectionMatrix();
        }
        if (bloodSplatter.classList.contains('active')) bloodSplatter.classList.remove('active');
      }
    }

    sceneManager.updateAtmosphere(elapsed, true, 99);
  }

  sceneManager.render();
}

// Bootstrap
(async () => {
  if (session) {
    initSocket();
    await refreshHomeData();
    const inviteCode = new URLSearchParams(window.location.search).get('room');
    if (inviteCode && socket) {
      try {
        await joinRoomAsync(socket, inviteCode.toUpperCase());
      } catch {
        uiError = `Could not auto-join room ${inviteCode.toUpperCase()}.`;
      }
    }
  }
  renderUI();
  requestAnimationFrame(animate);
})();
