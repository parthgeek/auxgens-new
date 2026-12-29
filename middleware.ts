import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authConfig, authCookieOptions, withSessionLength } from "./app/lib/portalAuthConfig";

/**
 * Renews the panel session, which pages cannot do because they cannot set
 * cookies. It does not decide who gets in: see isSignedIn in portalSession.ts.
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const config = authConfig();
  if (!config) return response;

  const client = createServerClient(config.url, config.key, {
    cookieOptions: authCookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(changes, headers) {
        for (const { name, value } of changes) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of changes) {
          response.cookies.set(name, value, withSessionLength(options));
        }
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });
  // Contacts Supabase only when the access token is about to expire.
  await client.auth.getSession();
  return response;
}

export const config = {
  matcher: ["/view-requirements/:path*", "/api/view-requirements/:path*"],
};
