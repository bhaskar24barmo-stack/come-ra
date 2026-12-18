"use client";

import type { ConnectionStatus, RoomData, SpatialPose } from "../game/types";
import { getSupabaseBrowserClient } from "../supabase/client";

export interface SyncCallbacks {
  onRoomUpdate: (room: RoomData) => void;
  onConnectionChange: (status: ConnectionStatus, latencyMs: number | null) => void;
  onRemotePose?: (playerId: string, pose: SpatialPose) => void;
  onTaunt?: (fromName: string, text: string) => void;
}

/**
 * Ultra-fast multiplayer transport combining:
 * 1. Supabase Realtime Broadcast (WebSocket <30ms for poses, shots, room sync, taunts, RTT ping)
 * 2. Supabase Postgres Realtime fallback + SSE stream
 * Eliminates HTTP pose flooding and cross-lambda drift.
 */
export class RoomRealtimeClient {
  private code: string;
  private playerId: string;
  private callbacks: SyncCallbacks;
  private es: EventSource | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private lastWsPoseAt = 0;
  private lastHttpPoseAt = 0;
  private destroyed = false;
  private retryCount = 0;
  private wsSubscribed = false;
  private channel: ReturnType<
    NonNullable<ReturnType<typeof getSupabaseBrowserClient>>["channel"]
  > | null = null;

  constructor(code: string, playerId: string, callbacks: SyncCallbacks) {
    this.code = code.toUpperCase();
    this.playerId = playerId;
    this.callbacks = callbacks;
  }

  public connect(): void {
    this.destroyed = false;
    this.openSupabaseBroadcast();
    this.openEventSource();

    // Periodic fresh sync only when SSE/WS hasn't updated recently or for cross-lambda consistency
    this.syncTimer = setInterval(() => {
      if (this.destroyed || document.hidden) return;
      void this.fetchFreshSnapshot();
    }, 2200);
  }

  private async fetchFreshSnapshot(): Promise<void> {
    const start = performance.now();
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(this.code)}?fresh=1`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const rtt = Math.round(performance.now() - start);
      const data = (await res.json()) as { room?: RoomData };
      if (data.room && !this.destroyed) {
        this.callbacks.onConnectionChange("online", rtt);
        this.callbacks.onRoomUpdate(data.room);
      }
    } catch {
      // Ignore transient poll error
    }
  }

  private openEventSource(): void {
    if (this.destroyed || typeof EventSource === "undefined") return;
    this.es?.close();

    const es = new EventSource(
      `/api/rooms/${encodeURIComponent(this.code)}/stream`
    );
    this.es = es;

    es.onopen = () => {
      this.retryCount = 0;
      this.callbacks.onConnectionChange("online", null);
    };

    es.addEventListener("room", (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as {
          room?: RoomData;
        };
        if (parsed.room) {
          this.callbacks.onRoomUpdate(parsed.room);
        }
      } catch {
        // Ignore malformed frame
      }
    });

    es.onerror = () => {
      es.close();
      if (this.destroyed) return;
      if (!this.wsSubscribed) {
        this.callbacks.onConnectionChange("reconnecting", null);
      }
      const delay = Math.min(5000, 900 * Math.pow(1.5, this.retryCount++));
      this.reconnectTimer = setTimeout(() => this.openEventSource(), delay);
    };
  }

  private openSupabaseBroadcast(): void {
    const sb = getSupabaseBrowserClient();
    if (!sb) return;
    const channel = sb.channel(`barmo_room_${this.code}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on("broadcast", { event: "pose" }, ({ payload }) => {
        const p = payload as { playerId?: string; pose?: SpatialPose };
        if (p?.playerId && p.pose && p.playerId !== this.playerId) {
          this.callbacks.onRemotePose?.(p.playerId, p.pose);
        }
      })
      .on("broadcast", { event: "room_sync" }, ({ payload }) => {
        const p = payload as { room?: RoomData };
        if (p?.room) {
          this.callbacks.onConnectionChange("online", null);
          this.callbacks.onRoomUpdate(p.room);
        }
      })
      .on("broadcast", { event: "taunt" }, ({ payload }) => {
        const p = payload as {
          playerId?: string;
          fromName?: string;
          text?: string;
        };
        if (p?.playerId !== this.playerId && p?.fromName && p?.text) {
          this.callbacks.onTaunt?.(p.fromName, p.text);
        }
      })
      .on("broadcast", { event: "ping_req" }, ({ payload }) => {
        const p = payload as { senderId?: string; sentAt?: number };
        if (p?.senderId && p.senderId !== this.playerId) {
          void channel.send({
            type: "broadcast",
            event: "ping_ack",
            payload: { to: p.senderId, sentAt: p.sentAt },
          });
        }
      })
      .on("broadcast", { event: "ping_ack" }, ({ payload }) => {
        const p = payload as { to?: string; sentAt?: number };
        if (p?.to === this.playerId && typeof p.sentAt === "number") {
          const rtt = Math.max(4, Math.min(999, Math.round(performance.now() - p.sentAt)));
          this.callbacks.onConnectionChange("online", rtt);
        }
      })
      .subscribe((status) => {
        this.wsSubscribed = status === "SUBSCRIBED";
        if (this.wsSubscribed) {
          this.callbacks.onConnectionChange("online", null);
        }
      });

    this.channel = channel;

    this.pingTimer = setInterval(() => {
      if (this.destroyed || !this.wsSubscribed || document.hidden) return;
      void channel.send({
        type: "broadcast",
        event: "ping_req",
        payload: { senderId: this.playerId, sentAt: performance.now() },
      });
    }, 3500);
  }

  public broadcastRoomUpdate(room: RoomData): void {
    if (!this.channel || !this.wsSubscribed) return;
    void this.channel.send({
      type: "broadcast",
      event: "room_sync",
      payload: { room },
    });
  }

  public sendTaunt(fromName: string, text: string): void {
    if (!this.channel || !this.wsSubscribed) return;
    void this.channel.send({
      type: "broadcast",
      event: "taunt",
      payload: { playerId: this.playerId, fromName, text },
    });
  }

  public async sendPose(pose: SpatialPose): Promise<void> {
    const now = Date.now();
    // Instant WebSocket broadcast at ~10 Hz (zero HTTP overhead!)
    if (now - this.lastWsPoseAt < 95) return;
    this.lastWsPoseAt = now;

    if (this.channel && this.wsSubscribed) {
      void this.channel.send({
        type: "broadcast",
        event: "pose",
        payload: { playerId: this.playerId, pose },
      });
    }

    // Light HTTP keep-alive heartbeat every 3.5s (not 400ms!) so connection stays "online"
    if (now - this.lastHttpPoseAt < 3500) return;
    this.lastHttpPoseAt = now;

    const start = performance.now();
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.code)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-barmo-player-id": this.playerId,
        },
        body: JSON.stringify({
          action: "pose",
          playerId: this.playerId,
          pose,
        }),
      });
      if (res.ok) {
        const rtt = Math.round(performance.now() - start);
        this.callbacks.onConnectionChange("online", rtt);
      }
    } catch {
      // Transient pose drop handled by next cycle
    }
  }

  public disconnect(): void {
    this.destroyed = true;
    this.wsSubscribed = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.es?.close();
    if (this.channel) {
      void this.channel.unsubscribe();
    }
  }
}
