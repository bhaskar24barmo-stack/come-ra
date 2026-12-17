"use client";

import React from "react";
import { GUNS } from "@/lib/game/constants";
import type { GunId } from "@/lib/game/types";

export function GunIcon({
  gunId,
  color,
  width = 44,
  height = 28,
}: {
  gunId: GunId;
  color: string;
  width?: number;
  height?: number;
}) {
  if (gunId === "pistol") {
    return (
      <svg viewBox="0 0 220 150" width={width} height={height}>
        <path
          d="M26 40 L162 38 L178 52 L172 72 L124 72 L138 130 L98 134 L84 74 L30 68 Z"
          fill="#18213e"
          stroke={color}
          strokeWidth="7"
          strokeLinejoin="round"
        />
        <rect x="40" y="48" width="96" height="10" rx="5" fill={color} />
      </svg>
    );
  }
  if (gunId === "smg") {
    return (
      <svg viewBox="0 0 235 150" width={width} height={height}>
        <path
          d="M14 42 L178 38 L206 54 L200 80 L148 80 L156 128 L122 132 L114 80 L90 80 L82 132 L58 130 L62 74 L14 66 Z"
          fill="#18213e"
          stroke={color}
          strokeWidth="7"
          strokeLinejoin="round"
        />
        <rect x="26" y="49" width="128" height="9" rx="4" fill={color} />
      </svg>
    );
  }
  if (gunId === "shotgun") {
    return (
      <svg viewBox="0 0 245 150" width={width} height={height}>
        <path
          d="M8 36 L195 34 L228 58 L218 88 L164 82 L138 126 L108 120 L124 76 L14 68 Z"
          fill="#18213e"
          stroke={color}
          strokeWidth="7"
          strokeLinejoin="round"
        />
        <rect x="18" y="43" width="152" height="12" rx="5" fill={color} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 250 150" width={width} height={height}>
      <path
        d="M4 50 L188 46 L234 62 L226 88 L162 82 L148 128 L118 130 L122 76 L6 66 Z"
        fill="#18213e"
        stroke={color}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <rect x="88" y="22" width="68" height="18" rx="7" fill="#0b1020" stroke={color} strokeWidth="6" />
      <rect x="16" y="53" width="158" height="7" rx="3" fill={color} />
    </svg>
  );
}

/**
 * First-person tactical reactive gun viewmodel for horizontal shooter play.
 * Reacts to phone gyro tilt, ADS scope stance, weapon recoil, muzzle blast, and reload drop.
 */
export function ReactiveGun({
  gunId,
  recoilTrigger,
  isReloading,
  isScoped,
  swayX,
  swayY,
}: {
  gunId: GunId;
  recoilTrigger: number;
  isReloading: boolean;
  isScoped: boolean;
  swayX: number;
  swayY: number;
}) {
  const gun = GUNS[gunId];
  const kicking = recoilTrigger > 0 && Date.now() - recoilTrigger < 130;

  // Hide viewmodel when sniper scope lens is active for clean precision ADS
  if (isScoped && gunId === "sniper") {
    return null;
  }

  return (
    <div
      style={{
        position: "absolute",
        bottom: -8,
        right: isScoped ? "calc(50% - 122px)" : "clamp(108px, 14vw, 156px)",
        width: "clamp(195px, 27vw, 268px)",
        height: "clamp(124px, 34vh, 168px)",
        pointerEvents: "none",
        zIndex: 18,
        transformOrigin: "82% 85%",
        transform: `perspective(560px) translate(${swayX + (kicking ? 12 : 0)}px, ${
          swayY + (kicking ? 10 : 0) + (isReloading ? 56 : 0)
        }px) rotateY(${isScoped ? -8 : -24}deg) rotateZ(${
          kicking ? 31 : isReloading ? -18 : isScoped ? 10 : 21
        }deg) scale(${kicking ? 1.1 : isScoped ? 1.08 : 1})`,
        transition: kicking
          ? "transform 0.045s ease-out"
          : "transform 0.16s cubic-bezier(0.22, 1, 0.36, 1)",
        filter: `drop-shadow(0 16px 30px rgba(0,0,0,0.82)) drop-shadow(0 0 22px ${gun.color}77)`,
      }}
    >
      {/* Multi-burst muzzle flash + ejected brass shell */}
      {kicking && (
        <>
          <div
            style={{
              position: "absolute",
              top: 14,
              left: -26,
              width: gunId === "shotgun" ? 96 : 74,
              height: gunId === "shotgun" ? 96 : 74,
              borderRadius: "50%",
              background: `radial-gradient(circle, #ffffff 0%, #FFE49E 28%, ${gun.color} 52%, transparent 76%)`,
              boxShadow: `0 0 48px ${gun.color}`,
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 22,
              right: 64,
              width: 16,
              height: 6,
              borderRadius: 3,
              background: "#FFB84D",
              boxShadow: "0 0 12px #FFB84D",
              transform: "rotate(-38deg)",
            }}
          />
        </>
      )}

      {gunId === "pistol" && (
        <svg viewBox="0 0 220 150" width="100%" height="100%">
          <path
            d="M26 40 L162 38 L178 52 L172 72 L124 72 L138 130 L98 134 L84 74 L30 68 Z"
            fill="#141b33"
            stroke={gun.color}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <rect
            x={kicking ? 58 : 40}
            y="47"
            width="96"
            height="8"
            rx="4"
            fill={gun.color}
          />
          <rect x="106" y="78" width="16" height="44" rx="4" fill="#18203a" stroke={gun.color} strokeWidth="1.5" />
          <circle cx="26" cy="54" r="5" fill="#fff" />
        </svg>
      )}

      {gunId === "smg" && (
        <svg viewBox="0 0 235 150" width="100%" height="100%">
          <path
            d="M14 42 L178 38 L206 54 L200 80 L148 80 L156 128 L122 132 L114 80 L90 80 L82 132 L58 130 L62 74 L14 66 Z"
            fill="#141c36"
            stroke={gun.color}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <rect
            x={kicking ? 44 : 26}
            y="49"
            width="128"
            height="7"
            rx="3"
            fill={gun.color}
          />
          <rect x="122" y="25" width="30" height="13" rx="3" fill={gun.color} opacity="0.82" />
          <line x1="68" y1="58" x2="108" y2="58" stroke="#fff" strokeWidth="2" opacity="0.45" />
        </svg>
      )}

      {gunId === "shotgun" && (
        <svg viewBox="0 0 245 150" width="100%" height="100%">
          <path
            d="M8 36 L195 34 L228 58 L218 88 L164 82 L138 126 L108 120 L124 76 L14 68 Z"
            fill="#19203a"
            stroke={gun.color}
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <rect x="18" y="43" width="152" height="11" rx="4" fill={gun.color} />
          <rect
            x={kicking ? 64 : 44}
            y="61"
            width="76"
            height="10"
            rx="4"
            fill="#ffb84d"
            opacity="0.95"
          />
          <circle cx="16" cy="48" r="5" fill="#fff" />
        </svg>
      )}

      {gunId === "sniper" && (
        <svg viewBox="0 0 250 150" width="100%" height="100%">
          <path
            d="M4 50 L188 46 L234 62 L226 88 L162 82 L148 128 L118 130 L122 76 L6 66 Z"
            fill="#0f1529"
            stroke={gun.color}
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <rect x="88" y="22" width="68" height="18" rx="7" fill="#0b1020" stroke={gun.color} strokeWidth="2.5" />
          <rect
            x={kicking ? 34 : 16}
            y="53"
            width="158"
            height="5"
            rx="2"
            fill={gun.color}
          />
          <circle cx="94" cy="31" r="5.5" fill={gun.color} />
          <circle cx="148" cy="31" r="4" fill="#fff" />
        </svg>
      )}
    </div>
  );
}
