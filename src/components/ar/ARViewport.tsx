"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Crosshair, RefreshCw, ShieldAlert } from "lucide-react";
import {
  computeGeoBearingDeg,
  relativeCompassAngleDeg,
} from "@/lib/ar/compass";
import {
  detectVisiblePeople,
  getPersonDetectorStatus,
  initPersonDetector,
} from "@/lib/ar/personDetector";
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
  const [viewport, setViewport] = useState<{ w: number; h: number }>({
    w: 844,
    h: 390,
  });
  const isPortrait = viewport.h > viewport.w;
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
  const [recoilCount, setRecoilCount] = useState(0);
  const [hitMarkerAt, setHitMarkerAt] = useState(0);
  const [lastHitText, setLastHitText] = useState<string | null>(null);
  const [shotAlertText, setShotAlertText] = useState<string | null>(null);
  const [tauntBanner, setTauntBanner] = useState<{
    fromName: string;
    text: string;
  } | null>(null);
  const tauntTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [damageFlashAt, setDamageFlashAt] = useState(0);
  const [lastDamageTaken, setLastDamageTaken] = useState(0);
  const [lastAttackerName, setLastAttackerName] = useState<string | null>(null);
  const [sightLocked, setSightLocked] = useState(false);
  const [detectorStatus, setDetectorStatus] = useState<
    "idle" | "loading" | "ready" | "unavailable"
  >("idle");
  const [headingDeg, setHeadingDeg] = useState(0);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const sightBoxRef = useRef<HTMLDivElement | null>(null);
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
  const settingsRef = useRef(settings);
  const selectedFriendRef = useRef<string | null>(null);
  const coordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const headingRef = useRef<number>(0);
  const lastHeadingUiRef = useRef<number>(0);
  const lastSightLockAtRef = useRef<number>(0);
  const cameraActiveRef = useRef<boolean>(false);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoFireTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const alertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
    coordsRef.current = coords;
  }, [coords]);

  useEffect(() => {
    cameraActiveRef.current = cameraActive;
  }, [cameraActive]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    const updateOrientation = () => {
      setViewport({
        w: window.innerWidth,
        h: window.innerHeight,
      });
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
          enabled: settingsRef.current.soundEnabled,
          volume: settingsRef.current.volume,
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
      onTaunt: (fromName, text) => {
        setTauntBanner({ fromName, text });
        if (tauntTimerRef.current) clearTimeout(tauntTimerRef.current);
        tauntTimerRef.current = setTimeout(() => setTauntBanner(null), 2200);
        spatialAudio.playTone({
          type: "friend",
          enabled: settingsRef.current.soundEnabled,
          volume: settingsRef.current.volume,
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
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    if (tauntTimerRef.current) clearTimeout(tauntTimerRef.current);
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
              width: { ideal: 960 },
              height: { ideal: 540 },
            },
            audio: false,
          });
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
          }
          setCameraActive(true);
          cameraActiveRef.current = true;
          setDetectorStatus("loading");
          void initPersonDetector().then(() => {
            setDetectorStatus(getPersonDetectorStatus());
          });
        } else {
          setCameraActive(false);
          cameraActiveRef.current = false;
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

  // Track phone movement with 0-re-render CSS var sway + throttled compass heading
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
      headingRef.current = compass;

      const swayX = Math.max(-16, Math.min(16, ev.gamma * 0.34));
      const swayY = Math.max(-12, Math.min(12, (ev.beta - 75) * 0.24));
      stageRef.current?.style.setProperty("--gun-sway-x", `${swayX.toFixed(1)}px`);
      stageRef.current?.style.setProperty("--gun-sway-y", `${swayY.toFixed(1)}px`);

      if (Math.abs(compass - lastHeadingUiRef.current) >= 3) {
        lastHeadingUiRef.current = compass;
        setHeadingDeg(compass);
      }

      const now = Date.now();
      if (now - lastPoseSendRef.current > 400) {
        lastPoseSendRef.current = now;
        const c = coordsRef.current;
        void realtimeRef.current?.sendPose({
          x: 0,
          y: 0,
          z: 0,
          yaw: (compass * Math.PI) / 180,
          lat: c?.lat,
          lng: c?.lng,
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
  }, [phase]);

  // Off-thread Web Worker person detection with imperative GPU target bracket (zero UI re-renders!)
  useEffect(() => {
    if (phase !== "active" || !cameraActive) {
      if (sightBoxRef.current) sightBoxRef.current.style.display = "none";
      setSightLocked(false);
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const zoomScale = isScoped ? (selectedGun === "sniper" ? 1.55 : 1.25) : 1;
    const stageW = isPortrait ? viewport.h : viewport.w;
    const stageH = isPortrait ? viewport.w : viewport.h;
    let lastStatus = getPersonDetectorStatus();
    let lastLocked = false;

    const runStep = async () => {
      if (cancelled) return;
      const t0 = performance.now();
      if (!document.hidden && videoRef.current) {
        const boxes = await detectVisiblePeople({
          video: videoRef.current,
          isPortrait,
          stageWidth: stageW,
          stageHeight: stageH,
          zoomScale,
        });
        if (cancelled) return;

        const st = getPersonDetectorStatus();
        if (st !== lastStatus) {
          lastStatus = st;
          setDetectorStatus(st);
        }

        const primary = boxes.find((b) => b.inCrosshair) ?? boxes[0] ?? null;
        const el = sightBoxRef.current;
        if (el) {
          if (primary) {
            el.style.display = "block";
            el.style.left = `${(primary.x * 100).toFixed(2)}%`;
            el.style.top = `${(primary.y * 100).toFixed(2)}%`;
            el.style.width = `${(primary.w * 100).toFixed(2)}%`;
            el.style.height = `${(primary.h * 100).toFixed(2)}%`;
          } else {
            el.style.display = "none";
          }
        }

        const now = Date.now();
        if (boxes.some((b) => b.inCrosshair)) {
          lastSightLockAtRef.current = now;
        }
        const nextLocked = now - lastSightLockAtRef.current < 280;
        if (nextLocked !== lastLocked) {
          lastLocked = nextLocked;
          setSightLocked(nextLocked);
        }
      }

      if (!cancelled) {
        const elapsed = performance.now() - t0;
        const waitMs = Math.max(95, Math.min(260, Math.round(elapsed * 0.9)));
        timer = setTimeout(() => void runStep(), waitMs);
      }
    };

    timer = setTimeout(() => void runStep(), 120);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [phase, cameraActive, isPortrait, viewport.w, viewport.h, isScoped, selectedGun]);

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

  const showMissAlert = useCallback((msg: string) => {
    setShotAlertText(msg);
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    alertTimerRef.current = setTimeout(() => setShotAlertText(null), 1150);
  }, []);

  const resolveActiveTarget = useCallback((): {
    target: RoomPlayerState | null;
    allEnemiesBehind: boolean;
  } => {
    const match = roomRef.current.activeMatch;
    if (!match) return { target: null, allEnemiesBehind: false };
    const aliveEnemies = Object.values(match.players).filter(
      (p) => p.playerId !== profile.id && p.status === "active"
    );
    if (aliveEnemies.length === 0) {
      return { target: null, allEnemiesBehind: false };
    }

    const c = coordsRef.current;
    if (c) {
      const geoEnemies = aliveEnemies
        .filter(
          (e) =>
            typeof e.pose.lat === "number" && typeof e.pose.lng === "number"
        )
        .map((e) => {
          const bearing = computeGeoBearingDeg(
            c.lat,
            c.lng,
            e.pose.lat!,
            e.pose.lng!
          );
          const relAngle = Math.abs(
            relativeCompassAngleDeg(bearing, headingRef.current)
          );
          return { enemy: e, relAngle };
        });

      if (geoEnemies.length === aliveEnemies.length) {
        geoEnemies.sort((a, b) => a.relAngle - b.relAngle);
        if (geoEnemies[0].relAngle > 110) {
          return { target: null, allEnemiesBehind: true };
        }
        return { target: geoEnemies[0].enemy, allEnemiesBehind: false };
      }
    }

    if (selectedFriendRef.current) {
      const picked = aliveEnemies.find(
        (e) => e.playerId === selectedFriendRef.current
      );
      if (picked) return { target: picked, allEnemiesBehind: false };
    }
    return { target: aliveEnemies[0] ?? null, allEnemiesBehind: false };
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
    setRecoilCount((c) => c + 1);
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

    const isPractice = roomRef.current.mode === "practice";
    const detectorReady = getPersonDetectorStatus() === "ready";
    const hasPersonInSight = Date.now() - lastSightLockAtRef.current < 280;

    if (!isPractice && cameraActiveRef.current && detectorReady && !hasPersonInSight) {
      showMissAlert("NO FRIEND IN SIGHT — AIM AT A FRIEND!");
      return;
    }

    const { target, allEnemiesBehind } = resolveActiveTarget();
    if (allEnemiesBehind) {
      showMissAlert("FRIEND IS BEHIND YOU!");
      return;
    }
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

    if (data.room) {
      setRoom(data.room);
      realtimeRef.current?.broadcastRoomUpdate(data.room);
    }
    setShotAlertText(null);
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
    showMissAlert,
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

  const stageStyle: React.CSSProperties = isPortrait
    ? {
        position: "absolute",
        top: "50%",
        left: "50%",
        width: viewport.h,
        height: viewport.w,
        transform: "translate(-50%, -50%) rotate(90deg)",
        overflow: "hidden",
      }
    : {
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        overflow: "hidden",
      };

  const zoomScale = isScoped ? (selectedGun === "sniper" ? 1.55 : 1.25) : 1;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "#04060f",
        overflow: "hidden",
      }}
    >
      <div ref={stageRef} style={stageStyle}>
        {/* Pure Live Rear Camera Feed of Your Real Surroundings (Zero 3D World) */}
        <video
          ref={videoRef}
          playsInline
          muted
          onClick={() => {
            if (phase === "active") void fireWeapon();
          }}
          style={
            isPortrait
              ? {
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  width: viewport.w,
                  height: viewport.h,
                  objectFit: "cover",
                  transform: `translate(-50%, -50%) rotate(-90deg) scale(${zoomScale})`,
                  transition: "transform 0.18s ease-out",
                  display: cameraActive && phase === "active" ? "block" : "none",
                }
              : {
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: `scale(${zoomScale})`,
                  transition: "transform 0.18s ease-out",
                  display: cameraActive && phase === "active" ? "block" : "none",
                }
          }
        />

        <div style={{ position: "absolute", inset: 0, zIndex: 20 }}>
          {phase === "active" && (
            <ArenaHUD
              room={room}
              match={room.activeMatch}
              localPlayerId={profile.id}
              isPortrait={isPortrait}
              cameraActive={cameraActive}
              connectionStatus={connectionStatus}
              latencyMs={latencyMs}
              surroundingSectors={surroundingSectors}
              sightBoxRef={sightBoxRef}
              sightLocked={sightLocked}
              detectorStatus={detectorStatus}
              selectedFriendId={selectedFriendId}
              selectedGun={selectedGun}
              ammo={ammo}
              isReloading={isReloading}
              isScoped={isScoped}
              recoilTrigger={recoilTrigger}
              recoilCount={recoilCount}
              hitMarkerAt={hitMarkerAt}
              lastHitText={lastHitText}
              shotAlertText={shotAlertText}
              tauntBanner={tauntBanner}
              damageFlashAt={damageFlashAt}
              lastDamageTaken={lastDamageTaken}
              lastAttackerName={lastAttackerName}
              onSelectGun={handleSelectGun}
              onSelectFriendTarget={setSelectedFriendId}
              onToggleScope={() => setIsScoped((s) => !s)}
              onReload={triggerReload}
              onTriggerDown={handleTriggerDown}
              onTriggerUp={handleTriggerUp}
              onSendTaunt={(text) => {
                realtimeRef.current?.sendTaunt(profile.username, text);
                setTauntBanner({ fromName: "YOU", text });
                if (tauntTimerRef.current) clearTimeout(tauntTimerRef.current);
                tauntTimerRef.current = setTimeout(() => setTauntBanner(null), 1600);
              }}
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
                padding: 16,
                background:
                  "radial-gradient(circle at 50% 25%, rgba(109,91,255,0.28), rgba(5,7,17,0.96))",
              }}
            >
              <div
                className="glass-card"
                style={{
                  width: "min(88%, 440px)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  textAlign: "center",
                  padding: 18,
                }}
              >
                <span className="badge-pill" style={{ alignSelf: "center" }}>
                  <Crosshair size={12} /> REAL SURROUNDINGS SHOOTER
                </span>
                <h2 className="font-display" style={{ fontSize: 24 }}>
                  {room.name}
                </h2>
                <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", lineHeight: 1.45 }}>
                  Your real surroundings are the battlefield. Spot your friends on
                  camera, pick a gun on the left, and shoot until their HP hits 0!
                </p>

                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: "12px 16px", fontSize: 15 }}
                  onClick={() => void startCameraShooter(true)}
                >
                  <Camera size={18} /> Open Camera &amp; Shoot
                </button>

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => void startCameraShooter(false)}
                  >
                    Play Without Camera
                  </button>
                  <button type="button" className="btn btn-sm" onClick={onExit}>
                    Back
                  </button>
                </div>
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
                padding: 16,
                background: "rgba(5, 7, 17, 0.96)",
              }}
            >
              <div
                className="glass-card"
                style={{
                  width: "min(86%, 400px)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  textAlign: "center",
                  borderColor: "var(--danger)",
                }}
              >
                <ShieldAlert size={34} color="#FF4D8D" style={{ margin: "0 auto" }} />
                <h2 style={{ fontSize: 19 }}>Allow Camera Access</h2>
                <p style={{ margin: 0, fontSize: 12, color: "#ffd2dc" }}>
                  {errorMsg || "Camera permission was blocked."}
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void startCameraShooter(true)}
                >
                  <RefreshCw size={16} /> Retry Camera
                </button>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => void startCameraShooter(false)}
                  >
                    Play Without Camera
                  </button>
                  <button type="button" className="btn btn-sm" onClick={onExit}>
                    Back
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
