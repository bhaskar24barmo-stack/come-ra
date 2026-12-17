import {
  getRoomByCode,
  loadRoomAsync,
  subscribeToRoom,
} from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const upper = code.trim().toUpperCase();
  const encoder = new TextEncoder();

  await loadRoomAsync(upper);

  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, payload: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      const initial = getRoomByCode(upper);
      if (initial) {
        send("room", { room: initial, serverTime: Date.now() });
      } else {
        send("error", { error: "Room not found" });
      }

      unsubscribe = subscribeToRoom(upper, (room) => {
        send("room", { room, serverTime: Date.now() });
      });

      heartbeat = setInterval(() => {
        void loadRoomAsync(upper).then((latest) => {
          if (latest) {
            send("room", { room: latest, serverTime: Date.now() });
          } else {
            send("ping", { t: Date.now() });
          }
        });
      }, 1500);

      request.signal.addEventListener("abort", () => {
        if (unsubscribe) unsubscribe();
        if (heartbeat) clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // Ignore already closed
        }
      });
    },
    cancel() {
      if (unsubscribe) unsubscribe();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
