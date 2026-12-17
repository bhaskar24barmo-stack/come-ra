import { GUNS } from "./constants";
import type { GunId, MatchEvent, MatchState, RoomPlayerState } from "./types";

export interface ShotValidationInput {
  match: MatchState;
  attackerId: string;
  targetId: string;
  gunId?: GunId;
  now?: number;
  skipLineOfSightCheck?: boolean;
}

export type ShotValidationResult =
  | {
      ok: true;
      gunId: GunId;
      damageHp: number;
      died: boolean;
      matchFinished: boolean;
      winnerId: string | null;
      callout: string;
      attacker: RoomPlayerState;
      target: RoomPlayerState;
      event: MatchEvent;
    }
  | {
      ok: false;
      status: number;
      reason: string;
    };

export function isTargetWithinGunCone(
  attacker: RoomPlayerState,
  target: RoomPlayerState,
  gunId: GunId
): { inRange: boolean; inCone: boolean; distance: number } {
  const gun = GUNS[gunId] || GUNS.pistol;
  const dx = target.pose.x - attacker.pose.x;
  const dy = target.pose.y - attacker.pose.y;
  const dz = target.pose.z - attacker.pose.z;
  const distance = Math.hypot(dx, dy, dz);

  if (distance > gun.maxRange) {
    return { inRange: false, inCone: false, distance };
  }

  if (distance < 1.8) {
    return { inRange: true, inCone: true, distance };
  }

  const fwdX = -Math.sin(attacker.pose.yaw);
  const fwdZ = -Math.cos(attacker.pose.yaw);
  const horizDist = Math.hypot(dx, dz) || 1;
  const dirX = dx / horizDist;
  const dirZ = dz / horizDist;
  const dot = fwdX * dirX + fwdZ * dirZ;

  return {
    inRange: true,
    inCone: dot >= gun.coneCos,
    distance,
  };
}

/**
 * Server-authoritative gun damage & death validator.
 * Reduces target HP strictly on the server until HP reaches 0 (player dies).
 */
export function validateAndResolveShot(
  input: ShotValidationInput
): ShotValidationResult {
  const now = input.now ?? Date.now();
  const { match, attackerId, targetId } = input;
  const gunId: GunId =
    input.gunId && GUNS[input.gunId] ? input.gunId : "pistol";
  const gun = GUNS[gunId];

  if (match.status !== "active") {
    return { ok: false, status: 409, reason: "Match is not active." };
  }

  if (now >= match.endsAt) {
    return { ok: false, status: 409, reason: "Time is up!" };
  }

  if (match.mode === "spectator") {
    return { ok: false, status: 403, reason: "Spectators cannot shoot." };
  }

  if (attackerId === targetId) {
    return { ok: false, status: 400, reason: "Cannot shoot yourself!" };
  }

  const attacker = match.players[attackerId];
  const target = match.players[targetId];

  if (!attacker || !target) {
    return { ok: false, status: 404, reason: "Player not found in match." };
  }

  if (attacker.status !== "active") {
    return { ok: false, status: 403, reason: "You are dead! Spectate or rematch." };
  }

  if (target.status !== "active") {
    return { ok: false, status: 409, reason: `${target.username} is already dead!` };
  }

  if (now - attacker.lastShotAt < gun.cooldownMs) {
    return { ok: false, status: 429, reason: "Gun cycling..." };
  }

  if (!input.skipLineOfSightCheck) {
    const spatial = isTargetWithinGunCone(attacker, target, gunId);
    if (!spatial.inRange) {
      return {
        ok: false,
        status: 422,
        reason: `Out of ${gun.name} range (${spatial.distance.toFixed(1)}m > ${gun.maxRange}m)!`,
      };
    }
    if (!spatial.inCone) {
      return {
        ok: false,
        status: 422,
        reason: "Aim closer to your target!",
      };
    }
  }

  attacker.gunId = gunId;
  attacker.lastShotAt = now;

  const damageHp = Math.min(target.hp, gun.damage);
  target.hp = Math.max(0, target.hp - damageHp);

  const died = target.hp <= 0;
  if (died) {
    target.status = "dead";
    attacker.kills += 1;
  }

  const remainingActive = Object.values(match.players).filter(
    (p) => p.status === "active"
  );
  const nonBotRemaining = remainingActive.filter((p) => !p.isBot);
  const botsRemaining = remainingActive.filter((p) => p.isBot);

  const matchFinished =
    (match.mode === "practice" &&
      (botsRemaining.length === 0 || nonBotRemaining.length === 0)) ||
    (match.mode === "private_multiplayer" &&
      Object.keys(match.players).length >= 2 &&
      remainingActive.length <= 1);

  let winnerId: string | null = match.winnerId;
  if (matchFinished) {
    match.status = "finished";
    winnerId =
      nonBotRemaining[0]?.playerId ??
      remainingActive[0]?.playerId ??
      attacker.playerId;
    match.winnerId = winnerId;
  }

  const FUNNY_HIT_WORDS = ["BONK!", "ZAP!", "POW!", "BOOP!", "OOF!", "SMACK!"];
  const funnyWord =
    FUNNY_HIT_WORDS[Math.floor(Math.random() * FUNNY_HIT_WORDS.length)];
  const callout = died ? "ELIMINATED!" : `${funnyWord} -${damageHp} HP`;

  const event: MatchEvent = {
    id: `evt_${now}_${Math.random().toString(36).slice(2, 8)}`,
    matchId: match.id,
    eventType: died ? "player_died" : "shot_hit",
    actorId: attacker.playerId,
    actorName: attacker.username,
    targetId: target.playerId,
    targetName: target.username,
    gunId,
    damageHp,
    callout,
    message: died
      ? `${attacker.username} ELIMINATED ${target.username} with ${gun.name}!`
      : `${funnyWord} ${attacker.username} shot ${target.username} (-${damageHp} HP)`,
    createdAt: now,
  };

  match.events = [event, ...match.events].slice(0, 25);

  return {
    ok: true,
    gunId,
    damageHp,
    died,
    matchFinished,
    winnerId,
    callout,
    attacker,
    target,
    event,
  };
}
