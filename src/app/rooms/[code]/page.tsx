"use client";

import React, { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Crown, LogOut, Play, Wifi } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { QRCodeCard } from "@/components/rooms/QRCodeCard";
import { RoomRealtimeClient } from "@/lib/multiplayer/sync";
import type { ConnectionStatus, RoomData } from "@/lib/game/types";

export default function RoomLobbyPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const upperCode = code.toUpperCase();
  const router = useRouter();
  const { profile, toast, setActiveRoomCode } = useBarmo();

  const [room, setRoom] = useState<RoomData | null>(null);
  const [loading, setLoading] = useState(true);
  const [conn, setConn] = useState<ConnectionStatus>("online");
  const [countdownLeft, setCountdownLeft] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    const ensureJoined = async () => {
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(upperCode)}`);
        if (!res.ok) {
          setLoading(false);
          return;
        }
        const data = (await res.json()) as { room: RoomData };
        if (!active) return;

        // Reconnect / ensure membership if not already present
        const isMember = data.room.members.some(
          (m) => m.playerId === profile.id
        );
        if (!isMember) {
          const joinRes = await fetch(
            `/api/rooms/${encodeURIComponent(upperCode)}`,
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "x-barmo-player-id": profile.id,
              },
              body: JSON.stringify({
                action: "join",
                player: {
                  playerId: profile.id,
                  username: profile.username,
                  playerTag: profile.playerTag,
                  avatarColor: profile.avatarColor,
                  level: profile.level,
                },
              }),
            }
          );
          if (joinRes.ok) {
            const joined = (await joinRes.json()) as { room: RoomData };
            setRoom(joined.room);
            setActiveRoomCode(joined.room.code);
          }
        } else {
          setRoom(data.room);
          setActiveRoomCode(data.room.code);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void ensureJoined();

    const client = new RoomRealtimeClient(upperCode, profile.id, {
      onRoomUpdate: (next) => {
        setRoom(next);
      },
      onConnectionChange: (status) => {
        setConn(status);
      },
    });
    client.connect();

    return () => {
      active = false;
      client.disconnect();
    };
  }, [upperCode, profile, setActiveRoomCode]);

  // Countdown tick & automatic entry into AR Arena
  useEffect(() => {
    if (!room) return;
    if (room.status === "active" && room.activeMatch) {
      router.push(`/arena/${encodeURIComponent(room.code)}`);
      return;
    }

    if (room.status === "countdown" && room.countdownEndsAt) {
      const interval = setInterval(() => {
        const ms = Math.max(0, (room.countdownEndsAt ?? 0) - Date.now());
        setCountdownLeft(Math.ceil(ms / 1000));
        if (ms <= 0) {
          // Trigger server tick
          void fetch(`/api/rooms/${encodeURIComponent(room.code)}`)
            .then((r) => r.json())
            .then((d: { room?: RoomData }) => {
              if (d.room) setRoom(d.room);
            });
        }
      }, 200);
      return () => clearInterval(interval);
    } else {
      setCountdownLeft(null);
    }
  }, [room, router]);

  const toggleReady = async () => {
    const res = await fetch(`/api/rooms/${encodeURIComponent(upperCode)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({ action: "ready", playerId: profile.id }),
    });
    if (res.ok) {
      const data = (await res.json()) as { room: RoomData };
      setRoom(data.room);
    }
  };

  const startSession = async () => {
    const res = await fetch(`/api/rooms/${encodeURIComponent(upperCode)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({ action: "start", playerId: profile.id }),
    });
    const data = (await res.json()) as { room?: RoomData; error?: string };
    if (!res.ok || !data.room) {
      toast(data.error || "Could not start match", "error");
      return;
    }
    setRoom(data.room);
  };

  const leave = async () => {
    await fetch(`/api/rooms/${encodeURIComponent(upperCode)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({ action: "leave", playerId: profile.id }),
    });
    setActiveRoomCode(null);
    router.push("/play");
  };

  if (loading) {
    return (
      <AppShell title={`Room ${upperCode}`} backHref="/play">
        <div className="glass-card">Connecting to room {upperCode}...</div>
      </AppShell>
    );
  }

  if (!room) {
    return (
      <AppShell title="Room Not Found" backHref="/play">
        <div className="glass-card" style={{ textAlign: "center", display: "flex", flexDirection: "column", gap: 10 }}>
          <strong>Room {upperCode} does not exist or has closed.</strong>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setActiveRoomCode(null);
              router.push("/rooms/join");
            }}
          >
            Find Another Room
          </button>
        </div>
      </AppShell>
    );
  }

  const isHost = room.hostId === profile.id;
  const me = room.members.find((m) => m.playerId === profile.id);

  return (
    <AppShell
      title={room.name}
      backHref="/play"
      rightSlot={
        <span
          className={`badge-pill ${
            conn === "online" ? "badge-mint" : "badge-danger"
          }`}
        >
          <Wifi size={12} /> {conn.toUpperCase()}
        </span>
      }
    >
      {/* QR Code Invite Card */}
      <QRCodeCard code={room.code} />

      {/* Countdown Banner */}
      {countdownLeft !== null && (
        <div
          className="glass-card hero-card"
          style={{ textAlign: "center", borderColor: "var(--cyan)" }}
        >
          <div style={{ fontSize: 12, color: "var(--mint)", fontWeight: 700 }}>
            SYNCHRONIZING ARENA
          </div>
          <div className="font-display" style={{ fontSize: 42, color: "var(--cyan)" }}>
            {countdownLeft}
          </div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            Launching AR viewport...
          </div>
        </div>
      )}

      {/* Room Roster */}
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontSize: 15 }}>
            Squad Roster ({room.members.length}/{room.maxPlayers})
          </strong>
          <span className="badge-pill">{room.mode.replace("_", " ")}</span>
        </div>

        <div style={{ fontSize: 12, color: "var(--muted)" }}>
          Spatial Anchor: {room.anchorLabel}
        </div>

        {room.members.map((m) => (
          <div
            key={m.playerId}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "8px 10px",
              borderRadius: 12,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid var(--line)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  background: m.avatarColor,
                  display: "grid",
                  placeItems: "center",
                  color: "#050810",
                  fontWeight: 800,
                }}
              >
                {m.username[0]?.toUpperCase()}
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  {m.username}
                  {m.playerId === profile.id && " (You)"}
                  {m.playerId === room.hostId && (
                    <Crown
                      size={13}
                      color="#FFB84D"
                      style={{ verticalAlign: "middle", marginLeft: 5 }}
                    />
                  )}
                </div>
                <div style={{ fontSize: 11, color: "var(--muted)" }}>
                  Lv {m.level} · {m.role} · {m.connectionStatus}
                </div>
              </div>
            </div>

            <span
              className={`badge-pill ${
                m.isReady ? "badge-mint" : "badge-amber"
              }`}
            >
              <CheckCircle2 size={11} /> {m.isReady ? "READY" : "WAITING"}
            </span>
          </div>
        ))}
      </div>

      {/* Lobby Actions */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn" style={{ flex: 1 }} onClick={toggleReady}>
          {me?.isReady ? "Unready" : "Mark Ready"}
        </button>

        {isHost && (
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={startSession}
          >
            <Play size={16} /> Start AR Session
          </button>
        )}

        <button type="button" className="btn btn-danger" onClick={leave}>
          <LogOut size={16} /> Leave
        </button>
      </div>
    </AppShell>
  );
}
