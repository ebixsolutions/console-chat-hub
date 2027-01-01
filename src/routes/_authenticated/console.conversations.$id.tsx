import { useActionConfirmation, ticketActions } from "@/lib/useActionConfirmation";
import {responseValues} from "@/lib/console/saved-response-variables";
import { ConversationList } from "@/components/console/ConversationList";
import { SavedResponses } from "@/components/console/SavedResponses";
import { useTicketReply } from "@/hooks/useTicketReply";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { feedbackService } from "@/lib/api/feedback.service";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { LoadingState, PermissionDenied } from "@/components/console/PageStates";
import { useConsoleLang } from "@/hooks/useEffectiveRole";
import { TicketHandoffSummary } from "@/components/console/TicketHandoffSummary";
import { AgentToolPanel } from "@/components/console/AgentToolPanel";
import { CRMPanel, RIGHT_COPY, buildBoundedContext, computeContextRevisionKey } from "@/components/console/CRMPanel";
import { MessageAttachment, isAttachmentMessage, type AttachmentMeta } from "@/components/console/MessageAttachment";
import { AttachmentButtons, EmojiPickerButton, insertAtCaret } from "@/components/console/ComposerTools";


export const Route = createFileRoute("/_authenticated/console/conversations/$id")({
  component: ConversationDetailGuard,
});

function ConversationDetailGuard() {
  const { role, loading } = useCurrentRole();
  if (loading) return <LoadingState />;
  if (role !== "admin" && role !== "supervisor" && role !== "agent") {
    return (
      <PermissionDenied message="您沒有權限查看此對話詳情。 / You do not have permission to access this conversation." />
    );
  }
  return <ConversationDetailContent />;
}

type Msg = {
  id: string;
  role: string;
  sender_id?: string | null;
  content: string;
  content_type: string | null;
  status: string | null;
  is_recalled: boolean;
  metadata: Record<string, unknown> | null;
  created_at: string | null;
};


type Conversation = {
  id: string;
  company_id?: string;
  status: string;
  assigned_agent_id: string | null;
  channel_config: { name: string } | null;
  visitor_session: { id: string; visitor_metadata?:unknown } | null;
};

async function readDirectory():Promise<{data:Pick<AgentLite,"id"|"display_name"|"status">[]|null;error:unknown}>{
  try{return await (supabase as any).rpc("r5_agent_directory")}
  catch(error){return {data:null,error}}
}
type AgentLite = { id: string; display_name: string; role: string; status: string };

const ELEVATED = new Set(["manager", "admin", "super_admin", "supervisor"]);
const ADMIN_ONLY = new Set(["admin", "super_admin"]);

function ConversationDetailContent() {
  const controlBusy = useRef(false);
  const recallInFlightRef = useRef(false);
  const [recallPending, setRecallPending] = useState(false);
  const { id } = Route.useParams();
  const { user } = useAuth();
  const { role: currentRole } = useCurrentRole();
  const lang = useConsoleLang();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [messagesTicketId, setMessagesTicketId] = useState<string | null>(null);
  const [messagesError, setMessagesError] = useState(false);
  const [conversationError, setConversationError] = useState(false);
  const detailScopeKey = JSON.stringify([id, user?.id, currentRole]);
  const detailScopeRef = useRef(detailScopeKey);
  detailScopeRef.current = detailScopeKey;
  const messageReadRef = useRef(0);
  const conversationReadRef = useRef(0);
  const scopedMessages = messagesTicketId === id ? messages : [];

  const [agents, setAgents] = useState<AgentLite[]>([]);
  const [myAgent, setMyAgent] = useState<AgentLite | null>(null);
  const replyDraft = useTicketReply(user?.id, id, myAgent?.id, scopedMessages);
  const { reply, setReply, sending } = replyDraft;

  const [loading, setLoading] = useState(true);
  const [sendGuardOpen, setSendGuardOpen] = useState(false);
  const [resolvedWarningOpen, setResolvedWarningOpen] = useState(false);
  const [selectedMessage, setSelectedMessage] = useState<{ id: string; role: string; content: string } | null>(null);
  const currentSelectedMessage=selectedMessage ? scopedMessages.find(m=>m.id===selectedMessage.id && !m.is_recalled) ?? null : null;
  const [useConfirmOpen, setUseConfirmOpen] = useState(false);
  const [pendingUseText, setPendingUseText] = useState("");

  // ── RIGHT-CRM-KB-CONTEXT-1: bounded context scoped to this conversation ──
  const boundedContext = useMemo(() => buildBoundedContext(scopedMessages), [messages, messagesTicketId, id]);
  const contextRevisionKey = useMemo(() => computeContextRevisionKey(id, scopedMessages), [id, messages, messagesTicketId]);

  const toolScopeKey=JSON.stringify([user?.id,currentRole,conv?.company_id,conv?.assigned_agent_id]);
  const { ask, dialog } = useActionConfirmation(JSON.stringify([toolScopeKey, id, conv?.status, myAgent?.id, myAgent?.role, contextRevisionKey]), lang === "zh");
  const draftActionKey=JSON.stringify([id,toolScopeKey,conv?.status,contextRevisionKey,currentSelectedMessage?.id,currentSelectedMessage?.content,reply]);
  const liveDraftActionKey=useRef(draftActionKey);liveDraftActionKey.current=draftActionKey;
  const pendingDraftActionKey=useRef<string|null>(null);
  useEffect(()=>{liveDraftActionKey.current=draftActionKey;return()=>{liveDraftActionKey.current="";pendingDraftActionKey.current=null;};},[]);
  useEffect(()=>{setUseConfirmOpen(false);setPendingUseText("");pendingDraftActionKey.current=null;},[draftActionKey]);

  // ── J1: Realtime infrastructure ──
  const replyRef = useRef<HTMLTextAreaElement>(null);

  const loadConv = useCallback(async () => {
    const read = ++conversationReadRef.current;
    const stale = () => read !== conversationReadRef.current || detailScopeRef.current !== detailScopeKey;
    try {
      const { data, error } = await supabase
        .from("conversations")
        .select(`id,company_id,status,assigned_agent_id,channel_config:channel_config_id(name),visitor_session:visitor_session_id(id,visitor_metadata)`)
        .eq("id", id)
        .single();
      if (stale()) return;
      if (error) { setConversationError(true); return; }
      setConv(data as Conversation | null);
      setConversationError(false);
    } catch {
      if (!stale()) setConversationError(true);
    }
  }, [id, detailScopeKey]);

  const loadMessages = useCallback(async () => {
    const read = ++messageReadRef.current;
    const stale = () => read !== messageReadRef.current || detailScopeRef.current !== detailScopeKey;
    try {
      const { data, error } = await supabase
        .from("messages")
        .select("id,role,sender_id,content,content_type,status,is_recalled,metadata,created_at")
        .eq("conversation_id", id)
        .neq("content", "__THINKING__")
        .order("created_at", { ascending: true });
      if (stale()) return;
      if (error) { setMessagesError(true); return; }
      setMessages((data as Msg[]) ?? []);
      setMessagesTicketId(id);
      setMessagesError(false);
    } catch {
      if (!stale()) setMessagesError(true);
    }
  }, [id, detailScopeKey]);

  const loadAgents = useCallback(async () => {
    const { data } = await readDirectory();
    setAgents((data as AgentLite[]) ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    let catchupQueued = false;
    const current = () => active && detailScopeRef.current === detailScopeKey;
    const handleDetailSubscribeStatus = (status: string) => {
      if (status !== "SUBSCRIBED" || !current() || catchupQueued) return;
      catchupQueued = true;
      // Initial readiness and reconnect both reconcile the read/subscribe gap.
      // Sibling acknowledgements share one catch-up; there is no polling timer.
      void Promise.resolve().then(() => {
        catchupQueued = false;
        if (!current()) return;
        void loadConv();
        void loadMessages();
      });
    };
    setLoading(true);
    setConv(null);
    setMessagesTicketId(null);
    setMessagesError(false);
    setConversationError(false);
    (async () => {
      await Promise.all([loadConv(), loadMessages(), loadAgents()]);
      if (current()) setLoading(false);
    })();

    const convChannel = supabase
      .channel(`detail-conv-${id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "conversations",
          filter: `id=eq.${id}`,
        },
        () => {
          if (current()) void loadConv();
        },
      )
      .subscribe(handleDetailSubscribeStatus);

    const msgChannel = supabase
      .channel(`detail-msgs-${id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${id}`,
        },
        (payload) => {
          if (!current()) return;
          if (payload.eventType === "INSERT" && (payload.new as { content?: string })?.content === "__THINKING__")
            return;
          loadMessages();
        },
      )
      .subscribe(handleDetailSubscribeStatus);

    return () => {
      active = false;
      messageReadRef.current++;
      conversationReadRef.current++;
      supabase.removeChannel(convChannel);
      supabase.removeChannel(msgChannel);
    };
  }, [id, detailScopeKey, loadConv, loadMessages, loadAgents]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from("agent_profile")
        .select("id, display_name, role, status")
        .eq("user_id", user.id)
        .maybeSingle();
      setMyAgent((data as AgentLite | null) ?? null);
    })();
  }, [user]);

  // ── J1: Visibility catch-up ──
  useEffect(() => {
    function handleVisibility() {
      if (!document.hidden) {
        loadConv();
        loadMessages();
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [loadConv, loadMessages]);

  async function callEF(name: string, body: Record<string, unknown>) {
    try {
      const { data, error } = await supabase.functions.invoke(name, { body });
      if (error || data?.success !== true) {
        toast.error((lang === "zh" ? "操作尚未確認，請先重新整理對話。" : "Operation not confirmed. Refresh the ticket before further action."));
        return false;
      }
      return true;
    } catch {
      toast.error((lang === "zh" ? "操作結果未確認，請先核對對話。" : "Operation outcome unconfirmed. Check the ticket before further action."));
      return false;
    }
  }
  async function sendReply() {
    const ticketId = id;
    if (!ticketId) return;
    if (await replyDraft.send()) {
      toast.success((lang === "zh" ? "已儲存回覆" : "Reply saved"));
      void loadMessages();
    }
  }
  function handleSendClick() {
    if(ownedByOther) return;
    if (!reply.trim()) return;
    if (!conv) return;
    if (!myAgent) {
      toast.error((lang === "zh" ? "無法取得客服檔案，請重新整理。" : "Agent profile is not available. Please refresh and try again."));
      return;
    }
    if (conv.status === "resolved") {
      setResolvedWarningOpen(true);
      return;
    }
    if (conv.status === "pending" && conv.assigned_agent_id === myAgent?.id) {
      sendReply();
      return;
    }
    setSendGuardOpen(true);
  }

  async function handleTakeOverAndSend() {
    if(ownedByOther) return;
    const ticketId = id;
    if (!ticketId) return;
    const ok = await replyDraft.send(ticket => callEF("take-over-conversation", { conversation_id: ticket }));
    setSendGuardOpen(false);
    if (ok) toast.success((lang === "zh" ? "已接管並儲存回覆" : "Take over confirmed and reply saved"));
    void loadConv();
    void loadMessages();
  }
  async function changeControl(release: boolean) {
    if (!conv || controlBusy.current || detailScopeRef.current !== detailScopeKey || !(release ? actions.release : actions.take)) return;
    controlBusy.current = true;
    try {
      if (release) {
        if (!await ask("return", lang === "zh" ? "請確認以下兩項，否則請繼續由真人跟進。" : "Confirm both items or keep a human agent in control.")) return;
      } else if (actions.rescue && !await ask("takeover", lang === "zh" ? "目前負責人：" + assignedName + " (" + conv.assigned_agent_id + ")。確認由你接管？" : "Current agent: " + assignedName + " (" + conv.assigned_agent_id + "). Take over?")) return;
      if (detailScopeRef.current !== detailScopeKey) return;
      const ok = release ? await callEF("return-to-ai", { conversation_id: id, closure_checklist: { issue_resolved: true, low_risk_followup: true } })
        : await callEF("take-over-conversation", { conversation_id: id });
      if (detailScopeRef.current !== detailScopeKey) return;
      if (ok) toast.success(release ? (lang === "zh" ? "已交回 AI" : "Returned to AI") : (lang === "zh" ? "已接管對話" : "Conversation taken over"));
      void loadConv();
      void loadMessages();
    } finally { controlBusy.current = false; }
  }
  async function handleResolve() {
    if(cannotManage) return;
    if (await callEF("resolve-conversation", { conversation_id: id })) {
      toast.success((lang === "zh" ? "已結案" : "Marked resolved"));
      // P3-FB: Schedule feedback request BEFORE reload (non-blocking)
      try {
        const schedResult = await feedbackService.scheduleFeedbackRequest(id);
        if (schedResult && !schedResult.ok) {
          toast.warning((lang === "zh" ? "對話已結案，但未能安排評分邀請。" : "Conversation resolved, but feedback scheduling failed."));
        }
      } catch {
        toast.warning((lang === "zh" ? "對話已結案，但未能安排評分邀請。" : "Conversation resolved, but feedback scheduling failed."));
      }
      loadConv();
    }
  }
  async function handleUnresolve() {
    if (cannotManage) return;
    if (await callEF("mark-unresolved", { conversation_id: id })) {
      toast.success((lang === "zh" ? "已標記為未解決" : "Marked unresolved"));
      loadConv();
    }
  }
  async function handleAssign(targetId: string) {
    if (await callEF("assign-conversation", { conversation_id: id, target_agent_id: targetId })) {
      toast.success((lang === "zh" ? "已指派" : "Assigned"));
      loadConv();
    }
  }
  async function handleTransfer(targetId: string) {
    if (await callEF("transfer-conversation", { conversation_id: id, to_agent_id: targetId })) {
      toast.success((lang === "zh" ? "已轉交" : "Transferred"));
      loadConv();
      loadMessages();
    }
  }
  async function handleRecall(messageId: string, role: string) {
    const ticketId = id;
    const scope = detailScopeKey;
    if (!myAgent || !ticketId || recallInFlightRef.current || loading || messagesError || conversationError ||
        messagesTicketId !== ticketId ||
        detailScopeRef.current !== scope) return;
    const message = messages.find(m => m.id === messageId && m.role === role && !m.is_recalled);
    if (!message || !["visitor", "agent", "assistant"].includes(role)) return;
    if (!actions.recall(message)) return;
    if (role === "visitor" && currentRole !== "admin") {
      toast.error((lang === "zh" ? "只有管理員可撤回訪客訊息" : "Only admins can recall visitor messages"));
      return;
    }
    let confirmed = false;
    try {
      confirmed = await ask("recall", (lang === "zh" ? "收回後會更改對話內容。" : "Recalling changes the conversation.") +
        '\n' + (lang === "zh" ? "對話 " : "Ticket ") + ticketId + '\n' + (lang === "zh" ? "訊息 " : "Message ") + messageId +
        '\n\n' + message.content.slice(0, 160));
    } catch {
      toast.error((lang === "zh" ? "無法確認撤回，未有送出要求。" : "Recall confirmation unavailable. No recall request was sent."));
      return;
    }
    if (!confirmed || recallInFlightRef.current || detailScopeRef.current !== scope) return;
    recallInFlightRef.current = true;
    setRecallPending(true);
    try {
      const confirmedByServer = await callEF("recall-message", { message_id: messageId });
      if (detailScopeRef.current !== scope) return;
      if (confirmedByServer) toast.success((lang === "zh" ? "已撤回訊息" : "Message recalled"));
      // Re-read after success OR an unknown/error response; never retry the mutation automatically.
      await loadMessages();
    } finally {
      recallInFlightRef.current = false;
      setRecallPending(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (conversationError) {
    return <div role="alert">{lang === "zh" ? "無法載入對話。" : "Conversation unavailable."}<button type="button" onClick={() => void loadConv()}>{lang === "zh" ? "重新載入對話" : "Retry conversation"}</button></div>;
  }
  if (conv && conv.id !== id) return <div>{lang === "zh" ? "正在載入對話…" : "Loading conversation…"}</div>;
  if (!conv) {
    return <div className="text-sm text-muted-foreground">{lang === "zh" ? "找不到對話。" : "Conversation not found."}</div>;
  }

  // Assignment is authoritative on the ticket. A name hidden by RBAC, a
  // failed profile read or an inactive profile must not imply no owner.
  const assignedName = conv.assigned_agent_id
    ? agents.find((a) => a.id === conv.assigned_agent_id)?.display_name?.trim() || (lang === "zh" ? "已指派客服（姓名不詳）" : "Assigned agent (name unavailable)")
    : (lang === "zh" ? "未指派" : "Unassigned");
  const isElevated = currentRole === "admin" || currentRole === "supervisor";
  const actions = ticketActions(currentRole, myAgent?.status === "active" ? myAgent.id : undefined, conv?.assigned_agent_id, conv?.status);
  const ownedByOther = Boolean(conv?.assigned_agent_id && conv.assigned_agent_id !== myAgent?.id);
  const cannotManage = !actions.manage;
  const transferableAgents = agents.filter(a=>a.id!==myAgent?.id && a.id!==conv?.assigned_agent_id && a.status==="active");
  const visitorShortId = `Visitor #${(conv.visitor_session?.id || id).slice(0, 8)}`;

  return (
    <div style={{ display: "flex", height: "100%", overflow: "hidden", background: "#f5f4f0" }}>
      {dialog}
      {/* LEFT: Current ticket context and RLS-scoped conversation navigation */}
      <div
        style={{
          width: 260,
          flexShrink: 0,
          background: "#fff",
          borderRight: "0.5px solid #e8e6e0",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "10px 12px", borderBottom: "0.5px solid #e8e6e0", flexShrink: 0 }}>
          <Link
            to="/console/conversations"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11,
              fontWeight: 600,
              color: "#555",
              textDecoration: "none",
            }}
          >
            <ArrowLeft style={{ width: 12, height: 12 }} />
            {lang === "zh" ? "返回收件箱" : "Back to Inbox"}
          </Link>
        </div>
        <div style={{ padding: "12px", overflowY: "auto", flex: 1 }}>
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                textTransform: "uppercase" as const,
                color: "#aaa",
                letterSpacing: "0.08em",
                marginBottom: 8,
              }}
            >
              {lang === "zh" ? "目前對話" : "Current Conversation"}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {(
                [
                  [(lang === "zh" ? "訪客" : "Visitor"), visitorShortId],
                  [(lang === "zh" ? "狀態" : "Status"), conv.status],
                  [(lang === "zh" ? "渠道" : "Channel"), conv.channel_config?.name || "—"],
                  [(lang === "zh" ? "負責客服" : "Assigned"), assignedName],
                ] as [string, string][]
              ).map(([label, value]) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                  <span style={{ color: "#888" }}>{label}</span>
                  <span
                    style={{
                      color: "#1a1a1a",
                      fontWeight: 500,
                      textAlign: "right",
                      maxWidth: "60%",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap" as const,
                    }}
                  >
                    {value}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <ConversationList actorId={user?.id ?? ""} currentId={id} />
        </div>
      </div>

      {/* MIDDLE: Original detail content — zero changes to logic */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: "#fff",
          borderLeft: "0.5px solid #e8e6e0",
        }}
      >
        <div
          className="space-y-4"
          style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", padding: "16px" }}
        >
          <div className="flex items-center gap-2" style={{ flexShrink: 0 }}>
            <h1 className="text-xl font-semibold">{lang === "zh" ? "對話 #" : "Conversation #"}{conv.id.slice(0, 8)}</h1>
            <Badge variant="secondary" className="capitalize">
              {(lang === "zh" ? statusZh[conv.status ?? ""] : undefined) ?? conv.status}
            </Badge>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[65%_35%]" style={{ flex: 1, overflow: "hidden" }}>
            <div
              className="space-y-2 rounded-md border p-4"
              style={{ overflow: "hidden", display: "flex", flexDirection: "column" }}
            >
              <div className="max-h-[60vh] space-y-2 overflow-y-auto" style={{ flex: 1 }}>
                {messagesError && <div role="alert">{lang === "zh" ? "無法載入訊息。" : "Messages unavailable."}<button type="button" onClick={() => void loadMessages()}>{lang === "zh" ? "重新載入訊息" : "Retry messages"}</button></div>}
                {!messagesError && messagesTicketId === id && scopedMessages.length === 0 && <div className="text-sm text-muted-foreground">{lang === "zh" ? "暫無訊息。" : "No messages."}</div>}
                {scopedMessages.map((m) => {
                  const isVisitor = m.role === "visitor";
                  const isAgent = m.role === "agent";
                  const isAssistant = m.role === "assistant";
                  const bubbleClass = isVisitor
                    ? "ml-auto bg-muted text-foreground"
                    : isAgent
                      ? "bg-blue-500/15 text-blue-900 dark:text-blue-100"
                      : isAssistant
                        ? "bg-purple-500/15 text-purple-900 dark:text-purple-100"
                        : "bg-muted";
                  const agentName = (m.metadata as { agent_name?: string } | null)?.agent_name;
                  return (
                    <div
                      key={m.id}
                      className={`group max-w-[80%] rounded-lg px-3 py-2 text-sm ${bubbleClass}`}
                      onClick={() =>
                        !m.is_recalled && setSelectedMessage({ id: m.id, role: m.role, content: m.content })
                      }
                      style={{
                        cursor: m.is_recalled ? "default" : "pointer",
                        outline: selectedMessage?.id === m.id ? "2px solid #8b5cf6" : "none",
                        outlineOffset: 2,
                      }}
                    >
                      {isAgent && agentName && <div className="text-[10px] font-medium opacity-70">{agentName}</div>}
                      {isAssistant && <div className="text-[10px] font-medium opacity-70">AI</div>}
                      {m.is_recalled ? (
                        <div className="italic text-muted-foreground">[訊息已撤回]</div>
                      ) : (
                        isAttachmentMessage(m.content_type) ? (
                          <MessageAttachment
                            messageId={m.id}
                            contentType={m.content_type}
                            metadata={(m.metadata as AttachmentMeta | null) ?? null}
                          />
                        ) : (
                          <div className="whitespace-pre-wrap">{m.content}</div>
                        )

                      )}
                      {!m.is_recalled &&
                        actions.recall(m) && (
                          <button
                            type="button"
                            aria-label={lang === "zh" ? "撤回訊息" : "Recall message"}
                            title={lang === "zh" ? "撤回訊息 — 需要確認" : "Recall message — requires confirmation"}
                            data-recall-message-id={m.id}
                            disabled={recallPending || loading || messagesError || conversationError}
                            onClick={() => handleRecall(m.id, m.role)}
                            className="mt-1 inline text-[10px] text-destructive underline [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover:!opacity-100 focus:!opacity-100"
                          >
                            {lang === "zh" ? "撤回訊息" : "Recall message"}
                          </button>
                        )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 rounded-md border p-4">
              <div className="space-y-1 text-sm">
                <div>
                  <span className="text-muted-foreground">{lang === "zh" ? "狀態：" : "Status:"}</span> {conv.status}
                </div>
                <div>
                  <span className="text-muted-foreground">{lang === "zh" ? "渠道：" : "Channel:"}</span> {conv.channel_config?.name || "—"}
                </div>
                <div>
                  <span className="text-muted-foreground">{lang === "zh" ? "訪客：" : "Visitor:"}</span> {conv.visitor_session?.id?.slice(0, 8) || "—"}
                </div>
                <div>
                  <span className="text-muted-foreground">{lang === "zh" ? "負責客服：" : "Assigned:"}</span> {assignedName}
                </div>
              </div>

              <div className="space-y-2">
                <SavedResponses key={`${user?.id}:${id}`} conversationId={id}
                zh={lang==="zh"} variables={responseValues(conv,myAgent?.display_name)}
            onInsert={text=>{if(liveDraftActionKey.current!==draftActionKey || conv.status==="resolved")return;pendingDraftActionKey.current=draftActionKey;if(reply.trim()&&reply.trim()!==text.trim()){setPendingUseText(text);setUseConfirmOpen(true);}else setReply(text);}} />
              {replyDraft.notice && <div role="alert">{replyDraft.notice}<button type="button" onClick={async () => { await loadMessages(); replyDraft.checked(); }}>{lang === "zh" ? "檢查回覆狀態" : "Check reply status"}</button></div>}
          <Textarea
                  ref={replyRef}
                  disabled={ownedByOther} value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder={lang === "zh" ? "輸入回覆…" : "Type your reply…"}
                  rows={4}
                  maxLength={4000}
                />
                <div className="flex items-center gap-2">
                  <EmojiPickerButton
                    onInsert={(emoji) => {
                      const node = replyRef.current;
                      const { value, caret } = insertAtCaret(node, reply, emoji);
                      setReply(value);
                      requestAnimationFrame(() => {
                        node?.focus();
                        node?.setSelectionRange(caret, caret);
                      });
                    }}
                  />
                  <AttachmentButtons
                  key={JSON.stringify([id, user?.id, currentRole, conv?.company_id, myAgent?.id])}
                  controlled={Boolean(myAgent && conv?.status === "pending" && conv.assigned_agent_id === myAgent.id)}
                  conversationId={ownedByOther ? null : id} onSent={() => loadMessages()} />
                </div>
                <Button onClick={handleSendClick} disabled={ownedByOther || replyDraft.blocked || !reply.trim()} className="w-full">
                  {sending ? (lang === "zh" ? "發送中…" : "Sending…") : (lang === "zh" ? "發送回覆" : "Send reply")}
                </Button>
              </div>


              <div className="flex flex-col gap-2">
                {!isElevated && !conv?.assigned_agent_id && <small>{lang === "zh" ? "請先接管對話，再結案或標記未解決。" : "Take over before resolving or marking unresolved."}</small>}
                {actions.take && <Button variant="outline" onClick={() => changeControl(false)}>{lang === "zh" ? "接管" : "Take Over"}</Button>}
                {actions.release && <Button variant="outline" onClick={() => changeControl(true)}>{lang === "zh" ? "交回 AI" : "Return to AI"}</Button>}
                {conv.status !== "resolved" && (
                  <Button variant="outline" disabled={cannotManage} onClick={handleResolve}>
                    {lang === "zh" ? "結案" : "Resolve"}
                  </Button>
                )}
                {conv.status !== "unresolved" && (
                  <Button variant="outline" disabled={cannotManage} onClick={handleUnresolve}>
                    {lang === "zh" ? "標記為未解決" : "Mark Unresolved"}
                  </Button>
                )}
              </div>

              {/* Contextual Assign OR Transfer - never both */}
              {conv.status !== "resolved" && (
                <>
                  {!conv.assigned_agent_id && isElevated && (
                    <div className="space-y-1">
                      <div className="text-xs text-muted-foreground">{lang === "zh" ? "指派給" : "Assign to"}</div>
                      <Select onValueChange={handleAssign}>
                        <SelectTrigger>
                          <SelectValue placeholder={lang === "zh" ? "選擇客服" : "Select agent"} />
                        </SelectTrigger>
                        <SelectContent>
                          {agents.map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.display_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {conv.assigned_agent_id && (
                    <div className="space-y-1">
                      <div className="text-xs text-muted-foreground">{lang === "zh" ? "轉交給" : "Transfer to"}</div>
                      {!transferableAgents.length && <span role="status">{lang==="zh"?"暫無其他有效客服可供轉交":"No other active agents available"}</span>}
                      <Select disabled={cannotManage || !transferableAgents.length} onValueChange={handleTransfer}>
                        <SelectTrigger>
                          <SelectValue placeholder={lang === "zh" ? "選擇客服" : "Select agent"} />
                        </SelectTrigger>
                        <SelectContent>
                          {transferableAgents.map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.display_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: CRMPanel + AgentToolPanel */}
      <div style={{ width: 360, flexShrink: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ flex: 1, overflow: "hidden", borderBottom: "0.5px solid #e8e6e0" }}>
          <CRMPanel
            conv={{
              id: conv.id,
              status: conv.status,
              channel_config: conv.channel_config,
              visitor_session_id: conv.visitor_session?.id ?? null,
            }}
            visitorLabel={visitorShortId}
            onResolve={handleResolve}
            boundedContext={boundedContext}
            contextRevisionKey={contextRevisionKey}
            draftText={reply}
            currentRole={currentRole}
            toolScopeKey={toolScopeKey}
            onInsertDraft={(text) => {
              if(liveDraftActionKey.current!==draftActionKey || conv.status==="resolved")return;
              pendingDraftActionKey.current=draftActionKey;
              if (reply.trim() && reply.trim() !== text.trim()) {
                setPendingUseText(text);
                setUseConfirmOpen(true);
              } else {
                setReply(text);
                toast.success(RIGHT_COPY.inserted[lang] ?? "Inserted");
              }
            }}
          />
        </div>
        <div style={{ flex: 1, overflowY: "auto" }}>
          <>
            <TicketHandoffSummary conversationId={id} />
            <AgentToolPanel
            conversationId={id}
            convStatus={conv.status}
            toolScopeKey={toolScopeKey}
            contextRevisionKey={contextRevisionKey}
            draftText={reply}
            selectedMessage={currentSelectedMessage}
            onClearSelection={() => setSelectedMessage(null)}
            onUseDraft={(text) => {
              if(liveDraftActionKey.current!==draftActionKey || conv.status==="resolved")return;
              pendingDraftActionKey.current=draftActionKey;
              if (reply.trim() && reply.trim() !== text.trim()) {
                setPendingUseText(text);
                setUseConfirmOpen(true);
              } else {
                setReply(text);
              }
            }}
            autoLoadHandoffContext={conv.status === "pending" || Boolean(conv.assigned_agent_id)}
          />
          </>
        </div>
      </div>

      {/* Dev22-F2: Resolved Warning */}
      <Dialog open={resolvedWarningOpen} onOpenChange={setResolvedWarningOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{lang === "zh" ? "對話已結案" : "Conversation Resolved"}</DialogTitle>
            <DialogDescription>
              {lang === "zh" ? "請先將對話標記為未解決，然後再回覆。" : "This conversation is resolved. Please mark it as unresolved before replying."}
            </DialogDescription>
          </DialogHeader>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
            <Button size="sm" onClick={() => setResolvedWarningOpen(false)}>
              {lang === "zh" ? "確定" : "OK"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dev22-F2: Send Guard — Take Over Confirmation */}
      <Dialog open={sendGuardOpen} onOpenChange={setSendGuardOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{lang === "zh" ? "接管對話？" : "Take Over Conversation?"}</DialogTitle>
            <DialogDescription>
              {lang === "zh" ? "目前由其他人或 AI 處理，是否先接管再發送？" : "This conversation is not currently under your control. Take over before sending this message?"}
            </DialogDescription>
          </DialogHeader>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
            <Button variant="outline" size="sm" onClick={() => setSendGuardOpen(false)} disabled={sending}>
              {lang === "zh" ? "取消" : "Cancel"}
            </Button>
            <Button size="sm" onClick={handleTakeOverAndSend} disabled={sending || ownedByOther}>
              {sending ? (lang === "zh" ? "處理中…" : "Processing…") : (lang === "zh" ? "接管並發送" : "Take Over & Send")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={useConfirmOpen} onOpenChange={setUseConfirmOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{lang === "zh" ? "取代草稿？" : "Replace Draft?"}</DialogTitle>
            <DialogDescription>
              {lang === "zh"
                ? "目前的草稿將被工具結果取代，此操作無法復原。"
                : "Your current draft will be replaced with the tool result."}
            </DialogDescription>
          </DialogHeader>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setUseConfirmOpen(false);
                setPendingUseText("");
              }}
            >
              {lang === "zh" ? "取消" : "Cancel"}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if(pendingDraftActionKey.current!==liveDraftActionKey.current)return;
                setReply(pendingUseText);
                setUseConfirmOpen(false);
                setPendingUseText("");
              }}
            >
              {lang === "zh" ? "取代" : "Replace"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const statusZh: Readonly<Record<string, string>> = {
  open: "進行中",
  human_needed: "需要真人客服",
  ai_handling: "AI 處理中",
  resolved: "已結案",
  unresolved: "未解決",
  pending: "待處理",
};
