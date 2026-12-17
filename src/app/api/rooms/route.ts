import { NextResponse } from "next/server";
import { createRoom, listPublicRooms, upsertProfile } from "@/lib/server/store";
import { resolveActorId } from "@/lib/server/auth";
import type { GameMode } from "@/lib/game/types";

export async function GET() {
  return NextResponse.json({
    rooms: listPublicRooms(),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      mode?: GameMode;
      isPrivate?: boolean;
      maxPlayers?: number;
      anchorLabel?: string;
      host?: {
        playerId?: string;
        username?: string;
        playerTag?: string;
        avatarColor?: string;
        level?: number;
      };
    };

    const actor = await resolveActorId(request, body.host?.playerId);
    if (!actor) {
      return NextResponse.json(
        { error: "Missing player identity." },
        { status: 401 }
      );
    }

    const username = (body.host?.username || "Operator").trim().slice(0, 24);
    const playerTag = (body.host?.playerTag || "OPR-0001").trim().slice(0, 16);
    const avatarColor = body.host?.avatarColor || "#7C5CFF";
    const level = Math.max(1, Number(body.host?.level) || 1);

    upsertProfile({
      id: actor.playerId,
      username,
      playerTag,
      bio: "BARMO AR Operator",
      avatarColor,
      avatarVisor: "cyan",
      level,
      xp: 0,
      totalScore: 0,
      matchesPlayed: 0,
      matchesWon: 0,
      tagsLanded: 0,
    });

    const room = createRoom({
      name: body.name || "BARMO AR Arena",
      mode: body.mode || "private_multiplayer",
      isPrivate: body.isPrivate ?? true,
      maxPlayers: body.maxPlayers ?? 6,
      anchorLabel: body.anchorLabel,
      host: {
        playerId: actor.playerId,
        username,
        playerTag,
        avatarColor,
        level,
      },
    });

    return NextResponse.json({ room }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }
}
