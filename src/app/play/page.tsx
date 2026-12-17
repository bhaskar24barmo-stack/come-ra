"use client";

import React from "react";
import Link from "next/link";
import { Crosshair, Eye, QrCode, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";

export default function PlayPage() {
  return (
    <AppShell title="Play Shooter" backHref="/">
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Crosshair size={24} color="#39FF9C" />
          <div>
            <strong style={{ fontSize: 16 }}>Solo Target Shootout</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Move your phone to aim &amp; test all 4 guns
            </div>
          </div>
        </div>
        <Link href="/arena/PRACTICE" className="btn btn-primary btn-sm">
          Play Solo Now
        </Link>
      </div>

      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Users size={24} color="#6D5BFF" />
          <div>
            <strong style={{ fontSize: 16 }}>Friends Shootout (2–6 Phones)</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Connect phones nearby &amp; battle until 0 HP
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link href="/rooms/create" className="btn btn-primary btn-sm" style={{ flex: 1 }}>
            Create Room
          </Link>
          <Link href="/rooms/join" className="btn btn-sm" style={{ flex: 1 }}>
            <QrCode size={14} /> Join Room
          </Link>
        </div>
      </div>

      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Eye size={24} color="#FF4D8D" />
          <div>
            <strong style={{ fontSize: 16 }}>Watch a Room</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Join an active match as spectator
            </div>
          </div>
        </div>
        <Link href="/rooms/join?role=spectator" className="btn btn-sm">
          Spectate Room
        </Link>
      </div>
    </AppShell>
  );
}
