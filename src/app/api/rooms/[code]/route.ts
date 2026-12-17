import { NextResponse } from "next/server";
import { resolveActorId } from "@/lib/server/auth";
import {
  beginLobbyCountdown,
  claimCheckpointInRoom,
  enterSpectatorMode,
  getRoomByCode,
  joinRoom,
  leaveRoom,
  placeARObjectInRoom,
  resetPracticeOrRematch,
  toggleReady,
  updatePlayerPose,
} from "@/lib/server/store";
import type { PlacedARObject, SpatialPose } from "@/lib/game/types";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const room = getRoomByCode(code);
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
        | "place_object"
        | "claim_checkpoint"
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
        level?: number;
      };
      pose?: SpatialPose;
      object?: Omit<PlacedARObject, "id" | "placedBy" | "createdAt">;
      checkpointId?: string;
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

    switch (body.action) {
      case "join": {
        const res = joinRoom({
          code,
          role: body.role,
          player: {
            playerId: actor.playerId,
            username: (body.player?.username || "Operator").trim().slice(0, 24),
            playerTag: (body.player?.playerTag || "OPR-0001").trim(),
            avatarColor: body.player?.avatarColor || "#00E5FF",
            level: Math.max(1, Number(body.player?.level) || 1),
          },
        });
        if (!res.ok) {
          return NextResponse.json({ error: res.error }, { status: res.status });
        }
        return NextResponse.json({ room: res.room });
      }
      case "leave": {
        const room = leaveRoom(code, actor.playerId);
        return NextResponse.json({ room });
      }
      case "ready": {
        const room = toggleReady(code, actor.playerId, body.ready);
        if (!room) {
          return NextResponse.json({ error: "Room or member not found." }, { status: 404 });
        }
        return NextResponse.json({ room });
      }
      case "start": {
        const res = beginLobbyCountdown(code, actor.playerId);
        if (!res.ok) {
          return NextResponse.json({ error: res.error }, { status: res.status });
        }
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
      case "place_object": {
        if (!body.object) {
          return NextResponse.json({ error: "Missing object." }, { status: 400 });
        }
        const room = placeARObjectInRoom(code, actor.playerId, body.object);
        if (!room) {
          return NextResponse.json({ error: "Active match not found." }, { status: 404 });
        }
        return NextResponse.json({ room });
      }
      case "claim_checkpoint": {
        if (!body.checkpointId) {
          return NextResponse.json({ error: "Missing checkpointId." }, { status: 400 });
        }
        const res = claimCheckpointInRoom(code, actor.playerId, body.checkpointId);
        if (!res.ok) {
          return NextResponse.json({ error: res.error }, { status: 400 });
        }
        return NextResponse.json({ room: res.room, points: res.points });
      }
      case "spectate": {
        const room = enterSpectatorMode(code, actor.playerId);
        if (!room) {
          return NextResponse.json({ error: "Active match not found." }, { status: 404 });
        }
        return NextResponse.json({ room });
      }
      case "rematch": {
        const room = resetPracticeOrRematch(code, actor.playerId);
        if (!room) {
          return NextResponse.json({ error: "Only host can restart match." }, { status: 403 });
        }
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
