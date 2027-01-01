import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { recoveryUser } from "@/lib/r6-auth";
import { PasswordForm } from "@/components/console/PasswordForm";
import { Card } from "@/components/ui/card";
export const Route = createFileRoute("/reset-password")({ ssr: false, component: Reset });
function Reset() {
  const zh = /^(zh|yue)/i.test(navigator.language);
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    const check = () =>
      void recoveryUser(supabase.auth).then(
        (id) => {
          if (live) setOk(Boolean(id));
        },
        () => {
          if (live) setOk(false);
        },
      );
    const { data } = supabase.auth.onAuthStateChange(() => {
      setTimeout(check, 0);
    });
    check();
    return () => {
      live = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted p-4">
      <Card className="w-full max-w-md p-6">
        <h1>{zh ? "重設密碼" : "Reset password"}</h1>
        {ok === null ? (
          "…"
        ) : ok ? (
          <PasswordForm zh={zh} recover />
        ) : (
          <p role="alert">
            {zh
              ? "連結無效或已過期，請重新申請。"
              : "Invalid or expired link. Request another email."}
          </p>
        )}
        <a href="/login">{zh ? "返回登入" : "Back to sign in"}</a>
      </Card>
    </main>
  );
}
