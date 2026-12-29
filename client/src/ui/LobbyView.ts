import type { ChatMessage, Difficulty, LeaderboardEntry, MatchMutators, RoomSnapshot } from '@tether/shared';
import type { AchievementItem, LoreNoteItem, OpenRoomInfo } from '../net/socket.js';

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
}

export class LobbyView {
  private authMode: 'guest' | 'login' | 'register' = 'guest';

  public renderAuth(root: HTMLElement, error: string, handlers: LobbyHandlers): void {
    const mode = this.authMode;
    const formHtml =
      mode === 'guest'
        ? `
          <div class="row">
            <input id="username-input" placeholder="Enter investigator name..." maxlength="18" />
            <button id="login-btn" class="primary">Play</button>
          </div>`
        : mode === 'login'
          ? `
          <div class="row"><input id="email-input" type="email" placeholder="Email" /></div>
          <div class="row"><input id="pw-input" type="password" placeholder="Password" /></div>
          <div class="row"><button id="login-email-btn" class="primary" style="flex:1;">Sign In</button></div>`
          : `
          <div class="row"><input id="reg-user-input" placeholder="Investigator name" maxlength="18" /></div>
          <div class="row"><input id="reg-email-input" type="email" placeholder="Email" /></div>
          <div class="row"><input id="reg-pw-input" type="password" placeholder="Password (6+ chars)" /></div>
          <div class="row"><button id="reg-btn" class="primary" style="flex:1;">Create Account</button></div>`;

    root.innerHTML = `
      <div class="screen">
        <div class="card">
          <div class="title">The Tether</div>
          <div class="subtitle">2–4 Player Astral Projection Horror</div>
          <div class="row" style="justify-content:center; margin-bottom:14px;">
            <button id="tab-guest" class="${mode === 'guest' ? 'primary' : ''}" style="padding:6px 12px; font-size:0.8rem;">Guest</button>
            <button id="tab-login" class="${mode === 'login' ? 'primary' : ''}" style="padding:6px 12px; font-size:0.8rem;">Sign In</button>
            <button id="tab-reg" class="${mode === 'register' ? 'primary' : ''}" style="padding:6px 12px; font-size:0.8rem;">Register</button>
          </div>
          ${formHtml}
          <div class="error-msg">${escapeHtml(error)}</div>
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
    activeTab: 'lobbies' | 'journal' | 'achievements',
    error: string,
    handlers: LobbyHandlers,
  ): void {
    const unlockedAch = new Set(achievements.map((a) => a.achievementId));
    const achHtml = ACHIEVEMENT_CATALOG.map((a) => {
      const done = unlockedAch.has(a.id);
      return `
        <li>
          <div style="width:100%; display:flex; justify-content:space-between; align-items:center;">
            <div>
              <strong style="color:${done ? '#7be69b' : '#b2aab8'}">${escapeHtml(a.title)}</strong>
              <div style="font-size:0.78rem; color:#888;">${escapeHtml(a.desc)}</div>
            </div>
            <span style="font-size:0.75rem; color:${done ? '#7be69b' : '#666'}">${done ? 'UNLOCKED' : 'LOCKED'}</span>
          </div>
        </li>`;
    }).join('');
    const rows = leaderboard
      .map(
        (e, i) => `
        <tr>
          <td>#${i + 1}</td>
          <td>${escapeHtml(e.username)}</td>
          <td>${e.matchesWon}/${e.matchesPlayed}</td>
          <td>${e.totalRelics}</td>
          <td>${e.fastestEscapeSec !== null ? `${e.fastestEscapeSec}s` : '—'}</td>
        </tr>`,
      )
      .join('');

    const openRoomsHtml = openRooms.length
      ? openRooms
          .map(
            (r) => `
          <li>
            <span><strong>${escapeHtml(r.roomCode)}</strong> · ${r.difficulty} (${r.playerCount}/${r.maxPlayers})</span>
            <button data-join-code="${escapeHtml(r.roomCode)}" style="padding:4px 10px; font-size:0.78rem;">Join</button>
          </li>`,
          )
          .join('')
      : '<li style="color:#888; justify-content:center;">No open lobbies right now — create one above.</li>';

    const journalHtml = loreNotes
      .map(
        (n) => `
        <li>
          <div style="width:100%;">
            <div style="display:flex; justify-content:space-between;">
              <strong>${escapeHtml(n.title)}</strong>
              <span style="color:#9893a3; font-size:0.78rem;">${escapeHtml(n.room)}</span>
            </div>
            <div style="font-size:0.8rem; color:${n.unlocked ? '#d8d2d0' : '#777'}; margin-top:3px;">
              ${escapeHtml(n.body)}
            </div>
          </div>
        </li>`,
      )
      .join('');

    root.innerHTML = `
      <div class="screen">
        <div class="card">
          <div class="title">The Tether</div>
          <div class="subtitle">Signed in as <strong>${escapeHtml(username)}</strong></div>

          <div class="row">
            <select id="diff-select">
              <option value="normal">Difficulty: Normal</option>
              <option value="nightmare">Difficulty: Nightmare</option>
            </select>
            <button id="create-btn" class="primary">Create Room</button>
          </div>

          <div class="row">
            <input id="code-input" placeholder="Room Code (e.g. K9X4M2)" maxlength="6" style="text-transform:uppercase" />
            <button id="join-btn">Join Room</button>
          </div>

          <div class="error-msg">${escapeHtml(error)}</div>

          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:12px;">
            <span style="font-size:0.82rem; color:#c8c2cc; letter-spacing:0.08em; text-transform:uppercase;">
              ${activeTab === 'journal' ? 'Lore Journal' : activeTab === 'achievements' ? `Achievements (${unlockedAch.size}/${ACHIEVEMENT_CATALOG.length})` : 'Open Lobbies & Leaderboard'}
            </span>
            <div style="display:flex; gap:5px;">
              <button id="tab-lobbies" class="${activeTab === 'lobbies' ? 'primary' : ''}" style="padding:4px 8px; font-size:0.74rem;">Lobbies</button>
              <button id="tab-journal" class="${activeTab === 'journal' ? 'primary' : ''}" style="padding:4px 8px; font-size:0.74rem;">Lore</button>
              <button id="tab-ach" class="${activeTab === 'achievements' ? 'primary' : ''}" style="padding:4px 8px; font-size:0.74rem;">Badges</button>
              <button id="refresh-lb-btn" style="padding:4px 8px; font-size:0.74rem;">↻</button>
            </div>
          </div>

          ${
            activeTab === 'journal'
              ? `<ul class="player-list" style="max-height:220px; overflow-y:auto;">${journalHtml}</ul>`
              : activeTab === 'achievements'
                ? `<ul class="player-list" style="max-height:220px; overflow-y:auto;">${achHtml}</ul>`
                : `
                <ul class="player-list" style="margin-top:8px;">${openRoomsHtml}</ul>
                <table class="leaderboard-table">
                  <thead>
                    <tr><th>#</th><th>Investigator</th><th>W/P</th><th>Relics</th><th>Best</th></tr>
                  </thead>
                  <tbody>
                    ${rows || '<tr><td colspan="5" style="color:#888">No escapes recorded yet.</td></tr>'}
                  </tbody>
                </table>
              `
          }
        </div>
      </div>
    `;

    root.querySelector('#create-btn')?.addEventListener('click', () => {
      const diff = (root.querySelector('#diff-select') as HTMLSelectElement).value as Difficulty;
      handlers.onCreateRoom(diff);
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

    const listHtml = snapshot.players
      .map(
        (p) => `
        <li>
          <span>${escapeHtml(p.username)} ${p.userId === snapshot.hostId ? '👑' : ''} <span style="color:${p.role === 'watcher' ? '#ff6b6b' : '#8aa2ff'}; font-size:0.78rem;">[${p.role === 'watcher' ? 'WATCHER' : 'INVESTIGATOR'}]</span></span>
          <span style="display:flex; align-items:center; gap:8px;">
            <span style="color:${p.ready ? '#6ce08e' : '#a8a0b0'}">${p.ready ? 'READY' : 'WAITING'}</span>
            ${isHost && p.userId !== myUserId ? `<button data-kick="${escapeHtml(p.userId)}" style="padding:2px 7px; font-size:0.7rem;">Kick</button>` : ''}
          </span>
        </li>`,
      )
      .join('');

    const chatHtml = lobbyChat
      .slice(-5)
      .map((m) => `<div style="font-size:0.78rem; padding:2px 0;"><strong>${escapeHtml(m.username)}:</strong> ${escapeHtml(m.text)}</div>`)
      .join('');

    const m = snapshot.mutators;

    root.innerHTML = `
      <div class="screen">
        <div class="card">
          <div class="title" style="font-size:1.7rem;">Seance Lobby</div>
          <div class="subtitle">Share this code with up to 4 investigators</div>
          <div style="text-align:center; margin-bottom:14px; display:flex; align-items:center; justify-content:center; gap:10px;">
            <span class="room-code-badge">${escapeHtml(snapshot.roomCode)}</span>
            <button id="copy-invite-btn" style="padding:7px 12px; font-size:0.8rem;">Copy Invite</button>
          </div>

          <ul class="player-list">${listHtml}</ul>

          <div style="display:flex; gap:12px; justify-content:center; font-size:0.78rem; margin-bottom:10px; flex-wrap:wrap;">
            <label><input type="checkbox" id="mut-pitch" ${m.pitchBlack ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> Pitch Black</label>
            <label><input type="checkbox" id="mut-nobell" ${m.noRecallBell ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> No Recall Bell</label>
            <label><input type="checkbox" id="mut-onelife" ${m.oneLife ? 'checked' : ''} ${isHost ? '' : 'disabled'} /> One Life</label>
          </div>

          <div style="background:rgba(0,0,0,0.28); border:1px solid rgba(255,255,255,0.08); border-radius:8px; padding:8px; margin-bottom:10px;">
            <div style="min-height:42px; max-height:80px; overflow-y:auto;">${chatHtml || '<div style="font-size:0.75rem; color:#777;">Lobby chat...</div>'}</div>
            <div class="row" style="margin:6px 0 0;">
              <input id="lobby-chat-in" placeholder="Say hi..." maxlength="160" style="padding:6px 8px; font-size:0.8rem;" />
              <button id="lobby-chat-send" style="padding:6px 10px; font-size:0.8rem;">Send</button>
            </div>
          </div>

          <div class="row" style="justify-content:center; flex-wrap:wrap;">
            <button id="role-btn">${me?.role === 'watcher' ? 'Play Investigator' : 'Play The Watcher (1v4)'}</button>
            <button id="ready-btn">${me?.ready ? 'Unready' : 'Ready Up'}</button>
            ${isHost ? '<button id="start-btn" class="primary">Enter The House</button>' : ''}
            <button id="leave-btn">Leave</button>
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
      const url = `${window.location.origin}/?room=${snapshot.roomCode}`;
      try {
        await navigator.clipboard.writeText(url);
        (e.currentTarget as HTMLButtonElement).textContent = 'Copied!';
      } catch {
        (e.currentTarget as HTMLButtonElement).textContent = url;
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
