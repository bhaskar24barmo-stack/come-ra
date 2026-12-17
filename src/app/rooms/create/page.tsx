"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { MAX_ROOM_PLAYERS } from "@/lib/game/constants";
import type { GameMode, RoomData } from "@/lib/game/types";

function CreateRoomForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { profile, toast, setActiveRoomCode, unlockAchievement } = useBarmo();

  const initialMode =
    params.get("mode") === "free_explore"
      ? "free_explore"
      : "private_multiplayer";

  const [name, setName] = useState(`${profile.username}'s Arena`);
  const [mode, setMode] = useState<GameMode>(initialMode);
  const [maxPlayers, setMaxPlayers] = useState<number>(MAX_ROOM_PLAYERS);
  const [isPrivate, setIsPrivate] = useState<boolean>(true);
  const [anchorLabel, setAnchorLabel] = useState("Park Center Marker");
  const [loading, setLoading] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast("Room name must be at least 2 characters", "error");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-barmo-player-id": profile.id,
        },
        body: JSON.stringify({
          name: name.trim(),
          mode,
          isPrivate,
          maxPlayers,
          anchorLabel,
          host: {
            playerId: profile.id,
            username: profile.username,
            playerTag: profile.playerTag,
            avatarColor: profile.avatarColor,
            level: profile.level,
          },
        }),
      });

      const data = (await res.json()) as { room?: RoomData; error?: string };
      if (!res.ok || !data.room) {
        toast(data.error || "Failed to create room", "error");
        return;
      }

      setActiveRoomCode(data.room.code);
      unlockAchievement("room_host");
      toast(`Room ${data.room.code} created!`, "success");
      router.push(`/rooms/${encodeURIComponent(data.room.code)}`);
    } catch {
      toast("Network error while creating room", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleCreate}
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
    >
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <label style={{ fontSize: 13 }}>
          <span style={{ color: "var(--muted)" }}>Room Name</span>
          <input
            className="field-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            required
          />
        </label>

        <div>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>Game Mode</span>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${
                mode === "private_multiplayer" ? "btn-primary" : ""
              }`}
              onClick={() => setMode("private_multiplayer")}
            >
              Energy-Tag Match
            </button>
            <button
              type="button"
              className={`btn btn-sm ${
                mode === "free_explore" ? "btn-primary" : ""
              }`}
              onClick={() => setMode("free_explore")}
            >
              Free Explore
            </button>
          </div>
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
            <span style={{ color: "var(--muted)" }}>Max Players (up to 6)</span>
            <strong>{maxPlayers}</strong>
          </div>
          <input
            type="range"
            min={2}
            max={6}
            value={maxPlayers}
            onChange={(e) => setMaxPlayers(Number(e.target.value))}
            style={{ width: "100%", marginTop: 8 }}
          />
        </div>

        <label style={{ fontSize: 13 }}>
          <span style={{ color: "var(--muted)" }}>Shared Spatial Reference Point</span>
          <input
            className="field-input"
            value={anchorLabel}
            onChange={(e) => setAnchorLabel(e.target.value)}
            placeholder="e.g., North Gate Bench"
          />
        </label>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 4,
          }}
        >
          <div>
            <strong style={{ fontSize: 14 }}>Private Room</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Invite friends via unique code or QR scan
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${isPrivate ? "btn-primary" : ""}`}
            onClick={() => setIsPrivate((v) => !v)}
          >
            {isPrivate ? "Private" : "Public"}
          </button>
        </div>
      </div>

      <button type="submit" disabled={loading} className="btn btn-primary">
        {loading ? "Creating Room..." : "Create Room & Generate QR Invite"}
      </button>
    </form>
  );
}

export default function CreateRoomPage() {
  return (
    <AppShell title="Create Room" backHref="/play">
      <Suspense fallback={<div className="glass-card">Loading...</div>}>
        <CreateRoomForm />
      </Suspense>
    </AppShell>
  );
}
