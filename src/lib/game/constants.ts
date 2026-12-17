import type { GunId, GunSpec } from "./types";

export const MAX_ROOM_PLAYERS = 6;
export const DEFAULT_MATCH_DURATION_SEC = 180;
export const LOBBY_COUNTDOWN_MS = 2500;
export const MAX_HP = 100;

export const PLAYER_COLORS = [
  "#00F0FF",
  "#FF4D8D",
  "#39FF9C",
  "#6D5BFF",
  "#FFB84D",
  "#FF6B35",
] as const;

export const GUNS: Record<GunId, GunSpec> = {
  pistol: {
    id: "pistol",
    name: "Pulse Pistol",
    tag: "SIDEARM",
    damage: 25,
    cooldownMs: 320,
    maxRange: 28,
    coneCos: 0.74,
    magSize: 12,
    reloadMs: 1100,
    color: "#00F0FF",
  },
  smg: {
    id: "smg",
    name: "Neon SMG",
    tag: "RAPID",
    damage: 14,
    cooldownMs: 130,
    maxRange: 22,
    coneCos: 0.7,
    magSize: 28,
    reloadMs: 1300,
    color: "#39FF9C",
  },
  shotgun: {
    id: "shotgun",
    name: "Scatter Blaster",
    tag: "CLOSE",
    damage: 50,
    cooldownMs: 760,
    maxRange: 14,
    coneCos: 0.62,
    magSize: 6,
    reloadMs: 1500,
    color: "#FFB84D",
  },
  sniper: {
    id: "sniper",
    name: "Rail Sniper",
    tag: "HEAVY",
    damage: 75,
    cooldownMs: 1050,
    maxRange: 45,
    coneCos: 0.85,
    magSize: 4,
    reloadMs: 1700,
    color: "#FF4D8D",
  },
};

export const GUN_LIST: GunSpec[] = [
  GUNS.pistol,
  GUNS.smg,
  GUNS.shotgun,
  GUNS.sniper,
];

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
