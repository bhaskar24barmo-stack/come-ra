"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { AlertTriangle, Camera, RefreshCw, ShieldAlert } from "lucide-react";
import {
  detectARCapabilities,
  type ARCompatibilityReport,
} from "@/lib/ar/capabilities";
import {
  createCalibrationFromLocalPose,
  IDENTITY_CALIBRATION,
  lerpSpatialPose,
  localToSharedPose,
  sharedToLocalPose,
} from "@/lib/ar/calibration";
import {
  createAvatarRig,
  createDamagePopupSprite,
  updateAvatarLabel,
  type AvatarRig,
} from "@/lib/ar/avatar3d";
import { spatialAudio } from "@/lib/ar/audio";
import { RoomRealtimeClient } from "@/lib/multiplayer/sync";
import { PULSE_MAX_RANGE_METERS } from "@/lib/game/constants";
import type {
  ARTrackingMode,
  CalibrationOffset,
  ConnectionStatus,
  PlacedARObject,
  RoomData,
  RoomPlayerState,
  SpatialPose,
} from "@/lib/game/types";
import { useBarmo } from "../BarmoProvider";
import { ArenaHUD } from "./ArenaHUD";

interface DamagePopupEntry {
  sprite: THREE.Sprite;
  expiresAt: number;
}

interface PulseBeamEntry {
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
  const { profile, settings, toast, grantXp, unlockAchievement } = useBarmo();

  const [room, setRoom] = useState<RoomData>(initialRoom);
  const [compat, setCompat] = useState<ARCompatibilityReport | null>(null);
  const [phase, setPhase] = useState<"setup" | "active" | "error">("setup");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [trackingMode, setTrackingMode] = useState<ARTrackingMode>("3d-fallback");
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("online");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [fps, setFps] = useState<number>(60);
  const [calibration, setCalibration] =
    useState<CalibrationOffset>(IDENTITY_CALIBRATION);
  const [placeMode, setPlaceMode] = useState(false);
  const [selectedKind, setSelectedKind] =
    useState<PlacedARObject["kind"]>("beacon");
  const [lockedTarget, setLockedTarget] = useState<{
    player: RoomPlayerState;
    distance: number;
  } | null>(null);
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
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const xrSessionRef = useRef<XRSession | null>(null);
  const realtimeRef = useRef<RoomRealtimeClient | null>(null);

  // Mutable 3D engine state refs for 60fps loop without re-renders
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const rigsRef = useRef<Map<string, AvatarRig>>(new Map());
  const placedMeshesRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const checkpointMeshesRef = useRef<Map<string, THREE.Group>>(new Map());
  const popupsRef = useRef<DamagePopupEntry[]>([]);
  const beamsRef = useRef<PulseBeamEntry[]>([]);
  const reticleRef = useRef<THREE.Mesh | null>(null);

  const roomRef = useRef<RoomData>(initialRoom);
  const calibrationRef = useRef<CalibrationOffset>(IDENTITY_CALIBRATION);
  const localRawPoseRef = useRef({ x: 0, y: 1.5, z: 0, yaw: 0, pitch: 0 });
  const prevHpRef = useRef<Map<string, { hp: number; shield: number }>>(
    new Map()
  );
  const spectateRef = useRef<string | null>(null);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    calibrationRef.current = calibration;
  }, [calibration]);

  useEffect(() => {
    spectateRef.current = spectatingTargetId;
  }, [spectatingTargetId]);

  // Initial capability check
  useEffect(() => {
    void detectARCapabilities().then(setCompat);
  }, []);

  // Connect multiplayer SSE + optional Supabase Broadcast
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

  // Detect server HP/shield changes to spawn 3D damage popups & audio alerts
  useEffect(() => {
    const match = room.activeMatch;
    if (!match) return;
    const scene = sceneRef.current;

    for (const ps of Object.values(match.players)) {
      const prev = prevHpRef.current.get(ps.playerId);
      if (prev) {
        const hpLoss = prev.hp - ps.hp;
        const shLoss = prev.shield - ps.shield;
        if (hpLoss > 0 || shLoss > 0) {
          const rig = rigsRef.current.get(ps.playerId);
          if (rig && scene) {
            const label =
              ps.hp <= 0
                ? "ELIMINATED!"
                : shLoss > 0 && hpLoss === 0
                ? `-${shLoss} SHD`
                : `-${hpLoss + shLoss}`;
            const popup = createDamagePopupSprite(
              label,
              ps.hp <= 0 ? "#FF5C7A" : shLoss > 0 ? "#00E5FF" : "#FFB84D"
            );
            popup.position.copy(rig.root.position).add(new THREE.Vector3(0, 2.35, 0));
            scene.add(popup);
            popupsRef.current.push({
              sprite: popup,
              expiresAt: Date.now() + 900,
            });
            rig.hitFlashUntil = Date.now() + 220;
          }

          if (ps.playerId === profile.id) {
            spatialAudio.triggerHaptic([60, 40, 80], settings.hapticsEnabled);
            spatialAudio.playTone({
              type: ps.hp <= 0 ? "eliminate" : "hit",
              enabled: settings.soundEnabled,
              volume: settings.volume,
            });
          }
        }
      }
      prevHpRef.current.set(ps.playerId, { hp: ps.hp, shield: ps.shield });
    }
  }, [room, profile.id, settings.hapticsEnabled, settings.soundEnabled, settings.volume]);

  const stopEngines = useCallback(() => {
    if (xrSessionRef.current) {
      void xrSessionRef.current.end().catch(() => undefined);
      xrSessionRef.current = null;
    }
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
    placedMeshesRef.current.clear();
    checkpointMeshesRef.current.clear();
  }, []);

  useEffect(() => stopEngines, [stopEngines]);

  const buildThreeScene = useCallback(
    (mode: ARTrackingMode) => {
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
        antialias: settings.quality !== "Low",
        powerPreference: "high-performance",
      });
      const dprCap =
        settings.quality === "Low" ? 1 : settings.quality === "Medium" ? 1.5 : 2;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = settings.quality !== "Low";
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.xr.enabled = mode === "webxr-ar";

      container.innerHTML = "";
      container.appendChild(renderer.domElement);
      rendererRef.current = renderer;

      // Realistic hemisphere + directional sunlight with shadow-receiving ground plane
      const hemi = new THREE.HemisphereLight(0xdaf4ff, 0x1a2038, 1.15);
      const dir = new THREE.DirectionalLight(0xffffff, 1.5);
      dir.position.set(4, 9, 5);
      dir.castShadow = settings.quality !== "Low";
      dir.shadow.mapSize.set(1024, 1024);
      scene.add(hemi, dir);

      const shadowFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(80, 80),
        new THREE.ShadowMaterial({ opacity: 0.35 })
      );
      shadowFloor.rotation.x = -Math.PI / 2;
      shadowFloor.receiveShadow = true;
      scene.add(shadowFloor);

      // Show spatial reference grid in 3D Fallback (or subtle calibration ring in camera preview)
      if (mode === "3d-fallback") {
        const grid = new THREE.GridHelper(40, 40, 0x00e5ff, 0x202b4a);
        scene.add(grid);
      }

      // Origin anchor marker at calibrated (0, 0, 0)
      const originRing = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.55, 32),
        new THREE.MeshBasicMaterial({
          color: 0xa3ffcb,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.75,
        })
      );
      originRing.rotation.x = -Math.PI / 2;
      originRing.position.y = 0.015;
      scene.add(originRing);

      // Surface placement reticle (used by WebXR hit-test & camera preview raycast)
      const reticle = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.2, 24).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          side: THREE.DoubleSide,
        })
      );
      reticle.matrixAutoUpdate = false;
      reticle.visible = false;
      scene.add(reticle);
      reticleRef.current = reticle;

      return { scene, camera, renderer };
    },
    [settings.quality]
  );

  const syncMatchEntities = useCallback(
    (scene: THREE.Scene, dt: number, now: number) => {
      const match = roomRef.current.activeMatch;
      if (!match) return;
      const cal = calibrationRef.current;

      // Sync player avatars
      const activeIds = new Set<string>();
      for (const ps of Object.values(match.players)) {
        if (ps.playerId === profile.id) continue;
        activeIds.add(ps.playerId);

        let rig = rigsRef.current.get(ps.playerId);
        if (!rig) {
          rig = createAvatarRig(ps);
          scene.add(rig.root);
          rigsRef.current.set(ps.playerId, rig);
        }

        const localTarget = sharedToLocalPose(ps.pose, cal);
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
        rig.root.rotation.y = lerped.yaw;

        // Idle hover & hit flash
        rig.bodyGroup.position.y = Math.sin(now * 0.004 + lerped.x) * 0.06;
        const coreMat = rig.coreMesh.material as THREE.MeshStandardMaterial;
        coreMat.emissiveIntensity = rig.hitFlashUntil > now ? 4.0 : 1.4;

        updateAvatarLabel(rig, ps);
      }

      // Remove departed players
      for (const [pid, rig] of rigsRef.current.entries()) {
        if (!activeIds.has(pid)) {
          scene.remove(rig.root);
          rigsRef.current.delete(pid);
        }
      }

      // Sync placed virtual AR objects
      for (const obj of match.placedObjects) {
        if (placedMeshesRef.current.has(obj.id)) continue;
        const geo =
          obj.kind === "pylon"
            ? new THREE.CylinderGeometry(0.12, 0.2, 0.9, 8)
            : obj.kind === "orb"
            ? new THREE.SphereGeometry(0.24, 16, 16)
            : obj.kind === "prism"
            ? new THREE.OctahedronGeometry(0.28, 0)
            : new THREE.BoxGeometry(0.36, 0.36, 0.36);

        const mat = new THREE.MeshStandardMaterial({
          color: obj.color || "#00E5FF",
          emissive: obj.color || "#00E5FF",
          emissiveIntensity: 0.55,
          metalness: 0.4,
          roughness: 0.2,
        });
        const mesh = new THREE.Mesh(geo, mat);
        const localPos = sharedToLocalPose(
          { x: obj.x, y: obj.y, z: obj.z, yaw: 0 },
          cal
        );
        mesh.position.set(localPos.x, localPos.y + 0.25, localPos.z);
        mesh.castShadow = true;
        scene.add(mesh);
        placedMeshesRef.current.set(obj.id, mesh);
      }

      // Sync Free Explore checkpoints
      for (const cp of match.checkpoints) {
        let group = checkpointMeshesRef.current.get(cp.id);
        const discovered = cp.discoveredBy.includes(profile.id);
        if (!group) {
          group = new THREE.Group();
          const pillar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.18, 0.18, 1.8, 16, 1, true),
            new THREE.MeshBasicMaterial({
              color: discovered ? 0x556688 : 0x00e5ff,
              transparent: true,
              opacity: 0.32,
              side: THREE.DoubleSide,
            })
          );
          pillar.position.y = 0.9;
          const crystal = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.26, 0),
            new THREE.MeshStandardMaterial({
              color: 0xa3ffcb,
              emissive: 0x00e5ff,
              emissiveIntensity: 1.1,
            })
          );
          crystal.position.y = 1.45;
          group.add(pillar, crystal);
          scene.add(group);
          checkpointMeshesRef.current.set(cp.id, group);
        }
        const localPos = sharedToLocalPose({ x: cp.x, y: cp.y, z: cp.z, yaw: 0 }, cal);
        group.position.set(localPos.x, localPos.y, localPos.z);
        group.rotation.y += dt * 1.4;
        group.visible = !discovered;
      }

      // Animate & prune damage popups & pulse beams
      popupsRef.current = popupsRef.current.filter((p) => {
        if (now >= p.expiresAt) {
          scene.remove(p.sprite);
          return false;
        }
        p.sprite.position.y += dt * 0.7;
        return true;
      });

      beamsRef.current = beamsRef.current.filter((b) => {
        if (now >= b.expiresAt) {
          scene.remove(b.line);
          return false;
        }
        return true;
      });
    },
    [profile.id]
  );

  const updateTargetLock = useCallback((camera: THREE.Camera) => {
    const match = roomRef.current.activeMatch;
    if (!match) {
      setLockedTarget(null);
      return;
    }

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
        .add(new THREE.Vector3(0, 1.1, 0));
      const toTarget = targetCenter.clone().sub(camPos);
      const dist = toTarget.length();
      if (dist > PULSE_MAX_RANGE_METERS || dist < 0.2) continue;

      const dot = camDir.dot(toTarget.normalize());
      if (dot >= 0.86) {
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
  }, [profile.id]);

  const startExperience = useCallback(
    async (requestedMode: ARTrackingMode) => {
      stopEngines();
      setErrorMsg(null);

      try {
        let activeMode = requestedMode;

        // 1. WebXR immersive-ar path
        if (requestedMode === "webxr-ar") {
          if (!navigator.xr) {
            throw new Error("WebXR is not supported on this browser.");
          }
          const built = buildThreeScene("webxr-ar");
          if (!built) throw new Error("Failed to initialize Three.js renderer.");

          const session = await navigator.xr.requestSession("immersive-ar", {
            requiredFeatures: ["hit-test", "local-floor"],
            optionalFeatures: ["dom-overlay", "anchors"],
            domOverlay: overlayRef.current ? { root: overlayRef.current } : undefined,
          });
          xrSessionRef.current = session;
          setTrackingMode("webxr-ar");
          setPhase("active");

          await built.renderer.xr.setSession(session);
          const refSpace = await session.requestReferenceSpace("local-floor");
          const viewerSpace = await session.requestReferenceSpace("viewer");
          const hitTestSource = session.requestHitTestSource
            ? await session.requestHitTestSource({ space: viewerSpace })
            : undefined;

          session.addEventListener("end", () => {
            stopEngines();
            setPhase("setup");
          });

          let lastTime = performance.now();
          let frameCounter = 0;
          let fpsWindowStart = performance.now();

          built.renderer.setAnimationLoop((time, frame) => {
            const dt = Math.min(0.05, (time - lastTime) / 1000);
            lastTime = time;

            frameCounter += 1;
            if (time - fpsWindowStart >= 1000) {
              setFps(frameCounter);
              frameCounter = 0;
              fpsWindowStart = time;
            }

            if (frame) {
              const pose = frame.getViewerPose(refSpace);
              if (pose) {
                const pos = pose.transform.position;
                const ori = pose.transform.orientation;
                const q = new THREE.Quaternion(ori.x, ori.y, ori.z, ori.w);
                const euler = new THREE.Euler().setFromQuaternion(q, "YXZ");
                localRawPoseRef.current = {
                  x: pos.x,
                  y: 0,
                  z: pos.z,
                  yaw: euler.y,
                  pitch: euler.x,
                };
                const shared = localToSharedPose(
                  localRawPoseRef.current,
                  calibrationRef.current
                );
                setLocalSharedPose(shared);
                void realtimeRef.current?.sendPose(shared);
              }

              if (hitTestSource && reticleRef.current) {
                const results = frame.getHitTestResults(hitTestSource);
                if (results.length > 0) {
                  const hitPose = results[0].getPose(refSpace);
                  if (hitPose) {
                    reticleRef.current.visible = true;
                    reticleRef.current.matrix.fromArray(
                      hitPose.transform.matrix
                    );
                  }
                } else {
                  reticleRef.current.visible = false;
                }
              }
            }

            syncMatchEntities(built.scene, dt, Date.now());
            updateTargetLock(built.camera);
            built.renderer.render(built.scene, built.camera);
          });
          return;
        }

        // 2. Non-AR Camera Preview path (getUserMedia + Three.js + Gyro/Touch)
        if (requestedMode === "camera-preview") {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error("Camera API unavailable in this browser.");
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

          // Request iOS 13+ DeviceOrientation permission if present
          const DevOri = window.DeviceOrientationEvent as unknown as {
            requestPermission?: () => Promise<"granted" | "denied">;
          };
          if (typeof DevOri?.requestPermission === "function") {
            try {
              await DevOri.requestPermission();
            } catch {
              // Touch look still works
            }
          }
        } else {
          activeMode = "3d-fallback";
        }

        const built = buildThreeScene(activeMode);
        if (!built) throw new Error("WebGL initialization failed.");

        setTrackingMode(activeMode);
        setPhase("active");

        let lastTime = performance.now();
        let frameCounter = 0;
        let fpsWindowStart = performance.now();

        built.renderer.setAnimationLoop((time) => {
          const dt = Math.min(0.05, (time - lastTime) / 1000);
          lastTime = time;

          frameCounter += 1;
          if (time - fpsWindowStart >= 1000) {
            setFps(frameCounter);
            frameCounter = 0;
            fpsWindowStart = time;
          }

          // If spectating another player, follow their avatar viewpoint
          const spectateId = spectateRef.current;
          const spectated = spectateId
            ? roomRef.current.activeMatch?.players[spectateId]
            : null;
          if (spectated) {
            const loc = sharedToLocalPose(spectated.pose, calibrationRef.current);
            built.camera.position.set(
              loc.x + Math.sin(loc.yaw) * 2.4,
              1.9,
              loc.z + Math.cos(loc.yaw) * 2.4
            );
            built.camera.lookAt(loc.x, 1.1, loc.z);
          } else {
            const raw = localRawPoseRef.current;
            built.camera.position.set(raw.x, raw.y, raw.z);
            built.camera.rotation.order = "YXZ";
            built.camera.rotation.y = raw.yaw;
            built.camera.rotation.x = raw.pitch;
          }

          // Show ground reticle when in placement mode
          if (reticleRef.current) {
            if (placeMode) {
              const fwd = new THREE.Vector3(0, 0, -3).applyEuler(
                new THREE.Euler(0, built.camera.rotation.y, 0)
              );
              const pos = new THREE.Vector3(
                built.camera.position.x + fwd.x,
                0.02,
                built.camera.position.z + fwd.z
              );
              reticleRef.current.visible = true;
              reticleRef.current.position.copy(pos);
              reticleRef.current.rotation.set(-Math.PI / 2, 0, 0);
              reticleRef.current.updateMatrix();
            } else {
              reticleRef.current.visible = false;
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
          err instanceof Error
            ? err.message
            : "Camera or AR session could not be started.";
        setErrorMsg(msg);
        setPhase("error");
      }
    },
    [
      buildThreeScene,
      placeMode,
      stopEngines,
      syncMatchEntities,
      updateTargetLock,
    ]
  );

  // Touch drag look + DeviceOrientation listener for Camera Preview & 3D Fallback
  useEffect(() => {
    if (phase !== "active" || trackingMode === "webxr-ar") return;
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
      localRawPoseRef.current.yaw += dx * 0.004;
      localRawPoseRef.current.pitch = Math.max(
        -0.75,
        Math.min(0.75, localRawPoseRef.current.pitch + dy * 0.004)
      );
    };
    const onUp = () => {
      dragging = false;
    };

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.alpha === null || ev.beta === null) return;
      // Gently blend compass heading when available
      const yawRad = THREE.MathUtils.degToRad(ev.alpha);
      const pitchRad = THREE.MathUtils.degToRad(Math.max(-45, Math.min(45, (ev.beta - 90) * 0.7)));
      if (!dragging) {
        localRawPoseRef.current.yaw = yawRad;
        localRawPoseRef.current.pitch = pitchRad;
      }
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
  }, [phase, trackingMode]);

  const handleCalibrate = () => {
    const cal = createCalibrationFromLocalPose(
      { ...localRawPoseRef.current, y: 0 },
      "floor-marker"
    );
    setCalibration(cal);
    calibrationRef.current = cal;
    unlockAchievement("first_calibration");
    spatialAudio.playTone({
      type: "calibrate",
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
    spatialAudio.triggerHaptic(40, settings.hapticsEnabled);
    toast("Shared AR Origin calibrated to your current position!", "success");
  };

  const handlePlaceObject = async () => {
    const cam = cameraRef.current;
    if (!cam) return;
    let worldPos = new THREE.Vector3(0, 0, -2.5);
    if (reticleRef.current && reticleRef.current.visible) {
      worldPos.setFromMatrixPosition(reticleRef.current.matrix);
    } else {
      const dir = new THREE.Vector3(0, 0, -2.8).applyEuler(
        new THREE.Euler(0, localRawPoseRef.current.yaw, 0)
      );
      worldPos.set(
        localRawPoseRef.current.x + dir.x,
        0,
        localRawPoseRef.current.z + dir.z
      );
    }

    const shared = localToSharedPose(
      { x: worldPos.x, y: 0, z: worldPos.z, yaw: 0 },
      calibrationRef.current
    );

    const res = await fetch(`/api/rooms/${encodeURIComponent(room.code)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({
        action: "place_object",
        playerId: profile.id,
        object: {
          kind: selectedKind,
          x: shared.x,
          y: shared.y,
          z: shared.z,
          color: profile.avatarColor,
          surfaceType:
            trackingMode === "webxr-ar" ? "horizontal" : "ground-plane",
        },
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as { room: RoomData };
      setRoom(data.room);
      spatialAudio.playTone({
        type: "checkpoint",
        enabled: settings.soundEnabled,
        volume: settings.volume,
      });
      toast(`Placed ${selectedKind} on surface`, "success");
    }
  };

  const handleFirePulse = async () => {
    if (!lockedTarget) {
      toast("Aim at a player's digital avatar to lock target", "error");
      return;
    }

    // Visual neon beam FX from camera to target avatar
    const scene = sceneRef.current;
    const cam = cameraRef.current;
    const targetRig = rigsRef.current.get(lockedTarget.player.playerId);
    if (scene && cam && targetRig) {
      const start = new THREE.Vector3();
      cam.getWorldPosition(start);
      start.y -= 0.15;
      const end = targetRig.root.position
        .clone()
        .add(new THREE.Vector3(0, 1.1, 0));
      const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const mat = new THREE.LineBasicMaterial({ color: 0x00e5ff });
      const line = new THREE.Line(geo, mat);
      scene.add(line);
      beamsRef.current.push({ line, expiresAt: Date.now() + 220 });
    }

    spatialAudio.playTone({
      type: "pulse",
      enabled: settings.soundEnabled,
      volume: settings.volume,
    });
    spatialAudio.triggerHaptic(35, settings.hapticsEnabled);

    const res = await fetch("/api/combat/tag", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({
        roomCode: room.code,
        attackerId: profile.id,
        targetId: lockedTarget.player.playerId,
      }),
    });

    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      damageHp?: number;
      damageShield?: number;
      eliminated?: boolean;
      matchFinished?: boolean;
      room?: RoomData;
    };

    if (!res.ok) {
      spatialAudio.playTone({
        type: "error",
        enabled: settings.soundEnabled,
        volume: settings.volume,
      });
      toast(data.error || "Tag rejected by server", "error");
      return;
    }

    if (data.room) setRoom(data.room);
    unlockAchievement("first_tag");
    grantXp(data.eliminated ? 80 : 30, data.eliminated ? 250 : 100);
    if (data.matchFinished) {
      unlockAchievement("arena_victor");
    }
  };

  const handleClaimCheckpoint = async (checkpointId: string) => {
    const res = await fetch(`/api/rooms/${encodeURIComponent(room.code)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({
        action: "claim_checkpoint",
        playerId: profile.id,
        checkpointId,
      }),
    });
    const data = (await res.json()) as {
      room?: RoomData;
      points?: number;
      error?: string;
    };
    if (res.ok && data.room) {
      setRoom(data.room);
      unlockAchievement("checkpoint_scout");
      grantXp(40, data.points ?? 75);
      spatialAudio.playTone({
        type: "checkpoint",
        enabled: settings.soundEnabled,
        volume: settings.volume,
      });
      toast(`Checkpoint discovered! +${data.points} pts`, "success");
    } else {
      toast(data.error || "Could not claim checkpoint", "error");
    }
  };

  const handleStepMove = (forward: number, strafe: number) => {
    const yaw = localRawPoseRef.current.yaw;
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    localRawPoseRef.current.x += fwdX * forward + rightX * strafe;
    localRawPoseRef.current.z += fwdZ * forward + rightZ * strafe;
  };

  const handleTurnYaw = (deltaRad: number) => {
    localRawPoseRef.current.yaw += deltaRad;
  };

  const handleEnterSpectator = async () => {
    const res = await fetch(`/api/rooms/${encodeURIComponent(room.code)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-barmo-player-id": profile.id,
      },
      body: JSON.stringify({ action: "spectate", playerId: profile.id }),
    });
    if (res.ok) {
      const data = (await res.json()) as { room: RoomData };
      setRoom(data.room);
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
      setSpectatingTargetId(null);
      toast("Match restarted!", "success");
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "#040710",
        overflow: "hidden",
      }}
    >
      {/* Live Camera Backdrop for Camera Preview mode */}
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
          display: trackingMode === "camera-preview" && phase === "active" ? "block" : "none",
        }}
      />

      {/* Three.js WebGL / WebXR Canvas Stage */}
      <div
        ref={stageRef}
        onClick={() => {
          if (phase === "active" && placeMode) {
            void handlePlaceObject();
          }
        }}
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
        }}
      />

      {/* DOM Overlay (also mounted as WebXR domOverlay root) */}
      <div ref={overlayRef} style={{ position: "absolute", inset: 0, zIndex: 20 }}>
        {phase === "active" && (
          <ArenaHUD
            room={room}
            match={room.activeMatch}
            localPlayerId={profile.id}
            localPose={localSharedPose}
            trackingMode={trackingMode}
            connectionStatus={connectionStatus}
            latencyMs={latencyMs}
            fps={fps}
            calibrated={calibration.calibratedAt > 0}
            lockedTarget={lockedTarget}
            selectedObjectKind={selectedKind}
            placeMode={placeMode}
            spectatingTargetId={spectatingTargetId}
            onSelectObjectKind={setSelectedKind}
            onTogglePlaceMode={() => setPlaceMode((p) => !p)}
            onFirePulse={handleFirePulse}
            onCalibrate={handleCalibrate}
            onClaimCheckpoint={handleClaimCheckpoint}
            onSelectSpectateTarget={setSpectatingTargetId}
            onEnterSpectator={handleEnterSpectator}
            onRematch={handleRematch}
            onExit={() => {
              stopEngines();
              onExit();
            }}
            onStepMove={handleStepMove}
            onTurnYaw={handleTurnYaw}
          />
        )}

        {/* AR Setup / Permission Gate */}
        {phase === "setup" && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              padding: 20,
              background: "rgba(6, 9, 19, 0.94)",
            }}
          >
            <div
              className="glass-card"
              style={{
                width: "min(94vw, 440px)",
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="badge-pill">AR INITIALIZATION</span>
                <button type="button" className="btn btn-sm" onClick={onExit}>
                  Back
                </button>
              </div>
              <h2 style={{ fontSize: 22 }}>{room.name}</h2>
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
                {compat?.summary ?? "Checking WebXR & camera compatibility..."}
              </p>

              {compat && (
                <div
                  style={{
                    fontSize: 12,
                    padding: 10,
                    borderRadius: 12,
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid var(--line)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div>Secure HTTPS/Localhost: {compat.secureContext ? "Yes" : "No (required for camera)"}</div>
                  <div>Camera API: {compat.hasCameraApi ? "Available" : "Unavailable"}</div>
                  <div>WebXR immersive-ar: {compat.supportsImmersiveAR ? "Supported" : "Not supported on this browser"}</div>
                  <div style={{ color: "var(--muted)", marginTop: 4 }}>{compat.nativePathNote}</div>
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {compat?.supportsImmersiveAR && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void startExperience("webxr-ar")}
                  >
                    <Camera size={18} /> Launch WebXR AR (6DoF + Surface Hit-Test)
                  </button>
                )}

                {compat?.hasCameraApi && compat.secureContext && (
                  <button
                    type="button"
                    className={`btn ${!compat.supportsImmersiveAR ? "btn-primary" : ""}`}
                    onClick={() => void startExperience("camera-preview")}
                  >
                    <Camera size={18} /> Start Camera Preview Mode (Non-AR Overlay)
                  </button>
                )}

                <button
                  type="button"
                  className="btn"
                  onClick={() => void startExperience("3d-fallback")}
                >
                  Enter 3D Arena Fallback (No Camera)
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Camera / AR Permission Error Screen */}
        {phase === "error" && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              padding: 20,
              background: "rgba(6, 9, 19, 0.96)",
            }}
          >
            <div
              className="glass-card"
              style={{
                width: "min(94vw, 420px)",
                display: "flex",
                flexDirection: "column",
                gap: 12,
                textAlign: "center",
                borderColor: "var(--danger)",
              }}
            >
              <ShieldAlert size={36} color="#ff8aa0" style={{ margin: "0 auto" }} />
              <h2 style={{ fontSize: 20 }}>Camera / AR Access Blocked</h2>
              <p style={{ margin: 0, fontSize: 13, color: "#ffd2dc" }}>
                {errorMsg || "Permission denied or camera unavailable."}
              </p>
              <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>
                <AlertTriangle size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                Mobile browsers require HTTPS (or localhost) and camera permission to display the live feed.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    void startExperience(compat?.recommendedMode || "camera-preview")
                  }
                >
                  <RefreshCw size={16} /> Retry Camera / AR Permission
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void startExperience("3d-fallback")}
                >
                  Continue in 3D Arena Fallback
                </button>
                <button type="button" className="btn btn-sm" onClick={onExit}>
                  Return to Room
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
