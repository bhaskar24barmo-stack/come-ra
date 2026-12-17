"use client";

import React, { useEffect, useState } from "react";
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
          d="M20 42 L166 39 L180 54 L172 74 L126 74 L142 130 L100 135 L84 74 L26 68 Z"
          fill="#1b233a"
          stroke={color}
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <rect x="34" y="47" width="112" height="11" rx="4" fill={color} />
      </svg>
    );
  }
  if (gunId === "smg") {
    return (
      <svg viewBox="0 0 235 150" width={width} height={height}>
        <path
          d="M12 42 L182 38 L210 54 L204 82 L150 82 L158 130 L124 134 L114 82 L88 82 L80 134 L54 132 L60 74 L12 66 Z"
          fill="#1b233a"
          stroke={color}
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <rect x="24" y="49" width="134" height="9" rx="4" fill={color} />
      </svg>
    );
  }
  if (gunId === "shotgun") {
    return (
      <svg viewBox="0 0 245 150" width={width} height={height}>
        <path
          d="M8 36 L196 34 L230 58 L220 90 L166 84 L138 128 L106 122 L124 76 L12 68 Z"
          fill="#1f253c"
          stroke={color}
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <rect x="18" y="43" width="154" height="12" rx="4" fill={color} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 250 150" width={width} height={height}>
      <path
        d="M4 50 L188 46 L236 62 L228 90 L162 84 L148 128 L118 132 L122 76 L6 66 Z"
        fill="#151d34"
        stroke={color}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <rect x="86" y="20" width="72" height="18" rx="7" fill="#0b1020" stroke={color} strokeWidth="5" />
      <rect x="16" y="53" width="160" height="7" rx="3" fill={color} />
    </svg>
  );
}

/**
 * First-person realistic metallic tactical weapon viewmodel in bottom-right FPS stance.
 * Features carbon/titanium/gold gun skins, moving slide/pump/bolt blowback, spinning ejected shells,
 * barrel smoke puff, gyro sway, and smooth breathing animation.
 */
export function ReactiveGun({
  gunId,
  recoilTrigger,
  isReloading,
  isScoped,
}: {
  gunId: GunId;
  recoilTrigger: number;
  isReloading: boolean;
  isScoped: boolean;
}) {
  const gun = GUNS[gunId];
  const [burstActive, setBurstActive] = useState(false);
  const [rackActive, setRackActive] = useState(false);
  const [shotCount, setShotCount] = useState(0);

  useEffect(() => {
    if (!recoilTrigger) return;
    setBurstActive(true);
    setRackActive(false);
    setShotCount((c) => c + 1);

    const t1 = setTimeout(() => setBurstActive(false), 100);
    let t2: ReturnType<typeof setTimeout> | null = null;
    let t3: ReturnType<typeof setTimeout> | null = null;

    if (gunId === "shotgun" || gunId === "sniper") {
      t2 = setTimeout(() => setRackActive(true), 170);
      t3 = setTimeout(() => setRackActive(false), 380);
    }

    return () => {
      clearTimeout(t1);
      if (t2) clearTimeout(t2);
      if (t3) clearTimeout(t3);
    };
  }, [recoilTrigger, gunId]);

  if (isScoped && gunId === "sniper") {
    return null;
  }

  const slideKick = burstActive ? (gunId === "pistol" ? 18 : 12) : 0;
  const pumpKick = rackActive ? 22 : 0;

  const kickAnim =
    shotCount === 0
      ? "none"
      : gunId === "shotgun"
      ? "kickShotgun 0.42s cubic-bezier(0.22, 1, 0.36, 1) forwards"
      : gunId === "sniper"
      ? "kickSniper 0.5s cubic-bezier(0.22, 1, 0.36, 1) forwards"
      : gunId === "smg"
      ? "kickSmg 0.135s cubic-bezier(0.22, 1, 0.36, 1) forwards"
      : "kickPistol 0.22s cubic-bezier(0.22, 1, 0.36, 1) forwards";

  return (
    <div
      style={{
        position: "absolute",
        bottom: -10,
        right: isScoped ? "calc(50% - 135px)" : "clamp(102px, 13%, 152px)",
        width: "clamp(220px, 31%, 312px)",
        height: "clamp(144px, 39%, 198px)",
        pointerEvents: "none",
        zIndex: 18,
        willChange: "transform",
        transform: `translate3d(var(--gun-sway-x, 0px), calc(var(--gun-sway-y, 0px) + ${
          isReloading ? "62px" : "0px"
        }), 0)`,
        transition: "right 0.18s ease-out, transform 0.16s ease-out",
      }}
    >
      {/* Multi-phase GPU kickback + reload tilt */}
      <div
        key={`${gunId}_${shotCount}`}
        style={{
          width: "100%",
          height: "100%",
          position: "relative",
          willChange: "transform",
          transformOrigin: "84% 86%",
          transform: `perspective(540px) rotateY(${isScoped ? -8 : -25}deg) rotateZ(${
            isReloading ? -18 : isScoped ? 11 : 22
          }deg) scale(${isScoped ? 1.07 : 1})`,
          animation: isReloading ? "none" : kickAnim,
          filter: burstActive
            ? `drop-shadow(0 14px 28px rgba(0,0,0,0.9)) drop-shadow(0 0 34px ${gun.color})`
            : "drop-shadow(0 18px 34px rgba(0,0,0,0.88))",
        }}
      >
        {/* Idle breathing wrapper */}
        <div
          style={{
            width: "100%",
            height: "100%",
            position: "relative",
            animation:
              !burstActive && !isReloading
                ? "gunBreath 2.8s ease-in-out infinite"
                : "none",
          }}
        >
        {/* Multi-star muzzle flash + barrel heat illumination */}
        {burstActive && (
          <>
            <div
              style={{
                position: "absolute",
                top: gunId === "sniper" ? 18 : 10,
                left: -34,
                width: gunId === "shotgun" || gunId === "sniper" ? 112 : 82,
                height: gunId === "shotgun" || gunId === "sniper" ? 112 : 82,
                borderRadius: "50%",
                background: `radial-gradient(circle, #ffffff 0%, #FFE699 24%, #FF9F2E 46%, ${gun.color}88 64%, transparent 78%)`,
                boxShadow: "0 0 54px rgba(255, 198, 92, 0.95)",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: gunId === "sniper" ? 60 : 48,
                left: -62,
                width: 96,
                height: 18,
                borderRadius: 99,
                background: "linear-gradient(90deg, transparent, #fff7d6, #ffffff)",
                filter: "blur(1px)",
              }}
            />
          </>
        )}

        {/* Barrel smoke puff & spinning brass shell casing per shot */}
        {shotCount > 0 && (
          <React.Fragment key={shotCount}>
            <div
              style={{
                position: "absolute",
                top: 26,
                left: -10,
                width: 34,
                height: 34,
                borderRadius: "50%",
                background: "radial-gradient(circle, rgba(225,235,255,0.45), transparent 72%)",
                animation: "muzzleSmoke 0.55s ease-out forwards",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 32,
                right: 78,
                width: gunId === "sniper" ? 20 : 14,
                height: 6,
                borderRadius: 2,
                background: "linear-gradient(90deg, #F6D365, #B87B14)",
                boxShadow: "0 0 8px rgba(255, 200, 90, 0.8)",
                animation: "shellEject 0.44s cubic-bezier(0.2, 0.8, 0.4, 1) forwards",
              }}
            />
          </React.Fragment>
        )}

        {/* SHARED REALISTIC METALLIC SKINS & WEAPON MODELS */}
        <svg viewBox="0 0 280 175" width="100%" height="100%">
          <defs>
            <linearGradient id="gunSteel" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#6c7996" />
              <stop offset="28%" stopColor="#353f59" />
              <stop offset="72%" stopColor="#171d2e" />
              <stop offset="100%" stopColor="#0c101b" />
            </linearGradient>
            <linearGradient id="gunTitanium" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#a2b3d4" />
              <stop offset="45%" stopColor="#465373" />
              <stop offset="100%" stopColor="#182035" />
            </linearGradient>
            <linearGradient id="gunPolymer" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#262c3f" />
              <stop offset="50%" stopColor="#141926" />
              <stop offset="100%" stopColor="#090c14" />
            </linearGradient>
            <linearGradient id="gunGold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffe599" />
              <stop offset="45%" stopColor="#d49b27" />
              <stop offset="100%" stopColor="#6f4809" />
            </linearGradient>
            <pattern
              id="carbonWeave"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="#131826" />
              <rect width="3" height="3" fill="#232c42" />
              <rect x="3" y="3" width="3" height="3" fill="#1c2438" />
            </pattern>
            <linearGradient id="lensCoating" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={gun.color} stopOpacity="0.9" />
              <stop offset="55%" stopColor="#112244" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#060b16" stopOpacity="0.95" />
            </linearGradient>
          </defs>

          {/* PISTOL: USP-9 Cyber Carbon */}
          {gunId === "pistol" && (
            <g>
              {/* Threaded Barrel & Compensator Ports */}
              <rect x="18" y="54" width="34" height="14" rx="2" fill="url(#gunTitanium)" />
              <rect x="22" y="56" width="6" height="5" rx="1" fill="#090c14" />
              <rect x="31" y="56" width="6" height="5" rx="1" fill="#090c14" />

              {/* Polymer Lower Frame + Underbarrel Laser + Trigger Guard + Stippled Grip */}
              <path
                d="M44 68 L178 68 L184 82 L152 86 L170 144 Q172 154 158 156 L118 158 Q108 156 106 144 L96 86 L46 84 Z"
                fill="url(#gunPolymer)"
                stroke="#2f3a56"
                strokeWidth="1.5"
              />
              {/* Carbon Grip Panel */}
              <path
                d="M112 94 L152 92 L163 145 L122 148 Z"
                fill="url(#carbonWeave)"
                stroke="#364363"
                strokeWidth="1"
              />
              {/* Extended Mag Baseplate */}
              <path d="M120 154 L164 152 L168 164 L122 166 Z" fill={gun.color} opacity="0.9" />
              {/* Trigger Guard & Trigger */}
              <path
                d="M84 84 L88 106 L112 106"
                fill="none"
                stroke="#2b3550"
                strokeWidth="5"
                strokeLinejoin="round"
              />
              <path d="M98 85 Q95 96 102 101" fill="none" stroke="#9aa8c7" strokeWidth="3" />
              {/* Underbarrel Tactical Laser Module */}
              <rect x="46" y="83" width="38" height="13" rx="3" fill="#0f1422" stroke="#3c4b70" strokeWidth="1.2" />
              <circle cx="48" cy="89" r="3" fill={gun.color} />

              {/* Chamber visible when slide kicks back */}
              <rect x="82" y="47" width="34" height="18" rx="2" fill="#8b9ab8" />

              {/* Moving Steel Slide + Micro Red-Dot Sight */}
              <g style={{ transform: `translateX(${slideKick}px)` }}>
                <path
                  d="M38 45 L186 43 L194 52 L192 70 L38 70 Z"
                  fill="url(#gunSteel)"
                  stroke="#7e8eb3"
                  strokeWidth="1.4"
                />
                {/* Brushed Top Slide Highlight + Cyan Accent Stripe */}
                <rect x="44" y="46" width="138" height="5" rx="2" fill="#8ba0c9" opacity="0.35" />
                <rect x="46" y="59" width="76" height="3" rx="1.5" fill={gun.color} />
                {/* Slide Grip Serrations */}
                {[142, 149, 156, 163, 170, 177].map((x) => (
                  <line
                    key={x}
                    x1={x}
                    y1="48"
                    x2={x - 3}
                    y2="67"
                    stroke="#0d121f"
                    strokeWidth="2.4"
                  />
                ))}
                {/* Ejection Port Cutout */}
                <rect x="84" y="44" width="30" height="11" rx="2" fill="#1b2236" stroke="#536385" strokeWidth="1" />
                {/* Reflex Red-Dot Sight */}
                <rect x="132" y="33" width="30" height="11" rx="3" fill="#101626" stroke="#5a6b91" strokeWidth="1.4" />
                <ellipse cx="147" cy="37" rx="8" ry="5" fill="url(#lensCoating)" />
                <circle cx="147" cy="37" r="2" fill="#fff" />
                {/* Front Glow Sight */}
                <rect x="44" y="39" width="6" height="5" rx="1" fill={gun.color} />
              </g>
            </g>
          )}

          {/* SMG: KRISS Vector-X Alloy */}
          {gunId === "smg" && (
            <g>
              {/* Perforated Barrel Shroud & Flash Hider */}
              <rect x="10" y="55" width="36" height="13" rx="2" fill="url(#gunTitanium)" />
              <rect x="14" y="58" width="18" height="3" fill="#090c14" />
              {/* Angled Foregrip */}
              <path d="M58 84 L78 84 L70 128 L52 126 Z" fill="url(#carbonWeave)" stroke="#3e4b6e" strokeWidth="1.5" />
              {/* Translucent Extended Stick Magazine with Brass Rounds */}
              <path d="M98 84 L124 84 L112 156 L88 152 Z" fill="#141a2b" stroke="#45547a" strokeWidth="1.5" />
              {[96, 108, 120, 132, 142].map((y, idx) => (
                <rect key={y} x={97 - idx * 2} y={y} width="16" height="6" rx="2" fill="#d9a441" opacity="0.82" />
              ))}
              {/* Pistol Grip & Skeleton Stock */}
              <path d="M148 84 L178 84 L190 144 L160 148 Z" fill="url(#gunPolymer)" stroke="#384669" strokeWidth="1.5" />
              <path d="M196 46 L256 50 L252 94 L228 96 L232 66 L194 74 Z" fill="url(#gunPolymer)" stroke="#485985" strokeWidth="1.5" />

              {/* Main Carbon + Titanium Receiver */}
              <g style={{ transform: `translateX(${slideKick}px)` }}>
                <path
                  d="M40 44 L198 42 L208 58 L202 86 L42 86 Z"
                  fill="url(#gunSteel)"
                  stroke="#7484ab"
                  strokeWidth="1.5"
                />
                <rect x="52" y="50" width="134" height="22" rx="4" fill="url(#carbonWeave)" />
                {/* Heat Vents */}
                {[58, 70, 82, 94].map((x) => (
                  <rect key={x} x={x} y="56" width="7" height="10" rx="2" fill="#090c14" />
                ))}
                <rect x="108" y="59" width="72" height="4" rx="2" fill={gun.color} />
                {/* Top Picatinny Rail */}
                <rect x="54" y="38" width="130" height="5" fill="#2c354f" />
                {/* Holographic Optic */}
                <path d="M110 20 L156 20 L162 39 L106 39 Z" fill="#121829" stroke="#6678a3" strokeWidth="1.8" />
                <rect x="118" y="24" width="28" height="12" rx="2" fill="url(#lensCoating)" />
                <circle cx="132" cy="30" r="2.2" fill="#fff" />
              </g>
            </g>
          )}

          {/* SHOTGUN: M870 Obsidian Gold */}
          {gunId === "shotgun" && (
            <g>
              {/* Heavy Steel Barrel & Magazine Tube */}
              <rect x="10" y="42" width="176" height="12" rx="2" fill="url(#gunSteel)" stroke="#6c7d9f" strokeWidth="1.2" />
              <rect x="20" y="55" width="150" height="10" rx="2" fill="url(#gunTitanium)" />
              {/* Perforated Barrel Heatshield */}
              {[32, 44, 56, 68, 80, 92].map((x) => (
                <circle key={x} cx={x} cy="48" r="2.2" fill="#0b0f1c" />
              ))}
              {/* Gold/Obsidian Receiver + Tactical Stock */}
              <path
                d="M140 42 L212 44 L268 72 L256 122 L208 98 L174 136 L146 130 L164 82 L138 78 Z"
                fill="url(#gunPolymer)"
                stroke="#49577a"
                strokeWidth="1.5"
              />
              <rect x="144" y="47" width="66" height="28" rx="4" fill="url(#gunSteel)" stroke="url(#gunGold)" strokeWidth="1.8" />
              {/* Ejection Port with Red 12-Gauge Shell */}
              <rect x="156" y="52" width="28" height="10" rx="2" fill="#101522" />
              <rect x="160" y="54" width="18" height="6" rx="1.5" fill="#e63956" />
              <rect x="176" y="54" width="5" height="6" fill="#f5cb5c" />
              {/* Gold Inlay Accent */}
              <rect x="150" y="68" width="54" height="3.5" rx="1.5" fill="url(#gunGold)" />
              {/* Ghost-Ring Rear Sight + Fiber Front Sight */}
              <rect x="190" y="34" width="10" height="9" rx="2" fill="#151d33" stroke={gun.color} strokeWidth="1.5" />
              <circle cx="16" cy="40" r="3.5" fill={gun.color} />

              {/* Animated Sliding Ribbed Pump Forend */}
              <g
                style={{
                  transform: `translateX(${pumpKick}px)`,
                  transition: "transform 0.09s ease-out",
                }}
              >
                <rect x="52" y="53" width="76" height="22" rx="5" fill="url(#carbonWeave)" stroke="#d49b27" strokeWidth="1.6" />
                {[60, 68, 76, 84, 92, 100, 108, 116].map((x) => (
                  <line key={x} x1={x} y1="56" x2={x} y2="72" stroke="#080b14" strokeWidth="3" />
                ))}
              </g>
            </g>
          )}

          {/* SNIPER: AWM-50 Cobalt Carbon */}
          {gunId === "sniper" && (
            <g>
              {/* Multi-Baffle .50 Cal Muzzle Brake + Long Fluted Barrel */}
              <rect x="4" y="50" width="24" height="15" rx="2" fill="url(#gunTitanium)" stroke="#8898bd" strokeWidth="1.2" />
              <rect x="8" y="53" width="5" height="9" fill="#090c14" />
              <rect x="16" y="53" width="5" height="9" fill="#090c14" />
              <rect x="28" y="54" width="128" height="8" rx="1" fill="url(#gunSteel)" />
              <line x1="36" y1="58" x2="146" y2="58" stroke="#9eb2da" strokeWidth="1.4" opacity="0.55" />

              {/* Folded Tactical Bipod */}
              <line x1="78" y1="68" x2="42" y2="78" stroke="#536285" strokeWidth="4" strokeLinecap="round" />
              <circle cx="40" cy="79" r="4" fill="#182035" stroke="#7d8fb5" strokeWidth="1.5" />

              {/* Carbon-Fiber Chassis & Cheek-Riser Stock */}
              <path
                d="M106 62 L214 58 L272 68 L266 112 L218 96 L192 142 L166 140 L176 92 L106 80 Z"
                fill="url(#carbonWeave)"
                stroke="#4d5d85"
                strokeWidth="1.6"
              />
              <rect x="220" y="51" width="40" height="11" rx="4" fill="#182035" stroke={gun.color} strokeWidth="1.4" />
              {/* Box Magazine */}
              <path d="M132 82 L164 82 L158 118 L128 115 Z" fill="#121828" stroke={gun.color} strokeWidth="1.5" />
              <rect x="122" y="64" width="84" height="4" rx="2" fill={gun.color} />

              {/* Moving Bolt Action Handle */}
              <g
                style={{
                  transform: `translate(${pumpKick}px, ${rackActive ? -6 : 0}px)`,
                  transition: "transform 0.09s ease-out",
                }}
              >
                <rect x="150" y="50" width="46" height="12" rx="2" fill="url(#gunTitanium)" />
                <line x1="186" y1="56" x2="196" y2="74" stroke="#b3c3e3" strokeWidth="4" strokeLinecap="round" />
                <circle cx="197" cy="76" r="5" fill="#d9e3f7" />
              </g>

              {/* Heavy Tactical Riflescope with Multi-Coated Sapphire Lens */}
              <rect x="108" y="25" width="94" height="16" rx="3" fill="url(#gunSteel)" stroke="#6d7ea3" strokeWidth="1.5" />
              <path d="M88 20 L114 25 L114 41 L88 46 Z" fill="#111829" stroke="#7d8fb5" strokeWidth="1.5" />
              <ellipse cx="92" cy="33" rx="4" ry="10" fill="url(#lensCoating)" />
              <rect x="148" y="18" width="14" height="8" rx="2" fill="#232c45" stroke={gun.color} strokeWidth="1.2" />
              {/* Scope Mount Rings */}
              <rect x="122" y="40" width="10" height="12" fill="#2a3552" />
              <rect x="176" y="40" width="10" height="12" fill="#2a3552" />
            </g>
          )}
        </svg>
        </div>
      </div>
    </div>
  );
}
