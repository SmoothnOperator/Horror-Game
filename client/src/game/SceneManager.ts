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
  public readonly fillLight: THREE.DirectionalLight;
  private readonly dustPoints: THREE.Points;
  private readonly fog: THREE.FogExp2;
  private lightningTimer = 0;
  private currentRealm: Realm = 'house';
  private quality: QualityPreset = QUALITY_PRESETS.balanced;
  private dynamicScaleMultiplier = 1.0;
  private lastBufW = 0;
  private lastBufH = 0;
  private lastDpr = 0;

  public triggerLightningFlash(): void {
    this.lightningTimer = 0.42;
  }

  constructor(canvas: HTMLCanvasElement, initialPreset: QualityPreset = QUALITY_PRESETS.balanced) {
    this.quality = initialPreset;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1f1a19);
    this.fog = new THREE.FogExp2(0x282220, 0.014);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(
      72,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      65,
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
    this.renderer.toneMappingExposure = 1.25;

    // Bright, even hemisphere fill so the entire house environment is clearly visible
    this.ambientLight = new THREE.HemisphereLight(0xf6efe6, 0x9e8a80, 1.55);
    this.scene.add(this.ambientLight);

    // Shadowless directional fill gives crisp 3D depth across walls, floors, doors & characters
    this.fillLight = new THREE.DirectionalLight(0xfff2e0, 0.78);
    this.fillLight.position.set(8, 16, 12);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);

    // Player-attached lantern flashlight (extra warm highlight on [F], no longer required to see)
    this.lanternLight = new THREE.SpotLight(0xffe8c8, 3.6, 24, Math.PI / 4.8, 0.75, 1.15);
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
        size: 0.08,
        transparent: true,
        opacity: 0.28,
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

    // Secondary room lights (Ultra/Smooth keep hero lights + bright hemisphere/directional fill)
    for (const light of this.house.secondaryLights) {
      light.visible = preset.enableSecondaryLights;
    }

    // Toggle bump maps off on Ultra tier to save texture fetches on low-end GPUs
    const nextWallBump = preset.useBumpMaps ? this.house.wallBumpMap : null;
    if (this.house.wallMat.bumpMap !== nextWallBump) {
      this.house.wallMat.bumpMap = nextWallBump;
      this.house.wallMat.needsUpdate = true;
    }
    const nextFloorBump = preset.useBumpMaps ? this.house.floorBumpMap : null;
    if (this.house.floorMat.bumpMap !== nextFloorBump) {
      this.house.floorMat.bumpMap = nextFloorBump;
      this.house.floorMat.needsUpdate = true;
    }

    // Dust particle budget
    this.dustPoints.geometry.setDrawRange(0, preset.dustCount);

    this.resize();
  }

  public setDynamicScale(multiplier: number): void {
    const clamped = Math.max(0.84, Math.min(1.0, multiplier));
    if (Math.abs(clamped - this.dynamicScaleMultiplier) < 0.01) return;
    this.dynamicScaleMultiplier = clamped;
    this.resize();
  }

  public getQualityTier(): QualityPreset['tier'] {
    return this.quality.tier;
  }

  public resize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const aspect = width / height;
    if (Math.abs(this.camera.aspect - aspect) > 0.001) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    const dpr = Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio);
    const effectiveScale = Math.max(0.5, this.quality.renderScale * this.dynamicScaleMultiplier);
    const bufW = Math.max(320, Math.round(width * effectiveScale));
    const bufH = Math.max(200, Math.round(height * effectiveScale));

    if (dpr !== this.lastDpr) {
      this.lastDpr = dpr;
      this.renderer.setPixelRatio(dpr);
    }
    if (bufW !== this.lastBufW || bufH !== this.lastBufH) {
      this.lastBufW = bufW;
      this.lastBufH = bufH;
      // Internal buffer scaled by effectiveScale; CSS fills 100vw × 100dvh seamlessly
      this.renderer.setSize(bufW, bufH, false);
    }
  }

  public setRealmVisuals(realm: Realm): void {
    if (this.currentRealm === realm) return;
    this.currentRealm = realm;

    if (realm === 'veil') {
      this.scene.background = new THREE.Color(0x101c3a);
      this.fog.color.setHex(0x16244a);
      this.fog.density = 0.024;
      this.ambientLight.color.setHex(0xa6c4ff);
      this.ambientLight.groundColor.setHex(0x4b608e);
      this.ambientLight.intensity = 1.3;
      this.fillLight.color.setHex(0xb5d0ff);
      this.fillLight.intensity = 0.62;
      this.house.wallMat.color.setHex(0x9eb8f0);
      this.house.floorMat.color.setHex(0x8aa2da);
      this.lanternLight.color.setHex(0xbcd6ff);
      (this.house.seanceRing.material as THREE.MeshBasicMaterial).color.setHex(0x5b8cff);
    } else {
      this.scene.background = new THREE.Color(0x1f1a19);
      this.fog.color.setHex(0x282220);
      this.fog.density = 0.014;
      this.ambientLight.color.setHex(0xf6efe6);
      this.ambientLight.groundColor.setHex(0x9e8a80);
      this.ambientLight.intensity = 1.55;
      this.fillLight.color.setHex(0xfff2e0);
      this.fillLight.intensity = 0.78;
      this.house.wallMat.color.setHex(0xffffff);
      this.house.floorMat.color.setHex(0xffffff);
      this.lanternLight.color.setHex(0xffe8c8);
      (this.house.seanceRing.material as THREE.MeshBasicMaterial).color.setHex(0xd94646);
    }
  }

  public updateAtmosphere(elapsed: number, lanternOn: boolean, entityDist: number): void {
    // Subtle dust drift
    this.dustPoints.rotation.y = elapsed * 0.02;
    this.house.seanceRing.rotation.z = elapsed * 0.35;

    // Brief pale-blue lightning flash across the manor
    if (this.lightningTimer > 0) {
      this.lightningTimer = Math.max(0, this.lightningTimer - 0.016);
      const pulse = Math.sin(this.lightningTimer * 35) > 0 ? 2.4 : 1.35;
      this.ambientLight.intensity = pulse;
      this.ambientLight.color.setHex(0xcfe2ff);
    } else if (this.currentRealm === 'house') {
      this.ambientLight.color.setHex(0xf6efe6);
    } else {
      this.ambientLight.color.setHex(0xa6c4ff);
    }

    // Lantern flicker when entity approaches
    const danger = Math.max(0, Math.min(1, 1 - entityDist / 12));
    const flicker =
      danger > 0.2 && Math.sin(elapsed * 37) * Math.cos(elapsed * 19) > 0.45 ? 0.45 : 1.0;
    this.lanternLight.intensity = lanternOn ? (3.6 + Math.sin(elapsed * 7) * 0.2) * flicker : 0.0;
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
