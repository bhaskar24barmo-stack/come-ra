import type { AchievementDef, GameMode } from "./types";

export const MAX_ROOM_PLAYERS = 6;
export const DEFAULT_MATCH_DURATION_SEC = 180;
export const LOBBY_COUNTDOWN_MS = 3500;

export const MAX_HP = 100;
export const MAX_SHIELD = 50;
export const MAX_ENERGY = 100;
export const PULSE_ENERGY_COST = 25;
export const PULSE_COOLDOWN_MS = 900;
export const PULSE_BASE_DAMAGE = 25;
export const PULSE_MAX_RANGE_METERS = 25;
export const PULSE_CONE_COS_THRESHOLD = 0.72; // ~44 deg half-angle cone tolerance for AR aiming
export const ENERGY_REGEN_PER_SEC = 12;

export const AVATAR_COLORS = [
  "#7C5CFF",
  "#00E5FF",
  "#A3FFCB",
  "#FF5C9E",
  "#FFB84D",
  "#5CE1E6",
] as const;

export const AVATAR_VISORS = ["cyan", "violet", "emerald", "solar"] as const;

export const GAME_MODE_INFO: Record<
  GameMode,
  {
    title: string;
    subtitle: string;
    description: string;
    badge: string;
  }
> = {
  private_multiplayer: {
    title: "Private Multiplayer",
    subtitle: "2–6 Players · Energy Tag",
    description:
      "Invite up to five friends into a shared outdoor AR arena. Calibrate floor origin and fire virtual energy pulses at digital avatars.",
    badge: "MULTIPLAYER",
  },
  free_explore: {
    title: "Free Explore",
    subtitle: "Shared AR Sandbox",
    description:
      "Walk around your real surroundings, see friends' 3D avatars, place virtual beacons on surfaces, and discover holographic checkpoints.",
    badge: "EXPLORE",
  },
  practice: {
    title: "Practice Range",
    subtitle: "Solo AR Training",
    description:
      "Test camera permissions, WebXR surface detection, object placement, spatial calibration, and energy pulses against holographic drones.",
    badge: "SOLO",
  },
  spectator: {
    title: "Spectator View",
    subtitle: "Live Match Observer",
    description:
      "Join an active room as an observer or stay in-arena after elimination to track remaining players' HP, shields, and mini-map positions.",
    badge: "SPECTATE",
  },
};

export const ACHIEVEMENTS_CATALOG: AchievementDef[] = [
  {
    key: "first_calibration",
    title: "Spatial Link",
    description: "Calibrate your shared AR origin marker.",
    xpReward: 50,
  },
  {
    key: "first_tag",
    title: "Pulse Striker",
    description: "Land your first server-validated virtual energy tag.",
    xpReward: 75,
  },
  {
    key: "room_host",
    title: "Squad Commander",
    description: "Create a multiplayer AR room.",
    xpReward: 50,
  },
  {
    key: "checkpoint_scout",
    title: "Horizon Scout",
    description: "Discover a virtual checkpoint in Free Explore.",
    xpReward: 60,
  },
  {
    key: "arena_victor",
    title: "Apex Operator",
    description: "Win a Private Multiplayer energy-tag match.",
    xpReward: 150,
  },
];

export function xpForNextLevel(level: number): number {
  return 100 + level * 75;
}

export function generateRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function generatePlayerTag(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `OPR-${num}`;
}
