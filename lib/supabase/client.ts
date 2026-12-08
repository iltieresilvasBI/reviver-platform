import { createBrowserClient, parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";
import { readRememberSession, rememberSessionCookie, sessionCookieOptions } from "./session-cookies";

function readCookies() {
  return typeof document === "undefined"
    ? []
    : parseCookieHeader(document.cookie).map(({ name, value }) => ({ name, value: value ?? "" }));
}

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: readCookies,
        setAll(cookiesToSet) {
          if (typeof document === "undefined") return;
          const marker = readCookies().find(({ name }) => name === rememberSessionCookie);
          const rememberUntil = readRememberSession(marker?.value);
          cookiesToSet.forEach(({ name, value, options }) => {
            document.cookie = serializeCookieHeader(name, value, sessionCookieOptions(name, options, rememberUntil));
          });
        },
      },
    },
  );
}
