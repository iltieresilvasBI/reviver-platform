import { NextResponse } from "next/server";
import { clearPortalSession, createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  await clearPortalSession();
  return NextResponse.redirect(new URL("/", request.url), 303);
}
