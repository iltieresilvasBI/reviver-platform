import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import {
  isSupabaseSessionCookie, readRememberSession, remainingRememberTime, rememberSessionCookie, sessionCookieOptions,
} from "./session-cookies";

export async function createClient(rememberUntil?: number | null) {
  const cookieStore = await cookies();
  const preference = rememberUntil === undefined
    ? readRememberSession(cookieStore.get(rememberSessionCookie)?.value)
    : rememberUntil;

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, sessionCookieOptions(name, options, preference)),
            );
          } catch {
            // Cookie writes from Server Components are handled by middleware.
          }
        },
      },
    },
  );
}

export async function setRememberSession(until: number | null) {
  const cookieStore = await cookies();
  cookieStore.set(rememberSessionCookie, until === null ? "" : String(until), {
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: remainingRememberTime(until),
  });
}

export async function clearPortalSession() {
  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (isSupabaseSessionCookie(name)) {
      cookieStore.set(name, "", sessionCookieOptions(name, { path: "/", sameSite: "lax", maxAge: 0 }, null));
    }
  }
  await setRememberSession(null);
}
