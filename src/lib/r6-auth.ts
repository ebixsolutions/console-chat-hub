import type { SupabaseClient, Session } from "@supabase/supabase-js";
type Auth = SupabaseClient["auth"];
export const isPreviewHost = (
  host = typeof window === "undefined" ? "" : window.location.hostname,
) =>
  /^(?:localhost|127\.0\.0\.1|(?:[a-z0-9-]+--)?4dbf593e-577e-4af4-a553-460441c34473\.lovableproject\.com|id-preview(?:-[a-z0-9-]+)?--4dbf593e-577e-4af4-a553-460441c34473\.lovable\.app)$/.test(
    host,
  );
export function authMessage(error: unknown, zh: boolean) {
  const { status, code } = (error ?? {}) as { status?: number; code?: string };
  if (status === 429)
    return zh
      ? "要求過於頻密，請稍後再試。"
      : "Too many requests. Please wait before trying again.";
  if (code === "email_not_confirmed")
    return zh ? "請先到電郵確認帳戶。" : "Please confirm your email first.";
  if (code === "invalid_credentials")
    return zh ? "電郵或密碼不正確。" : "Incorrect email or password.";
  if (code === "otp_expired" || code === "session_expired")
    return zh ? "連結已過期，請重新申請。" : "This link has expired. Request a new link.";
  if (code === "weak_password") return zh ? "請使用更強的密碼。" : "Choose a stronger password.";
  return zh ? "未能完成操作，請稍後再試。" : "Could not complete the request. Try again later.";
}
export async function sessionState(auth: Pick<Auth, "getUser">) {
  try {
    const { data, error } = await auth.getUser();
    if (!error && data.user) return { kind: "user" as const, user: data.user };
    if (
      !error ||
      error.name === "AuthSessionMissingError" ||
      error.status === 401 ||
      [
        "bad_jwt",
        "session_not_found",
        "session_expired",
        "refresh_token_not_found",
        "user_not_found",
      ].includes(error.code ?? "")
    )
      return { kind: "login" as const };
  } catch {
    /* network interruption */
  }
  return { kind: "retry" as const };
}
let recovery: Session | null = null;
export function observeRecovery(event: string, session: Session | null) {
  if (event === "PASSWORD_RECOVERY" && window.location.pathname === "/reset-password")
    recovery = session;
  else if (event === "SIGNED_OUT" || (session && session.user.id !== recovery?.user.id))
    recovery = null;
}
export async function recoveryUser(auth: Auth) {
  const { data, error } = await auth.getSession();
  const s = data.session;
  if (
    error ||
    !s ||
    !recovery ||
    s.access_token !== recovery.access_token ||
    !s.expires_at ||
    s.expires_at * 1000 <= Date.now()
  )
    return null;
  const user = await auth.getUser(s.access_token);
  return !user.error && user.data.user?.id === s.user.id ? s.user.id : null;
}
export async function changePassword(auth: Auth, password: string, current?: string) {
  if (current === undefined) {
    if (!(await recoveryUser(auth))) throw { code: "otp_expired" };
  } else {
    const { data, error } = await auth.getUser();
    if (error || !data.user?.email || !current) throw { code: "invalid_credentials" };
    const login = await auth.signInWithPassword({ email: data.user.email, password: current });
    if (login.error) throw login.error;
    if (login.data.session?.user.id !== data.user.id) throw { code: "invalid_credentials" };
  }
  const result = await auth.updateUser({ password });
  if (result.error) throw result.error;
  recovery = null;
  const out = await auth.signOut({ scope: "global" });
  if (out.error) throw out.error;
}
