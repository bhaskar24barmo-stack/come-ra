"use client";

import React, { useMemo } from "react";
import {
  Activity,
  Crosshair,
  Eye,
  LogOut,
  RotateCcw,
  Skull,
  Trophy,
  Users,
  Wifi,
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
import { ReactiveGun } from "./ReactiveGun";

export function ArenaHUD({
  room,
  match,
  localPlayerId,
  localPose,
  gyroActive,
  connectionStatus,
  latencyMs,
  lockedTarget,
  selectedGun,
  ammo,
  isReloading,
  recoilTrigger,
  hitMarkerAt,
  damageFlashAt,
  swayX,
  swayY,
  spectatingTargetId,
  onSelectGun,
  onReload,
  onFireShot,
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
  connectionStatus: ConnectionStatus;
  latencyMs: number | null;
  lockedTarget: { player: RoomPlayerState; distance: number } | null;
  selectedGun: GunId;
  ammo: number;
  isReloading: boolean;
  recoilTrigger: number;
  hitMarkerAt: number;
  damageFlashAt: number;
  swayX: number;
  swayY: number;
  spectatingTargetId: string | null;
  onSelectGun: (gun: GunId) => void;
  onReload: () => void;
  onFireShot: () => void;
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
    !isReloading &&
    ammo > 0;

  const showHitMarker = hitMarkerAt > 0 && Date.now() - hitMarkerAt < 220;
  const showDamageFlash = damageFlashAt > 0 && Date.now() - damageFlashAt < 320;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 20,
        pointerEvents: "none",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding:
          "calc(12px + env(safe-area-inset-top, 0px)) 14px calc(14px + env(safe-area-inset-bottom, 0px))",
        boxShadow: showDamageFlash
          ? "inset 0 0 90px rgba(255, 50, 90, 0.78)"
          : "none",
        transition: "box-shadow 0.16s ease",
      }}
    >
      {/* TOP BAR + RADAR */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, pointerEvents: "auto" }}>
            <button
              type="button"
              onClick={onExit}
              className="btn btn-sm"
              style={{
                background: "rgba(5, 8, 18, 0.8)",
                backdropFilter: "blur(12px)",
                padding: "7px 11px",
              }}
            >
              <LogOut size={14} /> Exit
            </button>

            <span
              className="badge-pill"
              style={{
                background: "rgba(5, 8, 18, 0.8)",
                color: "#fff",
                backdropFilter: "blur(10px)",
              }}
            >
              ⏱ {mm}:{ss} · {aliveTargets.length} ALIVE
            </span>

            {match?.mode === "private_multiplayer" && (
              <span
                className={`badge-pill ${
                  connectionStatus === "online" ? "badge-mint" : "badge-danger"
                }`}
                style={{ background: "rgba(5, 8, 18, 0.8)" }}
              >
                <Wifi size={12} />
                {latencyMs !== null ? `${latencyMs}ms` : connectionStatus.toUpperCase()}
              </span>
            )}
          </div>

          {/* Radar */}
          <div
            style={{
              width: 84,
              height: 84,
              borderRadius: "50%",
              background: "rgba(5, 8, 18, 0.78)",
              backdropFilter: "blur(12px)",
              border: `1.5px solid ${gun.color}88`,
              position: "relative",
              overflow: "hidden",
              flexShrink: 0,
            }}
          >
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 58,
                height: 58,
                background: `conic-gradient(from -30deg at 50% 50%, ${gun.color}44 0deg 60deg, transparent 60deg)`,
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
              const px = Math.max(-34, Math.min(34, rx * 4.5));
              const py = Math.max(-34, Math.min(34, rz * 4.5));
              return (
                <div
                  key={p.playerId}
                  style={{
                    position: "absolute",
                    left: `calc(50% + ${px}px)`,
                    top: `calc(50% + ${py}px)`,
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: p.avatarColor || "#FF4D8D",
                    border: "1.5px solid #fff",
                    transform: "translate(-50%, -50%)",
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* NEARBY CONNECTED FRIENDS ALERT */}
        {connectedFriends.length > 0 && (
          <div
            style={{
              alignSelf: "center",
              background: "rgba(10, 32, 24, 0.88)",
              border: "1px solid rgba(57, 255, 156, 0.65)",
              borderRadius: 999,
              padding: "6px 14px",
              fontSize: 12,
              fontWeight: 800,
              color: "#39FF9C",
              display: "flex",
              alignItems: "center",
              gap: 6,
              boxShadow: "0 0 20px rgba(57, 255, 156, 0.25)",
            }}
          >
            <Users size={14} />
            FRIEND NEARBY &amp; CONNECTED · Playing together with{" "}
            {connectedFriends.map((f) => f.username).join(", ")}!
          </div>
        )}

        {/* Latest combat alert */}
        {match?.events[0] && (
          <div
            style={{
              alignSelf: "center",
              background: "rgba(5, 8, 18, 0.78)",
              border: `1px solid ${gun.color}55`,
              borderRadius: 999,
              padding: "5px 12px",
              fontSize: 12,
              fontWeight: 700,
              maxWidth: "90%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {match.events[0].message}
          </div>
        )}
      </div>

      {/* CENTER DYNAMIC GUN CROSSHAIR */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
        }}
      >
        <div
          style={{
            width:
              selectedGun === "shotgun"
                ? 72
                : selectedGun === "sniper"
                ? 36
                : lockedTarget
                ? 56
                : 44,
            height:
              selectedGun === "shotgun"
                ? 72
                : selectedGun === "sniper"
                ? 36
                : lockedTarget
                ? 56
                : 44,
            borderRadius: "50%",
            border: `2.5px solid ${
              lockedTarget ? "#FF4D8D" : gun.color
            }`,
            boxShadow: lockedTarget
              ? "0 0 26px rgba(255, 77, 141, 0.9)"
              : `0 0 16px ${gun.color}66`,
            display: "grid",
            placeItems: "center",
            transition: "all 0.12s ease",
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
                width: 28,
                height: 28,
                border: "2px solid #fff",
                transform: "rotate(45deg) scale(1.15)",
                borderRadius: 4,
                boxShadow: "0 0 14px #FF4D8D",
              }}
            />
          )}
        </div>

        {lockedTarget && (
          <div
            style={{
              background: "rgba(5, 8, 18, 0.9)",
              border: "1px solid #FF4D8D",
              borderRadius: 12,
              padding: "5px 10px",
              minWidth: 150,
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, color: "#fff" }}>
              {lockedTarget.player.username} · {lockedTarget.player.hp} HP (
              {lockedTarget.distance.toFixed(1)}m)
            </div>
            <div
              style={{
                height: 5,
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
            inset: "auto 20px 140px 20px",
            zIndex: 35,
            pointerEvents: "auto",
            background: "rgba(24, 6, 14, 0.94)",
            borderColor: "#FF4D8D",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            gap: 10,
            padding: 20,
          }}
        >
          <Skull size={42} color="#FF4D8D" style={{ margin: "0 auto" }} />
          <h2 className="font-display" style={{ fontSize: 30, color: "#FF4D8D" }}>
            YOU DIED
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            Your HP hit 0. Watch remaining players or wait for rematch!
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
                <Eye size={13} /> Watch {p.username} ({p.hp} HP)
              </button>
            ))}
          </div>
          {isHost && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onRematch}>
              <RotateCcw size={14} /> Restart Match Now
            </button>
          )}
        </div>
      )}

      {/* MATCH WINNER / FINISHED OVERLAY */}
      {match?.status === "finished" && (
        <div
          className="glass-card"
          style={{
            position: "absolute",
            inset: "auto 18px 120px 18px",
            zIndex: 35,
            pointerEvents: "auto",
            background: "rgba(6, 10, 24, 0.95)",
            borderColor: didLocalWin ? "#39FF9C" : "#FF4D8D",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            padding: 22,
          }}
        >
          <Trophy
            size={42}
            color={didLocalWin ? "#39FF9C" : "#FFB84D"}
            style={{ margin: "0 auto" }}
          />
          <h2 className="font-display" style={{ fontSize: 30 }}>
            {didLocalWin
              ? "YOU WIN!"
              : winner
              ? `${winner.username} WINS!`
              : "ROUND OVER"}
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            {didLocalWin
              ? "Last shooter standing!"
              : "Everyone fought hard — run it back?"}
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

      {/* BOTTOM GUN LOADOUT, HP BAR & SHOOT TRIGGER */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {/* 4-Gun Selector Strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: 6,
            pointerEvents: "auto",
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
                  padding: "7px 4px",
                  flexDirection: "column",
                  gap: 2,
                  background: active ? `${g.color}28` : "rgba(5, 8, 18, 0.8)",
                  borderColor: active ? g.color : "rgba(255,255,255,0.14)",
                  color: active ? "#fff" : "var(--muted)",
                }}
              >
                <span style={{ fontSize: 11, fontWeight: 800 }}>
                  {g.name.split(" ")[1] || g.name}
                </span>
                <span style={{ fontSize: 9, color: g.color }}>{g.damage} DMG</span>
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          {/* HP & Ammo Card */}
          <div
            className="glass-card"
            style={{
              flex: 1,
              padding: "10px 12px",
              background: "rgba(5, 8, 18, 0.84)",
              backdropFilter: "blur(14px)",
              pointerEvents: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            {/* HP Bar */}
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
              <strong style={{ width: 32, textAlign: "right" }}>
                {localState?.hp ?? 100}
              </strong>
            </div>

            {/* Ammo + Gyro controls */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onReload}
                disabled={isReloading || ammo === gun.magSize}
                style={{ padding: "5px 10px", fontSize: 11 }}
              >
                {isReloading
                  ? "RELOADING..."
                  : `AMMO ${ammo}/${gun.magSize} · RELOAD`}
              </button>

              <button
                type="button"
                className="btn btn-sm"
                onClick={onRecenterGyro}
                style={{ padding: "5px 9px", fontSize: 11 }}
              >
                <Crosshair size={12} /> {gyroActive ? "Recenter" : "Center"}
              </button>
            </div>
          </div>

          {/* Step pad (optional movement) + Big SHOOT Trigger */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: 8,
              pointerEvents: "auto",
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 28px)",
                gap: 3,
                background: "rgba(5, 8, 18, 0.72)",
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
              onClick={onFireShot}
              className="btn btn-primary"
              style={{
                width: 84,
                height: 84,
                borderRadius: "50%",
                flexDirection: "column",
                padding: 0,
                gap: 2,
                background: `linear-gradient(135deg, ${gun.color}, #6D5BFF)`,
                boxShadow: canShoot ? `0 0 32px ${gun.color}99` : "none",
              }}
            >
              <Crosshair size={24} />
              <span style={{ fontSize: 12, fontWeight: 900 }}>SHOOT</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
