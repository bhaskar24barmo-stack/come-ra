import { NextResponse } from "next/server";
import { resolveActorId } from "@/lib/server/auth";
import {
  beginLobbyCountdown,
  enterSpectatorMode,
  joinRoom,
  leaveRoom,
  loadRoomAsync,
  persistRoomNow,
  resetPracticeOrRematch,
  toggleReady,
  updatePlayerPose,
} from "@/lib/server/store";
import type { SpatialPose } from "@/lib/game/types";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  const room = await loadRoomAsync(code, { forceFresh: fresh });
  if (!room) {
    return NextResponse.json({ error: "Room not found." }, { status: 404 });
  }
  return NextResponse.json({ room, serverTime: Date.now() });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  try {
    const body = (await request.json()) as {
      action:
        | "join"
        | "leave"
        | "ready"
        | "start"
        | "pose"
        | "spectate"
        | "rematch";
      playerId?: string;
      role?: "player" | "spectator";
      ready?: boolean;
      player?: {
        playerId?: string;
        username?: string;
        playerTag?: string;
        avatarColor?: string;
      };
      pose?: SpatialPose;
    };

    const actor = await resolveActorId(
      request,
      body.playerId || body.player?.playerId
    );
    if (!actor) {
      return NextResponse.json(
        { error: "Missing player identity." },
        { status: 401 }
      );
    }

    await loadRoomAsync(code, { forceFresh: body.action !== "pose" });

    switch (body.action) {
      case "join": {
        const res = joinRoom({
          code,
          role: body.role,
          player: {
            playerId: actor.playerId,
            username: (body.player?.username || "Player").trim().slice(0, 24),
            playerTag: (body.player?.playerTag || "OPR-0001").trim(),
            avatarColor: body.player?.avatarColor || "#00F0FF",
          },
        });
        if (!res.ok) {
          return NextResponse.json({ error: res.error }, { status: res.status });
        }
        await persistRoomNow(code);
        return NextResponse.json({ room: res.room });
      }
      case "leave": {
        const room = leaveRoom(code, actor.playerId);
        await persistRoomNow(code);
        return NextResponse.json({ room });
      }
      case "ready": {
        const room = toggleReady(code, actor.playerId, body.ready);
        if (!room) {
          return NextResponse.json({ error: "Room or member not found." }, { status: 404 });
        }
        await persistRoomNow(code);
        return NextResponse.json({ room });
      }
      case "start": {
        const res = beginLobbyCountdown(code, actor.playerId);
        if (!res.ok) {
          return NextResponse.json({ error: res.error }, { status: res.status });
        }
        await persistRoomNow(code);
        return NextResponse.json({ room: res.room });
      }
      case "pose": {
        if (!body.pose) {
          return NextResponse.json({ error: "Missing pose." }, { status: 400 });
        }
        const room = updatePlayerPose(code, actor.playerId, body.pose);
        if (!room) {
          return NextResponse.json({ error: "Room not found." }, { status: 404 });
        }
        return NextResponse.json({ room, serverTime: Date.now() });
      }
      case "spectate": {
        const room = enterSpectatorMode(code, actor.playerId);
        if (!room) {
          return NextResponse.json({ error: "Active match not found." }, { status: 404 });
        }
        await persistRoomNow(code);
        return NextResponse.json({ room });
      }
      case "rematch": {
        const room = resetPracticeOrRematch(code, actor.playerId);
        if (!room) {
          return NextResponse.json({ error: "Only host can restart match." }, { status: 403 });
        }
        await persistRoomNow(code);
        return NextResponse.json({ room });
      }
      default:
        return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }
}
