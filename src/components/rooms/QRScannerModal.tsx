"use client";

import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { CameraOff, X } from "lucide-react";

export function QRScannerModal({
  onDetected,
  onClose,
}: {
  onDetected: (code: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let cancelled = false;

    const extractRoomCode = (raw: string): string | null => {
      try {
        const u = new URL(raw);
        const param = u.searchParams.get("code");
        if (param && /^[A-Z0-9]{4,10}$/i.test(param.trim())) {
          return param.trim().toUpperCase();
        }
      } catch {
        // Not a URL; check plain room code
      }
      const clean = raw.trim().toUpperCase();
      if (/^[A-Z0-9]{4,10}$/.test(clean)) {
        return clean;
      }
      return null;
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          "Camera access is unavailable in this browser context. Ensure HTTPS or localhost and enter the room code manually."
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        let lastScanAt = 0;
        const scanFrame = () => {
          if (cancelled) return;
          const now = performance.now();
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (
            now - lastScanAt >= 140 &&
            video &&
            canvas &&
            video.readyState === video.HAVE_ENOUGH_DATA &&
            video.videoWidth > 0
          ) {
            lastScanAt = now;
            const scanW = Math.min(320, video.videoWidth);
            const scanH = Math.max(180, Math.round((scanW * video.videoHeight) / video.videoWidth));
            if (canvas.width !== scanW || canvas.height !== scanH) {
              canvas.width = scanW;
              canvas.height = scanH;
            }
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, scanW, scanH);
              const imgData = ctx.getImageData(0, 0, scanW, scanH);
              const code = jsQR(imgData.data, imgData.width, imgData.height);
              if (code?.data) {
                const parsed = extractRoomCode(code.data);
                if (parsed) {
                  onDetected(parsed);
                  return;
                }
              }
            }
          }
          raf = requestAnimationFrame(scanFrame);
        };

        raf = requestAnimationFrame(scanFrame);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Camera permission denied.";
        setError(`Unable to open camera for QR scan: ${msg}`);
      }
    };

    void start();

    return () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [onDetected]);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        background: "rgba(5, 8, 16, 0.92)",
        backdropFilter: "blur(8px)",
        display: "grid",
        placeItems: "center",
        padding: 20,
      }}
    >
      <div
        className="glass-card"
        style={{ width: "min(94vw, 400px)", display: "flex", flexDirection: "column", gap: 12 }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h2 style={{ fontSize: 18 }}>Scan Room QR</h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close scanner"
          >
            <X size={16} />
          </button>
        </div>

        {error ? (
          <div
            style={{
              padding: 20,
              borderRadius: 14,
              border: "1px solid rgba(255, 92, 122, 0.4)",
              background: "rgba(255, 92, 122, 0.08)",
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 10,
            }}
          >
            <CameraOff size={28} color="#ff8aa0" />
            <p style={{ margin: 0, fontSize: 13, color: "#ffd2dc" }}>{error}</p>
          </div>
        ) : (
          <div
            style={{
              position: "relative",
              borderRadius: 16,
              overflow: "hidden",
              border: "1px solid rgba(0, 229, 255, 0.4)",
              aspectRatio: "1 / 1",
              background: "#040710",
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
            <div
              style={{
                position: "absolute",
                inset: "18%",
                border: "2px solid var(--cyan)",
                borderRadius: 14,
                boxShadow: "0 0 0 9999px rgba(4, 7, 16, 0.42)",
                pointerEvents: "none",
              }}
            />
          </div>
        )}

        <canvas ref={canvasRef} style={{ display: "none" }} />
        <p style={{ margin: 0, fontSize: 12, color: "var(--muted)", textAlign: "center" }}>
          Point your rear camera at another player&apos;s BARMO AR invite QR code.
        </p>
      </div>
    </div>
  );
}
