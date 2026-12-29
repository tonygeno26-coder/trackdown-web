import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { APP_REVIEW_EMAIL } from "../app-review";
import {
  sendGuestEmailLink,
  sendReturningUserSignIn,
  tryAppReviewPasswordSignIn,
} from "../auth";

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signInWithOtp: vi.fn(),
  updateUser: vi.fn(),
  getSession: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock("../supabase", () => ({
  isSupabaseConfigured: () => true,
  supabase: { auth: mocks },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.signInWithPassword.mockResolvedValue({ error: null });
  mocks.signInWithOtp.mockResolvedValue({ error: null });
  mocks.updateUser.mockResolvedValue({ error: null });
  mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "test-guest" } } }, error: null });
  mocks.getUser.mockResolvedValue({ data: { user: { id: "test-guest" } }, error: null });
});

describe("review account sign-in", () => {
  it("cannot sign in or send a link with just the review email", async () => {
    expect(await sendGuestEmailLink(APP_REVIEW_EMAIL)).toMatchObject({ ok: false });
    expect(await sendReturningUserSignIn(APP_REVIEW_EMAIL)).toMatchObject({ ok: false });
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
    expect(mocks.signInWithOtp).not.toHaveBeenCalled();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("uses only the explicitly entered password, without trimming or substituting it", async () => {
    expect(await sendReturningUserSignIn(APP_REVIEW_EMAIL.toUpperCase(), " test-only password ")).toEqual({ signedInDirectly: true });
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: APP_REVIEW_EMAIL, password: " test-only password " });
    expect(mocks.signInWithOtp).not.toHaveBeenCalled();
  });

  it("does not fall back to magic links if review authentication fails", async () => {
    mocks.signInWithPassword.mockResolvedValueOnce({ error: { message: "invalid credentials" } });
    expect(await sendGuestEmailLink(APP_REVIEW_EMAIL, "incorrect-test-value")).toMatchObject({ ok: false });
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.signInWithOtp).not.toHaveBeenCalled();
  });

  it("handles a rejected network request without exposing raw server errors", async () => {
    mocks.signInWithPassword.mockRejectedValueOnce(new Error("internal"));
    const result = await tryAppReviewPasswordSignIn(APP_REVIEW_EMAIL, "test-only");
    expect(result.error).toMatch(/connection/i);
    expect(result.error).not.toMatch(/internal/i);
  });

  it("keeps regular users on the existing magic-link flows", async () => {
    await expect(sendReturningUserSignIn("player@example.test", "unused")).resolves.toMatchObject({ ok: true });
    await expect(sendGuestEmailLink("guest@example.test", "unused")).resolves.toMatchObject({ ok: true });
    expect(mocks.signInWithOtp).toHaveBeenCalledWith({
      email: "player@example.test",
      options: expect.objectContaining({ shouldCreateUser: false }),
    });
    expect(mocks.updateUser).toHaveBeenCalledWith({ email: "guest@example.test" }, expect.any(Object));
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });

  it("does not bundle a review password and renders a password input", () => {
    const root = path.resolve(__dirname, "../..");
    const auth = readFileSync(path.join(root, "lib/auth.ts"), "utf8");
    const login = readFileSync(path.join(root, "components/auth/LoginScreen.tsx"), "utf8");
    const env = readFileSync(path.join(root, ".env.local.example"), "utf8");
    expect(auth).not.toContain("NEXT_PUBLIC_APP_REVIEW_PASSWORD");
    expect(env).not.toContain("NEXT_PUBLIC_APP_REVIEW_PASSWORD");
    expect(login).toMatch(/type="password"/);
    expect(login).toMatch(/isReviewAccount/);
  });
});
