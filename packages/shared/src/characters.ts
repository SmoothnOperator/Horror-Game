export type CharacterId = 'julian_vance';

export interface CharacterModifiers {
  veilTetherDrainMult: number;
  recallTetherBonus: number;
  sanityDrainMult: number;
  sprintStaminaDrainMult: number;
  batteryDrainMult: number;
  crouchSpeedMult: number;
  startingSaltCharges: number;
}

export interface CharacterDefinition {
  id: CharacterId;
  name: string;
  age: number;
  title: string;
  bio: string;
  outfitSummary: string;
  weaponName: string;
  perkName: string;
  perkDescription: string;
  accentHex: string;
  portraitUrl: string;
  customModelUrl: string | null;
  modifiers: CharacterModifiers;
}

export const DEFAULT_CHARACTER_ID: CharacterId = 'julian_vance';

export const REVOLVER_CONFIG = {
  CLIP_SIZE: 6,
  STARTING_RESERVE: 12,
  MAX_RESERVE: 24,
  RELIC_AMMO_BONUS: 3,
  FIRE_COOLDOWN_MS: 420,
  RELOAD_DURATION_SEC: 1.6,
  RANGE: 18.0,
  HIT_RADIUS: 0.78,
  STAGGER_COOLDOWN_SEC: 5.5,
  KNOCKBACK_DIST: 1.4,
  GUNSHOT_NOISE_RADIUS: 24.0,
} as const;

export const CHARACTER_CATALOG: Record<CharacterId, CharacterDefinition> = {
  julian_vance: {
    id: 'julian_vance',
    name: 'Julian Vance',
    age: 20,
    title: 'The Estranged Heir',
    bio: "Mrs. Vance's 20-year-old grandson who returned to the sealed manor searching for answers behind his childhood astral nightmares.",
    outfitSummary:
      'Weathered charcoal wool overcoat, dark hoodie, silver medallion, chest EMF radio, brown leather satchel, salt pouch, brass hip lantern & right-thigh revolver holster',
    weaponName: 'Silver-Salt Revolver',
    perkName: 'Bloodline Tether',
    perkDescription: '20% slower Tether Integrity drain in The Veil & +5 Tether restored on return.',
    accentHex: '#7b9ec4',
    portraitUrl: 'characters/investigator-portrait.jpg',
    customModelUrl: null,
    modifiers: {
      veilTetherDrainMult: 0.8,
      recallTetherBonus: 5,
      sanityDrainMult: 1.0,
      sprintStaminaDrainMult: 1.0,
      batteryDrainMult: 1.0,
      crouchSpeedMult: 1.0,
      startingSaltCharges: 2,
    },
  },
};

export const JULIAN_VOICE_LINES = {
  enterHouse: 'Grandmother sealed these doors ten years ago... keep the lantern steady.',
  enterVeil: 'Crossing into The Veil... guard my body until I find the relics.',
  returnBody: 'Back in my skin... the silver thread held.',
  pickupRelic: 'Got an anchor relic! Bringing it back to the Seance Circle!',
  anchorRelic: "Relic anchored—the manor's grip is weakening.",
  grandmotherNote: "Grandmother's handwriting... 3:14 AM. She knew what was waiting in the dark.",
  lowSanity: "Keep it together, Julian... the walls aren't breathing, stay focused.",
  staggerWatcher: 'Direct hit! Silver-salt staggered it—move while it recoils!',
  reloading: 'Reloading silver-salt cylinder...',
  dryFire: "Click—cylinder's dry! Out of silver rounds!",
  pourSalt: "Salt line down. Don't let it cross.",
  ringBell: 'Ringing the Recall Bell—come back to your bodies!',
  pingDefault: 'Over here—stay close to the light!',
  pingDanger: "Watch out! Something's moving right ahead!",
} as const;

export function getCharacterDef(id?: string | null): CharacterDefinition {
  if (id && id in CHARACTER_CATALOG) {
    return CHARACTER_CATALOG[id as CharacterId];
  }
  return CHARACTER_CATALOG[DEFAULT_CHARACTER_ID];
}
