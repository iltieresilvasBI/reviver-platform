import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseSessionCookie, readRememberSession, rememberSessionCookie, sessionCookieOptions } from "./session-cookies";

export async function updateSession(request: NextRequest) {
  const rememberUntil = readRememberSession(request.cookies.get(rememberSessionCookie)?.value);
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, sessionCookieOptions(name, options, rememberUntil)),
          );
          if (cookiesToSet.some(({ name }) => isSupabaseSessionCookie(name))) {
            response.headers.set("Cache-Control", "private, no-store");
          }
        },
      },
    },
  );

  await supabase.auth.getClaims();
  return response;
}
