"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  ACHIEVEMENTS_CATALOG,
  AVATAR_COLORS,
  generatePlayerTag,
  xpForNextLevel,
} from "@/lib/game/constants";
import type {
  FriendItem,
  PlayerProfile,
  UserSettings,
} from "@/lib/game/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

interface ToastItem {
  id: number;
  message: string;
  tone: "info" | "success" | "error";
}

interface BarmoContextValue {
  profile: PlayerProfile;
  settings: UserSettings;
  friends: FriendItem[];
  achievements: string[];
  activeRoomCode: string | null;
  authMode: "supabase" | "local";
  supabaseUserEmail: string | null;
  toast: (message: string, tone?: ToastItem["tone"]) => void;
  updateProfile: (patch: Partial<PlayerProfile>) => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  grantXp: (xpDelta: number, scoreDelta?: number) => void;
  unlockAchievement: (key: string) => void;
  setActiveRoomCode: (code: string | null) => void;
  addFriendByTag: (tagOrName: string) => { ok: boolean; error?: string };
  acceptFriend: (id: string) => void;
  removeFriend: (id: string) => void;
  signOutSupabase: () => Promise<void>;
  refreshSupabaseSession: () => Promise<void>;
}

const DEFAULT_SETTINGS: UserSettings = {
  soundEnabled: true,
  hapticsEnabled: true,
  arHintsEnabled: true,
  reducedMotion: false,
  volume: 75,
  quality: "High",
};

const DEFAULT_FRIENDS: FriendItem[] = [
  {
    id: "fr_nova",
    username: "Nova",
    playerTag: "OPR-2104",
    avatarColor: "#00E5FF",
    level: 6,
    status: "accepted",
    online: true,
  },
  {
    id: "fr_kairo",
    username: "Kairo",
    playerTag: "OPR-4489",
    avatarColor: "#A3FFCB",
    level: 4,
    status: "accepted",
    online: false,
  },
  {
    id: "fr_lyra",
    username: "Lyra",
    playerTag: "OPR-8820",
    avatarColor: "#FF5C9E",
    level: 5,
    status: "pending_in",
    online: true,
  },
];

function createDefaultProfile(): PlayerProfile {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `opr_${Math.random().toString(36).slice(2, 11)}`;
  return {
    id,
    username: "Operator",
    playerTag: generatePlayerTag(),
    bio: "Ready for outdoor AR energy-tag.",
    avatarColor: AVATAR_COLORS[0],
    avatarVisor: "cyan",
    level: 1,
    xp: 0,
    totalScore: 0,
    matchesPlayed: 0,
    matchesWon: 0,
    tagsLanded: 0,
  };
}

const BarmoContext = createContext<BarmoContextValue | null>(null);

export function BarmoProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<PlayerProfile>(() => createDefaultProfile());
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [friends, setFriends] = useState<FriendItem[]>(DEFAULT_FRIENDS);
  const [achievements, setAchievements] = useState<string[]>([]);
  const [activeRoomCode, setActiveRoomCodeState] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [supabaseUserEmail, setSupabaseUserEmail] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const toast = useCallback(
    (message: string, tone: ToastItem["tone"] = "info") => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3000);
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
        username:
          (data.user!.user_metadata?.username as string | undefined) ||
          prev.username,
      }));
    } else {
      setSupabaseUserEmail(null);
    }
  }, []);

  useEffect(() => {
    try {
      const savedProf = localStorage.getItem("barmo_ar_profile");
      if (savedProf) setProfile(JSON.parse(savedProf) as PlayerProfile);

      const savedSet = localStorage.getItem("barmo_ar_settings");
      if (savedSet) setSettings(JSON.parse(savedSet) as UserSettings);

      const savedFr = localStorage.getItem("barmo_ar_friends");
      if (savedFr) setFriends(JSON.parse(savedFr) as FriendItem[]);

      const savedAch = localStorage.getItem("barmo_ar_achievements");
      if (savedAch) setAchievements(JSON.parse(savedAch) as string[]);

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
      localStorage.setItem("barmo_ar_profile", JSON.stringify(profile));
      localStorage.setItem("barmo_ar_settings", JSON.stringify(settings));
      localStorage.setItem("barmo_ar_friends", JSON.stringify(friends));
      localStorage.setItem("barmo_ar_achievements", JSON.stringify(achievements));
      if (activeRoomCode) {
        localStorage.setItem("barmo_ar_active_room", activeRoomCode);
      } else {
        localStorage.removeItem("barmo_ar_active_room");
      }
    } catch {
      // Ignore storage write errors
    }
  }, [profile, settings, friends, achievements, activeRoomCode, hydrated]);

  const updateProfile = useCallback((patch: Partial<PlayerProfile>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const grantXp = useCallback((xpDelta: number, scoreDelta = 0) => {
    setProfile((prev) => {
      let level = prev.level;
      let xp = prev.xp + Math.max(0, xpDelta);
      while (xp >= xpForNextLevel(level)) {
        xp -= xpForNextLevel(level);
        level += 1;
      }
      return {
        ...prev,
        level,
        xp,
        totalScore: prev.totalScore + Math.max(0, scoreDelta),
      };
    });
  }, []);

  const unlockAchievement = useCallback(
    (key: string) => {
      const def = ACHIEVEMENTS_CATALOG.find((a) => a.key === key);
      if (!def) return;
      setAchievements((prev) => {
        if (prev.includes(key)) return prev;
        toast(`Achievement unlocked: ${def.title} (+${def.xpReward} XP)`, "success");
        grantXp(def.xpReward, 0);
        return [...prev, key];
      });
    },
    [grantXp, toast]
  );

  const setActiveRoomCode = useCallback((code: string | null) => {
    setActiveRoomCodeState(code ? code.toUpperCase() : null);
  }, []);

  const addFriendByTag = useCallback(
    (tagOrName: string): { ok: boolean; error?: string } => {
      const clean = tagOrName.trim();
      if (clean.length < 3) {
        return { ok: false, error: "Enter at least 3 characters." };
      }
      const dup = friends.some(
        (f) =>
          f.username.toLowerCase() === clean.toLowerCase() ||
          f.playerTag.toLowerCase() === clean.toLowerCase()
      );
      if (dup) {
        return { ok: false, error: `${clean} is already in your squad list.` };
      }
      const newFriend: FriendItem = {
        id: `fr_${Date.now()}`,
        username: clean.replace(/^OPR-/i, "Agent-"),
        playerTag: clean.toUpperCase().startsWith("OPR-")
          ? clean.toUpperCase()
          : generatePlayerTag(),
        avatarColor: AVATAR_COLORS[friends.length % AVATAR_COLORS.length],
        level: 1,
        status: "pending_out",
        online: false,
      };
      setFriends((prev) => [newFriend, ...prev]);
      toast(`Request sent to ${newFriend.username}`, "success");
      return { ok: true };
    },
    [friends, toast]
  );

  const acceptFriend = useCallback(
    (id: string) => {
      setFriends((prev) =>
        prev.map((f) => (f.id === id ? { ...f, status: "accepted" } : f))
      );
      toast("Squad friend accepted", "success");
    },
    [toast]
  );

  const removeFriend = useCallback((id: string) => {
    setFriends((prev) => prev.filter((f) => f.id !== id));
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
        friends,
        achievements,
        activeRoomCode,
        authMode,
        supabaseUserEmail,
        toast,
        updateProfile,
        updateSettings,
        grantXp,
        unlockAchievement,
        setActiveRoomCode,
        addFriendByTag,
        acceptFriend,
        removeFriend,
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
              width: "min(92vw, 480px)",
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
                  background: "rgba(8, 12, 24, 0.94)",
                  fontSize: 13,
                  fontWeight: 600,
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
