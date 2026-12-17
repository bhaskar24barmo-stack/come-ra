"use client";

import React from "react";
import Link from "next/link";
import { Compass, Crosshair, Eye, Shield, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GAME_MODE_INFO } from "@/lib/game/constants";
import type { GameMode } from "@/lib/game/types";

const MODE_CARDS: {
  mode: GameMode;
  href: string;
  cta: string;
  Icon: typeof Crosshair;
  color: string;
}[] = [
  {
    mode: "private_multiplayer",
    href: "/rooms/create?mode=private_multiplayer",
    cta: "Host Match",
    Icon: Users,
    color: "#7C5CFF",
  },
  {
    mode: "free_explore",
    href: "/arena/EXPLORE",
    cta: "Launch Explore",
    Icon: Compass,
    color: "#00E5FF",
  },
  {
    mode: "practice",
    href: "/arena/PRACTICE",
    cta: "Enter Practice",
    Icon: Shield,
    color: "#A3FFCB",
  },
  {
    mode: "spectator",
    href: "/rooms/join?role=spectator",
    cta: "Spectate Room",
    Icon: Eye,
    color: "#FFB84D",
  },
];

export default function PlayPage() {
  return (
    <AppShell title="Select AR Mode" backHref="/">
      <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
        Choose how you want to enter the BARMO augmented-reality arena.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {MODE_CARDS.map(({ mode, href, cta, Icon, color }) => {
          const info = GAME_MODE_INFO[mode];
          return (
            <div key={mode} className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      display: "grid",
                      placeItems: "center",
                      background: `${color}22`,
                      border: `1px solid ${color}55`,
                    }}
                  >
                    <Icon size={20} color={color} />
                  </div>
                  <div>
                    <strong style={{ fontSize: 16 }}>{info.title}</strong>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>
                      {info.subtitle}
                    </div>
                  </div>
                </div>
                <span className="badge-pill">{info.badge}</span>
              </div>

              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.45 }}>
                {info.description}
              </p>

              <div style={{ display: "flex", gap: 8 }}>
                <Link href={href} className="btn btn-primary btn-sm" style={{ flex: 1 }}>
                  {cta}
                </Link>
                {mode === "private_multiplayer" && (
                  <Link href="/rooms/join" className="btn btn-sm">
                    Join Room
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
