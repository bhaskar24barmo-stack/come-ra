"use client";

import React, { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Crown,
  Eye,
  LogOut,
  Play,
  Users,
  Wifi,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { QRCodeCard } from "@/components/rooms/QRCodeCard";
import { RoomRealtimeClient } from "@/lib/multiplayer/sync";
import { spatialAudio } from "@/lib/ar/audio";
import {
  getPersonDetectorStatus,
  initPersonDetector,
} from "@/lib/ar/personDetector";
import type { ConnectionStatus, RoomData } from "@/lib/game/types";

export default function RoomLobbyPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const upperCode = code.toUpperCase();
  const router = useRouter();
  const { profile, settings, toast, setActiveRoomCode } = useBarmo();

  const [room, setRoom] = useState<RoomData | null>(null);
  const [loading, setLoading] = useState(true);
  const [conn, setConn] = useState<ConnectionStatus>("online");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [aiStatus, setAiStatus] = useState<string>(() =>
    getPersonDetectorStatus()
  );
  const [countdownLeft, setCountdownLeft] = useState<number | null>(null);
  const prevCountRef = useRef<number>(1);
  const realtimeRef = useRef<RoomRealtimeClient | null>(null);

  useEffect(() => {
    void initPersonDetector();
    const id = setInterval(() => setAiStatus(getPersonDetectorStatus()), 450);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;

    const ensureJoined = async () => {
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(upperCode)}?fresh=1`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          setLoading(false);
          return;
        }
        const data = (await res.json()) as { room: RoomData };
        if (!active) return;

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
                },
              }),
            }
          );
          if (joinRes.ok) {
            const joined = (await joinRes.json()) as { room: RoomData };
            setRoom(joined.room);
            setActiveRoomCode(joined.room.code);
            realtimeRef.current?.broadcastRoomUpdate(joined.room);
          }
        } else {
          setRoom(data.room);
          setActiveRoomCode(data.room.code);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    const client = new RoomRealtimeClient(upperCode, profile.id, {
      onRoomUpdate: (next) => {
        setRoom(next);
      },
      onConnectionChange: (status, rtt) => {
        setConn(status);
        if (rtt !== null) setLatencyMs(rtt);
      },
    });
    client.connect();
    realtimeRef.current = client;

    void ensureJoined();

    return () => {
      active = false;
      client.disconnect();
    };
  }, [
    upperCode,
    profile.id,
    profile.username,
    profile.playerTag,
    profile.avatarColor,
    setActiveRoomCode,
  ]);

  // Alert when a friend connects nearby in the lobby
  useEffect(() => {
    if (!room) return;
    if (room.members.length > prevCountRef.current) {
      const joined = room.members[room.members.length - 1];
      if (joined && joined.playerId !== profile.id) {
        spatialAudio.playTone({
          type: "friend",
          enabled: settings.soundEnabled,
          volume: settings.volume,
        });
        toast(`${joined.username} connected! Ready to play together.`, "success");
      }
    }
    prevCountRef.current = room.members.length;
  }, [room, profile.id, settings.soundEnabled, settings.volume, toast]);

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
          void fetch(
            `/api/rooms/${encodeURIComponent(room.code)}?fresh=1`,
            { cache: "no-store" }
          )
            .then((r) => r.json())
            .then((d: { room?: RoomData }) => {
              if (d.room) {
                setRoom(d.room);
                realtimeRef.current?.broadcastRoomUpdate(d.room);
              }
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
      realtimeRef.current?.broadcastRoomUpdate(data.room);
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
    realtimeRef.current?.broadcastRoomUpdate(data.room);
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
    router.push("/");
  };

  if (loading) {
    return (
      <AppShell title={`Room ${upperCode}`} backHref="/">
        <div className="glass-card">Connecting to room {upperCode}...</div>
      </AppShell>
    );
  }

  if (!room) {
    return (
      <AppShell title="Room Not Found" backHref="/">
        <div className="glass-card" style={{ textAlign: "center", display: "flex", flexDirection: "column", gap: 10 }}>
          <strong>Room {upperCode} closed or not found.</strong>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setActiveRoomCode(null);
              router.push("/rooms/join");
            }}
          >
            Join Another Room
          </button>
        </div>
      </AppShell>
    );
  }

  const isHost = room.hostId === profile.id;
  const me = room.members.find((m) => m.playerId === profile.id);
  const friendsConnected = room.members.filter(
    (m) => m.playerId !== profile.id && m.connectionStatus === "online"
  );

  return (
    <AppShell
      title={room.name}
      backHref="/"
      rightSlot={
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            className={`badge-pill ${aiStatus === "ready" ? "badge-mint" : ""}`}
            style={{ fontSize: 9.5 }}
          >
            <Eye size={11} /> {aiStatus === "ready" ? "SIGHT READY" : "WARMING AI"}
          </span>
          <span
            className={`badge-pill ${
              conn === "online" ? "badge-mint" : "badge-danger"
            }`}
          >
            <Wifi size={11} />{" "}
            {latencyMs !== null ? `${latencyMs}MS` : conn.toUpperCase()}
          </span>
        </div>
      }
    >
      {friendsConnected.length > 0 && (
        <div
          className="glass-card"
          style={{
            borderColor: "#39FF9C",
            background: "rgba(10, 32, 24, 0.85)",
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px",
            color: "#39FF9C",
            fontWeight: 700,
            fontSize: 13,
          }}
        >
          <Users size={18} />
          Friend connected nearby! Playing together with{" "}
          {friendsConnected.map((f) => f.username).join(", ")}
        </div>
      )}

      <QRCodeCard code={room.code} />

      {countdownLeft !== null && (
        <div
          className="glass-card hero-card"
          style={{ textAlign: "center", borderColor: "var(--cyan)" }}
        >
          <div style={{ fontSize: 12, color: "var(--mint)", fontWeight: 700 }}>
            GET YOUR GUNS READY
          </div>
          <div className="font-display" style={{ fontSize: 42, color: "var(--cyan)" }}>
            {countdownLeft}
          </div>
        </div>
      )}

      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <strong style={{ fontSize: 15 }}>
          Connected Players ({room.members.length}/{room.maxPlayers})
        </strong>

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
                  {m.role} · {m.connectionStatus}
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

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn" style={{ flex: 1 }} onClick={toggleReady}>
          {me?.isReady ? "Unready" : "Ready"}
        </button>

        {isHost && (
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={startSession}
          >
            <Play size={16} /> Start Shootout
          </button>
        )}

        <button type="button" className="btn btn-danger" onClick={leave}>
          <LogOut size={16} /> Leave
        </button>
      </div>
    </AppShell>
  );
}
