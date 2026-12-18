import {
  DEFAULT_MATCH_DURATION_SEC,
  LOBBY_COUNTDOWN_MS,
  MAX_HP,
  MAX_ROOM_PLAYERS,
  generateRoomCode,
} from "../game/constants";
import {
  validateAndResolveShot,
  type ShotValidationResult,
} from "../game/combat";
import type {
  GameMode,
  GunId,
  MatchEvent,
  MatchState,
  RoomData,
  RoomMember,
  RoomPlayerState,
  SpatialPose,
} from "../game/types";
import { getSupabaseAdminClient } from "../supabase/admin";

type RoomListener = (room: RoomData) => void;

interface ServerMemoryStore {
  rooms: Map<string, RoomData>;
  lastSyncAt: Map<string, number>;
  listeners: Map<string, Set<RoomListener>>;
}

declare global {
  var __barmoServerStore: ServerMemoryStore | undefined;
}

function getStore(): ServerMemoryStore {
  if (!globalThis.__barmoServerStore) {
    globalThis.__barmoServerStore = {
      rooms: new Map(),
      lastSyncAt: new Map(),
      listeners: new Map(),
    };
  }
  return globalThis.__barmoServerStore;
}

function cloneRoom(room: RoomData): RoomData {
  return JSON.parse(JSON.stringify(room)) as RoomData;
}

export async function persistRoomToSupabase(room: RoomData): Promise<void> {
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    await admin.from("barmo_rooms").upsert(
      {
        code: room.code,
        state: room,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "code" }
    );
    getStore().lastSyncAt.set(room.code, Date.now());
  } catch {
    // Table may not be migrated yet; memory store remains operational
  }
}

export async function persistRoomNow(code: string): Promise<void> {
  const room = getStore().rooms.get(code.trim().toUpperCase());
  if (room) {
    await persistRoomToSupabase(cloneRoom(room));
  }
}

export async function loadRoomAsync(
  code: string,
  options?: { forceFresh?: boolean }
): Promise<RoomData | null> {
  const store = getStore();
  const upper = code.trim().toUpperCase();
  let room = store.rooms.get(upper) ?? null;
  const lastSync = store.lastSyncAt.get(upper) ?? 0;
  const shouldFetchRemote =
    !room || Boolean(options?.forceFresh) || Date.now() - lastSync > 450;

  if (shouldFetchRemote) {
    const admin = getSupabaseAdminClient();
    if (admin) {
      try {
        const { data } = await admin
          .from("barmo_rooms")
          .select("state")
          .eq("code", upper)
          .maybeSingle();
        if (data?.state) {
          const remoteRoom = data.state as RoomData;
          if (
            !room ||
            (remoteRoom.updatedAt ?? remoteRoom.createdAt) >=
              (room.updatedAt ?? room.createdAt)
          ) {
            room = remoteRoom;
            store.rooms.set(upper, room);
          }
          store.lastSyncAt.set(upper, Date.now());
        }
      } catch {
        // Ignore if table not created yet
      }
    }
  }

  if (!room) return null;
  tickRoomState(room);
  return cloneRoom(room);
}

export async function listPublicRoomsAsync(): Promise<RoomData[]> {
  const store = getStore();
  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data } = await admin
        .from("barmo_rooms")
        .select("state")
        .order("updated_at", { ascending: false })
        .limit(20);
      if (data) {
        for (const row of data) {
          const r = row.state as RoomData;
          if (r?.code) store.rooms.set(r.code, r);
        }
      }
    } catch {
      // Ignore if table not created yet
    }
  }
  return listPublicRooms();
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
  room.updatedAt = Math.max(Date.now(), (room.updatedAt ?? 0) + 1);
  const store = getStore();
  const set = store.listeners.get(room.code);
  const snapshot = cloneRoom(room);
  void persistRoomToSupabase(snapshot);
  if (!set) return;
  for (const fn of set) {
    try {
      fn(snapshot);
    } catch {
      // Ignore closed listener
    }
  }
}

function createInitialPlayerState(
  member: RoomMember,
  index: number,
  mode: GameMode,
  now: number
): RoomPlayerState {
  const angle = (index * Math.PI * 2) / 6;
  const radius = index === 0 ? 0 : 2.8;
  const isSpectator = member.role === "spectator" || mode === "spectator";
  return {
    playerId: member.playerId,
    username: member.username,
    avatarColor: member.avatarColor,
    hp: MAX_HP,
    maxHp: MAX_HP,
    kills: 0,
    gunId: "pistol",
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
    lastShotAt: 0,
  };
}

export function tickRoomState(room: RoomData, now = Date.now()): RoomData {
  let changed = false;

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

  if (
    room.status === "countdown" &&
    room.countdownEndsAt &&
    now >= room.countdownEndsAt
  ) {
    startActiveMatch(room, now);
    changed = true;
  }

  if (room.activeMatch && room.activeMatch.status === "active") {
    for (const ps of Object.values(room.activeMatch.players)) {
      if (ps.isBot && ps.status === "active") {
        const idx = ps.playerId.endsWith("1")
          ? 0
          : ps.playerId.endsWith("2")
          ? 1
          : 2;
        const speed = 0.00045 + idx * 0.00012;
        const baseAngle = (idx * Math.PI * 2) / 3 + now * speed;
        const radius = 3.2 + Math.sin(now * 0.001 + idx) * 0.7;
        ps.pose.x = Number((Math.sin(baseAngle) * radius).toFixed(2));
        ps.pose.z = Number((Math.cos(baseAngle) * radius).toFixed(2));
        ps.pose.y = Number((Math.sin(now * 0.002 + idx * 2) * 0.25).toFixed(2));
      }
    }

    if (now >= room.activeMatch.endsAt) {
      room.activeMatch.status = "finished";
      room.status = "finished";
      const ranked = Object.values(room.activeMatch.players)
        .filter((p) => p.status !== "spectating" && !p.isBot)
        .sort((a, b) => b.kills - a.kills || b.hp - a.hp);
      room.activeMatch.winnerId = ranked[0]?.playerId ?? null;
      const endEvt: MatchEvent = {
        id: `evt_end_${now}`,
        matchId: room.activeMatch.id,
        eventType: "match_end",
        actorId: room.activeMatch.winnerId,
        actorName: ranked[0]?.username,
        targetId: null,
        damageHp: 0,
        message: ranked[0]
          ? `${ranked[0].username} wins the shootout!`
          : "Time's up!",
        createdAt: now,
      };
      room.activeMatch.events = [endEvt, ...room.activeMatch.events].slice(0, 25);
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
    role: input.mode === "spectator" ? "spectator" : "player",
    isReady: true,
    isCalibrated: false,
    connectionStatus: "online",
    lastSeenAt: now,
  };

  const room: RoomData = {
    id: roomId,
    code,
    name: input.name.trim().slice(0, 40) || "BARMO AR Shootout",
    hostId: input.host.playerId,
    mode: input.mode,
    isPrivate: input.isPrivate,
    maxPlayers: clampedMax,
    status: "waiting",
    countdownEndsAt: null,
    anchorLabel: input.anchorLabel?.trim() || "Shared Floor Marker",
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
    existing.username = input.player.username;
    existing.avatarColor = input.player.avatarColor;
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
    role: requestedRole,
    isReady: requestedRole === "spectator",
    isCalibrated: false,
    connectionStatus: "online",
    lastSeenAt: now,
  };

  room.members.push(member);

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
    return { ok: false, status: 403, error: "Only the room host can start!" };
  }

  const now = Date.now();
  room.status = "countdown";
  room.countdownEndsAt = now + LOBBY_COUNTDOWN_MS;
  notifyRoom(room);
  return { ok: true, room: cloneRoom(room) };
}

export function startActiveMatch(room: RoomData, now = Date.now()): MatchState {
  const matchId = `match_${now}_${Math.random().toString(36).slice(2, 8)}`;

  const players: Record<string, RoomPlayerState> = {};
  room.members.forEach((m, idx) => {
    players[m.playerId] = createInitialPlayerState(m, idx, room.mode, now);
  });

  if (room.mode === "practice" && Object.keys(players).length === 1) {
    players["bot_range"] = {
      playerId: "bot_range",
      username: "Range Dummy",
      avatarColor: "#FF4D8D",
      isBot: true,
      hp: MAX_HP,
      maxHp: MAX_HP,
      kills: 0,
      gunId: "pistol",
      status: "active",
      connectionStatus: "online",
      pose: {
        x: 0,
        y: 0,
        z: -4,
        yaw: 0,
        calibrated: true,
        updatedAt: now,
      },
      lastShotAt: 0,
    };
  }

  const startEvent: MatchEvent = {
    id: `evt_start_${now}`,
    matchId,
    eventType: "match_start",
    actorId: room.hostId,
    targetId: null,
    damageHp: 0,
    message:
      room.mode === "practice"
        ? "Gun test range ready — invite friends for real shootout!"
        : "Connected! Spot friends on camera and shoot to eliminate!",
    createdAt: now,
  };

  const match: MatchState = {
    id: matchId,
    roomCode: room.code,
    mode: room.mode,
    status: "active",
    durationSeconds: DEFAULT_MATCH_DURATION_SEC,
    startedAt: now,
    endsAt: now + DEFAULT_MATCH_DURATION_SEC * 1000,
    winnerId: null,
    players,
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
      lat: typeof pose.lat === "number" ? pose.lat : ps.pose.lat,
      lng: typeof pose.lng === "number" ? pose.lng : ps.pose.lng,
      headingDeg:
        typeof pose.headingDeg === "number"
          ? pose.headingDeg
          : ps.pose.headingDeg,
      calibrated: Boolean(pose.calibrated),
      updatedAt: now,
    };
    ps.connectionStatus = "online";
  }

  tickRoomState(room, now);
  // Notify local SSE listeners without hammering Supabase DB on every pose frame;
  // live high-frequency poses travel over Supabase Realtime Broadcast WebSockets.
  const listeners = getStore().listeners.get(room.code);
  if (listeners) {
    const snap = cloneRoom(room);
    for (const fn of listeners) {
      try {
        fn(snap);
      } catch {
        // Ignore closed listener
      }
    }
  }
  return cloneRoom(room);
}

export function processServerShot(input: {
  code: string;
  attackerId: string;
  targetId: string;
  gunId?: GunId;
  aimConfirmed?: boolean;
}): { result: ShotValidationResult; room?: RoomData } {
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

  const result = validateAndResolveShot({
    match: room.activeMatch,
    attackerId: input.attackerId,
    targetId: input.targetId,
    gunId: input.gunId,
    now,
    skipLineOfSightCheck:
      room.mode === "practice" || Boolean(input.aimConfirmed),
  });

  if (result.ok) {
    room.updatedAt = now;
    if (result.matchFinished) {
      room.status = "finished";
    }
    notifyRoom(room);
  } else if (room.mode !== "practice" && !input.aimConfirmed) {
    return {
      result: {
        ok: false,
        status: 422,
        reason: "Aim at your friend in camera sight first!",
      },
      room: cloneRoom(room),
    };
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
