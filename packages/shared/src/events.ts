import type { CharacterId } from './characters.js';
import type {
  ChatMessage,
  Difficulty,
  MatchOutcome,
  PingType,
  PlayerInput,
  Realm,
  RoomSnapshot,
  WorldPing,
} from './types.js';

export interface AckResult<T = void> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: { difficulty?: Difficulty },
    ack: (res: AckResult<{ roomCode: string }>) => void,
  ) => void;
  'room:join': (
    payload: { roomCode: string },
    ack: (res: AckResult<{ roomCode: string }>) => void,
  ) => void;
  'room:leave': () => void;
  'room:ready': (payload: { ready: boolean }) => void;
  'room:set_role': (payload: { role: 'investigator' | 'watcher' }) => void;
  'room:set_character': (payload: { characterId: CharacterId }) => void;
  'room:kick': (payload: { targetUserId: string }) => void;
  'room:set_mutators': (payload: { mutators: { pitchBlack?: boolean; noRecallBell?: boolean; oneLife?: boolean } }) => void;
  'room:rematch': () => void;
  'room:start': (ack: (res: AckResult) => void) => void;
  'room:resume': (ack: (res: AckResult<{ roomCode: string }>) => void) => void;
  'save:now': (ack?: (res: AckResult<{ savedAt: number }>) => void) => void;

  'player:input': (input: PlayerInput) => void;
  'action:interact': () => void;
  'action:project_astral': () => void;
  'action:ring_bell': () => void;
  'action:drop_salt': () => void;
  'action:shoot': (payload: { yaw: number; pitch: number }) => void;
  'action:reload': () => void;
  'action:watcher_ability': (payload: { ability: 'shadow_step' | 'snuff' | 'seal_door' }) => void;
  'action:ping': (payload: { type: PingType; x: number; y: number; z: number }) => void;
  'chat:send': (payload: { text: string }) => void;
  'net:ping': (clientTimeMs: number, ack: (serverTimeMs: number) => void) => void;
  // WebRTC proximity voice signaling
  'rtc:offer': (payload: { targetUserId: string; sdp: unknown }) => void;
  'rtc:answer': (payload: { targetUserId: string; sdp: unknown }) => void;
  'rtc:ice': (payload: { targetUserId: string; candidate: unknown }) => void;
}

export interface ServerToClientEvents {
  'room:state': (snapshot: RoomSnapshot) => void;
  'realm:switch': (payload: { realm: Realm; reason: string }) => void;
  'world:alert': (payload: {
    kind:
      | 'whisper'
      | 'door_slam'
      | 'bell'
      | 'relic_picked'
      | 'relic_deposited'
      | 'entity_hunt'
      | 'player_down'
      | 'tether_rescued'
      | 'shadow_runner'
      | 'lightning_flash'
      | 'gunshot'
      | 'entity_staggered';
    message: string;
    x?: number;
    y?: number;
    z?: number;
  }) => void;
  'player:shot': (payload: {
    playerId: string;
    username: string;
    originX: number;
    originZ: number;
    hitX: number;
    hitZ: number;
    hitEntity: boolean;
  }) => void;
  'player:callout': (payload: {
    playerId: string;
    username: string;
    text: string;
    realm: Realm;
  }) => void;
  'chat:message': (message: ChatMessage) => void;
  'ping:created': (ping: WorldPing) => void;
  'match:ended': (payload: {
    matchId: string;
    outcome: MatchOutcome;
    elapsedSec: number;
    relicsDeposited: number;
  }) => void;
  'error:notice': (payload: { message: string }) => void;
  'save:status': (payload: { savedAt: number; ok: boolean }) => void;
  // WebRTC proximity voice signaling
  'rtc:offer': (payload: { fromUserId: string; sdp: unknown }) => void;
  'rtc:answer': (payload: { fromUserId: string; sdp: unknown }) => void;
  'rtc:ice': (payload: { fromUserId: string; candidate: unknown }) => void;
}

export interface SocketData {
  userId: string;
  username: string;
  isGuest: boolean;
  roomCode: string | null;
}
