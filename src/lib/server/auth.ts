import { getSupabaseServerClient } from "../supabase/server";
import { isSupabaseConfigured } from "../supabase/config";

export interface AuthenticatedActor {
  playerId: string;
  source: "supabase" | "local-operator";
}

/**
 * Resolves the calling player identity with zero unnecessary network overhead.
 * Checks fast operator header first when no Supabase auth cookie is present,
 * avoiding a 300-600ms Supabase Auth roundtrip on every shot and room action.
 */
export async function resolveActorId(
  request: Request,
  fallbackId?: string
): Promise<AuthenticatedActor | null> {
  const headerId = request.headers.get("x-barmo-player-id")?.trim();
  const cookieHeader = request.headers.get("cookie") || "";
  const hasSupabaseSessionCookie = cookieHeader.includes("sb-");

  if (hasSupabaseSessionCookie && isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    if (supabase) {
      const { data } = await supabase.auth.getUser();
      if (data.user?.id) {
        return { playerId: data.user.id, source: "supabase" };
      }
    }
  }

  const id = headerId || fallbackId?.trim();
  if (!id) return null;
  return { playerId: id, source: "local-operator" };
}
