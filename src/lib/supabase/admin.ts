import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig, getSupabaseServiceKey } from "./config";

let adminClient: SupabaseClient | null = null;

/**
 * Server-only admin client using SUPABASE_SERVICE_ROLE_KEY.
 * Used exclusively by Route Handlers to enforce server-authoritative
 * HP, shields, damage, eliminations, and match results.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const cfg = getSupabasePublicConfig();
  const serviceKey = getSupabaseServiceKey();
  if (!cfg || !serviceKey) return null;

  if (!adminClient) {
    adminClient = createClient(cfg.url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return adminClient;
}
