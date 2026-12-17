export type GameMode =
  | "free_explore"
  | "private_multiplayer"
  | "practice"
  | "spectator";

export type ConnectionStatus = "online" | "reconnecting" | "offline";

export type PlayerCombatStatus =
  | "lobby"
  | "calibrating"
  | "active"
  | "eliminated"
  | "spectating";

export type ARTrackingMode = "webxr-ar" | "camera-preview" | "3d-fallback";

export type GraphicsQuality = "Low" | "Medium" | "High";

export interface SpatialPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch?: number;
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
  bio: string;
  avatarColor: string;
  avatarVisor: string;
  level: number;
  xp: number;
  totalScore: number;
  matchesPlayed: number;
  matchesWon: number;
  tagsLanded: number;
}

export interface RoomMember {
  playerId: string;
  username: string;
  playerTag: string;
  avatarColor: string;
  level: number;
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
  level: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  energy: number;
  maxEnergy: number;
  score: number;
  tagsLanded: number;
  eliminations: number;
  status: PlayerCombatStatus;
  connectionStatus: ConnectionStatus;
  pose: SpatialPose;
  lastPulseAt: number;
  lastEnergyAt: number;
}

export interface PlacedARObject {
  id: string;
  kind: "beacon" | "pylon" | "orb" | "prism";
  x: number;
  y: number;
  z: number;
  color: string;
  placedBy: string;
  surfaceType: "horizontal" | "vertical" | "ground-plane";
  createdAt: number;
}

export interface VirtualCheckpoint {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  points: number;
  discoveredBy: string[];
}

export interface MatchEvent {
  id: string;
  matchId: string;
  eventType:
    | "match_start"
    | "tag_hit"
    | "shield_break"
    | "elimination"
    | "checkpoint"
    | "calibration"
    | "match_end";
  actorId: string | null;
  actorName?: string;
  targetId: string | null;
  targetName?: string;
  damageHp: number;
  damageShield: number;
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
  checkpoints: VirtualCheckpoint[];
  placedObjects: PlacedARObject[];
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
}

export interface FriendItem {
  id: string;
  username: string;
  playerTag: string;
  avatarColor: string;
  level: number;
  status: "accepted" | "pending_in" | "pending_out";
  online: boolean;
}

export interface UserSettings {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  arHintsEnabled: boolean;
  reducedMotion: boolean;
  volume: number;
  quality: GraphicsQuality;
}

export interface AchievementDef {
  key: string;
  title: string;
  description: string;
  xpReward: number;
}
