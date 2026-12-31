import {
  CHARACTER_LIST,
  DEFAULT_CHARACTER_ID,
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
}

export class LobbyView {
  private authMode: 'guest' | 'login' | 'register' = 'login';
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
            <button id="quickplay-btn" style="width:100%; padding:9px;">Quick Play</button>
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
  ): void {
    const me = snapshot.players.find((p) => p.userId === myUserId);
    const isHost = snapshot.hostId === myUserId;

    const slotsHtml = Array.from({ length: 4 }, (_, idx) => {
      const p = snapshot.players[idx];
      if (!p) return `<div class="slot-card empty">Waiting for Investigator...</div>`;
      const isWatcher = p.role === 'watcher';
      const pChar = getCharacterDef(p.characterId);
      return `
        <div class="slot-card ${isWatcher ? 'watcher' : ''}">
          <div>
            <div style="font-weight:600;">${escapeHtml(p.username)} ${p.userId === snapshot.hostId ? '👑' : ''}</div>
            <div style="font-size:0.70rem; font-family:var(--font-mono); color:${isWatcher ? '#ff7c7c' : 'var(--accent-veil)'};">
              ${isWatcher ? 'THE WATCHER (1v4)' : `${escapeHtml(pChar.name.toUpperCase())} (${pChar.age}) · ${escapeHtml(pChar.perkName.toUpperCase())}`}
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:0.72rem; font-family:var(--font-mono); color:${p.ready ? 'var(--ok)' : 'var(--muted)'};">
              ${p.ready ? 'READY' : 'WAIT'}
            </span>
            ${isHost && p.userId !== myUserId ? `<button data-kick="${escapeHtml(p.userId)}" style="padding:3px 7px; font-size:0.7rem;">Kick</button>` : ''}
          </div>
        </div>
      `;
    }).join('');

    const myChar = getCharacterDef(me?.characterId);

    const chatHtml = lobbyChat
      .slice(-5)
      .map((m) => `<div style="font-size:0.78rem; padding:2px 0;"><strong>${escapeHtml(m.username)}:</strong> ${escapeHtml(m.text)}</div>`)
      .join('');

    const m = snapshot.mutators;

    root.innerHTML = `
      <div class="screen">
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <div class="title" style="font-size:1.55rem;">Seance Lobby</div>
              <div class="subtitle" style="margin-bottom:0;">Difficulty: ${snapshot.difficulty.toUpperCase()}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="room-code-badge">${escapeHtml(snapshot.roomCode)}</span>
              <button id="copy-invite-btn" style="padding:7px 11px; font-size:0.78rem;">Copy Invite</button>
              <button id="leave-btn" style="padding:7px 11px; font-size:0.78rem;">Leave</button>
            </div>
          </div>

          <div class="slots-grid">${slotsHtml}</div>

          ${
            me?.role !== 'watcher'
              ? `<div class="char-lobby-strip" style="--char-accent:${myChar.accentHex};">
                   <div class="char-lobby-strip-head">
                     <div>
                       <strong style="color:#efeae0;">${escapeHtml(myChar.name)} (Age ${myChar.age})</strong>
                       <span style="color:var(--char-accent); font-family:var(--font-mono); font-size:0.68rem; margin-left:6px;">${escapeHtml(myChar.title.toUpperCase())}</span>
                       <div style="font-size:0.72rem; color:var(--muted); margin-top:2px;">
                         Gear: <strong>${escapeHtml(myChar.weaponName)}</strong> [LMB/Space] + Storm Lantern [F] &nbsp;·&nbsp; Perk: <strong style="color:var(--char-accent);">${escapeHtml(myChar.perkName)}</strong> (${escapeHtml(myChar.perkDescription)})
                       </div>
                     </div>
                   </div>
                   ${renderCharacterPicker(myChar.id, true)}
                 </div>`
              : ''
          }

          <div style="display:flex; gap:14px; font-size:0.78rem; margin-bottom:10px; flex-wrap:wrap; color:var(--muted);">
            <label title="Start with house lights off until Breaker Box is flipped"><input type="checkbox" id="mut-pitch" ${m.pitchBlack ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> Pitch Black</label>
            <label title="Disable Recall Bell teammate rescues"><input type="checkbox" id="mut-nobell" ${m.noRecallBell ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> No Recall Bell</label>
            <label title="Downed players cannot be revived"><input type="checkbox" id="mut-onelife" ${m.oneLife ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> One Life</label>
          </div>

          <div style="background:rgba(0,0,0,0.3); border:1px solid var(--line); padding:8px; margin-bottom:12px;">
            <div style="min-height:40px; max-height:76px; overflow-y:auto;">${chatHtml || '<div style="font-size:0.75rem; color:#666;">Lobby chat...</div>'}</div>
            <div class="row" style="margin:6px 0 0;">
              <input id="lobby-chat-in" placeholder="Message lobby..." maxlength="160" style="padding:6px 8px; font-size:0.8rem;" />
              <button id="lobby-chat-send" style="padding:6px 12px; font-size:0.8rem;">Send</button>
            </div>
          </div>

          <div class="row" style="justify-content:space-between; align-items:center; margin-bottom:0; flex-wrap:wrap;">
            <span style="font-size:0.7rem; color:var(--muted);">${isHost ? 'Share code → Ready Up → Start' : 'Waiting for host to start...'}</span>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button id="role-btn" title="Switch between Investigator (co-op) and playable Watcher (1v4)">${me?.role === 'watcher' ? 'Switch to Investigator' : 'Play The Watcher (1v4)'}</button>
              <button id="ready-btn">${me?.ready ? 'Unready' : 'Ready Up'}</button>
              ${isHost ? '<button id="start-btn" class="primary">Enter The House</button>' : ''}
            </div>
          </div>
          <div class="error-msg">${escapeHtml(error)}</div>
        </div>
      </div>
    `;

    root.querySelectorAll('[data-select-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = (btn as HTMLElement).dataset.selectChar as CharacterId | undefined;
        if (cid) {
          this.openCharacterModal(cid, myChar.id, (chosenId) => {
            handlers.onSelectCharacter(chosenId);
          });
        }
      });
    });
    root.querySelectorAll('[data-kick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = (btn as HTMLElement).dataset.kick;
        if (uid) handlers.onKickPlayer(uid);
      });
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
    const chatIn = root.querySelector('#lobby-chat-in') as HTMLInputElement;
    const sendChat = () => {
      const text = chatIn.value.trim();
      if (text) {
        handlers.onSendLobbyChat(text);
        chatIn.value = '';
      }
    };
    root.querySelector('#lobby-chat-send')?.addEventListener('click', sendChat);
    chatIn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendChat();
    });
    root.querySelector('#copy-invite-btn')?.addEventListener('click', async (e) => {
      const url = `${window.location.origin}${window.location.pathname}?room=${snapshot.roomCode}`;
      try {
        await navigator.clipboard.writeText(url);
        (e.currentTarget as HTMLButtonElement).textContent = 'Copied!';
      } catch {
        (e.currentTarget as HTMLButtonElement).textContent = snapshot.roomCode;
      }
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
