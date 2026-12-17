import { getSupabaseServerClient } from "../supabase/server";
import { isSupabaseConfigured } from "../supabase/config";

export interface AuthenticatedActor {
  playerId: string;
  source: "supabase" | "local-operator";
}

/**
 * Resolves the calling player identity.
 * When Supabase Auth is active and the user has a verified session, the
 * verified Supabase auth user.id is enforced; otherwise falls back to the
 * local operator session ID (for Local Dev Mode / LAN testing).
 */
export async function resolveActorId(
  request: Request,
  fallbackId?: string
): Promise<AuthenticatedActor | null> {
  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    if (supabase) {
      const { data } = await supabase.auth.getUser();
      if (data.user?.id) {
        return { playerId: data.user.id, source: "supabase" };
      }
    }
  }

  const headerId = request.headers.get("x-barmo-player-id")?.trim();
  const id = headerId || fallbackId?.trim();
  if (!id) return null;
  return { playerId: id, source: "local-operator" };
}
