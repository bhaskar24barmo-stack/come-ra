"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  Box,
  Compass,
  Crosshair,
  Eye,
  LogOut,
  Radio,
  RotateCcw,
  Shield,
  Trophy,
  Wifi,
  Zap,
} from "lucide-react";
import type {
  ARTrackingMode,
  ConnectionStatus,
  MatchState,
  PlacedARObject,
  RoomData,
  RoomPlayerState,
  SpatialPose,
} from "@/lib/game/types";
import { PULSE_ENERGY_COST } from "@/lib/game/constants";

export function ArenaHUD({
  room,
  match,
  localPlayerId,
  localPose,
  trackingMode,
  connectionStatus,
  latencyMs,
  fps,
  calibrated,
  lockedTarget,
  selectedObjectKind,
  placeMode,
  spectatingTargetId,
  onSelectObjectKind,
  onTogglePlaceMode,
  onFirePulse,
  onCalibrate,
  onClaimCheckpoint,
  onSelectSpectateTarget,
  onEnterSpectator,
  onRematch,
  onExit,
  onStepMove,
  onTurnYaw,
}: {
  room: RoomData;
  match: MatchState | null;
  localPlayerId: string;
  localPose: SpatialPose;
  trackingMode: ARTrackingMode;
  connectionStatus: ConnectionStatus;
  latencyMs: number | null;
  fps: number;
  calibrated: boolean;
  lockedTarget: { player: RoomPlayerState; distance: number } | null;
  selectedObjectKind: PlacedARObject["kind"];
  placeMode: boolean;
  spectatingTargetId: string | null;
  onSelectObjectKind: (kind: PlacedARObject["kind"]) => void;
  onTogglePlaceMode: () => void;
  onFirePulse: () => void;
  onCalibrate: () => void;
  onClaimCheckpoint: (checkpointId: string) => void;
  onSelectSpectateTarget: (playerId: string) => void;
  onEnterSpectator: () => void;
  onRematch: () => void;
  onExit: () => void;
  onStepMove: (forward: number, strafe: number) => void;
  onTurnYaw: (deltaRad: number) => void;
}) {
  const [showScoreboard, setShowScoreboard] = useState(false);

  const players = useMemo(
    () => (match ? Object.values(match.players) : []),
    [match]
  );
  const localState = match?.players[localPlayerId];
  const isHost = room.hostId === localPlayerId;
  const activeCount = players.filter((p) => p.status === "active").length;

  const remainingSec = match
    ? Math.max(0, Math.ceil((match.endsAt - Date.now()) / 1000))
    : 0;
  const mm = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const ss = String(remainingSec % 60).padStart(2, "0");

  const nearbyCheckpoint = useMemo(() => {
    if (!match || match.mode !== "free_explore") return null;
    return (
      match.checkpoints.find(
        (cp) =>
          !cp.discoveredBy.includes(localPlayerId) &&
          Math.hypot(localPose.x - cp.x, localPose.z - cp.z) <= 3.8
      ) ?? null
    );
  }, [match, localPlayerId, localPose.x, localPose.z]);

  const rankedPlayers = useMemo(
    () =>
      [...players]
        .filter((p) => p.status !== "spectating")
        .sort((a, b) => b.score - a.score || b.hp - a.hp),
    [players]
  );

  const modeBadgeLabel =
    trackingMode === "webxr-ar"
      ? "WEBXR 6DoF AR"
      : trackingMode === "camera-preview"
      ? "CAMERA PREVIEW · NON-AR"
      : "3D FALLBACK";

  const isEliminated = localState?.status === "eliminated";
  const isSpectating =
    localState?.status === "spectating" || match?.mode === "spectator";
  const canFire =
    match?.status === "active" &&
    localState?.status === "active" &&
    (match.mode === "private_multiplayer" || match.mode === "practice") &&
    localState.energy >= PULSE_ENERGY_COST &&
    Boolean(lockedTarget);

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
        padding: "calc(10px + env(safe-area-inset-top, 0px)) 12px calc(12px + env(safe-area-inset-bottom, 0px))",
      }}
    >
      {/* TOP BAR */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          {/* Left status pills */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, pointerEvents: "auto" }}>
            <button
              type="button"
              onClick={onExit}
              className="btn btn-sm"
              style={{
                background: "rgba(8, 12, 24, 0.85)",
                borderColor: "rgba(255,255,255,0.18)",
                padding: "6px 10px",
              }}
              aria-label="Leave AR arena"
            >
              <LogOut size={14} /> Exit
            </button>

            <span
              className={`badge-pill ${
                trackingMode === "webxr-ar" ? "badge-mint" : "badge-amber"
              }`}
              style={{ backdropFilter: "blur(8px)" }}
            >
              {modeBadgeLabel}
            </span>

            <span
              className="badge-pill"
              style={{
                background: "rgba(8, 12, 24, 0.82)",
                color: "#fff",
              }}
            >
              ⏱ {mm}:{ss} · {activeCount}/{players.length} ACTIVE
            </span>

            <span
              className={`badge-pill ${
                connectionStatus === "online" ? "badge-mint" : "badge-danger"
              }`}
              style={{ background: "rgba(8, 12, 24, 0.82)" }}
            >
              <Wifi size={12} />
              {connectionStatus === "online"
                ? `${latencyMs ?? "—"}ms`
                : connectionStatus.toUpperCase()}
              {" · "}
              {fps} FPS
            </span>
          </div>

          {/* Top-right Radar Mini-Map */}
          <div
            style={{
              width: 96,
              height: 96,
              borderRadius: "50%",
              background: "rgba(6, 10, 20, 0.82)",
              border: "1px solid rgba(0, 229, 255, 0.45)",
              position: "relative",
              overflow: "hidden",
              flexShrink: 0,
              boxShadow: "0 0 20px rgba(0, 229, 255, 0.18)",
              pointerEvents: "auto",
            }}
            onClick={() => setShowScoreboard((s) => !s)}
            title="Tap for Scoreboard"
          >
            {/* Crosshair rings */}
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
                top: 0,
                bottom: 0,
                width: 1,
                background: "rgba(255,255,255,0.1)",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: "50%",
                left: 0,
                right: 0,
                height: 1,
                background: "rgba(255,255,255,0.1)",
              }}
            />

            {/* Local player dot at center */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: "#A3FFCB",
                transform: "translate(-50%, -50%)",
                boxShadow: "0 0 8px #A3FFCB",
              }}
            />

            {/* Relative remote players */}
            {players
              .filter((p) => p.playerId !== localPlayerId && p.status === "active")
              .map((p) => {
                const dx = p.pose.x - localPose.x;
                const dz = p.pose.z - localPose.z;
                // Rotate into local camera view space
                const cos = Math.cos(-localPose.yaw);
                const sin = Math.sin(-localPose.yaw);
                const rx = dx * cos - dz * sin;
                const rz = dx * sin + dz * cos;
                const scale = 3.2; // 15m radius -> ~48px
                const px = Math.max(-40, Math.min(40, rx * scale));
                const py = Math.max(-40, Math.min(40, rz * scale));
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
                      background: p.avatarColor || "#FF5C7A",
                      border: "1px solid #fff",
                      transform: "translate(-50%, -50%)",
                    }}
                  />
                );
              })}

            {/* Checkpoints in Free Explore */}
            {match?.checkpoints
              .filter((c) => !c.discoveredBy.includes(localPlayerId))
              .map((cp) => {
                const dx = cp.x - localPose.x;
                const dz = cp.z - localPose.z;
                const cos = Math.cos(-localPose.yaw);
                const sin = Math.sin(-localPose.yaw);
                const rx = dx * cos - dz * sin;
                const rz = dx * sin + dz * cos;
                const px = Math.max(-40, Math.min(40, rx * 3.2));
                const py = Math.max(-40, Math.min(40, rz * 3.2));
                return (
                  <div
                    key={cp.id}
                    style={{
                      position: "absolute",
                      left: `calc(50% + ${px}px)`,
                      top: `calc(50% + ${py}px)`,
                      width: 6,
                      height: 6,
                      background: "#00E5FF",
                      transform: "translate(-50%, -50%) rotate(45deg)",
                    }}
                  />
                );
              })}
          </div>
        </div>

        {/* Recent match event notification banner */}
        {match?.events[0] && (
          <div
            style={{
              alignSelf: "center",
              background: "rgba(8, 12, 24, 0.78)",
              border: "1px solid rgba(0, 229, 255, 0.3)",
              borderRadius: 999,
              padding: "5px 12px",
              fontSize: 12,
              fontWeight: 600,
              maxWidth: "92%",
              textOverflow: "ellipsis",
              overflow: "hidden",
              whiteSpace: "nowrap",
            }}
          >
            {match.events[0].message}
          </div>
        )}

        {/* Squad HP strip */}
        {players.length > 1 && (
          <div
            style={{
              display: "flex",
              gap: 6,
              overflowX: "auto",
              pointerEvents: "auto",
            }}
          >
            {players
              .filter((p) => p.playerId !== localPlayerId && p.status !== "spectating")
              .map((p) => (
                <div
                  key={p.playerId}
                  style={{
                    background: "rgba(8, 12, 24, 0.78)",
                    border: `1px solid ${
                      lockedTarget?.player.playerId === p.playerId
                        ? "var(--cyan)"
                        : "rgba(255,255,255,0.12)"
                    }`,
                    borderRadius: 10,
                    padding: "4px 8px",
                    minWidth: 104,
                    fontSize: 11,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                    <strong style={{ color: p.avatarColor }}>{p.username}</strong>
                    <span>{p.status === "eliminated" ? "ELIM" : `${p.hp} HP`}</span>
                  </div>
                  <div
                    style={{
                      height: 4,
                      background: "rgba(255,255,255,0.15)",
                      borderRadius: 9,
                      marginTop: 4,
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.max(0, (p.hp / p.maxHp) * 100)}%`,
                        height: "100%",
                        background: p.hp > 40 ? "#A3FFCB" : "#FF5C7A",
                      }}
                    />
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* CENTER TARGET RETICLE */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 6,
        }}
      >
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: `2px solid ${
              lockedTarget ? "#FF5C7A" : "rgba(0, 229, 255, 0.65)"
            }`,
            boxShadow: lockedTarget
              ? "0 0 20px rgba(255, 92, 122, 0.75)"
              : "0 0 12px rgba(0, 229, 255, 0.35)",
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
              background: lockedTarget ? "#FF5C7A" : "#00E5FF",
            }}
          />
        </div>
        {lockedTarget && (
          <span
            className="badge-pill badge-danger"
            style={{ background: "rgba(8, 12, 24, 0.88)" }}
          >
            LOCKED · {lockedTarget.player.username} ({lockedTarget.distance.toFixed(1)}m)
          </span>
        )}
      </div>

      {/* SCOREBOARD MODAL OVERLAY */}
      {showScoreboard && (
        <div
          className="glass-card"
          style={{
            position: "absolute",
            top: 120,
            left: 16,
            right: 16,
            zIndex: 30,
            pointerEvents: "auto",
            background: "rgba(6, 10, 20, 0.94)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <h3 style={{ fontSize: 16 }}>Live Scoreboard · {room.code}</h3>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowScoreboard(false)}
            >
              Close
            </button>
          </div>
          {rankedPlayers.map((p, idx) => (
            <div
              key={p.playerId}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "6px 0",
                borderBottom: "1px solid var(--line)",
                fontSize: 13,
              }}
            >
              <span>
                #{idx + 1} <strong>{p.username}</strong> ({p.status})
              </span>
              <span>
                {p.score} pts · {p.tagsLanded} tags · {p.hp} HP
              </span>
            </div>
          ))}
        </div>
      )}

      {/* MATCH FINISHED OVERLAY */}
      {match?.status === "finished" && (
        <div
          className="glass-card"
          style={{
            position: "absolute",
            inset: "auto 16px 110px 16px",
            zIndex: 35,
            pointerEvents: "auto",
            background: "rgba(6, 10, 22, 0.95)",
            borderColor: "var(--cyan)",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <Trophy size={34} color="#FFB84D" style={{ margin: "0 auto" }} />
          <h2 style={{ fontSize: 22 }}>Match Results</h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            {rankedPlayers[0]
              ? `Winner: ${rankedPlayers[0].username} (${rankedPlayers[0].score} pts)`
              : "Session ended"}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, textAlign: "left" }}>
            {rankedPlayers.map((p, i) => (
              <div
                key={p.playerId}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "6px 10px",
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.05)",
                  fontSize: 13,
                }}
              >
                <span>
                  #{i + 1} {p.username}
                </span>
                <strong>{p.score} pts</strong>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            {isHost && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onRematch}>
                <RotateCcw size={14} /> Rematch
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={onExit}>
              Return to Lobby
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM CONTROLS & VITALS */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {/* Nearby Free Explore checkpoint prompt */}
        {nearbyCheckpoint && (
          <div style={{ display: "flex", justifyContent: "center", pointerEvents: "auto" }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onClaimCheckpoint(nearbyCheckpoint.id)}
            >
              <Radio size={14} /> Claim {nearbyCheckpoint.label} (+{nearbyCheckpoint.points} pts)
            </button>
          </div>
        )}

        {/* Elimination / Spectator prompt */}
        {(isEliminated || isSpectating) && match?.status === "active" && (
          <div
            className="glass-card"
            style={{
              pointerEvents: "auto",
              padding: "10px 12px",
              background: "rgba(8, 12, 24, 0.9)",
              borderColor: "var(--purple)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#ff9eb0" }}>
                <Eye size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
                {isEliminated ? "Eliminated — Spectator Mode" : "Spectating Active Match"}
              </span>
              {!isSpectating && (
                <button type="button" className="btn btn-sm" onClick={onEnterSpectator}>
                  Lock Spectator Cam
                </button>
              )}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {players
                .filter((p) => p.status === "active")
                .map((p) => (
                  <button
                    key={p.playerId}
                    type="button"
                    className={`btn btn-sm ${
                      spectatingTargetId === p.playerId ? "btn-primary" : ""
                    }`}
                    onClick={() => onSelectSpectateTarget(p.playerId)}
                  >
                    Watch {p.username} ({p.hp} HP)
                  </button>
                ))}
            </div>
          </div>
        )}

        {/* Object placement strip when enabled */}
        {placeMode && (
          <div
            style={{
              display: "flex",
              gap: 6,
              justifyContent: "center",
              flexWrap: "wrap",
              pointerEvents: "auto",
            }}
          >
            {(["beacon", "pylon", "orb", "prism"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className={`btn btn-sm ${
                  selectedObjectKind === kind ? "btn-primary" : ""
                }`}
                onClick={() => onSelectObjectKind(kind)}
                style={{ textTransform: "capitalize" }}
              >
                {kind}
              </button>
            ))}
          </div>
        )}

        {/* Main bottom HUD row */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          {/* Vitals Card */}
          <div
            className="glass-card"
            style={{
              flex: 1,
              padding: "10px 12px",
              background: "rgba(6, 10, 20, 0.84)",
              pointerEvents: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
              <strong>{localState?.username ?? "Operator"}</strong>
              <span style={{ color: "var(--cyan)", fontWeight: 700 }}>
                {localState?.score ?? 0} PTS
              </span>
            </div>

            {/* HP */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
              <Activity size={13} color="#A3FFCB" />
              <span style={{ width: 32 }}>HP</span>
              <div
                style={{
                  flex: 1,
                  height: 7,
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
                      (localState?.hp ?? 100) > 40 ? "#A3FFCB" : "#FF5C7A",
                    transition: "width 0.2s ease",
                  }}
                />
              </div>
              <span style={{ width: 26, textAlign: "right" }}>
                {localState?.hp ?? 100}
              </span>
            </div>

            {/* Shield */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
              <Shield size={13} color="#00E5FF" />
              <span style={{ width: 32 }}>SHD</span>
              <div
                style={{
                  flex: 1,
                  height: 6,
                  borderRadius: 9,
                  background: "rgba(255,255,255,0.14)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${((localState?.shield ?? 50) / (localState?.maxShield ?? 50)) * 100}%`,
                    height: "100%",
                    background: "#00E5FF",
                    transition: "width 0.2s ease",
                  }}
                />
              </div>
              <span style={{ width: 26, textAlign: "right" }}>
                {localState?.shield ?? 50}
              </span>
            </div>

            {/* Energy */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11 }}>
              <Zap size={13} color="#7C5CFF" />
              <span style={{ width: 32 }}>NRG</span>
              <div
                style={{
                  flex: 1,
                  height: 6,
                  borderRadius: 9,
                  background: "rgba(255,255,255,0.14)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${localState?.energy ?? 100}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, #7C5CFF, #00E5FF)",
                    transition: "width 0.15s ease",
                  }}
                />
              </div>
              <span style={{ width: 26, textAlign: "right" }}>
                {localState?.energy ?? 100}
              </span>
            </div>

            {/* Quick utility buttons */}
            <div style={{ display: "flex", gap: 6, marginTop: 2, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`btn btn-sm ${calibrated ? "badge-mint" : "btn-primary"}`}
                onClick={onCalibrate}
                style={{ padding: "5px 9px", fontSize: 11 }}
              >
                <Compass size={12} />
                {calibrated ? "Resync Origin" : "Calibrate Origin"}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${placeMode ? "btn-primary" : ""}`}
                onClick={onTogglePlaceMode}
                style={{ padding: "5px 9px", fontSize: 11 }}
              >
                <Box size={12} />
                {placeMode ? "Placing AR" : "Place Obj"}
              </button>
            </div>
          </div>

          {/* Right action column: movement pad (for non-WebXR) + Fire Pulse */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: 8,
              pointerEvents: "auto",
            }}
          >
            {trackingMode !== "webxr-ar" && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, 32px)",
                  gap: 4,
                  background: "rgba(6, 10, 20, 0.78)",
                  padding: 6,
                  borderRadius: 12,
                  border: "1px solid var(--line)",
                }}
              >
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: 0, height: 28 }}
                  onClick={() => onTurnYaw(0.25)}
                  aria-label="Turn left"
                >
                  ↺
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: 0, height: 28 }}
                  onClick={() => onStepMove(0.8, 0)}
                  aria-label="Move forward"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: 0, height: 28 }}
                  onClick={() => onTurnYaw(-0.25)}
                  aria-label="Turn right"
                >
                  ↻
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: 0, height: 28 }}
                  onClick={() => onStepMove(0, -0.8)}
                  aria-label="Strafe left"
                >
                  ←
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: 0, height: 28 }}
                  onClick={() => onStepMove(-0.8, 0)}
                  aria-label="Move backward"
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: 0, height: 28 }}
                  onClick={() => onStepMove(0, 0.8)}
                  aria-label="Strafe right"
                >
                  →
                </button>
              </div>
            )}

            {(match?.mode === "private_multiplayer" ||
              match?.mode === "practice") && (
              <button
                type="button"
                disabled={!canFire}
                onClick={onFirePulse}
                className="btn btn-primary"
                style={{
                  width: 78,
                  height: 78,
                  borderRadius: "50%",
                  flexDirection: "column",
                  padding: 0,
                  gap: 2,
                  boxShadow: canFire
                    ? "0 0 28px rgba(0, 229, 255, 0.65)"
                    : "none",
                }}
              >
                <Crosshair size={22} />
                <span style={{ fontSize: 11, fontWeight: 800 }}>PULSE</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
