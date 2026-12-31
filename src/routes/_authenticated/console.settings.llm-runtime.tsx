import { useConsoleLang } from "@/hooks/useEffectiveRole";
import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Activity, AlertCircle, Clock3, Cpu, Gauge, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useCurrentRole } from "@/hooks/useCurrentRole";
import {
  LoadingState,
  PermissionDenied,
  PageHeader,
} from "@/components/console/PageStates";
import { useServerFn } from "@tanstack/react-start";
import { isEvidenceConversationId } from "@/lib/api/evidence-log-scope";
import {
  getLlmRuntimeTelemetryFn,
  type LlmRuntimeLogRow,
  getAdminEvidenceConversationsFn,getAdminEvidenceTurnsFn,
  type EvidenceConversation,type EvidenceTurnsResult,
} from "@/lib/api/llmRuntime.service";

export const Route = createFileRoute(
  "/_authenticated/console/settings/llm-runtime",
)({
  component: LlmRuntimePage,
});

type RuntimeState = "loading" | "ready" | "error";

type LlmLogRow = LlmRuntimeLogRow;

type ParsedLlmCall = {
  id: string;
  createdAt: string;
  model: string;
  purpose: string;
  outcome: string;
  inputTokens: number;
  outputTokens: number;
  attempts: number;
  latencyMs: number | null;
  responseStatus: number | null;
  errorCode: string | null;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asFiniteNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function parseCall(row: LlmLogRow): ParsedLlmCall {
  const payload = asRecord(row.request_payload);
  return {
    id: row.id,
    createdAt: row.created_at,
    model:
      typeof payload.model === "string" && payload.model.trim()
        ? payload.model.trim()
        : "unknown",
    purpose:
      typeof payload.purpose === "string" && payload.purpose.trim()
        ? payload.purpose.trim()
        : "unknown",
    outcome:
      typeof payload.outcome === "string" && payload.outcome.trim()
        ? payload.outcome.trim()
        : row.response_status && row.response_status >= 200 && row.response_status < 300
          ? "success"
          : "failed",
    inputTokens: asFiniteNumber(payload.input_tokens),
    outputTokens: asFiniteNumber(payload.output_tokens),
    attempts: Math.max(0, Math.trunc(asFiniteNumber(payload.attempts))),
    latencyMs:
      typeof row.response_latency_ms === "number" &&
      Number.isFinite(row.response_latency_ms)
        ? row.response_latency_ms
        : null,
    responseStatus: row.response_status,
    errorCode:
      typeof payload.error_code === "string" && payload.error_code.trim()
        ? payload.error_code.trim()
        : row.error_message || null,
  };
}

function LlmRuntimePage() {
  const { role: productionRole, loading } = useCurrentRole();
  const evidenceLog = useRouterState({select:s=>String((s.location.search as Record<string,unknown>)?.view??"")==="log"});
  if (loading) return <LoadingState />;
  if (evidenceLog) return productionRole==="admin"?<AdminConversationEvidenceLog/>:<PermissionDenied/>;
  const canView = productionRole === "admin";
  if (!canView) return <PermissionDenied />;
  return <LlmRuntimeTelemetry />;
}

function LlmRuntimeTelemetry() {
  const lang = useConsoleLang();
  const [state, setState] = useState<RuntimeState>("loading");
  const [rows, setRows] = useState<ParsedLlmCall[]>([]);
  const [error, setError] = useState("");

  const fetchTelemetry = useServerFn(getLlmRuntimeTelemetryFn);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      setState("loading");
      setError("");

      try {
        const result = await fetchTelemetry();
        if (cancelled) return;

        if (!result.ok || !result.data) {
          setError(result.error ?? "llm_runtime_unavailable");
          setState("error");
          return;
        }

        setRows(result.data.rows.map(parseCall));
        setState("ready");
      } catch {
        if (cancelled) return;
        setError("llm_runtime_unavailable");
        setState("error");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fetchTelemetry]);

  const stats = useMemo(() => {
    const total = rows.length;
    const success = rows.filter((r) => r.outcome === "success").length;
    const latencies = rows
      .map((r) => r.latencyMs)
      .filter((v): v is number => typeof v === "number");
    const averageLatency =
      latencies.length > 0
        ? Math.round(
            latencies.reduce((sum, value) => sum + value, 0) /
              latencies.length,
          )
        : null;
    const inputTokens = rows.reduce((sum, r) => sum + r.inputTokens, 0);
    const outputTokens = rows.reduce((sum, r) => sum + r.outputTokens, 0);
    const models = [...new Set(rows.map((r) => r.model).filter((m) => m !== "unknown"))];

    return {
      total,
      successRate: total > 0 ? Math.round((success / total) * 100) : null,
      averageLatency,
      totalTokens: inputTokens + outputTokens,
      models,
    };
  }, [rows]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={lang === "zh" ? "大語言模型運行狀態" : "LLM Runtime"}
        description={lang === "zh" ? "本公司使用的 AI 模型路由及運行紀錄。" : "Tenant-scoped runtime telemetry from the governed AI model router."}
      />

      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs leading-relaxed text-blue-900">
        {lang === "zh" ? "供應商憑證及模型環境變數只存放於伺服器。本頁只顯示已記錄的模型、用途、結果、用量、嘗試次數、延遲及安全錯誤代碼。" : <>Provider credentials and model environment variables remain server-side
        and are not exposed here. This page reports only persisted runtime
        metadata: model identifier, purpose, outcome, token counts, attempts,
        latency and safe error codes.</>}
      </div>

      {state === "loading" && (
        <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {lang === "zh" ? "正在載入模型運行資料…" : "Loading live LLM runtime telemetry…"}
        </div>
      )}

      {state === "error" && (
        <div className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 p-6 text-red-700">
          <AlertCircle className="h-7 w-7" />
          <div className="text-sm font-semibold">{lang === "zh" ? "無法取得模型運行資料" : "LLM runtime telemetry unavailable"}</div>
          <div className="font-mono text-xs">{error}</div>
        </div>
      )}

      {state === "ready" && (
        <>
          <div className="grid gap-3 md:grid-cols-4">
            <MetricCard
              icon={<Activity className="h-4 w-4" />}
              label={lang === "zh" ? "最近調用次數" : "Recent Calls"}
              value={String(stats.total)}
            />
            <MetricCard
              icon={<Gauge className="h-4 w-4" />}
              label={lang === "zh" ? "成功率" : "Success Rate"}
              value={
                stats.successRate === null ? "—" : `${stats.successRate}%`
              }
            />
            <MetricCard
              icon={<Clock3 className="h-4 w-4" />}
              label={lang === "zh" ? "平均延遲" : "Avg Latency"}
              value={
                stats.averageLatency === null
                  ? "—"
                  : `${stats.averageLatency} ms`
              }
            />
            <MetricCard
              icon={<Cpu className="h-4 w-4" />}
              label={lang === "zh" ? "用量（100 次調用）" : "Tokens (100 calls)"}
              value={stats.totalTokens.toLocaleString()}
            />
          </div>

          <Card>
            <CardContent className="space-y-3 py-5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-sm font-semibold">{lang === "zh" ? "已使用的模型" : "Observed Models"}</div>
                {stats.models.length === 0 ? (
                  <Badge variant="outline">{lang === "zh" ? "暫無成功調用的模型資料" : "No successful model metadata yet"}</Badge>
                ) : (
                  stats.models.map((model) => (
                    <Badge key={model} variant="outline" className="font-mono">
                      {model}
                    </Badge>
                  ))
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                {lang === "zh" ? "模型名稱來自實際調用紀錄。" : "Model names are taken from actual governed LLM call logs, not hard-coded defaults."}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="py-5">
              <div className="mb-3 text-sm font-semibold">{lang === "zh" ? "最近的模型調用" : "Recent Governed Calls"}</div>
              {rows.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  {lang === "zh" ? "本公司暫無模型調用紀錄。" : "No tenant-scoped LLM calls have been recorded yet."}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[850px] text-left text-xs">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="px-2 py-2 font-medium">{lang === "zh" ? "時間" : "Time"}</th>
                        <th className="px-2 py-2 font-medium">{lang === "zh" ? "用途" : "Purpose"}</th>
                        <th className="px-2 py-2 font-medium">{lang === "zh" ? "模型" : "Model"}</th>
                        <th className="px-2 py-2 font-medium">{lang === "zh" ? "結果" : "Outcome"}</th>
                        <th className="px-2 py-2 text-right font-medium">{lang === "zh" ? "輸入" : "Input"}</th>
                        <th className="px-2 py-2 text-right font-medium">{lang === "zh" ? "輸出" : "Output"}</th>
                        <th className="px-2 py-2 text-right font-medium">{lang === "zh" ? "嘗試次數" : "Attempts"}</th>
                        <th className="px-2 py-2 text-right font-medium">{lang === "zh" ? "延遲" : "Latency"}</th>
                        <th className="px-2 py-2 font-medium">{lang === "zh" ? "安全錯誤代碼" : "Safe Error"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, 30).map((row) => (
                        <tr key={row.id} className="border-b last:border-0">
                          <td className="whitespace-nowrap px-2 py-2">
                            {new Date(row.createdAt).toLocaleString()}
                          </td>
                          <td className="px-2 py-2">{explainCode(row.purpose, lang === "zh", "使用目的", "Purpose")}</td>
                          <td className="max-w-64 truncate px-2 py-2 font-mono">
                            {explainCode(row.model, lang === "zh", "使用的模型", "Model used")}
                          </td>
                          <td className="px-2 py-2">
                            <Badge
                              variant="outline"
                              className={
                                row.outcome === "success"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : row.outcome === "blocked"
                                    ? "border-amber-200 bg-amber-50 text-amber-700"
                                    : "border-red-200 bg-red-50 text-red-700"
                              }
                            >
                              {explainCode(row.outcome, lang === "zh", "處理結果", "Result")}
                            </Badge>
                          </td>
                          <td className="px-2 py-2 text-right">
                            {row.inputTokens.toLocaleString()}
                          </td>
                          <td className="px-2 py-2 text-right">
                            {row.outputTokens.toLocaleString()}
                          </td>
                          <td className="px-2 py-2 text-right">{row.attempts}</td>
                          <td className="px-2 py-2 text-right">
                            {row.latencyMs === null ? "—" : `${row.latencyMs} ms`}
                          </td>
                          <td className="px-2 py-2 font-mono text-[11px] text-muted-foreground">
                            {explainCode(row.errorCode ?? "—", lang === "zh", "錯誤類別", "Error category")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <Card>
      <CardContent className="py-4">
        <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
          {icon}
          {label}
        </div>
        <div className="text-2xl font-semibold">{value}</div>
      </CardContent>
    </Card>
  );
}

function AdminConversationEvidenceLog(){
  const lang = useConsoleLang();
 const listFn=useServerFn(getAdminEvidenceConversationsFn);
 const detailFn=useServerFn(getAdminEvidenceTurnsFn);
 const [state,setState]=useState<RuntimeState>("loading");
 const [rows,setRows]=useState<EvidenceConversation[]>([]);
 const [error,setError]=useState("");
 const [search,setSearch]=useState("");
 const [searching,setSearching]=useState(false);
 const [searchError,setSearchError]=useState("");
 const [selected,setSelected]=useState<string|null>(null);
 const [loaded,setLoaded]=useState<Record<string,EvidenceTurnsResult>>({});
 const [busy,setBusy]=useState<string|null>(null);
 useEffect(()=>{
  let active=true;
  void listFn({data:{}}).then(result=>{
   if(!active)return;
   if(!result.ok){setError(result.error??"evidence_list_unavailable");setState("error");return;}
   setRows(result.rows??[]);setState("ready");
  }).catch(()=>{if(active){setError("evidence_list_unavailable");setState("error");}});
  return()=>{active=false;};
 },[listFn]);
 const toggle=async(id:string)=>{
  if(selected===id){setSelected(null);return;}
  setSelected(id);
  if(loaded[id])return;
  setBusy(id);
  try{const value=await detailFn({data:{conversationId:id,offset:0}});setLoaded(prev=>({...prev,[id]:value}));}
  catch{setLoaded(prev=>({...prev,[id]:{ok:false,error:"evidence_detail_unavailable"}}));}
  finally{setBusy(null);}
 };
 const loadMore=async(id:string,offset:number)=>{
  if(busy)return;
  setBusy(id);
  try{
   const page=await detailFn({data:{conversationId:id,offset}});
if(!page.ok){setLoaded(prev=>({...prev,[id]:{
     ...prev[id],pageError:page.error??"evidence_detail_unavailable"}}));return;}
   setLoaded(prev=>{
     const turns=[...new Map([...(prev[id]?.turns??[]),...(page.turns??[])]
       .map(t=>[t.messageId,t])).values()].map((t,index)=>({...t,index:index+1}));
     const orphans=[...new Map([...(prev[id]?.unlinkedReplies??[]),...(page.unlinkedReplies??[])]
       .map(t=>[t.id,t])).values()];
     return {...prev,[id]:{...page,turns,unlinkedReplies:orphans,pageError:undefined}};
   });
  }catch{setLoaded(prev=>({...prev,[id]:{
    ...prev[id],pageError:"evidence_detail_unavailable"}}));}
  finally{setBusy(null);}
 };
 const findExactTicket=async()=>{
  const id=search.trim();
  if(!isEvidenceConversationId(id)){setSearchError((lang === "zh" ? "請輸入完整對話 ID。" : "Enter the complete Conversation ID."));return;}
  setSearching(true);setSearchError("");
  try{
   const result=await listFn({data:{conversationId:id}});
   if(!result.ok){setSearchError(result.error??"evidence_list_unavailable");return;}
   setRows(result.rows??[]);setSelected(null);setLoaded({});
   if(!result.rows?.length)setSearchError((lang === "zh" ? "找不到本公司相符的對話 ID。" : "No matching tenant-scoped Conversation ID."));
  }catch{setSearchError("evidence_list_unavailable");}
  finally{setSearching(false);}
 };
 const showRecentTickets=async()=>{
  setSearching(true);setSearchError("");
  try{
   const result=await listFn({data:{}});
   if(!result.ok){setSearchError(result.error??"evidence_list_unavailable");return;}
   setRows(result.rows??[]);setSearch("");setSelected(null);setLoaded({});
  }catch{setSearchError("evidence_list_unavailable");}
  finally{setSearching(false);}
 };
 const missing = explainCode("NOT_CAPTURED", lang === "zh", "記錄", "Record");
 const showJson=(value:unknown)=>value==null?missing:typeof value==="string"?value:JSON.stringify(value,null,2);
 const showSemanticCapture=(label:string,capture:NonNullable<EvidenceTurnsResult["turns"]>[number]["semanticEvidence"][number]["request"])=><div className="mt-2">
  <p>{label} · {explainCode(capture.displayState,lang==="zh","記錄顯示狀態","Record visibility")}</p>
  <div className="break-all text-[10px]">{lang === "zh" ? "來源：" : "Origin:"} {capture.captureOrigin??explainCode("NOT_VERIFIED",lang==="zh","未能核實","Unverified")} {lang === "zh" ? "· 原始紀錄：" : "· Original capture:"} {capture.captureState??explainCode("NOT_VERIFIED",lang==="zh","未能核實","Unverified")}</div>
  <div className="break-all text-[10px]">SHA256 {capture.sha256??missing} {lang === "zh" ? "· 位元組" : "· Bytes"} {capture.bytes??"—"}</div>
  <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-100 p-2">{capture.body??capture.displayState}</pre>
 </div>;
 const filtered=rows.filter(r=>r.id.toLowerCase().includes(search.trim().toLowerCase()));
 return <div className="space-y-4">
  <PageHeader title={lang === "zh" ? "對話證據紀錄" : "Conversation Evidence Log"} description={lang === "zh" ? "僅限管理員唯讀查閱本公司原始客戶訊息、知識庫查詢及有據回覆" : "Admin-only · same-company original customer → KB request/response → grounded reply · read only"}/>
  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
   {lang === "zh" ? "沒有保留的歷史資料標示為 NOT_CAPTURED。若語意處理失敗，KB_NOT_DISPATCHED_SEMANTIC_FAILURE 表示未發出知識庫查詢。HTTP 200 不代表證據相關。此頁只供查閱，不會重新呼叫模型或知識庫。敏感資料已遮蓋，雜湊值及大小按原始資料計算。" : "Historical missing evidence is NOT_CAPTURED. A verified pre-KB Semantic failure is KB_NOT_DISPATCHED_SEMANTIC_FAILURE; no original HTTP Query/Raw Response exists for that turn. HTTP 200 does not prove relevant evidence. This read-only view never dispatches Provider/KB requests or reconstructs missing raw. Semantic input/model text is shown separately from KB HTTP evidence. Sensitive keys/contact data are masked in this display; SHA256 and byte counts refer to the complete original captured bytes, not the redacted display."}
  </div>
  <div className="flex flex-wrap items-center gap-2">
   <input aria-label={lang === "zh" ? "搜尋對話 ID" : "Search conversation ID"} placeholder={lang === "zh" ? "輸入完整對話 ID 或篩選最近對話" : "Enter full Conversation ID (or filter recent tickets)"}
    value={search} onChange={e=>{setSearch(e.target.value);setSearchError("");}}
    className="min-w-[250px] flex-1 rounded-md border bg-white p-2 text-sm"/>
   <button type="button" disabled={searching} onClick={()=>void findExactTicket()}
    className="rounded border px-3 py-2 text-sm">{lang === "zh" ? "尋找 ID" : "Find ID"}</button>
   <button type="button" disabled={searching} onClick={()=>void showRecentTickets()}
    className="rounded border px-3 py-2 text-sm">{lang === "zh" ? "最近紀錄" : "Recent"}</button>
  </div>
  {searchError&&<div role="alert" className="text-sm text-red-700">{searchError}</div>}
  {state==="loading"&&<LoadingState/>}
  {state==="error"&&<div role="alert" className="text-sm text-red-700">{error}</div>}
  {state==="ready"&&<div className="overflow-x-auto rounded-md border bg-white">
    <table className="w-full min-w-[740px] text-left text-xs">
     <thead className="bg-slate-50"><tr><th className="p-2">{lang === "zh" ? "對話 ID" : "Conversation ID"}</th><th className="p-2">{lang === "zh" ? "建立時間" : "Created"}</th>
      <th className="p-2">{lang === "zh" ? "狀態" : "Status"}</th><th className="p-2">{lang === "zh" ? "渠道" : "Channel"}</th></tr></thead>
     <tbody>{filtered.map(c=><tr key={c.id} className="border-t align-top">
      <td className="p-3 font-mono">
       <button type="button" aria-expanded={selected===c.id} onClick={()=>void toggle(c.id)}
        className="text-left text-blue-700 underline">{selected===c.id?"▾":"▸"} {c.id}</button>
       {selected===c.id&&<div className="mt-3 max-w-[86vw]">
        {busy===c.id&&!loaded[c.id]&&<div>{lang === "zh" ? "正在讀取證據…" : "Reading actual evidence…"}</div>}
        {loaded[c.id]&&!loaded[c.id].ok&&<div role="alert" className="text-red-700">{loaded[c.id].error}</div>}
        {loaded[c.id]?.ok&&<div className="overflow-x-auto rounded-md border">
         <table className="w-full min-w-[1130px] text-left text-xs">
          <thead className="bg-slate-50"><tr>
           <th className="p-2">{lang === "zh" ? "輪次" : "Turn"}</th><th className="p-2">{lang === "zh" ? "客人實際問題" : "Customer question"}</th>
           <th className="p-2">{lang === "zh" ? "理解及完整搜尋內容" : "Interpretation and full search"}</th><th className="p-2">{lang === "zh" ? "知識庫原始結果" : "Original knowledge results"}</th>
           <th className="p-2">{lang === "zh" ? "主管檢查及拒絕原因" : "Review and rejection reasons"}</th>
           <th className="p-2">{lang === "zh" ? "最終回覆及依據" : "Final answer and supporting evidence"}</th></tr></thead>
          <tbody>{(loaded[c.id].turns??[]).map(t=><tr key={t.messageId} className="border-t align-top">
           <td className="p-2">{t.index}<div className="font-mono text-[10px]">{t.messageId.slice(0,8)}</div></td>
           <td className="max-w-[220px] whitespace-pre-wrap break-words p-2">{t.customerQuestion}</td>
           <td className="max-w-[270px] p-2">
            {t.pipelineEvidence.map(ev=><details key={ev.id} className="mb-2 rounded border p-2"><summary>{lang === "zh" ? "處理流程 ·" : "Pipeline ·"} {explainCode(ev.stage, lang === "zh", "處理步驟", "Processing step")} · {explainCode(ev.linkageStatus, lang === "zh", "來源核對", "Source check")}</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all">{showJson(ev.capture)}</pre></details>)}
            {t.semanticEvidence.map(ev=><details key={ev.id} className="mb-2 rounded border p-2">
             <summary className="cursor-pointer">{lang === "zh" ? "未能理解內容 ·" : "Interpretation failed ·"} {explainCode(ev.linkageStatus, lang === "zh", "來源核對", "Source check")}</summary>
             {ev.linkageStatus!=="MATCH"?<p className="text-amber-700">{lang === "zh" ? "原始來源與請求未能核實，語意證據已隱藏。" : "Semantic evidence withheld: exact source/request binding was not verified."}</p>:<>
              <p className="break-all">{explainCode(ev.requestDispatchState, lang === "zh", "發送狀態", "Delivery")}</p>
              <p className="break-all text-[10px]">{lang === "zh" ? "來源：" : "Source:"} {ev.sourceMessageId} {lang === "zh" ? "· 請求：" : "· Request:"} {ev.requestId}</p>
              {showSemanticCapture((lang === "zh" ? "語意請求（路由輸入）" : "Semantic request (router input)"),ev.request)}
              {showSemanticCapture((lang === "zh" ? "語意模型輸出" : "Semantic model output"),ev.response)}
              <div className="mt-2 break-all text-[10px]">{lang === "zh" ? "使用者輸入 SHA256：" : "Input user SHA256:"} {ev.inputUserSha256??missing}</div>
              <div className="break-all text-[10px]">{lang === "zh" ? "系統輸入 SHA256：" : "Input system SHA256:"} {ev.inputSystemSha256??missing}</div>
              <p>{lang==="zh"?"拒絕原因及補救紀錄":"Rejection and recovery"}</p><pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-100 p-2">{showJson(ev.diagnostics)}</pre>
             </>}
            </details>)}
            {!t.evidence.length?<span className="text-amber-700">{t.evidenceStatus==="KB_NOT_DISPATCHED_SEMANTIC_FAILURE"?explainCode(t.evidenceStatus,lang==="zh","未能理解提問，因此未搜尋知識庫","Question could not be interpreted, so no search was sent"):missing}</span>:
            t.evidence.map((ev,i)=><details key={ev.id} className="mb-2">
             <summary className="cursor-pointer">{lang === "zh" ? "知識庫調用" : "KB Call"} {i+1} · {explainCode(String(ev.requestDispatchState), lang === "zh", "發送狀態", "Delivery")}</summary>
             <p>{lang === "zh" ? "完整搜尋內容" : "Full search"}</p><pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-100 p-2">{showJson(ev.exactQuery)}</pre>
             <p>{lang === "zh" ? "HTTP 請求 JSON" : "HTTP Request JSON"}</p><pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-100 p-2">{showJson(ev.requestJson)}</pre>
             <p>{lang==="zh"?"提問目的及對話背景":"Intent and context"}</p><pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-100 p-2">{showJson(ev.sourceContext)}</pre>
            </details>)}</td>
           <td className="max-w-[340px] p-2">{!t.evidence.length?<span className="text-amber-700">{t.evidenceStatus==="KB_NOT_DISPATCHED_SEMANTIC_FAILURE"?explainCode(t.evidenceStatus,lang==="zh","未能理解提問，因此未搜尋知識庫","Question could not be interpreted, so no search was sent"):missing}</span>:
            t.evidence.map(ev=><details key={ev.id} className="mb-2">
             <summary className="cursor-pointer">{explainCode(ev.rawCaptureState,lang==="zh","原始結果記錄狀態","Original result availability")} · HTTP {ev.responseStatus??"—"}</summary>
<div>SHA256 {ev.rawSha256??missing} {lang === "zh" ? "· 位元組" : "· Bytes"} {ev.responseBytes??"—"}</div>
             <div className="text-xs text-slate-600">{lang === "zh" ? "來源：" : "Origin:"} {explainCode(ev.rawCaptureOrigin,lang==="zh","原始資料來源","Source of original record")} {lang === "zh" ? "· 完整：" : "· Complete:"} {ev.bodyComplete?"yes":(lang === "zh" ? "未核實" : "not verified")}
              {lang === "zh" ? "· 操作：" : "· Operation:"} {ev.operationId??missing}</div>
             <div className="text-xs text-slate-600">{lang === "zh" ? "標準化 SHA：" : "Normalized SHA:"} {ev.normalizedSha256??missing}
              {lang === "zh" ? "· 標準化位元組：" : "· Normalized bytes:"} {ev.normalizedBytes??"—"}</div>
             {ev.executionFailure&&<pre className="max-h-24 overflow-auto break-all bg-slate-100 p-2">{explainCode(ev.executionFailure,lang==="zh","執行失敗原因","Reason for failure")}</pre>}
             <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-100 p-2">{ev.rawResponse??(lang==="zh"?"NOT_CAPTURED / WITHHELD（未記錄或已隱藏）":"NOT_CAPTURED / WITHHELD (not recorded or hidden)")}</pre>
             <p>{lang === "zh" ? "文件與片段來源" : "Document / Chunk lineage"}</p><pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-100 p-2">{showJson(ev.lineage)}</pre>
            </details>)}</td>
           <td className="max-w-[270px] p-2">
            {t.gateDecisions.length?t.gateDecisions.map(d=><details key={d.id} className="mb-2 rounded border p-2">
             <summary>{explainCode(d.gate, lang === "zh", "檢查項目", "Check")} · {explainCode(d.outcome, lang === "zh", "判定", "Decision")}</summary>
             <p>{explainCode(d.firedCondition, lang === "zh", "觸發條件", "Condition met")}</p>
             <p>{explainCode(d.faultClass, lang === "zh", "問題類別", "Problem type")}</p>
             <p>{explainCode(d.selectedFallback??missing, lang === "zh", "替代回覆", "Fallback reply")}</p>
             <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-all">{showJson(d.perDemand)}</pre>
             <small>{explainCode(d.source,lang==="zh","判決來源","Decision source")} {lang==="zh"?"未記錄的歷史判決不可還原。":"Past decisions cannot be recovered if they were not recorded."}</small>
            </details>):<span className="text-amber-700">{lang==="zh"?"NOT_CAPTURED（歷史判決未記錄）":"NOT_CAPTURED (historical decisions were not recorded)"}</span>}
            {t.answers.map(a=><details key={a.id} className="my-2"><summary>{lang === "zh" ? "過往回覆的記錄原因" : "Recorded reasons for earlier replies"}</summary>
             <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all">{showJson(a.metadata)}</pre>
            </details>)}
           </td>
           <td className="max-w-[270px] p-2">{t.answers.length?t.answers.map(a=><div key={a.id} className="mb-2">
            <div className="whitespace-pre-wrap break-words">{a.text}</div>
            <details><summary className="cursor-pointer text-slate-500">{lang === "zh" ? "證據判定與依據" : "Evidence decision／Grounding"}</summary>
             <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-100 p-2">{showJson(a.metadata)}</pre>
            </details>
           </div>):<span className="text-amber-700">{explainCode("REPLY_NOT_LINKED",lang==="zh","未能核實回覆屬於哪一句提問","Reply could not be linked to a question")}</span>}</td>
          </tr>)}</tbody>
         </table>
         {(loaded[c.id].unlinkedReplies?.length??0)>0&&<details className="border-t p-3">
          <summary className="cursor-pointer">{lang === "zh" ? "未核實原始訊息關聯的 AI／客服回覆" : "Assistant/Agent replies without verified source linkage"}</summary>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all">{showJson(loaded[c.id].unlinkedReplies)}</pre>
         </details>}
{loaded[c.id].pageError&&<p role="alert" className="p-3 text-amber-700">
           {lang === "zh" ? "載入更多資料失敗：" : "Load more failed:"} {loaded[c.id].pageError}{lang === "zh" ? "，之前的證據仍可查閱。" : <>; earlier evidence remains available.</>}
         </p>}
         {loaded[c.id].nextOffset!=null&&
          <button type="button" disabled={busy===c.id} onClick={()=>void loadMore(c.id,loaded[c.id].nextOffset!)}
           className="m-3 rounded border px-3 py-1">{lang === "zh" ? "載入更多訊息" : "Load more messages"}</button>}
        </div>}
       </div>}
      </td>
      <td className="p-3">{new Date(c.createdAt).toLocaleString()}</td>
      <td className="p-3">{explainCode(c.status, lang === "zh", "對話狀態", "Conversation state")}</td>
      <td className="p-3 font-mono">{c.channelId?.slice(0,8)??"—"}</td>
     </tr>)}</tbody>
    </table>
    {filtered.length===0&&<div className="p-6 text-sm text-slate-500">{lang === "zh" ? "本公司沒有符合條件的對話" : "No matching tenant-scoped conversations"}</div>}
   </div>}
 </div>;
}

function explainCode(value: unknown, zh: boolean, labelZh: string, labelEn: string) {
  const code = String(value ?? "NOT_CAPTURED");
  const meanings: Record<string, [string, string]> = {
    CAPTURED: ["已記錄", "Recorded"], WITHHELD: ["已隱藏", "Hidden"],
    NOT_VERIFIED: ["未能核實", "Not verified"], DISPATCHED: ["要求已發出", "Request sent"],
    NOT_DISPATCHED: ["要求未發出", "Request not sent"], NOT_MATCHED: ["來源不符", "Source mismatch"],
    KB_NOT_DISPATCHED_SEMANTIC_FAILURE: ["未能理解提問，因此未搜尋知識庫", "Unable to interpret question, so no search was sent"],
    MATCH: ["來源吻合", "Source verified"], MISMATCH: ["來源不符", "Source mismatch"],
    NOT_CAPTURED: ["沒有記錄", "Not recorded"], UNKNOWN: ["未能確認", "Unknown"],
    SUCCESS: ["完成", "Completed"], FAILED: ["處理失敗", "Failed"], BLOCKED: ["已攔截", "Blocked"],
    PASS: ["通過", "Passed"], FAIL: ["不通過", "Failed"], ALLOW: ["允許", "Allowed"],
    REJECT: ["拒絕", "Rejected"], SENT: ["已送出", "Sent"], NOT_SENT: ["未送出", "Not sent"],
    OPEN: ["待處理", "Open"], PENDING: ["跟進中", "In progress"], RESOLVED: ["已解決", "Resolved"],
    CLOSED: ["已結案", "Closed"], GENERATE_REPLY: ["產生回覆", "Write a reply"],
    AGENT_ASSIST: ["協助客服", "Assist an agent"], "—": ["無錯誤記錄", "No error recorded"],
  };
  const pair = meanings[code.toUpperCase().replace(/-/g, "_")];
  return code + " (" + (pair?.[zh ? 0 : 1] ?? (zh ? labelZh : labelEn)) + ")";
}
