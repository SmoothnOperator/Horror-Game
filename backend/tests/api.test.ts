import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import WebSocket from "ws";
import { buildApp, type AppContext } from "../src/app.js";
import { loadEnv } from "../src/config/env.js";
import { DevMemoryStore } from "../src/store/dev-memory.js";
import { computeCanonicalChecksum } from "../src/utils/crypto.js";

const TEST_ADMIN_KEY = "test-admin-secret-key-999";

async function createTestApp(graceSeconds = 90): Promise<AppContext> {
  const env = loadEnv({
    NODE_ENV: "test",
    STORAGE_MODE: "dev",
    LOG_LEVEL: "silent",
    ADMIN_API_KEY: TEST_ADMIN_KEY,
    JWT_ACCESS_SECRET: "test-access-secret-1234567890-abcdef",
    JWT_REFRESH_SECRET: "test-refresh-secret-1234567890-abcdef",
    RECONNECT_GRACE_SECONDS: String(graceSeconds),
  });
  const store = new DevMemoryStore(); // pure in-memory for tests
  return buildApp(env, store);
}

describe("Horror Game Backend API", () => {
  let ctx: AppContext;

  before(async () => {
    ctx = await createTestApp();
    await ctx.app.listen({ port: 0, host: "127.0.0.1" });
  });

  after(async () => {
    await ctx.app.close();
  });

  it("reports healthy status and serves OpenAPI docs", async () => {
    const health = await ctx.app.inject({ method: "GET", url: "/health" });
    assert.equal(health.statusCode, 200);
    const body = health.json();
    assert.equal(body.status, "ok");
    assert.equal(body.storageMode, "dev");

    const docs = await ctx.app.inject({ method: "GET", url: "/docs/json" });
    assert.equal(docs.statusCode, 200);
    assert.ok(docs.json().paths["/v1/lobbies"]);
  });

  it("supports guest login -> upgrade -> refresh -> logout -> GDPR export/delete", async () => {
    const guestRes = await ctx.app.inject({
      method: "POST",
      url: "/v1/auth/guest",
      payload: { displayName: "Tester" },
    });
    assert.equal(guestRes.statusCode, 201);
    const guest = guestRes.json();
    assert.equal(guest.player.isGuest, true);
    assert.ok(guest.accessToken);
    assert.ok(guest.refreshToken);

    const upgradeRes = await ctx.app.inject({
      method: "POST",
      url: "/v1/auth/upgrade",
      headers: { authorization: `Bearer ${guest.accessToken}` },
      payload: { email: "tester@example.com", password: "StrongPassword!123" },
    });
    assert.equal(upgradeRes.statusCode, 200);
    assert.equal(upgradeRes.json().player.isGuest, false);
    assert.equal(upgradeRes.json().player.email, "tester@example.com");

    const refreshRes = await ctx.app.inject({
      method: "POST",
      url: "/v1/auth/refresh",
      payload: { refreshToken: guest.refreshToken },
    });
    assert.equal(refreshRes.statusCode, 200);
    const rotated = refreshRes.json();
    assert.ok(rotated.accessToken);

    // Reusing old refresh token must fail
    const replayRes = await ctx.app.inject({
      method: "POST",
      url: "/v1/auth/refresh",
      payload: { refreshToken: guest.refreshToken },
    });
    assert.equal(replayRes.statusCode, 401);

    // Update settings
    const settingsRes = await ctx.app.inject({
      method: "PUT",
      url: "/v1/auth/settings",
      headers: { authorization: `Bearer ${rotated.accessToken}` },
      payload: { gamma: 1.4, subtitles: true, arachnophobiaMode: true },
    });
    assert.equal(settingsRes.statusCode, 200);
    assert.equal(settingsRes.json().player.settings.arachnophobiaMode, true);

    // Export player data
    const exportRes = await ctx.app.inject({
      method: "GET",
      url: "/v1/auth/export",
      headers: { authorization: `Bearer ${rotated.accessToken}` },
    });
    assert.equal(exportRes.statusCode, 200);
    assert.equal(exportRes.json().player.email, "tester@example.com");

    // Delete account
    const delRes = await ctx.app.inject({
      method: "DELETE",
      url: "/v1/auth/me",
      headers: { authorization: `Bearer ${rotated.accessToken}` },
    });
    assert.equal(delRes.statusCode, 200);

    const meAfterDel = await ctx.app.inject({
      method: "GET",
      url: "/v1/auth/me",
      headers: { authorization: `Bearer ${rotated.accessToken}` },
    });
    assert.equal(meAfterDel.statusCode, 404);
  });

  it("enforces save checksums and optimistic revision conflict detection", async () => {
    const authRes = await ctx.app.inject({
      method: "POST",
      url: "/v1/auth/guest",
      payload: { displayName: "Saver" },
    });
    const token = authRes.json().accessToken;

    const payload1 = { chapter: 1, room: "foyer", battery: 82 };
    const checksum1 = computeCanonicalChecksum(payload1);

    // Bad checksum rejected
    const badRes = await ctx.app.inject({
      method: "PUT",
      url: "/v1/saves/0",
      headers: { authorization: `Bearer ${token}` },
      payload: { statePayload: payload1, checksum: "0000000000000000" },
    });
    assert.equal(badRes.statusCode, 400);

    // Initial save (revision 1)
    const save1 = await ctx.app.inject({
      method: "PUT",
      url: "/v1/saves/0",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        schemaVersion: 1,
        expectedRevision: 0,
        statePayload: payload1,
        checksum: checksum1,
        unlockedEndings: ["ending_escape"],
      },
    });
    assert.equal(save1.statusCode, 200);
    assert.equal(save1.json().save.revision, 1);

    // Stale expectedRevision returns 409 conflict
    const conflict = await ctx.app.inject({
      method: "PUT",
      url: "/v1/saves/0",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        expectedRevision: 0,
        statePayload: { chapter: 2 },
      },
    });
    assert.equal(conflict.statusCode, 409);
    assert.equal(conflict.json().error, "SAVE_CONFLICT");

    // Valid update merges unlocked endings
    const save2 = await ctx.app.inject({
      method: "PUT",
      url: "/v1/saves/0",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        expectedRevision: 1,
        statePayload: { chapter: 2, room: "basement", battery: 40 },
        unlockedEndings: ["ending_truth"],
      },
    });
    assert.equal(save2.statusCode, 200);
    assert.equal(save2.json().save.revision, 2);
    assert.deepEqual(save2.json().save.unlockedEndings, ["ending_escape", "ending_truth"]);
  });

  it("manages 4-player lobby cap, host transfer, reconnect token, and WebSocket relay", async () => {
    const players: Array<{ id: string; token: string; name: string }> = [];
    for (let i = 1; i <= 5; i++) {
      const res = await ctx.app.inject({
        method: "POST",
        url: "/v1/auth/guest",
        payload: { displayName: `P${i}` },
      });
      players.push({
        id: res.json().player.id,
        token: res.json().accessToken,
        name: `P${i}`,
      });
    }

    // Host P1 creates 4-player lobby
    const createRes = await ctx.app.inject({
      method: "POST",
      url: "/v1/lobbies",
      headers: { authorization: `Bearer ${players[0].token}` },
      payload: { maxPlayers: 4, region: "ap-south" },
    });
    assert.equal(createRes.statusCode, 201);
    const { lobby, reconnectToken: hostReconnect } = createRes.json();
    assert.equal(lobby.code.length, 6);

    // P2, P3, P4 join
    const p2Reconnect: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const joinRes = await ctx.app.inject({
        method: "POST",
        url: "/v1/lobbies/join",
        headers: { authorization: `Bearer ${players[i].token}` },
        payload: { code: lobby.code },
      });
      assert.equal(joinRes.statusCode, 200);
      p2Reconnect.push(joinRes.json().reconnectToken);
    }

    // P5 rejected (full)
    const fullRes = await ctx.app.inject({
      method: "POST",
      url: "/v1/lobbies/join",
      headers: { authorization: `Bearer ${players[4].token}` },
      payload: { code: lobby.code },
    });
    assert.equal(fullRes.statusCode, 409);
    assert.equal(fullRes.json().error, "LOBBY_FULL");

    // Non-host cannot start
    const nonHostStart = await ctx.app.inject({
      method: "POST",
      url: `/v1/lobbies/${lobby.id}/start`,
      headers: { authorization: `Bearer ${players[1].token}` },
    });
    assert.equal(nonHostStart.statusCode, 403);

    // WebSocket connect P1 & P2 and relay a state packet
    const address = ctx.app.server.address();
    assert.ok(address && typeof address === "object");
    const wsBase = `ws://127.0.0.1:${address.port}/ws`;

    const ws1 = new WebSocket(`${wsBase}?token=${players[0].token}&lobbyId=${lobby.id}`);
    const ws2 = new WebSocket(`${wsBase}?token=${players[1].token}&lobbyId=${lobby.id}`);

    const receivedOnWs2 = new Promise<{ type: string; payload?: Record<string, unknown> }>((resolve) => {
      ws2.on("message", (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === "state") resolve(msg);
      });
    });

    await Promise.all([
      new Promise<void>((resolve) => ws1.once("open", () => resolve())),
      new Promise<void>((resolve) => ws2.once("open", () => resolve())),
    ]);

    ws1.send(JSON.stringify({ type: "state", payload: { flashlightOn: true, x: 5.5 } }));
    const relayed = await receivedOnWs2;
    assert.equal(relayed.type, "state");
    assert.equal(relayed.payload?.flashlightOn, true);

    ws1.close();
    ws2.close();
    await new Promise((r) => setTimeout(r, 80));

    // P1 reconnects with valid token (and invalid token is rejected)
    const badReconnect = await ctx.app.inject({
      method: "POST",
      url: `/v1/lobbies/${lobby.id}/reconnect`,
      headers: { authorization: `Bearer ${players[0].token}` },
      payload: { reconnectToken: "wrong-token-1234567890" },
    });
    assert.equal(badReconnect.statusCode, 401);

    const goodReconnect = await ctx.app.inject({
      method: "POST",
      url: `/v1/lobbies/${lobby.id}/reconnect`,
      headers: { authorization: `Bearer ${players[0].token}` },
      payload: { reconnectToken: hostReconnect },
    });
    assert.equal(goodReconnect.statusCode, 200);

    // Host P1 starts match, then leaves -> host transfers to P2
    const startRes = await ctx.app.inject({
      method: "POST",
      url: `/v1/lobbies/${lobby.id}/start`,
      headers: { authorization: `Bearer ${players[0].token}` },
    });
    assert.equal(startRes.statusCode, 200);
    assert.equal(startRes.json().lobby.status, "in_game");

    const leaveRes = await ctx.app.inject({
      method: "POST",
      url: `/v1/lobbies/${lobby.id}/leave`,
      headers: { authorization: `Bearer ${players[0].token}` },
    });
    assert.equal(leaveRes.statusCode, 200);
    assert.equal(leaveRes.json().lobby.hostPlayerId, players[1].id);
    assert.ok(p2Reconnect[0].length > 10);
  });

  it("ingests telemetry batches and aggregates spatial heatmap buckets", async () => {
    const ingest = await ctx.app.inject({
      method: "POST",
      url: "/v1/telemetry/batch",
      payload: {
        events: [
          { sessionId: "s1", sceneId: "ward_b", eventType: "death", posX: 4.1, posY: 0, posZ: 6.2 },
          { sessionId: "s2", sceneId: "ward_b", eventType: "death", posX: 4.8, posY: 1, posZ: 6.9 },
          { sessionId: "s3", sceneId: "ward_b", eventType: "jumpscare", posX: 12.2, posY: 0, posZ: -3.1 },
        ],
      },
    });
    assert.equal(ingest.statusCode, 202);
    assert.equal(ingest.json().accepted, 3);

    // Unauthorized heatmap rejected
    const denied = await ctx.app.inject({
      method: "GET",
      url: "/v1/telemetry/heatmap?sceneId=ward_b",
    });
    assert.equal(denied.statusCode, 403);

    // Admin heatmap returns aggregated death bucket (cellX=4, cellZ=6, count=2)
    const heatmap = await ctx.app.inject({
      method: "GET",
      url: "/v1/telemetry/heatmap?sceneId=ward_b&eventType=death&cellSize=2",
      headers: { "x-admin-api-key": TEST_ADMIN_KEY },
    });
    assert.equal(heatmap.statusCode, 200);
    const data = heatmap.json();
    assert.equal(data.buckets.length, 1);
    assert.equal(data.buckets[0].cellX, 4);
    assert.equal(data.buckets[0].cellZ, 6);
    assert.equal(data.buckets[0].count, 2);
    assert.equal(data.buckets[0].avgY, 0.5);
  });

  it("serves default remote config and protects admin updates", async () => {
    const getRes = await ctx.app.inject({ method: "GET", url: "/v1/config" });
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.json().values.scareCooldownSeconds, 45);

    const denyPut = await ctx.app.inject({
      method: "PUT",
      url: "/v1/config/scareCooldownSeconds",
      payload: { value: 30 },
    });
    assert.equal(denyPut.statusCode, 403);

    const putRes = await ctx.app.inject({
      method: "PUT",
      url: "/v1/config/scareCooldownSeconds",
      headers: { "x-admin-api-key": TEST_ADMIN_KEY },
      payload: { value: 30, description: "Tighter pacing for Halloween event" },
    });
    assert.equal(putRes.statusCode, 200);

    const verifyRes = await ctx.app.inject({ method: "GET", url: "/v1/config" });
    assert.equal(verifyRes.json().values.scareCooldownSeconds, 30);
  });
});
