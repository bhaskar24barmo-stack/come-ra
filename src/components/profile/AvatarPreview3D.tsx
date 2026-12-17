"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { createAvatarRig } from "@/lib/ar/avatar3d";
import type { RoomPlayerState } from "@/lib/game/types";

export function AvatarPreview3D({
  username,
  avatarColor,
  level,
  height = 190,
}: {
  username: string;
  avatarColor: string;
  level: number;
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const width = el.clientWidth || 300;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 30);
    camera.position.set(0, 1.35, 3.1);
    camera.lookAt(0, 1.05, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xa3ffcb, 0x101628, 1.1);
    const key = new THREE.DirectionalLight(0x00e5ff, 1.8);
    key.position.set(2, 4, 3);
    const rim = new THREE.DirectionalLight(0x7c5cff, 1.4);
    rim.position.set(-2, 2, -2);
    scene.add(hemi, key, rim);

    const mockPlayer: RoomPlayerState = {
      playerId: "preview",
      username,
      avatarColor,
      level,
      hp: 100,
      maxHp: 100,
      shield: 50,
      maxShield: 50,
      energy: 100,
      maxEnergy: 100,
      score: 0,
      tagsLanded: 0,
      eliminations: 0,
      status: "active",
      connectionStatus: "online",
      pose: { x: 0, y: 0, z: 0, yaw: 0, calibrated: true, updatedAt: 0 },
      lastPulseAt: 0,
      lastEnergyAt: 0,
    };

    const rig = createAvatarRig(mockPlayer);
    rig.labelSprite.visible = false;
    scene.add(rig.root);

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      const t = clock.getElapsedTime();
      rig.bodyGroup.position.y = Math.sin(t * 2.4) * 0.05;
      rig.root.rotation.y = t * 0.7;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      renderer.dispose();
    };
  }, [username, avatarColor, level, height]);

  return (
    <div
      ref={containerRef}
      style={{
        width: "100%",
        height,
        borderRadius: 16,
        overflow: "hidden",
        background:
          "radial-gradient(circle at 50% 45%, rgba(124,92,255,0.22), rgba(6,9,19,0.85))",
        border: "1px solid var(--line)",
      }}
    />
  );
}
