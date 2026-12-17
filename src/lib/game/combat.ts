import {
  ENERGY_REGEN_PER_SEC,
  MAX_ENERGY,
  MAX_HP,
  PULSE_BASE_DAMAGE,
  PULSE_CONE_COS_THRESHOLD,
  PULSE_COOLDOWN_MS,
  PULSE_ENERGY_COST,
  PULSE_MAX_RANGE_METERS,
} from "./constants";
import type { MatchEvent, MatchState, RoomPlayerState } from "./types";

export interface TagValidationInput {
  match: MatchState;
  attackerId: string;
  targetId: string;
  now?: number;
  /** Optional bypass for practice drones or close-range calibration verification */
  skipLineOfSightCheck?: boolean;
}

export type TagValidationResult =
  | {
      ok: true;
      damageShield: number;
      damageHp: number;
      eliminated: boolean;
      matchFinished: boolean;
      winnerId: string | null;
      attacker: RoomPlayerState;
      target: RoomPlayerState;
      event: MatchEvent;
    }
  | {
      ok: false;
      status: number;
      reason: string;
    };

/**
 * Recompute authoritative server energy regeneration based on elapsed time.
 */
export function computeRegeneratedEnergy(
  player: RoomPlayerState,
  now: number
): number {
  const elapsedSec = Math.max(0, (now - player.lastEnergyAt) / 1000);
  const regenerated = Math.floor(elapsedSec * ENERGY_REGEN_PER_SEC);
  return Math.min(MAX_ENERGY, Math.max(0, player.energy + regenerated));
}

/**
 * Check horizontal distance and attacker yaw cone alignment toward target.
 */
export function isTargetWithinPulseCone(
  attacker: RoomPlayerState,
  target: RoomPlayerState
): { inRange: boolean; inCone: boolean; distance: number } {
  const dx = target.pose.x - attacker.pose.x;
  const dy = target.pose.y - attacker.pose.y;
  const dz = target.pose.z - attacker.pose.z;
  const distance = Math.hypot(dx, dy, dz);

  if (distance > PULSE_MAX_RANGE_METERS) {
    return { inRange: false, inCone: false, distance };
  }

  // If co-located within 1.5m during indoor testing, allow hit regardless of yaw jitter
  if (distance < 1.5) {
    return { inRange: true, inCone: true, distance };
  }

  // In Three.js right-handed space, yaw=0 faces -Z: forward = (-sin(yaw), 0, -cos(yaw))
  const fwdX = -Math.sin(attacker.pose.yaw);
  const fwdZ = -Math.cos(attacker.pose.yaw);
  const horizDist = Math.hypot(dx, dz) || 1;
  const dirX = dx / horizDist;
  const dirZ = dz / horizDist;
  const dot = fwdX * dirX + fwdZ * dirZ;

  return {
    inRange: true,
    inCone: dot >= PULSE_CONE_COS_THRESHOLD,
    distance,
  };
}

/**
 * Server-authoritative virtual energy-tag validation and state transition.
 * Never trusts client-submitted damage, HP, shield, or elimination claims.
 */
export function validateAndResolveTag(
  input: TagValidationInput
): TagValidationResult {
  const now = input.now ?? Date.now();
  const { match, attackerId, targetId } = input;

  if (match.status !== "active") {
    return { ok: false, status: 409, reason: "Match is not active." };
  }

  if (now >= match.endsAt) {
    return { ok: false, status: 409, reason: "Match timer has expired." };
  }

  if (match.mode === "free_explore" || match.mode === "spectator") {
    return {
      ok: false,
      status: 403,
      reason: "Energy-tag combat is disabled in this mode.",
    };
  }

  if (attackerId === targetId) {
    return { ok: false, status: 400, reason: "Cannot tag your own avatar." };
  }

  const attacker = match.players[attackerId];
  const target = match.players[targetId];

  if (!attacker || !target) {
    return {
      ok: false,
      status: 404,
      reason: "Attacker or target is not in this match.",
    };
  }

  if (attacker.status !== "active") {
    return {
      ok: false,
      status: 403,
      reason: "Only active players can emit energy pulses.",
    };
  }

  if (target.status !== "active") {
    return {
      ok: false,
      status: 409,
      reason: "Target avatar is already eliminated or spectating.",
    };
  }

  if (now - attacker.lastPulseAt < PULSE_COOLDOWN_MS) {
    return {
      ok: false,
      status: 429,
      reason: "Energy pulse is on cooldown.",
    };
  }

  const currentEnergy = computeRegeneratedEnergy(attacker, now);
  if (currentEnergy < PULSE_ENERGY_COST) {
    return {
      ok: false,
      status: 429,
      reason: "Not enough energy for pulse.",
    };
  }

  if (!input.skipLineOfSightCheck) {
    const spatial = isTargetWithinPulseCone(attacker, target);
    if (!spatial.inRange) {
      return {
        ok: false,
        status: 422,
        reason: `Target out of range (${spatial.distance.toFixed(1)}m > ${PULSE_MAX_RANGE_METERS}m).`,
      };
    }
    if (!spatial.inCone) {
      return {
        ok: false,
        status: 422,
        reason: "Target avatar is outside pulse targeting cone.",
      };
    }
  }

  // Apply authoritative energy cost & cooldown
  attacker.energy = currentEnergy - PULSE_ENERGY_COST;
  attacker.lastEnergyAt = now;
  attacker.lastPulseAt = now;

  // Apply shield-first damage
  const damageShield = Math.min(target.shield, PULSE_BASE_DAMAGE);
  const overflow = PULSE_BASE_DAMAGE - damageShield;
  const damageHp = Math.min(target.hp, overflow);

  target.shield = Math.max(0, target.shield - damageShield);
  target.hp = Math.max(0, Math.min(MAX_HP, target.hp - damageHp));

  const eliminated = target.hp <= 0;
  if (eliminated) {
    target.status = "eliminated";
    attacker.eliminations += 1;
    attacker.score += 250;
  } else {
    attacker.score += 100;
  }
  attacker.tagsLanded += 1;

  // Check if match ends (only 1 non-eliminated active human/bot left in multiplayer)
  const remainingActive = Object.values(match.players).filter(
    (p) => p.status === "active"
  );
  const matchFinished =
    match.mode === "private_multiplayer" &&
    Object.keys(match.players).length >= 2 &&
    remainingActive.length <= 1;

  let winnerId: string | null = match.winnerId;
  if (matchFinished) {
    match.status = "finished";
    winnerId = remainingActive[0]?.playerId ?? attacker.playerId;
    match.winnerId = winnerId;
  }

  const event: MatchEvent = {
    id: `evt_${now}_${Math.random().toString(36).slice(2, 8)}`,
    matchId: match.id,
    eventType: eliminated
      ? "elimination"
      : damageShield > 0 && target.shield === 0
      ? "shield_break"
      : "tag_hit",
    actorId: attacker.playerId,
    actorName: attacker.username,
    targetId: target.playerId,
    targetName: target.username,
    damageHp,
    damageShield,
    message: eliminated
      ? `${attacker.username} eliminated ${target.username}!`
      : damageShield > 0
      ? `${attacker.username} hit ${target.username}'s shield (-${damageShield} SHD${damageHp > 0 ? `, -${damageHp} HP` : ""})`
      : `${attacker.username} tagged ${target.username} (-${damageHp} HP)`,
    createdAt: now,
  };

  match.events = [event, ...match.events].slice(0, 40);

  return {
    ok: true,
    damageShield,
    damageHp,
    eliminated,
    matchFinished,
    winnerId,
    attacker,
    target,
    event,
  };
}
