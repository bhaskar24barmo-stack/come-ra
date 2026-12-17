"use client";

import React from "react";
import Link from "next/link";
import { Crosshair, Download, Play, QrCode, Smartphone, Users, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { GUNS, GUN_LIST } from "@/lib/game/constants";

export default function HomePage() {
  const { profile, activeRoomCode } = useBarmo();
  const favGun = GUNS[profile.favoriteGun || "pistol"];

  return (
    <AppShell>
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: 4,
        }}
      >
        <div>
          <span className="badge-pill" style={{ marginBottom: 6 }}>
            <Crosshair size={11} /> CAMERA SHOOTER
          </span>
          <h1 className="font-display" style={{ fontSize: 32, lineHeight: 1 }}>
            COME <span style={{ color: "var(--cyan)" }}>RA</span>
          </h1>
        </div>

        <Link
          href="/profile"
          style={{
            width: 48,
            height: 48,
            borderRadius: "50%",
            display: "grid",
            placeItems: "center",
            fontFamily: "Chakra Petch, sans-serif",
            fontWeight: 700,
            fontSize: 20,
            color: "#04060f",
            textDecoration: "none",
            background: `linear-gradient(135deg, ${profile.avatarColor}, #00F0FF)`,
            boxShadow: `0 0 24px ${profile.avatarColor}66`,
          }}
        >
          {profile.username[0]?.toUpperCase() || "S"}
        </Link>
      </div>

      {/* Active Room Rejoin */}
      {activeRoomCode && (
        <div
          className="glass-card"
          style={{
            borderColor: "var(--mint)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
          }}
        >
          <div>
            <strong style={{ color: "var(--mint)", fontSize: 13 }}>
              Connected Room: {activeRoomCode}
            </strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Rejoin friends right away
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

      {/* Instant Play Hero */}
      <div
        className="glass-card hero-card"
        style={{
          padding: 22,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="badge-pill badge-mint">PLAY &amp; WIN</span>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>
            100 HP · 4 Guns
          </span>
        </div>

        <h2 className="font-display" style={{ fontSize: 28, lineHeight: 1.15 }}>
          Move your phone.
          <br />
          Shoot &amp; win!
        </h2>

        <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
          Spot nearby friends on your camera, pick your gun, drop their HP bar
          to zero, and be the last shooter standing.
        </p>

        <Link
          href="/arena/PRACTICE"
          className="btn btn-primary"
          style={{ padding: "15px 18px", fontSize: 16 }}
        >
          <Play size={18} fill="#04060f" /> Shoot Solo Now
        </Link>
      </div>

      {/* Play With Friends */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Link
          href="/rooms/create"
          className="glass-card"
          style={{
            textDecoration: "none",
            color: "inherit",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <Users size={24} color="#6D5BFF" />
          <strong style={{ fontSize: 15 }}>Play With Friends</strong>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>
            Create room + QR
          </span>
        </Link>

        <Link
          href="/rooms/join"
          className="glass-card"
          style={{
            textDecoration: "none",
            color: "inherit",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <QrCode size={24} color="#00F0FF" />
          <strong style={{ fontSize: 15 }}>Join Friend</strong>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>
            Scan QR or code
          </span>
        </Link>
      </div>

      {/* Gun Arsenal Preview */}
      <Link
        href="/profile"
        className="glass-card"
        style={{
          textDecoration: "none",
          color: "inherit",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong style={{ fontSize: 15 }}>
            <Volume2 size={15} color={favGun.color} style={{ verticalAlign: "middle", marginRight: 6 }} />
            4 Guns Ready
          </strong>
          <span style={{ fontSize: 12, color: favGun.color, fontWeight: 700 }}>
            Equipped: {favGun.name} ›
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
          {GUN_LIST.map((g) => (
            <div
              key={g.id}
              style={{
                padding: "8px 6px",
                borderRadius: 12,
                textAlign: "center",
                background:
                  g.id === favGun.id ? `${g.color}22` : "rgba(255,255,255,0.04)",
                border: `1px solid ${
                  g.id === favGun.id ? g.color : "rgba(255,255,255,0.08)"
                }`,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800 }}>
                {g.name.split(" ")[1] || g.name}
              </div>
              <div style={{ fontSize: 10, color: g.color }}>{g.damage} DMG</div>
            </div>
          ))}
        </div>
      </Link>

      {/* Direct Android APK Download */}
      <div
        className="glass-card"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          borderColor: "rgba(0, 240, 255, 0.35)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Smartphone size={22} color="#00F0FF" />
          <div>
            <strong style={{ fontSize: 14 }}>Android APK (v1.1)</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Install horizontal shooter app
            </div>
          </div>
        </div>
        <a
          href="/downloads/come-ra-shooter.apk"
          download="come-ra-shooter.apk"
          className="btn btn-primary btn-sm"
        >
          <Download size={14} /> Get APK
        </a>
      </div>
    </AppShell>
  );
}
