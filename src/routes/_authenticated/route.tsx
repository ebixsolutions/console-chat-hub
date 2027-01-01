import { sessionState } from "@/lib/r6-auth";
import { useRouter } from "@tanstack/react-router";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const state = await sessionState(supabase.auth);
    if (state.kind === "retry") throw new Error("auth_unavailable");
    if (state.kind === "login") {
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
    return { user: state.user };
  },
  errorComponent: ({ reset }) => {
    const router = useRouter();
    const zh = /^(zh|yue)/i.test(navigator.language);
    return (
      <main role="alert" className="p-8">
        {zh ? "暫時無法確認登入狀態。" : "Unable to verify your session."}
        <button
          className="underline mx-3"
          onClick={() => {
            reset();
            void router.invalidate();
          }}
        >
          {zh ? "重試" : "Retry"}
        </button>
      </main>
    );
  },
  component: () => <Outlet />,
});
