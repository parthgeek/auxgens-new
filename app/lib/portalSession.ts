import { createServerClient } from "@supabase/ssr";
import {
  createClient,
  isAuthApiError,
  isAuthRetryableFetchError,
  type User,
} from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { mockModeIsOn } from "./mock/mockMode";
import { authConfig, authCookieOptions, withSessionLength } from "./portalAuthConfig";

/** Set per person in Supabase; see supabase/panel-auth.sql. */
const accessFlag = "requirements_panel";

export type LinkType = "invite" | "recovery";

export function portalIsConfigured() {
  return authConfig() !== null && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function requireConfig() {
  const config = authConfig();
  if (!config) throw new Error("Supabase sign-in is not configured.");
  return config;
}

async function sessionClient() {
  const { url, key } = requireConfig();
  const store = await cookies();
  return createServerClient(url, key, {
    cookieOptions: authCookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll(changes) {
        try {
          for (const { name, value, options } of changes) {
            store.set(name, value, withSessionLength(options));
          }
        } catch {
          // Pages cannot set cookies; middleware.ts keeps the session fresh.
        }
      },
    },
  });
}

/** Keeps nothing between calls, so it never touches the visitor's cookies. */
function statelessClient(key = requireConfig().key) {
  return createClient(requireConfig().url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set.");
  return statelessClient(key);
}

// Only the server can write app_metadata, so having an account in this
// Supabase project is never enough on its own.
const hasAccess = (user: User) => user.app_metadata[accessFlag] === true;

/**
 * Asks Supabase every time, so removing a person or their access takes effect
 * at once. Throws when Supabase cannot answer: an outage is not a sign-out.
 */
export async function isSignedIn() {
  // Sample data only, and never outside local development.
  if (mockModeIsOn()) return true;
  if (!portalIsConfigured()) return false;
  const { data, error } = await (await sessionClient()).auth.getUser();
  if (error && (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500)) throw error;
  return Boolean(data.user && hasAccess(data.user));
}

export type SignInResult = "ok" | "invalid" | "no-access" | "busy";

export async function signIn(email: string, password: string): Promise<SignInResult> {
  // Check access before any cookie is written.
  const client = statelessClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429) return "busy";
    if (isAuthApiError(error) && error.status < 500) return "invalid";
    throw error;
  }
  if (!hasAccess(data.user)) {
    await client.auth.signOut({ scope: "local" });
    return "no-access";
  }
  const { error: saveError } = await (await sessionClient()).auth.setSession(data.session);
  if (saveError) throw saveError;
  return "ok";
}

/** Signs out this browser only. */
export async function endSession() {
  if (mockModeIsOn() || !authConfig()) return;
  const { error } = await (await sessionClient()).auth.signOut({ scope: "local" });
  // The cookies must go even if Supabase could not be told.
  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (name.startsWith(authCookieOptions.name)) store.delete(name);
  }
  if (error) console.error("Supabase sign-out failed:", error);
}

export async function sendPasswordReset(email: string) {
  const { error } = await statelessClient().auth.resetPasswordForEmail(email);
  if (error) throw error;
}

export type PasswordResult =
  | { status: "saved" }
  | { status: "expired" }
  | { status: "rejected"; reason: string; token: string };

/** Uses a one-time link from an email to set a password. */
export async function setPasswordFromLink(
  token: string,
  type: LinkType,
  password: string,
): Promise<PasswordResult> {
  const client = statelessClient();
  const { data, error } = await client.auth.verifyOtp({ token_hash: token, type });
  if (error) {
    if (isAuthApiError(error) && error.status < 500 && error.status !== 429) {
      return { status: "expired" };
    }
    throw error;
  }

  const { error: updateError } = await client.auth.updateUser({ password });
  if (updateError) {
    const { code } = updateError;
    if (code !== "weak_password" && code !== "same_password") throw updateError;
    // The link is used up by now, so swap it for a new one to allow a retry.
    const email = data.user?.email;
    if (!email) throw updateError;
    const { data: link, error: linkError } = await adminClient().auth.admin.generateLink({
      type: "recovery",
      email,
    });
    if (linkError) throw linkError;
    return {
      status: "rejected",
      reason:
        code === "same_password"
          ? "Choose a password you have not used here before."
          : "That password is too easy to guess. Please choose another.",
      token: link.properties.hashed_token,
    };
  }

  // Whoever knew the old password is signed out everywhere.
  const { error: signOutError } = await client.auth.signOut({ scope: "global" });
  if (signOutError) console.error("Could not end older sessions:", signOutError);
  return { status: "saved" };
}

/**
 * Counts one attempt and says whether it is within the limit. The count is in
 * the database because serverless instances do not share memory.
 */
export async function attemptIsAllowed(key: string, limit: number, windowSeconds: number) {
  const { data, error } = await adminClient().rpc("panel_attempt_allowed", {
    attempt_key: key,
    attempt_limit: limit,
    window_seconds: windowSeconds,
  });
  if (error) throw new Error(`Rate limit check failed: ${error.message}`);
  return data === true;
}
