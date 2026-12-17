import * as THREE from "three";

const ZEE = new THREE.Vector3(0, 0, 1);
const Q0 = new THREE.Quaternion();
const Q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -PI/2 around X

export interface GyroState {
  alpha: number;
  beta: number;
  gamma: number;
  screenOrient: number;
  hasData: boolean;
  yawOffset: number;
}

export function createGyroState(): GyroState {
  return {
    alpha: 0,
    beta: 90,
    gamma: 0,
    screenOrient: 0,
    hasData: false,
    yawOffset: 0,
  };
}

/**
 * Converts phone DeviceOrientation (alpha, beta, gamma in degrees) + screen angle
 * into a smooth Three.js camera Quaternion so moving the phone physically moves the aim.
 */
export function computePhoneQuaternion(
  state: GyroState,
  target: THREE.Quaternion
): THREE.Quaternion {
  const alpha = THREE.MathUtils.degToRad(state.alpha) + state.yawOffset;
  const beta = THREE.MathUtils.degToRad(state.beta);
  const gamma = THREE.MathUtils.degToRad(state.gamma);
  const orient = THREE.MathUtils.degToRad(state.screenOrient);

  const euler = new THREE.Euler(beta, alpha, -gamma, "YXZ");
  target.setFromEuler(euler);
  target.multiply(Q1); // Align rear camera forward (-Z)
  Q0.setFromAxisAngle(ZEE, -orient);
  target.multiply(Q0);
  return target;
}

/**
 * Extracts yaw (radians around world Y) from a camera quaternion.
 */
export function extractYawFromQuaternion(q: THREE.Quaternion): number {
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  return Math.atan2(-fwd.x, -fwd.z);
}
