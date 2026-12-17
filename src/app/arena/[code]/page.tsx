"use client";

import React, { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ARViewport } from "@/components/ar/ARViewport";
import { useBarmo } from "@/components/BarmoProvider";
import type { RoomData } from "@/lib/game/types";

export default function ArenaPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const upperCode = code.toUpperCase();
  const router = useRouter();
  const { profile, toast } = useBarmo();

  const [room, setRoom] = useState<RoomData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      try {
        // Instant Solo Shootout vs 3 moving targets
        if (upperCode === "PRACTICE" || upperCode === "SOLO") {
          const createRes = await fetch("/api/rooms", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-barmo-player-id": profile.id,
            },
            body: JSON.stringify({
              name: "Solo Shootout",
              mode: "practice",
              isPrivate: true,
              maxPlayers: 2,
              host: {
                playerId: profile.id,
                username: profile.username,
                playerTag: profile.playerTag,
                avatarColor: profile.avatarColor,
              },
            }),
          });
          const created = (await createRes.json()) as { room?: RoomData };
          if (!createRes.ok || !created.room) {
            throw new Error("Could not start solo match.");
          }

          await fetch(`/api/rooms/${encodeURIComponent(created.room.code)}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "x-barmo-player-id": profile.id,
            },
            body: JSON.stringify({ action: "rematch", playerId: profile.id }),
          });

          const readyRes = await fetch(
            `/api/rooms/${encodeURIComponent(created.room.code)}`
          );
          const readyData = (await readyRes.json()) as { room: RoomData };
          if (active) setRoom(readyData.room);
          return;
        }

        const res = await fetch(`/api/rooms/${encodeURIComponent(upperCode)}`);
        if (!res.ok) {
          throw new Error(`Room ${upperCode} not found.`);
        }
        const data = (await res.json()) as { room: RoomData };
        let current = data.room;

        if (!current.members.some((m) => m.playerId === profile.id)) {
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
            current = ((await joinRes.json()) as { room: RoomData }).room;
          }
        }

        if (!current.activeMatch && current.hostId === profile.id) {
          const startRes = await fetch(
            `/api/rooms/${encodeURIComponent(upperCode)}`,
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "x-barmo-player-id": profile.id,
              },
              body: JSON.stringify({ action: "rematch", playerId: profile.id }),
            }
          );
          if (startRes.ok) {
            current = ((await startRes.json()) as { room: RoomData }).room;
          }
        }

        if (active) setRoom(current);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Arena load failed.";
        if (active) {
          setError(msg);
          toast(msg, "error");
        }
      }
    };

    void bootstrap();

    return () => {
      active = false;
    };
  }, [upperCode, profile, toast]);

  if (error) {
    return (
      <div className="app-frame" style={{ justifyContent: "center", padding: 24 }}>
        <div className="glass-card" style={{ textAlign: "center", display: "flex", flexDirection: "column", gap: 12 }}>
          <h2>Room Unavailable</h2>
          <p style={{ margin: 0, color: "var(--muted)" }}>{error}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => router.push("/")}
          >
            Back Home
          </button>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="app-frame" style={{ justifyContent: "center", padding: 24 }}>
        <div className="glass-card" style={{ textAlign: "center" }}>
          Loading Shooter...
        </div>
      </div>
    );
  }

  return (
    <ARViewport
      initialRoom={room}
      onExit={() => {
        if (upperCode === "PRACTICE" || upperCode === "SOLO") {
          router.push("/");
        } else {
          router.push(`/rooms/${encodeURIComponent(room.code)}`);
        }
      }}
    />
  );
}
