import {unpack,type Routing} from "./operation-audit.ts";
import { PAIRED_SITE_KEY,readPairedSiteReceipt,SCOPED_AREA_KEY,readScopedAreaReceipt } from "./contextual-customer-update.ts";
import { isConversationCommerceState } from "./commerce-state-contract.ts";
import {captureProtectedDiagnosticText} from "./protected-pipeline-evidence.ts";
import { executionFailure, failureFromError, type ExecutionFailure } from "./execution-failure.ts";
import { callModel, type ModelTurnBudget } from "./llm-router.ts";
import { sha256 } from "./model-attempt-accounting.ts";
import { getSupabaseAdminKey } from "./supabase-admin-key.ts";
import { isPersonalOrderStatusRequest, isCurrentRequirementsRecap, requirementMutationText, isF4AddBackgroundFrame } from "./commerce-state-authority.ts";
import { isExplicitHandoffRequest } from "./handoff-intent.ts";
import { sourceOwnedOptionWording } from "./current-factual-request.ts";
import { projectContextualSemanticReferences } from "./contextual-semantic-reference.ts";
import { bindCustomerFactEvidence, semanticFactEvidencePresence, isEvidenceOnlyCustomerFactUpdate } from "./commerce-fact-evidence.ts";
import {
  COMMERCE_SEMANTIC_FRAME_VERSION,
  COMMERCE_SEMANTIC_SYSTEM_PROMPT,
  COMMERCE_SEMANTIC_PROVIDER_SCHEMA,
  type SemanticContractRejection,
  type SemanticContractDiagnostic,
  type CommerceSemanticFrame,
  decodeCommerceSemanticWire,
  normalizeCommerceSemanticFrame,
  demandReasonNormalizationReceipts,
  recoverSourceQuotedReadOnlyFactualFrame,
  recoverSourceOwnedOptionAfterEntityTypeFailure,
  rebindSourceQuotedReadOnlyDemand,
} from "./commerce-semantic-frame.ts";

/** A missing provider-demand list is not a valid semantic response. For an
 * independently source-verifiable, single-turn *option discovery* only,
 * preserve the original rejection but recover one non-mutating KB read target.
 * No proposed entity, SKU, price, history, transaction or customer state is
 * accepted. The original strict wire decoder and canonical validator run again
 * on the bounded candidate. All other missing-demand outputs fail closed. */
function recoverMissingDemandOptionDiscovery(
  raw: unknown, latest: string, diagnostic?: SemanticContractDiagnostic,
): CommerceSemanticFrame | null {
  if (!diagnostic || !("field_class" in diagnostic) ||
      diagnostic.container !== "wire_nodes" ||
      diagnostic.stage !== "canonical_vocabulary" ||
      diagnostic.field_class !== "demands" || diagnostic.reason !== "required" ||
      !isRecord(raw) || raw.context_encoding !== "semantic_values_v5" ||
      raw.operation !== "ASK_FACT" || typeof raw.confidence !== "number" ||
      !Number.isFinite(raw.confidence) || raw.confidence < 0.85 || raw.confidence > 1 ||
      Object.keys(raw).some(k => !["context_encoding","operation","confidence","containers","strings","numbers","booleans"].includes(k))) return null;
  const source=clean(latest,501);
  if (!source || source.length>500 || /[\u0000-\u001f\u007f<>;；]/u.test(source) ||
      /(?:取消|撤回|退款|更正|改單|改单|暫緩|暂缓|轉真人|转人工|\b(?:cancel|refund|defer|revise|handoff)\b)/iu.test(source) ||
      !sourceOwnedOptionWording(source)) return null;
  const collections=["containers","strings","numbers","booleans"] as const;
  let count=1;
  // Do not silently erase a malformed or potentially state-mutating model
  // proposal. Only benign descriptive labels and option-facet hints are allowed.
  for (const key of collections) {
    const rows=raw[key];
    if (!Array.isArray(rows)) return null;
    count+=rows.length;
    if(count>128)return null;
    for(const row of rows) {
      if(!isRecord(row)||!Array.isArray(row.path)||row.path.length<1||
         row.path.length>6||row.path.some(s=>typeof s!=="string")||
         !["language","intent","topic","requested_facts"].includes(row.path[0]))return null;
    }
  }
  const fact="published merchant options matching customer criteria";
  const reconstructed={
    ...raw,
    containers:[...(raw.containers as unknown[]),
      {path:["demands"],kind:"array"},{path:["demands","0"],kind:"object"},
      {path:["demands","0","subject_refs"],kind:"array"},
      {path:["demands","0","requested_facts"],kind:"array"},
      {path:["demands","0","constraints"],kind:"object"},
      {path:["demands","0","explicit_negations"],kind:"array"},
      {path:["demands","0","ambiguity"],kind:"object"},
      {path:["demands","0","ambiguity","reasons"],kind:"array"},
      {path:["demands","0","ambiguity","clarification_question"],kind:"null"}],
    strings:[...(raw.strings as unknown[]),
      {path:["demands","0","question"],text:source},
      {path:["demands","0","source_quote"],text:source},
      {path:["demands","0","source_type"],text:"product"},
      {path:["demands","0","requested_facts","0"],text:fact}],
    booleans:[...(raw.booleans as unknown[]),
      {path:["demands","0","customer_correction"],boolean:false},
      {path:["demands","0","ambiguity","is_ambiguous"],boolean:false}],
  };
  const frame=normalizeCommerceSemanticFrame(decodeCommerceSemanticWire(reconstructed));
  if (!frame || frame.operation!=="ASK_FACT" || frame.demands?.length!==1 ||
      frame.entities.length || frame.referents.length || (frame.customer_facts?.length??0) ||
      frame.explicit_negations.length || frame.customer_correction || frame.additive ||
      frame.ambiguity.is_ambiguous || frame.demands[0].source_quote!==source ||
      frame.demands[0].requested_facts.length!==1 ||
      frame.demands[0].requested_facts[0]!==fact ||
      [frame.transaction_state,frame.payment_state,frame.booking_state,frame.fulfillment_state].some(s=>s!=="none"&&s!=="unknown") ||
      frame.requested_facts.some(f=>!/(?:model|option|choice|product|plan|service|variant|selection|information|型號|型号|選擇|选择|方案|款式)/iu.test(f)))return null;
  return {...frame,topic:null,entities:[],referents:[],
    requested_facts:[fact],demands:[{...frame.demands[0],question:source,
      source_quote:source,subject_refs:[],requested_facts:[fact],constraints:{}}]};
}

export const SEMANTIC_CONTEXT_CHAR_LIMIT = 12_000;
export const SEMANTIC_HISTORY_CHAR_LIMIT = 24_000;

export interface SemanticDiagnosticText {
  capture_origin: "SEMANTIC_ROUTER_INPUT" | "SEMANTIC_MODEL_TEXT";
  capture_state: "CAPTURED" | "WITHHELD_OVERSIZED" | "WITHHELD_SENSITIVE";
  sha256: string;
  bytes: number;
  body: string | null;
}

/** A complete, bounded snapshot for the existing Admin/Tenant evidence sink.
 * Hashes describe the original bytes even when the body must be withheld.
 * This is router input/model text, never a claim to capture provider HTTP raw.
 * Do not put this object in public logs, reply bodies or message metadata. */
export async function captureSemanticDiagnosticText(value: string, origin: SemanticDiagnosticText["capture_origin"]): Promise<SemanticDiagnosticText> {
  return {...await captureProtectedDiagnosticText(value,origin),capture_origin:origin};
}

export interface SemanticFailureEvidence {
  contract: "c3-semantic-failure-evidence-v1";
  source_message_id: string;
  request_id: string;
  request: SemanticDiagnosticText;
  response: SemanticDiagnosticText;
  recovery_outcomes: {
    source_quoted_read_only: "NOT_RUN" | "NOT_APPLICABLE";
    source_owned_option: "NOT_RUN" | "NOT_APPLICABLE";
    missing_demand_option: "NOT_RUN" | "NOT_APPLICABLE";
  };
}

export interface CommerceSemanticHistoryTurn {
  role: string;
  content: string;
  id?: string;
  created_at?: string;
}

export interface CommerceSemanticInterpretInput {
  company_id: string;
  conversation_id: string;
  source_message_id: string;
  source_created_at?: string;
  source_content?: string;
  latest: string;
  history?: CommerceSemanticHistoryTurn[];
  /** Server-scoped original customer rows recovered outside the recent window. */
  recovered_history?: CommerceSemanticHistoryTurn[];
  history_recovery?: {context_incomplete:boolean;reason?:string};
  persistent_state_summary?: string | null;
  operation_id?: string;
  /** Server-created admission capability; never taken from a model or message. */
  legacy_authority?: object;
  modelTurnBudget?: ModelTurnBudget;
  signal?: AbortSignal;
}

export interface CommerceSemanticInterpretResult {
  handoff?:Routing;
  frame: CommerceSemanticFrame | null;
  source: "semantic_model" | "none";
  failure_code: string | null;
  failure_stage?: string;
  failure?: ExecutionFailure;
  request_id?: string;
  contract_rejection?: SemanticContractRejection;
  contract_diagnostic?: SemanticContractDiagnostic;
  /** Sensitive in-process evidence: only the existing Admin/Tenant trace writer
   * may persist it. Never spread this result into a public response or metadata. */
  failure_evidence?: SemanticFailureEvidence;
  success_evidence?: Omit<SemanticFailureEvidence,"contract"> & {contract:"c3-semantic-success-evidence-v1"; normalization_receipts?: ReturnType<typeof demandReasonNormalizationReceipts>; original_contract:{verdict:"ACCEPTED"|"REJECTED_RECOVERED";rejection:SemanticContractRejection|null;diagnostic:SemanticContractDiagnostic|null}};
  input_receipt?: {
    source_message_id: string;
    recent_source_message_ids: (string | null)[];
    recovered_source_message_ids: string[];
    user_sha256: string;
    system_sha256: string;
  };
}

// A rejected state delta is never a source of facts. For an independent first
// turn, validate the demand alone and search with the entire visitor utterance.
// The numeric tail must survive even if the model quoted only the question.
export function independentPolicyRead(raw: unknown, source: string): CommerceSemanticFrame | null {
  if (!isRecord(raw) || raw.context_encoding !== "semantic_demands_v8" ||
      (raw.operation!=="ASK_FACT" && raw.operation!=="ADD_ITEM") ||
      typeof raw.confidence !== "number" || !(raw.confidence >= .85 && raw.confidence <= 1) ||
      Object.keys(raw).some(k=>!["operation","confidence","context_encoding","demands","containers","strings","numbers","booleans"].includes(k)) ||
      !Array.isArray(raw.demands) || raw.demands.length !== 1 || !isRecord(raw.demands[0]) ||
      source.length > 500 || /[<>;；@#\u0000-\u001f]/u.test(source) ||
      isExplicitHandoffRequest(source) || isPersonalOrderStatusRequest(source) || isCurrentRequirementsRecap(source) ||
      requirementMutationText(source)!==source || (source.match(/[?？]/gu)??[]).length!==1) return null;
  const d=raw.demands[0], quote=fullSemanticText(d.source_quote);
  source=fullSemanticText(source);
  if (d.source_type!=="policy" || !quote || !source.startsWith(quote) ||
      !/[?？]$/u.test(quote) || !Array.isArray(d.subject_refs) || d.subject_refs.length!==1 ||
      typeof d.subject_refs[0]!=="string" || !d.subject_refs[0].trim() ||
      !quote.toLowerCase().includes(d.subject_refs[0].toLowerCase())) return null;
  const tokens=source.match(/\p{Nd}+/gu);
  if (tokens?.length!==1 || tokens[0].length>4 || !Number.isSafeInteger(Number(tokens[0]))) return null;
  const tail=source.slice(quote.length).trim();
  if (tail && (!tail.includes(tokens[0]) || tail.length>60 || !/^[\p{L}\p{M}\p{Nd}\s'’.。]+$/u.test(tail))) return null;
  // Accept only a single misplaced numeric attribute or a single customer
  // fact subtree. Reject mixed deltas, lifecycle fields and unbound values.
  if(raw.operation==="ADD_ITEM"&&!tail)return null;
  const keys=new Set<string>();
  const seen=new Set<string>();
  let matched=false;
  for(const field of ["containers","strings","numbers","booleans"] as const){
    const rows=raw[field];
    if(!Array.isArray(rows)||rows.length>10||field==="booleans"&&rows.length)return null;
    for(const row of rows){
      if(!isRecord(row)||!Array.isArray(row.path)||row.path.length<2||row.path.length>4||
          !row.path.every(p=>isRecord(p)&&p.parent_kind==="object"&&typeof p.key==="string"&&p.key.length>0))return null;
      const [root,key,part,leaf]=row.path.map(p=>p.key);
      const path=JSON.stringify([root,key,part,leaf]);
      if(seen.has(path))return null;
      seen.add(path);
      keys.add(JSON.stringify([root,key]));
      if(root==="customer_facts"){
        if(part==="evidence"){
          if(raw.operation!=="ADD_ITEM"||!tail)return null;
          if(!leaf && field==="containers" && row.kind==="object")continue;
          if(leaf==="version" && (field==="numbers"&&row.number===1||field==="strings"&&row.text==="1"))continue;
          if(field!=="strings")return null;
          if(leaf==="status" && row.text==="current")continue;
          if(leaf==="source_quote" && row.text===tail)continue;
          if(leaf==="value_quote"&&typeof row.text==="string"&&row.text.includes(tokens[0])&&tail.includes(row.text))continue;
          if(["subject_quote","predicate_quote"].includes(leaf)&&
             typeof row.text==="string"&&row.text.length<=60)continue;
          return null;
        }
        if(leaf||part&&part!=="value")return null;
      }else if(raw.operation!=="ASK_FACT" || !tail || !source.toLowerCase().includes(root.replaceAll("_"," ").toLowerCase()) ||
               leaf || part&&part!=="value")return null;
      if(field==="containers"&&row.kind==="object")continue;
      if(field==="numbers"&&row.number===Number(tokens[0]) ||
         field==="strings"&&typeof row.text==="string"&&row.text.includes(tokens[0])&&source.includes(row.text)){
        if(matched)return null;
        matched=true;
      }else return null;
    }
  }
  if(!matched||keys.size!==1)return null;
  if(raw.operation==="ADD_ITEM" && !["source_quote","status","value_quote"].every(name=>
    (raw.strings as Array<{path:Array<{key:string}>}>).some(row=>row.path[2]?.key==="evidence"&&row.path[3]?.key===name)))return null;
  if(!isRecord(d.constraints)||!Array.isArray(d.constraints.numbers)||
      d.constraints.numbers.length>1||d.constraints.numbers.some(n=>!isRecord(n)||n.number!==Number(tokens[0]))||
      ["strings","containers","booleans"].some(k=>!Array.isArray((d.constraints as Record<string,unknown>)[k])||
        ((d.constraints as Record<string,unknown[]>)[k]).length))return null;
  const empty={containers:[],strings:[],numbers:[],booleans:[]};
  const frame=normalizeCommerceSemanticFrame(decodeCommerceSemanticWire({
    ...raw,...empty,operation:"ASK_FACT",demands:[{...d,question:source,source_quote:source}],
  }));
  const demand=frame?.demands?.[0];
  if(!frame||!demand||demand.customer_correction||demand.explicit_negations.length||
     demand.ambiguity.is_ambiguous||!demand.requested_facts.length||frame.entities.length||
     frame.customer_facts?.length||frame.customer_correction||frame.additive)return null;
  return frame;
}

function clean(value: unknown, max = 3000): string {
  return typeof value === "string"
    ? value.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Produces the bounded customer-authored state context presented to the semantic
 * model. This is context only: the model cannot persist it and the deterministic
 * A1/A2 reducer remains the sole state mutation authority.
 */
export function buildPersistentCommerceStateSummary(
  row: unknown,
  memoryRow?: unknown,
): string | null {
  if (
    (!isRecord(row) || !isRecord(row.state)) &&
    (!isRecord(memoryRow) || !isRecord(memoryRow.memory))
  ) {
    return null;
  }
  row = isRecord(row) && isRecord(row.state) ? row : { revision: 0, state: {} };
  if (!isRecord(row)) return null;
  const revision = typeof row.revision === "number"
    ? row.revision
    : Number(row.revision ?? 0);
  const memory = isRecord(memoryRow) && isRecord(memoryRow.memory) ? memoryRow.memory : null;
  let projectedConstraints=isRecord(row.state)?row.state.customer_constraints:undefined;
  if(isRecord(projectedConstraints)&&Object.prototype.hasOwnProperty.call(projectedConstraints,PAIRED_SITE_KEY)){
    const constraints={...projectedConstraints};delete constraints[PAIRED_SITE_KEY];
    // Provider sees only the validated bounded observation, not duplicated
    // source text, owner IDs, company/ticket IDs or receipt internals.
    if(isConversationCommerceState(row.state)&&typeof row.company_id==="string"&&typeof row.conversation_id==="string"&&typeof row.source_message_id==="string"){
      const r=readPairedSiteReceipt(row.state,{company_id:row.company_id,conversation_id:row.conversation_id,
        source_message_id:row.source_message_id,state_revision:revision});
      if(r&&r.recorded_revision===revision&&(r.scope_source_message_id??r.source_message_id)===row.source_message_id)
        constraints[PAIRED_SITE_KEY]={version:r.version,owner_kind:r.owner_kind,subject_ref:r.subject_ref,subject_label:r.subject_label,
          width_mm:r.width_mm,height_mm:r.height_mm,approximate:r.approximate,scope:r.scope};
    }
    projectedConstraints=constraints;
  }
  if(isRecord(projectedConstraints)&&Object.prototype.hasOwnProperty.call(projectedConstraints,SCOPED_AREA_KEY)){
    const constraints={...projectedConstraints};delete constraints[SCOPED_AREA_KEY];
    if(isConversationCommerceState(row.state)&&typeof row.company_id==="string"&&typeof row.conversation_id==="string"&&typeof row.source_message_id==="string"){
      const r=readScopedAreaReceipt(row.state,{company_id:row.company_id,conversation_id:row.conversation_id,source_message_id:row.source_message_id,state_revision:revision});
      if(r)constraints[SCOPED_AREA_KEY]={owner_kind:r.owner_kind,subject_ref:r.subject_ref,subject_label:r.subject_label,current:r.current.map(x=>({scope:x.scope,amount:x.amount,unit:x.unit,approximate:x.approximate}))};
    }
    projectedConstraints=constraints;
  }
  const bounded = {
    revision: Number.isFinite(revision) && revision >= 0 ? revision : 0,
    // Exclude server receipts and duplicated provenance, retaining every
    // customer constraint and the identities needed for unique referent binding.
    state: isRecord(row.state)
      ? {
        current_topic: row.state.current_topic,
        entities: Array.isArray(row.state.entities)
          ? row.state.entities.map((entity) =>
            isRecord(entity)
              ? {
                entity_id: entity.entity_id,
                category: entity.category,
                model: entity.model,
                status: entity.status,
                quantity: entity.quantity,
                attributes: entity.attributes,
                constraints: entity.constraints,
                ...(isRecord(entity.attributes) && typeof entity.attributes.contextual_goal_id === "string"
                  ? {provenance:entity.provenance} : {}),
              }
              : entity
          )
          : [],
        customer_constraints: projectedConstraints,
        delivery: row.state.delivery,
        installation: row.state.installation,
      }
      : {},
    ...(memory && Array.isArray(memory.current_customer_facts)
      ? {
        current_customer_facts: memory.current_customer_facts.map((
          fact: unknown,
        ) =>
          isRecord(fact)
            ? {
              key: fact.key,
              value: fact.value,
              source_message_id: fact.source_message_id,
            }
            : fact
        ),
      }
      : {}),
    ...(memory ? {memory_context:{
      revision:isRecord(memoryRow) ? memoryRow.revision ?? memory.memory_revision : memory.memory_revision,
      current_goal:memory.current_goal,
      current_goal_source_message_id:memory.current_goal_source_message_id,
      current_topic:memory.current_topic,
      current_topic_source_message_id:memory.current_topic_source_message_id,
      latest_corrections:memory.latest_corrections,
      open_questions:memory.open_questions,
      question_lifecycle:memory.question_lifecycle,
      question_lifecycle_incomplete:memory.question_lifecycle_incomplete,
      factual_read_anchors:Array.isArray(memory.factual_read_anchors) ? memory.factual_read_anchors.map(anchor => isRecord(anchor) ? {
        source_message_id:anchor.source_message_id,created_at:anchor.created_at,customer_text:anchor.customer_text,
        subjects:anchor.subjects,subject_source_message_ids:anchor.subject_source_message_ids,requested_facts:anchor.requested_facts,
      } : anchor) : [],
      factual_read_anchors_incomplete:memory.factual_read_anchors_incomplete,
      // Identity hints only; prior citations never establish current merchant facts.
      grounded_reference_lineage:memory.grounded_reference_lineage,
    }} : {}),
  };
  try {
    const summary = JSON.stringify(bounded);
    if (summary.length <= SEMANTIC_CONTEXT_CHAR_LIMIT) return summary;
    // Keep complete independently bounded sections when another section is too
    // large. Never clip a fact/value/anchor or present a partial projection as
    // complete. The recovery caller still owns access to original message rows.
    const partial: Record<string,unknown> = {
      revision:bounded.revision,context_incomplete:true,omitted_context:[] as string[],
    };
    const omitted = partial.omitted_context as string[];
    for (const key of ["current_customer_facts","memory_context","state"] as const) {
      if (bounded[key] === undefined) continue;
      partial[key] = bounded[key];
      // Reserve enough room for the fixed omission labels added below.
      if (JSON.stringify(partial).length > SEMANTIC_CONTEXT_CHAR_LIMIT - 100) {
        delete partial[key]; omitted.push(key);
      }
    }
    return JSON.stringify(partial);
  } catch {
    return JSON.stringify({context_incomplete:true});
  }
}

/**
 * Read-only tenant-bound persistent state lookup. If the caller did not already
 * supply a state summary, A3.1 resolves it here before semantic interpretation.
 * Failure is non-blocking: the interpreter can still use bounded conversation
 * history, while deterministic runtime state loading/persistence remains separate.
 */
async function loadPersistentCommerceStateSummary(
  input: CommerceSemanticInterpretInput,
): Promise<string | null> {
  if (input.persistent_state_summary !== undefined) {
    return input.persistent_state_summary && input.persistent_state_summary.length > SEMANTIC_CONTEXT_CHAR_LIMIT
      ? JSON.stringify({context_incomplete:true})
      : clean(input.persistent_state_summary,SEMANTIC_CONTEXT_CHAR_LIMIT) || null;
  }

  const supabaseUrl = clean(Deno.env.get("SUPABASE_URL"), 600).replace(
    /\/$/,
    "",
  );
  if (!supabaseUrl || !input.conversation_id || !input.company_id) return null;

  let adminKey = "";
  try {
    adminKey = getSupabaseAdminKey();
  } catch {
    return null;
  }

  const params = new URLSearchParams({
    select: "revision,state",
    conversation_id: `eq.${input.conversation_id}`,
    company_id: `eq.${input.company_id}`,
    limit: "1",
  });
  const controller = new AbortController();
  const abortFromRequest = () => controller.abort(input.signal?.reason);
  if (input.signal?.aborted) abortFromRequest();
  else {
    input.signal?.addEventListener("abort", abortFromRequest, {
      once: true,
    });
  }
  const timer = setTimeout(() => controller.abort(), 800);
  try {
    const memoryParams = new URLSearchParams({
      select: "memory",
      conversation_id: `eq.${input.conversation_id}`,
      company_id: `eq.${input.company_id}`,
      limit: "1",
    });
    const options = {
      method: "GET",
      headers: {
        apikey: adminKey,
        Authorization: `Bearer ${adminKey}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    };
    // Parallel, read-only and identically tenant scoped within the existing timeout.
    const [response, memoryResponse] = await Promise.all([
      fetch(
        `${supabaseUrl}/rest/v1/conversation_commerce_state?${params.toString()}`,
        options,
      ),
      fetch(
        `${supabaseUrl}/rest/v1/conversation_memory_state?${memoryParams.toString()}`,
        options,
      ),
    ]);
    if (!response.ok || !memoryResponse.ok) {
      return JSON.stringify({ context_incomplete: true });
    }
    const [payload, memoryPayload]: unknown[] = await Promise.all([
      response.json(),
      memoryResponse.json(),
    ]);
    if (!Array.isArray(payload) || !Array.isArray(memoryPayload)) {
      return JSON.stringify({ context_incomplete: true });
    }
    return buildPersistentCommerceStateSummary(payload[0], memoryPayload[0]);
  } catch {
    return JSON.stringify({ context_incomplete: true });
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener("abort", abortFromRequest);
  }
}

const fullSemanticText = (value:unknown) => typeof value === "string" ? value.normalize("NFKC").replace(/\s+/g," ").trim() : "";

/** Recovery and the provider must agree on which originals are already visible.
 * Keep original row objects (including server metadata) for the caller. */
export function selectSemanticRecentHistory(
  input: Pick<CommerceSemanticInterpretInput,"history"|"latest"|"source_message_id">,
): CommerceSemanticHistoryTurn[] {
  const latest = fullSemanticText(input.latest);
  return (input.history ?? []).filter((row,index) => {
    const content = fullSemanticText(row.content);
    if (!content) return false;
    // A business projection or staff query can share the source ID but differ
    // from the actual customer content. That original must remain available.
    return !(content === latest && (row.id === input.source_message_id || index === 0 && !row.id));
  }).slice(0,12);
}

function buildUser(
  input: CommerceSemanticInterpretInput,
  persistentStateSummary: string | null,
) {
  const fullText = fullSemanticText;
  const latest = fullText(input.latest);
  const prior = selectSemanticRecentHistory(input)
    .reverse()
    .map(x => ({message_id:x.id ?? null,created_at:x.created_at ?? null,role:String(x.role || "unknown"),content:fullText(x.content)}));
  const seen = new Map(prior.filter(row => row.message_id).map(row => [row.message_id!,row.content]));
  const recovered: {message_id:string;created_at:string|null;role:string;content:string}[] = [];
  for (const row of input.recovered_history ?? []) {
    const content = fullText(row.content);
    if (!row.id || !content || !["visitor","customer","user"].includes(row.role)) return null;
    if (row.id === input.source_message_id) continue;
    if (seen.has(row.id)) {
      if (seen.get(row.id) !== content) return null;
      continue;
    }
    seen.set(row.id,content);
    recovered.push({message_id:row.id,created_at:row.created_at ?? null,role:row.role,content});
  }
  const priorText = JSON.stringify(prior), recoveredText = JSON.stringify(recovered);
  // Preserve complete selected originals, including constraints after character
  // 800. Oversized context is an observable input failure before model dispatch,
  // never a silently clipped customer requirement or a copied partial message.
  if (priorText.length + recoveredText.length > SEMANTIC_HISTORY_CHAR_LIMIT) return null;
  const user = [
    `Semantic frame version: ${COMMERCE_SEMANTIC_FRAME_VERSION}`,
    `Latest customer turn: ${latest}`,
    prior.length
      ? `Recent conversation turns (oldest to newest; source-bound discourse, not merchant evidence):\n${priorText}`
      : "Recent conversation turns: none",
    recovered.length
      ? `Recovered earlier original customer messages (server-scoped, independent of the recent window):\n${recoveredText}`
      : "Recovered earlier original customer messages: none",
    input.history_recovery?.context_incomplete
      ? "History recovery: context_incomplete=true. A missing or non-unique older reference remains unresolved; do not invent it."
      : "History recovery: no reported incomplete read.",
    persistentStateSummary
      ? `Persistent commerce and Memory context (customer-authored state and read references; do not treat as external facts):\n${
        clean(
          persistentStateSummary,
          SEMANTIC_CONTEXT_CHAR_LIMIT,
        )
      }`
      : "Persistent commerce state summary: none",
    "Return one compact current-turn delta, not a state snapshot.",
  ].join("\n\n");
  return {user,recentIds:prior.map(row=>row.message_id),recoveredIds:recovered.map(row=>row.message_id)};
}

export async function interpretCommerceSemantics(
  input: CommerceSemanticInterpretInput,
): Promise<CommerceSemanticInterpretResult> {
  const latest = clean(input.latest, 1600);
  if (!latest) return { frame: null, source: "none", failure_code: null };
  if (
    String(input.latest).normalize("NFKC").replace(/\s+/g, " ").trim().length >
      1600
  ) {
    return {
      frame: null,
      source: "none",
      failure_code: "SEMANTIC_INPUT_LIMIT",
      failure_stage: "input_limit",
    };
  }

  const persistentStateSummary = await loadPersistentCommerceStateSummary(
    input,
  );
  const references = await projectContextualSemanticReferences({summary:persistentStateSummary,
    company_id:input.company_id,conversation_id:input.conversation_id,source_message_id:input.source_message_id});
  const projection = buildUser(input,references.summary);
  if (projection === null) return {frame:null,source:"none",failure_code:"SEMANTIC_INPUT_LIMIT",failure_stage:"input_context"};
  const {user,recentIds,recoveredIds} = projection;
  const [userSha,systemSha] = await Promise.all([sha256(user),sha256(COMMERCE_SEMANTIC_SYSTEM_PROMPT)]);
  const input_receipt = {source_message_id:input.source_message_id,
    recent_source_message_ids:recentIds,recovered_source_message_ids:recoveredIds,
    user_sha256:userSha,system_sha256:systemSha};
  const operationId = input.operation_id ?? `commerce-semantic:${input.source_message_id}`;

  // Hosted 21745026: outer schema-valid JSON contained an invalid delta_json
  // document. Generate native JSON once, keeping dynamic customer values native.
  // Do not repair malformed output or retry paid inference. Strict decoding and
  // the unchanged canonical validator still precede every proposed state event.
  let result;
  try { result = await callModel({
    purpose: "evaluation",
    system: COMMERCE_SEMANTIC_SYSTEM_PROMPT,
    user,
    maxTokens: 4096,
    maxProviderAttempts: 1,
    modelTurnBudget:input.modelTurnBudget,
    semanticSource: input.source_created_at ? {messageId:input.source_message_id,createdAt:input.source_created_at,contentSha256:await sha256(input.source_content ?? input.latest)} : undefined,
    operationId,
    legacyAuthority:input.legacy_authority,
    companyId: input.company_id,
    conversationId: input.conversation_id,
    tag: "commerce-semantic-interpreter",
    responseFormat: "json",
    responseSchema: COMMERCE_SEMANTIC_PROVIDER_SCHEMA,
    // The small provider grammar constrains native value types. The server
    // separately enforces the complete semantic vocabulary and canonical bounds.
    thinkingBudget: 0,
    signal: input.signal,
  }); } catch (error) {
    const failure = failureFromError(error,{request_id:operationId,source_message_id:input.source_message_id});
    return {input_receipt,frame:null,source:"none",failure_code:failure.code,failure_stage:failure.stage,failure};
  }

  if (!result.ok) {
    return {
      input_receipt,frame: null,
      source: "none",
      failure_code: result.failure?.code ?? result.code,
      failure_stage: result.invalid_output_reason ?? result.failure?.stage ?? executionFailure(result.code).stage,
      failure: executionFailure(result.failure?.code ?? result.code,{stage:result.failure?.stage,request_id:result.request_id,source_message_id:input.source_message_id,http_status:result.status}),
      request_id: result.request_id,
    };
  }

  const resultText = result.text;
  const resultRequestId = result.request_id ?? operationId;
  const captureFailure = async (recoveryAttempted = false): Promise<SemanticFailureEvidence> => {
    // The system/schema are fixed Source and legitimately discuss authorization.
    // Scan the complete untrusted customer/history/state projection, then retain
    // or withhold the complete router snapshot. Never exempt any customer text.
    const [userCapture, response] = await Promise.all([
      captureSemanticDiagnosticText(user, "SEMANTIC_ROUTER_INPUT"),
      captureSemanticDiagnosticText(resultText, "SEMANTIC_MODEL_TEXT"),
    ]);
    const requestBody = JSON.stringify({
      purpose: "evaluation", tag: "commerce-semantic-interpreter",
      system: COMMERCE_SEMANTIC_SYSTEM_PROMPT, user,
      response_format: "json", response_schema: COMMERCE_SEMANTIC_PROVIDER_SCHEMA,
      max_tokens: 4096, max_provider_attempts: 1, thinking_budget: 0,
    });
    const requestBytes = new TextEncoder().encode(requestBody).byteLength;
    const requestState = requestBytes > 65_536 ? "WITHHELD_OVERSIZED" : userCapture.capture_state;
    const request: SemanticDiagnosticText = {capture_origin: "SEMANTIC_ROUTER_INPUT",
      capture_state: requestState, sha256: await sha256(requestBody), bytes: requestBytes,
      body: requestState === "CAPTURED" ? requestBody : null};
    const outcome = recoveryAttempted ? "NOT_APPLICABLE" as const : "NOT_RUN" as const;
    return {contract: "c3-semantic-failure-evidence-v1", source_message_id: input.source_message_id,
      request_id: resultRequestId, request, response,
      recovery_outcomes: {source_quoted_read_only: outcome, source_owned_option: outcome,
        missing_demand_option: outcome}};
  };

  let handoff:Routing|undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.text);
    const contract=unpack(parsed,input.source_content??input.latest);
    if(contract){
      handoff=contract.route;
      parsed=contract.delta;
    }else if(!isRecord(parsed)||parsed.context_encoding==="semantic_demands_v8"||
             "human_request" in parsed || "request_quote" in parsed){
      throw Error("invalid_current_request");
    } // Older wire formats can only use their original W1 checks.
  } catch {
    return {
      input_receipt,frame: null,
      source: "none",
      failure_code: "LLM_INVALID_OUTPUT",
      failure_stage: "semantic_json",
      failure_evidence: await captureFailure(),
      failure: executionFailure("LLM_INVALID_OUTPUT",{stage:"decode",request_id:result.request_id,source_message_id:input.source_message_id}),
      request_id: result.request_id,
    };
  }
  let contractRejection: SemanticContractRejection | undefined;
  let contractDiagnostic: SemanticContractDiagnostic | undefined;
  const rejected = (reason: SemanticContractRejection, diagnostic?: SemanticContractDiagnostic) => {
    contractRejection ??= reason;
    contractDiagnostic ??= diagnostic;
  };
  let frame = normalizeCommerceSemanticFrame(
    decodeCommerceSemanticWire(parsed, rejected), rejected,
  );
  if (frame) {
    const restored = references.restore(frame);
    if (!restored) return {
      input_receipt,frame:null,source:"none",failure_code:"LLM_INVALID_OUTPUT",
      failure_stage:"semantic_reference_binding",failure_evidence:await captureFailure(),
      failure:executionFailure("LLM_INVALID_OUTPUT",{stage:"canonical_validation",
        request_id:result.request_id,source_message_id:input.source_message_id}),
      request_id:result.request_id,
    };
    frame = restored;
    // Optional evidence binds to the original visitor source before projections.
    // A failed binding never disappears into a read-only/legacy recovery path.
    const boundFactEvidence=bindCustomerFactEvidence(input.source_content ?? input.latest,frame);
    if (!boundFactEvidence.valid ||
        (boundFactEvidence.bindings.size>0&&!isF4AddBackgroundFrame(frame)&&!isEvidenceOnlyCustomerFactUpdate(frame))) return {
      input_receipt, frame:null, source:"none", failure_code:"LLM_INVALID_OUTPUT",
      failure_stage:"semantic_source_binding", failure_evidence:await captureFailure(),
      contract_rejection:"canonical_fact_evidence",
      failure:executionFailure("LLM_INVALID_OUTPUT", {stage:"canonical_validation",
        request_id:result.request_id, source_message_id:input.source_message_id}),
      request_id:result.request_id,
    };
  }
  if (!frame) {
    const policy = contractRejection==="wire_context_nodes" && !recentIds.length &&
      !recoveredIds.length && !persistentStateSummary && latest===fullSemanticText(input.source_content ?? input.latest)
      ? independentPolicyRead(parsed,latest) : null;
    if(policy){
      console.warn(JSON.stringify({event:"semantic_policy_projection",original_rejection:contractRejection,
        state_mutation:false,merchant_evidence_granted:false,additional_model_attempts:0}));
      return {handoff:handoff===undefined?undefined:handoff==="no"?"no":"uncertain",success_evidence:{...await captureFailure(),contract:"c3-semantic-success-evidence-v1",
        normalization_receipts:[],original_contract:{verdict:"REJECTED_RECOVERED",rejection:contractRejection??null,
        diagnostic:contractDiagnostic??null}},input_receipt,frame:policy,source:"semantic_model",
        failure_code:null,request_id:result.request_id};
    }
    // Inspect the original wire, not the first error or a recovered projection.
    // A malformed entity must not mask/discard another malformed fact evidence.
    if (semanticFactEvidencePresence(parsed) !== "absent") return {
      input_receipt, frame:null, source:"none", failure_code:"LLM_INVALID_OUTPUT",
      failure_stage:"semantic_source_binding", failure_evidence:await captureFailure(),
      contract_rejection:contractRejection ?? "canonical_fact_evidence",
      failure:executionFailure("LLM_INVALID_OUTPUT", {stage:"canonical_validation",
        request_id:result.request_id, source_message_id:input.source_message_id}),
      request_id:result.request_id,
    };
    // A malformed optional entity must not suppress a complete independent
    // merchant-fact question. Only the exact full current customer quote and
    // separately well-typed, non-mutating demand may locate a fresh KB read.
    // Invalid entity/transaction/correction data stays rejected; no paid retry.
    const readOnly = recoverSourceQuotedReadOnlyFactualFrame(parsed, latest, contractDiagnostic);
    if (readOnly && contractRejection === "wire_context_nodes") {
      console.warn(JSON.stringify({
        event:"semantic_source_quoted_read_only_recovery",request_id:result.request_id,
        source_message_id:input.source_message_id,
        original_rejection:contractRejection,
        field_class: "field_class" in (contractDiagnostic ?? {}) ? (contractDiagnostic as {field_class?:string}).field_class : null,
        original_stage:"canonical_validation",demand_count:readOnly.demands?.length ?? 0,
        state_mutation:false,additional_model_attempts:0,
      }));
      return {handoff:handoff===undefined?undefined:handoff==="no"?"no":"uncertain",success_evidence:{...await captureFailure(),contract:"c3-semantic-success-evidence-v1",normalization_receipts:frame ? demandReasonNormalizationReceipts(parsed,frame) : [],original_contract:{verdict:frame?"ACCEPTED":"REJECTED_RECOVERED",rejection:contractRejection??null,diagnostic:contractDiagnostic??null}},input_receipt,frame:readOnly,source:"semantic_model",failure_code:null,request_id:result.request_id};
    }
    // Never coerce the malformed entity or accept its business state. A
    // source-verifiable first-turn option request may read KB using only the
    // full customer text, with the original wire rejection still recorded.
    const sourceOptionRecovery = contractRejection === "wire_context_nodes"
      ? recoverSourceOwnedOptionAfterEntityTypeFailure(
          parsed, latest, contractDiagnostic, sourceOwnedOptionWording(latest),
          recentIds.length === 0 && recoveredIds.length === 0 && !persistentStateSummary,
        )
      : null;
    if (sourceOptionRecovery) {
      console.warn(JSON.stringify({
        event:"semantic_entity_type_source_owned_option_recovery",
        request_id:result.request_id,source_message_id:input.source_message_id,
        original_rejection:contractRejection,original_field_class:"entity_confidence",
        original_reason:"type",source_quote_bound:true,demand_count:1,
        state_mutation:false,additional_model_attempts:0,
        merchant_evidence_granted:false,
      }));
      return {handoff:handoff===undefined?undefined:handoff==="no"?"no":"uncertain",success_evidence:{...await captureFailure(),contract:"c3-semantic-success-evidence-v1",normalization_receipts:frame ? demandReasonNormalizationReceipts(parsed,frame) : [],original_contract:{verdict:frame?"ACCEPTED":"REJECTED_RECOVERED",rejection:contractRejection??null,diagnostic:contractDiagnostic??null}},input_receipt,frame:sourceOptionRecovery,source:"semantic_model",
        failure_code:null,request_id:result.request_id};
    }
    const recoveredOptions = contractRejection === "wire_context_nodes"
      ? recoverMissingDemandOptionDiscovery(parsed,latest,contractDiagnostic) : null;
    if (recoveredOptions) {
      console.warn(JSON.stringify({
        event:"semantic_missing_demand_option_read_only_recovery",
        request_id:result.request_id,source_message_id:input.source_message_id,
        original_rejection:contractRejection,field_class:"demands",
        source_quote_bound:true,demand_count:1,
        state_mutation:false,additional_model_attempts:0,merchant_evidence_granted:false,
      }));
      return {handoff:handoff===undefined?undefined:handoff==="no"?"no":"uncertain",success_evidence:{...await captureFailure(),contract:"c3-semantic-success-evidence-v1",normalization_receipts:frame ? demandReasonNormalizationReceipts(parsed,frame) : [],original_contract:{verdict:frame?"ACCEPTED":"REJECTED_RECOVERED",rejection:contractRejection??null,diagnostic:contractDiagnostic??null}},input_receipt,frame:recoveredOptions,source:"semantic_model",failure_code:null,request_id:result.request_id};
    }
    return {
      input_receipt,frame: null,
      source: "none",
      failure_code: "LLM_INVALID_OUTPUT",
      failure_stage: "semantic_contract",
      contract_rejection: contractRejection,
      contract_diagnostic: contractDiagnostic,
      failure_evidence: await captureFailure(true),
      failure: executionFailure("LLM_INVALID_OUTPUT",{stage:"canonical_validation",request_id:result.request_id,source_message_id:input.source_message_id}),
      request_id: result.request_id,
    };
  }
  if ((frame.demands ?? []).some(demand => !latest.includes(demand.source_quote))) {
    // Default remains strict rejection. An independently complete factual
    // read can use actual source text, not a translated/model-only quote.
    const rebound = rebindSourceQuotedReadOnlyDemand(frame, latest);
    if (rebound) {
      console.warn(JSON.stringify({event:"semantic_read_only_source_quote_rebound",
        source_message_id:input.source_message_id,request_id:result.request_id,
        original_stage:"semantic_source_binding",demand_count:1,
        state_mutation:false,extra_model_attempts:0}));
      return {handoff:handoff===undefined?undefined:handoff==="no"?"no":"uncertain",success_evidence:{...await captureFailure(),contract:"c3-semantic-success-evidence-v1",normalization_receipts:frame ? demandReasonNormalizationReceipts(parsed,frame) : [],original_contract:{verdict:frame?"ACCEPTED":"REJECTED_RECOVERED",rejection:contractRejection??null,diagnostic:contractDiagnostic??null}},input_receipt,frame:rebound,source:"semantic_model",failure_code:null,request_id:result.request_id};
    }
    return {
      input_receipt,frame:null,source:"none",failure_code:"LLM_INVALID_OUTPUT",failure_stage:"semantic_source_binding",
      contract_rejection:"canonical_demand_source_quote",
      failure_evidence:await captureFailure(),
      contract_diagnostic:{container:"wire_nodes",stage:"canonical_vocabulary",node_count:0,field_class:"demand_source_quote",reason:"field"},
      failure:executionFailure("LLM_INVALID_OUTPUT",{stage:"canonical_validation",request_id:result.request_id,source_message_id:input.source_message_id}),
      request_id:result.request_id,
    };
  }
  // A semantic lifecycle label is only a proposal. An old numeric requirement
  // being withdrawn cannot authorize cancellation of its commerce entity.
  if (
    ["CANCEL_ITEM", "REMOVE_ITEM"].includes(frame.operation) &&
    requirementMutationText(input.latest) !== input.latest
  ) {
    return {
      input_receipt,frame: null,
      source: "none",
      failure_code: "LLM_INVALID_OUTPUT",
      failure_stage: "requirement_lifecycle_conflict",
      failure: executionFailure("LLM_INVALID_OUTPUT",{stage:"canonical_validation",request_id:result.request_id,source_message_id:input.source_message_id}),
      request_id: result.request_id,
    };
  }
  return { handoff, success_evidence:{...await captureFailure(),contract:"c3-semantic-success-evidence-v1",normalization_receipts:frame ? demandReasonNormalizationReceipts(parsed,frame) : [],original_contract:{verdict:frame?"ACCEPTED":"REJECTED_RECOVERED",rejection:contractRejection??null,diagnostic:contractDiagnostic??null}},input_receipt,frame,source:"semantic_model",failure_code:null,request_id:result.request_id };
}
