import * as THREE from "three";
import type { RoomPlayerState } from "../game/types";

export interface AvatarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  coreMesh: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  hitTarget: THREE.Mesh;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelTexture: THREE.CanvasTexture;
  lastLabelSig: string;
  hitFlashUntil: number;
}

export function createAvatarRig(player: RoomPlayerState): AvatarRig {
  const root = new THREE.Group();
  root.name = `avatar_${player.playerId}`;

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const primary = new THREE.Color(player.avatarColor || "#7C5CFF");
  const accent = new THREE.Color("#00E5FF");

  // Hover ground ring
  const ringGeo = new THREE.RingGeometry(0.32, 0.42, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: primary,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = 0.02;
  root.add(ringMesh);

  // Lower hover thruster cone
  const lowerGeo = new THREE.CylinderGeometry(0.22, 0.08, 0.62, 10);
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x161f38,
    metalness: 0.65,
    roughness: 0.3,
  });
  const lowerMesh = new THREE.Mesh(lowerGeo, armorMat);
  lowerMesh.position.y = 0.52;
  lowerMesh.castShadow = true;
  bodyGroup.add(lowerMesh);

  // Chest torso
  const torsoGeo = new THREE.OctahedronGeometry(0.28, 0);
  const torsoMat = new THREE.MeshStandardMaterial({
    color: 0x1e2949,
    metalness: 0.7,
    roughness: 0.25,
    emissive: primary,
    emissiveIntensity: 0.18,
  });
  const torsoMesh = new THREE.Mesh(torsoGeo, torsoMat);
  torsoMesh.position.y = 1.05;
  torsoMesh.scale.set(1.15, 1.35, 0.85);
  torsoMesh.castShadow = true;
  bodyGroup.add(torsoMesh);

  // Glowing chest energy core
  const coreGeo = new THREE.SphereGeometry(0.11, 14, 14);
  const coreMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 1.4,
    roughness: 0.1,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.position.set(0, 1.08, -0.2);
  bodyGroup.add(coreMesh);

  // Cyber visor head
  const headGeo = new THREE.BoxGeometry(0.32, 0.28, 0.3);
  const headMesh = new THREE.Mesh(headGeo, armorMat);
  headMesh.position.y = 1.54;
  headMesh.castShadow = true;
  bodyGroup.add(headMesh);

  const visorGeo = new THREE.BoxGeometry(0.33, 0.1, 0.14);
  const visorMat = new THREE.MeshStandardMaterial({
    color: primary,
    emissive: primary,
    emissiveIntensity: 1.2,
  });
  const visorMesh = new THREE.Mesh(visorGeo, visorMat);
  visorMesh.position.set(0, 1.55, -0.11);
  bodyGroup.add(visorMesh);

  // Floating shoulder pads
  const padGeo = new THREE.BoxGeometry(0.14, 0.2, 0.24);
  const leftPad = new THREE.Mesh(padGeo, torsoMat);
  leftPad.position.set(-0.38, 1.22, 0);
  leftPad.rotation.z = 0.2;
  const rightPad = new THREE.Mesh(padGeo, torsoMat);
  rightPad.position.set(0.38, 1.22, 0);
  rightPad.rotation.z = -0.2;
  bodyGroup.add(leftPad, rightPad);

  // Translucent energy shield bubble
  const shieldGeo = new THREE.SphereGeometry(0.68, 20, 16);
  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: player.shield > 0 ? 0.14 : 0,
    wireframe: true,
  });
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.position.y = 1.05;
  root.add(shieldMesh);

  // Invisible generous raycast hit volume for reliable mobile tap/reticle locking
  const hitGeo = new THREE.CylinderGeometry(0.5, 0.5, 1.85, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitTarget = new THREE.Mesh(hitGeo, hitMat);
  hitTarget.position.y = 0.95;
  hitTarget.userData = { targetPlayerId: player.playerId };
  root.add(hitTarget);

  // Floating nameplate + HP/Shield bar sprite
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 320;
  labelCanvas.height = 112;
  const labelTexture = new THREE.CanvasTexture(labelCanvas);
  labelTexture.minFilter = THREE.LinearFilter;
  const spriteMat = new THREE.SpriteMaterial({
    map: labelTexture,
    transparent: true,
    depthTest: false,
  });
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.position.set(0, 2.15, 0);
  labelSprite.scale.set(1.5, 0.52, 1);
  root.add(labelSprite);

  const rig: AvatarRig = {
    root,
    bodyGroup,
    coreMesh,
    shieldMesh,
    ringMesh,
    hitTarget,
    labelSprite,
    labelCanvas,
    labelTexture,
    lastLabelSig: "",
    hitFlashUntil: 0,
  };

  updateAvatarLabel(rig, player);
  return rig;
}

export function updateAvatarLabel(
  rig: AvatarRig,
  player: RoomPlayerState
): void {
  const sig = `${player.username}|${player.level}|${player.hp}|${player.shield}|${player.status}`;
  if (rig.lastLabelSig === sig) return;
  rig.lastLabelSig = sig;

  const ctx = rig.labelCanvas.getContext("2d");
  if (!ctx) return;
  const w = rig.labelCanvas.width;
  const h = rig.labelCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // Glass pill background
  ctx.fillStyle = "rgba(8, 11, 20, 0.82)";
  roundRect(ctx, 12, 8, w - 24, h - 16, 16);
  ctx.fill();

  ctx.strokeStyle =
    player.status === "eliminated"
      ? "rgba(255, 92, 122, 0.8)"
      : "rgba(0, 229, 255, 0.55)";
  ctx.lineWidth = 2;
  roundRect(ctx, 12, 8, w - 24, h - 16, 16);
  ctx.stroke();

  // Name & Level
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText(player.username.slice(0, 14), 28, 20);

  ctx.fillStyle = "#A3FFCB";
  ctx.font = "bold 18px sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(
    player.status === "eliminated" ? "ELIM" : `LV ${player.level}`,
    w - 28,
    24
  );
  ctx.textAlign = "left";

  // HP Bar
  const barX = 28;
  const barW = w - 56;
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  roundRect(ctx, barX, 56, barW, 14, 7);
  ctx.fill();

  const hpPct = Math.max(0, Math.min(1, player.hp / (player.maxHp || 100)));
  ctx.fillStyle =
    hpPct > 0.5 ? "#A3FFCB" : hpPct > 0.25 ? "#FFB84D" : "#FF5C7A";
  if (hpPct > 0) {
    roundRect(ctx, barX, 56, Math.max(10, barW * hpPct), 14, 7);
    ctx.fill();
  }

  // Shield Bar
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  roundRect(ctx, barX, 76, barW, 9, 4);
  ctx.fill();

  const shPct = Math.max(
    0,
    Math.min(1, player.shield / (player.maxShield || 50))
  );
  if (shPct > 0) {
    ctx.fillStyle = "#00E5FF";
    roundRect(ctx, barX, 76, Math.max(8, barW * shPct), 9, 4);
    ctx.fill();
  }

  rig.labelTexture.needsUpdate = true;

  // Update shield bubble opacity
  const sm = rig.shieldMesh.material as THREE.MeshBasicMaterial;
  sm.opacity = player.status === "active" && player.shield > 0 ? 0.16 : 0;

  // Dim avatar if eliminated
  rig.bodyGroup.visible = player.status !== "spectating";
  rig.bodyGroup.scale.setScalar(player.status === "eliminated" ? 0.65 : 1);
}

export function createDamagePopupSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.font = "bold 46px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#050810";
    ctx.lineWidth = 8;
    ctx.strokeText(text, 128, 48);
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 48);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.1, 0.42, 1);
  return sprite;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
