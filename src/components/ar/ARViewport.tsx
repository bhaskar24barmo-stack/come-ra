"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Camera, RefreshCw, ShieldAlert, Crosshair } from "lucide-react";
import {
  IDENTITY_CALIBRATION,
  lerpSpatialPose,
  localToSharedPose,
  sharedToLocalPose,
} from "@/lib/ar/calibration";
import {
  computePhoneQuaternion,
  createGyroState,
  extractYawFromQuaternion,
} from "@/lib/ar/gyro";
import {
  createARTargetRig,
  createHitPopupSprite,
  updateARTargetLabel,
  type ARTargetRig,
} from "@/lib/ar/targets3d";
import { spatialAudio } from "@/lib/ar/audio";
import { RoomRealtimeClient } from "@/lib/multiplayer/sync";
import { GUNS } from "@/lib/game/constants";
import type {
  CalibrationOffset,
  ConnectionStatus,
  GunId,
  RoomData,
  RoomPlayerState,
  SpatialPose,
} from "@/lib/game/types";
import { useBarmo } from "../BarmoProvider";
import { ArenaHUD } from "./ArenaHUD";

interface PopupEntry {
  sprite: THREE.Sprite;
  expiresAt: number;
}

interface BulletTracerEntry {
  line: THREE.Line;
  expiresAt: number;
}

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
  const [gyroActive, setGyroActive] = useState(false);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("online");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lockedTarget, setLockedTarget] = useState<{
    player: RoomPlayerState;
    distance: number;
  } | null>(null);
  const [selectedGun, setSelectedGun] = useState<GunId>(
    profile.favoriteGun || "pistol"
  );
  const [ammo, setAmmo] = useState<number>(GUNS[profile.favoriteGun || "pistol"].magSize);
  const [isReloading, setIsReloading] = useState(false);
  const [recoilTrigger, setRecoilTrigger] = useState(0);
  const [hitMarkerAt, setHitMarkerAt] = useState(0);
  const [damageFlashAt, setDamageFlashAt] = useState(0);
  const [sway, setSway] = useState({ x: 0, y: 0 });
  const [spectatingTargetId, setSpectatingTargetId] = useState<string | null>(
    null
  );
  const [localSharedPose, setLocalSharedPose] = useState<SpatialPose>({
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    calibrated: false,
    updatedAt: Date.now(),
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const realtimeRef = useRef<RoomRealtimeClient | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const rigsRef = useRef<Map<string, ARTargetRig>>(new Map());
  const popupsRef = useRef<PopupEntry[]>([]);
  const tracersRef = useRef<BulletTracerEntry[]>([]);

  const roomRef = useRef<RoomData>(initialRoom);
  const calibrationRef = useRef<CalibrationOffset>(IDENTITY_CALIBRATION);
  const localRawPoseRef = useRef({ x: 0, y: 1.5, z: 0, yaw: 0, pitch: 0 });
  const gyroRef = useRef(createGyroState());
  const targetQuatRef = useRef(new THREE.Quaternion());
  const prevHpRef = useRef<Map<string, number>>(new Map());
  const prevMembersCountRef = useRef<number>(initialRoom.members.length);
  const spectateRef = useRef<string | null>(null);
  const gunRef = useRef<GunId>(selectedGun);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    gunRef.current = selectedGun;
  }, [selectedGun]);

  useEffect(() => {
    spectateRef.current = spectatingTargetId;
  }, [spectatingTargetId]);

  // Alert when a new friend connects to the room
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
        toast(`${newest.username} connected nearby — playing together!`, "success");
      }
    }
    prevMembersCountRef.current = count;
  }, [room.members, profile.id, settings.soundEnabled, settings.volume, toast]);

  // Connect multiplayer SSE + Supabase Realtime Broadcast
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

  // Damage popups, hit sound, and death alert when HP drops
  useEffect(() => {
    const match = room.activeMatch;
    if (!match) return;
    const scene = sceneRef.current;

    for (const ps of Object.values(match.players)) {
      const prevHp = prevHpRef.current.get(ps.playerId);
      if (prevHp !== undefined && prevHp > ps.hp) {
        const dmg = prevHp - ps.hp;
        const rig = rigsRef.current.get(ps.playerId);
        if (rig && scene) {
          const text = ps.hp <= 0 ? "DEAD!" : `-${dmg} HP`;
          const popup = createHitPopupSprite(
            text,
            ps.hp <= 0 ? "#FF4D8D" : "#39FF9C"
          );
          popup.position.copy(rig.root.position).add(new THREE.Vector3(0, 2.25, 0));
          scene.add(popup);
          popupsRef.current.push({
            sprite: popup,
            expiresAt: Date.now() + 950,
          });
          rig.hitFlashUntil = Date.now() + 260;
        }

        if (ps.playerId === profile.id) {
          setDamageFlashAt(Date.now());
          spatialAudio.triggerHaptic([60, 40, 90], settings.hapticsEnabled);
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
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (rendererRef.current) {
      rendererRef.current.setAnimationLoop(null);
      rendererRef.current.dispose();
      rendererRef.current = null;
    }
    rigsRef.current.clear();
  }, []);

  useEffect(() => stopEngines, [stopEngines]);

  const buildThreeScene = useCallback(
    (withCamera: boolean) => {
      const container = stageRef.current;
      if (!container) return null;

      const scene = new THREE.Scene();
      sceneRef.current = scene;

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;
      const camera = new THREE.PerspectiveCamera(68, width / height, 0.05, 120);
      camera.position.set(0, 1.5, 0);
      cameraRef.current = camera;

      const renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
      const dprCap = settings.quality === "Ultra" ? 2 : 1.5;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
      renderer.setSize(width, height);

      container.innerHTML = "";
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      const hemi = new THREE.HemisphereLight(0xdaf4ff, 0x1a2038, 1.2);
      scene.add(hemi);

      if (!withCamera) {
        const grid = new THREE.GridHelper(40, 40, 0x00f0ff, 0x1f2847);
        scene.add(grid);
      }

      return { scene, camera, renderer };
    },
    [settings.quality]
  );

  const syncMatchEntities = useCallback(
    (scene: THREE.Scene, dt: number, now: number) => {
      const match = roomRef.current.activeMatch;
      if (!match) return;
      const cal = calibrationRef.current;

      const activeIds = new Set<string>();
      for (const ps of Object.values(match.players)) {
        if (ps.playerId === profile.id) continue;
        activeIds.add(ps.playerId);

        let rig = rigsRef.current.get(ps.playerId);
        if (!rig) {
          rig = createARTargetRig({
            id: ps.playerId,
            username: ps.username,
            color: ps.avatarColor,
            hp: ps.hp,
            maxHp: ps.maxHp,
            status: ps.status === "active" ? "active" : ps.status === "dead" ? "dead" : "spectating",
          });
          scene.add(rig.root);
          rigsRef.current.set(ps.playerId, rig);
        }

        let targetPose = ps.pose;
        if (ps.isBot && ps.status === "active") {
          const idx = ps.playerId.endsWith("1")
            ? 0
            : ps.playerId.endsWith("2")
            ? 1
            : 2;
          const baseAngle =
            (idx * Math.PI * 2) / 3 + now * (0.00045 + idx * 0.00012);
          const radius = 3.2 + Math.sin(now * 0.0014 + idx) * 0.65;
          targetPose = {
            ...ps.pose,
            x: Math.sin(baseAngle) * radius,
            z: Math.cos(baseAngle) * radius,
            y: Math.sin(now * 0.0025 + idx * 2) * 0.35,
          };
        }

        const localTarget = sharedToLocalPose(targetPose, cal);
        const lerped = lerpSpatialPose(
          {
            x: rig.root.position.x,
            y: rig.root.position.y,
            z: rig.root.position.z,
            yaw: rig.root.rotation.y,
          },
          localTarget,
          Math.min(1, dt * 10)
        );
        rig.root.position.set(lerped.x, lerped.y, lerped.z);

        rig.outerRing.rotation.z += dt * 1.8;
        rig.innerCore.rotation.y += dt * 2.4;

        if (rig.hitFlashUntil > now) {
          rig.ringGroup.scale.setScalar(1.28 + Math.sin(now * 0.08) * 0.14);
        } else {
          rig.ringGroup.scale.setScalar(ps.status === "dead" ? 0.35 : 1);
        }

        updateARTargetLabel(rig, {
          id: ps.playerId,
          username: ps.username,
          color: ps.avatarColor,
          hp: ps.hp,
          maxHp: ps.maxHp,
          status:
            ps.status === "active"
              ? "active"
              : ps.status === "dead"
              ? "dead"
              : "spectating",
        });
      }

      for (const [pid, rig] of rigsRef.current.entries()) {
        if (!activeIds.has(pid)) {
          scene.remove(rig.root);
          rigsRef.current.delete(pid);
        }
      }

      popupsRef.current = popupsRef.current.filter((p) => {
        if (now >= p.expiresAt) {
          scene.remove(p.sprite);
          return false;
        }
        p.sprite.position.y += dt * 0.85;
        return true;
      });

      tracersRef.current = tracersRef.current.filter((b) => {
        if (now >= b.expiresAt) {
          scene.remove(b.line);
          return false;
        }
        return true;
      });
    },
    [profile.id]
  );

  const updateTargetLock = useCallback(
    (camera: THREE.Camera) => {
      const match = roomRef.current.activeMatch;
      if (!match) {
        setLockedTarget(null);
        return;
      }

      const gun = GUNS[gunRef.current];
      const camPos = new THREE.Vector3();
      const camDir = new THREE.Vector3();
      camera.getWorldPosition(camPos);
      camera.getWorldDirection(camDir);

      let best: { player: RoomPlayerState; distance: number; score: number } | null =
        null;

      for (const ps of Object.values(match.players)) {
        if (ps.playerId === profile.id || ps.status !== "active") continue;
        const rig = rigsRef.current.get(ps.playerId);
        if (!rig) continue;

        const targetCenter = rig.root.position
          .clone()
          .add(new THREE.Vector3(0, 1.15, 0));
        const toTarget = targetCenter.clone().sub(camPos);
        const dist = toTarget.length();
        if (dist > gun.maxRange || dist < 0.2) continue;

        const dot = camDir.dot(toTarget.normalize());
        const lockThreshold = gun.id === "shotgun" ? 0.72 : gun.id === "sniper" ? 0.9 : 0.82;
        if (dot >= lockThreshold) {
          if (!best || dot > best.score) {
            best = { player: ps, distance: dist, score: dot };
          }
        }
      }

      setLockedTarget((prev) => {
        if (!best && !prev) return prev;
        if (
          best &&
          prev &&
          best.player.playerId === prev.player.playerId &&
          Math.abs(best.distance - prev.distance) < 0.15
        ) {
          return prev;
        }
        return best ? { player: best.player, distance: best.distance } : null;
      });
    },
    [profile.id]
  );

  const startCameraShooter = useCallback(
    async (withCamera: boolean) => {
      stopEngines();
      setErrorMsg(null);

      try {
        // Request iOS 13+ DeviceOrientation permission inside user tap
        const DevOri = window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<"granted" | "denied">;
        };
        if (typeof DevOri?.requestPermission === "function") {
          try {
            await DevOri.requestPermission();
          } catch {
            // Touch drag still works
          }
        }

        if (withCamera) {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error(
              "Camera unavailable here. Use HTTPS or play in 3D Mode."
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

        const built = buildThreeScene(withCamera);
        if (!built) throw new Error("3D engine failed to initialize.");
        setPhase("active");

        let lastTime = performance.now();
        built.renderer.setAnimationLoop((time) => {
          const dt = Math.min(0.05, (time - lastTime) / 1000);
          lastTime = time;

          const spectateId = spectateRef.current;
          const spectated = spectateId
            ? roomRef.current.activeMatch?.players[spectateId]
            : null;

          if (spectated) {
            const loc = sharedToLocalPose(spectated.pose, calibrationRef.current);
            built.camera.position.set(
              loc.x + Math.sin(loc.yaw) * 2.4,
              1.85,
              loc.z + Math.cos(loc.yaw) * 2.4
            );
            built.camera.lookAt(loc.x, 1.15, loc.z);
          } else {
            const raw = localRawPoseRef.current;
            built.camera.position.set(raw.x, raw.y, raw.z);

            if (gyroRef.current.hasData) {
              computePhoneQuaternion(gyroRef.current, targetQuatRef.current);
              built.camera.quaternion.slerp(targetQuatRef.current, 0.38);
              localRawPoseRef.current.yaw = extractYawFromQuaternion(
                built.camera.quaternion
              );
            } else {
              built.camera.rotation.order = "YXZ";
              built.camera.rotation.y = raw.yaw;
              built.camera.rotation.x = raw.pitch;
            }
          }

          const shared = localToSharedPose(
            { ...localRawPoseRef.current, y: 0 },
            calibrationRef.current
          );
          setLocalSharedPose(shared);
          void realtimeRef.current?.sendPose(shared);

          syncMatchEntities(built.scene, dt, Date.now());
          updateTargetLock(built.camera);
          built.renderer.render(built.scene, built.camera);
        });
      } catch (err) {
        stopEngines();
        const msg =
          err instanceof Error ? err.message : "Camera permission was denied.";
        setErrorMsg(msg);
        setPhase("error");
      }
    },
    [buildThreeScene, stopEngines, syncMatchEntities, updateTargetLock]
  );

  // Full phone-movement Gyroscope + Touch-drag + Reactive gun sway
  useEffect(() => {
    if (phase !== "active") return;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement)?.closest("button")) return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (gyroRef.current.hasData) {
        gyroRef.current.yawOffset += dx * 0.004;
      } else {
        localRawPoseRef.current.yaw += dx * 0.005;
        localRawPoseRef.current.pitch = Math.max(
          -0.8,
          Math.min(0.8, localRawPoseRef.current.pitch + dy * 0.005)
        );
      }
    };
    const onUp = () => {
      dragging = false;
    };

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha === null || ev.beta === null || ev.gamma === null) return;
      if (!gyroRef.current.hasData) {
        gyroRef.current.yawOffset = -THREE.MathUtils.degToRad(ev.alpha);
        gyroRef.current.hasData = true;
        setGyroActive(true);
      }
      gyroRef.current.alpha = ev.alpha;
      gyroRef.current.beta = ev.beta;
      gyroRef.current.gamma = ev.gamma;
      gyroRef.current.screenOrient =
        window.screen?.orientation?.angle ??
        (typeof window.orientation === "number" ? window.orientation : 0);

      // Reactive weapon sway from phone tilt
      setSway({
        x: Math.max(-14, Math.min(14, ev.gamma * 0.35)),
        y: Math.max(-12, Math.min(12, (ev.beta - 75) * 0.25)),
      });
    };

    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("deviceorientation", onOrientation);

    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("deviceorientation", onOrientation);
    };
  }, [phase]);

  const handleRecenterGyro = () => {
    if (gyroRef.current.hasData) {
      gyroRef.current.yawOffset = -THREE.MathUtils.degToRad(gyroRef.current.alpha);
    } else {
      localRawPoseRef.current.yaw = 0;
      localRawPoseRef.current.pitch = 0;
    }
    toast("Aim centered!", "success");
  };

  const handleSelectGun = (gunId: GunId) => {
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    setSelectedGun(gunId);
    setAmmo(GUNS[gunId].magSize);
    setIsReloading(false);
    spatialAudio.playTone({
      type: "reload",
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
  };

  const triggerReload = useCallback(() => {
    const gun = GUNS[gunRef.current];
    if (isReloading) return;
    setIsReloading(true);
    spatialAudio.playTone({
      type: "reload",
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
    reloadTimerRef.current = setTimeout(() => {
      setAmmo(gun.magSize);
      setIsReloading(false);
    }, gun.reloadMs);
  }, [isReloading, settings.soundEnabled, settings.volume]);

  const fireWeaponAt = async (target: RoomPlayerState | null) => {
    if (isReloading) return;
    if (ammo <= 0) {
      triggerReload();
      return;
    }

    const gun = GUNS[selectedGun];

    // Reactive gun kick, gunshot audio, and haptic feedback even if firing into open air!
    setRecoilTrigger(Date.now());
    setAmmo((prev) => {
      const next = Math.max(0, prev - 1);
      if (next === 0) {
        setTimeout(() => triggerReload(), 160);
      }
      return next;
    });

    spatialAudio.playGunShot({
      gunId: selectedGun,
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
    spatialAudio.triggerHaptic(
      selectedGun === "shotgun" || selectedGun === "sniper" ? 65 : 30,
      settings.hapticsEnabled
    );

    if (!target) return;

    // 3D neon tracer from gun barrel to target
    const scene = sceneRef.current;
    const cam = cameraRef.current;
    const targetRig = rigsRef.current.get(target.playerId);
    if (scene && cam && targetRig) {
      const start = new THREE.Vector3();
      cam.getWorldPosition(start);
      start.y -= 0.16;
      const end = targetRig.root.position
        .clone()
        .add(new THREE.Vector3(0, 1.15, 0));
      const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const mat = new THREE.LineBasicMaterial({ color: gun.color });
      const line = new THREE.Line(geo, mat);
      scene.add(line);
      tracersRef.current.push({ line, expiresAt: Date.now() + 180 });
    }

    const res = await fetch("/api/combat/tag", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({
        roomCode: room.code,
        attackerId: profile.id,
        targetId: target.playerId,
        gunId: selectedGun,
      }),
    });

    const data = (await res.json()) as {
      error?: string;
      room?: RoomData;
    };

    if (!res.ok) {
      toast(data.error || "Missed!", "error");
      return;
    }

    if (data.room) setRoom(data.room);
    setHitMarkerAt(Date.now());
    spatialAudio.playTone({
      type: "hitmarker",
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
  };

  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (phase !== "active") return;
    const cam = cameraRef.current;
    const container = stageRef.current;
    if (!cam || !container) return;
    const rect = container.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, cam);
    const hitTargets = Array.from(rigsRef.current.values()).map((r) => r.hitTarget);
    const hits = raycaster.intersectObjects(hitTargets, false);
    if (hits.length > 0) {
      const pid = hits[0].object.userData?.targetPlayerId as string | undefined;
      const target = pid ? roomRef.current.activeMatch?.players[pid] : undefined;
      if (target && target.status === "active") {
        void fireWeaponAt(target);
        return;
      }
    }
    void fireWeaponAt(lockedTarget?.player ?? null);
  };

  const handleStepMove = (forward: number, strafe: number) => {
    const yaw = localRawPoseRef.current.yaw;
    localRawPoseRef.current.x += -Math.sin(yaw) * forward + Math.cos(yaw) * strafe;
    localRawPoseRef.current.z += -Math.cos(yaw) * forward - Math.sin(yaw) * strafe;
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
      setSpectatingTargetId(null);
      setAmmo(GUNS[selectedGun].magSize);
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
      <video
        ref={videoRef}
        playsInline
        muted
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          display: cameraActive && phase === "active" ? "block" : "none",
        }}
      />

      <div
        ref={stageRef}
        onClick={handleStageTap}
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
        }}
      />

      <div style={{ position: "absolute", inset: 0, zIndex: 20 }}>
        {phase === "active" && (
          <ArenaHUD
            room={room}
            match={room.activeMatch}
            localPlayerId={profile.id}
            localPose={localSharedPose}
            gyroActive={gyroActive}
            connectionStatus={connectionStatus}
            latencyMs={latencyMs}
            lockedTarget={lockedTarget}
            selectedGun={selectedGun}
            ammo={ammo}
            isReloading={isReloading}
            recoilTrigger={recoilTrigger}
            hitMarkerAt={hitMarkerAt}
            damageFlashAt={damageFlashAt}
            swayX={sway.x}
            swayY={sway.y}
            spectatingTargetId={spectatingTargetId}
            onSelectGun={handleSelectGun}
            onReload={triggerReload}
            onFireShot={() => void fireWeaponAt(lockedTarget?.player ?? null)}
            onRecenterGyro={handleRecenterGyro}
            onSelectSpectateTarget={setSpectatingTargetId}
            onRematch={handleRematch}
            onExit={() => {
              stopEngines();
              onExit();
            }}
            onStepMove={handleStepMove}
          />
        )}

        {/* Instant Camera Shooter Start Gate */}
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
                width: "min(94vw, 420px)",
                display: "flex",
                flexDirection: "column",
                gap: 14,
                textAlign: "center",
                padding: 22,
              }}
            >
              <span className="badge-pill" style={{ alignSelf: "center" }}>
                <Crosshair size={12} /> PHONE CAMERA SHOOTER
              </span>
              <h2 className="font-display" style={{ fontSize: 26 }}>
                {room.name}
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
                Turn your phone to aim, switch between 4 guns, and shoot friends
                or targets until their HP hits 0!
              </p>

              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: "15px 18px", fontSize: 15 }}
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

        {/* Camera Permission Recovery */}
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
      </div>
    </div>
  );
}
