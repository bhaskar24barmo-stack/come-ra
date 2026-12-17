"use client";

import React from "react";
import Link from "next/link";
import { QrCode, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";

export default function FriendsPage() {
  const { activeRoomCode } = useBarmo();

  return (
    <AppShell title="Play With Friends" backHref="/">
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Users size={28} color="#39FF9C" />
        <strong style={{ fontSize: 16 }}>Connect Phones Together</strong>
        <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
          Create a room and let nearby friends scan your QR code. As soon as
          they connect, you&apos;ll get a live alert and can shoot each other
          on camera!
        </p>

        <div style={{ display: "flex", gap: 8 }}>
          <Link href="/rooms/create" className="btn btn-primary" style={{ flex: 1 }}>
            Host Room
          </Link>
          <Link href="/rooms/join" className="btn" style={{ flex: 1 }}>
            <QrCode size={16} /> Scan QR
          </Link>
        </div>

        {activeRoomCode && (
          <Link
            href={`/rooms/${encodeURIComponent(activeRoomCode)}`}
            className="btn btn-sm"
          >
            Return to Active Room ({activeRoomCode})
          </Link>
        )}
      </div>
    </AppShell>
  );
}
