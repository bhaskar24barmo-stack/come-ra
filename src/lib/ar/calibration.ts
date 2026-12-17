import type { CalibrationOffset, SpatialPose } from "../game/types";

export const IDENTITY_CALIBRATION: CalibrationOffset = {
  originX: 0,
  originY: 0,
  originZ: 0,
  yawOffset: 0,
  calibratedAt: 0,
  method: "floor-marker",
};

/**
 * Computes a calibration offset so that the phone's current local AR pose
 * maps to (0, 0, 0) with yaw=0 in the shared multiplayer arena frame.
 */
export function createCalibrationFromLocalPose(
  localPose: { x: number; y: number; z: number; yaw: number },
  method: CalibrationOffset["method"] = "floor-marker"
): CalibrationOffset {
  return {
    originX: localPose.x,
    originY: localPose.y,
    originZ: localPose.z,
    yawOffset: localPose.yaw,
    calibratedAt: Date.now(),
    method,
  };
}

/**
 * Converts a local device pose (from WebXR viewer or camera-preview motion)
 * into the shared arena coordinate frame using the calibrated origin + yaw offset.
 */
export function localToSharedPose(
  localPose: { x: number; y: number; z: number; yaw: number; pitch?: number },
  cal: CalibrationOffset
): SpatialPose {
  const dx = localPose.x - cal.originX;
  const dy = localPose.y - cal.originY;
  const dz = localPose.z - cal.originZ;

  // Rotate (dx, dz) by -yawOffset so calibrated forward maps to shared -Z
  const cos = Math.cos(-cal.yawOffset);
  const sin = Math.sin(-cal.yawOffset);

  const sharedX = dx * cos - dz * sin;
  const sharedZ = dx * sin + dz * cos;
  const sharedYaw = normalizeAngle(localPose.yaw - cal.yawOffset);

  return {
    x: Number(sharedX.toFixed(3)),
    y: Number(dy.toFixed(3)),
    z: Number(sharedZ.toFixed(3)),
    yaw: Number(sharedYaw.toFixed(4)),
    pitch: localPose.pitch,
    calibrated: cal.calibratedAt > 0,
    updatedAt: Date.now(),
  };
}

/**
 * Converts a shared arena coordinate back into the local device's Three.js world space
 * so remote avatars and checkpoints appear at the right real-world relative spot.
 */
export function sharedToLocalPose(
  sharedPose: { x: number; y: number; z: number; yaw: number },
  cal: CalibrationOffset
): { x: number; y: number; z: number; yaw: number } {
  const cos = Math.cos(cal.yawOffset);
  const sin = Math.sin(cal.yawOffset);

  const localDx = sharedPose.x * cos - sharedPose.z * sin;
  const localDz = sharedPose.x * sin + sharedPose.z * cos;

  return {
    x: cal.originX + localDx,
    y: cal.originY + sharedPose.y,
    z: cal.originZ + localDz,
    yaw: normalizeAngle(sharedPose.yaw + cal.yawOffset),
  };
}

export function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Frame-rate independent interpolation for smooth network avatar movement.
 */
export function lerpSpatialPose(
  current: { x: number; y: number; z: number; yaw: number },
  target: { x: number; y: number; z: number; yaw: number },
  alpha: number
): { x: number; y: number; z: number; yaw: number } {
  const t = Math.max(0, Math.min(1, alpha));
  const yawDiff = normalizeAngle(target.yaw - current.yaw);
  return {
    x: current.x + (target.x - current.x) * t,
    y: current.y + (target.y - current.y) * t,
    z: current.z + (target.z - current.z) * t,
    yaw: normalizeAngle(current.yaw + yawDiff * t),
  };
}
