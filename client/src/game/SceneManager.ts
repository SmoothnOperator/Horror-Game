import * as THREE from 'three';
import type { Realm } from '@tether/shared';
import { buildVictorianHouse, type BuiltHouse } from './HouseBuilder.js';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly house: BuiltHouse;
  public readonly lanternLight: THREE.SpotLight;
  public readonly ambientLight: THREE.HemisphereLight;
  private readonly beamCone: THREE.Mesh;
  private readonly dustPoints: THREE.Points;
  private readonly fog: THREE.FogExp2;
  private lightningTimer = 0;
  private currentRealm: Realm = 'house';

  public triggerLightningFlash(): void {
    this.lightningTimer = 0.42;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070809);
    this.fog = new THREE.FogExp2(0x090a0b, 0.072);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(
      72,
      window.innerWidth / window.innerHeight,
      0.1,
      80,
    );
    this.camera.position.set(0, 1.6, 10.5);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.resize();

    this.ambientLight = new THREE.HemisphereLight(0x6b6064, 0x24191b, 0.78);
    this.scene.add(this.ambientLight);

    // Player-attached flickering lantern flashlight with real shadows
    this.lanternLight = new THREE.SpotLight(0xffe1b5, 5.2, 26, Math.PI / 5.0, 0.7, 1.15);
    this.lanternLight.position.set(0.18, -0.1, 0);
    this.lanternLight.target.position.set(0, -0.12, -5);
    this.lanternLight.castShadow = true;
    this.lanternLight.shadow.mapSize.set(1024, 1024);
    this.lanternLight.shadow.bias = -0.0005;
    this.camera.add(this.lanternLight);
    this.camera.add(this.lanternLight.target);

    // Soft feathered flashlight cone disabled in favor of clean real SpotLight shadows
    const beamGeo = new THREE.ConeGeometry(0.01, 0.01, 4);
    this.beamCone = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.beamCone.visible = false;
    this.scene.add(this.camera);

    this.house = buildVictorianHouse();
    this.scene.add(this.house.group);

    // Soft circular glowing dust motes (never harsh square pixels)
    const pCanvas = document.createElement('canvas');
    pCanvas.width = 64;
    pCanvas.height = 64;
    const pctx = pCanvas.getContext('2d')!;
    const pGrad = pctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    pGrad.addColorStop(0, 'rgba(255, 238, 210, 0.9)');
    pGrad.addColorStop(0.4, 'rgba(255, 224, 180, 0.35)');
    pGrad.addColorStop(1, 'rgba(255, 224, 180, 0)');
    pctx.fillStyle = pGrad;
    pctx.fillRect(0, 0, 64, 64);
    const dustSprite = new THREE.CanvasTexture(pCanvas);

    const count = 320;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 30;
      positions[i * 3 + 1] = Math.random() * 3.4;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 26;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.dustPoints = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        map: dustSprite,
        color: 0xffead0,
        size: 0.085,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.scene.add(this.dustPoints);

    window.addEventListener('resize', () => this.resize());
  }

  public resize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
  }

  public setRealmVisuals(realm: Realm): void {
    if (this.currentRealm === realm) return;
    this.currentRealm = realm;

    if (realm === 'veil') {
      this.scene.background = new THREE.Color(0x05091b);
      this.fog.color.setHex(0x091130);
      this.fog.density = 0.105;
      this.ambientLight.color.setHex(0x5d88e8);
      this.ambientLight.intensity = 0.52;
      this.house.wallMat.color.setHex(0x6e88cc);
      this.house.floorMat.color.setHex(0x526499);
      this.lanternLight.color.setHex(0x9fc2ff);
      (this.house.seanceRing.material as THREE.MeshBasicMaterial).color.setHex(0x5b8cff);
    } else {
      this.scene.background = new THREE.Color(0x070809);
      this.fog.color.setHex(0x090a0b);
      this.fog.density = 0.072;
      this.ambientLight.color.setHex(0x6b6064);
      this.ambientLight.intensity = 0.78;
      this.house.wallMat.color.setHex(0xffffff);
      this.house.floorMat.color.setHex(0xffffff);
      this.lanternLight.color.setHex(0xffe1b5);
      (this.house.seanceRing.material as THREE.MeshBasicMaterial).color.setHex(0xd94646);
    }
  }

  public updateAtmosphere(elapsed: number, lanternOn: boolean, entityDist: number): void {
    // Subtle dust drift
    this.dustPoints.rotation.y = elapsed * 0.025;
    this.house.seanceRing.rotation.z = elapsed * 0.35;

    // Brief pale-blue lightning flash across the manor
    if (this.lightningTimer > 0) {
      this.lightningTimer = Math.max(0, this.lightningTimer - 0.016);
      const pulse = Math.sin(this.lightningTimer * 35) > 0 ? 2.6 : 0.9;
      this.ambientLight.intensity = pulse;
      this.ambientLight.color.setHex(0xbcd8ff);
    }

    // Lantern & volumetric beam flicker when entity approaches
    const danger = Math.max(0, Math.min(1, 1 - entityDist / 12));
    const flicker =
      danger > 0.2 && Math.sin(elapsed * 37) * Math.cos(elapsed * 19) > 0.45 ? 0.35 : 1.0;
    this.lanternLight.intensity = lanternOn ? (6.4 + Math.sin(elapsed * 7) * 0.25) * flicker : 0.0;
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
