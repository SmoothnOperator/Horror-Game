import {
  GAME_CONSTANTS,
  HIDING_SPOTS,
  RECALL_BELL_POS,
  REVOLVER_CONFIG,
  SEANCE_CIRCLE,
  getCharacterDef,
  getRoomName,
  type ChatMessage,
  type RoomSnapshot,
} from '@tether/shared';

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

function distortVeilText(text: string): string {
  return text
    .split('')
    .map((ch, i) => (ch === ' ' ? ' ' : i % 4 === 1 ? '·' : ch))
    .join('');
}

import type { MatchTimelineEvent } from '../net/socket.js';

export class HudView {
  private lastHtml = '';
  private lastRenderAt = 0;
  private lastRealm = '';
  private lastAlive = true;
  private lastAiming = false;
  private lastCamMode: 'first' | 'third' = 'first';

  public renderPlaying(
    root: HTMLElement,
    snapshot: RoomSnapshot,
    myUserId: string,
    alertText: string,
    rttMs: number | null,
    chatMessages: ChatMessage[],
    emfLevel: number,
    isGuest = false,
    lastSavedAt: number | null = null,
    cameraMode: 'first' | 'third' = 'third',
    aiming = false,
    subtitle: { speaker: string; text: string } | null = null,
    isSpeaking = false,
    throttleMs = 85,
  ): void {
    const me = snapshot.players.find((p) => p.userId === myUserId);
    if (!me) return;
    const myChar = getCharacterDef(me.characterId);
    const isReloading = me.reloadingUntilSec > snapshot.elapsedSec;

    // Throttle string-template HUD rebuilds based on device tier (instant on realm/alive/aim/view transitions)
    const now = performance.now();
    const stateFlipped =
      me.realm !== this.lastRealm ||
      me.alive !== this.lastAlive ||
      aiming !== this.lastAiming ||
      cameraMode !== this.lastCamMode;
    if (!stateFlipped && this.lastHtml !== '' && now - this.lastRenderAt < throttleMs) {
      return;
    }
    this.lastRenderAt = now;
    this.lastRealm = me.realm;
    this.lastAlive = me.alive;
    this.lastAiming = aiming;
    this.lastCamMode = cameraMode;

    const roomName = getRoomName(me.x, me.z);
    const distCircle = Math.hypot(SEANCE_CIRCLE.x - me.x, SEANCE_CIRCLE.z - me.z);
    const distBell = Math.hypot(RECALL_BELL_POS.x - me.x, RECALL_BELL_POS.z - me.z);

    let prompt = '';
    if (me.role === 'watcher') {
      prompt = '[1] Shadow Step · [2] Snuff Out Lanterns · [3] Seal Door';
    } else if (!me.alive) {
      prompt = 'Your tether has snapped. Arrow keys cycle spectators.';
    } else if (me.hidingSpotId) {
      prompt = 'HIDDEN — Press [E] to step out of the wardrobe';
    } else if (me.carryingRelicId && distCircle <= GAME_CONSTANTS.SEANCE_RADIUS + 0.8) {
      prompt = '[E] Anchor Relic at the Seance Circle';
    } else if (distCircle <= GAME_CONSTANTS.SEANCE_RADIUS) {
      prompt = me.realm === 'house'
        ? '[Q] Enter The Veil (leave physical body behind)'
        : '[Q] Return to physical body';
    } else if (me.realm === 'house' && distBell <= GAME_CONSTANTS.BELL_RESCUE_RADIUS) {
      prompt = '[R] Ring Recall Bell to pull teammates back';
    } else if (me.realm === 'veil' && !me.carryingRelicId) {
      const nearRelic = snapshot.relics.find(
        (r) => !r.deposited && !r.carrierId && Math.hypot(r.x - me.x, r.z - me.z) <= GAME_CONSTANTS.INTERACT_RADIUS,
      );
      if (nearRelic) prompt = `[E] Take ${nearRelic.label}`;
    } else if (!snapshot.mutators.oneLife && me.role === 'investigator') {
      const downed = snapshot.players.find(
        (p) => p.userId !== me.userId && !p.alive && p.role === 'investigator' && Math.hypot(p.x - me.x, p.z - me.z) <= GAME_CONSTANTS.INTERACT_RADIUS,
      );
      if (downed) prompt = `[E] Revive ${downed.username}`;
    } else if (!prompt) {
      const nearHide = HIDING_SPOTS.find(
        (h) => Math.hypot(h.x - me.x, h.z - me.z) <= GAME_CONSTANTS.INTERACT_RADIUS,
      );
      if (nearHide) prompt = `[E] Hide inside ${nearHide.label}`;
    }

    const realmClass = me.role === 'watcher' ? '' : me.realm === 'veil' ? 'veil' : '';
    const realmLabel =
      me.role === 'watcher'
        ? 'THE WATCHER (1v4)'
        : me.realm === 'veil'
          ? 'THE VEIL'
          : 'PHYSICAL HOUSE';

    const mins = Math.floor(snapshot.elapsedSec / 60);
    const secs = Math.floor(snapshot.elapsedSec % 60);
    const timerStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const teamStripHtml = snapshot.players
      .filter((p) => p.userId !== myUserId)
      .map((p) => {
        const dot = !p.alive ? '#ff5555' : p.realm === 'veil' ? '#5b8cff' : '#6ce08e';
        const tag = !p.alive ? 'DOWN' : p.realm === 'veil' ? 'VEIL' : 'HOUSE';
        return `<div class="hud-pill" style="padding:4px 9px; font-size:0.75rem; display:flex; align-items:center; gap:6px;">
          <span style="width:7px; height:7px; border-radius:50%; background:${dot}; display:inline-block;"></span>
          ${escapeHtml(p.username)} <span style="color:#9893a3">${tag}</span>
        </div>`;
      })
      .join('');

    const emfBars = [1, 2, 3, 4, 5]
      .map((n) => {
        const cls =
          n <= emfLevel
            ? n >= 4
              ? 'on-high'
              : n >= 2
                ? 'on-mid'
                : 'on-low'
            : '';
        return `<span class="emf-led ${cls}" style="height:${4 + n * 2}px;"></span>`;
      })
      .join('');

    const emfWord = emfLevel >= 4 ? 'DANGER' : emfLevel >= 2 ? 'NEAR' : 'SAFE';
    const emfWordColor = emfLevel >= 4 ? '#e05858' : emfLevel >= 2 ? '#d4a44e' : '#68b074';
    const objective =
      me.role === 'watcher'
        ? 'Hunt all investigators before 3 relics are anchored'
        : !me.alive
          ? 'Downed — wait for revive [E] or press Arrow keys to spectate'
          : me.carryingRelicId
            ? 'Bring relic back to Seance Circle [E]'
            : me.realm === 'veil'
              ? `Find relics in The Veil (${snapshot.relicsDeposited}/${snapshot.relicsRequired})`
              : `Enter Seance Circle ahead & press [Q] (${snapshot.relicsDeposited}/${snapshot.relicsRequired})`;

    const html = `
      <div class="hud">
        <div class="hud-top-left">
          <div class="hud-pill ${realmClass}">${realmLabel}</div>
          ${
            me.role === 'investigator'
              ? `<div class="hud-pill" style="border-left-color:#7b9ec4; display:flex; align-items:center; gap:7px;">
                   <span>${escapeHtml(myChar.name.toUpperCase())} (${myChar.age})</span>
                   <span style="color:#9893a3;">· ${cameraMode === 'third' ? '3RD [V]' : '1ST [V]'}</span>
                   ${isSpeaking ? '<span class="speaking-badge">SPEAKING</span>' : ''}
                 </div>`
              : ''
          }
          <div class="hud-pill">${escapeHtml(roomName)}</div>
          <div class="hud-pill" style="border-left-color:#d4a44e; color:#f0e6d2;">${escapeHtml(objective)}</div>
          ${teamStripHtml}
        </div>

        <div class="hud-top-right">
          <div class="hud-pill mono">${timerStr} · RELICS <strong>${snapshot.relicsDeposited}/${snapshot.relicsRequired}</strong></div>
          <div class="hud-pill mono">ROOM ${escapeHtml(snapshot.roomCode)}${rttMs !== null ? ` · ${rttMs}ms` : ''}</div>
          <div class="hud-pill mono" style="color:${isGuest ? '#e0cf9f' : '#a8d1a0'};">
            ${
              isGuest
                ? 'GUEST · UNSAVED'
                : lastSavedAt
                  ? `SAVED ${new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : 'AUTO-SAVE ON'
            }
          </div>
          <div class="hud-pill mono" style="display:flex; align-items:center;">
            EMF <span class="emf-strip">${emfBars}</span>
            <strong style="margin-left:6px; color:${emfWordColor};">${emfWord}</strong>
          </div>
          ${
            me.role === 'investigator'
              ? `<div class="hud-pill mono" style="color:${isReloading ? '#d4a44e' : me.ammoInClip === 0 ? '#e05858' : '#e6e1d7'}; display:flex; align-items:center; gap:6px;">
                   ${
                     isReloading
                       ? `<span>RELOADING CYLINDER... (${me.ammoReserve} RES)</span>`
                       : `<span>SILVER [LMB] <strong>${me.ammoInClip}/${REVOLVER_CONFIG.CLIP_SIZE}</strong> · RES <strong>${me.ammoReserve}</strong> [T]</span>`
                   }
                 </div>`
              : ''
          }
          <div class="hud-pill mono" style="color:${me.battery < 25 ? '#d4a44e' : 'inherit'};">
            SALT [Z] <strong>${me.saltCharges}</strong> · BAT [F] <strong>${me.battery}%</strong>
          </div>
          ${me.carryingRelicId ? '<div class="hud-pill veil">Carrying Relic</div>' : ''}
        </div>

        ${
          chatMessages.length > 0
            ? `<div style="position:absolute; bottom:105px; left:20px; width:260px; display:flex; flex-direction:column; gap:4px; font-size:0.78rem;">
                ${chatMessages
                  .slice(-4)
                  .map((m) => {
                    const crossRealm = m.realm !== me.realm;
                    const displayText = crossRealm ? distortVeilText(m.text) : m.text;
                    return `<div class="hud-pill" style="padding:4px 8px; opacity:${crossRealm ? 0.65 : 0.9};">
                      <strong>${escapeHtml(m.username)}:</strong> ${escapeHtml(displayText)}
                    </div>`;
                  })
                  .join('')}
              </div>`
            : ''
        }

        ${prompt ? `<div class="hud-prompt">${escapeHtml(prompt)}</div>` : ''}
        ${
          subtitle
            ? `<div class="hud-subtitle">
                 <span class="sub-speaker">${escapeHtml(subtitle.speaker)}:</span>
                 <span>"${escapeHtml(subtitle.text)}"</span>
               </div>`
            : ''
        }
        ${
          !me.alive
            ? `<div class="vhs-spectate" aria-hidden="true">
                 <div class="vhs-top">
                   <span class="vhs-rec"><span class="vhs-dot"></span>REC</span>
                   <span class="vhs-cam">CAM 02 · ${timerStr}</span>
                 </div>
                 <div class="vhs-corner tl"></div>
                 <div class="vhs-corner tr"></div>
                 <div class="vhs-corner bl"></div>
                 <div class="vhs-corner br"></div>
                 <div class="vhs-bottom">SIGNAL WEAK · [← / →] SWITCH FEED</div>
               </div>`
            : ''
        }
        <div class="hud-crosshair ${aiming ? 'aiming' : ''}"></div>

        <div class="hud-bars">
          ${
            me.stamina < 99
              ? `<div>
                  <div class="bar-label"><span>Stamina</span><span>${me.stamina}%</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${me.stamina}%; background:#e6b85c;"></div></div>
                </div>`
              : ''
          }
          <div>
            <div class="bar-label"><span>Tether</span><span>${me.tetherIntegrity}%</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${me.tetherIntegrity}%; background:#5b8cff;"></div></div>
          </div>
          <div>
            <div class="bar-label"><span>Sanity</span><span>${me.sanity}%</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${me.sanity}%; background:#d94646;"></div></div>
          </div>
        </div>

        <div class="hud-controls">
          WASD Move · Shift Sprint · C Crouch · Space Jump · V 1st/3rd View<br/>
          LMB/X Shoot · RMB Aim · T Reload · F Lantern · Z Salt<br/>
          E Interact · Q Astral Project · R Recall Bell · G Ping/Talk · Enter Chat
        </div>
      </div>
    `;
    // DOM diffing: only rewrite innerHTML when HUD state actually changes
    if (html !== this.lastHtml) {
      this.lastHtml = html;
      root.innerHTML = html;
    }
  }

  public renderEnded(
    root: HTMLElement,
    snapshot: RoomSnapshot,
    timeline: MatchTimelineEvent[],
    onRematch: () => void,
    onReturnLobby: () => void,
  ): void {
    this.lastHtml = '';
    const won = snapshot.outcome === 'escaped';
    const scoreboardHtml = `
      <table class="leaderboard-table" style="margin:12px 0; text-align:left;">
        <thead>
          <tr><th>Investigator</th><th>Role</th><th>Status</th><th>Relics</th><th>Rescues</th><th>Sanity</th></tr>
        </thead>
        <tbody>
          ${snapshot.players
            .map(
              (p) => `<tr>
                <td>${escapeHtml(p.username)}</td>
                <td>${p.role === 'watcher' ? 'WATCHER' : 'INV'}</td>
                <td style="color:${p.alive ? 'var(--ok)' : '#e06666'};">${p.alive ? 'ALIVE' : 'DOWN'}</td>
                <td>${p.relicsCollected}</td>
                <td>${p.rescues}</td>
                <td>${p.sanity}%</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    `;

    const timelineHtml = timeline.length
      ? `<div class="replay-timeline">
          <div class="replay-title">Match Replay Timeline</div>
          <ul class="replay-list">
            ${timeline
              .map((e) => {
                const mm = String(Math.floor(e.elapsedSec / 60)).padStart(2, '0');
                const ss = String(Math.floor(e.elapsedSec % 60)).padStart(2, '0');
                const msg = e.message.toLowerCase();
                const dotCls =
                  msg.includes('relic') || msg.includes('anchor')
                    ? 'relic'
                    : msg.includes('rescue') || msg.includes('revive') || msg.includes('bell')
                      ? 'rescue'
                      : msg.includes('down') || msg.includes('claim') || msg.includes('kill')
                        ? 'danger'
                        : 'info';
                return `<li class="replay-item">
                  <span class="replay-dot ${dotCls}"></span>
                  <span class="replay-time">${mm}:${ss}</span>
                  <span class="replay-msg">${escapeHtml(e.message)}</span>
                </li>`;
              })
              .join('')}
          </ul>
        </div>`
      : '';

    root.innerHTML = `
      <div class="screen">
        <div class="card" style="text-align:center;">
          <div class="title" style="color:${won ? '#7be69b' : '#ff6b6b'}">
            ${won ? 'Escaped' : 'Claimed'}
          </div>
          <div class="subtitle">
            ${won ? 'All 3 relics anchored — the house is sealed.' : 'The entity claimed every soul.'} · Time: ${Math.round(snapshot.elapsedSec)}s
          </div>
          ${scoreboardHtml}
          ${timelineHtml}
          <div class="row" style="justify-content:center;">
            <button id="rematch-btn" class="primary">Play Again (Keep Party)</button>
            <button id="return-btn">Leave Room</button>
          </div>
        </div>
      </div>
    `;
    root.querySelector('#rematch-btn')?.addEventListener('click', onRematch);
    root.querySelector('#return-btn')?.addEventListener('click', onReturnLobby);
  }

  public renderExplore(
    root: HTMLElement,
    roomName: string,
    x: number,
    z: number,
    lanternOn: boolean,
    cameraMode: 'first' | 'third',
    prompt: string,
    loadingPct: number | null,
    loadError: string | null,
    onExit: () => void,
    throttleMs = 85,
  ): void {
    const now = performance.now();
    const stateKey = `explore|${roomName}|${lanternOn}|${cameraMode}|${prompt}|${loadingPct}|${loadError}`;
    if (this.lastHtml === stateKey && now - this.lastRenderAt < throttleMs) {
      return;
    }
    this.lastRenderAt = now;
    this.lastHtml = stateKey;

    const loadingOverlay =
      loadError !== null
        ? `<div style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; background:rgba(7,8,12,0.86); pointer-events:auto;">
             <div class="glass-panel" style="padding:24px 28px; text-align:center; max-width:420px;">
               <div class="title" style="font-size:1.3rem; color:#ff7c7c; margin-bottom:8px;">Could Not Load Floor 3</div>
               <div style="font-size:0.82rem; color:var(--muted); margin-bottom:14px;">${escapeHtml(loadError)}</div>
               <button id="explore-exit-btn" class="primary">Back to Menu</button>
             </div>
           </div>`
        : loadingPct !== null && loadingPct < 100
          ? `<div style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; background:rgba(7,8,12,0.78); pointer-events:none;">
               <div class="glass-panel" style="padding:20px 28px; text-align:center; min-width:260px;">
                 <div style="font-family:var(--font-display); font-size:1.2rem; letter-spacing:0.14em; color:#f0e6d2; margin-bottom:10px;">LOADING THIRD FLOOR</div>
                 <div style="height:4px; background:rgba(255,255,255,0.12); overflow:hidden; margin-bottom:8px;">
                   <div style="height:100%; width:${loadingPct}%; background:var(--accent-bright); transition:width 0.15s;"></div>
                 </div>
                 <div class="mono" style="font-size:0.74rem; color:var(--muted);">${loadingPct}% · Halcyon Vale Castle Hotel</div>
               </div>
             </div>`
          : '';

    root.innerHTML = `
      <div class="hud">
        <div class="hud-top-left">
          <div class="hud-pill" style="border-left-color:#d4a44e; color:#f0e6d2;">THIRD FLOOR · HALCYON VALE</div>
          <div class="hud-pill">${escapeHtml(roomName)}</div>
          <div class="hud-pill mono" style="font-size:0.72rem; color:#b8b2a8;">X ${x.toFixed(1)} · Z ${z.toFixed(1)}</div>
        </div>
        <div class="hud-top-right">
          <div class="hud-pill mono">${cameraMode === 'third' ? '3RD PERSON [V]' : '1ST PERSON [V]'}</div>
          <div class="hud-pill mono" style="color:${lanternOn ? '#ffe1b5' : '#9a9590'};">LANTERN ${lanternOn ? 'ON' : 'OFF'} [F]</div>
          <button id="explore-exit-btn" class="hud-pill mono" style="pointer-events:auto; cursor:pointer; background:rgba(16,16,22,0.82); color:#f0e6d2; border:1px solid rgba(212,164,78,0.45);">MENU [ESC]</button>
        </div>
        ${prompt ? `<div class="hud-prompt">${escapeHtml(prompt)}</div>` : ''}
        <div style="position:absolute; bottom:20px; left:20px; display:flex; gap:8px; flex-wrap:wrap; font-size:0.72rem; opacity:0.86;">
          <div class="hud-pill mono" style="padding:4px 8px;"><strong>WASD</strong> Move</div>
          <div class="hud-pill mono" style="padding:4px 8px;"><strong>Shift</strong> Sprint</div>
          <div class="hud-pill mono" style="padding:4px 8px;"><strong>C</strong> Crouch</div>
          <div class="hud-pill mono" style="padding:4px 8px;"><strong>E</strong> Open Door</div>
          <div class="hud-pill mono" style="padding:4px 8px;"><strong>F</strong> Lantern</div>
          <div class="hud-pill mono" style="padding:4px 8px;"><strong>V</strong> Camera</div>
          <div class="hud-pill mono" style="padding:4px 8px;"><strong>Click / Drag</strong> Look</div>
        </div>
        ${loadingOverlay}
      </div>
    `;
    root.querySelector('#explore-exit-btn')?.addEventListener('click', onExit);
  }
}
