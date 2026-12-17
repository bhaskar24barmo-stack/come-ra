"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Crosshair,
  Eye,
  EyeOff,
  LogOut,
  RotateCcw,
  RotateCw,
  Skull,
  Trophy,
  Users,
  Wifi,
  ZoomIn,
} from "lucide-react";
import { GUNS, GUN_LIST } from "@/lib/game/constants";
import type { DetectedPersonBox } from "@/lib/ar/personDetector";
import type {
  ConnectionStatus,
  GunId,
  MatchState,
  RoomData,
  RoomPlayerState,
} from "@/lib/game/types";
import { GunIcon, ReactiveGun } from "./ReactiveGun";

export interface SurroundingEnemySector {
  id: string;
  username: string;
  color: string;
  angleDeg: number; // -180..180 relative to where phone camera is pointing (0 = straight ahead)
  hp: number;
}

export function ArenaHUD({
  room,
  match,
  localPlayerId,
  isPortrait,
  cameraActive,
  connectionStatus,
  latencyMs,
  surroundingSectors,
  visiblePeople,
  sightLocked,
  detectorStatus,
  selectedFriendId,
  selectedGun,
  ammo,
  isReloading,
  isScoped,
  recoilTrigger,
  recoilCount,
  hitMarkerAt,
  lastHitText,
  shotAlertText,
  damageFlashAt,
  lastDamageTaken,
  lastAttackerName,
  onSelectGun,
  onSelectFriendTarget,
  onToggleScope,
  onReload,
  onTriggerDown,
  onTriggerUp,
  onForceHorizontal,
  onRematch,
  onExit,
}: {
  room: RoomData;
  match: MatchState | null;
  localPlayerId: string;
  isPortrait: boolean;
  cameraActive: boolean;
  connectionStatus: ConnectionStatus;
  latencyMs: number | null;
  surroundingSectors: SurroundingEnemySector[];
  visiblePeople: DetectedPersonBox[];
  sightLocked: boolean;
  detectorStatus: "idle" | "loading" | "ready" | "unavailable";
  selectedFriendId: string | null;
  selectedGun: GunId;
  ammo: number;
  isReloading: boolean;
  isScoped: boolean;
  recoilTrigger: number;
  recoilCount: number;
  hitMarkerAt: number;
  lastHitText: string | null;
  shotAlertText: string | null;
  damageFlashAt: number;
  lastDamageTaken: number;
  lastAttackerName: string | null;
  onSelectGun: (gun: GunId) => void;
  onSelectFriendTarget: (playerId: string) => void;
  onToggleScope: () => void;
  onReload: () => void;
  onTriggerDown: () => void;
  onTriggerUp: () => void;
  onForceHorizontal: () => void;
  onRematch: () => void;
  onExit: () => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showHitMarker, setShowHitMarker] = useState(false);
  const [showDamageFlash, setShowDamageFlash] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!hitMarkerAt) return;
    setShowHitMarker(true);
    const t = setTimeout(() => setShowHitMarker(false), 340);
    return () => clearTimeout(t);
  }, [hitMarkerAt]);

  useEffect(() => {
    if (!damageFlashAt) return;
    setShowDamageFlash(true);
    const t = setTimeout(() => setShowDamageFlash(false), 600);
    return () => clearTimeout(t);
  }, [damageFlashAt]);

  const players = useMemo(
    () => (match ? Object.values(match.players) : []),
    [match]
  );
  const localState = match?.players[localPlayerId];
  const isHost = room.hostId === localPlayerId;
  const gun = GUNS[selectedGun];

  // Friends in this room ARE your enemies!
  const enemies = players.filter((p) => p.playerId !== localPlayerId);
  const aliveEnemies = enemies.filter((p) => p.status === "active");

  const activeTarget: RoomPlayerState | null =
    enemies.find(
      (p) => p.playerId === selectedFriendId && p.status === "active"
    ) ??
    aliveEnemies[0] ??
    null;

  const remainingSec = match
    ? Math.max(0, Math.ceil((match.endsAt - nowMs) / 1000))
    : 0;
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");

  const winner = match?.winnerId ? match.players[match.winnerId] : null;
  const didLocalWin = match?.winnerId === localPlayerId;
  const isDead = localState?.status === "dead";
  const lowHp = !isDead && (localState?.hp ?? 100) <= 35;

  const canShoot =
    match?.status === "active" &&
    localState?.status === "active" &&
    !isReloading;

  const strictSightMode =
    cameraActive && room.mode !== "practice" && detectorStatus === "ready";
  const reticleHot =
    Boolean(activeTarget) && (!strictSightMode || sightLocked);

  const screenKickAnim = showDamageFlash
    ? "screenKickHeavy 0.32s ease-out"
    : recoilCount === 0
    ? "none"
    : selectedGun === "shotgun" || selectedGun === "sniper"
    ? "screenKickHeavy 0.24s cubic-bezier(0.22, 1, 0.36, 1)"
    : "screenKickLight 0.14s cubic-bezier(0.22, 1, 0.36, 1)";

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 20,
        pointerEvents: "none",
        boxShadow: showDamageFlash
          ? "inset 0 0 160px rgba(255, 25, 70, 0.96)"
          : lowHp
          ? "inset 0 0 95px rgba(255, 25, 70, 0.58)"
          : "none",
        transition: "box-shadow 0.14s ease",
      }}
    >
      {/* CAMERA SIGHT TARGET LOCK BRACKETS ON VISIBLE PEOPLE */}
      {cameraActive &&
        visiblePeople.map((p, idx) => (
          <div
            key={`${idx}_${Math.round(p.x * 100)}`}
            style={{
              position: "absolute",
              left: `${p.x * 100}%`,
              top: `${p.y * 100}%`,
              width: `${p.w * 100}%`,
              height: `${p.h * 100}%`,
              border: `2px dashed ${p.inCrosshair ? "#39FF9C" : "rgba(0, 240, 255, 0.7)"}`,
              borderRadius: 12,
              boxShadow: p.inCrosshair
                ? "0 0 24px rgba(57, 255, 156, 0.45), inset 0 0 18px rgba(57, 255, 156, 0.16)"
                : "none",
              pointerEvents: "none",
              zIndex: 14,
              transition: "all 0.08s linear",
            }}
          >
            {p.inCrosshair && activeTarget && (
              <span
                style={{
                  position: "absolute",
                  top: -22,
                  left: "50%",
                  transform: "translateX(-50%)",
                  background: "rgba(5, 16, 12, 0.9)",
                  border: "1px solid #39FF9C",
                  color: "#39FF9C",
                  fontSize: 10,
                  fontWeight: 900,
                  padding: "2px 8px",
                  borderRadius: 999,
                  whiteSpace: "nowrap",
                }}
              >
                {activeTarget.username.toUpperCase()} · IN SIGHT
              </span>
            )}
          </div>
        ))}

      {/* GPU SCREEN KICK WRAPPER */}
      <div
        key={`kick_${recoilCount}_${damageFlashAt}`}
        style={{
          position: "absolute",
          inset: 0,
          willChange: "transform",
          animation: screenKickAnim,
        }}
      >
      {/* FULL-SCREEN DAMAGE SCREEN WHEN SHOT BY A FRIEND */}
      {showDamageFlash && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(circle at center, transparent 38%, rgba(255, 20, 65, 0.54) 100%)",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-start",
            paddingTop: 58,
            pointerEvents: "none",
            zIndex: 28,
          }}
        >
          <div
            style={{
              background: "rgba(42, 4, 14, 0.94)",
              border: "2px solid #FF3B6B",
              borderRadius: 999,
              padding: "7px 20px",
              color: "#fff",
              fontWeight: 900,
              fontSize: 15,
              letterSpacing: 1,
              boxShadow: "0 0 32px rgba(255, 59, 107, 0.9)",
            }}
          >
            OUCH! -{lastDamageTaken} HP
            {lastAttackerName ? ` · SHOT BY ${lastAttackerName.toUpperCase()}` : ""}
          </div>
        </div>
      )}

      {/* SNIPER / ADS SCOPE LENS */}
      {isScoped && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              selectedGun === "sniper"
                ? "radial-gradient(circle at 50% 48%, transparent 25%, rgba(3,5,14,0.92) 48%)"
                : "radial-gradient(circle at 50% 48%, transparent 45%, rgba(3,5,14,0.55) 85%)",
            pointerEvents: "none",
          }}
        />
      )}

      {/* TOP BAR */}
      <div
        style={{
          position: "absolute",
          top: "calc(10px + env(safe-area-inset-top, 0px))",
          left: "calc(12px + env(safe-area-inset-left, 0px))",
          right: "calc(12px + env(safe-area-inset-right, 0px))",
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        {/* Top-Left: Exit, Match Info, Connected Enemies HP Strip */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: "66%" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, pointerEvents: "auto" }}>
            <button
              type="button"
              onClick={onExit}
              className="btn btn-sm"
              style={{
                background: "rgba(5, 8, 18, 0.82)",
                backdropFilter: "blur(12px)",
                padding: "6px 10px",
              }}
            >
              <LogOut size={13} /> Exit
            </button>

            <span
              className="badge-pill"
              style={{
                background: "rgba(5, 8, 18, 0.82)",
                color: "#fff",
                backdropFilter: "blur(10px)",
              }}
            >
              ⏱ {mm}:{ss} · {aliveEnemies.length} ENEMIES · {localState?.kills ?? 0} ELIMS
            </span>

            {match?.mode === "private_multiplayer" && (
              <span
                className={`badge-pill ${
                  connectionStatus === "online" ? "badge-mint" : "badge-danger"
                }`}
                style={{ background: "rgba(5, 8, 18, 0.82)" }}
              >
                <Wifi size={11} />
                {latencyMs !== null ? `${latencyMs}ms` : connectionStatus.toUpperCase()}
              </span>
            )}
          </div>

          {aliveEnemies.length > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                flexWrap: "wrap",
                pointerEvents: "auto",
              }}
            >
              <span
                style={{
                  background: "rgba(38, 10, 20, 0.86)",
                  border: "1px solid rgba(255, 77, 141, 0.65)",
                  borderRadius: 999,
                  padding: "4px 10px",
                  fontSize: 11,
                  fontWeight: 800,
                  color: "#FF8DB6",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <Users size={12} /> ENEMIES:
              </span>

              {enemies.map((e) => {
                const isTarget = activeTarget?.playerId === e.playerId;
                const dead = e.status === "dead";
                return (
                  <button
                    key={e.playerId}
                    type="button"
                    disabled={dead}
                    onClick={() => onSelectFriendTarget(e.playerId)}
                    style={{
                      background: isTarget
                        ? "rgba(255, 77, 141, 0.28)"
                        : "rgba(5, 8, 18, 0.84)",
                      border: `1.5px solid ${
                        dead
                          ? "rgba(255,255,255,0.1)"
                          : isTarget
                          ? "#FF4D8D"
                          : "rgba(255,255,255,0.18)"
                      }`,
                      borderRadius: 10,
                      padding: "4px 9px",
                      minWidth: 104,
                      color: "#fff",
                      cursor: dead ? "default" : "pointer",
                      opacity: dead ? 0.42 : 1,
                      textAlign: "left",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 10,
                        fontWeight: 800,
                        gap: 6,
                      }}
                    >
                      <span>{e.username}</span>
                      <span style={{ color: dead ? "#FF4D8D" : "#39FF9C" }}>
                        {dead ? "DEAD" : `${e.hp} HP`}
                      </span>
                    </div>
                    <div
                      style={{
                        height: 4,
                        borderRadius: 9,
                        background: "rgba(255,255,255,0.16)",
                        marginTop: 3,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${e.hp}%`,
                          height: "100%",
                          background: e.hp > 40 ? "#39FF9C" : "#FF4D8D",
                          transition: "width 0.18s ease",
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {isPortrait && (
            <button
              type="button"
              onClick={onForceHorizontal}
              className="btn btn-sm"
              style={{
                alignSelf: "flex-start",
                background: "rgba(255, 184, 77, 0.24)",
                borderColor: "#FFB84D",
                color: "#FFD584",
                pointerEvents: "auto",
                padding: "5px 10px",
                fontSize: 11,
              }}
            >
              <RotateCw size={12} /> Fullscreen
            </button>
          )}
        </div>

        {/* Top-Right: TOTAL ROUND SURROUNDINGS NAVIGATION BAR (Direction Arcs, No Exact Location) */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 6,
          }}
        >
          <div
            style={{
              width: 96,
              height: 96,
              borderRadius: "50%",
              background: "rgba(5, 8, 18, 0.84)",
              backdropFilter: "blur(12px)",
              border: "1.5px solid rgba(255, 255, 255, 0.18)",
              position: "relative",
              display: "grid",
              placeItems: "center",
              boxShadow: "0 0 26px rgba(0, 0, 0, 0.65)",
            }}
          >
            <svg
              viewBox="0 0 100 100"
              width="92"
              height="92"
              style={{ position: "absolute", inset: 0, margin: "auto" }}
            >
              {/* Camera forward cone */}
              <path
                d="M50,50 L28,12 A44,44 0 0,1 72,12 Z"
                fill="rgba(0, 240, 255, 0.14)"
              />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="6"
              />
              <circle
                cx="50"
                cy="50"
                r="26"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1.5"
                strokeDasharray="3 4"
              />

              {/* Directional threat arcs around the 360° ring showing where enemies are surrounded */}
              {surroundingSectors.map((sec) => {
                const rad = ((sec.angleDeg - 90) * Math.PI) / 180;
                const arcSpan = 0.42; // ~48 deg sector arc (direction only, not exact coordinates)
                const r = 42;
                const x1 = 50 + r * Math.cos(rad - arcSpan);
                const y1 = 50 + r * Math.sin(rad - arcSpan);
                const x2 = 50 + r * Math.cos(rad + arcSpan);
                const y2 = 50 + r * Math.sin(rad + arcSpan);
                return (
                  <path
                    key={sec.id}
                    d={`M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(
                      1
                    )} ${y2.toFixed(1)}`}
                    fill="none"
                    stroke={sec.color || "#FF4D8D"}
                    strokeWidth="7"
                    strokeLinecap="round"
                  />
                );
              })}
            </svg>

            <div style={{ textAlign: "center", lineHeight: 1.05, zIndex: 2 }}>
              <div style={{ fontSize: 16, fontWeight: 900, color: "#fff" }}>
                {aliveEnemies.length}
              </div>
              <div style={{ fontSize: 8, fontWeight: 800, color: "#FF8DB6" }}>
                SURROUND
              </div>
            </div>
          </div>

          {match?.events[0] && (
            <div
              style={{
                background: "rgba(5, 8, 18, 0.84)",
                border: `1px solid ${gun.color}55`,
                borderRadius: 999,
                padding: "4px 10px",
                fontSize: 11,
                fontWeight: 700,
                maxWidth: 250,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {match.events[0].message}
            </div>
          )}
        </div>
      </div>

      {/* LEFT SIDEBAR: 4-GUN ARSENAL */}
      <div
        style={{
          position: "absolute",
          left: "calc(12px + env(safe-area-inset-left, 0px))",
          top: "49%",
          transform: "translateY(-50%)",
          display: "flex",
          flexDirection: "column",
          gap: 5,
          pointerEvents: "auto",
          zIndex: 25,
        }}
      >
        {GUN_LIST.map((g) => {
          const active = selectedGun === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => onSelectGun(g.id)}
              className="btn btn-sm"
              style={{
                width: 108,
                padding: "5px 8px",
                justifyContent: "flex-start",
                gap: 7,
                borderRadius: 13,
                background: active
                  ? `linear-gradient(90deg, ${g.color}38, rgba(8,12,24,0.92))`
                  : "rgba(5, 8, 18, 0.8)",
                backdropFilter: "blur(12px)",
                border: `1.5px solid ${active ? g.color : "rgba(255,255,255,0.14)"}`,
                boxShadow: active ? `0 0 18px ${g.color}44` : "none",
              }}
            >
              <GunIcon gunId={g.id} color={g.color} width={30} height={20} />
              <div style={{ textAlign: "left", lineHeight: 1.15 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#fff" }}>
                  {g.name.split(" ")[1] || g.name}
                </div>
                <div style={{ fontSize: 9, color: g.color, fontWeight: 700 }}>
                  {g.damage} DMG {g.id === "smg" ? "· AUTO" : ""}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* CENTER CROSSHAIR + SIGHT LOCK STATUS + FUNNY HIT CALLOUT */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 7,
        }}
      >
        <div
          key={`reticle_${recoilCount}`}
          style={{
            width: isScoped
              ? 30
              : selectedGun === "shotgun"
              ? 76
              : selectedGun === "sniper"
              ? 36
              : 48,
            height: isScoped
              ? 30
              : selectedGun === "shotgun"
              ? 76
              : selectedGun === "sniper"
              ? 36
              : 48,
            borderRadius: "50%",
            border: `2.5px solid ${
              sightLocked && activeTarget
                ? "#39FF9C"
                : reticleHot
                ? "#FF4D8D"
                : gun.color
            }`,
            boxShadow: `0 0 24px ${
              sightLocked && activeTarget ? "#39FF9C" : gun.color
            }88`,
            display: "grid",
            placeItems: "center",
            animation:
              recoilCount > 0 ? "crosshairBloom 0.19s ease-out" : "none",
          }}
        >
          <div
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background:
                sightLocked && activeTarget
                  ? "#39FF9C"
                  : reticleHot
                  ? "#FF4D8D"
                  : "#fff",
            }}
          />
          {showHitMarker && (
            <div
              style={{
                position: "absolute",
                width: 34,
                height: 34,
                border: "2.5px solid #fff",
                transform: "rotate(45deg) scale(1.25)",
                borderRadius: 4,
                boxShadow: "0 0 22px #FF4D8D",
              }}
            />
          )}
        </div>

        {cameraActive && room.mode !== "practice" && activeTarget && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "3px 9px",
              borderRadius: 999,
              fontSize: 10,
              fontWeight: 900,
              letterSpacing: 0.4,
              background: sightLocked
                ? "rgba(8, 28, 18, 0.86)"
                : "rgba(18, 10, 20, 0.78)",
              border: `1px solid ${
                sightLocked ? "#39FF9C" : "rgba(255, 255, 255, 0.22)"
              }`,
              color: sightLocked ? "#39FF9C" : "#b9c4de",
            }}
          >
            {sightLocked ? <Eye size={11} /> : <EyeOff size={11} />}
            {detectorStatus === "loading"
              ? "LOADING CAMERA SIGHT..."
              : sightLocked
              ? `LOCKED: ${activeTarget.username.toUpperCase()}`
              : "AIM AT FRIEND TO HIT"}
          </div>
        )}

        {shotAlertText && (
          <div
            style={{
              fontSize: 12,
              fontWeight: 900,
              color: "#FFB84D",
              background: "rgba(26, 14, 4, 0.88)",
              border: "1px solid #FFB84D",
              padding: "3px 10px",
              borderRadius: 999,
              whiteSpace: "nowrap",
            }}
          >
            {shotAlertText}
          </div>
        )}

        {showHitMarker && lastHitText && (
          <div
            style={{
              fontSize: 16,
              fontWeight: 900,
              color: "#FF4D8D",
              textShadow: "0 2px 12px #000",
              letterSpacing: 1,
            }}
          >
            {lastHitText}
          </div>
        )}
      </div>

      {/* REACTIVE FIRST-PERSON GUN */}
      {!isDead && match?.status === "active" && (
        <ReactiveGun
          gunId={selectedGun}
          recoilTrigger={recoilTrigger}
          isReloading={isReloading}
          isScoped={isScoped}
        />
      )}

      {/* ELIMINATED OVERLAY */}
      {isDead && match?.status === "active" && (
        <div
          className="glass-card"
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            width: "min(88%, 390px)",
            zIndex: 35,
            pointerEvents: "auto",
            background: "rgba(28, 5, 14, 0.96)",
            borderColor: "#FF4D8D",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            padding: 20,
          }}
        >
          <Skull size={42} color="#FF4D8D" style={{ margin: "0 auto" }} />
          <h2 className="font-display" style={{ fontSize: 28, color: "#FF4D8D" }}>
            YOU WERE ELIMINATED!
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            {lastAttackerName
              ? `${lastAttackerName} dropped your HP to 0!`
              : "Your HP dropped to 0!"}
          </p>
          {isHost && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onRematch}>
              <RotateCcw size={14} /> Play Again
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={onExit}>
            Back to Room
          </button>
        </div>
      )}

      {/* MATCH WINNER OVERLAY */}
      {match?.status === "finished" && (
        <div
          className="glass-card"
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            width: "min(88%, 380px)",
            zIndex: 35,
            pointerEvents: "auto",
            background: "rgba(6, 10, 24, 0.95)",
            borderColor: didLocalWin ? "#39FF9C" : "#FF4D8D",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            padding: 20,
          }}
        >
          <Trophy
            size={40}
            color={didLocalWin ? "#39FF9C" : "#FFB84D"}
            style={{ margin: "0 auto" }}
          />
          <h2 className="font-display" style={{ fontSize: 28 }}>
            {didLocalWin
              ? "YOU WIN!"
              : winner
              ? `${winner.username} WINS!`
              : "ROUND OVER"}
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            {didLocalWin
              ? "Every enemy eliminated!"
              : "Your friend survived this shootout!"}
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
            {isHost && (
              <button type="button" className="btn btn-primary" onClick={onRematch}>
                <RotateCcw size={16} /> Play Again
              </button>
            )}
            <button type="button" className="btn" onClick={onExit}>
              Exit
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM BAR: HP & AMMO (Left) + ZOOM & SHOOT (Right) — NO MOVEMENT BUTTONS */}
      <div
        style={{
          position: "absolute",
          bottom: "calc(10px + env(safe-area-inset-bottom, 0px))",
          left: "calc(12px + env(safe-area-inset-left, 0px))",
          right: "calc(12px + env(safe-area-inset-right, 0px))",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div
          className="glass-card"
          style={{
            width: "min(36%, 228px)",
            padding: "8px 11px",
            background: "rgba(5, 8, 18, 0.85)",
            backdropFilter: "blur(14px)",
            pointerEvents: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            <Activity size={14} color={lowHp ? "#FF4D8D" : "#39FF9C"} />
            <strong style={{ width: 24 }}>HP</strong>
            <div
              style={{
                flex: 1,
                height: 10,
                borderRadius: 9,
                background: "rgba(255,255,255,0.14)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${localState?.hp ?? 100}%`,
                  height: "100%",
                  background:
                    (localState?.hp ?? 100) > 35 ? "#39FF9C" : "#FF4D8D",
                  transition: "width 0.2s ease",
                }}
              />
            </div>
            <strong style={{ width: 30, textAlign: "right" }}>
              {localState?.hp ?? 100}
            </strong>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={onReload}
            disabled={isReloading || ammo === gun.magSize}
            style={{ width: "100%", padding: "5px 8px", fontSize: 11 }}
          >
            {isReloading
              ? "RELOADING..."
              : `AMMO ${ammo}/${gun.magSize} · RELOAD`}
          </button>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 8,
            pointerEvents: "auto",
          }}
        >
          <button
            type="button"
            onClick={onToggleScope}
            className={`btn btn-sm ${isScoped ? "btn-primary" : ""}`}
            style={{
              height: 40,
              padding: "0 13px",
              borderRadius: 14,
              background: isScoped ? gun.color : "rgba(5, 8, 18, 0.84)",
              color: isScoped ? "#04060f" : "#fff",
            }}
          >
            <ZoomIn size={14} /> {isScoped ? "ZOOM ON" : "ZOOM"}
          </button>

          <button
            type="button"
            disabled={!canShoot}
            onPointerDown={onTriggerDown}
            onPointerUp={onTriggerUp}
            onPointerLeave={onTriggerUp}
            onPointerCancel={onTriggerUp}
            className="btn btn-primary"
            style={{
              width: 88,
              height: 88,
              borderRadius: "50%",
              flexDirection: "column",
              padding: 0,
              gap: 2,
              background: `linear-gradient(135deg, ${gun.color}, #6D5BFF)`,
              boxShadow: canShoot ? `0 0 38px ${gun.color}B3` : "none",
              touchAction: "none",
            }}
          >
            <Crosshair size={26} />
            <span style={{ fontSize: 12, fontWeight: 900 }}>
              {selectedGun === "smg" ? "HOLD" : "SHOOT"}
            </span>
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
