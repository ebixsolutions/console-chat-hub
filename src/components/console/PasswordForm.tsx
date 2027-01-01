import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { authMessage, changePassword } from "@/lib/r6-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
export function PasswordForm({ zh, recover = false }: { zh: boolean; recover?: boolean }) {
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const next = zh ? "新密碼" : "New password",
    again = zh ? "確認新密碼" : "Confirm new password",
    old = zh ? "現時密碼" : "Current password";
  return (
    <form
      className="space-y-3 p-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const data = new FormData(e.currentTarget);
        const a = String(data.get("next") ?? "");
        if (!a || a !== data.get("again"))
          return setNotice(zh ? "兩次新密碼不一致。" : "Passwords do not match.");
        setBusy(true);
        setNotice("");
        try {
          await changePassword(
            supabase.auth,
            a,
            recover ? undefined : String(data.get("current") ?? ""),
          );
          window.location.replace("/login");
        } catch (err) {
          setNotice(authMessage(err, zh));
          setBusy(false);
        }
      }}
    >
      {!recover && (
        <label>
          {old}
          <Input type="password" autoComplete="current-password" name="current" required />
        </label>
      )}
      <label>
        {next}
        <Input type="password" autoComplete="new-password" name="next" required minLength={8} />
      </label>
      <label>
        {again}
        <Input type="password" autoComplete="new-password" name="again" required minLength={8} />
      </label>
      <p role="status">{notice}</p>
      <Button disabled={busy}>
        {busy ? "…" : zh ? "更改密碼並登出" : "Change password and sign out"}
      </Button>
    </form>
  );
}
