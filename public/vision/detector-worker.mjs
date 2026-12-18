import { FilesetResolver, ObjectDetector } from "/vision/vision_bundle.mjs";

let detector = null;
let initPromise = null;

async function ensureDetector() {
  if (detector) return detector;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks("/vision/wasm");
      try {
        detector = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/vision/efficientdet_lite0.tflite",
            delegate: "GPU",
          },
          runningMode: "IMAGE",
          scoreThreshold: 0.32,
          maxResults: 4,
          categoryAllowlist: ["person"],
        });
      } catch {
        detector = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "/vision/efficientdet_lite0.tflite",
            delegate: "CPU",
          },
          runningMode: "IMAGE",
          scoreThreshold: 0.32,
          maxResults: 4,
          categoryAllowlist: ["person"],
        });
      }
      self.postMessage({ type: "ready" });
      return detector;
    } catch (err) {
      self.postMessage({
        type: "error",
        message: err instanceof Error ? err.message : "Vision init failed",
      });
      return null;
    }
  })();

  return initPromise;
}

self.onmessage = async (evt) => {
  const data = evt.data;
  if (!data) return;

  if (data.type === "init") {
    await ensureDetector();
    return;
  }

  if (data.type === "detect") {
    const { id, bitmap, width, height, reticleMargin } = data;
    try {
      const det = await ensureDetector();
      if (!det || !bitmap) {
        if (bitmap && typeof bitmap.close === "function") bitmap.close();
        self.postMessage({ type: "result", id, boxes: [] });
        return;
      }

      const result = det.detect(bitmap);
      if (typeof bitmap.close === "function") bitmap.close();

      const detections = result && result.detections ? result.detections : [];
      const boxes = detections
        .filter((d) => Boolean(d.boundingBox))
        .map((d) => {
          const b = d.boundingBox;
          const x = Math.max(0, Math.min(1, b.originX / width));
          const y = Math.max(0, Math.min(1, b.originY / height));
          const w = Math.max(0.01, Math.min(1 - x, b.width / width));
          const h = Math.max(0.01, Math.min(1 - y, b.height / height));
          const score =
            d.categories && d.categories[0] ? d.categories[0].score : 0.5;
          const inCrosshair =
            0.5 >= x - reticleMargin &&
            0.5 <= x + w + reticleMargin &&
            0.5 >= y - reticleMargin &&
            0.5 <= y + h + reticleMargin;
          return { x, y, w, h, score, inCrosshair };
        });

      self.postMessage({ type: "result", id, boxes });
    } catch {
      if (bitmap && typeof bitmap.close === "function") bitmap.close();
      self.postMessage({ type: "result", id, boxes: [] });
    }
  }
};
