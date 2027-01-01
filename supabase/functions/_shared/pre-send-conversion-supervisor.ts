import {knownCommerceQuantity} from "./commerce-state-contract.ts";
import { PAIRED_SITE_KEY,PAIRED_SITE_PATH,PAIRED_SITE_REASON,readPairedSiteReceipt,pairedSiteReply,pairedSiteSourceMatches,pairedSiteOwnerSourceMatches, SCOPED_AREA_KEY,SCOPED_AREA_PATH,SCOPED_AREA_REASON,readScopedAreaReceipt,scopedAreaReply,scopedAreaSources } from "./contextual-customer-update.ts";
/**
 * B2 — fail-closed pre-send conversion supervisor.
 *
 * This module is deliberately read-only. It validates a proposed customer
 * response against the latest canonical commerce snapshot, then repeats the
 * tenant/source/revision read immediately before invoking the existing atomic
 * persistence RPC. Only an `allow` decision can reach the callback.
 */

import {
  type CommerceEntity,
  type CommerceProvenance,
  type CommerceQuote,
  type ConversationCommerceState,
  createEmptyConversationCommerceState,
  isConversationCommerceState,
} from "./commerce-state-contract.ts";
import { parseAddressReplacementCorrection } from "./commerce-state-reducer.ts";
import { deriveTypedCustomerCalculation, isHistoricalOrConditionalCustomerCalculationRequest } from "./conversation-service-runtime.ts";
import { currentKbSellingPrice, exactKbModelIds } from "./canonical-kb-direct-answer.ts";
import type { ContextualDecision } from "./contextual-customer-update.ts";
import {
  b2JourneyTransactionBoundary,
  type B2TrustedCorrectionCommit,
  type B2TrustedJourneyProgress,
  type B2TrustedLifecycleCommit,
  readVerifiedScopedQuantityCorrection,
  scopedQuantityCorrectionSourceMarker,
  verifyLifecycleReceiptTransition,
} from "./b2-journey-progress-contract.ts";
import { roomSizeCorrection } from "./conversation-long-memory.ts";
import { isCanonicalConversationMemory, type CanonicalConversationMemory } from "./conversation-long-memory.ts";
import { activeCustomerGoal } from "./customer-journey-orchestration.ts";
import { canonicalJson, sameCanonicalJson } from "./canonical-json.ts";
import { canonicalUnitPartitions,renderCanonicalUnitPartition } from "./commerce-subject-resolution.ts";
import { countObservationClauses, countFirstObservation, countObservationQueryMatches, isCurrentRequirementsRecap } from "./commerce-state-authority.ts";
import { CUSTOMER_OBSERVATION_RECAP_CONTRACT, hasCustomerObservationRecap, customerObservationRecapEvidence,
  renderCanonicalCustomerFactRecap, type CustomerObservationRecapContext } from "./conversation-recall.ts";

/** Private server-side read-only proof, never a mutation receipt or request field. */
export interface B2TrustedCustomerObservationRecap extends CustomerObservationRecapContext {
  contract:typeof CUSTOMER_OBSERVATION_RECAP_CONTRACT;
  language:"en"|"zh-CN"|"zh-TW";
}

/** The server selects this requirement before it constructs public metadata.
 * A customer or model cannot supply the selection. Missing public proof never
 * makes the selected numeric reply an ordinary B2 allow. */
export interface B2ProtectedCustomerCountRead {
  contract: "source-bound-customer-count-read-v1" | "source-bound-paired-site-observation-v1" | "source-bound-scoped-area-v1";
  company_id: string | null;
  conversation_id: string;
  source_message_id: string | null;
  revision: number;
  state_path: string;
  language: "zh-TW" | "zh-CN" | "en";
}

function protectedCustomerCountKey(path: unknown): string | null {
  if (typeof path !== "string") return null;
  const key = /^customer_constraints\.customer_reported_facts\.([\p{L}\p{M}\p{N}_-]{1,80})\.value\.amount$/u.exec(path)?.[1];
  return key && !["__proto__","constructor","prototype"].includes(key) ? key : null;
}

export function selectB2ProtectedCustomerCountRead(
  outcome: {state_path?: string | null; route: string; revision: number} | null | undefined,
  scope: Omit<B2ProtectedCustomerCountRead,"contract"|"revision"|"state_path">,
): B2ProtectedCustomerCountRead | null {
  if (!outcome || outcome.route !== "commerce_state_answer" || (!protectedCustomerCountKey(outcome.state_path)&&outcome.state_path!==PAIRED_SITE_PATH&&outcome.state_path!==SCOPED_AREA_PATH)) return null;
  return {contract:outcome.state_path===SCOPED_AREA_PATH?"source-bound-scoped-area-v1":outcome.state_path===PAIRED_SITE_PATH?"source-bound-paired-site-observation-v1":"source-bound-customer-count-read-v1",...scope,
    state_path:outcome.state_path!,revision:outcome.revision};
}

/** The recovery uses the same control/commit gate. Never retry an unknown RPC
 * outcome, or claim that a handoff occurred. A failed fallback is not success. */
export async function deliverProtectedCustomerCountReply<T extends {ok:boolean}>(
  selected:B2ProtectedCustomerCountRead|null,primary:()=>Promise<T>,
  clarify:(reply:string)=>Promise<T>,
):Promise<{result:T;clarification:string|null}> {
  const result=await primary();
  if (!selected || result.ok || !("result" in result) ||
      !["b2_block","b2_indeterminate"].includes(String(result.result))) return {result,clarification:null};
  const reply=selected.contract==="source-bound-scoped-area-v1"?(selected.language==="en"?"I couldn’t verify the area or its scope. Could you confirm it?":selected.language==="zh-CN"?"暂时未能核实面积或所属范围，可以确认一下吗？":"暫時未能核實面積或所屬範圍，可以確認一下嗎？"):selected.contract==="source-bound-paired-site-observation-v1"?
    (selected.language==="en"?"I couldn't verify the measurement or its location. Could you confirm it?":selected.language==="zh-CN"?"暂时未能核实尺寸或所属位置，可以确认一下吗？":"暫時未能核實尺寸或所屬位置，可以確認一下嗎？"):
    selected.language==="en"
    ? "I couldn't verify the earlier count. Would you like to clarify it or have a human agent check?"
    : selected.language==="zh-CN"
      ? "暂时未能核实之前的数量。你想补充资料，还是由人工客服核对？"
      : "暫時未能核實之前嘅數量。你想補充資料，定係由真人客服核對？";
  const recovered=await clarify(reply);
  return {result:recovered,clarification:recovered.ok?reply:null};
}


export type B2DecisionKind = "allow" | "block" | "indeterminate";

export type B2PersistenceKind =
  | "ai_reply"
  | "required_escalation_clarification"
  | "required_escalation_handoff"
  | "explicit_handoff"
  | "kb_fallback_handoff"
  | "system_failure_handoff";

export interface B2Decision {
  decision: B2DecisionKind;
  code: string;
  detail?: string;
  /** Private machine reason; never interpreted as a field for regeneration. */
  reason?: string;
  /** Private evaluator receipt, never derived from response_route or model labels. */
  context_request?: B2ContextRequestReceipt;
}
export interface B2ContextRequestReceipt {
  contract: "b2-context-request-v1";
  binding: "QUALIFIED" | "UNVERIFIED" | "AMBIGUOUS";
  request_text: string;
  company_id: string;
  conversation_id: string;
  source_message_id: string;
  state_source_message_id: string | null;
  revision: number;
  target?: { field: string; entity_id: string | null; value: string;
    authority: KnownFact["authority"]; provenance: CommerceProvenance | null };
}
export type B2AuthoritativePersistenceClassification =
  | "COMMITTED"
  | "IDEMPOTENT"
  | "NO_SEMANTIC_CHANGE"
  | "INDETERMINATE";
export interface B2CanonicalSnapshot {
  conversation_id: string;
  company_id: string;
  source_message_id: string;
  source_message_content?: string;
  commerce_state_revision: number;
  commerce_state_source_message_id: string | null;
  state: ConversationCommerceState;
}

export interface B2EvaluationInput {
  proposed_response: string;
  persistence_kind: B2PersistenceKind;
  snapshot: B2CanonicalSnapshot;
  metadata?: Record<string, unknown> | null;
  /** Private server-side evidence, never accepted from a customer request or persisted. */
  trusted_kb_price_proof?: B2KbPriceProof | null;
  /** Independently source-bound selling prices in a verified multi-demand answer. */
  trusted_kb_price_claims?: B2KbPriceClaim[] | null;
  /** Private result from the server Commerce runtime, never request metadata. */
  trusted_targeted_clarification?: B2TrustedTargetedClarification | null;
  /** Private Commerce-runtime receipt, never accepted from request metadata. */
  trusted_journey_progress?: B2TrustedJourneyProgress | null;
  trusted_correction_commit?: B2TrustedCorrectionCommit | null;
  trusted_lifecycle_commit?: B2TrustedLifecycleCommit | null;
  trusted_read_only_recap?: B2TrustedReadOnlyRecap | null;
  trusted_customer_observation_recap?: B2TrustedCustomerObservationRecap | null;
  trusted_customer_calculation?: B2TrustedCustomerCalculation | null;
  protected_customer_count_read?: B2ProtectedCustomerCountRead | null;
}

export interface B2TrustedCustomerCalculation {
  contract: "customer-supplied-read-only-calculation-v1";
  calculation_type: "historical_or_conditional";
  arithmetic_operation: "multiply_then_add" | "addition";
  inputs: Array<{ amount: number; currency: string; multiplier: number; charge_basis: "per_unit" | "per_order"; source_message_id: string }>;
  quantity: number;
  result: number;
  currency: string;
  authority: "customer_supplied_historical_or_hypothetical";
  current_price_authority: "NONE";
  transaction_mutation: "NONE";
  conversation_id: string;
  company_id: string;
  source_message_id: string;
  commerce_revision: number;
  response_binding: string;
  source_history?: Array<{id:string;role:string;content:string}>;
}

async function calculationResponseBinding(reply: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(reply));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildB2TrustedCustomerCalculation(input: {
  conversation_id: string; company_id: string; source_message_id: string;
  commerce_revision: number; source_message_content: string; reply: string;
  recent_messages?: Array<{id?:string|null;role:string;content:string}>;
}): Promise<B2TrustedCustomerCalculation | null> {
  if (!isHistoricalOrConditionalCustomerCalculationRequest(input.source_message_content)) return null;
  const parsed = deriveTypedCustomerCalculation({
    question: input.source_message_content,
    current_source_message_id: input.source_message_id,
    recent_messages: input.recent_messages,
  });
  if (parsed.status !== "ready" || !parsed.terms.length) return null;
  const quantity = parsed.quantity ?? 1;
  const inputs = parsed.terms.map((term) => ({ amount: term.amount, currency: term.currency,
    multiplier: term.charge_basis === "per_unit" ? quantity : 1,
    charge_basis: term.charge_basis, source_message_id: term.source_message_id ?? input.source_message_id }));
  const result = Math.round(inputs.reduce((sum, term) => sum + term.amount * term.multiplier, 0)*100)/100;
  return { contract: "customer-supplied-read-only-calculation-v1",
    calculation_type: "historical_or_conditional",
    arithmetic_operation: inputs.some((term) => term.multiplier > 1) ? "multiply_then_add" : "addition",
    inputs, quantity, result, currency: parsed.terms[0].currency,
    authority: "customer_supplied_historical_or_hypothetical",
    current_price_authority: "NONE", transaction_mutation: "NONE",
    conversation_id: input.conversation_id, company_id: input.company_id,
    source_message_id: input.source_message_id, commerce_revision: input.commerce_revision,
    response_binding: await calculationResponseBinding(input.reply),
    source_history: (input.recent_messages ?? []).filter((row): row is {id:string;role:string;content:string}=>
      typeof row.id === "string" && inputs.some(term=>term.source_message_id === row.id && row.id !== input.source_message_id)) };
}

export interface B2TrustedReadOnlyRecap {
  contract: "current-state-read-only-recap-v1";
  conversation_id: string;
  company_id: string;
  source_message_id: string;
  commerce_revision: number;
  commerce_hash: string;
  commerce_state: ConversationCommerceState;
  memory_revision: number;
  memory_hash: string;
  memory_source_message_id: string;
  memory: CanonicalConversationMemory;
  response_hash: string;
  reply: string;
}

async function hashRecapValue(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildB2ReadOnlyRecapProof(input: Omit<B2TrustedReadOnlyRecap,
  "contract" | "commerce_hash" | "response_hash">): Promise<B2TrustedReadOnlyRecap> {
  return {
    ...input, contract: "current-state-read-only-recap-v1",
    commerce_hash: await hashRecapValue(canonicalJson(input.commerce_state)),
    response_hash: await hashRecapValue(input.reply),
  };
}

function customerObservationRecapSelected(input:B2EvaluationInput):boolean {
  return Boolean(input.trusted_customer_observation_recap||
    input.metadata?.customer_observation_recap!=null||
    (hasCustomerObservationRecap(input.snapshot.state)&&input.metadata?.customer_fact_recall===true&&
      input.metadata?.recall_fact_type==="summary"));
}
function isTrustedCustomerObservationRecap(input:B2EvaluationInput):boolean {
  const p=input.trusted_customer_observation_recap,m=input.metadata,s=input.snapshot;
  if(!p||!m||p.contract!==CUSTOMER_OBSERVATION_RECAP_CONTRACT||
    m.customer_observation_recap!==p.contract||input.persistence_kind!=="ai_reply"||
    m.response_route!=="commerce_state_answer"||m.recall_fact_type!=="summary"||
    m.customer_fact_recall!==true||m.transaction_mutation!=="NONE"||
    m.commerce_authority!=="CONVERSATION_STATE"||m.commerce_state_persist_result!=="read_only"||
    m.commerce_state_persistence_classification!=="NO_SEMANTIC_CHANGE"||
    m.commerce_state_path!=="commerce.authoritative_projection"||
    m.commerce_state_revision!==s.commerce_state_revision||
    p.company_id!==s.company_id||p.conversation_id!==s.conversation_id||
    p.source_message_id!==s.source_message_id||p.state_revision!==s.commerce_state_revision||
    p.state_source_message_id!==s.commerce_state_source_message_id||
    !["en","zh-CN","zh-TW"].includes(p.language)||
    !hasCustomerObservationRecap(s.state)||!isCurrentRequirementsRecap(s.source_message_content??"")||
    !sameCanonicalJson(m.commerce_state_readback_proof,buildB2AuthoritativeReadbackProof(s.state,"commerce.authoritative_projection")))return false;
  const expected=renderCanonicalCustomerFactRecap(s.state,p.language,p);
  return expected!==null&&input.proposed_response===expected;
}
async function verifyCustomerObservationRecapOriginal(client:B2DatabaseClient,input:B2EvaluationInput):Promise<boolean> {
  if(!customerObservationRecapSelected(input))return true;
  if(!isTrustedCustomerObservationRecap(input))return false;
  const p=input.trusted_customer_observation_recap!;
  const evidence=customerObservationRecapEvidence(input.snapshot.state,p.language,p);
  if(!evidence)return false;
  try {
    for(const source of evidence.sources){
      const row=await client.from("messages").select("id,conversation_id,role,content,is_recalled")
        .eq("id",source.id).eq("conversation_id",input.snapshot.conversation_id).eq("role",source.role??"visitor").maybeSingle();
      if(row.error||!isRecord(row.data)||row.data.id!==source.id||
        row.data.conversation_id!==input.snapshot.conversation_id||row.data.role!==(source.role??"visitor")||
        row.data.is_recalled!==false||typeof row.data.content!=="string"||
        !pairedSiteSourceMatches(row.data.content,source.text))return false;
    }
    return true;
  }catch{return false;}
}

function isTrustedReadOnlyRecap(input: B2EvaluationInput, draft: string): boolean {
  const p = input.trusted_read_only_recap;
  const m = input.metadata;
  const s = input.snapshot;
  if (!p || !m || p.contract !== "current-state-read-only-recap-v1" ||
    input.persistence_kind !== "ai_reply" || m.response_route !== "canonical_memory_recall" ||
    m.recall_fact_type !== "summary" || m.recap_read_only !== true ||
    m.commerce_state_persist_result !== "read_only" ||
    m.commerce_state_persistence_classification !== "NO_SEMANTIC_CHANGE" ||
    m.recap_commerce_hash !== p.commerce_hash ||
    m.recap_memory_hash !== p.memory_hash ||
    m.recap_response_hash !== p.response_hash ||
    m.conversation_memory_revision !== p.memory_revision ||
    p.conversation_id !== s.conversation_id || p.company_id !== s.company_id ||
    p.source_message_id !== s.source_message_id ||
    p.commerce_revision !== s.commerce_state_revision ||
    !sameCanonicalJson(p.commerce_state, s.state) ||
    !isCanonicalConversationMemory(p.memory) ||
    p.memory.conversation_id !== s.conversation_id ||
    p.memory.company_id !== s.company_id ||
    p.memory.source_message_id !== p.memory_source_message_id ||
    p.memory.memory_revision !== p.memory_revision ||
    p.memory.commerce_state_revision !== s.commerce_state_revision ||
    clean(p.reply) !== draft ||
    /(?:已更新|已更正|已記低|已記錄|saved|updated|changed|recorded)/i.test(draft)) return false;
  const active = s.state.entities.filter((e) => e.status !== "cancelled" && e.status !== "deferred");
  // A canonical portfolio may consist entirely of deferred/cancelled entities.
  // Their inactive facts and exact proof bindings are validated below.
  if (!s.state.entities.length || !active.every((e) =>
    p.memory.active_entities.some((me) => me.entity_id === e.entity_id && me.quantity === knownCommerceQuantity(e))
  )) return false;
  const inactive = s.state.entities.filter((e) => e.status === "cancelled" || e.status === "deferred");
  if (inactive.some(e => !p.memory.cancelled_or_superseded.some(f => f.entity_id === e.entity_id && f.value === e.status && f.source_message_id === e.provenance.source_message_id))) return false;
  if (inactive.some((e) => {
    // Entity labels are literal data. A later punctuated sentence about current
    // facts is not an assertion that this inactive entity is active again.
    // Keep clean() normalization: a line wrap alone does not end a claim.
    const label = e.category === "refrigerator"
      ? "雪櫃|冰箱|refrigerator"
      : e.category.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:${label})[^。.!?！？;；]{0,18}(?:而家|現在|目前|current|active|繼續處理|仍要)`, "i").test(draft);
  })) return false;
  for (const entity of active) {
    const sizes = entity.attributes.room_sizes;
    if (sizes && typeof sizes === "object" && !Array.isArray(sizes)) {
      for (const value of Object.values(sizes)) {
        if (typeof value === "string" && !draft.includes(value)) return false;
      }
    }
    if (entity.quantity !== null && entity.quantity > 0 && /(?:共|total|數量|数量)/i.test(draft) &&
      !new RegExp(`(?:共|total|數量|数量).{0,10}(?:${entity.quantity}|${["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"][entity.quantity] ?? "(?!)"})\\s*(?:部|台|units?)`, "i").test(draft)) return false;
  }
  for (const fact of p.memory.cancelled_or_superseded) {
    if (fact.key !== "superseded_room_size") continue;
    const old = fact.value && typeof fact.value === "object" &&
      (fact.value as Record<string, unknown>).value;
    if (typeof old === "string" && draft.includes(old)) return false;
  }
  return true;
}

export interface B2TrustedTargetedClarification {
  reply: string;
  revision: number;
  contextual_decision: ContextualDecision;
}

export interface B2KbPriceProof {
  field: "selling_price";
  value: number;
  currency: "HKD";
  model: string;
  document_id: string;
  chunk_id: string;
  tenant_id: string;
  company_id: string;
  currentness: "current";
  authority_decision: "USE_CURRENT_KB";
  request: string;
  full_content: string;
}

export interface B2KbPriceClaim {
  contract: "bound-kb-selling-price-v1";
  source_message_id: string;
  demand_id: string;
  evidence_id: string;
  proof: B2KbPriceProof;
}

export interface B2QueryResult {
  data: unknown;
  error: unknown;
}

export interface B2QueryBuilder {
  select(columns: string): B2QueryBuilder;
  eq(column: string, value: string): B2QueryBuilder;
  maybeSingle(): Promise<B2QueryResult>;
}

export interface B2DatabaseClient {
  from(table: string): B2QueryBuilder;
}

export interface B2PersistenceInput<T> {
  reviewBeforeCommit?: (text:string)=>Promise<boolean>;
  client: B2DatabaseClient;
  conversation_id: string;
  source_message_id: string;
  proposed_response: string;
  persistence_kind: B2PersistenceKind;
  metadata?: Record<string, unknown> | null;
  trusted_kb_price_proof?: B2KbPriceProof | null;
  trusted_kb_price_claims?: B2KbPriceClaim[] | null;
  trusted_targeted_clarification?: B2TrustedTargetedClarification | null;
  trusted_journey_progress?: B2TrustedJourneyProgress | null;
  trusted_correction_commit?: B2TrustedCorrectionCommit | null;
  trusted_lifecycle_commit?: B2TrustedLifecycleCommit | null;
  trusted_read_only_recap?: B2TrustedReadOnlyRecap | null;
  trusted_customer_observation_recap?: B2TrustedCustomerObservationRecap | null;
  trusted_customer_calculation?: B2TrustedCustomerCalculation | null;
  protected_customer_count_read?: B2ProtectedCustomerCountRead | null;
  expected_commerce_state_revision?: number | null;
  commit: (snapshot: B2CanonicalSnapshot) => Promise<T>;
}

function isTrustedCustomerCalculation(input: B2EvaluationInput, draft: string): boolean {
  const p = input.trusted_customer_calculation;
  const s = input.snapshot;
  const m = input.metadata;
  if (!p || !m || input.persistence_kind !== "ai_reply" ||
    p.contract !== "customer-supplied-read-only-calculation-v1" ||
    p.calculation_type !== "historical_or_conditional" || p.authority !== "customer_supplied_historical_or_hypothetical" ||
    p.current_price_authority !== "NONE" || p.transaction_mutation !== "NONE" ||
    p.conversation_id !== s.conversation_id || p.company_id !== s.company_id ||
    p.source_message_id !== s.source_message_id || p.commerce_revision !== s.commerce_state_revision ||
    m.calculation_authority !== p.authority || m.current_price_authority !== "NONE" ||
    m.transaction_mutation !== "NONE" || m.calculation_type !== p.calculation_type ||
    !isHistoricalOrConditionalCustomerCalculationRequest(s.source_message_content ?? "")) return false;
  const parsed = deriveTypedCustomerCalculation({question: s.source_message_content ?? "", current_source_message_id: s.source_message_id,recent_messages:p.source_history});
  if (parsed.status !== "ready" || parsed.terms.length !== p.inputs.length) return false;
  const quantity = parsed.quantity ?? 1;
  const expected = parsed.terms.map((term) => ({amount: term.amount, currency: term.currency,
    multiplier: term.charge_basis === "per_unit" ? quantity : 1,
    charge_basis: term.charge_basis, source_message_id: term.source_message_id ?? s.source_message_id}));
  const operation = expected.some((term) => term.multiplier > 1) ? "multiply_then_add" : "addition";
  if (JSON.stringify(expected) !== JSON.stringify(p.inputs) || p.quantity !== quantity ||
    p.currency !== parsed.terms[0].currency ||
    p.arithmetic_operation !== operation ||
    p.result !== Math.round(expected.reduce((sum, term) => sum + term.amount * term.multiplier, 0)*100)/100) return false;
  const amounts = [...draft.matchAll(/\d[\d,]*(?:\.\d{1,2})?/g)].map((match) => Number(match[0].replace(/,/g, "")));
  if (![...new Set(expected.map((term) => term.amount).filter(amount=>amount!==0)), p.result].every((amount) => amounts.includes(amount))) return false;
  if (!/(?:歷史|历史|舊|旧|條件|条件|試算|试算|hypothetical|historical|conditional|calculation)/i.test(draft)) return false;
  const promotedText = draft.replace(/(?:不是|並非|唔代表|不代表|不等於|not\s+(?:a\s+)?(?:current|formal|official)?\s*(?:quotation|quote|order|payment)).{0,28}(?:現行|現時|目前|current|formal|official)?\s*(?:正式)?\s*(?:報價|报价|quotation|quote|訂單|订单|order|付款|payment)/gi, "");
  if (CURRENT_PRICE_CLAIM.test(promotedText) || /(?:正式報價|正式报价|報價已確認|报价已确认|已報價|已报价|落單|下單|下单|訂單|订单|預訂|预订|預約|预约|付款|支付|購買|购买|quotation\s+(?:issued|created|confirmed)|place an order|order\s+(?:confirmed|created|placed)|purchase(?:d)?|payment\s+(?:processed|completed)|pay now|booked|reservation\s+confirmed)/i.test(promotedText)) return false;
  return true;
}

export type B2PersistenceResult<T> =
  | {
      committed: true;
      decision: B2Decision;
      snapshot: B2CanonicalSnapshot;
      value: T;
    }
  | {
      committed: false;
      decision: B2Decision;
      snapshot?: B2CanonicalSnapshot;
    };

const CURRENT_PRICE_CLAIM =
  /(?:current|latest|today(?:'s)?|now|而家|現在|现在|現時|现时|現行|现行|目前|最新).{0,36}(?:price|quote|quotation|fee|價|价|報價|报价|收費|收费)|(?:price|quote|quotation|fee|價|价|報價|报价|收費|收费).{0,36}(?:current|latest|valid|confirmed|final|而家|現在|现在|現時|现时|現行|现行|目前|最新|有效|作準|作准|確認|确认)/i;
const QUESTION =
  /[?？]|(?:what|which|when|where|who|how|please (?:tell|provide|confirm)|請問|请问|邊個|边个|邊度|边度|幾多|几多|多少|是否|係咪|是不是|請提供|请提供|請確認|请确认)/i;
const RESTORE_OR_ACTIVE =
  /(?:restore|reinstate|put .{0,20} back|add .{0,20} back|proceed|continue|keep|include|remains? in|active|confirmed|安排|繼續|继续|照舊|照旧|保留|重新加入|加返|放返|仍然包括|仍包括|確認要|确认要|會處理|会处理)/i;
const ORDER_CONFIRMED =
  /(?:order (?:is |has been )?(?:confirmed|completed|placed)|confirmed order|訂單已確認|订单已确认|已確認訂單|已确认订单|已落單|已下单|落單完成|下单完成)/i;
const PAYMENT_COMPLETED =
  /(?:payment (?:is |has been )?(?:paid|received|completed|processed)|paid in full|付款已完成|付款完成|已付款|已收到付款|支付完成)/i;
const DELIVERY_CONFIRMED =
  /(?:delivery (?:is |has been )?(?:confirmed|arranged|scheduled)|送貨已確認|送货已确认|已安排送貨|已安排送货|送貨安排已確認|送货安排已确认)/i;
const DELIVERY_COMPLETED =
  /(?:delivery (?:is |has been )?(?:completed|delivered|fulfilled)|successfully delivered|送貨已完成|送货已完成|已送達|已送达|已經送貨|已经送货|派送完成)/i;
const INSTALLATION_CONFIRMED =
  /(?:installation(?:\s+arrangement)?\s+(?:(?:is|has been)\s+)?(?:confirmed|arranged|scheduled)\b|installation(?:\s+arrangement)?\s+(?:for|of)\s+(?:(?!\b(?:is|are|was|were|has|have|not|never|but|and)\s)[^.!?;。！？；]){1,100}?\s+(?:is|has been)\s+(?:confirmed|arranged|scheduled)\b|(?:has|have)\s+confirmed\s+(?:the\s+)?installation\b|安裝已確認|安装已确认|已安排安裝|已安排安装|安裝安排已確認|安装安排已确认)/i;
const INSTALLATION_COMPLETED =
  /(?:installation (?:is |has been )?(?:completed|installed|finished|executed)|successfully installed|安裝已完成|安装已完成|已完成安裝|已完成安装|已經安裝|已经安装|安裝完成|安装完成)/i;
const GENERIC_COMPLETION =
  /(?:action|request|operation|process|booking|reservation).{0,24}(?:completed|processed|executed|done|finished)|(?:completed|processed|executed|done|finished).{0,24}(?:action|request|operation|process|booking|reservation)|(?:操作|動作|动作|請求|请求|流程|程序|預約|预约).{0,20}(?:已完成|完成咗|完成了|已執行|已执行|已處理|已处理)/i;

function clean(value: unknown, max = 65_536): string {
  return typeof value === "string"
    ? value.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

function lower(value: unknown): string {
  return clean(value).toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function scalarText(value: unknown): string | null {
  if (typeof value === "string") return clean(value, 300) || null;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  return null;
}

function aliasesForKey(key: string, canonicalPath = key): string[] {
  const normalized = key
    .replace(/[._-]+/g, " ")
    .trim()
    .toLowerCase();
  const aliases = new Set([normalized, key.toLowerCase()]);
  const common: Record<string, string[]> = {
    address: ["address", "delivery address", "地址", "送貨地址", "送货地址"],
    recipient_name: ["recipient", "recipient name", "收貨人", "收货人"],
    recipient_phone: [
      "phone",
      "contact number",
      "telephone",
      "電話",
      "电话",
      "聯絡號碼",
      "联络号码",
    ],
    preferred_date: ["delivery date", "date", "送貨日期", "送货日期", "日期"],
    preferred_window: ["delivery time", "time slot", "送貨時間", "送货时间", "時段", "时段"],
    confirmed: ["delivery confirmation", "delivery confirmation status", "送貨確認狀態", "送货确认状态"],
    quantity: ["quantity", "how many", "數量", "数量", "幾多", "几多"],
    brand: ["brand", "品牌"],
    category: ["category", "product type", "產品類型", "产品类型", "產品種類", "产品种类"],
    room_sizes: ["room sizes", "room areas", "房間面積", "房间面积", "各空間面積", "各空间面积"],
    installation_type: ["installation type", "installation arrangement", "安裝方式", "安装方式", "窗口位", "分體位", "分体位"],
    model: ["model", "model number", "型號", "型号"],
    color: ["color", "colour", "顏色", "颜色"],
    version: ["version", "edition", "版本"],
    size: ["size", "尺碼", "尺码"],
    region: ["region", "market", "地區", "地区"],
    amount: ["amount", "price", "quote", "價錢", "价钱", "報價", "报价"],
    currency: ["currency", "幣別", "币别", "貨幣", "货币"],
    quote_type: ["quote type", "quotation type", "報價類型", "报价类型"],
    validity_status: ["quote validity", "validity", "報價有效狀態", "报价有效状态"],
    current_intent: ["intent", "current intent", "目的", "意圖", "意图"],
    current_topic: ["topic", "current topic", "主題", "主题"],
    current_industry: ["industry", "行業", "行业"],
    unresolved_items: ["unresolved", "outstanding item", "待處理", "待处理", "未解決", "未解决"],
    funnel_stage: ["stage", "funnel stage", "階段", "阶段"],
    quotation_status: ["quotation status", "quote status", "報價狀態", "报价状态"],
    order_status: ["order status", "訂單狀態", "订单状态"],
    payment_status: ["payment status", "付款狀態", "付款状态", "支付狀態", "支付状态"],
    kind: ["installation item", "installation type", "安裝項目", "安装项目"],
    status: ["status", "狀態", "状态"],
  };
  const leaf = key.split(/[._-]/).at(-1) ?? key;
  // `kind` is a generic data field. Only the canonical installation item
  // kind owns the existing installation labels; a course/cake/plan kind does not.
  const fieldLabels = (field: string): string[] => field === "kind" &&
      !/^installation\.items\.\d+\.kind$/.test(canonicalPath)
    ? [] : common[field] ?? [];
  for (const item of fieldLabels(leaf)) aliases.add(item.toLowerCase());
  const semanticKey = key.replace(/[.\s-]+/g, "_").toLowerCase();
  for (const item of fieldLabels(semanticKey)) aliases.add(item.toLowerCase());
  return [...aliases].filter((item) => item.length >= 2);
}

interface KnownFact {
  path: string;
  value: string;
  /** Field labels and literal values are deliberately separate namespaces. */
  aliases: string[];
  field_aliases: string[];
  authority: "CUSTOMER" | "BACKEND" | "STAFF" | "DERIVED" | "DEFAULT" | "UNVERIFIED";
  provenance: CommerceProvenance | null;
  entity_id: string | null;
  current: boolean;
}

function addFact(facts: KnownFact[], path: string, value: unknown): void {
  const rendered = scalarText(value);
  if (!rendered) return;
  facts.push({
    path,
    value: rendered,
    aliases: [...new Set([...aliasesForKey(path), lower(rendered)])],
    field_aliases: aliasesForKey(path),
    authority: "UNVERIFIED", provenance: null, entity_id: null, current: true,
  });
}

function addRecordFacts(facts: KnownFact[], prefix: string, value: Record<string, unknown>): void {
  for (const [key, item] of Object.entries(value)) {
    if (isRecord(item)) addRecordFacts(facts, `${prefix}.${key}`, item);
    else if (Array.isArray(item)) {
      item.forEach((entry, index) =>
        isRecord(entry)
          ? addRecordFacts(facts, `${prefix}.${key}.${index}`, entry)
          : addFact(facts, `${prefix}.${key}.${index}`, entry)
      );
    }
    else addFact(facts, `${prefix}.${key}`, item);
  }
}

export function collectKnownCommerceFacts(state: ConversationCommerceState): KnownFact[] {
  const facts: KnownFact[] = [];
  addFact(facts, "current_intent", state.current_intent);
  addFact(facts, "current_topic", state.current_topic);
  state.unresolved_items.forEach((item, index) =>
    addFact(facts, `unresolved_items.${index}`, item),
  );
  const { [SCOPED_AREA_KEY]: _scopedAreaReceipt, ...ordinaryConstraints }=state.customer_constraints;
  addRecordFacts(facts, "customer_constraints", ordinaryConstraints);
  state.entities.forEach((entity, index) => {
    addFact(facts, `entities.${index}.category`, entity.category);
    addFact(facts, `entities.${index}.brand`, entity.brand);
    addFact(facts, `entities.${index}.model`, entity.model);
    addFact(facts, `entities.${index}.quantity`, entity.quantity);
    addFact(facts, `entities.${index}.status`, entity.status);
    addRecordFacts(facts, `entities.${index}.attributes`, entity.attributes);
    addRecordFacts(facts, `entities.${index}.constraints`, entity.constraints);
  });
  state.quotes.forEach((quote, index) => {
    addFact(facts, `quotes.${index}.amount`, quote.amount);
    addFact(facts, `quotes.${index}.currency`, quote.currency);
    addFact(facts, `quotes.${index}.quote_type`, quote.quote_type);
    addFact(facts, `quotes.${index}.validity_status`, quote.validity_status);
    addRecordFacts(facts, `quotes.${index}.conditions`, quote.conditions);
  });
  addFact(facts, "delivery.preferred_date", state.delivery.preferred_date);
  addFact(facts, "delivery.preferred_window", state.delivery.preferred_window);
  addFact(facts, "delivery.address", state.delivery.address);
  addFact(facts, "delivery.recipient_name", state.delivery.recipient_name);
  addFact(facts, "delivery.recipient_phone", state.delivery.recipient_phone);
  addFact(facts, "delivery.confirmed", state.delivery.confirmed);
  addRecordFacts(facts, "installation.site_conditions", state.installation.site_conditions);
  state.installation.pending_checks.forEach((item, index) =>
    addFact(facts, `installation.pending_checks.${index}`, item),
  );
  state.installation.items.forEach((item, index) => {
    addFact(facts, `installation.items.${index}.kind`, item.kind);
    addFact(facts, `installation.items.${index}.status`, item.status);
    addRecordFacts(facts, `installation.items.${index}.details`, item.details);
  });
  addFact(facts, "conversion.funnel_stage", state.conversion.funnel_stage);
  addFact(facts, "conversion.quotation_status", state.conversion.quotation_status);
  addFact(facts, "conversion.order_status", state.conversion.order_status);
  addFact(facts, "conversion.payment_status", state.conversion.payment_status);
  for (const fact of facts) {
    const segments = fact.path.split(".");
    let cursor: unknown = state;
    let provenance: CommerceProvenance | null = null;
    for (const segment of segments) {
      if (isRecord(cursor) && isRecord(cursor.provenance)) provenance = cursor.provenance as unknown as CommerceProvenance;
      cursor = cursor && typeof cursor === "object" ? (cursor as Record<string, unknown>)[segment] : undefined;
    }
    // Provenance is metadata, never itself a customer fact/target.
    if (segments.includes("provenance")) { fact.current = false; continue; }
    const entity = segments[0] === "entities" ? state.entities[Number(segments[1])] : undefined;
    const quote = segments[0] === "quotes" ? state.quotes[Number(segments[1])] : undefined;
    const item = segments[0] === "installation" && segments[1] === "items" ? state.installation.items[Number(segments[2])] : undefined;
    fact.entity_id = entity?.entity_id ?? quote?.entity_id ?? item?.entity_id ?? null;
    fact.current = !(entity && ["cancelled", "deferred"].includes(entity.status)) &&
      !(quote && quote.validity_status !== "current") && !(item && item.status === "cancelled") &&
      !/\.attributes\.customer_goal\.missing\.\d+$/.test(fact.path);
    fact.provenance = provenance;
    let defaultValue: unknown = createEmptyConversationCommerceState();
    for (const segment of segments) defaultValue = defaultValue && typeof defaultValue === "object"
      ? (defaultValue as Record<string,unknown>)[segment] : undefined;
    fact.authority = !provenance && scalarText(defaultValue)===fact.value ? "DEFAULT" : provenance?.source_type === "derived" ? "DERIVED"
      : provenance?.source_type === "customer" && clean(provenance.source_message_id) ? "CUSTOMER"
      : provenance?.source_type === "human_agent" && clean(provenance.source_message_id) ? "STAFF"
      : provenance && ["tool", "system", "kb"].includes(provenance.source_type) && clean(provenance.source_reference) ? "BACKEND"
      : "UNVERIFIED";
    // Wrappers retain the semantic field name, not generic `value`/array indices.
    const semantic = segments.filter(x => !/^\d+$/.test(x) && x !== "value").at(-1) ?? fact.path;
    fact.field_aliases = aliasesForKey(semantic, fact.path);
    fact.aliases = [...new Set([...fact.field_aliases, lower(fact.value)])];
  }
  return facts;
}

export function classifyCommerceStatePersistenceResult(
  result: unknown,
): B2AuthoritativePersistenceClassification {
  switch (clean(result, 120)) {
    case "success":
    case "authoritative_post_commit_readback":
      return "COMMITTED";
    case "idempotent":
    case "source_message_already_applied":
      return "IDEMPOTENT";
    case "read_only":
    case "no_semantic_change":
      return "NO_SEMANTIC_CHANGE";
    default:
      return "INDETERMINATE";
  }
}

export function buildB2AuthoritativeReadbackProof(
  state: ConversationCommerceState,
  statePath: string,
): Record<string, unknown> | null {
  const path = clean(statePath, 240);
  if(path===SCOPED_AREA_PATH){const value=state.customer_constraints[SCOPED_AREA_KEY];return isRecord(value)?{state_path:path,value}:null;}
  if(path===PAIRED_SITE_PATH){const value=state.customer_constraints[PAIRED_SITE_KEY];return isRecord(value)?{state_path:path,value}:null;}
  if (path === "commerce.authoritative_projection") {
    return {
      state_path: path,
      entities: state.entities.map((entity) => ({
        entity_id: entity.entity_id,
        quantity: entity.quantity,
        status: entity.status,
        attributes: entity.attributes,
        constraints: entity.constraints,
      })),
      delivery: state.delivery,
      installation: state.installation,
      conversion: state.conversion,
      quotes: state.quotes,
      customer_constraints: state.customer_constraints,
      unresolved_items: state.unresolved_items,
      latest_corrections: state.latest_corrections,
    };
  }
  if (path === "installation.pending_checks") {
    return {
      state_path: path,
      values: [...state.installation.pending_checks],
      count: state.installation.pending_checks.length,
    };
  }
  const fact = collectKnownCommerceFacts(state).find((item) => item.path === path);
  return fact ? { state_path: path, value: fact.value } : null;
}

/**
 * A read-only commerce answer has no mutation receipt by design. It may only
 * recover an otherwise indeterminate B2 evaluation when the authoritative
 * snapshot proves the exact revision, active state path, and rendered value.
 * Transport/readback failures and snapshot drift remain fail-closed.
 */
export function classifyB2AuthoritativePersistence(
  input: B2EvaluationInput,
): B2AuthoritativePersistenceClassification {
  const metadata = input.metadata;
  if (!isRecord(metadata)) return "INDETERMINATE";
  const classification = classifyCommerceStatePersistenceResult(
    metadata.commerce_state_persist_result,
  );
  if (
    metadata.commerce_state_persistence_classification !== classification ||
    Number(metadata.commerce_state_revision) !== input.snapshot.commerce_state_revision
  ) return "INDETERMINATE";
  if (classification !== "NO_SEMANTIC_CHANGE") {
    return input.snapshot.commerce_state_source_message_id ===
        input.snapshot.source_message_id
      ? classification
      : "INDETERMINATE";
  }
  if (
    !["commerce_state_answer", "commerce_transaction_summary"].includes(
      clean(metadata.response_route, 120),
    ) ||
    ![
      "CONVERSATION_STATE",
      "DETERMINISTIC_CALCULATION",
      "SAFE_PROFESSIONAL_CONFIRMATION",
      "CURRENT_KB_REQUIRED",
    ].includes(clean(metadata.commerce_authority, 120))
  ) return "INDETERMINATE";

  const statePath = clean(metadata.commerce_state_path, 240);
  const expectedProof = buildB2AuthoritativeReadbackProof(input.snapshot.state, statePath);
  if (
    !expectedProof ||
    JSON.stringify(metadata.commerce_state_readback_proof) !==
      JSON.stringify(expectedProof)
  ) return "INDETERMINATE";

  if (statePath === "installation.pending_checks") {
    const values = input.snapshot.state.installation.pending_checks;
    const response = clean(input.proposed_response);
    const claimedCount = response.match(/(?:^|\D)(\d{1,4})\s*(?:項|项|items?|checks?)/i);
    if (!claimedCount || Number(claimedCount[1]) !== values.length) {
      return "INDETERMINATE";
    }
    return "NO_SEMANTIC_CHANGE";
  }

  if (statePath === "commerce.authoritative_projection") {
    return "NO_SEMANTIC_CHANGE";
  }

  const fact = collectKnownCommerceFacts(input.snapshot.state).find((item) => item.path === statePath);
  if (!fact || !clean(input.proposed_response).includes(fact.value)) return "INDETERMINATE";

  const quantityPath = statePath.match(/^entities\.(\d+)\.quantity$/);
  if (quantityPath) {
    const entity = input.snapshot.state.entities[Number(quantityPath[1])];
    if (!entity || entity.status === "cancelled" || entity.status === "deferred") {
      return "INDETERMINATE";
    }
    const claimedQuantities = [...clean(input.proposed_response).matchAll(
      /([0-9]{1,4})\s*(?:部|台|件|個|个|套|units?|items?)/gi,
    )].map((match) => Number(match[1]));
    if (claimedQuantities.length !== 1 || claimedQuantities[0] !== Number(fact.value)) {
      return "INDETERMINATE";
    }
  }
  return "NO_SEMANTIC_CHANGE";
}

function entityAliases(entity: CommerceEntity): string[] {
  const values = [entity.entity_id, entity.category, entity.brand, entity.model];
  for (const key of ["product_name", "display_name", "name", "sku"]) {
    values.push(scalarText(entity.attributes[key]));
  }
  return [...new Set(values.map(lower).filter((item) => item.length >= 2))];
}

function mentionedEntityIds(text: string, state: ConversationCommerceState): string[] {
  const candidate = lower(text);
  return state.entities
    .filter((entity) => entityAliases(entity).some((alias) => candidate.includes(alias)))
    .map((entity) => entity.entity_id);
}

interface MoneyMention {
  amount: number;
  currency: string | null;
}

function extractMoneyMentions(text: string): MoneyMention[] {
  const results: MoneyMention[] = [];
  const upper = text.toUpperCase();
  const modelRanges = exactKbModelIds(text).flatMap(model => {
    const ranges: Array<[number,number]> = [];
    for (let at = upper.indexOf(model); at >= 0; at = upper.indexOf(model,at+model.length)) ranges.push([at,at+model.length]);
    return ranges;
  });
  const pattern =
    /(?:\b(HKD|USD|TWD|NTD)\b\s*|((?:HK|US|NT)\$|\$)\s*)?([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{1,10})(?:\.([0-9]{1,2}))?\s*(元|蚊|dollars?)?/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    // Model identifiers and measurements are never prices, even when a
    // selling-price sentence appears nearby in the same short response.
    if (!match[1] && !match[2] && !match[5] && modelRanges.some(([start,end])=>match!.index>=start&&match!.index<end)) continue;
    if (/[A-Za-z0-9]/.test(text[match.index - 1] ?? "") ||
      /[A-Za-z]/.test(text[match.index + match[0].length] ?? "")) continue;
    // Fractions and room measurements remain measurements even in a reply
    // that also cites a KB selling price (for example 3/4匹 and 80呎).
    if (!match[1] && !match[2] && !match[5] &&
      (text[match.index - 1] === "/" || text[match.index + match[0].length] === "/" ||
        /^\s*(?:平方[呎尺]|[呎尺]|sq\.?\s*ft|square\s*feet|BTU(?:\/h)?)/iu.test(text.slice(match.index + match[0].length)))) continue;
    const amount = Number(`${match[3].replace(/,/g, "")}${match[4] ? `.${match[4]}` : ""}`);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const marker = `${match[1] ?? ""}${match[2] ?? ""}${match[5] ?? ""}`.toUpperCase();
    const ordinal = !marker && amount <= 99 && /^\s*[.)、。]/.test(text.slice(match.index + match[0].length));
    if (ordinal) continue;
    // Bare measurements, quantities, dates and model numbers are not money.
    // Keep an unmarked number only when the response itself makes a monetary
    // claim; quote evaluation will still fail closed when currency is absent.
    const localContext = text.slice(Math.max(0, match.index - 80), Math.min(text.length, match.index + match[0].length + 80));
    const hasLocalMoneyContext = /(?:price|quote|quotation|amount|fee|cost|dollars?|價|价|報價|报价|收費|收费|金額|金额|費用|费用)/i.test(localContext);
    if (!marker && /^(?:匹|HP|P|cm|mm|kg|吋|瓦|年)/i.test(text.slice(match.index + match[0].length).trimStart())) continue;
    if (!marker && !hasLocalMoneyContext) continue;
    const currency =
      marker.includes("USD") || marker.includes("US$")
        ? "USD"
        : marker.includes("TWD") || marker.includes("NTD") || marker.includes("NT$")
          ? "TWD"
          : marker.includes("HKD") ||
              marker.includes("HK$") ||
              /蚊/.test(marker)
            ? "HKD"
            : null;
    results.push({ amount, currency });
  }
  return results;
}

function quoteMatchesClaim(
  quote: CommerceQuote,
  money: MoneyMention,
  mentioned: string[],
): boolean {
  if (quote.quote_type !== "current_verified" || quote.validity_status !== "current") return false;
  if (quote.amount !== money.amount) return false;
  if (!money.currency || quote.currency.toUpperCase() !== money.currency) return false;
  if (quote.entity_id) return mentioned.includes(String(quote.entity_id));
  return mentioned.length === 0;
}

function validateKbSellingPriceSource(
  proof: B2KbPriceProof, companyId: string, authority: unknown, lineage: unknown, citation: unknown,
): B2Decision | null {
  const block = (code: string): B2Decision => ({ decision: "block", code });
  const provenance = isRecord(authority) ? authority.provenance : null;
  const { full_content, request, company_id } = proof;
  if (!isRecord(authority) || !isRecord(provenance) || !isRecord(lineage) ||
    !isRecord(citation) ||
    proof.field !== "selling_price" || proof.currency !== "HKD" ||
    proof.authority_decision !== "USE_CURRENT_KB" || proof.currentness !== "current" ||
    authority.decision !== "USE_CURRENT_KB" || provenance.currentness !== "current" ||
    provenance.region !== "hong_kong" || provenance.tenant_id !== proof.tenant_id ||
    authority.selected_source_id !== proof.document_id ||
    company_id !== companyId || !proof.tenant_id ||
    lineage.selected_document_id !== proof.document_id ||
    lineage.authority_decision !== "USE_CURRENT_KB" || lineage.evidence_state !== "current" ||
    !Array.isArray(lineage.evidence_chunk_ids) || !lineage.evidence_chunk_ids.includes(proof.chunk_id) ||
    citation.document_id !== proof.document_id || citation.chunk_id !== proof.chunk_id ||
    citation.chunk_type !== "full_content" ||
    citation.authority_decision !== "USE_CURRENT_KB" || citation.evidence_state !== "current") {
    return block("CURRENT_KB_PRICE_LINEAGE_INVALID");
  }
  const model = exactKbModelIds(request);
  const target = isRecord(lineage.current_target) ? lineage.current_target : null;
  const normalized = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const modelKey = normalized(proof.model);
  const suffixKey = normalized(proof.model.split("-").at(-1) ?? "");
  if (model.length !== 1 || model[0] !== proof.model ||
    !exactKbModelIds(full_content).includes(proof.model) ||
    !target || !Array.isArray(target.entity_ids) ||
    !target.entity_ids.some((id) => typeof id === "string" &&
      [modelKey, suffixKey].includes(normalized(id))) ||
    currentKbSellingPrice(full_content) !== proof.value ||
    !Number.isFinite(proof.value) || proof.value <= 0) {
    return block("CURRENT_KB_PRICE_FACT_MISMATCH");
  }
  return null;
}

// The direct-price and bound-claim routes share the same field boundary.
function isKbSellingPriceFieldClause(clause: string): boolean {
  if (/(?<![\p{L}\p{N}-])(?:[2-9]|[1-9]\d+)\s*(?:(?:units?|items?|pieces?|seats?|licen[cs]es?|rooms?|nights?)(?!\p{L})|部|台|件|個|个|套|份|位|張|张|間|间|晚)|\b(?:hourly|weekly|nightly|per\s+(?:hour|minute|second|night))\b|每(?:小時|小时|分鐘|分钟|秒|晚|週|周)/iu.test(clause)) return false;
  const canonicalRecord = /\bcurrent product record lists\s+[^.?!]+\s+at\s+HK\$/iu.test(clause);
  return (/(?:售價|售价|銷售價|销售价|(?:selling|current|latest|today(?:'s)?)\s+price|price\s*(?:is|=|:))/i.test(clause) || canonicalRecord) &&
    !(/(?:運費|运费|送貨費|送货费|收費|收费|費用|费用|安裝費|安装费|總額|总额|合計|合计|合共|小計|小计|套餐|套裝|套装|折後|折后|折扣|報價|报价|供款|分期|租金|按月|按年|每月|每年|每日|[二兩两三四五六七八九十百幾几數数多]\s*(?:部|台|件|個|个)|shipping|delivery|installation|\bfees?\b|\bcharges?\b|\btotals?\b|\bquotes?\b|quotation|package|bundle|discount|instal+ments?|monthly|annually|daily|rental|per\s+(?:month|year|day|week)|\b(?:two|three|four|five|six|seven|eight|nine|ten|several|multiple|pair|double)\b)/i.test(clause));
}

function validateKbSellingPriceResponse(proof: B2KbPriceProof, draft: string): B2Decision | null {
  const money = extractMoneyMentions(draft);
  const exactPrice = `HK$${proof.value.toLocaleString("en-US")}`;
  const amountClauses = quoteClauseParts(draft).filter(clause => extractMoneyMentions(clause).length > 0);
  const amountClause = amountClauses.length === 1 ? amountClauses[0] : "";
  const amountModels = exactKbModelIds(amountClause);
  // The canonical record renderer names its one product in the introduction,
  // followed by a standalone listed-price sentence.
  const draftModels = exactKbModelIds(draft);
  const recordPrice = amountModels.length === 0 && draftModels.length === 1 &&
    draftModels[0] === proof.model && draft.indexOf(proof.model) < draft.indexOf(amountClause) &&
    [`產品資料售價為 ${exactPrice}`, `产品资料售价为 ${exactPrice}`,
      `The listed selling price is ${exactPrice}`].includes(amountClause);
  if (!amountClause || !isKbSellingPriceFieldClause(amountClause) ||
    (!recordPrice && (amountModels.length !== 1 || amountModels[0] !== proof.model)) ||
    money.length !== 1 || money[0].currency !== "HKD" ||
    money[0].amount !== proof.value || !draft.includes(exactPrice) ||
    /(?:成本|特價|特价|cost|special\s*price|有現貨|有现货|in stock)/i.test(draft)) {
    return {decision:"block",code:"CURRENT_KB_PRICE_RESPONSE_MISMATCH"};
  }
  return null;
}

function evaluateCurrentKbSellingPrice(input: B2EvaluationInput, draft: string): B2Decision {
  const proof = input.trusted_kb_price_proof, metadata = input.metadata;
  if (input.persistence_kind !== "ai_reply" || !proof || !isRecord(metadata) ||
    metadata.response_route !== "canonical_kb_direct_answer" || metadata.answer_kind !== "price") {
    return {decision:"block",code:"CURRENT_KB_PRICE_PROOF_MISSING"};
  }
  const {full_content: _content, request: _request, company_id: _company, ...publicFields} = proof;
  const lineage = metadata.citation_lineage, citations = metadata.citations;
  // Preserve the original direct-answer contract and error ordering exactly.
  if (!isRecord(metadata.kb_fact_proof) || JSON.stringify(metadata.kb_fact_proof) !== JSON.stringify(publicFields) ||
      !isRecord(lineage) || lineage.evidence_count !== 1 || !Array.isArray(lineage.evidence_chunk_ids) ||
      lineage.evidence_chunk_ids.length !== 1 || !Array.isArray(citations) || citations.length !== 1) {
    return {decision:"block",code:"CURRENT_KB_PRICE_LINEAGE_INVALID"};
  }
  const invalid = validateKbSellingPriceSource(proof,input.snapshot.company_id,metadata.reference_authority,lineage,citations[0]) ??
    validateKbSellingPriceResponse(proof,draft);
  if (invalid) return invalid;
  return { decision: "allow", code: "B2_ALLOW_CURRENT_KB_SELLING_PRICE" };
}

function hasVerifiedKbSellingPriceClause(input: B2EvaluationInput, clause: string): boolean {
  const claims = input.trusted_kb_price_claims, metadata = input.metadata;
  if (input.persistence_kind !== "ai_reply" || !claims?.length || claims.length > 15 || !isRecord(metadata)) return false;
  const receipt = metadata.grounding_verification, lineage = metadata.citation_lineage;
  if (!isRecord(receipt) || !Array.isArray(receipt.used_evidence_ids) || !Array.isArray(receipt.demand_resolutions) ||
      !isRecord(lineage) || !Array.isArray(lineage.source_bindings) || !Array.isArray(metadata.citations)) return false;
  const usedIds = receipt.used_evidence_ids, resolutions = receipt.demand_resolutions,
    bindings = lineage.source_bindings, citations = metadata.citations;
  const models = exactKbModelIds(clause);
  if (models.length !== 1) return false;
  // Equal amounts do not make a fee, discount, total or formal quote the
  // product's selling-price field. This narrow allowance is field-specific.
  if (!isKbSellingPriceFieldClause(clause)) return false;
  return claims.some(claim => {
    if (claim.contract !== "bound-kb-selling-price-v1" || claim.source_message_id !== input.snapshot.source_message_id ||
        claim.proof.model !== models[0] || !usedIds.includes(claim.evidence_id) ||
        !resolutions.some(resolution => isRecord(resolution) && resolution.demand_id === claim.demand_id &&
          ["supported","partial"].includes(String(resolution.status)) && Array.isArray(resolution.evidence_ids) && resolution.evidence_ids.includes(claim.evidence_id))) return false;
    const citation = citations.find(item => isRecord(item) && item.document_id === claim.proof.document_id && item.chunk_id === claim.proof.chunk_id);
    return bindings.some(binding => isRecord(binding) && Array.isArray(binding.demand_ids) && binding.demand_ids.includes(claim.demand_id) &&
      !validateKbSellingPriceSource(claim.proof,input.snapshot.company_id,binding.reference_authority,binding,citation)) &&
      !validateKbSellingPriceResponse(claim.proof,clause);
  });
}

// Task1 B2: only affirmative *current* quote clauses require quote authority.
// Refusals, unknown prices and no-price advice must not be mistaken for quotes.
const STATED_CURRENT_PRICE = /(?:現時售價|现时售价|現行售價|现行售价|現價|现价|即時售價|即时售价|(?:current|latest|today(?:'s)?|now)\s+(?:selling\s+)?(?:price|quote|quotation)|(?:selling\s+)?price\s*(?:is|=|:)\s*(?:(?:HKD|USD|TWD|NTD|HK\$|US\$|NT\$|\$)\s*)?\d|(?:售價|售价|價格|价格)\s*(?:是|為|为|:|：)\s*(?:(?:HKD|USD|TWD|NTD|HK\$|US\$|NT\$|\$)\s*)?\d)/i;
function quoteClauseParts(text: string): string[] {
  return text.split(/(?:[。！？!?；;\n]|，|(?<!\d),(?!\d)|\.(?!\d))/u)
    .map((part) => part.trim()).filter(Boolean);
}
// A negated price-validity explanation may span language-specific commas.
// Do not turn an explicitly confirmed present-day quote into an unverified one.
const AFFIRMATIVE_CONFIRMED_CURRENT_PRICE = /(?:現時|现时|現行|现行|目前|最新|現在|现在|而家).{0,12}(?:售價|售价|價格|价格|現價|现价|報價|报价).{0,22}(?:已確認|已确认|已核實|已核实|已確定|已确定)|(?:current|latest|today(?:'s)?).{0,12}(?:price|quote|quotation)\s+(?:is|has\s+been)\s+(?:already\s+)?(?:confirmed|verified|final|valid)/i;
const HISTORICAL_QUOTE_NOT_CURRENT = /(?:唔|不|並不|并不).{0,12}(?:代表|等於|等于).{0,36}(?:而家|目前|現在|现在|當前|当前|current|latest).{0,24}(?:價|价|price)|(?:does|do)\s+not\s+(?:guarantee|establish|confirm).{0,48}(?:current|latest).{0,12}price/i;
const CURRENT_PRICE_AWAITING_VERIFICATION = /(?:現時|现时|現行|现行|目前|最新|現在|现在|今日|今天).{0,12}(?:售價|售价|價格|价格|現價|现价|報價|报价).{0,88}(?:需要|仍需|仍須|仍须|還需|还需|尚待|待|須要|需要先|必須|必须).{0,8}(?:重新|再次|再)?(?:確認|确认|核實|核实|查證|查证|驗證|验证)|(?:current|latest|today(?:'s)?).{0,12}(?:price|quote|quotation).{0,120}(?:need(?:s)?|have)\s+to\s+be\s+(?:re-?)?(?:confirmed|verified|checked)(?:\s+again)?/i;
// Do not excuse an affirmative current-price statement because another fee needs checking.
const ASSERTED_UNVERIFIED_CURRENT_PRICE = /(?:現時|现时|現行|现行|目前|最新|現在|现在|而家).{0,12}(?:售價|售价|價格|价格|現價|现价|報價|报价).{0,3}(?:很|非常|相當|相当|比較|比较|比|係|是|為|为|已|合理|優惠|优惠|便宜|固定|確定|确定)|(?:current|latest|today(?:'s)?).{0,12}(?:price|quote|quotation)\s+(?:is|are|remains|has\s+been|will\s+be)\s+(?!(?:not|yet|unknown|unavailable|unverified|subject|to\s+be|being|still\s+being)\b)/i;
// English negated currentness must have the same polarity as Chinese.
// "not a verified current price" is NOT an affirmative merchant quotation.
// An independent affirmative "the current price is..." remains B2-protected.
const NEGATED_ENGLISH_CURRENT_PRICE = /(?:\b(?:not|never|isn't|is\s+not|cannot|can't|unverified|unconfirmed|unknown)\b.{0,28}(?:a\s+)?(?:verified\s+|confirmed\s+)?(?:current|latest)\s+(?:price|quote|quotation)\b|\b(?:current|latest)\s+(?:price|quote|quotation)\b.{0,24}(?:is\s+not|not\s+(?:been\s+)?verified|unverified|not\s+confirmed|unknown))/iu;
function isExplicitNoCurrentQuote(clause: string): boolean {
  if (AFFIRMATIVE_CONFIRMED_CURRENT_PRICE.test(clause) || ASSERTED_UNVERIFIED_CURRENT_PRICE.test(clause)) return false;
  if (NEGATED_ENGLISH_CURRENT_PRICE.test(clause)) return true;
  if (extractMoneyMentions(clause).length) return false;
  if (HISTORICAL_QUOTE_NOT_CURRENT.test(clause) || CURRENT_PRICE_AWAITING_VERIFICATION.test(clause)) return true;
  return /(?:不|唔|未|冇|無|无|沒有|没有|毋須|不用|不需|唔使|唔想|不想|不會|不会|不能|無法|无法|暫時未|暂时未|尚未|拒絕|拒绝).{0,26}(?:查|報|报|估|提供|確認|确认|核實|核实|售價|售价|現價|现价|價格|价格|報價|报价|price|quote|quotation)|(?:售價|售价|現價|现价|價格|价格|報價|报价|current\s+price|latest\s+price|current\s+quote).{0,28}(?:未知|不詳|不详|未查|未核實|未核实|未確認|未确认|不確定|不确定|無法|无法|唔知|需要核實|需要核实|待查|待確認|待确认|unknown|unavailable|unverified|not\s+verified|not\s+confirmed|cannot\s+confirm)|(?:do\s+not|don't|won't|cannot|can't|not\s+able\s+to|not\s+checking|not\s+quoting|without|refuse|decline).{0,36}(?:check|verify|confirm|provide|give|quote|price|pricing)|(?:price|quote|quotation).{0,30}(?:unknown|unavailable|not\s+verified|not\s+confirmed|requires?\s+verification|need(?:s)?\s+verification|cannot\s+confirm|can't\s+confirm)/i.test(clause);
}
function affirmativeCurrentQuoteClauses(text: string): string[] {
  // Classify a whole sentence before optional comma-level salvage. The
  // verification caveat may follow a comma: "latest price, fees ... need
  // to be confirmed". Semicolons and full stops remain hard boundaries.
  const sentences = text.split(/(?:[。！？!?；;\n]|\.(?!\d))/u)
    .map((part) => part.trim()).filter(Boolean);
  return sentences.flatMap((sentence) => isExplicitNoCurrentQuote(sentence)
    ? []
    : quoteClauseParts(sentence).filter((part) =>
      (CURRENT_PRICE_CLAIM.test(part) || STATED_CURRENT_PRICE.test(part)) &&
      !isExplicitNoCurrentQuote(part)));
}
export function stripUnverifiedCurrentQuoteClauses(draft: string): string | null {
  const clauses = quoteClauseParts(draft);
  if (!affirmativeCurrentQuoteClauses(draft).length) return null;
  const retained = clauses.filter((part) => !affirmativeCurrentQuoteClauses(part).length).join("。").trim();
  if (retained.length < 24 || /^(?:抱歉|對不起|对不起|不好意思|sorry|apologies|暫時|暂时|我(?:暫時|暂时)?(?:未能|不能|無法|无法)).{0,60}$/i.test(retained)) return null;
  return affirmativeCurrentQuoteClauses(retained).length ? null : retained;
}
function evaluateQuoteReality(text: string, state: ConversationCommerceState, input: B2EvaluationInput): B2Decision | null {
  if ((input.metadata?.response_route === "canonical_kb_direct_answer" &&
    input.metadata.answer_kind === "price") || input.trusted_kb_price_proof) {
    const result = evaluateCurrentKbSellingPrice(input, text);
    return result.decision === "allow" ? null : result;
  }
  for (const clause of affirmativeCurrentQuoteClauses(text)) {
    // Only this exact selling-price clause is exempt from a Commerce quote.
    // Other prices/fees and all transaction checks still run on the full reply.
    if (hasVerifiedKbSellingPriceClause(input,clause)) continue;
    const money = extractMoneyMentions(clause);
    if (!money.length) return {decision:"block",code:"CURRENT_QUOTE_WITHOUT_VERIFIED_AMOUNT"};
    const mentioned = mentionedEntityIds(clause,state);
    for (const item of money)
      if (!state.quotes.some((quote) => quoteMatchesClaim(quote,item,mentioned)))
        return {decision:"block",code:"CURRENT_QUOTE_NOT_PROVEN",detail:String(item.currency ?? "currency_unknown")+":"+String(item.amount)};
  }
  return null;
}

function evaluateTransactionReality(
  text: string,
  kind: B2PersistenceKind,
  state: ConversationCommerceState,
): B2Decision | null {
  if (DELIVERY_COMPLETED.test(text)) {
    return {
      decision: "block",
      code: "DELIVERY_COMPLETION_NOT_CANONICALLY_PROVABLE",
    };
  }
  if (INSTALLATION_COMPLETED.test(text)) {
    return {
      decision: "block",
      code: "INSTALLATION_COMPLETION_NOT_CANONICALLY_PROVABLE",
    };
  }
  if (DELIVERY_CONFIRMED.test(text) && state.delivery.confirmed !== true) {
    return { decision: "block", code: "DELIVERY_CONFIRMATION_NOT_PROVEN" };
  }
  if (INSTALLATION_CONFIRMED.test(text)) {
    const confirmed = state.installation.items.filter(item => item.status === "confirmed");
    const active = state.entities.filter(entity =>
      !["cancelled", "deferred", "superseded"].includes(entity.status));
    const clauses = quoteClauseParts(text).filter(clause => INSTALLATION_CONFIRMED.test(clause));
    const isConfirmedEntity = (id: string) => confirmed.some(item => item.entity_id === id);
    const isBound = (clause: string): boolean => {
      const models = exactKbModelIds(clause);
      if (models.length) {
        // A confirmed installation for another entity is never evidence for
        // an explicitly named model. Every explicit model must bind uniquely.
        return models.every(model => {
          const matches = active.filter(entity =>
            exactKbModelIds(String(entity.model ?? "")).includes(model));
          return matches.length === 1 && isConfirmedEntity(matches[0].entity_id);
        });
      }
      const mentioned = mentionedEntityIds(clause, state);
      if (mentioned.length) return mentioned.every(id =>
        active.some(entity => entity.entity_id === id) && isConfirmedEntity(id));
      // An unqualified statement is only compatible with the original
      // unqualified confirmation contract, not an unresolved named subject.
      return /^(?:(?:the\s+)?installation(?:\s+arrangement)?\s+(?:(?:is|has been)\s+)?(?:confirmed|arranged|scheduled)|(?:安裝|安装)已(?:確認|确认)|已安排(?:安裝|安装)|(?:安裝|安装)安排已(?:確認|确认))$/iu.test(clause.trim()) &&
        confirmed.length > 0;
    };
    if (!confirmed.length || !clauses.length || !clauses.every(isBound)) {
      return { decision: "block", code: "INSTALLATION_CONFIRMATION_NOT_PROVEN" };
    }
  }
  const orderConfirmationNegated = /(?:未有|沒有|没有|冇|尚未|還未|还未|唔係|不是|not|no).{0,24}(?:已確認|已确认|confirmed)?\s*(?:訂單|订单|order)/i.test(text);
  if (
    ORDER_CONFIRMED.test(text) && !orderConfirmationNegated &&
    state.conversion.order_status !== "confirmed" &&
    state.conversion.order_status !== "completed"
  ) {
    return { decision: "block", code: "ORDER_CONFIRMATION_NOT_PROVEN" };
  }
  const paymentCompletionNegated = /(?:未有|沒有|没有|冇|尚未|還未|还未|not|no).{0,24}(?:已付款|付款完成|payment.{0,8}(?:paid|received|completed)|paid)/i.test(text);
  if (PAYMENT_COMPLETED.test(text) && !paymentCompletionNegated && state.conversion.payment_status !== "paid") {
    return { decision: "block", code: "PAYMENT_COMPLETION_NOT_PROVEN" };
  }
  if (GENERIC_COMPLETION.test(text)) {
    const atomicHandoff =
      kind === "required_escalation_handoff" ||
      kind === "explicit_handoff" ||
      kind === "kb_fallback_handoff" ||
      kind === "system_failure_handoff";
    if (!atomicHandoff) {
      return { decision: "block", code: "ACTION_COMPLETION_NOT_PROVEN" };
    }
  }
  return null;
}

/** Resolve the speech act before matching any fact. A subordinate uncertainty
 * clause does not ask the customer anything. Imperatives/questions are parsed
 * independently of route; an elliptical repeat inherits only the same sentence's
 * object. Literal enum values are never expanded into field names. */
interface CustomerInformationRequest {
  text: string;
  object_binding: "EXPLICIT" | "INHERITED" | "UNRESOLVED" | "NOMINAL";
  object_text: string;
}
function customerInformationRequests(text: string): CustomerInformationRequest[] {
  const requests: CustomerInformationRequest[] = [];
  const command = /(?:請|请|麻煩|麻烦|please|(?:can|could|would|will) you|你(?:可否|可以|能否|不能|能|再|重|講|讲|說|说)|您)/iu;
  const informationVerb = /(?:提供|確認|确认|告訴|告诉|重講|重讲|再講|再讲|講多|讲多|再說|再说|重說|重说|再問|再问|\b(?:tell|provide|confirm|repeat|specify|share)\b)/iu;
  const directQuestion = /(?:[?？]|^(?:what|which|when|where|who|how)\b|請問|请问|邊個|边个|邊度|边度|幾多|几多|多少|係咪|是不是)/iu;
  const epistemic = /(?:未能|無法|无法|不能|尚未能|未能夠|未能够|\b(?:cannot|can't|unable to)\b).{0,12}(?:確認|确认|判斷|判断|確定|确定|confirm|determine|guarantee)/iu;
  for (const sentence of text.split(/(?<=[?？.!！。])|\n+/u)) {
    let previous = "";
    for (const raw of sentence.split(/[，,；;]/u)) {
      const clause = lower(raw);
      if (!clause) continue;
      const imperative = command.exec(clause);
      const verb=informationVerb.exec(clause);
      const bareDirective=verb?.index===0;
      const instruction = imperative ? clause.slice(imperative.index) : bareDirective ? clause : "";
      const prohibited = /(?:不要|不用|無需|无需|不必|毋須|毋须|唔使|do not|don.t|no need to)\s*(?:再|重|again)?\s*(?:提供|確認|确认|告訴|告诉|重講|重讲|講|讲|說|说|tell|provide|confirm|repeat|share)/iu.test(clause);
      const asks = !prohibited && (!!instruction && informationVerb.test(instruction) ||
        directQuestion.test(clause) && !(epistemic.test(clause) && !/[?？]/u.test(clause)));
      // Negative knowledge alone (including embedded whether) is not a request.
      // An embedded explicit directive remains a directive (e.g. R2).
      if (asks) {
        const object = instruction || clause;
        const repeat = /(?:重|再|多次|again|repeat)/iu.test(object);
        const action = informationVerb.exec(object);
        const complement = action ? object.slice(action.index + action[0].length) : object;
        // Inherit an antecedent only for a syntactically empty/pronominal
        // complement. A newly named missing field must never inherit an earlier
        // known address/preference just because the directive contains "again".
        const elliptical = !complement.replace(/\b(?:it|that|this|again|once|more|please)\b|(?:一次|一遍|多次|次|佢|它|這個|这个)|[\s.。!?！？]/giu, "");
        const inherited = repeat && elliptical && !!previous;
        // A bare nominal echo (e.g. a model plus "price?") has no reliable
        // customer-information predicate. It cannot select a known model as
        // its field or silently authorize an unexplained follow-up.
        const nominalQuestion = !action && /[?？]/u.test(object) &&
          !/^(?:what|which|when|where|who|how|is|are|was|were|do|does|did|can|could|would|will|you|we|i|they)\b|^(?:你|您|我|我們|我们|佢|他|她)|請問|请问|邊|边|幾|几|多少|係咪|是不是/iu.test(object);
        requests.push({text:inherited ? `${previous} ${object}` : object,object_text:complement.replace(/[.。!?！？]+$/u, "").trim(),
          object_binding:inherited ? "INHERITED" : elliptical ? "UNRESOLVED" : nominalQuestion ? "NOMINAL" : "EXPLICIT"});
      }
      previous = clause;
    }
  }
  return requests;
}

function fieldMention(text: string, alias: string): boolean {
  if (alias.length < 2) return false;
  const at = text.indexOf(alias);
  if (at < 0) return false;
  // Do not interpret a Latin field inside another word (e.g. update/date).
  return !/^[a-z0-9 ]+$/i.test(alias) ||
    !/[a-z0-9]/i.test(text[at - 1] ?? "") && !/[a-z0-9]/i.test(text[at + alias.length] ?? "");
}

function knownContextFacts(snapshot: B2CanonicalSnapshot): KnownFact[] {
  const facts = collectKnownCommerceFacts(snapshot.state);
  if (snapshot.commerce_state_source_message_id !== snapshot.source_message_id) return facts;
  const area = readScopedAreaReceipt(snapshot.state, {
    company_id: snapshot.company_id, conversation_id: snapshot.conversation_id,
    source_message_id: snapshot.source_message_id, state_revision: snapshot.commerce_state_revision,
  });
  if (!area || area.owner_kind !== "persistent_state" ||
      (area.source_message_id === snapshot.source_message_id &&
        (typeof snapshot.source_message_content !== "string" ||
          !pairedSiteSourceMatches(snapshot.source_message_content, area.source_text)))) return facts;
  const labels = aliasesForKey("room_sizes", SCOPED_AREA_PATH);
  const value = scopedAreaReply(area, "en");
  facts.push({path: SCOPED_AREA_PATH, value, field_aliases: labels,
    aliases: [...labels, lower(value)], authority: "CUSTOMER", current: true,
    entity_id: area.subject_ref,
    provenance: {source_type: "customer", source_message_id: area.source_message_id}});
  return facts;
}

function evaluateKnownContext(text: string, input: B2EvaluationInput): B2Decision | null {
  const snapshot = input.snapshot;
  const state = snapshot.state;
  const facts = knownContextFacts(snapshot).filter(f => f.current && f.authority!=="DEFAULT" && !f.path.split(".").includes("provenance") &&
    !isRecallOnlyCountFactPath(state,f.path));
  for (const parsedRequest of customerInformationRequests(text)) {
    const request=parsedRequest.text;
    // Merchant price-currentness advice is not a request for the visitor to
    // restate a known address/model. Never waive a real known-context re-ask.
    if (/(?:\beffective\s+date\b|\b(?:price|pricing|quote|quotation)\b|(?:USD|HKD|TWD|NTD|NT\$|HK\$|US\$)\s*\d)/iu.test(text) &&
        /\b(?:please\s+)?(?:confirm|check|verify)\s+(?:whether\s+|if\s+)?(?:it|the\s+(?:price|quote|quotation))\s+(?:is\s+)?(?:still\s+)?(?:valid|current|applicable)\b/iu.test(request)) continue;
    // Resolve requested fields independently of values. Generic status/confirmed
    // cannot win over a specific address, and changing collection order is inert.
    const mentions = facts.map(fact => ({fact, labels:fact.field_aliases.filter(alias => fieldMention(request,alias))}));
    const matched = mentions.filter(m=>m.labels.length);
    // Discard only a label nested inside a more specific matched label, never
    // discard a second independently requested field merely because it is short.
    const labels=matched.flatMap(m=>m.labels);
    let candidates=matched.filter(m=>m.labels.some(a=>!labels.some(b=>b!==a && b.includes(a)))).map(m=>m.fact);
    // A literal model/name scopes an entity; it is not a status/field alias.
    const named = state.entities.filter(entity => [entity.entity_id,entity.model,entity.attributes.product_name]
      .some(value=>typeof value === "string" && value.length>=2 && fieldMention(request,lower(value)))).map(e=>e.entity_id);
    if (named.length) candidates = candidates.filter(f=>!f.entity_id || named.includes(f.entity_id));
    // A literal non-enum reference can identify a known preference even when its
    // field is paraphrased. Boolean/numeric/status values cannot identify fields.
    const fieldBound = candidates.length > 0;
    if (!candidates.length && /(?:\bconfirm\b|確認|确认)/iu.test(request)) candidates = facts.filter(f=>
      !/(?:^|\.)(?:status|confirmed|quantity|funnel_stage|order_status|payment_status|quotation_status)$/.test(f.path) &&
      f.value.length>=2 && !/^(?:true|false|\d+(?:\.\d+)?)$/i.test(f.value) && fieldMention(request,lower(f.value)));
    if (!candidates.length && parsedRequest.object_binding!=="UNRESOLVED" && !(parsedRequest.object_binding==="NOMINAL" && named.length) && !/(?:這款|这款|該項|该项|嗰個|果個|\b(?:confirm|repeat)\b.{0,24}\b(?:it|that|this)\b|\b(?:is|was) (?:it|that|this)\b|請確認是否|请确认是否)/iu.test(request)) continue;
    // An actual request with only an unresolved referent has no trustworthy
    // repair target. Missing named details can still be requested normally.
    const qualified = candidates.filter(f=>["CUSTOMER","BACKEND","STAFF"].includes(f.authority));
    const fresh = snapshot.commerce_state_source_message_id === snapshot.source_message_id;
    const target = candidates.length === 1 && qualified.length === 1 && fresh &&
      (fieldBound || parsedRequest.object_text === lower(qualified[0].value)) ? qualified[0] : null;
    const receipt: B2ContextRequestReceipt = {
      contract:"b2-context-request-v1",binding:target ? "QUALIFIED" : candidates.length>1 ? "AMBIGUOUS" : "UNVERIFIED",
      request_text:request,company_id:snapshot.company_id,conversation_id:snapshot.conversation_id,
      source_message_id:snapshot.source_message_id,state_source_message_id:snapshot.commerce_state_source_message_id,
      revision:snapshot.commerce_state_revision,
      ...(target ? {target:{field:target.path,entity_id:target.entity_id,value:target.value,
        authority:target.authority,provenance:target.provenance}} : {}),
    };
    // A real request with unverified attribution remains fail-closed, but cannot
    // emit a field/value to the bounded repair prompt. Known value != permission.
    return {decision:"block",code:"KNOWN_CONTEXT_RECONFIRMATION",
      ...(target ? {detail:target.path} : {}),context_request:receipt};
  }
  return null;
}

/** The caller consumes an evaluator-owned, exact-snapshot receipt, not `detail`
 * or a model-emitted route. No unverified field/value can enter regeneration. */
export function b2KnownContextRepair(decision: B2Decision, snapshot: B2CanonicalSnapshot) {
  const r=decision.context_request;
  if (decision.decision!=="block" || decision.code!=="KNOWN_CONTEXT_RECONFIRMATION" ||
      !r || r.binding!=="QUALIFIED" || !r.target || r.target.field!==decision.detail ||
      r.company_id!==snapshot.company_id || r.conversation_id!==snapshot.conversation_id ||
      r.source_message_id!==snapshot.source_message_id || r.state_source_message_id!==snapshot.source_message_id || r.state_source_message_id!==snapshot.commerce_state_source_message_id ||
      r.revision!==snapshot.commerce_state_revision) return null;
  const fact=knownContextFacts(snapshot).find(f=>f.path===r.target!.field);
  if (!fact || !fact.current || fact.value!==r.target.value || fact.authority!==r.target.authority ||
      !sameCanonicalJson(fact.provenance,r.target.provenance)) return null;
  return {company_id:snapshot.company_id,revision:snapshot.commerce_state_revision,
    field:fact.path,value:fact.value};
}

function isTrustedTargetedReadOnlyClarification(input: B2EvaluationInput, draft: string): boolean {
  const proof = input.trusted_targeted_clarification;
  const metadata = input.metadata;
  if (!proof || !isRecord(metadata) || input.persistence_kind !== "ai_reply") return false;
  const decision = proof.contextual_decision;
  return metadata.response_route === "commerce_state_answer" &&
    metadata.commerce_reason === "contextual_targeted_clarification" &&
    metadata.commerce_state_persist_result === "read_only" &&
    metadata.commerce_state_persistence_classification === "NO_SEMANTIC_CHANGE" &&
    metadata.commerce_state_revision === input.snapshot.commerce_state_revision &&
    proof.revision === input.snapshot.commerce_state_revision &&
    decision.route === "targeted_clarification" && decision.updates.length === 0 &&
    JSON.stringify(metadata.contextual_decision) === JSON.stringify(decision) &&
    clean(proof.reply) === draft && clean(decision.reply) === draft &&
    !metadata.commerce_state_path && !metadata.commerce_state_readback_proof &&
    !metadata.commerce_calculation && !metadata.correction_resolution &&
    !metadata.correction_operation && !metadata.correction_source_message_id &&
    !ORDER_CONFIRMED.test(draft) && !PAYMENT_COMPLETED.test(draft) &&
    !DELIVERY_CONFIRMED.test(draft) && !DELIVERY_COMPLETED.test(draft) &&
    !INSTALLATION_CONFIRMED.test(draft) && !INSTALLATION_COMPLETED.test(draft) &&
    !GENERIC_COMPLETION.test(draft) && !CURRENT_PRICE_CLAIM.test(draft) &&
    extractMoneyMentions(draft).length === 0;
}

function equalJson(left: unknown, right: unknown): boolean {
  return sameCanonicalJson(left, right);
}

function isTrustedLifecycleCommit(input: B2EvaluationInput, draft: string): boolean {
  const proof = input.trusted_lifecycle_commit;
  const metadata = input.metadata;
  if (!proof || !isRecord(metadata) || input.persistence_kind !== "ai_reply" ||
    proof.contract !== "entity-lifecycle-commit-v1" ||
    proof.company_id !== input.snapshot.company_id ||
    proof.source_message_id !== input.snapshot.source_message_id ||
    clean(proof.source_text) !== clean(input.snapshot.source_message_content) ||
    proof.previous_revision + 1 !== proof.committed_revision ||
    proof.committed_revision !== input.snapshot.commerce_state_revision ||
    input.snapshot.commerce_state_source_message_id !== proof.source_message_id ||
    !equalJson(proof.committed_state, input.snapshot.state) ||
    !equalJson(proof.transaction_before, b2JourneyTransactionBoundary(proof.previous_state)) ||
    !equalJson(proof.transaction_after, b2JourneyTransactionBoundary(input.snapshot.state)) ||
    !equalJson(proof.transaction_before, proof.transaction_after) ||
    clean(proof.reply) !== draft ||
    metadata.response_route !== "commerce_state_answer" ||
    metadata.commerce_reason !== "authoritative_scoped_lifecycle_applied" ||
    metadata.commerce_authority !== "CONVERSATION_STATE" ||
    metadata.commerce_state_persist_result !== "success" ||
    metadata.commerce_state_persistence_classification !== "COMMITTED" ||
    Number(metadata.commerce_state_revision) !== proof.committed_revision ||
    ORDER_CONFIRMED.test(draft) || PAYMENT_COMPLETED.test(draft) ||
    DELIVERY_CONFIRMED.test(draft) || DELIVERY_COMPLETED.test(draft) ||
    INSTALLATION_CONFIRMED.test(draft) || INSTALLATION_COMPLETED.test(draft) ||
    extractMoneyMentions(draft).length > 0) return false;
  const transition = verifyLifecycleReceiptTransition(proof, { company_id: input.snapshot.company_id,
    conversation_id: input.snapshot.conversation_id, source_message_id: input.snapshot.source_message_id });
  return transition.valid && equalJson(transition.plans, proof.plans) &&
    equalJson(transition.targetIds, proof.target_entity_ids);
}

/** A current committed correction cannot lose its private proof by dropping
 * metadata. Older ledgers remain history and do not capture unrelated turns. */
function hasCurrentScopedQuantityCorrection(snapshot: B2CanonicalSnapshot): boolean {
  const currentSnapshot = snapshot.commerce_state_source_message_id === snapshot.source_message_id;
  const source = clean(snapshot.source_message_content);
  const marker = scopedQuantityCorrectionSourceMarker(source);
  const currentCorrection = currentSnapshot && source.length > 0 &&
    snapshot.state.latest_corrections.some(correction => scopedQuantityCorrectionSourceMarker(correction) === marker);
  return snapshot.state.entities.some(entity => {
    const currentEntity = currentSnapshot && entity.provenance.source_message_id === snapshot.source_message_id;
    const updates = entity.attributes.scoped_customer_updates;
    // Independent canonical correction text and current quantity-row sources
    // keep the proof mandatory even if the ledger or all its markers vanish.
    if (currentCorrection && currentEntity && Array.isArray(updates) && updates.some(update =>
      isRecord(update) && update.attribute === "quantity" && update.source_message_id === snapshot.source_message_id)) return true;
    if (!Object.hasOwn(entity.attributes, "scoped_quantity_correction")) return false;
    const ledger = entity.attributes.scoped_quantity_correction;
    if (isRecord(ledger) && ledger.source_message_id === snapshot.source_message_id) return true;
    return currentEntity && (!isRecord(ledger) || ledger.committed_revision === snapshot.commerce_state_revision ||
      typeof ledger.source_text === "string" && typeof snapshot.source_message_content === "string" &&
      clean(ledger.source_text).length > 0 && clean(ledger.source_text) === clean(snapshot.source_message_content));
  });
}

function isTrustedJourneyProgressAfterAcceptedUpdate(
  input: B2EvaluationInput,
  draft: string,
): boolean {
  const proof = input.trusted_journey_progress;
  const metadata = input.metadata;
  if (!proof || !isRecord(metadata) || input.persistence_kind !== "ai_reply") return false;
  const scopedCorrection = proof.update_kind === "contextual_scoped_update" && proof.scoped_correction
    ? readVerifiedScopedQuantityCorrection({ state: input.snapshot.state,
      company_id: input.snapshot.company_id, conversation_id: input.snapshot.conversation_id,
      source_message_id: input.snapshot.source_message_id,
      source_text: input.snapshot.source_message_content ?? "", revision: input.snapshot.commerce_state_revision })
    : null;
  const verifiedScopedCorrection = Boolean(scopedCorrection && proof.update_kind === "contextual_scoped_update" &&
    equalJson(scopedCorrection, proof.scoped_correction));
  const committed = metadata.commerce_state_persist_result === "success" &&
    metadata.commerce_state_persistence_classification === "COMMITTED";
  // Only an exact current-source correction ledger can recover a response
  // after the original mutation committed. Other journey proofs remain bound
  // to their existing success/COMMITTED contract.
  const replayedCorrection = verifiedScopedCorrection &&
    ["no_semantic_change", "source_message_already_applied"].includes(String(metadata.commerce_state_persist_result)) &&
    metadata.commerce_state_persistence_classification === "NO_SEMANTIC_CHANGE";
  if (
    proof.contract !== "journey-progress-after-accepted-update-v1" ||
    proof.company_id !== input.snapshot.company_id ||
    proof.source_message_id !== input.snapshot.source_message_id ||
    clean(proof.source_text) !== clean(input.snapshot.source_message_content) ||
    proof.committed_revision !== input.snapshot.commerce_state_revision ||
    proof.previous_revision + 1 !== proof.committed_revision ||
    input.snapshot.commerce_state_source_message_id !== proof.source_message_id ||
    clean(proof.reply) !== draft ||
    metadata.response_route !== proof.response_route ||
    metadata.commerce_reason !== proof.response_reason ||
    metadata.commerce_authority !== "CONVERSATION_STATE" ||
    (!committed && !replayedCorrection) ||
    Number(metadata.commerce_state_revision) !== proof.committed_revision ||
    !equalJson(proof.transaction_before, proof.transaction_after) ||
    !equalJson(
      proof.transaction_after,
      b2JourneyTransactionBoundary(input.snapshot.state),
    )
  ) return false;

  const entity = input.snapshot.state.entities.find((candidate) =>
    candidate.entity_id === proof.entity_id && candidate.category === proof.category
  );
  if (!entity || entity.status === "cancelled" || entity.status === "deferred") return false;

  if (proof.update_kind === "customer_goal") {
    const active = activeCustomerGoal(input.snapshot.state, proof.category);
    if (!active || active.entity_id !== proof.entity_id) return false;
    const goal = active.goal;
    const acceptedSlots = proof.committed_collected.filter((slot) =>
      !proof.previous_collected.includes(slot)
    );
    if (
      goal.source_message_id !== proof.source_message_id ||
      goal.category !== proof.category ||
      goal.journey_stage !== proof.journey_stage ||
      goal.response_intent !== proof.response_decision ||
      (goal.missing[0] ?? null) !== proof.next_missing_slot ||
      !equalJson(goal.collected, proof.committed_collected) ||
      !equalJson(goal.missing, proof.committed_missing) ||
      !equalJson(acceptedSlots, proof.accepted_slots) ||
      (!proof.accepted_slots.length && !proof.accepted_corrections.length) ||
      !proof.response_reason.startsWith("CUSTOMER_JOURNEY_") ||
      metadata.contextual_decision !== null
    ) return false;
    for (const correction of proof.accepted_corrections) {
      if (!input.snapshot.state.latest_corrections.includes(correction)) return false;
    }
    return true;
  }

  const contextualMetadata = isRecord(metadata.contextual_decision)
    ? metadata.contextual_decision
    : null;
  if (
    proof.response_route !== "contextual_scoped_update" ||
    proof.response_decision !== "confirm_controlled_update" ||
    proof.response_reason !== "UNIQUE_COMPATIBLE_CONTEXT" ||
    !proof.accepted_updates.length ||
    !contextualMetadata ||
    contextualMetadata.route !== proof.response_route ||
    contextualMetadata.reason !== proof.response_reason ||
    contextualMetadata.reply !== proof.reply ||
    contextualMetadata.topic !== proof.category ||
    contextualMetadata.entity_id !== proof.entity_id ||
    !equalJson(contextualMetadata.updates, proof.accepted_updates) ||
    contextualMetadata.aggregate_quantity !== proof.aggregate_quantity
  ) return false;
  if (proof.scoped_correction || contextualMetadata.scoped_correction || hasCurrentScopedQuantityCorrection(input.snapshot)) {
    if (!verifiedScopedCorrection || !scopedCorrection ||
      !equalJson(scopedCorrection, contextualMetadata.scoped_correction) ||
      scopedCorrection.entity_id !== proof.entity_id ||
      scopedCorrection.previous_revision !== proof.previous_revision ||
      scopedCorrection.committed_revision !== proof.committed_revision ||
      scopedCorrection.current_quantity !== proof.aggregate_quantity) return false;
    const correctedScopes = new Set(scopedCorrection.changes.flatMap(change => change.target_scopes));
    if (proof.accepted_updates.length !== correctedScopes.size ||
      new Set(proof.accepted_updates.map(update => update.scope)).size !== correctedScopes.size ||
      proof.accepted_updates.some(update => !correctedScopes.has(update.scope))) return false;
  }
  const committedUpdates = Array.isArray(entity.attributes.scoped_customer_updates)
    ? entity.attributes.scoped_customer_updates
    : [];
  if (!equalJson(committedUpdates, proof.committed_updates)) return false;
  for (const update of proof.accepted_updates) {
    const matched = proof.committed_updates.find((candidate) =>
      candidate.scope === update.scope && candidate.attribute === update.attribute
    );
    if (!matched || !equalJson(matched, update)) return false;
  }
  return proof.aggregate_quantity === undefined ||
    entity.quantity === proof.aggregate_quantity;
}

interface CorrectionPair {
  previous: string;
  current: string;
}

function trimCorrectionPart(value: string): string {
  return clean(value, 180).replace(/^[,，:：;；\s]+|[,，。.!！?？;；\s]+$/g, "");
}

function parseCorrection(value: string): CorrectionPair | null {
  const text = clean(value, 500);
  const room = roomSizeCorrection(text);
  if (room) return { previous: room.old_value, current: room.new_value };
  const address = parseAddressReplacementCorrection(text);
  if (address) {
    return { previous: address.previous ?? "", current: address.current };
  }
  const patterns = [
    /(?:唔係|唔系|不是|不係)\s*(.+?)\s*(?:而係|而系|而是)\s*(.+)$/i,
    /(?:change|changed|correct|correction)(?:\s+it)?\s+from\s+(.+?)\s+to\s+(.+)$/i,
    /(?:更正|改(?:返|成|做|為|为)?|actually|i meant)\s*[:：]?\s*(.+?)\s*(?:改為|改为|變成|变成|to|而係|而是)\s*(.+)$/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    const previous = trimCorrectionPart(match?.[1] ?? "");
    const current = trimCorrectionPart(match?.[2] ?? "");
    if (previous && current && previous !== current) {
      return { previous, current };
    }
  }

  // A replacement-only correction can be fully deterministic even when the
  // customer does not repeat the superseded value (for example, "改做一部1匹，
  // 一部1.5匹"). Treat it as resolved only when it carries a concrete assignment;
  // vague references such as "記住我最新嗰個更正" must remain indeterminate.
  const replacement = text.match(
    /(?:更正|改(?:做|成|為|为|返)?|變成|变成|change(?:\s+it)?\s+to|make\s+it|actually|i meant)\s*[:：,，]?\s*(.+)$/i,
  );
  const current = trimCorrectionPart(replacement?.[1] ?? "");
  const concreteAssignment = /(?:\d{1,4}|[一二兩两三四五六七八九十])\s*(?:部|台|件|個|个|套|units?|pcs?|pieces?|items?)|(?:quantity|數量|数量|地址|address|型號|型号|model|品牌|brand)\s*(?:係|是|=|:|：)/i.test(
    current,
  );
  if (current && concreteAssignment) {
    return { previous: "", current };
  }
  return null;
}

function responseTouchesCommerce(text: string, state: ConversationCommerceState): boolean {
  if (extractMoneyMentions(text).length > 0) return true;
  if (mentionedEntityIds(text, state).length > 0) return true;
  return /(?:order|payment|quote|price|delivery|installation|quantity|model|brand|address|recipient|phone|訂單|订单|付款|支付|報價|报价|價錢|价钱|送貨|送货|安裝|安装|數量|数量|型號|型号|品牌|地址|收貨人|收货人|電話|电话)/i.test(
    text,
  );
}

type CorrectionDomain = "address" | "contact" | "delivery" | "entity" | "installation" | "price" | "transaction";

function correctionDomains(text: string, state: ConversationCommerceState): Set<CorrectionDomain> {
  const domains = new Set<CorrectionDomain>();
  if (/(?:地址|address|座|樓|楼|室|街|道|路|號|号)/i.test(text)) domains.add("address");
  if (/(?:電話|电话|聯絡|联络|收貨人|收货人|recipient|phone|contact)/i.test(text)) domains.add("contact");
  if (/(?:送貨|送货|配送|星期|週|周|delivery|deliver|appointment)/i.test(text)) domains.add("delivery");
  if (/(?:安裝|安装|師傅|师傅|拆機|拆机|舊機|旧机|installation|technician|dismantle)/i.test(text)) domains.add("installation");
  if (extractMoneyMentions(text).length > 0 || /(?:報價|报价|價錢|价钱|price|quote|fee)/i.test(text)) domains.add("price");
  if (/(?:訂單|订单|落單|下单|付款|支付|quotation|order|payment)/i.test(text)) domains.add("transaction");
  if (mentionedEntityIds(text, state).length > 0 || /(?:數量|数量|幾部|几部|匹數|匹数|品牌|型號|型号|quantity|horsepower|brand|model)/i.test(text)) domains.add("entity");
  return domains;
}

function unresolvedCorrectionCarriesConcreteResolution(text: string): boolean {
  return /(?:\d|[一二兩两三四五六七八九十])\s*(?:部|台|件|個|个|套|匹)|(?:取消|唔要|不要|唔裝|不裝|不装|暫緩|暂缓|defer|cancel|remove)|(?:quotation|報價|报价).{0,12}(?:咋|啫|而已|only)|(?:地址|address).{0,40}(?:座|樓|楼|室|街|道|路|號|号)|(?:電話|电话|phone|contact).{0,40}\d{4}/i.test(text);
}

function currentAreaCorrection(snapshot: B2CanonicalSnapshot) {
  const receipt = readScopedAreaReceipt(snapshot.state, {company_id: snapshot.company_id,
    conversation_id: snapshot.conversation_id, source_message_id: snapshot.source_message_id,
    state_revision: snapshot.commerce_state_revision});
  const latest = snapshot.state.latest_corrections.at(-1);
  return receipt?.action === "correct" && receipt.recorded_revision === snapshot.commerce_state_revision &&
    receipt.source_message_id === snapshot.source_message_id &&
    snapshot.commerce_state_source_message_id === receipt.source_message_id &&
    typeof latest === "string" && pairedSiteSourceMatches(latest, receipt.source_text) &&
    typeof snapshot.source_message_content === "string" && pairedSiteSourceMatches(snapshot.source_message_content, receipt.source_text)
    ? receipt : null;
}

function evaluateCorrections(text: string, snapshot: B2CanonicalSnapshot): B2Decision | null {
  const state = snapshot.state;
  if (state.latest_corrections.length === 0) return null;
  const latest = state.latest_corrections.at(-1) ?? "";
  const recordedArea = state.customer_constraints[SCOPED_AREA_KEY];
  if (isRecord(recordedArea) && recordedArea.action === "correct" &&
      (recordedArea.source_message_id === snapshot.source_message_id ||
       (typeof recordedArea.source_text === "string" && pairedSiteSourceMatches(latest,recordedArea.source_text)))) {
    const area = currentAreaCorrection(snapshot);
    if (!area) return {decision:"block",code:"LATEST_CORRECTION_UNRESOLVED"};
    // Every proposed numeric claim needs its own literal scope, amount and unit.
    // Leave unrelated cancellation, installation and transaction checks to the caller.
    const statement = text.normalize("NFKC");
    const units = statement.match(/平方[呎尺]|平方米|平方公尺|sq\.?\s*(?:ft|m)\b|square (?:feet|met(?:er|re)s?)\b|[呎尺]|feet\b|foot\b|ft\b|ft2\b|m2\b/giu) ?? [];
    const quantities = [...statement.matchAll(/[0-9]+(?:\.[0-9]+)?/gu)];
    if (units.length !== quantities.length || /[負负−-]\s*\d/u.test(statement)) return {decision:"block",code:"UNPROVEN_SCOPED_AREA"};
    for (const claim of quantities) {
      const offset = claim.index!;
      const phrase = statement.slice(0, offset).split(/[,，;；。.!?！？]/u).at(-1)!.trim()
        .replace(/^(?:按(?:照)?(?:最新)?|根據(?:最新)?|根据(?:最新)?|according to (?:the latest )?)\s*/iu,"");
      const suffix = statement.slice(offset + claim[0].length).trimStart();
      const match = area.current.filter(row => phrase === row.scope && !row.approximate && row.amount === Number(claim[0]) &&
        (row.unit === "sq_ft" ? /^(?:平方[呎尺]|sq\.?\s*ft\b|square feet\b)/iu :
          /^(?:平方米|平方公尺|sq\.?\s*m\b|square met(?:er|re)s?\b)/iu).test(suffix));
      if (match.length !== 1) return {decision:"block",code:"UNPROVEN_SCOPED_AREA"};
    }
    return null;
  }
  const parsed = parseCorrection(latest);
  if (!parsed) {
    if (!responseTouchesCommerce(text, state)) return null;
    // Replacement-only room corrections have no repeated old value. Resolve
    // only an exact, single scoped measurement already present in the fresh
    // canonical state; a label or a client metadata flag is never proof.
    const replacementOnly = /^(?:更正|修正|correction).{0,12}(?:客廳|客厅|大房|細房|细房|小房|living\s+room|(?:large|small)\s+bedroom).{0,12}(?:其實是|其實係|其实是|其實|其实|是|係|改為|改为|=|:|：)\s*\d+(?:\.\d+)?\s*(?:平方呎|平方尺|sq\s*ft|sqft|呎|尺)[。.!！]?$/i.test(latest);
    if (replacementOnly) return { decision: "indeterminate", code: "LATEST_CORRECTION_UNRESOLVED" };
    const correctionScope = correctionDomains(latest, state);
    if (unresolvedCorrectionCarriesConcreteResolution(latest)) return null;
    if (correctionScope.size === 0) return { decision: "indeterminate", code: "LATEST_CORRECTION_UNRESOLVED" };
    const responseScope = correctionDomains(text, state);
    return [...correctionScope].some((domain) => responseScope.has(domain))
      ? { decision: "indeterminate", code: "LATEST_CORRECTION_UNRESOLVED" }
      : null;
  }
  const candidate = lower(text);
  const previous = lower(parsed.previous);
  const current = lower(parsed.current);
  const priorAliases = previous.match(/^(\d+(?:\.\d+)?)平方呎$/)
    ? [previous, previous.replace("平方呎", "呎"), previous.replace("平方呎", "平方尺")]
    : [previous];
  const currentAliases = current.match(/^(\d+(?:\.\d+)?)平方呎$/)
    ? [current, current.replace("平方呎", "呎"), current.replace("平方呎", "平方尺")]
    : [current];
  if (previous && priorAliases.some((alias) => candidate.includes(alias)) &&
    !currentAliases.some((alias) => candidate.includes(alias))) {
    return {
      decision: "block",
      code: "SUPERSEDED_VALUE_REUSED",
      detail: `${parsed.previous} -> ${parsed.current}`,
    };
  }
  return null;
}

/** Resolve the proven same-name split, never authorize a restored entity.
 * B2 independently recomputes the exact deterministic two-portion statement
 * from its freshly scoped canonical snapshot. Arbitrary prose, stale source,
 * ambiguous relations and altered counts still use the original guard. */
function isBoundPartitionStatement(input:B2EvaluationInput,draft:string):boolean {
  const s=input.snapshot,m=input.metadata;
  if (input.persistence_kind!=="ai_reply" || !isRecord(m) || !s.company_id ||
      !s.conversation_id || !s.source_message_id ||
      !Number.isSafeInteger(s.commerce_state_revision) || s.commerce_state_revision<1 ||
      !s.commerce_state_source_message_id ||
      Number(m.commerce_state_revision) !== s.commerce_state_revision) return false;
  const pairs=canonicalUnitPartitions(s.state,s.commerce_state_source_message_id).filter(pair=>
    ["en","zh-TW","zh-CN"].some(language=>clean(renderCanonicalUnitPartition(pair,language))===draft));
  if(pairs.length!==1)return false;
  const pair=pairs[0];
  if(m.response_route==="commerce_state_answer" &&
      m.commerce_reason==="source_bound_partial_unit_status_committed" &&
      m.commerce_authority==="CONVERSATION_STATE" &&
      s.commerce_state_source_message_id===s.source_message_id &&
      classifyB2AuthoritativePersistence(input)==="COMMITTED") return true;
  if(m.response_route!=="canonical_memory_recall" || m.recall_fact_type!=="quantity+unit_partition" ||
      m.recall_authority!=="CANONICAL_COMMERCE_STATE" || pair.source===s.source_message_id ||
      !Array.isArray(m.recall_provenance) || m.recall_provenance.length!==3) return false;
  const proof=(entity:CommerceEntity,field:string,scope:string)=>{
    const path="entities."+s.state.entities.indexOf(entity)+"."+(field==="quantity"?"quantity":"status");
    return (m.recall_provenance as unknown[]).filter(e=>isRecord(e)&&e.entity_id===entity.entity_id&&
      e.fact_type===field&&e.state_path===path&&e.temporal_scope===scope&&
      e.authority==="CANONICAL_COMMERCE_STATE"&&e.source_kind==="canonical_partial_unit_partition"&&
      e.source_message_id===pair.source&&
      (field!=="quantity"||e.quantity_unit_source_kind==="canonical_customer_attribute"&&
        e.quantity_unit_source_message_id===pair.source)).length===1;
  };
  return proof(pair.parent,"quantity","current") && proof(pair.child,"quantity","excluded") &&
    proof(pair.child,"entity_status","excluded");
}

function evaluateCancellation(text: string, state: ConversationCommerceState, boundPartition = false): B2Decision | null {
  if (!RESTORE_OR_ACTIVE.test(text)) return null;
  const cancelledEntities = state.entities.filter(entity => entity.status === "cancelled");
  const activeEntities = state.entities.filter(entity => entity.status !== "cancelled" && entity.status !== "deferred");
  // Evaluate a predicate's own relation, not the Cartesian product of all
  // activation words and all cancelled names in the response. Exact canonical
  // identifiers outrank category aliases; ambiguous references fail closed.
  const clauses = text.split(/([。.!?;；\n,，]|\b(?:and|but)\b|但(?:係|是)?)/i);
  let inherited: {start:number;end:number;ids:string[]} | undefined;
  let coordinatedObject=false;
  for (let clauseIndex=0;!boundPartition && clauseIndex<clauses.length;clauseIndex+=2) {
    const clause=clauses[clauseIndex];
    if(!clause.trim())continue;
    if(clauseIndex>0 && /[。.!?;；\n]/.test(clauses[clauseIndex-1])){inherited=undefined;coordinatedObject=false;}
    const candidate = lower(clause);
    const mentions: Array<{start:number;end:number;ids:string[]}> = [];
    for (const entity of state.entities) {
      const aliases = [...new Set(entityAliases(entity).flatMap(alias => [alias, ...(alias.match(/\b(?=[a-z0-9_-]*[a-z])(?=[a-z0-9_-]*\d)[a-z0-9]+(?:[-_][a-z0-9]+)*\b/gi) ?? [])]))];
      for (const alias of aliases) {
        let start = candidate.indexOf(alias);
        while (start >= 0) {
          const end = start + alias.length;
          if (!/^[a-z0-9]/i.test(alias) || !/[a-z0-9]/i.test(candidate[start-1] ?? "") && !/[a-z0-9]/i.test(candidate[end] ?? "")) {
            const existing=mentions.find(m=>m.start===start && m.end===end);
            if(existing)existing.ids.push(entity.entity_id);else mentions.push({start,end,ids:[entity.entity_id]});
          }
          start = candidate.indexOf(alias,end);
        }
      }
    }
    const references=mentions.filter(m=>!mentions.some(other=>other.start<=m.start && other.end>=m.end && other.end-other.start>m.end-m.start)).sort((a,b)=>a.start-b.start);
    if(coordinatedObject && references.length===1 && candidate.slice(0,references[0].start).trim()==="" && candidate.slice(references[0].end).trim()==="") {
      const cancelled=references[0].ids.filter(id=>cancelledEntities.some(e=>e.entity_id===id));
      if(cancelled.length)return {decision:references[0].ids.length===1?"block":"indeterminate",code:references[0].ids.length===1?"CANCELLED_ENTITY_RESTORATION":"AMBIGUOUS_CANCELLED_ENTITY_REFERENCE",detail:cancelled.join(",")};
    }
    const predicates=[...clause.matchAll(new RegExp(RESTORE_OR_ACTIVE.source,"gi"))];
    for (const predicate of predicates) {
      const start=predicate.index!,end=start+predicate[0].length;
      if (/^[a-z]/i.test(predicate[0]) && /[a-z]/i.test(clause[start-1] ?? "")) continue; // inactive/unconfirmed
      const overlap=references.find(m=>m.start<end && m.end>start);
      const before=references.filter(m=>m.end<=start).at(-1),after=references.find(m=>m.start>=end);
      const objectVerb=/^(?:restore|reinstate|put|add|proceed|continue|keep|include|安排|重新加入|加返|放返|保留|繼續|继续|照舊|照旧|會處理|会处理)/i.test(predicate[0]);
      const reference=overlap ?? (objectVerb ? after ?? before : before ?? after) ?? inherited;
      const prefix=clause.slice(Math.max(reference && reference.end<=start ? reference.end : 0,start-40),start);
      const negated=/(?:\b(?:not|never|no|without)\b(?!\s+only\b)|\b\w+n['’]t\b|唔|未|冇|沒有|没有|不|無|无)[^.;。；]*$/i.test(prefix);
      const keptInactive=/^(?:keep|include|保留)/i.test(predicate[0]) && reference && reference.start>=end && /(?:\b(?:cancelled|canceled|removed|deferred|paused|excluded)\b|\bnot\s+(?:active|included)|取消|暫緩|暂缓)/i.test(clause.slice(reference.end));
      if (negated || keptInactive) {coordinatedObject=false;continue;}
      coordinatedObject=objectVerb;

      const cancelled=reference?.ids.filter(id=>cancelledEntities.some(e=>e.entity_id===id)) ?? [];
      if(cancelled.length) return {decision:reference!.ids.length===1?"block":"indeterminate",code:reference!.ids.length===1?"CANCELLED_ENTITY_RESTORATION":"AMBIGUOUS_CANCELLED_ENTITY_REFERENCE",detail:cancelled.join(",")};
      if (!reference && /(?:the one|that one|\bit\b|removed one|cancelled one|嗰個|果個|該項|该项|取消嗰|取消的|移除嗰|移除的)/i.test(clause) && cancelledEntities.length) {
        return activeEntities.length===0 ? {decision:"block",code:"CANCELLED_ENTITY_INDIRECT_RESTORATION"} : {decision:"indeterminate",code:"AMBIGUOUS_CANCELLED_ENTITY_REFERENCE"};
      }
    }
    if(references.length)inherited={...references.at(-1)!,start:0,end:0};
  }

  const cancelledQuote = state.quotes.some(
    (quote) =>
      quote.validity_status === "invalid" ||
      quote.validity_status === "expired" ||
      quote.validity_status === "superseded",
  );
  if (cancelledQuote && /(?:quote|quotation|price|報價|报价|價錢|价钱)/i.test(text)) {
    return { decision: "block", code: "INACTIVE_QUOTE_RESTORATION" };
  }
  if (
    state.conversion.order_status === "cancelled" &&
    /(?:order|訂單|订单|落單|下单)/i.test(text)
  ) {
    return { decision: "block", code: "CANCELLED_ORDER_RESTORATION" };
  }
  if (
    state.installation.items.some((item) => item.status === "cancelled") &&
    /(?:(?:cancelled|canceled|removed|取消|已取消).{0,28}(?:installation|install|安裝|安装)|(?:installation|install|安裝|安装).{0,28}(?:cancelled|canceled|removed|取消|已取消))/i.test(
      text,
    )
  ) {
    return { decision: "block", code: "CANCELLED_INSTALLATION_RESTORATION" };
  }
  return null;
}


/** Re-derive the exact protected reply from the authoritative state. The
 * private selection and original Visitor lineage are independent of metadata. */
function verifiedProtectedCustomerCountRead(input:B2EvaluationInput):{source_id:string;source_text:string}|null {
  const p=input.protected_customer_count_read,s=input.snapshot,m=input.metadata;
  if (!p || !m || input.persistence_kind!=="ai_reply" ||
      p.contract!=="source-bound-customer-count-read-v1" ||
      !p.company_id || p.company_id!==s.company_id || p.conversation_id!==s.conversation_id ||
      !p.source_message_id || p.source_message_id!==s.source_message_id ||
      !Number.isSafeInteger(p.revision) || p.revision<1 || p.revision!==s.commerce_state_revision ||
      !["en","zh-TW","zh-CN"].includes(p.language) ||
      m.response_route!=="commerce_state_answer" || m.commerce_authority!=="CONVERSATION_STATE" ||
      m.commerce_state_persist_result!=="read_only" ||
      m.commerce_state_persistence_classification!=="NO_SEMANTIC_CHANGE" ||
      m.commerce_state_revision!==p.revision || m.commerce_state_path!==p.state_path) return null;
  const key=protectedCustomerCountKey(p.state_path);
  const facts=s.state.customer_constraints.customer_reported_facts;
  if (!key || !isRecord(facts) || !Object.prototype.hasOwnProperty.call(facts,key)) return null;
  const row=facts[key];
  if (!isRecord(row) || row.source_count_order!=="count_first" ||
      row.source_count_status==="unresolved" || !isRecord(row.value) || !isRecord(row.provenance) ||
      row.provenance.source_type!=="customer" ||
      typeof row.provenance.source_message_id!=="string" || !row.provenance.source_message_id ||
      row.provenance.source_message_id===s.source_message_id ||
      row.provenance.invalidated_by_source_message_id ||
      (row.provenance.company_id!==undefined && row.provenance.company_id!==s.company_id) ||
      (row.provenance.conversation_id!==undefined && row.provenance.conversation_id!==s.conversation_id) ||
      (row.source_count_origin==="literal_customer_clause" &&
        (row.provenance.company_id!==s.company_id || row.provenance.conversation_id!==s.conversation_id ||
         row.source_count_visibility!=="exact_recall_only" ||
         typeof row.source_count_expires_after_revision!=="number")) ||
      (row.source_count_expires_after_revision!==undefined &&
        (typeof row.source_count_expires_after_revision!=="number" ||
         !Number.isSafeInteger(row.source_count_expires_after_revision) ||
         s.commerce_state_revision>row.source_count_expires_after_revision)) ||
      typeof row.value.amount!=="number" || typeof row.value.unit!=="string" ||
      typeof row.source_text!=="string" || typeof row.source_subject_text!=="string" ||
      typeof row.source_unit_text!=="string") return null;
  const proof=countFirstObservation(row.source_text,row.value.amount,row.value.unit);
  if (!proof || proof.rawSubject!==row.source_subject_text || proof.writtenUnit!==row.source_unit_text ||
      !countObservationQueryMatches(s.source_message_content??"",proof.rawSubject,proof.writtenUnit)) return null;
  const expected=buildB2AuthoritativeReadbackProof(s.state,p.state_path);
  if (!expected || !sameCanonicalJson(m.commerce_state_readback_proof,expected)) return null;
  const rendered=String(row.value.amount)+" "+proof.writtenUnit;
  const reply=p.language==="en" ? "From what you already told me: "+rendered+"."
    : p.language==="zh-CN" ? "按你之前提供的资料："+rendered+"。" : "按你之前提供嘅資料："+rendered+"。";
  if (input.proposed_response!==reply) return null;
  return {source_id:row.provenance.source_message_id,source_text:row.source_text};
}

function isRecallOnlyCountFactPath(state:ConversationCommerceState,path:string):boolean {
  const parts=path.split(".");
  if(parts[0]!=="customer_constraints"||parts[1]!=="customer_reported_facts"||!parts[2])return false;
  const facts=state.customer_constraints.customer_reported_facts;
  if(!isRecord(facts)||!Object.prototype.hasOwnProperty.call(facts,parts[2]))return false;
  const row=facts[parts[2]];
  return isRecord(row)&&row.source_count_visibility==="exact_recall_only";
}


function verifiedProtectedScopedArea(input:B2EvaluationInput){
 const p=input.protected_customer_count_read,s=input.snapshot,m=input.metadata;
 if(!p||!m||input.persistence_kind!=="ai_reply"||p.contract!=="source-bound-scoped-area-v1"||
  p.state_path!==SCOPED_AREA_PATH||!p.company_id||p.company_id!==s.company_id||p.conversation_id!==s.conversation_id||
  p.source_message_id!==s.source_message_id||s.commerce_state_source_message_id!==s.source_message_id||
  !Number.isSafeInteger(p.revision)||p.revision!==s.commerce_state_revision||
  !["en","zh-CN","zh-TW"].includes(p.language)||m.response_route!=="commerce_state_answer"||
  m.commerce_authority!=="CONVERSATION_STATE"||m.commerce_reason!==SCOPED_AREA_REASON||
  m.commerce_state_persist_result!=="success"||m.commerce_state_persistence_classification!=="COMMITTED"||
  m.commerce_state_revision!==p.revision||m.commerce_state_path!==SCOPED_AREA_PATH)return null;
 const r=readScopedAreaReceipt(s.state,{company_id:s.company_id,conversation_id:s.conversation_id,
  source_message_id:s.source_message_id,state_revision:s.commerce_state_revision});
 if(!r||r.recorded_revision!==p.revision||r.source_message_id!==s.source_message_id||
  typeof s.source_message_content!=="string"||!pairedSiteSourceMatches(s.source_message_content,r.source_text)||
  !sameCanonicalJson(m.commerce_state_readback_proof,buildB2AuthoritativeReadbackProof(s.state,SCOPED_AREA_PATH))||
  input.proposed_response!==scopedAreaReply(r,p.language))return null;
 return r;
}
function scopedAreaB2Selected(input:B2EvaluationInput):boolean {
 return input.protected_customer_count_read?.contract==="source-bound-scoped-area-v1"||input.metadata?.commerce_state_path===SCOPED_AREA_PATH||input.metadata?.commerce_reason===SCOPED_AREA_REASON;
}
function verifiedProtectedPairedSite(input:B2EvaluationInput){
 const p=input.protected_customer_count_read,s=input.snapshot,m=input.metadata;
 if(!p||!m||input.persistence_kind!=="ai_reply"||p.contract!=="source-bound-paired-site-observation-v1"||
  p.state_path!==PAIRED_SITE_PATH||!p.company_id||p.company_id!==s.company_id||p.conversation_id!==s.conversation_id||
  p.source_message_id!==s.source_message_id||s.commerce_state_source_message_id!==s.source_message_id||
  !Number.isSafeInteger(p.revision)||p.revision!==s.commerce_state_revision||
  !["en","zh-CN","zh-TW"].includes(p.language)||m.response_route!=="commerce_state_answer"||
  m.commerce_authority!=="CONVERSATION_STATE"||m.commerce_reason!==PAIRED_SITE_REASON||
  m.commerce_state_persist_result!=="success"||m.commerce_state_persistence_classification!=="COMMITTED"||
  m.commerce_state_revision!==p.revision||m.commerce_state_path!==PAIRED_SITE_PATH)return null;
 const r=readPairedSiteReceipt(s.state,{company_id:s.company_id,conversation_id:s.conversation_id,
  source_message_id:s.source_message_id,state_revision:s.commerce_state_revision});
 if(!r||r.recorded_revision!==p.revision||(r.scope_source_message_id??r.source_message_id)!==s.source_message_id||
  typeof s.source_message_content!=="string"||!pairedSiteSourceMatches(s.source_message_content,r.scope_source_text??r.source_text)||
  !sameCanonicalJson(m.commerce_state_readback_proof,buildB2AuthoritativeReadbackProof(s.state,PAIRED_SITE_PATH))||
  input.proposed_response!==pairedSiteReply(r,p.language))return null;
 return r;
}
function pairedSiteB2Selected(input:B2EvaluationInput):boolean{
 return input.protected_customer_count_read?.contract==="source-bound-paired-site-observation-v1"||
  input.metadata?.commerce_state_path===PAIRED_SITE_PATH||input.metadata?.commerce_reason===PAIRED_SITE_REASON;
}
function requiresProtectedCustomerCountRead(input:B2EvaluationInput):boolean {
  return Boolean(input.protected_customer_count_read || protectedCustomerCountKey(input.metadata?.commerce_state_path) || pairedSiteB2Selected(input) || scopedAreaB2Selected(input));
}

async function verifyProtectedCountOriginal(client:B2DatabaseClient,input:B2EvaluationInput):Promise<boolean> {
  const ordinaryCorrection = !requiresProtectedCustomerCountRead(input) && currentAreaCorrection(input.snapshot);
  if (ordinaryCorrection) {
    try {
      for (const source of scopedAreaSources(ordinaryCorrection)) {
        const row = await client.from("messages").select("id,conversation_id,role,content,is_recalled")
          .eq("id",source.id).eq("conversation_id",input.snapshot.conversation_id).eq("role",source.role??"visitor").maybeSingle();
        if (row.error || !isRecord(row.data) || row.data.id !== source.id || row.data.role !== (source.role??"visitor") ||
          row.data.is_recalled !== false || row.data.conversation_id !== input.snapshot.conversation_id || typeof row.data.content !== "string" ||
          !pairedSiteSourceMatches(row.data.content,source.text)) return false;
      }
      return true;
    } catch { return false; }
  }
  if (!requiresProtectedCustomerCountRead(input)) return true;
  if(scopedAreaB2Selected(input)){
    const r=verifiedProtectedScopedArea(input);if(!r)return false;
    try {
      const sources=scopedAreaSources(r);
      if(new Set(sources.map(x=>x.id)).size!==sources.length)return false;
      for(const source of sources){
        const row=await client.from("messages").select("id,conversation_id,role,content").eq("id",source.id).eq("conversation_id",input.snapshot.conversation_id).eq("role",source.role??"visitor").maybeSingle();
        if(row.error||!isRecord(row.data)||row.data.id!==source.id||row.data.conversation_id!==input.snapshot.conversation_id||row.data.role!==(source.role??"visitor")||typeof row.data.content!=="string"||!pairedSiteSourceMatches(row.data.content,source.text))return false;
      }
      return true;
    }catch{return false;}
  }
  if(pairedSiteB2Selected(input)){
    const r=verifiedProtectedPairedSite(input);
    if(!r)return false;
    try{
      const sources=[{id:r.source_message_id,expected:r.source_text,owner:false},
        {id:r.owner_source_message_id,expected:r.owner_source_text,owner:true}];
      if(r.scope_site_source_message_id&&r.scope_site_source_text)
        sources.push({id:r.scope_site_source_message_id,expected:r.scope_site_source_text,owner:false});
      for(const {id,expected,owner} of sources){
        const row=await client.from("messages").select("id,conversation_id,role,content")
          .eq("id",id).eq("conversation_id",input.snapshot.conversation_id).eq("role","visitor").maybeSingle();
        if(row.error||!isRecord(row.data)||row.data.id!==id||row.data.conversation_id!==input.snapshot.conversation_id||
          row.data.role!=="visitor"||typeof row.data.content!=="string"||
          (owner?!pairedSiteOwnerSourceMatches(r,row.data.content):!pairedSiteSourceMatches(row.data.content,expected)))return false;
      }
      return true;
    }catch{return false;}
  }
  const proof=verifiedProtectedCustomerCountRead(input);
  if (!proof) return false;
  try {
    const read=await client.from("messages").select("id,conversation_id,role,content")
      .eq("id",proof.source_id).eq("conversation_id",input.snapshot.conversation_id).eq("role","visitor").maybeSingle();
    return !read.error && isRecord(read.data) && read.data.id===proof.source_id &&
      read.data.conversation_id===input.snapshot.conversation_id && read.data.role==="visitor" &&
      typeof read.data.content==="string" &&
      countObservationClauses(read.data.content).filter(clause=>clause===proof.source_text).length===1;
  } catch { return false; }
}

export function evaluateB2BeforeCommit(input: B2EvaluationInput): B2Decision {
  const draft = clean(input.proposed_response);
  if (!draft) {
    return { decision: "indeterminate", code: "EMPTY_PROPOSED_RESPONSE" };
  }
  if (!isConversationCommerceState(input.snapshot.state)) {
    return {
      decision: "indeterminate",
      code: "INVALID_CANONICAL_COMMERCE_STATE",
    };
  }
  const protectedCountRead=requiresProtectedCustomerCountRead(input);
  if (protectedCountRead && !(scopedAreaB2Selected(input)?verifiedProtectedScopedArea(input):pairedSiteB2Selected(input)?verifiedProtectedPairedSite(input):verifiedProtectedCustomerCountRead(input)))
    return {decision:"block",code:scopedAreaB2Selected(input)?"UNPROVEN_SCOPED_AREA":pairedSiteB2Selected(input)?"UNPROVEN_PAIRED_SITE_OBSERVATION":"UNPROVEN_CUSTOMER_COUNT_READ"};
  const state = input.snapshot.state;
  const boundPartition=isBoundPartitionStatement(input,draft);
  if ((input.metadata?.commerce_reason==="source_bound_partial_unit_status_committed" ||
       input.metadata?.recall_fact_type==="quantity+unit_partition") && !boundPartition)
    return {decision:"block",code:"UNPROVEN_CANONICAL_UNIT_PARTITION"};
  const kbPriceDecision = input.metadata?.response_route === "canonical_kb_direct_answer" &&
      input.metadata.answer_kind === "price" || input.trusted_kb_price_proof
    ? evaluateCurrentKbSellingPrice(input, draft)
    : null;
  if (kbPriceDecision?.decision === "block") return kbPriceDecision;
  const correctionDecision = evaluateCorrections(draft, input.snapshot);
  const trustedReadOnlyRecap = isTrustedReadOnlyRecap(input, draft);
  const trustedCustomerObservationRecap=isTrustedCustomerObservationRecap(input);
  if(customerObservationRecapSelected(input)&&!trustedCustomerObservationRecap)
    return {decision:"block",code:"UNPROVEN_CUSTOMER_OBSERVATION_RECAP"};
  const trustedCustomerCalculation = isTrustedCustomerCalculation(input, draft);
  if ((input.trusted_customer_calculation || input.metadata?.calculation_type === "historical_or_conditional") &&
    !trustedCustomerCalculation) return { decision: "block", code: "UNPROVEN_CUSTOMER_CALCULATION" };
  if ((input.trusted_read_only_recap || input.metadata?.recap_read_only === true) &&
    !trustedReadOnlyRecap) return { decision: "block", code: "UNPROVEN_READ_ONLY_RECAP" };
  const authoritativeNoSemanticChange =
    correctionDecision?.decision === "indeterminate" &&
    classifyB2AuthoritativePersistence(input) === "NO_SEMANTIC_CHANGE";
  const trustedTargetedClarification = isTrustedTargetedReadOnlyClarification(input, draft);
  const trustedJourneyProgress = isTrustedJourneyProgressAfterAcceptedUpdate(
    input,
    draft,
  );
  const contextualMetadata = isRecord(input.metadata?.contextual_decision)
    ? input.metadata.contextual_decision : null;
  const declaredScopedCorrection = input.persistence_kind === "ai_reply" &&
    ((input.trusted_journey_progress?.update_kind === "contextual_scoped_update" &&
      input.trusted_journey_progress.scoped_correction != null) || contextualMetadata?.scoped_correction != null ||
      hasCurrentScopedQuantityCorrection(input.snapshot));
  if (declaredScopedCorrection && !(trustedJourneyProgress &&
    input.trusted_journey_progress?.update_kind === "contextual_scoped_update" &&
    input.trusted_journey_progress.scoped_correction)) {
    return { decision: "block", code: "UNPROVEN_SCOPED_QUANTITY_CORRECTION" };
  }
  const trustedLifecycle = isTrustedLifecycleCommit(input, draft);
  if ((input.trusted_lifecycle_commit || input.metadata?.commerce_reason === "authoritative_scoped_lifecycle_applied") && !trustedLifecycle) {
    return { decision: "block", code: "UNPROVEN_LIFECYCLE_COMMIT" };
  }
  // Retired legacy proof cannot authorize a reply; the typed protected
  // source/CAS verifier above is unchanged.
  if (input.trusted_correction_commit ||
    input.metadata?.commerce_reason === "authoritative_scoped_correction_applied"
  ) return { decision: "block", code: "UNPROVEN_CORRECTION_COMMIT" };
  return (
    (authoritativeNoSemanticChange || trustedLifecycle || trustedReadOnlyRecap || trustedCustomerObservationRecap || trustedCustomerCalculation ? null : correctionDecision) ??
    evaluateCancellation(draft, state, boundPartition) ??
    (kbPriceDecision || trustedCustomerCalculation ? null : evaluateQuoteReality(draft, state, input)) ??
    evaluateTransactionReality(draft, input.persistence_kind, state) ??
    // A declared, committed planner transition requires its original private
    // receipt independently of lexical matches. Metadata cannot grant authority;
    // absence of the receipt must not silently become an ordinary allow.
    (input.metadata?.commerce_authority === "CONVERSATION_STATE" &&
      input.metadata?.commerce_state_persistence_classification === "COMMITTED" &&
      (clean(input.metadata?.commerce_reason).startsWith("CUSTOMER_JOURNEY_") ||
        input.metadata?.response_route === "contextual_scoped_update" && input.metadata?.commerce_reason === "UNIQUE_COMPATIBLE_CONTEXT") &&
      !trustedJourneyProgress
      ? {decision:"block" as const,code:"KNOWN_CONTEXT_RECONFIRMATION",reason:"DECLARED_JOURNEY_RECEIPT_UNVERIFIED"} : null) ??
    (input.trusted_journey_progress && !trustedJourneyProgress && customerInformationRequests(draft).length > 0 ? {decision:"block" as const,code:"UNPROVEN_JOURNEY_PROGRESS"} : null) ??
    (input.trusted_targeted_clarification && !trustedTargetedClarification ? {decision:"block" as const,code:"UNPROVEN_TARGETED_CLARIFICATION"} : null) ??
    (input.metadata?.commerce_reason === "contextual_targeted_clarification" && !input.trusted_targeted_clarification
      ? {decision:"block" as const,code:"KNOWN_CONTEXT_RECONFIRMATION"} : null) ??
    (trustedTargetedClarification || trustedJourneyProgress || trustedLifecycle || trustedReadOnlyRecap || trustedCustomerObservationRecap || trustedCustomerCalculation
      ? null
      : evaluateKnownContext(draft, input)) ?? {
      decision: "allow",
      code: protectedCountRead ? (scopedAreaB2Selected(input)?"B2_ALLOW_PROTECTED_SCOPED_AREA":pairedSiteB2Selected(input)?"B2_ALLOW_PROTECTED_PAIRED_SITE_OBSERVATION":"B2_ALLOW_PROTECTED_CUSTOMER_COUNT_READ") : kbPriceDecision?.code ?? (trustedReadOnlyRecap
        ? "B2_ALLOW_AUTHORITATIVE_READ_ONLY_RECAP"
        : trustedCustomerObservationRecap
        ? "B2_ALLOW_AUTHORITATIVE_CUSTOMER_OBSERVATION_RECAP"
        : trustedLifecycle
        ? "B2_ALLOW_COMMITTED_SCOPED_LIFECYCLE"
        : trustedJourneyProgress
        ? "B2_ALLOW_JOURNEY_PROGRESS_AFTER_ACCEPTED_UPDATE"
        : trustedTargetedClarification
        ? "B2_ALLOW_TARGETED_READ_ONLY_CLARIFICATION"
        : trustedCustomerCalculation
        ? "B2_ALLOW_BOUNDED_READ_ONLY_CUSTOMER_CALCULATION"
        : authoritativeNoSemanticChange
        ? "B2_ALLOW_NO_SEMANTIC_CHANGE_AFTER_AUTHORITATIVE_READBACK"
        : "B2_ALLOW"),
    }
  );
}

function queryErrorDetail(error: unknown): string {
  if (isRecord(error)) {
    return clean(error.message ?? error.code, 180) || "query_error";
  }
  return clean(error, 180) || "query_error";
}

async function loadB2Snapshot(
  client: B2DatabaseClient,
  conversation_id: string,
  source_message_id: string,
): Promise<
  | { ok: true; snapshot: B2CanonicalSnapshot }
  | {
      ok: false;
      decision: B2Decision;
    }
> {
  try {
    const conversationResult = await client
      .from("conversations")
      .select("id, company_id")
      .eq("id", conversation_id)
      .maybeSingle();
    if (conversationResult.error) {
      return {
        ok: false,
        decision: {
          decision: "indeterminate",
          code: "CONVERSATION_SCOPE_LOOKUP_FAILED",
          detail: queryErrorDetail(conversationResult.error),
        },
      };
    }
    if (!isRecord(conversationResult.data)) {
      return {
        ok: false,
        decision: {
          decision: "indeterminate",
          code: "CONVERSATION_SCOPE_NOT_FOUND",
        },
      };
    }
    const companyId = clean(conversationResult.data.company_id, 160);
    if (!companyId) {
      return {
        ok: false,
        decision: {
          decision: "indeterminate",
          code: "CONVERSATION_COMPANY_UNRESOLVED",
        },
      };
    }

    const sourceResult = await client
      .from("messages")
      .select("id, conversation_id, role, content")
      .eq("id", source_message_id)
      .eq("conversation_id", conversation_id)
      .maybeSingle();
    if (sourceResult.error) {
      return {
        ok: false,
        decision: {
          decision: "indeterminate",
          code: "SOURCE_MESSAGE_LOOKUP_FAILED",
          detail: queryErrorDetail(sourceResult.error),
        },
      };
    }
    if (
      !isRecord(sourceResult.data) ||
      clean(sourceResult.data.id, 160) !== source_message_id ||
      clean(sourceResult.data.conversation_id, 160) !== conversation_id ||
      sourceResult.data.role !== "visitor"
    ) {
      return {
        ok: false,
        decision: { decision: "indeterminate", code: "SOURCE_MESSAGE_INVALID" },
      };
    }

    const stateResult = await client
      .from("conversation_commerce_state")
      .select("company_id, revision, source_message_id, state")
      .eq("conversation_id", conversation_id)
      .eq("company_id", companyId)
      .maybeSingle();
    if (stateResult.error) {
      return {
        ok: false,
        decision: {
          decision: "indeterminate",
          code: "COMMERCE_STATE_LOOKUP_FAILED",
          detail: queryErrorDetail(stateResult.error),
        },
      };
    }

    let state = createEmptyConversationCommerceState();
    let revision = 0;
    let stateSource: string | null = null;
    if (stateResult.data !== null && stateResult.data !== undefined) {
      if (!isRecord(stateResult.data)) {
        return {
          ok: false,
          decision: {
            decision: "indeterminate",
            code: "COMMERCE_STATE_INVALID_ROW",
          },
        };
      }
      if (clean(stateResult.data.company_id, 160) !== companyId) {
        return {
          ok: false,
          decision: {
            decision: "indeterminate",
            code: "COMMERCE_STATE_COMPANY_MISMATCH",
          },
        };
      }
      const rawRevision =
        typeof stateResult.data.revision === "number"
          ? stateResult.data.revision
          : Number(stateResult.data.revision);
      if (!Number.isInteger(rawRevision) || rawRevision < 0) {
        return {
          ok: false,
          decision: {
            decision: "indeterminate",
            code: "COMMERCE_STATE_REVISION_INVALID",
          },
        };
      }
      if (!isConversationCommerceState(stateResult.data.state)) {
        return {
          ok: false,
          decision: {
            decision: "indeterminate",
            code: "INVALID_CANONICAL_COMMERCE_STATE",
          },
        };
      }
      state = structuredClone(stateResult.data.state);
      revision = rawRevision;
      stateSource = clean(stateResult.data.source_message_id, 160) || null;
    }

    return {
      ok: true,
      snapshot: {
        conversation_id,
        company_id: companyId,
        source_message_id,
        source_message_content: clean(sourceResult.data.content),
        commerce_state_revision: revision,
        commerce_state_source_message_id: stateSource,
        state,
      },
    };
  } catch (error) {
    return {
      ok: false,
      decision: {
        decision: "indeterminate",
        code: "SUPERVISOR_READ_ERROR",
        detail: error instanceof Error ? error.name : "unknown_error",
      },
    };
  }
}

function stableSnapshotFingerprint(snapshot: B2CanonicalSnapshot): string {
  return canonicalJson({
    conversation_id: snapshot.conversation_id,
    company_id: snapshot.company_id,
    source_message_id: snapshot.source_message_id,
    source_message_content: snapshot.source_message_content,
    commerce_state_revision: snapshot.commerce_state_revision,
    commerce_state_source_message_id: snapshot.commerce_state_source_message_id,
    state: snapshot.state,
  });
}

async function validateReadOnlyRecapReadback(
  client: B2DatabaseClient,
  snapshot: B2CanonicalSnapshot,
  proof: B2TrustedReadOnlyRecap,
  response: string,
): Promise<B2Decision | null> {
  if (proof.conversation_id !== snapshot.conversation_id ||
    proof.company_id !== snapshot.company_id ||
    proof.source_message_id !== snapshot.source_message_id ||
    proof.commerce_revision !== snapshot.commerce_state_revision ||
    proof.commerce_hash !== await hashRecapValue(canonicalJson(snapshot.state)) ||
    proof.response_hash !== await hashRecapValue(response)) {
    return { decision: "block", code: "READ_ONLY_RECAP_SCOPE_OR_HASH_MISMATCH" };
  }
  const result = await client.from("conversation_memory_state")
    .select("conversation_id,company_id,revision,source_message_id,commerce_state_revision,memory,memory_hash")
    .eq("conversation_id", snapshot.conversation_id)
    .eq("company_id", snapshot.company_id).maybeSingle();
  const row = result.data as Record<string, unknown> | null;
  if (result.error || !row || !isCanonicalConversationMemory(row.memory) ||
    row.conversation_id !== snapshot.conversation_id ||
    row.company_id !== snapshot.company_id ||
    row.source_message_id !== proof.memory_source_message_id ||
    Number(row.revision) !== proof.memory_revision ||
    row.memory_hash !== proof.memory_hash ||
    Number(row.commerce_state_revision) !== snapshot.commerce_state_revision ||
    !sameCanonicalJson(row.memory, proof.memory)) {
    return { decision: "indeterminate", code: "READ_ONLY_RECAP_MEMORY_CHANGED" };
  }
  return null;
}

/**
 * Executes the complete read/evaluate/revalidate/commit sequence. The callback
 * is never invoked for block, indeterminate, evaluation errors, tenant drift,
 * source drift, or revision drift.
 */
export async function executeB2PersistenceGate<T>(
  input: B2PersistenceInput<T>,
): Promise<B2PersistenceResult<T>> {
  const initial = await loadB2Snapshot(
    input.client,
    input.conversation_id,
    input.source_message_id,
  );
  if (!initial.ok) return { committed: false, decision: initial.decision };
  const validateCalculationSources = async (): Promise<boolean> => {
    const history = input.trusted_customer_calculation?.source_history ?? [];
    if (history.length > 4) return false;
    for (const row of history) {
      if (row.role !== "visitor" || row.id === input.source_message_id) return false;
      const readback = await input.client.from("messages").select("id,content,role")
        .eq("conversation_id",input.conversation_id).eq("id",row.id).eq("role","visitor").maybeSingle();
      if (readback.error || !readback.data || clean((readback.data as {content?:unknown}).content) !== clean(row.content)) return false;
    }
    return true;
  };
  if (!await validateCalculationSources()) return {committed:false,decision:{decision:"block",code:"CUSTOMER_CALCULATION_SOURCE_HISTORY_MISMATCH"},snapshot:initial.snapshot};

  if (
    input.expected_commerce_state_revision !== undefined &&
    input.expected_commerce_state_revision !== null &&
    input.expected_commerce_state_revision !== initial.snapshot.commerce_state_revision
  ) {
    return {
      committed: false,
      snapshot: initial.snapshot,
      decision: {
        decision: "indeterminate",
        code: "EXPECTED_COMMERCE_REVISION_MISMATCH",
      },
    };
  }

  if (input.trusted_read_only_recap) {
    const invalid = await validateReadOnlyRecapReadback(
      input.client, initial.snapshot, input.trusted_read_only_recap,
      input.proposed_response,
    );
    if (invalid) return { committed: false, decision: invalid, snapshot: initial.snapshot };
  }
  if (input.trusted_customer_calculation &&
    input.trusted_customer_calculation.response_binding !== await calculationResponseBinding(input.proposed_response)) {
    return { committed: false, decision: { decision: "block", code: "CUSTOMER_CALCULATION_RESPONSE_BINDING_MISMATCH" }, snapshot: initial.snapshot };
  }

  let decision: B2Decision;
  try {
    decision = evaluateB2BeforeCommit({
      proposed_response: input.proposed_response,
      persistence_kind: input.persistence_kind,
      snapshot: initial.snapshot,
      metadata: input.metadata ? structuredClone(input.metadata) : input.metadata,
      trusted_kb_price_proof: input.trusted_kb_price_proof,
      trusted_kb_price_claims: input.trusted_kb_price_claims,
      trusted_targeted_clarification: input.trusted_targeted_clarification,
      trusted_journey_progress: input.trusted_journey_progress,
      trusted_correction_commit: input.trusted_correction_commit,
      trusted_lifecycle_commit: input.trusted_lifecycle_commit,
      trusted_read_only_recap: input.trusted_read_only_recap,
      trusted_customer_observation_recap: input.trusted_customer_observation_recap,
      trusted_customer_calculation: input.trusted_customer_calculation,
      protected_customer_count_read: input.protected_customer_count_read,
    });
  } catch (error) {
    decision = {
      decision: "indeterminate",
      code: "SUPERVISOR_ERROR",
      detail: error instanceof Error ? error.name : "unknown_error",
    };
  }
  if (decision.decision !== "allow") {
    return { committed: false, decision, snapshot: initial.snapshot };
  }

  if (!await verifyProtectedCountOriginal(input.client,{...input,snapshot:initial.snapshot}))
    return {committed:false,decision:{decision:"block",code:"CUSTOMER_COUNT_ORIGINAL_SOURCE_MISMATCH"},snapshot:initial.snapshot};
  if (!await verifyCustomerObservationRecapOriginal(input.client,{...input,snapshot:initial.snapshot}))
    return {committed:false,decision:{decision:"block",code:"CUSTOMER_OBSERVATION_RECAP_SOURCE_MISMATCH"},snapshot:initial.snapshot};
  // Review only a locally admissible draft. Re-read state after the network wait.
  if (input.reviewBeforeCommit && !await input.reviewBeforeCommit(input.proposed_response))
    return {committed:false,decision:{decision:"block",code:"GUIDANCE_ACTION_HOLD"},snapshot:initial.snapshot};
  const revalidated = await loadB2Snapshot(
    input.client,
    input.conversation_id,
    input.source_message_id,
  );
  if (!revalidated.ok) {
    return { committed: false, decision: revalidated.decision };
  }
  if (
    stableSnapshotFingerprint(initial.snapshot) !== stableSnapshotFingerprint(revalidated.snapshot)
  ) {
    return {
      committed: false,
      snapshot: revalidated.snapshot,
      decision: {
        decision: "indeterminate",
        code: "COMMERCE_CONTEXT_CHANGED_BEFORE_COMMIT",
      },
    };
  }

  if (input.trusted_read_only_recap) {
    const invalid = await validateReadOnlyRecapReadback(
      input.client, revalidated.snapshot, input.trusted_read_only_recap,
      input.proposed_response,
    );
    if (invalid) return { committed: false, decision: invalid, snapshot: revalidated.snapshot };
  }
  if (input.trusted_customer_calculation &&
    input.trusted_customer_calculation.response_binding !== await calculationResponseBinding(input.proposed_response)) {
    return { committed: false, decision: { decision: "block", code: "CUSTOMER_CALCULATION_RESPONSE_BINDING_MISMATCH" }, snapshot: revalidated.snapshot };
  }

  if (!await validateCalculationSources()) return {committed:false,decision:{decision:"block",code:"CUSTOMER_CALCULATION_SOURCE_HISTORY_MISMATCH"},snapshot:revalidated.snapshot};
  if (!await verifyProtectedCountOriginal(input.client,{...input,snapshot:revalidated.snapshot}))
    return {committed:false,decision:{decision:"block",code:"CUSTOMER_COUNT_ORIGINAL_SOURCE_MISMATCH"},snapshot:revalidated.snapshot};
  if (!await verifyCustomerObservationRecapOriginal(input.client,{...input,snapshot:revalidated.snapshot}))
    return {committed:false,decision:{decision:"block",code:"CUSTOMER_OBSERVATION_RECAP_SOURCE_MISMATCH"},snapshot:revalidated.snapshot};
  const value = await input.commit(revalidated.snapshot);
  return { committed: true, decision, snapshot: revalidated.snapshot, value };
}
