"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Compass,
  Crosshair,
  PlusCircle,
  QrCode,
  Radio,
  Shield,
  Trophy,
  Zap,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { ACHIEVEMENTS_CATALOG, xpForNextLevel } from "@/lib/game/constants";

export default function HomePage() {
  const { profile, achievements, activeRoomCode, authMode } = useBarmo();
  const [backendStatus, setBackendStatus] = useState<string>("checking...");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: { backendMode?: string }) =>
        setBackendStatus(
          d.backendMode === "supabase-authoritative"
            ? "SUPABASE CLOUD"
            : "LOCAL SERVER DEV"
        )
      )
      .catch(() => setBackendStatus("OFFLINE"));
  }, []);

  const nextXp = xpForNextLevel(profile.level);
  const xpPct = Math.min(100, Math.round((profile.xp / nextXp) * 100));

  return (
    <AppShell>
      {/* Top Operator Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div>
          <span className="badge-pill" style={{ marginBottom: 6 }}>
            <Radio size={11} /> BARMO AR · {backendStatus}
          </span>
          <h1 style={{ fontSize: 28, letterSpacing: 1 }}>
            {profile.username}
          </h1>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            #{profile.playerTag} ·{" "}
            {authMode === "supabase" ? "Cloud Synced" : "Local Operator"}
          </div>
        </div>
        <Link
          href="/profile"
          style={{
            width: 52,
            height: 52,
            borderRadius: "50%",
            display: "grid",
            placeItems: "center",
            fontFamily: "Chakra Petch, sans-serif",
            fontWeight: 700,
            fontSize: 22,
            color: "#050810",
            textDecoration: "none",
            background: `linear-gradient(135deg, ${profile.avatarColor}, #00E5FF)`,
            boxShadow: `0 0 22px ${profile.avatarColor}66`,
          }}
        >
          {profile.username[0]?.toUpperCase() || "O"}
        </Link>
      </div>

      {/* Reconnect Banner if user has an active room */}
      {activeRoomCode && (
        <div
          className="glass-card"
          style={{
            borderColor: "var(--mint)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div>
            <strong style={{ color: "var(--mint)", fontSize: 13 }}>
              Active Room Session: {activeRoomCode}
            </strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Reconnect to your multiplayer lobby or AR match
            </div>
          </div>
          <Link
            href={`/rooms/${encodeURIComponent(activeRoomCode)}`}
            className="btn btn-primary btn-sm"
          >
            Rejoin
          </Link>
        </div>
      )}

      {/* Level & XP Hero Card */}
      <div className="glass-card hero-card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            marginBottom: 8,
          }}
        >
          <span className="font-display" style={{ fontSize: 22, fontWeight: 700 }}>
            LEVEL {profile.level}
          </span>
          <span style={{ fontSize: 13, color: "var(--muted)" }}>
            {profile.xp} / {nextXp} XP
          </span>
        </div>
        <div
          style={{
            height: 10,
            borderRadius: 99,
            background: "rgba(255,255,255,0.12)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${xpPct}%`,
              height: "100%",
              background: "linear-gradient(90deg, var(--purple), var(--cyan))",
              boxShadow: "0 0 12px var(--cyan)",
              transition: "width 0.35s ease",
            }}
          />
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: 12,
            fontSize: 12,
            color: "var(--muted)",
          }}
        >
          <span>Score: {profile.totalScore}</span>
          <span>Tags: {profile.tagsLanded}</span>
          <span>Wins: {profile.matchesWon}</span>
        </div>
      </div>

      {/* Primary Action Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <Link
          href="/play"
          className="glass-card"
          style={{
            textDecoration: "none",
            color: "inherit",
            borderColor: "rgba(0, 229, 255, 0.35)",
          }}
        >
          <Crosshair size={24} color="#00E5FF" style={{ marginBottom: 8 }} />
          <div style={{ fontWeight: 700, fontSize: 15 }}>Play AR</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            4 Game Modes
          </div>
        </Link>

        <Link
          href="/rooms/create"
          className="glass-card"
          style={{ textDecoration: "none", color: "inherit" }}
        >
          <PlusCircle size={24} color="#7C5CFF" style={{ marginBottom: 8 }} />
          <div style={{ fontWeight: 700, fontSize: 15 }}>Create Room</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            Up to 6 players + QR
          </div>
        </Link>

        <Link
          href="/rooms/join"
          className="glass-card"
          style={{ textDecoration: "none", color: "inherit" }}
        >
          <QrCode size={24} color="#A3FFCB" style={{ marginBottom: 8 }} />
          <div style={{ fontWeight: 700, fontSize: 15 }}>Join Room</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            Scan QR or Enter Code
          </div>
        </Link>

        <Link
          href="/arena/PRACTICE"
          className="glass-card"
          style={{ textDecoration: "none", color: "inherit" }}
        >
          <Compass size={24} color="#FFB84D" style={{ marginBottom: 8 }} />
          <div style={{ fontWeight: 700, fontSize: 15 }}>Practice AR</div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            Test Camera & Pulses
          </div>
        </Link>
      </div>

      {/* Combat Mechanics Overview */}
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <strong style={{ fontSize: 15 }}>Real-World AR Energy Tag</strong>
          <span className="badge-pill badge-mint">SAFE DIGITAL AVATARS</span>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
          Meet friends outdoors, calibrate your shared floor origin, and tag
          each other&apos;s holographic avatars using server-validated energy pulses.
        </p>
        <div style={{ display: "flex", gap: 12, fontSize: 12, color: "var(--cyan)" }}>
          <span>
            <Shield size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
            100 HP + 50 Shield
          </span>
          <span>
            <Zap size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
            100 Energy Meter
          </span>
        </div>
      </div>

      {/* Achievements Summary */}
      <Link
        href="/profile"
        className="glass-card"
        style={{ textDecoration: "none", color: "inherit" }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 8,
          }}
        >
          <span style={{ fontWeight: 700 }}>
            <Trophy size={15} color="#FFB84D" style={{ verticalAlign: "middle", marginRight: 6 }} />
            Achievements
          </span>
          <span style={{ fontSize: 13, color: "var(--cyan)" }}>
            {achievements.length} / {ACHIEVEMENTS_CATALOG.length} ›
          </span>
        </div>
        <div
          style={{
            height: 8,
            borderRadius: 99,
            background: "rgba(255,255,255,0.1)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${(achievements.length / ACHIEVEMENTS_CATALOG.length) * 100}%`,
              height: "100%",
              background: "linear-gradient(90deg, #FFB84D, #A3FFCB)",
            }}
          />
        </div>
      </Link>
    </AppShell>
  );
}
