"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Share2 } from "lucide-react";
import { useBarmo } from "../BarmoProvider";

export function QRCodeCard({ code }: { code: string }) {
  const { toast } = useBarmo();
  const [dataUrl, setDataUrl] = useState<string>("");
  const [joinUrl, setJoinUrl] = useState<string>("");

  useEffect(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://barmo.ar";
    const url = `${origin}/rooms/join?code=${encodeURIComponent(code)}`;
    setJoinUrl(url);

    QRCode.toDataURL(url, {
      width: 240,
      margin: 2,
      color: {
        dark: "#00E5FF",
        light: "#0A1020",
      },
    })
      .then(setDataUrl)
      .catch(() => setDataUrl(""));
  }, [code]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} copied`, "success");
    } catch {
      toast("Copy failed — copy manually", "error");
    }
  };

  return (
    <div
      className="glass-card"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
        textAlign: "center",
      }}
    >
      <span className="badge-pill">QR SQUAD INVITE</span>
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`QR invite for room ${code}`}
          width={180}
          height={180}
          style={{
            borderRadius: 16,
            border: "1px solid rgba(0, 229, 255, 0.35)",
            boxShadow: "0 0 28px rgba(0, 229, 255, 0.18)",
          }}
        />
      ) : (
        <div
          style={{
            width: 180,
            height: 180,
            display: "grid",
            placeItems: "center",
            borderRadius: 16,
            border: "1px dashed var(--line)",
            color: "var(--muted)",
            fontSize: 12,
          }}
        >
          Generating QR…
        </div>
      )}

      <div
        className="font-display"
        style={{ fontSize: 26, letterSpacing: 4, color: "var(--cyan)" }}
      >
        {code}
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => copyText(code, "Room code")}
        >
          <Copy size={14} /> Copy Code
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => copyText(joinUrl, "Invite link")}
        >
          <Share2 size={14} /> Copy Link
        </button>
      </div>
    </div>
  );
}
