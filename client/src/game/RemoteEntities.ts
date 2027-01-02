import * as THREE from 'three';
import type { Realm, RoomSnapshot } from '@tether/shared';
import {
  animateJulianRig,
  createJulianCharacterRig,
  triggerCharacterActivity,
  triggerCharacterShotFX,
  triggerCharacterTalking,
  type CharacterActivityKind,
  type JulianCharacterRig,
} from './CharacterModel.js';

export interface LocalThirdPersonSync {
  showLocalThirdPerson: boolean;
  localX: number;
  localY: number;
  localZ: number;
  localYaw: number;
  localPitch: number;
  localForward: number;
  localRight: number;
  localAiming: boolean;
  localJumping: boolean;
  localVerticalVel: number;
  localSpeaking: boolean;
  elapsedSec: number;
}

interface ShotTracerFX {
  line: THREE.Line;
  spark: THREE.Mesh;
  ttl: number;
  maxTtl: number;
}

export class RemoteEntities {
  private readonly group = new THREE.Group();
  private readonly playerRigs = new Map<string, JulianCharacterRig>();
  private readonly prevPlayerPos = new Map<string, { x: number; z: number }>();
  private readonly bodyRigs = new Map<string, JulianCharacterRig>();
  private readonly relicMeshes = new Map<string, THREE.Mesh>();
  private readonly pingMeshes = new Map<string, THREE.Mesh>();
  private readonly saltMeshes = new Map<string, THREE.Mesh>();
  private readonly shotTracers: ShotTracerFX[] = [];
  private readonly tetherLine: THREE.Line;
  private readonly shadowRunner: THREE.Mesh;
  private shadowRunnerTimer = 0;
  private readonly watcherMesh: THREE.Group;
  private readonly watcherLight: THREE.PointLight;
  private lowPowerMode = false;

  public setLowPowerMode(low: boolean): void {
    if (this.lowPowerMode === low) return;
    this.lowPowerMode = low;
    this.watcherLight.visible = !low;
    for (const rig of this.playerRigs.values()) {
      rig.lanternPointLight.visible = !low;
      rig.muzzleLight.visible = !low;
    }
  }

  public triggerShadowRunner(): void {
    this.shadowRunnerTimer = 1.1;
    this.shadowRunner.position.set(-5.8, 1.15, 1.5);
    this.shadowRunner.visible = true;
  }

  public onPlayerShot(payload: {
    playerId: string;
    originX: number;
    originZ: number;
    hitX: number;
    hitZ: number;
    hitEntity: boolean;
  }): void {
    const rig = this.playerRigs.get(payload.playerId);
    if (rig) {
      triggerCharacterShotFX(rig);
    }

    const start = new THREE.Vector3(payload.originX, 1.38, payload.originZ);
    const end = new THREE.Vector3(payload.hitX, payload.hitEntity ? 1.48 : 1.32, payload.hitZ);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const lineMat = new THREE.LineBasicMaterial({
      color: payload.hitEntity ? 0xff9a8b : 0xffe8b8,
      transparent: true,
      opacity: 0.92,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    this.group.add(line);

    const spark = new THREE.Mesh(
      new THREE.OctahedronGeometry(payload.hitEntity ? 0.22 : 0.11, 0),
      new THREE.MeshBasicMaterial({
        color: payload.hitEntity ? 0xff4040 : 0xffdf9a,
        transparent: true,
        opacity: 0.95,
      }),
    );
    spark.position.copy(end);
    this.group.add(spark);

    const maxTtl = payload.hitEntity ? 0.26 : 0.17;
    this.shotTracers.push({ line, spark, ttl: maxTtl, maxTtl });
  }

  public onPlayerActivity(
    playerId: string,
    kind: CharacterActivityKind,
    durationSec = 0.7,
  ): void {
    const rig = this.playerRigs.get(playerId);
    if (rig) {
      triggerCharacterActivity(rig, kind, durationSec);
    }
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public onPlayerTalking(playerId: string, durationSec = 2.6): void {
    const rig = this.playerRigs.get(playerId);
    if (rig) {
      triggerCharacterTalking(rig, durationSec);
    }
  }

  constructor(scene: THREE.Scene) {
    scene.add(this.group);

    // Sculpted gaunt Victorian shadow entity (broad draped shoulders, tattered shroud, recessed eyes)
    this.watcherMesh = new THREE.Group();
    const darkCloth = new THREE.MeshStandardMaterial({
      color: 0x0b090b,
      roughness: 0.96,
      metalness: 0.05,
    });

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 1.95, 10), darkCloth);
    torso.position.y = 1.05;
    torso.castShadow = true;
    this.watcherMesh.add(torso);

    // Broad gaunt shoulders & draped cloak arms
    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.36, 0.38), darkCloth);
    shoulders.position.set(0, 1.92, 0);
    shoulders.castShadow = true;
    this.watcherMesh.add(shoulders);

    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.055, 1.25, 8), darkCloth);
    leftArm.position.set(-0.46, 1.32, 0.08);
    leftArm.rotation.z = 0.14;
    const rightArm = leftArm.clone();
    rightArm.position.x = 0.46;
    rightArm.rotation.z = -0.14;
    this.watcherMesh.add(leftArm, rightArm);

    // Tilted pale-shadow head under deep hood
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 14), darkCloth);
    hood.scale.set(0.95, 1.15, 1.05);
    hood.position.set(0, 2.32, -0.02);
    this.watcherMesh.add(hood);

    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x3a3234, roughness: 0.85 }),
    );
    face.scale.set(0.88, 1.1, 0.6);
    face.position.set(0, 2.28, 0.14);
    this.watcherMesh.add(face);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), eyeMat);
    leftEye.position.set(-0.058, 2.31, 0.245);
    const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), eyeMat);
    rightEye.position.set(0.058, 2.31, 0.245);
    this.watcherMesh.add(leftEye, rightEye);

    this.watcherLight = new THREE.PointLight(0xff2222, 1.6, 5.5);
    this.watcherLight.position.set(0, 2.2, 0.55);
    this.watcherMesh.add(this.watcherLight);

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

  public sync(
    snapshot: RoomSnapshot,
    myUserId: string,
    myRealm: Realm,
    dt: number,
    localView?: LocalThirdPersonSync,
  ): void {
    const lerpAlpha = Math.min(1, dt * 12);
    const nowSec = localView?.elapsedSec ?? performance.now() * 0.001;

    // Sync Investigator character rigs (remote teammates + local Julian Vance in 3rd-person)
    const activeIds = new Set<string>();
    for (const p of snapshot.players) {
      if (!p.alive || p.role === 'watcher') continue;
      const isLocal = p.userId === myUserId;
      if (isLocal && !localView?.showLocalThirdPerson) continue;

      activeIds.add(p.userId);
      let rig = this.playerRigs.get(p.userId);
      if (rig && rig.characterId !== p.characterId) {
        this.group.remove(rig.root);
        this.playerRigs.delete(p.userId);
        rig = undefined;
      }
      if (!rig) {
        rig = createJulianCharacterRig({
          characterId: p.characterId,
          withLanternLight: !isLocal && !this.lowPowerMode, // Local player uses SceneManager.lanternLight; Ultra Low disables extra PointLights
        });
        if (this.lowPowerMode) {
          rig.lanternPointLight.visible = false;
          rig.muzzleLight.visible = false;
        }
        rig.root.position.set(
          isLocal && localView ? localView.localX : p.x,
          isLocal && localView ? localView.localY : p.y,
          isLocal && localView ? localView.localZ : p.z,
        );
        this.group.add(rig.root);
        this.playerRigs.set(p.userId, rig);
      }

      if (isLocal && localView) {
        rig.root.visible = !p.hidingSpotId;
        rig.root.position.set(localView.localX, localView.localY, localView.localZ);
        rig.root.rotation.y = localView.localYaw;

        const inputMag = Math.hypot(localView.localForward, localView.localRight);
        const baseSpd = p.crouching ? 2.0 : p.sprinting ? 6.2 : 3.8;
        const entityDist = Math.hypot(
          snapshot.entity.x - localView.localX,
          snapshot.entity.z - localView.localZ,
        );
        animateJulianRig(
          rig,
          {
            moveSpeed: inputMag > 0.1 ? baseSpd : 0,
            strafeAmount: localView.localRight,
            movingBackward: localView.localForward < -0.1,
            sprinting: p.sprinting && inputMag > 0.1,
            crouching: p.crouching,
            jumping: localView.localJumping,
            verticalVel: localView.localVerticalVel,
            aiming: localView.localAiming,
            reloading: p.reloadingUntilSec > snapshot.elapsedSec,
            lanternOn: p.lanternOn,
            carryingRelic: Boolean(p.carryingRelicId),
            realm: p.realm,
            pitch: localView.localPitch,
            sanity: p.sanity,
            entityDist,
            talking: localView.localSpeaking,
            activity: 'none',
          },
          dt,
          nowSec,
        );
      } else {
        rig.root.visible = p.realm === myRealm && !p.hidingSpotId;
        const prevX = rig.root.position.x;
        const prevY = rig.root.position.y;
        const prevZ = rig.root.position.z;
        rig.root.position.x += (p.x - rig.root.position.x) * lerpAlpha;
        rig.root.position.y += (p.y - rig.root.position.y) * Math.min(1, dt * 16);
        rig.root.position.z += (p.z - rig.root.position.z) * lerpAlpha;
        rig.root.rotation.y = p.yaw;

        const vx = dt > 0.0001 ? (rig.root.position.x - prevX) / dt : 0;
        const vy = dt > 0.0001 ? (rig.root.position.y - prevY) / dt : 0;
        const vz = dt > 0.0001 ? (rig.root.position.z - prevZ) / dt : 0;
        const speed = Math.hypot(vx, vz);
        const fx = -Math.sin(p.yaw);
        const fz = -Math.cos(p.yaw);
        const rx = Math.cos(p.yaw);
        const rz = -Math.sin(p.yaw);
        const forwardDot = speed > 0.05 ? (vx * fx + vz * fz) / speed : 0;
        const rightDot = speed > 0.05 ? (vx * rx + vz * rz) / speed : 0;
        const entityDist = Math.hypot(snapshot.entity.x - p.x, snapshot.entity.z - p.z);

        animateJulianRig(
          rig,
          {
            moveSpeed: speed,
            strafeAmount: rightDot,
            movingBackward: forwardDot < -0.25,
            sprinting: p.sprinting && speed > 0.25,
            crouching: p.crouching,
            jumping: p.y > 0.04,
            verticalVel: vy,
            aiming: p.aiming,
            reloading: p.reloadingUntilSec > snapshot.elapsedSec,
            lanternOn: p.lanternOn,
            carryingRelic: Boolean(p.carryingRelicId),
            realm: p.realm,
            pitch: p.pitch,
            sanity: p.sanity,
            entityDist,
            talking: false,
            activity: 'none',
          },
          dt,
          nowSec,
        );
      }
    }

    for (const [id, rig] of this.playerRigs.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(rig.root);
        this.playerRigs.delete(id);
        this.prevPlayerPos.delete(id);
      }
    }

    // Sync kneeling Julian Vance physical bodies left behind in the Seance Circle
    const bodyIds = new Set<string>();
    for (const b of snapshot.bodies) {
      bodyIds.add(b.playerId);
      let bodyRig = this.bodyRigs.get(b.playerId);
      if (bodyRig && bodyRig.characterId !== b.characterId) {
        this.group.remove(bodyRig.root);
        this.bodyRigs.delete(b.playerId);
        bodyRig = undefined;
      }
      if (!bodyRig) {
        bodyRig = createJulianCharacterRig({
          characterId: b.characterId,
          isKneelingBody: true,
          withLanternLight: false,
        });
        this.group.add(bodyRig.root);
        this.bodyRigs.set(b.playerId, bodyRig);
      }
      bodyRig.root.position.set(b.x, 0, b.z);
      bodyRig.root.rotation.y = b.yaw;
      animateJulianRig(
        bodyRig,
        {
          moveSpeed: 0,
          strafeAmount: 0,
          movingBackward: false,
          sprinting: false,
          crouching: false,
          aiming: false,
          reloading: false,
          lanternOn: false,
          carryingRelic: false,
          realm: 'house',
          pitch: -0.35,
          sanity: 80,
          entityDist: b.disturbed ? 2.0 : 12.0,
          disturbed: b.disturbed,
          talking: false,
          activity: 'kneeling_trance',
        },
        dt,
        nowSec,
      );
    }
    for (const [id, bodyRig] of this.bodyRigs.entries()) {
      if (!bodyIds.has(id)) {
        this.group.remove(bodyRig.root);
        this.bodyRigs.delete(id);
      }
    }

    // Animate fading silver-salt revolver bullet tracers & hit sparks
    for (let i = this.shotTracers.length - 1; i >= 0; i--) {
      const fx = this.shotTracers[i];
      fx.ttl -= dt;
      if (fx.ttl <= 0) {
        this.group.remove(fx.line);
        this.group.remove(fx.spark);
        fx.line.geometry.dispose();
        (fx.line.material as THREE.Material).dispose();
        fx.spark.geometry.dispose();
        (fx.spark.material as THREE.Material).dispose();
        this.shotTracers.splice(i, 1);
      } else {
        const alpha = fx.ttl / fx.maxTtl;
        (fx.line.material as THREE.LineBasicMaterial).opacity = alpha * 0.9;
        (fx.spark.material as THREE.MeshBasicMaterial).opacity = alpha;
        const sc = 1 + (1 - alpha) * 1.4;
        fx.spark.scale.set(sc, sc, sc);
      }
    }

    // Sync relics (visible strongly in The Veil)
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
      const endX = localView?.showLocalThirdPerson ? localView.localX : me.x;
      const endZ = localView?.showLocalThirdPerson ? localView.localZ : me.z;
      const posAttr = this.tetherLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      const segments = 15;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const x = myBody.x + (endX - myBody.x) * t;
        const z = myBody.z + (endZ - myBody.z) * t;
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
}
