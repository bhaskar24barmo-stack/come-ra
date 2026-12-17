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
 * Coordinates low-latency multiplayer updates via Server-Sent Events (SSE)
 * and optional Supabase Realtime Broadcast channel when Supabase keys are present.
 */
export class RoomRealtimeClient {
  private code: string;
  private playerId: string;
  private callbacks: SyncCallbacks;
  private es: EventSource | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPoseSentAt = 0;
  private destroyed = false;
  private retryCount = 0;
  private channel: ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowserClient>>["channel"]> | null = null;

  constructor(code: string, playerId: string, callbacks: SyncCallbacks) {
    this.code = code.toUpperCase();
    this.playerId = playerId;
    this.callbacks = callbacks;
  }

  public connect(): void {
    this.destroyed = false;
    this.openEventSource();
    this.openSupabaseBroadcast();
  }

  private openEventSource(): void {
    if (this.destroyed || typeof EventSource === "undefined") return;
    this.es?.close();

    const es = new EventSource(`/api/rooms/${encodeURIComponent(this.code)}/stream`);
    this.es = es;

    es.onopen = () => {
      this.retryCount = 0;
      this.callbacks.onConnectionChange("online", null);
    };

    es.addEventListener("room", (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as {
          room?: RoomData;
          serverTime?: number;
        };
        if (parsed.room) {
          const latency = parsed.serverTime
            ? Math.max(1, Math.min(999, Math.abs(Date.now() - parsed.serverTime)))
            : null;
          this.callbacks.onConnectionChange("online", latency);
          this.callbacks.onRoomUpdate(parsed.room);
        }
      } catch {
        // Ignore malformed frame
      }
    });

    es.onerror = () => {
      es.close();
      if (this.destroyed) return;
      this.callbacks.onConnectionChange("reconnecting", null);
      const delay = Math.min(5000, 700 * Math.pow(1.5, this.retryCount++));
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
          this.callbacks.onRoomUpdate(p.room);
        }
      })
      .on("broadcast", { event: "taunt" }, ({ payload }) => {
        const p = payload as { playerId?: string; fromName?: string; text?: string };
        if (p?.playerId !== this.playerId && p?.fromName && p?.text) {
          this.callbacks.onTaunt?.(p.fromName, p.text);
        }
      })
      .subscribe();
    this.channel = channel;
  }

  public broadcastRoomUpdate(room: RoomData): void {
    if (!this.channel) return;
    void this.channel.send({
      type: "broadcast",
      event: "room_sync",
      payload: { room },
    });
  }

  public sendTaunt(fromName: string, text: string): void {
    if (!this.channel) return;
    void this.channel.send({
      type: "broadcast",
      event: "taunt",
      payload: { playerId: this.playerId, fromName, text },
    });
  }

  public async sendPose(pose: SpatialPose): Promise<void> {
    const now = Date.now();
    // Throttle pose network updates to ~14 Hz for mobile battery & bandwidth efficiency
    if (now - this.lastPoseSentAt < 70) return;
    this.lastPoseSentAt = now;

    if (this.channel) {
      void this.channel.send({
        type: "broadcast",
        event: "pose",
        payload: { playerId: this.playerId, pose },
      });
    }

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
      this.callbacks.onConnectionChange("reconnecting", null);
    }
  }

  public disconnect(): void {
    this.destroyed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.es?.close();
    this.es = null;
    if (this.channel) {
      const sb = getSupabaseBrowserClient();
      if (sb) void sb.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
