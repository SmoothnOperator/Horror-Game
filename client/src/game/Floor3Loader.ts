import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DoorState, Realm } from '@tether/shared';
import { FLOOR3_DOORS } from '@tether/shared';

interface Floor3LightEntry {
  light: THREE.Light;
  baseIntensity: number;
  baseColor: THREE.Color;
  isHero: boolean;
}

interface Floor3DoorEntry {
  obj: THREE.Object3D;
  closedPos: THREE.Vector3;
  slideDir: THREE.Vector3;
  slideDist: number;
}

export interface LoadedFloor3 {
  root: THREE.Group;
  doorEntries: Map<string, Floor3DoorEntry>;
  heroLights: Floor3LightEntry[];
  secondaryLights: Floor3LightEntry[];
  allLights: Floor3LightEntry[];
  ambientTintMaterials: THREE.MeshStandardMaterial[];
}

const HERO_LIGHT_RE = /^LIGHT_(Crossing|GrandStair|UpperGallery|LiftLobby|Corridor|Moon)/i;
const POINT_LIGHT_INTENSITY_SCALE = 0.00058;
const DIR_LIGHT_INTENSITY_SCALE = 0.00018;

const DOOR_DEF_BY_NODE = new Map(FLOOR3_DOORS.map((d) => [d.nodeName, d]));

export interface Floor3LoadCallbacks {
  onProgress?: (pct: number) => void;
  onLoaded?: (floor3: LoadedFloor3) => void;
  onError?: (err: unknown) => void;
}

export function loadThirdFloorModel(
  url: string,
  enableShadows: boolean,
  callbacks: Floor3LoadCallbacks = {},
): void {
  const loader = new GLTFLoader();
  loader.load(
    url,
    (gltf) => {
      const root = gltf.scene;
      root.name = 'ThirdFloorGLB';

      const doorEntries = new Map<string, Floor3DoorEntry>();
      const heroLights: Floor3LightEntry[] = [];
      const secondaryLights: Floor3LightEntry[] = [];
      const allLights: Floor3LightEntry[] = [];
      const seenMats = new Set<THREE.MeshStandardMaterial>();
      const ambientTintMaterials: THREE.MeshStandardMaterial[] = [];

      root.traverse((obj) => {
        // Index interactive DOOR_* nodes
        if (obj.name && obj.name.startsWith('DOOR_')) {
          const def = DOOR_DEF_BY_NODE.get(obj.name);
          const id = def ? def.id : obj.name.toLowerCase();
          const localRight = new THREE.Vector3(1, 0, 0).applyQuaternion(obj.quaternion).normalize();
          const width = def ? def.width : 1.2;
          doorEntries.set(id, {
            obj,
            closedPos: obj.position.clone(),
            slideDir: localRight,
            slideDist: Math.max(0.95, width - 0.14),
          });
        }

        // Tune KHR_lights_punctual lights exported from Blender candela values
        if ((obj as THREE.Light).isLight) {
          const light = obj as THREE.Light;
          const isPoint = (light as THREE.PointLight).isPointLight;
          const isDir = (light as THREE.DirectionalLight).isDirectionalLight;
          if (isPoint) {
            const pl = light as THREE.PointLight;
            pl.intensity = Math.min(4.6, Math.max(0.9, pl.intensity * POINT_LIGHT_INTENSITY_SCALE));
            pl.decay = 2;
            pl.distance = Math.min(14, Math.max(6.0, pl.distance || 9.5));
            pl.castShadow = false;
          } else if (isDir) {
            light.intensity = Math.min(0.4, Math.max(0.12, light.intensity * DIR_LIGHT_INTENSITY_SCALE));
            light.castShadow = false;
          }

          const isHero = HERO_LIGHT_RE.test(light.name || '');
          const entry: Floor3LightEntry = {
            light,
            baseIntensity: light.intensity,
            baseColor: light.color.clone(),
            isHero,
          };
          allLights.push(entry);
          if (isHero) heroLights.push(entry);
          else secondaryLights.push(entry);
        }

        // Tune meshes & blood decal materials
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          const objName = mesh.name || obj.parent?.name || '';
          const noShadowCast = /^(SLAB_|COL_wall_|Blood_|Corr_Runner_|Gal_Persian_)/.test(objName);
          mesh.receiveShadow = true;
          mesh.castShadow = enableShadows && !noShadowCast;

          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            if (!mat) continue;
            const std = mat as THREE.MeshStandardMaterial;
            if (std.name && std.name.startsWith('MAT_Blood_')) {
              std.transparent = true;
              std.depthWrite = false;
              std.polygonOffset = true;
              std.polygonOffsetFactor = -2;
              std.polygonOffsetUnits = -2;
            }
            if (std.isMeshStandardMaterial && !seenMats.has(std)) {
              seenMats.add(std);
              ambientTintMaterials.push(std);
            }
          }
        }
      });

      callbacks.onLoaded?.({
        root,
        doorEntries,
        heroLights,
        secondaryLights,
        allLights,
        ambientTintMaterials,
      });
    },
    (event) => {
      if (event.total > 0) {
        callbacks.onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    },
    (err) => {
      console.error('Failed to load third_floor.glb:', err);
      callbacks.onError?.(err);
    },
  );
}

export function applyFloor3Quality(
  floor3: LoadedFloor3,
  enableHeroLights: boolean,
  enableSecondaryLights: boolean,
  enableShadows: boolean,
): void {
  for (const entry of floor3.heroLights) {
    entry.light.visible = enableHeroLights;
  }
  for (const entry of floor3.secondaryLights) {
    entry.light.visible = enableSecondaryLights;
  }
  floor3.root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const name = mesh.name || obj.parent?.name || '';
      const noShadowCast = /^(SLAB_|COL_wall_|Blood_|Corr_Runner_|Gal_Persian_)/.test(name);
      mesh.castShadow = enableShadows && !noShadowCast;
    }
  });
}

const VEIL_BLUE = new THREE.Color(0x6d9eff);
const _targetDoorPos = new THREE.Vector3();

export function syncFloor3Doors(floor3: LoadedFloor3, doors: DoorState[], dt: number): void {
  const alpha = Math.min(1, dt * 8.5);
  for (const d of doors) {
    const entry = floor3.doorEntries.get(d.id);
    if (!entry) continue;
    _targetDoorPos.copy(entry.closedPos);
    if (d.isOpen) {
      _targetDoorPos.addScaledVector(entry.slideDir, entry.slideDist);
    }
    entry.obj.position.lerp(_targetDoorPos, alpha);
  }
}

export function setFloor3RealmVisuals(floor3: LoadedFloor3, realm: Realm, powerOn: boolean): void {
  const dim = powerOn ? 1.0 : 0.28;
  for (const entry of floor3.allLights) {
    if (realm === 'veil') {
      entry.light.color.copy(entry.baseColor).lerp(VEIL_BLUE, 0.72);
      entry.light.intensity = entry.baseIntensity * 0.75 * dim;
    } else {
      entry.light.color.copy(entry.baseColor);
      entry.light.intensity = entry.baseIntensity * dim;
    }
  }
}
