import { factualSubject, literalFactualSubject } from "./conversation-semantic-contract.ts";
import { bindCustomerFactEvidence, customerFactKeyGrounded, customerFactKeyProtected, customerFactQualifierPresent, proveCompositionalFactRelation, registryClauseRelation, registryFactRelation, sourceBoundHarmlessRemark, verifyBoundCustomerFactEvidenceRoles, type RegistryFactVerdict } from "./commerce-fact-evidence.ts";
import { matchesReferenceLabel } from "./industry-agent-registry.ts";
import { sourceOwnedSubjectLabels } from "./commerce-subject-resolution.ts";
import { classifyHandoffIntent, splitHandoffClauses } from "./handoff-intent.ts";
import type { CommerceSemanticDemand, CommerceSemanticFrame } from "./commerce-semantic-frame.ts";
import { literalCommerceNumberTokens, type ConversationCommerceState } from "./commerce-state-contract.ts";

/** A superseded numeric requirement is not an item cancellation. Only this
 * mutation projection changes; durable visitor text keeps the entire correction. */
export function requirementMutationText(text: string): string {
  if (!/(?:更正|改做|改成|改為|改为|correct|change|replace|update)/i.test(text)) return text;
  return text.replace(/(?<![\p{L}\p{N}_-])(?:原(?:本)?|舊|旧|old|previous)?\s*\d+(?:\.\d+)?\s*(?:港元|毫米|mm|HKD|平方呎|元)?\s*(?:已(?:經|经)?)?(?:取消|不再適用|不再适用|cancel(?:led|ed)?|no longer applies)/giu, " ");
}

export type CommerceAnswerAuthority =
  | "CONVERSATION_STATE"
  | "DETERMINISTIC_CALCULATION"
  | "CURRENT_KB_REQUIRED"
  | "SAFE_PROFESSIONAL_CONFIRMATION"
  | "INSUFFICIENT_INFORMATION";

export interface CommerceAuthorityDecision {
  authority: CommerceAnswerAuthority;
  reason: string;
  known_value?: unknown;
  state_path?: string | null;
  calculation?: { expression: string; result: number; currency?: string | null } | null;
}

export interface CommerceCalculationTerm {
  label: string;
  value: number;
  multiplier?: number;
}

export interface ResolveCommerceAuthorityInput {
  question: string;
  state: ConversationCommerceState;
  requested_state_path?: string | null;
  calculation_terms?: CommerceCalculationTerm[];
  calculation_currency?: string | null;
  requires_current_business_fact?: boolean;
  requires_current_price_or_stock?: boolean;
  requires_policy_or_terms?: boolean;
  requires_professional_site_check?: boolean;
  unsafe_to_remote_confirm?: boolean;
}

/**
 * C1 extends the existing A2 authority contract to cover read-only reference
 * evidence.  It deliberately contains no KB transport or persistence logic:
 * callers provide bounded provenance and receive a deterministic decision.
 */
export type ReferenceAuthorityClass =
  | "CANONICAL_TRANSACTION"
  | "DETERMINISTIC_CALCULATION"
  | "CURRENT_KB"
  | "PUBLISHED_KB_SERVICE"
  | "CUSTOMER_CONTEXT"
  | "HISTORICAL"
  | "MODEL_INFERENCE";

export type ReferenceEvidenceCurrentness =
  "current" | "historical" | "superseded" | "cancelled" | "unknown";

export type ReferenceAuthorityDecisionKind =
  | "USE_CANONICAL_STATE"
  | "USE_DETERMINISTIC_CALCULATION"
  | "USE_CURRENT_KB"
  | "USE_CUSTOMER_CONTEXT"
  | "HISTORICAL_ONLY"
  | "CURRENT_KB_REQUIRED"
  | "CONFLICT_UNRESOLVED"
  | "INSUFFICIENT_EVIDENCE";

export interface ReferenceFactClaim {
  key: string;
  value: string;
}

export interface ReferenceEvidenceCandidate {
  /** Local full-content/customer-subject binding, separate from source taxonomy. */
  request_subject_supported?: boolean;
  source_id: string;
  source_type: string;
  authority_class: ReferenceAuthorityClass;
  tenant_id?: string | null;
  publication_state?: string | null;
  currentness?: ReferenceEvidenceCurrentness;
  entity_ids?: string[];
  topic_ids?: string[];
  regions?: string[];
  language?: string | null;
  version?: string | null;
  version_rank?: number | null;
  updated_at?: string | null;
  source_priority?: number | null;
  relevance_score?: number | null;
  claims?: ReferenceFactClaim[];
}

export interface ResolveReferenceAuthorityInput {
  require_request_subject_match?: boolean;
  candidates: ReferenceEvidenceCandidate[];
  expected_tenant_id?: string | null;
  expected_entity_ids?: string[];
  expected_topic_ids?: string[];
  expected_region?: string | null;
  requires_current_kb?: boolean;
  require_explicit_target_match?: boolean;
}

export interface ReferenceAuthorityRejection {
  source_id: string;
  reason: string;
}

export interface ReferenceAuthorityDecision {
  decision: ReferenceAuthorityDecisionKind;
  reason: string;
  selected_source_id: string | null;
  selected_authority_class: ReferenceAuthorityClass | null;
  conflict_source_ids: string[];
  rejected: ReferenceAuthorityRejection[];
  provenance: {
    tenant_id: string | null;
    entity_ids: string[];
    topic_ids: string[];
    region: string | null;
    source_type: string | null;
    version: string | null;
    currentness: ReferenceEvidenceCurrentness | null;
  };
}

function clean(value: unknown, max = 1200): string {
  return typeof value === "string"
    ? value.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isKnownValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

export function getCommerceStatePath(state: ConversationCommerceState, path: string): unknown {
  const parts = clean(path, 300).split(".").filter(Boolean);
  if (!parts.length) return undefined;
  let current: unknown = state;
  for (const part of parts) {
    if (Array.isArray(current)) {
      const index = Number(part);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) {
        return undefined;
      }
      current = current[index];
      continue;
    }
    if (!isRecord(current) || !(part in current)) return undefined;
    current = current[part];
  }
  return current;
}

export function findCommerceEntity(
  state: ConversationCommerceState,
  key: string,
): ConversationCommerceState["entities"][number] | null {
  const needle = clean(key, 120).toLowerCase();
  if (!needle) return null;
  const matches = state.entities.filter((entity) =>
    [entity.entity_id, entity.category, entity.brand ?? "", entity.model ?? ""]
      .map((x) => clean(x, 120).toLowerCase())
      .some(
        (x) =>
          x === needle ||
          (x.length >= 2 && x.includes(needle)) ||
          (needle.length >= 2 && needle.includes(x)),
      ),
  );
  return matches.length === 1 ? matches[0] : null;
}

export function calculateCommerceTerms(
  terms: CommerceCalculationTerm[],
  currency?: string | null,
): CommerceAuthorityDecision["calculation"] {
  if (!terms.length) return null;
  let total = 0;
  const expressionParts: string[] = [];
  for (const term of terms) {
    if (!Number.isFinite(term.value)) return null;
    const multiplier = term.multiplier ?? 1;
    if (!Number.isFinite(multiplier)) return null;
    total += term.value * multiplier;
    expressionParts.push(`${term.label}:${term.value}×${multiplier}`);
  }
  return {
    expression: expressionParts.join(" + "),
    result: Math.round((total + Number.EPSILON) * 100) / 100,
    currency: currency ?? null,
  };
}

function questionLooksLikeCurrentBusinessFact(question: string): boolean {
  return /(?:而家|現在|现在|目前|最新|current|latest|今日|today).{0,30}(?:價|价|price|stock|庫存|库存|有貨|有货|available|政策|policy|收費|收费|fee|delivery|送貨|送货|保養|保修|warranty)/i.test(
    question,
  );
}

function questionLooksLikeCustomerState(question: string): boolean {
  return /(?:我(?:而家|現在|现在|目前|最後|最后)?|my\s+(?:current|latest|final)?).{0,45}(?:幾多|多少|數量|数量|要咩|要什麼|要什么|地址|電話|电话|收貨人|收货人|日期|時間|时间|要求|需求|限制|狀態|状态|order|quote|quotation|quantity|address|phone|recipient|date|requirements?|constraints?|status)|(?:幫我|帮我|please).{0,30}(?:總結|总结|summari[sz]e).{0,30}(?:我|my)/i.test(
    question,
  );
}

function explicitCustomerMutation(question: string): boolean {
  const text = clean(question).replace(/(?:最新|之前|先前)更正(?:嘅|的)/g, "").replace(/(?:已(?:提供(?:同|及|和))?)?更正(?:過|後|后|完)|previously corrected/gi, "").replace(/(?:不要|唔好|不需|不用|do not|don't)\s*(?:新增或更改|新增|更改|更正|改變|改变|add or change|add|change)(?:任何)?(?:要求|需求|資料|资料|anything|requirements?)?/gi, "");
  return /(?:更正|改(?:做|成|為|为|返)|變成|变成|加多|再加|新增|另外加|唔係.+?(?:改|而係|而系)|不是.+?(?:改|而是)|(?:而家要|現在要|现在要|目前要)(?!求|\s*(?:幾多|几多|多少)))\s*(?:[一二兩两三四五六七八九十]|\d{1,4})?\s*(?:部|台|件|個|个|套)?/i.test(text) ||
    /(?:取消|移除|刪除|删除)\s*(?:其中|呢|這|这|嗰|那|一|[一二兩两三四五六七八九十]|\d)/i.test(text) ||
    /\b(?:change|set|make)\b.{0,24}\bto\b|\badd\b(?:\s+(?:another|one|two|three|\d+))?|\b(?:please\s+)?(?:cancel|remove)\b/i.test(text);
}

function quantityRecallTarget(question: string): boolean {
  return /(?:數量|数量|quantity|how many|幾多\s*(?:件|個|个|部|台|份|位|張|张|套|間|间|晚)|多少\s*(?:件|個|个|部|台|份|位|張|张|套|間|间|晚)|(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:件|個|个|部|台|份|位|張|张|套|間|间|晚))/i.test(
    question,
  );
}

export type CommerceDimensionAttribute = "width" | "height" | "depth";

export interface CommerceDimensionMeasurement {
  attribute: CommerceDimensionAttribute | null;
  value: number;
  unit: "mm" | "cm" | "in";
  value_mm: number;
}

function dimensionAttributeFromText(text: string): CommerceDimensionAttribute | null {
  if (/(?:闊|寬|宽|width)/i.test(text)) return "width";
  if (/(?:高|高度|height)/i.test(text)) return "height";
  if (/(?:深|深度|depth)/i.test(text)) return "depth";
  return null;
}

export function parseCommerceDimensionMeasurement(
  question: string,
): CommerceDimensionMeasurement | null {
  const text = clean(question);
  const match = text.match(
    /(\d{1,5}(?:\.\d+)?)\s*(mm|毫米|cm|厘米|公分|inches?|inch|吋)/i,
  );
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const rawUnit = match[2].toLowerCase();
  const unit: CommerceDimensionMeasurement["unit"] =
    rawUnit === "mm" || rawUnit === "毫米"
      ? "mm"
      : rawUnit === "cm" || rawUnit === "厘米" || rawUnit === "公分"
      ? "cm"
      : "in";
  const multiplier = unit === "mm" ? 1 : unit === "cm" ? 10 : 25.4;
  return {
    attribute: dimensionAttributeFromText(text),
    value,
    unit,
    value_mm: Math.round(value * multiplier * 1000) / 1000,
  };
}

export function inferCommerceDimensionAttribute(
  question: string,
  semantic?: { requested_facts?: string[] | null } | null,
): CommerceDimensionAttribute | null {
  const direct = dimensionAttributeFromText(clean(question));
  if (direct) return direct;
  const requested = (semantic?.requested_facts ?? []).join(" ");
  return dimensionAttributeFromText(requested);
}

/**
 * Shared delivery/schedule current-fact target.  This recognises bounded
 * read-only questions about the already-authoritative delivery preference;
 * policy, reschedule and mutation requests stay outside this contract.
 */
export function isDeliveryScheduleCurrentFactQuery(question: string): boolean {
  const text = clean(question);
  if (!text || explicitCustomerMutation(text)) return false;
  if (/(?:改期|更改|改做|取消|政策|可唔可以改|能不能改|reschedul|change|cancel|policy)/i.test(text)) {
    return false;
  }
  const interrogative = /[?？]|(?:幾時|几时|何時|何时|邊日|边日|星期幾|星期几|哪天|what|which|when)/i.test(text);
  const deliveryAndSchedule =
    /(?:送(?:貨|货)?|配送|派送).{0,12}(?:星期幾|星期几|邊日|边日|哪天|日期|時間|时间|幾時|几时)/i.test(text) ||
    /(?:星期幾|星期几|邊日|边日|哪天|日期|幾時|几时).{0,12}(?:送(?:貨|货)?|配送|派送)/i.test(text) ||
    /(?:current\s+)?delivery\s+(?:day|date|time|schedule)|when\s+(?:is|will).{0,12}(?:delivery|deliver)/i.test(text) ||
    /(?:preferred_date|delivery_preference)/i.test(text);
  return interrogative && deliveryAndSchedule;
}

function excludedAdviceGoalSource(text: string): boolean {
  return /(?:以前|之前|上次|曾經|曾经|previously|last time|used to|remember|記唔記得|记不记得|記得嗎|记得吗|仲記得|还记得|唔想|不想|不要|唔要|不需要|不打算|don't|do not)/iu.test(text);
}

/** A present visitor-authored selection goal is not historical quantity
 * recall. This classifies a speech act, never an item, industry or order. */
export function isSourceOwnedActiveAdviceGoal(text:string):boolean {
 const t=clean(text);
 // This classifies the customer's own *current* planning speech act only.
 // It never chooses a product/industry, item count, price or merchant fact:
 // those must be sourced separately through the canonical semantic + CAS/B2 path.
 if(!t || t.length>2400 || excludedAdviceGoalSource(t))return false;
 // First-person present goal grammar, with no category, industry noun or
 // purchase/booking verb inventory. Neither a count nor a named item is inferred.
 return /^(?:(?:我|我哋|我們|我们)\s*)?(?:想|打算|需要)\S/iu.test(t) ||
   /(?:我|我哋|我們|我们).{0,8}(?:想|要(?!求)|需要|打算)\S/iu.test(t) ||
   /\b(?:i|we)\s+(?:(?:really|currently|now)\s+)?(?:want|need|plan)\s+to\b/iu.test(t) ||
   /\b(?:i'm|i am|we're|we are)\s+looking\s+to\b/iu.test(t);
}

/** A complete same-turn general-demand Reading can establish an initial
 * advice goal without the legacy first-person grammar. This is context only:
 * it grants no entity, quantity, transaction, KB or provider authority.
 * Reuse the canonical customer request decision and the existing negative
 * speech-act boundary; a sparse/mismatched Reading never adds authority. */
export function hasSourceBoundCurrentAdviceGoal(source: {
  conversation_id: string; company_id: string; source_message_id: string; text: string;
}, reading?: CommerceSemanticFrame | null): boolean {
  if (![source.conversation_id, source.company_id, source.source_message_id]
      .every(value => typeof value === "string" && value.trim().length > 0)) return false;
  const normalize = (value: string) => value.normalize("NFKC").replace(/\s+/gu, " ").trim();
  const text = normalize(source.text);
  if (!text || text.length > 1200 || excludedAdviceGoalSource(text) ||
      !reading || reading.version !== "commerce-semantic-1.0.0" ||
      reading.operation !== "ASK_FACT" ||
      !["customer_guidance", "ask_for_advice"].includes(reading.intent) ||
      !Number.isFinite(reading.confidence) || reading.confidence < 0.90 ||
      reading.ambiguity.is_ambiguous || reading.customer_correction || reading.additive ||
      reading.entities.length || reading.referents.length || reading.customer_facts?.length ||
      reading.requested_facts.length || reading.explicit_negations.length ||
      reading.transaction_state !== "none" || reading.payment_state !== "none" ||
      reading.booking_state !== "none" || reading.fulfillment_state !== "none" ||
      reading.demands?.length !== 1) return false;
  const demand = reading.demands[0];
  if (demand.source_type !== "general" || demand.ambiguity.is_ambiguous ||
      demand.customer_correction || demand.explicit_negations.length ||
      demand.requested_facts.length || Object.keys(demand.constraints).length ||
      normalize(demand.source_quote) !== text ||
      demand.subject_refs.some(ref => !matchesReferenceLabel(text, ref)) ||
      isReadOnlyMemoryOrCurrentStateRecall(text, reading)) return false;
  const decision = resolveCustomerRequestDecision(text, reading);
  return decision.kind === "guidance" && !decision.merchant_request &&
    !decision.continuation && decision.semantic_demands?.length === 1 &&
    decision.semantic_demands[0].source_type === "general";
}

/** Shared authority for initial advice-goal persistence. A supplied structured
 * demand must satisfy its source-bound contract; legacy speech grammar can
 * interpret only a sparse frame, never override a rejected structured demand.
 * This grants context intent only, not an entity or transaction authority. */
export function acceptsInitialAdviceGoalReading(
  source: Parameters<typeof hasSourceBoundCurrentAdviceGoal>[0],
  reading: CommerceSemanticFrame,
): boolean {
  return reading.demands?.length
    ? hasSourceBoundCurrentAdviceGoal(source, reading)
    : isSourceOwnedActiveAdviceGoal(source.text);
}

/**
 * Shared READ_ONLY_MEMORY_OR_CURRENT_STATE_RECALL contract. The quantity must
 * be asked for or recalled; a declared count in another clause is only context.
 * Explicit SET/ADD/CANCEL language remains outside this class.
 */
export function isReadOnlyMemoryOrCurrentStateRecall(
  question: string,
  semantic?: { operation?: string | null; requested_facts?: string[] | null } | null,
): boolean {
  const text = clean(question);
  if (!text || explicitCustomerMutation(text)) return false;
  if(semantic?.operation==="ASK_FACT" && isSourceOwnedActiveAdviceGoal(text))return false;
  const requested = (semantic?.requested_facts ?? []).join(" ");
  const semanticRead = ["ASK_FACT", "NO_STATE_CHANGE"].includes(String(semantic?.operation ?? ""));
  const semanticQuantityFact = semanticRead && /(?:quantity|current_quantity)/i.test(requested);
  const recallLanguage = /(?:記唔記得|记不记得|記得嗎|记得吗|仲記得|还记得|還記得|頭先|头先|之前最後|之前最后|最後話|最后说|提我|提醒我|do you remember|remind me|settled on|have now)/i.test(text);
  const interrogative = /[?？]|呢\s*$|嗎\s*$|吗\s*$|(?:幾多|几多|多少|how many|what quantity|what.*(?:have|settled))/i.test(text);
  const deicticQuantity = recallLanguage &&
    /(?:嗰|那|這|这|呢)\s*(?:件|個|个|部|台|套)/i.test(text);
  const dimensionMeasurement = parseCommerceDimensionMeasurement(text);
  const explicitQuantityFact = semanticQuantityFact ||
    /(?:數量|数量|quantity|how many|幾多|几多|多少)/i.test(text) ||
    /(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:件|個|个|部|台|份|位|張|张|套|間|间|晚).{0,20}?(?:定|還是|还是|or)\s*(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:件|個|个|部|台|份|位|張|张|套|間|间|晚)/i.test(text);
  // A product article followed by a dimension (for example, "一部598mm")
  // is not a quantity fact. It remains available to attribute-compatible
  // entity/constraint routing instead of inheriting a known quantity.
  // A count plus an unrelated question mark is not a recall target either.
  // Preserve actual quantity questions, alternatives and historical recalls;
  // do not infer an advice goal or create a customer entity from this boundary.
  const quantity = (!dimensionMeasurement || explicitQuantityFact) &&
    (quantityRecallTarget(text) || deicticQuantity ||
      semanticQuantityFact) && (explicitQuantityFact || recallLanguage);
  const status = /(?:狀態|状态|status|係咪取消|是否取消|仲要|仍然要|still active|cancelled|canceled)/i.test(text) ||
    /(?:status|current_state)/i.test(requested);
  const currentAttribute = isDeliveryScheduleCurrentFactQuery(text) ||
    /(?:地址|address|收貨人|收货人|recipient|電話|电话|phone|contact|匹數|匹数|幾匹|几匹|horsepower|\bhp\b|舊機|旧机).*(?:[?？]|呢\s*$)|(?:address|recipient|recipient_phone|preferred_date|horsepower|old_machine_removal_count)/i.test(`${text} ${requested}`);
  return (semanticRead || recallLanguage || interrogative) &&
    (quantity || status || currentAttribute) &&
    (recallLanguage || interrogative);
}

// A negative lookup instruction is not a request for merchant evidence. Keep
// one grammar for clause removal and routing so ordinary wording variants do
// not disagree. This never grants provider/KB admission.
const EXCLUDED_LOOKUP = /(?:唔查|唔使查|唔需要查|不要查|不查|不用查|不需要查|不需查|無需查|无需查|毋須查|毋须查|do not (?:look up|check|query)|don't (?:look up|check|query)|without (?:looking up|checking|querying)|no (?:lookup|lookups))/i;
// A declined factual deliverable need not repeat the lookup verb. Restrict
// this to a clause-leading refusal and the existing factual vocabulary; this
// projection never removes the original customer turn from the state writer.
const DECLINED_FACT_DETAILS = /^\s*(?:不需要|無需|无需|不用|毋須|毋须|(?:I|we)\s+(?:do not|don't)\s+need|no need for)\s*/i;

/** A question asking for the currently retained requirements supplies no new fact. */
export function withoutExcludedLookups(question: string): string {
  // Only discard an explicit instruction NOT to perform a lookup. A negative
  // customer fact and an actual question about a negative condition remain data.
  return question.split(/[，,。?？;；\n]|\bbut\b|但(?:係|是)?|\band(?=\s+(?:check|query|look up)\b)|同埋(?=查)/i).filter(clause => {
    const excluded = EXCLUDED_LOOKUP.exec(clause) ??
      (MERCHANT_FACT_REQUEST.test(clause) ? DECLINED_FACT_DETAILS.exec(clause) : null);
    if (!excluded) return true;
    // Never erase an affirmative request that shares the negative clause.
    // E.g. "do not check models and check stock" still needs merchant evidence.
    const before = clause.slice(0, excluded.index);
    const after = clause.slice(excluded.index + excluded[0].length);
    const affirmative = /(?:取消|暫緩|暂缓|先擺低|先放低|推薦|推荐|現貨|现货|你[哋們们]?有)|(?:請|请|及|並|并|再|也|亦|同埋).{0,4}(?:查|報價|报价)|\b(?:cancel|defer|pause|hold off|recommend|check|query|look up)\b/i;
    return affirmative.test(before) || affirmative.test(after);
  }).join("; ");
}

/** Whole-turn syntax proof, never a keyword intent override. Named targets
 * must be supplied by the caller's existing scoped state/referent resolver.
 * Unknown wording stays on the ordinary Semantic path, with the full turn. */
export function hasRequirementsRecapCue(question: string): boolean {
  return /\b(?:recap|summary|summari[sz]e)\b|總結|总结|整理|講返|讲返/i.test(question);
}
export function isCurrentRequirementsRecap(
  question: string,
  retainedTargets: readonly string[] = [],
  acceptedSemanticTarget?: (sourcePhrase: string) => boolean,
): boolean {
  if (typeof question !== "string" || question.length > 2400) return false;
  let text = question.normalize("NFKC").trim();
  if (!text || text.length > 2400 || /["“”「」『』`\n]/u.test(text)) return false;
  // A leading reply-language instruction is presentation, not an additional
  // customer-state request. Consume one complete clause only, with one literal
  // language designator, then verify the entire remaining recap as before.
  // Keep the original source text everywhere else; no suffix or action clause
  // is discarded and no proposed fact/transaction gains authority here.
  text = text.replace(/^(?:(?:please\s+)?(?:reply|respond|answer)\s+in\s+\p{L}{2,24}\s*[.:：。]|(?:請|请)?用\p{L}{2,24}(?:回覆|回复|回答)\s*[.:：。])\s*/iu, "");
  // Consume only presentation/negative-mutation modifiers of a recap. No
  // arbitrary suffix is thrown away; each remaining clause must be understood.
  text = text.replace(/(?:[。.;；,，]\s*)?(?:只用我提供過嘅資料|只覆述我自己的資料|不要新增或更改任何要求|(?:唔查|唔好查|不要查)(?:商家政策|外部資料|外部资料))[。.;；,，]?$/u, "").trim();
  text = text.replace(/(?:[。.;；,，]\s*)?(?:只用我提供過嘅資料|只覆述我自己的資料)[。.;；,，]?$/u, "").trim();
  text = text.replace(/(?:[,，;；]\s*)?(?:先|暫時|暂时)?(?:唔使|唔好|不要|不用)查(?:產品|产品|外部資料|外部资料)[。.]?$/u, "").trim();
  text = text.replace(/\s+without (?:looking up|checking|querying) (?:products?|merchant (?:data|policies)|external (?:data|information))[.!]?$/i, "").trim();
  // A bounded list of retained field concepts is a projection, not a new demand.
  const fields = "(?:商品數量|商品數目|人手|同事人數|市場|服務市場|App需要|是否要App|(?:客廳|客厅|房間|房间)?(?:面積|面积)|預算|预算|優先需求|优先需求)";
  text = text.replace(new RegExp("(?:[:：]|[,，]列出|[,，]同我最新更正嘅)" + fields + "(?:(?:[、,，](?:以及)?|同|及|以及)" + fields + ")*[。.]?$", "u"), "");
  text = text.replace(/[。.!?？！]+$/u, "").trim().replace(/\s+/g, " ");
  if (!text || /[;；。!?？！]|\b(?:and|but|then|also|if|unless|not|don't)\b|(?:再介紹|再介绍|同埋|唔使|唔好|不要|不用|如果|若|取消|更正|暫緩|暂缓)/i.test(text)) return false;
  const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  // Only the already source/scope-verified referent consumer supplies this
  // optional predicate. It sees the literal grammar target; it cannot bypass
  // the whole-turn action, compound-demand or quoted-instruction exclusions.
  const bound = (s: string) => retainedTargets.some(t => norm(t) === norm(s)) ||
    acceptedSemanticTarget?.(s) === true;
  const globalTarget = /^(?:(?:my|our|the) )?(?:(?:current|latest|recorded) )?(?:requirements?|requests?|needs|setup)$|^(?:everything|where we are now|what we have agreed so far)$/i;
  const zhTarget = /^(?:(?:我(?:哋|們|们)?)(?:而家|目前|之前)?(?:嘅|的)?|(?:呢張|這張|这张)對話嘅|同票)?(?:(?:目前|而家|最新|之前|已記錄的|已记录的|已說過的|已说过的))*?(?:要求|需求|需要|個情況|个情况)$/u;
  const projectedState = new RegExp("^(?:(?:同一張|這張|呢張|这张)(?:票|對話|对话))(?:的|嘅|目前記低的|目前记录的)(?:最新)?" + fields + "(?:(?:[、,，]|和|同|及|以及)" + fields + ")*$", "u");
  const target = (s: string) => projectedState.test(s) || globalTarget.test(s) || zhTarget.test(s) || bound(s) || bound(s.replace(/^(?:the|my|our) /i, "")) ||
    bound(s.replace(/^(?:the|my|our) /i, "").replace(/ (?:booking|plan)$/i, "").replace(/\s*預約$/u, ""));
  if (/^(?:please )?give me (?:a )?(?:short |quick )?(?:English )?(?:summary|recap)$/i.test(text)) return true;
  const imperative = text.match(/^(?:(?:please|can you|could you) )?(?:recap|summari[sz]e) (.+?)(?: in English| in this (?:ticket|conversation))?$/i) ||
    text.match(/^(?:give me (?:a )?(?:quick )?)?(?:recap|summary) of (.+)$/i) ||
    text.match(/^(.+) recap$/i) ||
    text.match(/^(?:(?:請|请)(?:替我)?|幫我|帮我|可唔可以(?:用廣東話兩句)?)?(?:總結|总结|整理返|整理|講返|讲返)(?:一下)?(.+)$/u);
  if (imperative && target(imperative[1].trim())) return true;
  const inquiry = text.match(/^what (?:are|is) (.+)$/i) || text.match(/^(.+?)(?:係點|系点|記錄咗咩|记录了什么)$/u);
  if (inquiry && target(inquiry[1])) return true;
  // Scoped requirements may use the existing entity vocabulary, never a new
  // product noun whitelist. The entire middle phrase must resolve.
  const scoped = text.match(/^(?:what are|can you recap) (?:my|our)(?: current)? (.+) requirements$/i) || text.match(/^(?:而家)?我(.+)要求係點$/u);
  if (scoped && bound(scoped[1])) return true;
  if (/^(?:請|请)?(?:分開|分开|分別|分别)(?:說明|说明)(?:香港|台灣|台湾)(?:目前|現在|现在)交易(?:與|与|及)(?:香港|台灣|台湾)(?:未來|未来)(?:討論|讨论)$/u.test(text)) return true;
  return /^(?:what do I currently have noted|remind me what we have agreed so far|而家我有咩記低|而家記低咗啲咩)$/i.test(text);
}

/** General decision support is not a request for current merchant evidence.
 * A validated frame is required, but its free-form intent label is not lookup
 * authority. The customer's speech act must independently request general
 * guidance and must not ask for current merchant facts. */
const MERCHANT_FACT_REQUEST = /\b(?:prices?|pricing|cost|stock|warranty|policy|specifications?|specs|availability|recommend.*(?:products?|options?))\b|售價|售价|報價|报价|價錢|价钱|幾錢|几钱|庫存|库存|保養|保养|政策|規格|规格|推薦|推荐|現貨|现货|你[哋們们]?有|你[哋們们]?嘅/i;
function customerPriorityOnly(clause:string):boolean {
  const ranking = /(?:比|多過|多于|多於).{0,36}(?:更|較|较)?(?:重要|優先|优先)|\b(?:matters? more than|more important than|prioriti[sz]e.{0,36}over|prefer.{0,36}over)\b/i.test(clause);
  const merchantRequest = /(?:請|请|查|幾錢|几钱|多少|最新|現時|现时|目前|你[哋們们]?|店[舖铺家])|\b(?:check|query|look up|recommend|what|how much|current|latest|your|merchant|store)\b/i.test(clause);
  return ranking && !merchantRequest;
}
function guidanceSpeechAct(question: string, semantic: {
  intent: string; confidence: number; requested_facts: string[];
  ambiguity: { is_ambiguous: boolean };
} | null, allowDemandCriteria = false): boolean {
  if (!semantic || semantic.confidence < 0.62) return false;
  const lookupText = withoutExcludedLookups(clean(question));
  // A customer's explicit priority ranking is not an assertion/request for a
  // merchant price. Keep affirmative/current merchant requests even when they
  // share a clause with that ranking. This is speech-act scope, not an item or
  // industry phrase allowlist, and never supplies KB or provider authority.
  let text = lookupText.split(/[.!！;；，,。?？\n]|\bbut\b|但(?:係|是)?/i).filter(clause => {
    return !customerPriorityOnly(clause);
  }).join("; ");
  // Asking which specifications to compare requests decision criteria, not
  // values from a merchant catalogue. Mask only that bounded speech act;
  // additional specification/price/stock requests still require evidence.
  // A criterion is an object of comparison/advice, not a requested catalogue
  // value. Scope this grammar to the criterion phrase, never an entire turn.
  let specificationCriteria = false;
  text = text.replace(/(?:一般|通用)(?:的|嘅)?(?:規格|规格)(?:比較|比较|取捨|取舍|建議|建议)|\b(?:general|generic)\s+(?:specification|spec)\s+(?:comparison|criteria|guidance)\b/giu, () => { specificationCriteria=true; return "selection criteria"; });
  text = text.replace(
    /(?:比較|比较|考慮|考虑|留意)(?:哪些|甚麼|什么|邊啲|边啲|咩)(?:規格|规格)|(?:應|应|該|该|要)(?:先)?(?:比較|比较|考慮|考虑)(?:的|嘅)?(?:規格|规格)|\b(?:which|what)\s+(?:specifications?|specs)\s+(?:should|could|do)\s+(?:I|we)\s+(?:compare|consider|prioriti[sz]e|evaluate)\b/giu,
    match => {
      specificationCriteria = true;
      return match.replace(/規格|规格|\b(?:specifications?|specs)\b/giu, "selection criteria");
    },
  );
  if (MERCHANT_FACT_REQUEST.test(text)) return false;
  // Selection is a speech act across products, services and rentals, not an
  // appliance keyword or an old answer. Merchant evidence still wins above.
  // An imperative request to compare *decision criteria* need not contain a
  // question word ("how" / "點樣"). This covers ordinary multilingual guidance
  // speech acts, not any particular industry or item. The merchant-evidence
  // exclusion above still wins, including on compound turns.
  const imperativeComparison = /(?:請|请|幫我|帮我|麻煩|麻烦|按(?:照)?|依(?:照)?|根據|根据).{0,96}?(?:比較|比较|取捨|取舍|衡量|評估|评估|分析|排序|compare|prioriti[sz]e|evaluate|weigh)/iu.test(text) ||
    /\b(?:please|can you|could you|help me|based on|according to)\b.{0,96}\b(?:compare|prioriti[sz]e|evaluate|weigh|balance)\b/iu.test(text);
  const deferrableDecision = /(?:哪些|哪啲|邊啲|边啲|甚麼|什么|咩).{0,36}?(?:可(?:以)?|應該|应该|值得)?.{0,16}?(?:暫緩|暂缓|延後|延后|稍後|稍后|唔使|不用|不必|先不)|\b(?:which|what).{0,48}?(?:can|could|should).{0,20}?(?:wait|defer|postpone|skip)\b/iu.test(text);
  // A general ordering question can say "which one first / which can wait"
  // without using a compare verb or a model-specific noun. This is an
  // advisory speech act across industries, NOT permission to assert merchant
  // specifications, policy, prices or stock. MERCHANT_FACT_REQUEST above
  // still wins on affirmative evidence requests, including mixed turns.
  const priorityTradeoffQuestion =
    /(?:邊|边|哪)(?:一)?(?:樣|样|項|项|個|个|啲|些|種|种|類|类|方面|部分).{0,48}?(?:優先|优先|重要|先(?:升級|升级|做|處理|处理|選|选)|暫緩|暂缓|延後|延后|唔(?:使|要).{0,12}(?:升級|升级|做)|不(?:用|必).{0,12}(?:升級|升级|做))/iu.test(text) ||
    /\b(?:which|what)\b.{0,64}\b(?:prioriti[sz]e|upgrade first|do first|can wait|could wait|defer|postpone|hold off)\b/iu.test(text);
  // Preserve source-quoted requests for criteria without requiring a question
  // mark or a specific industry; merchant-fact exclusion above still wins.
  const requestedCriteria = allowDemandCriteria && /\b(?:help(?:\s+me)?(?:\s+to)?\s+(?:choose|select|compare)|(?:explain|discuss|compare|consider)\s+(?:the\s+)?(?:general\s+)?(?:selection|decision)\s+(?:criteria|considerations|trade[ -]?offs))\b/iu.test(text);
  const selectionQuestion = requestedCriteria || specificationCriteria || imperativeComparison || deferrableDecision || priorityTradeoffQuestion || /(?:點(?:樣)?|怎(?:樣|么)|如何).{0,6}(?:揀|選|选|比較|比较|考慮|考虑|取捨|取舍|準備|准备)|(?:從|从|按|依).{0,8}(?:哪些|甚麼|什么|咩).{0,8}(?:方面|因素|條件|条件).{0,8}(?:比較|比较|選|选)|\b(?:how|what).{0,32}(?:choose|select|compare|pick|prioriti[sz]e|balance|weigh|evaluate|assess|prepare|measure)\b/iu.test(text);
  if (!selectionQuestion && !/(?:取捨|取舍|選購|选购|選機|选机|應(?:該)?(?:準備|補充|考虑|考慮)|應該考慮|应该考虑|先問|先问)|(?:現場|现场|量度|量測|量测|測量|测量).{0,24}(?:應|应|要|先).{0,8}(?:記低|记低|記錄|记录|留意|注意|準備|准备|量度|量測|量测)|\b(?:trade[ -]?offs?|selection criteria|what.*(?:ask|prepare|measure)|how.*(?:choose|select))\b/i.test(text)) return false;
  // Requested targets and free labels describe a model interpretation, not
  // merchant authority. The bounded customer speech act above owns this
  // decision. Ambiguity constrains state binding and recommendations, not the
  // ability to explain general trade-offs or ask for a genuinely missing fact.
  return true;
}

export type CustomerRequestDecision = {
  kind: "guidance" | "merchant_facts" | "mixed" | "other";
  continuation: boolean;
  general_request: string | null;
  merchant_request: string | null;
  latest_requirements: string;
  /** Source-validated semantic scope; this does not authorize evidence reads. */
  semantic_demands?: CommerceSemanticDemand[];
  excluded_lookup_quotes?: string[];
  /** Source-covered declarations in an independent mixed read; not write authority. */
  customer_requirement_quotes?: string[];
  /** A read proposal, never authority for a quantity value. */
  customer_quantity_recall_request?: string;
};
type RequestHistory = {id?:string|null;role:string;content:string;metadata?:unknown;created_at?:string|null};
/** One source-bound decision for the writer, planner, query and generation.
 * The model proposes meaning; actual current speech and bounded clarification
 * context decide whether any external claims are requested. No part grants KB
 * authority, payment admission, transaction completion or state-write rights. */
export function resolveCustomerRequestDecision(question:string, semantic: {
  intent:string;confidence:number;requested_facts:string[];ambiguity:{is_ambiguous:boolean};
  operation?:string;additive?:boolean;entities?:Array<{model?:string|null}>;customer_facts?:unknown[];
  demands?:CommerceSemanticDemand[];
} | null, history:RequestHistory[]=[], structuredMixedRecallQuote?:string,
  admittedEmptyReadonlyFrame=false):CustomerRequestDecision {
  const text=clean(question);
  const empty:CustomerRequestDecision={kind:"other",continuation:false,general_request:null,merchant_request:null,latest_requirements:text};
  if(!semantic || semantic.confidence<0.62)return empty;
  // Server-only decision input from the existing verified read-only admission.
  // An accepted, empty no-action Reading must not be promoted to a merchant
  // request by the old raw-language fallback. No general-demand envelope
  // is admitted here; every other call retains the original resolver.
  if (admittedEmptyReadonlyFrame === true &&
      semantic.intent === "other" && semantic.operation === "NO_STATE_CHANGE" &&
      semantic.confidence >= .72 && !semantic.ambiguity.is_ambiguous &&
      Array.isArray(semantic.demands) && semantic.demands.length === 0 &&
      !semantic.requested_facts.length && !semantic.customer_facts?.length &&
      !semantic.entities?.length && !semantic.additive)
    return {...empty,semantic_demands:[]};
  if (semantic.demands?.length) {
    // The provider has already decomposed meaning. Validate source ownership
    // and explicit refusal here, rather than replacing unfamiliar demand
    // wording with a second product/guidance keyword interpretation.
    const normalize = (value:string) => value.normalize("NFKC").replace(/\s+/gu," ").trim().toLowerCase();
    const demands = semantic.demands.filter(demand => clean(demand.source_quote) &&
      normalize(text).includes(normalize(demand.source_quote)));
    const excluded = demands.filter(demand => {
      if (!["product","policy","unknown"].includes(demand.source_type)) return false;
      const quote = clean(demand.source_quote);
      if (!withoutExcludedLookups(quote).trim()) return true;
      const lookupText = (value:string) => normalize(withoutExcludedLookups(value)
        .replace(/[.!！。?？;；，,]+/gu," "));
      // Quoting only "price" from "do not check price" cannot remove the
      // customer's control instruction. Locate the quote in the permitted
      // lookup projection as well as in the original source.
      if (!lookupText(text).includes(lookupText(quote))) return true;
      const refusal = /^\s*(?:不要|唔要|不想知道|(?:I\s+)?(?:do not|don't) want)\s*/iu.exec(quote);
      if (!refusal) return false;
      let object = quote.slice(refusal[0].length).replace(/[?？.!！。;；]+$/gu, "").trim();
      for (const ref of demand.subject_refs) if (ref && normalize(object).includes(normalize(ref))) {
        const escaped = ref.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
        object = object.replace(new RegExp(escaped,"giu"), " ").trim();
      }
      const facet = MERCHANT_FACT_REQUEST.exec(object);
      // A field-only refusal is different from a negative product condition
      // such as "don't want a noisy product; what options are available?".
      return !!facet && object.replace(facet[0], "").trim() === "";
    });
    // Typed recall has its own pre-projection reader (partition, temporal,
    // identity). Only an unclassified, subject-free multi-field recall
    // needs protection from the fallback merchant promotion below.
    // This changes no accepted frame and authorizes neither a fact nor a write.
    const only=semantic.demands.length===1 && demands.length===1 ? demands[0] : undefined;
    if (only && only.source_type==="general" && !excluded.length &&
        semantic.confidence>=.72 && !semantic.ambiguity.is_ambiguous &&
        !only.ambiguity.is_ambiguous && !only.customer_correction && !semantic.additive &&
        !only.explicit_negations.length && !semantic.customer_facts?.length &&
        normalize(only.source_quote)===normalize(text) && !classifyHandoffIntent(text).explicit_request &&
        (semantic.operation==="ASK_FACT" || semantic.operation==="NO_STATE_CHANGE") &&
        semantic.intent==="unknown" &&
        only.requested_facts.length>1 && !only.subject_refs.length &&
        !MERCHANT_FACT_REQUEST.test(text) && isReadOnlyMemoryOrCurrentStateRecall(text,semantic)) {
      return {...empty,semantic_demands:[only]};
    }
    const priorGuidance=history.slice(0,12).some(row=>row.role==="assistant" &&
      (row.metadata as Record<string,unknown>|undefined)?.response_route==="customer_guidance");
    const customerContinuation=priorGuidance && semantic.operation==="UPDATE_ITEM" &&
      !semantic.ambiguity.is_ambiguous && Boolean(semantic.customer_facts?.length) && !semantic.additive;
    // Preserve an independent customer recall alongside a merchant demand.
    // This proposal selects the existing recall reader, not a fact value.
    const remaining = demands.filter(demand=>!excluded.includes(demand));
    const recallDemand = remaining.length===2 && semantic.operation==="ASK_FACT" &&
      semantic.confidence>=0.72 && !semantic.ambiguity.is_ambiguous &&
      !semantic.additive && !semantic.customer_facts?.length &&
      remaining.some(d=>["product","policy","unknown"].includes(d.source_type) &&
        !d.ambiguity.is_ambiguous && !d.customer_correction)
      ? remaining.find(d=>{
          const q=clean(d.source_quote);
          const other=remaining.find(x=>x!==d);
          const qn=normalize(q), on=normalize(other?.source_quote??"");
          return d.source_type==="general" && !d.ambiguity.is_ambiguous &&
            !d.customer_correction && !d.explicit_negations.length &&
            d.requested_facts.length===1 && ["quantity","current_quantity"].includes(d.requested_facts[0]) &&
            !!on && !qn.includes(on) && !on.includes(qn) &&
            !MERCHANT_FACT_REQUEST.test(q) &&
            !/\b(?:orders?|payments?|refunds?|bookings?|reservations?|entitlements?|transactions?|invoices?|quotations?|stock|inventor(?:y|ies)|your)\b|訂單|订单|付款|退款|預約|预约|預訂|预订|權益|权益|交易|發票|发票|報價單|报价单|貨存|货存|你[哋們们]/iu.test(q) &&
            (structuredMixedRecallQuote!==undefined
              ? normalize(structuredMixedRecallQuote)===qn
              : semantic.intent==="mixed_customer_and_merchant_facts" && d.subject_refs.length>0 ||
                literalFactualSubject(q,d.subject_refs)!==null) &&
            isReadOnlyMemoryOrCurrentStateRecall(q,{operation:"ASK_FACT",requested_facts:d.requested_facts});
        }) : undefined;
    const scope=sourceBoundCustomerRequirementScope(text,semantic);
    // Pure ADD continues through the original verified writer/ACK admission.
    // Only an independently source-covered mixed request preserves declarations here.
    const declarations=new Set(scope.mixed&&!excluded.length?scope.quotes:[]);
    const active = remaining.map(demand=>{
      if(demand.source_type!=="general" || demand===recallDemand || declarations.has(demand.source_quote))return demand;
      // Source ownership, not an industry/feature name allowlist. Only genuine
      // decision criteria or an already-bound customer clarification admit a
      // no-KB route. Unproven business/how-to/company facts remain lookup needs.
      const merchantOwned=/\byour\b|貴(?:公司|店|平台)|贵(?:公司|店|平台)|你(?:哋|們|们)(?:的|嘅)?|你(?:的|嘅)/iu.test(demand.source_quote);
      const explicitNoLookup=!withoutExcludedLookups(demand.source_quote).trim();
      const general=guidanceSpeechAct(demand.source_quote,semantic,true) || customerContinuation;
      if(explicitNoLookup || general && !merchantOwned)return demand;
      return {...demand,source_type:"unknown" as const,question:demand.source_quote,
        requested_facts:demand.requested_facts.length?demand.requested_facts:["published_information"]};
    });
    const kb = active.filter(demand => ["product","policy","unknown"].includes(demand.source_type));
    const general = active.filter(demand => demand.source_type === "general");
    const transactions = active.filter(demand => demand.source_type === "transaction");
    // A human request remains control, never a side effect of interpreting a
    // KB clause. Existing caller handoff precedence still owns its execution.
    const handoff = classifyHandoffIntent(text).explicit_request;
    const kind: CustomerRequestDecision["kind"] = handoff ? "other" : kb.length
      ? general.length || transactions.length ? "mixed" : "merchant_facts"
      : general.length && !transactions.length ? "guidance" : "other";
    return {...empty, kind, semantic_demands: active,
      ...(kind==="mixed" && recallDemand ? {customer_quantity_recall_request:recallDemand.source_quote} : {}),
      excluded_lookup_quotes: excluded.map(demand => demand.source_quote),
      ...(declarations.size?{customer_requirement_quotes:[...declarations]}:{}),
      general_request: general.length ? general.map(demand => demand.source_quote).join("; ") : null,
      merchant_request: kb.length ? kb.map(demand => demand.source_quote).join("; ") : null};
  }
  const bounded=history.slice(0,12);
  const lastAssistant=bounded.find(row=>row.role==="assistant");
  const priorCustomer=bounded.find(row=>["visitor","user","customer"].includes(row.role) && clean(row.content)!==text);
  const metadata=lastAssistant?.metadata as Record<string,unknown>|undefined;
  // A brief factual correction may follow an unrelated KB/product response.
  // Search the bounded customer-owned history rather than trusting only the
  // very last Assistant or the first earlier Visitor as the conversation topic.
  const priorGuidance=metadata?.response_route==="customer_guidance" ||
    bounded.some(row => ["visitor","user","customer"].includes(row.role) &&
      clean(row.content)!==text && guidanceSpeechAct(row.content,semantic));
  const clarification=Boolean(lastAssistant && /[?？]/.test(lastAssistant.content) && priorGuidance);
  const transactional=["RESERVE","REQUEST_QUOTE","CONFIRM","CANCEL_ITEM","REMOVE_ITEM","DEFER"].includes(semantic.operation ?? "") || semantic.additive===true;
  // A direct answer need not repeat "answer" or "correction". The existing
  // guidance question plus a validated customer-owned update provides context;
  // actual merchant speech acts are still independently scoped below.
  const contextAnswer=!semantic.ambiguity.is_ambiguous && semantic.requested_facts.length===0 &&
    (semantic.intent==="customer_guidance" || Boolean(semantic.customer_facts?.length));
  const customerUpdateContinuation=priorGuidance && semantic.operation==="UPDATE_ITEM" &&
    semantic.intent==="customer_guidance" && Boolean(semantic.customer_facts?.length) && contextAnswer;
  // A validated UPDATE_ITEM can change customer-owned usage/preferences without
  // naming any product and without a new question. Do not let an unrelated
  // historical entity or the model's free-form intent label erase this scope.
  // Explicit merchant claims/transaction intents still take precedence below.
  const factualCorrectionContinuation=priorGuidance && !transactional &&
    !semantic.ambiguity.is_ambiguous && semantic.operation==="UPDATE_ITEM" &&
    Boolean(semantic.customer_facts?.length) &&
    /(?:更正|再改|改為|改为|其實|其实|而家|現在|现在|actually|correction|instead|change(?:d)?\s+to)/i.test(text) &&
    !semantic.entities?.some(e => e.model && text.includes(e.model)) &&
    !MERCHANT_FACT_REQUEST.test(withoutExcludedLookups(text));
  const continuation=(clarification || customerUpdateContinuation || factualCorrectionContinuation) && !transactional &&
    (contextAnswer || /(?:答|剛才|刚才|頭先|头先|更正|改為|改为)|\b(?:answer|correction|actually|instead|as requested)\b/i.test(text));
  const clauses=withoutExcludedLookups(text).split(/[;；。!?！？]|\b(?:and|but)\b|(?:同埋|並且|并且)/i).map(s=>s.trim()).filter(Boolean);
  const general=clauses.filter(clause=>guidanceSpeechAct(clause,semantic));
  const wholeGeneral=guidanceSpeechAct(text,semantic);
  // The old bounded grammar distinguishes a criteria phrase from merchant
  // claims. A free-form requested_facts label alone is never a merchant claim.
  const merchant=clauses.filter(clause=>{
    if(customerPriorityOnly(clause))return false;
    const generalClause=guidanceSpeechAct(clause,semantic);
    // A declarative correction may locate a prior subject elsewhere, but does
    // not itself ask for a merchant fact. Require an actual factual speech act.
    const scopedFact=semantic.requested_facts.length>0 && (
      semantic.entities?.some(e=>e.model && clause.includes(e.model)) ||
      /\b(?:your|this plan|that plan|this model|that model)\b|你[哋們们]|貴公司|贵公司/i.test(clause) ||
      !generalClause && Boolean(factualSubject(clause,false)));
    return scopedFact || !generalClause && MERCHANT_FACT_REQUEST.test(clause);
  });
  const hasGeneral=wholeGeneral || general.length>0 ||
    (continuation && !merchant.length && !semantic.requested_facts.length);
  const kind=hasGeneral ? merchant.length ? "mixed" : "guidance" : merchant.length ? "merchant_facts" : "other";
  return {kind,continuation,general_request:hasGeneral ? (general.length?general.join("; "):text) : null,
    merchant_request:merchant.length?merchant.join("; "):null,latest_requirements:text};
}
export function isCustomerGuidanceRequest(question:string,semantic:{intent:string;confidence:number;requested_facts:string[];ambiguity:{is_ambiguous:boolean}}|null):boolean {
  return resolveCustomerRequestDecision(question,semantic).kind==="guidance";
}
/** Reconcile only interpretation of a clarification, never erase a real delta.
 * Empty ADD_ITEM is not a new transaction. Resolved existing references retain
 * UPDATE_ITEM; genuinely additive/new entities and all lifecycle writers stay. */
export function applyCustomerRequestDecision(frame:CommerceSemanticFrame,decision:CustomerRequestDecision):CommerceSemanticFrame {
  if (decision.semantic_demands) {
    return {...frame, demands: decision.semantic_demands,
      requested_facts: decision.kind === "guidance" ? [] : [...new Set(decision.semantic_demands.flatMap(demand => demand.requested_facts))],
      explicit_negations: [...new Set([...frame.explicit_negations, ...(decision.excluded_lookup_quotes ?? [])])],
      ...(decision.kind === "guidance" ? {intent: "customer_guidance"} : {})};
  }
  if(decision.kind!=="guidance")return frame;
  return {...frame,intent:"customer_guidance",requested_facts:[],
    ...(decision.continuation && frame.operation==="ADD_ITEM" && !frame.entities.length && !frame.customer_facts?.length && !frame.additive ? {operation:"NO_STATE_CHANGE" as const} : {})};
}

/**
 * READ_ONLY_CURRENT_STATE_AGGREGATE_QUERY covers questions about the already
 * recorded set of technician/professional checks. A count/list mention is a
 * fact target, not authority to add, cancel, or otherwise rewrite a check.
 */
export function isReadOnlyCurrentStateAggregateQuery(
  question: string,
  semantic?: { operation?: string | null; requested_facts?: string[] | null } | null,
): boolean {
  const text = clean(question);
  if (!text || explicitCustomerMutation(text)) return false;
  const requested = (semantic?.requested_facts ?? []).join(" ");
  const semanticRead = ["ASK_FACT", "NO_STATE_CHANGE"].includes(String(semantic?.operation ?? ""));
  const technicianDomain = /(?:師傅|师傅|技師|技师|專業人員|专业人员|technician|professional|site\s*(?:check|survey)|onsite\s*(?:check|survey)|上門(?:確認|检查|檢查)|上门(?:确认|检查))/i.test(text) ||
    /(?:pending\s+(?:checks?|items?)|(?:checks?|items?)\s+(?:are\s+)?still\s+pending)/i.test(text) ||
    /(?:幾多|几多|多少|邊啲|边啲|哪些).{0,20}(?:未確認|未确认|待確認|待确认)/i.test(text) ||
    /(?:pending_(?:technician_)?checks?|professional_confirmation|installation\.pending_checks)/i.test(requested);
  const aggregateOrList = /(?:幾多\s*(?:項|個位|個|个)|几多\s*(?:项|个位|个)|多少\s*(?:項|项|個|个)|仲有\s*(?:幾多|几多|邊啲|边啲)|還有\s*(?:多少|哪些)|还有\s*(?:多少|哪些)|邊啲|边啲|哪些|how many\s+(?:checks?|items?)|which\s+(?:checks?|items?)|what\s+(?:still\s+)?(?:needs?|requires?).{0,24}(?:confirmation|checking)|what\s+is\s+still\s+pending)/i.test(text) ||
    /(?:pending_(?:technician_)?checks?|professional_confirmation)/i.test(requested);
  const interrogative = /[?？]/.test(text) || aggregateOrList;
  return technicianDomain && aggregateOrList && (semanticRead || interrogative);
}

function questionLooksLikeCalculation(question: string): boolean {
  return /(?:加埋|合共|總共幾錢|总共多少钱|一共多少|total|how much.*(?:total|altogether)|calculate|計下|算下|計算|计算)/i.test(
    question,
  );
}

function questionExplicitlyAsksQuantity(question: string): boolean {
  if (/(?:價|价|price|amount|金額|金额|幾錢|几钱|多少錢|多少钱|fee|收費|收费)/i.test(question))
    return false;
  return /(?:數量|数量|quantity|how many|幾多\s*(?:件|個|个|部|台|份|位|張|张|套|間|间|晚)|多少\s*(?:件|個|个|部|台|份|位|張|张|套|間|间|晚)|(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:件|個|个|部|台|份|位|張|张|套|間|间|晚).{0,20}?(?:定|還是|还是|or)\s*(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:件|個|个|部|台|份|位|張|张|套|間|间|晚))/i.test(question) ||
    (isReadOnlyMemoryOrCurrentStateRecall(question) && quantityRecallTarget(question));
}

function inferEntityStatusPath(
  question: string,
  state: ConversationCommerceState,
): { path: string; value: unknown } | null {
  if (!/(?:狀態|状态|status|已取消|取消咗|取消了|仲要|仍然要|still active|cancelled|canceled)/i.test(question)) {
    return null;
  }
  // A status read needs the same customer-owned subject as any other state
  // read. Legacy room/category fragments and the sole stored entity are not
  // evidence that the customer asked about that item. The upstream accepted
  // Reading may instead supply its already verified requested_state_path.
  const matches = state.entities.filter((entity) =>
    entity.provenance.source_type === "customer" &&
    Boolean(entity.provenance.source_message_id?.trim()) &&
    sourceOwnedSubjectLabels(entity)
      .some((label) => label.length >= 2 && label !== entity.entity_id.toLowerCase() && matchesReferenceLabel(question, label))
  );
  if (matches.length !== 1) return null;
  const index = state.entities.indexOf(matches[0]);
  return { path: `entities.${index}.status`, value: matches[0].status };
}

function inferKnownCustomerStatePath(
  question: string,
  state: ConversationCommerceState,
): { path: string; value: unknown } | null {
  if (isDeliveryScheduleCurrentFactQuery(question)) {
    const value = getCommerceStatePath(state, "delivery.preferred_date");
    if (isKnownValue(value)) {
      return { path: "delivery.preferred_date", value };
    }
  }
  const candidates: Array<[RegExp, string]> = [
    [/(?:送貨地址|送货地址|地址|delivery address|address)/i, "delivery.address"],
    [/(?:收貨人電話|收货人电话|recipient phone|contact phone)/i, "delivery.recipient_phone"],
    [/(?:收貨人|收货人|recipient)/i, "delivery.recipient_name"],
    [
      /(?:送貨日期|送货日期|送貨時間|送货时间|delivery date|delivery time|preferred date)/i,
      "delivery.preferred_date",
    ],
    [/(?:order status|訂單狀態|订单状态|落單狀態|下单状态)/i, "conversion.order_status"],
    [/(?:quote status|quotation status|報價狀態|报价状态)/i, "conversion.quotation_status"],
    [/(?:payment status|付款狀態|付款状态)/i, "conversion.payment_status"],
  ];

  for (const [pattern, path] of candidates) {
    if (!pattern.test(question)) continue;
    const value = getCommerceStatePath(state, path);
    if (isKnownValue(value)) return { path, value };
  }

  const entityStatus = inferEntityStatusPath(question, state);
  if (entityStatus) return entityStatus;

  if (questionExplicitlyAsksQuantity(question)) {
    // No-reading compatibility can read a sole existing customer fact; an
    // inactive item, system container or unconfirmed zero is not that fact.
    // This does not infer a new quantity from a noun, classifier or history.
    const active = state.entities.filter(
      (entity) => ["researching", "tentative", "confirmed"].includes(entity.status) &&
        entity.provenance.source_type === "customer" &&
        typeof entity.provenance.source_message_id === "string" && Boolean(entity.provenance.source_message_id.trim()) &&
        entity.attributes.quantity_basis !== "system_default" && typeof entity.quantity === "number" && Number.isFinite(entity.quantity) &&
        (entity.quantity > 0 || entity.quantity === 0 && entity.attributes.quantity_basis === "customer_explicit"),
    );
    if (active.length === 1) {
      return {
        path: `entities.${state.entities.indexOf(active[0])}.quantity`,
        value: active[0].quantity,
      };
    }
  }

  return null;
}

/**
 * Universal authority hierarchy for commerce answers.
 * 1. Explicit/inferred customer-owned state wins when already known.
 * 2. Deterministic arithmetic from supplied terms wins over KB retrieval.
 * 3. Safety/site-sensitive questions require professional confirmation.
 * 4. Current business/product/policy facts require current KB/tool evidence.
 * 5. Otherwise fail safely instead of inventing facts.
 */
export function resolveCommerceAnswerAuthority(
  input: ResolveCommerceAuthorityInput,
): CommerceAuthorityDecision {
  const question = clean(input.question);
  const explicitStatePath = clean(input.requested_state_path ?? "", 300);

  if (explicitStatePath) {
    const known = getCommerceStatePath(input.state, explicitStatePath);
    if (isKnownValue(known)) {
      return {
        authority: "CONVERSATION_STATE",
        reason: "requested_customer_state_is_known",
        known_value: known,
        state_path: explicitStatePath,
      };
    }
  }

  const inferred = inferKnownCustomerStatePath(question, input.state);
  if (inferred) {
    return {
      authority: "CONVERSATION_STATE",
      reason: "customer_state_inferred_and_known",
      known_value: inferred.value,
      state_path: inferred.path,
    };
  }

  if (
    (questionLooksLikeCalculation(question) || (input.calculation_terms?.length ?? 0) > 0) &&
    input.calculation_terms?.length
  ) {
    const calculation = calculateCommerceTerms(input.calculation_terms, input.calculation_currency);
    if (calculation) {
      return {
        authority: "DETERMINISTIC_CALCULATION",
        reason: "calculation_fully_supported_by_known_terms",
        calculation,
      };
    }
  }

  if (input.requires_professional_site_check || input.unsafe_to_remote_confirm) {
    return {
      authority: "SAFE_PROFESSIONAL_CONFIRMATION",
      reason: "remote_confirmation_not_safe_or_not_authoritative",
    };
  }

  if (
    input.requires_current_business_fact ||
    input.requires_current_price_or_stock ||
    input.requires_policy_or_terms ||
    questionLooksLikeCurrentBusinessFact(question)
  ) {
    return {
      authority: "CURRENT_KB_REQUIRED",
      reason: "current_business_fact_requires_authoritative_evidence",
    };
  }

  if (questionLooksLikeCustomerState(question)) {
    return {
      authority: "INSUFFICIENT_INFORMATION",
      reason: "customer_state_question_but_requested_fact_not_resolved",
      state_path: explicitStatePath || null,
    };
  }

  return {
    authority: "INSUFFICIENT_INFORMATION",
    reason: "no_authoritative_source_selected",
  };
}

const REFERENCE_AUTHORITY_RANK: Record<ReferenceAuthorityClass, number> = {
  CANONICAL_TRANSACTION: 500,
  DETERMINISTIC_CALCULATION: 500,
  CURRENT_KB: 400,
  PUBLISHED_KB_SERVICE: 400,
  CUSTOMER_CONTEXT: 300,
  HISTORICAL: 100,
  MODEL_INFERENCE: 0,
};

function boundedStrings(values: unknown, maxItems = 24, maxLength = 160): string[] {
  if (!Array.isArray(values)) return [];
  return [
    ...new Set(
      values
        .filter((value): value is string => typeof value === "string")
        .map((value) => clean(value, maxLength).toLowerCase())
        .filter(Boolean),
    ),
  ].slice(0, maxItems);
}

function referenceCurrentness(candidate: ReferenceEvidenceCandidate): ReferenceEvidenceCurrentness {
  if (candidate.currentness) return candidate.currentness;
  if (candidate.authority_class === "HISTORICAL") return "historical";
  if (candidate.authority_class === "CURRENT_KB") return "current";
  return "unknown";
}

function normalizedPublicationState(candidate: ReferenceEvidenceCandidate): string {
  return clean(candidate.publication_state ?? "", 40).toLowerCase();
}

function isCurrentPublishedReference(candidate: ReferenceEvidenceCandidate): boolean {
  // Explicit original API service-contract authority, not an invented version
  // or currentness assertion. The consumer attaches it only out of band after
  // scoped authenticated RAG admission. Provenance remains unknown/null.
  if(candidate.authority_class==="PUBLISHED_KB_SERVICE")return !!candidate.tenant_id && ["","published","live"].includes(normalizedPublicationState(candidate)) && ["unknown","current"].includes(referenceCurrentness(candidate));
  if (candidate.authority_class !== "CURRENT_KB") return true;
  const publication = normalizedPublicationState(candidate);
  const currentness = referenceCurrentness(candidate);
  return (
    (publication === "" || publication === "published" || publication === "live") &&
    currentness === "current"
  );
}

function overlaps(expected: string[], actual: string[]): boolean {
  if (!expected.length || !actual.length) return true;
  const key = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const actualKeys = new Set(actual.map(key).filter(Boolean));
  return expected.some((value) => actualKeys.has(key(value)));
}

function parseTimestamp(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function finiteOrZero(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function normalizeClaimPart(value: string): string {
  return clean(value, 500).toLowerCase();
}

function normalizedClaims(candidate: ReferenceEvidenceCandidate): Map<string, string> {
  const claims = new Map<string, string>();
  for (const claim of candidate.claims ?? []) {
    const key = normalizeClaimPart(claim?.key ?? "");
    const value = normalizeClaimPart(claim?.value ?? "");
    if (key && value) claims.set(key, value);
  }
  return claims;
}

function hasInternalClaimConflict(candidate: ReferenceEvidenceCandidate): boolean {
  const valuesByKey = new Map<string, Set<string>>();
  for (const claim of candidate.claims ?? []) {
    const key = normalizeClaimPart(claim?.key ?? "");
    const value = normalizeClaimPart(claim?.value ?? "");
    if (!key || !value) continue;
    const values = valuesByKey.get(key) ?? new Set<string>();
    values.add(value);
    valuesByKey.set(key, values);
  }
  return [...valuesByKey.values()].some((values) => values.size > 1);
}

function bindingSpecificity(
  candidate: ReferenceEvidenceCandidate,
  expectedEntities: string[],
  expectedTopics: string[],
  expectedRegion: string,
): number {
  const entities = boundedStrings(candidate.entity_ids);
  const topics = boundedStrings(candidate.topic_ids);
  const regions = boundedStrings(candidate.regions, 12, 80);
  return (
    (expectedEntities.length && entities.length && overlaps(expectedEntities, entities) ? 2 : 0) +
    (expectedTopics.length && topics.length && overlaps(expectedTopics, topics) ? 2 : 0) +
    (expectedRegion && regions.includes(expectedRegion) ? 1 : 0)
  );
}

function comparableAuthorityTuple(
  candidate: ReferenceEvidenceCandidate,
  expectedEntities: string[],
  expectedTopics: string[],
  expectedRegion: string,
): string {
  return [
    REFERENCE_AUTHORITY_RANK[candidate.authority_class],
    bindingSpecificity(candidate, expectedEntities, expectedTopics, expectedRegion),
    finiteOrZero(candidate.source_priority),
    finiteOrZero(candidate.version_rank),
    parseTimestamp(candidate.updated_at),
  ].join(":");
}

function conflictingTopSources(
  candidates: ReferenceEvidenceCandidate[],
  expectedEntities: string[],
  expectedTopics: string[],
  expectedRegion: string,
): string[] {
  if (candidates.length < 1) return [];
  const topTuple = comparableAuthorityTuple(candidates[0], expectedEntities, expectedTopics, expectedRegion);
  const peers = candidates.filter(
    (candidate) =>
      comparableAuthorityTuple(candidate, expectedEntities, expectedTopics, expectedRegion) === topTuple,
  );
  const internallyConflicting = peers
    .filter(hasInternalClaimConflict)
    .map((candidate) => candidate.source_id)
    .sort();
  if (internallyConflicting.length) return internallyConflicting;
  if (peers.length < 2) return [];

  const valuesByKey = new Map<string, Map<string, Set<string>>>();
  for (const candidate of peers) {
    for (const [key, value] of normalizedClaims(candidate)) {
      const values = valuesByKey.get(key) ?? new Map<string, Set<string>>();
      const sources = values.get(value) ?? new Set<string>();
      sources.add(candidate.source_id);
      values.set(value, sources);
      valuesByKey.set(key, values);
    }
  }

  const conflictIds = new Set<string>();
  for (const values of valuesByKey.values()) {
    if (values.size < 2) continue;
    for (const sources of values.values()) {
      for (const source of sources) conflictIds.add(source);
    }
  }
  return [...conflictIds].sort();
}

function decisionForClass(authorityClass: ReferenceAuthorityClass): ReferenceAuthorityDecisionKind {
  if (authorityClass === "CANONICAL_TRANSACTION") return "USE_CANONICAL_STATE";
  if (authorityClass === "DETERMINISTIC_CALCULATION") {
    return "USE_DETERMINISTIC_CALCULATION";
  }
  if (authorityClass === "CURRENT_KB" || authorityClass === "PUBLISHED_KB_SERVICE") return "USE_CURRENT_KB";
  if (authorityClass === "CUSTOMER_CONTEXT") return "USE_CUSTOMER_CONTEXT";
  if (authorityClass === "HISTORICAL") return "HISTORICAL_ONLY";
  return "INSUFFICIENT_EVIDENCE";
}

/**
 * Generic deterministic authority resolver shared by every industry.
 * Relevance is the last tie-breaker and can never outrank tenant, binding,
 * publication, currentness, authority class, source priority, or version.
 */
export function resolveReferenceAuthority(
  input: ResolveReferenceAuthorityInput,
): ReferenceAuthorityDecision {
  const expectedTenant = clean(input.expected_tenant_id ?? "", 160).toLowerCase();
  const expectedEntities = boundedStrings(input.expected_entity_ids);
  const expectedTopics = boundedStrings(input.expected_topic_ids);
  const expectedRegion = clean(input.expected_region ?? "", 80).toLowerCase();
  const requireExplicitTargetMatch = input.require_explicit_target_match === true;
  const rejected: ReferenceAuthorityRejection[] = [];
  const historical: ReferenceEvidenceCandidate[] = [];
  const eligible: ReferenceEvidenceCandidate[] = [];

  for (const candidate of input.candidates ?? []) {
    const sourceId = clean(candidate?.source_id ?? "", 200);
    if (!sourceId) continue;
    const tenant = clean(candidate.tenant_id ?? "", 160).toLowerCase();
    if (expectedTenant && tenant && tenant !== expectedTenant) {
      rejected.push({ source_id: sourceId, reason: "wrong_tenant" });
      continue;
    }
    const entities = boundedStrings(candidate.entity_ids);
    if (expectedEntities.length > 0 && ((requireExplicitTargetMatch && entities.length === 0) || !overlaps(expectedEntities, entities))) {
      rejected.push({ source_id: sourceId, reason: "wrong_entity" });
      continue;
    }
    const topics = boundedStrings(candidate.topic_ids);
    if (input.require_request_subject_match && candidate.request_subject_supported !== true) {
      rejected.push({ source_id: sourceId, reason: "wrong_topic" });
      continue;
    }
    if (expectedTopics.length > 0 && ((requireExplicitTargetMatch && topics.length === 0) || !overlaps(expectedTopics, topics))) {
      rejected.push({ source_id: sourceId, reason: "wrong_topic" });
      continue;
    }
    const regions = boundedStrings(candidate.regions, 12, 80);
    if (expectedRegion && regions.length && !regions.includes(expectedRegion)) {
      rejected.push({ source_id: sourceId, reason: "wrong_region" });
      continue;
    }
    const currentness = referenceCurrentness(candidate);
    // A cancelled canonical transaction is itself the current transaction
    // truth. Keep it eligible so a generic KB candidate cannot resurrect it.
    if (candidate.authority_class === "CANONICAL_TRANSACTION" && currentness === "cancelled") {
      eligible.push(candidate);
      continue;
    }
    if (
      candidate.authority_class === "HISTORICAL" ||
      currentness === "historical" ||
      currentness === "superseded" ||
      currentness === "cancelled"
    ) {
      historical.push(candidate);
      rejected.push({ source_id: sourceId, reason: `${currentness}_evidence` });
      continue;
    }
    if (!isCurrentPublishedReference(candidate)) {
      rejected.push({
        source_id: sourceId,
        reason: "not_current_published_live",
      });
      continue;
    }
    if (candidate.authority_class === "MODEL_INFERENCE") {
      rejected.push({
        source_id: sourceId,
        reason: "model_inference_not_authority",
      });
      continue;
    }
    eligible.push(candidate);
  }

  const selectable = input.requires_current_kb
    ? eligible.filter(
        (candidate) =>
          candidate.authority_class === "CANONICAL_TRANSACTION" ||
          candidate.authority_class === "DETERMINISTIC_CALCULATION" ||
          candidate.authority_class === "CURRENT_KB" || candidate.authority_class === "PUBLISHED_KB_SERVICE",
      )
    : eligible;

  selectable.sort(
    (a, b) =>
      REFERENCE_AUTHORITY_RANK[b.authority_class] - REFERENCE_AUTHORITY_RANK[a.authority_class] ||
      bindingSpecificity(b, expectedEntities, expectedTopics, expectedRegion) -
        bindingSpecificity(a, expectedEntities, expectedTopics, expectedRegion) ||
      finiteOrZero(b.source_priority) - finiteOrZero(a.source_priority) ||
      finiteOrZero(b.version_rank) - finiteOrZero(a.version_rank) ||
      parseTimestamp(b.updated_at) - parseTimestamp(a.updated_at) ||
      finiteOrZero(b.relevance_score) - finiteOrZero(a.relevance_score) ||
      a.source_id.localeCompare(b.source_id),
  );

  const conflictSourceIds = conflictingTopSources(selectable, expectedEntities, expectedTopics, expectedRegion);
  if (conflictSourceIds.length > 0) {
    return {
      decision: "CONFLICT_UNRESOLVED",
      reason: "equal_authority_current_sources_conflict_without_precedence",
      selected_source_id: null,
      selected_authority_class: null,
      conflict_source_ids: conflictSourceIds,
      rejected,
      provenance: {
        tenant_id: expectedTenant || null,
        entity_ids: expectedEntities,
        topic_ids: expectedTopics,
        region: expectedRegion || null,
        source_type: null,
        version: null,
        currentness: null,
      },
    };
  }

  const selected = selectable[0];
  if (!selected) {
    const historicalOnly = historical.length > 0;
    return {
      decision: input.requires_current_kb
        ? "CURRENT_KB_REQUIRED"
        : historicalOnly
          ? "HISTORICAL_ONLY"
          : "INSUFFICIENT_EVIDENCE",
      reason: input.requires_current_kb
        ? "current_published_kb_evidence_not_available"
        : historicalOnly
          ? "only_historical_evidence_available"
          : "no_authoritative_evidence_available",
      selected_source_id: null,
      selected_authority_class: null,
      conflict_source_ids: [],
      rejected,
      provenance: {
        tenant_id: expectedTenant || null,
        entity_ids: expectedEntities,
        topic_ids: expectedTopics,
        region: expectedRegion || null,
        source_type: null,
        version: null,
        currentness: null,
      },
    };
  }

  return {
    decision: decisionForClass(selected.authority_class),
    reason: "highest_bound_current_authority_selected",
    selected_source_id: selected.source_id,
    selected_authority_class: selected.authority_class,
    conflict_source_ids: [],
    rejected,
    provenance: {
      tenant_id: clean(selected.tenant_id ?? "", 160) || expectedTenant || null,
      entity_ids: boundedStrings(selected.entity_ids),
      topic_ids: boundedStrings(selected.topic_ids),
      region: boundedStrings(selected.regions, 12, 80)[0] ?? (expectedRegion || null),
      source_type: clean(selected.source_type, 80) || null,
      version: clean(selected.version ?? "", 120) || null,
      currentness: referenceCurrentness(selected),
    },
  };
}

export function customerBusinessText(value: unknown): string {
  const text=String(value ?? "").trim();
  const isControl=(clause:string)=> {
    const intent=classifyHandoffIntent(clause);
    return intent.explicit_request || /(?:交畀|交給|交给|轉交|转交|轉接|转接|transfer|connect).{0,80}(?:客服|真人|人工|human|agent|support)/i.test(clause) || intent.category==="mention_only" &&
      /(?:交畀|交給|交给|轉交|转交|接手|轉接|转接|transfer|connect)/i.test(clause);
  };
  if(!text || !isControl(text)) return text;
  return splitHandoffClauses(text).map(clause=> {
    clause=clause.trim();
    if (!classifyHandoffIntent(clause).explicit_request) return clause;
    // Remove the transfer speech act, not its customer's business prefix/suffix.
    const request = /(?:請|请|麻煩|麻烦|幫我|帮我|我要|我想|我需要|而家|現在|现在)(?:直接)?(?:安排|轉接|转接|轉|转|接|搵|找|聯絡|联系|要)?[^，,。;；]{0,10}?(?:真人|人工|客服)(?:客服|人員|人员)?(?:接手|協助|协助)?|(?:please\s+)?(?:transfer me|connect me|put me through|i (?:want|need|would like))[^,.;]{0,16}?(?:human(?: agent| support)?|live agent|support agent|customer service agent|real person)/i.exec(clause);
    if(!request) return "";
    return (clause.slice(0,request.index)+" "+clause.slice(request.index+request[0].length)).trim();
  }).filter(clause=>
    clause && !isControl(clause) && !/(?:交給他|交给他|交畀佢|pass (?:it|them|this|on)|不要把舊|不要把旧|do not (?:use|revive) the old)/i.test(clause) && !/(?:唔好|不要|别|別|stop|do not|don't).{0,16}(?:再問|再问|問需求|问需求|ask|question)|(?:no more|不要|唔要).{0,8}(?:AI|機器人|机器人)/i.test(clause)
  ).join("; ");
}

/** One bounded clause grammar for lifecycle validation and canonical reduction.
 * A conjunction separates operations only before a command verb, never an
 * enumeration of products, spaces or quantities. Decimal values remain intact.
 */
export function splitCustomerOperationClauses(text: string): string[] {
  const separated=text.replace(/\.(?=\s|$)/g,"。").replace(/,(?=\s*[^\d])/g,"，")
    .replace(/\band\s+(?=(?:change|defer|pause|cancel|return|back\s+to|give|summari[sz]e)\b)/giu,"；")
    .replace(/(?:同埋|並且|并且)(?=(?:將|将|把|更正|改|暫緩|暂缓|取消|講返|回到|總結|总结))/gu,"；");
  return (separated.match(/[^，；;。!?！？]+[!?！？]?/g)??[]).map(part=>part.trim()).filter(Boolean);
}


/** Customer-reported site observation. Questions, uncertainty and double
 * negation remain unknown; absence is a real value, never a positive keyword. */
export function customerSunExposure(text: string): "none" | "strong_afternoon_sun" | null {
  const observe=(t:string):"none"|"strong_afternoon_sun"|null=>{
  if(!/(?:西斜|西曬|西晒|下午.{0,6}(?:日照|曬|晒)|afternoon\s+sun|west[- ]?facing)/iu.test(t) || /[?？]|有冇|有沒有|有没有|唔知|不知道|不清楚|冇講|未講|(?:not sure|unknown|don't know|not said|never said|is there|does .*have)|如果|假如|假設|假设|也許|也许|可能|\b(?:if|suppose|perhaps)\b/iu.test(t))return null;
  if(/(?:唔係|不是|并非|並非|not).{0,4}(?:冇|沒有|没有|無|无|no\b)/iu.test(t))return null;
  return /(?:冇|沒有|没有|無|无|不受|唔會|不會|不会|no\b|not\b|without\b).{0,25}(?:西斜|西曬|西晒|下午|afternoon|west)/iu.test(t) ? "none" : "strong_afternoon_sun";
  };
  // A factual observation and a subsequent advice question are separate speech
  // acts. Question/conditional guards apply to their own clause, never erase a
  // preceding explicit observation. Conflicting observations stay unbound here;
  // the existing scoped runtime merger handles each clause separately.
  const values=clean(text,1600).split(/[，,。;；\n]|(?<=[.!?])\s+/u).map(observe).filter((v):v is "none"|"strong_afternoon_sun"=>v!==null);
  return values.length && new Set(values).size===1 ? values[0] : null;
}

/** Explicit paired axes and a declared metric unit only. An unlabelled pair
 * never invents width/height, and this parser never assigns it to a room. */
export function customerDimensionPair(text: string, standalone=false): {width_mm:number;height_mm:number;reported_width:number;reported_height:number;reported_unit:string}|null {
  const t=clean(text,1600);let m=t.match(/(?<![-\d.])(\d+(?:\.\d+)?)\s*(?:\(\s*(?:W|width|闊|寬|宽)\s*\)|(?:W|width|闊|寬|宽))\s*(mm|cm|毫米|厘米|公分)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(?:\(\s*(?:H|height|高)\s*\)|(?:H|height|高))\s*(mm|cm|毫米|厘米|公分)/iu);
  m ??= t.match(/(?:W|width|闊(?:度)?|寬(?:度)?|宽(?:度)?)\s*[:：=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|毫米|厘米|公分)?\s*(?:[x×*,，]|by)?\s*(?:H|height|高(?:度)?)\s*[:：=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|毫米|厘米|公分)/iu);
  if(!m || (standalone && (m.index!==0 || m[0]!==t)))return null;
  const unit=m[4].toLowerCase(),first=(m[2]??m[4]).toLowerCase();
  const w=Number(m[1]),h=Number(m[3]),ws=/cm|厘米|公分/.test(first)?10:1,hs=/cm|厘米|公分/.test(unit)?10:1;
  return w>0&&h>0&&w*ws<=100000&&h*hs<=100000?{width_mm:w*ws,height_mm:h*hs,reported_width:w,reported_height:h,reported_unit:first===unit?unit:first+"/"+unit}:null;
}

export function isPersonalOrderStatusRequest(text:string):boolean {
 const t=clean(text,1600);
 return /訂單|订单|\border\b/iu.test(t) && /狀況|状况|狀態|状态|進度|进度|去到邊|去到边|到哪|出貨|出货|送貨未|送货没|\b(?:status|track|tracking|where|shipped|progress)\b/iu.test(t) && !/政策|條款|条款|一般|通常|幾日|几天|privacy|policy|terms|usually|how long/iu.test(t);
}

/** A standalone commerce subject is not permission to invent an ADD_ITEM,
 * default quantity, order, booking or reservation. This is a multilingual
 * schema-backed negative guard, not a product/category vocabulary list. */
export function isBareCommerceSubjectMention(text: string, frame: CommerceSemanticFrame | null | undefined): boolean {
  if (!frame || !["ADD_ITEM","UPDATE_ITEM","NO_STATE_CHANGE","CONFIRM"].includes(frame.operation) ||
      frame.customer_correction || frame.additive || (frame.customer_facts?.length ?? 0) > 0 ||
      !Array.isArray(frame.entities) || !frame.entities.length) return false;
  const raw=text.normalize("NFKC").trim();
  if (raw.length<2 || raw.length>160 || /[?？]/u.test(raw) ||
      /^(?:我(?:要|想|需)|請|请|買|买|訂購|订购|下單|下单|預約|预约|租用|購買|购买|加購|加购|更正|取消|暫緩|暂缓)/u.test(raw) ||
      /^(?:please\s+)?(?:i\s+(?:want|need|would\s+like)|buy|purchase|order|book|reserve|add|cancel|change)\b/iu.test(raw)) return false;
  const normalize=(s:string)=>s.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
  const name=normalize(raw);
  return name.length>=2 && frame.entities.some(e=>typeof e.name==="string" && normalize(e.name)===name);
}


/** Shared source-attested count grammar. Relocated unchanged from the R4(a) candidate; no product vocabulary. */
export function countObservationClauses(text:string):string[]{
  return text.normalize("NFKC").split(/[。；;\n]+|(?<!\d),|,(?!\d)/u)
    .map(part=>part.trim()).filter(Boolean);
}

export function countFirstLiteralNumber(text:string):{amount:number;end:number}|null{
  const tokens=[...text.matchAll(/(?<![\dA-Za-z_])(?:\d+|[零〇一二兩两三四五六七八九十百千萬万]+)(?![\dA-Za-z_])/gu)];
  if(tokens.length!==1)return null;
  const hit=tokens[0],raw=hit[0],at=hit.index??0;
  if(/[-+−.第]$/u.test(text.slice(0,at).trimEnd())||
    (/^[零〇]$/u.test(raw)&&!/\s/u.test(text[at+raw.length]??"")))return null;
  let number:number|null=null;
  if(/^\d+$/u.test(raw))number=Number(raw);
  else{
    const digits="零一二三四五六七八九";
    const digit=(x:string):number|null=>x==="〇"?0:x==="兩"||x==="两"?2:digits.includes(x)&&x.length===1?digits.indexOf(x):null;
    if(raw.length===1)number=raw==="十"?10:digit(raw);
    else if(/^[一二兩两三四五六七八九]?十[一二兩两三四五六七八九]?$/u.test(raw)){
      const [left,right]=raw.split("十");
      number=(left?(digit(left)??NaN):1)*10+(right?(digit(right)??NaN):0);
    }
  }
  return typeof number==="number"&&Number.isSafeInteger(number)&&number>=0&&number<=1000000000
    ?{amount:number,end:at+raw.length}:null;
}

export function countFirstObservation(clause:string,amount:number,unit:string):{rawSubject:string;writtenUnit:string;countFirst:true}|null{
  const s=clause.normalize("NFKC").trim();
  if(!Number.isSafeInteger(amount)||amount<0||amount>1000000000||
     !/^(?:[\p{Script=Han}]|[A-Za-z]{1,24})$/u.test(unit)||
     /[?？]|(?:冇|沒有|没有|並非|并非|不是|唔|不|未|無|无|假設|假设|如果|假如|可能|以前|上次|曾經|曾经|傳聞|传闻|聽講|听说|大約|大约|大概)|\b(?:no|not|without|if|would|could|might|maybe|perhaps|previously|formerly|approximately|about|around)\b/iu.test(s))return null;
  const token=countFirstLiteralNumber(s);
  if(!token||token.amount!==amount)return null;
  const after=s.slice(token.end).trimStart();
  if(after.slice(0,unit.length).toLowerCase()!==unit.toLowerCase()||
     /^[A-Za-z]/u.test(unit)&&/[A-Za-z]/u.test(after[unit.length]??""))return null;
  const subject=after.slice(unit.length).trim().replace(/[。.!！]+$/u,"").trim();
  if(subject.length<2||subject.length>100||!/[\p{L}]/u.test(subject)||
     !/^[\p{L}\p{M}\s-]+$/u.test(subject))return null;
  return {rawSubject:subject,writtenUnit:after.slice(0,unit.length),countFirst:true};
}

export function countObservationQueryMatches(text:string,subject:string,unit:string):boolean{
  const q=text.normalize("NFKC").trim().replace(/[?？]$/u,"").trim().toLowerCase();
  const s=subject.normalize("NFKC").trim().toLowerCase(),u=unit.normalize("NFKC").trim().toLowerCase();
  const expected=["幾","几","幾多","几多","多少"].map(word=>s+word+u);
  return expected.includes(q)||q===("how many "+u+" "+s);
}

/** Source-covered customer declarations. Routing proposal only; existing raw
 * quantity binding, scoped persistence and readback still own acknowledgement. */

/** Scoped F4 engineering draft: generic pure customer ADD with literal background.
 * Typed/specialized and mixed-demand frames retain their distinct proof paths
 * and require the remaining complete-chain audit before candidate acceptance. */
export function isF4AddBackgroundFrame(f:CommerceSemanticFrame|null|undefined):boolean {
  return !!f&&f.operation==="ADD_ITEM"&&["customer_requirement","mixed_customer_and_merchant_facts"].includes(f.intent)&&
    Array.isArray(f.customer_facts??[])&&
    (!!f.customer_facts?.length || !!f.demands?.some(d=>d.source_quote.split(/[。；;，,!！]|\.(?=\s|$)/u).some(sourceBoundHarmlessRemark)))&&
    (f.customer_facts??[]).every(x=>!["paired_site_observation","scoped_area_observations"].includes(x.key))&&
    !!f.entities.length&&f.entities.every(x=>!Object.keys(x.attributes).length&&!Object.keys(x.constraints).length)&&
    !!f.demands?.length;
}
export function isF4PureAddBackgroundFrame(f:CommerceSemanticFrame|null|undefined):boolean {
  return isF4AddBackgroundFrame(f)&&!!f&&f.intent==="customer_requirement"&&
    f.demands!.every(d=>["general","unknown"].includes(d.source_type)&&!d.requested_facts.length);
}



export type F4FactSpan={start:number;end:number};
export function f4ExactMixedDemandPartition(source:string,demands:ReadonlyArray<{quote:string;merchant:boolean}>):{text:string;customer:number[];merchant:number[]}|null{
 if(typeof source!=="string"||!source.trim()||source.length>1600||!Array.isArray(demands)||demands.length<2||demands.length>16)return null;
 const spans:Array<F4FactSpan&{index:number;merchant:boolean}>=[];
 for(let i=0;i<demands.length;i++){
  const d=demands[i],q=d.quote;
  if(typeof q!=="string"||!q||q.trim()!==q||typeof d.merchant!=="boolean")return null;
  const start=source.indexOf(q),end=start+q.length;
  if(start<0||source.indexOf(q,start+1)>=0||/^[a-z0-9]/iu.test(q)&&/[a-z0-9]$/iu.test(source.slice(0,start))||/[a-z0-9]$/iu.test(q)&&/^[a-z0-9]/iu.test(source.slice(end)))return null;
  spans.push({start,end,index:i,merchant:d.merchant});
 }
 spans.sort((a,b)=>a.start-b.start);
 if(!spans.some(s=>s.merchant)||!spans.some(s=>!s.merchant))return null;
 const chars=source.split("");
 let cursor=0,previousMerchant=false;
 const gap=(start:number,end:number,afterMerchant:boolean)=>{
  let raw=source.slice(start,end);
  if(afterMerchant){
   // The terminal question mark belongs to the preceding merchant demand.
   const leading=raw.match(/^\s*[?？]+/u);
   if(leading){for(let i=start;i<start+leading[0].length;i++)chars[i]=" ";raw=raw.slice(leading[0].length)}
  }
  const t=raw.replace(/[\s,，;；.。!！、:：]+/gu," ").trim();
  return !t||/^(?:and|also|and also|同埋|以及|並且|并且|而且)$/iu.test(t);
 };
 for(const s of spans){
  if(s.start<cursor||!gap(cursor,s.start,previousMerchant))return null;
  if(s.merchant)for(let i=s.start;i<s.end;i++)chars[i]=" ";
  cursor=s.end;previousMerchant=s.merchant;
 }
 if(!gap(cursor,source.length,previousMerchant))return null;
 const text=chars.join(""),customer=spans.filter(s=>!s.merchant).map(s=>s.index),merchant=spans.filter(s=>s.merchant).map(s=>s.index);
 if(text.length!==source.length||customer.some(i=>{const s=spans.find(s=>s.index===i)!;return text.slice(s.start,s.end)!==demands[i].quote}))return null;
 return {text,customer,merchant};
}

/** Existing exact literal number parser is the authority for numeric values.
 * Surface matches are normalized positions; the caller must independently
 * map every accepted span to a unique raw original interval. */
function f4StructuredJoin(source:string,choices:F4FactSpan[][],ordered:boolean):F4FactSpan[]{
 if(!choices.length||choices.length>8||choices.some(c=>!c.length||c.length>32))return [];
 let attempts=0,failed=false;
 const result:F4FactSpan[]=[],used=new Set<number>();
 const visit=(first:number,last:number):void=>{
  if(failed||++attempts>4096){failed=true;return}
  if(used.size===choices.length){
   if(!result.some(s=>s.start===first&&s.end===last))result.push({start:first,end:last});
   if(result.length>32)failed=true;
   return;
  }
  for(let i=0;i<choices.length;i++){
   if(used.has(i)||ordered&&i!==used.size)continue;
   for(const s of choices[i]){
    if(s.end<=s.start||s.start<0||s.end>source.length)continue;
    if(last>=0&&(s.start<=last||!/^(?:\s*[,，;；、]\s*|\s+(?:and|also)\s+|\s*(?:同埋|以及|並且|并且|而且)\s*)$/iu.test(source.slice(last,s.start))))continue;
    used.add(i);visit(first<0?s.start:first,s.end);used.delete(i);
   }
  }
 };
 visit(-1,-1);return failed?[]:result;
}
function f4LabelledFieldSpans(source:string,key:string,children:F4FactSpan[]):F4FactSpan[]{
 if(typeof key!=="string"||!/^[a-z][a-z0-9_-]{0,79}$/iu.test(key)||["__proto__","prototype","constructor"].includes(key))return [];
 const labels=[...new Set([key,key.replace(/[_-]+/gu," ")])].map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"));
 const re=new RegExp("(?:^|[^\\p{L}\\p{N}_])("+labels.join("|")+")(?:(?:\\s*[:=]\\s*)|(?:\\s+(?:is|are)\\s+)|\\s+)$","iu"),out:F4FactSpan[]=[];
 for(const child of children){
  if(child.start<0||child.end<=child.start||child.end>source.length)continue;
  const m=source.slice(0,child.start).match(re);
  if(m){const start=m.index!+m[0].indexOf(m[1]);if(!out.some(s=>s.start===start&&s.end===child.end))out.push({start,end:child.end})}
 }
 return out;
}

export function f4FactSurfaceSpans(source:string,value:unknown,depth=0):F4FactSpan[]{
 if(depth>3||source.length>1600)return [];
 const norm=(s:string)=>s.normalize("NFKC").replace(/\s+/gu," ").trim();
 const spans:F4FactSpan[]=[];
 const add=(start:number,end:number)=>{
  if(start<0||end<=start||end>source.length)return;
  if(!spans.some(s=>s.start===start&&s.end===end))spans.push({start,end});
 };
 const literal=(v:string)=>{
  if(!v)return;
  for(let i=source.indexOf(v);i>=0;i=source.indexOf(v,i+1)){
   if(/^[a-z0-9]/iu.test(v)&&/[a-z0-9]$/iu.test(source.slice(0,i)))continue;
   if(/[a-z0-9]$/iu.test(v)&&/^[a-z0-9]/iu.test(source.slice(i+v.length)))continue;
   add(i,i+v.length);
  }
 };
 if(typeof value==="string"){const v=norm(value);if(v.length>=2)literal(v);return spans}
 if(typeof value==="number"){if(Number.isFinite(value))for(const t of literalCommerceNumberTokens(source))if(t.value===value)add(t.start,t.end);return spans}
 if(typeof value==="boolean"||value===null){literal(String(value));return spans}
 if(!value||typeof value!=="object")return [];
 const obj=value as Record<string,unknown>;
 if(!Array.isArray(value)&&Object.keys(obj).length===2&&typeof obj.amount==="number"&&Number.isFinite(obj.amount)&&typeof obj.unit==="string"){
  const unit=norm(obj.unit);
  if(!unit||unit.length>64)return [];
  for(const t of literalCommerceNumberTokens(source)){
   if(t.value!==obj.amount)continue;
   // A currency symbol is written before the amount; a unit is written after.
   // Exact unit boundary: never match m within mm, or a compound continuation.
   if(/^[\$€£¥]$/u.test(unit)){
    const pre=source.slice(0,t.start),m=pre.match(/[\$€£¥]\s*$/u);
    if(m&&m[0].trim()===unit)add(t.start-m[0].length,t.end);
    continue;
   }
   const start=t.end+(source.slice(t.end).match(/^\s*/u)?.[0].length??0);
   const end=start+unit.length,written=source.slice(start,end),next=source.slice(end);
   if(written.toLowerCase()!==unit.toLowerCase()||/^\p{M}/u.test(next)||
      /^(?:\/|-|'|\^)(?=\s*[\p{L}\p{N}\p{M}_])/u.test(next)||
      /[a-z0-9_]$/iu.test(unit)&&/^[\p{L}\p{M}\p{N}_]/u.test(next)&&!/^\p{Script=Han}/u.test(next))continue;
   add(t.start,end);
  }
  return spans;
 }
 // Complete labelled fields or exact ordered list, never scattered values.
 const json=JSON.stringify(value);
 if(json&&json.length<=600)literal(norm(json));
 const choices=Array.isArray(value)
   ?value.map(child=>f4FactSurfaceSpans(source,child,depth+1))
   :Object.entries(obj).map(([key,child])=>f4LabelledFieldSpans(source,key,
      f4FactSurfaceSpans(source,child,depth+1)));
 for(const span of f4StructuredJoin(source,choices,Array.isArray(value)))add(span.start,span.end);
 return spans;
}

export function f4UniqueSpanAllocation(options:F4FactSpan[][]):F4FactSpan[]|null{
 if(!options.length||options.length>16||options.some(a=>!a.length||a.length>32))return null;
 let solutions=0,attempts=0,chosen:F4FactSpan[]=[],result:F4FactSpan[]|null=null;
 const visit=(i:number):void=>{
  if(solutions>1||++attempts>4096)return;
  if(i===options.length){solutions++;result=chosen.slice();return}
  for(const span of options[i]){
   if(chosen.some(s=>s.start<span.end&&span.start<s.end))continue;
   chosen.push(span);visit(i+1);chosen.pop();
  }
 };
 visit(0);return solutions===1&&attempts<=4096?result:null;
}
export function f4ProtectedClauseSlices(source:string,protectedSpans:F4FactSpan[],entitySpans:F4FactSpan[],factSpans:F4FactSpan[]):Array<F4FactSpan&{text:string}>{
 const overlaps=(a:F4FactSpan,b:F4FactSpan)=>a.start<b.end&&b.start<a.end;
 const split=(start:number,end:number,rx:RegExp)=>{
  const result=[];let cursor=start;
  for(const m of source.slice(start,end).matchAll(rx)){
   const at=start+m.index!,stop=at+m[0].length;
   if(protectedSpans.some(s=>overlaps(s,{start:at,end:stop})))continue;
   const text=source.slice(cursor,at).trim();
   if(text){const offset=source.indexOf(text,cursor);result.push({start:offset,end:offset+text.length,text})}
   cursor=stop;
  }
  const text=source.slice(cursor,end).trim();if(text){const offset=source.indexOf(text,cursor);result.push({start:offset,end:offset+text.length,text})}
  return result;
 };
 const pieces=split(0,source.length,/[。；;，,!?！？]|\.(?=\s|$)/gu),out=[];
 for(const part of pieces){
  const hasEntity=entitySpans.some(s=>overlaps(s,part)),hasFact=factSpans.some(s=>overlaps(s,part));
  if(hasEntity&&hasFact){
   out.push(...split(part.start,part.end,/\s+(?:and|also)\s+|同埋|以及|並且|并且|而且/giu));
  }else out.push(part);
 }
 return out;
}

export function classifyF4ContextRelation(input: {skeleton:string;slots:Array<{key:string;value:string;numeric:boolean;labelOnly?:boolean}>},
  // Set when a part was accepted by a shape that never reads the proposed key.
  trace?:{key_blind:boolean}): "PROVEN"|"UNPROVEN_SAFE"|"UNSAFE" {
  const skeleton=input.skeleton.normalize("NFKC").trim().toLowerCase(), slots=input.slots;
  if(!skeleton||!slots.length||slots.length>16||skeleton.length>1600)return "UNSAFE";
  const markers=[...skeleton.matchAll(/@([0-9]+)@/gu)].map(m=>Number(m[1]));
  if(markers.length!==slots.length||new Set(markers).size!==slots.length||markers.some(i=>!Number.isSafeInteger(i)||i<0||i>=slots.length))return "UNSAFE";
  const parts=skeleton.split(/\s+and\s+|\s+also\s+|同埋|以及|並且|并且|而且/iu).map(s=>s.trim().replace(/^[,，;；.。!！\s]+|[,，;；.。!！\s]+$/gu,""));
  if(!parts.length||parts.some(p=>!p))return "UNSAFE";
  let partial=false;
  for(const part of parts){
    const ids=[...part.matchAll(/@([0-9]+)@/gu)].map(m=>Number(m[1]));
    if(!ids.length)return "UNSAFE";
    const facts=ids.map(i=>slots[i]),shape=part.replace(/@[0-9]+@/gu,"@").replace(/\s+/gu," ").trim();
    const label=facts.length===1?facts[0].key.toLowerCase().replace(/[_-]+/gu," "):"";
    if(facts.length===1&&(shape===label+": @"||shape===label+":@"||shape===label+" is @"||shape===label+" are @"||shape===facts[0].key.toLowerCase()+": @"||shape===facts[0].key.toLowerCase()+":@"))continue;
    if(facts.some(f=>f.labelOnly))return "UNSAFE";
    if(/^@(?:[\s,;:、]+@)*$/u.test(shape)&&facts.every(f=>!f.numeric)){if(trace)trace.key_blind=true;continue}
    const temporal=facts.every(f=>/(?:day|date|time|visit|arrival|pickup|appointment|schedule|日期|時間|时间|到訪|到访)/iu.test(f.key));
    const budget=facts.length===1&&/(?:budget|spending_limit|預算|预算)/iu.test(facts[0].key);
    if(facts.length===1&&/^(?:(?:my|our)\s+)?budget(?:\s+(?:is|of|totals?))?\s*@(?:\s+in total)?$/iu.test(shape)){if(!budget)partial=true;continue}
    if(facts.length===1&&/^(?:(?:我|我哋|我地|我們|我们)(?:嘅|的)?)?(?:總預算|总预算|預算|预算)\s*(?:係|是|為|为|總共|总共|合共|共計|共计|大約|大约|約|约)?\s*@$/u.test(shape)){if(!budget)partial=true;continue}
    if(/^(?:i|we)(?:['’]ll|\s+will|\s+plan to|\s+intend to)\s+(?:come(?: by)?|visit|arrive|stop by)\s+@(?:\s+(?:at|around|on)\s+@)*$/iu.test(shape)){if(!temporal)partial=true;continue}
    if(/^(?:(?:我哋|我地|我們|我们|我)\s*)?(?:(?:打算|預計|预计)\s*)?@(?:\s*@)*\s*(?:會嚟|会来|嚟|來|来|到訪|到访|到|前來|前来|嚟攞|來拿|来拿|來取|来取|會到|会到)$/u.test(shape)){if(!temporal)partial=true;continue}
    const existential=shape.match(/^there (?:is|are) @ ([a-z][a-z-]{1,30}) (?:at home|in (?:my|our) home)$/iu);
    if(existential&&facts.length===1&&facts[0].numeric){
      const noun=existential[1].toLowerCase().replace(/s$/u,""),words=facts[0].key.toLowerCase().split(/[_-]+/u);
      if(words.some(w=>w.replace(/s$/u,"")===noun)&&words.some(w=>/^(?:count|number|size)$/u.test(w)))continue;
      partial=true;continue;
    }
    // A population count has its own subject and exact integer span. A shared
    // customer group is not another requested entity or a source of item quantity.
    const groupCount=shape.match(/^(my|our|the)\s+([a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,2})\s+(?:has|have|consists of|comprises)\s+@\s+([a-z][a-z'-]*)$/iu);
    if(groupCount&&facts.length===1&&facts[0].numeric&&/^[0-9]+(?:,[0-9]{3})*$/u.test(facts[0].value)&&Number.isSafeInteger(Number(facts[0].value.replace(/,/gu,"")))){
      const singular=(s:string)=>s==="people"?"person":s.replace(/s$/u,"");
      const noun=singular(groupCount[3]),subject=groupCount[2].split(/\s+/u).map(singular);
      const words=facts[0].key.toLowerCase().split(/[_-]+/u).map(singular);
      const people=/^(?:person|member|participant|attendee|trainee|student|staff|employee|volunteer|guest)$/u.test(noun);
      const group=/^(?:team|crew|group|party)$/u.test(subject[subject.length-1]);
      const count=words.some(w=>/^(?:count|number|size)$/u.test(w));
      const keyGroup=group&&words.some(w=>/^(?:team|crew|group|party)$/u.test(w));
      const keyPopulation=words.includes(noun);
      if(people&&(group||groupCount[1]!=="the")){
        if(count&&(keyPopulation||keyGroup))continue;
        // The relation is customer context, but the proposed fact key is not
        // independently supported. Acknowledge only the proved requirement.
        partial=true;continue;
      }
    }
    const purposeShape=/^(?:(?:my|our)\s+[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,2}\s+(?:is|are)\s+)?for\s+(?:(?:a|an|the)\s+)?@$/iu.test(shape)||
      /^(?:(?:我哋|我地|我們|我们|我)\s*)?(?:係|是)?\s*(?:為咗|為了|为了|用嚟|用來|用来|用作)\s*@$/u.test(shape);
    if(purposeShape&&facts.length===1&&!facts[0].numeric){
      if(/(?:^|[_-])(?:purpose|context|occasion|intended_use|use_case)(?:$|[_-])/iu.test(facts[0].key))continue;
      partial=true;continue;
    }
    // Current customer-owned usage is a bounded contextual relation, not an
    // action request. An unfamiliar relation/key combination is non-persisted.
    const ownedUsage=/^(?:我哋|我地|我們|我们|我)(?:嘅|的)?(?:[\p{Script=Han}]{1,8})?\s*(?:而家|目前|現時|现时)?\s*(?:用緊|用紧|使用緊|使用紧|使用|用|習慣|习惯|偏好)\s*@$/u.test(shape);
    const firstPerson=/^(?:i|we)\s+(?:am|are|have|use|prefer|live (?:in|at)|work (?:in|at))\s+@$/iu.test(shape);
    const possessed=/^(?:my|our)\s+[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,2}\s+(?:is|are|has|have|uses?|opens?|starts?|begins?|ends?)(?:\s+(?:on|at|in))?\s+@$/iu.test(shape);
    const chinese=/^(?:我哋|我地|我們|我们|我)(?:屋企|家裡|家里|家中|住所)?\s*(?:用|使用|有|係|是|習慣|习惯|偏好)\s*@$/u.test(shape);
    const durationRelation=/^(?:我哋|我地|我們|我们|我)(?:嘅|的)?(?:對|双|雙|件|個|个|部|台|本)?[\p{Script=Han}]{1,8}(?:著咗|着咗|穿了|用了|用咗|使用了)\s*@$/u.test(shape)&&facts.length===1&&/(?:年|個月|个月|月|日|天|星期|週|周)$/u.test(facts[0].value);
    if(durationRelation){if(!/(?:age|duration|years?|months?|年期|時長|时长)/iu.test(facts[0].key))partial=true;continue}
    if(facts.length===1&&(firstPerson||possessed||chinese)){if(facts[0].numeric)partial=true;else if(trace)trace.key_blind=true;continue}
    if(ownedUsage&&facts.length===1){partial=true;continue}
    return "UNSAFE";
  }
  return partial?"UNPROVEN_SAFE":"PROVEN";
}

const p2RequirementScope = (() => {
  type Demand = {source_quote:string; source_type:string; subject_refs:string[]; requested_facts:string[];
    constraints:Record<string,unknown>; customer_correction:boolean; explicit_negations:string[]; ambiguity:{is_ambiguous:boolean}};
  type Entity = {entity_ref:string; name:string; confidence:number; quantity:number|null; unit:string|null};
  type Frame = {operation:string; intent:string; confidence:number; ambiguity:{is_ambiguous:boolean};
    additive:boolean; customer_correction:boolean; explicit_negations:string[]; requested_facts:string[];
    transaction_state:string; payment_state:string; booking_state:string; fulfillment_state:string;
    entities:Entity[]; demands?:Demand[]; customer_facts?:{key:string;value:unknown}[]};
  type Scope = {quotes:string[]; allCustomer:boolean; mixed:boolean};
  const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/gu,' ').trim();
  const fold=(s:string)=>norm(s).toLowerCase();
  // One existing connector grammar serves both clause coverage and speech-act
  // recognition. Only leading discourse connectors are transparent to the
  // declaration predicate; the original quote and all vetoes remain intact.
  const clauseConnector=/\b(?:and|also|plus|then)\b|同埋|仲有|另外|以及|並且|并且|同|及|和/iu;
  const separators=(s:string)=>s.replace(new RegExp(clauseConnector.source,'giu'),' ').replace(/[\s,，;；:：.!！、。]+/gu,'');
  const leadingConnector=new RegExp('^(?:'+clauseConnector.source+')[\\s,，;；:：、]*','iu');
  const greeting=(s:string)=>/^(?:hi|hello|hey|good (?:morning|afternoon|evening)|你好|您好|哈囉|哈啰|嗨)[\s,，.!！。:：]*$/iu.test(norm(s));
  function literal(s:string,v:string):boolean {
    const text=fold(s),label=fold(v); if(!label)return false;
    for(let i=text.indexOf(label);i>=0;i=text.indexOf(label,i+1)){
      if(!(/^[a-z0-9]/i.test(label)&&/[a-z0-9]$/i.test(text.slice(0,i)))&&
         !(/[a-z0-9]$/i.test(label)&&/^[a-z0-9]/i.test(text.slice(i+label.length))))return true;
    }return false;
  }
  // These are speech-act vetoes, not a product or industry list. Keep the
  // existing merchant-fact, human-control and transaction guards independently.
  const read=/[?？]|\b(?:what|which|where|when|who|why|how|whether|can you|could you|would you|can i|could i|may i|do you|does it|is it|are there|are they|is there|will you|will it|tell me|show me|explain|describe|compare|recommend|check|look up|find out|verify|confirm|your|merchant|send me|give me|need you to|want you to|information|instructions|details|price|pricing|cost|stock|inventory|availability|available|warranty|policy|specifications?|opening hours|delivery time|shipping time)\b|幾錢|几钱|幾多|几多|多少|是否|係咪|系咪|有冇|有沒有|有没有|嗎|吗|甚麼|什么|邊個|哪个|如何|點樣|怎样|解釋|解释|介紹|介绍|告訴|告诉|話我知|話畀我知|查詢|查询|比較|比较|推薦|推荐|貴(?:公司|店|平台)|贵(?:公司|店|平台)|你(?:哋|們|们)(?:的|嘅)?|你(?:的|嘅)|售價|售价|價錢|价钱|庫存|库存|保養|保养|政策|規格|规格|現貨|现货/iu;
  const control=/\b(?:if|unless|maybe|perhaps|hypothetically|not|never|cancel|remove|defer|refund|checkout|place an order|book now|pay now|human agent|human support)\b|如果|假如|可能|唔要|不要|取消|暫緩|暂缓|退款|落單|下單|下单|付款|正式預約|正式预约|轉真人|转人工/iu;
  // Shared source-level information-seeking veto, independent of model labels.
  // Interrogative verb structures are language grammar, not merchant/product names.
  function sourceBoundInformationSeeking(question:string):boolean {
    const q=norm(question);
    // Imperative read speech acts are scoped to a clause, not factual nouns
    // anywhere in a customer declaration (e.g. "I show artwork at events").
    const clauses=q.split(/[;,.!?。！？、]|\b(?:and|also|then|but)\b|同埋|另外|仲有|以及/giu).map(part=>part.trim()).filter(Boolean);
    const direct=clauses.some(clause=>
      /^(?:what|which|where|when|who|why|how|whether)\b|^(?:do|does|did|is|are|was|were|has|have)\s+(?:you|your|it|they|there|the|this|that)\b/iu.test(clause)||
      /^(?:是否|係咪|系咪|有冇|有沒有|有没有|如何|點樣|怎样|幾多|几多|多少|邊個|哪个|甚麼|什么)/u.test(clause)||
      /^(?:(?:please|kindly)\s+)?(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?|(?:i|we)\s+(?:need|want|would\s+like)\s+you\s+to\s+)?(?:tell|show|explain|describe|compare|recommend|check|look\s+up|find\s+out|verify|confirm)\b/iu.test(clause)||
      /^(?:(?:please|kindly)\s+)?(?:(?:give|send|provide)\s+(?:(?:me|us)\s+)?|(?:i|we)\s+(?:need|want|request|would\s+like)\s+)(?:(?:some|more|the|your|further|an?)\s+)*(?:information|details|instructions|explanation|facts)\b/iu.test(clause)||
      /^(?:(?:請|请|麻煩|麻烦|唔該|劳驾|勞駕)(?:你)?\s*)?(?:(?:幫我|帮我)\s*)?(?:先|再)?(?:解釋|解释|介紹|介绍|告訴|告诉|話(?:畀|俾)?我知|說明|说明|查詢|查询|比較|比较|推薦|推荐|查下|查一查|問你|问你)/u.test(clause));
    return direct||/\b(?:want|need|would like|wish|hope|trying)\s+to\s+(?:(?:really|just|first|also)\s+)*(?:know|learn|ask|find out|verify|confirm|understand)\b|\b(?:i|we)\s+(?:wonder|are wondering|am wondering)\b/iu.test(q) ||
      /(?:想|要|希望|需要|打算|欲)(?:要|先|再|進一步|进一步)*\s*(?:知道|了解|詢問|询问|請問|请问|問|问|知(?!識|识))|(?:要|希望)(?:先|再)?(?:知道|了解|詢問|询问)|詢問|询问|請問|请问|([\p{Script=Han}]{1,3})(?:唔|不|沒|没)\1/u.test(q);
  }
  function sourceBoundDeclarationIntroducer(value:string):boolean {
    const q=norm(value).replace(/^[\s,，;；:：.!！、。]+|[\s,，;；:：.!！、。]+$/gu,'');
    return /^(?:(?:please|kindly)[\s,，]+)?(?:(?:i|we)\s+(?:(?:also|just|really)\s+)*)?(?:need|want|require|request|record|note(?:\s+down)?|add|would\s+like)(?:\s+to\s+(?:record|note(?:\s+down)?|add))?$/iu.test(q) ||
      /^(?:(?:please|kindly)[\s,，]+)?(?:i|we)(?:'d|’d)\s+like(?:\s+to\s+(?:record|note|add))?$/iu.test(q) ||
      /^(?:(?:(?:請|请|麻煩|麻烦)(?:幫我|帮我)?|幫我|帮我)[\s,，]*)?(?:我哋|我地|我們|我们|本方|我)?(?:仲|還|还|亦|也)?(?:(?:想|希望)(?:要|需要|記低|記錄|记录|新增)?|需要|要|要求|記低|記錄|记录|新增)$/u.test(q);
  }
  function sourceBoundPoliteLead(value:string):boolean {
    return /^(?:please|kindly|請|请|麻煩|麻烦)$/iu.test(norm(value));
  }
  const declarationCore=(q:string)=>/^(?:(?:please\s+)?(?:(?:i|we)\s+(?:also\s+)?)?(?:need|want|require|request|record|note|add|would like)\b|(?:i|we)(?:'d|’d) like\b|(?:i|we)\s+(?:have|prefer|am|are|use|work|live|plan)\b|(?:my|our)\s+|(?:我哋|我地|我們|我们|我|本方)?(?:仲|還|还|亦|也)?(?:想|需要|要|要求|有|用|希望|預計|预计|記低|记录|記錄|新增)|(?:請|请|麻煩|麻烦)(?:記低|記錄|记录|加|新增))/iu.test(q)||/^(?:(?:the|this|my|our)\s+)?[^;.!?]{1,100}\s+(?:has|have|is|are|contains|consists of|uses|holds)\s+\S/iu.test(q)||/^[^；。！？]{1,60}(?:共有|合共|合計|合计|有|係|是|為|为)\s*[^；。！？]+$/u.test(q);
  function declaration(q:string):boolean {
    if(declarationCore(q))return true;
    let core=q;
    while(core){
      const prefix=leadingConnector.exec(core)?.[0];
      if(!prefix)return false;
      core=core.slice(prefix.length);
      if(declarationCore(core))return true;
    }
    return false;
  }
  function factIn(q:string,fact:{key:string;value:unknown}):boolean {
    const value=fact.value;
    if(typeof value==='string')return norm(value).length>=2&&literal(q,value);
    // Numeric context must name its own field, not borrow another item's count.
    const key=fact.key.toLowerCase().split('_').filter(v=>!['count','size','number','amount','value','current','total'].includes(v));
    if(!key.length||!key.every(k=>literal(q,k)||literal(q,k+'s')))return false;
    if(typeof value==='number')return Number.isFinite(value)&&literal(q,String(value));
    if(!value||typeof value!=='object'||Array.isArray(value))return false;
    const o=value as Record<string,unknown>;
    return typeof o.amount==='number'&&Number.isFinite(o.amount)&&typeof o.unit==='string'&&
      Object.keys(o).every(k=>k==='amount'||k==='unit')&&literal(q,String(o.amount))&&literal(q,o.unit);
  }
  /** A context clause needs complete literal coverage. A typed label is only
   * transparent when that same field label and a colon occur in the source;
   * one matching value cannot conceal unrelated customer or merchant prose. */
  function sourceBoundLiteralCustomerContextClause(question:string,clause:string,proposed:unknown):boolean {
    const f=proposed as Frame|null,q=norm(clause),source=norm(question),at=source.indexOf(q);
    if(!f||f.operation!=="ADD_ITEM"||f.intent!=="customer_requirement"||f.confidence<.72||
       f.ambiguity?.is_ambiguous!==false||f.additive||f.customer_correction||f.explicit_negations.length||
       f.requested_facts.length||!f.demands?.length||f.demands.some(d=>d.source_type!=="general"||
         d.requested_facts.length||d.ambiguity.is_ambiguous||d.explicit_negations.length||d.customer_correction||Object.keys(d.constraints).length)||
       ![f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].every(v=>v==="none"||v==="unknown")||
       !q||at<0||source.indexOf(q,at+1)>=0||read.test(q)||control.test(q)||sourceBoundInformationSeeking(q)||
       f.entities.some(e=>literal(q,e.name)))return false;
    const covered=new Array<boolean>(q.length).fill(false);let matched=false;
    for(const fact of f.customer_facts??[]){
      const value=typeof fact.value==="string"?norm(fact.value):
        typeof fact.value==="number"&&Number.isFinite(fact.value)?String(fact.value):"";
      if(!value||(typeof fact.value==="string"&&value.length<2))continue;
      const start=q.indexOf(value),global=source.indexOf(value);
      if(start<0||q.indexOf(value,start+1)>=0||global<0||source.indexOf(value,global+1)>=0)continue;
      let fieldStart=start;
      const left=q.slice(0,start).trimEnd();
      if(left.endsWith(":")){
        const head=left.slice(0,-1).trimEnd();
        for(const label of [norm(fact.key),norm(fact.key.replace(/[_-]+/gu," "))]){
          const begin=head.length-label.length;
          if(label&&begin>=0&&head.slice(begin).toLowerCase()===label.toLowerCase()&&
             (begin===0||/[\s,;、]/u.test(head[begin-1]))){fieldStart=begin;break;}
        }
      }
      // A bare number is not an independently identified background field.
      if(typeof fact.value==="number"&&fieldStart===start)continue;
      covered.fill(true,fieldStart,start+value.length);matched=true;
    }
    const residue=q.split("").map((c,i)=>covered[i]?" ":c).join("")
      .replace(/\b(?:and|also|plus)\b|同埋|以及|及|和/giu," ").replace(/[\s,;:.!、。]+/gu,"");
    return matched&&!residue;
  }

  /** A bounded relation proof consumes only exact, already allocated fact
   * spans. The caller also checks all turn-level entity/number/demand spans. */

  /** The original mixed frame remains intact. Only a proved, exact disjoint
   * customer projection enters the existing pure ADD writer. Raw indices
   * are preserved; merchant quotes remain available for the separate KB path. */
  function sourceBoundF4MixedProjection(question:string,f:CommerceSemanticFrame|null|undefined):
    {text:string;frame:CommerceSemanticFrame;merchant_quotes:string[]}|null {
    if(!f||!isF4AddBackgroundFrame(f)||f.intent!=="mixed_customer_and_merchant_facts"||
      f.confidence<.72||f.ambiguity.is_ambiguous||f.additive||f.customer_correction||
      f.explicit_negations.length||control.test(question)||
      ![f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].every(v=>v==="none"||v==="unknown"))return null;
    const demands=f.demands??[];
    for(const d of demands){
      if(d.ambiguity.is_ambiguous||d.customer_correction||d.explicit_negations.length||
        new Set(d.subject_refs).size!==d.subject_refs.length)return null;
      if(["general","unknown"].includes(d.source_type)&&!d.requested_facts.length){if(Object.keys(d.constraints).length)return null;}
      else if(!["product","policy"].includes(d.source_type)||!d.requested_facts.length||
        (!read.test(norm(d.source_quote))&&!sourceBoundInformationSeeking(d.source_quote)))return null;
    }
    const partition=f4ExactMixedDemandPartition(question,demands.map(d=>({quote:d.source_quote,merchant:!(["general","unknown"].includes(d.source_type)&&!d.requested_facts.length)})));
    if(!partition)return null;
    const customer=partition.customer.map(i=>demands[i]),merchant=partition.merchant.map(i=>demands[i]);
    const facts=new Set(merchant.flatMap(d=>d.requested_facts.map(v=>norm(v).toLowerCase())));
    if(f.requested_facts.some(v=>!facts.has(norm(v).toLowerCase())))return null;
    const refs=new Set(customer.flatMap(d=>d.subject_refs));
    // No guessed ownership for merchant-only entities or cross-references.
    if(f.entities.some(e=>!refs.has(e.entity_ref))||[...refs].some(ref=>f.entities.filter(e=>e.entity_ref===ref).length!==1))return null;
    const frame:CommerceSemanticFrame={...f,intent:"customer_requirement",requested_facts:[],demands:customer};
    if(!sourceBoundPureRequirementEnvelope(partition.text,frame,"f4"))return null;
    return {text:partition.text,frame,merchant_quotes:merchant.map(d=>d.source_quote)};
  }

  function sourceBoundF4ContextClauseProof(question:string,clause:string,proposed:CommerceSemanticFrame,
    assigned:ReadonlyArray<{index:number;start:number;end:number}>,priorLabels:readonly string[]):"PROVEN"|"UNPROVEN_SAFE"|"UNSAFE" {
    const q=norm(clause),source=norm(question),at=source.indexOf(q);
    const evidence=bindCustomerFactEvidence(question,proposed);
    if(!evidence.valid)return "UNSAFE";
    if(!isF4PureAddBackgroundFrame(proposed)||!sourceBoundPureRequirementEnvelope(question,proposed,"f4")||
      !q||q.includes("@")||at<0||source.indexOf(q,at+1)>=0||
      read.test(q)||control.test(q)||sourceBoundInformationSeeking(q)||
      proposed.demands!.filter(d=>norm(d.source_quote).includes(q)).length!==1||
      [...proposed.entities.flatMap(e=>[e.name,e.entity_ref]),...priorLabels].some(label=>!!label&&literal(q,label)))return "UNSAFE";
    // Do not allow an allocated literal to hide a second action, quoted/former
    // value, contradiction, or explicit arithmetic request.
    if(/\b(?:used to|formerly|previously|but now|instead|no longer|want|need|would like|request|order|buy|purchase|book|pay|refund|calculate|compute|add up)\b|原先|以前|之前|曾經|曾经|而家轉|而家改|現在改|现在改|改為|改为|順便|顺便|另外要|仲要|再要|計算|计算|計下|算下|加埋/iu.test(q))return "UNSAFE";
    const ordered=[...assigned].sort((a,b)=>a.start-b.start),facts=proposed.customer_facts??[];
    if(!ordered.length||new Set(ordered.map(x=>x.index)).size!==ordered.length)return "UNSAFE";
    const allEvidence=[...evidence.bindings.values()];let legacyRoles=true,ownerLedRoles=true;
    const verdicts=new Map<number,RegistryFactVerdict>();
    const slots:Array<{key:string;value:string;numeric:boolean;labelOnly?:boolean}>=[];let skeleton="",cursor=0;
    for(const span of ordered){
      const fact=facts[span.index];
      if(!fact||span.start<cursor||span.end<=span.start||span.end>q.length||
        !/^[a-z][a-z0-9_]{0,79}$/iu.test(fact.key)||["__proto__","prototype","constructor"].includes(fact.key))return "UNSAFE";
      const anchored=evidence.bindings.get(span.index);
      if(anchored){
        // The supplied complete clause may include its terminal separator;
        // the shared clause splitter excludes it. Only punctuation/space may
        // differ at the boundaries, never a qualifier or another sentence.
        const quoted=source.slice(anchored.clause.start,anchored.clause.end);
        const core=quoted.replace(/^[,，;；.!！。\s]+|[,，;；.!！。\s]+$/gu,"");
        const coreStart=anchored.clause.start+quoted.indexOf(core);
        // Each fact may anchor its own complete relationship inside a
        // conjunction. The entire enclosing clause is still proved below;
        // an omitted qualifier, other fact or action cannot disappear here.
        const inside=coreStart>=at&&coreStart+core.length<=at+q.length;
        // One authoritative verdict for this fact. A registry proof covers
        // its whole quoted clause, so that clause may contain this slice.
        const verdict=registryFactRelation(question,fact.key,anchored,allEvidence);
        const spanning=verdict==="PROVEN"&&at>=anchored.clause.start&&at+q.length<=anchored.clause.end;
        if(!core||(!inside&&!spanning)||
            at+span.start<anchored.value.start||at+span.end>anchored.value.end)return "UNSAFE";
        verdicts.set(span.index,verdict);
        // The original role proof is consulted only where the registry does
        // not model the wording; it can never override a registry verdict.
        if((verdict==="UNKNOWN"||verdict==="DECLINED")&&!verifyBoundCustomerFactEvidenceRoles(question,fact.key,anchored))legacyRoles=false;
        // Structural roles for a grounded catalogue relation: the subject is
        // the clause's own leading owner and no role overlaps another.
        if(!anchored.subject||anchored.subject.start!==coreStart||
            (anchored.predicate.start<anchored.subject.end&&anchored.subject.start<anchored.predicate.end))ownerLedRoles=false;
      }
      const value=q.slice(span.start,span.end);
      const typed=!!fact.value&&typeof fact.value==="object"&&!Array.isArray(fact.value)&&
        Object.keys(fact.value).length===2&&Object.hasOwn(fact.value,"amount")&&Object.hasOwn(fact.value,"unit");
      const numeric=typeof fact.value==="number"||typed;
      const labelOnly=typeof fact.value==="boolean"||fact.value===null||
        (typeof fact.value==="object"&&!typed);
      if(!f4FactSurfaceSpans(q,fact.value).some(s=>s.start===span.start&&s.end===span.end))return "UNSAFE";
      skeleton+=q.slice(cursor,span.start)+"@"+slots.length+"@";
      slots.push({key:fact.key,value,numeric,labelOnly});cursor=span.end;
    }
    skeleton+=q.slice(cursor);
    if(literalCommerceNumberTokens(q).some(n=>!ordered.some(s=>n.start>=s.start&&n.end<=s.end)))return "UNSAFE";
    // ONE final semantic admission for the evidence and the no-evidence
    // route. A frame without evidence gets the same server-owned relation
    // contract over the spans the server allocated itself.
    const allocated=ordered.map(x=>[x.start,x.end] as const);
    ordered.forEach((x,i)=>{if(!verdicts.has(x.index))verdicts.set(x.index,registryClauseRelation(q,facts[x.index].key,allocated,i))});
    const all=ordered.map(x=>verdicts.get(x.index)!);
    // 1. A registry contradiction, protected meaning/key, non-current scope
    //    or an uncovered coordinated part is final on every route.
    if(all.some(v=>v==="MISMATCH"||v==="EXCLUDED"||v==="INCOMPLETE")||
        ordered.some(x=>customerFactKeyProtected(facts[x.index].key)))return "UNSAFE";
    const qualified=all.includes("QUALIFIED")||customerFactQualifierPresent(q);
    // 2. Every fact proved by its own registry relation.
    if(!qualified&&all.every(v=>v==="PROVEN"))return "PROVEN";
    // 3. Wording the registry does not model: only an original proof that
    //    actually reads the key (explicit label, typed alias with owner and
    //    affirmative relation, typed catalogue relation) may admit it. A shape
    //    that never reads the key, and any qualifier, admits nothing.
    if(!qualified){
      const trace={key_blind:false};
      const original=classifyF4ContextRelation({skeleton,slots},trace);
      if(original==="PROVEN"&&!trace.key_blind&&legacyRoles)return "PROVEN";
      // A catalogue relation that never reads the key is admitted only when
      // the key is grounded in this clause, identically with or without evidence.
      if(original==="PROVEN"&&trace.key_blind&&ownerLedRoles&&
          ordered.every(x=>customerFactKeyGrounded(facts[x.index].key,q)))return "PROVEN";
      if(legacyRoles&&proveCompositionalFactRelation({skeleton,slots}))return "PROVEN";
      // The original catalogue's own positively separated outcome is kept.
      if(legacyRoles&&original==="UNPROVEN_SAFE"&&!all.includes("DECLINED"))return "UNPROVEN_SAFE";
    }
    // 4. F4 positive safe separation: not the absence of a keyword, but a
    //    complete plan. The unresolved clause must be an affirmative
    //    first-person statement (UNKNOWN/QUALIFIED/PROVEN verdicts only), be
    //    the model's own separate demand with no subject, requested fact,
    //    constraint, correction, negation or ambiguity, name no requested or
    //    prior entity (proved above), carry no unallocated number (proved
    //    above), no request/action (proved above) and no reference into the
    //    requirement. The requirement itself is proved independently by the
    //    caller; nothing of this clause is stored or echoed.
    const owner=proposed.demands!.find(d=>norm(d.source_quote).includes(q))!;
    const separateDemand=!owner.subject_refs.length&&!owner.requested_facts.length&&
      !Object.keys(owner.constraints??{}).length&&!owner.customer_correction&&
      !owner.explicit_negations.length&&!owner.ambiguity.is_ambiguous&&
      ["general","unknown"].includes(owner.source_type)&&
      proposed.demands!.some(d=>d!==owner&&d.subject_refs.length>0);
    const referencesRequirement=/\b(?:it|its|them|they|their|that|those|these|this|one|ones|each|same|there|then|otherwise|too|also|as well|instead)\b|佢|它|這|这|呢|嗰|那|同樣|同样|一樣|一样|否則|否则|都要|亦要|也要/iu.test(q);
    return all.every(v=>v==="PROVEN"||v==="UNKNOWN"||v==="QUALIFIED")&&separateDemand&&!referencesRequirement?"UNPROVEN_SAFE":"UNSAFE";
  }

  function sourceBoundCustomerRequirementScope(question:string,proposed:unknown):Scope {
    const fail=():Scope=>({quotes:[],allCustomer:false,mixed:false});
    const f=proposed as Frame|null;
    if(!f||f.operation!=='ADD_ITEM'||!['customer_requirement','mixed_customer_and_merchant_facts'].includes(f.intent)||
      !(f.confidence>=.72)||f.ambiguity?.is_ambiguous!==false||f.additive!==false||f.customer_correction!==false||
      !Array.isArray(f.explicit_negations)||f.explicit_negations.length||
      ![f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].every(v=>v==='none'||v==='unknown')||
      !Array.isArray(f.entities)||!f.entities.length||!Array.isArray(f.demands)||!f.demands.length)return fail();
    const source=norm(question),spans:{start:number;end:number}[]=[];
    for(const d of f.demands){const q=norm(d.source_quote),start=source.indexOf(q);if(!q||start<0||source.indexOf(q,start+1)>=0)return fail();spans.push({start,end:start+q.length});}
    spans.sort((a,b)=>a.start-b.start);let at=0;
    for(const s of spans){if(s.start<at)return fail();const gap=source.slice(at,s.start);if(separators(gap)&&!(at===0&&greeting(gap)))return fail();at=s.end;}
    if(separators(source.slice(at)))return fail();
    const quotes:string[]=[];let merchant=0;
    for(const d of f.demands){
      const q=norm(d.source_quote);
      if(d.ambiguity?.is_ambiguous!==false||d.customer_correction||d.explicit_negations.length||new Set(d.subject_refs).size!==d.subject_refs.length)return fail();
      if(d.source_type==='product'||d.source_type==='policy'){
        if(!d.requested_facts.length||(!read.test(q)&&!sourceBoundInformationSeeking(q)))return fail();merchant++;continue;
      }
      if(d.source_type!=='general'||d.requested_facts.length||Object.keys(d.constraints).length||read.test(q)||sourceBoundInformationSeeking(q)||control.test(q))return fail();
      const es=d.subject_refs.map(ref=>f.entities.filter(e=>e.entity_ref===ref));
      if(es.some(e=>e.length!==1||e[0].confidence<.72||!literal(source,e[0].name)))return fail();
      const entityClause=es.length>0&&es.every(([e])=>literal(q,e.name)||e.quantity!==null&&literal(q,String(e.quantity))&&!!e.unit&&literal(q,e.unit));
      const contextClause=declaration(q)&&(f.customer_facts??[]).some(fact=>factIn(q,fact))||
        sourceBoundLiteralCustomerContextClause(question,q,f);
      if(!entityClause&&!contextClause)return fail();
      if(!declaration(q)&&!contextClause){let remainder=fold(q);for(const [e] of es)for(const piece of [e.name,e.quantity===null?'':String(e.quantity),e.unit??''])if(piece&&literal(remainder,piece))remainder=remainder.replace(fold(piece),' ');if(separators(remainder))return fail();}
      quotes.push(d.source_quote);
    }
    return {quotes,allCustomer:merchant===0&&quotes.length===f.demands.length&&!f.requested_facts.length,mixed:merchant>0&&quotes.length>0};
  }
  function sourceBoundRequirementBackgroundClause(question:string,clause:string,proposed:unknown,scope:Scope):boolean {
    const f=proposed as Frame|null,q=norm(clause),source=norm(question),at=source.indexOf(q);
    return !!f&&!!q&&at>=0&&source.indexOf(q,at+1)<0&&!read.test(q)&&!sourceBoundInformationSeeking(q)&&!control.test(q)&&(declaration(q)||sourceBoundLiteralCustomerContextClause(question,q,f))&&
      scope.quotes.filter(quote=>norm(quote).includes(q)).length===1&&!f.entities.some(e=>literal(q,e.name))&&
      (f.customer_facts??[]).some(fact=>factIn(q,fact));
  }
  /** Pure customer ADD declaration envelope. It only proves the source
   * speech/coverage boundary; the adapter and writer still prove every
   * subject, unit, count, revision and committed readback independently. */
  function sourceBoundPureRequirementEnvelope(question:string,proposed:unknown,proofMode:"declaration"|"f4"|"numeric"="declaration"):boolean {
    const f=proposed as Frame|null;
    if(!f||f.operation!=='ADD_ITEM'||f.intent!=='customer_requirement'||
       !(f.confidence>=.72)||f.ambiguity?.is_ambiguous!==false||f.additive!==false||f.customer_correction!==false||
       !Array.isArray(f.explicit_negations)||f.explicit_negations.length||f.requested_facts.length||
       ![f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].every(v=>v==='none'||v==='unknown')||
       !Array.isArray(f.entities)||!f.entities.length||!Array.isArray(f.demands)||!f.demands.length)return false;
    const source=norm(question);
    if(!source||source.length>1600||control.test(source))return false;
    const spans:{start:number;end:number}[]=[];
    for(const d of f.demands){
      if((d.source_type!=='general'&&!(proofMode!=='declaration'&&d.source_type==='unknown'))||d.requested_facts.length||Object.keys(d.constraints).length||
         d.ambiguity?.is_ambiguous!==false||d.customer_correction||d.explicit_negations.length||
         new Set(d.subject_refs).size!==d.subject_refs.length)return false;
      const q=norm(d.source_quote),start=source.indexOf(q);
      if(!q||start<0||source.indexOf(q,start+1)>=0)return false;
      spans.push({start,end:start+q.length});
    }
    if(f.entities.some(e=>e.confidence<.72||!literal(source,e.name)))return false;
    // A quote can omit a grammatical declaration introducer, never substantive
    // content. Recognise complete, bounded speech-act framing, not a product
    // name, feature list, or partial prefix of an unrepresented question.
    // Only a fully recognized grammatical introducer can fill a quote gap.
    let declared=declaration(source),at=0;
    // The same bounded introducer grammar also applies when Reading quotes the whole turn.
    for(let end=1;!declared&&end<=Math.min(source.length,100);end++){
      if(/[a-z0-9]$/i.test(source.slice(0,end))&&/^[a-z0-9]/i.test(source.slice(end)))continue;
      declared=sourceBoundDeclarationIntroducer(source.slice(0,end));
    }
    for(const span of spans.sort((a,b)=>a.start-b.start)){
      if(span.start<at)return false;
      const gap=source.slice(at,span.start);
      if(separators(gap)&&!(at===0&&greeting(gap))&&!(proofMode==="f4"&&sourceBoundHarmlessRemark(gap))){
        const g=gap.replace(new RegExp(clauseConnector.source,'giu'),' ').replace(/^[\s,，;；:：.!！、。]+|[\s,，;；:：.!！、。]+$/gu,'');
        if(!sourceBoundDeclarationIntroducer(g))return false;
        declared=true;
      }
      at=span.end;
    }
    if(separators(source.slice(at))&&!(proofMode==="f4"&&sourceBoundHarmlessRemark(source.slice(at))))return false;
    // In F4 the complete per-demand requirement plan proves the actual request
    // after context/courtesy partitioning; a leading background is not a veto.
    if(!declared&&proofMode!=="numeric"&&proofMode!=="f4")return false;
    // A non-possessive recipient within the introductory customer action
    // is not by itself a merchant fact. Keep every other original read veto.
    // This scoped exception is additionally constrained by the runtime's
    // exact subject/token/grammar residual proof, never by the model alone.
    const first=Math.min(...f.entities.map(e=>source.indexOf(norm(e.name))));
    let readText=source;
    if(first>0&&declaration(source.slice(0,first))){
      const pre=source.slice(0,first);
      readText=pre.replace(/你(?:哋|們|们)(?![的嘅])/gu,' ')+source.slice(first);
    }
    if(read.test(readText)||sourceBoundInformationSeeking(source))return false;
    return true;
  }
  /** Existing speech-act vetoes also cover the entire relative correction;
   * a full source quote is not itself permission to discard a merchant read. */
  function sourceBoundPureRelativeEnvelope(question:string):boolean {
    const q=norm(question);
    return !!q&&q.length<=1600&&!read.test(q)&&!control.test(q)&&
      /\b(?:reduce|decrease|increase|subtract|add|adjust|correct|change|update)\b|更正|修正|調整|调整|減|减|增加|加返|加回|改/iu.test(q)&&
      !sourceBoundInformationSeeking(q);
  }
  /** A fact-bound background is not accepted merely because it contains a
   * value. Require declaration syntax, or independently allocated context
   * content with only grammatical framing left in the caller's residual. */
  function sourceBoundPureContextDeclaration(clause:string):boolean {
    const q=norm(clause);
    return !read.test(q)&&!sourceBoundInformationSeeking(q)&&!control.test(q)&&
      (declaration(q)||/^(?:(?:i|we)\s+)?(?:plan|intend|expect|budget)\b|^(?:我哋|我地|我們|我们|我)?(?:打算|計劃|计划|預計|预计|預算|预算|總預算|总预算)/iu.test(q));
  }
  /** Source-level safety boundary for completing an unknown persisted quantity.
   * Reuse the existing speech/control vetoes; never interpret a provider's
   * SET_QUANTITY as authority to turn a read or conditional into a write.
   * Preserve a genuine disjoint merchant read only when its own quoted facet
   * and the quantity's exact source token have independent coverage. */
  function sourceBoundInitialQuantityCompletionScope(question:string,proposed:unknown,
    tokenText:string,targetRef:string,subjectName:string):boolean {
    const source=norm(question),token=norm(tokenText);
    if(!source||!token||source.length>1600||control.test(source))return false;
    if(!read.test(source)&&!sourceBoundInformationSeeking(source))return true;
    const f=proposed as Frame|null;
    if(!f?.demands?.length||!f.requested_facts.length||f.ambiguity.is_ambiguous||f.explicit_negations.length)return false;
    const tokenAt=source.indexOf(token);
    if(tokenAt<0||source.indexOf(token,tokenAt+1)>=0)return false;
    const spans:{start:number;end:number}[]=[];
    let mutations=0,merchantReads=0;
    for(const d of f.demands){
      const q=typeof d.source_quote==="string"?norm(d.source_quote):"",start=source.indexOf(q),end=start+q.length;
      if(!q||start<0||source.indexOf(q,start+1)>=0||d.ambiguity.is_ambiguous||d.explicit_negations.length)return false;
      spans.push({start,end});
      const reads=read.test(q)||sourceBoundInformationSeeking(q);
      const ownsToken=tokenAt>=start&&tokenAt+token.length<=end;
      if(reads){
        if(ownsToken||!d.requested_facts.length||!d.requested_facts.every(key=>f.requested_facts.includes(key)))return false;
        merchantReads++;continue;
      }
      if(ownsToken){
        if(!["general","unknown"].includes(d.source_type)||d.requested_facts.length||
          !d.subject_refs.length||d.subject_refs.some(ref=>ref!==targetRef&&fold(ref)!==fold(subjectName)))return false;
        mutations++;
      }
    }
    let at=0;
    for(const span of spans.sort((p,q)=>p.start-q.start)){
      if(span.start<at||separators(source.slice(at,span.start)))return false;
      at=span.end;
    }
    return !separators(source.slice(at))&&mutations===1&&merchantReads>0;
  }
  return {sourceBoundCustomerRequirementScope,sourceBoundRequirementBackgroundClause,sourceBoundPureRequirementEnvelope,sourceBoundPureRelativeEnvelope,sourceBoundPureContextDeclaration,sourceBoundInformationSeeking,sourceBoundDeclarationIntroducer,sourceBoundPoliteLead,sourceBoundLiteralCustomerContextClause,sourceBoundF4ContextClauseProof,sourceBoundF4MixedProjection,sourceBoundInitialQuantityCompletionScope};
})();
export const {sourceBoundCustomerRequirementScope,sourceBoundRequirementBackgroundClause,sourceBoundPureRequirementEnvelope,sourceBoundPureRelativeEnvelope,sourceBoundPureContextDeclaration,sourceBoundInformationSeeking,sourceBoundDeclarationIntroducer,sourceBoundPoliteLead,sourceBoundLiteralCustomerContextClause,sourceBoundF4ContextClauseProof,sourceBoundF4MixedProjection,sourceBoundInitialQuantityCompletionScope}=p2RequirementScope;

/** A quote may omit only the existing polite lead and punctuation. This is
 * shared by relative-delta admission, unit inheritance and committed reply;
 * it does not itself authorize a mutation or suppress a merchant question. */
export function sourceBoundPoliteQuote(text:string,quote:string):boolean {
  const norm=(value:string)=>value.normalize("NFKC").replace(/\s+/gu," ").trim();
  const source=norm(text),value=norm(quote),at=source.indexOf(value);
  if(!value||at<0||source.indexOf(value,at+1)>=0)return false;
  const prefix=source.slice(0,at).replace(/^[\s,;:.!、。]+|[\s,;:.!、。]+$/gu,"");
  return (!prefix||sourceBoundPoliteLead(prefix))&&/^[\s,;:.!、。]*$/u.test(source.slice(at+value.length));
}
