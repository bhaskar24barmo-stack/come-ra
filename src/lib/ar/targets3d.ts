import * as THREE from "three";

export interface ARTargetInput {
  id: string;
  username: string;
  color: string;
  hp: number;
  maxHp: number;
  status: "active" | "dead" | "spectating";
}

export interface ARTargetRig {
  root: THREE.Group;
  ringGroup: THREE.Group;
  outerRing: THREE.Mesh;
  innerCore: THREE.Mesh;
  hitTarget: THREE.Mesh;
  labelSprite: THREE.Sprite;
  labelCanvas: HTMLCanvasElement;
  labelTexture: THREE.CanvasTexture;
  lastLabelSig: string;
  hitFlashUntil: number;
}

/**
 * Clean holographic AR target marker (no 3D character avatars).
 * Floats cleanly over a real friend or bot position with a live HP bar above it.
 */
export function createARTargetRig(target: ARTargetInput): ARTargetRig {
  const root = new THREE.Group();
  root.name = `target_${target.id}`;

  const ringGroup = new THREE.Group();
  ringGroup.position.y = 1.15;
  root.add(ringGroup);

  const primary = new THREE.Color(target.color || "#00F0FF");

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.025, 10, 40),
    new THREE.MeshBasicMaterial({
      color: primary,
      transparent: true,
      opacity: 0.92,
    })
  );
  ringGroup.add(outerRing);

  const innerCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.16, 0),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.9,
    })
  );
  ringGroup.add(innerCore);

  const hitTarget = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.65, 1.9, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitTarget.position.y = 1.1;
  hitTarget.userData = { targetPlayerId: target.id };
  root.add(hitTarget);

  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 320;
  labelCanvas.height = 96;
  const labelTexture = new THREE.CanvasTexture(labelCanvas);
  labelTexture.minFilter = THREE.LinearFilter;

  const labelSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: labelTexture,
      transparent: true,
      depthTest: false,
    })
  );
  labelSprite.position.set(0, 1.95, 0);
  labelSprite.scale.set(1.55, 0.46, 1);
  root.add(labelSprite);

  const rig: ARTargetRig = {
    root,
    ringGroup,
    outerRing,
    innerCore,
    hitTarget,
    labelSprite,
    labelCanvas,
    labelTexture,
    lastLabelSig: "",
    hitFlashUntil: 0,
  };

  updateARTargetLabel(rig, target);
  return rig;
}

export function updateARTargetLabel(
  rig: ARTargetRig,
  target: ARTargetInput
): void {
  const sig = `${target.username}|${target.hp}|${target.status}`;
  if (rig.lastLabelSig === sig) return;
  rig.lastLabelSig = sig;

  const ctx = rig.labelCanvas.getContext("2d");
  if (!ctx) return;
  const w = rig.labelCanvas.width;
  const h = rig.labelCanvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = "rgba(5, 8, 18, 0.86)";
  roundRect(ctx, 12, 8, w - 24, h - 16, 18);
  ctx.fill();

  ctx.strokeStyle =
    target.status === "dead"
      ? "rgba(255, 77, 141, 0.9)"
      : "rgba(0, 240, 255, 0.7)";
  ctx.lineWidth = 2.5;
  roundRect(ctx, 12, 8, w - 24, h - 16, 18);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText(target.username.slice(0, 13), 26, 16);

  ctx.fillStyle = target.status === "dead" ? "#FF4D8D" : "#39FF9C";
  ctx.font = "bold 19px sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(
    target.status === "dead" ? "DEAD" : `${target.hp} HP`,
    w - 26,
    18
  );
  ctx.textAlign = "left";

  const barX = 26;
  const barW = w - 52;
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  roundRect(ctx, barX, 54, barW, 18, 9);
  ctx.fill();

  const hpPct = Math.max(0, Math.min(1, target.hp / (target.maxHp || 100)));
  ctx.fillStyle =
    hpPct > 0.5 ? "#39FF9C" : hpPct > 0.25 ? "#FFB84D" : "#FF4D8D";
  if (hpPct > 0) {
    roundRect(ctx, barX, 54, Math.max(12, barW * hpPct), 18, 9);
    ctx.fill();
  }

  rig.labelTexture.needsUpdate = true;

  rig.ringGroup.visible = target.status !== "spectating";
  rig.ringGroup.scale.setScalar(target.status === "dead" ? 0.35 : 1);
}

export function createHitPopupSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 280;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.font = "900 42px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#050711";
    ctx.lineWidth = 10;
    ctx.strokeText(text, 140, 48);
    ctx.fillStyle = color;
    ctx.fillText(text, 140, 48);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.4, 0.48, 1);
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
