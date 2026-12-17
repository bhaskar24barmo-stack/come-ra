export type GameMode = "private_multiplayer" | "practice" | "spectator";

export type GunId = "pistol" | "smg" | "shotgun" | "sniper";

export type ConnectionStatus = "online" | "reconnecting" | "offline";

export type PlayerCombatStatus = "active" | "dead" | "spectating";

export type ARTrackingMode = "webxr-ar" | "camera-preview" | "3d-fallback";

export type GraphicsQuality = "Smooth" | "Ultra";

export interface GunSpec {
  id: GunId;
  name: string;
  tag: string;
  damage: number;
  cooldownMs: number;
  maxRange: number;
  coneCos: number;
  magSize: number;
  reloadMs: number;
  color: string;
}

export interface SpatialPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch?: number;
  lat?: number;
  lng?: number;
  headingDeg?: number;
  calibrated: boolean;
  updatedAt: number;
}

export interface CalibrationOffset {
  originX: number;
  originY: number;
  originZ: number;
  yawOffset: number;
  calibratedAt: number;
  method: "floor-marker" | "qr-anchor" | "manual";
}

export interface PlayerProfile {
  id: string;
  username: string;
  playerTag: string;
  avatarColor: string;
  favoriteGun: GunId;
}

export interface RoomMember {
  playerId: string;
  username: string;
  playerTag: string;
  avatarColor: string;
  role: "player" | "spectator";
  isReady: boolean;
  isCalibrated: boolean;
  connectionStatus: ConnectionStatus;
  lastSeenAt: number;
}

export interface RoomPlayerState {
  playerId: string;
  username: string;
  avatarColor: string;
  isBot?: boolean;
  hp: number;
  maxHp: number;
  kills: number;
  gunId: GunId;
  status: PlayerCombatStatus;
  connectionStatus: ConnectionStatus;
  pose: SpatialPose;
  lastShotAt: number;
}

export interface MatchEvent {
  id: string;
  matchId: string;
  eventType: "match_start" | "shot_hit" | "player_died" | "match_end";
  actorId: string | null;
  actorName?: string;
  targetId: string | null;
  targetName?: string;
  gunId?: GunId;
  damageHp: number;
  callout?: string;
  message: string;
  createdAt: number;
}

export interface MatchState {
  id: string;
  roomCode: string;
  mode: GameMode;
  status: "countdown" | "active" | "finished";
  durationSeconds: number;
  startedAt: number;
  endsAt: number;
  winnerId: string | null;
  players: Record<string, RoomPlayerState>;
  events: MatchEvent[];
}

export interface RoomData {
  id: string;
  code: string;
  name: string;
  hostId: string;
  mode: GameMode;
  isPrivate: boolean;
  maxPlayers: number;
  status: "waiting" | "countdown" | "active" | "finished" | "closed";
  countdownEndsAt: number | null;
  anchorLabel: string;
  members: RoomMember[];
  activeMatch: MatchState | null;
  createdAt: number;
  updatedAt?: number;
}

export interface UserSettings {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  reducedMotion: boolean;
  volume: number;
  quality: GraphicsQuality;
}
