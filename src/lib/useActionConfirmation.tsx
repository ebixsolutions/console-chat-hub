import { useLayoutEffect, useRef, useState } from "react";
import * as AlertUI from "@/components/ui/alert-dialog";

type Kind = "takeover" | "recall" | "return" | "file";
type Request = { scope: string; kind: Kind; summary: string; resolve: (ok: boolean) => void };

export function useActionConfirmation(scope: string, zh: boolean) {
  const { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription,
    AlertDialogFooter, AlertDialogCancel, AlertDialogAction } = AlertUI;
  const active = useRef<Request | null>(null);
  const [request, show] = useState<Request | null>(null);
  const [resolved, checkResolved] = useState(false);
  const [safe, checkSafe] = useState(false);
  useLayoutEffect(() => {
    show(null);
    return () => {
      active.current?.resolve(false);
      active.current = null;
    };
  }, [scope]);

  function ask(kind: Kind, summary: string) {
    if (active.current) return Promise.resolve(false);
    if (!AlertDialog || !AlertDialogContent || !AlertDialogAction) throw Error("Confirmation unavailable");
    checkResolved(false);
    checkSafe(false);
    return new Promise<boolean>(resolve => {
      active.current = { kind, summary, scope, resolve };
      show(active.current);
    });
  }
  const checklist = request?.kind === "return";
  const allowed = !checklist || (resolved && safe);
  function finish(ok: boolean) {
    if (!request || active.current !== request || (ok && !allowed)) return;
    active.current = null;
    show(null);
    request.resolve(ok);
  }
  const label = checklist ? (zh ? "交回 AI" : "Return to AI")
    : request?.kind === "takeover" ? (zh ? "接管" : "Take Over")
    : request?.kind === "file" ? (zh ? "接管後傳送" : "Take over and send")
    : (zh ? "收回" : "Recall");
  const dialog = request?.scope === scope && <AlertDialog open onOpenChange={open => { if (!open) finish(false); }}>
    <AlertDialogContent className="z-[10000] max-h-[90dvh] max-w-[min(92vw,32rem)] overflow-y-auto">
      <AlertDialogTitle>{label}{zh ? "？" : "?"}</AlertDialogTitle>
      <AlertDialogDescription className="whitespace-pre-wrap break-words">{request.summary}</AlertDialogDescription>
      {checklist && <>
        <label><input type="checkbox" checked={resolved} onChange={e => checkResolved(e.target.checked)} /> {zh ? "問題已處理" : "The issue has been addressed"}</label>
        <label><input type="checkbox" checked={safe} onChange={e => checkSafe(e.target.checked)} /> {zh ? "餘下跟進風險低" : "Remaining follow-up is low risk"}</label>
      </>}
      <AlertDialogFooter>
        <AlertDialogCancel onClick={() => finish(false)}>{zh ? "取消" : "Cancel"}</AlertDialogCancel>
        <AlertDialogAction disabled={!allowed} onClick={() => finish(true)}>{label}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
  return { ask, dialog };
}

export function ticketActions(role: string | null, actor: string | undefined, owner: string | null | undefined, status?: string) {
  const elevated = role === "admin" || role === "supervisor";
  const allowed = Boolean(actor && status && (elevated || role === "agent"));
  const mine = Boolean(owner && owner === actor);
  const manage = allowed && (mine || elevated);
  return {
    manage,
    rescue: Boolean(elevated && owner && !mine),
    take: allowed && status !== "resolved" && (!owner || manage) && !(status === "pending" && mine),
    release: manage && status === "pending" && Boolean(owner),
    recall(m: { role: string; sender_id?: string | null; metadata: Record<string, unknown> | null }) {
      if (!allowed) return false;
      if (m.role === "visitor") return role === "admin";
      if (m.role === "assistant") return manage;
      return m.role === "agent" && (elevated || (m.sender_id ?? m.metadata?.agent_id) === actor);
    },
  };
}
