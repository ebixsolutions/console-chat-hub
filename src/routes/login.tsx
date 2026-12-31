import { isPreviewHost, authMessage } from "@/lib/r6-auth";
import { createFileRoute, useNavigate, useSearch, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { resolveAuthoritativeSupabaseBinding } from "@/integrations/supabase/runtime-authority.mjs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

const searchSchema = z.object({
  redirect: z.string().optional(),
});

export const Route = createFileRoute("/login")({
  validateSearch: searchSchema,
  ssr: false,
  beforeLoad: async ({ search }) => {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const target = search.redirect;
      if (
        typeof target === "string" &&
        target.startsWith("/") &&
        !target.startsWith("//") &&
        !target.includes("\\")
      ) {
        throw redirect({ href: target });
      }
      throw redirect({ to: "/console" });
    }
  },
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: "/login" });
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [forgot, setForgot] = useState(false);
  const [pending, setPending] = useState("");
  const [cool, setCool] = useState(0);
  const zh = typeof navigator !== "undefined" && /^(zh|yue)/i.test(navigator.language);
  useEffect(() => {
    if (cool < 1) return;
    const id = setTimeout(() => setCool(cool - 1), 1000);
    return () => clearTimeout(id);
  }, [cool]);
  useEffect(() => {
    if (/otp_expired|access_denied/.test(location.search + location.hash))
      toast.error(authMessage({ code: "otp_expired" }, zh));
  }, []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const loadAuthProviders = async () => {
      try {
        const authBinding = resolveAuthoritativeSupabaseBinding({
          url: import.meta.env.VITE_SUPABASE_URL,
          projectId: import.meta.env.VITE_SUPABASE_PROJECT_ID,
          publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        });
        const response = await fetch(`${authBinding.url}/auth/v1/settings`, {
          headers: { apikey: authBinding.publishableKey },
        });
        const settings = response.ok ? await response.json() : null;
        if (active) setGoogleEnabled(settings?.external?.google === true);
      } catch {
        if (active) setGoogleEnabled(false);
      }
    };
    void loadAuthProviders();
    return () => {
      active = false;
    };
  }, []);

  const safeRedirect = (() => {
    const r = search.redirect;
    if (typeof r === "string" && r.startsWith("/") && !r.startsWith("//") && !r.includes("\\"))
      return r;
    return null;
  })();
  const postAuthTarget = safeRedirect ?? "/console";
  const oauthRedirectUri =
    typeof window !== "undefined" ? `${window.location.origin}${safeRedirect ?? ""}` : undefined;

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (forgot) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/reset-password",
        });
        if (error && error.status !== 400 && error.status !== 422) throw error;
        setPending(email);
        setCool(60);
        return;
      }
      const { data, error } =
        mode === "signin"
          ? await supabase.auth.signInWithPassword({ email, password })
          : await supabase.auth.signUp({
              email,
              password,
              options: { emailRedirectTo: window.location.origin + "/login" },
            });
      if (
        mode === "signup" &&
        (!error || ["user_already_exists", "email_exists"].includes(error.code ?? "")) &&
        !data?.session
      ) {
        setPassword("");
        setPending(email);
        setCool(60);
        return;
      }
      if (error) throw error;
      if (!data.session) throw { code: "email_not_confirmed" };
      await navigate({ to: postAuthTarget });
    } catch (err) {
      toast.error(authMessage(err, zh));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    if (googleEnabled !== true) {
      toast.error(
        "Google sign-in is temporarily unavailable. Please sign in with email and password.",
      );
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: oauthRedirectUri ? { redirectTo: oauthRedirectUri } : undefined,
      });
      if (error) throw error;
    } catch (err) {
      toast.error(authMessage(err, zh));
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>
            {forgot
              ? zh
                ? "重設密碼"
                : "Reset password"
              : mode === "signin"
                ? zh
                  ? "登入"
                  : "Sign in"
                : zh
                  ? "建立帳戶"
                  : "Create account"}
          </CardTitle>
          <CardDescription>Access your support console</CardDescription>
          {isPreviewHost() && (
            <p role="status">
              {resolveAuthoritativeSupabaseBinding().projectId === "nrfxhqabwblzxoushgnm"
                ? "PRODUCTION"
                : "NONPRODUCTION"}{" "}
              · {resolveAuthoritativeSupabaseBinding().projectId} ·{" "}
              {import.meta.env.VITE_C3_BUILD_IDENTITY}
            </p>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {pending ? (
            <div className="space-y-3">
              <p role="status">
                {forgot
                  ? zh
                    ? "如可重設密碼，請查閱電郵。"
                    : "If a reset is available, check your email."
                  : zh
                    ? "如需確認帳戶，請到電郵收取確認信。"
                    : "If confirmation is required, check your email."}
              </p>
              {!forgot && (
                <Button
                  disabled={loading || cool > 0}
                  onClick={async () => {
                    setLoading(true);
                    try {
                      const { error } = await supabase.auth.resend({
                        type: "signup",
                        email: pending,
                        options: { emailRedirectTo: window.location.origin + "/login" },
                      });
                      if (error && error.status !== 400 && error.status !== 422) throw error;
                    } catch (err) {
                      toast.error(authMessage(err, zh));
                    } finally {
                      setLoading(false);
                      setCool(60);
                    }
                  }}
                >
                  {zh ? "重發確認信" : "Resend confirmation"} {cool || ""}
                </Button>
              )}
            </div>
          ) : (
            <form onSubmit={handleEmail} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">{zh ? "電郵" : "Email"}</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              {!forgot && (
                <div className="space-y-2">
                  <Label htmlFor="password">{zh ? "密碼" : "Password"}</Label>
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              )}
              <Button type="submit" className="w-full" disabled={loading}>
                {forgot
                  ? zh
                    ? "發送重設連結"
                    : "Send reset link"
                  : mode === "signin"
                    ? zh
                      ? "登入"
                      : "Sign in"
                    : zh
                      ? "註冊"
                      : "Sign up"}
              </Button>
            </form>
          )}
          {!forgot && !pending && mode === "signin" && (
            <button
              disabled={loading}
              onClick={() => {
                setPassword("");
                setForgot(true);
              }}
            >
              {zh ? "忘記密碼？" : "Forgot password?"}
            </button>
          )}
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleGoogle}
            disabled={loading || googleEnabled !== true}
            title={
              googleEnabled === false
                ? "Google sign-in is not enabled for this environment"
                : undefined
            }
          >
            {googleEnabled === null
              ? "Checking Google sign-in…"
              : googleEnabled
                ? "Continue with Google"
                : "Google sign-in unavailable"}
          </Button>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setMode(mode === "signin" && !forgot && !pending ? "signup" : "signin");
              setForgot(false);
              setPending("");
              setPassword("");
            }}
            className="w-full text-sm text-muted-foreground hover:text-foreground"
          >
            {mode === "signin" && !forgot && !pending
              ? zh
                ? "註冊帳戶"
                : "Need an account? Sign up"
              : zh
                ? "返回登入"
                : "Back to sign in"}
          </button>
        </CardContent>
      </Card>
    </div>
  );
}
