import type { CookieOptions } from "@supabase/ssr";

export const rememberSessionCookie = "reviver-remember-session";
export const rememberSessionDays = 30;
const rememberDuration = rememberSessionDays * 24 * 60 * 60;

export function rememberSessionUntil() {
  return Math.floor(Date.now() / 1000) + rememberDuration;
}

export function remainingRememberTime(until: number | null) {
  return until === null ? 0 : Math.max(0, Math.min(rememberDuration, until - Math.floor(Date.now() / 1000)));
}

export function readRememberSession(value?: string) {
  const expiry = Number(value);
  return Number.isSafeInteger(expiry) && remainingRememberTime(expiry) > 0 ? expiry : null;
}

export function isSupabaseSessionCookie(name: string) {
  // Supabase may split the auth session into numbered cookies. The PKCE verifier has its own lifecycle.
  return /^sb-.+-auth-token(?:\.\d+)?$/.test(name);
}

export function sessionCookieOptions(name: string, options: CookieOptions, rememberUntil: number | null): CookieOptions {
  if (!isSupabaseSessionCookie(name)) return options;

  const secure = options.secure || process.env.NODE_ENV === "production";
  if (options.maxAge === 0) return { ...options, secure };

  const sessionOptions = { ...options, secure };
  delete sessionOptions.maxAge;
  delete sessionOptions.expires;
  const maxAge = remainingRememberTime(rememberUntil);
  return maxAge ? { ...sessionOptions, maxAge } : sessionOptions;
}
