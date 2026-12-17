"use client";

import React from "react";
import { Download, LogOut, ShieldCheck, Smartphone, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import type { GraphicsQuality } from "@/lib/game/types";

export default function SettingsPage() {
  const {
    settings,
    updateSettings,
    authMode,
    supabaseUserEmail,
    signOutSupabase,
  } = useBarmo();

  return (
    <AppShell title="Settings" backHref="/">
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <strong>
              <Volume2 size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
              Gun Sound Effects
            </strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Unique gunfire audio for each weapon
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${settings.soundEnabled ? "btn-primary" : ""}`}
            onClick={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
          >
            {settings.soundEnabled ? "On" : "Off"}
          </button>
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
            <span style={{ color: "var(--muted)" }}>Volume</span>
            <strong>{settings.volume}%</strong>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={settings.volume}
            onChange={(e) => updateSettings({ volume: Number(e.target.value) })}
            style={{ width: "100%", marginTop: 6 }}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <strong>Vibration Recoil</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Phone haptics on every shot &amp; hit
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${settings.hapticsEnabled ? "btn-primary" : ""}`}
            onClick={() => updateSettings({ hapticsEnabled: !settings.hapticsEnabled })}
          >
            {settings.hapticsEnabled ? "On" : "Off"}
          </button>
        </div>

        <div>
          <div style={{ fontSize: 13, marginBottom: 6 }}>
            <strong>Render Quality</strong>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {(["Smooth", "Ultra"] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                type="button"
                className={`btn btn-sm ${settings.quality === q ? "btn-primary" : ""}`}
                onClick={() => updateSettings({ quality: q })}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <ShieldCheck size={16} color="#39FF9C" />
          <span style={{ fontSize: 13 }}>
            Multiplayer Backend:{" "}
            <strong>{authMode === "supabase" ? "Supabase Live" : "Local"}</strong>
          </span>
        </div>
        {supabaseUserEmail && (
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => void signOutSupabase()}
          >
            <LogOut size={13} /> Sign Out
          </button>
        )}
      </div>

      <div
        className="glass-card"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          borderColor: "rgba(0, 240, 255, 0.35)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Smartphone size={20} color="#00F0FF" />
          <div>
            <strong style={{ fontSize: 14 }}>Android App (APK v1.1)</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Horizontal camera shooter wrapper
            </div>
          </div>
        </div>
        <a
          href="/downloads/come-ra-shooter.apk"
          download="come-ra-shooter.apk"
          className="btn btn-primary btn-sm"
        >
          <Download size={14} /> Download
        </a>
      </div>
    </AppShell>
  );
}
