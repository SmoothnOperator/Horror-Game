import * as THREE from 'three';
import type { Realm } from '@tether/shared';
import { createFirstPersonHandsRig, type FirstPersonHandsRig } from './CharacterModel.js';
import { buildVictorianHouse, type BuiltHouse } from './HouseBuilder.js';
import { QUALITY_PRESETS, type QualityPreset } from './PerformanceProfile.js';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly house: BuiltHouse;
  public readonly lanternLight: THREE.SpotLight;
  public readonly fpHands: FirstPersonHandsRig;
  public readonly ambientLight: THREE.HemisphereLight;
  private readonly dustPoints: THREE.Points;
  private readonly fog: THREE.FogExp2;
  private lightningTimer = 0;
  private currentRealm: Realm = 'house';
  private quality: QualityPreset = QUALITY_PRESETS.balanced;

  public triggerLightningFlash(): void {
    this.lightningTimer = 0.42;
  }

  constructor(canvas: HTMLCanvasElement, initialPreset: QualityPreset = QUALITY_PRESETS.balanced) {
    this.quality = initialPreset;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070809);
    this.fog = new THREE.FogExp2(0x090a0b, 0.072);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(
      72,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      80,
    );
    this.camera.position.set(0, 1.6, 10.5);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: initialPreset.tier === 'high',
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.shadowMap.enabled = initialPreset.shadows;
    this.renderer.shadowMap.type = initialPreset.useSoftShadows
      ? THREE.PCFSoftShadowMap
      : THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.ambientLight = new THREE.HemisphereLight(0x6b6064, 0x24191b, 0.78);
    this.scene.add(this.ambientLight);

    // Player-attached flickering lantern flashlight
    this.lanternLight = new THREE.SpotLight(0xffe1b5, 5.6, 26, Math.PI / 5.0, 0.7, 1.15);
    this.lanternLight.position.set(-0.22, -0.14, -0.12);
    this.lanternLight.target.position.set(0, -0.12, -5);
    this.lanternLight.castShadow = initialPreset.shadows;
    this.lanternLight.shadow.mapSize.set(
      initialPreset.shadowMapSize,
      initialPreset.shadowMapSize,
    );
    this.lanternLight.shadow.bias = -0.0005;
    this.camera.add(this.lanternLight);
    this.camera.add(this.lanternLight.target);

    // First-person Julian Vance hands (left storm lantern + right silver-salt revolver)
    this.fpHands = createFirstPersonHandsRig();
    this.camera.add(this.fpHands.root);
    this.scene.add(this.camera);

    this.house = buildVictorianHouse();
    this.scene.add(this.house.group);

    // Soft circular glowing dust motes (drawn via setDrawRange to match device tier without reallocation)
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

    const maxDust = QUALITY_PRESETS.high.dustCount;
    const positions = new Float32Array(maxDust * 3);
    for (let i = 0; i < maxDust; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 30;
      positions[i * 3 + 1] = Math.random() * 3.4;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 26;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pGeo.setDrawRange(0, initialPreset.dustCount);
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

    this.applyQuality(initialPreset);
    window.addEventListener('resize', () => this.resize());
  }

  public applyQuality(preset: QualityPreset): void {
    this.quality = preset;

    // Shadows
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = preset.useSoftShadows
      ? THREE.PCFSoftShadowMap
      : THREE.PCFShadowMap;
    this.lanternLight.castShadow = preset.shadows;
    if (preset.shadows && this.lanternLight.shadow.mapSize.x !== preset.shadowMapSize) {
      this.lanternLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.lanternLight.shadow.map?.dispose();
      this.lanternLight.shadow.map = null;
    }

    // Secondary room lights (Smooth mode keeps 5 hero lights + gentle ambient fill so mood stays intact)
    for (const light of this.house.secondaryLights) {
      light.visible = preset.enableSecondaryLights;
    }

    // Dust particle budget
    this.dustPoints.geometry.setDrawRange(0, preset.dustCount);

    this.resize();
  }

  public getQualityTier(): QualityPreset['tier'] {
    return this.quality.tier;
  }

  public resize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio);
    this.renderer.setPixelRatio(dpr);
    // Internal buffer scaled by renderScale; CSS fills 100vw × 100dvh seamlessly
    this.renderer.setSize(
      Math.max(320, Math.round(width * this.quality.renderScale)),
      Math.max(200, Math.round(height * this.quality.renderScale)),
      false,
    );
  }

  public setRealmVisuals(realm: Realm): void {
    if (this.currentRealm === realm) return;
    this.currentRealm = realm;

    if (realm === 'veil') {
      this.scene.background = new THREE.Color(0x05091b);
      this.fog.color.setHex(0x091130);
      this.fog.density = 0.105;
      this.ambientLight.color.setHex(0x5d88e8);
      this.ambientLight.intensity = 0.56;
      this.house.wallMat.color.setHex(0x6e88cc);
      this.house.floorMat.color.setHex(0x526499);
      this.lanternLight.color.setHex(0x9fc2ff);
      (this.house.seanceRing.material as THREE.MeshBasicMaterial).color.setHex(0x5b8cff);
    } else {
      this.scene.background = new THREE.Color(0x070809);
      this.fog.color.setHex(0x090a0b);
      this.fog.density = 0.072;
      this.ambientLight.color.setHex(0x6b6064);
      this.ambientLight.intensity = 0.85;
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

    // Lantern flicker when entity approaches
    const danger = Math.max(0, Math.min(1, 1 - entityDist / 12));
    const flicker =
      danger > 0.2 && Math.sin(elapsed * 37) * Math.cos(elapsed * 19) > 0.45 ? 0.35 : 1.0;
    this.lanternLight.intensity = lanternOn ? (6.6 + Math.sin(elapsed * 7) * 0.25) * flicker : 0.0;
  }

  public setLanternCameraOffset(thirdPerson: boolean, cameraBackDist: number): void {
    if (thirdPerson) {
      // Project spotlight from just ahead of Julian's held lantern so his 3D body doesn't self-occlude
      const forwardOffset = -Math.max(0.4, cameraBackDist + 0.28);
      this.lanternLight.position.set(-0.34, -0.22, forwardOffset);
      this.lanternLight.target.position.set(0, -0.24, forwardOffset - 6.0);
    } else {
      this.lanternLight.position.set(-0.22, -0.14, -0.12);
      this.lanternLight.target.position.set(0, -0.12, -5.0);
    }
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
