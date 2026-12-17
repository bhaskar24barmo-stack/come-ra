"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Crosshair, RefreshCw, RotateCw, ShieldAlert } from "lucide-react";
import {
  computeGeoBearingDeg,
  relativeCompassAngleDeg,
} from "@/lib/ar/compass";
import { spatialAudio } from "@/lib/ar/audio";
import { RoomRealtimeClient } from "@/lib/multiplayer/sync";
import { GUNS } from "@/lib/game/constants";
import type {
  ConnectionStatus,
  GunId,
  RoomData,
  RoomPlayerState,
} from "@/lib/game/types";
import { useBarmo } from "../BarmoProvider";
import { ArenaHUD, type SurroundingEnemySector } from "./ArenaHUD";

/**
 * Pure real-world camera shooter viewport (no 3D world, no floating 3D circles).
 * Your physical camera feed IS the arena. Friends in the room are your enemies;
 * the 360° round surroundings bar shows directional threat arcs around you.
 */
export function ARViewport({
  initialRoom,
  onExit,
}: {
  initialRoom: RoomData;
  onExit: () => void;
}) {
  const { profile, settings, toast } = useBarmo();

  const [room, setRoom] = useState<RoomData>(initialRoom);
  const [phase, setPhase] = useState<"setup" | "active" | "error">("setup");
  const [cameraActive, setCameraActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("online");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);

  const [selectedGun, setSelectedGun] = useState<GunId>(
    profile.favoriteGun || "pistol"
  );
  const [ammo, setAmmo] = useState<number>(
    GUNS[profile.favoriteGun || "pistol"].magSize
  );
  const [isReloading, setIsReloading] = useState(false);
  const [isScoped, setIsScoped] = useState(false);
  const [recoilTrigger, setRecoilTrigger] = useState(0);
  const [hitMarkerAt, setHitMarkerAt] = useState(0);
  const [lastHitText, setLastHitText] = useState<string | null>(null);
  const [damageFlashAt, setDamageFlashAt] = useState(0);
  const [lastDamageTaken, setLastDamageTaken] = useState(0);
  const [lastAttackerName, setLastAttackerName] = useState<string | null>(null);
  const [sway, setSway] = useState({ x: 0, y: 0 });
  const [headingDeg, setHeadingDeg] = useState(0);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const realtimeRef = useRef<RoomRealtimeClient | null>(null);
  const geoWatchRef = useRef<number | null>(null);

  const roomRef = useRef<RoomData>(initialRoom);
  const prevHpRef = useRef<Map<string, number>>(new Map());
  const prevMembersCountRef = useRef<number>(initialRoom.members.length);
  const prevMatchStatusRef = useRef<string>(
    initialRoom.activeMatch?.status || "active"
  );
  const gunRef = useRef<GunId>(selectedGun);
  const ammoRef = useRef<number>(ammo);
  const reloadRef = useRef<boolean>(isReloading);
  const selectedFriendRef = useRef<string | null>(null);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoFireTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastPoseSendRef = useRef<number>(0);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    gunRef.current = selectedGun;
  }, [selectedGun]);

  useEffect(() => {
    ammoRef.current = ammo;
  }, [ammo]);

  useEffect(() => {
    reloadRef.current = isReloading;
  }, [isReloading]);

  useEffect(() => {
    selectedFriendRef.current = selectedFriendId;
  }, [selectedFriendId]);

  useEffect(() => {
    const updateOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    updateOrientation();
    window.addEventListener("resize", updateOrientation);
    window.addEventListener("orientationchange", updateOrientation);

    try {
      const ori = window.screen?.orientation as unknown as {
        lock?: (o: string) => Promise<void>;
      };
      void ori?.lock?.("landscape")?.catch(() => undefined);
    } catch {
      // Ignore if browser requires fullscreen gesture
    }

    return () => {
      window.removeEventListener("resize", updateOrientation);
      window.removeEventListener("orientationchange", updateOrientation);
    };
  }, []);

  // Alert when a friend connects to the room
  useEffect(() => {
    const count = room.members.length;
    if (count > prevMembersCountRef.current) {
      const newest = room.members[count - 1];
      if (newest && newest.playerId !== profile.id) {
        spatialAudio.playTone({
          type: "friend",
          enabled: settings.soundEnabled,
          volume: settings.volume,
        });
        toast(`${newest.username} joined! Spot them on camera & shoot!`, "success");
      }
    }
    prevMembersCountRef.current = count;
  }, [room.members, profile.id, settings.soundEnabled, settings.volume, toast]);

  // Victory fanfare
  useEffect(() => {
    const status = room.activeMatch?.status || "active";
    if (status === "finished" && prevMatchStatusRef.current !== "finished") {
      if (room.activeMatch?.winnerId === profile.id) {
        spatialAudio.playTone({
          type: "win",
          enabled: settings.soundEnabled,
          volume: settings.volume,
        });
      }
    }
    prevMatchStatusRef.current = status;
  }, [room.activeMatch, profile.id, settings.soundEnabled, settings.volume]);

  // Critical low-HP heartbeat sound
  useEffect(() => {
    if (phase !== "active") return;
    const myState = room.activeMatch?.players[profile.id];
    if (!myState || myState.status !== "active" || myState.hp > 35) return;
    const timer = setInterval(() => {
      spatialAudio.playTone({
        type: "heartbeat",
        enabled: settings.soundEnabled,
        volume: settings.volume,
      });
    }, 1150);
    return () => clearInterval(timer);
  }, [phase, room.activeMatch, profile.id, settings.soundEnabled, settings.volume]);

  useEffect(() => {
    const client = new RoomRealtimeClient(initialRoom.code, profile.id, {
      onRoomUpdate: (nextRoom) => {
        setRoom(nextRoom);
      },
      onConnectionChange: (status, rtt) => {
        setConnectionStatus(status);
        if (rtt !== null) setLatencyMs(rtt);
      },
      onRemotePose: (pid, pose) => {
        setRoom((prev) => {
          if (!prev.activeMatch?.players[pid]) return prev;
          return {
            ...prev,
            activeMatch: {
              ...prev.activeMatch,
              players: {
                ...prev.activeMatch.players,
                [pid]: { ...prev.activeMatch.players[pid], pose },
              },
            },
          };
        });
      },
    });
    realtimeRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
    };
  }, [initialRoom.code, profile.id]);

  // Trigger visceral damage screen + hit sound when a friend shoots you
  useEffect(() => {
    const match = room.activeMatch;
    if (!match) return;

    for (const ps of Object.values(match.players)) {
      const prevHp = prevHpRef.current.get(ps.playerId);
      if (prevHp !== undefined && prevHp > ps.hp) {
        const dmg = prevHp - ps.hp;
        if (ps.playerId === profile.id) {
          const latestEvent = match.events[0];
          setLastDamageTaken(dmg);
          setLastAttackerName(
            latestEvent?.targetId === profile.id
              ? latestEvent.actorName || null
              : null
          );
          setDamageFlashAt(Date.now());
          spatialAudio.triggerHaptic([80, 40, 120], settings.hapticsEnabled);
          spatialAudio.playTone({
            type: ps.hp <= 0 ? "dead" : "hit",
            enabled: settings.soundEnabled,
            volume: settings.volume,
          });
        }
      }
      prevHpRef.current.set(ps.playerId, ps.hp);
    }
  }, [room, profile.id, settings.hapticsEnabled, settings.soundEnabled, settings.volume]);

  const stopEngines = useCallback(() => {
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    if (autoFireTimerRef.current) clearInterval(autoFireTimerRef.current);
    if (geoWatchRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(geoWatchRef.current);
      geoWatchRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
      const ori = window.screen?.orientation as unknown as {
        unlock?: () => void;
      };
      ori?.unlock?.();
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => stopEngines, [stopEngines]);

  const requestHorizontalFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen
    }
    try {
      const ori = window.screen?.orientation as unknown as {
        lock?: (o: string) => Promise<void>;
      };
      if (ori?.lock) {
        await ori.lock("landscape");
      }
    } catch {
      // Ignore if unsupported
    }
  }, []);

  const startCameraShooter = useCallback(
    async (withCamera: boolean) => {
      stopEngines();
      setErrorMsg(null);
      spatialAudio.unlock();

      try {
        await requestHorizontalFullscreen();

        const DevOri = window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<"granted" | "denied">;
        };
        if (typeof DevOri?.requestPermission === "function") {
          try {
            await DevOri.requestPermission();
          } catch {
            // Ignore
          }
        }

        if (withCamera) {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error(
              "Camera unavailable here. Open over HTTPS or play without camera."
            );
          }
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
          }
          setCameraActive(true);
        } else {
          setCameraActive(false);
        }

        if ("geolocation" in navigator) {
          geoWatchRef.current = navigator.geolocation.watchPosition(
            (pos) => {
              setCoords({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
              });
            },
            () => undefined,
            { enableHighAccuracy: true, maximumAge: 2000, timeout: 6000 }
          );
        }

        setPhase("active");
      } catch (err) {
        stopEngines();
        const msg =
          err instanceof Error ? err.message : "Camera permission was denied.";
        setErrorMsg(msg);
        setPhase("error");
      }
    },
    [requestHorizontalFullscreen, stopEngines]
  );

  // Track phone movement for reactive weapon sway + 360° compass heading
  useEffect(() => {
    if (phase !== "active") return;

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha === null || ev.beta === null || ev.gamma === null) return;

      const webkitHeading = (ev as unknown as { webkitCompassHeading?: number })
        .webkitCompassHeading;
      const compass =
        typeof webkitHeading === "number"
          ? webkitHeading
          : (360 - ev.alpha) % 360;
      setHeadingDeg(compass);

      setSway({
        x: Math.max(-16, Math.min(16, ev.gamma * 0.34)),
        y: Math.max(-12, Math.min(12, (ev.beta - 75) * 0.24)),
      });

      const now = Date.now();
      if (now - lastPoseSendRef.current > 350) {
        lastPoseSendRef.current = now;
        void realtimeRef.current?.sendPose({
          x: 0,
          y: 0,
          z: 0,
          yaw: (compass * Math.PI) / 180,
          lat: coords?.lat,
          lng: coords?.lng,
          headingDeg: compass,
          calibrated: true,
          updatedAt: now,
        });
      }
    };

    window.addEventListener("deviceorientation", onOrientation);
    return () => {
      window.removeEventListener("deviceorientation", onOrientation);
    };
  }, [phase, coords]);

  // Compute 360° directional threat arcs for the round surroundings navigation ring
  const surroundingSectors: SurroundingEnemySector[] = useMemo(() => {
    const match = room.activeMatch;
    if (!match) return [];
    const enemies = Object.values(match.players).filter(
      (p) => p.playerId !== profile.id && p.status === "active"
    );

    return enemies.map((e, idx) => {
      let angleDeg = ((idx * 120 - headingDeg + 360) % 360) - 180;
      if (
        coords &&
        typeof e.pose.lat === "number" &&
        typeof e.pose.lng === "number"
      ) {
        const bearing = computeGeoBearingDeg(
          coords.lat,
          coords.lng,
          e.pose.lat,
          e.pose.lng
        );
        angleDeg = relativeCompassAngleDeg(bearing, headingDeg);
      }
      return {
        id: e.playerId,
        username: e.username,
        color: e.avatarColor || "#FF4D8D",
        angleDeg,
        hp: e.hp,
      };
    });
  }, [room.activeMatch, profile.id, coords, headingDeg]);

  const handleSelectGun = (gunId: GunId) => {
    spatialAudio.unlock();
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    if (autoFireTimerRef.current) {
      clearInterval(autoFireTimerRef.current);
      autoFireTimerRef.current = null;
    }
    setSelectedGun(gunId);
    setAmmo(GUNS[gunId].magSize);
    ammoRef.current = GUNS[gunId].magSize;
    setIsReloading(false);
    reloadRef.current = false;
    setIsScoped(false);
    spatialAudio.playTone({
      type: "switch",
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
  };

  const triggerReload = useCallback(() => {
    const gun = GUNS[gunRef.current];
    if (reloadRef.current) return;
    setIsReloading(true);
    reloadRef.current = true;
    spatialAudio.playTone({
      type: "reload",
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
    reloadTimerRef.current = setTimeout(() => {
      setAmmo(gun.magSize);
      ammoRef.current = gun.magSize;
      setIsReloading(false);
      reloadRef.current = false;
    }, gun.reloadMs);
  }, [settings.soundEnabled, settings.volume]);

  const resolveActiveTarget = useCallback((): RoomPlayerState | null => {
    const match = roomRef.current.activeMatch;
    if (!match) return null;
    const aliveEnemies = Object.values(match.players).filter(
      (p) => p.playerId !== profile.id && p.status === "active"
    );
    if (selectedFriendRef.current) {
      const picked = aliveEnemies.find(
        (e) => e.playerId === selectedFriendRef.current
      );
      if (picked) return picked;
    }
    return aliveEnemies[0] ?? null;
  }, [profile.id]);

  const fireWeapon = useCallback(async () => {
    spatialAudio.unlock();
    if (reloadRef.current) return;
    if (ammoRef.current <= 0) {
      spatialAudio.playTone({
        type: "dryfire",
        enabled: settings.soundEnabled,
        volume: settings.volume,
      });
      triggerReload();
      return;
    }

    const activeGunId = gunRef.current;
    const gun = GUNS[activeGunId];

    setRecoilTrigger(Date.now());
    const nextAmmo = Math.max(0, ammoRef.current - 1);
    ammoRef.current = nextAmmo;
    setAmmo(nextAmmo);
    if (nextAmmo === 0) {
      setTimeout(() => triggerReload(), 140);
    }

    spatialAudio.playGunShot({
      gunId: activeGunId,
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
    spatialAudio.triggerHaptic(
      activeGunId === "shotgun" || activeGunId === "sniper" ? 65 : 28,
      settings.hapticsEnabled
    );

    const target = resolveActiveTarget();
    if (!target) return;

    const res = await fetch("/api/combat/tag", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({
        roomCode: roomRef.current.code,
        attackerId: profile.id,
        targetId: target.playerId,
        gunId: activeGunId,
        aimConfirmed: true,
      }),
    });

    const data = (await res.json()) as {
      error?: string;
      damageHp?: number;
      died?: boolean;
      callout?: string;
      room?: RoomData;
    };

    if (!res.ok) {
      if (res.status !== 429) {
        toast(data.error || "Shot missed!", "error");
      }
      return;
    }

    if (data.room) setRoom(data.room);
    setLastHitText(
      data.callout ||
        (data.died
          ? `ELIMINATED ${target.username.toUpperCase()}!`
          : `-${data.damageHp ?? gun.damage} HP`)
    );
    setHitMarkerAt(Date.now());
    spatialAudio.playTone({
      type: data.died ? "kill" : "hitmarker",
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
  }, [
    profile.id,
    resolveActiveTarget,
    settings.hapticsEnabled,
    settings.soundEnabled,
    settings.volume,
    toast,
    triggerReload,
  ]);

  const handleTriggerDown = () => {
    void fireWeapon();
    if (gunRef.current === "smg" && !autoFireTimerRef.current) {
      autoFireTimerRef.current = setInterval(() => {
        if (gunRef.current !== "smg" || ammoRef.current <= 0 || reloadRef.current) {
          if (autoFireTimerRef.current) {
            clearInterval(autoFireTimerRef.current);
            autoFireTimerRef.current = null;
          }
          return;
        }
        void fireWeapon();
      }, 150);
    }
  };

  const handleTriggerUp = () => {
    if (autoFireTimerRef.current) {
      clearInterval(autoFireTimerRef.current);
      autoFireTimerRef.current = null;
    }
  };

  const handleRematch = async () => {
    const res = await fetch(`/api/rooms/${encodeURIComponent(room.code)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({ action: "rematch", playerId: profile.id }),
    });
    if (res.ok) {
      const data = (await res.json()) as { room: RoomData };
      setRoom(data.room);
      const mag = GUNS[selectedGun].magSize;
      setAmmo(mag);
      ammoRef.current = mag;
      toast("New round started!", "success");
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "#04060f",
        overflow: "hidden",
      }}
    >
      {/* Pure Live Rear Camera Feed of Your Real Surroundings (Zero 3D World) */}
      <video
        ref={videoRef}
        playsInline
        muted
        onClick={() => {
          if (phase === "active") void fireWeapon();
        }}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: isScoped
            ? `scale(${selectedGun === "sniper" ? 1.55 : 1.25})`
            : "scale(1)",
          transition: "transform 0.18s ease-out",
          display: cameraActive && phase === "active" ? "block" : "none",
        }}
      />

      <div style={{ position: "absolute", inset: 0, zIndex: 20 }}>
        {phase === "active" && (
          <ArenaHUD
            room={room}
            match={room.activeMatch}
            localPlayerId={profile.id}
            isPortrait={isPortrait}
            connectionStatus={connectionStatus}
            latencyMs={latencyMs}
            surroundingSectors={surroundingSectors}
            selectedFriendId={selectedFriendId}
            selectedGun={selectedGun}
            ammo={ammo}
            isReloading={isReloading}
            isScoped={isScoped}
            recoilTrigger={recoilTrigger}
            hitMarkerAt={hitMarkerAt}
            lastHitText={lastHitText}
            damageFlashAt={damageFlashAt}
            lastDamageTaken={lastDamageTaken}
            lastAttackerName={lastAttackerName}
            swayX={sway.x}
            swayY={sway.y}
            onSelectGun={handleSelectGun}
            onSelectFriendTarget={setSelectedFriendId}
            onToggleScope={() => setIsScoped((s) => !s)}
            onReload={triggerReload}
            onTriggerDown={handleTriggerDown}
            onTriggerUp={handleTriggerUp}
            onForceHorizontal={() => void requestHorizontalFullscreen()}
            onRematch={handleRematch}
            onExit={() => {
              stopEngines();
              onExit();
            }}
          />
        )}

        {phase === "setup" && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              padding: 20,
              background:
                "radial-gradient(circle at 50% 25%, rgba(109,91,255,0.28), rgba(5,7,17,0.96))",
            }}
          >
            <div
              className="glass-card"
              style={{
                width: "min(94vw, 440px)",
                display: "flex",
                flexDirection: "column",
                gap: 12,
                textAlign: "center",
                padding: 22,
              }}
            >
              <span className="badge-pill" style={{ alignSelf: "center" }}>
                <Crosshair size={12} /> REAL SURROUNDINGS SHOOTER
              </span>
              <h2 className="font-display" style={{ fontSize: 26 }}>
                {room.name}
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
                Your real surroundings are the battlefield. Spot your friends on
                camera, pick a gun on the left, and shoot until their HP hits 0!
              </p>

              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: "14px 18px", fontSize: 15 }}
                onClick={() => void startCameraShooter(true)}
              >
                <Camera size={18} /> Open Camera &amp; Shoot
              </button>

              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void startCameraShooter(false)}
              >
                Play Without Camera
              </button>

              <button type="button" className="btn btn-sm" onClick={onExit}>
                Back
              </button>
            </div>
          </div>
        )}

        {phase === "error" && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              padding: 20,
              background: "rgba(5, 7, 17, 0.96)",
            }}
          >
            <div
              className="glass-card"
              style={{
                width: "min(94vw, 400px)",
                display: "flex",
                flexDirection: "column",
                gap: 12,
                textAlign: "center",
                borderColor: "var(--danger)",
              }}
            >
              <ShieldAlert size={36} color="#FF4D8D" style={{ margin: "0 auto" }} />
              <h2 style={{ fontSize: 20 }}>Allow Camera Access</h2>
              <p style={{ margin: 0, fontSize: 13, color: "#ffd2dc" }}>
                {errorMsg || "Camera permission was blocked."}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void startCameraShooter(true)}
              >
                <RefreshCw size={16} /> Retry Camera
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void startCameraShooter(false)}
              >
                Play Without Camera
              </button>
              <button type="button" className="btn btn-sm" onClick={onExit}>
                Back
              </button>
            </div>
          </div>
        )}

        {isPortrait && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 70,
              display: "grid",
              placeItems: "center",
              padding: 24,
              background: "rgba(4, 6, 15, 0.98)",
              backdropFilter: "blur(16px)",
            }}
          >
            <div
              className="glass-card"
              style={{
                width: "min(92vw, 390px)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 14,
                textAlign: "center",
                padding: 24,
                borderColor: "rgba(0, 240, 255, 0.45)",
              }}
            >
              <div
                style={{
                  width: 66,
                  height: 44,
                  borderRadius: 10,
                  border: "2.5px solid #00F0FF",
                  display: "grid",
                  placeItems: "center",
                  boxShadow: "0 0 24px rgba(0, 240, 255, 0.35)",
                }}
              >
                <RotateCw size={22} color="#00F0FF" />
              </div>
              <h2 className="font-display" style={{ fontSize: 24 }}>
                HORIZONTAL MODE ONLY
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
                Rotate your phone sideways to play COME RA in horizontal view.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: "100%" }}
                onClick={() => void requestHorizontalFullscreen()}
              >
                <RotateCw size={16} /> Switch to Horizontal
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  stopEngines();
                  onExit();
                }}
              >
                Exit
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
