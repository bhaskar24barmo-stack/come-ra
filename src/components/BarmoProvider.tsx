"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { PLAYER_COLORS, generatePlayerTag } from "@/lib/game/constants";
import type { PlayerProfile, UserSettings } from "@/lib/game/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

interface ToastItem {
  id: number;
  message: string;
  tone: "info" | "success" | "error";
}

interface BarmoContextValue {
  profile: PlayerProfile;
  settings: UserSettings;
  activeRoomCode: string | null;
  authMode: "supabase" | "local";
  supabaseUserEmail: string | null;
  toast: (message: string, tone?: ToastItem["tone"]) => void;
  updateProfile: (patch: Partial<PlayerProfile>) => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  setActiveRoomCode: (code: string | null) => void;
  signOutSupabase: () => Promise<void>;
  refreshSupabaseSession: () => Promise<void>;
}

const DEFAULT_SETTINGS: UserSettings = {
  soundEnabled: true,
  hapticsEnabled: true,
  reducedMotion: false,
  volume: 85,
  quality: "Ultra",
};

function createDefaultProfile(): PlayerProfile {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `opr_${Math.random().toString(36).slice(2, 11)}`;
  return {
    id,
    username: "Shooter",
    playerTag: generatePlayerTag(),
    avatarColor: PLAYER_COLORS[0],
    favoriteGun: "pistol",
  };
}

const BarmoContext = createContext<BarmoContextValue | null>(null);

export function BarmoProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<PlayerProfile>(() =>
    createDefaultProfile()
  );
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [activeRoomCode, setActiveRoomCodeState] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [supabaseUserEmail, setSupabaseUserEmail] = useState<string | null>(
    null
  );
  const [hydrated, setHydrated] = useState(false);

  const toast = useCallback(
    (message: string, tone: ToastItem["tone"] = "info") => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
    },
    []
  );

  const refreshSupabaseSession = useCallback(async () => {
    const sb = getSupabaseBrowserClient();
    if (!sb) return;
    const { data } = await sb.auth.getUser();
    if (data.user) {
      setSupabaseUserEmail(data.user.email ?? null);
      setProfile((prev) => ({
        ...prev,
        id: data.user!.id,
      }));
    } else {
      setSupabaseUserEmail(null);
    }
  }, []);

  useEffect(() => {
    try {
      const savedProf = localStorage.getItem("barmo_shooter_profile_v3");
      if (savedProf) setProfile(JSON.parse(savedProf) as PlayerProfile);

      const savedSet = localStorage.getItem("barmo_shooter_settings_v3");
      if (savedSet) setSettings(JSON.parse(savedSet) as UserSettings);

      const savedRoom = localStorage.getItem("barmo_ar_active_room");
      if (savedRoom) setActiveRoomCodeState(savedRoom);
    } catch {
      // Ignore storage read errors
    }
    setHydrated(true);
    void refreshSupabaseSession();
  }, [refreshSupabaseSession]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        "barmo_shooter_profile_v3",
        JSON.stringify(profile)
      );
      localStorage.setItem(
        "barmo_shooter_settings_v3",
        JSON.stringify(settings)
      );
      if (activeRoomCode) {
        localStorage.setItem("barmo_ar_active_room", activeRoomCode);
      } else {
        localStorage.removeItem("barmo_ar_active_room");
      }
    } catch {
      // Ignore storage write errors
    }
  }, [profile, settings, activeRoomCode, hydrated]);

  const updateProfile = useCallback((patch: Partial<PlayerProfile>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const setActiveRoomCode = useCallback((code: string | null) => {
    setActiveRoomCodeState(code ? code.toUpperCase() : null);
  }, []);

  const signOutSupabase = useCallback(async () => {
    const sb = getSupabaseBrowserClient();
    if (sb) {
      await sb.auth.signOut();
      setSupabaseUserEmail(null);
      toast("Signed out", "info");
    }
  }, [toast]);

  const authMode = getSupabaseBrowserClient() ? "supabase" : "local";

  return (
    <BarmoContext.Provider
      value={{
        profile,
        settings,
        activeRoomCode,
        authMode,
        supabaseUserEmail,
        toast,
        updateProfile,
        updateSettings,
        setActiveRoomCode,
        signOutSupabase,
        refreshSupabaseSession,
      }}
    >
      <div className={settings.reducedMotion ? "reduced-motion" : ""}>
        {toasts.length > 0 && (
          <div
            style={{
              position: "fixed",
              top: 14,
              left: "50%",
              transform: "translateX(-50%)",
              width: "min(92vw, 460px)",
              zIndex: 100,
              display: "flex",
              flexDirection: "column",
              gap: 8,
              pointerEvents: "none",
            }}
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                className="glass-card"
                style={{
                  padding: "10px 14px",
                  borderColor:
                    t.tone === "error"
                      ? "var(--danger)"
                      : t.tone === "success"
                      ? "var(--mint)"
                      : "var(--cyan)",
                  background: "rgba(5, 8, 18, 0.94)",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {t.message}
              </div>
            ))}
          </div>
        )}
        {children}
      </div>
    </BarmoContext.Provider>
  );
}

export function useBarmo(): BarmoContextValue {
  const ctx = useContext(BarmoContext);
  if (!ctx) {
    throw new Error("useBarmo must be used inside BarmoProvider");
  }
  return ctx;
}
