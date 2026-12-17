export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

export function getSupabasePublicConfig(): SupabasePublicConfig | null {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
  )?.trim();
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY
  )?.trim();

  if (
    !url ||
    !anonKey ||
    url.includes("YOUR-PROJECT-REF") ||
    anonKey.includes("YOUR-PUBLISHABLE-KEY") ||
    anonKey.includes("YOUR-LEGACY-ANON-KEY")
  ) {
    return null;
  }

  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabasePublicConfig() !== null;
}

export function getSupabaseServiceKey(): string | null {
  const key = (
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  )?.trim();
  if (
    !key ||
    key.includes("YOUR-SERVICE-ROLE-KEY") ||
    key.includes("YOUR-SECRET-KEY")
  ) {
    return null;
  }
  return key;
}

export function isSupabaseAdminConfigured(): boolean {
  return isSupabaseConfigured() && getSupabaseServiceKey() !== null;
}
