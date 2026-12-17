"use client";

import React, { useState } from "react";
import { Award, Edit3, Save } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";
import { AvatarPreview3D } from "@/components/profile/AvatarPreview3D";
import { ACHIEVEMENTS_CATALOG, AVATAR_COLORS } from "@/lib/game/constants";

export default function ProfilePage() {
  const { profile, achievements, updateProfile, toast } = useBarmo();
  const [editing, setEditing] = useState(false);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [color, setColor] = useState(profile.avatarColor);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (username.trim().length < 2) {
      toast("Username must be at least 2 characters", "error");
      return;
    }
    updateProfile({
      username: username.trim().slice(0, 24),
      bio: bio.trim().slice(0, 80),
      avatarColor: color,
    });
    setEditing(false);
    toast("Operator profile updated", "success");
  };

  return (
    <AppShell
      title="Player Profile"
      backHref="/"
      rightSlot={
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setEditing((v) => !v)}
        >
          <Edit3 size={14} /> {editing ? "Cancel" : "Edit"}
        </button>
      }
    >
      {/* Live 3D Avatar Preview */}
      <AvatarPreview3D
        username={editing ? username : profile.username}
        avatarColor={editing ? color : profile.avatarColor}
        level={profile.level}
      />

      <div className="glass-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h2 style={{ fontSize: 20 }}>{profile.username}</h2>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            #{profile.playerTag} · Level {profile.level}
          </div>
          <div style={{ fontSize: 13, marginTop: 4 }}>{profile.bio}</div>
        </div>
        <span className="badge-pill">100 HP · 50 SHD</span>
      </div>

      {editing && (
        <form
          onSubmit={save}
          className="glass-card"
          style={{ display: "flex", flexDirection: "column", gap: 12 }}
        >
          <label style={{ fontSize: 13 }}>
            <span style={{ color: "var(--muted)" }}>Operator Name</span>
            <input
              className="field-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              maxLength={24}
            />
          </label>
          <label style={{ fontSize: 13 }}>
            <span style={{ color: "var(--muted)" }}>Bio</span>
            <input
              className="field-input"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={80}
            />
          </label>
          <div>
            <span style={{ fontSize: 13, color: "var(--muted)" }}>
              3D Avatar Neon Color
            </span>
            <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    background: c,
                    border: color === c ? "3px solid #fff" : "2px solid transparent",
                    cursor: "pointer",
                  }}
                />
              ))}
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-sm">
            <Save size={14} /> Save Profile
          </button>
        </form>
      )}

      {/* Stats Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div className="glass-card">
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Total Score</div>
          <strong className="font-display" style={{ fontSize: 22 }}>
            {profile.totalScore}
          </strong>
        </div>
        <div className="glass-card">
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Tags Landed</div>
          <strong className="font-display" style={{ fontSize: 22 }}>
            {profile.tagsLanded}
          </strong>
        </div>
        <div className="glass-card">
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Matches Won</div>
          <strong className="font-display" style={{ fontSize: 22 }}>
            {profile.matchesWon}
          </strong>
        </div>
        <div className="glass-card">
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Level</div>
          <strong className="font-display" style={{ fontSize: 22 }}>
            {profile.level}
          </strong>
        </div>
      </div>

      {/* Achievements */}
      <h2 style={{ fontSize: 16 }}>
        <Award size={16} color="#FFB84D" style={{ verticalAlign: "middle", marginRight: 6 }} />
        Achievements ({achievements.length}/{ACHIEVEMENTS_CATALOG.length})
      </h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {ACHIEVEMENTS_CATALOG.map((ach) => {
          const unlocked = achievements.includes(ach.key);
          return (
            <div
              key={ach.key}
              className="glass-card"
              style={{
                opacity: unlocked ? 1 : 0.6,
                borderColor: unlocked ? "var(--mint)" : "var(--line)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <strong>{ach.title}</strong>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  {ach.description}
                </div>
              </div>
              <span className={`badge-pill ${unlocked ? "badge-mint" : ""}`}>
                {unlocked ? "UNLOCKED" : `+${ach.xpReward} XP`}
              </span>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
