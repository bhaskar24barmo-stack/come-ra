import assert from "node:assert/strict";
import test from "node:test";
import {
  createCalibrationFromLocalPose,
  lerpSpatialPose,
  localToSharedPose,
  sharedToLocalPose,
} from "../../ar/calibration";
import { validateAndResolveShot } from "../combat";
import { GUNS } from "../constants";
import {
  beginLobbyCountdown,
  createRoom,
  joinRoom,
  leaveRoom,
  startActiveMatch,
} from "../../server/store";

test("Spatial calibration aligns two phones with different local origins and yaws", () => {
  const calA = createCalibrationFromLocalPose({ x: 2, y: 0, z: 5, yaw: -Math.PI / 2 });
  const sharedA = localToSharedPose({ x: 2, y: 0, z: 5, yaw: -Math.PI / 2 }, calA);
  assert.equal(Math.round(sharedA.x), 0);
  assert.equal(Math.round(sharedA.z), 0);
  assert.equal(sharedA.calibrated, true);

  const calB = createCalibrationFromLocalPose({ x: -1, y: 0, z: 1, yaw: 0 });
  const sharedB = localToSharedPose({ x: -1, y: 0, z: -2, yaw: 0 }, calB);
  assert.ok(Math.abs(sharedB.x) < 0.001);
  assert.ok(Math.abs(sharedB.z - -3) < 0.001);

  const backToA = sharedToLocalPose(sharedB, calA);
  assert.ok(Number.isFinite(backToA.x) && Number.isFinite(backToA.z));

  const lerped = lerpSpatialPose(
    { x: 0, y: 0, z: 0, yaw: 0 },
    { x: 10, y: 0, z: 0, yaw: 1 },
    0.5
  );
  assert.equal(lerped.x, 5);
  assert.equal(lerped.yaw, 0.5);
});

test("Multiplayer room enforces max 6 players, disconnection, and reconnection", () => {
  const host = {
    playerId: "p_host",
    username: "Host",
    playerTag: "OPR-1001",
    avatarColor: "#00F0FF",
  };
  const room = createRoom({
    name: "Shootout Squad",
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
        avatarColor: "#FF4D8D",
      },
    });
    assert.equal(res.ok, true);
  }

  const seventh = joinRoom({
    code: room.code,
    player: {
      playerId: "p_7",
      username: "Overflow",
      playerTag: "OPR-9999",
      avatarColor: "#39FF9C",
    },
  });
  assert.equal(seventh.ok, false);

  const afterLeave = leaveRoom(room.code, "p_2");
  assert.equal(afterLeave?.members.length, 5);

  const reconnected = joinRoom({
    code: room.code,
    player: {
      playerId: "p_2",
      username: "Player2",
      playerTag: "OPR-1002",
      avatarColor: "#FF4D8D",
    },
  });
  assert.equal(reconnected.ok, true);
  if (reconnected.ok) {
    assert.equal(reconnected.room.members.length, 6);
  }
});

test("Server-authoritative gun combat reduces HP by weapon damage until player dies", () => {
  const room = createRoom({
    name: "Gun Fight",
    mode: "private_multiplayer",
    isPrivate: true,
    maxPlayers: 2,
    host: {
      playerId: "alice",
      username: "Alice",
      playerTag: "OPR-1111",
      avatarColor: "#00F0FF",
    },
  });
  const joined = joinRoom({
    code: room.code,
    player: {
      playerId: "bob",
      username: "Bob",
      playerTag: "OPR-2222",
      avatarColor: "#FF4D8D",
    },
  });
  assert.equal(joined.ok, true);

  const cd = beginLobbyCountdown(room.code, "alice");
  assert.equal(cd.ok, true);

  const match = startActiveMatch(
    joined.ok ? joined.room : room,
    Date.now()
  );

  match.players["alice"].pose = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    calibrated: true,
    updatedAt: 1000,
  };
  match.players["bob"].pose = {
    x: 0,
    y: 0,
    z: -4,
    yaw: Math.PI,
    calibrated: true,
    updatedAt: 1000,
  };

  const t0 = 10_000;
  // Shot 1 with Rail Sniper (75 DMG): 100 HP -> 25 HP
  const shot1 = validateAndResolveShot({
    match,
    attackerId: "alice",
    targetId: "bob",
    gunId: "sniper",
    now: t0,
  });
  assert.equal(shot1.ok, true);
  if (shot1.ok) {
    assert.equal(shot1.damageHp, GUNS.sniper.damage);
    assert.equal(shot1.target.hp, 25);
    assert.equal(shot1.died, false);
  }

  // Cooldown spam must be rejected
  const spam = validateAndResolveShot({
    match,
    attackerId: "alice",
    targetId: "bob",
    gunId: "sniper",
    now: t0 + 200,
  });
  assert.equal(spam.ok, false);

  // Blind shot when target is physically behind the shooter must fail
  match.players["bob"].pose.z = 4;
  const blindShot = validateAndResolveShot({
    match,
    attackerId: "alice",
    targetId: "bob",
    gunId: "pistol",
    now: t0 + 900,
  });
  assert.equal(blindShot.ok, false);
  match.players["bob"].pose.z = -4;

  // Shot 2 with Pulse Pistol (25 DMG): 25 HP -> 0 HP -> Bob dies & Alice wins!
  const shot2 = validateAndResolveShot({
    match,
    attackerId: "alice",
    targetId: "bob",
    gunId: "pistol",
    now: t0 + 1500,
  });
  assert.equal(shot2.ok, true);
  if (shot2.ok) {
    assert.equal(shot2.target.hp, 0);
    assert.equal(shot2.died, true);
    assert.equal(shot2.target.status, "dead");
    assert.equal(shot2.matchFinished, true);
    assert.equal(shot2.winnerId, "alice");
  }
});
