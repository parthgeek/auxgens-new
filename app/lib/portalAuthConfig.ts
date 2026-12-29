import type { CookieOptions } from "@supabase/ssr";

/** Shared with middleware.ts, so keep this free of Node-only imports. */

/** Signed out after this long without using the panel. */
const sessionSeconds = 12 * 60 * 60;

export function authConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export const authCookieOptions = {
  name: "auxgens-panel",
  path: "/",
  httpOnly: true,
  // Lax keeps the cookie off cross-site POST, PATCH and DELETE requests.
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
} as const;

/** Supabase asks for 400 days; a maxAge of 0 is how it removes a cookie. */
export function withSessionLength(options: CookieOptions): CookieOptions {
  return { ...options, maxAge: options.maxAge === 0 ? 0 : sessionSeconds };
}
