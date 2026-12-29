import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { BREAKER_BOX_POS, HIDING_SPOTS, RECALL_BELL_POS, SEANCE_CIRCLE } from '@tether/shared';
import { closeDb, getDb } from '../db/index.js';
import {
  createGuestUser,
  getLeaderboard,
  getMatchEvents,
  getUserAchievements,
  loginWithPassword,
  registerAccount,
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
  it('creates guest users and records match victory in SQLite leaderboard', () => {
    const p1 = createGuestUser('Alice');
    const p2 = createGuestUser('Bob');
    assert.ok(p1.token.length > 20);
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
    const aliceStats = board.find((e) => e.userId === p1.user.id);
    assert.ok(aliceStats);
    assert.equal(aliceStats.matchesWon, 1);
    assert.equal(aliceStats.totalRelics, 3);
    room.stopLoop();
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

    // Move P1 far away inside The Veil
    s1.x = -12;
    s1.z = 10;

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

  it('computes A* path around Victorian house walls', () => {
    const path = findPathAStar(-11, 10, 13, -12);
    assert.ok(path.length > 5, 'Expected multi-step path navigating through rooms');
    const last = path[path.length - 1];
    assert.ok(Math.hypot(last.x - 13, last.z - -12) < 1.5);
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

  it('drains stamina while sprinting and persists match_events timeline', () => {
    const p1 = createGuestUser('Runner');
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

    // Collect & deposit all 3 relics to verify achievements unlock
    for (const relic of room.relics) {
      s1.x = SEANCE_CIRCLE.x;
      s1.z = SEANCE_CIRCLE.z;
      if (s1.realm !== 'veil') room.handleProjectAstral(p1.user.id);
      s1.x = relic.x;
      s1.z = relic.z;
      room.handleInteract(p1.user.id);
      s1.x = SEANCE_CIRCLE.x;
      s1.z = SEANCE_CIRCLE.z;
      room.handleInteract(p1.user.id);
    }

    const achs = getUserAchievements(p1.user.id).map((a) => a.achievementId);
    assert.ok(achs.includes('first_escape'));
    assert.ok(achs.includes('relic_hunter'));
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
});
