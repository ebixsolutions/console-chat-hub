import { useActionConfirmation, ticketActions } from "@/lib/useActionConfirmation";
import {responseValues} from "@/lib/console/saved-response-variables";
import { SavedResponses } from "@/components/console/SavedResponses";
import { useTicketReply } from "@/hooks/useTicketReply";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { LoadingState, PermissionDenied } from "@/components/console/PageStates";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { feedbackService } from "@/lib/api/feedback.service";
import { TicketHandoffSummary } from "@/components/console/TicketHandoffSummary";
import { AgentToolPanel } from "@/components/console/AgentToolPanel";
import { useConsoleLang } from "@/hooks/useEffectiveRole";
import { CRMPanel, RIGHT_COPY, buildBoundedContext, computeContextRevisionKey } from "@/components/console/CRMPanel";
import { MessageAttachment, isAttachmentMessage, type AttachmentMeta } from "@/components/console/MessageAttachment";
import { AttachmentButtons, EmojiPickerButton, insertAtCaret } from "@/components/console/ComposerTools";
import { readInboxConversations, readInboxPreviews, readInboxHistoryMatches, inboxSearchPattern } from "@/lib/api/inbox-read";


export const Route = createFileRoute("/_authenticated/console/conversations/")({
  component: ConversationsInboxGuard,
});

function ConversationsInboxGuard() {
  const { role, loading } = useCurrentRole();
  if (loading) return <LoadingState />;
  if (role !== "admin" && role !== "supervisor" && role !== "agent") {
    return (
      <PermissionDenied message="您沒有權限查看客服對話收件匣。 / You do not have permission to access the conversation inbox." />
    );
  }
  return <SinglePageInbox />;
}

// ─── Types ───────────────────────────────────────────────────────────────────
type Conv = {
  id: string;
  company_id?: string | null;
  status: string;
  priority: string | null;
  updated_at: string | null;
  created_at: string | null;
  assigned_agent_id: string | null;
  assigned_agent_name: string;
  channel_config: { name: string } | null;
  visitor_session: { id: string; visitor_metadata?: unknown | null } | null;
  latest_preview: string;
};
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

async function readDirectory():Promise<{data:Pick<AgentLite,"id"|"display_name"|"status">[]|null;error:unknown}>{
  try{return await (supabase as any).rpc("r5_agent_directory")}
  catch(error){return {data:null,error}}
}
type AgentLite = { id: string; display_name: string; role: string; status: string };
type ActivityEvent = {
  ts: string;
  kind: "status" | "assignment" | "handoff";
  label: string;
  detail: string;
  actor: string;
};

// ─── Constants ───────────────────────────────────────────────────────────────
const filtersFor = (lang: "zh" | "en"): { key: string | null; label: string }[] => [
  { key: null, label: (lang === "zh" ? "全部" : "All") },
  { key: "waiting_human", label: (lang === "zh" ? "等候真人客服" : "Waiting for Human") },
  { key: "human_control", label: (lang === "zh" ? "真人處理中" : "Human Control") },
  { key: "ai_handling", label: (lang === "zh" ? "AI 處理中" : "AI Handling") },
  { key: "escalation_risk", label: (lang === "zh" ? "升級風險" : "Escalation Risk") },
  { key: "unresolved", label: (lang === "zh" ? "未解決" : "Unresolved") },
  { key: "resolved", label: (lang === "zh" ? "已結案" : "Resolved") },
];
const HANDOFF_KEYWORDS = [
  "human",
  "handoff",
  "agent",
  "operator",
  "staff",
  "support",
  "speak with",
  "talk to",
  "人工",
  "轉人工",
  "真人",
  "客服",
  "職員",
  "專員",
];
const ELEVATED = new Set(["manager", "admin", "super_admin", "supervisor"]);
const ADMIN_ONLY = new Set(["admin", "super_admin"]);

// ─── Helpers ─────────────────────────────────────────────────────────────────
function isHumanNeeded(c: Conv) {
  if (c.status === "pending") return !c.assigned_agent_id;
  return ["unresolved", "human_needed", "escalation_risk"].includes(c.status);
}
function relTime(iso: string, lang: "zh" | "en") {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return (lang === "zh" ? "剛剛" : "just now");
  if (m < 60) return lang === "zh" ? `${m} 分鐘前` : `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return lang === "zh" ? `${h} 小時前` : `${h}h ago`;
  return lang === "zh" ? `${Math.floor(h / 24)} 天前` : `${Math.floor(h / 24)}d ago`;
}
function getVisitorLabel(c: Conv) {
  const rawMeta = c.visitor_session?.visitor_metadata;
  const meta =
    rawMeta && typeof rawMeta === "object" && !Array.isArray(rawMeta) ? (rawMeta as Record<string, unknown>) : {};
  const name = typeof meta.name === "string" ? meta.name.trim() : "";
  const email = typeof meta.email === "string" ? meta.email.trim() : "";
  const shortId = (c.visitor_session?.id || c.id).slice(0, 8);
  const channel = c.channel_config?.name || "Visitor";
  if (name) return name;
  if (email) return email;
  return `${channel} Visitor #${shortId}`;
}
function getInitials(label: string) {
  return label
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

// ─── StatusBadge ─────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const lang = useConsoleLang();
  const map: Record<string, { bg: string; color: string; label: string }> = {
    open: { bg: "#dbeafe", color: "#1d4ed8", label: (lang === "zh" ? "進行中" : "Open") },
    human_needed: { bg: "#fee2e2", color: "#991b1b", label: (lang === "zh" ? "🔴 需要真人客服" : "🔴 Human Needed") },
    ai_handling: { bg: "#d1fae5", color: "#065f46", label: (lang === "zh" ? "🤖 AI 處理中" : "🤖 AI Handling") },
    escalation_risk: { bg: "#fef3c7", color: "#92400e", label: (lang === "zh" ? "⚠ 升級風險" : "⚠ Escalation Risk") },
    human_control: { bg: "#ede9fe", color: "#5b21b6", label: (lang === "zh" ? "🟣 真人處理中" : "🟣 Human Control") },
    pending: { bg: "#fef3c7", color: "#92400e", label: (lang === "zh" ? "待處理" : "Pending") },
    unresolved: { bg: "#fee2e2", color: "#991b1b", label: (lang === "zh" ? "未解決" : "Unresolved") },
    resolved: { bg: "#f0fdf4", color: "#166534", label: (lang === "zh" ? "✓ 已結案" : "✓ Resolved") },
  };
  const s = map[status] || { bg: "#f1f5f9", color: "#475569", label: status };
  return (
    <span
      style={{
        background: s.bg,
        color: s.color,
        fontSize: 10,
        fontWeight: 600,
        padding: "2px 8px",
        borderRadius: 20,
        whiteSpace: "nowrap" as const,
        flexShrink: 0,
      }}
    >
      {s.label}
    </span>
  );
}

// ─── HandoffBanner ───────────────────────────────────────────────────────────
function HandoffBanner({
  conv,
  messages,
  onResolve,
  onTakeOver,
  canTake,
  canManage=true,
  onReturnToAi,
}: {
  conv: Conv;
  messages: Msg[];
  onResolve?: () => void;
  onTakeOver: () => void;
  canTake: boolean;
  canManage?: boolean;
  onReturnToAi: () => void;
}) {
  const lang = useConsoleLang();
  const isHumanControl = conv.status === "pending" && Boolean(conv.assigned_agent_id);
  const isHandoff = isHumanControl || conv.status === "escalation_risk" || isHumanNeeded(conv);
  if (!isHandoff) return null;
  const borderColor = isHumanControl ? "#a78bfa" : "#ef4444";
  const headerBg = isHumanControl ? "#ede9fe" : "#fee2e2";
  const headerColor = isHumanControl ? "#6d28d9" : "#991b1b";
  const visitorMsgs = messages.filter((m) => m.role === "visitor");
  const aiMsgs = messages.filter((m) => m.role === "assistant");
  const aiCount = aiMsgs.length;
  const visitorCount = visitorMsgs.length;
  // A quotation is source-bound evidence, not an inferred intent/entitlement.
  // The persisted, tenant-checked TicketHandoffSummary remains the authority.
  const latestVisitor = visitorMsgs.filter((m) => !m.is_recalled).at(-1);
  return (
    <div
      style={{
        margin: "8px 10px 0",
        background: "#fff",
        borderRadius: 10,
        overflow: "hidden",
        flexShrink: 0,
        border: `1px solid ${borderColor}`,
      }}
    >
      <div style={{ padding: "9px 12px", display: "flex", alignItems: "center", gap: 8, background: headerBg }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: headerColor }}>
          {isHumanControl
            ? (lang === "zh" ? "🟣 真人處理中，知識庫只供內部參考" : "🟣 Human Control Active — Knowledge Helper available for internal reference only")
            : (lang === "zh" ? "🔴 交接狀態：需要真人覆核" : "🔴 Handoff Status — Human Review Required")}
        </span>
      </div>
      <div style={{ padding: "10px 12px", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, fontSize: 12 }}>
        <div>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: "#888",
              textTransform: "uppercase" as const,
              marginBottom: 5,
            }}
          >
            {lang === "zh" ? "客戶" : "Customer"}
          </div>
          <div style={{ lineHeight: 1.5, fontSize: 11 }}>{getVisitorLabel(conv)}</div>
          <div style={{ fontSize: 10, color: "#888", marginTop: 2 }}>
            {conv.channel_config?.name || (lang === "zh" ? "網站" : "Web")} · {visitorCount} {lang === "zh" ? "則訊息 · AI 已回覆" : "msg · AI replied"} {aiCount}×
          </div>
        </div>
        <div>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: "#888",
              textTransform: "uppercase" as const,
              marginBottom: 5,
            }}
          >
            {lang === "zh" ? "客戶最新訊息（原文）" : "Latest customer message (quotation)"}
          </div>
          <div style={{ lineHeight: 1.6, fontSize: 11, color: "#1a1a1a", whiteSpace: "pre-wrap" }}>
            {latestVisitor ? <q data-source-message-id={latestVisitor.id}>{latestVisitor.content}</q> : (lang === "zh" ? "暫未載入客戶訊息。" : "No customer message is currently loaded.")}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: "#888", marginBottom: 4 }}>
            {lang === "zh" ? "已儲存的交接摘要" : "Persisted handoff summary"}
          </div>
          <div style={{ fontSize: 11 }}>
            {lang === "zh" ? "請核對本票的交接摘要及最新更正。不能單靠關鍵字判斷退款要求、情緒、權益或所需行動。" : "Review this ticket’s saved handoff summary and latest corrections. Message keywords alone do not establish a refund request, sentiment, entitlement or required action."}
          </div>
        </div>
      </div>
      <div
        style={{
          padding: "8px 12px",
          borderTop: "0.5px solid #e8e6e0",
          display: "flex",
          gap: 6,
          background: isHumanControl ? "#ede9fe" : "#fff",
          alignItems: "center",
          flexWrap: "wrap" as const,
        }}
      >
        {isHumanControl ? (
          <>
            <span style={{ fontSize: 11, color: "#6d28d9", marginRight: "auto" }}>
              {lang === "zh" ? "🟣 AI 不會直接回覆。知識助手只供內部參考。" : <>🟣 AI will not reply directly. Knowledge Helper remains available for internal reference only.</>}
            </span>
            {canManage && <BannerBtn label={lang === "zh" ? "↩ 交回 AI" : "↩ Return to AI"} onClick={onReturnToAi} />}
            <BannerBtn label={lang === "zh" ? "維持真人處理" : "Keep Human Control"} onClick={() => toast.info((lang === "zh" ? "已維持真人處理" : "Human control maintained"))} />
            {canManage && <BannerBtn label={lang === "zh" ? "✓ 結案" : "✓ Resolve Ticket"} bg="#2d7d4f" color="#fff" onClick={onResolve} />}
          </>
        ) : canTake && (
          <>
            <BannerBtn label={lang === "zh" ? "🤝 接管" : "🤝 Take Over"} bg="#ef4444" color="#fff" onClick={onTakeOver} />
            <BannerBtn label={lang === "zh" ? "指派給我" : "Assign to Me"} onClick={onTakeOver} />
          </>
        )}
      </div>
    </div>
  );
}
function BannerBtn({
  label,
  bg = "#fff",
  color = "#1a1a1a",
  onClick,
}: {
  label: string;
  bg?: string;
  color?: string;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        fontSize: 11,
        fontWeight: 600,
        padding: "5px 11px",
        borderRadius: 8,
        border: bg === "#fff" ? "0.5px solid #e8e6e0" : "none",
        background: bg,
        color,
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
function SinglePageInbox() {
  const recallInFlightRef = useRef(false);
  const [recallPending, setRecallPending] = useState(false);
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conv[] | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [searchRefresh,setSearchRefresh]=useState(0);
  const [historySearch, setHistorySearch] = useState<{ query: string; state: "loading" | "ready" | "error"; ids: string[]; error?: string }>({query:"",state:"ready",ids:[]});
  useEffect(()=>{
    const query=search.trim();let cancelled=false;
    if(!query||!conversations){setHistorySearch({query,state:"ready",ids:[]});return;}
    setHistorySearch({query,state:"loading",ids:[]});
    const timer=window.setTimeout(()=>{void (async()=>{
      const result=await readInboxHistoryMatches(conversations.map(c=>c.id),(ids,from,to)=>supabase.from("messages")
        .select("id,conversation_id",{count:"exact"}).in("conversation_id",ids)
        .or("is_recalled.is.null,is_recalled.eq.false").neq("content","__THINKING__")
        .ilike("content",inboxSearchPattern(query)).order("id",{ascending:true}).range(from,to));
      if(cancelled)return;
      setHistorySearch(result.error?{query,state:"error",ids:[],error:result.error.message}:{query,state:"ready",ids:result.data});
    })();},250);
    return()=>{cancelled=true;window.clearTimeout(timer);};
  },[search,conversations,searchRefresh]);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [messagesConversationId, setMessagesConversationId] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const messageLoadRef = useRef(0);

  const [agents, setAgents] = useState<AgentLite[]>([]);
  const [myAgent, setMyAgent] = useState<AgentLite | null>(null);
  const replyDraft = useTicketReply(user?.id, selectedId, myAgent?.id, messagesConversationId === selectedId ? messages : []);
  const { reply, setReply, sending } = replyDraft;
  const [activityOpen, setActivityOpen] = useState(false);
  const [sendGuardOpen, setSendGuardOpen] = useState(false);
  const [resolvedWarningOpen, setResolvedWarningOpen] = useState(false);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState(false);
  const [activityRows, setActivityRows] = useState<ActivityEvent[]>([]);
  const activityLoadRef = useRef(0);
  useEffect(() => {
    activityLoadRef.current++;
    setActivityOpen(false);
    setActivityLoading(false);
    setActivityError(false);
    setActivityRows([]);
    return () => { activityLoadRef.current++; };
  }, [selectedId]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const conversationLoadRef = useRef(0);
  const conversationsRef = useRef<Conv[]>([]);
  conversationsRef.current = conversations ?? [];

  const lang = useConsoleLang();
  const { role: currentRole } = useCurrentRole();
  const inboxScopeKey = JSON.stringify([user?.id, currentRole]);
  const liveInboxScopeKey = useRef(inboxScopeKey);
  liveInboxScopeKey.current = inboxScopeKey;
  const [selectedMessage, setSelectedMessage] = useState<{ id: string; role: string; content: string } | null>(null);
  const [useConfirmOpen, setUseConfirmOpen] = useState(false);
  const [pendingUseText, setPendingUseText] = useState("");

  async function loadConversations() {
    const loadId = ++conversationLoadRef.current;
    const stale = () => loadId !== conversationLoadRef.current || liveInboxScopeKey.current !== inboxScopeKey;
    // Keep the existing authenticated client and RLS as the sole ticket authority.
    // Optional relational metadata and previews must not hide an authorized Inbox.
    let { data: convs, error: cErr } = await readInboxConversations((from, to) => supabase
      .from("conversations")
      .select(
        "id,company_id,status,priority,updated_at,created_at,assigned_agent_id,channel_config:channel_config_id(name),visitor_session:visitor_session_id(id,visitor_metadata)",
        { count: "exact" },
      )
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to));
    if (stale()) return;
    let relationUnavailable = false;
    if (cErr) {
      // A failed optional relationship projection is not an empty ticket result.
      // Retry ONLY the same RLS-scoped conversations table and scalar columns.
      const flat = await readInboxConversations((from, to) => supabase
        .from("conversations")
        .select("id,company_id,status,priority,updated_at,created_at,assigned_agent_id", { count: "exact" })
        .order("updated_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to));
      if (stale()) return;
      if (flat.error) { setError(flat.error.message); return; }
      relationUnavailable = true;
      convs = (flat.data ?? []).map(c => ({ ...c, channel_config: null, visitor_session: null }));
    }
    const list = convs ?? [];
    const assignedLabel = (c: Pick<Conv, "status" | "assigned_agent_id">, agentMap: Record<string, string>): string =>
      c.assigned_agent_id
        ? agentMap[c.assigned_agent_id]?.trim() || "Assigned agent (name unavailable)"
        : c.status === "pending" ||
            c.status === "unresolved" ||
            c.status === "human_needed" ||
            c.status === "escalation_risk"
          ? "Needs assignment"
          : c.status === "open" || c.status === "ai_handling"
            ? "AI Chatbot"
            : c.status === "resolved"
              ? "—"
              : "Unassigned";

    const base = list.map(c => ({
      ...c,
      assigned_agent_name: assignedLabel(c, {}),
      latest_preview: (lang === "zh" ? "（正在載入預覽…）" : "(preview loading…)"),
    })) as Conv[];
    // The full counted ticket list can now render independently of later reads.
    setConversations(base);
    let warning: string | null = relationUnavailable
      ? (lang === "zh" ? "未能顯示全部詳情，現只顯示獲授權的對話。" : "Ticket details unavailable; showing your authorized tickets without optional names.")
      : null;
    setError(warning);

    const agentIds = [...new Set(list.filter(c => c.assigned_agent_id).map(c => c.assigned_agent_id as string))];
    const agentMap: Record<string, string> = {};
    if (agentIds.length > 0) {
      const { data: ags, error: agentError } = await readDirectory();
      if (stale()) return;
      if (agentError) {
        warning = "Assigned-agent names unavailable; tickets remain accessible.";
      } else {
        ags?.forEach(a => { agentMap[a.id] = a.display_name; });
      }
    }
    const previewResult = await readInboxPreviews(list.map(c => c.id), (ids, from, to) => supabase
      .from("messages")
      .select("conversation_id,content,created_at,is_recalled")
      .in("conversation_id", ids)
      .neq("content", "__THINKING__")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to));
    if (stale()) return;
    if (previewResult.error) {
      // Report incomplete previews; never turn the full ticket list into zero.
      setConversations(base.map(c => ({
        ...c,
        assigned_agent_name: assignedLabel(c, agentMap),
        latest_preview: (lang === "zh" ? "（預覽暫不可用）" : "(preview unavailable)"),
      })));
      setError((lang === "zh" ? "對話預覽暫不可用：" : "Ticket previews unavailable: ") + previewResult.error.message + "; ticket list remains accessible.");
      return;
    }
    const previews = previewResult.data;
    setConversations(list.map(c => ({
      ...c,
      assigned_agent_name: assignedLabel(c, agentMap),
      latest_preview: previews[c.id] || (lang === "zh" ? "（暫無訊息）" : "(no messages yet)"),
    })) as Conv[]);
    setError(warning);
  }

  const loadMessages = useCallback(async (convId: string, showLoading = false, scrollToBottom = false) => {
    if (selectedIdRef.current !== convId) return;
    const read = ++messageLoadRef.current;
    const scope = liveInboxScopeKey.current;
    const stale = () => read !== messageLoadRef.current || selectedIdRef.current !== convId || liveInboxScopeKey.current !== scope;
    if (showLoading) {
      setLoadingMessages(true);
      setMessagesConversationId(null);
    }
    try {
      const { data, error } = await supabase
        .from("messages")
        .select("id,role,sender_id,content,content_type,status,is_recalled,metadata,created_at")
        .eq("conversation_id", convId)
        .neq("content", "__THINKING__")
        .order("created_at", { ascending: true });
      if (stale()) return;
      if (error) { setMessagesError((lang === "zh" ? "無法顯示訊息，請重新載入對話紀錄。" : "Messages unavailable. Retry this ticket’s history.")); return; }
      setMessages((data as Msg[]) ?? []);
      setMessagesConversationId(convId);
      setMessagesError(null);
      if (showLoading || scrollToBottom) {
        setTimeout(() => {
          if (!stale()) messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 50);
      }
    } catch {
      if (!stale()) setMessagesError((lang === "zh" ? "無法顯示訊息，請重新載入對話紀錄。" : "Messages unavailable. Retry this ticket’s history."));
    } finally {
      if (!stale()) setLoadingMessages(false);
    }
  }, []);

  const loadAgents = useCallback(async () => {
    const { data } = await readDirectory();
    setAgents((data as AgentLite[]) ?? []);
  }, []);

  // ── J1: Realtime infrastructure ──
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  // Subscriptions deliver events, never recurring database reads.
  // Every subscription acknowledgement closes its snapshot-to-stream gap.
  // Sibling acknowledgements in the same turn share one scoped catch-up.
  const snapshotCatchupRef = useRef<{ scope: string; ticket: string | null; list: boolean } | null>(null);
  const convDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function scheduleSnapshotCatchup(includeList: boolean) {
    const scope = liveInboxScopeKey.current;
    const pending = snapshotCatchupRef.current;
    if (pending?.scope === scope) {
      pending.list ||= includeList;
      pending.ticket = selectedIdRef.current;
      return;
    }
    const snapshot = { scope, ticket: selectedIdRef.current, list: includeList };
    snapshotCatchupRef.current = snapshot;
    void Promise.resolve().then(() => {
      if (snapshotCatchupRef.current !== snapshot || liveInboxScopeKey.current !== scope) return;
      snapshotCatchupRef.current = null;
      if (snapshot.list) void loadConversations();
      if (snapshot.ticket && snapshot.ticket === selectedIdRef.current) void loadMessages(snapshot.ticket, false);
    });
  }

  function debouncedLoadConversations() {
    if (convDebounceRef.current) clearTimeout(convDebounceRef.current);
    convDebounceRef.current = setTimeout(() => {
      loadConversations();
    }, 1000);
  }

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase
        .from("agent_profile")
        .select("id,display_name,role,status")
        .eq("user_id", user.id)
        .maybeSingle();
      setMyAgent((data as AgentLite | null) ?? null);
    })();
  }, [user]);
  useEffect(() => {
    let active = true;
    const current = () => active && liveInboxScopeKey.current === inboxScopeKey;
    const handleSubscribeStatus = (status: string) => {
      if (current() && status === "SUBSCRIBED") scheduleSnapshotCatchup(true);
    };
    setConversations(null);
    setMessagesConversationId(null);
    loadConversations();
    loadAgents();
    const convChannel = supabase
      .channel("console-conversations")
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, (payload) => {
        if (!current()) return;
        const change = payload.new as Partial<Conv> | undefined;
        if(payload.eventType!=="UPDATE" || !change?.id ||
            !conversationsRef.current.some(c=>c.id===change.id)){
          // New/revoked tickets need one fresh authenticated/RLS-scoped read.
          debouncedLoadConversations();return;
        }
        // Existing ticket: Realtime event updates its visible row without
        // rescanning every message in all 542+ ticket histories.
        setConversations(current=>current?.map(c=>c.id!==change.id?c:{
          ...c,
          company_id:change.company_id===undefined?c.company_id:change.company_id,
          status:typeof change.status==="string"?change.status:c.status,
          priority:change.priority===undefined?c.priority:change.priority,
          updated_at:change.updated_at??c.updated_at,
          assigned_agent_id:change.assigned_agent_id===undefined?c.assigned_agent_id:change.assigned_agent_id,
          assigned_agent_name:change.assigned_agent_id===undefined||change.assigned_agent_id===c.assigned_agent_id
            ? c.assigned_agent_name : change.assigned_agent_id?"Assigned agent (name unavailable)":"AI Chatbot",
        }).sort((a,b)=>String(b.updated_at??"").localeCompare(String(a.updated_at??"")))??null);
      })
      .subscribe(handleSubscribeStatus);
    const allMsgChannel = supabase
      .channel("console-all-messages")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        if (!current()) return;
        const row=payload.new as {conversation_id?:string;content?:string;created_at?:string;is_recalled?:boolean}|undefined;
        if(!row?.conversation_id||typeof row.content!=="string"||row.content==="__THINKING__")return;
        // Only update a ticket already returned under this actor's RLS.
        if(!conversationsRef.current.some(c=>c.id===row.conversation_id))return;
        setConversations(current=>current?.map(c=>c.id!==row.conversation_id?c:{
          ...c,latest_preview:row.is_recalled===true?"[訊息已撤回]":row.content!.slice(0,80),
          updated_at:row.created_at&&(!c.updated_at||row.created_at>c.updated_at)?row.created_at:c.updated_at,
        }).sort((a,b)=>String(b.updated_at??"").localeCompare(String(a.updated_at??"")))??null);
      })
      .subscribe(handleSubscribeStatus);
    return () => {
      active = false;
      conversationLoadRef.current++;
      messageLoadRef.current++;
      snapshotCatchupRef.current = null;
      supabase.removeChannel(convChannel);
      supabase.removeChannel(allMsgChannel);
      if (convDebounceRef.current) clearTimeout(convDebounceRef.current);
    };
  }, [loadAgents, inboxScopeKey]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    setSelectedMessage(null);
    setMessagesError(null);
    if (!selectedId) {
      setMessages([]);
      setMessagesConversationId(null);
      setReply("");
      return;
    }
    loadMessages(selectedId, true);
    let active = true;
    const current = () => active && selectedIdRef.current === selectedId && liveInboxScopeKey.current === inboxScopeKey;
    const msgChannel = supabase
      .channel(`console-messages-${selectedId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${selectedId}` },
        (payload) => {
          if (!current()) return;
          if (payload.eventType === "INSERT" && (payload.new as { content?: string })?.content === "__THINKING__")
            return;
          loadMessages(selectedId, false, payload.eventType === "INSERT");
        },
      )
      .subscribe(status => {
        if (current() && status === "SUBSCRIBED") scheduleSnapshotCatchup(false);
      });
    return () => {
      active = false;
      messageLoadRef.current++;
      supabase.removeChannel(msgChannel);
    };
  }, [selectedId, loadMessages, inboxScopeKey]);

  useEffect(() => {
    function handleVisibility() {
      if (!document.hidden) {
        scheduleSnapshotCatchup(true);
      }
    }
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [loadMessages, inboxScopeKey]);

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
    const ticketId = selectedId;
    if (!ticketId) return;
    if (await replyDraft.send()) {
      toast.success((lang === "zh" ? "已儲存回覆" : "Reply saved"));
      void loadMessages(ticketId, false, true);
    }
  }
  function handleSendClick() {
    if(ownedByOther) return;
    if (!selectedId || !reply.trim()) return;
    const conv = conversations?.find((c) => c.id === selectedId);
    if (!conv) return;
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
    const ticketId = selectedId;
    if (!ticketId) return;
    const ok = await replyDraft.send(ticket => callEF("take-over-conversation", { conversation_id: ticket }));
    setSendGuardOpen(false);
    if (ok) toast.success((lang === "zh" ? "已接管並儲存回覆" : "Take over confirmed and reply saved"));
    void loadConversations();
    void loadMessages(ticketId, false, true);
  }
  async function handleResolve() {
    if(cannotManage) return;
    const conversationId = selectedId;
    if (!conversationId) return;
    if (await callEF("resolve-conversation", { conversation_id: conversationId })) {
      toast.success((lang === "zh" ? "已結案" : "Marked resolved"));
      try {
        const schedResult = await feedbackService.scheduleFeedbackRequest(conversationId);
        if (schedResult && !schedResult.ok) {
          toast.warning((lang === "zh" ? "對話已結案，但未能安排評分邀請。" : "Conversation resolved, but feedback scheduling failed."));
        }
      } catch {
        toast.warning((lang === "zh" ? "對話已結案，但未能安排評分邀請。" : "Conversation resolved, but feedback scheduling failed."));
      }
      loadConversations();
    }
  }
  async function handleUnresolve() {
    if (cannotManage) return;
    if (!selectedId) return;
    if (await callEF("mark-unresolved", { conversation_id: selectedId })) {
      toast.success((lang === "zh" ? "已標記為未解決" : "Marked unresolved"));
      loadConversations();
    }
  }
  async function handleAssign(targetId: string) {
    if (!selectedId) return;
    if (await callEF("assign-conversation", { conversation_id: selectedId, target_agent_id: targetId })) {
      toast.success((lang === "zh" ? "已指派" : "Assigned"));
      loadConversations();
    }
  }
  async function handleTransfer(targetId: string) {
    if (!selectedId) return;
    if (await callEF("transfer-conversation", { conversation_id: selectedId, to_agent_id: targetId })) {
      toast.success((lang === "zh" ? "已轉交" : "Transferred"));
      loadConversations();
      loadMessages(selectedId, false, true);
    }
  }
  async function handleRecall(messageId: string, role: string) {
    const ticketId = selectedId;
    const scope = inboxScopeKey;
    if (!myAgent || !ticketId || recallInFlightRef.current || loadingMessages || messagesError ||
        messagesConversationId !== ticketId || selectedIdRef.current !== ticketId ||
        liveInboxScopeKey.current !== scope) return;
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
    if (!confirmed || recallInFlightRef.current || selectedIdRef.current !== ticketId ||
        liveInboxScopeKey.current !== scope) return;
    recallInFlightRef.current = true;
    setRecallPending(true);
    try {
      const confirmedByServer = await callEF("recall-message", { message_id: messageId });
      if (selectedIdRef.current !== ticketId || liveInboxScopeKey.current !== scope) return;
      if (confirmedByServer) toast.success((lang === "zh" ? "已撤回訊息" : "Message recalled"));
      // Re-read after success OR an unknown/error response; never retry the mutation automatically.
      await loadMessages(ticketId, false, true);
    } finally {
      recallInFlightRef.current = false;
      setRecallPending(false);
    }
  }
  const takeBusy = useRef(false);
  async function handleTakeOver() {
    if (!selectedId || !selectedConv || !actions.take || takeBusy.current || selectedIdRef.current !== selectedId || liveInboxScopeKey.current !== inboxScopeKey) return;
    takeBusy.current = true;
    try {
      if (actions.rescue && !await ask("takeover", lang === "zh" ? "目前負責人：" + assignedName + " (" + selectedConv.assigned_agent_id + ")。確認由你接管？" : "Current agent: " + assignedName + " (" + selectedConv.assigned_agent_id + "). Take over?")) return;
      if (selectedIdRef.current !== selectedId || liveInboxScopeKey.current !== inboxScopeKey) return;
      await takeCurrentTicket();
    } finally { takeBusy.current = false; }
  }
  async function takeCurrentTicket() {
    if (!selectedId) return;
    if (await callEF("take-over-conversation", { conversation_id: selectedId })) {
      toast.success((lang === "zh" ? "已接管對話" : "Conversation taken over"));
      loadConversations();
      loadMessages(selectedId, false, true);
    } else {
      void loadConversations();
      const ticket=selectedId;
      const {data:latest}=await supabase.from("conversations").select("assigned_agent_id").eq("id",ticket).maybeSingle();
      if(selectedIdRef.current===ticket && latest?.assigned_agent_id && latest.assigned_agent_id!==myAgent?.id){
        const name=agents.find(a=>a.id===latest.assigned_agent_id)?.display_name || (lang==="zh"?"其他客服":"another agent");
        toast.warning(lang==="zh"?"已由 "+name+" 接管":"Already taken over by "+name);
      }
    }
  }
  async function handleReturnToAi() {
    if(cannotManage) return;
    if (!selectedId || !selectedConv) return;
    if (selectedConv.status !== "pending" || !selectedConv.assigned_agent_id) {
      toast.error((lang === "zh" ? "只可在真人處理期間交回 AI。" : "Return to AI is available only while a human agent owns the conversation."));
      return;
    }
    if (returnBusy.current || selectedIdRef.current !== selectedId || liveInboxScopeKey.current !== inboxScopeKey) return;
    returnBusy.current = true;
    try {
      if (!await ask("return", lang === "zh" ? "請確認以下兩項，否則請繼續由真人跟進。" : "Confirm both items or keep a human agent in control.")) return;
      if (selectedIdRef.current !== selectedId || liveInboxScopeKey.current !== inboxScopeKey) return;
      if (
        await callEF("return-to-ai", {
          conversation_id: selectedId,
          closure_checklist: { issue_resolved: true, low_risk_followup: true },
        })
      ) {
        toast.success((lang === "zh" ? "完成確認，已交回 AI" : "Returned to AI after closure checklist confirmation"));
        loadConversations();
        loadMessages(selectedId, false, true);
      }
    } finally {
      returnBusy.current = false;
    }
  }

  // Dev21b Phase 1: Conversation Activity Timeline
  async function loadActivity(convId: string) {
    if (selectedIdRef.current !== convId) return;
    const request = ++activityLoadRef.current;
    const stale = () => request !== activityLoadRef.current || selectedIdRef.current !== convId;
    setActivityLoading(true);
    setActivityError(false);
    setActivityRows([]);
    try {
      const [statusRes, assignRes, handoffRes] = await Promise.all([
        supabase
          .from("conversation_status_log")
          .select("created_at,old_status,new_status,reason,changed_by")
          .eq("conversation_id", convId),
        supabase
          .from("conversation_assignment")
          .select("assigned_at,unassigned_at,is_active,agent_id,assigned_by")
          .eq("conversation_id", convId),
        supabase
          .from("handoff_event")
          .select("created_at,handoff_type,handoff_reason,from_agent_id,to_agent_id")
          .eq("conversation_id", convId),
      ]);
      if (stale()) return;
      if (statusRes.error || assignRes.error || handoffRes.error) {
        if (statusRes.error) console.error("[activity] conversation_status_log:", statusRes.error.message);
        if (assignRes.error) console.error("[activity] conversation_assignment:", assignRes.error.message);
        if (handoffRes.error) console.error("[activity] handoff_event:", handoffRes.error.message);
        toast.error((lang === "zh" ? "未能載入對話活動" : "Failed to load conversation activity"));
        setActivityError(true);
        setActivityRows([]);
        return;
      }
      const nameOf = (id: string | null) =>
        id ? agents.find((a) => a.id === id)?.display_name || id.slice(0, 8) : "—";
      const events: ActivityEvent[] = [];
      (statusRes.data ?? []).forEach((r) => {
        events.push({
          ts: r.created_at || "",
          kind: "status",
          label: `${lang === "zh" ? "狀態" : "Status"}: ${r.old_status ?? "?"} → ${r.new_status}`,
          detail: r.reason || "",
          actor: nameOf(r.changed_by),
        });
      });
      (assignRes.data ?? []).forEach((r) => {
        events.push({
          ts: r.assigned_at || "",
          kind: "assignment",
          label: `${lang === "zh" ? "已指派" : "Assignment created"} → ${nameOf(r.agent_id)}`,
          detail: r.assigned_by ? `by ${nameOf(r.assigned_by)}` : "",
          actor: nameOf(r.assigned_by),
        });
        if (r.unassigned_at) {
          events.push({
            ts: r.unassigned_at,
            kind: "assignment",
            label: `${lang === "zh" ? "指派結束" : "Assignment ended"} (${nameOf(r.agent_id)})`,
            detail: r.is_active ? (lang === "zh" ? "仍然有效" : "still active") : "",
            actor: nameOf(r.assigned_by),
          });
        }
      });
      (handoffRes.data ?? []).forEach((r) => {
        events.push({
          ts: r.created_at || "",
          kind: "handoff",
          label: `${lang === "zh" ? "轉交" : "Handoff"} (${r.handoff_type}): ${nameOf(r.from_agent_id)} → ${nameOf(r.to_agent_id)}`,
          detail: r.handoff_reason || "",
          actor: nameOf(r.from_agent_id),
        });
      });
      events.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
      setActivityRows(events);
    } catch (err) {
      if (stale()) return;
      console.error("[activity] unexpected error:", err);
      toast.error((lang === "zh" ? "未能載入對話活動" : "Failed to load conversation activity"));
      setActivityError(true);
      setActivityRows([]);
    } finally {
      if (!stale()) setActivityLoading(false);
    }
  }
  function openActivity() {
    if (!selectedId) return;
    setActivityOpen(true);
    loadActivity(selectedId);
  }

  const stats = useMemo(() => {
    if (!conversations) return { pending_human: 0, high_priority: 0, human_control: 0, ai_handling: 0 };
    return {
      pending_human: conversations.filter((c) => isHumanNeeded(c) && !c.assigned_agent_id).length,
      high_priority: conversations.filter((c) => c.priority === "high").length,
      human_control: conversations.filter((c) => ["pending", "unresolved"].includes(c.status) && Boolean(c.assigned_agent_id)).length,
      ai_handling: conversations.filter((c) => c.status === "ai_handling" || (!isHumanNeeded(c) && c.status === "open"))
        .length,
    };
  }, [conversations]);

  const filtered = useMemo(() => {
    if (!conversations) return null;
    let list = conversations;
    if (search.trim()) {
      if(historySearch.query!==search.trim()||historySearch.state!=="ready")return [];
      const q = search.trim().toLowerCase();
      const historyIds=new Set(historySearch.ids);
      list = list.filter(
        (c) =>
          historyIds.has(c.id) || c.id.toLowerCase().includes(q) ||
          getVisitorLabel(c).toLowerCase().includes(q) ||
          (c.visitor_session?.id || c.id).toLowerCase().includes(q) ||
          c.latest_preview.toLowerCase().includes(q),
      );
    }
    if (filter === null) return list;
    if (filter === "human_needed") return list.filter((c) => isHumanNeeded(c));
    if (filter === "waiting_human")
      return list.filter((c) => isHumanNeeded(c) && !c.assigned_agent_id);
    if (filter === "human_control")
      return list.filter((c) => ["pending", "unresolved"].includes(c.status) && Boolean(c.assigned_agent_id));
    if (filter === "ai_handling")
      return list.filter((c) => c.status === "ai_handling" || (!isHumanNeeded(c) && c.status === "open"));
    return list.filter((c) => c.status === filter);
  }, [conversations, filter, search, historySearch]);

  const selectedConv = useMemo(
    () => conversations?.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId],
  );
  const visitorLabel = selectedConv ? getVisitorLabel(selectedConv) : "";
  const assignedName = selectedConv?.assigned_agent_id
    ? agents.find((a) => a.id === selectedConv.assigned_agent_id)?.display_name?.trim() || "Assigned agent (name unavailable)"
    : "Unassigned";
  const isElevated = currentRole === "admin" || currentRole === "supervisor";
  const actions = ticketActions(currentRole, myAgent?.status === "active" ? myAgent.id : undefined, selectedConv?.assigned_agent_id, selectedConv?.status);
  const ownedByOther = Boolean(selectedConv?.assigned_agent_id && selectedConv.assigned_agent_id !== myAgent?.id);
  const returnBusy = useRef(false);
  const cannotManage = !actions.manage;
  const transferableAgents = agents.filter(a=>a.id!==myAgent?.id && a.id!==selectedConv?.assigned_agent_id && a.status==="active");
  const chipStyle = (active: boolean, special?: boolean): CSSProperties => ({
    fontSize: 10,
    fontWeight: 600,
    padding: "3px 9px",
    borderRadius: 20,
    cursor: "pointer",
    border: active ? "none" : special ? "0.5px solid #f59e0b" : "0.5px solid #e8e6e0",
    background: active ? "#1a1a1a" : special ? "#fef3c7" : "#fff",
    color: active ? "#fff" : special ? "#92400e" : "#555",
    whiteSpace: "nowrap" as const,
  });
  const isHumanControlConv = (c: Conv | null | undefined) => c?.status === "pending" && Boolean(c?.assigned_agent_id);
  const isHumanControl = isHumanControlConv(selectedConv);

  // RIGHT-CRM-KB-CONTEXT-1: compute bounded context in SinglePageInbox, pass as props
  const boundedContext = useMemo(
    () => (messagesConversationId === selectedId ? buildBoundedContext(messages) : ""),
    [messages, messagesConversationId, selectedId],
  );

  const contextRevisionKey = useMemo(
    () => (messagesConversationId === selectedId ? computeContextRevisionKey(selectedId ?? "", messages) : ""),
    [messages, messagesConversationId, selectedId],
  );

  const currentSelectedMessage = selectedMessage && messagesConversationId === selectedId
    ? messages.find(m => m.id === selectedMessage.id && !m.is_recalled) ?? null : null;
  const toolScopeKey = JSON.stringify([user?.id, currentRole, selectedConv?.company_id, selectedConv?.assigned_agent_id]);
  const { ask, dialog } = useActionConfirmation(JSON.stringify([toolScopeKey, selectedId, selectedConv?.status, myAgent?.id, myAgent?.role, contextRevisionKey]), lang === "zh");
  const draftActionKey = JSON.stringify([selectedId, toolScopeKey, selectedConv?.status, contextRevisionKey,
    currentSelectedMessage?.id, currentSelectedMessage?.content, reply]);
  const liveDraftActionKey = useRef(draftActionKey);
  liveDraftActionKey.current = draftActionKey;
  const pendingDraftAction = useRef<{ key: string; text: string } | null>(null);
  const renderedPendingDraftAction = pendingDraftAction.current;
  useEffect(() => {
    liveDraftActionKey.current = draftActionKey;
    return () => { liveDraftActionKey.current = ""; pendingDraftAction.current = null; };
  }, []);
  // Invalidate both the visible modal and any retained callback on context change.
  useEffect(() => {
    setUseConfirmOpen(false);
    setPendingUseText("");
    pendingDraftAction.current = null;
  }, [draftActionKey]);

  return (
    <div
      style={{
        display: "flex",
        height: "100%",
        overflow: "hidden",
        background: "#f5f4f0",
        fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",
      }}
    >
      {dialog}
      {/* ── LEFT: QueuePanel ── */}
      <div
        style={{
          width: 320,
          flexShrink: 0,
          background: "#fff",
          borderRight: "0.5px solid #e8e6e0",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "10px 12px", borderBottom: "0.5px solid #e8e6e0", flexShrink: 0 }}>

          <div style={{ display: "flex", gap: 12, fontSize: 10.5, color: "#555" }}>
            <span>
              <b style={{ color: "#991b1b" }}>{stats.pending_human}</b> {lang === "zh" ? "待處理" : "Pending"}
            </span>
            <span>
              <b style={{ color: "#92400e" }}>{stats.high_priority}</b> {lang === "zh" ? "高風險" : "High"}
            </span>
            <span>
              <b style={{ color: "#6d28d9" }}>{stats.human_control}</b> {lang === "zh" ? "真人" : "Human"}
            </span>
            <span>
              <b style={{ color: "#065f46" }}>{stats.ai_handling}</b> AI
            </span>
          </div>
        </div>
        <div style={{ padding: "8px 12px", borderBottom: "0.5px solid #e8e6e0", flexShrink: 0 }}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === "zh" ? "🔍 搜尋對話…" : "🔍 Search conversations..."}
            style={{
              width: "100%",
              fontSize: 11.5,
              padding: "6px 9px",
              borderRadius: 8,
              border: "0.5px solid #e8e6e0",
              background: "#f5f4f0",
              outline: "none",
              boxSizing: "border-box" as const,
            }}
          />
        </div>
        <div
          style={{
            padding: "8px 12px",
            borderBottom: "0.5px solid #e8e6e0",
            display: "flex",
            flexWrap: "wrap" as const,
            gap: 4,
            flexShrink: 0,
          }}
        >
          {filtersFor(lang).map((f) => (
            <button
              key={f.label}
              onClick={() => setFilter(f.key)}
              style={chipStyle(filter === f.key, f.key === "unresolved")}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div
          style={{
            padding: "5px 12px",
            fontSize: 10,
            color: "#888",
            borderBottom: "0.5px solid #e8e6e0",
            flexShrink: 0,
          }}
        >
          {lang === "zh" ? "顯示" : "Showing"} {filtered?.length ?? 0} {lang === "zh" ? "則對話" : <>conversation{filtered?.length !== 1 ? "s" : ""}</>}
        </div>
        {error && (
          <div
            style={{
              margin: "8px 12px",
              padding: "8px 10px",
              background: "#fee2e2",
              border: "0.5px solid #fca5a5",
              borderRadius: 8,
              fontSize: 11,
              color: "#991b1b",
              flexShrink: 0,
            }}
          >
            {error}
          </div>
        )}
        <div style={{ flex: 1, overflowY: "auto" }}>
          {filtered === null && (
            <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} style={{ height: 64, borderRadius: 8, background: "#f1f5f9" }} />
              ))}
            </div>
          )}
          {search.trim() && (historySearch.query!==search.trim() || historySearch.state==="loading") && <div role="status" style={{padding:16}}>{lang === "zh" ? "正在搜尋對話紀錄…" : "Searching conversation history…"}</div>}
          {search.trim() && historySearch.query===search.trim() && historySearch.state==="error" && <div role="alert" style={{padding:16}}>{lang === "zh" ? "無法搜尋訊息：" : "Message search unavailable:"} {historySearch.error}. <button type="button" onClick={()=>setSearchRefresh(n=>n+1)}>{lang === "zh" ? "重新搜尋訊息" : "Retry message search"}</button></div>}
          {filtered && filtered.length === 0 && (!search.trim() || (historySearch.query===search.trim() && historySearch.state==="ready")) && (
            <div style={{ padding: 40, textAlign: "center", fontSize: 12, color: "#888" }}>{lang === "zh" ? "找不到對話" : "No conversations found"}</div>
          )}
          {filtered?.map((c) => {
            const active = c.id === selectedId;
            const humanNeeded = isHumanNeeded(c);
            const slaBreached = c.priority === "high" && humanNeeded;
            return (
              <div
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                style={{
                  padding: "10px 12px",
                  borderBottom: "0.5px solid #e8e6e0",
                  cursor: "pointer",
                  background: active ? "#1a1a1a" : "#fff",
                }}
                onMouseEnter={(e) => {
                  if (!active) (e.currentTarget as HTMLDivElement).style.background = "#f5f4f0";
                }}
                onMouseLeave={(e) => {
                  if (!active) (e.currentTarget as HTMLDivElement).style.background = "#fff";
                }}
              >
                <div
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}
                >
                  <span style={{ fontSize: 12, fontWeight: 600, color: active ? "#fff" : "#1a1a1a" }}>
                    {getVisitorLabel(c)}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      color: slaBreached ? "#ef4444" : active ? "rgba(255,255,255,0.5)" : "#888",
                      fontWeight: slaBreached ? 600 : 400,
                    }}
                  >
                    {c.updated_at ? relTime(c.updated_at, lang) : "—"}
                    {slaBreached && " ⚠"}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 11,
                    marginBottom: 5,
                    whiteSpace: "nowrap" as const,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    color: active ? "rgba(255,255,255,0.6)" : "#555",
                  }}
                >
                  {c.latest_preview}
                </div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" as const, alignItems: "center" }}>
                  <StatusBadge status={c.status} />
                  {humanNeeded && c.status !== "human_needed" && (
                    <span
                      style={{
                        background: active ? "rgba(239,68,68,0.3)" : "#fee2e2",
                        color: active ? "#fca5a5" : "#991b1b",
                        fontSize: 10,
                        fontWeight: 600,
                        padding: "2px 8px",
                        borderRadius: 20,
                      }}
                    >
                      {lang === "zh" ? "🔴 需要真人客服" : "🔴 Human Needed"}
                    </span>
                  )}
                  {c.channel_config?.name && (
                    <span
                      style={{
                        background: active ? "rgba(255,255,255,0.15)" : "#f0efe9",
                        color: active ? "#fff" : "#555",
                        fontSize: 10,
                        padding: "2px 8px",
                        borderRadius: 20,
                      }}
                    >
                      {c.channel_config.name}
                    </span>
                  )}
                </div>
                <div style={{ marginTop: 4, fontSize: 10, color: active ? "rgba(255,255,255,0.4)" : "#92400e" }}>
                  {c.assigned_agent_name === "AI Chatbot"
                    ? (lang === "zh" ? "🤖 AI 客服" : "🤖 AI Chatbot")
                    : c.assigned_agent_name === "Needs assignment"
                      ? (lang === "zh" ? "⚠ 待指派" : "⚠ Needs assignment")
                      : c.assigned_agent_name === "—"
                        ? ""
                        : c.assigned_agent_name === "Unassigned"
                          ? (lang === "zh" ? "— 未指派" : "— Unassigned")
                          : `👤 ${c.assigned_agent_name}`}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── MIDDLE: ChatPanel ── */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: "#fff",
          borderRight: "0.5px solid #e8e6e0",
        }}
      >
        {!selectedId ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
            }}
          >
            <div style={{ fontSize: 40 }}>💬</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#374151" }}>{lang === "zh" ? "請選擇一個對話" : "Select a conversation"}</div>
            <div style={{ fontSize: 11, color: "#9ca3af", textAlign: "center" as const, maxWidth: 240 }}>
              {lang === "zh" ? "從左側選擇對話，即可查看訊息及回覆" : "Choose a conversation from the left panel to view messages and reply"}
            </div>
          </div>
        ) : (
          <>
            <div
              style={{ background: "#fff", borderBottom: "0.5px solid #e8e6e0", padding: "8px 12px", flexShrink: 0 }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" as const }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    background: "#fef3c7",
                    color: "#92400e",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  {getInitials(visitorLabel)}
                </div>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>{visitorLabel}</span>
                <span style={{ fontSize: 10.5, color: "#888" }}>#{selectedId.slice(0, 8)}</span>
                {selectedConv?.assigned_agent_id ? (
                  <span style={{ fontSize: 10.5, color: "#555" }}>👤 {assignedName}</span>
                ) : (
                  <span style={{ fontSize: 10.5, color: "#92400e" }}>{lang === "zh" ? "未指派" : "Unassigned"}</span>
                )}
                {selectedConv && <StatusBadge status={selectedConv.status} />}
                {isHumanControl && (
                  <span
                    style={{
                      background: "#ede9fe",
                      color: "#6d28d9",
                      fontSize: 10,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 20,
                    }}
                  >
                    {ownedByOther ? (lang==="zh"?"已由 "+assignedName+" 接管":"Taken over by "+assignedName) : (lang==="zh"?"你正在處理":"You are handling this ticket")}
                  </span>
                )}
                <div style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" as const }}>
                  {!isElevated && !selectedConv?.assigned_agent_id && <small>{lang === "zh" ? "請先接管對話，再結案或標記未解決。" : "Take over before resolving or marking unresolved."}</small>}
                  {actions.take && isHumanControl && <Button size="sm" onClick={handleTakeOver}>{lang === "zh" ? "接管" : "Take Over"}</Button>}
                  {isHumanControl ? (
                    <button
                      disabled={cannotManage} onClick={handleReturnToAi}
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "4px 10px",
                        borderRadius: 8,
                        border: "none",
                        background: "#7c3aed",
                        color: "#fff",
                        cursor: "pointer",
                      }}
                    >
                      {lang === "zh" ? "↩ 交回 AI" : "↩ Return to AI"}
                    </button>
                  ) : actions.take && (
                    <button
                      onClick={handleTakeOver}
                      disabled={selectedConv?.status === "resolved"}
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "4px 10px",
                        borderRadius: 8,
                        border: "none",
                        background: selectedConv?.status === "resolved" ? "#d1d5db" : "#ef4444",
                        color: "#fff",
                        cursor: selectedConv?.status === "resolved" ? "not-allowed" : "pointer",
                      }}
                    >
                      {lang === "zh" ? "接管" : "Take Over"}
                    </button>
                  )}
                  {selectedConv?.status !== "resolved" && (
                    <>
                      {!selectedConv?.assigned_agent_id && isElevated && (
                        <Select onValueChange={handleAssign}>
                          <SelectTrigger className="h-7 text-xs w-24">
                            <SelectValue placeholder={lang === "zh" ? "指派給" : "Assign to"} />
                          </SelectTrigger>
                          <SelectContent>
                            {agents.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.display_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                      {selectedConv?.assigned_agent_id && (<>
                        {!transferableAgents.length && <span role="status">{lang==="zh"?"暫無其他有效客服可供轉交":"No other active agents available"}</span>}
                      <Select disabled={cannotManage || !transferableAgents.length} onValueChange={handleTransfer}>
                          <SelectTrigger className="h-7 text-xs w-28">
                            <SelectValue placeholder={lang === "zh" ? "轉交給" : "Transfer to"} />
                          </SelectTrigger>
                          <SelectContent>
                            {transferableAgents.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.display_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </>)}
                    </>
                  )}
                  {selectedConv?.status !== "unresolved" && (
                    <Button size="sm" variant="outline" disabled={cannotManage} onClick={handleUnresolve}>
                      {lang === "zh" ? "標記為未解決" : "Mark Unresolved"}
                    </Button>
                  )}
                  {selectedConv?.status !== "resolved" && (
                    <Button size="sm" variant="outline" disabled={cannotManage} onClick={handleResolve}>
                      {lang === "zh" ? "結案" : "Resolve"}
                    </Button>
                  )}
                  {(myAgent?.role === "admin" || myAgent?.role === "supervisor" || myAgent?.role === "super_admin") && (
                    <button
                      onClick={openActivity}
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        padding: "4px 10px",
                        borderRadius: 8,
                        border: "0.5px solid #e8e6e0",
                        background: "#fff",
                        color: "#1a1a1a",
                        cursor: "pointer",
                      }}
                    >
                      {lang === "zh" ? "活動紀錄" : "Activity"}
                    </button>
                  )}
                </div>
              </div>
            </div>
            {selectedConv && (
              <HandoffBanner
                conv={selectedConv}
                messages={messagesConversationId === selectedId ? messages : []}
                onResolve={handleResolve}
                onTakeOver={handleTakeOver}
                canTake={actions.take} canManage={!cannotManage} onReturnToAi={handleReturnToAi}
              />
            )}
            <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px" }}>
              {loadingMessages && (
                <div style={{ display: "flex", justifyContent: "center", padding: 20 }}>
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                </div>
              )}
              {messagesError && <div role="alert" className="text-sm text-red-700">
                {messagesError}<button type="button" onClick={() => { if (selectedId) void loadMessages(selectedId, true); }}>{lang === "zh" ? "重新載入訊息" : "Retry messages"}</button>
              </div>}
              {!loadingMessages && !messagesError && messagesConversationId === selectedId && messages.length === 0 && (
                <div className="text-sm text-muted-foreground text-center py-8">{lang === "zh" ? "暫無訊息。" : "No messages yet."}</div>
              )}
              {(messagesConversationId === selectedId ? messages : []).map((m) => {
                const isVisitor = m.role === "visitor",
                  isAgent = m.role === "agent",
                  isAssistant = m.role === "assistant";
                const isLowConf =
                  isAssistant &&
                  (m.metadata as { confidence_score?: number } | null)?.confidence_score != null &&
                  (m.metadata as { confidence_score: number }).confidence_score < 40;
                let bubbleStyle: CSSProperties;
                if (isVisitor)
                  bubbleStyle = {
                    maxWidth: "78%",
                    padding: "8px 11px",
                    borderRadius: 9,
                    fontSize: 12,
                    lineHeight: 1.55,
                    background: "#1a1a1a",
                    color: "#fff",
                    borderBottomRightRadius: 3,
                    marginLeft: "auto",
                  };
                else if (isAssistant && isLowConf)
                  bubbleStyle = {
                    maxWidth: "78%",
                    padding: "8px 11px",
                    borderRadius: 9,
                    fontSize: 12,
                    lineHeight: 1.55,
                    background: "#fff4f4",
                    border: "0.5px solid #fca5a5",
                    borderBottomLeftRadius: 3,
                    color: "#991b1b",
                  };
                else if (isAssistant)
                  bubbleStyle = {
                    maxWidth: "78%",
                    padding: "8px 11px",
                    borderRadius: 9,
                    fontSize: 12,
                    lineHeight: 1.55,
                    background: "#fff",
                    border: "0.5px solid #e8e6e0",
                    borderBottomLeftRadius: 3,
                  };
                else
                  bubbleStyle = {
                    maxWidth: "78%",
                    padding: "8px 11px",
                    borderRadius: 9,
                    fontSize: 12,
                    lineHeight: 1.55,
                    background: "#d1fae5",
                    borderBottomLeftRadius: 3,
                    color: "#065f46",
                  };
                const agentName = (m.metadata as { agent_name?: string } | null)?.agent_name;
                const confScore = (m.metadata as { confidence_score?: number } | null)?.confidence_score;
                return (
                  <div
                    key={m.id}
                    style={{
                      marginBottom: 10,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: isVisitor ? "flex-end" : "flex-start",
                    }}
                  >
                    <div
                      style={{
                        marginBottom: 2,
                        fontSize: 10,
                        color: isVisitor ? "#888" : isAgent ? "#2d7d4f" : isLowConf ? "#ef4444" : "#3b82f6",
                      }}
                    >
                      {isVisitor
                        ? (lang === "zh" ? "客戶" : "Customer")
                        : isAgent
                          ? `Human Agent · ${agentName || (lang === "zh" ? "你" : "You")}`
                          : isLowConf
                            ? `AI (low confidence ${confScore}%)`
                            : "AI"}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        maxWidth: "100%",
                        flexDirection: isVisitor ? "row-reverse" : "row",
                        alignSelf: isVisitor ? "flex-end" : "flex-start",
                        width: "100%",
                      }}
                    >
                      {m.is_recalled ? (
                        <div style={{ fontSize: 12, color: "#888", fontStyle: "italic", padding: "8px 11px" }}>
                          [訊息已撤回]
                        </div>
                      ) : (
                        <div
                          onClick={() =>
                            !m.is_recalled && setSelectedMessage({ id: m.id, role: m.role, content: m.content })
                          }
                          style={{
                            ...bubbleStyle,
                            cursor: m.is_recalled ? "default" : "pointer",
                            outline: selectedMessage?.id === m.id ? "2px solid #8b5cf6" : "none",
                            outlineOffset: 2,
                          }}
                        >
                          {isAttachmentMessage(m.content_type) ? (
                            <MessageAttachment
                              messageId={m.id}
                              contentType={m.content_type}
                              metadata={(m.metadata as AttachmentMeta | null) ?? null}
                            />
                          ) : (
                            <div className="whitespace-pre-wrap">{m.content}</div>
                          )}

                        </div>
                      )}
                      {!m.is_recalled &&
                        actions.recall(m) && (
                          <button
                            type="button"
                            aria-label={lang === "zh" ? "撤回訊息" : "Recall message"}
                            title={lang === "zh" ? "撤回訊息 — 需要確認" : "Recall message — requires confirmation"}
                            data-recall-message-id={m.id}
                            disabled={recallPending || loadingMessages || Boolean(messagesError)}
                            onClick={() => handleRecall(m.id, m.role)}
                            style={{
                              border: "none",
                              background: "transparent",
                              cursor: "pointer",
                              color: "#888",
                              fontSize: 14,
                              padding: "0 4px",
                            }}
                          >
                            {lang === "zh" ? "撤回訊息" : "Recall message"}
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
              {isHumanControl && (
                <div style={{ textAlign: "center" as const, padding: "6px 0" }}>
                  <span
                    style={{
                      fontSize: 11,
                      background: "#ede9fe",
                      color: "#7c3aed",
                      borderRadius: 20,
                      padding: "3px 10px",
                    }}
                  >
                    {lang === "zh" ? "🟣 真人處理中，AI 只提供輔助" : "🟣 Human Control Active — AI is assisting only"}
                  </span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
            <div style={{ background: "#fff", borderTop: "0.5px solid #e8e6e0", padding: "8px 12px", flexShrink: 0 }}>
              <SavedResponses key={`${user?.id}:${selectedId}`} conversationId={selectedId!}
                zh={lang==="zh"} variables={responseValues(selectedConv,myAgent?.display_name)}
                onInsert={text=>{if(reply.trim()&&reply.trim()!==text.trim()){setPendingUseText(text);setUseConfirmOpen(true);}else setReply(text);}} />
              {replyDraft.notice && <div role="alert">{replyDraft.notice}<button type="button" onClick={async () => { if (selectedId) await loadMessages(selectedId, false); replyDraft.checked(); }}>{lang === "zh" ? "檢查回覆狀態" : "Check reply status"}</button></div>}
              <Textarea
                ref={replyRef}
                disabled={ownedByOther} value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder={lang === "zh" ? "輸入回覆…" : "Type your reply…"}
                rows={2}
                maxLength={4000}
                className="mb-2 text-sm"
              />
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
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
                  key={JSON.stringify([selectedId, user?.id, currentRole, selectedConv?.company_id, myAgent?.id])}
                  controlled={Boolean(myAgent && selectedConv?.status === "pending" && selectedConv.assigned_agent_id === myAgent.id)}
                  conversationId={ownedByOther ? null : selectedConv?.id ?? null}
                  onSent={() => {
                    if (selectedConv?.id) return loadMessages(selectedConv.id, false, true);
                  }}
                />

                <Button onClick={handleSendClick} disabled={ownedByOther || replyDraft.blocked || !reply.trim()} className="ml-auto">
                  {sending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {lang === "zh" ? "發送中…" : "Sending…"}
                    </>
                  ) : (
                    (lang === "zh" ? "發送" : "Send")
                  )}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ── RIGHT: CRMPanel + AgentToolPanel ── */}
      <div style={{ width: 360, flexShrink: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ flex: 1, overflow: "hidden", borderBottom: "0.5px solid #e8e6e0" }}>
          <CRMPanel
            conv={
              selectedConv
                ? {
                    id: selectedConv.id,
                    status: selectedConv.status,
                    channel_config: selectedConv.channel_config,
                    visitor_session_id: selectedConv.visitor_session?.id ?? null,
                  }
                : null
            }
            visitorLabel={visitorLabel || (lang === "zh" ? "訪客" : "Visitor")}
            onResolve={handleResolve}
            boundedContext={boundedContext}
            contextRevisionKey={contextRevisionKey}
            draftText={reply}
            currentRole={currentRole}
            toolScopeKey={toolScopeKey}
            onInsertDraft={(text) => {
              if (!selectedConv || liveDraftActionKey.current !== draftActionKey || selectedConv.status === "resolved") return;
              if (reply.trim() && reply.trim() !== text.trim()) {
                pendingDraftAction.current = { key: draftActionKey, text };
                setPendingUseText(text);
                setUseConfirmOpen(true);
              } else {
                setReply(text);
                toast.success(RIGHT_COPY.inserted[lang] ?? "Inserted");
              }
            }}
          />
        </div>
        {selectedId && selectedConv && (
          <div style={{ flex: 1, overflowY: "auto" }}>
            <>
            <TicketHandoffSummary conversationId={selectedId} />
            <AgentToolPanel
              conversationId={selectedId}
              convStatus={selectedConv.status}
              toolScopeKey={toolScopeKey}
              contextRevisionKey={contextRevisionKey}
              draftText={reply}
              selectedMessage={currentSelectedMessage}
              onClearSelection={() => setSelectedMessage(null)}
              onUseDraft={(text) => {
                if (liveDraftActionKey.current !== draftActionKey || selectedConv.status === "resolved") return;
                if (reply.trim() && reply.trim() !== text.trim()) {
                  pendingDraftAction.current = { key: draftActionKey, text };
                  setPendingUseText(text);
                  setUseConfirmOpen(true);
                } else {
                  setReply(text);
                }
              }}
            />
            </>
          </div>
        )}
      </div>

      <Dialog open={useConfirmOpen} onOpenChange={(open) => {
        setUseConfirmOpen(open);
        if (!open) { pendingDraftAction.current = null; setPendingUseText(""); }
      }}>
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
                pendingDraftAction.current = null;
                setUseConfirmOpen(false);
                setPendingUseText("");
              }}
            >
              {lang === "zh" ? "取消" : "Cancel"}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!renderedPendingDraftAction || pendingDraftAction.current !== renderedPendingDraftAction ||
                    renderedPendingDraftAction.text !== pendingUseText || !selectedConv ||
                    renderedPendingDraftAction.key !== liveDraftActionKey.current ||
                    liveDraftActionKey.current !== draftActionKey || selectedConv?.status === "resolved") return;
                pendingDraftAction.current = null;
                setReply(renderedPendingDraftAction.text);
                setUseConfirmOpen(false);
                setPendingUseText("");
              }}
            >
              {lang === "zh" ? "取代" : "Replace"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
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
              {sending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {lang === "zh" ? "處理中…" : "Processing…"}
                </>
              ) : (
                (lang === "zh" ? "接管並發送" : "Take Over & Send")
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={activityOpen} onOpenChange={setActivityOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{lang === "zh" ? "對話活動時間軸" : "Conversation Activity Timeline"}</DialogTitle>
            <DialogDescription>
              {lang === "zh" ? "顯示狀態、指派及交接事件。完整稽核紀錄只限管理員查閱。" : "Showing status, assignment, and handoff events. Full audit_log is reserved for admin audit view."}
            </DialogDescription>
          </DialogHeader>
          <div style={{ maxHeight: "60vh", overflowY: "auto" }}>
            {activityLoading && (
              <div style={{ display: "flex", justifyContent: "center", padding: 24 }}>
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              </div>
            )}
            {!activityLoading && activityError && (
              <div role="alert" className="p-4 text-sm text-red-700">
                {lang === "zh" ? "暫無法核實對話活動。" : "Conversation activity unavailable. History has not been confirmed."}
                <Button type="button" variant="outline" className="ml-2" onClick={() => selectedId && loadActivity(selectedId)}>
                  {lang === "zh" ? "重新載入活動紀錄" : "Retry activity"}
                </Button>
              </div>
            )}
            {!activityLoading && !activityError && activityRows.length === 0 && (
              <div style={{ padding: 24, textAlign: "center", fontSize: 13, color: "#888" }}>
                {lang === "zh" ? "此對話尚無狀態、指派或交接紀錄。" : "No status, assignment, or handoff activity recorded for this conversation."}
              </div>
            )}
            {!activityLoading &&
              activityRows.map((e, i) => {
                const dot = e.kind === "status" ? "#2563eb" : e.kind === "assignment" ? "#16a34a" : "#7c3aed";
                return (
                  <div
                    key={i}
                    style={{ display: "flex", gap: 10, padding: "8px 4px", borderBottom: "0.5px solid #f0efe9" }}
                  >
                    <div
                      style={{ width: 8, height: 8, borderRadius: "50%", background: dot, marginTop: 5, flexShrink: 0 }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: "#1a1a1a" }}>{e.label}</div>
                      {e.detail && <div style={{ fontSize: 11, color: "#555", marginTop: 1 }}>{e.detail}</div>}
                      <div style={{ fontSize: 10.5, color: "#888", marginTop: 2 }}>
                        {e.actor !== "—" ? `${e.actor} · ` : ""}
                        {e.ts ? new Date(e.ts).toLocaleString() : ""}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
