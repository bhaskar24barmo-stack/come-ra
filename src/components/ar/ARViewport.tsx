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
import { ArenaHUD, type EnemyDirectionHint } from "./ArenaHUD";

interface PopupEntry {
  sprite: THREE.Sprite;
  expiresAt: number;
}

interface BulletTracerEntry {
  line: THREE.Line;
  expiresAt: number;
}

interface SparkEntry {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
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
  const [isPortrait, setIsPortrait] = useState(false);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("online");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lockedTarget, setLockedTarget] = useState<{
    player: RoomPlayerState;
    distance: number;
  } | null>(null);
  const [offscreenEnemies, setOffscreenEnemies] = useState<
    EnemyDirectionHint[]
  >([]);
  const [nearestEnemy, setNearestEnemy] = useState<{
    username: string;
    distance: number;
  } | null>(null);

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
  const sparksRef = useRef<SparkEntry[]>([]);

  const roomRef = useRef<RoomData>(initialRoom);
  const calibrationRef = useRef<CalibrationOffset>(IDENTITY_CALIBRATION);
  const localRawPoseRef = useRef({ x: 0, y: 1.5, z: 0, yaw: 0, pitch: 0 });
  const gyroRef = useRef(createGyroState());
  const targetQuatRef = useRef(new THREE.Quaternion());
  const prevHpRef = useRef<Map<string, number>>(new Map());
  const prevMembersCountRef = useRef<number>(initialRoom.members.length);
  const prevMatchStatusRef = useRef<string>(
    initialRoom.activeMatch?.status || "active"
  );
  const prevLockedIdRef = useRef<string | null>(null);
  const spectateRef = useRef<string | null>(null);
  const gunRef = useRef<GunId>(selectedGun);
  const ammoRef = useRef<number>(ammo);
  const reloadRef = useRef<boolean>(isReloading);
  const lockedRef = useRef<{ player: RoomPlayerState; distance: number } | null>(
    null
  );
  const scopedRef = useRef<boolean>(false);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoFireTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastRadarTickRef = useRef<number>(0);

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
    lockedRef.current = lockedTarget;
    const nextId = lockedTarget?.player.playerId ?? null;
    if (nextId && nextId !== prevLockedIdRef.current) {
      spatialAudio.playTone({
        type: "lock",
        enabled: settings.soundEnabled,
        volume: settings.volume,
      });
    }
    prevLockedIdRef.current = nextId;
  }, [lockedTarget, settings.soundEnabled, settings.volume]);

  useEffect(() => {
    scopedRef.current = isScoped;
  }, [isScoped]);

  useEffect(() => {
    spectateRef.current = spectatingTargetId;
  }, [spectatingTargetId]);

  useEffect(() => {
    const updateViewportSize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortrait(h > w);
      if (cameraRef.current && rendererRef.current) {
        cameraRef.current.aspect = w / h;
        cameraRef.current.updateProjectionMatrix();
        rendererRef.current.setSize(w, h);
      }
    };
    updateViewportSize();
    window.addEventListener("resize", updateViewportSize);
    window.addEventListener("orientationchange", updateViewportSize);
    return () => {
      window.removeEventListener("resize", updateViewportSize);
      window.removeEventListener("orientationchange", updateViewportSize);
    };
  }, []);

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

          const sparkColor = ps.hp <= 0 ? 0xff4d8d : 0x00f0ff;
          for (let i = 0; i < 8; i++) {
            const spark = new THREE.Mesh(
              new THREE.BoxGeometry(0.08, 0.08, 0.08),
              new THREE.MeshBasicMaterial({ color: sparkColor })
            );
            spark.position
              .copy(rig.root.position)
              .add(new THREE.Vector3(0, 1.15, 0));
            scene.add(spark);
            sparksRef.current.push({
              mesh: spark,
              vel: new THREE.Vector3(
                (Math.random() - 0.5) * 5,
                Math.random() * 4,
                (Math.random() - 0.5) * 5
              ),
              expiresAt: Date.now() + 450,
            });
          }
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
    if (autoFireTimerRef.current) clearInterval(autoFireTimerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (rendererRef.current) {
      rendererRef.current.setAnimationLoop(null);
      rendererRef.current.dispose();
      rendererRef.current = null;
    }
    try {
      const ori = window.screen?.orientation as unknown as {
        unlock?: () => void;
      };
      ori?.unlock?.();
    } catch {
      // Ignore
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
            status:
              ps.status === "active"
                ? "active"
                : ps.status === "dead"
                ? "dead"
                : "spectating",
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

      sparksRef.current = sparksRef.current.filter((sp) => {
        if (now >= sp.expiresAt) {
          scene.remove(sp.mesh);
          return false;
        }
        sp.vel.y -= dt * 9.8;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.rotation.x += dt * 8;
        sp.mesh.rotation.y += dt * 8;
        return true;
      });
    },
    [profile.id]
  );

  const updateEnemyTracking = useCallback(
    (camera: THREE.PerspectiveCamera) => {
      const match = roomRef.current.activeMatch;
      if (!match) {
        setLockedTarget(null);
        setOffscreenEnemies([]);
        setNearestEnemy(null);
        return;
      }

      const gun = GUNS[gunRef.current];
      const camPos = new THREE.Vector3();
      const camDir = new THREE.Vector3();
      camera.getWorldPosition(camPos);
      camera.getWorldDirection(camDir);
      camera.updateMatrixWorld();

      let best: { player: RoomPlayerState; distance: number; score: number } | null =
        null;
      let nearest: { username: string; distance: number } | null = null;
      const hints: EnemyDirectionHint[] = [];

      for (const ps of Object.values(match.players)) {
        if (ps.playerId === profile.id || ps.status !== "active") continue;
        const rig = rigsRef.current.get(ps.playerId);
        if (!rig) continue;

        const targetCenter = rig.root.position
          .clone()
          .add(new THREE.Vector3(0, 1.15, 0));
        const toTarget = targetCenter.clone().sub(camPos);
        const dist = toTarget.length();
        if (dist < 0.2) continue;

        if (!nearest || dist < nearest.distance) {
          nearest = { username: ps.username, distance: dist };
        }

        const camSpace = targetCenter.clone().applyMatrix4(camera.matrixWorldInverse);
        const isBehind = camSpace.z > 0;
        const ndc = targetCenter.clone().project(camera);

        if (isBehind || Math.abs(ndc.x) > 0.86) {
          const isLeft = isBehind ? camSpace.x > 0 : camSpace.x < 0;
          const vPct = Math.max(
            24,
            Math.min(76, 50 - ndc.y * (isBehind ? -20 : 28))
          );
          hints.push({
            id: ps.playerId,
            username: ps.username,
            color: ps.avatarColor,
            distance: dist,
            side: isBehind
              ? isLeft
                ? "behind-left"
                : "behind-right"
              : isLeft
              ? "left"
              : "right",
            verticalPct: vPct,
          });
        }

        if (dist <= gun.maxRange) {
          const dot = camDir.dot(toTarget.normalize());
          const lockThreshold =
            gun.id === "shotgun" ? 0.72 : gun.id === "sniper" ? 0.9 : 0.82;
          if (dot >= lockThreshold && (!best || dot > best.score)) {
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

      const now = Date.now();
      if (now - lastRadarTickRef.current > 110) {
        lastRadarTickRef.current = now;
        setOffscreenEnemies(hints);
        setNearestEnemy(nearest);
      }
    },
    [profile.id]
  );

  const startCameraShooter = useCallback(
    async (withCamera: boolean) => {
      stopEngines();
      setErrorMsg(null);

      try {
        try {
          const ori = window.screen?.orientation as unknown as {
            lock?: (o: string) => Promise<void>;
          };
          if (ori?.lock) {
            await ori.lock("landscape");
          }
        } catch {
          // Safari/desktop ignore orientation lock cleanly
        }

        const DevOri = window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<"granted" | "denied">;
        };
        if (typeof DevOri?.requestPermission === "function") {
          try {
            await DevOri.requestPermission();
          } catch {
            // Touch drag fallback
          }
        }

        if (withCamera) {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error(
              "Camera unavailable here. Use HTTPS or play without camera."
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

          const targetFov = scopedRef.current
            ? gunRef.current === "sniper"
              ? 36
              : 50
            : 68;
          if (Math.abs(built.camera.fov - targetFov) > 0.2) {
            built.camera.fov += (targetFov - built.camera.fov) * Math.min(1, dt * 14);
            built.camera.updateProjectionMatrix();
          }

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
              built.camera.quaternion.slerp(targetQuatRef.current, 0.42);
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
          updateEnemyTracking(built.camera);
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
    [buildThreeScene, stopEngines, syncMatchEntities, updateEnemyTracking]
  );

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
      const sens = scopedRef.current ? 0.0025 : 0.005;
      if (gyroRef.current.hasData) {
        gyroRef.current.yawOffset += dx * sens;
      } else {
        localRawPoseRef.current.yaw += dx * sens;
        localRawPoseRef.current.pitch = Math.max(
          -0.8,
          Math.min(0.8, localRawPoseRef.current.pitch + dy * sens)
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

      setSway({
        x: Math.max(-14, Math.min(14, ev.gamma * 0.3)),
        y: Math.max(-10, Math.min(10, (ev.beta - 75) * 0.22)),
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

  const fireWeaponAt = useCallback(
    async (target: RoomPlayerState | null) => {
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

      if (!target) return;

      const scene = sceneRef.current;
      const cam = cameraRef.current;
      const targetRig = rigsRef.current.get(target.playerId);
      if (scene && cam && targetRig) {
        const start = new THREE.Vector3();
        cam.getWorldPosition(start);
        start.y -= 0.16;
        const baseEnd = targetRig.root.position
          .clone()
          .add(new THREE.Vector3(0, 1.15, 0));

        const pellets = activeGunId === "shotgun" ? 5 : 1;
        for (let i = 0; i < pellets; i++) {
          const end = baseEnd.clone();
          if (pellets > 1) {
            end.x += (Math.random() - 0.5) * 0.65;
            end.y += (Math.random() - 0.5) * 0.55;
            end.z += (Math.random() - 0.5) * 0.65;
          }
          const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
          const mat = new THREE.LineBasicMaterial({ color: gun.color });
          const line = new THREE.Line(geo, mat);
          scene.add(line);
          tracersRef.current.push({ line, expiresAt: Date.now() + 180 });
        }
      }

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
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        died?: boolean;
        room?: RoomData;
      };

      if (!res.ok) {
        if (res.status !== 429) {
          toast(data.error || "Missed!", "error");
        }
        return;
      }

      if (data.room) setRoom(data.room);
      setHitMarkerAt(Date.now());
      spatialAudio.playTone({
        type: data.died ? "kill" : "hitmarker",
        enabled: settings.soundEnabled,
        volume: settings.volume,
      });
    },
    [
      profile.id,
      settings.hapticsEnabled,
      settings.soundEnabled,
      settings.volume,
      toast,
      triggerReload,
    ]
  );

  const handleTriggerDown = () => {
    void fireWeaponAt(lockedRef.current?.player ?? null);
    if (gunRef.current === "smg" && !autoFireTimerRef.current) {
      autoFireTimerRef.current = setInterval(() => {
        if (gunRef.current !== "smg" || ammoRef.current <= 0 || reloadRef.current) {
          if (autoFireTimerRef.current) {
            clearInterval(autoFireTimerRef.current);
            autoFireTimerRef.current = null;
          }
          return;
        }
        void fireWeaponAt(lockedRef.current?.player ?? null);
      }, 150);
    }
  };

  const handleTriggerUp = () => {
    if (autoFireTimerRef.current) {
      clearInterval(autoFireTimerRef.current);
      autoFireTimerRef.current = null;
    }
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
            isPortrait={isPortrait}
            connectionStatus={connectionStatus}
            latencyMs={latencyMs}
            lockedTarget={lockedTarget}
            offscreenEnemies={offscreenEnemies}
            nearestEnemy={nearestEnemy}
            selectedGun={selectedGun}
            ammo={ammo}
            isReloading={isReloading}
            isScoped={isScoped}
            recoilTrigger={recoilTrigger}
            hitMarkerAt={hitMarkerAt}
            damageFlashAt={damageFlashAt}
            swayX={sway.x}
            swayY={sway.y}
            spectatingTargetId={spectatingTargetId}
            onSelectGun={handleSelectGun}
            onToggleScope={() => setIsScoped((s) => !s)}
            onReload={triggerReload}
            onTriggerDown={handleTriggerDown}
            onTriggerUp={handleTriggerUp}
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
                <Crosshair size={12} /> HORIZONTAL CAMERA SHOOTER
              </span>
              <h2 className="font-display" style={{ fontSize: 26 }}>
                {room.name}
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)", lineHeight: 1.5 }}>
                Hold your phone <strong>horizontally</strong>, track enemies with
                the radar &amp; edge arrows, swap 4 guns on the left rail, and
                drop rivals to 0 HP!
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
      </div>
    </div>
  );
}
