"use client";

import React, { useEffect, useState } from "react";
import { LogOut, ShieldCheck, Smartphone, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import {
  detectARCapabilities,
  type ARCompatibilityReport,
} from "@/lib/ar/capabilities";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { GraphicsQuality } from "@/lib/game/types";

export default function SettingsPage() {
  const {
    settings,
    updateSettings,
    authMode,
    supabaseUserEmail,
    refreshSupabaseSession,
    signOutSupabase,
    toast,
  } = useBarmo();

  const [compat, setCompat] = useState<ARCompatibilityReport | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    void detectARCapabilities().then(setCompat);
  }, []);

  const handleSignIn = async (isSignUp: boolean) => {
    const sb = getSupabaseBrowserClient();
    if (!sb) return;
    if (!email || password.length < 6) {
      toast("Enter email and 6+ character password", "error");
      return;
    }
    setAuthBusy(true);
    try {
      const res = isSignUp
        ? await sb.auth.signUp({ email, password })
        : await sb.auth.signInWithPassword({ email, password });
      if (res.error) {
        toast(res.error.message, "error");
        return;
      }
      await refreshSupabaseSession();
      toast(
        isSignUp
          ? "Account created! Check email if confirmation is enabled."
          : "Signed in with Supabase Auth!",
        "success"
      );
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <AppShell title="Settings" backHref="/">
      {/* Supabase Account Section */}
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong>
            <ShieldCheck size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />
            Supabase Authentication
          </strong>
          <span className={`badge-pill ${authMode === "supabase" ? "badge-mint" : "badge-amber"}`}>
            {authMode === "supabase" ? "CONNECTED" : "LOCAL MODE"}
          </span>
        </div>

        {authMode === "supabase" ? (
          supabaseUserEmail ? (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 13 }}>Signed in as {supabaseUserEmail}</span>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => void signOutSupabase()}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input
                className="field-input"
                type="email"
                placeholder="operator@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <input
                className="field-input"
                type="password"
                placeholder="Password (6+ chars)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  disabled={authBusy}
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => void handleSignIn(false)}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => void handleSignIn(true)}
                >
                  Create Account
                </button>
              </div>
            </div>
          )
        ) : (
          <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>
            Add Supabase keys in <code>.env.local</code> to enable cloud sign-in.
          </p>
        )}
      </div>

      {/* Audio, Haptics & Graphics */}
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <strong>
              <Volume2 size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
              Spatial Sound Effects
            </strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Web Audio pulse & directional hit cues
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
            <strong>Haptic Feedback</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Vibration alerts on tag hits (mobile)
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

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <strong>Reduced Motion</strong>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Minimize UI transitions
            </div>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${settings.reducedMotion ? "btn-primary" : ""}`}
            onClick={() => updateSettings({ reducedMotion: !settings.reducedMotion })}
          >
            {settings.reducedMotion ? "On" : "Off"}
          </button>
        </div>

        <div>
          <div style={{ fontSize: 13, marginBottom: 6 }}>
            <strong>3D Graphics & Battery Quality</strong>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {(["Low", "Medium", "High"] as GraphicsQuality[]).map((q) => (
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

      {/* AR Device Compatibility Diagnostics */}
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <strong>
          <Smartphone size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
          AR Device Compatibility Check
        </strong>
        {compat ? (
          <div style={{ fontSize: 12, color: "var(--muted)", display: "flex", flexDirection: "column", gap: 4 }}>
            <div>Platform: {compat.platformHint.toUpperCase()}</div>
            <div>HTTPS / Secure Context: {compat.secureContext ? "Yes" : "No"}</div>
            <div>Camera API (getUserMedia): {compat.hasCameraApi ? "Available" : "Unavailable"}</div>
            <div>WebXR immersive-ar: {compat.supportsImmersiveAR ? "Supported" : "Unsupported"}</div>
            <div>WebGL2 / 3D Rendering: {compat.hasWebGL2 ? "Supported" : "Unavailable"}</div>
            <div style={{ color: "var(--cyan)", marginTop: 4 }}>{compat.summary}</div>
            <div>{compat.nativePathNote}</div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Running diagnostics...</div>
        )}
      </div>
    </AppShell>
  );
}
