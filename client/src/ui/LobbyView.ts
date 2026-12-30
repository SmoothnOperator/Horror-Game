import type { ChatMessage, Difficulty, LeaderboardEntry, MatchMutators, RoomSnapshot } from '@tether/shared';
import type { AchievementItem, LoreNoteItem, OpenRoomInfo, ServerHealth } from '../net/socket.js';

const ACHIEVEMENT_CATALOG: Array<{ id: string; title: string; desc: string }> = [
  { id: 'first_escape', title: 'First Escape', desc: 'Anchor all 3 relics and survive.' },
  { id: 'speedrunner', title: 'Speedrunner', desc: 'Escape the house in under 90 seconds.' },
  { id: 'keeper_of_the_bell', title: 'Keeper of the Bell', desc: 'Rescue a teammate with the Recall Bell.' },
  { id: 'relic_hunter', title: 'Relic Hunter', desc: 'Collect 2 or more relics in one match.' },
  { id: 'iron_nerves', title: 'Iron Nerves', desc: 'Escape with 60% or more sanity remaining.' },
];

export interface LobbyHandlers {
  onLogin: (username: string) => void;
  onRegister: (username: string, email: string, password: string) => void;
  onLoginEmail: (email: string, password: string) => void;
  onCreateRoom: (difficulty: Difficulty) => void;
  onQuickPlay: (difficulty: Difficulty) => void;
  onJoinRoom: (code: string) => void;
  onToggleReady: (ready: boolean) => void;
  onToggleRole: (role: 'investigator' | 'watcher') => void;
  onKickPlayer: (targetUserId: string) => void;
  onSetMutators: (mutators: Partial<MatchMutators>) => void;
  onSendLobbyChat: (text: string) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onRefreshLeaderboard: () => void;
  onSetTab: (tab: 'lobbies' | 'journal' | 'achievements') => void;
  onSignOut: () => void;
}

export class LobbyView {
  private authMode: 'guest' | 'login' | 'register' = 'guest';

  public renderAuth(root: HTMLElement, error: string, handlers: LobbyHandlers): void {
    const mode = this.authMode;
    const formHtml =
      mode === 'guest'
        ? `
          <div class="row">
            <input id="username-input" placeholder="Investigator name..." maxlength="18" />
          </div>
          <div class="row"><button id="login-btn" class="primary" style="flex:1; padding:12px;">Enter The House</button></div>`
        : mode === 'login'
          ? `
          <div class="row"><input id="email-input" type="email" placeholder="Email" /></div>
          <div class="row"><input id="pw-input" type="password" placeholder="Password" /></div>
          <div class="row"><button id="login-email-btn" class="primary" style="flex:1; padding:12px;">Sign In</button></div>`
          : `
          <div class="row"><input id="reg-user-input" placeholder="Investigator name" maxlength="18" /></div>
          <div class="row"><input id="reg-email-input" type="email" placeholder="Email" /></div>
          <div class="row"><input id="reg-pw-input" type="password" placeholder="Password (6+ chars)" /></div>
          <div class="row"><button id="reg-btn" class="primary" style="flex:1; padding:12px;">Create Account</button></div>`;

    root.innerHTML = `
      <div class="auth-screen">
        <div class="auth-panel">
          <div class="hero-title" data-text="THE TETHER">The Tether</div>
          <div class="hero-sub">Astral Projection Horror</div>

          <div class="row" style="margin-bottom:14px;">
            <button id="tab-guest" class="${mode === 'guest' ? 'primary' : ''}" style="flex:1; padding:7px; font-size:0.78rem;">Guest</button>
            <button id="tab-login" class="${mode === 'login' ? 'primary' : ''}" style="flex:1; padding:7px; font-size:0.78rem;">Sign In</button>
            <button id="tab-reg" class="${mode === 'register' ? 'primary' : ''}" style="flex:1; padding:7px; font-size:0.78rem;">Register</button>
          </div>

          ${formHtml}
          <div class="error-msg">${escapeHtml(error)}</div>

          <div style="display:flex; justify-content:space-between; margin-top:16px; font-size:0.72rem; color:var(--muted); font-family:var(--font-mono);">
            <span><span style="color:var(--ok);">●</span> 2–4 Player Co-op &amp; 1v4</span>
            <span>v0.1.0</span>
          </div>
        </div>
      </div>
    `;

    root.querySelector('#tab-guest')?.addEventListener('click', () => {
      this.authMode = 'guest';
      this.renderAuth(root, '', handlers);
    });
    root.querySelector('#tab-login')?.addEventListener('click', () => {
      this.authMode = 'login';
      this.renderAuth(root, '', handlers);
    });
    root.querySelector('#tab-reg')?.addEventListener('click', () => {
      this.authMode = 'register';
      this.renderAuth(root, '', handlers);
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
  }

  public renderHome(
    root: HTMLElement,
    username: string,
    leaderboard: LeaderboardEntry[],
    openRooms: OpenRoomInfo[],
    loreNotes: LoreNoteItem[],
    achievements: AchievementItem[],
    serverHealth: ServerHealth | null,
    activeTab: 'lobbies' | 'journal' | 'achievements',
    error: string,
    handlers: LobbyHandlers,
  ): void {
    const unlockedAch = new Set(achievements.map((a) => a.achievementId));
    const myStats = leaderboard.find((e) => e.username === username);
    const estLevel = 1 + Math.floor(((myStats?.matchesWon ?? 0) * 160 + (myStats?.totalRelics ?? 0) * 35) / 250);

    const rows = leaderboard
      .map(
        (e, i) => `
        <tr class="${e.username === username ? 'lb-me' : ''}">
          <td style="font-family:var(--font-mono); color:var(--muted);">#${i + 1}</td>
          <td>${escapeHtml(e.username)} ${e.username === username ? '<span style="color:#ff8f8f; font-size:0.65rem; letter-spacing:0.1em;">[YOU]</span>' : ''}</td>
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
            <span><strong style="font-family:var(--font-mono);">${escapeHtml(r.roomCode)}</strong> · ${r.difficulty} (${r.playerCount}/${r.maxPlayers})</span>
            <button data-join-code="${escapeHtml(r.roomCode)}" style="padding:4px 10px; font-size:0.76rem;">Join</button>
          </li>`,
          )
          .join('')
      : '<li style="color:var(--muted); justify-content:center;">No open lobbies right now — create one on the left.</li>';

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
            <div class="title" style="font-size:1.55rem;">The Tether</div>
            <div class="subtitle" style="margin-bottom:0;">Investigator: <strong style="color:#fff;">${escapeHtml(username)}</strong></div>
          </div>

          <div style="border-top:1px solid var(--hairline); padding-top:14px;">
            <select id="diff-select" style="width:100%; margin-bottom:8px;">
              <option value="story">Mode: Story (Forgiving)</option>
              <option value="normal" selected>Mode: Normal (Balanced)</option>
              <option value="hard">Mode: Hard (Faster Hunts)</option>
              <option value="nightmare">Mode: Nightmare (Relentless)</option>
              <option value="insanity">Mode: Insanity (Dark + No Bell)</option>
              <option value="endless">Mode: Endless Haunt (2× Drain)</option>
            </select>
            <button id="create-btn" class="primary" style="width:100%; padding:11px; margin-bottom:6px;">Create Room</button>
            <button id="quickplay-btn" style="width:100%; padding:9px;">Quick Play</button>
          </div>

          <div class="row" style="margin-bottom:0;">
            <input id="code-input" placeholder="Code" maxlength="6" style="text-transform:uppercase; font-family:var(--font-mono);" />
            <button id="join-btn">Join</button>
          </div>

          <div style="border-top:1px solid var(--hairline); padding-top:12px; display:flex; flex-direction:column; gap:6px;">
            <button id="tab-lobbies" class="nav-btn ${activeTab === 'lobbies' ? 'active' : ''}">Open Lobbies &amp; Ranks</button>
            <button id="tab-journal" class="nav-btn ${activeTab === 'journal' ? 'active' : ''}">Lore Journal</button>
            <button id="tab-ach" class="nav-btn ${activeTab === 'achievements' ? 'active' : ''}">Badges (${unlockedAch.size}/${ACHIEVEMENT_CATALOG.length})</button>
            <button id="refresh-lb-btn" class="nav-btn">↻ Refresh Data</button>
            <button id="signout-btn" class="nav-btn" style="color:#ff9494;">Sign Out</button>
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

          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <span style="font-family:var(--font-display); font-size:1.15rem; letter-spacing:0.12em;">
              ${activeTab === 'journal' ? 'Lore Journal' : activeTab === 'achievements' ? 'Investigator Badges' : 'Open Lobbies & Leaderboard'}
            </span>
          </div>

          ${
            activeTab === 'journal'
              ? `<ul class="player-list" style="flex:1;">${journalHtml}</ul>`
              : activeTab === 'achievements'
                ? `<ul class="player-list" style="flex:1;">${achHtml}</ul>`
                : `
                <ul class="player-list">${openRoomsHtml}</ul>
                <div style="overflow-y:auto; flex:1; margin-top:10px;">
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
                    <div style="font-size:0.64rem; color:var(--accent-bright); letter-spacing:0.14em; text-transform:uppercase;">Daily Challenge</div>
                    <div style="margin-top:2px;">Anchor 3 relics inside <em>The Veil</em> and escape alive</div>
                  </div>
                  <span style="font-family:var(--font-mono); color:var(--warn);">+120 XP</span>
                </div>
              `
          }
        </section>
      </div>
    `;

    root.querySelector('#create-btn')?.addEventListener('click', () => {
      const diff = (root.querySelector('#diff-select') as HTMLSelectElement).value as Difficulty;
      handlers.onCreateRoom(diff);
    });
    root.querySelector('#quickplay-btn')?.addEventListener('click', () => {
      const diff = (root.querySelector('#diff-select') as HTMLSelectElement).value as Difficulty;
      handlers.onQuickPlay(diff);
    });
    root.querySelector('#join-btn')?.addEventListener('click', () => {
      const code = (root.querySelector('#code-input') as HTMLInputElement).value.trim().toUpperCase();
      handlers.onJoinRoom(code);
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
    root.querySelector('#signout-btn')?.addEventListener('click', () => {
      handlers.onSignOut();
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
      return `
        <div class="slot-card ${isWatcher ? 'watcher' : ''}">
          <div>
            <div style="font-weight:600;">${escapeHtml(p.username)} ${p.userId === snapshot.hostId ? '👑' : ''}</div>
            <div style="font-size:0.72rem; font-family:var(--font-mono); color:${isWatcher ? '#ff7c7c' : 'var(--accent-veil)'};">
              ${isWatcher ? 'THE WATCHER (1v4)' : 'INVESTIGATOR'}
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

          <div style="display:flex; gap:14px; font-size:0.78rem; margin-bottom:10px; flex-wrap:wrap; color:var(--muted);">
            <label><input type="checkbox" id="mut-pitch" ${m.pitchBlack ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> Pitch Black</label>
            <label><input type="checkbox" id="mut-nobell" ${m.noRecallBell ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> No Recall Bell</label>
            <label><input type="checkbox" id="mut-onelife" ${m.oneLife ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> One Life</label>
          </div>

          <div style="background:rgba(0,0,0,0.3); border:1px solid var(--hairline); border-radius:8px; padding:8px; margin-bottom:12px;">
            <div style="min-height:40px; max-height:76px; overflow-y:auto;">${chatHtml || '<div style="font-size:0.75rem; color:#666;">Lobby chat...</div>'}</div>
            <div class="row" style="margin:6px 0 0;">
              <input id="lobby-chat-in" placeholder="Message lobby..." maxlength="160" style="padding:6px 8px; font-size:0.8rem;" />
              <button id="lobby-chat-send" style="padding:6px 12px; font-size:0.8rem;">Send</button>
            </div>
          </div>

          <div class="row" style="justify-content:flex-end; margin-bottom:0; flex-wrap:wrap;">
            <button id="role-btn">${me?.role === 'watcher' ? 'Switch to Investigator' : 'Play The Watcher (1v4)'}</button>
            <button id="ready-btn">${me?.ready ? 'Unready' : 'Ready Up'}</button>
            ${isHost ? '<button id="start-btn" class="primary">Enter The House</button>' : ''}
          </div>
          <div class="error-msg">${escapeHtml(error)}</div>
        </div>
      </div>
    `;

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
