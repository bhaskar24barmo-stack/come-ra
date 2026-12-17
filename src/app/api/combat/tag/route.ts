import { NextResponse } from "next/server";
import { resolveActorId } from "@/lib/server/auth";
import { loadRoomAsync, persistRoomNow, processServerShot } from "@/lib/server/store";
import type { GunId } from "@/lib/game/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      roomCode?: string;
      attackerId?: string;
      targetId?: string;
      gunId?: GunId;
      aimConfirmed?: boolean;
    };

    const actor = await resolveActorId(request, body.attackerId);
    if (!actor) {
      return NextResponse.json(
        { error: "Missing authenticated attacker identity." },
        { status: 401 }
      );
    }

    if (!body.roomCode || !body.targetId) {
      return NextResponse.json(
        { error: "roomCode and targetId are required." },
        { status: 400 }
      );
    }

    await loadRoomAsync(body.roomCode, { forceFresh: true });

    const { result, room } = processServerShot({
      code: body.roomCode,
      attackerId: actor.playerId,
      targetId: body.targetId,
      gunId: body.gunId,
      aimConfirmed: body.aimConfirmed,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.reason },
        { status: result.status }
      );
    }

    await persistRoomNow(body.roomCode);

    return NextResponse.json({
      ok: true,
      gunId: result.gunId,
      damageHp: result.damageHp,
      died: result.died,
      matchFinished: result.matchFinished,
      winnerId: result.winnerId,
      callout: result.callout,
      event: result.event,
      room,
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid shot payload." },
      { status: 400 }
    );
  }
}
