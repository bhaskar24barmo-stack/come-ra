import {
  DEFAULT_MATCH_DURATION_SEC,
  LOBBY_COUNTDOWN_MS,
  MAX_ENERGY,
  MAX_HP,
  MAX_ROOM_PLAYERS,
  MAX_SHIELD,
  generateRoomCode,
} from "../game/constants";
import {
  computeRegeneratedEnergy,
  validateAndResolveTag,
  type TagValidationResult,
} from "../game/combat";
import type {
  GameMode,
  MatchEvent,
  MatchState,
  PlacedARObject,
  PlayerProfile,
  RoomData,
  RoomMember,
  RoomPlayerState,
  SpatialPose,
  VirtualCheckpoint,
} from "../game/types";
import { getSupabaseAdminClient } from "../supabase/admin";

type RoomListener = (room: RoomData) => void;

interface ServerMemoryStore {
  rooms: Map<string, RoomData>;
  profiles: Map<string, PlayerProfile>;
  listeners: Map<string, Set<RoomListener>>;
}

declare global {
  var __barmoServerStore: ServerMemoryStore | undefined;
}

function getStore(): ServerMemoryStore {
  if (!globalThis.__barmoServerStore) {
    globalThis.__barmoServerStore = {
      rooms: new Map(),
      profiles: new Map(),
      listeners: new Map(),
    };
  }
  return globalThis.__barmoServerStore;
}

function cloneRoom(room: RoomData): RoomData {
  return JSON.parse(JSON.stringify(room)) as RoomData;
}

export function subscribeToRoom(
  code: string,
  listener: RoomListener
): () => void {
  const store = getStore();
  const key = code.toUpperCase();
  let set = store.listeners.get(key);
  if (!set) {
    set = new Set();
    store.listeners.set(key, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      store.listeners.delete(key);
    }
  };
}

function notifyRoom(room: RoomData): void {
  const store = getStore();
  const set = store.listeners.get(room.code);
  if (!set) return;
  const snapshot = cloneRoom(room);
  for (const fn of set) {
    try {
      fn(snapshot);
    } catch {
      // Ignore closed stream listener
    }
  }
}

export function upsertProfile(profile: PlayerProfile): PlayerProfile {
  const store = getStore();
  store.profiles.set(profile.id, profile);

  const admin = getSupabaseAdminClient();
  if (admin && isUuid(profile.id)) {
    void admin
      .from("profiles")
      .upsert(
        {
          id: profile.id,
          username: profile.username,
          player_tag: profile.playerTag,
          bio: profile.bio,
          avatar_color: profile.avatarColor,
          avatar_visor: profile.avatarVisor,
          level: profile.level,
          xp: profile.xp,
          total_score: profile.totalScore,
          matches_played: profile.matchesPlayed,
          matches_won: profile.matchesWon,
          tags_landed: profile.tagsLanded,
        },
        { onConflict: "id" }
      )
      .then(() => undefined, () => undefined);
  }

  return profile;
}

function isUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    v
  );
}

function defaultCheckpoints(): VirtualCheckpoint[] {
  return [
    { id: "cp_north", label: "Alpha Beacon", x: 0, y: 0, z: -5, points: 75, discoveredBy: [] },
    { id: "cp_east", label: "Ion Relay", x: 5.5, y: 0, z: -2, points: 75, discoveredBy: [] },
    { id: "cp_west", label: "Prism Node", x: -5.5, y: 0, z: -2, points: 75, discoveredBy: [] },
    { id: "cp_south", label: "Void Gate", x: 0, y: 0, z: 4.5, points: 100, discoveredBy: [] },
  ];
}

function createInitialPlayerState(
  member: RoomMember,
  index: number,
  mode: GameMode,
  now: number
): RoomPlayerState {
  // Spread initial spawns cleanly around the shared origin for immediate visibility
  const angle = (index * Math.PI * 2) / 6;
  const radius = index === 0 ? 0 : 2.5;
  const isSpectator = member.role === "spectator" || mode === "spectator";
  return {
    playerId: member.playerId,
    username: member.username,
    avatarColor: member.avatarColor,
    level: member.level,
    hp: MAX_HP,
    maxHp: MAX_HP,
    shield: MAX_SHIELD,
    maxShield: MAX_SHIELD,
    energy: MAX_ENERGY,
    maxEnergy: MAX_ENERGY,
    score: 0,
    tagsLanded: 0,
    eliminations: 0,
    status: isSpectator ? "spectating" : "active",
    connectionStatus: member.connectionStatus,
    pose: {
      x: Number((Math.sin(angle) * radius).toFixed(2)),
      y: 0,
      z: Number((Math.cos(angle) * radius - 2).toFixed(2)),
      yaw: 0,
      calibrated: member.isCalibrated,
      updatedAt: now,
    },
    lastPulseAt: 0,
    lastEnergyAt: now,
  };
}

/**
 * Recompute time-dependent room transitions (countdown -> active, match timer -> finished,
 * connection heartbeat decay, energy regeneration).
 */
export function tickRoomState(room: RoomData, now = Date.now()): RoomData {
  let changed = false;

  // Check connection status timeouts
  for (const m of room.members) {
    const idleMs = now - m.lastSeenAt;
    const nextConn =
      idleMs > 25000 ? "offline" : idleMs > 10000 ? "reconnecting" : "online";
    if (m.connectionStatus !== nextConn) {
      m.connectionStatus = nextConn;
      if (room.activeMatch?.players[m.playerId]) {
        room.activeMatch.players[m.playerId].connectionStatus = nextConn;
      }
      changed = true;
    }
  }

  // Transition lobby countdown -> active match
  if (
    room.status === "countdown" &&
    room.countdownEndsAt &&
    now >= room.countdownEndsAt
  ) {
    startActiveMatch(room, now);
    changed = true;
  }

  // Transition active match timer -> finished + regenerate energy
  if (room.activeMatch && room.activeMatch.status === "active") {
    for (const ps of Object.values(room.activeMatch.players)) {
      const nextEnergy = computeRegeneratedEnergy(ps, now);
      if (nextEnergy !== ps.energy) {
        ps.energy = nextEnergy;
        ps.lastEnergyAt = now;
      }
    }

    if (now >= room.activeMatch.endsAt) {
      room.activeMatch.status = "finished";
      room.status = "finished";
      const ranked = Object.values(room.activeMatch.players)
        .filter((p) => p.status !== "spectating")
        .sort((a, b) => b.score - a.score || b.hp - a.hp);
      room.activeMatch.winnerId = ranked[0]?.playerId ?? null;
      const endEvt: MatchEvent = {
        id: `evt_end_${now}`,
        matchId: room.activeMatch.id,
        eventType: "match_end",
        actorId: room.activeMatch.winnerId,
        actorName: ranked[0]?.username,
        targetId: null,
        damageHp: 0,
        damageShield: 0,
        message: ranked[0]
          ? `Match complete! ${ranked[0].username} leads with ${ranked[0].score} pts.`
          : "Match complete!",
        createdAt: now,
      };
      room.activeMatch.events = [endEvt, ...room.activeMatch.events].slice(0, 40);
      changed = true;
    }
  }

  if (changed) {
    notifyRoom(room);
  }
  return room;
}

export function listPublicRooms(): RoomData[] {
  const store = getStore();
  const now = Date.now();
  const result: RoomData[] = [];
  for (const room of store.rooms.values()) {
    tickRoomState(room, now);
    if (!room.isPrivate && room.status !== "closed") {
      result.push(cloneRoom(room));
    }
  }
  return result.sort((a, b) => b.createdAt - a.createdAt);
}

export function getRoomByCode(code: string): RoomData | null {
  const store = getStore();
  const room = store.rooms.get(code.trim().toUpperCase());
  if (!room) return null;
  tickRoomState(room);
  return cloneRoom(room);
}

export function createRoom(input: {
  name: string;
  mode: GameMode;
  isPrivate: boolean;
  maxPlayers: number;
  host: {
    playerId: string;
    username: string;
    playerTag: string;
    avatarColor: string;
    level: number;
  };
  anchorLabel?: string;
}): RoomData {
  const store = getStore();
  const now = Date.now();
  let code = generateRoomCode();
  while (store.rooms.has(code)) {
    code = generateRoomCode();
  }

  const clampedMax = Math.max(2, Math.min(MAX_ROOM_PLAYERS, input.maxPlayers));
  const roomId = `room_${now}_${Math.random().toString(36).slice(2, 8)}`;

  const hostMember: RoomMember = {
    playerId: input.host.playerId,
    username: input.host.username,
    playerTag: input.host.playerTag,
    avatarColor: input.host.avatarColor,
    level: input.host.level,
    role: input.mode === "spectator" ? "spectator" : "player",
    isReady: true,
    isCalibrated: false,
    connectionStatus: "online",
    lastSeenAt: now,
  };

  const room: RoomData = {
    id: roomId,
    code,
    name: input.name.trim().slice(0, 40) || "BARMO AR Arena",
    hostId: input.host.playerId,
    mode: input.mode,
    isPrivate: input.isPrivate,
    maxPlayers: clampedMax,
    status: "waiting",
    countdownEndsAt: null,
    anchorLabel: input.anchorLabel?.trim() || "Shared Floor Marker (0, 0, 0)",
    members: [hostMember],
    activeMatch: null,
    createdAt: now,
  };

  store.rooms.set(code, room);
  notifyRoom(room);
  return cloneRoom(room);
}

export function joinRoom(input: {
  code: string;
  role?: "player" | "spectator";
  player: {
    playerId: string;
    username: string;
    playerTag: string;
    avatarColor: string;
    level: number;
  };
}): { ok: true; room: RoomData } | { ok: false; status: number; error: string } {
  const store = getStore();
  const normalized = input.code.trim().toUpperCase();
  const room = store.rooms.get(normalized);
  if (!room || room.status === "closed") {
    return { ok: false, status: 404, error: `Room "${normalized}" not found.` };
  }

  const now = Date.now();
  tickRoomState(room, now);

  const existing = room.members.find((m) => m.playerId === input.player.playerId);
  if (existing) {
    // Reconnection path
    existing.username = input.player.username;
    existing.avatarColor = input.player.avatarColor;
    existing.level = input.player.level;
    existing.connectionStatus = "online";
    existing.lastSeenAt = now;
    if (room.activeMatch?.players[existing.playerId]) {
      room.activeMatch.players[existing.playerId].connectionStatus = "online";
    }
    notifyRoom(room);
    return { ok: true, room: cloneRoom(room) };
  }

  const requestedRole = input.role ?? "player";
  if (requestedRole === "player" && room.members.length >= room.maxPlayers) {
    return {
      ok: false,
      status: 409,
      error: `Room ${normalized} is full (${room.maxPlayers}/${room.maxPlayers}).`,
    };
  }

  const member: RoomMember = {
    playerId: input.player.playerId,
    username: input.player.username,
    playerTag: input.player.playerTag,
    avatarColor: input.player.avatarColor,
    level: input.player.level,
    role: requestedRole,
    isReady: requestedRole === "spectator",
    isCalibrated: false,
    connectionStatus: "online",
    lastSeenAt: now,
  };

  room.members.push(member);

  // If a match is already active, spawn late joiner or spectator into match state
  if (room.activeMatch && room.activeMatch.status === "active") {
    room.activeMatch.players[member.playerId] = createInitialPlayerState(
      member,
      room.members.length - 1,
      room.mode,
      now
    );
  }

  notifyRoom(room);
  return { ok: true, room: cloneRoom(room) };
}

export function leaveRoom(code: string, playerId: string): RoomData | null {
  const store = getStore();
  const room = store.rooms.get(code.trim().toUpperCase());
  if (!room) return null;

  room.members = room.members.filter((m) => m.playerId !== playerId);
  if (room.activeMatch) {
    delete room.activeMatch.players[playerId];
  }

  if (room.members.length === 0) {
    room.status = "closed";
    store.rooms.delete(room.code);
    return null;
  }

  if (room.hostId === playerId) {
    room.hostId = room.members[0].playerId;
  }

  notifyRoom(room);
  return cloneRoom(room);
}

export function toggleReady(
  code: string,
  playerId: string,
  ready?: boolean
): RoomData | null {
  const store = getStore();
  const room = store.rooms.get(code.trim().toUpperCase());
  if (!room) return null;
  const member = room.members.find((m) => m.playerId === playerId);
  if (!member) return null;
  member.isReady = ready !== undefined ? ready : !member.isReady;
  member.lastSeenAt = Date.now();
  member.connectionStatus = "online";
  notifyRoom(room);
  return cloneRoom(room);
}

export function beginLobbyCountdown(
  code: string,
  requesterId: string
): { ok: true; room: RoomData } | { ok: false; status: number; error: string } {
  const store = getStore();
  const room = store.rooms.get(code.trim().toUpperCase());
  if (!room) return { ok: false, status: 404, error: "Room not found." };
  if (room.hostId !== requesterId) {
    return { ok: false, status: 403, error: "Only the room host can start the session." };
  }

  const now = Date.now();
  room.status = "countdown";
  room.countdownEndsAt = now + LOBBY_COUNTDOWN_MS;
  notifyRoom(room);
  return { ok: true, room: cloneRoom(room) };
}

export function startActiveMatch(room: RoomData, now = Date.now()): MatchState {
  const durationSec =
    room.mode === "free_explore" ? 600 : DEFAULT_MATCH_DURATION_SEC;
  const matchId = `match_${now}_${Math.random().toString(36).slice(2, 8)}`;

  const players: Record<string, RoomPlayerState> = {};
  room.members.forEach((m, idx) => {
    players[m.playerId] = createInitialPlayerState(m, idx, room.mode, now);
  });

  // In Practice mode, spawn an authoritative Holo-Drone target so solo players can test tags
  if (room.mode === "practice" && Object.keys(players).length === 1) {
    players["bot_holo_drone_1"] = {
      playerId: "bot_holo_drone_1",
      username: "Holo-Drone α",
      avatarColor: "#00E5FF",
      level: 1,
      hp: MAX_HP,
      maxHp: MAX_HP,
      shield: MAX_SHIELD,
      maxShield: MAX_SHIELD,
      energy: MAX_ENERGY,
      maxEnergy: MAX_ENERGY,
      score: 0,
      tagsLanded: 0,
      eliminations: 0,
      status: "active",
      connectionStatus: "online",
      pose: {
        x: 0,
        y: 0,
        z: -4.2,
        yaw: Math.PI,
        calibrated: true,
        updatedAt: now,
      },
      lastPulseAt: 0,
      lastEnergyAt: now,
    };
  }

  const startEvent: MatchEvent = {
    id: `evt_start_${now}`,
    matchId,
    eventType: "match_start",
    actorId: room.hostId,
    targetId: null,
    damageHp: 0,
    damageShield: 0,
    message: `${room.name} started (${room.mode.replace("_", " ")}).`,
    createdAt: now,
  };

  const match: MatchState = {
    id: matchId,
    roomCode: room.code,
    mode: room.mode,
    status: "active",
    durationSeconds: durationSec,
    startedAt: now,
    endsAt: now + durationSec * 1000,
    winnerId: null,
    players,
    checkpoints: room.mode === "free_explore" ? defaultCheckpoints() : [],
    placedObjects: [],
    events: [startEvent],
  };

  room.status = "active";
  room.countdownEndsAt = null;
  room.activeMatch = match;
  notifyRoom(room);
  return match;
}

export function updatePlayerPose(
  code: string,
  playerId: string,
  pose: SpatialPose
): RoomData | null {
  const store = getStore();
  const room = store.rooms.get(code.trim().toUpperCase());
  if (!room) return null;

  const now = Date.now();
  const member = room.members.find((m) => m.playerId === playerId);
  if (member) {
    member.lastSeenAt = now;
    member.connectionStatus = "online";
    if (pose.calibrated) member.isCalibrated = true;
  }

  if (room.activeMatch && room.activeMatch.players[playerId]) {
    const ps = room.activeMatch.players[playerId];
    ps.pose = {
      x: Math.max(-60, Math.min(60, Number(pose.x) || 0)),
      y: Math.max(-10, Math.min(15, Number(pose.y) || 0)),
      z: Math.max(-60, Math.min(60, Number(pose.z) || 0)),
      yaw: Number(pose.yaw) || 0,
      pitch: Number(pose.pitch) || 0,
      calibrated: Boolean(pose.calibrated),
      updatedAt: now,
    };
    ps.connectionStatus = "online";
  }

  tickRoomState(room, now);
  notifyRoom(room);
  return cloneRoom(room);
}

export function placeARObjectInRoom(
  code: string,
  playerId: string,
  obj: Omit<PlacedARObject, "id" | "placedBy" | "createdAt">
): RoomData | null {
  const store = getStore();
  const room = store.rooms.get(code.trim().toUpperCase());
  if (!room || !room.activeMatch) return null;

  const now = Date.now();
  const placed: PlacedARObject = {
    id: `arobj_${now}_${Math.random().toString(36).slice(2, 6)}`,
    kind: obj.kind,
    x: Number(obj.x) || 0,
    y: Number(obj.y) || 0,
    z: Number(obj.z) || 0,
    color: obj.color || "#00E5FF",
    placedBy: playerId,
    surfaceType: obj.surfaceType,
    createdAt: now,
  };

  room.activeMatch.placedObjects = [
    ...room.activeMatch.placedObjects.slice(-23),
    placed,
  ];
  notifyRoom(room);
  return cloneRoom(room);
}

export function claimCheckpointInRoom(
  code: string,
  playerId: string,
  checkpointId: string
): { ok: true; room: RoomData; points: number } | { ok: false; error: string } {
  const store = getStore();
  const room = store.rooms.get(code.trim().toUpperCase());
  if (!room || !room.activeMatch) {
    return { ok: false, error: "No active match found." };
  }

  const ps = room.activeMatch.players[playerId];
  const cp = room.activeMatch.checkpoints.find((c) => c.id === checkpointId);
  if (!ps || !cp) {
    return { ok: false, error: "Checkpoint or player not found." };
  }

  if (cp.discoveredBy.includes(playerId)) {
    return { ok: false, error: "Checkpoint already discovered." };
  }

  // Validate proximity on server (within 4.0m)
  const dist = Math.hypot(ps.pose.x - cp.x, ps.pose.z - cp.z);
  if (dist > 4.0) {
    return {
      ok: false,
      error: `Move closer to ${cp.label} (${dist.toFixed(1)}m away).`,
    };
  }

  const now = Date.now();
  cp.discoveredBy.push(playerId);
  ps.score += cp.points;

  const evt: MatchEvent = {
    id: `evt_cp_${now}`,
    matchId: room.activeMatch.id,
    eventType: "checkpoint",
    actorId: playerId,
    actorName: ps.username,
    targetId: null,
    damageHp: 0,
    damageShield: 0,
    message: `${ps.username} discovered ${cp.label} (+${cp.points} pts)!`,
    createdAt: now,
  };
  room.activeMatch.events = [evt, ...room.activeMatch.events].slice(0, 40);
  notifyRoom(room);

  return { ok: true, room: cloneRoom(room), points: cp.points };
}

export function processServerTag(input: {
  code: string;
  attackerId: string;
  targetId: string;
}): { result: TagValidationResult; room?: RoomData } {
  const store = getStore();
  const room = store.rooms.get(input.code.trim().toUpperCase());
  if (!room || !room.activeMatch) {
    return {
      result: {
        ok: false,
        status: 404,
        reason: "Active match not found for this room.",
      },
    };
  }

  const now = Date.now();
  tickRoomState(room, now);

  const result = validateAndResolveTag({
    match: room.activeMatch,
    attackerId: input.attackerId,
    targetId: input.targetId,
    now,
    skipLineOfSightCheck: room.mode === "practice",
  });

  if (result.ok) {
    if (result.matchFinished) {
      room.status = "finished";
    }
    notifyRoom(room);
  }

  return { result, room: cloneRoom(room) };
}

export function enterSpectatorMode(
  code: string,
  playerId: string
): RoomData | null {
  const store = getStore();
  const room = store.rooms.get(code.trim().toUpperCase());
  if (!room || !room.activeMatch) return null;

  const ps = room.activeMatch.players[playerId];
  if (ps) {
    ps.status = "spectating";
  }
  const member = room.members.find((m) => m.playerId === playerId);
  if (member) {
    member.role = "spectator";
  }
  notifyRoom(room);
  return cloneRoom(room);
}

export function resetPracticeOrRematch(
  code: string,
  requesterId: string
): RoomData | null {
  const store = getStore();
  const room = store.rooms.get(code.trim().toUpperCase());
  if (!room) return null;
  if (room.hostId !== requesterId) return null;
  startActiveMatch(room, Date.now());
  return cloneRoom(room);
}
