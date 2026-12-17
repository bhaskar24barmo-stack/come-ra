import type { ARTrackingMode } from "../game/types";

export interface ARCompatibilityReport {
  secureContext: boolean;
  hasCameraApi: boolean;
  hasWebXR: boolean;
  supportsImmersiveAR: boolean;
  supportsHitTest: boolean;
  hasWebGL2: boolean;
  hasDeviceOrientation: boolean;
  platformHint: "android" | "ios" | "desktop";
  recommendedMode: ARTrackingMode;
  summary: string;
  nativePathNote: string;
}

export async function detectARCapabilities(): Promise<ARCompatibilityReport> {
  if (typeof window === "undefined") {
    return {
      secureContext: false,
      hasCameraApi: false,
      hasWebXR: false,
      supportsImmersiveAR: false,
      supportsHitTest: false,
      hasWebGL2: false,
      hasDeviceOrientation: false,
      platformHint: "desktop",
      recommendedMode: "3d-fallback",
      summary: "Server render environment.",
      nativePathNote: "",
    };
  }

  const ua = navigator.userAgent || "";
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isAndroid = /Android/i.test(ua);
  const platformHint: ARCompatibilityReport["platformHint"] = isIOS
    ? "ios"
    : isAndroid
    ? "android"
    : "desktop";

  const secureContext = Boolean(window.isSecureContext);
  const hasCameraApi = Boolean(navigator.mediaDevices?.getUserMedia);
  const hasWebXR = Boolean("xr" in navigator && navigator.xr);
  const hasDeviceOrientation = "DeviceOrientationEvent" in window;

  let hasWebGL2 = false;
  try {
    const canvas = document.createElement("canvas");
    hasWebGL2 = Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    hasWebGL2 = false;
  }

  let supportsImmersiveAR = false;
  let supportsHitTest = false;
  if (hasWebXR && navigator.xr) {
    try {
      supportsImmersiveAR = await navigator.xr.isSessionSupported("immersive-ar");
      supportsHitTest = supportsImmersiveAR;
    } catch {
      supportsImmersiveAR = false;
    }
  }

  let recommendedMode: ARTrackingMode = "3d-fallback";
  let summary = "";

  if (supportsImmersiveAR) {
    recommendedMode = "webxr-ar";
    summary =
      "WebXR immersive-ar supported. Surface hit-testing and 6DoF AR tracking available.";
  } else if (hasCameraApi && secureContext) {
    recommendedMode = "camera-preview";
    summary = isIOS
      ? "iOS Safari does not expose WebXR immersive-ar. Using live camera preview + 3D overlay (not true 6DoF AR tracking)."
      : "WebXR immersive-ar unavailable on this browser. Using live camera preview + 3D overlay (non-AR tracking mode).";
  } else {
    recommendedMode = "3d-fallback";
    summary = !secureContext
      ? "Camera and WebXR require HTTPS (or localhost). Using 3D Arena Preview fallback."
      : "Camera API unavailable. Using 3D Arena Preview fallback.";
  }

  const nativePathNote = isIOS
    ? "For native iOS 6DoF + shared world mapping: wrap with Capacitor/Swift ARKit + ARWorldMap or ARCore Cloud Anchors."
    : "For native Android cross-phone persistence: pair ARCore Geospatial / Cloud Anchors via a Capacitor or Unity/Kotlin bridge.";

  return {
    secureContext,
    hasCameraApi,
    hasWebXR,
    supportsImmersiveAR,
    supportsHitTest,
    hasWebGL2,
    hasDeviceOrientation,
    platformHint,
    recommendedMode,
    summary,
    nativePathNote,
  };
}
