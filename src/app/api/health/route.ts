import { NextResponse } from "next/server";
import {
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { listPublicRooms } from "@/lib/server/store";

export async function GET() {
  return NextResponse.json({
    ok: true,
    timestamp: Date.now(),
    backendMode: isSupabaseAdminConfigured()
      ? "supabase-authoritative"
      : isSupabaseConfigured()
      ? "supabase-client-only"
      : "local-server-authoritative",
    publicRoomsCount: listPublicRooms().length,
  });
}
