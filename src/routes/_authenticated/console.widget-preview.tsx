import { createFileRoute } from "@tanstack/react-router";
import { resolveAuthoritativeSupabaseBinding } from "@/integrations/supabase/runtime-authority.mjs";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  History,
  Image,
  Loader2,
  MonitorDot,
  Paperclip,
  Plus,
  Smile,
  UserRound,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { OrdinaryWidgetPreview } from "@/components/console/OrdinaryWidgetPreview";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { verifiedWidgetRuntime, widgetRuntimeBlockReason, widgetSendBlockReason } from "@/lib/widget-preview-state";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { useConsoleLang } from "@/hooks/useEffectiveRole";
import {
  LoadingState,
  PermissionDenied,
} from "@/components/console/PageStates";
import {
  configService,
  type LiveChannelConfigRow,
  type LiveWidgetConfigRow,
  type WidgetLauncherIcon,
} from "@/lib/api/config.service";
import { supabase } from "@/integrations/supabase/client";
import { mergeWidgetMessages } from "@/lib/widget-message-merge";
import { widgetResponseStatus, hasTrustedHumanSupportOffer } from "@/lib/widget-response-status";
import { deliveryConfirmedByReadback, isBusinessAdmissionFailure } from "@/lib/widget-live-recovery";

export const Route = createFileRoute(
  "/_authenticated/console/widget-preview",
)({
  component: WidgetPreviewGuard,
});

type WidgetTheme = "modern" | "classic";
type PreviewMode = "simulation" | "live";
type Lang = "en" | "zh";

const LAUNCHER_ICONS: ReadonlyArray<{
  value: WidgetLauncherIcon;
  symbol: string;
  label: string;
}> = [
  { value: "chat", symbol: "💬", label: "Chat" },
  { value: "headset", symbol: "🎧", label: "Support" },
  { value: "sparkles", symbol: "✨", label: "Sparkles" },
  { value: "bot", symbol: "🤖", label: "AI Bot" },
  { value: "mail", symbol: "✉️", label: "Message" },
];

const PRESET_COLORS = [
  "#6B5CE7",
  "#2563EB",
  "#0F766E",
  "#16A34A",
  "#EA580C",
  "#DC2626",
  "#111827",
] as const;

const PREVIEW_EMOJIS = [
  "😊",
  "😂",
  "🙏",
  "👍",
  "❤️",
  "🎉",
  "😅",
  "😭",
  "🔥",
  "✅",
  "👋",
  "😍",
  "🤔",
  "😢",
  "😎",
  "🙌",
  "💪",
  "😁",
  "🥰",
  "🤩",
] as const;

const PREVIEW_DEFAULT: LiveWidgetConfigRow = {
  id: "preview-only",
  name: "Preview Widget",
  header_title: "Customer Support",
  welcome_message: "Hi! How can we help you today?",
  placeholder_text: "Type a message…",
  primary_color: "#6B5CE7",
  logo_url: null,
  is_active: true,
  appearance_theme: "modern",
  launcher_icon: "chat",
};

const COPY = {
  en: {
    denied: "Widget Preview requires an active Admin or Supervisor membership. Agents should use Inbox / Tickets; accounts without membership need an authorized administrator to confirm access.",
    subtitle:
      "Configure appearance and test the Widget interaction flow. Live AI Test uses the real Singapore Knowledge Base and governed LLM with persistent test conversations that appear in the AI Chatbot Inbox while remaining clearly marked as test data.",
    preview: "Preview",
    embed: "Embed Code",
    style: "Widget 1 / Widget 2",
    modern: "Widget 1 — Modern Assistant Panel",
    classic: "Widget 2 — Classic Popup",
    appearance: "Widget Appearance",
    color: "Primary color",
    icon: "Bubble icon",
    save: "Save live settings",
    saving: "Saving…",
    saved: "Saved",
    simulationMode: "UI Simulation",
    liveMode: "Live AI Test",
    simulationBanner:
      "UI Simulation tests Widget appearance, interaction and human-handoff UI only. AI replies are simulated.",
    liveBanner:
      "Live AI Test uses the registered isolated scope. Knowledge Base access and answer grounding are checked for each request. Live AI Test conversations are persisted as clearly marked test conversations, kept across page changes, and visible in the AI Chatbot Inbox. They are excluded from training and are not canonical customer sessions.",
    embedUnavailable:
      "Embed Code becomes available only after a canonical company and active Website Widget channel are configured.",
    reply:
      "This is a UI Simulation reply, not a measure of live AI / Knowledge Base accuracy.",
    send: "Send",
    launcherHint:
      "The launcher is fixed to the viewport bottom-right and opens Widget 1 as a right-side Assistant bar.",
    liveError: "Live AI Test failed",
    noEvidence:
      "The Knowledge Base returned no authoritative full-content evidence for this query.",
  },
  zh: {
    denied: "Widget 預覽需要有效的 Admin 或 Supervisor 成員資格。Agent 請使用 Inbox／Ticket；沒有成員資格的帳戶需由獲授權管理員核實存取權限。",
    subtitle:
      "設定 Widget 外觀並測試互動流程。Live AI Test 會使用真實 Singapore Knowledge Base 及受管控 LLM，並建立可保留的測試對話；測試對話會顯示於 AI Chatbot Inbox，但會明確標記為 test data。",
    preview: "預覽",
    embed: "嵌入代碼",
    style: "Widget 1 / Widget 2",
    modern: "Widget 1 — Modern Assistant Panel",
    classic: "Widget 2 — Classic Popup",
    appearance: "Widget 外觀設定",
    color: "主顏色",
    icon: "Bubble 圖標",
    save: "儲存正式設定",
    saving: "儲存中…",
    saved: "已儲存",
    simulationMode: "UI Simulation",
    liveMode: "Live AI Test",
    simulationBanner:
      "UI Simulation 只測試 Widget 外觀、互動及轉真人 UI；AI 回覆為模擬內容。",
    liveBanner:
      "Live AI Test 使用已登記的隔離範圍；Knowledge Base 權限與回答依據會逐次核實。Live AI Test 會保留測試對話及訊息，換頁後仍可讀取，並同步顯示於 AI Chatbot Inbox；資料會標記為測試用途並排除 training，不會冒充 canonical 客戶 session。",
    embedUnavailable:
      "只有在 canonical company 及有效 Website Widget channel 完成設定後才會提供 Embed Code。",
    reply:
      "這是 UI Simulation 回覆，不代表真實 AI／Knowledge Base 準確度。",
    send: "發送",
    launcherHint:
      "Bubble 固定在目前視窗右下角；Widget 1 會像 Assistant sidecar 一樣由右側滑出。",
    liveError: "Live AI Test 失敗",
    noEvidence: "Knowledge Base 沒有回傳可用於事實回答的 full-content 證據。",
  },
} as const;

// Customer content remains React text nodes: no HTML injection and no rewriting persisted messages.
function renderWidgetInlineBold(content: string) {
  return content.split(/(\*\*[^*\n]+\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={index} className="font-semibold">{part.slice(2, -2)}</strong>
      : part
  );
}

function SafeWidgetMessageContent({ content }: { content: string }) {
  return (
    <div className="break-words" data-widget-format="safe-markdown">
      {content.split(/\r?\n/).map((line, index) => {
        const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
        if (bullet) return (
          <div key={index} className="flex items-start gap-2">
            <span aria-hidden="true" className="shrink-0">•</span>
            <span>{renderWidgetInlineBold(bullet[1])}</span>
          </div>
        );
        if (line === "") return <div key={index} className="h-2" aria-hidden="true" />;
        return <div key={index} className="whitespace-pre-wrap">{renderWidgetInlineBold(line)}</div>;
      })}
    </div>
  );
}

type LiveAiMessage = {
  id: string;
  role: "visitor" | "assistant" | "agent" | "system";
  content: string;
  created_at?: string | null;
  metadata?: Record<string, unknown> | null;
};

type LiveAiHistoryItem = {
  conversation_id: string;
  created_at: string | null;
  updated_at: string | null;
  latest_preview: string;
  message_count: number;
  read_only?: boolean;
};

type LiveAiResponse = {
  success: true;
  mode: "persistent_live_ai_test";
  conversation_id: string;
  delivery_receipt?: {persisted: boolean; conversation_id: string; client_message_id: string; visitor_message_id: string};
  scope_mode: "canonical" | "pre_activation";
  grounded: boolean;
  answer: string;
  model?: string;
  full_content_evidence_count: number;
  conversation_status?: string | null;
  assigned_agent_id?: string | null;
  human_control?: boolean;
  handoff_persisted?: boolean;
  references?: Array<{
    label?: string;
    source_type?: string;
    chunk_type?: string;
    score?: number;
  }>;
  usage?: {
    input_tokens: number;
    output_tokens: number;
    latency_ms: number;
    attempts: number;
  };
  messages?: LiveAiMessage[];
  history?: LiveAiHistoryItem[];
};

type LiveAiFailure = {
  success?: false;
  error?: string;
  detail?: string;
  retryable?: boolean;
};

function launcherSymbol(icon: WidgetLauncherIcon): string {
  return LAUNCHER_ICONS.find((item) => item.value === icon)?.symbol ?? "💬";
}

function normalizeColor(value: string | null | undefined): string {
  return /^#[0-9A-Fa-f]{6}$/.test(value ?? "")
    ? String(value)
    : "#6B5CE7";
}

function safeLiveError(
  error: unknown,
  payload: LiveAiFailure | null,
): string {
  if (payload?.detail) return payload.detail;
  if (payload?.error) return payload.error;
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
  ) {
    return String((error as { message: string }).message);
  }
  return "live_ai_test_failed";
}

function WidgetPreviewGuard() {
  const { role, loading, actorId, error, retry } = useCurrentRole();
  const lang = useConsoleLang();
  if (loading) return <LoadingState />;
  if (error) return <div role="alert"><p>{lang === "zh" ? "未能核實目前帳戶的權限；請重試。" : "Current account permissions could not be verified. Please retry."}</p><Button onClick={retry}>{lang === "zh" ? "重試" : "Retry"}</Button></div>;
  if (role !== "admin" && role !== "supervisor") {
    return <PermissionDenied message={COPY[lang].denied} />;
  }
  return <WidgetPreviewContent key={actorId} role={role} />;
}

function WidgetPreviewContent({
  role,
}: {
  role: "admin" | "supervisor";
}) {
  const lang = useConsoleLang() as Lang;
  const c = COPY[lang];
  const [channels, setChannels] = useState<LiveChannelConfigRow[] | null>(
    null,
  );
  const [selectedId, setSelectedId] = useState("");
  const [widget, setWidget] =
    useState<LiveWidgetConfigRow>(PREVIEW_DEFAULT);
  const [theme, setTheme] = useState<WidgetTheme>("modern");
  const [previewMode, setPreviewMode] = useState<PreviewMode | "ordinary">("live");
  const { user: previewActor } = useAuth();
  const [primary, setPrimary] = useState("#6B5CE7");
  const [launcherIcon, setLauncherIcon] =
    useState<WidgetLauncherIcon>("chat");
  const [liveError, setLiveError] = useState<string | null>(null);
  const [loadingWidget, setLoadingWidget] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);

  useEffect(() => {
    let active = true;
    void configService
      .listChannelConfigs()
      .then((result) => {
        if (!active) return;
        if (!result.ok || !result.data) {
          setLiveError(result.error ?? "channel_load_failed");
          setChannels([]);
          setSelectedId("");
          return;
        }
        const rows = result.data.filter(
          (row) =>
            row.is_active &&
            (row.channel_type === "web_widget" ||
              row.channel_type === "website_widget"),
        );
        setChannels(rows);
        setSelectedId(rows[0]?.id ?? "");
        setLiveError(null);
      })
      .catch((e) => {
        if (!active) return;
        setLiveError(
          e instanceof Error ? e.message : "channel_load_failed",
        );
        setChannels([]);
        setSelectedId("");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setWidget(PREVIEW_DEFAULT);
      setTheme("modern");
      setPrimary("#6B5CE7");
      setLauncherIcon("chat");
      setSaved(false);
      return;
    }

    let active = true;
    setLoadingWidget(true);
    setSaved(false);

    void configService
      .getWidgetConfig(selectedId)
      .then((result) => {
        if (!active) return;
        if (!result.ok || !result.data) {
          setLiveError(result.error ?? "widget_load_failed");
          setWidget(PREVIEW_DEFAULT);
          setTheme("modern");
          setPrimary("#6B5CE7");
          setLauncherIcon("chat");
          return;
        }

        const next = result.data;
        setWidget(next);
        setTheme(
          next.appearance_theme === "classic" ? "classic" : "modern",
        );
        setPrimary(normalizeColor(next.primary_color));
        setLauncherIcon(next.launcher_icon ?? "chat");
        setLiveError(null);
      })
      .catch((e) => {
        if (!active) return;
        setLiveError(
          e instanceof Error ? e.message : "widget_load_failed",
        );
        setWidget(PREVIEW_DEFAULT);
      })
      .finally(() => {
        if (active) setLoadingWidget(false);
      });

    return () => {
      active = false;
    };
  }, [selectedId]);

  const previewOnly =
    !selectedId || widget.id === PREVIEW_DEFAULT.id;
  const canSaveLive =
    role === "admin" && !previewOnly && !loadingWidget;

  // Authoritative user-owned Supabase project only.
  const apiBase = resolveAuthoritativeSupabaseBinding({
    functionsUrl: import.meta.env.VITE_SUPABASE_FUNCTIONS_URL as string | undefined,
  }).functionsUrl;

  const embedCode = useMemo(() => {
    if (
      !selectedId ||
      !apiBase ||
      typeof window === "undefined"
    ) {
      return "";
    }
    return `<script src="${window.location.origin}/widget/chat.js" data-channel-id="${selectedId}" data-api-base="${apiBase}" defer></script>`;
  }, [selectedId, apiBase]);

  const saveAppearance = async () => {
    if (!canSaveLive) return;
    setSaving(true);
    setSaved(false);
    try {
      const result = await configService.updateWidgetConfig({
        channel_id: selectedId,
        appearance_theme: theme,
        primary_color: primary,
        launcher_icon: launcherIcon,
      });
      if (!result.ok || !result.data) {
        setLiveError(result.error ?? "widget_update_failed");
        return;
      }
      const next = result.data;
      setWidget(next);
      setTheme(
        next.appearance_theme === "classic" ? "classic" : "modern",
      );
      setPrimary(normalizeColor(next.primary_color));
      setLauncherIcon(next.launcher_icon ?? "chat");
      setSaved(true);
      setLiveError(null);
    } finally {
      setSaving(false);
    }
  };

  const copyCode = async () => {
    if (!embedCode || typeof navigator === "undefined") return;
    await navigator.clipboard.writeText(embedCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  if (channels === null) return <LoadingState />;

  return (
    <div
      className={[
        "space-y-4 transition-[padding-right] duration-200",
        (previewMode === "ordinary" || (theme === "modern" && previewOpen)) ? "lg:pr-[420px]" : "",
      ].join(" ")}
    >
      <div>
        <h1 className="text-2xl font-semibold">Widget Preview</h1>
        <p className="text-muted-foreground">{c.subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-2">
        <button type="button" onClick={() => setPreviewMode("ordinary")} className={previewMode === "ordinary" ? "rounded-lg bg-slate-900 px-4 py-2 text-xs text-white" : "rounded-lg px-4 py-2 text-xs"}>{lang === "zh" ? "普通 Widget" : "Ordinary Widget"}</button>
        <button
          type="button"
          onClick={() => setPreviewMode("simulation")}
          className={
            previewMode === "simulation"
              ? "rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              : "rounded-lg px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          }
        >
          {c.simulationMode}
        </button>
        <button
          type="button"
          onClick={() => setPreviewMode("live")}
          className={
            previewMode === "live"
              ? "rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
              : "rounded-lg px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          }
        >
          {lang === "zh" ? "真正 AI／KB 測試（需授權）" : "Live AI / KB test (authorization required)"}
        </button>
        <div className="ml-auto text-[11px] text-muted-foreground">
          {previewMode === "ordinary" ? "Own-company visitor flow · control-only" : previewMode === "live" ? "C3 isolated test · guarded" : "UI only"}
        </div>
      </div>

      <div
        className={
          previewMode === "live"
            ? "rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
            : "rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
        }
      >
        {previewMode === "ordinary" ? (lang === "zh" ? "目前公司的普通 Widget 訪客流程；與 C3 隔離測試分開。" : "Ordinary visitor flow for the current company, separate from the C3 isolated test.") : previewMode === "live" ? c.liveBanner : c.simulationBanner}
        {liveError && (
          <div className="mt-1 text-xs opacity-80">
            Config: {liveError}
          </div>
        )}
      </div>

      {channels.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium">Channel</span>
          <Select
            value={selectedId}
            onValueChange={setSelectedId}
          >
            <SelectTrigger className="w-[320px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {channels.map((row) => (
                <SelectItem key={row.id} value={row.id}>
                  {row.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="rounded-xl border bg-card p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold">{c.style}</div>
            <div className="text-xs text-muted-foreground">
              Widget 1 is the modern default. Widget 2 keeps the
              classic floating popup experience.
            </div>
          </div>
          {role === "admin" && (
            <Button
              size="sm"
              onClick={() => void saveAppearance()}
              disabled={!canSaveLive || saving}
            >
              {saving ? c.saving : c.save}
            </Button>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <ThemeCard
            title={c.modern}
            description="Default · right-side Assistant Panel · desktop resizable · mobile full-screen"
            selected={theme === "modern"}
            badge="Default"
            symbol="▥"
            onClick={() => {
              setTheme("modern");
              setPreviewOpen(true);
            }}
          />
          <ThemeCard
            title={c.classic}
            description="Floating bubble + classic popup chat window"
            selected={theme === "classic"}
            symbol="◩"
            onClick={() => {
              setTheme("classic");
              setPreviewOpen(true);
            }}
          />
        </div>

        <div className="mt-5 border-t pt-4">
          <div className="mb-3 text-sm font-semibold">
            {c.appearance}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <div>
              <div className="mb-2 text-xs font-medium">
                {c.color}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {PRESET_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Use ${color}`}
                    onClick={() => setPrimary(color)}
                    className={
                      primary.toLowerCase() === color.toLowerCase()
                        ? "h-9 w-9 rounded-full border-4 border-slate-900"
                        : "h-9 w-9 rounded-full border-2 border-white shadow ring-1 ring-slate-200"
                    }
                    style={{ background: color }}
                  />
                ))}
                <label className="ml-1 flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs">
                  <input
                    type="color"
                    value={primary}
                    onChange={(e) =>
                      setPrimary(e.target.value.toUpperCase())
                    }
                    className="h-7 w-8 cursor-pointer border-0 bg-transparent p-0"
                  />
                  {primary}
                </label>
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium">
                {c.icon}
              </div>
              <div className="flex flex-wrap gap-2">
                {LAUNCHER_ICONS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setLauncherIcon(item.value)}
                    className={
                      launcherIcon === item.value
                        ? "flex min-w-20 items-center gap-2 rounded-lg border border-violet-500 bg-violet-50 px-3 py-2 text-xs font-medium"
                        : "flex min-w-20 items-center gap-2 rounded-lg border px-3 py-2 text-xs hover:bg-muted/40"
                    }
                  >
                    <span className="text-lg" aria-hidden="true">
                      {item.symbol}
                    </span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3 rounded-lg bg-muted/40 p-3">
            <MonitorDot className="h-5 w-5 text-muted-foreground" />
            <div className="text-xs text-muted-foreground">
              {c.launcherHint}
            </div>
          </div>

          {!canSaveLive && (
            <div className="mt-3 text-xs text-muted-foreground">
              {role === "supervisor"
                ? "Supervisor preview is read-only."
                : "Live appearance save requires canonical company activation and an owned Website Widget channel."}
            </div>
          )}
          {saved && (
            <div className="mt-3 text-xs text-emerald-700">
              {c.saved}
            </div>
          )}
        </div>
      </div>

      <Tabs defaultValue="preview">
        <TabsList>
          <TabsTrigger value="preview">{c.preview}</TabsTrigger>
          <TabsTrigger value="embed">{c.embed}</TabsTrigger>
        </TabsList>
        <TabsContent value="preview">
          {loadingWidget && selectedId ? (
            <LoadingState />
          ) : previewMode === "ordinary" ? (
            <OrdinaryWidgetPreview key={`${previewActor?.id}:${selectedId}`} actorId={previewActor?.id ?? null} channel={channels.find(row => row.id === selectedId) ?? null} lang={lang} />
          ) : (
            <PreviewWidget
              key={selectedId}
              scopeCompanyId={channels.find(row => row.id === selectedId)?.company_id ?? ""}
              scopeChannelId={selectedId}
              lang={lang}
              mode={previewMode}
              theme={theme}
              primary={primary}
              title={widget.header_title || "Customer Support"}
              launcherIcon={launcherIcon}
              placeholder={
                widget.placeholder_text || "Type a message…"
              }
              open={previewOpen}
              onOpenChange={setPreviewOpen}
              onSwitchToOrdinary={() => setPreviewMode("ordinary")}
            />
          )}
        </TabsContent>

        <TabsContent value="embed" className="space-y-3">
          {!embedCode ? (
            <div className="rounded-lg border bg-card p-6 text-muted-foreground">
              {c.embedUnavailable}
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
                One embed code supports Widget 1 / Widget 2.
                Saved appearance is loaded from guarded public Widget
                config.
              </div>
              <div className="rounded-lg border bg-card">
                <div className="flex items-center justify-between border-b px-4 py-2">
                  <span className="text-sm font-medium">
                    Paste before &lt;/body&gt;
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={copyCode}
                  >
                    {copied ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
                <pre className="overflow-x-auto p-4 text-xs">
                  {embedCode}
                </pre>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ThemeCard({
  title,
  description,
  selected,
  badge,
  symbol,
  onClick,
}: {
  title: string;
  description: string;
  selected: boolean;
  badge?: string;
  symbol: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "rounded-xl border p-4 text-left",
        selected
          ? "border-violet-500 bg-violet-50"
          : "border-border bg-background hover:bg-muted/40",
      ].join(" ")}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 font-semibold">
          <span aria-hidden="true">{symbol}</span>
          <span>{title}</span>
        </div>
        {badge && (
          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
            {badge}
          </span>
        )}
      </div>
      <div className="text-xs leading-5 text-muted-foreground">
        {description}
      </div>
      <div className="mt-2 text-xs font-medium">
        {selected ? "● Selected" : "○ Select"}
      </div>
    </button>
  );
}

type PreviewMessage = {
  id: string;
  role: "visitor" | "assistant" | "agent" | "system";
  content: string;
  meta?: string;
  humanSupportOffer?: boolean;
  isError?: boolean;
};

async function invokeLiveWidget(body: Record<string, unknown>, signal?: AbortSignal) {
  // Await Supabase's session initialization lock before invoking the protected Edge route.
  const {data, error} = await supabase.auth.getSession();
  if (error || !data.session?.access_token) return {data:null,error:new Error("Sign in before using Live AI Test")};
  return supabase.functions.invoke("widget-live-ai-test", {
    body, signal: signal ?? AbortSignal.timeout(45000), headers: {Authorization: `Bearer ${data.session.access_token}`},
  });
}

function PreviewWidget({
  scopeCompanyId,
  scopeChannelId,
  lang,
  mode,
  theme,
  primary,
  title,
  launcherIcon,
  placeholder,
  open,
  onOpenChange,
  onSwitchToOrdinary,
}: {
  scopeCompanyId: string;
  scopeChannelId: string;
  lang: Lang;
  mode: PreviewMode;
  theme: WidgetTheme;
  primary: string;
  title: string;
  launcherIcon: WidgetLauncherIcon;
  placeholder: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSwitchToOrdinary?: () => void;
}) {
  const c = COPY[lang];
  const [messages, setMessages] = useState<PreviewMessage[]>([]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [uploadNotice, setUploadNotice] = useState(false);
  useEffect(() => { setUploadNotice(false); }, [mode,scopeCompanyId,scopeChannelId,open]);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<LiveAiHistoryItem[]>([]);
  const { user } = useAuth();
  const storageKey = user && scopeCompanyId && scopeChannelId
    ? `widget_live_test:${user.id}:${scopeCompanyId}:${scopeChannelId}` : null;
  const [testConversationId, setTestConversationId] = useState<string | null>(null);
  const [scopeVerified, setScopeReady] = useState(false);
  const [admittedScope, setAdmittedScope] = useState<string | null>(null);
  const scopeReady = scopeVerified && admittedScope === storageKey;
  const [admissionLoading, setAdmissionLoading] = useState(false);
  const admissionRequest = useRef(0);
  const historyRequest = useRef(0);
  const currentScope = useRef(storageKey);
  currentScope.current = storageKey;
  const [runtimeReady, setRuntimeReady] = useState(false);
  const [runtimeReason, setRuntimeReason] = useState<string | null>(null);
  const [scopeFailure, setScopeFailure] = useState<string | null>(null);
  const [executionFailure, setExecutionFailure] = useState<string | null>(null);
  const [conversationClosed, setConversationClosed] = useState(false);
  const [conversationReadOnly, setConversationReadOnly] = useState(false);
  const [conversationReadOnlyReason, setConversationReadOnlyReason] = useState<string | null>(null);
  const [conversationVerified, setConversationVerified] = useState(false);
  const [executionReady, setExecutionReady] = useState(false);
  const [originalPreviewMode, setOriginalPreviewMode] = useState(false);
  const [authorizedPreviewAvailable, setAuthorizedPreviewAvailable] = useState(false);
  const [remoteReady, setRemoteReady] = useState(false);
  const [liveFailure, setLiveFailure] = useState<string | null>(null);
  const [historyFailure, setHistoryFailure] = useState(false);
  const [conversationFailure, setConversationFailure] = useState(false);
  const [pollRevision, setPollRevision] = useState(0);
  const pendingSend = useRef<{id: string; text: string} | null>(null);

  const [queue, setQueue] = useState<{queue_position?: number | null; estimated_wait_minutes?: number | null; estimate_deadline?: string | null; server_now?: string | null} | null>(null);
  const [clock, setClock] = useState(Date.now());
  const [queueClockOffset, setQueueClockOffset] = useState(0);
  const applyQueue = (snapshot: typeof queue) => {
    setQueue(snapshot);
    const serverNow = Date.parse(snapshot?.server_now ?? "");
    setQueueClockOffset(Number.isFinite(serverNow) ? serverNow - Date.now() : 0);
  };
  const [historyLoading, setHistoryLoading] = useState(false);
  const actionAreaRef = useRef<HTMLDivElement | null>(null);
  const conversationEpoch = useRef(0);
  // Retry a failed history switch against the SELECTED ticket, not the prior ticket.
  // This client-only hint grants no permission and never dispatches a message.
  const failedReadbackTarget = useRef<string | null>(null);
  const replyInFlight = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composing = useRef(false);
  const emojiCaret = useRef<number | null>(null);
  const [humanState, setHumanState] = useState<
    "none" | "waiting" | "assigned"
  >("none");
  // Scope admission controls Send, not harmless local draft composition.
  const inputEditable = mode === "live"
    ? Boolean(storageKey) && !conversationClosed && !conversationReadOnly && !pendingSend.current && !replyInFlight.current
    : !typing && humanState === "none";
  const draftKey = storageKey ? `${storageKey}:draft:${testConversationId ?? "new"}` : null;
  const readDraft = (conversationId: string | null) => {
    if (!storageKey) return "";
    try { return (window.localStorage.getItem(`${storageKey}:draft:${conversationId ?? "new"}`) ?? "").slice(0, 500); }
    catch { return ""; }
  };
  const updateInput = (value: string) => {
    setInput(value);
    if (mode === "live" && draftKey) {
      try {
        if (value) window.localStorage.setItem(draftKey, value);
        else window.localStorage.removeItem(draftKey);
      } catch { /* Storage restrictions must not prevent local typing. */ }
    }
  };
  useEffect(() => {
    if (emojiCaret.current === null) return;
    inputRef.current?.focus();
    inputRef.current?.setSelectionRange(emojiCaret.current, emojiCaret.current);
    emojiCaret.current = null;
  }, [input, emojiOpen]);
  useEffect(() => {
    if (mode !== "live" || humanState !== "waiting") return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [mode, humanState]);
  const simulationTimer =
    useRef<ReturnType<typeof setTimeout> | null>(null);
  const handoffTimer =
    useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (simulationTimer.current) {
        clearTimeout(simulationTimer.current);
      }
      if (handoffTimer.current) {
        clearTimeout(handoffTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    conversationEpoch.current += 1;
    replyInFlight.current = false;
    composing.current = false;
    setInput(mode === "live" ? pendingSend.current?.text ?? readDraft(testConversationId) : "");
    setTyping(false);
    setHumanState("none");
    setHistoryOpen(false);
    setMenuOpen(false);
    setEmojiOpen(false);
    if (mode === "simulation") {
      setMessages([]);
    }
    if (simulationTimer.current) {
      clearTimeout(simulationTimer.current);
      simulationTimer.current = null;
    }
    if (handoffTimer.current) {
      clearTimeout(handoffTimer.current);
      handoffTimer.current = null;
    }
  }, [mode]);

  useEffect(() => {
    conversationEpoch.current += 1;
    replyInFlight.current = false;
    setMessages([]);
    setHistory([]);
    failedReadbackTarget.current = null;
    setScopeReady(false);
    setRuntimeReady(false);
    setScopeFailure(null);
    setExecutionFailure(null);
    setConversationClosed(false);
    setConversationReadOnly(false);
    setConversationReadOnlyReason(null);
    setConversationVerified(false);
    composing.current = false;
    emojiCaret.current = null;
    setExecutionReady(false);
    setOriginalPreviewMode(false);
    setAuthorizedPreviewAvailable(false);
    setRemoteReady(false);
    setHistoryFailure(false);
    setConversationFailure(false);
    setHistoryLoading(false);
    setTyping(false);
    setHumanState("none");
    setLiveFailure(null);
    const restoredConversationId = storageKey ? window.localStorage.getItem(storageKey) : null;
    setTestConversationId(restoredConversationId);
    pendingSend.current = null;
    if (storageKey) {
      try {
        const saved = JSON.parse(window.localStorage.getItem(storageKey + ":pending") ?? "null");
        if (saved && typeof saved.id === "string" && typeof saved.text === "string") pendingSend.current = saved;
      } catch { window.localStorage.removeItem(storageKey + ":pending"); }
    }
    setInput(pendingSend.current?.text ?? readDraft(restoredConversationId));
    return () => { conversationEpoch.current += 1; };
  }, [storageKey]);

  const applyServerMessages = (rows: LiveAiMessage[] | undefined) => {
    if (!Array.isArray(rows)) return;
    const mapped: PreviewMessage[] = rows.map((row) => ({
        id: row.id,
        role: row.role,
        content: row.content,
        humanSupportOffer: hasTrustedHumanSupportOffer(row.role, row.metadata),
        meta:
          row.role === "agent" ? (lang === "zh" ? "真人客服" : "Human agent") : row.role === "system" ? "System" :
          row.role === "assistant" && row.metadata
            ? [
                widgetResponseStatus(row.metadata),
                typeof row.metadata.model === "string" ? row.metadata.model : null,
                typeof row.metadata.full_content_evidence_count === "number"
                  ? `${row.metadata.full_content_evidence_count} full-content evidence`
                  : null,
              ].filter(Boolean).join(" · ")
            : undefined,
      }));
    setMessages((previous) => mergeWidgetMessages(previous, mapped));
  };

  const loadLiveConversation = async (conversationId: string, switching = false, signal?: AbortSignal, authorized = false) => {
    if (!switching && failedReadbackTarget.current && failedReadbackTarget.current !== conversationId) return;
    if (authorized && (pendingSend.current || replyInFlight.current || !scopeReady || !runtimeReady || !executionReady)) return;
    if (switching) {
      failedReadbackTarget.current = authorized ? null : conversationId;
      setConversationVerified(false);
      setConversationReadOnly(true);
      setConversationReadOnlyReason(null);
      setConversationFailure(false);
    }
    const epoch = switching ? ++conversationEpoch.current : conversationEpoch.current;
    let result;
    try { result = await invokeLiveWidget(authorized ? {action:"open_authorized"} : { action: "load", test_conversation_id: conversationId }, signal); }
    catch {
      if (epoch === conversationEpoch.current && !signal?.aborted) setConversationFailure(true);
      return;
    }
    const { data, error } = result;
    if (epoch !== conversationEpoch.current || signal?.aborted) return;
    if (error || !data || data.success !== true || (authorized
      ? !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(data.conversation_id ?? "") || data.read_only !== false
      : data.conversation_id !== conversationId)) {
      setConversationFailure(true);
      return;
    }
    if (switching) {
      setMessages([]);
      setInput(pendingSend.current?.text ?? readDraft(data.conversation_id));
      setTyping(false);
      replyInFlight.current = false;
    }
    failedReadbackTarget.current = null;
    setConversationFailure(false);
    if (switching) setPollRevision(value => value + 1);
    setTestConversationId(data.conversation_id);
    setConversationClosed(["resolved", "closed"].includes(String(data.conversation_status ?? "")));
    setConversationReadOnly(data.read_only === true);
    setConversationReadOnlyReason(typeof data.read_only_reason === "string" ? data.read_only_reason : null);
    setConversationVerified(true);
    if (storageKey) window.localStorage.setItem(storageKey, data.conversation_id);
    const underHumanControl =
      data.human_control === true ||
      ["pending", "transferred", "human_needed", "human_control"].includes(String(data.conversation_status ?? "")) ||
      Boolean(data.assigned_agent_id);
    setHumanState(underHumanControl ? (data.assigned_agent_id ? "assigned" : "waiting") : "none");
    if (pendingSend.current && deliveryConfirmedByReadback(data.messages ?? [], pendingSend.current.id, underHumanControl)) {
      pendingSend.current = null;
      if (storageKey) window.localStorage.removeItem(storageKey + ":pending");
      setLiveFailure(null);
    }
    applyServerMessages(data.messages);
    applyQueue(data.human_support ?? null);
    if (!replyInFlight.current) setTyping(data.ai_generating === true);
    return { humanControl: underHumanControl };
  };

  const loadLiveReadiness = async (signal?: AbortSignal) => {
    const request = ++admissionRequest.current;
    if (!storageKey) return;
    setAdmissionLoading(true);
    setScopeReady(false);
    setRuntimeReady(false);
    try {
      const { data, error } = await invokeLiveWidget({ action: "readiness" }, signal);
      if (request !== admissionRequest.current || currentScope.current !== storageKey || signal?.aborted) return;
      const ready = !error && data?.success === true && data.admission_action === "readiness" && data.isolation_ready === true && data.company_id === scopeCompanyId && data.channel_id === scopeChannelId;
      let reason: string | null = null;
      if (error) {
        const status = error?.context?.status;
        reason = Number.isInteger(status) && status >= 400 && status < 600
          ? `HTTP ${status}` : "scope_lookup_failed";
      } else if (data?.success !== true) reason = "scope_lookup_failed";
      else if (data.isolation_ready !== true) reason = "isolated_scope_unavailable";
      else if (data.company_id !== scopeCompanyId || data.channel_id !== scopeChannelId) reason = "selected_scope_mismatch";
      setScopeFailure(reason);
      const executionCode = data?.execution_failure?.code;
      setExecutionFailure(ready && ["ORIGINAL_PREVIEW_AUTHORIZATION_REQUIRED", "ORIGINAL_PREVIEW_PROVIDER_DENIED", "UAT_AUTHORIZATION_ABSENT", "UAT_SOURCE_OR_RUN_DENIED", "UAT_DEPENDENCY_MISSING", "UAT_ADMISSION_DENIED", "UAT_REMOTE_BOUND_UNVERIFIED", "UAT_SCOPE_DENIED", "UAT_ISOLATION_DENIED"].includes(executionCode) ? executionCode : null);
      setAdmittedScope(storageKey);
      setScopeReady(ready);
      setRuntimeReady(ready && verifiedWidgetRuntime(data,user?.id));
      setRuntimeReason(ready ? widgetRuntimeBlockReason(data,user?.id) : null);
      setExecutionReady(ready && data?.execution_ready === true);
      setOriginalPreviewMode(ready && verifiedWidgetRuntime(data,user?.id) && ["authenticated_admin_preview","authenticated_managed_preview"].includes(String(data?.execution_class)));
      setAuthorizedPreviewAvailable(ready && verifiedWidgetRuntime(data,user?.id) && data?.execution_ready === true && data?.authorized_preview_available === true);
      setRemoteReady(ready && data?.remote_ready === true);
    } catch {
      if (request === admissionRequest.current && currentScope.current === storageKey && !signal?.aborted) {
        setScopeReady(false);
        setRuntimeReady(false);
        setScopeFailure("scope_lookup_failed");
        setExecutionFailure(null);
        setExecutionReady(false);
        setOriginalPreviewMode(false);
        setAuthorizedPreviewAvailable(false);
        setRemoteReady(false);
      }
    } finally {
      if (request === admissionRequest.current && currentScope.current === storageKey && !signal?.aborted) setAdmissionLoading(false);
    }
  };

  const loadLiveHistory = async () => {
    if (!storageKey) return;
    const request = ++historyRequest.current;
    setHistoryLoading(true);
    try {
      const {data,error} = await invokeLiveWidget({action:"history"});
      if (request !== historyRequest.current || currentScope.current !== storageKey) return;
      const valid = !error && data?.success === true && data.isolation_ready === true &&
        data.company_id === scopeCompanyId && data.channel_id === scopeChannelId &&
        verifiedWidgetRuntime(data,user?.id) && Array.isArray(data.history);
      setHistoryFailure(!valid);
      if (valid) setHistory(data.history as LiveAiHistoryItem[]);
    } catch {
      if (request === historyRequest.current && currentScope.current === storageKey) setHistoryFailure(true);
    } finally {
      if (request === historyRequest.current && currentScope.current === storageKey) setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (mode !== "live" || !testConversationId || !storageKey) return;
    let active = true;
    let inFlight = false;
    let pending = false;
    let failures = 0;
    const controller = new AbortController();
    // Realtime is only an invalidation hint. The existing authenticated
    // endpoint rechecks actor/tenant/ticket before anything reaches the UI.
    const poll = async () => {
      if (!active || failures >= 3 || currentScope.current !== storageKey || document.hidden ||
          failedReadbackTarget.current && failedReadbackTarget.current !== testConversationId) return;
      pending = true;
      if (inFlight) return;
      inFlight = true;
      try {
        while (pending && active && currentScope.current === storageKey && !document.hidden) {
          pending = false;
          const result = await loadLiveConversation(testConversationId, false,
            AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]));
          if (!active) return;
          failures = result ? 0 : failures + 1;
          if (failures >= 3) { setConversationFailure(true); pending = false; }
        }
      } catch {
        if (active) setConversationFailure(true);
        pending = false;
      } finally { inFlight = false; }
    };
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let disconnects = 0;
    let subscription = 0;
    const connect = (): ReturnType<typeof supabase.channel> => {
      const current = ++subscription;
      return supabase.channel(`widget-live-events-${testConversationId}`)
      .on("postgres_changes", {event:"*", schema:"public", table:"messages",
        filter:`conversation_id=eq.${testConversationId}`}, () => { void poll(); })
      .on("postgres_changes", {event:"UPDATE", schema:"public", table:"conversations",
        filter:`id=eq.${testConversationId}`}, () => { void poll(); })
      .subscribe(status => {
        if (!active || current !== subscription) return;
        // A subscribed snapshot closes the initial-load/subscribe race and
        // reconciles a real reconnect, never an every-N-seconds history read.
        if (status === "SUBSCRIBED") { disconnects = 0; failures = 0; void poll(); }
        if (status === "TIMED_OUT" || status === "CHANNEL_ERROR" || status === "CLOSED")
          setConversationFailure(true);
        if (status === "CLOSED" && ++disconnects <= 5) {
          subscription++;
          reconnect = setTimeout(() => {
            if (active && currentScope.current === storageKey) changes = connect();
          }, 1000 * 2 ** (disconnects - 1));
        }
      });
    };
    let changes = connect();
    const resume = () => { if (!document.hidden) { failures = 0; void poll(); } };
    document.addEventListener("visibilitychange", resume);
    void poll();
    return () => {
      active = false; pending = false; controller.abort();
      clearTimeout(reconnect);
      document.removeEventListener("visibilitychange", resume);
      void supabase.removeChannel(changes);
    };
  }, [mode, testConversationId, storageKey, pollRevision]);

  useEffect(() => {
    if (mode !== "live") return;
    const controller = new AbortController();
    setHistory([]);
    setHistoryFailure(false);
    setHistoryLoading(false);
    void loadLiveReadiness(controller.signal);
    return () => { controller.abort(); admissionRequest.current += 1; historyRequest.current += 1; };
  }, [mode, storageKey]);

  useEffect(() => {
    const closeOutside = (event: MouseEvent | PointerEvent) => {
      const node = event.target;
      if (
        node instanceof Node &&
        actionAreaRef.current?.contains(node)
      ) {
        return;
      }
      setMenuOpen(false);
      setEmojiOpen(false);
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      setEmojiOpen(false);
    };

    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("contextmenu", closeOutside);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("contextmenu", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  const requestHumanSimulation = () => {
    if (mode !== "simulation" || humanState !== "none") return;

    setHumanState("waiting");
    setMessages((value) => [
      ...value,
      {
        id: `system-handoff-${Date.now()}`,
        role: "assistant",
        content:
          lang === "zh"
            ? "已模擬提出轉真人要求。"
            : "Human support request simulated.",
      },
    ]);

    handoffTimer.current = setTimeout(() => {
      setHumanState("assigned");
      handoffTimer.current = null;
    }, 1200);
  };

  const appendLiveFailure = (text: string, _detail: string) => {
    if (text) updateInput(text);
    setLiveFailure(lang === "zh" ? "未能確認傳送結果。請重新讀取對話核實；結果未明前不會再次發送。" : "Delivery could not be confirmed. Refresh the conversation to reconcile it; it will not be sent again while the outcome is unknown.");
  };

  const runLiveAi = async (text: string) => {
    if (!storageKey || !scopeReady || !runtimeReady || conversationClosed || conversationReadOnly || (testConversationId && !conversationVerified)) return;
    if (pendingSend.current) {
      setInput(pendingSend.current.text);
      setLiveFailure(lang === "zh" ? "上一則訊息結果未明，請先重新讀取對話核實。" : "The previous delivery is unresolved. Refresh the conversation to reconcile it first.");
      return;
    }
    const pending = pendingSend.current ?? {id: crypto.randomUUID(), text};
    pendingSend.current = pending;
    window.localStorage.setItem(storageKey + ":pending", JSON.stringify(pending));
    setLiveFailure(null);
    const epoch = conversationEpoch.current;
    replyInFlight.current = true;
    setTyping(true);

    try {
      const { data, error } = await invokeLiveWidget({
            action: originalPreviewMode ? "original_preview_send" : "send",
            client_message_id: pending.id,
            query: text,
            ...(testConversationId
              ? { test_conversation_id: testConversationId }
              : {}),
      });

      if (epoch !== conversationEpoch.current) return;
      let payload = (data ?? null) as LiveAiResponse | LiveAiFailure | null;
      if (!payload && error && "context" in error && error.context instanceof Response) {
        payload = await error.context.clone().json().catch(() => null);
        if (epoch !== conversationEpoch.current) return;
      }
      if (isBusinessAdmissionFailure(payload)) {
        // This rejection is before persistence. No replay or model-admission bypass.
        pendingSend.current = null;
        window.localStorage.removeItem(storageKey + ":pending");
        updateInput(text);
        setLiveFailure(lang === "zh" ? "此商業查詢尚未獲准執行；訊息未發送。你仍可詢問 AI 身份、確認在場或明確要求真人客服。" : "This business query is not admitted and was not sent. You can still ask about AI identity or presence, or explicitly request human support.");
        return;
      }

      if (
        error ||
        !payload ||
        payload.success !== true
      ) {
        if (testConversationId) {
          await loadLiveConversation(testConversationId);
          if (epoch !== conversationEpoch.current) return;
        }
        appendLiveFailure(
          text,
          safeLiveError(
            error,
            payload as LiveAiFailure | null,
          ),
        );
        return;
      }

      const result = payload as LiveAiResponse;
      const receipt = result.delivery_receipt;
      if (!receipt || receipt.persisted !== true || receipt.client_message_id !== pending.id || receipt.conversation_id !== result.conversation_id || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(receipt.visitor_message_id) || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(result.conversation_id)) {
        appendLiveFailure(text,"persistence_receipt_unverified"); return;
      }
      setTestConversationId(result.conversation_id);
      setConversationClosed(["resolved", "closed"].includes(String(result.conversation_status ?? "")));
      setConversationVerified(true);
      window.localStorage.setItem(storageKey, result.conversation_id);
      window.localStorage.removeItem(storageKey + ":pending");
      pendingSend.current = null;
      setLiveFailure(null);
      const underHumanControl =
        result.human_control === true ||
        ["pending", "transferred", "human_needed", "human_control"].includes(String(result.conversation_status ?? "")) ||
        Boolean(result.assigned_agent_id) || result.handoff_persisted === true;
      setHumanState(underHumanControl ? (result.assigned_agent_id ? "assigned" : "waiting") : "none");
      applyServerMessages(result.messages);
      applyQueue((result as LiveAiResponse & {human_support?: typeof queue}).human_support ?? null);
      void loadLiveHistory();
    } catch (error) {
      if (epoch !== conversationEpoch.current) return;
      appendLiveFailure(
        text,
        safeLiveError(error, null),
      );
    } finally {
      if (epoch === conversationEpoch.current) {
        replyInFlight.current = false;
        setTyping(false);
      }
    }
  };

  const runSimulation = (text: string) => {
    if (/(human|agent|真人|人工|客服)/i.test(text)) {
      requestHumanSimulation();
      return;
    }

    setTyping(true);
    simulationTimer.current = setTimeout(() => {
      setMessages((value) => [
        ...value,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: c.reply,
          meta: "UI Simulation",
        },
      ]);
      setTyping(false);
      simulationTimer.current = null;
    }, 650);
  };

  const sendBlockReason = mode === "live" ? widgetSendBlockReason({
    actorScoped: Boolean(storageKey), closed: conversationClosed || conversationReadOnly, pending: Boolean(pendingSend.current),
    inFlight: replyInFlight.current, scopeReady, runtimeReady, runtimeReason, conversationId: testConversationId,
    conversationVerified, input,
  }) : null;
  const reconcilePending = async () => {
    const pending = pendingSend.current;
    if (!pending || !scopeReady || !runtimeReady || testConversationId) return;
    const epoch = conversationEpoch.current;
    try {
      const { data, error } = await invokeLiveWidget({ action: "reconcile", client_message_id: pending.id });
      if (epoch !== conversationEpoch.current || pendingSend.current?.id !== pending.id) return;
      if (error || data?.success !== true || data.reconciled_client_message_id !== pending.id || typeof data.conversation_id !== "string") {
        appendLiveFailure(pending.text, "reconciliation_unverified"); return;
      }
      await loadLiveConversation(data.conversation_id, true);
    } catch { if (epoch === conversationEpoch.current) appendLiveFailure(pending.text, "reconciliation_unverified"); }
  };

  const send = () => {
    if (!inputEditable || composing.current || !input.trim() || (mode === "live" && Boolean(sendBlockReason))) return;

    const text = input.trim();
    updateInput("");

    if (mode === "live") {
      void runLiveAi(text);
      return;
    }

    setMessages((value) => [
      ...value,
      {
        id: `v-${Date.now()}`,
        role: "visitor",
        content: text,
      },
    ]);
    runSimulation(text);
  };

  const startNewConversation = () => {
    if (mode === "live" && pendingSend.current) { appendLiveFailure("", "unresolved_delivery"); return; }
    conversationEpoch.current += 1;
    replyInFlight.current = false;
    if (mode === "live") {
      failedReadbackTarget.current = null;
      setTestConversationId(null);
      setConversationClosed(false);
      setConversationReadOnly(false);
    setConversationReadOnlyReason(null);
      setConversationVerified(false);
      if (storageKey) {
        try { window.localStorage.removeItem(`${storageKey}:draft:new`); } catch { /* Local-only draft cleanup. */ }
      }
      if (storageKey) { window.localStorage.removeItem(storageKey); window.localStorage.removeItem(storageKey + ":pending"); }
      pendingSend.current = null;
      setLiveFailure(null);
      setConversationFailure(false);
      setMessages([]);
      setInput("");
      setTyping(false);
      setHumanState("none");
      setHistoryOpen(false);
      setMenuOpen(false);
      setEmojiOpen(false);
      void loadLiveReadiness();
      return;
    }

    setMessages([]);
    setInput("");
    setTyping(false);
    setHumanState("none");
    setHistoryOpen(false);
    setMenuOpen(false);
    setEmojiOpen(false);
  };

  const chat = (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div
        className={
          theme === "classic"
            ? "flex items-center justify-between px-4 py-3 text-sm font-semibold text-white"
            : "flex min-h-14 items-center justify-between border-b bg-white px-4 py-3 text-sm font-semibold"
        }
        style={
          theme === "classic"
            ? { background: primary }
            : undefined
        }
      >
        <div className="min-w-0">
          <div>{title}</div>
          <div
            className={
              theme === "classic"
                ? "text-[10px] font-normal opacity-80"
                : "text-[10px] font-normal text-muted-foreground"
            }
          >
            {mode === "live"
              ? "Live AI Test · Scoped retrieval"
              : "UI Simulation"}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (!historyOpen && mode === "live") void loadLiveHistory();
              setHistoryOpen((value) => !value);
            }}
            className="rounded p-2 opacity-70 hover:bg-black/5 hover:opacity-100"
            aria-label="Conversation History"
            title="Conversation History"
          >
            <History className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={startNewConversation}
            className="rounded p-2 opacity-70 hover:bg-black/5 hover:opacity-100"
            aria-label="New Conversation"
            title={
              mode === "live"
                ? "Start a new persistent Live AI Test conversation"
                : "Start new simulated conversation"
            }
          >
            +
          </button>
        </div>

        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="rounded px-2 py-1 text-lg opacity-60 hover:opacity-100"
          aria-label="Close widget preview"
        >
          ×
        </button>
      </div>

      {mode === "live" && humanState === "waiting" && queue && (
        <div className="border-b bg-amber-50 px-4 py-2 text-xs" aria-live="polite">
          {lang === "zh" ? "排隊位置" : "Queue position"}: {queue.queue_position ?? "—"}
          {" · "}{lang === "zh" ? "預計等候分鐘" : "Estimated minutes"}: {queue.estimated_wait_minutes ?? "—"}
          {queue.estimate_deadline && Number.isFinite(Date.parse(queue.estimate_deadline)) && <> · {Math.max(0, Math.ceil((Date.parse(queue.estimate_deadline) - clock - queueClockOffset) / 1000))}s</>}
        </div>
      )}
      {humanState !== "none" && (
        <div
          className={
            humanState === "waiting"
              ? "border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800"
              : "border-b border-violet-200 bg-violet-50 px-4 py-2 text-xs text-violet-800"
          }
        >
          {humanState === "waiting"
            ? lang === "zh"
              ? mode === "live"
                ? "此對話已轉交真人客服，AI 回覆已暫停。客服接手後會在同一對話繼續回覆。"
                : "正在模擬等待真人客服…"
              : mode === "live"
                ? "This conversation has been handed to human support. AI replies are paused until an agent takes over in this same chat."
                : "Simulating wait for a human agent…"
            : lang === "zh"
              ? mode === "live"
                ? "已指派真人客服，尚未代表已接聽；AI 回覆暫停。"
                : "已模擬真人客服接手；AI 回覆暫停。"
              : mode === "live"
                ? "A human agent is assigned; this does not confirm they have answered. AI replies are paused."
                : "Human agent simulated as connected; AI replies are paused."}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto bg-white p-4">
        {messages.length === 0 && (
          <div className="my-auto px-6 text-center text-xs leading-6 text-slate-400">
            {mode === "live"
              ? lang === "zh"
                ? "輸入真實客戶問題。此 Live AI Test 對話會被保存，換頁後仍存在，並以 test data 顯示於 AI Chatbot Inbox。"
                : "Ask a real customer question. This test conversation is saved, survives page changes, and appears in the AI Chatbot Inbox as test data."
              : lang === "zh"
                ? "輸入訊息測試 Widget UI；輸入「真人客服」可測試 handoff UI。"
                : "Type a message to test Widget UI. Type “human agent” to test handoff UI."}
          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id}
            data-message-id={message.id}
            className={
              message.role === "visitor"
                ? "ml-auto max-w-[82%] rounded-2xl rounded-br-md px-3 py-2 text-sm text-white"
                : message.isError
                  ? "max-w-[82%] rounded-2xl rounded-bl-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
                  : "max-w-[82%] rounded-2xl rounded-bl-md border bg-slate-50 px-3 py-2 text-sm"
            }
            style={
              message.role === "visitor"
                ? { background: primary }
                : undefined
            }
          >
            {message.role === "visitor" || message.role === "system" ? (
              <div className="whitespace-pre-wrap break-words">{message.content}</div>
            ) : (
              <SafeWidgetMessageContent content={message.content} />
            )}
            {mode === "live" && message.role === "assistant" && message.humanSupportOffer && (
              <button type="button" aria-label={lang === "zh" ? "轉真人客服" : "Talk to human support"}
                className="mt-2 block text-xs font-medium text-blue-700 underline disabled:cursor-not-allowed disabled:text-slate-400"
                disabled={!inputEditable || !scopeReady || !runtimeReady || !testConversationId ||
                  !conversationVerified || humanState !== "none" || Boolean(pendingSend.current) || replyInFlight.current}
                onClick={() => {
                  // No automatic transfer or duplicate send: the existing
                  // authenticated visitor R1 path rechecks live Ticket control.
                  if (!inputEditable || !scopeReady || !runtimeReady || !testConversationId ||
                      !conversationVerified || humanState !== "none" || pendingSend.current || replyInFlight.current) return;
                  void runLiveAi(lang === "zh" ? "請轉真人客服" : "Please connect me to human support");
                }}>{lang === "zh" ? "轉真人客服" : "Talk to human support"}</button>
            )}
            {message.meta && (
              <div
                className={
                  message.isError
                    ? "mt-1 text-[10px] text-red-600"
                    : "mt-1 text-[10px] text-slate-400"
                }
              >
                {message.meta}
              </div>
            )}
          </div>
        ))}

        {typing && (
          <div className="flex max-w-[82%] items-center gap-2 rounded-2xl rounded-bl-md border bg-slate-50 px-3 py-2 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {mode === "live"
              ? "Waiting for the server response…"
              : "Typing…"}
          </div>
        )}
      </div>

      <div className="border-t bg-white p-3">
        {mode === "live" && scopeReady && runtimeReady && executionReady && authorizedPreviewAvailable && (
          <button type="button" className="mb-2 text-xs underline" disabled={typing || Boolean(pendingSend.current)} onClick={() => void loadLiveConversation("",true,undefined,true)}>
            {lang === "zh" ? "開啟已授權 AI 對話" : "Open authorized AI conversation"}
          </button>
        )}
        {mode === "live" && conversationReadOnlyReason === "synthetic_uat_start_new_original_preview" && <p role="status" className="mb-2 text-xs text-amber-800">{lang === "zh" ? "此 Synthetic UAT 對話保留原租約規則。請按「新對話」使用已授權的原 AI Preview。" : "This Synthetic UAT conversation retains its lease rules. Select New Conversation to use your authorized original AI Preview."}</p>}
        {mode === "live" && scopeReady && runtimeReady && (!executionReady || !remoteReady) && (
          <p role="status" className="mb-2 text-xs text-amber-800">
            {lang === "zh"
              ? (!executionReady ? "AI 測試執行尚未啟用，暫不能產生商業問題回覆。歷史對話仍可查看；真人請求按既有流程處理，尚未代表已轉交。" : "模型執行已配置；遠端 KB 查詢尚未獲准。這不代表 KB 沒有資料。")
              : (!executionReady ? "AI test execution is not activated for business replies. History remains available; human requests use the existing process and are not yet transfers." : "Model execution is configured; remote KB queries are not yet authorized. This does not mean the KB has no matching information.")}
            {executionFailure && <span className="block">{executionFailure}</span>}
          </p>
        )}
        {mode === "live" && !scopeReady && (
          <div className="mb-2 text-xs text-slate-500">
            <p role={admissionLoading ? "status" : "alert"}>
              {admissionLoading
                ? (lang === "zh" ? "正在核實隔離測試範圍；KB 存取尚未確認。" : "Verifying isolated test scope; KB access is not yet confirmed.")
                : (lang === "zh" ? "暫時無法連接此測試 channel。請選擇獲准使用的 channel，或請管理員核對設定。KB 存取尚未確認。" : "This test channel is unavailable. Select an authorized channel or ask an administrator to check its settings. KB access is not yet confirmed.")}
            </p>
            {!admissionLoading && scopeFailure && <p role="status">{scopeFailure === "isolated_scope_unavailable"
              ? (lang === "zh" ? "目前帳戶沒有此 C3 隔離測試範圍；這不代表沒有自己公司的 Widget 權限。" : "C3 isolated test scope is not available for this account. This does not deny access to your own company's ordinary Widget.")
              : scopeFailure === "selected_scope_mismatch"
              ? (lang === "zh" ? "所選公司／channel 與伺服器核實的測試範圍不一致；傳送已阻擋。" : "The selected company/channel does not match the server-verified test scope. Sending is blocked.")
              : scopeFailure === "HTTP 401"
              ? (lang === "zh" ? "HTTP 401：伺服器未能核實目前登入；請使用正常登入流程。" : "HTTP 401: the server could not authenticate this session. Use normal sign-in.")
              : scopeFailure === "HTTP 403"
              ? (lang === "zh" ? "HTTP 403：伺服器拒絕此測試要求；請核對目前帳戶、角色及 Origin。" : "HTTP 403: the server denied this test request. Check the current account, role and Origin.")
              : scopeFailure === "HTTP 409"
              ? (lang === "zh" ? "HTTP 409：測試範圍發生衝突；尚未獲准傳送。" : "HTTP 409: test scope conflict. Sending is not authorized.")
              : scopeFailure === "HTTP 503"
              ? (lang === "zh" ? "HTTP 503：測試 scope／channel 服務未就緒；這不是未登入的證據。" : "HTTP 503: test scope/channel service is not ready. This is not proof of being signed out.")
              : (lang === "zh" ? "未能核實測試連線；尚未獲准傳送。" : "Test connection could not be verified. Sending is not authorized.")}</p>}
            <p>{lang === "zh" ? "你可以先在本機編寫草稿；完成 channel 核實前不能傳送。" : "You can compose a local draft. Sending stays unavailable until this channel is verified."}</p>
            {!admissionLoading && scopeFailure === "isolated_scope_unavailable" && onSwitchToOrdinary && <div role="status"><button type="button" className="font-medium underline text-blue-700" onClick={onSwitchToOrdinary}>{lang === "zh" ? "改用自己公司的普通 Widget（受控測試）" : "Switch to my company\'s Ordinary Widget (control-only)"}</button><p>{lang === "zh" ? "這個帳戶沒有 C3 隔離測試權限；普通 Widget 只能測試指定控制句。" : "This account has no C3 test scope. Ordinary Preview supports only four controlled messages, not real AI/KB quality tests."}</p></div>}
            {!admissionLoading && storageKey && <button type="button" className="mt-1 underline" onClick={() => void loadLiveReadiness()}>{lang === "zh" ? "重試連線" : "Retry connection"}</button>}
          </div>
        )}
        {mode === "live" && scopeReady && !runtimeReady && <p role="alert" className="mb-2 text-xs text-amber-800">{lang === "zh" ? "目前後端未證實支援受控傳送契約；歷史可讀、草稿可編輯，但不會傳送或執行商業 AI。這不代表發布版前端過時。" : "The backend has not proven the controlled-send contract. History and local drafts remain available; sending and business AI are blocked. This does not establish a stale published frontend."}</p>}
        {mode === "live" && <details className="mb-2 text-xs"><summary>{lang === "zh" ? "傳送狀態" : "Send status"}</summary><output data-widget-send-state={sendBlockReason ?? "ready"}>{sendBlockReason ?? "ready"}</output><div>scopeReady={String(scopeReady)} · runtimeReady={String(runtimeReady)} · executionReady={runtimeReady ? String(executionReady) : "unverified"} · remoteReady={runtimeReady ? String(remoteReady) : "unverified"} · pending={String(Boolean(pendingSend.current))} · conversationVerified={String(conversationVerified)}</div></details>}
        {mode === "live" && pendingSend.current && !testConversationId && <div role="alert" className="mb-2 text-xs">{lang === "zh" ? "上一則訊息結果未明；只可查核原訊息，不會重送或另開對話。" : "The previous outcome is unknown. Check the original message; it will not be resent or replaced with a new conversation."}<button type="button" disabled={!scopeReady || !runtimeReady} className="ml-1 underline" onClick={() => void reconcilePending()}>{lang === "zh" ? "核實原訊息送達" : "Check original delivery"}</button></div>}
        {mode === "live" && conversationReadOnly && conversationVerified && !conversationReadOnlyReason && <p role="status" className="mb-2 text-xs text-slate-500">{lang === "zh" ? "這是原有 Preview 的唯讀歷史對話，不能在此傳送訊息或執行 AI。" : "This original Preview conversation is read-only. Messages and AI execution are disabled for this archive."}</p>}

        {mode === "live" && conversationReadOnly && !conversationVerified && <p role="status" className="mb-2 text-xs text-slate-500">{lang === "zh" ? "原對話權限正在核實；尚未確認為歷史封存，傳送仍受保護。" : "Conversation verification pending; archive status is unconfirmed and sending remains blocked."}</p>}
        {mode === "live" && conversationReadOnly && conversationVerified && testConversationId && !conversationClosed && (
          <button type="button" className="mb-2 text-xs underline" disabled={!scopeReady || !runtimeReady || Boolean(pendingSend.current)}
            onClick={() => void loadLiveConversation(testConversationId, true)}>
            {lang === "zh" ? "重新核實原 Ticket（只讀查詢，不發送訊息）" : "Recheck original ticket (read-only, no send)"}
          </button>
        )}
        {mode === "live" && conversationClosed && !conversationReadOnly && (
          <p role="status" className="mb-2 text-xs text-slate-500">
            {lang === "zh" ? "此對話已結束；請使用「新對話」開始另一個問題。" : "This conversation is resolved. Use New Conversation to start another request."}
          </p>
        )}
        {mode === "live" && historyFailure && <p role="alert" className="mb-2 text-xs text-red-600">{lang === "zh" ? "歷史清單未能載入；這不代表沒有歷史對話。請重新開啟對話歷史重試。" : "History could not be loaded; this does not mean the history is empty. Reopen Conversation History to retry."}</p>}
        {mode === "live" && (conversationFailure || pendingSend.current) && testConversationId && (
          <div className="mb-2 text-xs text-red-600">
            {conversationFailure && <p role="alert">{lang === "zh" ? "對話讀取失敗，現有訊息已保留。" : "Conversation refresh failed. Existing messages are retained."}</p>}
            <button type="button" className="underline" onClick={() => {
              const selected = failedReadbackTarget.current;
              if (selected) {
                if (scopeReady && runtimeReady) void loadLiveConversation(selected, true);
                else void loadLiveReadiness();
              } else setPollRevision(value => value + 1);
            }}>{lang === "zh" ? "重新讀取對話" : "Refresh conversation"}</button>
          </div>
        )}
        {liveFailure && <p role="alert" className="mb-2 text-xs text-red-600">{liveFailure}</p>}
        {historyOpen && (
          <div className="mb-2 rounded-xl border bg-slate-50 p-2">
            <div className="mb-2 text-xs font-semibold">
              Conversation History
            </div>
            {mode === "live" && historyLoading ? (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading history…
              </div>
            ) : mode === "live" && historyFailure ? (
              <p role="alert" className="text-xs">{lang === "zh" ? "歷史清單讀取失敗，請重試連線。" : "History is unavailable. Retry the connection."}</p>
            ) : history.length === 0 ? (
              <div className="text-xs text-slate-400">
                {mode === "live" ? "No Live AI Test history yet." : "No preview history yet."}
              </div>
            ) : mode === "live" ? (
              history.map((session, index) => (
                <button
                  key={session.conversation_id}
                  type="button"
                  onClick={() => {
                    setHistoryOpen(false);
                    void loadLiveConversation(session.conversation_id, true);
                  }}
                  data-conversation-id={session.conversation_id}
                  aria-label={`${session.read_only ? "Preview archive" : "Live Test"} ${session.conversation_id}`}
                  title={session.conversation_id}
                  className={
                    session.conversation_id === testConversationId
                      ? "mb-1 block w-full rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-left text-xs"
                      : "mb-1 block w-full rounded-lg border bg-white px-3 py-2 text-left text-xs"
                  }
                >
                  <div className="font-medium">
                    {session.read_only ? "Preview archive" : "Live Test"} · {session.conversation_id.slice(0, 8)} · {session.message_count} messages{session.read_only ? " · Read-only" : ""}
                  </div>
                  <div className="mt-1 truncate text-[10px] text-slate-500">
                    {session.latest_preview}
                  </div>
                </button>
              ))
            ) : null}
          </div>
        )}

        {mode === "live" && (
          <div className="mb-2 flex items-start gap-2 rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2 text-[10px] leading-4 text-emerald-800">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Persistent Live AI Test: KB grounding requires verified retrieval; saved as test data and visible in Inbox; excluded from training.
          </div>
        )}

        <div
          ref={actionAreaRef}
          className="relative flex gap-2 rounded-xl border bg-white p-1"
        >
          <button
            type="button"
            onClick={() => {
              setEmojiOpen(false);
              setMenuOpen((value) => !value);
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-white"
            aria-label="More actions"
            title="More actions"
          >
            <Plus className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (!inputEditable || composing.current) return;
              setMenuOpen(false);
              setEmojiOpen((value) => !value);
            }}
            disabled={!inputEditable}
            onMouseDown={(e) => e.preventDefault()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white"
            aria-label="Emoji"
            title="Emoji"
          >
            <Smile className="h-4 w-4" />
          </button>

          {uploadNotice && !menuOpen && (
            <div role="status" className="absolute bottom-12 left-0 z-20 w-60 rounded-lg border bg-white p-3 text-xs shadow">
              {lang === "zh" ? "系統提示：預覽不會上載附件，請在嵌入網站測試。" :
                "System notice: Uploads are disabled in preview. Test attachments on the embedded website."}
              <button type="button" className="ml-2" aria-label={lang === "zh" ? "關閉提示" : "Dismiss notice"}
                onClick={() => setUploadNotice(false)}>×</button>
            </div>
          )}
          {menuOpen && (
            <div className="absolute bottom-12 left-0 z-20 w-56 rounded-xl border bg-white p-1 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setUploadNotice(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <Image className="h-4 w-4" />
                Image
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setUploadNotice(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <Video className="h-4 w-4" />
                Video
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setUploadNotice(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <Paperclip className="h-4 w-4" />
                File
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (mode === "simulation") {
                    requestHumanSimulation();
                  } else {
                    if (inputEditable && scopeReady && runtimeReady && (!testConversationId || conversationVerified) && humanState === "none") void runLiveAi(lang === "zh" ? "請轉真人客服" : "Please connect me to human support");
                  }
                }}
                disabled={
                  !inputEditable || humanState !== "none" || (mode === "live" && (!scopeReady || !runtimeReady || Boolean(testConversationId && !conversationVerified)))
                }
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:opacity-50"
              >
                <UserRound className="h-4 w-4" />
                Request Human Support
              </button>
            </div>
          )}

          {emojiOpen && inputEditable && (
            <div className="absolute bottom-12 left-10 z-20 grid w-64 grid-cols-8 gap-1 rounded-xl border bg-white p-2 shadow-xl">
              {PREVIEW_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    if (!inputEditable || composing.current) return;
                    const start = inputRef.current?.selectionStart ?? input.length;
                    const end = inputRef.current?.selectionEnd ?? input.length;
                    const value = input.slice(0, start) + emoji + input.slice(end);
                    if (value.length > 500) return;
                    emojiCaret.current = start + emoji.length;
                    updateInput(value);
                    setEmojiOpen(false);
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-base hover:bg-slate-100"
                  aria-label={`Insert ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <input
            ref={inputRef}
            maxLength={500}
            value={input}
            onChange={(e) =>
              inputEditable && updateInput(e.target.value.slice(0, 500))
            }
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={() => { composing.current = false; }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !composing.current && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) {
                e.preventDefault();
                send();
              }
            }}
            className="min-w-0 flex-1 border-0 px-2 py-2 text-sm outline-none"
            placeholder={
              mode === "live" && humanState !== "none"
                ? (lang === "zh" ? "你仍可傳送訊息，真人接聽狀態以對話通知為準" : "You can still send messages; assignment does not confirm an agent has answered")
                : placeholder
            }
            disabled={!inputEditable}
          />

          <Button
            onClick={send}
            disabled={
              !inputEditable ||
              !input.trim() ||
              (mode === "simulation" && humanState !== "none") ||
              (mode === "live" && Boolean(sendBlockReason))
            }
            style={{ background: primary }}
          >
            {c.send}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div
        className={
          mode === "live"
            ? "rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-800"
            : "rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800"
        }
      >
        {mode === "live"
          ? c.liveBanner
          : c.simulationBanner}
      </div>

      {!open && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          className="fixed bottom-[max(24px,env(safe-area-inset-bottom))] right-6 z-[80] flex h-14 w-14 items-center justify-center rounded-full text-2xl text-white shadow-xl transition-transform hover:scale-105"
          style={{ background: primary }}
          aria-label="Open widget preview"
        >
          {launcherSymbol(launcherIcon)}
        </button>
      )}

      {theme === "modern" && (
        <aside
          aria-label="Widget 1 Assistant sidecar preview"
          className={[
            "fixed bottom-0 right-0 top-[33px] z-[79] flex w-[min(420px,100vw)] flex-col border-l bg-white shadow-[-12px_0_32px_rgba(15,23,42,0.10)]",
            "transition-transform duration-200 ease-out",
            open
              ? "translate-x-0"
              : "translate-x-full pointer-events-none",
          ].join(" ")}
        >
          {chat}
        </aside>
      )}

      {theme === "classic" && open && (
        <div className="fixed bottom-24 right-6 z-[79] flex h-[min(560px,calc(100dvh-140px))] w-[min(360px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border bg-white shadow-2xl">
          {chat}
        </div>
      )}
    </>
  );
}
