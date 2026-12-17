"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { QrCode, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { QRScannerModal } from "@/components/rooms/QRScannerModal";
import type { RoomData } from "@/lib/game/types";

function JoinRoomContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { profile, toast, setActiveRoomCode } = useBarmo();

  const initialCode = params.get("code")?.toUpperCase() || "";
  const defaultRole =
    params.get("role") === "spectator" ? "spectator" : "player";

  const [code, setCode] = useState(initialCode);
  const [role, setRole] = useState<"player" | "spectator">(defaultRole);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [publicRooms, setPublicRooms] = useState<RoomData[]>([]);
  const [joining, setJoining] = useState(false);

  const loadRooms = useCallback(async () => {
    try {
      const res = await fetch("/api/rooms");
      if (res.ok) {
        const data = (await res.json()) as { rooms: RoomData[] };
        setPublicRooms(data.rooms || []);
      }
    } catch {
      // Ignore transient error
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const joinByCode = async (targetCode: string) => {
    const clean = targetCode.trim().toUpperCase();
    if (clean.length < 4) {
      toast("Enter a valid room code", "error");
      return;
    }

    setJoining(true);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(clean)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-barmo-player-id": profile.id,
        },
        body: JSON.stringify({
          action: "join",
          role,
          player: {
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
        toast(data.error || "Could not join room", "error");
        return;
      }

      setActiveRoomCode(data.room.code);
      toast(`Joined ${data.room.name}`, "success");
      router.push(`/rooms/${encodeURIComponent(data.room.code)}`);
    } catch {
      toast("Network error joining room", "error");
    } finally {
      setJoining(false);
    }
  };

  return (
    <>
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <label style={{ fontSize: 13 }}>
          <span style={{ color: "var(--muted)" }}>Room Code</span>
          <input
            className="field-input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="e.g. X7K9P2"
            maxLength={10}
            style={{ letterSpacing: 3, fontWeight: 700, textTransform: "uppercase" }}
          />
        </label>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${role === "player" ? "btn-primary" : ""}`}
            onClick={() => setRole("player")}
          >
            Join as Player
          </button>
          <button
            type="button"
            className={`btn btn-sm ${role === "spectator" ? "btn-primary" : ""}`}
            onClick={() => setRole("spectator")}
          >
            Join as Spectator
          </button>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            disabled={joining}
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={() => void joinByCode(code)}
          >
            {joining ? "Joining..." : "Join Room"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setScannerOpen(true)}
            aria-label="Scan QR invite"
          >
            <QrCode size={18} /> Scan QR
          </button>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ fontSize: 16 }}>Public Active Rooms</h2>
        <button type="button" className="btn btn-sm" onClick={() => void loadRooms()}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {publicRooms.length === 0 ? (
        <div className="glass-card" style={{ textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
          No public rooms open right now. Create one or scan a friend&apos;s private QR invite.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {publicRooms.map((r) => (
            <div
              key={r.code}
              className="glass-card"
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
            >
              <div>
                <strong>{r.name}</strong>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  {r.code} · {r.mode.replace("_", " ")} · {r.members.length}/{r.maxPlayers} players
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void joinByCode(r.code)}
              >
                Join
              </button>
            </div>
          ))}
        </div>
      )}

      {scannerOpen && (
        <QRScannerModal
          onDetected={(scanned) => {
            setScannerOpen(false);
            setCode(scanned);
            void joinByCode(scanned);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </>
  );
}

export default function JoinRoomPage() {
  return (
    <AppShell title="Join Room" backHref="/play">
      <Suspense fallback={<div className="glass-card">Loading...</div>}>
        <JoinRoomContent />
      </Suspense>
    </AppShell>
  );
}
