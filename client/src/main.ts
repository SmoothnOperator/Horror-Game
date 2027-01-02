import {
  DEFAULT_CHARACTER_ID,
  DEFAULT_LOCKED_DOOR_IDS,
  DEFAULT_OPEN_DOOR_IDS,
  GAME_CONSTANTS,
  HOUSE_DOORS,
  clampRayToWalls,
  getCharacterDef,
  getCharacterVoiceLines,
  getRoomName,
  resolveCollision,
  type CharacterId,
  type ChatMessage,
  type Difficulty,
  type DoorState,
  type LeaderboardEntry,
  type PlayerSavedRun,
  type PlayerSettings,
  type RoomSnapshot,
} from '@tether/shared';
import './styles.css';
import { AudioEngine } from './game/AudioEngine.js';
import { BgMusic } from './game/BgMusic.js';
import {
  setFirstPersonHandsCharacter,
  triggerFirstPersonShotFX,
  updateFirstPersonHandsRig,
} from './game/CharacterModel.js';
import {
  WORLD_LORE_SPOTS,
  syncHouseVisuals,
} from './game/HouseBuilder.js';
import {
  FrameGovernor,
  QUALITY_PRESETS,
  applyCssPerfTier,
  detectDeviceInfo,
  type FpsCapMode,
  type FpsCapValue,
  type QualityMode,
  type QualityTier,
} from './game/PerformanceProfile.js';
import { PlayerController } from './game/PlayerController.js';
import { RemoteEntities } from './game/RemoteEntities.js';
import { SceneManager } from './game/SceneManager.js';
import { ProximityVoiceClient } from './net/voice.js';
import {
  clearLocalSession,
  clearSavedRun,
  connectSocket,
  createRoomAsync,
  deleteAccountOnServer,
  fetchAchievements,
  fetchCurrentUser,
  fetchLeaderboard,
  fetchLoreNotes,
  fetchMatchEvents,
  fetchOpenRooms,
  fetchPlayerProfileStats,
  fetchSavedState,
  fetchServerConfig,
  fetchServerHealth,
  forceSaveKeepalive,
  joinRoomAsync,
  loadSavedSession,
  loginAsGuest,
  loginWithEmail,
  loginWithGoogle,
  logoutOnServer,
  registerUser,
  resumeRoomAsync,
  savePlayerSettings,
  unlockLoreOnServer,
  type AchievementItem,
  type AuthSession,
  type GameSocket,
  type LoreNoteItem,
  type MatchTimelineEvent,
  type OpenRoomInfo,
  type PlayerProfileStats,
  type ServerHealth,
} from './net/socket.js';
import { ChatOverlay } from './ui/ChatOverlay.js';
import { HudView } from './ui/HudView.js';
import { LobbyView, type LobbyHandlers } from './ui/LobbyView.js';
import { PauseModal } from './ui/PauseModal.js';
import { ToastManager } from './ui/ToastManager.js';
import { TouchControls } from './ui/TouchControls.js';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;
const vignette = document.getElementById('vignette') as HTMLElement;
const bloodSplatter = document.getElementById('blood-splatter') as HTMLElement;
const HERO_GRADIENT =
  'linear-gradient(90deg, rgba(4,5,4,0.9) 0%, rgba(4,5,4,0.48) 36%, rgba(4,5,4,0.08) 72%, rgba(4,5,4,0.32) 100%), linear-gradient(180deg, rgba(4,5,4,0.4) 0%, transparent 24%, transparent 72%, rgba(4,5,4,0.72) 100%)';
const ghostBackdrop = document.getElementById('ghost-backdrop') as HTMLElement;
ghostBackdrop.style.backgroundImage = `${HERO_GRADIENT}, url('${import.meta.env.BASE_URL}haunted-bg.jpg?v=2')`;
const toasts = new ToastManager(document.getElementById('toast-layer') as HTMLElement);
const touchControls = new TouchControls(document.body);

// Auto-detect device hardware BEFORE WebGL context creation so laptops/phones get optimal settings from frame 0
const deviceInfo = detectDeviceInfo(canvas);
let qualityMode: QualityMode = 'auto';
let activeQualityTier: QualityTier = deviceInfo.recommendedTier;
let fpsCapMode: FpsCapMode = 'auto';
let activeFpsCap: FpsCapValue = deviceInfo.recommendedFpsCap;
let lastRenderFrame = 0;
applyCssPerfTier(activeQualityTier);
const frameGovernor = new FrameGovernor();

// Subtle cursor lantern glow & hallway depth parallax on menu screens (skipped on Ultra Low & Smooth tiers to avoid repaints)
let cursorRaf = 0;
let pendingMx = 50;
let pendingMy = 50;
window.addEventListener(
  'mousemove',
  (e) => {
    if (activeQualityTier === 'ultra' || activeQualityTier === 'smooth' || snapshot?.status === 'playing') return;
    pendingMx = (e.clientX / Math.max(1, window.innerWidth)) * 100;
    pendingMy = (e.clientY / Math.max(1, window.innerHeight)) * 100;
    if (cursorRaf) return;
    cursorRaf = window.requestAnimationFrame(() => {
      cursorRaf = 0;
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--mx', `${pendingMx.toFixed(1)}%`);
      rootStyle.setProperty('--my', `${pendingMy.toFixed(1)}%`);
      const px = ((pendingMx - 50) / 50) * -10;
      const py = ((pendingMy - 50) / 50) * -7;
      const rx = ((pendingMx - 50) / 50) * 2.2;
      const ry = ((pendingMy - 50) / 50) * -1.6;
      rootStyle.setProperty('--px', `${px.toFixed(1)}px`);
      rootStyle.setProperty('--py', `${py.toFixed(1)}px`);
      rootStyle.setProperty('--rx', `${rx.toFixed(2)}deg`);
      rootStyle.setProperty('--ry', `${ry.toFixed(2)}deg`);
    });
  },
  { passive: true },
);
const sceneManager = new SceneManager(canvas, QUALITY_PRESETS[activeQualityTier]);
const remoteEntities = new RemoteEntities(sceneManager.scene);
remoteEntities.setLowPowerMode(!QUALITY_PRESETS[activeQualityTier].enableHeroPointLights);
const audio = new AudioEngine();
const bgMusic = new BgMusic();
const soundToggleBtn = document.getElementById('sound-toggle') as HTMLButtonElement | null;
const soundToggleLabel = document.getElementById('sound-toggle-label') as HTMLElement | null;
const teamCredits = document.getElementById('team-credits') as HTMLElement | null;
let isSoundMuted = false;
let bgmVolumeLevel = 0.72;

function syncSoundToggleUI(muted: boolean): void {
  isSoundMuted = muted;
  if (soundToggleBtn) {
    soundToggleBtn.classList.toggle('muted', muted);
    soundToggleBtn.setAttribute('aria-pressed', String(!muted));
  }
  if (soundToggleLabel) {
    soundToggleLabel.textContent = muted ? 'Sound: Off' : 'Sound: On';
  }
}

soundToggleBtn?.addEventListener('click', () => {
  const nextMuted = audio.toggleMute();
  if (!nextMuted) {
    audio.unlock();
    bgMusic.start();
  }
  bgMusic.setMuted(nextMuted);
  syncSoundToggleUI(nextMuted);
  scheduleSettingsSave({ muted: nextMuted });
});
syncSoundToggleUI(isSoundMuted);
const lobbyView = new LobbyView();
const hudView = new HudView();

let session: AuthSession | null = loadSavedSession();
let googleClientId: string | null = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim() || null;
let socket: GameSocket | null = null;
let voiceClient: ProximityVoiceClient | null = null;
let snapshot: RoomSnapshot | null = null;
let leaderboard: LeaderboardEntry[] = [];
let openRooms: OpenRoomInfo[] = [];
let loreNotes: LoreNoteItem[] = [];
let achievements: AchievementItem[] = [];
let profileStats: PlayerProfileStats | null = null;
let savedRun: PlayerSavedRun | null = null;
let lastSavedAt: number | null = null;
let pendingSettingsPatch: Partial<PlayerSettings> = {};
let settingsSaveTimer: number | null = null;
let serverHealth: ServerHealth | null = null;
let matchTimeline: MatchTimelineEvent[] = [];
let activeTab: 'lobbies' | 'journal' | 'achievements' = 'lobbies';
let selectedCharacterId: CharacterId = (() => {
  try {
    const saved = window.localStorage.getItem('tether_character_id');
    return getCharacterDef(saved).id;
  } catch {
    return DEFAULT_CHARACTER_ID;
  }
})();

function getActiveCharacterDef() {
  const me = session ? snapshot?.players.find((p) => p.userId === session!.user.id) : null;
  return getCharacterDef(me?.characterId ?? selectedCharacterId);
}
let uiError = '';
let alertText = '';
let alertTimer: number | null = null;
let rttMs: number | null = null;
let lastPingCheck = 0;
let wasAliveLocally = true;
let lobbyChatMessages: ChatMessage[] = [];
let matchChatMessages: ChatMessage[] = [];
let spectateIndex = 0;
let lastFrame = performance.now();
let lastInputSend = 0;
let isMovingLocally = false;
let lastSampledForward = 0;
let lastSampledRight = 0;
let cameraMode: 'first' | 'third' = 'third';
let subtitleData: { speaker: string; text: string } | null = null;
let subtitleTimer: number | null = null;
let localSpeakingUntil = 0;
let prevLookYaw = 0;
let prevLookPitch = 0;
let smoothLocalX = 0;
let smoothLocalY = 0;
let prevLocalY = 0;
let wasGroundedLocal = true;
let smoothLocalZ = 0;
let localPosReady = false;
let lastLowSanityVoiceAt = 0;
let lastAnnouncedMatchId: string | null = null;
let wasReloadingLocally = false;
let lastPerfBadgeUpdate = 0;

// Local Floor 3 walkthrough state (used for instant Solo Explore AND automatically when
// connected to a legacy server that still runs the old Victorian house mapLayout).
let localExploreMode = false;
let legacyServerNoticeShown = false;
let localFloor3X = 0;
let localFloor3Z = 1.9;
let localFloor3Crouching = false;
let localFloor3Sprinting = false;
let localFloor3Doors: DoorState[] = createInitialFloor3Doors();
let floor3LoadingPct: number | null = 0;
let floor3LoadError: string | null = null;

function createInitialFloor3Doors(): DoorState[] {
  return HOUSE_DOORS.map((d) => ({
    id: d.id,
    isOpen: DEFAULT_OPEN_DOOR_IDS.has(d.id),
    locked: DEFAULT_LOCKED_DOOR_IDS.has(d.id),
  }));
}

function resetLocalFloor3State(): void {
  localFloor3X = 0;
  localFloor3Z = 1.9;
  localFloor3Crouching = false;
  localFloor3Sprinting = false;
  localFloor3Doors = createInitialFloor3Doors();
  controller.yaw = 0;
  controller.pitch = 0;
  controller.lanternOn = true;
  localPosReady = false;
  smoothLocalX = localFloor3X;
  smoothLocalZ = localFloor3Z;
  sceneManager.camera.position.set(localFloor3X, 1.62, localFloor3Z);
  sceneManager.camera.rotation.order = 'YXZ';
  sceneManager.camera.rotation.set(0, 0, 0);
}

function findNearestFloor3Door(x: number, z: number): { def: (typeof HOUSE_DOORS)[number]; state: DoorState; dist: number } | null {
  let best: { def: (typeof HOUSE_DOORS)[number]; state: DoorState; dist: number } | null = null;
  for (const def of HOUSE_DOORS) {
    const dist = Math.hypot(def.x - x, def.z - z);
    if (dist > 2.25) continue;
    const state = localFloor3Doors.find((d) => d.id === def.id);
    if (!state) continue;
    if (!best || dist < best.dist) best = { def, state, dist };
  }
  return best;
}

function getFloor3DoorPrompt(x: number, z: number): string {
  const nearest = findNearestFloor3Door(x, z);
  if (!nearest) return '';
  if (nearest.state.locked) {
    return 'Door locked — shaft / stairwell sealed';
  }
  const cleanLabel = nearest.def.id
    .replace(/^door_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return nearest.state.isOpen ? `[E] Close ${cleanLabel}` : `[E] Open ${cleanLabel}`;
}

function toggleNearestFloor3Door(x: number, z: number): boolean {
  const nearest = findNearestFloor3Door(x, z);
  if (!nearest) return false;
  if (nearest.state.locked) {
    showAlert('That door is locked (elevator / service stair shaft).', 2600);
    return true;
  }
  nearest.state.isOpen = !nearest.state.isOpen;
  audio.playFootstep(false, false);
  return true;
}

function getClosedLocalFloor3Doors(): Set<string> {
  const closed = new Set<string>();
  for (const d of localFloor3Doors) {
    if (!d.isOpen) closed.add(d.id);
  }
  return closed;
}

function stepLocalFloor3Movement(dt: number, now: number): void {
  const inp = controller.sampleInput();
  lastSampledForward = inp.forward;
  lastSampledRight = inp.right;
  localFloor3Crouching = inp.crouch;
  isMovingLocally = Math.hypot(inp.forward, inp.right) > 0.1;
  localFloor3Sprinting = inp.sprint && !inp.crouch && isMovingLocally;

  const speed = inp.crouch
    ? GAME_CONSTANTS.CROUCH_SPEED
    : localFloor3Sprinting
      ? GAME_CONSTANTS.SPRINT_SPEED
      : GAME_CONSTANTS.WALK_SPEED;

  const moveMag = Math.hypot(inp.forward, inp.right);
  if (moveMag > 0.01) {
    const nf = inp.forward / moveMag;
    const nr = inp.right / moveMag;
    const fx = -Math.sin(controller.yaw);
    const fz = -Math.cos(controller.yaw);
    const rx = Math.cos(controller.yaw);
    const rz = -Math.sin(controller.yaw);
    const nextX = localFloor3X + (fx * nf + rx * nr) * speed * dt;
    const nextZ = localFloor3Z + (fz * nf + rz * nr) * speed * dt;
    const resolved = resolveCollision(
      nextX,
      nextZ,
      GAME_CONSTANTS.PLAYER_RADIUS,
      getClosedLocalFloor3Doors(),
    );
    localFloor3X = resolved.x;
    localFloor3Z = resolved.z;

    if (now - lastInputSend >= 320 && !inp.crouch) {
      lastInputSend = now;
      audio.playFootstep(localFloor3Sprinting, false);
    }
  }
}

function enterExploreFloor3(): void {
  localExploreMode = true;
  cameraMode = 'first';
  pauseModal.setControlValues({ cameraMode: 'first' });
  resetLocalFloor3State();
  ghostBackdrop.classList.remove('visible');
  document.body.classList.add('in-game');
  if (soundToggleBtn) soundToggleBtn.style.display = 'inline-flex';
  if (teamCredits) teamCredits.style.display = 'none';
  touchControls.setVisible(true);
  sceneManager.floor3SeanceRing.visible = false;
  remoteEntities.setVisible(false);
  sceneManager.resize();
  audio.unlock();
  controller.setActive(true);
}

function exitExploreFloor3(): void {
  localExploreMode = false;
  pauseModal.setOpen(false);
  controller.setActive(false);
  remoteEntities.setVisible(true);
  document.body.classList.remove('in-game');
  renderUI();
}

sceneManager.setFloor3StatusCallbacks({
  onProgress: (pct) => {
    floor3LoadingPct = pct;
  },
  onReady: () => {
    floor3LoadingPct = 100;
    floor3LoadError = null;
    if (localExploreMode || snapshot?.status === 'playing') {
      sceneManager.syncFloorDoors(localFloor3Doors, 1);
    }
  },
  onError: (msg) => {
    floor3LoadError = msg;
  },
});

function showSubtitle(speaker: string, text: string, ms = 4000, isLocalVoice = false): void {
  subtitleData = { speaker, text };
  if (isLocalVoice) {
    localSpeakingUntil = performance.now() + Math.min(ms, 3000);
    if (session) remoteEntities.onPlayerTalking(session.user.id, 2.8);
  }
  if (subtitleTimer) window.clearTimeout(subtitleTimer);
  subtitleTimer = window.setTimeout(() => {
    subtitleData = null;
  }, ms);
}

function scheduleSettingsSave(patch: Partial<PlayerSettings>): void {
  if (!session || session.user.isGuest) return;
  pendingSettingsPatch = { ...pendingSettingsPatch, ...patch };
  if (settingsSaveTimer) window.clearTimeout(settingsSaveTimer);
  settingsSaveTimer = window.setTimeout(() => {
    const toSave = pendingSettingsPatch;
    pendingSettingsPatch = {};
    settingsSaveTimer = null;
    if (session && !session.user.isGuest) {
      void savePlayerSettings(session.token, toSave);
    }
  }, 450);
}

function updatePerfBadge(): void {
  const tierLabel = QUALITY_PRESETS[activeQualityTier].label.toUpperCase();
  const fpsStr = snapshot?.status === 'playing' ? ` · ${frameGovernor.currentFps} FPS` : '';
  const capLabel =
    fpsCapMode === 'auto'
      ? `AUTO (${activeFpsCap} CAP)`
      : `${activeFpsCap} FPS`;
  pauseModal.setPerfBadge(
    qualityMode === 'auto' ? `AUTO (${tierLabel}${fpsStr})` : `${tierLabel}${fpsStr}`,
    capLabel,
  );
}

function setQualityMode(mode: QualityMode, persist = true): void {
  qualityMode = mode;
  frameGovernor.reset();
  activeQualityTier = mode === 'auto' ? deviceInfo.recommendedTier : mode;
  if (fpsCapMode === 'auto') {
    activeFpsCap = mode === 'auto' ? deviceInfo.recommendedFpsCap : QUALITY_PRESETS[activeQualityTier].targetFps;
  }
  applyCssPerfTier(activeQualityTier);
  sceneManager.setDynamicScale(1.0);
  sceneManager.applyQuality(QUALITY_PRESETS[activeQualityTier]);
  remoteEntities.setLowPowerMode(!QUALITY_PRESETS[activeQualityTier].enableHeroPointLights);
  updatePerfBadge();
  if (persist) {
    scheduleSettingsSave({ quality: mode });
  }
}

function setFpsCapMode(mode: FpsCapMode, persist = true): void {
  fpsCapMode = mode;
  frameGovernor.reset();
  activeFpsCap = mode === 'auto' ? QUALITY_PRESETS[activeQualityTier].targetFps : mode;
  updatePerfBadge();
  if (persist) {
    scheduleSettingsSave({ fpsCap: mode });
  }
}

function applySavedSettings(settings: Partial<PlayerSettings>): void {
  if (typeof settings.sensitivity === 'number') {
    controller.sensitivity = settings.sensitivity * 0.001;
  }
  if (typeof settings.volume === 'number') {
    audio.setMasterVolume(settings.volume);
    bgMusic.setVolume(settings.volume);
  }
  if (typeof settings.brightness === 'number') {
    sceneManager.renderer.toneMappingExposure = settings.brightness;
  }
  if (typeof settings.muted === 'boolean') {
    if (settings.muted !== isSoundMuted) {
      audio.toggleMute();
    }
    bgMusic.setMuted(settings.muted);
    syncSoundToggleUI(settings.muted);
  }
  if (settings.quality) {
    setQualityMode(settings.quality, false);
  }
  if (settings.fpsCap !== undefined) {
    setFpsCapMode(settings.fpsCap, false);
  }
  if (settings.cameraMode === 'first' || settings.cameraMode === 'third') {
    cameraMode = settings.cameraMode;
  }
  pauseModal.setControlValues(settings);
}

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
    if (localExploreMode) {
      exitExploreFloor3();
      return;
    }
    if (session && !session.user.isGuest && snapshot?.status === 'playing') {
      socket?.emit('save:now');
    }
    socket?.emit('room:leave');
    snapshot = null;
    legacyServerNoticeShown = false;
    remoteEntities.setVisible(true);
    chatOverlay.close((f) => { controller.chatFocused = f; });
    controller.setActive(false);
    void refreshHomeData().then(() => renderUI());
  },
  onSensitivity: (val) => {
    controller.sensitivity = val * 0.001;
    scheduleSettingsSave({ sensitivity: val });
  },
  onVolume: (val) => {
    audio.setMasterVolume(val);
    bgMusic.setVolume(val);
    scheduleSettingsSave({ volume: val });
  },
  onBrightness: (val) => {
    sceneManager.renderer.toneMappingExposure = val;
    scheduleSettingsSave({ brightness: val });
  },
  onQuality: (mode) => {
    setQualityMode(mode, true);
  },
  onFpsCap: (mode) => {
    setFpsCapMode(mode, true);
  },
  onCameraMode: (mode) => {
    cameraMode = mode;
    scheduleSettingsSave({ cameraMode });
  },
});
updatePerfBadge();

const chatOverlay = new ChatOverlay(
  (text) => socket?.emit('chat:send', { text }),
  (focused) => { controller.chatFocused = focused; },
);

// Best-effort checkpoint save on browser refresh / tab close for signed-in players only
function handlePageLeave(): void {
  if (session && !session.user.isGuest && snapshot?.status === 'playing') {
    forceSaveKeepalive(session.token);
  }
}
window.addEventListener('pagehide', handlePageLeave);
window.addEventListener('beforeunload', handlePageLeave);

window.addEventListener('keydown', (e) => {
  if (!localExploreMode && snapshot?.status !== 'playing') return;
  if (e.key === 'Enter' && !localExploreMode && !controller.chatFocused && !pauseModal.isOpen) {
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
    if (!isMuted) {
      audio.unlock();
      bgMusic.start();
    }
    bgMusic.setMuted(isMuted);
    syncSoundToggleUI(isMuted);
    scheduleSettingsSave({ muted: isMuted });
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
    if (localExploreMode) {
      toggleNearestFloor3Door(localFloor3X, localFloor3Z);
      return;
    }
    if (snapshot?.status === 'playing' && !snapshot.doors.some((d) => d.id.startsWith('door_suite_'))) {
      toggleNearestFloor3Door(localFloor3X, localFloor3Z);
      return;
    }
    const me = snapshot?.players.find((p) => p.userId === session?.user.id);
    if (me && session) {
      remoteEntities.onPlayerActivity(session.user.id, 'interact', 0.55);
      for (const spot of WORLD_LORE_SPOTS) {
        if (Math.hypot(spot.x - me.x, spot.z - me.z) <= 2.4) {
          const existing = loreNotes.find((n) => n.id === spot.id);
          if (!existing?.unlocked) {
            void unlockLoreOnServer(session.token, spot.id).then((res) => {
              if (res.ok) {
                showAlert(
                  res.persisted
                    ? `Lore saved: "${spot.title}"`
                    : `Lore read: "${spot.title}" (Guest — not saved)`,
                  4200,
                );
                if (spot.id === 'note_parlor_02') {
                  const charDef = getActiveCharacterDef();
                  showSubtitle(charDef.name, getCharacterVoiceLines(charDef.id).grandmotherNote, 5200, true);
                }
                const mesh = sceneManager.house.loreMeshes.get(spot.id);
                if (mesh) mesh.visible = false;
                if (res.persisted) void refreshHomeData();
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
  onRingBell: () => {
    if (session) remoteEntities.onPlayerActivity(session.user.id, 'ring_bell', 0.85);
    socket?.emit('action:ring_bell');
  },
  onDropSalt: () => {
    if (session) remoteEntities.onPlayerActivity(session.user.id, 'pour_salt', 0.75);
    socket?.emit('action:drop_salt');
  },
  onShoot: () => {
    if (!snapshot || snapshot.status !== 'playing' || !session) return;
    const me = snapshot.players.find((p) => p.userId === session!.user.id);
    if (!me || !me.alive || me.role !== 'investigator') return;
    if (me.hidingSpotId) {
      showAlert('Step out of hiding before firing.', 2000);
      return;
    }
    if (me.reloadingUntilSec > snapshot.elapsedSec) return;
    if (me.ammoInClip <= 0 && me.ammoReserve <= 0) {
      audio.playDryFire();
      {
        const charDef = getActiveCharacterDef();
        showSubtitle(charDef.name, getCharacterVoiceLines(charDef.id).dryFire, 3200, true);
      }
      return;
    }
    socket?.emit('action:shoot', { yaw: controller.yaw, pitch: controller.pitch });
  },
  onReload: () => {
    if (!snapshot || snapshot.status !== 'playing' || !session) return;
    const me = snapshot.players.find((p) => p.userId === session!.user.id);
    if (!me || !me.alive || me.role !== 'investigator') return;
    socket?.emit('action:reload');
  },
  onToggleCamera: () => {
    cameraMode = cameraMode === 'first' ? 'third' : 'first';
    pauseModal.setControlValues({ cameraMode });
    scheduleSettingsSave({ cameraMode });
    showAlert(
      cameraMode === 'third'
        ? `3rd-Person View — ${getActiveCharacterDef().name} [V]`
        : '1st-Person View [V]',
      1800,
    );
  },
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

async function refreshHomeData(shouldApplySettings = false): Promise<void> {
  const tasks: Promise<unknown>[] = [
    fetchLeaderboard().then((d) => { leaderboard = d; }).catch(() => {}),
    fetchOpenRooms().then((d) => { openRooms = d; }).catch(() => {}),
    fetchServerHealth().then((d) => { serverHealth = d; }).catch(() => {}),
  ];
  if (session) {
    tasks.push(fetchLoreNotes(session.token).then((d) => { loreNotes = d; }).catch(() => {}));
    if (session.user.isGuest) {
      achievements = [];
      profileStats = null;
      savedRun = null;
      lastSavedAt = null;
    } else {
      tasks.push(fetchAchievements(session.user.id).then((d) => { achievements = d; }).catch(() => {}));
      tasks.push(
        fetchPlayerProfileStats(session.user.id).then((s) => { profileStats = s; }).catch(() => {}),
      );
      tasks.push(
        fetchSavedState(session.token)
          .then((saveState) => {
            savedRun = saveState.savedRun;
            lastSavedAt = saveState.savedRun?.savedAt ?? null;
            if (shouldApplySettings) applySavedSettings(saveState.settings || {});
          })
          .catch(() => {}),
      );
    }
  }
  await Promise.all(tasks);
}

async function completeSignIn(newSession: AuthSession): Promise<void> {
  uiError = '';
  session = newSession;
  pauseModal.setGuestMode(newSession.user.isGuest);
  initSocket();
  await refreshHomeData(true);
  if (!newSession.user.isGuest && savedRun) {
    showAlert('Saved run found — click Continue to pick up where you left off.', 4200);
  }
  renderUI();
}

const lobbyHandlers: LobbyHandlers = {
  onLogin: async (username: string) => {
    try {
      const guestSession = await loginAsGuest(username);
      await completeSignIn(guestSession);
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Login failed.';
      renderUI();
    }
  },
  onGoogleCredential: async (credential: string) => {
    try {
      const googleSession = await loginWithGoogle(credential);
      await completeSignIn(googleSession);
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Google sign-in failed.';
      renderUI();
    }
  },
  onRegister: async (username: string, email: string, password: string) => {
    try {
      const regSession = await registerUser(username, email, password);
      await completeSignIn(regSession);
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Registration failed.';
      renderUI();
    }
  },
  onLoginEmail: async (email: string, password: string) => {
    try {
      const emailSession = await loginWithEmail(email, password);
      await completeSignIn(emailSession);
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
      socket.emit('room:set_character', { characterId: selectedCharacterId });
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Could not create room.';
      renderUI();
    }
  },
  onResumeRun: async () => {
    if (!socket || !session || session.user.isGuest) return;
    try {
      uiError = '';
      await resumeRoomAsync(socket);
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Could not resume saved run.';
      renderUI();
    }
  },
  onDiscardSave: async () => {
    if (!session || session.user.isGuest) return;
    const ok = await clearSavedRun(session.token);
    if (ok) {
      savedRun = null;
      lastSavedAt = null;
      showAlert('Saved run discarded.', 2400);
      renderUI();
    }
  },
  onQuickPlay: async (difficulty: Difficulty) => {
    if (!socket) return;
    try {
      uiError = '';
      const rooms = await fetchOpenRooms();
      if (rooms.length > 0) {
        await joinRoomAsync(socket, rooms[0].roomCode);
      } else {
        await createRoomAsync(socket, difficulty);
      }
      socket.emit('room:set_character', { characterId: selectedCharacterId });
    } catch (err) {
      uiError = err instanceof Error ? err.message : 'Quick Play failed.';
      renderUI();
    }
  },
  onJoinRoom: async (code: string) => {
    if (!socket) return;
    try {
      uiError = '';
      await joinRoomAsync(socket, code);
      socket.emit('room:set_character', { characterId: selectedCharacterId });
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
  onToggleVoice: () => {
    if (!voiceClient || !session) return;
    if (voiceClient.enabled) {
      voiceClient.muteMic();
      toasts.show('Voice mic muted.');
      renderUI();
    } else {
      void voiceClient.enableMicWithResult().then((res) => {
        if (res.ok && snapshot && session && voiceClient) {
          voiceClient.setLocalUserId(session.user.id);
          voiceClient.syncPeers(snapshot.players.map((p) => p.userId));
          toasts.show('Microphone permission granted. Voice chat is ON.');
        } else {
          toasts.show(res.error ?? 'Could not access microphone.', 5500);
        }
        renderUI();
      });
    }
  },
  onToggleSpeaker: () => {
    if (!voiceClient) return;
    const next = voiceClient.toggleSpeaker();
    if (next) {
      audio.unlock();
      toasts.show('Squad speaker ON.');
    } else {
      toasts.show('Squad speaker muted.');
    }
    renderUI();
  },
  onSetBgmVolume: (val: number) => {
    bgmVolumeLevel = val;
    bgMusic.setVolume(val);
    if (val > 0 && !isSoundMuted) bgMusic.start();
  },
  onSetSpeakerVolume: (val: number) => {
    voiceClient?.setSpeakerVolume(val);
  },
  onSetMicVolume: (val: number) => {
    voiceClient?.setMicVolume(val);
  },
  onSelectCharacter: (characterId: CharacterId) => {
    const validId = getCharacterDef(characterId).id;
    selectedCharacterId = validId;
    try {
      window.localStorage.setItem('tether_character_id', validId);
    } catch {
      // ignore storage errors in private/restricted browsers
    }
    if (socket && snapshot?.status === 'lobby') {
      socket.emit('room:set_character', { characterId: validId });
    }
    renderUI();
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
  onSignOut: async () => {
    if (session) {
      if (!session.user.isGuest && snapshot?.status === 'playing') {
        socket?.emit('save:now');
      }
      await logoutOnServer(session.token);
    }
    voiceClient?.dispose();
    socket?.disconnect();
    socket = null;
    session = null;
    snapshot = null;
    savedRun = null;
    profileStats = null;
    achievements = [];
    loreNotes = [];
    lastSavedAt = null;
    uiError = '';
    clearLocalSession();
    renderUI();
  },
  onDeleteAccount: async () => {
    if (!session || session.user.isGuest) return;
    const confirmed = window.confirm(
      'Permanently delete your account, saved run, lore, badges, and stats?',
    );
    if (!confirmed) return;
    await deleteAccountOnServer(session.token);
    voiceClient?.dispose();
    socket?.disconnect();
    socket = null;
    session = null;
    snapshot = null;
    savedRun = null;
    profileStats = null;
    achievements = [];
    loreNotes = [];
    lastSavedAt = null;
    uiError = '';
    clearLocalSession();
    renderUI();
  },
  onOpenSettings: () => {
    pauseModal.setOpen(true);
  },
  onExploreFloor3: () => {
    enterExploreFloor3();
  },
};

function initSocket(): void {
  if (!session) return;
  voiceClient?.dispose();
  socket?.disconnect();
  socket = connectSocket(session.token);
  voiceClient = new ProximityVoiceClient(socket);
  voiceClient.setLocalUserId(session.user.id);

  socket.on('room:state', (next) => {
    const prevStatus = snapshot?.status;
    snapshot = next;
    if (voiceClient && session) {
      voiceClient.setLocalUserId(session.user.id);
      voiceClient.syncPeers(next.players.map((p) => p.userId));
      if (next.status !== 'playing') {
        voiceClient.resetAllVolumesFull();
      }
    }
    const meNow = session ? next.players.find((p) => p.userId === session!.user.id) : null;
    if (next.status === 'playing' && meNow) {
      if (wasAliveLocally && !meNow.alive) {
        audio.playStinger();
        bloodSplatter.classList.remove('jumpscare-flash');
        void bloodSplatter.offsetWidth; // restart CSS animation
        bloodSplatter.classList.add('jumpscare-flash');
        window.setTimeout(() => bloodSplatter.classList.remove('jumpscare-flash'), 700);
      }
      wasAliveLocally = meNow.alive;
    } else if (next.status !== 'playing') {
      wasAliveLocally = true;
    }
    if (next.status === 'playing' && prevStatus !== 'playing') {
      lobbyView.closeCharacterModal();
      matchChatMessages = [];
      localPosReady = false;
      wasReloadingLocally = false;
      const isLegacy = !next.doors.some((d) => d.id.startsWith('door_suite_'));
      if (isLegacy) {
        resetLocalFloor3State();
        cameraMode = 'first';
        pauseModal.setControlValues({ cameraMode: 'first' });
        if (!legacyServerNoticeShown) {
          legacyServerNoticeShown = true;
          showAlert('Exploring Halcyon Vale Third Floor with local walls & doors.', 4500);
        }
      }
      ghostBackdrop.classList.remove('visible');
      document.body.classList.add('in-game');
      sceneManager.resize();
      if (soundToggleBtn) soundToggleBtn.style.display = 'inline-flex';
      if (teamCredits) teamCredits.style.display = 'none';
      touchControls.setVisible(true);
      audio.unlock();
      controller.setActive(true);
      if (meNow?.role === 'investigator' && next.matchId !== lastAnnouncedMatchId) {
        lastAnnouncedMatchId = next.matchId;
        const charDef = getActiveCharacterDef();
        showSubtitle(charDef.name, getCharacterVoiceLines(charDef.id).enterHouse, 4600, true);
      }
    } else if (next.status !== 'playing') {
      document.body.classList.remove('in-game');
      controller.setActive(false);
    }
    if (next.status !== 'playing') {
      renderUI();
    }
  });

  socket.on('save:status', ({ savedAt, ok }) => {
    if (ok && session && !session.user.isGuest) {
      lastSavedAt = savedAt;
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
    remoteEntities.onPlayerTalking(msg.playerId, 2.5);
    if (session && msg.playerId === session.user.id) {
      localSpeakingUntil = performance.now() + 2500;
    }
    if (snapshot?.status === 'playing') {
      matchChatMessages = [...matchChatMessages.slice(-14), msg];
    } else {
      lobbyChatMessages = [...lobbyChatMessages.slice(-14), msg];
      if (snapshot?.status === 'lobby') renderUI();
    }
  });

  socket.on('player:shot', (shot) => {
    audio.playGunshot();
    remoteEntities.onPlayerShot(shot);
    if (session && shot.playerId === session.user.id) {
      triggerFirstPersonShotFX(sceneManager.fpHands);
    }
  });

  socket.on('player:callout', ({ playerId, username, text, realm }) => {
    remoteEntities.onPlayerTalking(playerId, 2.8);
    const me = snapshot?.players.find((p) => p.userId === session?.user.id);
    const isMe = Boolean(session && playerId === session.user.id);
    const crossRealm = Boolean(me && me.realm !== realm);
    const displayLine = crossRealm
      ? text
          .split('')
          .map((ch, idx) => (ch === ' ' ? ' ' : idx % 5 === 2 ? '·' : ch))
          .join('')
      : text;
    showSubtitle(isMe ? getActiveCharacterDef().name : username, displayLine, 3900, isMe);
  });

  socket.on('match:ended', async ({ matchId }) => {
    controller.setActive(false);
    savedRun = null;
    lastSavedAt = null;
    await refreshHomeData();
    if (session && !session.user.isGuest) {
      matchTimeline = await fetchMatchEvents(matchId).catch(() => []);
    } else {
      matchTimeline = [];
    }
    renderUI();
  });

  socket.on('connect_error', (err) => {
    if (err.message?.toLowerCase().includes('unauthorized')) {
      clearLocalSession();
      socket?.disconnect();
      socket = null;
      session = null;
      snapshot = null;
      uiError = 'Session expired — please sign in again.';
      renderUI();
      return;
    }
    uiError = 'Disconnected from server. Sign in again if session expired.';
    renderUI();
  });
}

function renderUI(): void {
  const isPlaying = snapshot?.status === 'playing';
  document.body.classList.toggle('in-game', isPlaying);
  if (soundToggleBtn) {
    soundToggleBtn.style.display = snapshot?.status === 'lobby' ? 'none' : 'inline-flex';
  }
  if (teamCredits) {
    teamCredits.style.display = !session ? 'block' : 'none';
  }
  touchControls.setVisible(isPlaying);
  if (!session) {
    vignette.className = '';
    ghostBackdrop.classList.add('visible');
    lobbyView.renderAuth(uiRoot, uiError, googleClientId, lobbyHandlers, serverHealth);
    return;
  }

  pauseModal.setGuestMode(session.user.isGuest);

  if (!snapshot) {
    vignette.className = '';
    ghostBackdrop.classList.add('visible');
    lobbyView.renderHome(
      uiRoot,
      session.user,
      profileStats,
      savedRun,
      leaderboard,
      openRooms,
      loreNotes,
      achievements,
      serverHealth,
      activeTab,
      selectedCharacterId,
      uiError,
      lobbyHandlers,
    );
    return;
  }

  if (snapshot.status === 'lobby') {
    vignette.className = '';
    ghostBackdrop.classList.add('visible');
    lobbyView.renderWaitingRoom(
      uiRoot,
      snapshot,
      session.user.id,
      lobbyChatMessages,
      uiError,
      lobbyHandlers,
      Boolean(voiceClient?.enabled),
      voiceClient?.speakerEnabled ?? true,
      {
        bgmVolume: bgmVolumeLevel,
        speakerVolume: voiceClient?.speakerVolume ?? 1,
        micVolume: voiceClient?.micVolume ?? 1,
      },
    );
    return;
  }

  ghostBackdrop.classList.remove('visible');
  lobbyView.closeCharacterModal();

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

  if (localExploreMode) {
    const sinceLastRender = now - lastRenderFrame;
    const rawDtMs = lastRenderFrame > 0 ? sinceLastRender : 16.67;
    const dt = Math.min(0.05, rawDtMs / 1000);
    lastRenderFrame = now;
    lastFrame = now;

    if (!pauseModal.isOpen) {
      stepLocalFloor3Movement(dt, now);
    }

    const bob = isMovingLocally
      ? Math.sin(now * (localFloor3Sprinting ? 0.015 : 0.01)) * (localFloor3Sprinting ? 0.055 : 0.028)
      : Math.sin(now * 0.0022) * 0.01;
    const eyeY = (localFloor3Crouching ? 1.05 : 1.62) + bob;

    const yawDelta = controller.yaw - prevLookYaw;
    const pitchDelta = controller.pitch - prevLookPitch;
    prevLookYaw = controller.yaw;
    prevLookPitch = controller.pitch;

    sceneManager.camera.rotation.order = 'YXZ';
    if (cameraMode === 'third') {
      const closedDoors = getClosedLocalFloor3Doors();
      const fx = -Math.sin(controller.yaw);
      const fz = -Math.cos(controller.yaw);
      const rx = Math.cos(controller.yaw);
      const rz = -Math.sin(controller.yaw);
      const shoulder = clampRayToWalls(localFloor3X, localFloor3Z, localFloor3X + rx * 0.42, localFloor3Z + rz * 0.42, closedDoors, 0.2);
      const cam = clampRayToWalls(shoulder.x, shoulder.z, shoulder.x - fx * 2.05, shoulder.z - fz * 2.05, closedDoors, 0.24);
      const thirdY = Math.max(0.45, Math.min(2.9, (localFloor3Crouching ? 1.2 : 1.72) - controller.pitch * 0.55 + bob * 0.4));
      sceneManager.camera.position.set(cam.x, thirdY, cam.z);
      sceneManager.camera.rotation.y = controller.yaw;
      sceneManager.camera.rotation.x = controller.pitch * 0.88 - 0.04;
      sceneManager.setLanternCameraOffset(true, Math.hypot(cam.x - shoulder.x, cam.z - shoulder.z));
    } else {
      sceneManager.camera.position.set(
        localFloor3X,
        sceneManager.camera.position.y + (eyeY - sceneManager.camera.position.y) * Math.min(1, dt * 12),
        localFloor3Z,
      );
      sceneManager.camera.rotation.y = controller.yaw;
      sceneManager.camera.rotation.x = controller.pitch;
      sceneManager.setLanternCameraOffset(false, 0);
    }

    updateFirstPersonHandsRig(
      sceneManager.fpHands,
      {
        visible: false,
        moving: isMovingLocally,
        sprinting: localFloor3Sprinting,
        crouching: localFloor3Crouching,
        aiming: false,
        reloading: false,
        lanternOn: controller.lanternOn,
        carryingRelic: false,
        realm: 'house',
        sanity: 100,
        yawDelta,
        pitchDelta,
      },
      dt,
      now * 0.001,
    );

    sceneManager.setRealmVisuals('house', true);
    sceneManager.updateAtmosphere(now * 0.001, controller.lanternOn, 99);
    sceneManager.syncFloorDoors(localFloor3Doors, dt);
    sceneManager.floor3SeanceRing.visible = false;
    remoteEntities.setVisible(false);
    vignette.className = '';

    hudView.renderExplore(
      uiRoot,
      getRoomName(localFloor3X, localFloor3Z),
      localFloor3X,
      localFloor3Z,
      controller.lanternOn,
      cameraMode,
      getFloor3DoorPrompt(localFloor3X, localFloor3Z),
      floor3LoadingPct,
      floor3LoadError,
      () => exitExploreFloor3(),
      QUALITY_PRESETS[activeQualityTier].hudThrottleMs,
    );

    sceneManager.render();
    return;
  }

  if (snapshot && session && snapshot.status === 'playing') {
    const isLegacyServer = !snapshot.doors.some((d) => d.id.startsWith('door_suite_'));
    if (isLegacyServer) {
      const sinceLastRender = now - lastRenderFrame;
      const rawDtMs = lastRenderFrame > 0 ? sinceLastRender : 16.67;
      const dt = Math.min(0.05, rawDtMs / 1000);
      lastRenderFrame = now;
      lastFrame = now;

      if (!pauseModal.isOpen) {
        stepLocalFloor3Movement(dt, now);
      }

      const bob = isMovingLocally
        ? Math.sin(now * (localFloor3Sprinting ? 0.015 : 0.01)) * (localFloor3Sprinting ? 0.055 : 0.028)
        : Math.sin(now * 0.0022) * 0.01;
      const eyeY = (localFloor3Crouching ? 1.05 : 1.62) + bob;

      sceneManager.camera.rotation.order = 'YXZ';
      if (cameraMode === 'third') {
        const closedDoors = getClosedLocalFloor3Doors();
        const fx = -Math.sin(controller.yaw);
        const fz = -Math.cos(controller.yaw);
        const rx = Math.cos(controller.yaw);
        const rz = -Math.sin(controller.yaw);
        const shoulder = clampRayToWalls(localFloor3X, localFloor3Z, localFloor3X + rx * 0.42, localFloor3Z + rz * 0.42, closedDoors, 0.2);
        const cam = clampRayToWalls(shoulder.x, shoulder.z, shoulder.x - fx * 2.05, shoulder.z - fz * 2.05, closedDoors, 0.24);
        const thirdY = Math.max(0.45, Math.min(2.9, (localFloor3Crouching ? 1.2 : 1.72) - controller.pitch * 0.55 + bob * 0.4));
        sceneManager.camera.position.set(cam.x, thirdY, cam.z);
        sceneManager.camera.rotation.y = controller.yaw;
        sceneManager.camera.rotation.x = controller.pitch * 0.88 - 0.04;
        sceneManager.setLanternCameraOffset(true, Math.hypot(cam.x - shoulder.x, cam.z - shoulder.z));
      } else {
        sceneManager.camera.position.set(
          localFloor3X,
          sceneManager.camera.position.y + (eyeY - sceneManager.camera.position.y) * Math.min(1, dt * 12),
          localFloor3Z,
        );
        sceneManager.camera.rotation.y = controller.yaw;
        sceneManager.camera.rotation.x = controller.pitch;
        sceneManager.setLanternCameraOffset(false, 0);
      }

      sceneManager.fpHands.root.visible = false;
      sceneManager.setRealmVisuals('house', true);
      sceneManager.updateAtmosphere(now * 0.001, controller.lanternOn, 99);
      sceneManager.syncFloorDoors(localFloor3Doors, dt);
      sceneManager.floor3SeanceRing.visible = false;
      remoteEntities.setVisible(false);
      vignette.className = '';

      hudView.renderExplore(
        uiRoot,
        getRoomName(localFloor3X, localFloor3Z),
        localFloor3X,
        localFloor3Z,
        controller.lanternOn,
        cameraMode,
        getFloor3DoorPrompt(localFloor3X, localFloor3Z),
        floor3LoadingPct,
        floor3LoadError,
        () => {
          socket?.emit('room:leave');
          snapshot = null;
          legacyServerNoticeShown = false;
          remoteEntities.setVisible(true);
          controller.setActive(false);
          void refreshHomeData().then(() => renderUI());
        },
        QUALITY_PRESETS[activeQualityTier].hudThrottleMs,
      );

      sceneManager.render();
      return;
    }

    sceneManager.floor3SeanceRing.visible = true;
    remoteEntities.setVisible(true);
    // Frame pacing FPS cap: skips excess vsync frames so low-end laptops stay cool, smooth & steady
    const sinceLastRender = now - lastRenderFrame;
    const minFrameMs = activeFpsCap >= 60 ? 0 : 1000 / activeFpsCap - 1.5;
    if (minFrameMs > 0 && lastRenderFrame > 0 && sinceLastRender < minFrameMs) {
      return;
    }

    const frameStart = performance.now();
    const rawDtMs = lastRenderFrame > 0 ? sinceLastRender : 16.67;
    const dt = Math.min(0.05, rawDtMs / 1000);
    lastRenderFrame = now;
    lastFrame = now;

    if (pauseModal.isOpen && now - lastPerfBadgeUpdate >= 500) {
      lastPerfBadgeUpdate = now;
      updatePerfBadge();
    }
    const me = snapshot.players.find((p) => p.userId === session!.user.id);
    if (me) {
      // Send player input at ~20 Hz
      if (now - lastInputSend >= 48) {
        lastInputSend = now;
        const inp = controller.sampleInput();
        lastSampledForward = inp.forward;
        lastSampledRight = inp.right;
        isMovingLocally = Math.hypot(inp.forward, inp.right) > 0.1;
        socket?.emit('player:input', inp);
        if (isMovingLocally && !me.crouching) {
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

      const isReloading = me.reloadingUntilSec > snapshot.elapsedSec;
      if (isReloading && !wasReloadingLocally) {
        audio.playReloadClick();
      }
      wasReloadingLocally = isReloading;

      if (
        me.alive &&
        me.role === 'investigator' &&
        me.sanity < 28 &&
        now - lastLowSanityVoiceAt > 28000
      ) {
        lastLowSanityVoiceAt = now;
        const charDef = getActiveCharacterDef();
        showSubtitle(charDef.name, getCharacterVoiceLines(charDef.id).lowSanity, 4200, true);
      }

      // Spectator camera when downed (cycles alive teammates with Arrow keys)
      const aliveTeammates = snapshot.players.filter((p) => p.alive && p.userId !== me.userId);
      const camTarget = !me.alive && aliveTeammates.length > 0
        ? aliveTeammates[spectateIndex % aliveTeammates.length]
        : me;

      const wasFirstFrame = !localPosReady;
      if (!localPosReady) {
        smoothLocalX = camTarget.x;
        smoothLocalY = camTarget.y;
        prevLocalY = camTarget.y;
        smoothLocalZ = camTarget.z;
        localPosReady = true;
      } else {
        prevLocalY = smoothLocalY;
        smoothLocalX += (camTarget.x - smoothLocalX) * Math.min(1, dt * 15);
        smoothLocalY += (camTarget.y - smoothLocalY) * Math.min(1, dt * 18);
        smoothLocalZ += (camTarget.z - smoothLocalZ) * Math.min(1, dt * 15);
      }
      const localVy = dt > 0.0001 ? (smoothLocalY - prevLocalY) / dt : 0;
      const isGroundedNow = camTarget.y <= 0.02 && smoothLocalY <= 0.03;
      if (me.alive && camTarget.userId === me.userId) {
        if (wasGroundedLocal && camTarget.y > 0.06) {
          audio.playJump();
        } else if (!wasGroundedLocal && isGroundedNow) {
          audio.playLand();
        }
        wasGroundedLocal = isGroundedNow;
      }

      const activeYaw = me.alive ? controller.yaw : camTarget.yaw;
      const activePitch = me.alive ? controller.pitch : camTarget.pitch;
      const yawDelta = activeYaw - prevLookYaw;
      const pitchDelta = activePitch - prevLookPitch;
      prevLookYaw = activeYaw;
      prevLookPitch = activePitch;

      const isAimingNow =
        Boolean(controller.aiming) &&
        me.alive &&
        me.role === 'investigator' &&
        !me.sprinting &&
        !me.hidingSpotId &&
        !isReloading;

      const useThirdPerson =
        cameraMode === 'third' &&
        me.alive &&
        me.role === 'investigator' &&
        !me.hidingSpotId &&
        camTarget.userId === me.userId;

      const isAirborne = smoothLocalY > 0.04 || camTarget.y > 0.04;
      const bob = me.alive && isMovingLocally && !isAirborne
        ? Math.sin(now * (me.sprinting ? 0.015 : 0.01)) * (me.sprinting ? 0.065 : 0.032)
        : !isAirborne
          ? Math.sin(now * 0.0022) * 0.012
          : 0;
      const eyeY = (camTarget.crouching ? 1.05 : 1.62) + smoothLocalY + bob;

      sceneManager.camera.rotation.order = 'YXZ';
      if (useThirdPerson) {
        const closedDoors = new Set<string>();
        for (const d of snapshot.doors) {
          if (!d.isOpen) closedDoors.add(d.id);
        }
        const fx = -Math.sin(activeYaw);
        const fz = -Math.cos(activeYaw);
        const rx = Math.cos(activeYaw);
        const rz = -Math.sin(activeYaw);

        const shoulderRight = isAimingNow ? 0.50 : 0.45;
        const shoulderTargetX = smoothLocalX + rx * shoulderRight;
        const shoulderTargetZ = smoothLocalZ + rz * shoulderRight;
        const clampedShoulder = clampRayToWalls(
          smoothLocalX,
          smoothLocalZ,
          shoulderTargetX,
          shoulderTargetZ,
          closedDoors,
          0.20,
        );

        const desiredBack = isAimingNow ? 1.36 : 2.18;
        const desiredCamX = clampedShoulder.x - fx * desiredBack;
        const desiredCamZ = clampedShoulder.z - fz * desiredBack;
        const clampedCam = clampRayToWalls(
          clampedShoulder.x,
          clampedShoulder.z,
          desiredCamX,
          desiredCamZ,
          closedDoors,
          0.24,
        );

        const thirdPersonY =
          (camTarget.crouching ? 1.20 : 1.76) + smoothLocalY - activePitch * 0.60 + bob * 0.45;
        const clampedCamY = Math.max(0.45, Math.min(2.95, thirdPersonY));

        if (wasFirstFrame) {
          sceneManager.camera.position.set(clampedCam.x, clampedCamY, clampedCam.z);
        } else {
          sceneManager.camera.position.x +=
            (clampedCam.x - sceneManager.camera.position.x) * Math.min(1, dt * 18);
          sceneManager.camera.position.y +=
            (clampedCamY - sceneManager.camera.position.y) * Math.min(1, dt * 14);
          sceneManager.camera.position.z +=
            (clampedCam.z - sceneManager.camera.position.z) * Math.min(1, dt * 18);
        }
        sceneManager.camera.rotation.y = activeYaw;
        sceneManager.camera.rotation.x = activePitch * 0.88 - 0.05;

        const actualBackDist = Math.hypot(
          clampedCam.x - clampedShoulder.x,
          clampedCam.z - clampedShoulder.z,
        );
        sceneManager.setLanternCameraOffset(true, actualBackDist);
      } else {
        sceneManager.camera.position.set(
          smoothLocalX,
          sceneManager.camera.position.y + (eyeY - sceneManager.camera.position.y) * Math.min(1, dt * 12),
          smoothLocalZ,
        );
        sceneManager.camera.rotation.y = activeYaw;
        sceneManager.camera.rotation.x = activePitch;
        sceneManager.setLanternCameraOffset(false, 0);
      }

      const entityDist = Math.hypot(snapshot.entity.x - camTarget.x, snapshot.entity.z - camTarget.z);
      const emfLevel =
        entityDist < 4 ? 5 : entityDist < 7 ? 4 : entityDist < 11 ? 3 : entityDist < 15 ? 2 : 1;

      // Smooth dynamic FOV for Aim-Down-Sights (58°) and Hunt Panic-Sprint (77°)
      const targetFov = isAimingNow
        ? 58
        : me.sprinting && snapshot.entity.aiState === 'hunt' && entityDist < 10.5
          ? 77
          : 72;
      if (Math.abs(sceneManager.camera.fov - targetFov) > 0.08) {
        sceneManager.camera.fov += (targetFov - sceneManager.camera.fov) * Math.min(1, dt * 12);
        sceneManager.camera.updateProjectionMatrix();
      }

      const showFpHands =
        !useThirdPerson &&
        me.alive &&
        me.role === 'investigator' &&
        !me.hidingSpotId &&
        camTarget.userId === me.userId;
      setFirstPersonHandsCharacter(sceneManager.fpHands, me.characterId);
      updateFirstPersonHandsRig(
        sceneManager.fpHands,
        {
          visible: showFpHands,
          moving: isMovingLocally,
          sprinting: me.sprinting && isMovingLocally,
          crouching: me.crouching,
          aiming: isAimingNow,
          reloading: isReloading,
          lanternOn: controller.lanternOn && me.battery > 0.5,
          carryingRelic: Boolean(me.carryingRelicId),
          realm: me.realm,
          sanity: me.sanity,
          yawDelta,
          pitchDelta,
        },
        dt,
        now * 0.001,
      );

      sceneManager.setRealmVisuals(camTarget.realm, snapshot.powerOn);
      sceneManager.updateAtmosphere(now * 0.001, controller.lanternOn && me.battery > 0.5, entityDist);
      audio.setRealm(camTarget.realm === 'veil');
      audio.updateHeartbeat(entityDist);
      audio.updateEmfBeep(emfLevel);
      if (me.alive && me.role === 'investigator') {
        audio.updateBreathing(me.stamina, me.sanity, me.sprinting);
      }
      if (voiceClient?.enabled) {
        for (const other of snapshot.players) {
          if (other.userId !== session.user.id) {
            const d = Math.hypot(other.x - camTarget.x, other.z - camTarget.z);
            voiceClient.updateVolume(other.userId, d, other.realm === camTarget.realm);
          }
        }
      }

      sceneManager.syncFloorDoors(snapshot.doors, dt);
      syncHouseVisuals(
        sceneManager.house,
        snapshot.relicsDeposited,
        now * 0.001,
        snapshot.entity.aiState === 'hunt',
      );
      const isLocalSpeaking = now < localSpeakingUntil || Boolean(voiceClient?.enabled);
      remoteEntities.sync(snapshot, session.user.id, camTarget.realm, dt, {
        showLocalThirdPerson: useThirdPerson,
        localX: smoothLocalX,
        localY: smoothLocalY,
        localZ: smoothLocalZ,
        localYaw: activeYaw,
        localPitch: activePitch,
        localForward: isMovingLocally ? lastSampledForward : 0,
        localRight: isMovingLocally ? lastSampledRight : 0,
        localAiming: isAimingNow,
        localJumping: isAirborne,
        localVerticalVel: localVy,
        localSpeaking: now < localSpeakingUntil,
        elapsedSec: now * 0.001,
      });

      vignette.className = entityDist < 8 ? 'danger' : camTarget.realm === 'veil' ? 'veil' : '';
      hudView.renderPlaying(
        uiRoot,
        snapshot,
        session.user.id,
        alertText,
        rttMs,
        matchChatMessages,
        emfLevel,
        session.user.isGuest,
        lastSavedAt,
        cameraMode,
        isAimingNow,
        subtitleData,
        isLocalSpeaking && now < localSpeakingUntil,
        QUALITY_PRESETS[activeQualityTier].hudThrottleMs,
      );
    }

    // Render frame and measure actual CPU/WebGL work cost for the auto FPS/quality governor
    sceneManager.render();
    const renderMs = performance.now() - frameStart;
    if (!pauseModal.isOpen) {
      frameGovernor.recordFrame(
        rawDtMs,
        renderMs,
        {
          autoQuality: qualityMode === 'auto',
          autoFpsCap: fpsCapMode === 'auto',
          currentTier: activeQualityTier,
          maxAutoTier: deviceInfo.maxAutoTier,
          currentFpsCap: activeFpsCap,
        },
        {
          onTierChange: (next, reason) => {
            activeQualityTier = next;
            applyCssPerfTier(next);
            sceneManager.applyQuality(QUALITY_PRESETS[next]);
            remoteEntities.setLowPowerMode(!QUALITY_PRESETS[next].enableHeroPointLights);
            updatePerfBadge();
            if (reason === 'down') {
              showAlert(`Auto-tuned graphics to ${QUALITY_PRESETS[next].label} for smoother play`, 2800);
            }
          },
          onFpsCapChange: (nextCap, reason) => {
            activeFpsCap = nextCap;
            updatePerfBadge();
            if (reason === 'down') {
              showAlert(`Auto-reduced FPS limit to ${nextCap} FPS for smoother play`, 2800);
            }
          },
          onScaleChange: (scaleMult) => {
            sceneManager.setDynamicScale(scaleMult);
            updatePerfBadge();
          },
        },
      );
    }
  } else {
    lastRenderFrame = 0;
    lastFrame = now;
    // Keep menus silky smooth: don't run hidden 3D atmosphere updates behind the backdrop
    if (!ghostBackdrop.classList.contains('visible')) ghostBackdrop.classList.add('visible');
    if (bloodSplatter.classList.contains('active')) bloodSplatter.classList.remove('active');
  }
}

// Bootstrap
(async () => {
  const [cfg, health] = await Promise.all([
    fetchServerConfig(),
    fetchServerHealth().catch(() => null),
  ]);
  if (health) serverHealth = health;
  if (!googleClientId && cfg.googleClientId) {
    googleClientId = cfg.googleClientId;
  }

  if (session && !session.user.isGuest) {
    const verifiedUser = await fetchCurrentUser(session.token);
    if (!verifiedUser || verifiedUser.isGuest) {
      clearLocalSession();
      session = null;
    } else {
      session = { token: session.token, user: verifiedUser };
      pauseModal.setGuestMode(false);
      initSocket();
      await refreshHomeData(true);
      const inviteCode = new URLSearchParams(window.location.search).get('room');
      if (inviteCode && socket) {
        try {
          await joinRoomAsync(socket, inviteCode.toUpperCase());
        } catch {
          uiError = `Could not auto-join room ${inviteCode.toUpperCase()}.`;
        }
      }
    }
  }
  renderUI();
  // Auto-refresh open lobbies & live server pulse every 5s while on Auth or Home Hub
  window.setInterval(() => {
    if (localExploreMode) {
      return;
    }
    if (!session) {
      if (!serverHealth?.ok) {
        void fetchServerHealth().then((h) => {
          if (h && !session && !localExploreMode) {
            serverHealth = h;
            renderUI();
          }
        });
      }
      return;
    }
    if (!snapshot) {
      void refreshHomeData().then(() => {
        if (session && !snapshot && !localExploreMode) renderUI();
      });
    }
  }, 5000);
  requestAnimationFrame(animate);
})();
