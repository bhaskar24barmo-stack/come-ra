"use client";

export interface DetectedPersonBox {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  inCrosshair: boolean;
}

export type PersonDetectorStatus = "idle" | "loading" | "ready" | "unavailable";

let status: PersonDetectorStatus = "idle";
let worker: Worker | null = null;
let workerFailed = false;
let reqSeq = 1;
const pending = new Map<number, (boxes: DetectedPersonBox[]) => void>();
let offscreenCanvas: HTMLCanvasElement | null = null;

// Fallback main-thread detector only if Web Worker module is unsupported
let mainDetectorPromise: Promise<
  import("@mediapipe/tasks-vision").ObjectDetector | null
> | null = null;

export function getPersonDetectorStatus(): PersonDetectorStatus {
  return status;
}

function getOrStartWorker(): Worker | null {
  if (typeof window === "undefined" || workerFailed) return null;
  if (worker) return worker;
  if (typeof Worker === "undefined" || typeof createImageBitmap !== "function") {
    workerFailed = true;
    return null;
  }

  try {
    status = "loading";
    const w = new Worker("/vision/detector-worker.mjs", { type: "module" });
    w.onmessage = (evt: MessageEvent) => {
      const msg = evt.data as {
        type?: string;
        id?: number;
        boxes?: DetectedPersonBox[];
      };
      if (msg?.type === "ready") {
        status = "ready";
      } else if (msg?.type === "error") {
        workerFailed = true;
        w.terminate();
        worker = null;
        for (const resolve of pending.values()) resolve([]);
        pending.clear();
      } else if (msg?.type === "result" && typeof msg.id === "number") {
        status = "ready";
        const resolve = pending.get(msg.id);
        if (resolve) {
          pending.delete(msg.id);
          resolve(msg.boxes ?? []);
        }
      }
    };
    w.onerror = () => {
      workerFailed = true;
      w.terminate();
      worker = null;
      for (const resolve of pending.values()) resolve([]);
      pending.clear();
    };
    w.postMessage({ type: "init" });
    worker = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

async function getFallbackDetector() {
  if (typeof window === "undefined") return null;
  if (mainDetectorPromise) return mainDetectorPromise;

  status = "loading";
  mainDetectorPromise = (async () => {
    try {
      const { FilesetResolver, ObjectDetector } = await import(
        "@mediapipe/tasks-vision"
      );
      const vision = await FilesetResolver.forVisionTasks("/vision/wasm");
      try {
        const det = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/vision/efficientdet_lite0.tflite",
            delegate: "GPU",
          },
          runningMode: "IMAGE",
          scoreThreshold: 0.32,
          maxResults: 4,
          categoryAllowlist: ["person"],
        });
        status = "ready";
        return det;
      } catch {
        const det = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/vision/efficientdet_lite0.tflite",
            delegate: "CPU",
          },
          runningMode: "IMAGE",
          scoreThreshold: 0.32,
          maxResults: 4,
          categoryAllowlist: ["person"],
        });
        status = "ready";
        return det;
      }
    } catch {
      status = "unavailable";
      return null;
    }
  })();

  return mainDetectorPromise;
}

/**
 * Pre-warms MediaPipe off the UI thread so entering combat has zero stutter.
 */
export async function initPersonDetector(): Promise<boolean> {
  const w = getOrStartWorker();
  if (w) return true;
  const det = await getFallbackDetector();
  return det !== null;
}

function drawFrameToCanvas(params: {
  video: HTMLVideoElement;
  isPortrait: boolean;
  stageWidth: number;
  stageHeight: number;
  zoomScale: number;
}): { canvas: HTMLCanvasElement; width: number; height: number } | null {
  const { video, isPortrait, stageWidth, stageHeight, zoomScale } = params;

  if (
    !video ||
    video.readyState < 2 ||
    video.videoWidth === 0 ||
    video.videoHeight === 0 ||
    stageWidth <= 0 ||
    stageHeight <= 0
  ) {
    return null;
  }

  if (!offscreenCanvas) {
    offscreenCanvas = document.createElement("canvas");
  }

  // Compact 192px wide tensor for blazing-fast mobile inference (~30-60ms)
  const targetW = 192;
  const targetH = Math.max(96, Math.round((targetW * stageHeight) / stageWidth));
  if (offscreenCanvas.width !== targetW || offscreenCanvas.height !== targetH) {
    offscreenCanvas.width = targetW;
    offscreenCanvas.height = targetH;
  }

  const ctx = offscreenCanvas.getContext("2d", { willReadFrequently: false });
  if (!ctx) return null;

  const vw = video.videoWidth;
  const vh = video.videoHeight;

  ctx.save();
  ctx.clearRect(0, 0, targetW, targetH);

  if (isPortrait) {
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

  return { canvas: offscreenCanvas, width: targetW, height: targetH };
}

export async function detectVisiblePeople(params: {
  video: HTMLVideoElement;
  isPortrait: boolean;
  stageWidth: number;
  stageHeight: number;
  zoomScale: number;
  reticleMargin?: number;
}): Promise<DetectedPersonBox[]> {
  const reticleMargin = params.reticleMargin ?? 0.06;
  const frame = drawFrameToCanvas(params);
  if (!frame) return [];

  const w = getOrStartWorker();
  if (w) {
    try {
      const bitmap = await createImageBitmap(frame.canvas);
      const id = reqSeq++;
      return await new Promise<DetectedPersonBox[]>((resolve) => {
        pending.set(id, resolve);
        w.postMessage(
          {
            type: "detect",
            id,
            bitmap,
            width: frame.width,
            height: frame.height,
            reticleMargin,
          },
          [bitmap]
        );
      });
    } catch {
      // Fallback to main thread below
    }
  }

  const detector = await getFallbackDetector();
  if (!detector) return [];
  const result = detector.detect(frame.canvas);
  const detections = result?.detections ?? [];

  return detections
    .filter((d) => d.boundingBox)
    .map((d) => {
      const b = d.boundingBox!;
      const x = Math.max(0, Math.min(1, b.originX / frame.width));
      const y = Math.max(0, Math.min(1, b.originY / frame.height));
      const boxW = Math.max(0.01, Math.min(1 - x, b.width / frame.width));
      const boxH = Math.max(0.01, Math.min(1 - y, b.height / frame.height));
      const score = d.categories?.[0]?.score ?? 0.5;
      const inCrosshair =
        0.5 >= x - reticleMargin &&
        0.5 <= x + boxW + reticleMargin &&
        0.5 >= y - reticleMargin &&
        0.5 <= y + boxH + reticleMargin;

      return { x, y, w: boxW, h: boxH, score, inCrosshair };
    });
}
