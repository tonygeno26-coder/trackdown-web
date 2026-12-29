import { supabase, isSupabaseConfigured } from "./supabase";
import { clearSupabaseAuthStorage } from "./auth-storage";
import { APP_REVIEW_EMAIL, isAppReviewEmail } from "./app-review";
import {
  classifyAuthError,
  type AuthDiagnosticCode,
  type AuthSessionResult,
} from "./auth-diagnostics";
import {
  mapGuestLinkSendError,
  mapLinkExchangeError,
  mapReturningSignInSendError,
  type AuthEmailSendResult,
} from "./auth-email-flow";

export type { AuthEmailSendResult };

let cachedUserId: string | null = null;
let authInitPromise: Promise<AuthSessionResult> | null = null;

async function clearLocalAuthState(): Promise<void> {
  clearCachedUserId();
  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Best-effort local cleanup only.
  }
  clearSupabaseAuthStorage();
}

async function signInAnonymouslyOnce(): Promise<AuthSessionResult> {
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user?.id) {
    return { userId: null, diagnosticCode: classifyAuthError(error) };
  }
  cachedUserId = data.user.id;
  return { userId: data.user.id, diagnosticCode: null };
}

async function resolveAuthSession(forceClear = false): Promise<AuthSessionResult> {
  if (!isSupabaseConfigured()) {
    return { userId: null, diagnosticCode: "AUTH_ENV_MISSING" };
  }

  if (forceClear) {
    await clearLocalAuthState();
  }

  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      await clearLocalAuthState();
    } else if (sessionData.session?.user?.id) {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (!userError && userData.user?.id) {
        cachedUserId = userData.user.id;
        return { userId: userData.user.id, diagnosticCode: null };
      }
      await clearLocalAuthState();
    }

    let result = await signInAnonymouslyOnce();
    if (result.userId) return result;

    await clearLocalAuthState();
    result = await signInAnonymouslyOnce();
    return result;
  } catch {
    return { userId: null, diagnosticCode: "AUTH_INIT_FAILED" };
  }
}

/** Ensures a Supabase auth session exists (anonymous sign-in). Returns user id or null. */
export async function ensureUserId(): Promise<string | null> {
  const result = await ensureAuthSession();
  return result.userId;
}

export async function ensureAuthSession(forceClear = false): Promise<AuthSessionResult> {
  if (forceClear) {
    authInitPromise = resolveAuthSession(true).finally(() => {
      authInitPromise = null;
    });
    return authInitPromise;
  }

  if (!authInitPromise) {
    authInitPromise = resolveAuthSession(false).finally(() => {
      authInitPromise = null;
    });
  }
  return authInitPromise;
}

export function getCachedUserId(): string | null {
  return cachedUserId;
}

export function clearCachedUserId(): void {
  cachedUserId = null;
}

/** Signs out the current session so a fresh anonymous user can be created. */
export async function signOutUser(): Promise<{ error: string | null }> {
  authInitPromise = null;
  await clearLocalAuthState();
  const { error } = await supabase.auth.signOut();
  return { error: error?.message ?? null };
}

/**
 * Custom URL scheme the native iOS/Android (Capacitor) builds register to
 * receive the magic-link callback — must match capacitor.config.ts's appId
 * and be added to the Supabase project's Auth > URL Configuration redirect
 * allow-list. See lib/native-auth-link.ts for the receiving side.
 */
export const AUTH_CALLBACK_URL = "com.desertspore.trackdown://auth-callback";

/**
 * Apple App Review uses an explicitly entered password; no credential is
 * embedded in the client. Regular accounts continue to use magic links.
 */
export async function tryAppReviewPasswordSignIn(
  email: string,
  password?: string
): Promise<{ error: string | null; signedInDirectly?: boolean }> {
  if (!isAppReviewEmail(email)) {
    return { error: null, signedInDirectly: false };
  }
  if (!password) {
    return { error: "Enter the password for this review account." };
  }
  try {
    const { error } = await supabase.auth.signInWithPassword({
      email: APP_REVIEW_EMAIL,
      password,
    });
    if (error) {
      return { error: "Could not sign in. Check your password and try again." };
    }
    return { error: null, signedInDirectly: true };
  } catch {
    return { error: "Could not sign in. Check your connection and try again." };
  }
}

/**
 * First-time guest linking: attach email to the current anonymous session so
 * auth.uid() (and all shifts on this device) stay attached.
 */
export async function sendGuestEmailLink(email: string, reviewPassword?: string): Promise<AuthEmailSendResult | { signedInDirectly: true }> {
  const review = await tryAppReviewPasswordSignIn(email, reviewPassword);
  if (review.signedInDirectly) return { signedInDirectly: true };
  if (review.error) {
    return { ok: false, kind: "send_failed", message: review.error };
  }

  const { userId } = await ensureAuthSession();
  if (!userId) {
    return {
      ok: false,
      kind: "session_unavailable",
      message: "Could not establish a guest session on this device. Retry after checking your connection.",
    };
  }

  const { error } = await supabase.auth.updateUser(
    { email: email.trim() },
    { emailRedirectTo: AUTH_CALLBACK_URL }
  );
  if (error) return mapGuestLinkSendError(error);
  return { ok: true, kind: "sent" };
}

/**
 * Returning-user sign-in: magic link for an existing account. Replaces the
 * current guest session on this device once the link is opened — the anonymous
 * user is not deleted server-side automatically.
 */
export async function sendReturningUserSignIn(
  email: string,
  reviewPassword?: string
): Promise<AuthEmailSendResult | { signedInDirectly: true }> {
  const review = await tryAppReviewPasswordSignIn(email, reviewPassword);
  if (review.signedInDirectly) return { signedInDirectly: true };
  if (review.error) {
    return { ok: false, kind: "send_failed", message: review.error };
  }

  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: {
      emailRedirectTo: AUTH_CALLBACK_URL,
      shouldCreateUser: false,
    },
  });
  if (error) return mapReturningSignInSendError(error);
  return { ok: true, kind: "sent" };
}

/** @deprecated Use sendGuestEmailLink or sendReturningUserSignIn. */
export async function sendMagicLink(email: string): Promise<{ error: string | null; signedInDirectly?: boolean }> {
  const result = await sendGuestEmailLink(email);
  if ("signedInDirectly" in result && result.signedInDirectly) {
    return { error: null, signedInDirectly: true };
  }
  if ("ok" in result && result.ok) return { error: null };
  if ("ok" in result && !result.ok) return { error: result.message };
  return { error: "Could not send email." };
}

/**
 * Completes a magic-link callback (deep link on native, redirect URL on
 * web) by exchanging its PKCE `code` param for a session. detectSessionInUrl
 * is off, so nothing does this automatically — see lib/native-auth-link.ts
 * for where this gets called from.
 */
export async function completeAuthFromUrl(url: string): Promise<{ error: string | null }> {
  let code: string | null = null;
  try {
    code = new URL(url).searchParams.get("code");
  } catch {
    return { error: null };
  }
  if (!code) return { error: null };

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return { error: mapLinkExchangeError(error.message) };
  }

  const { error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError) {
    return { error: mapLinkExchangeError(refreshError.message) };
  }

  return { error: null };
}

export type { AuthDiagnosticCode, AuthSessionResult };
