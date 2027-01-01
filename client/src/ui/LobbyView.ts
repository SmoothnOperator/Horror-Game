import {
  CHARACTER_LIST,
  DEFAULT_CHARACTER_ID,
  GAME_CONSTANTS,
  getCharacterDef,
  type AuthUserSummary,
  type CharacterId,
  type ChatMessage,
  type Difficulty,
  type LeaderboardEntry,
  type MatchMutators,
  type PlayerSavedRun,
  type RoomSnapshot,
} from '@tether/shared';
import type {
  AchievementItem,
  LoreNoteItem,
  OpenRoomInfo,
  PlayerProfileStats,
  ServerHealth,
} from '../net/socket.js';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, string | number>,
          ) => void;
        };
      };
    };
  }
}

const ACHIEVEMENT_CATALOG: Array<{ id: string; title: string; desc: string }> = [
  { id: 'first_escape', title: 'First Escape', desc: 'Anchor all 3 relics and survive.' },
  { id: 'speedrunner', title: 'Speedrunner', desc: 'Escape the house in under 90 seconds.' },
  { id: 'keeper_of_the_bell', title: 'Keeper of the Bell', desc: 'Rescue a teammate with the Recall Bell.' },
  { id: 'relic_hunter', title: 'Relic Hunter', desc: 'Collect 2 or more relics in one match.' },
  { id: 'iron_nerves', title: 'Iron Nerves', desc: 'Escape with 60% or more sanity remaining.' },
];

export interface LobbyHandlers {
  onLogin: (username: string) => void;
  onGoogleCredential: (credential: string) => void;
  onRegister: (username: string, email: string, password: string) => void;
  onLoginEmail: (email: string, password: string) => void;
  onCreateRoom: (difficulty: Difficulty) => void;
  onResumeRun: () => void;
  onDiscardSave: () => void;
  onQuickPlay: (difficulty: Difficulty) => void;
  onJoinRoom: (code: string) => void;
  onToggleReady: (ready: boolean) => void;
  onToggleRole: (role: 'investigator' | 'watcher') => void;
  onSelectCharacter: (characterId: CharacterId) => void;
  onKickPlayer: (targetUserId: string) => void;
  onSetMutators: (mutators: Partial<MatchMutators>) => void;
  onSendLobbyChat: (text: string) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onRefreshLeaderboard: () => void;
  onSetTab: (tab: 'lobbies' | 'journal' | 'achievements') => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
  onOpenSettings: () => void;
  onExploreFloor3?: () => void;
  onToggleVoice?: () => void;
  onToggleSpeaker?: () => void;
  onSetBgmVolume?: (v: number) => void;
  onSetSpeakerVolume?: (v: number) => void;
  onSetMicVolume?: (v: number) => void;
}

export interface MeetupAudioState {
  bgmVolume: number;     // 0..1
  speakerVolume: number; // 0..1
  micVolume: number;     // 0..1.5
}

export class LobbyView {
  private authMode: 'guest' | 'login' | 'register' = 'login';
  private meetupRightOpen = true;
  private meetupMutatorsOpen = false;
  private meetupSettingsOpen = false;
  private charModalEl: HTMLElement | null = null;
  private charModalKeyHandler: ((e: KeyboardEvent) => void) | null = null;

  public closeCharacterModal(): void {
    if (this.charModalKeyHandler) {
      window.removeEventListener('keydown', this.charModalKeyHandler);
      this.charModalKeyHandler = null;
    }
    if (this.charModalEl) {
      this.charModalEl.remove();
      this.charModalEl = null;
    }
  }

  private openCharacterModal(
    charId: CharacterId,
    currentSelectedId: CharacterId,
    onConfirm: (id: CharacterId) => void,
  ): void {
    this.closeCharacterModal();
    const charDef = getCharacterDef(charId);
    const isCurrent = charDef.id === currentSelectedId;

    const backdrop = document.createElement('div');
    backdrop.className = 'char-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'char-modal-title');
    backdrop.innerHTML = `
      <div class="char-modal-card" style="--char-accent:${charDef.accentHex};">
        <span class="corner-bracket tl" aria-hidden="true"></span>
        <span class="corner-bracket tr" aria-hidden="true"></span>
        <span class="corner-bracket bl" aria-hidden="true"></span>
        <span class="corner-bracket br" aria-hidden="true"></span>
        <button type="button" class="char-modal-close" data-char-modal-close aria-label="Close character details">×</button>
        <div class="char-modal-body">
          <div class="char-modal-portrait-wrap">
            <img
              src="${import.meta.env.BASE_URL}${charDef.portraitUrl}"
              alt="${escapeHtml(charDef.name)}"
              class="char-modal-portrait"
            />
            ${isCurrent ? '<span class="char-modal-current-badge">CURRENT</span>' : ''}
          </div>
          <div class="char-modal-info">
            <div class="char-modal-kicker">${escapeHtml(charDef.title)}</div>
            <h2 id="char-modal-title" class="char-modal-name">
              ${escapeHtml(charDef.name)}
              <span class="char-age-pill">${charDef.age} YRS</span>
            </h2>
            <p class="char-modal-bio">${escapeHtml(charDef.bio)}</p>
            <div class="char-modal-meta-grid">
              <div class="char-modal-meta-box">
                <div class="char-modal-meta-label">Perk · ${escapeHtml(charDef.perkName)}</div>
                <div class="char-modal-meta-value">${escapeHtml(charDef.perkDescription)}</div>
              </div>
              <div class="char-modal-meta-box">
                <div class="char-modal-meta-label">Loadout</div>
                <div class="char-modal-meta-value">${escapeHtml(charDef.weaponName)} &amp; Storm Lantern</div>
              </div>
            </div>
            ${
              charDef.outfitSummary
                ? `<div class="char-modal-outfit"><span>Attire:</span> ${escapeHtml(charDef.outfitSummary)}</div>`
                : ''
            }
            ${
              charDef.videoUrl
                ? `<details class="char-modal-video-wrap">
                     <summary>▶ Watch Horror Scene</summary>
                     <video src="${import.meta.env.BASE_URL}${charDef.videoUrl}" controls loop muted playsinline preload="metadata"></video>
                   </details>`
                : ''
            }
          </div>
        </div>
        <div class="char-modal-actions">
          <button type="button" class="char-modal-cancel" data-char-modal-close>Cancel</button>
          <button type="button" class="primary char-modal-choose" data-char-modal-confirm>
            ${isCurrent ? `Keep ${escapeHtml(charDef.name)}` : `Choose ${escapeHtml(charDef.name)}`}
          </button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.closeCharacterModal();
    });
    backdrop.querySelectorAll('[data-char-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeCharacterModal());
    });
    backdrop.querySelector('[data-char-modal-confirm]')?.addEventListener('click', () => {
      this.closeCharacterModal();
      onConfirm(charDef.id);
    });

    this.charModalKeyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeCharacterModal();
      }
    };
    window.addEventListener('keydown', this.charModalKeyHandler);

    document.body.appendChild(backdrop);
    this.charModalEl = backdrop;
    (backdrop.querySelector('[data-char-modal-confirm]') as HTMLButtonElement | null)?.focus();
  }

  public renderAuth(
    root: HTMLElement,
    error: string,
    googleClientId: string | null,
    handlers: LobbyHandlers,
    serverHealth: ServerHealth | null = null,
  ): void {
    this.closeCharacterModal();
    const mode = this.authMode;
    const googleIconSvg = `
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style="flex-shrink:0;">
        <path fill="#EA4335" d="M12 5.04c1.66 0 3.16.57 4.34 1.69l3.25-3.25C17.62 1.66 15.05.5 12 .5 7.46.5 3.55 3.1 1.64 6.89l3.79 2.94C6.33 7.12 8.93 5.04 12 5.04z"/>
        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.28 1.48-1.12 2.74-2.38 3.58l3.66 2.84c2.14-1.97 3.74-4.87 3.74-8.66z"/>
        <path fill="#FBBC05" d="M5.43 14.17c-.23-.69-.36-1.43-.36-2.17s.13-1.48.36-2.17L1.64 6.89C.6 8.96 0 11.4 0 12c0 1.94.46 3.77 1.64 5.11l3.79-2.94z"/>
        <path fill="#34A853" d="M12 23.5c3.1 0 5.71-1.02 7.61-2.77l-3.66-2.84c-1.02.68-2.33 1.09-3.95 1.09-3.07 0-5.67-2.08-6.57-4.88L1.64 17.04C3.55 20.9 7.46 23.5 12 23.5z"/>
      </svg>`;

    const googleBlockHtml = `
      <div class="auth-or-divider"><span>or</span></div>
      <div id="google-btn-slot" class="google-btn-slot">
        ${
          googleClientId
            ? '<span style="font-size:0.72rem; color:var(--muted);">Loading Google Sign-In...</span>'
            : `<button id="google-fallback-btn" type="button" class="google-auth-btn" title="Set GOOGLE_CLIENT_ID in server environment to enable Google OAuth.">
                 ${googleIconSvg}
                 <span>${mode === 'register' ? 'Sign up with Google' : 'Continue with Google'}</span>
               </button>`
        }
      </div>`;

    const formHtml =
      mode === 'guest'
        ? `
          <div style="border-left:2px solid var(--warn); background:rgba(176,152,98,0.08); padding:8px 10px; font-size:0.7rem; color:#d7c69e; margin-bottom:12px; line-height:1.45;">
            GUEST MODE: Progress, lore, achievements, settings, and active runs are <strong>NOT stored</strong> anywhere and vanish when you leave or refresh.
          </div>
          <div class="row">
            <input id="username-input" placeholder="Guest name..." maxlength="18" />
          </div>
          <div class="row"><button id="login-btn" class="primary" style="flex:1; padding:12px;">Enter As Guest</button></div>`
        : mode === 'login'
          ? `
          <div style="font-size:0.7rem; color:var(--ok); margin-bottom:10px;">Auto-save enabled for signed-in accounts.</div>
          <div class="row"><input id="email-input" type="email" placeholder="Email or Gmail" /></div>
          <div class="row"><input id="pw-input" type="password" placeholder="Password" /></div>
          <div class="row"><button id="login-email-btn" class="primary" style="flex:1; padding:12px;">Sign In &amp; Continue</button></div>
          ${googleBlockHtml}`
          : `
          <div style="font-size:0.7rem; color:var(--ok); margin-bottom:10px;">Create an account to auto-save progress &amp; resume anytime.</div>
          <div class="row"><input id="reg-user-input" placeholder="Investigator name" maxlength="18" /></div>
          <div class="row"><input id="reg-email-input" type="email" placeholder="Email or Gmail" /></div>
          <div class="row"><input id="reg-pw-input" type="password" placeholder="Password (6+ chars)" /></div>
          <div class="row"><button id="reg-btn" class="primary" style="flex:1; padding:12px;">Create Account</button></div>
          ${googleBlockHtml}`;

    root.innerHTML = `
      <div class="auth-screen">
        <div class="auth-panel">
          <span class="corner-bracket tl" aria-hidden="true"></span>
          <span class="corner-bracket tr" aria-hidden="true"></span>
          <span class="corner-bracket bl" aria-hidden="true"></span>
          <span class="corner-bracket br" aria-hidden="true"></span>
          <span class="blood-drip d1" aria-hidden="true"></span>
          <span class="blood-drip d2" aria-hidden="true"></span>
          <span class="blood-drip d3" aria-hidden="true"></span>
          <div class="hero-title" data-text="THE CURSED HOTEL">THE CURSED HOTEL</div>
          <div class="hero-sub">Astral Projection Horror</div>

          <div class="row" style="margin-bottom:14px; flex-wrap:wrap;">
            <button id="tab-login" class="${mode === 'login' ? 'primary' : ''}" style="flex:1; padding:8px 6px; font-size:0.7rem;">Sign In</button>
            <button id="tab-reg" class="${mode === 'register' ? 'primary' : ''}" style="flex:1; padding:8px 6px; font-size:0.7rem;">Register</button>
            <button id="tab-guest" class="${mode === 'guest' ? 'primary' : ''}" style="flex:1; padding:8px 6px; font-size:0.7rem;">Guest</button>
          </div>

          ${formHtml}
          <div class="row" style="margin-top:8px; margin-bottom:2px;">
            <button id="explore-floor3-btn" type="button" style="flex:1; padding:10px; border-color:rgba(212,164,78,0.65); color:#f0e2c0; background:rgba(38,28,16,0.42);">
              Explore Floor 3 (Solo Walkthrough)
            </button>
          </div>
          <div class="error-msg">${escapeHtml(error)}</div>

          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px; font-size:0.7rem; color:var(--muted); font-family:var(--font-mono); gap:8px;">
            <span style="display:inline-flex; align-items:center; gap:7px;" title="${serverHealth?.ok ? 'Multiplayer server is awake and ready' : 'Render free-tier server may take ~30s to wake on first visit'}">
              <span class="status-ember ${serverHealth?.ok ? 'online' : ''}"></span>
              ${serverHealth?.ok ? 'SERVER ONLINE' : 'WAKING SERVER...'}
            </span>
            <span>v0.1.0</span>
          </div>
        </div>
      </div>
    `;

    root.querySelector('#tab-login')?.addEventListener('click', () => {
      this.authMode = 'login';
      this.renderAuth(root, '', googleClientId, handlers, serverHealth);
    });
    root.querySelector('#tab-reg')?.addEventListener('click', () => {
      this.authMode = 'register';
      this.renderAuth(root, '', googleClientId, handlers, serverHealth);
    });
    root.querySelector('#tab-guest')?.addEventListener('click', () => {
      this.authMode = 'guest';
      this.renderAuth(root, '', googleClientId, handlers, serverHealth);
    });
    root.querySelector('#explore-floor3-btn')?.addEventListener('click', () => {
      handlers.onExploreFloor3?.();
    });

    if (mode === 'guest') {
      const input = root.querySelector('#username-input') as HTMLInputElement;
      const submit = () => {
        const name = input.value.trim();
        if (name.length >= 2) handlers.onLogin(name);
      };
      root.querySelector('#login-btn')?.addEventListener('click', submit);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
      input.focus();
    } else if (mode === 'login') {
      root.querySelector('#login-email-btn')?.addEventListener('click', () => {
        const email = (root.querySelector('#email-input') as HTMLInputElement).value.trim();
        const pw = (root.querySelector('#pw-input') as HTMLInputElement).value;
        handlers.onLoginEmail(email, pw);
      });
    } else {
      root.querySelector('#reg-btn')?.addEventListener('click', () => {
        const u = (root.querySelector('#reg-user-input') as HTMLInputElement).value.trim();
        const email = (root.querySelector('#reg-email-input') as HTMLInputElement).value.trim();
        const pw = (root.querySelector('#reg-pw-input') as HTMLInputElement).value;
        handlers.onRegister(u, email, pw);
      });
    }

    if (mode === 'login' || mode === 'register') {
      if (googleClientId) {
        this.mountGoogleButton(root, googleClientId, handlers);
      } else {
        root.querySelector('#google-fallback-btn')?.addEventListener('click', () => {
          this.renderAuth(
            root,
            'Google Sign-In is not configured on the server yet (missing GOOGLE_CLIENT_ID). Use Email/Password above or Guest.',
            googleClientId,
            handlers,
            serverHealth,
          );
        });
      }
    }
  }

  private mountGoogleButton(
    root: HTMLElement,
    clientId: string,
    handlers: LobbyHandlers,
  ): void {
    const slot = root.querySelector('#google-btn-slot') as HTMLElement | null;
    if (!slot) return;

    const tryRender = (attemptsLeft: number) => {
      const gsi = window.google?.accounts?.id;
      if (!gsi) {
        if (attemptsLeft > 0) {
          window.setTimeout(() => tryRender(attemptsLeft - 1), 250);
        } else {
          slot.innerHTML =
            '<span style="font-size:0.72rem; color:var(--warn);">Could not load Google Sign-In script. Check internet/ad-blocker or use Email.</span>';
        }
        return;
      }
      slot.innerHTML = '';
      gsi.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response.credential) handlers.onGoogleCredential(response.credential);
        },
      });
      gsi.renderButton(slot, {
        theme: 'filled_black',
        size: 'large',
        shape: 'rectangular',
        text: 'continue_with',
        width: 300,
      });
    };

    tryRender(20);
  }

  public renderHome(
    root: HTMLElement,
    user: AuthUserSummary,
    profileStats: PlayerProfileStats | null,
    savedRun: PlayerSavedRun | null,
    leaderboard: LeaderboardEntry[],
    openRooms: OpenRoomInfo[],
    loreNotes: LoreNoteItem[],
    achievements: AchievementItem[],
    serverHealth: ServerHealth | null,
    activeTab: 'lobbies' | 'journal' | 'achievements',
    selectedCharacterId: CharacterId,
    error: string,
    handlers: LobbyHandlers,
  ): void {
    const unlockedAch = new Set(achievements.map((a) => a.achievementId));
    const charDef = getCharacterDef(selectedCharacterId ?? DEFAULT_CHARACTER_ID);
    const pickerHtml = renderCharacterPicker(charDef.id);
    const selectedSummaryHtml = renderSelectedCharacterSummary(charDef);
    const myStats = user.isGuest ? null : profileStats ?? leaderboard.find((e) => e.userId === user.id) ?? null;
    const estLevel = myStats && !user.isGuest ? (profileStats?.level ?? 1 + Math.floor(((myStats.matchesWon ?? 0) * 160 + (myStats.totalRelics ?? 0) * 35) / 250)) : 1;

    const saveStatusBadge = user.isGuest
      ? `<div style="border-left:2px solid var(--warn); background:rgba(176,152,98,0.1); padding:7px 9px; font-size:0.68rem; color:#e0cf9f; line-height:1.4;">
           <strong>GUEST · NOT SAVED</strong><br/>
           Changes and progress vanish on refresh.
         </div>`
      : `<div style="border-left:2px solid var(--ok); background:rgba(125,150,118,0.1); padding:7px 9px; font-size:0.68rem; color:#b8d4b0; line-height:1.4;">
           <strong>${user.authProvider === 'google' ? 'GMAIL' : 'ACCOUNT'} · AUTO-SAVE ON</strong><br/>
           ${escapeHtml(user.email || 'Progress saved automatically')}<br/>
           ${profileStats ? `<span style="color:#d4d0c8;">LVL ${profileStats.level ?? 1} · ${profileStats.xp ?? 0} XP</span>` : ''}
         </div>`;

    const continueCard =
      !user.isGuest && savedRun
        ? `<div style="border:1px solid var(--ok); background:rgba(20,32,20,0.45); padding:12px 14px; margin-bottom:12px; display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
             <div>
               <div style="font-size:0.78rem; color:#b8d4b0; font-weight:600; letter-spacing:0.1em; text-transform:uppercase;">
                 Continue Saved Run
               </div>
               <div style="font-size:0.72rem; color:var(--text); margin-top:3px;">
                 ${escapeHtml(savedRun.difficulty.toUpperCase())} · Relics ${savedRun.relicsDeposited}/3 · Sanity ${Math.round(savedRun.player.sanity)}% · ${Math.round(savedRun.elapsedSec)}s
               </div>
               <div style="font-size:0.66rem; color:var(--muted); margin-top:2px;">
                 Saved ${new Date(savedRun.savedAt).toLocaleString()}
               </div>
             </div>
             <div style="display:flex; gap:8px;">
               <button id="resume-run-btn" class="primary" style="padding:8px 14px;">Continue</button>
               <button id="discard-save-btn" style="padding:8px 10px; font-size:0.68rem; color:#ff9494;">Discard</button>
             </div>
           </div>`
        : '';

    const rows = leaderboard
      .map(
        (e, i) => `
        <tr class="${!user.isGuest && e.userId === user.id ? 'lb-me' : ''}">
          <td style="font-family:var(--font-mono); color:var(--muted);">#${i + 1}</td>
          <td>${escapeHtml(e.username)} ${!user.isGuest && e.userId === user.id ? '<span style="color:#ff8f8f; font-size:0.65rem; letter-spacing:0.1em;">[YOU]</span>' : ''}</td>
          <td>${e.matchesWon}/${e.matchesPlayed}</td>
          <td>${e.totalRelics}</td>
          <td style="font-family:var(--font-mono);">${e.fastestEscapeSec !== null ? `${e.fastestEscapeSec}s` : '—'}</td>
        </tr>`,
      )
      .join('');

    const openRoomsHtml = openRooms.length
      ? openRooms
          .map(
            (r) => `
          <li>
            <span style="display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong style="font-family:var(--font-mono);">${escapeHtml(r.roomCode)}</strong>
              <span class="diff-badge diff-${escapeHtml(r.difficulty)}">${escapeHtml(r.difficulty)}</span>
              <span style="color:var(--muted);">${r.playerCount}/${r.maxPlayers}</span>
            </span>
            <button data-join-code="${escapeHtml(r.roomCode)}" style="padding:4px 10px; font-size:0.76rem;">Join</button>
          </li>`,
          )
          .join('')
      : '<li style="color:var(--muted); justify-content:center;">No open lobbies right now — create one on the left.</li>';

    const currentXp = !user.isGuest ? (profileStats?.xp ?? ((myStats?.matchesWon ?? 0) * 160 + (myStats?.totalRelics ?? 0) * 35)) : 0;
    const xpInLevel = currentXp % 250;
    const xpPct = Math.min(100, Math.round((xpInLevel / 250) * 100));

    const now = new Date();
    const nextUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const msLeft = Math.max(0, nextUtc - now.getTime());
    const hrsLeft = String(Math.floor(msLeft / 3_600_000)).padStart(2, '0');
    const minsLeft = String(Math.floor((msLeft % 3_600_000) / 60_000)).padStart(2, '0');
    const dailyResetLabel = `RESETS IN ${hrsLeft}H ${minsLeft}M`;

    const journalHtml = loreNotes
      .map(
        (n) => `
        <li>
          <div style="width:100%;">
            <div style="display:flex; justify-content:space-between;">
              <strong style="color:${n.unlocked ? '#f4e3c1' : '#888'}">${escapeHtml(n.title)}</strong>
              <span style="color:var(--muted); font-size:0.76rem;">${escapeHtml(n.room)}</span>
            </div>
            <div style="font-size:0.8rem; color:${n.unlocked ? '#d8d2d0' : '#666'}; margin-top:3px;">
              ${escapeHtml(n.body)}
            </div>
          </div>
        </li>`,
      )
      .join('');

    const achHtml = ACHIEVEMENT_CATALOG.map((a) => {
      const done = unlockedAch.has(a.id);
      return `
        <li>
          <div style="width:100%; display:flex; justify-content:space-between; align-items:center;">
            <div>
              <strong style="color:${done ? 'var(--ok)' : '#b2aab8'}">${escapeHtml(a.title)}</strong>
              <div style="font-size:0.78rem; color:var(--muted);">${escapeHtml(a.desc)}</div>
            </div>
            <span style="font-size:0.72rem; font-family:var(--font-mono); color:${done ? 'var(--ok)' : '#666'}">${done ? 'UNLOCKED' : 'LOCKED'}</span>
          </div>
        </li>`;
    }).join('');

    root.innerHTML = `
      <div class="hub-screen">
        <aside class="glass-panel hub-rail">
          <div>
            <div class="title" style="font-size:1.42rem;">THE CURSED HOTEL</div>
            <div class="subtitle" style="margin-bottom:8px;">Investigator: <strong style="color:#fff;">${escapeHtml(user.username)}</strong></div>
            ${saveStatusBadge}
            ${pickerHtml}
            ${selectedSummaryHtml}
          </div>

          <div style="border-top:1px solid var(--line); padding-top:14px;">
            <select id="diff-select" style="width:100%; margin-bottom:4px;">
              <option value="story">Mode: Story (Forgiving)</option>
              <option value="normal" selected>Mode: Normal (Balanced)</option>
              <option value="hard">Mode: Hard (Faster Hunts)</option>
              <option value="nightmare">Mode: Nightmare (Relentless)</option>
              <option value="insanity">Mode: Insanity (Dark + No Bell)</option>
              <option value="endless">Mode: Endless Haunt (2× Drain)</option>
            </select>
            <div id="mode-desc" style="font-size:0.66rem; color:var(--muted); margin-bottom:8px;">Balanced patrol speed &amp; sanity drain.</div>
            <button id="create-btn" class="primary" style="width:100%; padding:11px; margin-bottom:6px;">Create Room</button>
            <button id="quickplay-btn" style="width:100%; padding:9px; margin-bottom:6px;">Quick Play</button>
            <button id="explore-floor3-btn" type="button" style="width:100%; padding:9px; border-color:rgba(212,164,78,0.65); color:#f0e2c0; background:rgba(38,28,16,0.42);">Explore Floor 3 (Solo)</button>
          </div>

          <div class="row" style="margin-bottom:0;">
            <input id="code-input" placeholder="Code or link" maxlength="120" style="text-transform:uppercase; font-family:var(--font-mono);" />
            <button id="join-btn">Join</button>
          </div>

          <div style="border-top:1px solid var(--line); padding-top:12px; display:flex; flex-direction:column; gap:6px;">
            <button id="tab-lobbies" class="nav-btn ${activeTab === 'lobbies' ? 'active' : ''}">Open Lobbies &amp; Ranks</button>
            <button id="tab-journal" class="nav-btn ${activeTab === 'journal' ? 'active' : ''}">Lore Journal ${user.isGuest ? '(Unsaved)' : ''}</button>
            <button id="tab-ach" class="nav-btn ${activeTab === 'achievements' ? 'active' : ''}">Badges (${unlockedAch.size}/${ACHIEVEMENT_CATALOG.length})</button>
            <button id="refresh-lb-btn" class="nav-btn">↻ Refresh Data</button>
            <button id="open-settings-btn" class="nav-btn">Settings &amp; Audio</button>
            <button id="signout-btn" class="nav-btn" style="color:${user.isGuest ? '#e0cf9f' : '#ff9494'};">
              ${user.isGuest ? 'Sign In With Gmail To Save' : 'Sign Out'}
            </button>
            ${
              !user.isGuest
                ? '<button id="delete-acc-btn" class="nav-btn" style="color:#9a6262; font-size:0.66rem;">Delete Account &amp; Data</button>'
                : ''
            }
          </div>

          <div class="error-msg">${escapeHtml(error)}</div>

          <div class="server-pulse">
            <span class="pulse-dot" style="background:${serverHealth?.ok ? 'var(--ok)' : '#888'}; box-shadow:${serverHealth?.ok ? '0 0 8px var(--ok)' : 'none'};"></span>
            ${
              serverHealth?.ok
                ? `ONLINE · ${serverHealth.activeRooms} ROOMS · ${serverHealth.connectedPlayers} PLAYING`
                : 'CONNECTING...'
            }
          </div>
        </aside>

        <section class="glass-panel hub-main">
          <div class="stats-strip">
            <div class="stat-box">
              <div class="stat-label">Level</div>
              <div class="stat-val">${estLevel}</div>
              <div class="xp-bar-track" title="${xpInLevel} / 250 XP to next level">
                <div class="xp-bar-fill" style="width:${xpPct}%;"></div>
              </div>
              <div class="xp-bar-label">${xpInLevel} / 250 XP</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">Escapes</div>
              <div class="stat-val">${myStats?.matchesWon ?? 0}/${myStats?.matchesPlayed ?? 0}</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">Relics</div>
              <div class="stat-val">${myStats?.totalRelics ?? 0}</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">Best Time</div>
              <div class="stat-val">${myStats?.fastestEscapeSec !== null && myStats?.fastestEscapeSec !== undefined ? `${myStats.fastestEscapeSec}s` : '—'}</div>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:10px; flex-wrap:wrap;">
            <span style="font-family:var(--font-display); font-size:1.15rem; letter-spacing:0.12em;">
              ${activeTab === 'journal' ? 'Lore Journal' : activeTab === 'achievements' ? 'Investigator Badges' : 'Open Lobbies & Leaderboard'}
            </span>
            ${
              activeTab === 'lobbies'
                ? '<span class="live-auto-pill"><span class="live-auto-dot"></span>LIVE · AUTO 5S</span>'
                : ''
            }
          </div>

          ${continueCard}

          ${
            activeTab === 'journal'
              ? `<ul class="player-list hub-table-panel" style="flex:1;">${journalHtml}</ul>`
              : activeTab === 'achievements'
                ? `<ul class="player-list hub-table-panel" style="flex:1;">${achHtml}</ul>`
                : `
                <ul class="player-list hub-table-panel">${openRoomsHtml}</ul>
                <div class="hub-table-panel" style="overflow-y:auto; flex:1; margin-top:10px;">
                  <table class="leaderboard-table">
                    <thead>
                      <tr><th>#</th><th>Investigator</th><th>W/P</th><th>Relics</th><th>Best</th></tr>
                    </thead>
                    <tbody>
                      ${rows || '<tr><td colspan="5" style="color:var(--muted);">No escapes recorded yet.</td></tr>'}
                    </tbody>
                  </table>
                </div>
                <div class="challenge-card">
                  <div>
                    <div style="font-size:0.64rem; color:var(--accent-bright); letter-spacing:0.14em; text-transform:uppercase;">How To Play</div>
                    <div style="margin-top:3px; color:#d8d2c8;"><strong>1.</strong> Project in Seance Circle <strong>[Q]</strong> &nbsp;→&nbsp; <strong>2.</strong> Anchor 3 relics <strong>[E]</strong> &nbsp;→&nbsp; <strong>3.</strong> Shoot Silver-Salt Revolver <strong>[LMB/Space]</strong> to stagger The Watcher &nbsp;·&nbsp; <strong>[V]</strong> 1st/3rd View</div>
                  </div>
                </div>
                <div class="challenge-card" style="margin-top:8px;">
                  <div>
                    <div style="font-size:0.64rem; color:var(--warn); letter-spacing:0.14em; text-transform:uppercase;">Daily Challenge</div>
                    <div style="margin-top:2px;">Anchor 3 relics inside <em>The Veil</em> and escape alive</div>
                  </div>
                  <div style="text-align:right; flex-shrink:0;">
                    <div style="font-family:var(--font-mono); color:var(--warn);">+120 XP</div>
                    <div style="font-family:var(--font-mono); font-size:0.62rem; color:var(--muted); margin-top:2px;">${dailyResetLabel}</div>
                  </div>
                </div>
              `
          }
        </section>
      </div>
    `;

    root.querySelector('#resume-run-btn')?.addEventListener('click', () => handlers.onResumeRun());
    root.querySelector('#discard-save-btn')?.addEventListener('click', () => handlers.onDiscardSave());
    const modeHelp: Record<string, string> = {
      story: 'Slow entity & 0.55× drain — great for learning.',
      normal: 'Balanced patrol speed & sanity drain.',
      hard: 'Faster hunts & 1.15× drain.',
      nightmare: 'Relentless speed & 1.35× drain.',
      insanity: 'Starts Pitch Black + No Recall Bell + One Life.',
      endless: 'Extreme 1.75× tether & sanity drain.',
    };
    const diffSel = root.querySelector('#diff-select') as HTMLSelectElement;
    const modeDesc = root.querySelector('#mode-desc') as HTMLElement;
    diffSel?.addEventListener('change', () => {
      if (modeDesc) modeDesc.textContent = modeHelp[diffSel.value] ?? '';
    });

    root.querySelector('#create-btn')?.addEventListener('click', () => {
      const diff = diffSel.value as Difficulty;
      handlers.onCreateRoom(diff);
    });
    root.querySelector('#quickplay-btn')?.addEventListener('click', () => {
      const diff = diffSel.value as Difficulty;
      handlers.onQuickPlay(diff);
    });
    root.querySelector('#explore-floor3-btn')?.addEventListener('click', () => {
      handlers.onExploreFloor3?.();
    });
    root.querySelector('#join-btn')?.addEventListener('click', () => {
      let raw = (root.querySelector('#code-input') as HTMLInputElement).value.trim().toUpperCase();
      // Auto-extract room code if someone pastes a full invite link
      const match = raw.match(/ROOM=([A-Z0-9]{4,8})/);
      if (match) raw = match[1];
      handlers.onJoinRoom(raw);
    });
    root.querySelectorAll('[data-select-char]').forEach((el) => {
      el.addEventListener('click', () => {
        const cid = (el as HTMLElement).dataset.selectChar as CharacterId | undefined;
        if (cid) {
          this.openCharacterModal(cid, charDef.id, (chosenId) => {
            handlers.onSelectCharacter(chosenId);
          });
        }
      });
    });
    root.querySelectorAll('[data-join-code]').forEach((el) => {
      el.addEventListener('click', () => {
        const code = (el as HTMLElement).dataset.joinCode || '';
        if (code) handlers.onJoinRoom(code);
      });
    });
    root.querySelector('#tab-lobbies')?.addEventListener('click', () => handlers.onSetTab('lobbies'));
    root.querySelector('#tab-journal')?.addEventListener('click', () => handlers.onSetTab('journal'));
    root.querySelector('#tab-ach')?.addEventListener('click', () => handlers.onSetTab('achievements'));
    root.querySelector('#refresh-lb-btn')?.addEventListener('click', () => {
      handlers.onRefreshLeaderboard();
    });
    root.querySelector('#open-settings-btn')?.addEventListener('click', () => {
      handlers.onOpenSettings();
    });
    root.querySelector('#signout-btn')?.addEventListener('click', () => {
      if (user.isGuest) this.authMode = 'login';
      handlers.onSignOut();
    });
    root.querySelector('#delete-acc-btn')?.addEventListener('click', () => {
      handlers.onDeleteAccount();
    });
  }

  public renderWaitingRoom(
    root: HTMLElement,
    snapshot: RoomSnapshot,
    myUserId: string,
    lobbyChat: ChatMessage[],
    error: string,
    handlers: LobbyHandlers,
    voiceEnabled = false,
    speakerEnabled = true,
    audioState: MeetupAudioState = { bgmVolume: 0.72, speakerVolume: 1, micVolume: 1 },
  ): void {
    const maxSlots = GAME_CONSTANTS.MAX_PLAYERS; // 6 members
    const me = snapshot.players.find((p) => p.userId === myUserId);
    const isHost = snapshot.hostId === myUserId;
    const myChar = getCharacterDef(me?.characterId);
    const readyCount = snapshot.players.filter((p) => p.ready).length;
    const hasWatcher = snapshot.players.some((p) => p.role === 'watcher');
    const modeTag = hasWatcher ? `1v${Math.max(1, maxSlots - 1)} HUNT` : `${maxSlots}-PLAYER CO-OP`;
    const m = snapshot.mutators;
    const activeMutCount = Number(m.pitchBlack) + Number(m.noRecallBell) + Number(m.oneLife);

    const orderedPlayers = [...snapshot.players].sort((a, b) => {
      if (a.userId === snapshot.hostId) return -1;
      if (b.userId === snapshot.hostId) return 1;
      if (a.userId === myUserId) return -1;
      if (b.userId === myUserId) return 1;
      return a.username.localeCompare(b.username);
    });

    const stageSlotsHtml = Array.from({ length: maxSlots }, (_, idx) => {
      const p = orderedPlayers[idx];
      if (!p) {
        return `
          <div class="ff-slot ff-empty ff-pos-${idx}">
            <button class="ff-invite-slot" data-invite-slot="${idx}" type="button" title="Copy room invite link">
              <span class="ff-plus-ring">+</span>
              <span class="ff-slot-label">INVITE</span>
            </button>
            <div class="ff-pedestal"></div>
          </div>`;
      }

      const isWatcher = p.role === 'watcher';
      const isPlayerHost = p.userId === snapshot.hostId;
      const isMe = p.userId === myUserId;
      const pChar = getCharacterDef(p.characterId);
      const roleTag = isWatcher ? 'THE WATCHER' : isPlayerHost ? 'SQUAD LEAD' : pChar.title.toUpperCase();

      return `
        <div class="ff-slot ff-occupied ff-pos-${idx} ${isWatcher ? 'is-watcher' : ''} ${p.ready ? 'is-ready' : ''} ${isMe ? 'is-me' : ''} ${isPlayerHost ? 'is-host' : ''}">
          <div class="ff-avatar-wrap" aria-hidden="true">
            ${isWatcher ? renderWatcherSvg() : renderInvestigatorSvg(pChar.id, idx, pChar.accentHex)}
          </div>
          <div class="ff-pedestal"></div>
          <div class="ff-plate">
            <div class="ff-plate-tag ${isWatcher ? 'watcher' : isPlayerHost ? 'host' : ''}">
              ${isPlayerHost ? '<span class="ff-crown">♛</span> ' : ''}${escapeHtml(roleTag)}
            </div>
            <div class="ff-plate-main">
              ${!isWatcher && pChar.portraitUrl ? `<img class="ff-plate-face" src="${import.meta.env.BASE_URL}${escapeHtml(pChar.portraitUrl)}" alt="" />` : ''}
              <span class="ff-ready-icon ${p.ready ? 'ready' : ''}" title="${p.ready ? 'Ready' : 'Waiting'}">${p.ready ? '✓' : '•'}</span>
              <span class="ff-name">${escapeHtml(p.username)}${isMe ? ' <small>(YOU)</small>' : ''}</span>
              ${isHost && !isMe ? `<button class="ff-kick-x" data-kick="${escapeHtml(p.userId)}" type="button" title="Kick player">×</button>` : ''}
            </div>
            ${
              isMe
                ? `<div class="ff-voice-bar">
                     <button class="ff-mic-pill ${voiceEnabled ? 'on' : ''}" id="ff-mic-btn" type="button" title="Request microphone permission and toggle mic">
                       <span>${voiceEnabled ? '🎙 ON' : '🎙 OFF'}</span>
                     </button>
                     <span class="ff-voice-sep" aria-hidden="true">|</span>
                     <button class="ff-mic-pill ${speakerEnabled ? 'on' : ''}" id="ff-speaker-btn" type="button" title="Toggle squad voice speaker output">
                       <span>${speakerEnabled ? '🔊 ON' : '🔇 OFF'}</span>
                     </button>
                   </div>`
                : ''
            }
          </div>
        </div>
      `;
    }).join('');

    const rosterRowsHtml = Array.from({ length: maxSlots }, (_, idx) => {
      const p = orderedPlayers[idx];
      if (!p) {
        return `
          <div class="ff-roster-item empty">
            <span class="ff-roster-avatar">+</span>
            <span class="ff-roster-info">
              <strong>Open Slot ${idx + 1}</strong>
              <small>Waiting for member...</small>
            </span>
            <button class="ff-mini-btn" data-invite-slot="r-${idx}" type="button" title="Copy invite link">+</button>
          </div>`;
      }
      const isWatcher = p.role === 'watcher';
      const isPlayerHost = p.userId === snapshot.hostId;
      const isMe = p.userId === myUserId;
      return `
        <div class="ff-roster-item ${isWatcher ? 'is-watcher' : ''} ${p.ready ? 'is-ready' : ''}">
          <span class="ff-roster-avatar ${isWatcher ? 'watcher' : ''}">${isWatcher ? 'W' : escapeHtml(p.username.slice(0, 1).toUpperCase())}</span>
          <span class="ff-roster-info">
            <strong>${isPlayerHost ? '♛ ' : ''}${escapeHtml(p.username)}${isMe ? ' (YOU)' : ''}</strong>
            <small>${isWatcher ? 'The Watcher' : escapeHtml(getCharacterDef(p.characterId).name)} · ${p.ready ? 'READY' : 'WAIT'}</small>
          </span>
          ${
            isHost && !isMe
              ? `<button class="ff-mini-btn danger" data-kick="${escapeHtml(p.userId)}" type="button" title="Kick">×</button>`
              : `<span class="ff-dot ${p.ready ? 'ok' : ''}"></span>`
          }
        </div>`;
    }).join('');

    const chatHtml = lobbyChat
      .slice(-24)
      .map(
        (msg) => `
          <div class="ff-chat-msg">
            <strong>${escapeHtml(msg.username)}:</strong>
            <span>${escapeHtml(msg.text)}</span>
          </div>`,
      )
      .join('');

    const lastMsg = lobbyChat[lobbyChat.length - 1];
    const tickerHtml = lastMsg
      ? `<strong>${escapeHtml(lastMsg.username)}:</strong> ${escapeHtml(lastMsg.text)}`
      : `Share room code <strong>${escapeHtml(snapshot.roomCode)}</strong> to fill all ${maxSlots} slots.`;

    root.innerHTML = `
      <div class="ff-meetup ${this.meetupRightOpen ? '' : 'right-collapsed'}">
        <div class="ff-stage-bg" aria-hidden="true">
          <img class="ff-bg-photo" src="${import.meta.env.BASE_URL}meetup-circle-bg.jpg" alt="" />
          <div class="ff-bg-vignette"></div>
          <div class="ff-aurora"></div>
          <div class="ff-ice-floor">
            <div class="ff-floor-cracks"></div>
            <div class="ff-floor-glow"></div>
          </div>
          <div class="ff-embers">
            <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span>
          </div>
        </div>

        <header class="ff-topbar">
          <div class="ff-top-left">
            <div class="ff-profile-chip">
              <div class="ff-profile-avatar">${escapeHtml((me?.username ?? 'I').slice(0, 1).toUpperCase())}</div>
              <div class="ff-profile-meta">
                <strong>${escapeHtml(me?.username ?? 'Investigator')}</strong>
                <span>${me?.role === 'watcher' ? 'THE WATCHER' : escapeHtml(myChar.name.toUpperCase())} · ${isHost ? 'HOST' : 'MEMBER'}</span>
              </div>
            </div>
            <button id="copy-invite-btn" class="ff-code-chip" type="button" title="Click to copy invite link">
              <small>ROOM</small>
              <strong>${escapeHtml(snapshot.roomCode)}</strong>
              <span class="ff-copy-tag">COPY</span>
            </button>
          </div>

          <div class="ff-top-center">
            <span class="ff-brand">THE CURSED HOTEL</span>
            <span class="ff-room-pill">MEET-UP ROOM · ${snapshot.players.length}/${maxSlots}</span>
          </div>

          <div class="ff-top-right">
            <span class="ff-stat-pill" title="Ready players">${readyCount}/${snapshot.players.length} READY</span>
            <span class="ff-stat-pill diff">${escapeHtml(snapshot.difficulty.toUpperCase())}</span>
            <button id="leave-btn" class="ff-leave-btn" type="button">LEAVE</button>
          </div>
        </header>

        <nav class="ff-left-rail" aria-label="Room controls">
          <button id="ff-rail-invite" class="ff-rail-btn" type="button" title="Copy invite link">
            <span class="ff-rail-ico">+</span>
            <span>INVITE</span>
          </button>
          <button id="ff-rail-hero" class="ff-rail-btn" type="button" title="Inspect & switch character">
            <span class="ff-rail-ico">♙</span>
            <span>HERO</span>
          </button>
          <button id="role-btn" class="ff-rail-btn ${me?.role === 'watcher' ? 'active-danger' : ''}" type="button" title="Switch between Investigator and The Watcher">
            <span class="ff-rail-ico">${me?.role === 'watcher' ? '👁' : '◈'}</span>
            <span>${me?.role === 'watcher' ? 'HUNTER' : 'ROLE'}</span>
          </button>
          <button id="ff-mutators-toggle" class="ff-rail-btn ${this.meetupMutatorsOpen ? 'active' : ''}" type="button" title="Match mutators">
            <span class="ff-rail-ico">⚙</span>
            <span>RULES${activeMutCount ? ` (${activeMutCount})` : ''}</span>
          </button>
          <button id="ff-rail-mic" class="ff-rail-btn ${voiceEnabled ? 'active-ok' : ''}" type="button" title="Request mic permission & toggle microphone">
            <span class="ff-rail-ico">🎙</span>
            <span>${voiceEnabled ? 'MIC ON' : 'MIC'}</span>
          </button>
          <button id="ff-rail-speaker" class="ff-rail-btn ${speakerEnabled ? 'active-ok' : ''}" type="button" title="Toggle speaker output">
            <span class="ff-rail-ico">${speakerEnabled ? '🔊' : '🔇'}</span>
            <span>${speakerEnabled ? 'SPK ON' : 'SPK OFF'}</span>
          </button>
          <button id="ff-rail-settings" class="ff-rail-btn ${this.meetupSettingsOpen ? 'active' : ''}" type="button" title="Audio & Voice Settings">
            <span class="ff-rail-ico">☰</span>
            <span>SETTINGS</span>
          </button>
        </nav>

        ${
          this.meetupSettingsOpen
            ? `
          <div class="ff-settings-popover">
            <div class="ff-popover-head">
              <strong>AUDIO &amp; VOICE SETTINGS</strong>
              <button id="ff-settings-close" type="button" class="ff-pop-x">×</button>
            </div>
            <div class="ff-slider-row">
              <div class="ff-slider-label">
                <span>BGM Music</span>
                <strong id="ff-bgm-val">${Math.round(audioState.bgmVolume * 100)}%</strong>
              </div>
              <input id="ff-bgm-slider" type="range" min="0" max="100" value="${Math.round(audioState.bgmVolume * 100)}" />
            </div>
            <div class="ff-slider-row">
              <div class="ff-slider-label">
                <span>Speaker Volume</span>
                <strong id="ff-spk-val">${Math.round(audioState.speakerVolume * 100)}%</strong>
              </div>
              <input id="ff-spk-slider" type="range" min="0" max="100" value="${Math.round(audioState.speakerVolume * 100)}" />
            </div>
            <div class="ff-slider-row">
              <div class="ff-slider-label">
                <span>Mic Volume (Gain)</span>
                <strong id="ff-mic-val">${Math.round(audioState.micVolume * 100)}%</strong>
              </div>
              <input id="ff-mic-slider" type="range" min="0" max="150" value="${Math.round(audioState.micVolume * 100)}" />
            </div>
            <button id="ff-full-settings-btn" type="button" class="ff-full-settings-btn">More Game Settings...</button>
          </div>`
            : ''
        }

        ${
          this.meetupMutatorsOpen
            ? `
          <div class="ff-mutator-popover">
            <div class="ff-popover-head">
              <strong>MATCH RULES</strong>
              <span>${isHost ? 'HOST' : 'VIEW ONLY'}</span>
            </div>
            <label title="Start with house lights off until Breaker Box is flipped">
              <input type="checkbox" id="mut-pitch" ${m.pitchBlack ? 'checked' : ''} ${isHost ? '' : 'disabled'} />
              <span>Pitch Black</span>
            </label>
            <label title="Disable Recall Bell teammate rescues">
              <input type="checkbox" id="mut-nobell" ${m.noRecallBell ? 'checked' : ''} ${isHost ? '' : 'disabled'} />
              <span>No Recall Bell</span>
            </label>
            <label title="Downed players cannot be revived">
              <input type="checkbox" id="mut-onelife" ${m.oneLife ? 'checked' : ''} ${isHost ? '' : 'disabled'} />
              <span>One Life</span>
            </label>
          </div>`
            : ''
        }

        <main class="ff-squad-stage" aria-label="6-member meetup stage">
          ${stageSlotsHtml}
        </main>

        <aside class="ff-right-rail">
          <button id="ff-right-toggle" class="ff-collapse-btn" type="button" title="Toggle squad panel">
            ${this.meetupRightOpen ? '›' : '‹'}
          </button>
          <div class="ff-right-inner">
            <div class="ff-panel-head">
              <span>SQUAD ROSTER</span>
              <strong>${snapshot.players.length}/${maxSlots}</strong>
            </div>
            <div class="ff-roster-list">${rosterRowsHtml}</div>

            <div class="ff-panel-head" style="margin-top:10px;">
              <span>LOBBY CHAT</span>
              <small>${lobbyChat.length}</small>
            </div>
            <div class="ff-chat-box">
              <div class="ff-chat-scroll" id="ff-chat-scroll">
                ${chatHtml || '<div class="ff-chat-empty">Say hello to your squad...</div>'}
              </div>
              <div class="ff-chat-input-row">
                <input id="lobby-chat-in" placeholder="Message squad..." maxlength="160" />
                <button id="lobby-chat-send" type="button">SEND</button>
              </div>
            </div>
          </div>
        </aside>

        <footer class="ff-bottombar">
          <div class="ff-bottom-left">
            <div class="ff-ticker">${tickerHtml}</div>
            ${error ? `<div class="ff-error-pill">${escapeHtml(error)}</div>` : ''}
          </div>

          <div class="ff-bottom-right">
            <div class="ff-mode-card">
              <div class="ff-mode-icon">☤</div>
              <div>
                <div class="ff-mode-title">${escapeHtml(snapshot.difficulty.toUpperCase())}</div>
                <div class="ff-mode-sub">${escapeHtml(modeTag)} · ${snapshot.players.length}/${maxSlots}</div>
              </div>
            </div>
            <button id="ready-btn" class="ff-ready-btn ${me?.ready ? 'is-ready' : ''}" type="button">
              ${me?.ready ? 'READY ✓' : 'READY'}
            </button>
            ${
              isHost
                ? `<button id="start-btn" class="ff-start-btn" type="button">ENTER HOTEL</button>`
                : ''
            }
          </div>
        </footer>
      </div>
    `;

    const chatScroll = root.querySelector('#ff-chat-scroll') as HTMLElement | null;
    if (chatScroll) chatScroll.scrollTop = chatScroll.scrollHeight;

    const copyInvite = async (triggerEl?: HTMLElement | null) => {
      const url = `${window.location.origin}${window.location.pathname}?room=${snapshot.roomCode}`;
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // Ignore clipboard errors in headless/restricted contexts
      }
      if (triggerEl) {
        const tag = triggerEl.querySelector('.ff-copy-tag, .ff-slot-label') as HTMLElement | null;
        const target = tag ?? triggerEl;
        const prev = target.textContent;
        target.textContent = 'COPIED!';
        window.setTimeout(() => {
          target.textContent = prev;
        }, 1200);
      }
    };

    root.querySelector('#copy-invite-btn')?.addEventListener('click', (e) => {
      void copyInvite(e.currentTarget as HTMLElement);
    });
    root.querySelector('#ff-rail-invite')?.addEventListener('click', (e) => {
      void copyInvite(e.currentTarget as HTMLElement);
    });
    root.querySelectorAll('[data-invite-slot]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        void copyInvite(e.currentTarget as HTMLElement);
      });
    });

    root.querySelector('#ff-rail-hero')?.addEventListener('click', () => {
      this.openCharacterModal(myChar.id, myChar.id, (chosenId) => {
        handlers.onSelectCharacter(chosenId);
      });
    });

    root.querySelectorAll('[data-kick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.kick;
        if (uid) handlers.onKickPlayer(uid);
      });
    });

    root.querySelector('#ff-mutators-toggle')?.addEventListener('click', () => {
      this.meetupMutatorsOpen = !this.meetupMutatorsOpen;
      if (this.meetupMutatorsOpen) this.meetupSettingsOpen = false;
      this.renderWaitingRoom(root, snapshot, myUserId, lobbyChat, error, handlers, voiceEnabled, speakerEnabled, audioState);
    });
    root.querySelector('#ff-right-toggle')?.addEventListener('click', () => {
      this.meetupRightOpen = !this.meetupRightOpen;
      this.renderWaitingRoom(root, snapshot, myUserId, lobbyChat, error, handlers, voiceEnabled, speakerEnabled, audioState);
    });
    root.querySelector('#ff-rail-settings')?.addEventListener('click', () => {
      this.meetupSettingsOpen = !this.meetupSettingsOpen;
      if (this.meetupSettingsOpen) this.meetupMutatorsOpen = false;
      this.renderWaitingRoom(root, snapshot, myUserId, lobbyChat, error, handlers, voiceEnabled, speakerEnabled, audioState);
    });
    root.querySelector('#ff-settings-close')?.addEventListener('click', () => {
      this.meetupSettingsOpen = false;
      this.renderWaitingRoom(root, snapshot, myUserId, lobbyChat, error, handlers, voiceEnabled, speakerEnabled, audioState);
    });
    root.querySelector('#ff-full-settings-btn')?.addEventListener('click', () => {
      this.meetupSettingsOpen = false;
      handlers.onOpenSettings();
    });
    root.querySelector('#ff-bgm-slider')?.addEventListener('input', (e) => {
      const pct = Number((e.currentTarget as HTMLInputElement).value);
      const label = root.querySelector('#ff-bgm-val');
      if (label) label.textContent = `${pct}%`;
      audioState.bgmVolume = pct / 100;
      handlers.onSetBgmVolume?.(pct / 100);
    });
    root.querySelector('#ff-spk-slider')?.addEventListener('input', (e) => {
      const pct = Number((e.currentTarget as HTMLInputElement).value);
      const label = root.querySelector('#ff-spk-val');
      if (label) label.textContent = `${pct}%`;
      audioState.speakerVolume = pct / 100;
      handlers.onSetSpeakerVolume?.(pct / 100);
    });
    root.querySelector('#ff-mic-slider')?.addEventListener('input', (e) => {
      const pct = Number((e.currentTarget as HTMLInputElement).value);
      const label = root.querySelector('#ff-mic-val');
      if (label) label.textContent = `${pct}%`;
      audioState.micVolume = pct / 100;
      handlers.onSetMicVolume?.(pct / 100);
    });
    root.querySelector('#ff-mic-btn')?.addEventListener('click', () => {
      handlers.onToggleVoice?.();
    });
    root.querySelector('#ff-rail-mic')?.addEventListener('click', () => {
      handlers.onToggleVoice?.();
    });
    root.querySelector('#ff-speaker-btn')?.addEventListener('click', () => {
      handlers.onToggleSpeaker?.();
    });
    root.querySelector('#ff-rail-speaker')?.addEventListener('click', () => {
      handlers.onToggleSpeaker?.();
    });

    if (isHost) {
      root.querySelector('#mut-pitch')?.addEventListener('change', (e) =>
        handlers.onSetMutators({ pitchBlack: (e.target as HTMLInputElement).checked }),
      );
      root.querySelector('#mut-nobell')?.addEventListener('change', (e) =>
        handlers.onSetMutators({ noRecallBell: (e.target as HTMLInputElement).checked }),
      );
      root.querySelector('#mut-onelife')?.addEventListener('change', (e) =>
        handlers.onSetMutators({ oneLife: (e.target as HTMLInputElement).checked }),
      );
    }

    const chatIn = root.querySelector('#lobby-chat-in') as HTMLInputElement | null;
    const sendChat = () => {
      if (!chatIn) return;
      const text = chatIn.value.trim();
      if (text) {
        handlers.onSendLobbyChat(text);
        chatIn.value = '';
      }
    };
    root.querySelector('#lobby-chat-send')?.addEventListener('click', sendChat);
    chatIn?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendChat();
    });

    root.querySelector('#role-btn')?.addEventListener('click', () => {
      handlers.onToggleRole(me?.role === 'watcher' ? 'investigator' : 'watcher');
    });
    root.querySelector('#ready-btn')?.addEventListener('click', () => {
      handlers.onToggleReady(!me?.ready);
    });
    root.querySelector('#start-btn')?.addEventListener('click', () => {
      handlers.onStartMatch();
    });
    root.querySelector('#leave-btn')?.addEventListener('click', () => {
      handlers.onLeaveRoom();
    });
  }
}

function renderInvestigatorSvg(charId: CharacterId, idx: number, accentHex: string): string {
  const g = accentHex || '#cc2929';
  const glowDef = `<defs><radialGradient id="invGlow${idx}" cx="50%" cy="55%" r="50%"><stop offset="0%" stop-color="${g}" stop-opacity="0.34"/><stop offset="100%" stop-color="${g}" stop-opacity="0"/></radialGradient></defs><ellipse cx="60" cy="128" rx="46" ry="86" fill="url(#invGlow${idx})"/>`;

  switch (charId) {
    case 'kenji':
      // Lean agile male in dark charcoal pullover hoodie, cross-body sling & shotgun on back
      return `<svg class="ff-char-svg" viewBox="0 0 120 232" fill="none" xmlns="http://www.w3.org/2000/svg">
        ${glowDef}
        <!-- Tactical shotgun on back -->
        <rect x="78" y="28" width="6" height="94" rx="2" transform="rotate(26 78 28)" fill="#2a2d33" stroke="#5b616b" stroke-width="0.9"/>
        <!-- Slim athletic legs / dark double-knee jeans -->
        <path d="M47 140 L44 210 L55 210 L58 150 Z" fill="#181b21" stroke="#343942" stroke-width="1"/>
        <path d="M73 140 L76 210 L65 210 L62 150 Z" fill="#181b21" stroke="#343942" stroke-width="1"/>
        <!-- Black trail sneakers -->
        <path d="M41 209 L56 209 L57 219 L39 219 Z" fill="#0d0f12" stroke="#444" stroke-width="0.8"/>
        <path d="M64 209 L79 209 L81 219 L63 219 Z" fill="#0d0f12" stroke="#444" stroke-width="0.8"/>
        <!-- Charcoal pullover hoodie torso -->
        <path d="M36 66 C38 56, 48 53, 60 53 C72 53, 82 56, 84 66 L83 142 L37 142 Z" fill="#23252b" stroke="${g}" stroke-opacity="0.5" stroke-width="1.2"/>
        <!-- Hoodie collar & drawstrings -->
        <path d="M46 53 C52 62, 68 62, 74 53" stroke="#3b3e47" stroke-width="5" stroke-linecap="round"/>
        <line x1="55" y1="62" x2="54" y2="82" stroke="#999" stroke-width="1.3"/>
        <line x1="65" y1="62" x2="66" y2="82" stroke="#999" stroke-width="1.3"/>
        <!-- Cross-body shotgun sling -->
        <path d="M42 56 L79 138" stroke="#c88b5a" stroke-width="3.2" stroke-opacity="0.85"/>
        <!-- Arms -->
        <path d="M36 66 L26 124 L36 127 L44 82 Z" fill="#23252b" stroke="#3d404a" stroke-width="1"/>
        <path d="M84 66 L94 122 L84 125 L76 82 Z" fill="#23252b" stroke="#3d404a" stroke-width="1"/>
        <!-- Smartwatch on left wrist -->
        <rect x="25" y="118" width="9" height="4" rx="1" fill="#c88b5a"/>
        <!-- Revolver & compact lantern -->
        <path d="M86 122 L101 119 L102 124 L89 127 L88 133 L85 133 Z" fill="#9299a3"/>
        <rect x="21" y="128" width="11" height="15" rx="2" fill="#18191c" stroke="#ffca57" stroke-width="1.1"/>
        <circle cx="26.5" cy="135.5" r="3.6" fill="#ffdf7a"/>
        <!-- Sharp jawline & layered dark hair -->
        <path d="M48 30 C48 20, 72 20, 72 30 L70 43 C66 48, 54 48, 50 43 Z" fill="#e2c7b1"/>
        <path d="M45 31 C46 13, 74 13, 75 31 C71 21, 56 20, 48 28 L45 35 Z" fill="#121215"/>
        <circle cx="55" cy="34" r="1.4" fill="#1b1c20"/><circle cx="65" cy="34" r="1.4" fill="#1b1c20"/>
      </svg>`;

    case 'ira':
      // Tall poised female in tailored charcoal blazer over black turtleneck, brown crossbody strap & boots
      return `<svg class="ff-char-svg" viewBox="0 0 120 236" fill="none" xmlns="http://www.w3.org/2000/svg">
        ${glowDef}
        <!-- Flowing dark hair behind shoulders -->
        <path d="M43 28 C41 44, 41 62, 46 72 L74 72 C79 62, 79 44, 77 28 Z" fill="#1a1210"/>
        <!-- Fitted dark trousers (tall silhouette) -->
        <path d="M47 136 L45 212 L55 212 L59 148 Z" fill="#141418" stroke="#2d2d34" stroke-width="1"/>
        <path d="M73 136 L75 212 L65 212 L61 148 Z" fill="#141418" stroke="#2d2d34" stroke-width="1"/>
        <!-- Laced black leather boots -->
        <path d="M42 208 L56 208 L56 222 L40 222 Z" fill="#0b0b0e"/>
        <path d="M64 208 L78 208 L80 222 L64 222 Z" fill="#0b0b0e"/>
        <!-- Tailored waisted charcoal blazer -->
        <path d="M39 62 C41 53, 50 51, 60 51 C70 51, 79 53, 81 62 L78 106 L82 140 L38 140 L42 106 Z" fill="#28292e" stroke="${g}" stroke-opacity="0.55" stroke-width="1.2"/>
        <!-- High-neck black turtleneck -->
        <path d="M52 50 L68 50 L66 86 L54 86 Z" fill="#101012"/>
        <!-- Blazer lapels & ID badge -->
        <path d="M47 52 L56 88 L46 86 Z" fill="#32333a"/>
        <path d="M73 52 L64 88 L74 86 Z" fill="#32333a"/>
        <rect x="65" y="88" width="8" height="10" rx="1" fill="#e6e1d7" stroke="#d49a45" stroke-width="0.8"/>
        <!-- Brown leather crossbody strap & pouch -->
        <path d="M46 53 L74 128" stroke="#8a5a32" stroke-width="2.8"/>
        <rect x="70" y="122" width="12" height="12" rx="2" fill="#6b4222" stroke="#d49a45" stroke-width="0.9"/>
        <!-- Slender arms -->
        <path d="M39 62 L30 124 L39 126 L46 80 Z" fill="#28292e" stroke="#42434c" stroke-width="0.9"/>
        <path d="M81 62 L90 120 L81 123 L74 80 Z" fill="#28292e" stroke="#42434c" stroke-width="0.9"/>
        <!-- Brass hurricane lantern -->
        <rect x="23" y="125" width="12" height="17" rx="2" fill="#221912" stroke="#d49a45" stroke-width="1.3"/>
        <circle cx="29" cy="133.5" r="4.2" fill="#ffe184"/>
        <path d="M84 119 L99 116 L100 121 L88 124 L87 130 L83 130 Z" fill="#8f97a3"/>
        <!-- Face -->
        <path d="M49 29 C49 18, 71 18, 71 29 L69 42 C65 46, 55 46, 51 42 Z" fill="#dfc3ab"/>
        <path d="M45 30 C46 13, 74 13, 75 30 C70 20, 50 20, 45 30 Z" fill="#1a1210"/>
        <circle cx="55" cy="33" r="1.4" fill="#221815"/><circle cx="65" cy="33" r="1.4" fill="#221815"/>
        <path d="M57 39 Q60 41 63 39" stroke="#a66464" stroke-width="1.2" stroke-linecap="round"/>
      </svg>`;

    case 'sophia':
      // Fitted tactical female in black leather biker jacket, utility shorts, sheer tights & combat boots
      return `<svg class="ff-char-svg" viewBox="0 0 120 232" fill="none" xmlns="http://www.w3.org/2000/svg">
        ${glowDef}
        <!-- Ponytail silhouette -->
        <path d="M70 22 C82 26, 86 42, 80 58" stroke="#1b1414" stroke-width="7" stroke-linecap="round"/>
        <!-- Sheer dark tights legs -->
        <path d="M47 136 L44 198 L54 198 L58 144 Z" fill="#231c20" stroke="#3c3037" stroke-width="0.9"/>
        <path d="M73 136 L76 198 L66 198 L62 144 Z" fill="#231c20" stroke="#3c3037" stroke-width="0.9"/>
        <!-- Tall lace-up combat boots -->
        <path d="M41 190 L55 190 L56 218 L39 218 Z" fill="#0d0d10" stroke="#443840" stroke-width="0.9"/>
        <path d="M65 190 L79 190 L81 218 L64 218 Z" fill="#0d0d10" stroke="#443840" stroke-width="0.9"/>
        <!-- Utility shorts & belt -->
        <path d="M42 114 L78 114 L79 140 L62 140 L60 128 L58 140 L41 140 Z" fill="#17161a" stroke="#b86f8c" stroke-opacity="0.4" stroke-width="1"/>
        <rect x="42" y="112" width="36" height="5" fill="#2b262a"/>
        <!-- Hip radio -->
        <rect x="75" y="114" width="6" height="10" rx="1" fill="#222" stroke="#b86f8c" stroke-width="0.9"/>
        <!-- Cropped black leather biker jacket -->
        <path d="M40 62 C42 54, 50 52, 60 52 C70 52, 78 54, 80 62 L76 114 L44 114 Z" fill="#141418" stroke="${g}" stroke-opacity="0.6" stroke-width="1.2"/>
        <!-- Diagonal zip & dark tee -->
        <path d="M52 53 L60 82 L68 53 Z" fill="#282326"/>
        <line x1="62" y1="62" x2="72" y2="112" stroke="#999" stroke-width="1"/>
        <!-- Crossbody sling bag -->
        <path d="M45 55 L74 112" stroke="#5c404b" stroke-width="2.6"/>
        <!-- Arms -->
        <path d="M40 62 L30 120 L39 122 L46 78 Z" fill="#141418" stroke="#36343c" stroke-width="0.9"/>
        <path d="M80 62 L90 118 L81 121 L74 78 Z" fill="#141418" stroke="#36343c" stroke-width="0.9"/>
        <rect x="23" y="122" width="11" height="15" rx="2" fill="#1a181c" stroke="#ffca57" stroke-width="1.1"/>
        <circle cx="28.5" cy="129.5" r="3.6" fill="#ffdf7a"/>
        <path d="M84 116 L99 113 L100 118 L88 121 L87 127 L83 127 Z" fill="#9299a3"/>
        <!-- Face -->
        <path d="M49 29 C49 18, 71 18, 71 29 L69 42 C65 46, 55 46, 51 42 Z" fill="#e5cab5"/>
        <path d="M46 30 C47 14, 73 14, 74 30 C69 21, 51 21, 46 30 Z" fill="#1b1414"/>
        <circle cx="55" cy="33" r="1.4" fill="#1f191c"/><circle cx="65" cy="33" r="1.4" fill="#1f191c"/>
        <path d="M57 39 Q60 41 63 39" stroke="#b06578" stroke-width="1.2" stroke-linecap="round"/>
      </svg>`;

    case 'sam':
      // Broad-shouldered archivist male in long weathered wool trench coat, glasses, tie & leather satchel
      return `<svg class="ff-char-svg" viewBox="0 0 120 236" fill="none" xmlns="http://www.w3.org/2000/svg">
        ${glowDef}
        <!-- Trousers under long trench -->
        <path d="M44 156 L42 212 L54 212 L57 160 Z" fill="#181b1a"/>
        <path d="M76 156 L78 212 L66 212 L63 160 Z" fill="#181b1a"/>
        <path d="M38 211 L55 211 L56 221 L36 221 Z" fill="#18110c"/>
        <path d="M65 211 L82 211 L84 221 L64 221 Z" fill="#18110c"/>
        <!-- Broad long olive-charcoal wool trench coat -->
        <path d="M31 64 C33 54, 47 51, 60 51 C73 51, 87 54, 89 64 L96 168 L72 172 L60 142 L48 172 L24 168 Z" fill="#2a2d29" stroke="${g}" stroke-opacity="0.52" stroke-width="1.3"/>
        <!-- Tweed waistcoat, shirt & tie -->
        <path d="M49 54 L60 100 L71 54 Z" fill="#3b362f"/>
        <path d="M55 54 L60 66 L65 54 Z" fill="#c9c6be"/>
        <path d="M59 62 L61 62 L62 88 L60 92 L58 88 Z" fill="#5b2224"/>
        <!-- Silver medallion & EMF radio -->
        <circle cx="52" cy="78" r="2.2" fill="#d0d6dc"/>
        <rect x="66" y="80" width="7" height="11" rx="1" fill="#1e2220" stroke="#7ca68c" stroke-width="0.9"/>
        <!-- Leather satchel strap -->
        <path d="M40 56 L78 134" stroke="#6b4423" stroke-width="3.2"/>
        <!-- Broad arms -->
        <path d="M31 64 L21 128 L33 131 L42 84 Z" fill="#2a2d29" stroke="#424741" stroke-width="1"/>
        <path d="M89 64 L99 124 L87 127 L78 84 Z" fill="#2a2d29" stroke="#424741" stroke-width="1"/>
        <!-- Brass lantern & revolver -->
        <rect x="18" y="129" width="13" height="18" rx="2" fill="#241c13" stroke="#d49a45" stroke-width="1.3"/>
        <circle cx="24.5" cy="138" r="4.5" fill="#ffe184"/>
        <path d="M90 124 L106 121 L107 126 L94 129 L93 135 L89 135 Z" fill="#8b97a8"/>
        <!-- Face & round spectacles -->
        <path d="M47 30 C47 18, 73 18, 73 30 L71 44 C66 49, 54 49, 49 44 Z" fill="#e0c5af"/>
        <path d="M45 31 C46 13, 74 13, 75 31 C71 21, 49 21, 45 31 Z" fill="#2b211a"/>
        <circle cx="54.5" cy="34" r="3.6" stroke="#c8c2b4" stroke-width="1.1"/>
        <circle cx="65.5" cy="34" r="3.6" stroke="#c8c2b4" stroke-width="1.1"/>
        <line x1="58.1" y1="34" x2="61.9" y2="34" stroke="#c8c2b4" stroke-width="1"/>
        <circle cx="54.5" cy="34" r="1.2" fill="#221e1a"/><circle cx="65.5" cy="34" r="1.2" fill="#221e1a"/>
      </svg>`;

    case 'elena':
      // Agile explorer female in weathered olive-gray waxed jacket, henley, cargo pants & brown boots
      return `<svg class="ff-char-svg" viewBox="0 0 120 232" fill="none" xmlns="http://www.w3.org/2000/svg">
        ${glowDef}
        <!-- Auburn hair tied back -->
        <path d="M46 28 C44 40, 44 50, 48 58 L72 58 C76 50, 76 40, 74 28 Z" fill="#3a2118"/>
        <!-- Dark cargo pants -->
        <path d="M46 136 L43 210 L55 210 L58 148 Z" fill="#222320" stroke="#3c3f36" stroke-width="1"/>
        <path d="M74 136 L77 210 L65 210 L62 148 Z" fill="#222320" stroke="#3c3f36" stroke-width="1"/>
        <!-- Cargo pockets -->
        <rect x="43" y="160" width="7" height="12" rx="1" fill="#2b2d28" stroke="#505446" stroke-width="0.8"/>
        <rect x="70" y="160" width="7" height="12" rx="1" fill="#2b2d28" stroke="#505446" stroke-width="0.8"/>
        <!-- Dark brown lace-up boots -->
        <path d="M40 208 L56 208 L56 220 L38 220 Z" fill="#291a12"/>
        <path d="M64 208 L80 208 L82 220 L64 220 Z" fill="#291a12"/>
        <!-- Olive-gray waxed field jacket -->
        <path d="M39 63 C41 54, 50 52, 60 52 C70 52, 79 54, 81 63 L81 136 L39 136 Z" fill="#383d32" stroke="${g}" stroke-opacity="0.55" stroke-width="1.2"/>
        <!-- Gray henley shirt & pendant -->
        <path d="M52 53 L68 53 L65 92 L55 92 Z" fill="#5b5c58"/>
        <circle cx="60" cy="70" r="2.2" fill="#e0d0a0"/>
        <!-- Utility belt & pouch -->
        <rect x="39" y="118" width="42" height="5" fill="#4f3520"/>
        <rect x="42" y="121" width="9" height="10" rx="1" fill="#634228"/>
        <!-- Arms -->
        <path d="M39 63 L29 122 L38 124 L46 80 Z" fill="#383d32" stroke="#525949" stroke-width="0.9"/>
        <path d="M81 63 L91 120 L82 122 L74 80 Z" fill="#383d32" stroke="#525949" stroke-width="0.9"/>
        <rect x="22" y="124" width="11" height="15" rx="2" fill="#1b1a16" stroke="#ffca57" stroke-width="1.1"/>
        <circle cx="27.5" cy="131.5" r="3.6" fill="#ffdf7a"/>
        <path d="M85 118 L100 115 L101 120 L89 123 L88 129 L84 129 Z" fill="#8b97a8"/>
        <!-- Face -->
        <path d="M49 29 C49 18, 71 18, 71 29 L69 42 C65 46, 55 46, 51 42 Z" fill="#e4c8b0"/>
        <path d="M46 30 C47 14, 73 14, 74 30 C69 21, 51 21, 46 30 Z" fill="#3a2118"/>
        <circle cx="55" cy="33" r="1.4" fill="#241a16"/><circle cx="65" cy="33" r="1.4" fill="#241a16"/>
        <path d="M57 39 Q60 41 63 39" stroke="#a66c60" stroke-width="1.2" stroke-linecap="round"/>
      </svg>`;

    case 'julian_vance':
    default:
      // Alex: athletic male in olive canvas zip jacket over charcoal tee, brown belt, dark navy chinos & brown boots
      return `<svg class="ff-char-svg" viewBox="0 0 120 234" fill="none" xmlns="http://www.w3.org/2000/svg">
        ${glowDef}
        <!-- Dark navy chinos -->
        <path d="M45 138 L42 211 L54 211 L58 150 Z" fill="#1a2230" stroke="#313f57" stroke-width="1"/>
        <path d="M75 138 L78 211 L66 211 L62 150 Z" fill="#1a2230" stroke="#313f57" stroke-width="1"/>
        <!-- Brown lace-up leather boots -->
        <path d="M39 209 L55 209 L56 220 L37 220 Z" fill="#3b2618"/>
        <path d="M65 209 L81 209 L83 220 L64 220 Z" fill="#3b2618"/>
        <!-- Olive canvas zip jacket -->
        <path d="M35 64 C37 54, 48 51, 60 51 C72 51, 83 54, 85 64 L84 140 L36 140 Z" fill="#363c2f" stroke="${g}" stroke-opacity="0.55" stroke-width="1.3"/>
        <!-- Charcoal crewneck tee -->
        <path d="M51 53 L69 53 L67 132 L53 132 Z" fill="#232528"/>
        <!-- Brown leather belt & buckle -->
        <rect x="37" y="132" width="46" height="5" fill="#593a21"/>
        <rect x="57" y="132" width="6" height="5" fill="#d4b37a"/>
        <!-- Arms -->
        <path d="M35 64 L25 126 L36 128 L44 82 Z" fill="#363c2f" stroke="#4f5745" stroke-width="1"/>
        <path d="M85 64 L95 122 L84 125 L76 82 Z" fill="#363c2f" stroke="#4f5745" stroke-width="1"/>
        <!-- Lantern & revolver -->
        <rect x="20" y="128" width="12" height="17" rx="2" fill="#1b1c20" stroke="#ffca57" stroke-width="1.2"/>
        <circle cx="26" cy="136.5" r="4" fill="#ffdf7a"/>
        <path d="M88 122 L104 119 L105 124 L92 127 L91 133 L87 133 Z" fill="#8b97a8"/>
        <!-- Face & short swept brown hair -->
        <path d="M47 30 C47 18, 73 18, 73 30 L71 43 C66 48, 54 48, 49 43 Z" fill="#e0c3ab"/>
        <path d="M45 31 C46 13, 74 13, 75 31 C70 21, 51 20, 45 31 Z" fill="#241913"/>
        <circle cx="55" cy="34" r="1.4" fill="#1d2228"/><circle cx="65" cy="34" r="1.4" fill="#1d2228"/>
      </svg>`;
  }
}

function renderWatcherSvg(): string {
  return `
    <svg class="ff-char-svg ff-watcher-svg" viewBox="0 0 130 245" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="watcherAura" cx="50%" cy="48%" r="50%">
          <stop offset="0%" stop-color="#ff2e3b" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#ff2e3b" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <ellipse cx="65" cy="122" rx="56" ry="102" fill="url(#watcherAura)"/>
      <path d="M65 20 C35 30, 22 72, 18 222 L38 206 L52 228 L65 202 L78 228 L92 206 L112 222 C108 72, 95 30, 65 20 Z" fill="#0d0507" stroke="#b81d2b" stroke-width="1.6" stroke-opacity="0.75"/>
      <path d="M40 90 Q65 110 90 90" stroke="#ff3b4a" stroke-opacity="0.35" stroke-width="1.5"/>
      <path d="M36 122 Q65 142 94 122" stroke="#ff3b4a" stroke-opacity="0.28" stroke-width="1.4"/>
      <path d="M32 154 Q65 174 98 154" stroke="#ff3b4a" stroke-opacity="0.22" stroke-width="1.3"/>
      <ellipse cx="65" cy="48" rx="18" ry="22" fill="#050203"/>
      <ellipse cx="58" cy="46" rx="4.2" ry="2.2" fill="#ff3b4a"/>
      <ellipse cx="72" cy="46" rx="4.2" ry="2.2" fill="#ff3b4a"/>
      <circle cx="58" cy="46" r="6" fill="#ff2e3b" opacity="0.25"/>
      <circle cx="72" cy="46" r="6" fill="#ff2e3b" opacity="0.25"/>
      <polygon points="65,4 70,18 60,18" fill="#ff3b4a" opacity="0.75"/>
      <polygon points="44,14 52,24 41,25" fill="#d92434" opacity="0.6"/>
      <polygon points="86,14 89,25 78,24" fill="#d92434" opacity="0.6"/>
    </svg>`;
}

function renderCharacterPicker(selectedId: CharacterId, compact = false): string {
  const buttons = CHARACTER_LIST.map((c) => {
    const active = c.id === selectedId;
    return `
      <button
        type="button"
        class="char-picker-btn ${active ? 'active' : ''}"
        data-select-char="${escapeHtml(c.id)}"
        aria-pressed="${active ? 'true' : 'false'}"
        style="--char-accent:${c.accentHex};"
        title="${escapeHtml(c.name)} (${c.age} YRS) — ${escapeHtml(c.title)}"
      >
        <img
          src="${import.meta.env.BASE_URL}${c.portraitUrl}"
          alt="${escapeHtml(c.name)}"
          class="char-picker-thumb"
          loading="lazy"
        />
        <span class="char-picker-meta">
          <span class="char-picker-name">${escapeHtml(c.name.split(' ')[0])}</span>
          <span class="char-picker-age">${c.age} YRS</span>
        </span>
      </button>`;
  }).join('');

  return `<div class="char-picker-row ${compact ? 'compact' : ''}" role="group" aria-label="Select Investigator">${buttons}</div>`;
}

function renderSelectedCharacterSummary(charDef: ReturnType<typeof getCharacterDef>): string {
  return `
    <div class="char-selected-summary" style="--char-accent:${charDef.accentHex};">
      <div class="char-selected-summary-row">
        <span class="char-selected-dot" aria-hidden="true"></span>
        <span class="char-selected-text">
          Selected: <strong>${escapeHtml(charDef.name)}</strong> (${charDef.age} YRS) · ${escapeHtml(charDef.perkName)}
        </span>
      </div>
      <div class="char-selected-hint">Click any character to inspect &amp; choose</div>
    </div>
  `;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[c] ?? c;
  });
}
