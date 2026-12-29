import * as THREE from 'three';
import type { Realm, RoomSnapshot } from '@tether/shared';

export class RemoteEntities {
  private readonly group = new THREE.Group();
  private readonly playerMeshes = new Map<string, THREE.Group>();
  private readonly bodyMeshes = new Map<string, THREE.Group>();
  private readonly relicMeshes = new Map<string, THREE.Mesh>();
  private readonly pingMeshes = new Map<string, THREE.Mesh>();
  private readonly saltMeshes = new Map<string, THREE.Mesh>();
  private readonly tetherLine: THREE.Line;
  private readonly shadowRunner: THREE.Mesh;
  private shadowRunnerTimer = 0;
  private readonly watcherMesh: THREE.Group;

  public triggerShadowRunner(): void {
    this.shadowRunnerTimer = 1.1;
    this.shadowRunner.position.set(-5.8, 1.15, 1.5);
    this.shadowRunner.visible = true;
  }

  constructor(scene: THREE.Scene) {
    scene.add(this.group);

    // Build The Watcher (Insidious-inspired shadow stalker with glowing red eyes)
    this.watcherMesh = new THREE.Group();
    const cloak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.58, 2.35, 12),
      new THREE.MeshStandardMaterial({ color: 0x090708, roughness: 0.98 }),
    );
    cloak.position.y = 1.18;
    this.watcherMesh.add(cloak);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 14, 14),
      new THREE.MeshStandardMaterial({ color: 0x160d0e, roughness: 0.9 }),
    );
    head.position.y = 2.48;
    this.watcherMesh.add(head);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), eyeMat);
    leftEye.position.set(-0.08, 2.5, 0.21);
    const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), eyeMat);
    rightEye.position.set(0.08, 2.5, 0.21);
    this.watcherMesh.add(leftEye, rightEye);

    const watcherLight = new THREE.PointLight(0xff2222, 2.4, 7);
    watcherLight.position.set(0, 2.3, 0.4);
    this.watcherMesh.add(watcherLight);

    this.group.add(this.watcherMesh);

    // Glowing curved astral tether line connecting player in The Veil back to their body
    const tetherPoints = Array.from({ length: 16 }, () => new THREE.Vector3(0, 0.8, 0));
    const lineGeo = new THREE.BufferGeometry().setFromPoints(tetherPoints);
    this.tetherLine = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0x6ea6ff, transparent: true, opacity: 0.78 }),
    );
    this.tetherLine.visible = false;
    this.group.add(this.tetherLine);

    // Jump-scare shadow runner dashing across the Central Corridor
    this.shadowRunner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.42, 2.2, 8),
      new THREE.MeshBasicMaterial({ color: 0x050508, transparent: true, opacity: 0.92 }),
    );
    this.shadowRunner.visible = false;
    this.group.add(this.shadowRunner);
  }

  public sync(snapshot: RoomSnapshot, myUserId: string, myRealm: Realm, dt: number): void {
    const lerpAlpha = Math.min(1, dt * 11);

    // Sync remote teammates
    const activeIds = new Set<string>();
    for (const p of snapshot.players) {
      if (p.userId === myUserId || !p.alive) continue;
      activeIds.add(p.userId);

      let mesh = this.playerMeshes.get(p.userId);
      if (!mesh) {
        mesh = this.createPlayerMesh();
        this.group.add(mesh);
        this.playerMeshes.set(p.userId, mesh);
      }

      mesh.visible = p.realm === myRealm;
      mesh.position.x += (p.x - mesh.position.x) * lerpAlpha;
      mesh.position.z += (p.z - mesh.position.z) * lerpAlpha;
      mesh.rotation.y = p.yaw;
    }

    for (const [id, mesh] of this.playerMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(mesh);
        this.playerMeshes.delete(id);
      }
    }

    // Sync kneeling physical bodies left behind in the house
    const bodyIds = new Set<string>();
    for (const b of snapshot.bodies) {
      bodyIds.add(b.playerId);
      let bm = this.bodyMeshes.get(b.playerId);
      if (!bm) {
        bm = this.createBodyMesh();
        this.group.add(bm);
        this.bodyMeshes.set(b.playerId, bm);
      }
      bm.position.set(b.x, 0, b.z);
      bm.rotation.y = b.yaw;
    }
    for (const [id, bm] of this.bodyMeshes.entries()) {
      if (!bodyIds.has(id)) {
        this.group.remove(bm);
        this.bodyMeshes.delete(id);
      }
    }

    // Sync relics (visible strongly in The Veil, faint ghost pulse in house)
    const relicIds = new Set<string>();
    for (const r of snapshot.relics) {
      if (r.deposited || r.carrierId) continue;
      relicIds.add(r.id);
      let rm = this.relicMeshes.get(r.id);
      if (!rm) {
        rm = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.28, 0),
          new THREE.MeshStandardMaterial({
            color: 0x76b0ff,
            emissive: 0x3b7fff,
            emissiveIntensity: 1.5,
          }),
        );
        this.group.add(rm);
        this.relicMeshes.set(r.id, rm);
      }
      rm.visible = myRealm === 'veil';
      rm.position.set(r.x, 1.0 + Math.sin(performance.now() * 0.004) * 0.16, r.z);
      rm.rotation.y += dt * 1.8;
    }
    for (const [id, rm] of this.relicMeshes.entries()) {
      if (!relicIds.has(id)) {
        this.group.remove(rm);
        this.relicMeshes.delete(id);
      }
    }

    // Update player's curved catenary astral tether line (turns crimson when strained!)
    const myBody = snapshot.bodies.find((b) => b.playerId === myUserId);
    const me = snapshot.players.find((p) => p.userId === myUserId);
    if (myBody && me && myRealm === 'veil') {
      const posAttr = this.tetherLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      const segments = 15;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const x = myBody.x + (me.x - myBody.x) * t;
        const z = myBody.z + (me.z - myBody.z) * t;
        const sag = Math.sin(t * Math.PI) * -0.45;
        const y = 0.85 + (1.15 - 0.85) * t + sag;
        posAttr.setXYZ(i, x, y, z);
      }
      posAttr.needsUpdate = true;
      const lMat = this.tetherLine.material as THREE.LineBasicMaterial;
      lMat.color.setHex(me.tetherIntegrity < 30 || myBody.disturbed ? 0xff3b3b : 0x6ea6ff);
      this.tetherLine.visible = true;
    } else {
      this.tetherLine.visible = false;
    }

    // Sync world ping beacons (G key)
    const activePingIds = new Set<string>();
    for (const ping of snapshot.pings) {
      activePingIds.add(ping.id);
      let pm = this.pingMeshes.get(ping.id);
      if (!pm) {
        pm = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.1, 2.8, 8),
          new THREE.MeshBasicMaterial({
            color: ping.type === 'danger' ? 0xff3b3b : 0xffdf7a,
            transparent: true,
            opacity: 0.45,
          }),
        );
        this.group.add(pm);
        this.pingMeshes.set(ping.id, pm);
      }
      pm.position.set(ping.x, 1.4, ping.z);
      pm.scale.y = 0.85 + Math.sin(performance.now() * 0.008) * 0.15;
    }
    for (const [id, pm] of this.pingMeshes.entries()) {
      if (!activePingIds.has(id)) {
        this.group.remove(pm);
        this.pingMeshes.delete(id);
      }
    }

    // Sync salt barrier rings poured by players
    const activeSaltIds = new Set<string>();
    for (const s of snapshot.saltBarriers) {
      if (s.broken) continue;
      activeSaltIds.add(s.id);
      let sm = this.saltMeshes.get(s.id);
      if (!sm) {
        sm = new THREE.Mesh(
          new THREE.RingGeometry(0.55, 0.85, 24),
          new THREE.MeshBasicMaterial({
            color: 0xf4f4f8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.82,
          }),
        );
        sm.rotation.x = -Math.PI / 2;
        this.group.add(sm);
        this.saltMeshes.set(s.id, sm);
      }
      sm.position.set(s.x, 0.04, s.z);
    }
    for (const [id, sm] of this.saltMeshes.entries()) {
      if (!activeSaltIds.has(id)) {
        this.group.remove(sm);
        this.saltMeshes.delete(id);
      }
    }

    // Sync The Watcher
    const e = snapshot.entity;
    this.watcherMesh.position.x += (e.x - this.watcherMesh.position.x) * lerpAlpha;
    this.watcherMesh.position.z += (e.z - this.watcherMesh.position.z) * lerpAlpha;
    this.watcherMesh.rotation.y = e.yaw;
    this.watcherMesh.visible = myRealm === 'veil' || e.aiState === 'hunt';

    // Animate fleeting corridor shadow runner scare
    if (this.shadowRunnerTimer > 0) {
      this.shadowRunnerTimer -= dt;
      this.shadowRunner.position.x += dt * 11.5;
      if (this.shadowRunnerTimer <= 0) {
        this.shadowRunner.visible = false;
      }
    }
  }

  private createPlayerMesh(): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 1.0, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0x48566a, roughness: 0.7 }),
    );
    body.position.y = 0.85;
    g.add(body);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xd6bfa9 }),
    );
    head.position.y = 1.62;
    g.add(head);

    const light = new THREE.PointLight(0xffe1b5, 0.8, 5);
    light.position.set(0, 1.25, 0.4);
    g.add(light);
    return g;
  }

  private createBodyMesh(): THREE.Group {
    const g = new THREE.Group();
    const form = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 0.55, 6, 10),
      new THREE.MeshStandardMaterial({
        color: 0x2a3140,
        emissive: 0x16306e,
        emissiveIntensity: 0.55,
      }),
    );
    form.position.y = 0.55;
    g.add(form);

    // Thin vertical astral tether beam
    const tether = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 3.2, 6),
      new THREE.MeshBasicMaterial({ color: 0x6ea6ff, transparent: true, opacity: 0.55 }),
    );
    tether.position.y = 1.6;
    g.add(tether);
    return g;
  }
}
