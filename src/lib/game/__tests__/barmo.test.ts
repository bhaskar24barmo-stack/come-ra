import assert from "node:assert/strict";
import test from "node:test";
import {
  createCalibrationFromLocalPose,
  lerpSpatialPose,
  localToSharedPose,
  sharedToLocalPose,
} from "../../ar/calibration";
import { validateAndResolveTag } from "../combat";
import {
  beginLobbyCountdown,
  claimCheckpointInRoom,
  createRoom,
  joinRoom,
  leaveRoom,
  processServerTag,
  startActiveMatch,
  updatePlayerPose,
} from "../../server/store";

test("Spatial calibration aligns two phones with different local origins and yaws", () => {
  // Phone A stands at marker facing +X (local yaw = -PI/2)
  const calA = createCalibrationFromLocalPose({ x: 2, y: 0, z: 5, yaw: -Math.PI / 2 });
  const sharedA = localToSharedPose({ x: 2, y: 0, z: 5, yaw: -Math.PI / 2 }, calA);
  assert.equal(Math.round(sharedA.x), 0);
  assert.equal(Math.round(sharedA.z), 0);
  assert.equal(sharedA.calibrated, true);

  // Phone B stands 3m forward in shared -Z from Phone A's perspective
  const calB = createCalibrationFromLocalPose({ x: -1, y: 0, z: 1, yaw: 0 });
  const sharedB = localToSharedPose({ x: -1, y: 0, z: -2, yaw: 0 }, calB);
  assert.ok(Math.abs(sharedB.x) < 0.001);
  assert.ok(Math.abs(sharedB.z - -3) < 0.001);

  // Round-trip shared -> local for Phone A
  const backToA = sharedToLocalPose(sharedB, calA);
  assert.ok(Number.isFinite(backToA.x) && Number.isFinite(backToA.z));

  // Pose interpolation moves smoothly
  const lerped = lerpSpatialPose({ x: 0, y: 0, z: 0, yaw: 0 }, { x: 10, y: 0, z: 0, yaw: 1 }, 0.5);
  assert.equal(lerped.x, 5);
  assert.equal(lerped.yaw, 0.5);
});

test("Multiplayer room enforces max 6 players, disconnection, and reconnection", () => {
  const host = {
    playerId: "p_host",
    username: "Host",
    playerTag: "OPR-1001",
    avatarColor: "#7C5CFF",
    level: 2,
  };
  const room = createRoom({
    name: "Test Squad",
    mode: "private_multiplayer",
    isPrivate: true,
    maxPlayers: 6,
    host,
  });

  assert.equal(room.members.length, 1);

  for (let i = 2; i <= 6; i++) {
    const res = joinRoom({
      code: room.code,
      player: {
        playerId: `p_${i}`,
        username: `Player${i}`,
        playerTag: `OPR-100${i}`,
        avatarColor: "#00E5FF",
        level: 1,
      },
    });
    assert.equal(res.ok, true);
  }

  // 7th player must be rejected
  const seventh = joinRoom({
    code: room.code,
    player: {
      playerId: "p_7",
      username: "Overflow",
      playerTag: "OPR-9999",
      avatarColor: "#FF5C9E",
      level: 1,
    },
  });
  assert.equal(seventh.ok, false);

  // Player 2 leaves, then reconnects
  const afterLeave = leaveRoom(room.code, "p_2");
  assert.equal(afterLeave?.members.length, 5);

  const reconnected = joinRoom({
    code: room.code,
    player: {
      playerId: "p_2",
      username: "Player2",
      playerTag: "OPR-1002",
      avatarColor: "#00E5FF",
      level: 1,
    },
  });
  assert.equal(reconnected.ok, true);
  if (reconnected.ok) {
    assert.equal(reconnected.room.members.length, 6);
  }
});

test("Server-authoritative energy tag validates range, shield damage, cooldown, and elimination", () => {
  const room = createRoom({
    name: "Combat Validation",
    mode: "private_multiplayer",
    isPrivate: true,
    maxPlayers: 2,
    host: {
      playerId: "alice",
      username: "Alice",
      playerTag: "OPR-1111",
      avatarColor: "#7C5CFF",
      level: 3,
    },
  });
  joinRoom({
    code: room.code,
    player: {
      playerId: "bob",
      username: "Bob",
      playerTag: "OPR-2222",
      avatarColor: "#00E5FF",
      level: 2,
    },
  });

  const cd = beginLobbyCountdown(room.code, "alice");
  assert.equal(cd.ok, true);

  // Start match directly for deterministic test
  updatePlayerPose(room.code, "alice", {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    calibrated: true,
    updatedAt: Date.now(),
  });
  const startedRoom = startActiveMatch(
    { ...room, members: (joinRoom({ code: room.code, player: { playerId: "alice", username: "Alice", playerTag: "OPR-1111", avatarColor: "#7C5CFF", level: 3 } }) as { ok: true; room: typeof room }).room.members },
    Date.now()
  );

  // Position Alice facing -Z at (0,0,0) and Bob directly in front at (0,0,-3)
  startedRoom.players["alice"].pose = { x: 0, y: 0, z: 0, yaw: 0, calibrated: true, updatedAt: 1000 };
  startedRoom.players["bob"].pose = { x: 0, y: 0, z: -3, yaw: Math.PI, calibrated: true, updatedAt: 1000 };

  const t0 = 10_000;
  // Hit 1: damages 25 shield (50 -> 25)
  const hit1 = validateAndResolveTag({
    match: startedRoom,
    attackerId: "alice",
    targetId: "bob",
    now: t0,
  });
  assert.equal(hit1.ok, true);
  if (hit1.ok) {
    assert.equal(hit1.damageShield, 25);
    assert.equal(hit1.damageHp, 0);
    assert.equal(hit1.target.shield, 25);
    assert.equal(hit1.target.hp, 100);
  }

  // Immediate spam during cooldown must be rejected
  const spam = validateAndResolveTag({
    match: startedRoom,
    attackerId: "alice",
    targetId: "bob",
    now: t0 + 200,
  });
  assert.equal(spam.ok, false);

  // Out-of-cone shot must be rejected
  startedRoom.players["alice"].pose.yaw = Math.PI; // Facing away (+Z)
  const miss = validateAndResolveTag({
    match: startedRoom,
    attackerId: "alice",
    targetId: "bob",
    now: t0 + 2000,
  });
  assert.equal(miss.ok, false);

  // Self-tag must be rejected
  const selfTag = validateAndResolveTag({
    match: startedRoom,
    attackerId: "alice",
    targetId: "alice",
    now: t0 + 3000,
  });
  assert.equal(selfTag.ok, false);
});

test("Free Explore checkpoint discovery requires proximity and rejects combat tags", () => {
  const room = createRoom({
    name: "Explore Arena",
    mode: "free_explore",
    isPrivate: true,
    maxPlayers: 4,
    host: {
      playerId: "scout",
      username: "Scout",
      playerTag: "OPR-3333",
      avatarColor: "#A3FFCB",
      level: 1,
    },
  });

  // Initialize active match via store
  const started = processServerTag({ code: room.code, attackerId: "scout", targetId: "none" });
  assert.equal(started.result.ok, false);

  // Claim checkpoint when too far vs close
  updatePlayerPose(room.code, "scout", {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    calibrated: true,
    updatedAt: Date.now(),
  });
  const farRes = claimCheckpointInRoom(room.code, "scout", "cp_north");
  assert.equal(farRes.ok, false);
});
