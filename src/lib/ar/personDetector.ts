"use client";

import { FilesetResolver, ObjectDetector } from "@mediapipe/tasks-vision";

export interface DetectedPersonBox {
  x: number; // normalized 0..1 left in horizontal stage
  y: number; // normalized 0..1 top in horizontal stage
  w: number; // normalized 0..1 width
  h: number; // normalized 0..1 height
  score: number;
  inCrosshair: boolean;
}

let detectorPromise: Promise<ObjectDetector | null> | null = null;
let offscreenCanvas: HTMLCanvasElement | null = null;
let detectorState: "idle" | "loading" | "ready" | "unavailable" = "idle";

export function getPersonDetectorStatus(): "idle" | "loading" | "ready" | "unavailable" {
  return detectorState;
}

async function getOrCreateDetector(): Promise<ObjectDetector | null> {
  if (typeof window === "undefined") return null;
  if (detectorPromise) return detectorPromise;

  detectorState = "loading";
  detectorPromise = (async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks("/vision/wasm");
      try {
        const det = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/vision/efficientdet_lite0.tflite",
            delegate: "GPU",
          },
          runningMode: "IMAGE",
          scoreThreshold: 0.32,
          maxResults: 5,
          categoryAllowlist: ["person"],
        });
        detectorState = "ready";
        return det;
      } catch {
        // Fallback cleanly to CPU delegate if WebGL/GPU delegate is unsupported
        const det = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/vision/efficientdet_lite0.tflite",
            delegate: "CPU",
          },
          runningMode: "IMAGE",
          scoreThreshold: 0.32,
          maxResults: 5,
          categoryAllowlist: ["person"],
        });
        detectorState = "ready";
        return det;
      }
    } catch {
      detectorState = "unavailable";
      return null;
    }
  })();

  return detectorPromise;
}

export async function initPersonDetector(): Promise<boolean> {
  const det = await getOrCreateDetector();
  return det !== null;
}

/**
 * Analyzes the live rear camera video frame in the horizontal stage coordinate system
 * and returns bounding boxes for every visible person, plus whether the center crosshair
 * (0.5, 0.5) is currently aimed at them.
 */
export async function detectVisiblePeople(params: {
  video: HTMLVideoElement;
  isPortrait: boolean;
  stageWidth: number;
  stageHeight: number;
  zoomScale: number;
  reticleMargin?: number;
}): Promise<DetectedPersonBox[]> {
  const {
    video,
    isPortrait,
    stageWidth,
    stageHeight,
    zoomScale,
    reticleMargin = 0.055,
  } = params;

  if (
    !video ||
    video.readyState < 2 ||
    video.videoWidth === 0 ||
    video.videoHeight === 0 ||
    stageWidth <= 0 ||
    stageHeight <= 0
  ) {
    return [];
  }

  const detector = await getOrCreateDetector();
  if (!detector) return [];

  if (!offscreenCanvas) {
    offscreenCanvas = document.createElement("canvas");
  }

  const targetW = 288;
  const targetH = Math.max(140, Math.round((targetW * stageHeight) / stageWidth));
  if (offscreenCanvas.width !== targetW || offscreenCanvas.height !== targetH) {
    offscreenCanvas.width = targetW;
    offscreenCanvas.height = targetH;
  }

  const ctx = offscreenCanvas.getContext("2d", { willReadFrequently: false });
  if (!ctx) return [];

  const vw = video.videoWidth;
  const vh = video.videoHeight;

  ctx.save();
  ctx.clearRect(0, 0, targetW, targetH);

  if (isPortrait) {
    // Stage is rotated +90deg over a portrait DOM viewport; rotate raw video -90deg
    // so upright people outdoors stay upright inside the analyzer canvas.
    const boxW = targetH;
    const boxH = targetW;
    const coverScale = Math.max(boxW / vw, boxH / vh) * zoomScale;
    const drawW = vw * coverScale;
    const drawH = vh * coverScale;
    ctx.translate(targetW / 2, targetH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(video, -drawW / 2, -drawH / 2, drawW, drawH);
  } else {
    const coverScale = Math.max(targetW / vw, targetH / vh) * zoomScale;
    const drawW = vw * coverScale;
    const drawH = vh * coverScale;
    ctx.translate(targetW / 2, targetH / 2);
    ctx.drawImage(video, -drawW / 2, -drawH / 2, drawW, drawH);
  }
  ctx.restore();

  const result = detector.detect(offscreenCanvas);
  const detections = result?.detections ?? [];

  return detections
    .filter((d) => d.boundingBox)
    .map((d) => {
      const b = d.boundingBox!;
      const x = Math.max(0, Math.min(1, b.originX / targetW));
      const y = Math.max(0, Math.min(1, b.originY / targetH));
      const w = Math.max(0.01, Math.min(1 - x, b.width / targetW));
      const h = Math.max(0.01, Math.min(1 - y, b.height / targetH));
      const score = d.categories?.[0]?.score ?? 0.5;
      const inCrosshair =
        0.5 >= x - reticleMargin &&
        0.5 <= x + w + reticleMargin &&
        0.5 >= y - reticleMargin &&
        0.5 <= y + h + reticleMargin;

      return { x, y, w, h, score, inCrosshair };
    });
}
