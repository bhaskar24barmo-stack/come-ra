"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Crosshair,
  Download,
  Play,
  QrCode,
  Radio,
  ShieldCheck,
  Smartphone,
  Users,
  Volume2,
  Zap,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { GunIcon } from "@/components/ar/ReactiveGun";
import { spatialAudio } from "@/lib/ar/audio";
import { initPersonDetector } from "@/lib/ar/personDetector";
import { GUNS, GUN_LIST } from "@/lib/game/constants";

export default function HomePage() {
  const { profile, settings, activeRoomCode, authMode } = useBarmo();
  const favGun = GUNS[profile.favoriteGun || "pistol"];
  const [heroKick, setHeroKick] = useState(false);

  // Quietly warm up MediaPipe WASM worker after initial paint so entering arena is instant
  useEffect(() => {
    const t = setTimeout(() => {
      void initPersonDetector();
    }, 900);
    return () => clearTimeout(t);
  }, []);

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
      {/* Operator Top Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: 2,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
            <span className="badge-pill" style={{ padding: "3px 8px", fontSize: 9.5 }}>
              <Radio size={10} />{" "}
              {authMode === "supabase" ? "LIVE SYNC READY" : "LOCAL ARENA"}
            </span>
          </div>
          <h1 className="font-display" style={{ fontSize: 32, lineHeight: 0.96 }}>
            COME <span style={{ color: "var(--cyan)" }}>RA</span>
          </h1>
        </div>

        <Link
          href="/profile"
          className="tactical-card"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            textDecoration: "none",
            color: "inherit",
            background: "rgba(12, 18, 34, 0.85)",
            border: "1px solid rgba(255,255,255,0.11)",
            padding: "5px 12px 5px 5px",
            borderRadius: 999,
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              fontFamily: "Chakra Petch, sans-serif",
              fontWeight: 700,
              fontSize: 16,
              color: "#04060f",
              background: `linear-gradient(135deg, ${profile.avatarColor}, #00F0FF)`,
              boxShadow: `0 0 18px ${profile.avatarColor}55`,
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

      {/* Active Squad Rejoin */}
      {activeRoomCode && (
        <div
          className="glass-card"
          style={{
            borderColor: "rgba(36, 255, 166, 0.55)",
            background: "linear-gradient(90deg, rgba(10, 34, 24, 0.88), rgba(8, 14, 26, 0.92))",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "11px 14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ShieldCheck size={18} color="#24FFA6" />
            <div>
              <strong style={{ color: "var(--mint)", fontSize: 13 }}>
                SQUAD ACTIVE · {activeRoomCode}
              </strong>
              <div style={{ fontSize: 11, color: "var(--muted)" }}>
                Jump straight back into the lobby
              </div>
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

      {/* Hero Combat Stage */}
      <div
        className="glass-card hero-card"
        style={{
          padding: 18,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="badge-pill badge-mint">
            <Zap size={10} /> CAMERA SIGHT LOCK
          </span>
          <span style={{ fontSize: 10.5, fontWeight: 800, color: "#b6c5e8", letterSpacing: 0.6 }}>
            360° RADAR · 100 HP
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
            <h2 className="font-display" style={{ fontSize: 27, lineHeight: 1.08 }}>
              Real Surroundings.
              <br />
              Instant Combat.
            </h2>
            <p
              style={{
                margin: "7px 0 0",
                fontSize: 12,
                color: "#b7c6eb",
                lineHeight: 1.45,
              }}
            >
              Aim through your live camera, lock onto friends in sight, and drop their HP to zero.
            </p>
          </div>

          <button
            type="button"
            onClick={testFireFavGun}
            aria-label="Test fire equipped gun"
            style={{
              background: "rgba(5, 8, 18, 0.78)",
              border: `1.5px solid ${favGun.color}88`,
              borderRadius: 16,
              padding: "10px 12px",
              cursor: "pointer",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
              color: "#fff",
              transform: heroKick
                ? "translate(7px, -4px) rotate(13deg) scale(1.07)"
                : "none",
              transition: "transform 0.08s ease-out, box-shadow 0.08s ease-out",
              boxShadow: heroKick
                ? `0 0 32px ${favGun.color}`
                : "inset 0 1px 0 rgba(255,255,255,0.08)",
            }}
          >
            <GunIcon gunId={favGun.id} color={favGun.color} width={78} height={46} />
            <span style={{ fontSize: 9, fontWeight: 900, color: favGun.color, letterSpacing: 0.6 }}>
              TEST FIRE
            </span>
          </button>
        </div>

        <Link
          href="/arena/PRACTICE"
          className="btn btn-primary"
          style={{ padding: "14px 18px", fontSize: 15 }}
        >
          <Play size={17} fill="#03060e" /> Deploy Solo Range
        </Link>
      </div>

      {/* Squad Deploy Row */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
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
            <Users size={22} color="#7A5CFF" />
            <span className="badge-pill" style={{ fontSize: 9 }}>2–6 PLAYERS</span>
          </div>
          <strong style={{ fontSize: 15 }}>Host Squad</strong>
          <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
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
            <QrCode size={22} color="#00F0FF" />
            <span className="badge-pill badge-mint" style={{ fontSize: 9 }}>FAST JOIN</span>
          </div>
          <strong style={{ fontSize: 15 }}>Join Squad</strong>
          <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
            Scan QR or enter code
          </span>
        </Link>
      </div>

      {/* Armory Showcase */}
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
          <strong style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
            <Crosshair size={14} color={favGun.color} /> Armory Loadout
          </strong>
          <span style={{ fontSize: 11.5, color: favGun.color, fontWeight: 800 }}>
            <Volume2 size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
            {favGun.name} ›
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 7 }}>
          {GUN_LIST.map((g) => {
            const active = g.id === favGun.id;
            return (
              <div
                key={g.id}
                style={{
                  padding: "8px 4px",
                  borderRadius: 12,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 4,
                  background: active ? `${g.color}1e` : "rgba(255,255,255,0.03)",
                  border: `1px solid ${active ? g.color : "rgba(255,255,255,0.08)"}`,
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
            );
          })}
        </div>
      </Link>

      {/* Native Android App Card */}
      <div
        className="glass-card tactical-card"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "12px 14px",
          borderColor: "rgba(0, 240, 255, 0.3)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Smartphone size={20} color="#00F0FF" />
          <div>
            <strong style={{ fontSize: 13.5 }}>COME RA Android App (APK)</strong>
            <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
              Locked landscape · cached AI vision
            </div>
          </div>
        </div>
        <a
          href="/downloads/come-ra-shooter.apk"
          download="come-ra-shooter.apk"
          className="btn btn-primary btn-sm"
        >
          <Download size={13} /> Install APK
        </a>
      </div>
    </AppShell>
  );
}
