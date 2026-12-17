"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Crosshair,
  Download,
  Flame,
  Play,
  QrCode,
  Smartphone,
  Users,
  Volume2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { GunIcon } from "@/components/ar/ReactiveGun";
import { spatialAudio } from "@/lib/ar/audio";
import { GUNS, GUN_LIST } from "@/lib/game/constants";

export default function HomePage() {
  const { profile, settings, activeRoomCode } = useBarmo();
  const favGun = GUNS[profile.favoriteGun || "pistol"];
  const [heroKick, setHeroKick] = useState(false);

  const testFireFavGun = () => {
    spatialAudio.unlock();
    spatialAudio.playGunShot({
      gunId: favGun.id,
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
    spatialAudio.triggerHaptic(36, settings.hapticsEnabled);
    setHeroKick(true);
    setTimeout(() => setHeroKick(false), 160);
  };

  return (
    <AppShell>
      {/* Tactical Top Header */}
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
            <Crosshair size={11} /> LIVE CAMERA SHOOTER
          </span>
          <h1 className="font-display" style={{ fontSize: 34, lineHeight: 1 }}>
            COME <span style={{ color: "var(--cyan)" }}>RA</span>
          </h1>
        </div>

        <Link
          href="/profile"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            textDecoration: "none",
            color: "inherit",
            background: "rgba(13, 18, 34, 0.72)",
            border: "1px solid var(--line)",
            padding: "5px 12px 5px 6px",
            borderRadius: 999,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              fontFamily: "Chakra Petch, sans-serif",
              fontWeight: 700,
              fontSize: 17,
              color: "#04060f",
              background: `linear-gradient(135deg, ${profile.avatarColor}, #00F0FF)`,
              boxShadow: `0 0 18px ${profile.avatarColor}66`,
            }}
          >
            {profile.username[0]?.toUpperCase() || "S"}
          </div>
          <div style={{ lineHeight: 1.15 }}>
            <div style={{ fontSize: 12, fontWeight: 800 }}>{profile.username}</div>
            <div style={{ fontSize: 10, color: "var(--cyan)", fontWeight: 700 }}>
              {profile.playerTag}
            </div>
          </div>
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

      {/* Hero Stage with Live Gun Preview & Test Fire */}
      <div
        className="glass-card hero-card"
        style={{
          padding: 20,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="badge-pill badge-mint">
            <Flame size={11} /> READY TO SHOOT
          </span>
          <span style={{ fontSize: 11, fontWeight: 800, color: "#d6e0f8" }}>
            100 HP · CAMERA LOCK · 360° RING
          </span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ flex: 1 }}>
            <h2 className="font-display" style={{ fontSize: 27, lineHeight: 1.1 }}>
              Spot friends.
              <br />
              Pull trigger!
            </h2>
            <p
              style={{
                margin: "8px 0 0",
                fontSize: 12,
                color: "#c5d1ef",
                lineHeight: 1.45,
              }}
            >
              Aim your camera directly at friends nearby to lock &amp; drop their HP to 0.
            </p>
          </div>

          <button
            type="button"
            onClick={testFireFavGun}
            aria-label="Test fire equipped gun"
            style={{
              background: "rgba(5, 8, 18, 0.72)",
              border: `1.5px solid ${favGun.color}88`,
              borderRadius: 18,
              padding: "10px 12px",
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
              color: "#fff",
              transform: heroKick ? "translate(6px, -4px) rotate(12deg) scale(1.06)" : "none",
              transition: "transform 0.08s ease-out",
              boxShadow: heroKick ? `0 0 28px ${favGun.color}` : "none",
            }}
          >
            <GunIcon gunId={favGun.id} color={favGun.color} width={76} height={46} />
            <span style={{ fontSize: 9, fontWeight: 900, color: favGun.color }}>
              TAP TO TEST FIRE
            </span>
          </button>
        </div>

        <Link
          href="/arena/PRACTICE"
          className="btn btn-primary"
          style={{ padding: "14px 18px", fontSize: 16 }}
        >
          <Play size={18} fill="#04060f" /> Shoot Solo Range
        </Link>
      </div>

      {/* Play With Friends */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Link
          href="/rooms/create"
          className="glass-card tactical-card"
          style={{
            textDecoration: "none",
            color: "inherit",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Users size={24} color="#6D5BFF" />
            <span className="badge-pill" style={{ fontSize: 9 }}>2–6 PHONES</span>
          </div>
          <strong style={{ fontSize: 15 }}>Host Friends</strong>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>
            Create room + QR invite
          </span>
        </Link>

        <Link
          href="/rooms/join"
          className="glass-card tactical-card"
          style={{
            textDecoration: "none",
            color: "inherit",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <QrCode size={24} color="#00F0FF" />
            <span className="badge-pill badge-mint" style={{ fontSize: 9 }}>INSTANT</span>
          </div>
          <strong style={{ fontSize: 15 }}>Join Friend</strong>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>
            Scan QR or room code
          </span>
        </Link>
      </div>

      {/* Gun Arsenal Preview */}
      <Link
        href="/profile"
        className="glass-card tactical-card"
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
            <Volume2
              size={15}
              color={favGun.color}
              style={{ verticalAlign: "middle", marginRight: 6 }}
            />
            Weapon Loadout
          </strong>
          <span style={{ fontSize: 12, color: favGun.color, fontWeight: 800 }}>
            {favGun.name} ›
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 7 }}>
          {GUN_LIST.map((g) => (
            <div
              key={g.id}
              style={{
                padding: "8px 4px",
                borderRadius: 14,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 4,
                background:
                  g.id === favGun.id ? `${g.color}22` : "rgba(255,255,255,0.04)",
                border: `1.5px solid ${
                  g.id === favGun.id ? g.color : "rgba(255,255,255,0.08)"
                }`,
              }}
            >
              <GunIcon gunId={g.id} color={g.color} width={44} height={26} />
              <div style={{ fontSize: 10, fontWeight: 800 }}>
                {g.name.split(" ")[1] || g.name}
              </div>
              <div style={{ fontSize: 9, fontWeight: 700, color: g.color }}>
                {g.damage} DMG
              </div>
            </div>
          ))}
        </div>
      </Link>

      {/* Direct Android APK Download */}
      <div
        className="glass-card tactical-card"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          borderColor: "rgba(0, 240, 255, 0.38)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Smartphone size={22} color="#00F0FF" />
          <div>
            <strong style={{ fontSize: 14 }}>Android APK (v1.7)</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Horizontal camera shooter app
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
