"use client";

import React, { useState } from "react";
import { Save, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { GunIcon } from "@/components/ar/ReactiveGun";
import { GUN_LIST, PLAYER_COLORS } from "@/lib/game/constants";
import { spatialAudio } from "@/lib/ar/audio";
import type { GunId } from "@/lib/game/types";

export default function ProfilePage() {
  const { profile, settings, updateProfile, toast } = useBarmo();
  const [username, setUsername] = useState(profile.username);
  const [color, setColor] = useState(profile.avatarColor);
  const [favoriteGun, setFavoriteGun] = useState<GunId>(
    profile.favoriteGun || "pistol"
  );
  const [firingGunId, setFiringGunId] = useState<GunId | null>(null);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (username.trim().length < 2) {
      toast("Name needs at least 2 characters", "error");
      return;
    }
    updateProfile({
      username: username.trim().slice(0, 24),
      avatarColor: color,
      favoriteGun,
    });
    toast("Shooter loadout saved!", "success");
  };

  return (
    <AppShell title="Guns & Loadout" backHref="/">
      <form
        onSubmit={save}
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
      >
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label style={{ fontSize: 13 }}>
            <span style={{ color: "var(--muted)" }}>Your Callsign</span>
            <input
              className="field-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              maxLength={24}
            />
          </label>

          <div>
            <span style={{ fontSize: 13, color: "var(--muted)" }}>
              Surroundings Ring Color
            </span>
            <div style={{ display: "flex", gap: 12, marginTop: 10 }}>
              {PLAYER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: "50%",
                    background: c,
                    border: color === c ? "3px solid #fff" : "2px solid transparent",
                    cursor: "pointer",
                    boxShadow: color === c ? `0 0 16px ${c}` : "none",
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        <h2 style={{ fontSize: 16 }}>Starting Weapon (Tap to Test Sound)</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {GUN_LIST.map((g) => {
            const active = favoriteGun === g.id;
            const kicking = firingGunId === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  spatialAudio.unlock();
                  setFavoriteGun(g.id);
                  setFiringGunId(g.id);
                  setTimeout(() => setFiringGunId(null), 160);
                  spatialAudio.playGunShot({
                    gunId: g.id,
                    enabled: settings.soundEnabled,
                    volume: settings.volume,
                  });
                }}
                className="glass-card tactical-card"
                style={{
                  textAlign: "left",
                  cursor: "pointer",
                  color: "inherit",
                  borderColor: active ? g.color : "var(--line)",
                  background: active ? `${g.color}18` : "var(--glass)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div
                      style={{
                        transform: kicking ? "translate(5px, -3px) rotate(12deg)" : "none",
                        transition: "transform 0.08s ease-out",
                      }}
                    >
                      <GunIcon gunId={g.id} color={g.color} width={60} height={36} />
                    </div>
                    <div>
                      <strong style={{ fontSize: 15, color: active ? g.color : "#fff" }}>
                        {g.name}
                      </strong>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        {g.damage} DMG · {g.magSize} Ammo · {g.maxRange}m
                      </div>
                    </div>
                  </div>
                  <span className="badge-pill" style={{ borderColor: g.color, color: g.color }}>
                    <Volume2 size={12} /> {g.tag}
                  </span>
                </div>

                {/* Weapon Stat Bars */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  {[
                    { label: "DMG", pct: Math.min(100, (g.damage / 75) * 100) },
                    { label: "MAG", pct: Math.min(100, (g.magSize / 28) * 100) },
                    { label: "RNG", pct: Math.min(100, (g.maxRange / 45) * 100) },
                  ].map((stat) => (
                    <div key={stat.label}>
                      <div style={{ fontSize: 9, fontWeight: 800, color: "var(--muted)" }}>
                        {stat.label}
                      </div>
                      <div
                        style={{
                          height: 4,
                          borderRadius: 9,
                          background: "rgba(255,255,255,0.12)",
                          marginTop: 3,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${stat.pct}%`,
                            height: "100%",
                            background: g.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        <button type="submit" className="btn btn-primary">
          <Save size={16} /> Save Loadout
        </button>
      </form>
    </AppShell>
  );
}
