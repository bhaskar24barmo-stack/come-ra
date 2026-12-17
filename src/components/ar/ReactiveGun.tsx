"use client";

import React from "react";
import { GUNS } from "@/lib/game/constants";
import type { GunId } from "@/lib/game/types";

export function ReactiveGun({
  gunId,
  recoilTrigger,
  isReloading,
  swayX,
  swayY,
}: {
  gunId: GunId;
  recoilTrigger: number;
  isReloading: boolean;
  swayX: number;
  swayY: number;
}) {
  const gun = GUNS[gunId];
  const kicking = recoilTrigger > 0 && Date.now() - recoilTrigger < 125;

  return (
    <div
      style={{
        position: "absolute",
        bottom: 94,
        right: "6%",
        width: 215,
        height: 145,
        pointerEvents: "none",
        zIndex: 18,
        transform: `translate(${swayX + (kicking ? 10 : 0)}px, ${
          swayY + (kicking ? 20 : 0) + (isReloading ? 42 : 0)
        }px) rotate(${kicking ? -14 : isReloading ? 24 : 0}deg) scale(${
          kicking ? 1.09 : 1
        })`,
        transition: kicking
          ? "transform 0.05s ease-out"
          : "transform 0.15s cubic-bezier(0.22, 1, 0.36, 1)",
        filter: `drop-shadow(0 12px 24px rgba(0,0,0,0.65)) drop-shadow(0 0 18px ${gun.color}77)`,
      }}
    >
      {/* Dynamic Multi-Spike Muzzle Flash */}
      {kicking && (
        <div
          style={{
            position: "absolute",
            top: 4,
            left: -26,
            width: gunId === "shotgun" ? 84 : 64,
            height: gunId === "shotgun" ? 84 : 64,
            borderRadius: "50%",
            background: `radial-gradient(circle, #ffffff 0%, ${gun.color} 45%, transparent 74%)`,
            boxShadow: `0 0 42px ${gun.color}`,
          }}
        />
      )}

      {gunId === "pistol" && (
        <svg viewBox="0 0 220 150" width="100%" height="100%">
          <defs>
            <linearGradient id="pistolMetal" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#263154" />
              <stop offset="100%" stopColor="#0c1122" />
            </linearGradient>
          </defs>
          <path
            d="M26 40 L162 38 L178 52 L172 72 L124 72 L138 130 L98 134 L84 74 L30 68 Z"
            fill="url(#pistolMetal)"
            stroke={gun.color}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <rect x="40" y="48" width="96" height="8" rx="4" fill={gun.color} />
          <rect x="106" y="78" width="16" height="44" rx="4" fill="#18203a" stroke={gun.color} strokeWidth="1.5" />
          <circle cx="26" cy="54" r="5" fill="#fff" />
        </svg>
      )}

      {gunId === "smg" && (
        <svg viewBox="0 0 235 150" width="100%" height="100%">
          <path
            d="M14 42 L178 38 L206 54 L200 80 L148 80 L156 128 L122 132 L114 80 L90 80 L82 132 L58 130 L62 74 L14 66 Z"
            fill="#161e38"
            stroke={gun.color}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <rect x="26" y="49" width="128" height="7" rx="3" fill={gun.color} />
          <rect x="122" y="25" width="30" height="13" rx="3" fill={gun.color} opacity="0.78" />
          <line x1="68" y1="58" x2="108" y2="58" stroke="#fff" strokeWidth="2" opacity="0.4" />
        </svg>
      )}

      {gunId === "shotgun" && (
        <svg viewBox="0 0 245 150" width="100%" height="100%">
          <path
            d="M8 36 L195 34 L228 58 L218 88 L164 82 L138 126 L108 120 L124 76 L14 68 Z"
            fill="#1a213b"
            stroke={gun.color}
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <rect x="18" y="43" width="152" height="11" rx="4" fill={gun.color} />
          <rect x="44" y="61" width="76" height="10" rx="4" fill="#ffb84d" opacity="0.9" />
          <circle cx="16" cy="48" r="5" fill="#fff" />
        </svg>
      )}

      {gunId === "sniper" && (
        <svg viewBox="0 0 250 150" width="100%" height="100%">
          <path
            d="M4 50 L188 46 L234 62 L226 88 L162 82 L148 128 L118 130 L122 76 L6 66 Z"
            fill="#10162b"
            stroke={gun.color}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <rect x="88" y="22" width="68" height="18" rx="7" fill="#0b1020" stroke={gun.color} strokeWidth="2.5" />
          <rect x="16" y="53" width="158" height="5" rx="2" fill={gun.color} />
          <circle cx="94" cy="31" r="5.5" fill={gun.color} />
          <circle cx="148" cy="31" r="4" fill="#fff" />
        </svg>
      )}
    </div>
  );
}
