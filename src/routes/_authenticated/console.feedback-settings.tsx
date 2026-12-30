import { useConsoleLang } from "@/hooks/useEffectiveRole";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { toast } from "sonner";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import { LoadingState, PermissionDenied } from "@/components/console/PageStates";
import { supabase } from "@/integrations/supabase/client";
import {
  aiChatbotSettingsService,
  type FeedbackAutomationConfig,
  type FeedbackRequest,
} from "@/services/aiChatbotSettingsService";
import {
  FEEDBACK_CHANNELS,
  RATING_TYPES,
  TEMPLATE_TABS,
  DEFAULT_TEMPLATES,
  DEFAULT_SURVEY_QUESTIONS,
  type RatingType,
  type MessageTemplate,
  type SurveyQuestion,
} from "@/mock/aiChatbotSettingsMock";

export const Route = createFileRoute("/_authenticated/console/feedback-settings")({
  component: ConsoleFeedbackAutomation,
});

const cardStyle: CSSProperties = {
  background: "#fff",
  border: "0.5px solid #e8e6e0",
  borderRadius: 11,
  padding: 14,
  marginBottom: 12,
};

const sectionTitleStyle: CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: "#888",
  textTransform: "uppercase",
  marginBottom: 8,
};

const labelUpperStyle = (colour: string): CSSProperties => ({
  fontSize: 10.5,
  fontWeight: 600,
  color: colour,
  marginBottom: 4,
  textTransform: "uppercase",
  letterSpacing: "0.05em",
});

const inputStyle: CSSProperties = {
  width: "100%",
  fontSize: 12,
  padding: "6px 9px",
  border: "0.5px solid #e8e6e0",
  borderRadius: 8,
  boxSizing: "border-box",
  marginBottom: 10,
};

const textareaStyle: CSSProperties = {
  width: "100%",
  fontSize: 12,
  padding: "6px 9px",
  border: "0.5px solid #e8e6e0",
  borderRadius: 8,
  resize: "vertical",
  marginBottom: 10,
  boxSizing: "border-box",
};

function MockBadge({ label = "Mock" }: { label?: string }) {
  return (
    <span
      style={{
        background: "#fef3c7",
        color: "#92400e",
        fontSize: 9.5,
        fontWeight: 700,
        padding: "1px 7px",
        borderRadius: 20,
        border: "0.5px solid #fbbf24",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
  );
}

function ComingSoonBadge() {
  const lang = useConsoleLang();
  return (
    <span
      style={{
        background: "#f0efe9",
        color: "#555",
        fontSize: 9.5,
        fontWeight: 700,
        padding: "1px 7px",
        borderRadius: 20,
        whiteSpace: "nowrap",
      }}
    >
      {lang === "zh" ? "即將推出" : "Coming Soon"}
    </span>
  );
}

function ConsoleFeedbackAutomation() {
  const lang = useConsoleLang();
  const { role: productionRole, loading: roleLoading } = useCurrentRole();

  if (roleLoading) return <LoadingState />;

  // Authorization uses production DB role only (defense in depth).
  const canView = productionRole === "admin" || productionRole === "supervisor";
  if (!canView) {
    return <PermissionDenied message={lang === "zh" ? "你沒有權限管理評分自動化。" : "You do not have permission to manage feedback automation."} />;
  }

  return <FeedbackAutomationContent />;
}

function FeedbackAutomationContent() {
  const lang = useConsoleLang();
  const [config, setConfig] = useState<FeedbackAutomationConfig | null>(null);
  const [requests, setRequests] = useState<FeedbackRequest[]>([]);
  const [source, setSource] = useState<"live" | "unconfigured" | "error" | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<
    { kind: "idle" } | { kind: "success"; message: string } | { kind: "error"; message: string }
  >({ kind: "idle" });
  const [templateTab, setTemplateTab] = useState<RatingType>("stars_1_5");
  const [templates, setTemplates] = useState<Record<RatingType, MessageTemplate>>(DEFAULT_TEMPLATES);
  const [surveyQuestions, setSurveyQuestions] = useState<SurveyQuestion[]>(DEFAULT_SURVEY_QUESTIONS);
  const [previewMode, setPreviewMode] = useState<"email" | "widget">("email");

  const reload = () => {
    aiChatbotSettingsService.loadFeedbackAutomationConfig().then((r) => {
      setConfig(r.data ? {...r.data,channels_enabled:r.data.channels_enabled.filter(x=>x==="website_widget")} : null);
      setSurveyQuestions(r.data?.survey_questions ?? DEFAULT_SURVEY_QUESTIONS);
      setSource(r.source);
      setLoadError(r.error ?? null);
      if (r.data?.message_templates && typeof r.data.message_templates === "object") {
        const VALID_KEYS: RatingType[] = ["stars_1_5", "csat", "nps", "thumbs", "ces", "survey"];
        const VALID_FIELDS: (keyof MessageTemplate)[] = [
          "subject",
          "bodyEn",
          "bodyZh",
          "ctaEn",
          "thankEn",
          "thankZh",
          "lowRatingEn",
          "lowRatingZh",
        ];
        const merged = {
          stars_1_5: { ...DEFAULT_TEMPLATES.stars_1_5 },
          csat: { ...DEFAULT_TEMPLATES.csat },
          nps: { ...DEFAULT_TEMPLATES.nps },
          thumbs: { ...DEFAULT_TEMPLATES.thumbs },
          ces: { ...DEFAULT_TEMPLATES.ces },
          survey: { ...DEFAULT_TEMPLATES.survey },
        };
        const saved = r.data.message_templates as Record<string, unknown>;
        for (const key of VALID_KEYS) {
          const s = saved[key];
          if (s && typeof s === "object" && !Array.isArray(s)) {
            const normalized = { ...DEFAULT_TEMPLATES[key] };
            const rec = s as Record<string, unknown>;
            for (const f of VALID_FIELDS) {
              if (typeof rec[f] === "string") normalized[f] = rec[f] as string;
            }
            merged[key] = normalized;
          }
        }
        setTemplates(merged);
      }
    });
    aiChatbotSettingsService.loadFeedbackRequests().then((r) => {
      setRequests(r.data ?? []);
      if (r.source === "error") {
        setLoadError((prev) => prev ?? r.error ?? "feedback_request_load_failed");
      }
    });
  };

  useEffect(() => {
    reload();
  }, []);

  if (source === null) {
    return <div style={{ padding: 24, fontSize: 12, color: "#555" }}>{lang === "zh" ? "正在載入評分自動化…" : "Loading feedback automation…"}</div>;
  }
  if (source === "error" || !config) {
    return (
      <div style={{ padding: 24, fontSize: 12, color: "#991b1b" }}>
        {lang === "zh" ? "無法載入評分設定。" : "Feedback configuration unavailable. No fallback data is shown."}
        {loadError ? ` (${loadError})` : ""}
      </div>
    );
  }

  const tpl = templates[templateTab] || templates.stars_1_5;

  const updateTpl = (key: keyof MessageTemplate, val: string) => {
    setTemplates((prev) => ({
      ...prev,
      [templateTab]: { ...prev[templateTab], [key]: val },
    }));
  };

  const handleSave = async () => {
    if(!config || saving) return;
    const invalidTemplate = Object.entries(templates).find(([,tpl]) =>
      Object.keys(DEFAULT_TEMPLATES.stars_1_5).some(k=>!tpl[k as keyof MessageTemplate]?.trim()));
    if(invalidTemplate) {
      setTemplateTab(invalidTemplate[0] as RatingType);
      toast.error(lang==="zh"?"請填妥所有範本欄位。":"Complete every field in this template.");
      return;
    }
    if(config.is_enabled && !config.channels_enabled.length) return toast.error(lang==="zh"?"請選擇網站聊天視窗。":"Select Website Widget to enable feedback.");
    if(config.channels_enabled.includes("email")) return toast.error("Email provider unavailable");
    setSaving(true);
    setSaveStatus({kind:"idle"});
    const configToSave = {...config, message_templates: templates, survey_questions: surveyQuestions};
    const res = await aiChatbotSettingsService.saveFeedbackAutomationConfig(configToSave);
    setSaving(false);
    if (res.ok) {
      // Persistence confirmed by server-side re-SELECT; hydrate state from returned row.
      setConfig(res.data);
      setSource("live");
      setLoadError(null);
      const msg = lang === "zh" ? "設定已儲存" : `Settings saved (Enable=${res.data.is_enabled ? "ON" : "OFF"}, ${res.data.send_after_days}d)`;
      setSaveStatus({ kind: "success", message: msg });
      toast.success(msg);
      window.setTimeout(() => {
        setSaveStatus((s) => (s.kind === "success" ? { kind: "idle" } : s));
      }, 5000);
    } else {
      setSaveStatus({ kind: "error", message: res.error });
      toast.error(`Failed to save: ${res.error}`);
    }
  };

  return (
    <div style={{ maxWidth: 680 }}>
      {source === "unconfigured" && (
        <div
          style={{
            background: "#fffbeb",
            border: "0.5px solid #fbbf24",
            borderRadius: 11,
            padding: "10px 14px",
            marginBottom: 12,
            color: "#92400e",
            fontSize: 11.5,
          }}
        >
          {lang === "zh" ? "ℹ️ 暫無已儲存的設定，儲存後才會套用以下設定。" : "ℹ️ No saved feedback configuration exists yet. These disabled defaults become active only after Save."}{" "}
          {loadError ? <span style={{ opacity: 0.75 }}>({loadError})</span> : null}
        </div>
      )}
      <div style={cardStyle}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>{lang === "zh" ? "結案後自動邀請評分" : "Post-Resolution Feedback Automation"}</div>
        <div style={{ fontSize: 11, color: "#888", marginBottom: 12 }}>對話結案後自動發送客戶評分請求</div>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          <input
            type="checkbox"
            checked={config.is_enabled}
            onChange={(e) => setConfig({ ...config, is_enabled: e.target.checked })}
          />
          {lang === "zh" ? "啟用自動邀請評分" : "Enable Feedback Automation"}
        </label>
      </div>

      <div style={cardStyle}>
        <div style={sectionTitleStyle}>{lang === "zh" ? "發送時間" : "Send Timing"}</div>
        <div style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 8 }}>
          {lang === "zh" ? "結案後發送" : "Send after (days):"}
          <select
            value={config.send_after_days}
            onChange={(e) =>
              setConfig({
                ...config,
                send_after_days: Number(e.target.value) as 0 | 1 | 3 | 7,
              })
            }
            style={{
              fontSize: 12,
              padding: "4px 8px",
              border: "0.5px solid #e8e6e0",
              borderRadius: 8,
            }}
          >
            <option value={0}>{lang === "zh" ? "結案後即時" : "Immediately after resolution"}</option>
            <option value={1}>{lang === "zh" ? "1 天後" : "1 day"}</option>
            <option value={3}>{lang === "zh" ? "3 天後" : "3 days"}</option>
            <option value={7}>{lang === "zh" ? "7 天後" : "7 days"}</option>
          </select>
          {lang === "zh" ? null : "after resolved"}
        </div>
      </div>

      <div style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <span style={sectionTitleStyle}>{lang === "zh" ? "渠道" : "Channels"}</span>
          <span style={{ fontSize: 10, color: "#166534", fontWeight: 700 }}>{lang === "zh" ? "正式環境" : "Production"}</span>
        </div>
        {FEEDBACK_CHANNELS.filter((ch) =>
          ch.key === "website_widget" || ch.key === "email"
        ).map((ch) => (
          <label
            key={ch.key}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              marginBottom: 6,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              disabled={ch.key === "email"}
              checked={config.channels_enabled.includes(ch.key)}
              onChange={(e) =>
                setConfig({
                  ...config,
                  channels_enabled: e.target.checked
                    ? [...config.channels_enabled, ch.key]
                    : config.channels_enabled.filter((c) => c !== ch.key),
                })
              }
            />
            {lang === "zh" ? (ch.key === "email" ? "電郵" : "網站聊天視窗") : ch.label}
            {ch.key==="email" && (lang==="zh"?"（未設定郵件供應商，暫不可用）":" (Unavailable until an email provider is configured)")}
            <span style={{ fontSize: 10, color: "#888" }}>
              {ch.key === "website_widget" ? (lang === "zh" ? "可用" : "Available") : (lang === "zh" ? "需要電郵服務供應商" : "Email provider required")}
            </span>
          </label>
        ))}
      </div>

      <div style={cardStyle}>
        <div style={sectionTitleStyle}>{lang === "zh" ? "評分方式" : "Rating Type"}</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {RATING_TYPES.map((r) => (
            <label
              key={r.key}
              style={{
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 5,
                cursor: "pointer",
              }}
              title={r.tooltip || ""}
            >
              <input
                type="radio"
                name="rating"
                checked={config.rating_type === r.key}
                onChange={() => {
                  setConfig({ ...config, rating_type: r.key });
                  setTemplateTab(r.key);
                }}
              />
              {lang === "zh" && r.key === "stars_1_5" ? "1 至 5 星" : lang === "zh" && r.key === "survey" ? "問卷" : r.label}
              {r.suffix && r.suffixStyle === "plain" && <span style={{ fontSize: 9, color: "#888" }}>{r.suffix}</span>}
              {r.suffix && r.suffixStyle === "badge_blue" && (
                <span
                  style={{
                    fontSize: 9,
                    background: "#dbeafe",
                    color: "#2563eb",
                    padding: "1px 5px",
                    borderRadius: 3,
                  }}
                >
                  {r.suffix}
                </span>
              )}
            </label>
          ))}
        </div>
      </div>

      <div style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <span style={sectionTitleStyle}>{lang === "zh" ? "訊息範本" : "Message Template"}</span>
          <MockBadge label={lang === "zh" ? "只供預覽" : "Preview Only"} />
        </div>

        <div
          style={{
            display: "flex",
            gap: 0,
            borderBottom: "0.5px solid #e8e6e0",
            marginBottom: 14,
            overflowX: "auto",
          }}
        >
          {TEMPLATE_TABS.map((tb) => (
            <button
              key={tb.key}
              onClick={() => setTemplateTab(tb.key)}
              style={{
                padding: "7px 12px",
                fontSize: 11,
                fontWeight: templateTab === tb.key ? 700 : 400,
                color: templateTab === tb.key ? "#1a1a1a" : "#888",
                background: "none",
                border: "none",
                cursor: "pointer",
                borderBottom: templateTab === tb.key ? "2px solid #1a1a1a" : "2px solid transparent",
                marginBottom: -1,
                whiteSpace: "nowrap",
              }}
            >
              {lang === "zh" && tb.key === "stars_1_5" ? "1 至 5 星" : lang === "zh" && tb.key === "survey" ? "問卷" : tb.label}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <div>
            <div style={labelUpperStyle("#555")}>{lang === "zh" ? "電郵主旨" : "Email Subject"}</div>
            <input value={tpl.subject} onChange={(e) => updateTpl("subject", e.target.value)} style={inputStyle} />
            <div style={labelUpperStyle("#555")}>{lang === "zh" ? "訊息內容（英文）" : "Message Body (EN)"}</div>
            <textarea
              value={tpl.bodyEn}
              onChange={(e) => updateTpl("bodyEn", e.target.value)}
              rows={2}
              style={textareaStyle}
            />
            <div style={labelUpperStyle("#555")}>{lang === "zh" ? "訊息內容（繁中）" : <>Message Body (繁中)</>}</div>
            <textarea
              value={tpl.bodyZh}
              onChange={(e) => updateTpl("bodyZh", e.target.value)}
              rows={2}
              style={textareaStyle}
            />
            <div style={labelUpperStyle("#555")}>{lang === "zh" ? "按鈕文字" : "CTA Button Text"}</div>
            <input value={tpl.ctaEn} onChange={(e) => updateTpl("ctaEn", e.target.value)} style={inputStyle} />
            <div style={labelUpperStyle("#555")}>{lang === "zh" ? "致謝訊息（英文）" : "Thank You Message (EN)"}</div>
            <textarea
              value={tpl.thankEn}
              onChange={(e) => updateTpl("thankEn", e.target.value)}
              rows={2}
              style={textareaStyle}
            />
            <div style={labelUpperStyle("#555")}>{lang === "zh" ? "感謝訊息（繁中）" : <>Thank You Message (繁中)</>}</div>
            <textarea
              value={tpl.thankZh}
              onChange={(e) => updateTpl("thankZh", e.target.value)}
              rows={2}
              style={textareaStyle}
            />
            <div style={labelUpperStyle("#dc2626")}>{lang === "zh" ? "低評分跟進（英文）" : "Low Rating Follow-up (EN)"}</div>
            <textarea
              value={tpl.lowRatingEn}
              onChange={(e) => updateTpl("lowRatingEn", e.target.value)}
              rows={2}
              style={textareaStyle}
            />
            <div style={labelUpperStyle("#dc2626")}>{lang === "zh" ? "低分跟進（繁中）" : <>Low Rating Follow-up (繁中)</>}</div>
            <textarea
              value={tpl.lowRatingZh}
              onChange={(e) => updateTpl("lowRatingZh", e.target.value)}
              rows={2}
              style={{ ...textareaStyle, marginBottom: 0 }}
            />

            {templateTab === "survey" && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#1a1a1a", marginBottom: 10 }}>
                  {lang === "zh" ? "問卷問題（最多 5 題）" : "Survey Questions (max 5)"}
                </div>
                {surveyQuestions.map((q, i) => (
                  <div
                    key={q.id}
                    style={{
                      display: "flex",
                      gap: 6,
                      alignItems: "center",
                      marginBottom: 8,
                    }}
                  >
                    <span style={{ fontSize: 10, color: "#888", width: 20 }}>Q{i + 1}</span>
                    {q.fixed ? (
                      <div
                        style={{
                          flex: 1,
                          fontSize: 11.5,
                          color: "#555",
                          background: "#f5f4f0",
                          padding: "5px 9px",
                          borderRadius: 7,
                          border: "0.5px solid #e8e6e0",
                        }}
                      >
                        {q.text} <span style={{ fontSize: 9.5, color: "#888" }}>({q.type}{lang === "zh" ? "）— 固定" : ") — fixed"}</span>
                      </div>
                    ) : (
                      <>
                        <input
                          value={q.text}
                          onChange={(e) =>
                            setSurveyQuestions((prev) =>
                              prev.map((sq, si) => (si === i ? { ...sq, text: e.target.value } : sq)),
                            )
                          }
                          placeholder={lang === "zh" ? "自訂問題…" : "Custom question..."}
                          style={{
                            flex: 1,
                            fontSize: 11.5,
                            padding: "5px 9px",
                            border: "0.5px solid #e8e6e0",
                            borderRadius: 7,
                          }}
                        />
                        <select
                          value={q.type}
                          onChange={(e) =>
                            setSurveyQuestions((prev) =>
                              prev.map((sq, si) =>
                                si === i
                                  ? {
                                      ...sq,
                                      type: e.target.value as SurveyQuestion["type"],
                                    }
                                  : sq,
                              ),
                            )
                          }
                          style={{
                            fontSize: 11,
                            padding: "5px 8px",
                            border: "0.5px solid #e8e6e0",
                            borderRadius: 7,
                          }}
                        >
                          <option value="text">{lang === "zh" ? "文字回答" : "Open text"}</option>
                          <option value="yes_no">{lang === "zh" ? "是／否" : "Yes/No"}</option>
                          <option value="rating">{lang === "zh" ? "評分 1 至 5" : "Rating 1-5"}</option>
                        </select>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              {(["email", "widget"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setPreviewMode(m)}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "4px 10px",
                    borderRadius: 6,
                    border: previewMode === m ? "none" : "0.5px solid #e8e6e0",
                    background: previewMode === m ? "#1a1a1a" : "#fff",
                    color: previewMode === m ? "#fff" : "#555",
                    cursor: "pointer",
                  }}
                >
                  {lang === "zh" ? "預覽：" : "Preview:"} {m === "email" ? (lang === "zh" ? "電郵" : "Email") : (lang === "zh" ? "聊天視窗" : "Chat Widget")}
                </button>
              ))}
              <span
                style={{
                  fontSize: 9.5,
                  color: "#92400e",
                  background: "#fef3c7",
                  padding: "2px 7px",
                  borderRadius: 4,
                  fontWeight: 600,
                }}
              >
                {lang === "zh" ? "第一期" : "Phase 1"}
              </span>
            </div>
            {previewMode === "email" ? (
              <div
                style={{
                  border: "0.5px solid #e8e6e0",
                  borderRadius: 10,
                  overflow: "hidden",
                  background: "#fff",
                }}
              >
                <div
                  style={{
                    background: "#f5f4f0",
                    padding: "8px 12px",
                    fontSize: 10,
                    color: "#555",
                    borderBottom: "0.5px solid #e8e6e0",
                  }}
                >
                  <div>{lang === "zh" ? "寄件人：客戶服務 <support@brand.com>" : "From: Customer Support &lt;support@brand.com&gt;"}</div>
                  <div>
                    {lang === "zh" ? "主旨：" : "Subject:"} <b>{tpl.subject}</b>
                  </div>
                </div>
                <div style={{ padding: "12px 14px" }}>
                  <div style={{ fontSize: 12, color: "#1a1a1a", marginBottom: 10 }}>{lang === "zh" ? "你好，Frankie！" : "Hi Frankie,"}</div>
                  <div style={{ fontSize: 12, color: "#555", lineHeight: 1.6, marginBottom: 14 }}>{tpl.bodyEn}</div>
                  <div
                    style={{
                      display: "inline-block",
                      background: "#1a1a1a",
                      color: "#fff",
                      fontSize: 12,
                      fontWeight: 600,
                      padding: "7px 18px",
                      borderRadius: 6,
                    }}
                  >
                    {tpl.ctaEn} ▶
                  </div>
                </div>
              </div>
            ) : (
              <div
                style={{
                  border: "0.5px solid #e8e6e0",
                  borderRadius: 10,
                  overflow: "hidden",
                  background: "#fff",
                  maxWidth: 260,
                }}
              >
                <div
                  style={{
                    background: "#1a1a1a",
                    padding: "8px 12px",
                    fontSize: 11,
                    color: "#fff",
                    fontWeight: 600,
                  }}
                >
                  🤖 NexusAI
                </div>
                <div style={{ padding: "12px 14px" }}>
                  <div style={{ fontSize: 12, marginBottom: 10 }}>{tpl.bodyEn}</div>
                  <div aria-label={`${templateTab} template preview`} style={{ marginBottom: 10 }}>
                    {templateTab === "survey" ? (
                      surveyQuestions.filter((q) => q.text.trim()).map((q) => (
                        <div key={q.id} style={{ marginBottom: 8 }}>
                          <div style={{ fontSize: 11, marginBottom: 4 }}>{q.text}</div>
                          {q.type === "text" ? (
                            <input aria-label={q.text} placeholder={lang === "zh" ? "你的答案" : "Your answer"} disabled style={{ width: "100%", fontSize: 11 }} />
                          ) : (
                            <div style={{ display: "flex", gap: 4 }}>
                              {(q.type === "yes_no" ? [(lang === "zh" ? "是" : "Yes"), (lang === "zh" ? "否" : "No")] : ["1", "2", "3", "4", "5"]).map((answer) => (
                                <button key={answer} type="button" disabled aria-label={`${q.text}: ${answer}`}>{answer}</button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {(templateTab === "thumbs" ? ["👍", "👎"] :
                          Array.from({ length: templateTab === "nps" ? 11 : templateTab === "ces" ? 7 : 5 }, (_, i) =>
                            templateTab === "stars_1_5" ? `${i + 1} ☆` : String(templateTab === "nps" ? i : i + 1)
                          )).map((answer) => (
                          <button key={answer} type="button" disabled aria-label={`${templateTab}: ${answer}`}>{answer}</button>
                        ))}
                      </div>
                    )}
                  </div>
                  <input
                    placeholder={lang === "zh" ? "分享你的意見…" : "Share your feedback..."}
                    style={{
                      width: "100%",
                      fontSize: 11,
                      padding: "6px 9px",
                      border: "0.5px solid #e8e6e0",
                      borderRadius: 7,
                      boxSizing: "border-box",
                      marginBottom: 8,
                    }}
                    readOnly
                  />
                  <div
                    style={{
                      background: "#1a1a1a",
                      color: "#fff",
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "5px 0",
                      borderRadius: 6,
                      textAlign: "center",
                    }}
                  >
                    {tpl.ctaEn}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <span style={sectionTitleStyle}>{lang === "zh" ? "最近的評分邀請" : "Recent Requests"}</span>
          <span style={{ fontSize: 10, color: "#166534", fontWeight: 700 }}>{lang === "zh" ? "即時" : "Live"}</span>
        </div>
        {requests.length === 0 && (
          <div style={{ fontSize: 11.5, color: "#888", padding: "6px 0" }}>
            {lang === "zh" ? "暫無評分邀請。" : "No feedback requests yet."}
          </div>
        )}
        {requests.map((r) => (
          <div
            key={r.id}
            style={{
              fontSize: 11.5,
              display: "flex",
              gap: 12,
              padding: "6px 0",
              borderBottom: "0.5px solid #e8e6e0",
            }}
          >
            <span style={{ color: "#888", fontFamily: "monospace" }}>
              {r.conversation_id.slice(0, 8)}…
            </span>
            <span>{r.channel_sent}</span>
            <span
              style={{
                background: "#f0efe9",
                color: "#555",
                fontSize: 10,
                fontWeight: 600,
                padding: "1px 8px",
                borderRadius: 20,
              }}
            >
              {(lang === "zh" ? statusZh[r.request_status ?? ""] : undefined) ?? r.request_status} / {(lang === "zh" ? statusZh[r.delivery_status ?? ""] : undefined) ?? r.delivery_status}
            </span>
          </div>
        ))}
      </div>

      <div
        style={{
          background: "#fffbeb",
          border: "0.5px solid #fbbf24",
          borderRadius: 11,
          padding: "10px 14px",
          marginBottom: 12,
          color: "#92400e",
          fontSize: 11.5,
        }}
      >
        {lang === "zh" ? "網站小工具可發送評分邀請。電郵服務尚未完成驗證，未支援的渠道暫不提供排程。" : <>Website Widget feedback delivery is implemented. Email remains unavailable until a verified
        email provider contract is configured; unsupported channels are not offered for scheduling.</>}
      </div>

      <button
        onClick={handleSave}
        disabled={saving}
        style={{
          fontSize: 12,
          fontWeight: 600,
          padding: "8px 20px",
          borderRadius: 8,
          border: "none",
          background: "#1a1a1a",
          color: "#fff",
          cursor: saving ? "wait" : "pointer",
          opacity: saving ? 0.6 : 1,
        }}
      >
        {saving ? (lang === "zh" ? "儲存中…" : "Saving…") : (lang === "zh" ? "儲存設定" : "Save Settings")}
      </button>
      {saveStatus.kind === "success" && (
        <div
          style={{
            marginTop: 10,
            fontSize: 11.5,
            color: "#166534",
            background: "#f0fdf4",
            border: "0.5px solid #86efac",
            borderRadius: 8,
            padding: "7px 12px",
            display: "inline-block",
          }}
        >
          ✅ {saveStatus.message}
        </div>
      )}
      {saveStatus.kind === "error" && (
        <div
          style={{
            marginTop: 10,
            fontSize: 11.5,
            color: "#991b1b",
            background: "#fef2f2",
            border: "0.5px solid #fca5a5",
            borderRadius: 8,
            padding: "7px 12px",
            display: "inline-block",
          }}
        >
          {lang === "zh" ? "❌ 儲存失敗：" : "❌ Failed to save:"} {saveStatus.message}
        </div>
      )}
    </div>
  );
}

const statusZh: Readonly<Record<string, string>> = {
  pending: "待處理",
  sent: "已發送",
  responded: "已回覆",
  delivery_failed: "發送失敗",
  scheduled: "已排程",
  cancelled: "已取消",
};
