import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  BREAKER_BOX_POS,
  HIDING_SPOTS,
  RECALL_BELL_POS,
  REVOLVER_CONFIG,
  SEANCE_CIRCLE,
  clampRayToWalls,
  getCharacterDef,
} from '@tether/shared';
import { closeDb, getDb } from '../db/index.js';
import {
  clearPlayerRun,
  createGuestUser,
  deleteSession,
  getLeaderboard,
  getMatchEvents,
  getPlayerSaveState,
  getUserAchievements,
  getUserByToken,
  loginOrCreateGoogleUser,
  loginWithPassword,
  registerAccount,
  unlockLoreNote,
  updatePlayerSettings,
} from '../db/repositories.js';
import { GameRoom } from './GameRoom.js';
import { HorrorDirector } from './HorrorDirector.js';
import { findPathAStar } from './pathfinding.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tether-test-'));
process.env.DB_PATH = path.join(tmpDir, 'test.db');

before(() => {
  getDb();
});

after(() => {
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('The Tether Core Systems', () => {
  it('keeps guest sessions ephemeral and NEVER stores guest progress in SQLite', () => {
    const p1 = createGuestUser('AliceGuest');
    const p2 = createGuestUser('BobGuest');
    assert.ok(p1.token.length > 20);
    assert.equal(p1.user.isGuest, true);
    assert.equal(p1.user.authProvider, 'guest');
    assert.ok(p2.user.id !== p1.user.id);

    const room = new GameRoom('TEST99', p1.user.id, 'normal', null);
    room.addPlayer(p1.user.id, p1.user.username);
    room.addPlayer(p2.user.id, p2.user.username);

    const startRes = room.startMatch();
    assert.equal(startRes.ok, true);

    // Move Player 1 into the Seance Circle & project into The Veil
    const s1 = room.players.get(p1.user.id)!;
    s1.x = SEANCE_CIRCLE.x;
    s1.z = SEANCE_CIRCLE.z;
    const proj = room.handleProjectAstral(p1.user.id);
    assert.equal(proj.ok, true);
    assert.equal(s1.realm, 'veil');
    assert.equal(room.bodies.has(p1.user.id), true);

    // Attempt lore unlock and checkpoint save as guest (must be rejected / ignored)
    assert.equal(unlockLoreNote(p1.user.id, 'note_foyer_01'), false);
    assert.equal(room.persistPlayerCheckpoint(p1.user.id), false);

    // Collect & deposit all 3 relics
    for (const relic of room.relics) {
      s1.x = relic.x;
      s1.z = relic.z;
      room.handleInteract(p1.user.id);
      assert.equal(s1.carryingRelicId, relic.id);

      s1.x = SEANCE_CIRCLE.x;
      s1.z = SEANCE_CIRCLE.z;
      room.handleInteract(p1.user.id);
    }

    assert.equal(room.status, 'ended');
    assert.equal(room.outcome, 'escaped');

    const board = getLeaderboard(10);
    assert.equal(board.find((e) => e.userId === p1.user.id), undefined);
    assert.equal(getUserAchievements(p1.user.id).length, 0);
    assert.equal(getPlayerSaveState(p1.user.id).savedRun, null);
    const dbGuestRow = getDb().prepare('SELECT id FROM users WHERE id = ?').get(p1.user.id);
    assert.equal(dbGuestRow, undefined);

    // Logout revokes guest token immediately
    deleteSession(p1.token);
    assert.equal(getUserByToken(p1.token), null);
    room.stopLoop();
  });

  it('auto-saves Gmail account progress, resumes where stopped, and clears save on match end', () => {
    const gmail = loginOrCreateGoogleUser({
      googleSub: 'google-sub-12345',
      email: 'player@gmail.com',
      name: 'GmailPlayer',
      avatarUrl: 'https://example.com/a.png',
    });
    assert.equal(gmail.user.isGuest, false);
    assert.equal(gmail.user.authProvider, 'google');
    assert.equal(gmail.user.email, 'player@gmail.com');

    // Same Google user logging in again resolves the same account
    const gmailAgain = loginOrCreateGoogleUser({
      googleSub: 'google-sub-12345',
      email: 'player@gmail.com',
      name: 'GmailPlayer',
    });
    assert.equal(gmailAgain.user.id, gmail.user.id);

    // Settings persist for Gmail accounts
    const updatedSettings = updatePlayerSettings(gmail.user.id, {
      sensitivity: 3.2,
      volume: 0.6,
      brightness: 1.25,
    });
    assert.equal(updatedSettings?.sensitivity, 3.2);

    // Play partially, collect 1 relic, and checkpoint auto-save
    const guestBuddy = createGuestUser('GuestBuddy');
    const room = new GameRoom('GMAIL1', gmail.user.id, 'hard', null);
    room.addPlayer(gmail.user.id, gmail.user.username);
    room.addPlayer(guestBuddy.user.id, guestBuddy.user.username);
    room.startMatch();

    const p = room.players.get(gmail.user.id)!;
    p.x = SEANCE_CIRCLE.x;
    p.z = SEANCE_CIRCLE.z;
    room.handleProjectAstral(gmail.user.id);

    const firstRelic = room.relics[0];
    p.x = firstRelic.x;
    p.z = firstRelic.z;
    room.handleInteract(gmail.user.id);
    p.x = SEANCE_CIRCLE.x;
    p.z = SEANCE_CIRCLE.z;
    room.handleInteract(gmail.user.id);
    assert.equal(room.relicsDeposited, 1);

    p.x = 3.5;
    p.z = -2.25;
    p.sanity = 68;
    assert.equal(room.persistPlayerCheckpoint(gmail.user.id), true);
    assert.equal(room.persistPlayerCheckpoint(guestBuddy.user.id), false);
    room.stopLoop();

    // Resume into a brand-new room from saved checkpoint
    const savedState = getPlayerSaveState(gmail.user.id);
    assert.ok(savedState.savedRun);
    assert.equal(savedState.settings.brightness, 1.25);

    const resumed = new GameRoom('GMAIL2', gmail.user.id, 'normal', null);
    resumed.restoreFromSavedRun(savedState.savedRun!, gmail.user.id, gmail.user.username);
    const rp = resumed.players.get(gmail.user.id)!;
    assert.equal(resumed.difficulty, 'hard');
    assert.equal(resumed.relicsDeposited, 1);
    assert.equal(rp.x, 3.5);
    assert.equal(rp.z, -2.25);
    assert.equal(Math.round(rp.sanity), 68);
    assert.equal(rp.realm, 'veil');

    // Finish remaining 2 relics -> clears checkpoint and records Gmail player ONLY in leaderboard
    for (const relic of resumed.relics.filter((r) => !r.deposited)) {
      rp.x = relic.x;
      rp.z = relic.z;
      resumed.handleInteract(gmail.user.id);
      rp.x = SEANCE_CIRCLE.x;
      rp.z = SEANCE_CIRCLE.z;
      resumed.handleInteract(gmail.user.id);
    }
    assert.equal(resumed.status, 'ended');
    assert.equal(resumed.outcome, 'escaped');
    assert.equal(getPlayerSaveState(gmail.user.id).savedRun, null);

    const board = getLeaderboard(10);
    assert.ok(board.some((e) => e.userId === gmail.user.id));
    assert.equal(board.some((e) => e.userId === guestBuddy.user.id), false);
    clearPlayerRun(gmail.user.id);
    resumed.stopLoop();
  });

  it('recalls an astrally projected teammate with the Recall Bell', () => {
    const p1 = createGuestUser('Seer');
    const p2 = createGuestUser('Anchor');

    const room = new GameRoom('BELL01', p1.user.id, 'normal', null);
    room.addPlayer(p1.user.id, p1.user.username);
    room.addPlayer(p2.user.id, p2.user.username);
    room.startMatch();

    const s1 = room.players.get(p1.user.id)!;
    const s2 = room.players.get(p2.user.id)!;

    s1.x = SEANCE_CIRCLE.x;
    s1.z = SEANCE_CIRCLE.z;
    room.handleProjectAstral(p1.user.id);
    assert.equal(s1.realm, 'veil');

    // Move P1 far away inside The Veil (Suite 301 turret)
    s1.x = -15.5;
    s1.z = -6.6;

    // P2 rings the Recall Bell
    s2.x = RECALL_BELL_POS.x;
    s2.z = RECALL_BELL_POS.z;
    const bellRes = room.handleRingBell(p2.user.id);
    assert.equal(bellRes.ok, true);
    assert.equal(s1.realm, 'house');
    assert.equal(room.bodies.has(p1.user.id), false);
    assert.equal(s2.rescues, 1);
    room.stopLoop();
  });

  it('registers and logs in an account with scrypt password verification', () => {
    const reg = registerAccount({
      username: 'EliseR',
      email: 'elise@tether.local',
      password: 'lantern-password-123',
    });
    assert.equal(reg.ok, true);

    const bad = loginWithPassword({ email: 'elise@tether.local', password: 'wrong' });
    assert.equal(bad.ok, false);

    const good = loginWithPassword({
      email: 'elise@tether.local',
      password: 'lantern-password-123',
    });
    assert.equal(good.ok, true);
    if (good.ok) assert.equal(good.user.username, 'EliseR');
  });

  it('computes A* path around Third Floor walls', () => {
    const path = findPathAStar(-15.5, -6.6, 15.5, 6.6);
    assert.ok(path.length > 10, 'Expected multi-step path navigating through suites & corridors');
    const last = path[path.length - 1];
    assert.ok(Math.hypot(last.x - 15.5, last.z - 6.6) < 1.5);
  });

  it('disturbs an unguarded physical body when The Watcher approaches', () => {
    const p1 = createGuestUser('AstralOne');
    const room = new GameRoom('BODY01', p1.user.id, 'normal', null);
    room.addPlayer(p1.user.id, p1.user.username);
    room.startMatch();

    const s1 = room.players.get(p1.user.id)!;
    s1.x = SEANCE_CIRCLE.x;
    s1.z = SEANCE_CIRCLE.z;
    room.handleProjectAstral(p1.user.id);

    // Move player away and place entity right beside body
    s1.x = -12;
    s1.z = 10;
    room.entityAI.state.x = SEANCE_CIRCLE.x + 1.0;
    room.entityAI.state.z = SEANCE_CIRCLE.z;

    const beforeTether = s1.tetherIntegrity;
    room.stepSimulation(0.2);

    const body = room.bodies.get(p1.user.id)!;
    assert.equal(body.disturbed, true);
    assert.ok(s1.tetherIntegrity < beforeTether);
    room.stopLoop();
  });

  it('paces ambient scares via HorrorDirector after opening grace period', () => {
    const p1 = createGuestUser('DirectorTest');
    const room = new GameRoom('DIR001', p1.user.id, 'normal', null);
    room.addPlayer(p1.user.id, p1.user.username);
    room.startMatch();

    const director = new HorrorDirector();
    const early = director.tick(1, 5, [...room.players.values()], room.doors, 0, 12);
    assert.equal(early, null, 'Should not scare during opening grace period');

    let triggered = null;
    for (let t = 21; t < 75; t += 2) {
      triggered = director.tick(2, t, [...room.players.values()], room.doors, 1, 6);
      if (triggered) break;
    }
    assert.ok(triggered, 'Expected HorrorDirector to trigger an ambient scare');
    assert.ok(director.getStats().scareCount >= 1);
    room.stopLoop();
  });

  it('drains stamina while sprinting and persists match_events timeline for signed-in users', () => {
    const reg = registerAccount({
      username: 'RunnerAcc',
      email: 'runner@tether.local',
      password: 'runner-password-123',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;
    const p1 = reg;
    const room = new GameRoom('STAM01', p1.user.id, 'normal', null);
    room.addPlayer(p1.user.id, p1.user.username);
    room.startMatch();

    const s1 = room.players.get(p1.user.id)!;
    const matchId = room.matchId!;
    assert.equal(s1.stamina, 100);

    room.queueInput(p1.user.id, {
      seq: 1,
      forward: 1,
      right: 0,
      yaw: Math.PI,
      pitch: 0,
      sprint: true,
      crouch: false,
      lanternOn: true,
    });
    room.stepSimulation(0.5);
    assert.ok(s1.stamina < 100, 'Expected stamina to drain while sprinting');

    // Trigger a recorded match event (astral project + relic pickup)
    s1.x = SEANCE_CIRCLE.x;
    s1.z = SEANCE_CIRCLE.z;
    room.handleProjectAstral(p1.user.id);
    const relic = room.relics[0];
    s1.x = relic.x;
    s1.z = relic.z;
    room.handleInteract(p1.user.id);

    const events = getMatchEvents(matchId);
    assert.ok(events.some((e) => e.eventType === 'relic_picked'));
    room.stopLoop();
  });

  it('repels The Watcher with salt barriers and unlocks XP achievements', () => {
    const p1 = createGuestUser('SaltKeeper');
    const room = new GameRoom('SALT01', p1.user.id, 'normal', null);
    room.addPlayer(p1.user.id, p1.user.username);
    room.startMatch();

    const s1 = room.players.get(p1.user.id)!;
    assert.equal(s1.saltCharges, 2);
    const drop = room.handleDropSalt(p1.user.id);
    assert.equal(drop.ok, true);
    assert.equal(s1.saltCharges, 1);

    // Force entity onto the salt barrier
    room.entityAI.state.x = s1.x;
    room.entityAI.state.z = s1.z;
    room.stepSimulation(0.1);
    assert.equal(room.saltBarriers[0].broken, true);
    assert.equal(room.entityAI.state.aiState, 'cooldown');

    // Collect & deposit all 3 relics to verify achievements unlock (for signed-in accounts)
    const regPlayer = registerAccount({
      username: 'AchKeeper',
      email: 'ach@tether.local',
      password: 'strong-password-123',
    });
    assert.equal(regPlayer.ok, true);
    if (!regPlayer.ok) return;
    const achRoom = new GameRoom('ACH001', regPlayer.user.id, 'normal', null);
    achRoom.addPlayer(regPlayer.user.id, regPlayer.user.username);
    achRoom.startMatch();
    const ap = achRoom.players.get(regPlayer.user.id)!;
    for (const relic of achRoom.relics) {
      ap.x = SEANCE_CIRCLE.x;
      ap.z = SEANCE_CIRCLE.z;
      if (ap.realm !== 'veil') achRoom.handleProjectAstral(regPlayer.user.id);
      ap.x = relic.x;
      ap.z = relic.z;
      achRoom.handleInteract(regPlayer.user.id);
      ap.x = SEANCE_CIRCLE.x;
      ap.z = SEANCE_CIRCLE.z;
      achRoom.handleInteract(regPlayer.user.id);
    }

    const achs = getUserAchievements(regPlayer.user.id).map((a) => a.achievementId);
    assert.ok(achs.includes('first_escape'));
    assert.ok(achs.includes('relic_hunter'));
    assert.equal(getUserAchievements(p1.user.id).length, 0);
    achRoom.stopLoop();
    room.stopLoop();
  });

  it('supports 1v4 playable Watcher role exclusivity in lobby', () => {
    const p1 = createGuestUser('Hunter1');
    const p2 = createGuestUser('Hunter2');
    const room = new GameRoom('PVP001', p1.user.id, 'normal', null);
    room.addPlayer(p1.user.id, p1.user.username);
    room.addPlayer(p2.user.id, p2.user.username);

    assert.equal(room.setRole(p1.user.id, 'watcher').ok, true);
    assert.equal(room.players.get(p1.user.id)?.role, 'watcher');

    // Second player claiming Watcher demotes the first back to investigator
    assert.equal(room.setRole(p2.user.id, 'watcher').ok, true);
    assert.equal(room.players.get(p1.user.id)?.role, 'investigator');
    assert.equal(room.players.get(p2.user.id)?.role, 'watcher');
    room.stopLoop();
  });

  it('hides player inside wardrobe so The Watcher cannot detect them', () => {
    const p1 = createGuestUser('Hider');
    const room = new GameRoom('HIDE01', p1.user.id, 'normal', null);
    room.addPlayer(p1.user.id, p1.user.username);
    room.startMatch();

    const s1 = room.players.get(p1.user.id)!;
    const spot = HIDING_SPOTS[0];
    s1.x = spot.x;
    s1.z = spot.z;
    room.handleInteract(p1.user.id);
    assert.equal(s1.hidingSpotId, spot.id);
    assert.equal(s1.lanternOn, false);

    // Place entity right in front of wardrobe while in patrol
    room.entityAI.state.aiState = 'patrol';
    room.entityAI.state.x = spot.x;
    room.entityAI.state.z = spot.z;
    const res = room.entityAI.tick(0.1, [...room.players.values()], new Set());
    assert.equal(res.caughtPlayerIds.length, 0);
    assert.equal(room.entityAI.state.aiState, 'patrol');

    // Step back out
    room.handleInteract(p1.user.id);
    assert.equal(s1.hidingSpotId, null);
    room.stopLoop();
  });

  it('triggers 1v4 Watcher Shadow Step and Snuff Out abilities with cooldowns', () => {
    const w = createGuestUser('WatcherP');
    const inv = createGuestUser('InvestigatorP');
    const room = new GameRoom('ABIL01', w.user.id, 'normal', null);
    room.addPlayer(w.user.id, w.user.username);
    room.addPlayer(inv.user.id, inv.user.username);
    room.setRole(w.user.id, 'watcher');
    room.startMatch();

    const wp = room.players.get(w.user.id)!;
    const ip = room.players.get(inv.user.id)!;
    const startZ = wp.z;
    wp.yaw = 0;
    const blink = room.handleWatcherAbility(w.user.id, 'shadow_step');
    assert.equal(blink.ok, true);
    assert.notEqual(wp.z, startZ);

    // Reusing immediately should hit cooldown
    const blinkAgain = room.handleWatcherAbility(w.user.id, 'shadow_step');
    assert.equal(blinkAgain.ok, false);

    // Snuff Out extinguishes nearby investigator lantern
    ip.x = wp.x + 2;
    ip.z = wp.z;
    ip.lanternOn = true;
    assert.equal(room.handleWatcherAbility(w.user.id, 'snuff').ok, true);
    assert.equal(ip.lanternOn, false);
    room.stopLoop();
  });

  it('enforces custom mutators, host kick, and Cellar Breaker Box toggle', () => {
    const host = createGuestUser('HostMut');
    const guest = createGuestUser('GuestMut');
    const room = new GameRoom('MUT001', host.user.id, 'normal', null);
    room.addPlayer(host.user.id, host.user.username);
    room.addPlayer(guest.user.id, guest.user.username);

    // Non-host cannot kick or change mutators
    assert.equal(room.kickPlayer(guest.user.id, host.user.id, () => {}).ok, false);
    assert.equal(room.setMutators(guest.user.id, { noRecallBell: true }).ok, false);

    // Host sets pitchBlack & noRecallBell
    assert.equal(room.setMutators(host.user.id, { pitchBlack: true, noRecallBell: true }).ok, true);
    assert.equal(room.kickPlayer(host.user.id, guest.user.id, () => {}).ok, true);
    assert.equal(room.players.size, 1);

    room.startMatch();
    assert.equal(room.powerOn, false);
    assert.equal(room.handleRingBell(host.user.id).ok, false);

    // Restore power at the Cellar Breaker Box
    const hp = room.players.get(host.user.id)!;
    hp.x = BREAKER_BOX_POS.x;
    hp.z = BREAKER_BOX_POS.z;
    room.handleInteract(host.user.id);
    assert.equal(room.powerOn, true);
    room.stopLoop();
  });

  it('supports second-chance revive and Play Again rematch keeping party together', () => {
    const a = createGuestUser('Reviver');
    const b = createGuestUser('Downed');
    const room = new GameRoom('REV001', a.user.id, 'normal', null);
    room.addPlayer(a.user.id, a.user.username);
    room.addPlayer(b.user.id, b.user.username);
    room.startMatch();

    const pa = room.players.get(a.user.id)!;
    const pb = room.players.get(b.user.id)!;
    pb.alive = false;
    pb.x = pa.x + 1.0;
    pb.z = pa.z;

    room.handleInteract(a.user.id);
    assert.equal(pb.alive, true);
    assert.equal(pa.rescues, 1);

    room.returnToLobby();
    assert.equal(room.status, 'lobby');
    assert.equal(room.players.size, 2);
    room.stopLoop();
  });

  it('assigns Alex (20) with Bloodline Tether Veil resistance and recall bonus', () => {
    const julianDef = getCharacterDef('julian_vance');
    assert.equal(julianDef.name, 'Alex');
    assert.equal(julianDef.age, 20);
    assert.equal(julianDef.modifiers.veilTetherDrainMult, 0.8);

    const p = createGuestUser('JulianPlayer');
    const room = new GameRoom('JUL001', p.user.id, 'normal', null);
    room.addPlayer(p.user.id, p.user.username);
    room.startMatch();

    const state = room.players.get(p.user.id)!;
    assert.equal(state.characterId, 'julian_vance');
    assert.equal(state.ammoInClip, REVOLVER_CONFIG.CLIP_SIZE);
    assert.equal(state.ammoReserve, REVOLVER_CONFIG.STARTING_RESERVE);

    // Project into The Veil at Seance Circle
    state.x = SEANCE_CIRCLE.x;
    state.z = SEANCE_CIRCLE.z;
    assert.equal(room.handleProjectAstral(p.user.id).ok, true);
    assert.equal(room.bodies.get(p.user.id)?.characterId, 'julian_vance');

    // Place entity far away so body is undisturbed; step 10s in Normal (1.0x diff)
    // Baseline drain without perk would be 1.2 * 10 = 12.0 (88 left); Julian (0.8x) loses 9.6 (90.4 left)
    room.entityAI.state.x = 14;
    room.entityAI.state.z = 12;
    room.stepSimulation(10.0);
    assert.ok(
      state.tetherIntegrity > 90 && state.tetherIntegrity < 91,
      `Expected ~90.4 tether integrity with Bloodline Tether 0.8x drain, got ${state.tetherIntegrity}`,
    );

    // Return to physical body at Seance Circle -> receives +5 recallTetherBonus
    const beforeReturn = state.tetherIntegrity;
    assert.equal(room.handleProjectAstral(p.user.id).ok, true);
    assert.equal(state.realm, 'house');
    assert.ok(state.tetherIntegrity >= Math.min(100, beforeReturn + 4.9));
    room.stopLoop();
  });

  it('fires Silver-Salt Revolver, blocks shots on closed doors, staggers Watcher, and reloads', () => {
    const p = createGuestUser('Sharpshooter');
    const room = new GameRoom('GUN001', p.user.id, 'normal', null);
    room.addPlayer(p.user.id, p.user.username);
    room.startMatch();

    const state = room.players.get(p.user.id)!;
    // Stand in Central Crossing facing east (-PI/2) toward Lift Lobby double door (x = 4.65, z = -0.96)
    state.x = 4.65;
    state.z = 0.2;
    state.yaw = 0;

    // Place hunting Watcher directly ahead inside Lift Lobby (4.65, -2.8)
    room.entityAI.state.x = 4.65;
    room.entityAI.state.z = -2.8;
    room.entityAI.state.aiState = 'hunt';

    // 1. Close the Lift Lobby double door at (4.65, -0.96) -> shot must be blocked by closed door!
    const liftDoor = room.doors.find((d) => d.id === 'door_double_lift_lobby')!;
    liftDoor.isOpen = false;
    const blockedShot = room.handleShoot(p.user.id, 0, 0);
    assert.equal(blockedShot.ok, true);
    assert.equal(blockedShot.hitEntity, false);
    assert.equal(state.ammoInClip, 5);
    assert.equal(room.entityAI.state.aiState, 'hunt');

    // 2. Advance past fire cooldown, open door, and fire again -> staggers & knocks back Watcher!
    room.stepSimulation(0.5);
    liftDoor.isOpen = true;
    room.entityAI.state.x = 4.65;
    room.entityAI.state.z = -2.8;
    room.entityAI.state.aiState = 'hunt';

    const directHit = room.handleShoot(p.user.id, 0, 0);
    assert.equal(directHit.ok, true);
    assert.equal(directHit.hitEntity, true);
    assert.equal(state.ammoInClip, 4);
    assert.equal(room.entityAI.state.aiState, 'cooldown');
    assert.ok(room.entityAI.state.z < -2.8, 'Expected Watcher knockback along shot vector');

    // 3. Reload cylinder (1.6s) -> refills clip to 6 from reserve (12 -> 10)
    const reloadRes = room.handleReload(p.user.id);
    assert.equal(reloadRes.ok, true);
    assert.equal(room.handleShoot(p.user.id, 0, 0).ok, false, 'Cannot shoot mid-reload');
    room.stepSimulation(1.7);
    assert.equal(state.ammoInClip, 6);
    assert.equal(state.ammoReserve, 10);
    room.stopLoop();
  });

  it('clamps 3rd-person camera ray against solid floor walls and closed doors', () => {
    const closedDoors = new Set<string>(['door_double_lift_lobby']);
    // Ray from East Corridor (4.65, 0.2) through closed Lift Lobby door at z = -0.96 toward (4.65, -3.2)
    const blocked = clampRayToWalls(4.65, 0.2, 4.65, -3.2, closedDoors, 0.24);
    assert.equal(blocked.hitWall, true);
    assert.ok(blocked.z > -0.7, `Expected camera to clamp before z=-0.96 door, got z=${blocked.z}`);

    // When Lift Lobby double door is open, ray passes cleanly into Lift Lobby
    const open = clampRayToWalls(4.65, 0.2, 4.65, -3.2, new Set<string>(), 0.24);
    assert.equal(open.hitWall, false);
    assert.equal(open.z, -3.2);
  });

  it('supports selecting Kenji (19) with Shadow Stride stamina and crouch speed perks', () => {
    const kenjiDef = getCharacterDef('kenji');
    assert.equal(kenjiDef.name, 'Kenji');
    assert.equal(kenjiDef.age, 19);
    assert.equal(kenjiDef.modifiers.sprintStaminaDrainMult, 0.8);
    assert.equal(kenjiDef.modifiers.crouchSpeedMult, 1.15);

    const p = createGuestUser('KenjiPlayer');
    const room = new GameRoom('KEN001', p.user.id, 'normal', null);
    room.addPlayer(p.user.id, p.user.username);
    assert.equal(room.setCharacter(p.user.id, 'kenji').ok, true);
    room.startMatch();

    const state = room.players.get(p.user.id)!;
    assert.equal(state.characterId, 'kenji');

    // Step 1s sprinting straight ahead: baseline drain is 24/s -> Kenji (0.8x) drains 19.2/s (80.8 left)
    room.queueInput(p.user.id, {
      seq: 1,
      forward: 1,
      right: 0,
      yaw: 0,
      pitch: 0,
      sprint: true,
      crouch: false,
      lanternOn: true,
      aiming: false,
    });
    room.stepSimulation(1.0);
    assert.ok(
      state.stamina > 80.2 && state.stamina < 81.4,
      `Expected ~80.8 stamina with Shadow Stride 0.8x sprint drain, got ${state.stamina}`,
    );
    room.stopLoop();
  });

  it('supports selecting Ira (20) with Lantern Keeper battery, sanity, and 3-salt perks', () => {
    const iraDef = getCharacterDef('ira');
    assert.equal(iraDef.name, 'Ira');
    assert.equal(iraDef.age, 20);
    assert.equal(iraDef.modifiers.batteryDrainMult, 0.75);
    assert.equal(iraDef.modifiers.sanityDrainMult, 0.85);
    assert.equal(iraDef.modifiers.startingSaltCharges, 3);

    const p = createGuestUser('IraPlayer');
    const room = new GameRoom('IRA001', p.user.id, 'normal', null);
    room.addPlayer(p.user.id, p.user.username);
    assert.equal(room.setCharacter(p.user.id, 'ira').ok, true);
    room.startMatch();

    const state = room.players.get(p.user.id)!;
    assert.equal(state.characterId, 'ira');
    assert.equal(state.saltCharges, 3);

    // Step 10s with lantern ON in physical house: baseline battery drain is 0.55/s * 10 = 5.5 -> Ira (0.75x) drains 4.125 (95.875 left)
    room.queueInput(p.user.id, {
      seq: 1,
      forward: 0,
      right: 0,
      yaw: 0,
      pitch: 0,
      sprint: false,
      crouch: false,
      lanternOn: true,
      aiming: false,
    });
    room.stepSimulation(10.0);
    assert.ok(
      state.battery > 95.5 && state.battery < 96.2,
      `Expected ~95.88 battery with Lantern Keeper 0.75x drain, got ${state.battery}`,
    );
    room.stopLoop();
  });

  it('supports selecting Sophia (20) with Steel Nerves sanity and sprint perks', () => {
    const sophiaDef = getCharacterDef('sophia');
    assert.equal(sophiaDef.name, 'Sophia');
    assert.equal(sophiaDef.age, 20);
    assert.equal(sophiaDef.modifiers.sanityDrainMult, 0.75);
    assert.equal(sophiaDef.modifiers.sprintStaminaDrainMult, 0.85);

    const p = createGuestUser('SophiaPlayer');
    const room = new GameRoom('SOP001', p.user.id, 'normal', null);
    room.addPlayer(p.user.id, p.user.username);
    assert.equal(room.setCharacter(p.user.id, 'sophia').ok, true);
    room.startMatch();

    const state = room.players.get(p.user.id)!;
    assert.equal(state.characterId, 'sophia');

    // Step 1s sprinting straight ahead: baseline drain is 24/s -> Sophia (0.85x) drains 20.4/s (79.6 left)
    room.queueInput(p.user.id, {
      seq: 1,
      forward: 1,
      right: 0,
      yaw: 0,
      pitch: 0,
      sprint: true,
      crouch: false,
      lanternOn: true,
      aiming: false,
    });
    room.stepSimulation(1.0);
    assert.ok(
      state.stamina > 79.0 && state.stamina < 80.2,
      `Expected ~79.6 stamina with Steel Nerves 0.85x sprint drain, got ${state.stamina}`,
    );
    room.stopLoop();
  });

  it('supports selecting Sam (21) and Elena (19) with their perks', () => {
    const samDef = getCharacterDef('sam');
    assert.equal(samDef.name, 'Sam');
    assert.equal(samDef.age, 21);
    assert.equal(samDef.modifiers.startingSaltCharges, 4);
    assert.equal(samDef.modifiers.veilTetherDrainMult, 0.85);

    const elenaDef = getCharacterDef('elena');
    assert.equal(elenaDef.name, 'Elena');
    assert.equal(elenaDef.age, 19);
    assert.equal(elenaDef.modifiers.crouchSpeedMult, 1.2);
    assert.equal(elenaDef.modifiers.batteryDrainMult, 0.8);

    const p1 = createGuestUser('SamPlayer');
    const p2 = createGuestUser('ElenaPlayer');
    const room = new GameRoom('SAM001', p1.user.id, 'normal', null);
    room.addPlayer(p1.user.id, p1.user.username);
    room.addPlayer(p2.user.id, p2.user.username);
    assert.equal(room.setCharacter(p1.user.id, 'sam').ok, true);
    assert.equal(room.setCharacter(p2.user.id, 'elena').ok, true);
    room.startMatch();

    assert.equal(room.players.get(p1.user.id)?.characterId, 'sam');
    assert.equal(room.players.get(p1.user.id)?.saltCharges, 4);
    assert.equal(room.players.get(p2.user.id)?.characterId, 'elena');
    room.stopLoop();
  });

  it('supports server-authoritative jump, crouch auto-uncrouch, and landing gravity', () => {
    const p = createGuestUser('ElenaJump');
    const room = new GameRoom('JMP001', p.user.id, 'normal', null);
    room.addPlayer(p.user.id, p.user.username);
    room.setCharacter(p.user.id, 'elena');
    room.startMatch();

    const player = room.players.get(p.user.id)!;
    assert.equal(player.y, 0);

    // Trigger jump while crouching: should auto-uncrouch and rise
    room.queueInput(p.user.id, {
      seq: 1,
      forward: 0,
      right: 0,
      yaw: 0,
      pitch: 0,
      sprint: false,
      crouch: true,
      jump: true,
      lanternOn: true,
    });
    room.stepSimulation(0.05);
    assert.equal(player.crouching, false);
    assert.ok(player.y > 0.15, `expected player to jump upward, got y=${player.y}`);

    // Release jump and simulate gravity until landing
    room.queueInput(p.user.id, {
      seq: 2,
      forward: 0,
      right: 0,
      yaw: 0,
      pitch: 0,
      sprint: false,
      crouch: false,
      jump: false,
      lanternOn: true,
    });
    for (let i = 0; i < 20; i++) room.stepSimulation(0.05);
    assert.equal(player.y, 0);
    room.stopLoop();
  });
});
