import { NextResponse } from "next/server";
import {
  createRoom,
  listPublicRoomsAsync,
  persistRoomNow,
  resetPracticeOrRematch,
} from "@/lib/server/store";
import { resolveActorId } from "@/lib/server/auth";
import type { GameMode } from "@/lib/game/types";

export async function GET() {
  return NextResponse.json({
    rooms: await listPublicRoomsAsync(),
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
      autoStart?: boolean;
      host?: {
        playerId?: string;
        username?: string;
        playerTag?: string;
        avatarColor?: string;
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
    const avatarColor = body.host?.avatarColor || "#00F0FF";

    let room = createRoom({
      name: body.name || "COME RA Arena",
      mode: body.mode || "private_multiplayer",
      isPrivate: body.isPrivate ?? true,
      maxPlayers: body.maxPlayers ?? 6,
      anchorLabel: body.anchorLabel,
      host: {
        playerId: actor.playerId,
        username,
        playerTag,
        avatarColor,
      },
    });

    if (body.autoStart) {
      const started = resetPracticeOrRematch(room.code, actor.playerId);
      if (started) room = started;
    }

    // Await persistence so cross-lambda joins find the room immediately
    if (room.mode !== "practice") {
      await persistRoomNow(room.code);
    } else {
      void persistRoomNow(room.code);
    }

    return NextResponse.json({ room }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }
}
