"use client";

import React, { useMemo } from "react";
import {
  Activity,
  Crosshair,
  Eye,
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
import type {
  ConnectionStatus,
  GunId,
  MatchState,
  RoomData,
  RoomPlayerState,
  SpatialPose,
} from "@/lib/game/types";
import { GunIcon, ReactiveGun } from "./ReactiveGun";

export interface EnemyDirectionHint {
  id: string;
  username: string;
  color: string;
  distance: number;
  side: "left" | "right" | "behind-left" | "behind-right";
  verticalPct: number;
}

export function ArenaHUD({
  room,
  match,
  localPlayerId,
  localPose,
  gyroActive,
  isPortrait,
  connectionStatus,
  latencyMs,
  lockedTarget,
  offscreenEnemies,
  nearestEnemy,
  selectedGun,
  ammo,
  isReloading,
  isScoped,
  recoilTrigger,
  hitMarkerAt,
  damageFlashAt,
  swayX,
  swayY,
  spectatingTargetId,
  onSelectGun,
  onToggleScope,
  onReload,
  onTriggerDown,
  onTriggerUp,
  onRecenterGyro,
  onSelectSpectateTarget,
  onRematch,
  onExit,
  onStepMove,
}: {
  room: RoomData;
  match: MatchState | null;
  localPlayerId: string;
  localPose: SpatialPose;
  gyroActive: boolean;
  isPortrait: boolean;
  connectionStatus: ConnectionStatus;
  latencyMs: number | null;
  lockedTarget: { player: RoomPlayerState; distance: number } | null;
  offscreenEnemies: EnemyDirectionHint[];
  nearestEnemy: { username: string; distance: number } | null;
  selectedGun: GunId;
  ammo: number;
  isReloading: boolean;
  isScoped: boolean;
  recoilTrigger: number;
  hitMarkerAt: number;
  damageFlashAt: number;
  swayX: number;
  swayY: number;
  spectatingTargetId: string | null;
  onSelectGun: (gun: GunId) => void;
  onToggleScope: () => void;
  onReload: () => void;
  onTriggerDown: () => void;
  onTriggerUp: () => void;
  onRecenterGyro: () => void;
  onSelectSpectateTarget: (playerId: string) => void;
  onRematch: () => void;
  onExit: () => void;
  onStepMove: (forward: number, strafe: number) => void;
}) {
  const players = useMemo(
    () => (match ? Object.values(match.players) : []),
    [match]
  );
  const localState = match?.players[localPlayerId];
  const isHost = room.hostId === localPlayerId;
  const gun = GUNS[selectedGun];

  const connectedFriends = players.filter(
    (p) =>
      p.playerId !== localPlayerId &&
      !p.isBot &&
      p.connectionStatus === "online"
  );

  const aliveTargets = players.filter(
    (p) => p.playerId !== localPlayerId && p.status === "active"
  );

  const remainingSec = match
    ? Math.max(0, Math.ceil((match.endsAt - Date.now()) / 1000))
    : 0;
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");

  const winner = match?.winnerId ? match.players[match.winnerId] : null;
  const didLocalWin = match?.winnerId === localPlayerId;
  const isDead = localState?.status === "dead";
  const isSpectating =
    localState?.status === "spectating" || match?.mode === "spectator";

  const canShoot =
    match?.status === "active" &&
    localState?.status === "active" &&
    !isReloading;

  const kicking = recoilTrigger > 0 && Date.now() - recoilTrigger < 95;
  const showHitMarker = hitMarkerAt > 0 && Date.now() - hitMarkerAt < 220;
  const showDamageFlash = damageFlashAt > 0 && Date.now() - damageFlashAt < 320;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 20,
        pointerEvents: "none",
        transform: kicking
          ? `translate(${(Math.random() - 0.5) * 4}px, ${
              selectedGun === "shotgun" || selectedGun === "sniper" ? 5 : 2
            }px)`
          : "none",
        boxShadow: showDamageFlash
          ? "inset 0 0 115px rgba(255, 50, 90, 0.88)"
          : "none",
        transition: "box-shadow 0.16s ease",
      }}
    >
      {/* SNIPER / ADS SCOPE VIGNETTE */}
      {isScoped && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              selectedGun === "sniper"
                ? "radial-gradient(circle at 50% 48%, transparent 26%, rgba(3,5,14,0.92) 48%)"
                : "radial-gradient(circle at 50% 48%, transparent 45%, rgba(3,5,14,0.55) 85%)",
            pointerEvents: "none",
          }}
        />
      )}

      {/* TOP BAR (Horizontal Layout) */}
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
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: "68%" }}>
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
              ⏱ {mm}:{ss} · {aliveTargets.length} ENEMIES · {localState?.kills ?? 0} KILLS
            </span>

            {nearestEnemy && !lockedTarget && (
              <span
                className="badge-pill badge-amber"
                style={{ background: "rgba(5, 8, 18, 0.84)" }}
              >
                RADAR: {nearestEnemy.username} {nearestEnemy.distance.toFixed(1)}m
              </span>
            )}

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

          {connectedFriends.length > 0 && (
            <div
              style={{
                alignSelf: "flex-start",
                background: "rgba(10, 32, 24, 0.88)",
                border: "1px solid rgba(57, 255, 156, 0.65)",
                borderRadius: 999,
                padding: "4px 12px",
                fontSize: 11,
                fontWeight: 800,
                color: "#39FF9C",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Users size={13} />
              FRIEND NEARBY &amp; CONNECTED · Playing with{" "}
              {connectedFriends.map((f) => f.username).join(", ")}
            </div>
          )}

          {isPortrait && (
            <div
              className="badge-pill badge-amber"
              style={{
                alignSelf: "flex-start",
                background: "rgba(30, 18, 4, 0.92)",
              }}
            >
              <RotateCw size={12} /> Rotate phone horizontally to play best
            </div>
          )}
        </div>

        {/* Top-Right: 360° Enemy Finder Radar + Kill Feed */}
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
              width: 92,
              height: 92,
              borderRadius: "50%",
              background: "rgba(5, 8, 18, 0.82)",
              backdropFilter: "blur(12px)",
              border: `1.5px solid ${gun.color}99`,
              position: "relative",
              overflow: "hidden",
              boxShadow: `0 0 24px ${gun.color}33`,
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: 18,
                borderRadius: "50%",
                border: "1px dashed rgba(255,255,255,0.14)",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 64,
                height: 64,
                background: `conic-gradient(from -32deg at 50% 50%, ${gun.color}4D 0deg 64deg, transparent 64deg)`,
                transform: "translate(-50%, -50%)",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: "#39FF9C",
                transform: "translate(-50%, -50%)",
              }}
            />
            {aliveTargets.map((p) => {
              const dx = p.pose.x - localPose.x;
              const dz = p.pose.z - localPose.z;
              const cos = Math.cos(-localPose.yaw);
              const sin = Math.sin(-localPose.yaw);
              const rx = dx * cos - dz * sin;
              const rz = dx * sin + dz * cos;
              const px = Math.max(-38, Math.min(38, rx * 4.8));
              const py = Math.max(-38, Math.min(38, rz * 4.8));
              return (
                <div
                  key={p.playerId}
                  style={{
                    position: "absolute",
                    left: `calc(50% + ${px}px)`,
                    top: `calc(50% + ${py}px)`,
                    width: 9,
                    height: 9,
                    borderRadius: "50%",
                    background: p.avatarColor || "#FF4D8D",
                    border: "1.5px solid #fff",
                    boxShadow: `0 0 8px ${p.avatarColor || "#FF4D8D"}`,
                    transform: "translate(-50%, -50%)",
                  }}
                />
              );
            })}
          </div>

          {match?.events[0] && (
            <div
              style={{
                background: "rgba(5, 8, 18, 0.82)",
                border: `1px solid ${gun.color}55`,
                borderRadius: 999,
                padding: "4px 10px",
                fontSize: 11,
                fontWeight: 700,
                maxWidth: 240,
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

      {/* LEFT SIDEBAR: REDESIGNED 4-GUN ARSENAL RAIL */}
      <div
        style={{
          position: "absolute",
          left: "calc(12px + env(safe-area-inset-left, 0px))",
          top: "52%",
          transform: "translateY(-50%)",
          display: "flex",
          flexDirection: "column",
          gap: 6,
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
                width: 112,
                padding: "6px 8px",
                justifyContent: "flex-start",
                gap: 7,
                borderRadius: 14,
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

      {/* OFF-SCREEN DIRECTIONAL ENEMY FINDER ARROWS */}
      {offscreenEnemies.slice(0, 3).map((e) => {
        const isLeft = e.side === "left" || e.side === "behind-left";
        return (
          <div
            key={e.id}
            style={{
              position: "absolute",
              top: `${e.verticalPct}%`,
              left: isLeft ? 136 : "auto",
              right: isLeft ? "auto" : 14,
              transform: "translateY(-50%)",
              background: "rgba(8, 12, 24, 0.9)",
              border: `1.5px solid ${e.color}`,
              borderRadius: 999,
              padding: "4px 10px",
              fontSize: 11,
              fontWeight: 800,
              color: "#fff",
              display: "flex",
              alignItems: "center",
              gap: 5,
              boxShadow: `0 0 14px ${e.color}55`,
              zIndex: 22,
            }}
          >
            {isLeft && <span style={{ color: e.color }}>◀</span>}
            <span>
              {e.username} · {e.distance.toFixed(1)}m
            </span>
            {!isLeft && <span style={{ color: e.color }}>▶</span>}
          </div>
        );
      })}

      {/* CENTER DYNAMIC GUN CROSSHAIR + LOCKED TARGET HP */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "48%",
          transform: "translate(-50%, -50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
        }}
      >
        <div
          style={{
            width: isScoped
              ? 28
              : selectedGun === "shotgun"
              ? 76
              : selectedGun === "sniper"
              ? 36
              : lockedTarget
              ? 56
              : 44,
            height: isScoped
              ? 28
              : selectedGun === "shotgun"
              ? 76
              : selectedGun === "sniper"
              ? 36
              : lockedTarget
              ? 56
              : 44,
            borderRadius: "50%",
            border: `2.5px solid ${lockedTarget ? "#FF4D8D" : gun.color}`,
            boxShadow: lockedTarget
              ? "0 0 28px rgba(255, 77, 141, 0.95)"
              : `0 0 16px ${gun.color}66`,
            display: "grid",
            placeItems: "center",
            transition: "all 0.1s ease",
          }}
        >
          <div
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: lockedTarget ? "#FF4D8D" : "#fff",
            }}
          />
          {showHitMarker && (
            <div
              style={{
                position: "absolute",
                width: 30,
                height: 30,
                border: "2.5px solid #fff",
                transform: "rotate(45deg) scale(1.22)",
                borderRadius: 4,
                boxShadow: "0 0 18px #FF4D8D",
              }}
            />
          )}
        </div>

        {lockedTarget && (
          <div
            style={{
              background: "rgba(5, 8, 18, 0.92)",
              border: "1.5px solid #FF4D8D",
              borderRadius: 12,
              padding: "5px 12px",
              minWidth: 165,
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, color: "#fff" }}>
              {lockedTarget.player.username} · {lockedTarget.player.hp} HP (
              {lockedTarget.distance.toFixed(1)}m)
            </div>
            <div
              style={{
                height: 6,
                borderRadius: 9,
                background: "rgba(255,255,255,0.16)",
                marginTop: 4,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${lockedTarget.player.hp}%`,
                  height: "100%",
                  background:
                    lockedTarget.player.hp > 40 ? "#39FF9C" : "#FF4D8D",
                  transition: "width 0.15s ease",
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* REACTIVE FIRST-PERSON GUN */}
      {!isDead && !isSpectating && match?.status === "active" && (
        <ReactiveGun
          gunId={selectedGun}
          recoilTrigger={recoilTrigger}
          isReloading={isReloading}
          isScoped={isScoped}
          swayX={swayX}
          swayY={swayY}
        />
      )}

      {/* YOU DIED OVERLAY */}
      {isDead && match?.status === "active" && (
        <div
          className="glass-card"
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: "translate(-50%, -50%)",
            width: "min(90vw, 380px)",
            zIndex: 35,
            pointerEvents: "auto",
            background: "rgba(24, 6, 14, 0.95)",
            borderColor: "#FF4D8D",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            padding: 20,
          }}
        >
          <Skull size={40} color="#FF4D8D" style={{ margin: "0 auto" }} />
          <h2 className="font-display" style={{ fontSize: 28, color: "#FF4D8D" }}>
            YOU DIED
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            Your HP dropped to 0. Watch remaining players or rematch!
          </p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
            {aliveTargets.map((p) => (
              <button
                key={p.playerId}
                type="button"
                className={`btn btn-sm ${
                  spectatingTargetId === p.playerId ? "btn-primary" : ""
                }`}
                onClick={() => onSelectSpectateTarget(p.playerId)}
              >
                <Eye size={13} /> {p.username} ({p.hp} HP)
              </button>
            ))}
          </div>
          {isHost && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onRematch}>
              <RotateCcw size={14} /> Restart Match
            </button>
          )}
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
            width: "min(90vw, 380px)",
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
            {didLocalWin ? "Every enemy eliminated!" : "Ready for another round?"}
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

      {/* BOTTOM BAR: HP & AMMO (Left) + SCOPE, MOVE & HOLD-TO-FIRE SHOOT (Right) */}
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
        {/* Bottom-Left: HP Bar + Ammo + Reload + Recenter */}
        <div
          className="glass-card"
          style={{
            width: "min(44vw, 275px)",
            padding: "9px 12px",
            background: "rgba(5, 8, 18, 0.85)",
            backdropFilter: "blur(14px)",
            pointerEvents: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 7,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            <Activity size={14} color="#39FF9C" />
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
                    (localState?.hp ?? 100) > 40 ? "#39FF9C" : "#FF4D8D",
                  transition: "width 0.2s ease",
                }}
              />
            </div>
            <strong style={{ width: 30, textAlign: "right" }}>
              {localState?.hp ?? 100}
            </strong>
          </div>

          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onReload}
              disabled={isReloading || ammo === gun.magSize}
              style={{ flex: 1, padding: "5px 8px", fontSize: 11 }}
            >
              {isReloading
                ? "RELOADING..."
                : `${ammo}/${gun.magSize} · RELOAD`}
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={onRecenterGyro}
              style={{ padding: "5px 8px", fontSize: 11 }}
            >
              <Crosshair size={12} /> {gyroActive ? "Center" : "Aim"}
            </button>
          </div>
        </div>

        {/* Bottom-Right: ADS Scope + Step Pad + Hold-to-Fire SHOOT */}
        <div
          style={{
            display: "flex",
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
              height: 44,
              padding: "0 12px",
              borderRadius: 14,
              background: isScoped ? gun.color : "rgba(5, 8, 18, 0.82)",
              color: isScoped ? "#04060f" : "#fff",
            }}
          >
            <ZoomIn size={15} /> {isScoped ? "ZOOM ON" : "AIM ZOOM"}
          </button>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 28px)",
              gap: 3,
              background: "rgba(5, 8, 18, 0.74)",
              padding: 4,
              borderRadius: 10,
              border: "1px solid var(--line)",
            }}
          >
            <span />
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: 0, height: 24 }}
              onClick={() => onStepMove(0.9, 0)}
              aria-label="Move forward"
            >
              ↑
            </button>
            <span />
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: 0, height: 24 }}
              onClick={() => onStepMove(0, -0.9)}
              aria-label="Move left"
            >
              ←
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: 0, height: 24 }}
              onClick={() => onStepMove(-0.9, 0)}
              aria-label="Move back"
            >
              ↓
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: 0, height: 24 }}
              onClick={() => onStepMove(0, 0.9)}
              aria-label="Move right"
            >
              →
            </button>
          </div>

          <button
            type="button"
            disabled={!canShoot}
            onPointerDown={onTriggerDown}
            onPointerUp={onTriggerUp}
            onPointerLeave={onTriggerUp}
            onPointerCancel={onTriggerUp}
            className="btn btn-primary"
            style={{
              width: 90,
              height: 90,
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
  );
}
