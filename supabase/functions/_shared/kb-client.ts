import { createKBRequestBudget, KB_ADMISSION_TIMEOUT_MS } from "./kb-error-contract.ts";
import { executionFailure, failureFromError, safeExecutionCode, type ExecutionFailure } from "./execution-failure.ts";
import { legacyPreactivationAuthority } from "./uat-execution-contract.ts";
import { accountedModelFetch } from "./model-attempt-accounting.ts";
import { bindRagServiceDocument, ragServiceDocument, ragValidationRule, prepareManagedRagServiceRead, bindManagedRagApiResponse, isBoundInboxResponse } from "./preview-kb-query-embedding.ts";
import {
  prepareRemoteRetrieval,
  remoteAccountingSecret,
} from "./remote-model-accounting.ts";
// supabase/functions/_shared/kb-client.ts
// Canonical Singapore KB adapter + secure pre-activation scope.
//
// Security invariants:
// - Canonical AI Chatbot company identity always wins locally.
// - A server-side mapping resolves that UUID to Singapore company/tenant identity.
// - Browser request bodies never select company/tenant/key scope.
// - Singapore RAG company_id is emitted only from the trusted server mapping.
// - Pre-activation never fabricates AI Chatbot company_id.
// - Opaque credentials never leave the server.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { getSupabaseAdminKey } from "./supabase-admin-key.ts";
import {
  type KBAuthHeaderMode,
  resolveSingaporeCredential,
  singaporeCredentialHeaders,
  type KBCredential,
} from "./kb-auth.ts";
import {
  type AggregationAuthorityMetadata,
  type AggregationDocumentCandidate,
  parseAggregationResponse,
} from "./kb-aggregation-response.ts";
import { isC3NonproductionProject } from "./nonproduction-secret.ts";

export interface KBQueryInput {
  query: string;
  top_k: number;
}
const KB_DIAGNOSTIC_STAGES = new Set([
  "auth", "membership", "tenant_scope", "inbox_admission", "credential",
  "accounting_admission", "remote_preparation", "remote_preparation_http",
  "rag_transport", "response_binding", "response_binding_http", "response_decode",
  "authority_validation", "expansion", "rerank", "retrieval_execution",
]);
export type KBStage = "auth" | "membership" | "tenant_scope" | "inbox_admission" |
  "credential" | "accounting_admission" | "remote_preparation" | "remote_preparation_http" |
  "rag_transport" | "response_binding" | "response_binding_http" | "response_decode" |
  "authority_validation" | "expansion" | "rerank" | "retrieval_execution";
type KBStageDetail = { duration_ms?: number; http_status?: number; call?: number; timeout_ms?: number; code?: string };
// Diagnostics project closed labels only; they do not create another typed
// business-failure boundary or turn an unknown provider error into a decision.
function kbDiagnosticCode(error: unknown): string | undefined {
  try {
    if (error instanceof Error && error.name === "AbortError") return "LLM_TIMEOUT";
    return error && typeof error === "object" && "code" in error ? safeExecutionCode(error.code) ?? undefined : undefined;
  } catch { return undefined; }
}
/** Observational only: no body, query, URL, credential, provider error or client-selected scope. */
export function createKBStageDiagnostics(operationId?: string) {
  const idPattern = "[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}";
  const requestId = typeof operationId === "string" && new RegExp(`^(?:kb:(?:kb-search-proxy|agent-assist|generate-reply):)?${idPattern}(?::${idPattern})?$`, "i").test(operationId)
    ? operationId : crypto.randomUUID();
  const started = Date.now();
  const event = (stage: KBStage, outcome: "start" | "complete" | "error" | "abort", detail: KBStageDetail = {}) => {
    if (!KB_DIAGNOSTIC_STAGES.has(stage)) return;
    const numeric: Record<string, number> = {};
    for (const key of ["duration_ms", "http_status", "call", "timeout_ms"] as const) {
      const n = detail[key];
      if (typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 86400000) numeric[key] = n;
    }
    // Logging failure must not change admission, dispatch or an unknown outcome.
    try { console.log(JSON.stringify({ endpoint: "kb-stage", request_id: requestId, stage, outcome,
      elapsed_ms: Date.now() - started, ...numeric, ...(safeExecutionCode(detail.code) ? { code: detail.code } : {}) })); } catch { /* no operational side effect */ }
  };
  return { event, async run<T>(stage: KBStage, action: () => Promise<T>): Promise<T> {
    const start = Date.now(); event(stage, "start");
    try {
      const result = await action(); event(stage, "complete", { duration_ms: Date.now() - start,
        ...(result instanceof Response ? { http_status: result.status } : {}) }); return result;
    } catch (error) { event(stage, error instanceof Error && error.name === "AbortError" ? "abort" : "error", { duration_ms: Date.now() - start, code: kbDiagnosticCode(error) }); throw error; }
  } };
}
export type KBScopeMode = "canonical" | "pre_activation" | "demo";
export interface KBResolvedScope {
  mode: KBScopeMode;
  aiCompanyId: string | null;
  singaporeTenantId: string;
  /** Only set by an active verified Company UUID -> tenant DB binding. */
  managedBinding?: boolean;
  managedPreview?: boolean;
  legacyAuthority?: object;
}
export interface KBFullChunk {
  document_id: string;
  doc_id?: string;
  chunk_id?: string;
  chunk_index?: number;
  title?: string;
  content: string;
  score: number;
  chunk_type: "rag_summary" | "full_content" | "faq_pair" | "section";
  source_type: string;
  status: "published" | "historical" | "superseded" | "cancelled" | "draft" | "unknown";
}
export interface KBCitationChunk {
  retrieval_relevance?: string;
  display_label: string;
  content: string;
  score: number;
  source_type: string;
  document_id?: string;
  chunk_id?: string;
  chunk_index?: number;
  chunk_type?: string;
}
export interface KBLLMContextEvidence {
  document_id: string;
  chunk_id?: string;
  chunk_index?: number;
  content: string;
  score: number;
  source_type: string;
}
export interface KBLLMContext {
  selected_document_id: string;
  orientation_summary: string | null;
  full_content_evidence: KBLLMContextEvidence[];
}
export interface KBRagMeta {
  document_score: number;
  highest_chunk_score: number;
  second_highest_chunk_score: number;
  returned_summary_count: number;
  returned_full_content_count: number;
  dropped_without_document_id: number;
  dropped_without_content: number;
}
export interface KBDocumentCandidate {
  document_id: string;
  title: string;
  source_type: string;
  document_score: number;
  chunks: KBFullChunk[];
  citations: KBCitationChunk[];
  llm_context: KBLLMContext;
  meta: KBRagMeta;
  // Optional for backward-compatible in-process callers and old fixtures. The
  // Singapore aggregation parser always supplies this object.
  authority?: AggregationAuthorityMetadata;
}

export type KBRawEvidenceCapture={
 request_body:string;http_status:number;
 capture_state:"CAPTURED"|"WITHHELD_OVERSIZED"|"WITHHELD_SENSITIVE"|"WITHHELD_UNVERIFIED"|"INCOMPLETE_BODY";
 response_sha256:string|null;response_bytes:number|null;response_json_raw:string|null;
 capture_origin?:"UPSTREAM_HTTP"|"BOUND_RESPONSE";
 body_complete?:boolean;operation_id?:string|null;
 normalized_response_sha256?:string|null;normalized_response_bytes?:number|null;
};
const MAX_ADMIN_KB_RAW_BYTES=65536;
/** Original KB HTTP response body (not headers or reconstructed evidence). No extra upstream call. */
export async function captureKBRawEvidence(requestBody:string,rawText:string,httpStatus:number):Promise<KBRawEvidenceCapture>{
 const bytes=new TextEncoder().encode(rawText),digest=await crypto.subtle.digest("SHA-256",bytes);
 const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
 const oversized=bytes.length>MAX_ADMIN_KB_RAW_BYTES;
 const sensitive=/-----BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY-----|"(?:private_key|api_key|access_token|refresh_token|service_role_key|password|authorization)"\s*:|\bBearer\s+[A-Za-z0-9._~-]{20,}/iu.test(rawText);
return {request_body:requestBody,http_status:httpStatus,
 capture_state:oversized?"WITHHELD_OVERSIZED":sensitive?"WITHHELD_SENSITIVE":"CAPTURED",
 capture_origin:"BOUND_RESPONSE",body_complete:true,
 response_sha256:hash,response_bytes:bytes.length,response_json_raw:oversized||sensitive?null:rawText};
}
/** Capture exactly one upstream RAG response before any binder reconstruction.
 * Reading a clone preserves Response identity and server-only provenance.
 * There is no new upstream call and no await before the original I/O. */
export async function captureKBTransportResponse(response:Response,requestBody:string):Promise<KBRawEvidenceCapture>{
 const incomplete=():KBRawEvidenceCapture=>({request_body:requestBody,http_status:response.status,
   capture_state:"INCOMPLETE_BODY",capture_origin:"UPSTREAM_HTTP",body_complete:false,
   response_sha256:null,response_bytes:null,response_json_raw:null});
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 try{
   reader=response.clone().body?.getReader();if(!reader)return incomplete();
   const parts:Uint8Array[]=[];let n=0;
   for(;;){const part=await reader.read();if(part.done)break;n+=part.value.byteLength;
     if(n>2_000_000){void reader.cancel().catch(()=>undefined);return incomplete();}
     parts.push(part.value);}
   const bytes=new Uint8Array(n);let pos=0;for(const part of parts){bytes.set(part,pos);pos+=part.byteLength;}
   const digest=await crypto.subtle.digest("SHA-256",bytes);
   const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
   let raw:string;try{raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}
   catch{return {request_body:requestBody,http_status:response.status,
     capture_state:"WITHHELD_SENSITIVE",capture_origin:"UPSTREAM_HTTP",body_complete:true,
     response_sha256:hash,response_bytes:n,response_json_raw:null};}
   const safe=await captureKBRawEvidence(requestBody,raw,response.status);
   return {...safe,capture_origin:"UPSTREAM_HTTP",body_complete:true,response_sha256:hash,response_bytes:n};
 }catch{return incomplete();}
 finally{try{reader?.releaseLock();}catch{/* cancelled clone */}}
}

export interface KBRagResponse {
  success: boolean;
  audit_receipt?: KBRawEvidenceCapture;
  chunks: KBFullChunk[];
  citations: KBCitationChunk[];
  documents: KBDocumentCandidate[];
  // Backward-compatible single-document fields are populated only when the
  // producer returned exactly one candidate. New callers must use documents[].
  llm_context?: KBLLMContext;
  meta?: KBRagMeta;
  selected_document_id?: string;
  dropped_without_document_id?: number;
  dropped_without_content?: number;
  error_code?: string;
  diagnostic_code?: string;
  failure?: ExecutionFailure;
}
export interface KBEndpointConfig {
  baseUrl: string;
  ragUrl: string;
  signingSecret?: string;
  jwtTtlSec: number;
  defaultToken?: string;
  tenantTokens: Record<string, string>;
  tenantApiKeys: Record<string, string>;
  apiKeyHeaderMode: KBAuthHeaderMode;
  localProjectAuth?: boolean;
}
export interface KBPreActivationActor {
  userId: string;
  allowPreActivation: true;
}

const SINGAPORE_KB_DEFAULT_BASE_URL =
  "https://py.ebixmall.com/py-knowledge-base";
const SINGAPORE_RAG_PATH = "/api/v1/rag/context-search";
const KB_DEFAULT_TIMEOUT_MS = 12000;
// One transport only. Admission, outer cancellation and the 75s generation
// deadline remain independent. No client-supplied timeout or tenant switch.
export function kbTransportWindow(scope: KBResolvedScope, requested?: number): number {
  return requested ?? (scope.managedBinding && scope.managedPreview ? 24_000 : KB_DEFAULT_TIMEOUT_MS);
}
const KB_MAX_DOCUMENT_CANDIDATES = 10;
const PREACTIVATION_ROLES = new Set(["admin", "supervisor"]);
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type QueryDbClient = { from: (relation: string) => any };

function normalizeBaseUrl(
  raw: string,
): { baseUrl: string; ragUrl: string } | null {
  const value = raw.trim().replace(/\/+$/, "");
  if (!value) return null;
  try {
    const url = new URL(value);
    const isLocal = url.hostname === "localhost" ||
      url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !isLocal) return null;
  } catch {
    return null;
  }
  return value.endsWith(SINGAPORE_RAG_PATH)
    ? { baseUrl: value.slice(0, -SINGAPORE_RAG_PATH.length), ragUrl: value }
    : { baseUrl: value, ragUrl: `${value}${SINGAPORE_RAG_PATH}` };
}

export function parseStringMap(
  raw: string | undefined | null,
): Record<string, string> | null {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const out: Record<string, string> = {};
    for (
      const [key, value] of Object.entries(parsed as Record<string, unknown>)
    ) {
      if (typeof value !== "string" || !key.trim() || !value.trim()) {
        return null;
      }
      out[key.trim()] = value.trim();
    }
    return out;
  } catch {
    return null;
  }
}

export function resolveKBEndpoint(): KBEndpointConfig | null {
  if (isC3NonproductionProject()) {
    const projectUrl = Deno.env.get("SUPABASE_URL")?.trim().replace(/\/+$/, "");
    const normalized = projectUrl
      ? normalizeBaseUrl(`${projectUrl}/functions/v1/kb-nonproduction-runtime`)
      : null;
    if (!normalized) return null;
    return {
      ...normalized,
      jwtTtlSec: 300,
      tenantTokens: {},
      tenantApiKeys: {},
      apiKeyHeaderMode: "authorization",
      localProjectAuth: true,
    };
  }
  const configured = Deno.env.get("KB_SINGAPORE_BASE_URL") ??
    Deno.env.get("KB_RAG_ENDPOINT") ??
    Deno.env.get("KB_RAG_BASE_URL") ??
    SINGAPORE_KB_DEFAULT_BASE_URL;
  const normalized = normalizeBaseUrl(configured);
  if (!normalized) return null;

  const tenantTokens = parseStringMap(
    Deno.env.get("KB_RAG_TENANT_TOKENS_JSON"),
  );
  const tenantApiKeys = parseStringMap(
    Deno.env.get("KB_SINGAPORE_TENANT_API_KEYS_JSON"),
  );
  if (tenantTokens === null || tenantApiKeys === null) return null;

  const headerRaw = (Deno.env.get("KB_SINGAPORE_API_KEY_HEADER") ?? "x-api-key")
    .trim().toLowerCase();
  if (headerRaw !== "authorization" && headerRaw !== "x-api-key") return null;

  const ttlRaw = Number.parseInt(
    Deno.env.get("KB_SINGAPORE_JWT_TTL_SEC") ?? "300",
    10,
  );
  return {
    ...normalized,
    signingSecret: Deno.env.get("KB_SINGAPORE_JWT_SECRET")?.trim() || undefined,
    jwtTtlSec: Number.isInteger(ttlRaw) && ttlRaw >= 60 && ttlRaw <= 900
      ? ttlRaw
      : 300,
    defaultToken: Deno.env.get("KB_RAG_TOKEN")?.trim() || undefined,
    tenantTokens,
    tenantApiKeys,
    apiKeyHeaderMode: headerRaw as KBAuthHeaderMode,
  };
}

export type TenantResolutionReason =
  | "KB_DB_CONFIG_MISSING"
  | "KB_CONVERSATION_LOOKUP_FAILED"
  | "KB_CONVERSATION_NOT_FOUND"
  | "KB_TENANT_MAPPING_CONFIG_INVALID"
  | "KB_TENANT_MAPPING_UNRESOLVED"
  | "KB_TENANT_IDENTITY_CONFLICT"
  | "KB_DEMO_DISABLED"
  | "KB_DEMO_CONFIG_MISSING"
  | "KB_PREACTIVATION_DISABLED"
  | "KB_PREACTIVATION_CONFIG_MISSING"
  | "KB_PREACTIVATION_MEMBERSHIP_PRESENT"
  | "KB_PREACTIVATION_ROLE_LOOKUP_FAILED"
  | "KB_PREACTIVATION_ROLE_FORBIDDEN";

export type TenantResolutionResult =
  | { resolved: true; scope: KBResolvedScope }
  | { resolved: false; reason: TenantResolutionReason };

function trustedWidgetLiveTestActor(
  metadataSource: unknown,
): KBPreActivationActor | undefined {
  if (
    !metadataSource || typeof metadataSource !== "object" ||
    Array.isArray(metadataSource)
  ) return;
  const m = metadataSource as Record<string, unknown>;
  const owner = typeof m.owner_user_id === "string" ? m.owner_user_id : "";
  if (
    m.source !== "widget_live_test" || m.widget_live_test !== true ||
    m.exclude_training !== true || !UUID_RE.test(owner)
  ) return;
  return { userId: owner, allowPreActivation: true };
}

async function resolvePreActivationScope(
  sb: QueryDbClient,
  actor: KBPreActivationActor | undefined,
  conversation: string,
): Promise<TenantResolutionResult> {
  if (!actor?.allowPreActivation) {
    return { resolved: false, reason: "KB_TENANT_MAPPING_UNRESOLVED" };
  }
  if (Deno.env.get("KB_PREACTIVATION_ENABLED") !== "true") {
    return { resolved: false, reason: "KB_PREACTIVATION_DISABLED" };
  }
  const tenantId = Deno.env.get("KB_PREACTIVATION_TENANT_ID")?.trim();
  if (!tenantId) {
    return { resolved: false, reason: "KB_PREACTIVATION_CONFIG_MISSING" };
  }

  const { data: memberships, error: membershipError } = await sb
    .from("company_membership").select("company_id, is_active").eq(
      "user_id",
      actor.userId,
    );
  if (membershipError) {
    return { resolved: false, reason: "KB_PREACTIVATION_ROLE_LOOKUP_FAILED" };
  }
  if ((memberships ?? []).length > 0) {
    return { resolved: false, reason: "KB_PREACTIVATION_MEMBERSHIP_PRESENT" };
  }

  const { data: roles, error: roleError } = await sb
    .from("user_roles").select("role").eq("user_id", actor.userId);
  if (roleError) {
    return { resolved: false, reason: "KB_PREACTIVATION_ROLE_LOOKUP_FAILED" };
  }
  const allowed = (roles ?? []).some((row: { role?: unknown }) =>
    PREACTIVATION_ROLES.has(String(row.role ?? ""))
  );
  if (!allowed) {
    return { resolved: false, reason: "KB_PREACTIVATION_ROLE_FORBIDDEN" };
  }

  return {
    resolved: true,
    scope: {
      mode: "pre_activation",
      legacyAuthority: await legacyPreactivationAuthority(sb as any, actor.userId, tenantId, conversation),
      aiCompanyId: null,
      singaporeTenantId: tenantId,
    },
  };
}

export async function resolveTenantScope(
  conversationId: string | null,
  actor?: KBPreActivationActor,
  authoritativeCompanyId?: unknown,
): Promise<TenantResolutionResult> {
  if (conversationId) {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    let serviceRoleKey = "";
    try {
      serviceRoleKey = getSupabaseAdminKey();
    } catch {
      serviceRoleKey = "";
    }
    if (!supabaseUrl || !serviceRoleKey) {
      return { resolved: false, reason: "KB_DB_CONFIG_MISSING" };
    }
    const sb = createClient(supabaseUrl, serviceRoleKey);
    const { data: conv, error: convErr } = await sb
      .from("conversations")
      .select("company_id, channel_config_id, metadata_source")
      .eq("id", conversationId).maybeSingle();
    if (convErr) {
      return { resolved: false, reason: "KB_CONVERSATION_LOOKUP_FAILED" };
    }
    if (!conv) return { resolved: false, reason: "KB_CONVERSATION_NOT_FOUND" };

    let channelCompanyId: string | null = null;
    if (conv.channel_config_id) {
      const { data: channel, error: channelErr } = await sb
        .from("channel_config").select("company_id").eq(
          "id",
          conv.channel_config_id,
        ).maybeSingle();
      if (channelErr) {
        return { resolved: false, reason: "KB_CONVERSATION_LOOKUP_FAILED" };
      }
      channelCompanyId = channel?.company_id
        ? String(channel.company_id)
        : null;
    }

    const conversationCompanyId = conv.company_id
      ? String(conv.company_id)
      : null;
    if (
      conversationCompanyId && channelCompanyId &&
      conversationCompanyId !== channelCompanyId
    ) {
      return { resolved: false, reason: "KB_TENANT_IDENTITY_CONFLICT" };
    }
    const resolvedCompanyId = conversationCompanyId ?? channelCompanyId;
    // The calling runtime has already loaded the authoritative conversation.
    // A second lookup must agree before mapping that company to Singapore KB.
    if (
      authoritativeCompanyId != null &&
      (typeof authoritativeCompanyId !== "string" ||
        authoritativeCompanyId !== resolvedCompanyId)
    ) {
      return { resolved: false, reason: "KB_TENANT_IDENTITY_CONFLICT" };
    }
    if (!resolvedCompanyId) {
      const trustedActor = actor ??
        trustedWidgetLiveTestActor(conv.metadata_source);
      return await resolvePreActivationScope(sb, trustedActor, conversationId);
    }

    const { data: company, error: companyErr } = await sb
      .from("company").select("id, is_active").eq("id", resolvedCompanyId)
      .maybeSingle();
    if (companyErr) {
      return { resolved: false, reason: "KB_CONVERSATION_LOOKUP_FAILED" };
    }
    if (!company || company.is_active !== true) {
      return { resolved: false, reason: "KB_TENANT_MAPPING_UNRESOLVED" };
    }

    let singaporeTenantId: string | undefined;
    let managedBinding = false;
    // Canonical development-managed binding supersedes legacy env only when
    // an ACTIVE, Company-owned row with a protected secret reference exists.
    // A disabled or malformed row is an explicit denial, never env fallback.
    const { data: managed, error: managedErr } = await sb
      .from("company_kb_tenant_binding")
      .select("kb_tenant_id,is_active,api_key_secret_ref")
      .eq("company_id", String(company.id)).maybeSingle();
    if (managedErr && !["42P01","PGRST205"].includes(String(managedErr.code ?? ""))) {
      return { resolved: false, reason: "KB_TENANT_MAPPING_CONFIG_INVALID" };
    }
    if (managed) {
      if (managed.is_active !== true || typeof managed.kb_tenant_id !== "string" ||
          !/^[1-9]\d{0,15}$/.test(managed.kb_tenant_id) ||
          !UUID_RE.test(String(managed.api_key_secret_ref ?? ""))) {
        return { resolved: false, reason: "KB_TENANT_MAPPING_UNRESOLVED" };
      }
      // Scope remains derived from the authorized persisted conversation,
      // never browser-supplied Tenant ID or email.
      singaporeTenantId = managed.kb_tenant_id;
      managedBinding = true;
    } else if (isC3NonproductionProject()) {
      const { data: tenant, error: tenantError } = await sb
        .from("c3_nonprod_kb_tenant")
        .select("external_tenant_id,is_active")
        .eq("company_id", String(company.id))
        .maybeSingle();
      if (tenantError) {
        return { resolved: false, reason: "KB_CONVERSATION_LOOKUP_FAILED" };
      }
      singaporeTenantId = tenant?.is_active === true
        ? String(tenant.external_tenant_id ?? "").trim()
        : undefined;
    } else {
      const tenantMap = parseStringMap(
        Deno.env.get("KB_SINGAPORE_TENANT_MAP_JSON"),
      );
      if (tenantMap === null) {
        return { resolved: false, reason: "KB_TENANT_MAPPING_CONFIG_INVALID" };
      }
      singaporeTenantId = tenantMap[String(company.id)]?.trim();
    }
    if (!singaporeTenantId) {
      return { resolved: false, reason: "KB_TENANT_MAPPING_UNRESOLVED" };
    }
    return {
      resolved: true,
      scope: {
        mode: "canonical",
        aiCompanyId: String(company.id),
        singaporeTenantId,
        ...(managedBinding ? { managedBinding: true } : {}),
        ...(managedBinding && conv.metadata_source?.execution_class==="authenticated_managed_preview"
          ? { managedPreview: true } : {}),
      },
    };
  }

  if (Deno.env.get("KB_DEMO_MODE") !== "true") {
    return { resolved: false, reason: "KB_DEMO_DISABLED" };
  }
  const tenantId = Deno.env.get("KB_DEMO_TENANT_ID")?.trim();
  if (!tenantId) return { resolved: false, reason: "KB_DEMO_CONFIG_MISSING" };
  return {
    resolved: true,
    scope: { mode: "demo", aiCompanyId: null, singaporeTenantId: tenantId },
  };
}

export function singaporeCompanyIdFromScope(
  scope: KBResolvedScope,
): number | null {
  if (!/^[1-9]\d*$/.test(scope.singaporeTenantId)) return null;
  const n = Number(scope.singaporeTenantId);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function mapDocumentCandidate(
  candidate: AggregationDocumentCandidate,
): KBDocumentCandidate {
  const authorityStatus = candidate.authority.publication_state?.toLowerCase();
  const authorityCurrentness = candidate.authority.currentness;
  const chunkStatus: KBFullChunk["status"] =
    authorityStatus === "draft" || authorityStatus === "unpublished"
      ? "draft"
      : authorityCurrentness === "historical" ||
          authorityCurrentness === "superseded" ||
          authorityCurrentness === "cancelled"
      ? authorityCurrentness
      : authorityStatus === "published" || authorityStatus === "live"
      ? "published"
      : "unknown";
  return {
    document_id: candidate.document_id,
    title: candidate.title,
    source_type: candidate.source_type,
    document_score: candidate.document_score,
    chunks: candidate.chunks.map((c) => ({
      document_id: c.document_id,
      doc_id: c.document_id,
      ...(c.chunk_id ? { chunk_id: c.chunk_id } : {}),
      ...(Number.isSafeInteger(c.chunk_index) && c.chunk_index! >= 0 ? {chunk_index:c.chunk_index} : {}),
      title: c.title,
      content: c.content,
      score: c.score,
      chunk_type: c.chunk_type,
      source_type: c.source_type,
      status: chunkStatus,
    })),
    citations: candidate.citations,
    llm_context: candidate.llm_context,
    meta: candidate.meta,
    authority: candidate.authority,
  };
}

/** Resolves a managed tenant credential directly from the existing Supabase
 * Vault-backed service-role accessor. No secret reaches logs, client or UI.
 * prepareManagedRagServiceRead invokes the existing kb_binding_secret_v1 accessor.
 * A managed row never falls back to legacy env credentials on any failure. */
const managedCredentialReads = new WeakMap<object,object>();
async function resolveManagedSingaporeCredential(scope: KBResolvedScope, requestBody:string,
  endpoint:KBEndpointConfig, context?:{conversationId:string;operationId:string}): Promise<KBCredential> {
  if (!scope.managedBinding || !scope.aiCompanyId || !UUID_RE.test(scope.aiCompanyId)) {
    return { ok: false, error_code: "KB_MANAGED_SCOPE_INVALID" };
  }
  const url = Deno.env.get("SUPABASE_URL");
  if (!url) return { ok: false, error_code: "KB_MANAGED_DB_UNAVAILABLE" };
  try {
    const sb = createClient(url, getSupabaseAdminKey());
    const read=await prepareManagedRagServiceRead(sb,{
      company:scope.aiCompanyId,tenant:scope.singaporeTenantId,
      conversation:context?.conversationId ?? "",operation:context?.operationId ?? "",
      endpoint:endpoint.ragUrl,requestBody,
    });
    const credential:KBCredential={ok:true,kind:"api_key",value:read.credential};
    managedCredentialReads.set(credential,read.authority);
    return credential;
  } catch {
    return { ok: false, error_code: "KB_MANAGED_CREDENTIAL_UNAVAILABLE" };
  }
}

export async function fetchKBRag(
  queryInput: KBQueryInput,
  scope: KBResolvedScope,
  endpointCfg: KBEndpointConfig,
  opts?: { timeoutMs?: number; signal?: AbortSignal; uatContext?: {conversationId: string; operationId: string; sourceMessageId?: string} },
): Promise<KBRagResponse> {
  const diagnostic = createKBStageDiagnostics(opts?.uatContext?.operationId);
  let phase: KBStage = "credential";
  const query = queryInput.query.trim();
  if (!query) {
    return { success: true, chunks: [], citations: [], documents: [], failure:executionFailure("KB_NO_MATCH") };
  }
  if (query.length > 1000 || new TextEncoder().encode(query).length > 2048) {
    return {success:false,chunks:[],citations:[],documents:[],error_code:"KB_QUERY_BUDGET_EXCEEDED",
      failure:executionFailure("SEMANTIC_INPUT_LIMIT",{stage:"canonical_validation"})};
  }

  const companyId = singaporeCompanyIdFromScope(scope);
  if (companyId === null) {
    return {
      success: false,
      chunks: [],
      citations: [],
      documents: [],
      error_code: "KB_COMPANY_ID_INVALID",
    };
  }

  const parameters = {
    query,
    company_id: companyId,
    candidate_top_k: Math.max(queryInput.top_k, 10),
    max_documents: KB_MAX_DOCUMENT_CANDIDATES,
    max_summary_chunks: 1,
    max_full_content_chunks: 3,
  };
  let emptyResponse: Response | undefined;
  const attemptSearch = async (attempt:1|2, previous?:Response):Promise<KBRagResponse> => {
  const requestBody = JSON.stringify({...parameters,score_threshold:attempt===1 ? 0.60 : 0.40});
  const transportMs = kbTransportWindow(scope, opts?.timeoutMs);
  const admissionBudget = createKBRequestBudget(KB_ADMISSION_TIMEOUT_MS, opts?.signal);
  let credential: KBCredential;
  try { credential = await admissionBudget.run(async () => endpointCfg.localProjectAuth
    ? {
      ok: true as const,
      kind: "bearer" as const,
      value: getSupabaseAdminKey(),
    }
    : await diagnostic.run("credential", () => scope.managedBinding
      ? resolveManagedSingaporeCredential(scope, requestBody, endpointCfg, opts?.uatContext)
      : resolveSingaporeCredential(scope, endpointCfg))); }
  catch (error) { admissionBudget.dispose(); if (!admissionBudget.signal.aborted) throw error; return {success:false,chunks:[],citations:[],documents:[],error_code:"KB_TIMEOUT",failure:executionFailure("LLM_TIMEOUT",{stage:"timeout"})}; }

  if (!credential.ok) {
    admissionBudget.dispose();
    diagnostic.event("credential", "error", { code: "KB_TOOL_FAILURE" });
    return {
      success: false,
      chunks: [],
      citations: [],
      documents: [],
      error_code: credential.error_code,
      failure:executionFailure("KB_TOOL_FAILURE",{stage:"config"}),
    };
  }

  const controller = {signal:admissionBudget.signal};
  const started=Date.now();
  let dispatched = false;
  const operation = async (): Promise<KBRagResponse> => {
  const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  const trace=(stage:"kb_scope_resolved"|"kb_admission_or_transport_result",failure?:ExecutionFailure,status?:number,reason?:unknown,rule?:string)=>{
    if(!uuid.test(opts?.uatContext?.sourceMessageId ?? "") || !uuid.test(opts?.uatContext?.conversationId ?? ""))return;
    console.log(JSON.stringify({endpoint:"generate-reply",stage,conversation_id:opts!.uatContext!.conversationId,
      source_message_id:opts!.uatContext!.sourceMessageId,company_id:scope.aiCompanyId,
      canonical_kb_tenant:/^[a-z0-9_-]{1,100}$/i.test(scope.singaporeTenantId) ? scope.singaporeTenantId : null,
      endpoint_class:"singapore_context_search",elapsed_ms:Date.now()-started,
      ...(failure ? {failure_code:failure.code,failure_stage:failure.stage} : {}),...(status ? {http_status:status} : {}),...(rule ? {validation_rule:rule} : {}),
      ...(typeof reason==="string" && ["KB_RAG_RESPONSE_INVALID","KB_RAG_AUTHORITY_MISSING","KB_RAG_TENANT_CONFLICT","KB_RAG_AUTHORITY_CONFLICT","KB_RAG_CHUNK_INVALID","KB_RAG_CONTENT_MISMATCH"].includes(reason)?{authority_reason:reason}:{})}));
  };
  trace("kb_scope_resolved");
let response: Response;
 let observedTransport:Promise<KBRawEvidenceCapture>|null=null;
 const transportReceipt=async(allowBody:boolean):Promise<KBRawEvidenceCapture|undefined>=>{
   if(!observedTransport)return undefined;
   const r=await observedTransport;
   const bound={...r,operation_id:opts?.uatContext?.operationId??null};
   return allowBody?bound:{...bound,response_json_raw:null,
     capture_state:bound.capture_state==="INCOMPLETE_BODY"?"INCOMPLETE_BODY" as const:"WITHHELD_UNVERIFIED" as const};
 };
 let networkCalls = 0, admissionStarted = Date.now(), bindingStarted = 0, admissionOpen = true;
  const finishAdmission = () => {
    if (admissionOpen) diagnostic.event("accounting_admission", "complete", { duration_ms: Date.now() - admissionStarted });
    admissionOpen = false;
  };
  phase = "accounting_admission";
  diagnostic.event(phase, "start");
  const observedFetch: typeof fetch = async (input, init) => {
    const target = input instanceof Request ? input.url : String(input);
    const rag = target === endpointCfg.ragUrl;
    if (rag) { finishAdmission(); phase="rag_transport"; }
    const networkStage = rag ? "rag_transport" : phase === "response_binding" ? "response_binding_http" : "remote_preparation_http";
    diagnostic.event(networkStage, "start", { call: ++networkCalls });
    const start = Date.now();
    try {
const result = await fetch(input, init);
 // Only the exact Singapore context-search call, never preparation GETs.
 if(rag)observedTransport=captureKBTransportResponse(result,typeof init?.body==="string"?init.body:"");
 diagnostic.event(networkStage, "complete", { duration_ms: Date.now() - start, http_status: result.status, call: networkCalls });
      if (rag) { phase = "response_binding"; bindingStarted = Date.now(); diagnostic.event(phase, "start"); }
      return result;
    } catch (error) { diagnostic.event(networkStage, "error", { duration_ms: Date.now() - start, code: kbDiagnosticCode(error) }); throw error; }
  };
  try {
    admissionBudget.check();
    const init: RequestInit = {
      redirect: "error",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...singaporeCredentialHeaders(credential, endpointCfg),
      },
      body: requestBody,
      signal: controller.signal,
    };
    response = await accountedModelFetch(createClient(Deno.env.get("SUPABASE_URL")!, getSupabaseAdminKey()), {companyId:scope.aiCompanyId, legacyAuthority:scope.legacyAuthority, managedRead:managedCredentialReads.get(credential), conversationId:opts?.uatContext?.conversationId ?? null, operationId:opts?.uatContext?.operationId ?? "", provider:"singapore-kb",purpose:"kb_embedding",slot:"context-search",attempt,request:requestBody},endpointCfg.ragUrl,init,observedFetch,()=>{
      admissionBudget.check();
      finishAdmission();
      phase="rag_transport";
      // Only now, after final valid permission and permit checks, does the
      // actual transport receive its unchanged allowance.
      dispatched = true;
      admissionBudget.reset(transportMs);
    },async function accountingHeaders(admittedMode,originalPermit){
      finishAdmission();
      phase="remote_preparation";
      const headers = await diagnostic.run("remote_preparation", () => prepareRemoteRetrieval(
        scope.aiCompanyId,scope.singaporeTenantId,remoteAccountingSecret(credential,endpointCfg),
        endpointCfg.ragUrl,observedFetch,controller.signal,"kb",requestBody,admittedMode,originalPermit,
      ));
      phase="accounting_admission"; admissionStarted=Date.now(); admissionOpen=true; diagnostic.event(phase,"start");
      return headers;
    },previous);
    const admittedResponse=response;
    // Managed KB authority is independent of Frankie-only Preview permits.
    // It is minted only after the original admission and actual HTTP response,
    // using the exact Vault-bound request and a fresh mapping revision check.
    const managedRead=managedCredentialReads.get(credential);
    if(scope.managedBinding && !endpointCfg.localProjectAuth && response.ok) {
      if(!managedRead)throw Object.assign(new Error("KB_MANAGED_CREDENTIAL_UNAVAILABLE"),{code:"KB_TOOL_FAILURE"});
      if(!isBoundInboxResponse(response))response=await bindManagedRagApiResponse(response,managedRead,requestBody,endpointCfg.ragUrl);
      managedCredentialReads.delete(credential);
    }
    if (attempt===1) emptyResponse=admittedResponse;
    if (bindingStarted) diagnostic.event("response_binding", "complete", { duration_ms: Date.now() - bindingStarted });

  } catch (error) {
    const reason=error && typeof error==="object" && "reason" in error && typeof error.reason==="string" &&
      ["KB_RESPONSE_EMPTY","KB_RESPONSE_TOO_LARGE","KB_RESPONSE_INVALID_JSON","KB_RAG_RESPONSE_INVALID","KB_RAG_AUTHORITY_MISSING","KB_RAG_TENANT_CONFLICT","KB_RAG_AUTHORITY_CONFLICT","KB_RAG_CHUNK_INVALID","KB_RAG_CONTENT_MISMATCH"].includes(error.reason) ? error.reason : undefined;
    const failure=failureFromError(error,reason ? {stage:reason.startsWith("KB_RESPONSE_") ? "decode" : "canonical_validation"} : {});
    diagnostic.event(phase, "error", { code: failure.code });
    const observedStatus = error && typeof error === "object" && "remote_http_status" in error && typeof error.remote_http_status === "number" && error.remote_http_status >= 200 && error.remote_http_status < 300 ? error.remote_http_status : undefined;
    if (reason) diagnostic.event(reason.startsWith("KB_RESPONSE_") ? "response_decode" : "authority_validation", "error", { code: failure.code, http_status: observedStatus });
trace("kb_admission_or_transport_result",failure,observedStatus,error && typeof error==="object" && "reason" in error ? error.reason : undefined,ragValidationRule(error));
 const deniedReceipt=await transportReceipt(false);
 return {
success:false,chunks:[],citations:[],documents:[],
 ...(deniedReceipt?{audit_receipt:deniedReceipt}:{}),
 // Preserve transport labels; propagate actual closed admission failures
      // rather than hiding a provider/remote-scope denial as a generic fetch error.
      ...(error && typeof error==="object" && "code" in error && !(error instanceof DOMException)
        ? {error_code:failure.code,failure,...(reason ? {diagnostic_code:reason} : {})}
        : {error_code:error instanceof DOMException && error.name==="AbortError" ? "KB_TIMEOUT" : "KB_FETCH_ERROR",
          failure:executionFailure(error instanceof Error && error.name==="AbortError" ? "LLM_TIMEOUT" : "LLM_NETWORK")}),
    };
  }

  trace("kb_admission_or_transport_result",undefined,response.status);

  if (!response.ok) {
    return {
      success: false,
      chunks: [],
      citations: [],
      documents: [],
error_code: `KB_HTTP_${response.status}`,audit_receipt:await transportReceipt(false),
 failure: executionFailure("KB_TOOL_FAILURE",{stage:"provider_http",http_status:response.status}),
    };
  }

  let data: unknown;
  let rawResponseBody = "";
  try {
    data = await diagnostic.run("response_decode", async () => {
      rawResponseBody = await response.text();
      return JSON.parse(rawResponseBody) as unknown;
    });
  } catch {
    return {
      success: false,
      chunks: [],
      citations: [],
      documents: [],
error_code: "KB_INVALID_JSON",audit_receipt:await transportReceipt(false),
 failure: executionFailure("KB_TOOL_FAILURE",{stage:"decode"}),
    };
  }

  diagnostic.event("authority_validation", "start");
  const parsed = parseAggregationResponse(data);
  if (!parsed.ok) {
    diagnostic.event("authority_validation", "error", { code: "KB_TOOL_FAILURE" });
    return {
      success: false,
      chunks: [],
      citations: [],
      documents: [],
error_code: parsed.error_code,audit_receipt:await transportReceipt(false),
 failure: executionFailure("KB_TOOL_FAILURE",{stage:"canonical_validation"}),
    };
  }
  if (!parsed.contextFound) {
    diagnostic.event("authority_validation", "complete", { code: "KB_NO_MATCH" });
const normalized=await captureKBRawEvidence(requestBody,rawResponseBody,response.status);
 const original=await transportReceipt(true);
 return { success: true, chunks: [], citations: [], documents: [], failure:executionFailure("KB_NO_MATCH"),
   audit_receipt:original?{...original,normalized_response_sha256:normalized.response_sha256,
     normalized_response_bytes:normalized.response_bytes}:normalized };
  }

  // A tenant mismatch returned by the remote service is an integrity failure.
  // Do not expose even candidate snippets to the answer or trace pipeline.
  if (
    parsed.documents.some((doc) =>
      doc.authority.tenant_id &&
      doc.authority.tenant_id !== scope.singaporeTenantId
    )
  ) {
    return {
      success: false,
      chunks: [],
      citations: [],
      documents: [],
error_code: "KB_AUTH_TENANT_MISMATCH",audit_receipt:await transportReceipt(false),
 };
  }

const normalizedReceipt=await captureKBRawEvidence(requestBody,rawResponseBody,response.status);
 const originalReceipt=await transportReceipt(true);
 const auditReceipt=originalReceipt?{...originalReceipt,normalized_response_sha256:normalizedReceipt.response_sha256,
   normalized_response_bytes:normalizedReceipt.response_bytes}:normalizedReceipt;
 const documents = parsed.documents.map((candidate)=>{
    const document=mapDocumentCandidate(candidate);
    bindRagServiceDocument(response,document);
    const service=ragServiceDocument(document);
    if(service){
      for(const chunk of document.chunks)bindRagServiceDocument(response,chunk);
      // Absence is not a published/current/version assertion. Publication
      // eligibility comes separately from the authenticated service contract.
      if(!candidate.authority.publication_state)for(const chunk of document.chunks)chunk.status="unknown";
      if(service.relevance)for(const citation of document.citations)citation.retrieval_relevance=service.relevance;
    }
    return document;
  });
  diagnostic.event("authority_validation", "complete");
  const single = documents.length === 1 ? documents[0] : undefined;
  return {
    success: true,
    audit_receipt: auditReceipt,
    chunks: documents.flatMap((d) => d.chunks),
    citations: documents.flatMap((d) => d.citations),
    documents,
    ...(single
      ? {
        llm_context: single.llm_context,
        meta: single.meta,
        selected_document_id: single.document_id,
      }
      : {}),
    dropped_without_document_id: 0,
    dropped_without_content: 0,
  };
  };
  try { return await admissionBudget.run(operation); }
  catch (error) {
    if (!admissionBudget.signal.aborted) throw error;
    diagnostic.event(phase, "abort", {timeout_ms:dispatched ? transportMs : KB_ADMISSION_TIMEOUT_MS});
    return {success:false,chunks:[],citations:[],documents:[],error_code:"KB_TIMEOUT",failure:executionFailure("LLM_TIMEOUT",{stage:"timeout"})};
  } finally { admissionBudget.dispose(); }

  };
  const first=await attemptSearch(1);
  const receipt=first.audit_receipt;
  // An empty projection is insufficient: also verify the original transport.
  // Never retry a withheld, inconsistent, timed-out or failed response.
  if(!emptyResponse || !first.success || first.error_code || first.failure?.code!=="KB_NO_MATCH" ||
     first.documents.length || first.chunks.length || first.citations.length || opts?.signal?.aborted ||
     receipt?.capture_origin!=="UPSTREAM_HTTP" || receipt.capture_state!=="CAPTURED" ||
     !receipt.body_complete || receipt.http_status!==200 || !receipt.response_json_raw) return first;
  let raw;
  try { raw=JSON.parse(receipt.response_json_raw); } catch { return first; }
  const source=parseAggregationResponse(raw);
  if(!source.ok || source.contextFound || raw.query!==query || raw.error || raw.error_code ||
     raw.privacy_blocked || raw.blocked || raw.llm_context?.combined_text?.trim?.() ||
     [raw.company_id,raw.tenant_id,raw.kb_tenant_id].some(v=>v!==undefined&&String(v)!==String(companyId)))return first;
  // Same immutable request parameters. Start a new admission and re-resolve
  // credentials, tenant scope, accounting, abort signal and response authority.
  if(singaporeCompanyIdFromScope(scope)!==companyId)return first;
  // An optional follow-up cannot invalidate the verified empty read.
  try {
    const second = await attemptSearch(2, emptyResponse);
    return second.success && !opts?.signal?.aborted ? second : first;
  } catch {
    return first;
  }
}
