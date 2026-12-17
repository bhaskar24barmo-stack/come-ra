"use client";

import React, { useState } from "react";
import { UserPlus, Check, X, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useBarmo } from "@/components/BarmoProvider";

export default function FriendsPage() {
  const {
    friends,
    activeRoomCode,
    addFriendByTag,
    acceptFriend,
    removeFriend,
    toast,
  } = useBarmo();
  const [tagInput, setTagInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addFriendByTag(tagInput);
    if (!res.ok) {
      setError(res.error || "Invalid tag");
      return;
    }
    setError(null);
    setTagInput("");
  };

  const inviteFriend = async (username: string) => {
    if (!activeRoomCode) {
      toast("Create or join a room first to invite friends", "error");
      return;
    }
    const url = `${window.location.origin}/rooms/join?code=${encodeURIComponent(
      activeRoomCode
    )}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(`Copied room ${activeRoomCode} invite link for ${username}`, "success");
    } catch {
      toast(`Share room code ${activeRoomCode} with ${username}`, "info");
    }
  };

  const incoming = friends.filter((f) => f.status === "pending_in");
  const list = friends.filter((f) => f.status !== "pending_in");

  return (
    <AppShell title="Friends" backHref="/">
      <form
        onSubmit={handleAdd}
        className="glass-card"
        style={{ display: "flex", flexDirection: "column", gap: 10 }}
      >
        <label style={{ fontSize: 13 }}>
          <span style={{ color: "var(--muted)" }}>Add Friend by Tag or Name</span>
          <input
            className="field-input"
            value={tagInput}
            onChange={(e) => {
              setTagInput(e.target.value);
              setError(null);
            }}
            placeholder="e.g. OPR-4489 or Nova"
          />
        </label>
        {error && <span style={{ fontSize: 12, color: "#ff8aa0" }}>{error}</span>}
        <button type="submit" className="btn btn-primary btn-sm">
          <UserPlus size={15} /> Send Squad Request
        </button>
      </form>

      {incoming.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 style={{ fontSize: 15 }}>Incoming Requests</h2>
          {incoming.map((f) => (
            <div
              key={f.id}
              className="glass-card"
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
            >
              <div>
                <strong>{f.username}</strong>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  #{f.playerTag} · Lv {f.level}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => acceptFriend(f.id)}
                >
                  <Check size={14} /> Accept
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => removeFriend(f.id)}
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h2 style={{ fontSize: 15 }}>Squad List ({list.length})</h2>
        {list.map((f) => (
          <div
            key={f.id}
            className="glass-card"
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: "50%",
                  background: f.avatarColor,
                  display: "grid",
                  placeItems: "center",
                  color: "#050810",
                  fontWeight: 700,
                }}
              >
                {f.username[0]?.toUpperCase()}
              </div>
              <div>
                <strong>{f.username}</strong>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  #{f.playerTag} · Lv {f.level} ·{" "}
                  {f.status === "pending_out"
                    ? "Pending"
                    : f.online
                    ? "Online"
                    : "Offline"}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void inviteFriend(f.username)}
              >
                <Send size={13} /> Invite
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => removeFriend(f.id)}
              >
                <X size={13} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
