"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { MAX_ROOM_PLAYERS } from "@/lib/game/constants";
import type { RoomData } from "@/lib/game/types";

export default function CreateRoomPage() {
  const router = useRouter();
  const { profile, toast, setActiveRoomCode } = useBarmo();

  const [name, setName] = useState(`${profile.username}'s Shootout`);
  const [maxPlayers, setMaxPlayers] = useState<number>(MAX_ROOM_PLAYERS);
  const [isPrivate, setIsPrivate] = useState<boolean>(true);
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
          mode: "private_multiplayer",
          isPrivate,
          maxPlayers,
          host: {
            playerId: profile.id,
            username: profile.username,
            playerTag: profile.playerTag,
            avatarColor: profile.avatarColor,
          },
        }),
      });

      const data = (await res.json()) as { room?: RoomData; error?: string };
      if (!res.ok || !data.room) {
        toast(data.error || "Failed to create room", "error");
        return;
      }

      setActiveRoomCode(data.room.code);
      toast(`Room ${data.room.code} ready!`, "success");
      router.push(`/rooms/${encodeURIComponent(data.room.code)}`);
    } catch {
      toast("Network error while creating room", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell title="Host Friends" backHref="/">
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
                Friends join via QR code or room code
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
          {loading ? "Creating..." : "Create Room & Show QR"}
        </button>
      </form>
    </AppShell>
  );
}
