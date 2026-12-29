import type { ChatMessage, Difficulty, LeaderboardEntry, RoomSnapshot } from '@tether/shared';
import './styles.css';
import { AudioEngine } from './game/AudioEngine.js';
import { WORLD_LORE_SPOTS, syncDoorMeshes, syncHouseVisuals } from './game/HouseBuilder.js';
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
import { HudView } from './ui/HudView.js';
import { LobbyView, type LobbyHandlers } from './ui/LobbyView.js';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;
const vignette = document.getElementById('vignette') as HTMLElement;

const sceneManager = new SceneManager(canvas);
const remoteEntities = new RemoteEntities(sceneManager.scene);
const audio = new AudioEngine();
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
let isPaused = false;
let spectateIndex = 0;
let lastFrame = performance.now();
let lastInputSend = 0;
let isMovingLocally = false;

// Persistent Pause overlay (with live Sensitivity, Volume & Brightness sliders)
const pauseOverlay = document.createElement('div');
pauseOverlay.style.cssText = 'position:fixed; inset:0; z-index:30; display:none;';
pauseOverlay.innerHTML = `
  <div class="screen" style="background:rgba(4,4,8,0.74);">
    <div class="card" style="max-width:380px; text-align:center;">
      <div class="title" style="font-size:1.7rem;">Paused</div>
      <div class="subtitle">The house waits for no one.</div>
      <div style="text-align:left; font-size:0.8rem; color:#c8c2cc; margin-bottom:14px; display:flex; flex-direction:column; gap:8px;">
        <label>Mouse Sensitivity <input id="opt-sens" type="range" min="1" max="5" step="0.2" value="2.4" style="width:100%;" /></label>
        <label>Master Volume <input id="opt-vol" type="range" min="0" max="1" step="0.05" value="0.85" style="width:100%;" /></label>
        <label>Brightness <input id="opt-bright" type="range" min="0.7" max="1.8" step="0.05" value="1.08" style="width:100%;" /></label>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px;">
        <button id="pause-resume" class="primary">Resume</button>
        <button id="pause-voice">Enable Proximity Voice</button>
        <button id="pause-copy">Copy Invite Link</button>
        <button id="pause-leave">Leave Match</button>
      </div>
    </div>
  </div>
`;
document.body.appendChild(pauseOverlay);

(pauseOverlay.querySelector('#opt-sens') as HTMLInputElement).addEventListener('input', (e) => {
  controller.sensitivity = Number((e.target as HTMLInputElement).value) * 0.001;
});
(pauseOverlay.querySelector('#opt-vol') as HTMLInputElement).addEventListener('input', (e) => {
  audio.setMasterVolume(Number((e.target as HTMLInputElement).value));
});
(pauseOverlay.querySelector('#opt-bright') as HTMLInputElement).addEventListener('input', (e) => {
  sceneManager.renderer.toneMappingExposure = Number((e.target as HTMLInputElement).value);
});

function setPaused(paused: boolean): void {
  isPaused = paused;
  pauseOverlay.style.display = paused ? 'block' : 'none';
  if (paused) document.exitPointerLock?.();
}

pauseOverlay.querySelector('#pause-resume')?.addEventListener('click', () => setPaused(false));
pauseOverlay.querySelector('#pause-voice')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget as HTMLButtonElement;
  if (!voiceClient) return;
  const ok = await voiceClient.enableMic();
  btn.textContent = ok ? 'Voice Enabled' : 'Mic Blocked';
  if (ok && snapshot && session) {
    for (const p of snapshot.players) {
      if (p.userId !== session.user.id) void voiceClient.callPeer(p.userId);
    }
  }
});
pauseOverlay.querySelector('#pause-copy')?.addEventListener('click', async (e) => {
  if (!snapshot) return;
  const url = `${window.location.origin}/?room=${snapshot.roomCode}`;
  await navigator.clipboard.writeText(url).catch(() => {});
  (e.currentTarget as HTMLButtonElement).textContent = 'Invite Copied!';
});
pauseOverlay.querySelector('#pause-leave')?.addEventListener('click', () => {
  setPaused(false);
  socket?.emit('room:leave');
  snapshot = null;
  closeChat();
  controller.setActive(false);
  void refreshHomeData().then(() => renderUI());
});

// Persistent in-game chat input (lives outside uiRoot so HUD refreshes never steal focus)
const chatBar = document.createElement('div');
chatBar.style.cssText =
  'position:fixed; bottom:74px; left:20px; width:260px; display:none; z-index:20; pointer-events:auto;';
chatBar.innerHTML = `<input id="ingame-chat-input" placeholder="Press Enter to send..." maxlength="160" style="width:100%; padding:6px 10px; font-size:0.8rem;" />`;
document.body.appendChild(chatBar);
const chatInput = chatBar.querySelector('#ingame-chat-input') as HTMLInputElement;

function closeChat(): void {
  chatBar.style.display = 'none';
  chatInput.value = '';
  chatInput.blur();
  controller.chatFocused = false;
}

window.addEventListener('keydown', (e) => {
  if (snapshot?.status !== 'playing') return;
  if (e.key === 'Enter' && !controller.chatFocused && !isPaused) {
    e.preventDefault();
    controller.chatFocused = true;
    chatBar.style.display = 'block';
    document.exitPointerLock?.();
    chatInput.focus();
  } else if (e.key === 'Escape') {
    if (controller.chatFocused) {
      closeChat();
    } else {
      setPaused(!isPaused);
    }
  } else if ((e.key === 'm' || e.key === 'M') && !controller.chatFocused) {
    const isMuted = audio.toggleMute();
    showAlert(isMuted ? 'Audio muted (M)' : 'Audio unmuted (M)', 1800);
  } else if (e.key === 'ArrowRight') {
    spectateIndex++;
  } else if (e.key === 'ArrowLeft') {
    spectateIndex = Math.max(0, spectateIndex - 1);
  }
});

chatInput.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') {
    const text = chatInput.value.trim();
    if (text) socket?.emit('chat:send', { text });
    closeChat();
  } else if (e.key === 'Escape') {
    closeChat();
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
    closeChat();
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

  socket.on('connect_error', () => {
    uiError = 'Disconnected from server. Sign in again if session expired.';
    renderUI();
  });
}

function renderUI(): void {
  if (!session) {
    vignette.className = '';
    lobbyView.renderAuth(uiRoot, uiError, lobbyHandlers);
    return;
  }

  if (!snapshot) {
    vignette.className = '';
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
    lobbyView.renderWaitingRoom(uiRoot, snapshot, session.user.id, chatMessages, uiError, lobbyHandlers);
    return;
  }

  if (snapshot.status === 'ended') {
    vignette.className = '';
    hudView.renderEnded(uiRoot, snapshot, matchTimeline, () => {
      socket?.emit('room:leave');
      snapshot = null;
      matchTimeline = [];
      renderUI();
    });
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
      remoteEntities.sync(snapshot, session.user.id, camTarget.realm, dt);

      vignette.className = entityDist < 8 ? 'danger' : camTarget.realm === 'veil' ? 'veil' : '';
      hudView.renderPlaying(uiRoot, snapshot, session.user.id, alertText, rttMs, chatMessages, emfLevel);
    }
  } else {
    // Gentle atmospheric camera orbit on Lobby screen
    const t = now * 0.00018;
    sceneManager.camera.position.set(Math.sin(t) * 4.5, 2.2, 8.5 + Math.cos(t) * 2.0);
    sceneManager.camera.lookAt(0, 1.3, -4);
    sceneManager.updateAtmosphere(now * 0.001, true, 99);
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
