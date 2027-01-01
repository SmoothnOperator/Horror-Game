import * as THREE from 'three';
import { SEANCE_CIRCLE, type DoorState, type Realm } from '@tether/shared';
import { createFirstPersonHandsRig, type FirstPersonHandsRig } from './CharacterModel.js';
import {
  applyFloor3Quality,
  loadThirdFloorModel,
  setFloor3RealmVisuals,
  syncFloor3Doors,
  type LoadedFloor3,
} from './Floor3Loader.js';
import { buildVictorianHouse, setHouseShaderMode, type BuiltHouse } from './HouseBuilder.js';
import { QUALITY_PRESETS, type QualityPreset } from './PerformanceProfile.js';

export interface Floor3StatusCallbacks {
  onProgress?: (pct: number) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
}

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly house: BuiltHouse;
  public floor3: LoadedFloor3 | null = null;
  public floor3Loaded = false;
  public floor3Progress = 0;
  public floor3Error: string | null = null;
  public readonly floor3SeanceRing: THREE.Mesh;
  public readonly lanternLight: THREE.SpotLight;
  public readonly fpHands: FirstPersonHandsRig;
  public readonly ambientLight: THREE.HemisphereLight;
  public readonly fillLight: THREE.DirectionalLight;
  private readonly dustPoints: THREE.Points;
  private readonly fog: THREE.FogExp2;
  private lightningTimer = 0;
  private currentRealm: Realm = 'house';
  private lastPowerOn = true;
  private quality: QualityPreset = QUALITY_PRESETS.balanced;
  private dynamicScaleMultiplier = 1.0;
  private lastBufW = 0;
  private lastBufH = 0;
  private lastDpr = 0;
  private statusCallbacks: Floor3StatusCallbacks = {};

  public setFloor3StatusCallbacks(cb: Floor3StatusCallbacks): void {
    this.statusCallbacks = cb;
    if (this.floor3Loaded) cb.onReady?.();
    else if (this.floor3Error) cb.onError?.(this.floor3Error);
    else if (this.floor3Progress > 0) cb.onProgress?.(this.floor3Progress);
  }

  public triggerLightningFlash(): void {
    this.lightningTimer = 0.42;
  }

  constructor(canvas: HTMLCanvasElement, initialPreset: QualityPreset = QUALITY_PRESETS.balanced) {
    this.quality = initialPreset;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c101a);
    this.fog = new THREE.FogExp2(0x11121a, 0.018);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(
      72,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      120,
    );
    this.camera.position.set(0, 1.62, 1.9);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: initialPreset.tier === 'high',
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.shadowMap.enabled = initialPreset.shadows;
    this.renderer.shadowMap.type = initialPreset.useSoftShadows
      ? THREE.PCFSoftShadowMap
      : THREE.PCFShadowMap;
    this.renderer.toneMapping = initialPreset.useToneMapping
      ? THREE.ACESFilmicToneMapping
      : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    // Moody moonlit-hotel hemisphere fill: crisp architectural readability with atmospheric depth
    this.ambientLight = new THREE.HemisphereLight(0xcbc2b0, 0x2b221e, 0.48);
    this.scene.add(this.ambientLight);

    // Subtle shadowless directional moon/sky fill for window framing & relief
    this.fillLight = new THREE.DirectionalLight(0x9fb6f5, 0.24);
    this.fillLight.position.set(8, 18, 12);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);

    // Player-attached warm storm lantern flashlight ([F] toggle)
    this.lanternLight = new THREE.SpotLight(0xffe1b5, 3.6, 22, Math.PI / 4.6, 0.72, 1.45);
    this.lanternLight.position.set(-0.22, -0.14, -0.12);
    this.lanternLight.target.position.set(0, -0.12, -5);
    this.lanternLight.castShadow = initialPreset.shadows;
    this.lanternLight.shadow.mapSize.set(
      initialPreset.shadowMapSize,
      initialPreset.shadowMapSize,
    );
    this.lanternLight.shadow.bias = -0.0008;
    this.lanternLight.shadow.normalBias = 0.04;
    this.camera.add(this.lanternLight);
    this.camera.add(this.lanternLight.target);

    // First-person hands rig
    this.fpHands = createFirstPersonHandsRig();
    this.camera.add(this.fpHands.root);
    this.scene.add(this.camera);

    // Legacy procedural Victorian house kept hidden so existing callers remain type-safe
    this.house = buildVictorianHouse();
    this.house.group.visible = false;
    this.scene.add(this.house.group);

    // Subtle glowing Seance Circle overlay positioned inside Floor 3's Upper Gallery
    const ringGeo = new THREE.RingGeometry(1.05, 1.32, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.floor3SeanceRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xd94646,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.floor3SeanceRing.position.set(SEANCE_CIRCLE.x, 0.028, SEANCE_CIRCLE.z);
    this.floor3SeanceRing.visible = false;
    this.scene.add(this.floor3SeanceRing);

    // Load Halcyon Vale Third Floor Blender GLB model
    const floorUrl = `${import.meta.env.BASE_URL}models/third_floor.glb`;
    loadThirdFloorModel(floorUrl, initialPreset.shadows, {
      onProgress: (pct) => {
        this.floor3Progress = pct;
        this.statusCallbacks.onProgress?.(pct);
      },
      onLoaded: (loaded) => {
        this.floor3 = loaded;
        this.floor3Loaded = true;
        this.floor3Progress = 100;
        this.scene.add(loaded.root);
        applyFloor3Quality(
          loaded,
          this.quality.enableHeroPointLights,
          this.quality.enableSecondaryLights,
          this.quality.shadows,
        );
        setFloor3RealmVisuals(loaded, this.currentRealm, this.lastPowerOn);
        this.statusCallbacks.onReady?.();
      },
      onError: () => {
        this.floor3Error = 'Failed to load third_floor.glb';
        this.statusCallbacks.onError?.(this.floor3Error);
      },
    });

    // Soft circular glowing dust motes spread across the 38m x 20m Third Floor footprint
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
      positions[i * 3] = (Math.random() - 0.5) * 36;
      positions[i * 3 + 1] = 0.3 + Math.random() * 2.7;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pGeo.setDrawRange(0, initialPreset.dustCount);
    this.dustPoints = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        map: dustSprite,
        color: 0xffead0,
        size: 0.075,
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

  public syncFloorDoors(doors: DoorState[], dt: number): void {
    if (this.floor3) {
      syncFloor3Doors(this.floor3, doors, dt);
    }
  }

  public applyQuality(preset: QualityPreset): void {
    this.quality = preset;

    setHouseShaderMode(this.house, preset.usePbrShaders);

    this.renderer.toneMapping = preset.useToneMapping
      ? THREE.ACESFilmicToneMapping
      : THREE.NoToneMapping;

    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = preset.useSoftShadows
      ? THREE.PCFSoftShadowMap
      : THREE.PCFShadowMap;
    this.lanternLight.visible = true;
    this.lanternLight.castShadow = preset.shadows;
    if (preset.shadows && this.lanternLight.shadow.mapSize.x !== preset.shadowMapSize) {
      this.lanternLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.lanternLight.shadow.map?.dispose();
      this.lanternLight.shadow.map = null;
    }

    if (this.floor3) {
      applyFloor3Quality(
        this.floor3,
        preset.enableHeroPointLights,
        preset.enableSecondaryLights,
        preset.shadows,
      );
    }

    this.dustPoints.visible = preset.dustCount > 0;
    if (preset.dustCount > 0) {
      this.dustPoints.geometry.setDrawRange(0, preset.dustCount);
    }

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
    const effectiveScale = Math.max(0.42, this.quality.renderScale * this.dynamicScaleMultiplier);
    const bufW = Math.max(426, Math.round(width * effectiveScale));
    const bufH = Math.max(240, Math.round(height * effectiveScale));

    if (dpr !== this.lastDpr) {
      this.lastDpr = dpr;
      this.renderer.setPixelRatio(dpr);
    }
    if (bufW !== this.lastBufW || bufH !== this.lastBufH) {
      this.lastBufW = bufW;
      this.lastBufH = bufH;
      this.renderer.setSize(bufW, bufH, false);
    }
  }

  public setRealmVisuals(realm: Realm, powerOn = true): void {
    if (this.currentRealm === realm && this.lastPowerOn === powerOn) return;
    this.currentRealm = realm;
    this.lastPowerOn = powerOn;

    if (this.floor3) {
      setFloor3RealmVisuals(this.floor3, realm, powerOn);
    }

    if (realm === 'veil') {
      this.scene.background = new THREE.Color(0x0a132c);
      this.fog.color.setHex(0x101c3c);
      this.fog.density = 0.028;
      this.ambientLight.color.setHex(0x88aeff);
      this.ambientLight.groundColor.setHex(0x28365a);
      this.ambientLight.intensity = powerOn ? 0.78 : 0.45;
      this.fillLight.color.setHex(0x96baff);
      this.fillLight.intensity = 0.35;
      this.lanternLight.color.setHex(0xb2ceff);
      (this.floor3SeanceRing.material as THREE.MeshBasicMaterial).color.setHex(0x5b8cff);
    } else {
      this.scene.background = new THREE.Color(0x0c101a);
      this.fog.color.setHex(0x11121a);
      this.fog.density = 0.018;
      this.ambientLight.color.setHex(0xcbc2b0);
      this.ambientLight.groundColor.setHex(0x2b221e);
      this.ambientLight.intensity = powerOn ? 0.48 : 0.24;
      this.fillLight.color.setHex(0x9fb6f5);
      this.fillLight.intensity = powerOn ? 0.24 : 0.12;
      this.lanternLight.color.setHex(0xffe1b5);
      (this.floor3SeanceRing.material as THREE.MeshBasicMaterial).color.setHex(0xd94646);
    }
  }

  public updateAtmosphere(elapsed: number, lanternOn: boolean, entityDist: number): void {
    if (this.dustPoints.visible) {
      this.dustPoints.rotation.y = elapsed * 0.012;
    }
    this.floor3SeanceRing.rotation.z = elapsed * 0.35;

    if (this.lightningTimer > 0) {
      this.lightningTimer = Math.max(0, this.lightningTimer - 0.016);
      const pulse = Math.sin(this.lightningTimer * 35) > 0 ? 1.85 : 0.85;
      this.ambientLight.intensity = pulse;
      this.ambientLight.color.setHex(0xcfe2ff);
    } else if (this.currentRealm === 'house') {
      this.ambientLight.color.setHex(0xcbc2b0);
    } else {
      this.ambientLight.color.setHex(0x88aeff);
    }

    const danger = Math.max(0, Math.min(1, 1 - entityDist / 12));
    const flicker =
      danger > 0.2 && Math.sin(elapsed * 37) * Math.cos(elapsed * 19) > 0.45 ? 0.45 : 1.0;
    this.lanternLight.intensity = lanternOn ? (3.6 + Math.sin(elapsed * 7) * 0.2) * flicker : 0.0;
  }

  public setLanternCameraOffset(thirdPerson: boolean, cameraBackDist: number): void {
    if (thirdPerson) {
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
