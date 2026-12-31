export const CHARACTER_IDS = ['julian_vance', 'kenji', 'ira', 'sophia', 'sam', 'elena'] as const;

export type CharacterId = (typeof CHARACTER_IDS)[number];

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
  perkShortSummary: string;
  accentHex: string;
  portraitUrl: string;
  videoUrl?: string | null;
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
    perkShortSummary: '-20% Veil Drain · +5 Recall',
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
  kenji: {
    id: 'kenji',
    name: 'Kenji',
    age: 19,
    title: 'The Night Scout',
    bio: 'A 19-year-old urban explorer drawn into the sealed manor, wearing a black hoodie with a slung shotgun, combat knife, and steady nerves for the dark.',
    outfitSummary:
      'Charcoal pullover hoodie, cross-body shotgun sling, tactical pump shotgun on back, dark double-knee jeans, left-wrist smartwatch, black trail sneakers & combat knife',
    weaponName: 'Silver-Salt Revolver',
    perkName: 'Shadow Stride',
    perkDescription: '20% slower sprint stamina drain & 15% faster crouch movement.',
    perkShortSummary: '-20% Sprint Drain · +15% Crouch Speed',
    accentHex: '#c88b5a',
    portraitUrl: 'characters/kenji-portrait.jpg',
    customModelUrl: null,
    modifiers: {
      veilTetherDrainMult: 1.0,
      recallTetherBonus: 0,
      sanityDrainMult: 1.0,
      sprintStaminaDrainMult: 0.8,
      batteryDrainMult: 1.0,
      crouchSpeedMult: 1.15,
      startingSaltCharges: 2,
    },
  },
  ira: {
    id: 'ira',
    name: 'Ira',
    age: 20,
    title: 'The Lead Investigator',
    bio: 'A bold 20-year-old paranormal investigator armed with an antique brass hurricane lantern and steady nerves, wearing a tailored charcoal blazer over a black turtleneck.',
    outfitSummary:
      'Tailored charcoal wool blazer jacket, high-neck ribbed black turtleneck, brown leather crossbody strap & utility pouch, chest investigator ID badge, dark fitted trousers & laced black leather boots',
    weaponName: 'Silver-Salt Revolver',
    perkName: 'Lantern Keeper',
    perkDescription: '25% slower lantern battery drain, 15% slower sanity drain & +1 starting salt pouch.',
    perkShortSummary: '-25% Battery · -15% Sanity Drain · 3 Salt',
    accentHex: '#d49a45',
    portraitUrl: 'characters/ira-portrait.jpg',
    videoUrl: 'models/characters/ira_walk.mp4',
    customModelUrl: null,
    modifiers: {
      veilTetherDrainMult: 1.0,
      recallTetherBonus: 0,
      sanityDrainMult: 0.85,
      sprintStaminaDrainMult: 1.0,
      batteryDrainMult: 0.75,
      crouchSpeedMult: 1.0,
      startingSaltCharges: 3,
    },
  },
  sophia: {
    id: 'sophia',
    name: 'Sophia',
    age: 20,
    title: 'The Field Tactician',
    bio: 'A sharp 20-year-old investigator in a black leather jacket and combat boots, carrying a crossbody sling bag, field radio, and steady focus through the dark.',
    outfitSummary:
      'Black leather biker jacket over dark tee, crossbody sling bag, leather utility shorts with hip radio & ID badge, sheer dark tights & black lace-up combat boots',
    weaponName: 'Silver-Salt Revolver',
    perkName: 'Steel Nerves',
    perkDescription: '25% slower sanity drain & 15% slower sprint stamina drain.',
    perkShortSummary: '-25% Sanity Drain · -15% Sprint Drain',
    accentHex: '#b86f8c',
    portraitUrl: 'characters/sophia-portrait.jpg',
    customModelUrl: null,
    modifiers: {
      veilTetherDrainMult: 1.0,
      recallTetherBonus: 0,
      sanityDrainMult: 0.75,
      sprintStaminaDrainMult: 0.85,
      batteryDrainMult: 1.0,
      crouchSpeedMult: 1.0,
      startingSaltCharges: 2,
    },
  },
  sam: {
    id: 'sam',
    name: 'Sam',
    age: 21,
    title: 'The Occult Archivist',
    bio: 'A sharp 21-year-old researcher in a weathered trench coat and spectacles, carrying an EMF meter, leather satchel, and extra salt pouches into the sealed hotel.',
    outfitSummary:
      'Weathered dark olive-charcoal wool trench coat over tweed waistcoat, gray collared shirt & tie, silver medallion, chest EMF radio, shoulder holster, leather satchel with salt pouch, brass hip lantern & fingerless gloves',
    weaponName: 'Silver-Salt Revolver',
    perkName: 'Ritual Prep',
    perkDescription: 'Starts with 4 salt pouches & 15% slower Tether Integrity drain in The Veil.',
    perkShortSummary: '4 Salt · -15% Veil Drain',
    accentHex: '#7ca68c',
    portraitUrl: 'characters/sam-portrait.jpg',
    customModelUrl: null,
    modifiers: {
      veilTetherDrainMult: 0.85,
      recallTetherBonus: 0,
      sanityDrainMult: 1.0,
      sprintStaminaDrainMult: 1.0,
      batteryDrainMult: 1.0,
      crouchSpeedMult: 1.0,
      startingSaltCharges: 4,
    },
  },
  elena: {
    id: 'elena',
    name: 'Elena',
    age: 19,
    title: 'The Field Explorer',
    bio: 'A resourceful 19-year-old explorer in a weathered olive jacket and cargo pants, moving quietly through the dark corridors with steady nerves.',
    outfitSummary:
      'Weathered olive-gray waxed leather field jacket with rolled cuffs over gray henley shirt, pendant necklace, dark cargo pants, utility belt with leather pouch & carabiner, wristwatch & dark brown lace-up boots',
    weaponName: 'Silver-Salt Revolver',
    perkName: 'Quiet Step',
    perkDescription: '20% faster crouch movement & 20% slower lantern battery drain.',
    perkShortSummary: '+20% Crouch Speed · -20% Battery',
    accentHex: '#98a67b',
    portraitUrl: 'characters/elena-portrait.jpg',
    customModelUrl: null,
    modifiers: {
      veilTetherDrainMult: 1.0,
      recallTetherBonus: 0,
      sanityDrainMult: 1.0,
      sprintStaminaDrainMult: 1.0,
      batteryDrainMult: 0.8,
      crouchSpeedMult: 1.2,
      startingSaltCharges: 2,
    },
  },
};

export interface CharacterVoiceLines {
  enterHouse: string;
  enterVeil: string;
  returnBody: string;
  pickupRelic: string;
  anchorRelic: string;
  grandmotherNote: string;
  lowSanity: string;
  staggerWatcher: string;
  reloading: string;
  dryFire: string;
  pourSalt: string;
  ringBell: string;
  pingDefault: string;
  pingDanger: string;
}

export const JULIAN_VOICE_LINES: CharacterVoiceLines = {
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
};

export const CHARACTER_VOICE_LINES: Record<CharacterId, CharacterVoiceLines> = {
  julian_vance: JULIAN_VOICE_LINES,
  kenji: {
    enterHouse: 'Doors are locked tight behind us. Eyes up, stay moving.',
    enterVeil: 'Heading into The Veil—watch my back till I pull these relics.',
    returnBody: 'Back in the real world. That was way too close.',
    pickupRelic: "Secured a relic! Moving back to the Seance Circle.",
    anchorRelic: 'Relic locked in. Keep the pressure up.',
    grandmotherNote: "Old journal entry... 3:14 AM. Whoever wrote this saw it coming.",
    lowSanity: "Breathe, Kenji. Just shadows... stay sharp.",
    staggerWatcher: 'Hit it! Staggered—go, go, go!',
    reloading: 'Reloading—cover me!',
    dryFire: 'Empty! Out of silver rounds!',
    pourSalt: 'Salt line set. Watch the flank.',
    ringBell: 'Ringing the Recall Bell—pull back now!',
    pingDefault: 'On me—regroup by the light!',
    pingDanger: 'Contact ahead! Stay low!',
  },
  ira: {
    enterHouse: 'Stay behind my lantern and keep your eyes on the shadows.',
    enterVeil: 'Stepping into The Veil—hold the circle and guard my body.',
    returnBody: 'I am back. The tether held steady.',
    pickupRelic: 'I have an anchor relic—heading back to the Seance Circle!',
    anchorRelic: 'Relic anchored. One step closer to breaking this curse.',
    grandmotherNote: '3:14 AM... she documented every sign before the dark took over.',
    lowSanity: 'Steady your breathing, Ira... do not let this place get inside your head.',
    staggerWatcher: 'Direct hit! It is staggered—move now!',
    reloading: 'Reloading silver rounds—watch the corridor!',
    dryFire: 'Cylinder is empty! Out of silver rounds!',
    pourSalt: 'Salt barrier poured. It will not cross this line.',
    ringBell: 'Ringing the Recall Bell—come back to the light!',
    pingDefault: 'Follow my lantern—over here!',
    pingDanger: 'Entity ahead! Keep your distance!',
  },
  sophia: {
    enterHouse: 'Check your gear and stay tight—nothing gets past us tonight.',
    enterVeil: 'Crossing into The Veil. Hold the circle and keep my body safe.',
    returnBody: 'Back in the house. Staying calm saved my neck.',
    pickupRelic: 'Relic secured! Bringing it straight back to the Seance Circle.',
    anchorRelic: 'Relic anchored—the room feels lighter already.',
    grandmotherNote: '3:14 AM... she wrote down every warning before the manor was sealed.',
    lowSanity: 'Hold it together, Sophia. Focus on the exits, not the whispers.',
    staggerWatcher: 'Hit confirmed! It is staggered—move now!',
    reloading: 'Reloading—cover my angle!',
    dryFire: 'Dry click! Out of silver rounds!',
    pourSalt: 'Salt barrier down. It cannot slip past this.',
    ringBell: 'Ringing the Recall Bell—fall back to your bodies!',
    pingDefault: 'On my marker—regroup here.',
    pingDanger: 'Movement ahead! Weapons up!',
  },
  sam: {
    enterHouse: 'EMF baseline is already spiking. Keep your eyes on the doorways.',
    enterVeil: 'Projecting into The Veil—guard my body and watch the salt ring.',
    returnBody: 'Back across the threshold. My notes were right about the tether.',
    pickupRelic: 'Anchor relic logged! Bringing it back to the Seance Circle.',
    anchorRelic: 'Relic bound. The distortion field is thinning.',
    grandmotherNote: '3:14 AM... matches the cross-references I found in the archives.',
    lowSanity: 'Stay analytical, Sam. The hall is not shifting—focus on the exits.',
    staggerWatcher: 'Clean shot! Silver-salt broke its momentum—move!',
    reloading: 'Reloading silver-salt cylinder—hold the line!',
    dryFire: 'Empty cylinder! Out of silver rounds!',
    pourSalt: 'Fresh salt seal down. Plenty to spare.',
    ringBell: 'Ringing the Recall Bell—returning everyone to their bodies!',
    pingDefault: 'Over here—taking a reading near the light.',
    pingDanger: 'High EMF spike ahead! Fall back!',
  },
  elena: {
    enterHouse: 'Stay quiet and stick together—keep the beams low.',
    enterVeil: 'Heading into The Veil. Watch my body until I get back.',
    returnBody: 'Back in one piece. Let us keep moving.',
    pickupRelic: 'Got a relic! Taking it back to the Seance Circle.',
    anchorRelic: 'Relic anchored. We are making real progress.',
    grandmotherNote: '3:14 AM... somebody tried to warn whoever came next.',
    lowSanity: 'Keep breathing, Elena. Do not stop moving.',
    staggerWatcher: 'Got it! It staggered—run while we have the gap!',
    reloading: 'Reloading—give me a second!',
    dryFire: 'Click—I am out of silver rounds!',
    pourSalt: 'Salt line is down. Keep moving.',
    ringBell: 'Ringing the Recall Bell—come back now!',
    pingDefault: 'This way—quiet by the light.',
    pingDanger: 'Something moved ahead—stay low!',
  },
};

export const CHARACTER_LIST: CharacterDefinition[] = CHARACTER_IDS.map((id) => CHARACTER_CATALOG[id]);

export function getCharacterDef(id?: string | null): CharacterDefinition {
  if (id && id in CHARACTER_CATALOG) {
    return CHARACTER_CATALOG[id as CharacterId];
  }
  return CHARACTER_CATALOG[DEFAULT_CHARACTER_ID];
}

export function getCharacterVoiceLines(id?: string | null): CharacterVoiceLines {
  const def = getCharacterDef(id);
  return CHARACTER_VOICE_LINES[def.id];
}
