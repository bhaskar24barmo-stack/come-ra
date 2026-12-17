import { NextResponse } from "next/server";
import { resolveActorId } from "@/lib/server/auth";
import { processServerTag } from "@/lib/server/store";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      roomCode?: string;
      attackerId?: string;
      targetId?: string;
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

    const { result, room } = processServerTag({
      code: body.roomCode,
      attackerId: actor.playerId,
      targetId: body.targetId,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.reason },
        { status: result.status }
      );
    }

    return NextResponse.json({
      ok: true,
      damageShield: result.damageShield,
      damageHp: result.damageHp,
      eliminated: result.eliminated,
      matchFinished: result.matchFinished,
      winnerId: result.winnerId,
      event: result.event,
      room,
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid tag payload." },
      { status: 400 }
    );
  }
}
