import { mixedScopedAreaReceipt, sourceAreaFrame, hasPairedSiteProposal,verifiedPairedSiteProposal,readPairedSiteReceipt,pairedSiteReply,PAIRED_SITE_KEY,PAIRED_SITE_PATH,PAIRED_SITE_REASON, hasScopedAreaProposal,verifiedScopedAreaProposal,readScopedAreaReceipt,scopedAreaReply,SCOPED_AREA_KEY,SCOPED_AREA_PATH,SCOPED_AREA_REASON } from "./contextual-customer-update.ts";
import { retainedRecapTargets } from "./conversation-recall.ts";
import { bindCustomerFactEvidence, sourceBoundHarmlessRemark, verifyBoundCustomerFactEvidenceRoles, semanticFactEvidencePresence, isEvidenceOnlyCustomerFactUpdate, factEvidenceText, customerFactKeyProtected, resolveBoundCustomerFactIdentity, literalCustomerFactIdentityParts, sourceLiteralCustomerFactRecordMatches, sourceCanonicalCustomerFactRecordMatches } from "./commerce-fact-evidence.ts";
/**
 * TASK A3 — Commerce state runtime adapter.
 *
 * This module owns capability-driven commerce extraction plus optional industry
 * profiles. A1 (contract) and A2 (reducer + authority) stay frozen and universal.
 *
 * Responsibilities:
 *  - load persistent commerce state for (conversation_id, company_id)
 *  - derive events for the current customer turn (A2 universal derivation plus
 *    A3 runtime hints), reduce them, and persist through
 *    public.upsert_conversation_commerce_state_v1 with source_message_id and
 *    expected revision (one retry on revision_conflict, never a blind overwrite)
 *  - resolve the answer authority (A2) and build the customer-facing answer for
 *    CONVERSATION_STATE / DETERMINISTIC_CALCULATION / SAFE_PROFESSIONAL_CONFIRMATION
 *    and transaction-summary intents, while letting CURRENT_KB_REQUIRED fall
 *    through to the existing authoritative KB retrieval path.
 */

import { matchesReferenceLabel } from "./industry-agent-registry.ts";
import { resolveSourceOwnedSubject,literalSourcePointerSpans,sourceOwnedSubjectLabels,customerOwnedDisplayLabel,safeCustomerDisplayText,canonicalUnitPartitions,renderCanonicalUnitPartition } from "./commerce-subject-resolution.ts";
import {
  type ConversationCommerceState,
  type CommerceQuantityEvidence,
  createEmptyConversationCommerceState,
  isConversationCommerceState,
  knownCommerceQuantity,
  totalKnownCommerceQuantity,
  verifyCommerceQuantityEvidence, literalCommerceNumberTokens, literalCommerceQuantityTokens,
} from "./commerce-state-contract.ts";
import { isCanonicalConversationMemory } from "./conversation-long-memory.ts";
import { exactProductIdentifiers } from "./natural-customer-response.ts";
import {
  type CommerceStateEvent,
  type CommerceTurnEntityHint,
  deriveCommerceEventsFromCustomerTurn,
  extractDeliveryPreference,
  parseAddressReplacementCorrection,
  reduceCommerceState,
} from "./commerce-state-reducer.ts";
import {
  type CommerceAnswerAuthority,
  type CommerceCalculationTerm,
  type CommerceDimensionAttribute,
  inferCommerceDimensionAttribute,
  isCurrentRequirementsRecap,
  isBareCommerceSubjectMention,
  customerSunExposure,
  withoutExcludedLookups,
  customerBusinessText,
  acceptsInitialAdviceGoalReading,
  sourceBoundCustomerRequirementScope, sourceBoundRequirementBackgroundClause, sourceBoundPureRequirementEnvelope,
  sourceBoundPureRelativeEnvelope, sourceBoundPureContextDeclaration, sourceBoundInitialQuantityCompletionScope,
  sourceBoundInformationSeeking, sourceBoundDeclarationIntroducer, sourceBoundPoliteLead,
  sourceBoundLiteralCustomerContextClause, sourceBoundPoliteQuote,
  isF4PureAddBackgroundFrame, isF4AddBackgroundFrame, sourceBoundF4ContextClauseProof, sourceBoundF4MixedProjection,
  f4FactSurfaceSpans, f4UniqueSpanAllocation, f4ProtectedClauseSlices, f4ExactMixedDemandPartition,
  requirementMutationText,
  splitCustomerOperationClauses,
  isReadOnlyCurrentStateAggregateQuery,
  isReadOnlyMemoryOrCurrentStateRecall,
  parseCommerceDimensionMeasurement,
  resolveCommerceAnswerAuthority,
  resolveCustomerRequestDecision,
  countObservationClauses,countFirstLiteralNumber,countFirstObservation,countObservationQueryMatches,
} from "./commerce-state-authority.ts";
import {
  buildCapabilityAwarePreorderNextStep,
  buildGenericCommerceEntityHints,
  renderEnglishRequirement,
} from "./commerce-capability-runtime.ts";
import { resumeCommittedLifecycleReply } from "./revision-bound-reply.ts";
import type { CommerceSemanticFrame } from "./commerce-semantic-frame.ts";
import {
  mergeCommerceEntityHints,
  semanticFrameToEntityHints,
  semanticFrameToStateEvents,
  bindReadingQuantities, sourceQuantityWriteVeto, sourceQuantityValueVeto, bindReadingNameOnlySubjects, readingFactTokenOwnership, type ReadingQuantityBinding,
  readingQuantityStateEvents, isReadingMixedQuantityRevision,
  readingLifecycleTarget,
  sourceBoundMixedCustomerFactEvents,
  sourceBoundCustomerDeclarationClauses,
} from "./commerce-semantic-adapter.ts";
import { industryEntityQuantityUnit, resolveIndustryContextualCandidate, resolveIndustryCustomerJourney, resolveIndustryRuntime } from "./industry-runtime-adapter.ts";
import { contextualUpdateEvents, readSourceBoundContextualGoal, resolveContextualCustomerUpdate, resolveSemanticContextualCandidate, verifiedCurrentScopeFacts } from "./contextual-customer-update.ts";
import { deriveTypedCustomerCalculation, isHistoricalOrConditionalCustomerCalculationRequest } from "./conversation-service-runtime.ts";
import type { ContextualDecision, ContextualSourceContext, SourceBoundContextualGoal, SourceBoundScopeFact } from "./contextual-customer-update.ts";
import {
  activeCustomerGoal,
  planCustomerJourney,
  customerRequestedQuantity,
  type CustomerJourneyPlan,
} from "./customer-journey-orchestration.ts";
import {
  b2JourneyTransactionBoundary,
  type B2TrustedCorrectionCommit,
  type B2TrustedJourneyProgress,
  type B2TrustedLifecycleCommit,
  readVerifiedScopedQuantityCorrection,
  resolveEntityLifecyclePlan,
  verifyEntityLifecycleTransition,
} from "./b2-journey-progress-contract.ts";
// Phase 1: no implicit industry or room vocabulary. Historic fields are
// retained for data compatibility, not for category detection or routing.
type InertVocabularyEntry = { key: string; aliases: readonly string[]; label: Record<CommerceLanguage, string> };
const CATEGORY_SPECS: readonly InertVocabularyEntry[] = [];
const ROOM_SPECS: readonly InertVocabularyEntry[] = [];

export type CommerceLanguage = "zh-TW" | "zh-CN" | "en";

export interface CommerceStateQueryResult {
  data: unknown;
  error: unknown;
}

export interface CommerceStateFilteredQuery {
  maybeSingle(): Promise<CommerceStateQueryResult>;
  eq?(column: string, value: string): CommerceStateFilteredQuery;
}

export interface CommerceStateDbClient {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): CommerceStateFilteredQuery;
    };
  };
  rpc(fn: string, params: Record<string, unknown>): Promise<CommerceStateQueryResult>;
}

export interface CommerceHistoryTurn {
  id?: string | null;
  role: string;
  content: string;
}

export interface CommerceRuntimeInput {
  conversation_id: string;
  company_id: string;
  source_message_id: string;
  text: string;
  language: CommerceLanguage;
  history?: CommerceHistoryTurn[];
  occurred_at?: string | null;
  semantic_frame?: CommerceSemanticFrame | null;
  industry_identifier?: string | null;
  /** Server-derived only: restores focus to one verified active topic. */
  trusted_product_topic_focus?: {
    topic: string;
    product: string;
    resolution_strategy: "PER_TOPIC_REFERENT_HISTORY";
  } | null;
}

export interface CommerceRuntimeOutcome {
  authority: CommerceAnswerAuthority;
  reply: string | null;
  revision: number;
  persist_result: string;
  reason: string;
  state_path?: string | null;
  calculation?: { expression: string; result: number; currency?: string | null } | null;
  source_owned_add_context_facts?: NonNullable<CommerceSemanticFrame["customer_facts"]>;
  source_owned_add_merchant_quotes?: string[];
  /** In-process ACK from independently verified committed requirement readback.
   * It is not KB evidence and never grants write or delivery authority. */
  source_owned_add_context_reply?: string;
  route: "commerce_state_answer" | "commerce_transaction_summary" | "commerce_kb_required" | "product_guidance" | "contextual_scoped_update";
  contextual_decision?: ContextualDecision;
  /** Private in-process B2 evidence. Never persist this object as metadata. */
  trusted_journey_progress?: B2TrustedJourneyProgress;
  trusted_correction_commit?: B2TrustedCorrectionCommit;
  trusted_lifecycle_commit?: B2TrustedLifecycleCommit;
}

export interface CommittedAddressCorrectionResolution {
  status: "RESOLVED";
  operation: "FULL_REPLACE" | "SCOPED_COMPONENT_UPDATE";
  address: string;
  source_message_id: string;
  reply: string;
  reason: "authoritative_address_correction_resolved";
}

export interface CommittedAddressCorrectionEvidence {
  text: string;
  source_message_id: string;
  language: CommerceLanguage;
  memory: {
    source_message_id: string;
    commerce_state_revision: number | null;
    current_customer_facts: Array<{
      key: string;
      value: unknown;
      authority: string;
      source_message_id?: string | null;
    }>;
    cancelled_or_superseded: Array<{
      key: string;
      value: unknown;
      source_message_id?: string | null;
    }>;
    latest_corrections: string[];
    open_questions: string[];
  } | null;
  commerce: {
    source_message_id: string;
    revision: number;
    state: ConversationCommerceState;
  } | null;
}

const COMMERCE_STATE_RPC = "upsert_conversation_commerce_state_v1" as const;
const MAX_HISTORY_TURNS = 24;

function clean(value: unknown, max = 1600): string {
  return typeof value === "string"
    ? value.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/* ------------------------------------------------------------------ *
 * A3 runtime extraction (generic capability layer + optional industry profiles)
 * ------------------------------------------------------------------ */

function matchedAliases(lower: string, aliases: readonly string[]): string[] {
  return aliases.filter((alias) => matchesReferenceLabel(lower,alias));
}

function detectCategories(text: string) {
  const lower = clean(text).toLowerCase();
  return CATEGORY_SPECS.filter((spec) => matchedAliases(lower, spec.aliases).length > 0);
}

type AttributeConstraintQueryResolution = {
  authority: CommerceAnswerAuthority;
  reason:
    | "read_only_attribute_constraint_query_resolved"
    | "read_only_attribute_constraint_query_unresolved";
  reply: string;
  state_path: string | null;
};

type PendingCheckAggregateResolution = {
  authority: CommerceAnswerAuthority;
  reason: "read_only_current_state_aggregate_query_resolved" | "read_only_current_state_aggregate_query_unresolved";
  reply: string;
  state_path: string | null;
};

type PendingCheckAggregateScope =
  | { mode: "global"; source_conflict?: true }
  | { mode: "entity"; entity_id: string | null };

function pendingCheckLabel(check: string, language: CommerceLanguage): string {
  const labels: Record<string, Record<CommerceLanguage, string>> = {
    installation_site_check: { "zh-TW": "安裝現場檢查", "zh-CN": "安装现场检查", en: "installation site check" },
    window_opening_check: { "zh-TW": "窗口尺寸檢查", "zh-CN": "窗口尺寸检查", en: "window-opening check" },
    wall_structure_check: { "zh-TW": "牆身承托檢查", "zh-CN": "墙体承托检查", en: "wall-structure check" },
    electrical_supply_check: { "zh-TW": "電力供應檢查", "zh-CN": "电力供应检查", en: "electrical-supply check" },
    drainage_check: { "zh-TW": "排水檢查", "zh-CN": "排水检查", en: "drainage check" },
  };
  return labels[check]?.[language] ?? clean(check, 120).replaceAll("_", " ");
}

function resolvePendingCheckAggregateScope(
  input: CommerceRuntimeInput,
  state: ConversationCommerceState,
  revision: number,
): PendingCheckAggregateScope {
  const text = clean(input.text);
  const lower = text.toLowerCase();
  const categories = detectCategories(text).map((category) => category.key);
  const rooms = detectRooms(text).map((room) => room.key);
  const semanticRefs = input.semantic_frame?.entities.flatMap((entity) => [
    clean(entity.entity_ref, 160),
    clean(entity.name, 160),
    clean(entity.category_hint, 160),
  ]).filter((value) => {
    const normalized = value.toLowerCase();
    return normalized.length >= 2 &&
      !["product", "item", "installation", "產品", "产品", "安裝", "安装"].includes(normalized) &&
      lower.includes(normalized);
  }) ?? [];
  const explicitDeictic = /(?:呢|這|这|嗰|那)(?:一|兩|两|二|\d+)?(?:部|件|個|个|樣|样|位)|\bthis\s+(?:one|item|unit|product|installation|refrigerator|fridge|air\s*conditioner)\b|\bfor\s+(?:this|the)\b/i.test(text);
  const active = state.entities.filter((entity) =>
    ["researching", "tentative", "confirmed"].includes(entity.status)
  );
  // A customer-named, already persisted product/service is a scoped read,
  // even when this industry has no registered vocabulary and the semantic
  // frame omits an entity. Never turn that question into a global aggregate.
  // Full recorded labels only: no partial category guess, raw-history
  // promotion, model-only name, new entity, or state mutation.
  // A named inactive item is still an entity-scoped question. Its absence
  // from the active candidates cannot turn the question into a global read.
  const sourceNamed = state.entities.filter((entity) =>
    entity.provenance.source_type === "customer" &&
    Boolean(entity.provenance.source_message_id) &&
    sourceOwnedSubjectLabels(entity).some((label) =>
      matchesReferenceLabel(text, label))
  );
  const sourceScope = categories.length > 0 || rooms.length > 0 ||
    semanticRefs.length > 0 || explicitDeictic || sourceNamed.length > 0;
  const frame = input.semantic_frame;
  const suppliedDemands = frame?.demands ?? [];
  // A demanded subject is not the same as an incidental model referent.
  // It must never disappear merely because no known customer alias matched.
  const demandedScope = suppliedDemands.some(demand => demand.subject_refs.length > 0);
  const explicitScope = sourceScope || demandedScope;
  const invalidOperation = Boolean(frame && (!["ASK_FACT", "NO_STATE_CHANGE"].includes(frame.operation) ||
    frame.customer_correction || frame.additive || frame.explicit_negations.length ||
    frame.customer_facts?.length));
  const invalidDemand = suppliedDemands.some(demand =>
    demand.customer_correction || demand.explicit_negations.length ||
    !clean(demand.source_quote,2400) || !text.includes(clean(demand.source_quote,2400)));
  if (!explicitScope) {
    // No demanded item needs resolving for an already admitted global,
    // committed-state aggregate. Incidental entity ambiguity/confidence does
    // not invalidate it; genuine domain/source/operation conflicts still do.
    // This path only selects a read scope, never a writer or a new fact.
    if (invalidOperation || invalidDemand || hasPendingCheckDomainAmbiguity(input))
      return { mode: "global", source_conflict: true };
    return { mode: "global" };
  }
  // A model-demanded scope without original-text corroboration cannot be
  // converted into either global or specific-item authority.
  if (invalidOperation || invalidDemand || (demandedScope && !sourceScope) ||
    frame?.ambiguity.is_ambiguous || suppliedDemands.some(demand => demand.ambiguity.is_ambiguous))
    return { mode: "entity", entity_id: null };
  // Confidence controls positive scoped selection, not validation of supplied evidence.
  const qualified = frame && ["ASK_FACT", "NO_STATE_CHANGE"].includes(frame.operation) &&
    frame.confidence >= 0.9 && !frame.ambiguity.is_ambiguous && !frame.customer_correction &&
    !frame.additive && !frame.customer_facts?.length && input.company_id &&
    input.conversation_id && input.source_message_id;
  const references = qualified ? frame.referents.filter(reference =>
    reference.source === "persistent_state" && reference.confidence >= 0.9) : [];
  const referenceIds = [...new Set(references.map(reference => reference.ref))];
  const selected = referenceIds.length === 1 ? active.filter(entity => entity.entity_id === referenceIds[0] &&
    entity.provenance.source_type === "customer" && Boolean(entity.provenance.source_message_id) &&
    ["researching", "tentative", "confirmed"].includes(entity.status)) : [];
  // This bound applies to the new selector, not the existing no-reading path.
  if (referenceIds.length && (!Number.isSafeInteger(revision) || revision < 1 || selected.length !== 1))
    return { mode: "entity", entity_id: null };

  let candidates = active.filter((entity) => {
    if (selected.length && selected[0].entity_id !== entity.entity_id) return false;
    // A duplicate customer label is ambiguous; competing canonical entities
    // must never be picked by array order or the previous topic.
    if (sourceNamed.length && !sourceNamed.some((named) =>
      named.entity_id === entity.entity_id)) return false;
    if (categories.length && !categories.includes(entity.category)) return false;
    if (rooms.length) {
      const room = entity.entity_id.split(":")[1] ?? "";
      if (!rooms.includes(room)) return false;
    }
    if (semanticRefs.length) {
      // A scoped operational read may select a customer's already persisted
      // product/service name or model. Never use a partial substring or a
      // semantic echo as proof of an unrelated canonical entity.
      const sourceLabels = [entity.entity_id, entity.category,
        ...sourceOwnedSubjectLabels(entity)].map((value) => clean(value, 160).toLowerCase());
      if (!semanticRefs.some((ref) =>
        sourceLabels.includes(clean(ref, 160).toLowerCase()))) return false;
    }
    return true;
  });
  if (!categories.length && !rooms.length && !semanticRefs.length && !sourceNamed.length &&
    !selected.length && explicitDeictic) {
    candidates = active;
  }
  const target = candidates.length === 1 ? candidates[0] : null;
  if (!target || target.provenance.source_type !== "customer" ||
    !target.provenance.source_message_id) return { mode: "entity", entity_id: null };
  if (frame?.referents.some(reference => reference.confidence >= 0.9 &&
    (reference.source === "persistent_state" ||
      state.entities.some(entity => entity.entity_id === reference.ref)) &&
    reference.ref !== target.entity_id)) return { mode: "entity", entity_id: null };
  // Validate only supplied demand facts. Empty/absent demand lists add no gate.
  const owned = state.entities.filter(entity => entity.provenance.source_type === "customer" &&
    Boolean(entity.provenance.source_message_id));
  for (const demand of suppliedDemands) for (const ref of demand.subject_refs) {
    const subject = clean(ref,160);
    if (!subject) return { mode: "entity", entity_id: null };
    const named = owned.filter(entity => [entity.entity_id,entity.category,...sourceOwnedSubjectLabels(entity)]
      .some(label => clean(label,160).toLowerCase() === subject.toLowerCase()));
    // A new name in the exact current quote is not a stored alias for this
    // item. Only a unique customer-owned canonical identity can bind it.
    if (named.length !== 1 || named[0].entity_id !== target.entity_id)
      return { mode: "entity", entity_id: null };
  }
  return { mode: "entity", entity_id: target.entity_id };
}

function hasPendingCheckDomainAmbiguity(input: CommerceRuntimeInput): boolean {
  const frame = input.semantic_frame;
  const ambiguities = [frame?.ambiguity, ...(frame?.demands ?? []).map(demand => demand.ambiguity)];
  return ambiguities.some(ambiguity => ambiguity?.is_ambiguous === true &&
    ambiguity.reasons.some((reason) =>
      /(?:incompatible|different|multiple)\s+(?:meaning|interpretation|domain)|(?:師傅|师傅|technician|professional).*(?:意思|含義|含义|meaning|ambiguous)/i.test(
        clean(reason, 240),
      )
    ));
}

function pendingCheckUnknownReply(
  language: CommerceLanguage,
  mode: PendingCheckAggregateScope["mode"],
): string {
  if (mode === "global") {
    if (language === "en") return "I can't confirm the current pending-check total from the available records.";
    if (language === "zh-CN") return "目前没有可核实的待确认事项记录，所以暂时无法确认总数。";
    return "而家未有可核實嘅待確認事項紀錄，所以暫時未能確認總數。";
  }
  if (language === "en") return "Which product or service do you mean? I can check the recorded pending items without changing them.";
  if (language === "zh-CN") return "你是指哪件商品或哪项服务？我可以查看对应的待确认事项，不会更改记录。";
  return "你係指邊件產品或邊項服務？我可以查看對應嘅待確認事項，唔會更改紀錄。";
}

function resolvePendingCheckAggregateQuery(
  input: CommerceRuntimeInput,
  state: ConversationCommerceState,
  revision: number,
): PendingCheckAggregateResolution | null {
  if (
    !isReadOnlyCurrentStateAggregateQuery(input.text, input.semantic_frame) &&
    !/(?:有咩|有什么|what).{0,18}(?:仲未|還沒|还没|未|not yet|outstanding|pending).{0,12}(?:confirm|確認|确认)|(?:仲未|還沒|还没|not yet).{0,12}(?:confirm|確認|确认).{0,12}(?:有咩|有什么|what)/i.test(input.text)
  ) return null;
  const scope = resolvePendingCheckAggregateScope(input, state, revision);
  if (scope.mode === "global" && scope.source_conflict) {
    const reply = input.language === "en"
      ? "I couldn't verify the current pending-check request. Please confirm what you want me to check."
      : input.language === "zh-CN"
        ? "暂时无法核实这次待确认事项查询。请确认你想查看哪些事项。"
        : "暫時未能核實今次待確認事項查詢。請確認你想查看邊啲事項。";
    return { authority: "INSUFFICIENT_INFORMATION", reason: "read_only_current_state_aggregate_query_unresolved", reply, state_path: null };
  }
  if (
    !Number.isSafeInteger(revision) || revision < 1 ||
    (scope.mode === "global" && hasPendingCheckDomainAmbiguity(input)) ||
    (scope.mode === "entity" &&
      (scope.entity_id === null || hasPendingCheckDomainAmbiguity(input)))
  ) {
    const reply = pendingCheckUnknownReply(input.language, scope.mode);
    return { authority: "INSUFFICIENT_INFORMATION", reason: "read_only_current_state_aggregate_query_unresolved", reply, state_path: null };
  }
  const scopedItems = state.installation.items.filter((item) =>
    item.status === "pending" &&
    (scope.mode === "global" || item.entity_id === scope.entity_id)
  );
  if (
    scope.mode === "entity" &&
    state.installation.pending_checks.length > 0 &&
    !state.installation.items.some((item) => Boolean(item.entity_id))
  ) {
    return {
      authority: "INSUFFICIENT_INFORMATION",
      reason: "read_only_current_state_aggregate_query_unresolved",
      reply: pendingCheckUnknownReply(input.language, scope.mode),
      state_path: null,
    };
  }
  const pending = [...new Set([
    ...(scope.mode === "global" ? state.installation.pending_checks : []),
    ...scopedItems.map((item) => item.kind),
  ].map((item) => clean(item, 160)).filter(Boolean))];
  const labels = pending.map((item) => pendingCheckLabel(item, input.language));
  const asksForList = /(?:邊啲|边啲|哪些|which\s+(?:checks?|items?)|what\s+(?:still\s+)?(?:needs?|requires?))/i.test(input.text);
  let reply: string;
  if (input.language === "en") {
    reply = pending.length === 0
      ? "There are currently no pending technician-confirmation items."
      : asksForList
      ? `The pending technician-confirmation item${pending.length === 1 ? " is" : "s are"}: ${labels.join(", ")}.`
      : `There ${pending.length === 1 ? "is" : "are"} currently ${pending.length} pending technician-confirmation item${pending.length === 1 ? "" : "s"}: ${labels.join(", ")}.`;
  } else if (input.language === "zh-CN") {
    reply = pending.length === 0 ? "目前没有待师傅确认的项目。" : asksForList ? `待师傅确认的是：${labels.join("、")}。` : `目前有 ${pending.length} 项待师傅确认：${labels.join("、")}。`;
  } else {
    reply = pending.length === 0 ? "而家冇待師傅確認嘅項目。" : asksForList ? `待師傅確認嘅係：${labels.join("、")}。` : `而家有 ${pending.length} 項要師傅確認：${labels.join("、")}。`;
  }
  return {
    authority: "CONVERSATION_STATE",
    reason: "read_only_current_state_aggregate_query_resolved",
    reply,
    state_path: scope.mode === "global"
      ? "installation.pending_checks"
      : `installation.items[entity_id=${scope.entity_id}]`,
  };
}

function semanticCategoryKeys(frame: CommerceSemanticFrame | null | undefined): string[] {
  if (!frame) return [];
  const values = [
    frame.topic,
    ...frame.entities.flatMap((entity) => [
      entity.category_hint ?? "",
      entity.entity_ref ?? "",
      entity.name ?? "",
    ]),
    ...frame.referents.map((referent) => referent.ref),
  ];
  const keys = new Set<string>();
  for (const value of values) {
    const normalized = clean(value, 160).toLowerCase();
    if (!normalized) continue;
    const exact = CATEGORY_SPECS.find((spec) => spec.key === normalized);
    if (exact) keys.add(exact.key);
    for (const category of detectCategories(normalized)) keys.add(category.key);
  }
  return [...keys];
}

function explicitCategoryKeys(text: string): string[] {
  return [...new Set(detectCategories(text).map((category) => category.key))];
}

/** An initialism is evidence only when it expands to the already stored,
 * uniquely active canonical topic AND the customer's original same-product
 * message contains those exact topic words. No trade-name translation table,
 * history-derived quantity, or new alias is created. */
function sourceAttestedTopicInitialism(
  customerSource: string, sourceSubject: string, canonicalTopic: string,
): boolean {
  const words = canonicalTopic.replace(/[_-]+/gu, " ").split(/\s+/u).filter(Boolean);
  if (words.length < 2 || words.length > 5 ||
      !words.every(word => /^[a-z]{2,32}$/iu.test(word)) ||
      !/^[a-z]{2,5}$/iu.test(sourceSubject)) return false;
  const initials = words.map(word => word[0].toUpperCase()).join("");
  return sourceSubject.toUpperCase() === initials &&
    matchesReferenceLabel(customerSource, words.join(" "));
}

/** The existing return-clause parser, shared by validation and the committed
 * literal alias receipt. It never derives a label from a category. */
function trustedResearchReturnSubject(text: string): string {
  const returning = text.split(/[，,；;。!?！？]/).find((part) =>
    /(?:講返|说回|講回|返去|回到|back\s+to|return\s+to)/i.test(part));
  return returning
    ? returning.replace(/^.*?(?:講返|说回|講回|返去|回到|back\s+to|return\s+to)\s*/iu, "")
      .replace(/^(?:(?:頭先|头先|之前|先前|剛才|刚才|嗰|呢|那|這|这|個|个|一|兩|两|件|部|台|隻|只|張|张|款|種|种)\s*|(?:the|my|our|that|this|previous|earlier|same|one|it)\b\s*)+/iu, "")
      .trim()
    : "";
}

export function validateTrustedProductTopicFocus(
  input: CommerceRuntimeInput,
  state: ConversationCommerceState,
): { valid: true } | { valid: false; reason: string } {
  const focus = input.trusted_product_topic_focus;
  if (!focus) return { valid: false, reason: "FOCUS_MISSING" };
  if (focus.resolution_strategy !== "PER_TOPIC_REFERENT_HISTORY") return { valid: false, reason: "UNTRUSTED_RESOLUTION_STRATEGY" };
  const explicitTopics = explicitCategoryKeys(input.text);
  const returning = input.text.split(/[，,；;。!?！？]/).find((part) =>
    /(?:講返|说回|講回|返去|回到|back\s+to|return\s+to)/i.test(part)
  );
  const returnTopics = returning ? explicitCategoryKeys(returning) : [];
  // After Phase 1 removed industry vocabulary, an empty returnTopics list
  // cannot prove that "back to <other item>" refers to the trusted focus.
  // A new explicit return subject must occur in customer-authored history
  // together with the exact focus product. Deictic-only returns can still
  // use the separately validated unique active focus. No industry noun list.
  const returnSubject = trustedResearchReturnSubject(input.text);
  if (returnSubject && !(input.history ?? []).some((turn) =>
    ["visitor", "user", "customer"].includes(turn.role) &&
    clean(turn.content).toUpperCase().includes(clean(focus.product).toUpperCase()) &&
    (matchesReferenceLabel(turn.content, returnSubject) ||
      sourceAttestedTopicInitialism(turn.content, returnSubject, focus.topic))
  )) return { valid: false, reason: "RETURN_SUBJECT_SOURCE_MISMATCH" };
  if (!(explicitTopics.length === 1 && explicitTopics[0] === focus.topic) &&
    !(returning && (returnTopics.length === 0 ||
      (returnTopics.length === 1 && returnTopics[0] === focus.topic)))) {
    return { valid: false, reason: "EXPLICIT_TOPIC_MISMATCH" };
  }
  const matchingActiveEntities = state.entities.filter((entity) => entity.category === focus.topic && entity.status !== "cancelled" && entity.status !== "deferred");
  if (matchingActiveEntities.length !== 1) return { valid: false, reason: "ACTIVE_TOPIC_ENTITY_NOT_UNIQUE" };
  const product = clean(focus.product).toUpperCase();
  if (product.length < 5 || !/[A-Z]/.test(product) || !/\d/.test(product)) return { valid: false, reason: "INVALID_EXPLICIT_PRODUCT" };
  if (!(input.history ?? []).some((turn) => clean(turn.content).toUpperCase().includes(product))) return { valid: false, reason: "PRODUCT_NOT_IN_SCOPED_HISTORY" };
  return { valid: true };
}

/** Project only validated source-bound research identity onto the existing unique entity. */
function trustedResearchFocusEvents(input: CommerceRuntimeInput, state: ConversationCommerceState): CommerceStateEvent[] {
  const focus = input.trusted_product_topic_focus;
  if (!focus || !validateTrustedProductTopicFocus(input, state).valid) return [];
  const entity = state.entities.find(e => e.category === focus.topic && e.status !== "cancelled" && e.status !== "deferred")!;
  const literal = trustedResearchReturnSubject(input.text);
  const canRetain = literal.length >= 2 && literal.length <= 160 && input.text.length <= 2400 && input.text.includes(literal) &&
    input.company_id.length > 0 && input.conversation_id.length > 0 && input.source_message_id.length > 0;
  const priorAliases = Array.isArray(entity.attributes.source_owned_recap_aliases)
    ? entity.attributes.source_owned_recap_aliases : [];
  const aliases = canRetain ? [...priorAliases.filter(value => value && typeof value === "object" &&
    !Array.isArray(value) && (value as Record<string, unknown>).alias !== literal).slice(-7), {
      contract: "source-owned-recap-alias-v1", alias: literal, entity_id: entity.entity_id,
      company_id: input.company_id, conversation_id: input.conversation_id,
      source_message_id: input.source_message_id, source_quote: input.text,
      model: clean(focus.product).toUpperCase(),
    }] : null;
  return [{ type: "SET_CONTEXT", topic: focus.topic },
    { type: "UPDATE_ENTITY", entity_id: entity.entity_id, patch: { model: clean(focus.product).toUpperCase(),
      ...(aliases ? { attributes: { source_owned_recap_aliases: aliases } } : {}) },
      provenance: { source_type: "customer", source_message_id: input.source_message_id, recorded_at: input.occurred_at ?? null } }];
}

/** Server-snapshot, original customer-owned exact referent. No industry alias
 * or singleton category grants an attribute scope. */
function trustedAttributeReferent(input:CommerceRuntimeInput,state:ConversationCommerceState):
 ConversationCommerceState["entities"][number]|null {
 const frame=input.semantic_frame;
 if(!frame||frame.confidence<0.90||frame.ambiguity.is_ambiguous||
    !input.company_id||!input.conversation_id||!input.source_message_id)return null;
 const refs=frame.referents.filter(r=>r.confidence>=0.90&&
    ["persistent_state","prior_turn"].includes(r.source));
 if(refs.length!==1)return null;
 const e=state.entities.find(e=>e.entity_id===refs[0].ref&&
    e.provenance.source_type==="customer"&&!!e.provenance.source_message_id&&
    !["cancelled","deferred","superseded"].includes(e.status));
 return e&&sourceOwnedSubjectLabels(e).some(label=>
    matchesReferenceLabel(input.text,label))?e:null;
}

/** A read-only semantic topic may select an exact stored category when that
 * category has one customer-owned subject. Selecting a subject is separate
 * from finding its dimension limit: a missing limit requires a targeted
 * clarification, not another product-identification question.
 * The model supplies no value and grants no writer action.
 * This also supports older canonical records that have no display-name alias;
 * no industry dictionary or raw-history constraint is restored. */
function canonicalDimensionReferent(
  input: CommerceRuntimeInput,
  state: ConversationCommerceState,
): { entity: ConversationCommerceState["entities"][number] | null; ambiguous: boolean } {
  const frame = input.semantic_frame;
  if (!frame || frame.operation !== "ASK_FACT" || frame.confidence < 0.9 ||
    frame.ambiguity.is_ambiguous || frame.customer_correction || frame.additive ||
    frame.explicit_negations.length || !input.company_id || !input.conversation_id ||
    !input.source_message_id || !isReadOnlyCommerceQuestion(input.text, frame))
    return { entity: null, ambiguous: false };
  const topic = clean(frame.topic, 160);
  const attribute = inferCommerceDimensionAttribute(input.text, frame);
  if (!topic || !attribute || !parseCommerceDimensionMeasurement(input.text))
    return { entity: null, ambiguous: false };
  const active = state.entities.filter(entity =>
    entity.provenance.source_type === "customer" && Boolean(entity.provenance.source_message_id) &&
    !["cancelled", "deferred", "superseded"].includes(entity.status));
  const candidates = active.filter(entity => entity.category === topic);
  if (candidates.length !== 1) return { entity: null, ambiguous: candidates.length > 1 };
  const entity = candidates[0];
  const named = active.filter(candidate => sourceOwnedSubjectLabels(candidate).some(label =>
    matchesReferenceLabel(input.text, label)));
  const conflictingReference = frame.referents.some(reference =>
    reference.confidence >= 0.9 &&
    (reference.source === "persistent_state" ||
      state.entities.some(stored => stored.entity_id === reference.ref)) &&
    reference.ref !== entity.entity_id);
  const conflictingEntity = frame.entities.some(candidate =>
    candidate.confidence >= 0.9 && ((candidate.category_hint && candidate.category_hint !== topic) ||
      (active.some(stored => stored.entity_id === candidate.entity_ref) &&
        candidate.entity_ref !== entity.entity_id)));
  if (named.some(candidate => candidate.entity_id !== entity.entity_id) ||
    conflictingReference || conflictingEntity)
    return { entity: null, ambiguous: false };
  return { entity, ambiguous: false };
}

/** A supplied semantic demand is additional evidence to verify, never a
 * reason to ignore an original-source conflict. This check applies equally
 * to literal and semantic selectors and does not invent missing readings. */
function dimensionDemandMatchesTarget(input: CommerceRuntimeInput,
  state: ConversationCommerceState, entityId: string | undefined): boolean {
  const frame = input.semantic_frame;
  if (!frame) return true;
  if (!["ASK_FACT", "NO_STATE_CHANGE"].includes(frame.operation) ||
    frame.ambiguity.is_ambiguous || frame.customer_correction || frame.additive ||
    frame.explicit_negations.length) return false;
  const target = entityId ? state.entities.find(entity => entity.entity_id === entityId) : null;
  const owned = state.entities.filter(entity => entity.provenance.source_type === "customer" &&
    Boolean(entity.provenance.source_message_id));
  if (target && frame.referents.some(reference => reference.confidence >= 0.9 &&
    (reference.source === "persistent_state" ||
      state.entities.some(entity => entity.entity_id === reference.ref)) &&
    reference.ref !== target.entity_id)) return false;
  for (const demand of frame.demands ?? []) {
    const quote = clean(demand.source_quote, 2400);
    if (!quote || !clean(input.text, 2400).includes(quote) ||
      demand.customer_correction || demand.ambiguity.is_ambiguous ||
      demand.explicit_negations.length) return false;
    for (const ref of demand.subject_refs) {
      const subject = clean(ref, 160);
      if (!subject) return false;
      const named = owned.filter(entity =>
        [entity.entity_id, entity.category, ...sourceOwnedSubjectLabels(entity)].some(label =>
          clean(label, 160).toLowerCase() === subject.toLowerCase()));
      // A newly mentioned name is evidence of the question's subject, not
      // evidence that it is this existing item. A literal quote alone cannot
      // merge the two subjects through a model-proposed topic.
      if (!target || named.length !== 1 || named[0].entity_id !== target.entity_id) return false;
    }
  }
  return true;
}
function resolveAttributeQueryCategory(input: CommerceRuntimeInput,
  state?:ConversationCommerceState): {
  category: string | null;
  ambiguous: boolean;
  entity_id?: string;
} {
  // Current-turn semantics outrank stale topic inheritance.  A unique explicit
  // category in the utterance is the strongest binding, followed by the
  // schema-constrained semantic frame, then the nearest prior customer topic.
  const current = explicitCategoryKeys(input.text);
  if (current.length > 1) return { category: null, ambiguous: true };
  if (current.length === 1) return { category: current[0], ambiguous: false };
  const bound=state?trustedAttributeReferent(input,state):null;
  if(bound)return {category:bound.category,entity_id:bound.entity_id,ambiguous:false};
  const canonical = state ? canonicalDimensionReferent(input, state) : null;
  if (canonical?.ambiguous) return { category: null, ambiguous: true };
  if (canonical?.entity) return { category: canonical.entity.category,
    entity_id: canonical.entity.entity_id, ambiguous: false };
  const semantic = semanticCategoryKeys(input.semantic_frame);
  if (semantic.length > 1) return { category: null, ambiguous: true };
  if (semantic.length === 1) return { category: semantic[0], ambiguous: false };

  for (const turn of input.history ?? []) {
    if (!["visitor", "user", "customer"].includes(turn.role)) continue;
    const recent = explicitCategoryKeys(turn.content);
    if (recent.length > 1) return { category: null, ambiguous: true };
    if (recent.length === 1) return { category: recent[0], ambiguous: false };
  }
  return { category: null, ambiguous: false };
}

function dimensionConstraintKey(attribute: CommerceDimensionAttribute): string[] {
  return [`max_${attribute}_mm`, `${attribute}_max_mm`, `${attribute}_mm`, attribute];
}

function numericConstraint(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value !== "string") return null;
  return (
    parseCommerceDimensionMeasurement(value)?.value_mm ??
    (/^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : null)
  );
}

function stateDimensionConstraint(
  state: ConversationCommerceState,
  category: string,
  attribute: CommerceDimensionAttribute,
  entityId:string|null=null,
): { value_mm: number; path: string } | null {
  const active=state.entities.filter(entity=>
    entity.category===category && (!entityId||entity.entity_id===entityId) &&
    entity.status!=="cancelled"&&entity.status!=="deferred");
  if (active.length === 1) {
    const entityIndex = state.entities.indexOf(active[0]);
    for (const key of dimensionConstraintKey(attribute)) {
      const value = numericConstraint(active[0].constraints[key]);
      if (value !== null) {
        return { value_mm: value, path: `entities.${entityIndex}.constraints.${key}` };
      }
    }
  }

  if(entityId)return null; // A specific item cannot inherit another's limit.
  const categoryConstraints = state.customer_constraints[category];
  if (isRecord(categoryConstraints)) {
    for (const key of dimensionConstraintKey(attribute)) {
      const value = numericConstraint(categoryConstraints[key]);
      if (value !== null) {
        return { value_mm: value, path: `customer_constraints.${category}.${key}` };
      }
    }
  }
  return null;
}

function maximumConstraintLanguage(text: string): boolean {
  return /(?:樓下|楼下|以下|上限|最多|唔好超過|不要超過|不超過|不超过|不能超過|不能超过|至多|≤|<=|at most|no more than|maximum|max\.?|under)/i.test(
    text,
  );
}

function parseProductDimension(text: string): {
  attribute: CommerceDimensionAttribute | null;
  value: number;
  unit: "mm";
  value_mm: number;
} | ReturnType<typeof parseCommerceDimensionMeasurement> {
  const explicit = parseCommerceDimensionMeasurement(text);
  if (explicit) return explicit;
  const compact = clean(text).match(/(\d{2,4}(?:\.\d+)?)\s*(闊|宽|高|深)(?:度)?/i);
  if (!compact) return null;
  const value = Number(compact[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const attribute: CommerceDimensionAttribute = /闊|宽/i.test(compact[2])
    ? "width"
    : /高/i.test(compact[2]) ? "height" : "depth";
  return { attribute, value, unit: "mm", value_mm: value };
}

function contextualConstraintAttribute(
  history: CommerceHistoryTurn[],
  index: number,
  category: string,
): CommerceDimensionAttribute | null {
  const direct = inferCommerceDimensionAttribute(history[index]?.content ?? "");
  if (direct) return direct;
  // A terse correction such as "595mm以下先啱" inherits only from the
  // nearest older compatible dimension statement.  A conflicting explicit
  // category closes the window instead of allowing cross-entity carryover.
  for (let offset = index + 1; offset < Math.min(history.length, index + 6); offset += 1) {
    const turn = history[offset];
    if (!["visitor", "user", "customer"].includes(turn.role)) continue;
    const categories = explicitCategoryKeys(turn.content);
    if (categories.length && !categories.includes(category)) break;
    const inherited = inferCommerceDimensionAttribute(turn.content);
    if (inherited) return inherited;
  }
  return null;
}


// Presentation only. A resolver category is not a customer-facing name.
// Use a verified active canonical subject's stored customer label, otherwise
// ask about the item in the customer's language without inventing a name.
function dimensionSubjectLabel(state: ConversationCommerceState, entityId: string | undefined,
  language: CommerceLanguage): string {
  const entity = entityId ? state.entities.find(candidate =>
    candidate.entity_id === entityId &&
    !["cancelled", "deferred", "superseded"].includes(candidate.status)) : undefined;
  return (entity ? customerOwnedDisplayLabel(entity) : null) ??
    (language === "en" ? "this item" : language === "zh-CN" ? "这件产品" : "呢件產品");
}

function dimensionLabel(attribute: CommerceDimensionAttribute, language: CommerceLanguage): string {
  const labels = {
    width: { "zh-TW": "闊度", "zh-CN": "宽度", en: "width" },
    height: { "zh-TW": "高度", "zh-CN": "高度", en: "height" },
    depth: { "zh-TW": "深度", "zh-CN": "深度", en: "depth" },
  } as const;
  return labels[attribute][language];
}

function formatMillimetres(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function resolveReadOnlyAttributeConstraintQuery(
  input: CommerceRuntimeInput,
  state: ConversationCommerceState,
  revision: number,
): AttributeConstraintQueryResolution | null {
  if (!isReadOnlyCommerceQuestion(input.text, input.semantic_frame)) return null;
  const measurement = parseCommerceDimensionMeasurement(input.text);
  if (!measurement) return null;

  let categoryResolution = resolveAttributeQueryCategory(input,state);
  if (!Number.isSafeInteger(revision) || revision < 1 ||
    !dimensionDemandMatchesTarget(input, state, categoryResolution.entity_id)) {
    categoryResolution = { category: null, ambiguous: true };
  }
  const attribute =
    inferCommerceDimensionAttribute(input.text, input.semantic_frame) ??
    (() => {
      const history = (input.history ?? []).filter((turn) =>
        ["visitor", "user", "customer"].includes(turn.role),
      );
      for (let index = 0; index < history.length; index += 1) {
        const candidate = contextualConstraintAttribute(
          history,
          index,
          categoryResolution.category ?? "",
        );
        if (candidate) return candidate;
      }
      return null;
    })();

  if (categoryResolution.ambiguous || !categoryResolution.category) {
    const value = `${measurement.value}${measurement.unit}`;
    const reply =
      input.language === "en"
        ? `Which product is the ${value} measurement for? I will compare it only with that product's current dimension constraint.`
        : input.language === "zh-CN"
          ? `这个 ${value} 尺寸是指哪类产品？我只会用该产品目前的尺寸限制来比较。`
          : `呢個 ${value} 尺寸係指邊類產品？我只會用該產品目前嘅尺寸限制去比較。`;
    return {
      authority: "INSUFFICIENT_INFORMATION",
      reason: "read_only_attribute_constraint_query_unresolved",
      reply,
      state_path: null,
    };
  }

  const category = categoryResolution.category;
  if (!attribute) {
    const product = dimensionSubjectLabel(state, categoryResolution.entity_id, input.language);
    const reply =
      input.language === "en"
        ? `For ${product}, does ${measurement.value}${measurement.unit} refer to its width, height or depth?`
        : input.language === "zh-CN"
          ? `你说的${product} ${measurement.value}${measurement.unit} 是指宽度、高度还是深度？`
          : `你講嘅${product} ${measurement.value}${measurement.unit} 係指闊度、高度定深度？`;
    return {
      authority: "INSUFFICIENT_INFORMATION",
      reason: "read_only_attribute_constraint_query_unresolved",
      reply,
      state_path: null,
    };
  }

  // Raw conversation history is context for interpretation, never evidence
  // that a customer constraint was committed. A comparison requires the
  // canonical, scoped Commerce state (or a persisted customer constraint).
  // A missing/ambiguous persisted limit must ask for the limit, not turn
  // an earlier uncommitted utterance into current customer authority.
  const constraint = stateDimensionConstraint(
    state, category, attribute, categoryResolution.entity_id ?? null,
  );
  if (!constraint) {
    const product = dimensionSubjectLabel(state, categoryResolution.entity_id, input.language);
    const dimension = dimensionLabel(attribute, input.language);
    const reply =
      input.language === "en"
        ? `What is the current ${dimension} limit for ${product}? I cannot safely compare ${measurement.value}${measurement.unit} with another product's state.`
        : input.language === "zh-CN"
          ? `${product}目前的${dimension}上限是多少？我不能用其他产品的状态来判断 ${measurement.value}${measurement.unit}。`
          : `${product}目前嘅${dimension}上限係幾多？我唔可以用其他產品嘅狀態去判斷 ${measurement.value}${measurement.unit}。`;
    return {
      authority: "INSUFFICIENT_INFORMATION",
      reason: "read_only_attribute_constraint_query_unresolved",
      reply,
      state_path: null,
    };
  }

  const candidateMm = measurement.value_mm;
  const limitMm = constraint.value_mm;
  const candidate = formatMillimetres(candidateMm);
  const limit = formatMillimetres(limitMm);
  const exceeds = candidateMm > limitMm;
  const reply =
    input.language === "en"
      ? exceeds
        ? `${candidate} mm exceeds your current ${limit} mm ${dimensionLabel(attribute, "en")} limit, so it is not recommended under the current requirement.`
        : `${candidate} mm is within your current ${limit} mm ${dimensionLabel(attribute, "en")} limit, so it can be considered on that dimension.`
      : input.language === "zh-CN"
        ? exceeds
          ? `${candidate}mm 超过你目前设定的 ${limit}mm ${dimensionLabel(attribute, "zh-CN")}上限，所以按现有条件不建议考虑。`
          : `${candidate}mm 没有超过你目前设定的 ${limit}mm ${dimensionLabel(attribute, "zh-CN")}上限，所以按这个尺寸条件可以考虑。`
        : exceeds
          ? `${candidate}mm 超過你目前設定嘅 ${limit}mm ${dimensionLabel(attribute, "zh-TW")}上限，所以按現有條件唔建議考慮。`
          : `${candidate}mm 冇超過你目前設定嘅 ${limit}mm ${dimensionLabel(attribute, "zh-TW")}上限，所以按呢個尺寸條件可以考慮。`;
  return {
    authority: "CONVERSATION_STATE",
    reason: "read_only_attribute_constraint_query_resolved",
    reply,
    state_path: constraint.path,
  };
}

/** A complete customer-supplied comparison may be answered without treating
 * the stated measurement as a request for a merchant's dimensions. This is a
 * read probe only: the existing dimension resolver supplies the actual answer.
 */
export function sourceBoundDimensionComparison(input: CommerceRuntimeInput, snapshot: {
  company_id: string; conversation_id: string; source_message_id: string | null;
  revision: number; state: ConversationCommerceState;
}): CommerceRuntimeOutcome | null {
  const frame = input.semantic_frame, source = clean(input.text, 2400);
  if (!frame || frame.operation !== "ASK_FACT" || frame.confidence < 0.9 ||
    frame.ambiguity.is_ambiguous || frame.customer_correction || frame.additive ||
    frame.explicit_negations.length || frame.customer_facts?.length || frame.entities.length ||
    frame.referents.length !== 1 || frame.demands?.length !== 1 ||
    !input.company_id?.trim() || !input.conversation_id?.trim() || !input.source_message_id?.trim() ||
    snapshot.company_id !== input.company_id || snapshot.conversation_id !== input.conversation_id ||
    !snapshot.source_message_id?.trim() || !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 1 ||
    !isConversationCommerceState(snapshot.state) || !source || source.length > 600 ||
    /["“”「」『』`\n]/u.test(input.text) ||
    ![frame.transaction_state, frame.payment_state, frame.booking_state, frame.fulfillment_state]
      .every(value => value === "none" || value === "unknown")) return null;
  const measurement = parseCommerceDimensionMeasurement(source);
  const axis = inferCommerceDimensionAttribute(source);
  const demand = frame.demands[0];
  if (!measurement || !axis || frame.requested_facts.length !== 1 || frame.requested_facts[0] !== axis ||
    demand.requested_facts.length !== 1 || demand.requested_facts[0] !== axis ||
    !["general", "unknown"].includes(demand.source_type) || clean(demand.source_quote, 2400) !== source ||
    clean(demand.question, 2400) !== source || demand.subject_refs.length !== 1 ||
    demand.customer_correction || demand.ambiguity.is_ambiguous || demand.explicit_negations.length ||
    Object.keys(demand.constraints).length) return null;
  const reference = frame.referents[0];
  if (reference.confidence < 0.9 || !["persistent_state", "prior_turn"].includes(reference.source)) return null;
  const norm = (value: string) => value.normalize("NFKC").trim().toLowerCase();
  const candidates = snapshot.state.entities.filter(entity =>
    sourceOwnedSubjectLabels(entity).some(label => matchesReferenceLabel(source, label)));
  if (candidates.length !== 1) return null;
  const target = candidates[0], labels = sourceOwnedSubjectLabels(target);
  if (target.provenance.source_type !== "customer" || !target.provenance.source_message_id?.trim() ||
    ["cancelled", "deferred", "superseded"].includes(target.status)) return null;
  const binds = (value: string) => value === target.entity_id || labels.includes(norm(value));
  if (!binds(reference.ref) || !binds(demand.subject_refs[0]) ||
    (frame.topic && !labels.includes(norm(frame.topic)))) return null;
  // Reuse the existing unit parser; a raw source span is used only to prove
  // that no second clause, merchant fact or unquoted measurement is omitted.
  const spans = (source.match(/\d{1,5}(?:\.\d+)?\s*(?:mm|毫米|cm|厘米|公分|inch(?:es)?|吋)(?![\p{L}\p{N}])/giu) ?? [])
    .filter(value => parseCommerceDimensionMeasurement(value));
  if (spans.length !== 1 || parseCommerceDimensionMeasurement(spans[0])?.value_mm !== measurement.value_mm) return null;
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const complete = labels.some(label => {
    const name = escape(label), number = escape(spans[0]);
    return new RegExp(`^(?:would ${name} ${axis}|(?:back to ${name}:\\s*)would (?:a )?${axis}(?: of)?)\\s+${number}\\s+fit[?？]?$`, "iu").test(source);
  });
  if (!complete) return null;
  const boundFrame: CommerceSemanticFrame = { ...frame,
    referents: [{ ...reference, ref: target.entity_id }],
    demands: [{ ...demand, subject_refs: [target.entity_id] }] };
  const result = resolveReadOnlyAttributeConstraintQuery({ ...input, semantic_frame: boundFrame }, snapshot.state, snapshot.revision);
  return result?.authority === "CONVERSATION_STATE" && result.reason === "read_only_attribute_constraint_query_resolved" && result.state_path
    ? { ...result, revision: snapshot.revision, persist_result: "read_only", route: "commerce_state_answer" } : null;
}

export async function readSourceBoundDimensionComparison(db: CommerceStateDbClient,
  input: CommerceRuntimeInput): Promise<CommerceRuntimeOutcome | null> {
  if (input.semantic_frame?.operation !== "ASK_FACT" || !parseCommerceDimensionMeasurement(input.text)) return null;
  const scoped = db.from("conversation_commerce_state")
    .select("company_id,conversation_id,source_message_id,revision,state")
    .eq("conversation_id", input.conversation_id);
  if (typeof scoped.eq !== "function") throw new Error("commerce_state_scope_filter_unavailable");
  const { data, error } = await scoped.eq("company_id", input.company_id).maybeSingle();
  if (error) throw new Error("commerce_state_read_failed");
  if (!isRecord(data) || !isConversationCommerceState(data.state)) return null;
  if (data.company_id !== input.company_id || data.conversation_id !== input.conversation_id)
    throw new Error("commerce_state_scope_mismatch");
  return sourceBoundDimensionComparison(input, { company_id: input.company_id, conversation_id: input.conversation_id,
    source_message_id: typeof data.source_message_id === "string" ? data.source_message_id : null,
    revision: Number(data.revision), state: data.state });
}

type CanonicalQuantityRead =
  | { kind: "not_applicable" }
  | { kind: "unresolved" }
  | { kind: "resolved"; entity: ConversationCommerceState["entities"][number] };

/** Read one already committed quantity from an exact semantic category. A
 * reading selects the record; its proposed numbers never supply the answer.
 * A rejected qualified selector cannot fall through to singleton inference.
 * No reading / no exact topic retains the existing read-only compatibility. */
function canonicalQuantityReferent(input: CommerceRuntimeInput,
  state: ConversationCommerceState, revision: number): CanonicalQuantityRead {
  const frame = input.semantic_frame;
  const quantityFields = new Set(["quantity", "current_quantity"]);
  if (!frame || frame.operation !== "ASK_FACT" || frame.confidence < 0.9 ||
    !frame.requested_facts.length || !frame.requested_facts.every(fact => quantityFields.has(fact)) ||
    !input.company_id || !input.conversation_id || !input.source_message_id ||
    !isReadOnlyCommerceQuestion(input.text, frame)) return { kind: "not_applicable" };
  const topic = clean(frame.topic, 160);
  if (!topic) return { kind: "not_applicable" };
  const unresolved: CanonicalQuantityRead = { kind: "unresolved" };
  if (!Number.isSafeInteger(revision) || revision < 1 ||
    frame.ambiguity.is_ambiguous || frame.customer_correction || frame.additive ||
    frame.explicit_negations.length || frame.customer_facts?.length ||
    (frame.demands ?? []).some(demand => demand.customer_correction || demand.ambiguity.is_ambiguous ||
      demand.explicit_negations.length || demand.requested_facts.some(fact => !quantityFields.has(fact)))) return unresolved;
  const owned = state.entities.filter(entity => entity.provenance.source_type === "customer" &&
    Boolean(entity.provenance.source_message_id));
  const active = owned.filter(entity =>
    ["researching", "tentative", "confirmed"].includes(entity.status));
  const matches = active.filter(entity => entity.category === topic);
  if (matches.length !== 1) return unresolved;
  const entity = matches[0], count = customerRequestedQuantity(entity);
  if (count === null || !Number.isFinite(count) || count < 0 ||
    (count === 0 && entity.attributes.quantity_basis !== "customer_explicit")) return unresolved;
  if (active.some(candidate => candidate.entity_id !== entity.entity_id &&
    sourceOwnedSubjectLabels(candidate).some(label => matchesReferenceLabel(input.text, label))) ||
    frame.referents.some(reference => reference.confidence >= 0.9 &&
      (reference.source === "persistent_state" || active.some(candidate => candidate.entity_id === reference.ref)) &&
      reference.ref !== entity.entity_id) ||
    frame.entities.some(candidate => candidate.quantity !== null || (candidate.confidence >= 0.9 &&
      ((candidate.category_hint && candidate.category_hint !== topic) ||
        (candidate.entity_ref && candidate.entity_ref !== entity.entity_id))))) return unresolved;
  for (const demand of frame.demands ?? []) {
    const quote = clean(demand.source_quote, 2400);
    if (!quote || !clean(input.text, 2400).includes(quote)) return unresolved;
    for (const ref of demand.subject_refs) {
      const subject = clean(ref, 160);
      if (!subject) return unresolved;
      const named = owned.filter(candidate =>
        [candidate.entity_id, candidate.category, ...sourceOwnedSubjectLabels(candidate)]
          .some(label => clean(label, 160).toLowerCase() === subject.toLowerCase()));
      if (named.length && (named.length !== 1 || named[0].entity_id !== entity.entity_id)) return unresolved;
      if (!named.length && !matchesReferenceLabel(quote, subject)) return unresolved;
    }
  }
  return { kind: "resolved", entity };
}

// The retired scalar must not become an unrelated entity quantity through the generic fallback.
const RETIRED_LEGACY_COUNT_RECALL = Symbol("retired_legacy_count_recall");

/** Legacy entity status is a customer-owned, read-only fact. An accepted
 * Reading must bind an exact named target to the unique original Visitor ID.
 * Existing source-owned aliases continue through the original authority path.
 * Internal IDs, categories, missing history and sole-item defaults prove nothing. */
function sourceBoundLegacyStatusRead(
  input: CommerceRuntimeInput, state: ConversationCommerceState, revision: number,
): { kind: "not_applicable" | "unresolved" } | { kind: "resolved"; path: string } {
  const frame = input.semantic_frame;
  if (!frame || frame.operation !== "ASK_FACT" ||
      frame.requested_facts.length !== 1 || frame.requested_facts[0] !== "entity_status")
    return { kind: "not_applicable" };
  // Do not add a new history requirement to already source-owned label reads.
  if (state.entities.some(entity => entity.provenance.source_type === "customer" &&
      Boolean(entity.provenance.source_message_id) && sourceOwnedSubjectLabels(entity).some(label =>
      label !== entity.entity_id.toLowerCase() && matchesReferenceLabel(input.text, label))))
    return { kind: "not_applicable" };
  const unresolved = { kind: "unresolved" } as const;
  // A completed status inside a yes/no question is descriptive. Keep the
  // remaining text intact so a separate requested action still vetoes the read.
  const actionText = input.text.replace(
    /((?:係咪|是否|是不是)\s*)(?:(?:已經|已经|已)\s*(?:取消|移除|刪除|删除)|(?:取消|移除|刪除|删除)(?:咗|了))/u,
    "$1",
  );
  if (frame.confidence < 0.90 || frame.ambiguity.is_ambiguous ||
      frame.customer_correction || frame.additive || frame.explicit_negations.length ||
      frame.customer_facts?.length || !isReadOnlyCommerceQuestion(actionText, frame) ||
      !input.company_id || !input.conversation_id || !input.source_message_id ||
      !Number.isSafeInteger(revision) || revision < 1 || frame.entities.length !== 1) return unresolved;
  const proposed = frame.entities[0];
  const name = typeof proposed.name === "string" ? proposed.name.normalize("NFKC").trim() : "";
  if (!proposed.entity_ref || proposed.confidence < 0.90 || proposed.quantity !== null ||
      name.length < 2 || name.length > 160 || !matchesReferenceLabel(input.text, name)) return unresolved;
  const targets = state.entities.filter(entity => entity.entity_id === proposed.entity_ref);
  if (targets.length !== 1) return unresolved;
  const target = targets[0], source = target.provenance.source_message_id;
  if (target.provenance.source_type !== "customer" || !source || source === input.source_message_id ||
      !safeCustomerDisplayText(name, target.entity_id) || name.toLowerCase() === target.category.toLowerCase() ||
      sourceOwnedSubjectLabels(target).length ||
      state.entities.filter(entity => entity.provenance.source_message_id === source).length !== 1) return unresolved;
  const refMatches = (ref: string) => ref === target.entity_id ||
    ref.normalize("NFKC").trim().toLowerCase() === name.toLowerCase();
  if (frame.referents.some(ref => ref.confidence >= 0.72 &&
      (!["persistent_state", "prior_turn"].includes(ref.source) || !refMatches(ref.ref)))) return unresolved;
  const demands = frame.demands ?? [];
  if (demands.length !== 1 || demands[0].ambiguity.is_ambiguous ||
      demands[0].customer_correction || demands[0].explicit_negations.length ||
      demands[0].requested_facts.length !== 1 || demands[0].requested_facts[0] !== "entity_status" ||
      demands[0].source_quote.normalize("NFKC").trim() !== input.text.normalize("NFKC").trim() ||
      !demands[0].subject_refs.length || !demands[0].subject_refs.every(refMatches)) return unresolved;
  const rows = (input.history ?? []).filter(row => row.id === source);
  if (rows.length !== 1 || rows[0].role !== "visitor" || !matchesReferenceLabel(rows[0].content, name))
    return unresolved;
  if (state.entities.some(entity => entity !== target &&
      (sourceOwnedSubjectLabels(entity).some(label => matchesReferenceLabel(input.text, label)) ||
       (entity.provenance.source_message_id && (input.history ?? []).some(row =>
         row.id === entity.provenance.source_message_id && row.role === "visitor" &&
         matchesReferenceLabel(row.content, name)))))) return unresolved;
  return { kind: "resolved", path: `entities.${state.entities.indexOf(target)}.status` };
}

function compatibleQuantityStatePath(
  input: CommerceRuntimeInput,
  state: ConversationCommerceState,
  canonicalQuantity: ConversationCommerceState["entities"][number] | null = null,
): string | null | typeof RETIRED_LEGACY_COUNT_RECALL {
  const requested = (input.semantic_frame?.requested_facts ?? []).join(" ");
  const text = clean(input.text);
  const deliveryFields: Array<[RegExp, keyof ConversationCommerceState["delivery"]]> = [
    [/(?:地址|address|邊座|哪座)/i, "address"],
    [/(?:收貨人|收货人|recipient)/i, "recipient_name"],
    [/(?:電話|电话|phone|contact)/i, "recipient_phone"],
    [/(?:送(?:貨|货)?.{0,8}(?:星期|邊日|边日|日期|幾時|几时)|delivery\s*(?:day|date)|preferred_date)/i, "preferred_date"],
  ];
  for (const [pattern, field] of deliveryFields) {
    if ((pattern.test(text) || new RegExp(String(field), "i").test(requested)) && state.delivery[field] != null) return `delivery.${field}`;
  }
  if (/(?:舊機|旧机|舊冷氣|旧空调).{0,12}(?:拆|移除)|(?:拆|移除).{0,12}(?:舊機|旧机)/i.test(text)) {
    return RETIRED_LEGACY_COUNT_RECALL;
  }
  if (/(?:匹數|匹数|幾匹|几匹|horsepower|\bhp\b)/i.test(text + " " + requested)) {
    const resolved = resolveAttributeQueryCategory(input);
    if (!resolved.ambiguous && resolved.category) {
      const compatible = state.entities.filter((entity) => entity.category === resolved.category && entity.status !== "cancelled" && entity.status !== "deferred");
      const facts = compatible.map((entity) => ({ index: state.entities.indexOf(entity), value: entity.attributes["horsepower"] })).filter((item) => item.value != null);
      if (facts.length === 1) return `entities.${facts[0].index}.attributes.horsepower`;
    }
    return null;
  }
  if (
    /(?:狀態|状态|status|已取消|取消咗|取消了|仲要|仍然要|still active|cancelled|canceled)/i.test(
      input.text,
    ) ||
    /(?:status|current_state)/i.test(requested)
  )
    return null;
  const asksQuantity =
    /(?:quantity|current_quantity)/i.test(requested) ||
    /(?:數量|数量|quantity|how many|幾多|几多|多少)/i.test(input.text) ||
    /(?:記唔記得|记不记得|記得嗎|记得吗|仲記得|还记得|還記得|頭先|头先|do you remember|remind me).{0,30}(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:部|台|件|個|个|套)/i.test(
      input.text,
    ) ||
    /(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:部|台|件|個|个|套).{0,20}(?:定|還是|还是|or).{0,20}(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:部|台|件|個|个|套)/i.test(
      input.text,
    );
  if (!asksQuantity) return null;
  // A typed request for a different fact (including another count) is not
  // authority to read the selected entity's purchase quantity.
  const requestedFacts = input.semantic_frame?.requested_facts ?? [];
  if (input.semantic_frame?.operation === "ASK_FACT" && requestedFacts.length &&
      !requestedFacts.some(fact => /(?:^|[_\s])quantity(?:$|[_\s])/iu.test(fact))) {
    return RETIRED_LEGACY_COUNT_RECALL;
  }
  if (canonicalQuantity) return `entities.${state.entities.indexOf(canonicalQuantity)}.quantity`;
  const resolved = resolveAttributeQueryCategory(input);
  if (resolved.ambiguous || !resolved.category) return null;
  const compatible = state.entities.filter(
    (entity) =>
      entity.category === resolved.category &&
      entity.status !== "cancelled" &&
      entity.status !== "deferred",
  );
  if (compatible.length !== 1) return null;
  return `entities.${state.entities.indexOf(compatible[0])}.quantity`;
}


function detectRooms(text: string) {
  const lower = clean(text).toLowerCase();
  return ROOM_SPECS.filter((spec) => matchedAliases(lower, spec.aliases).length > 0);
}

function detectReferencedRooms(text: string) {
  const rooms = new Map(detectRooms(text).map((room) => [room.key, room]));
  // Cantonese commonly shortens 客廳 to 個廳/我個廳 in a follow-up.  Treat
  // that as a referent only; buildCommerceEntityHints continues to require a
  // full room alias, so a first-turn aggregate such as "兩間房加個廳" is not
  // collapsed into one scoped entity.
  if (/(?:我(?:個|个)?|呢(?:個|个)|這(?:個|个)|这(?:个|個)|嗰(?:個|个)|果(?:個|个))?\s*(?:個|个)?(?:廳|厅)(?!房)/i.test(clean(text))) {
    const livingRoom = ROOM_SPECS.find((room) => room.key === "living_room");
    if (livingRoom) rooms.set(livingRoom.key, livingRoom);
  }
  return [...rooms.values()];
}

function entityLabel(entity: ConversationCommerceState["entities"][number], language: CommerceLanguage): string {
  return customerOwnedDisplayLabel(entity) ??
    (language === "en" ? "recorded item" : language === "zh-CN" ? "已记录项目" : "已記錄項目");
}

/** Build entity hints from the whole conversation so state survives topic drift. */
export function buildCommerceEntityHints(texts: string[]): CommerceTurnEntityHint[] {
  const hints = new Map<string, CommerceTurnEntityHint>();
  for (const raw of texts) {
    const text = clean(raw);
    if (!text) continue;
    const categories = detectCategories(text);
    if (categories.length) {
      const rooms = detectRooms(text);
      const models = exactProductIdentifiers(text);
      const model = categories.length === 1 && rooms.length <= 1 && models.length === 1
        ? models[0] : null;
      for (const category of categories) {
        const scopes = rooms.length ? rooms : [null];
        for (const room of scopes) {
          const entityId = room ? `${category.key}:${room.key}` : `${category.key}:unscoped`;
          if (hints.has(entityId)) continue;
          hints.set(entityId, {
            entity_id: entityId,
            category: category.key,
            model,
            aliases: [...category.aliases, ...(room ? room.aliases : []), ...(model ? [model] : [])],
          });
        }
      }
      continue;
    }
    for (const hint of buildGenericCommerceEntityHints([text])) {
      const existing = hints.get(hint.entity_id);
      if (!existing) hints.set(hint.entity_id, hint);
      else hints.set(hint.entity_id, {
        ...existing,
        aliases: [...new Set([...(existing.aliases ?? []), ...(hint.aliases ?? [])])],
        attributes: { ...(existing.attributes ?? {}), ...(hint.attributes ?? {}) },
      });
    }
  }
  return [...hints.values()];
}

function hintsMentionedInTurn(text: string, hints: CommerceTurnEntityHint[], state?: ConversationCommerceState): CommerceTurnEntityHint[] {
  const lower = clean(text).toLowerCase();
  const categories = detectCategories(text).map((x) => x.key);
  const rooms = categories.length > 0
    ? detectRooms(text)
    : detectReferencedRooms(text);
  return hints.filter((hint) => {
    const entity=state?.entities.find(e=>e.entity_id===hint.entity_id);
    // Only names recorded in a customer-owned canonical entity, never a
    // category/profile alias, can select a historic non-generic subject.
    const storedLabels=entity?.provenance.source_type==="customer" ? [
      entity.model, entity.attributes.product_name, entity.attributes.name,
      ...(Array.isArray(entity.attributes.customer_subject_aliases)
        ? entity.attributes.customer_subject_aliases : []),
    ].filter((v):v is string=>typeof v==="string"&&v.trim().length>=2):[];
    const explicitName=storedLabels.some(label=>matchesReferenceLabel(lower,label));
    if(explicitName) {
      if(entity && ["cancelled","deferred","superseded"].includes(entity.status) &&
          !detectEntityReactivation(text)) return false;
      return true;
    }
    if (hint.entity_id.startsWith("generic:")) {
      return (hint.aliases ?? []).some((alias) => {
        const normalized = clean(alias, 80).toLowerCase();
        return matchesReferenceLabel(lower,normalized);
      });
    }
    const [, roomKey] = hint.entity_id.split(":");
    if (!categories.includes(hint.category)) {
      // A scoped follow-up can refer to an already-known commerce entity by
      // room alone (for example, cancelling "the living-room one").
      return rooms.length > 0 && roomKey !== "unscoped" &&
        rooms.some((room) => room.key === roomKey);
    }
    if (!rooms.length) return true;
    if (roomKey === "unscoped") return false;
    return rooms.some((room) => room.key === roomKey) || Boolean(lower) === false;
  });
}

function hintRequiresBookingWithoutDelivery(hint: CommerceTurnEntityHint): boolean {
  const attributes = hint.attributes;
  if (!isRecord(attributes)) return false;
  const capabilities = attributes["capabilities"];
  if (!isRecord(capabilities)) return false;
  return capabilities["requires_booking"] === true
    && capabilities["requires_delivery"] !== true
    && capabilities["requires_installation"] !== true;
}

const COUNT_TOKEN = "[一二兩两三四五六七八九十]|\\d{1,4}";
const COUNT_UNIT = "部|台|件|個|个|套|張|张|盒|箱|包|袋|樽|瓶|支|枝|本|冊|册|對|对|雙|双|條|条|份|位|席|間|间|晚|次|堂|課|课|units?|pcs?|pieces?|items?|boxes?|bottles?|packs?|bags?|pairs?|sets?|seats?|nights?|sessions?|lessons?";

function countTokenValue(raw: string): number | null {
  const map: Record<string, number> = {
    一: 1, 二: 2, 兩: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
  };
  if (/^\d+$/.test(raw)) return Number(raw);
  return map[raw] ?? null;
}

export function detectQuantityCorrectionSignal(text: string): boolean {
  const t = clean(text);
  return /(?:更正|改(?:做|成|為|为|返)?|變成|变成|唔係.+?(?:而係|係|系)|不是.+?(?:而是|是)|不係.+?(?:而係|係)|actually|change\s+(?:[^.!?。！？]{1,80}\s+)?to|make\s+it)/i.test(t);
}

function parseCount(text: string): number | null {
  const t = clean(text).replace(/(?:[一二兩两三四五六七八九十]|\d{1,2})\s*(?:間|间)\s*(?:睡房|臥室|卧室|房間|房间|客房|房)/giu, "");
  if (!t) return null;

  const correctionPatterns = [
    new RegExp(`(?:唔係|唔系|不是|不係)\\s*(?:${COUNT_TOKEN})\\s*(?:${COUNT_UNIT})?.{0,24}?(?:而係|而系|而是|係|系|是)\\s*(${COUNT_TOKEN})\\s*(?:${COUNT_UNIT})`, "i"),
    new RegExp(`(?:更正|改(?:做|成|為|为|返)?|變成|变成|change(?:\\s+it)?\\s+to|make\\s+it|actually)\\s*[:：,，]?\\s*(${COUNT_TOKEN})\\s*(?:${COUNT_UNIT})`, "i"),
  ];
  for (const pattern of correctionPatterns) {
    const correction = t.match(pattern);
    if (correction?.[1]) return countTokenValue(correction[1]);
  }

  const m = t.match(
    /(?:改(?:做|成|返)?|變成|变成|change to|要|need|order)?\s*([一二兩两三四五六七八九十]|\d{1,4})\s*(?:部|台|件|個|个|套|張|张|盒|箱|包|袋|樽|瓶|支|枝|本|冊|册|對|对|雙|双|條|条|份|位|席|間|间|晚|次|堂|課|课|units?|pcs?|pieces?|items?|boxes?|bottles?|packs?|bags?|pairs?|sets?|seats?|nights?|sessions?|lessons?)/i,
  );
  if (!m?.[1]) return null;
  return countTokenValue(m[1]);
}

/** Source-owned item counters and repeated literal specification units.
 * A category name, model or industry must never select a quantity target.
 * The dimension numbers are attributes, not count multipliers. */
function specificationAllocationPattern(unit: unknown): RegExp | null {
  if (typeof unit !== "string" || unit !== unit.trim() ||
      !/^[\p{L}\p{M}][\p{L}\p{M}\p{N} '\/-]{0,63}$/u.test(unit)) return null;
  const escaped = unit.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&");
  return new RegExp("("+COUNT_TOKEN+")\\s*"+escaped+"\\s*\\d+(?:\\.\\d+)?\\s*([\\p{L}\\p{M}%°]{1,12})(?=$|[\\s,，。;；.!?！？])","giu");
}
function sourceBoundSpecificationAllocation(input: CommerceRuntimeInput, state: ConversationCommerceState):
  {entity_id:string;quantity:number}|null {
  if (!input.company_id || !input.conversation_id || !input.source_message_id ||
      !detectQuantityCorrectionSignal(input.text) || isReadOnlyCommerceQuestion(input.text)) return null;
  const active=state.entities.filter(e=>!["cancelled","deferred","superseded"].includes(e.status));
  if(active.length!==1)return null;
  const target=active[0],pattern=specificationAllocationPattern(target.attributes.unit);
  if(!pattern||target.provenance.source_type!=="customer"||!target.provenance.source_message_id)return null;
  const text=clean(input.text);
  const matches=[...text.matchAll(pattern)];
  if(matches.length<2 || new Set(matches.map(m=>m[2].normalize("NFKC").toLowerCase())).size!==1)return null;
  const counts=matches.map(m=>countTokenValue(m[1]));
  if(counts.some(n=>n===null||!Number.isSafeInteger(n)||n<1))return null;
  if(counts.some(n=>n!==null&&sourceQuantityValueVeto(input.text,n)))return null;
  const quantity=counts.reduce<number>((sum,n)=>sum+(n??0),0);
  if(quantity>100000)return null;
  const labels=sourceOwnedSubjectLabels(target);
  const named=state.entities.filter(e=>sourceOwnedSubjectLabels(e).some(label=>matchesReferenceLabel(text,label)));
  if(named.some(e=>e.entity_id!==target.entity_id))return null;
  const frame=input.semantic_frame;
  if(frame){
    if(frame.confidence<0.72||frame.ambiguity.is_ambiguous||frame.additive||
       !["SET_QUANTITY","UPDATE_ITEM"].includes(frame.operation)||
       frame.explicit_negations.length||frame.requested_facts.length||
       (frame.demands??[]).some(d=>d.explicit_negations.length||d.source_type!=="general")||
       frame.entities.length!==1)return null;
    const item=frame.entities[0],normalize=(v:unknown)=>clean(v).toLowerCase().replace(/[_\s-]+/g,"_");
    if(item.confidence<0.72||item.entity_ref!==target.entity_id||
       item.quantity!==quantity||item.unit!==target.attributes.unit||
       (normalize(frame.topic)&&normalize(state.current_topic)&&normalize(frame.topic)!==normalize(state.current_topic))||
       frame.referents.some(r=>r.confidence<0.72||r.ref!==target.entity_id))return null;
  }
  // Match the complete current source, not only the numerals; unrelated nouns,
  // other operations and unallocated context cannot borrow a canonical count.
  let residue=text.replace(pattern,"");
  for(const label of labels)if(matchesReferenceLabel(residue,label))
    residue=residue.replace(new RegExp(label.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,"\\$&"),"giu"),"");
  residue=residue.replace(/(?:可唔可以|可不可以|可以|麻煩|麻烦|請|请|幫我|帮我|將|将|把|改(?:做|成|為|为|返)?|更正|另外|另|要|先|就好|便可|即可|嗎|吗|呢|同埋|同|及|\b(?:please|actually|change|make|it|to|and)\b)/giu,"")
    .replace(/[\s:：,，.。;；!！?？]+/gu,"");
  return residue ? null : {entity_id:target.entity_id,quantity};
}

function looksInterrogative(text: string): boolean {
  const t = clean(text);
  return /[?？]/.test(t) ||
    /(?:係咪|系咪|是否|有冇|有沒有|有没有|幾多|几多|多少|邊個|边个|哪個|哪个|咩|什麼|什么|定係|定系|仲係|仲系|還是|还是|how many|what(?:'s| is)|which|is it|do i|did i|have i|current|status)/i.test(t);
}

function hasExplicitSupportedMutation(text: string): boolean {
  const t = clean(text);
  if (!t) return false;
  if (parseAddressReplacementCorrection(t)) return true;
  const strongMutation = /(?:更正|改(?:做|成|為|为|返)|變成|变成|再加|加多|新增|另外加|取消|移除|刪除|删除|change\s+(?:it\s+)?to|set\s+(?:it\s+)?to|add\s+(?:another|one|two|three|\d)|cancel|remove)/i.test(t);
  if (strongMutation) return true;
  // Deliberative questions such as "要唔要考慮？" ask for advice; the
  // embedded 要/不要 alternation is not a BUY/CANCEL instruction.
  if (
    looksInterrogative(t) &&
    /(?:要唔要|要不要|應唔應該|应不应该|需唔需要|需不需要|值唔值得|值不值得|should\s+i|do\s+i\s+need\s+to|worth\s+considering)/i.test(t)
  ) return false;
  if (
    /(?:更正|改(?:做|成|為|为|返)|變成|变成|再加|加多|新增|另外加|我要|我想(?:買|买|訂|订)|想(?:買|买|訂|订)|要(?:買|买|訂|订)|落單|下單|下单)/i.test(t) ||
    /(?:幫我|帮我|請|请).{0,24}(?:改|加|取消|移除|刪除|删除|設定|设置|買|买|訂|订)/i.test(t) ||
    /(?:change|set|make|add|buy|purchase|order|cancel|remove)\b/i.test(t)
  ) return true;
  if (!looksInterrogative(t) && (detectCancellation(t) || detectDeferral(t))) return true;
  if (!looksInterrogative(t) && detectEntityReactivation(t)) return true;
  if (
    !looksInterrogative(t) &&
    /(?:星期[一二三四五六日天]|週[一二三四五六日天]|周[一二三四五六日天]|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i.test(t) &&
    /(?:首選|首选|改(?:做|成|為|为)|安排|prefer|preferred|make it|set it)/i.test(t)
  ) return true;
  // A bare counted statement remains a supported SET/ADD input. The same
  // words inside a question are mentions, not mutation authority.
  return !looksInterrogative(t) && parseCount(t) !== null;
}

/**
 * Shared fail-closed contract for factual questions. An interrogative cannot
 * authorize commerce mutation merely because it contains an entity or count.
 * Explicit supported mutation language still wins (including polite requests
 * phrased with a question mark).
 */
export function isReadOnlyCommerceQuestion(
  text: string,
  semanticFrame?: CommerceSemanticFrame | null,
): boolean {
  if (semanticFrame && semanticFrame.confidence >= 0.72 && !semanticFrame.ambiguity.is_ambiguous &&
      semanticFrame.operation === "UPDATE_ITEM" && semanticFrame.customer_facts?.length) return false;
  const semanticRead = semanticFrame?.operation === "ASK_FACT" ||
    semanticFrame?.operation === "ASK_CALCULATION" ||
    semanticFrame?.operation === "NO_STATE_CHANGE";
  return (semanticRead || looksInterrogative(text)) &&
    !hasExplicitSupportedMutation(text);
}

/** A source-backed ADD proposal, never a persistence or merchant-fact receipt.
 * Reuse the quantity writer's proof and account for every demand and the whole
 * source. Callers must retain factual, human-control and committed-readback
 * guards; a provider's `general` label alone grants no local-reply authority. */
function legacySourceBoundRequirementAddition(
  input: CommerceRuntimeInput,
  previous: ConversationCommerceState | null,
  revision: number,
): ReturnType<typeof readingQuantityStateEvents> {
  const frame = input.semantic_frame;
  if (!frame || frame.operation !== "ADD_ITEM" || frame.confidence < .72 ||
      frame.ambiguity.is_ambiguous || frame.explicit_negations.length ||
      frame.requested_facts.length || !frame.demands?.length ||
      ![frame.transaction_state,frame.payment_state,frame.booking_state,frame.fulfillment_state]
        .every(value => ["none","unknown"].includes(value)) ||
      !Number.isSafeInteger(revision) || revision < 0 || (!previous && revision !== 0) ||
      isReadOnlyCommerceQuestion(input.text, frame)) return null;
  const normalized = (value:string) => value.normalize("NFKC").replace(/\s+/gu," ").trim();
  const source = normalized(input.text);
  const covered = new Array(source.length).fill(false);
  for (const demand of frame.demands) {
    const quote = normalized(demand.source_quote);
    if (!quote || !source.includes(quote) || demand.ambiguity.is_ambiguous ||
        demand.explicit_negations.length || demand.requested_facts.length ||
        Object.keys(demand.constraints).length || !demand.subject_refs.length ||
        new Set(demand.subject_refs).size !== demand.subject_refs.length ||
        !["general","unknown"].includes(demand.source_type)) return null;
    for (let at = source.indexOf(quote); at >= 0; at = source.indexOf(quote, at + 1))
      covered.fill(true, at, at + quote.length);
  }
  // Only separators between represented clauses may remain. An omitted
  // question, instruction or merchant clause cannot disappear behind a quote.
  const remainder = source.split("").map((c,i) => covered[i] ? " " : c).join("")
    .replace(/\b(?:and|also|plus|then)\b|同埋|仲有|另外|以及|同|及|和/giu, " ")
    .replace(/[\s,;:.!?、。]+/gu, "");
  if (remainder) return null;
  const before = previous ?? createEmptyConversationCommerceState();
  let checked = readingQuantityStateEvents(input, before, revision);
  if (checked === null && frame.entities.length && frame.entities.every(e =>
      e.quantity === null && !Object.keys(e.attributes).length && !Object.keys(e.constraints).length)) {
    // Name-only requirements use the original writer. A missing quantity stays
    // unknown; verify the literal subjects without manufacturing a count/event.
    const names = bindReadingQuantities(input, before, revision);
    if (names.valid && names.bindings.every(b => !b.previous))
      checked = {kind:"handled",events:[],bindings:names.bindings};
  }
  if (checked?.kind !== "handled" || !checked.bindings.length ||
      checked.bindings.length !== frame.entities.length) return null;
  // One broad provider quote must not hide a separate read/advice speech act.
  // Require direct support or uniquely scoped separated declaration evidence.
  // Keep industry and product vocabulary outside this proof.
  if (resolveCustomerRequestDecision(input.text, frame).kind === "guidance") return null;
  const readAct = /^(?:(?:please|can you|could you)\s+)?(?:explain|describe|tell|show|check|find|compare|recommend)\b|^(?:請|请|麻煩|麻烦|幫我|帮我)?(?:解釋|解释|介紹|介绍|告訴|告诉|話我知|話畀我知|查詢|查询|比較|比较|推薦|推荐)/iu;
  const statements = splitCustomerOperationClauses(input.text.replace(/\r?\n/gu,"; ")
    .replace(/\b(?:and|but|then|also)\s+(?=(?:please\s+)?(?:explain|describe|tell|show|check|find|compare|recommend)\b)/giu,"; "));
  const ordinaryClauses = statements.map(clause => checked.bindings.some(b => matchesReferenceLabel(clause,b.proposed.name) &&
    (!b.token || normalized(clause).includes(normalized(b.token.text)))));
  if (!statements.length || statements.some(clause => readAct.test(clause)) || (ordinaryClauses.includes(false) && !sourceBoundSeparatedRequirementClauses(input,checked.bindings,statements,ordinaryClauses))) return null;
  const referenced = new Set<string>();
  for (const demand of frame.demands) {
    for (const ref of demand.subject_refs) {
      const bound = checked.bindings.filter(b => b.proposed.entity_ref === ref || b.entity_id === ref);
      if (bound.length !== 1 || !matchesReferenceLabel(demand.source_quote, bound[0].proposed.name) ||
          (bound[0].token && !normalized(demand.source_quote).includes(normalized(bound[0].token.text)))) return null;
      referenced.add(bound[0].entity_id);
    }
  }
  return referenced.size === checked.bindings.length ? checked : null;
}

/** Legacy admission stays first. The new branch extends only independently
 * source-covered general ADD, and never changes the existing unknown route. */
type F4ContextProof = {proof_kind:"relational"|"literal_numeric";admitted_fact_indices:number[];unproven_backgrounds:string[];unproven_fact_indices:number[]};
type RequirementAdditionResult = ReturnType<typeof readingQuantityStateEvents> |
  (Extract<ReturnType<typeof readingQuantityStateEvents>,{kind:"handled"}> & {backgrounds:string[]; source_ownership_verified?:true;f4_context_proof?:F4ContextProof});
type F4ContextAddition = Extract<ReturnType<typeof readingQuantityStateEvents>,{kind:"handled"}> &
  {backgrounds:string[];source_ownership_verified:true;f4_context_proof:F4ContextProof};
function hasF4ContextProof(a:RequirementAdditionResult):a is F4ContextAddition {
  return a?.kind==="handled"&&"f4_context_proof" in a&&!!a.f4_context_proof&&
    "source_ownership_verified" in a&&a.source_ownership_verified===true;
}

function strictSourceBoundRequirementAddition(
  input:CommerceRuntimeInput,previous:ConversationCommerceState|null,revision:number,
):RequirementAdditionResult {
  const legacy=legacySourceBoundRequirementAddition(input,previous,revision);
  if(legacy)return legacy;
  const frame=input.semantic_frame;
  if(!frame||!Number.isSafeInteger(revision)||revision<0||(!previous&&revision!==0)||
     isReadOnlyCommerceQuestion(input.text,frame)||resolveCustomerRequestDecision(input.text,frame).kind==="guidance")return null;
  const scope=sourceBoundCustomerRequirementScope(input.text,frame);
  if(!scope.allCustomer||!frame.demands?.length)return null;
  const before=previous??createEmptyConversationCommerceState();
  let checked=readingQuantityStateEvents(input,before,revision);
  if(checked===null&&frame.entities.length&&frame.entities.every(e=>e.quantity===null&&!Object.keys(e.attributes).length&&!Object.keys(e.constraints).length)){
    const names=bindReadingQuantities(input,before,revision);
    if(names.valid&&names.bindings.every(b=>!b.previous))checked={kind:"handled",events:[],bindings:names.bindings};
  }
  if(checked?.kind!=="handled"||!checked.bindings.length||checked.bindings.length!==frame.entities.length)return null;
  const bindings=checked.bindings;
  const normalized=(s:string)=>s.normalize("NFKC").replace(/\s+/gu," ").trim();
  const untrimmed=(s:string)=>s.normalize("NFKC").replace(/\s+/gu," ");
  const source=normalized(input.text),lead=untrimmed(input.text).startsWith(" ")?1:0;
  const spans=new Map<string,{start:number;end:number}>();
  for(const b of bindings){
    if(!b.token)continue;
    if(input.text.slice(b.token.start,b.token.end)!==b.token.text)return null;
    const start=untrimmed(input.text.slice(0,b.token.start)).length-lead,end=untrimmed(input.text.slice(0,b.token.end)).length-lead;
    if(start<0||end<=start||source.slice(start,end)!==normalized(b.token.text))return null;
    spans.set(b.entity_id,{start,end});
  }
  const quoteSpan=(q:string)=>{const value=normalized(q),start=source.indexOf(value);return !value||start<0||source.indexOf(value,start+1)>=0?null:{start,end:start+value.length};};
  const covers=(q:string,b:ReadingQuantityBinding)=>{
    const span=spans.get(b.entity_id),where=quoteSpan(q);
    return !!span&&!!where&&span.start>=where.start&&span.end<=where.end;
  };
  const labels=new Set<string>(),counts=new Set<string>(),backgrounds:string[]=[];
  for(const d of frame.demands){
    const bound=d.subject_refs.map(ref=>bindings.filter(b=>b.proposed.entity_ref===ref||b.entity_id===ref));
    if(bound.some(b=>b.length!==1))return null;
    const ids=new Set(bound.map(b=>b[0].entity_id));
    if(bindings.some(b=>covers(d.source_quote,b)&&!ids.has(b.entity_id)))return null;
    const background=sourceBoundRequirementBackgroundClause(input.text,d.source_quote,frame,scope);
    if(!ids.size&&!background)return null;
    for(const [b] of bound){
      const named=matchesReferenceLabel(d.source_quote,b.proposed.name),counted=covers(d.source_quote,b);
      if(!named&&!counted&&!background)return null;
      if(named)labels.add(b.entity_id);if(counted)counts.add(b.entity_id);
    }
  }
  if(bindings.some(b=>!labels.has(b.entity_id)||b.token&&!counts.has(b.entity_id)))return null;
  const statements=splitCustomerOperationClauses(input.text.replace(/\r?\n/gu,"; "));
  if(!statements.length)return null;
  for(const [i,clause] of statements.entries()){
    if(i===0&&/^(?:hi|hello|hey|good (?:morning|afternoon|evening)|你好|您好|哈囉|哈啰|嗨)$/iu.test(normalized(clause)))continue;
    const where=quoteSpan(clause);
    if(!where)return null;
    if(bindings.some(b=>matchesReferenceLabel(clause,b.proposed.name)||covers(clause,b)))continue;
    if(!sourceBoundRequirementBackgroundClause(input.text,clause,frame,scope)||!safeCustomerDisplayText(clause))return null;
    // No background may borrow any independently allocated item token.
    if([...spans.values()].some(s=>s.start<where.end&&s.end>where.start))return null;
    backgrounds.push(clause);
  }
  return {...checked,backgrounds};
}

/** Extended pure declarations use the same quantity adapter and the same
 * writer/committed ACK. Only syntax between attested spans is transparent.
 * A context fact never supplies an item count or a new item identity. */
function extendedSourceBoundRequirementAddition(
  input:CommerceRuntimeInput,previous:ConversationCommerceState|null,revision:number,
): (Extract<ReturnType<typeof readingQuantityStateEvents>,{kind:"handled"}> & {backgrounds:string[];source_ownership_verified:true;f4_context_proof?:F4ContextProof}) | null {
  const frame=input.semantic_frame;
  if(!frame||!Number.isSafeInteger(revision)||revision<0||(!previous&&revision!==0)||
     !sourceBoundPureRequirementEnvelope(input.text,frame,isF4PureAddBackgroundFrame(frame)?"f4":"declaration")||
     isReadOnlyCommerceQuestion(input.text,frame)||resolveCustomerRequestDecision(input.text,frame).kind==="guidance")return null;
  const before=previous??createEmptyConversationCommerceState();
  const legacyBinding=legacySourceBoundRequirementAddition(input,before,revision);
  let checked=legacyBinding?.kind==="handled"?legacyBinding:readingQuantityStateEvents(input,before,revision);
  if(checked===null&&frame.entities.length&&frame.entities.every(e=>e.quantity===null&&!Object.keys(e.attributes).length&&!Object.keys(e.constraints).length)){
    const names=bindReadingNameOnlySubjects(input,before,revision);
    if(names.valid&&names.bindings.every(b=>!b.previous))checked={kind:"handled",events:[],bindings:names.bindings};
  }
  if(checked?.kind!=="handled"||!checked.bindings.length||checked.bindings.length!==frame.entities.length)return null;
  const bindings=checked.bindings;
  const normal=(s:string)=>s.normalize("NFKC").replace(/\s+/gu," ").trim();
  const untrimmed=(s:string)=>s.normalize("NFKC").replace(/\s+/gu," ");
  const source=normal(input.text),lead=untrimmed(input.text).startsWith(" ")?1:0;
  type Span={start:number;end:number};
  const overlap=(a:Span,b:Span)=>a.start<b.end&&b.start<a.end;
  const within=(a:Span,b:Span)=>a.start>=b.start&&a.end<=b.end;
  const locate=(s:string):Span|null=>{const q=normal(s),at=source.indexOf(q);return !q||at<0||source.indexOf(q,at+1)>=0?null:{start:at,end:at+q.length};};
  const mapRaw=(a:Span):Span|null=>{
    const start=untrimmed(input.text.slice(0,a.start)).length-lead,end=untrimmed(input.text.slice(0,a.end)).length-lead;
    return start<0||end<=start||source.slice(start,end)!==normal(input.text.slice(a.start,a.end))?null:{start,end};
  };
  const tokenSpans=new Map<string,Span>();
  for(const b of bindings){
    if(!b.token)continue;
    if(input.text.slice(b.token.start,b.token.end)!==b.token.text)return null;
    const span=mapRaw(b.token);if(!span)return null;tokenSpans.set(b.entity_id,span);
  }

  const f4Scoped=isF4PureAddBackgroundFrame(frame);
  const factEvidence=bindCustomerFactEvidence(input.text,frame);
  // Source-invalid evidence keeps the original rejection. Source-valid but
  // semantically unproved evidence is decided by the complete F4 clause plan
  // (admit / positively separated clarification / reject); outside that plan
  // it can never reach a writer.
  if(!factEvidence.valid||(!f4Scoped&&[...factEvidence.bindings.entries()].some(([i,b])=>
    !verifyBoundCustomerFactEvidenceRoles(input.text,frame.customer_facts?.[i]?.key??"",b,[...factEvidence.bindings.values()]))))return null;
  const factSpans:Array<Span&{index:number}>=[];
  const entitySpans:Span[]=bindings.flatMap(b=>{
    const label=normal(b.proposed.name),folded=source.toLowerCase(),needle=label.toLowerCase(),out:Span[]=[];
    if(!needle)return out;
    for(let start=folded.indexOf(needle);start>=0;start=folded.indexOf(needle,start+1)){
      if(/^[a-z0-9]/iu.test(label)&&/[a-z0-9]$/iu.test(source.slice(0,start)))continue;
      if(/[a-z0-9]$/iu.test(label)&&/^[a-z0-9]/iu.test(source.slice(start+label.length)))continue;
      out.push({start,end:start+label.length});
    }
    return out;
  });
  if(f4Scoped){
    const facts=frame.customer_facts??[];
    if(new Set(facts.map(f=>f.key)).size!==facts.length)return null;
    // Bind normalized positions to raw code-point boundaries. Do not accept a
    // span in the middle of a compatibility expansion or combining sequence.
    const rawBoundaries=new Map<number,number[]>();
    for(let i=0;i<=input.text.length;){
      const prefix=untrimmed(input.text.slice(0,i)),at=prefix.length-lead;
      if(at>=0&&at<=source.length&&prefix.slice(lead)===source.slice(0,at)){
        const bucket=rawBoundaries.get(at)??[];bucket.push(i);rawBoundaries.set(at,bucket);
      }
      if(i===input.text.length)break;
      i+=(input.text.codePointAt(i)??0)>0xffff?2:1;
    }
    const exactRaw=(span:Span)=>{
      const matched=new Set<string>();
      for(const a of rawBoundaries.get(span.start)??[])for(const b of rawBoundaries.get(span.end)??[]){
        if(b<=a)continue;
        const slice=input.text.slice(a,b),left=slice.length-slice.trimStart().length,right=slice.trimEnd().length;
        if(right>left&&normal(slice)===source.slice(span.start,span.end)){
          const candidate=mapRaw({start:a+left,end:a+right});
          if(candidate&&candidate.start===span.start&&candidate.end===span.end)matched.add((a+left)+":"+(a+right));
        }
      }
      return matched.size===1;
    };
    const forbidden=[...tokenSpans.values(),...entitySpans];
    const options=facts.map((fact,index)=>{
      const anchored=factEvidence.bindings.get(index);
      const matches=f4FactSurfaceSpans(source,fact.value).filter(s=>exactRaw(s)&&!forbidden.some(t=>overlap(t,s))&&
        (!anchored||within(s,anchored.value)));
      const labels=[normal(fact.key),normal(fact.key.replace(/[_-]+/gu," "))].map(x=>x.toLowerCase());
      const labelled=matches.filter(s=>{
        const left=source.slice(0,s.start).trimEnd();
        if(!left.endsWith(":"))return false;
        const head=left.slice(0,-1).trimEnd().toLowerCase();
        return labels.some(label=>label&&head.endsWith(label)&&
          (head.length===label.length||/[\s,;、。]/u.test(head[head.length-label.length-1])));
      });
      return labelled.length?labelled:matches;
    });
    const chosen=facts.length?f4UniqueSpanAllocation(options):[];
    if(!chosen)return null;
    chosen.forEach((s,index)=>factSpans.push({...s,index}));
    const allNumbers=literalCommerceNumberTokens(input.text);
    for(const n of allNumbers){
      const s=mapRaw(n);
      if(!s||![...tokenSpans.values(),...factSpans].some(t=>within(s,t)))return null;
    }
  }else{
    for(const [index,fact] of (frame.customer_facts??[]).entries()){
      const value=fact.value;
      let span:Span|null=null;
      if(typeof value==="string"&&normal(value).length>=2)span=locate(value);
      else if(typeof value==="number"&&Number.isFinite(value)){
        const candidates=literalCommerceNumberTokens(input.text).filter(n=>n.value===value)
          .map(n=>mapRaw(n)).filter((s):s is Span=>!!s&&!Array.from(tokenSpans.values()).some(t=>overlap(t,s)));
        if(candidates.length===1)span=candidates[0];
      }
      if(!span||Array.from(tokenSpans.values()).some(t=>overlap(t,span!))||
        factSpans.some(s=>overlap(s,span!))||
        bindings.some(b=>matchesReferenceLabel(source.slice(span!.start,span!.end),b.proposed.name)))return null;
      factSpans.push({...span,index});
    }
  }
  const context=(q:Span)=>factSpans.some(s=>within(s,q));
  const coveredCount=(q:Span,b:ReadingQuantityBinding)=>{const s=tokenSpans.get(b.entity_id);return !!s&&within(s,q);};
  const labels=new Set<string>(),counts=new Set<string>();
  for(const d of frame.demands??[]){
    const q=locate(d.source_quote);if(!q)return null;
    const bound=d.subject_refs.map(ref=>bindings.filter(b=>b.proposed.entity_ref===ref||b.entity_id===ref));
    if(bound.some(b=>b.length!==1))return null;
    const ids=new Set(bound.map(b=>b[0].entity_id));
    const text=source.slice(q.start,q.end);
    if(bindings.some(b=>(coveredCount(q,b)||matchesReferenceLabel(text,b.proposed.name))&&!ids.has(b.entity_id)))return null;
    if(!ids.size&&!context(q)&&!(f4Scoped&&sourceBoundHarmlessRemark(text)))return null;
    for(const [b] of bound){
      const named=matchesReferenceLabel(text,b.proposed.name),counted=coveredCount(q,b);
      if(!named&&!counted&&!context(q))return null;
      if(named)labels.add(b.entity_id);if(counted)counts.add(b.entity_id);
    }
  }
  if(bindings.some(b=>!labels.has(b.entity_id)||b.token&&!counts.has(b.entity_id)))return null;
  // Clause residual is deliberately syntax-only. Never erase an independent
  // factual noun, unknown action or an unattested number just because Reading
  // proposed ADD_ITEM. Exact subject/token/fact spans do the substantive work.
  const grammar=(s:string)=>sourceBoundDeclarationIntroducer(s)||s
    .replace(/^\s*(?:kindly)\s*[,，]?\s*/iu," ")
    .replace(/\bnote\s+down\b/giu,"note")
    .replace(/\b(?:i|we)(?:'d|’d)\b|\b(?:i|we|me|us|my|our|please|really|need|want|require|request|record|note|add|would|like|and|also|plus|then|of|for|the|a|an|to|is|are|be|just|only)\b/giu," ")
    .replace(/(?:我哋|我地|我們|我们|本方|我|你哋|你們|你们|麻煩|麻烦|請|请|仲|還|还|亦|也|想|需要|要|要求|希望|記低|記錄|记录|新增|同埋|仲有|另外|以及|並且|并且|和|及|同|就|係|是|做|製作|制作|安排|協助|协助|找|搵|幫|帮)/gu," ")
    .replace(/[\s,，;；:：.!！、。]+/gu,"").trim()==="";
  // Compose existing positive introduction proofs only over a complete,
  // contiguous literal prefix before the first allocated name/quantity.
  // A mask, a punctuation gap, a partial Latin word, or an ambiguous split
  // cannot create a new speech-act proof.
  const uniqueComposedRequirementIntroducer=(action:string,clause:string,covered:Span[]):boolean=>{
    if(!covered.length||!action||action.length>100)return false;
    if(covered.some(s=>s.start<0||s.end<=s.start||s.end>clause.length))return false;
    const first=Math.min(...covered.map(s=>s.start));
    const prefix=clause.slice(0,first).trimEnd();
    if(prefix!==action)return false;
    const points=Array.from(prefix);
    let witnesses=0;
    for(let i=1;i<points.length;i++){
      const before=points[i-1],after=points[i];
      if(/\s/u.test(before))continue;
      // A cut must be a word boundary or an unspaced Han boundary; never
      // split a Latin token or a combining sequence to manufacture a proof.
      if(!/\s/u.test(after)&&!(/^\p{Script=Han}$/u.test(before)&&/^\p{Script=Han}$/u.test(after)))continue;
      const left=points.slice(0,i).join("").trim(),right=points.slice(i).join("").trim();
      if(left&&right&&sourceBoundDeclarationIntroducer(left)&&sourceBoundDeclarationIntroducer(right)){
        if(++witnesses>1)return false;
      }
    }
    return witnesses===1;
  };
  const backgrounds:string[]=[],unprovenBackgrounds:string[]=[];
  const actionDemands=new Set<number>();
  const admittedIndices=new Set<number>(),unprovenIndices=new Set<number>();
  const priorLabels=before.entities.flatMap(e=>[e.entity_id,...sourceOwnedSubjectLabels(e)]);
  const clauses=f4Scoped?
    f4ProtectedClauseSlices(source,[...tokenSpans.values(),...factSpans,...entitySpans],
      [...tokenSpans.values(),...entitySpans],factSpans).map(s=>s.text):
    splitCustomerOperationClauses(source.replace(/\r?\n/gu,"; "));
  if(!clauses.length)return null;
  // Refine a single coarse Reading demand into exact, independent sentence
  // scopes for the existing F4 proof only. Never change the actual Reading,
  // persisted plan, source_type, fact values or source token ownership.
  // The original envelope/quantity/fact checks above remain mandatory.
  const refinedF4ProofFrame=(()=>{
    const parent=frame.demands?.length===1?frame.demands[0]:null;
    if(!f4Scoped||!parent||normal(parent.source_quote)!==source||
      clauses.length<2||!factSpans.length||
      bindings.some(b=>b.previous||!b.token||!b.evidence))return null;
    const pieces=clauses.map(clause=>({clause,span:locate(clause)}));
    if(pieces.some(p=>!p.span))return null;
    const spans=pieces.map(p=>p.span!);
    if(spans[0].start!==0||spans.some((s,i)=>i>0&&s.start<spans[i-1].end))return null;
    // Only a hard sentence/semicolon boundary can establish a detached
    // proposition here. Do not detach a condition, connector or modifier.
    for(let i=1;i<spans.length;i++){
      const gap=source.slice(spans[i-1].end,spans[i].start);
      if(!/[.;。；]/u.test(gap)||/[^.;。；\s]/u.test(gap))return null;
    }
    if(/[^.;。；\s]/u.test(source.slice(spans[spans.length-1].end)))return null;
    const allocatedBindings=new Set<string>(),allocatedFacts=new Set<number>();
    const refined:NonNullable<CommerceSemanticFrame["demands"]>=[];
    let actionCount=0,backgroundCount=0;
    for(const [i,piece] of pieces.entries()){
      const q=spans[i],local=bindings.filter(b=>matchesReferenceLabel(piece.clause,b.proposed.name)||coveredCount(q,b));
      const facts=factSpans.filter(s=>within(s,q));
      if(factSpans.some(s=>overlap(s,q)&&!within(s,q)))return null;
      if(local.length){
        if(facts.length||local.some(b=>!matchesReferenceLabel(piece.clause,b.proposed.name)||!coveredCount(q,b)||allocatedBindings.has(b.entity_id)))return null;
        local.forEach(b=>allocatedBindings.add(b.entity_id));actionCount++;
      }else{
        if(!facts.length||facts.some(f=>allocatedFacts.has(f.index)))return null;
        facts.forEach(f=>allocatedFacts.add(f.index));backgroundCount++;
      }
      const refs=parent.subject_refs.filter(ref=>local.some(b=>ref===b.proposed.entity_ref||ref===b.entity_id));
      if(refs.length!==local.length||local.some(b=>refs.filter(ref=>ref===b.proposed.entity_ref||ref===b.entity_id).length!==1))return null;
      // Include the original trailing separator so a literal evidence quote
      // that owns it is not truncated. Full quote coverage is checked again.
      const quote=source.slice(q.start,spans[i+1]?.start??source.length).trimEnd();
      if(!locate(quote))return null;
      refined.push({...parent,question:quote,source_quote:quote,subject_refs:refs});
    }
    if(!actionCount||!backgroundCount||allocatedBindings.size!==bindings.length||
      allocatedFacts.size!==factSpans.length||parent.subject_refs.length!==bindings.length)return null;
    const proofFrame:CommerceSemanticFrame={...frame,demands:refined};
    return sourceBoundPureRequirementEnvelope(input.text,proofFrame,"f4")&&
      bindCustomerFactEvidence(input.text,proofFrame).valid?proofFrame:null;
  })();
  for(const [index,clause] of clauses.entries()){
    if(f4Scoped&&sourceBoundHarmlessRemark(clause))continue;
    if(index===0&&(sourceBoundPoliteLead(clause)||/^(?:hi|hello|hey|good (?:morning|afternoon|evening)|你好|您好|哈囉|哈啰|嗨)$/iu.test(normal(clause))))continue;
    const q=locate(clause);if(!q)return null;
    const named=bindings.filter(b=>matchesReferenceLabel(clause,b.proposed.name));
    const counted=bindings.filter(b=>coveredCount(q,b));
    const facts=factSpans.filter(s=>within(s,q));
    // Every literal numeric occurrence must be independently allocated.
    const numbers=literalCommerceNumberTokens(input.text).map(n=>mapRaw(n)).filter((s):s is Span=>!!s&&within(s,q));
    if(numbers.some(n=>![...tokenSpans.values(),...facts].some(s=>within(n,s))))return null;
    if(!named.length&&!counted.length){
      if(!facts.length||!safeCustomerDisplayText(clause)||Array.from(tokenSpans.values()).some(s=>overlap(s,q)))return null;
      if(f4Scoped){
        const assigned=facts.map(s=>({index:s.index,start:s.start-q.start,end:s.end-q.start}));
        const originalProof=sourceBoundF4ContextClauseProof(input.text,clause,frame,assigned,priorLabels);
        // Keep every existing admitted outcome. The refined frame changes
        // demand allocation only; the same authority still decides all vetoes.
        const proof=originalProof==="UNSAFE"&&refinedF4ProofFrame
          ?sourceBoundF4ContextClauseProof(input.text,clause,refinedF4ProofFrame,assigned,priorLabels)
          :originalProof;
        if(proof==="UNSAFE")return null;
        for(const fact of facts){
          if(admittedIndices.has(fact.index)||unprovenIndices.has(fact.index))return null;
          (proof==="PROVEN"?admittedIndices:unprovenIndices).add(fact.index);
        }
        (proof==="PROVEN"?backgrounds:unprovenBackgrounds).push(clause);
        continue;
      }
      let remainder=clause;
      for(const span of facts){const value=source.slice(span.start,span.end),at=remainder.indexOf(value);if(at<0)return null;remainder=remainder.slice(0,at)+" "+remainder.slice(at+value.length);}
      if(!sourceBoundPureContextDeclaration(clause)&&!grammar(remainder)&&
         !sourceBoundLiteralCustomerContextClause(input.text,clause,frame))return null;
      backgrounds.push(clause);continue;
    }
    // The protected source splitter admits combined syntax only when it
    // separates independent requirement and background relations. An inseparable
    // combined clause remains unsafe, never accepted by subtracting a value.
    if(f4Scoped&&facts.length)return null;
    const covered:Span[]=[];
    for(const b of named){
      const label=normal(b.proposed.name),at=clause.toLowerCase().indexOf(label.toLowerCase());
      if(at<0)return null;covered.push({start:at,end:at+label.length});
    }
    for(const span of [...counted.map(b=>tokenSpans.get(b.entity_id)!),...facts]){
      if(!within(span,q))return null;
      covered.push({start:span.start-q.start,end:span.end-q.start});
    }
    // A source noun may be both the explicit unit and the entity label. Mask
    // verified spans once, rather than remove strings twice or invent a unit.
    const residue=clause.split("").map((c,i)=>covered.some(s=>i>=s.start&&i<s.end)?" ":c).join("");
    if(!grammar(residue))return null;
    const action=normal(residue.replace(/\b(?:of|the|a|an)\b/giu," ").replace(/[\s,，;；:：.!！、。]+/gu," "));
    if(sourceBoundDeclarationIntroducer(action)){
      for(const [di,d] of (frame.demands??[]).entries()){
        const ds=locate(d.source_quote);if(ds&&within(q,ds))actionDemands.add(di);
      }
    }else if(f4Scoped&&uniqueComposedRequirementIntroducer(action,clause,covered)){
      // The composed proof belongs to exactly one already bound general
      // demand, with every referenced name and quantity in this same clause.
      // Do not borrow an action from another clause or promote an unknown
      // demand, a partially allocated subject, or an extra reference.
      const local=bindings.filter(b=>named.includes(b)||counted.includes(b));
      if(!local.length||local.some(b=>!named.includes(b)||b.token&&!counted.includes(b)))continue;
      const matching=(frame.demands??[]).flatMap((d,di)=>{
        const ds=locate(d.source_quote);
        if(d.source_type!=="general"||!ds||!within(q,ds)||d.subject_refs.length!==local.length)return [];
        return local.every(b=>d.subject_refs.filter(ref=>ref===b.proposed.entity_ref||ref===b.entity_id).length===1)?[di]:[];
      });
      if(matching.length===1)actionDemands.add(matching[0]);
      else if(!matching.length&&refinedF4ProofFrame&&frame.demands?.length===1&&
        frame.demands[0].source_type==="unknown"){
        // The unique composed affirmative action above plus the complete
        // exact partition proves this action, not the model's unknown label.
        // Keep the original demand label and require its exact local refs.
        const localDemands=refinedF4ProofFrame.demands!.filter(d=>{
          const ds=locate(d.source_quote);
          return !!ds&&within(q,ds)&&d.subject_refs.length===local.length&&
            local.every(b=>d.subject_refs.filter(ref=>ref===b.proposed.entity_ref||ref===b.entity_id).length===1);
        });
        if(localDemands.length===1)actionDemands.add(0);
      }
    }
  }
  if(f4Scoped){
    // Each requirement must belong to an actual requested demand. Leading
    // customer context/courtesy may precede it, but model ADD alone is not proof.
    if(bindings.some(b=>!(frame.demands??[]).some((d,di)=>actionDemands.has(di)&&
        d.subject_refs.some(ref=>ref===b.proposed.entity_ref||ref===b.entity_id))))return null;
    if(admittedIndices.size+unprovenIndices.size!==(frame.customer_facts??[]).length)return null;
    return {...checked,backgrounds,source_ownership_verified:true,f4_context_proof:{
      proof_kind:"relational",admitted_fact_indices:[...admittedIndices].sort((a,b)=>a-b),
      unproven_fact_indices:[...unprovenIndices].sort((a,b)=>a-b),unproven_backgrounds:unprovenBackgrounds}};
  }
  return {...checked,backgrounds,source_ownership_verified:true};
}

/** The existing Reading quantity/token producer can establish a narrower
 * result than an ADD acknowledgement or a semantic relation classifier.
 * This compact proof may authorize only its independent quantity events.
 * Backgrounds remain unconfirmed: never synthesize or persist their facts. */
type F4RawProofSpan={start:number;end:number;text:string};
type F4NumericFactSpan=F4RawProofSpan&{marker:string;value:number};
function f4ExpandNumericContextSpan(text:string,s:F4NumericFactSpan):F4NumericFactSpan {
  if(s.marker!==":"||s.value<0||s.value>23||!Number.isInteger(s.value))return s;
  const tail=text.slice(s.end).match(/^\s*[0-9０-９]{2}(?![0-9０-９])/u);
  if(!tail||Number(tail[0].normalize("NFKC").trim())>59)return s;
  const end=s.end+tail[0].length;
  return {...s,end,text:text.slice(s.start,end)};
}
function f4NumericResidualProof(text:string,items:readonly F4RawProofSpan[],facts:readonly F4NumericFactSpan[],labels:readonly string[],numbers:ReadonlyArray<{start:number;end:number}>):string[]|null {
  if(!text||text.length>1600||!items.length||!facts.length||!labels.length)return null;
  const valid=(s:F4RawProofSpan)=>Number.isSafeInteger(s.start)&&Number.isSafeInteger(s.end)&&s.start>=0&&s.end>s.start&&s.end<=text.length&&text.slice(s.start,s.end)===s.text;
  if([...items,...facts].some(s=>!valid(s)))return null;
  // A colon-owning numeric prefix can be the leading part of a complete
  // clock expression. Account for its exact minutes, but do not claim
  // that the model's incomplete typed value is a verified time fact.
  const expanded=facts.map(s=>f4ExpandNumericContextSpan(text,s));
  const owned=[...items,...expanded].sort((a,b)=>a.start-b.start);
  if(owned.some((s,i)=>!valid(s)||i>0&&owned[i-1].end>s.start))return null;
  if(numbers.some(n=>!owned.some(s=>n.start>=s.start&&n.end<=s.end)))return null;
  // A separate substantive clause without an independently allocated
  // occurrence is not grammar for this compact proof (including a repeated
  // request for the same item). The relational producer owns detached
  // name/count declarations; never silently suppress a second action here.
  let cursor=0;
  const boundaries=[...text.matchAll(/[;；。!?！？]|\.(?=\s|$)|\s+(?:and|also|then|but)\s+|同埋|以及|並且|并且/giu)];
  const segmentOK=(start:number,end:number)=>{
    const part=text.slice(start,end).normalize("NFKC").trim();
    return !part||/^[\s,，;；:：.!！、。\p{Cf}\p{So}]+$/u.test(part)||
      /^(?:hi|hello|hey|please|kindly|你好|您好|請|请|麻煩|麻烦)$/iu.test(part)||
      owned.some(s=>s.start>=start&&s.end<=end);
  };
  for(const boundary of boundaries){
    const at=boundary.index!,end=at+boundary[0].length;
    if(owned.some(s=>s.start<end&&at<s.end))continue;
    if(!segmentOK(cursor,at))return null;
    cursor=end;
  }
  if(!segmentOK(cursor,text.length))return null;
  const covered=Array.from({length:text.length},()=>false);
  for(const s of owned)covered.fill(true,s.start,s.end);
  let residue=text.split("").map((c,i)=>covered[i]?" ":c).join("");
  // Isolated orthographic prefixes, emoji and format markers may accompany
  // a current first-person compact declaration. They never become facts.
  // Only a single compatibility-expanded letter at this exact boundary
  // is recognized as an unconfirmed orthographic fragment, not arbitrary
  // residual prose, another subject, or an action.
  const prefix=residue.match(/^(\p{L})(?=(?:我哋|我地|我們|我们|我))/u);
  let extra:string[]=[];
  if(prefix&&prefix[1].normalize("NFKC")!==prefix[1]&&/^[a-z]{2,4}$/iu.test(prefix[1].normalize("NFKC"))){
    extra=[prefix[1]];residue=" "+residue.slice(prefix[1].length);
  }
  residue=residue.normalize("NFKC").replace(/[\p{Cf}\p{So}\p{M}]/gu," ");
  for(const rawLabel of labels){
    const label=rawLabel.normalize("NFKC").trim();
    if(!label)return null;
    const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    const left=/^[a-z0-9]/iu.test(label)?"(?<![a-z0-9])":"";
    const right=/[a-z0-9]$/iu.test(label)?"(?![a-z0-9])":"";
    residue=residue.replace(new RegExp(left+escaped+right,"giu")," ");
  }
  // Only grammatical requirement framing is transparent. A complete
  // discourse adjunct is not a second request. Do not remove arbitrary
  // factual nouns, unowned numbers, new actions, or merchant predicates.
  residue=residue.replace(/\bafter\s+(?:discussing|reviewing|considering)\s+(?:the|our|my)\s+(?:schedule|plan|arrangements?)\b/giu," ")
    .replace(/\bnote\s+down\b/giu,"note")
    .replace(/\b(?:i|we|me|us|my|our|please|kindly|need|want|require|request|record|note|add|would|like|and|also|plus|then|of|for|the|a|an|to|is|are|be|just|only)\b/giu," ")
    .replace(/(?:我哋|我地|我們|我们|本方|我|麻煩|麻烦|請|请|仲|還|还|亦|也|想|需要|要|要求|希望|記低|記錄|记录|新增|同埋|仲有|另外|以及|並且|并且|和|及|同|就|係|是|畀|俾|給|给|幫|帮)/gu," ")
    .replace(/[\s,，;；:：.!！、。]+/gu,"");
  if(residue)return null;
  return [...expanded.map(s=>s.text),...extra];
}

function sourceBoundNumericRequirementAddition(input:CommerceRuntimeInput,previous:ConversationCommerceState|null,revision:number):F4ContextAddition|null {
  const frame=input.semantic_frame;
  if(!frame||!isF4PureAddBackgroundFrame(frame)||!Number.isSafeInteger(revision)||revision<0||
     (!previous&&revision!==0)||!sourceBoundPureRequirementEnvelope(input.text,frame,"numeric")||
     isReadOnlyCommerceQuestion(input.text,frame)||resolveCustomerRequestDecision(input.text,frame).kind==="guidance"||f4ExplicitArithmeticRequest(input.text)||
     /\b(?:used to|formerly|previously|but now|instead|no longer)\b|原先|以前|之前|曾經|曾经|而家轉|而家改|現在改|现在改|改為|改为/iu.test(input.text))return null;
  const before=previous??createEmptyConversationCommerceState();
  const checked=readingQuantityStateEvents(input,before,revision);
  if(checked?.kind!=="handled"||!checked.bindings.length||checked.bindings.length!==frame.entities.length||
     checked.bindings.some(b=>!b.token||!b.evidence||b.previous))return null;
  // The existing quantity proof must bind each fact occurrence separately.
  // It is deliberately narrower than general F4 nested/relational support.
  const proposed=frame.customer_facts??[];
  if(!proposed.length||new Set(proposed.map(f=>f.key)).size!==proposed.length)return null;
  const scalar=proposed.map(f=>{
    const v=f.value;
    if(typeof v==="number")return Number.isFinite(v)?v:null;
    if(typeof v==="string"){
      const tokens=literalCommerceNumberTokens(v);
      return tokens.length===1?tokens[0].value:null;
    }
    if(v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===2){
      const typed=v as Record<string,unknown>;
      if(Object.hasOwn(typed,"amount")&&Object.hasOwn(typed,"unit")&&typeof typed.amount==="number"&&typeof typed.unit==="string")return typed.amount;
    }
    return null;
  });
  if(scalar.some(v=>v===null))return null;
  const factTokens=readingFactTokenOwnership(input.text,frame,checked.bindings);
  if(!factTokens||factTokens.length!==proposed.length||factTokens.some((t,i)=>t.value!==scalar[i]))return null;
  const normal=(s:string)=>s.normalize("NFKC").replace(/\s+/gu," ").trim();
  const source=normal(input.text);
  const toSource=(s:F4RawProofSpan)=>{
    const lead=input.text.normalize("NFKC").replace(/\s+/gu," ").startsWith(" ")?1:0;
    const start=input.text.slice(0,s.start).normalize("NFKC").replace(/\s+/gu," ").length-lead;
    const end=input.text.slice(0,s.end).normalize("NFKC").replace(/\s+/gu," ").length-lead;
    return start>=0&&end>start&&source.slice(start,end)===normal(s.text)?{start,end}:null;
  };
  const itemTokens=checked.bindings.map(b=>b.token!);
  const tokenPositions=itemTokens.map(toSource),factPositions=factTokens.map(t=>toSource(f4ExpandNumericContextSpan(input.text,t)));
  if([...tokenPositions,...factPositions].some(s=>!s))return null;
  const named=new Set<string>(),counted=new Set<string>();
  const factDemandCounts=factPositions.map(()=>0),itemDemandCounts=tokenPositions.map(()=>0);
  for(const demand of frame.demands??[]){
    const q=normal(demand.source_quote),start=source.indexOf(q);
    if(!q||start<0||source.indexOf(q,start+1)>=0)return null;
    const end=start+q.length,inside=(s:{start:number;end:number}|null)=>!!s&&s.start>=start&&s.end<=end;
    const refs=demand.subject_refs.map(ref=>checked.bindings.filter(b=>b.entity_id===ref||b.proposed.entity_ref===ref));
    if(refs.some(x=>x.length!==1))return null;
    const ids=new Set(refs.map(x=>x[0].entity_id));
    const hasFact=factPositions.some(inside);
    factPositions.forEach((s,i)=>{if(inside(s))factDemandCounts[i]++});
    tokenPositions.forEach((s,i)=>{if(inside(s))itemDemandCounts[i]++});
    if(!ids.size&&!hasFact)return null;
    for(const [i,b] of checked.bindings.entries()){
      const hasName=matchesReferenceLabel(q,b.proposed.name),hasCount=inside(tokenPositions[i]);
      if((hasName||hasCount)&&!ids.has(b.entity_id))return null;
      if(ids.has(b.entity_id)&&!hasName&&!hasCount&&!hasFact)return null;
      if(hasName)named.add(b.entity_id);if(hasCount)counted.add(b.entity_id);
    }
  }
  if(checked.bindings.some(b=>!named.has(b.entity_id)||!counted.has(b.entity_id))||
     factDemandCounts.some(n=>n!==1)||itemDemandCounts.some(n=>n!==1))return null;
  // No hidden existing entity/alias or reference in the residual.
  if(before.entities.some(e=>sourceOwnedSubjectLabels(e).some(label=>matchesReferenceLabel(input.text,label))))return null;
  const backgrounds=f4NumericResidualProof(input.text,itemTokens,factTokens,checked.bindings.map(b=>b.proposed.name),literalCommerceNumberTokens(input.text));
  if(!backgrounds)return null;
  return {...checked,backgrounds:[],source_ownership_verified:true,f4_context_proof:{
    proof_kind:"literal_numeric",admitted_fact_indices:[],unproven_fact_indices:proposed.map((_,i)=>i),
    unproven_backgrounds:backgrounds}};
}

export function sourceBoundRequirementAddition(
  input:CommerceRuntimeInput,previous:ConversationCommerceState|null,revision:number,
):RequirementAdditionResult {
  const evidence=bindCustomerFactEvidence(input.text,input.semantic_frame??{});
  if(!evidence.valid)return null;
  const evidenceRolesProved=[...evidence.bindings.entries()].every(([i,b])=>
    verifyBoundCustomerFactEvidenceRoles(input.text,input.semantic_frame?.customer_facts?.[i]?.key??"",b,[...evidence.bindings.values()]));
  if(!evidenceRolesProved&&!isF4PureAddBackgroundFrame(input.semantic_frame))return null;
  // All legacy, strict and extended ADD ownership paths use the same source veto.
  if(sourceBoundInformationSeeking(input.text))return null;
  // For this affected generic background class, all former strict/legacy
  // paths must use the same complete allocation and relation proof.
  if(isF4PureAddBackgroundFrame(input.semantic_frame)){
    if(f4ExplicitArithmeticRequest(input.text))return null;
    // The complete relational plan may add facts; the independent original
    // Reading token plan may admit only the quantity events it proves.
    const context=extendedSourceBoundRequirementAddition(input,previous,revision);
    // A quantity-only fallback must not silently drop an unproved evidence fact.
    return hasF4ContextProof(context)?context:evidenceRolesProved?sourceBoundNumericRequirementAddition(input,previous,revision):null;
  }
  const strict=strictSourceBoundRequirementAddition(input,previous,revision);
  const extended=extendedSourceBoundRequirementAddition(input,previous,revision);
  if(strict?.kind==="handled"&&extended?.kind==="handled")
    return {...strict,backgrounds:"backgrounds" in strict?strict.backgrounds:extended.backgrounds,source_ownership_verified:true};
  return strict??extended;
}


/** Standalone facts use the same F4 admitted-index, CAS and readback plan as
 * ADD background. No fake entity, unsupported merchant facet or raw inference. */
// Same existing independent source grammar for admission and readback.
function g2ValueClauseVeto(fragment:string):boolean {
  return sourceBoundPureContextDeclaration(fragment)||sourceBoundInformationSeeking(fragment)||
    sourceBoundDeclarationIntroducer(fragment)||sourceBoundPoliteLead(fragment);
}
function sourceLiteralPriorFactId(previous:ConversationCommerceState|null,input:CommerceRuntimeInput,original?:CommerceRuntimeInput):string|undefined {
  const facts=input.semantic_frame?.customer_facts??[];
  if(facts.length!==1||!isEvidenceOnlyCustomerFactUpdate(input.semantic_frame)||
    (!literalCustomerFactIdentityParts(facts[0].key)&&
      (!original||!isEvidenceOnlyCustomerFactUpdate(original.semantic_frame)||original.semantic_frame?.customer_facts?.[0]?.key===facts[0].key)))return undefined;
  const rows=previous?.customer_constraints.customer_reported_facts;
  const old=isRecord(rows)?rows[facts[0].key]:null;
  return isRecord(old)&&isRecord(old.provenance)&&old.provenance.source_type==="customer"&&
    typeof old.provenance.source_message_id==="string"?old.provenance.source_message_id:undefined;
}
function sourceBoundEvidenceOnlyFactAddition(input:CommerceRuntimeInput,previous:ConversationCommerceState|null):
  {input:CommerceRuntimeInput;addition:F4ContextAddition;merchant_quotes:string[]}|null {
  const f=input.semantic_frame;
  if(!f||!isEvidenceOnlyCustomerFactUpdate(f)||sourceBoundInformationSeeking(input.text)||
     isReadOnlyCommerceQuestion(input.text,f)||isHistoricalOrConditionalCustomerCalculationRequest(input.text))return null;
  const facts=f.customer_facts??[],bound=bindCustomerFactEvidence(input.text,f);
  if(!bound.valid||bound.bindings.size!==facts.length||new Set(facts.map(x=>x.key)).size!==facts.length)return null;
  const source=factEvidenceText(input.text),bindings=[...bound.bindings.values()];
  if(bindings.some(b=>b.proposal.status!=="current"))return null;
  const identities=new Map<number,string>();
  for(const [idx,b] of bound.bindings){
    const fact=facts[idx];
    if(customerFactKeyProtected(fact.key)||
      !f4FactSurfaceSpans(source,fact.value).some(s=>s.start===b.value.start&&s.end===b.value.end))return null;
    const key=resolveBoundCustomerFactIdentity(input.text,fact.key,fact.value,b,bindings,g2ValueClauseVeto);
    if(!key)return null;
    identities.set(idx,key);
  }
  const projectedFacts=facts.map((fact,i)=>({...fact,key:identities.get(i)!}));
  if(new Set(projectedFacts.map(f=>f.key)).size!==projectedFacts.length)return null;
  const prior=previous?.customer_constraints.customer_reported_facts;
  for(const [i,fact] of projectedFacts.entries()){
    const literal=literalCustomerFactIdentityParts(fact.key);
    if(!literal&&fact.key===facts[i].key)continue;
    if(isRecord(prior)){
      // Different literal ownership spelling for the same complete field is
      // ambiguous, not permission to overwrite or create a second identity.
      if(literal&&Object.keys(prior).some(k=>k!==fact.key&&literalCustomerFactIdentityParts(k)?.field===literal.field))return null;
      if(Object.hasOwn(prior,fact.key)){
        const old=prior[fact.key];
        if(!isRecord(old)||typeof old.value!=="string"||!isRecord(old.provenance)||
          old.provenance.source_type!=="customer"||typeof old.provenance.source_message_id!=="string"||
          !old.provenance.source_message_id||old.provenance.source_message_id===input.source_message_id)return null;
      }
    }
  }
  // Every source clause and demand is covered; no hidden request or number
  // may disappear in the projection. Separators alone are not facts.
  const spans=[...new Map(bindings.map(b=>[b.clause.start+":"+b.clause.end,b.clause])).values()].sort((a,b)=>a.start-b.start);
  let cursor=0;
  for(const span of spans){
    if(span.start<cursor||source.slice(cursor,span.start).replace(/[\s,，;；.!！。]+/gu,""))return null;
    cursor=span.end;
  }
  if(source.slice(cursor).replace(/[\s,，;；.!！。]+/gu,"")||
    literalCommerceNumberTokens(source).some(n=>!bindings.some(b=>n.start>=b.value.start&&n.end<=b.value.end))||
    new Set(bindings.map(b=>b.demand_index)).size!==(f.demands??[]).length)return null;
  return {input:{...input,semantic_frame:{...f,customer_facts:projectedFacts}},merchant_quotes:[],
    addition:{kind:"handled",events:[],bindings:[],source_ownership_verified:true,
      backgrounds:spans.map(s=>source.slice(s.start,s.end)),f4_context_proof:{proof_kind:"relational",
        admitted_fact_indices:facts.map((_,i)=>i),unproven_fact_indices:[],unproven_backgrounds:[]}}};
}

function f4BackgroundAddition(input:CommerceRuntimeInput,previous:ConversationCommerceState|null,revision:number):
  {input:CommerceRuntimeInput;addition:F4ContextAddition;merchant_quotes:string[]}|null {
  if(isEvidenceOnlyCustomerFactUpdate(input.semantic_frame)){
    return sourceBoundEvidenceOnlyFactAddition(input,previous);
  }
  if(!isF4AddBackgroundFrame(input.semantic_frame))return null;
  if(isF4PureAddBackgroundFrame(input.semantic_frame)){
    const addition=sourceBoundRequirementAddition(input,previous,revision);
    return hasF4ContextProof(addition)?{input,addition,merchant_quotes:[]}:null;
  }
  const split=sourceBoundF4MixedProjection(input.text,input.semantic_frame);
  if(!split)return null;
  const projection={...input,text:split.text,semantic_frame:split.frame};
  const addition=sourceBoundRequirementAddition(projection,previous,revision);
  return hasF4ContextProof(addition)?{input:projection,addition,merchant_quotes:split.merchant_quotes}:null;
}

/** A relative customer count update must keep its independently attested
 * delta/base and full source ownership before general-demand projection. */
export function sourceBoundRelativeQuantityCorrection(
  input:CommerceRuntimeInput,previous:ConversationCommerceState|null,revision:number,
):ReturnType<typeof readingQuantityStateEvents> {
  const f=input.semantic_frame,d=f?.demands?.[0];
  if(!previous||!Number.isSafeInteger(revision)||revision<=0||!f||
     f.operation!=="SET_QUANTITY"||!f.additive||!f.customer_correction||
     f.confidence<.72||f.ambiguity.is_ambiguous||f.explicit_negations.length||
     f.customer_facts?.length||f.requested_facts.length||f.entities.length!==1||
     f.demands?.length!==1||!d||d.source_type!=="general"||!d.customer_correction||
     d.ambiguity.is_ambiguous||d.explicit_negations.length||d.requested_facts.length||
     Object.keys(d.constraints).length||!sourceBoundPoliteQuote(input.text,d.source_quote)||
     d.subject_refs.length!==1||d.subject_refs[0]!==f.entities[0].entity_ref||
     ![f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].every(v=>v==="none"||v==="unknown")||
     isReadOnlyCommerceQuestion(input.text,f)||!sourceBoundPureRelativeEnvelope(input.text))return null;
  const checked=readingQuantityStateEvents(input,previous,revision);
  if(checked?.kind!=="handled"||checked.bindings.length!==1)return null;
  const b=checked.bindings[0];
  return b.previous&&b.token&&b.evidence?.kind==="derived"&&
    b.previous.entity_id===d.subject_refs[0]&&b.evidence.source_message_id===input.source_message_id
    ?checked:null;
}

/** READ_ONLY_CURRENT_STATE_QUERY is distinct from every mutation operation. */
export function isReadOnlyCurrentStateQuery(
  text: string,
  semanticFrame?: CommerceSemanticFrame | null,
): boolean {
  // A genuine customer-owned first selection goal remains a state-bearing
  // statement even when the same message also asks a product question. A
  // model-only ADD_ITEM proposal never suffices without its literal subject
  // and an actual customer action in this very source turn.
  const explicitGenericGoal=semanticFrame?.operation==="ADD_ITEM" &&
    semanticFrame.confidence>=0.72 && !semanticFrame.ambiguity.is_ambiguous &&
    semanticFrame.entities.length>0 &&
    /(?:想揀|想選|想选|想買|想买|選購|选购|購買|购买|want to (?:choose|select|buy)|i (?:want|need) to (?:choose|buy))/iu.test(text) &&
    !/(?:以前|之前|上次|曾經|曾经|historically|last time)/iu.test(text) &&
    semanticFrame.entities.some(entity=>entity.confidence>=0.72 &&
      typeof entity.name==="string" && matchesReferenceLabel(text,entity.name));
  if(explicitGenericGoal)return false;
  if (isCurrentRequirementsRecap(text)) return true;
  if (isReadOnlyCurrentStateAggregateQuery(text, semanticFrame)) return true;
  if (isReadOnlyMemoryOrCurrentStateRecall(text, semanticFrame)) return true;
  if (!isReadOnlyCommerceQuestion(text, semanticFrame)) return false;
  const t = clean(text);
  const requested = (semanticFrame?.requested_facts ?? []).join(" ");
  const quantity = /(?:數量|数量|quantity|how many|幾多|几多|多少|(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:部|台|件|個|个|套|units?|items?).{0,20}?(?:定|還是|还是|or)\s*(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:部|台|件|個|个|套|units?|items?))/i.test(t) ||
    /(?:quantity|current_quantity)/i.test(requested);
  const status = /(?:狀態|状态|status|已取消|取消咗|取消了|仲要|仍然要|still active|cancelled|canceled)/i.test(t) ||
    /(?:status|current_state)/i.test(requested);
  return quantity || status;
}

function isAllocationBreakdown(text: string): boolean {
  const matches = clean(text).match(
    /(?:[一二兩两三四五六七八九十]|\d{1,4})\s*(?:部|台|件|個|个|套|units?|items?)/gi,
  );
  return (matches?.length ?? 0) > 1;
}

function detectCancellation(text: string): boolean {
  text = withoutExcludedLookups(text);
  return /(?:取消|唔要|不要|唔買|不买|不買|唔裝|不裝|不装|cancel|remove it|drop it|not install|won't install|do not install)/i.test(text);
}

function detectDeferral(text: string): boolean {
  text = withoutExcludedLookups(text);
  return /(?:暫時唔|暫時不|暂时不|未決定(?:買|购|購|要)?住|未决定(?:买|购|要)?|稍後先|稍后再|later|hold off|defer|not decided yet)/i.test(text);
}

function dimensionConstraintCancellation(text: string): boolean {
  return /(?:(?:闊度|宽度|高度|深度|尺寸|dimension|width|height|depth).{0,18}(?:限制|上限|constraint|limit).{0,12}(?:取消|唔要|不要|remove|cancel)|(?:取消|唔要|不要|remove|cancel).{0,12}(?:闊度|宽度|高度|深度|尺寸|dimension|width|height|depth).{0,18}(?:限制|上限|constraint|limit)?)/i.test(clean(text));
}

function establishesDurableProductResearch(text: string): boolean {
  const t = clean(text);
  if (explicitCategoryKeys(t).length !== 1) return false;
  if (
    looksInterrogative(t) && parseCommerceDimensionMeasurement(t) &&
    !/(?:我位得|位置得|上限|最多|唔好超過|不要超过|at most|maximum)/i.test(t)
  ) return false;
  if (detectExplicitEntityCreationSignal(t)) return true;
  if (dimensionConstraintCancellation(t)) return true;
  return /(?:想問|想问|問埋|问埋|想要|想揀|想选|想睇|想看|want to (?:choose|select|look at)|我位得|位置|限制|上限|樓下|楼下|以下|接受|照舊|照旧|三門|三门|前置式|\d+\s*kg|買咩|买什么|邊款|哪款|recommend|advice|considering)/i.test(t);
}

function detectEntityReactivation(text: string): boolean {
  const t = clean(text);
  if (!t || looksInterrogative(t) || detectCancellation(t) || detectDeferral(t) ||
      /["“”「」『』`]|\b(?:not|never|don't|if|unless|might|maybe|perhaps)\b|唔好|不要|如果|假如|可能/iu.test(t)) {
    return false;
  }
  return /(?:恢復|恢复|加返|要返|裝返|装返|都係(?:要|買|买|裝|装)|都要(?:買|买|裝|装)|裝埋|装埋|重新(?:要|加入|安裝|安装)|reactivate|restore|add (?:it|that|the .+?) back|include (?:it|that|the .+?)|go ahead with)/i.test(t);
}

const SITE_CHECK_PATTERNS: Array<[RegExp, string]> = [
  [/(?:窗口|窗台|window opening)/i, "window_opening_check"],
  [/(?:牆|墙|承重|wall strength|structural)/i, "wall_structure_check"],
  [/(?:電壓|电压|電力|电力|voltage|power supply|安培|amp)/i, "electrical_supply_check"],
  [/(?:排水|drainage|drain pipe|冷凝水)/i, "drainage_check"],
  [/(?:安裝|安装|installation|拆機|拆机|dismantle)/i, "installation_site_check"],
];

type SourceBoundCheckChange = { action: "add" | "remove"; check: string };

function sourceBoundSiteCheckChanges(input: CommerceRuntimeInput): SourceBoundCheckChange[] {
  const frame = input.semantic_frame;
  if (!frame && looksInterrogative(clean(input.text))) return [];
  if (frame && (frame.confidence < 0.90 || frame.ambiguity.is_ambiguous ||
      !["ADD_ITEM", "UPDATE_ITEM", "CANCEL_ITEM", "REMOVE_ITEM"].includes(frame.operation))) return [];
  const changes: SourceBoundCheckChange[] = [];
  // Historical field labels remain addressable, but only inside an explicit
  // current check command. A noun such as installation, a price, a question,
  // or a separate unchanged clause cannot create/remove a pending check.
  for (const clause of clean(input.text).split(/[，,。；;!?！？]/u).map(part => part.trim())) {
    const command = clause.match(/^(新增(?:一項|一项)?|add(?: a)?|取消|cancel|remove)\s*(.+?)(?:檢查|检查|check|inspection)[。.]*$/iu);
    if (!command) continue;
    const action = /^(?:取消|cancel|remove)$/iu.test(command[1]) ? "remove" : "add";
    if (frame && (action === "remove") !==
        ["CANCEL_ITEM", "REMOVE_ITEM"].includes(frame.operation)) continue;
    const keys = SITE_CHECK_PATTERNS.filter(([pattern]) => pattern.test(command[2])).map(([, key]) => key);
    // One source command must identify exactly one existing schema label.
    if (keys.length === 1) changes.push({ action, check: keys[0] });
  }
  if (changes.length || !frame || !["ADD_ITEM", "UPDATE_ITEM"].includes(frame.operation)) return changes;
  // An unfamiliar service uses the existing Reading capability and literal
  // demand contract. Preserve its source wording, never invent an appliance
  // check/category. The proposal must name its own current-turn subject.
  const demands = (frame.demands ?? []).filter(demand =>
    !demand.ambiguity.is_ambiguous && !demand.customer_correction &&
    !demand.explicit_negations.length && demand.source_quote.trim().length > 0 &&
    clean(input.text).includes(clean(demand.source_quote)) &&
    demand.requested_facts.includes("site_check"));
  if (demands.length !== 1) return [];
  const demand = demands[0];
  const entities = frame.entities.filter(entity => entity.confidence >= 0.90 &&
    entity.capabilities.requires_site_check && entity.name.trim().length >= 2 &&
    matchesReferenceLabel(demand.source_quote, entity.name) &&
    demand.subject_refs.some(ref => ref === entity.entity_ref || ref === entity.name));
  return entities.length === 1
    ? [{ action: "add", check: clean(demand.source_quote) }] : [];
}

function sourceBoundEntityReactivation(
  input: CommerceRuntimeInput, state: ConversationCommerceState, entityId: string,
): boolean {
  const entity = state.entities.find(candidate => candidate.entity_id === entityId);
  if (!entity || entity.provenance.source_type !== "customer" ||
      !entity.provenance.source_message_id ||
      !sourceOwnedSubjectLabels(entity).some(label => matchesReferenceLabel(input.text, label)) ||
      !detectEntityReactivation(input.text)) return false;
  const frame = input.semantic_frame;
  if (!frame) return true; // existing strictly source-named restoration contract
  if (frame.confidence < 0.90 || frame.ambiguity.is_ambiguous ||
      !["ADD_ITEM", "UPDATE_ITEM"].includes(frame.operation) ||
      frame.explicit_negations.length) return false;
  return frame.entities.filter(item => item.confidence >= 0.90 &&
    item.entity_ref === entityId && sourceOwnedSubjectLabels(entity)
      .some(label => clean(item.name).toLowerCase() === clean(label).toLowerCase() &&
        matchesReferenceLabel(input.text, item.name))).length === 1;
}

export function requiresProfessionalSiteCheck(text: string): boolean {
  const structural = /(?:啲|個|个)?(?:窗口|窗台|牆|墙|電壓|电压|排水|承重|wall strength|structural|voltage|drainage)/i.test(text)
    && /(?:得唔得|可以嗎|可以吗|夠唔夠|够不够|安全|裝得|装得|OK嗎|ok\?|feasible|可行|支持|support)/i.test(text);
  const installation = /(?:安裝|安装|installation|install|mount|拆機|拆机|dismantle)/i.test(text)
    && /(?:上門|上门|師傅|师傅|onsite|on-site|site (?:visit|survey)|technician|安全|可行|feasible)/i.test(text);
  return structural || installation;
}

/* ------------------------------------------------------------------ *
 * Negation-aware transaction statement handling
 * A negated statement ("未正式落單", "not paid yet") must never be read as a
 * positive confirmation of order / payment / booking.
 * ------------------------------------------------------------------ */

const NEGATED_TX_PATTERNS: RegExp[] = [
  /(?:尚未|還未|还未|暫未|暂未|未|唔係|唔系|唔|冇|沒有|没有|沒|没|不是|不係|不)(?:係|系|會|会|有|想|要)?\s*(?:正式)?(?:落單|落单|下單|下单|確認落單|确认下单|確認訂單|确认订单|落實|落实|訂單|订单|確認|确认)/gi,
  /(?:尚未|還未|还未|暫未|暂未|未|唔|不)(?:係|系)?\s*正式/gi,
  /(?:尚未|還未|还未|暫未|暂未|未|唔|冇|沒有|没有|沒|没|不)\s*(?:付款|付錢|付钱|支付|畀錢|畀钱|付)/gi,
  /(?:尚未|還未|还未|暫未|暂未|未|唔|冇|沒有|没有|沒|没|不)\s*(?:預約|预约|約定|约定|約|约|安排|落實時間|落实时间)/gi,
  /\b(?:not|no|never|haven'?t|hasn'?t|have\s+not|has\s+not|didn'?t|did\s+not|don'?t|do\s+not|won'?t)\b[^.,;!?]{0,24}?\b(?:order(?:ed|s)?|paid|pay(?:ment|ing)?|confirm(?:ed)?|book(?:ed|ing)?|schedul(?:ed|e|ing))\b/gi,
  /\b(?:order|payment|booking|delivery|installation)\b[^.,;!?]{0,16}?\bnot\b\s*(?:yet\s*)?(?:been\s*)?(?:made|confirmed|placed|paid|booked|scheduled)?/gi,
];

interface NegatedTransactionScan {
  positive: string;
  negated_order: boolean;
  negated_payment: boolean;
  negated_booking: boolean;
}

function scanNegatedTransaction(text: string): NegatedTransactionScan {
  let positive = text;
  const removed: string[] = [];
  for (const pattern of NEGATED_TX_PATTERNS) {
    positive = positive.replace(pattern, (match) => {
      removed.push(match);
      return " ";
    });
  }
  const negated = removed.join(" ");
  return {
    positive,
    negated_order: /(?:落單|落单|下單|下单|訂單|订单|正式|確認|确认|order|confirm)/i.test(negated),
    negated_payment: /(?:付|支付|pay|paid)/i.test(negated),
    negated_booking: /(?:預約|预约|約|约|安排|book|schedul)/i.test(negated),
  };
}

function quotationOnlySignal(text: string): boolean {
  return /(?:報價|报价|quotation|quote|先問價|先问价)/i.test(text);
}

function explicitQuotationOnlySignal(text: string): boolean {
  return /(?:quotation|報價|报价)\s*(?:咋|啫|而已|only)|(?:只係|只是|淨係|净是)\s*(?:quotation|報價|报价)|(?:未\s*(?:confirm|確認|确认).{0,18}(?:正式)?(?:order|落單|落单|下單|下单)|唔好.{0,12}當.{0,8}(?:正式)?(?:order|落單|落单|訂單|订单))/i.test(text);
}

export function detectTransactionSummaryIntent(text: string): boolean {
  return /(?:幫我總結|帮我总结|總結一下|总结一下|幫我整理|帮我整理|簡單講一次|简单说一次|成單而家有咩|整張單而家有咩|整理(?:一下)?(?:比|畀|給|给)?同事|同事跟進|同事跟进|summar(?:y|ise|ize)|recap|what(?:'s| is) in (?:the|my) (?:quote|order)|hand over to)/i.test(clean(text));
}

function detectsConstraintRecall(text: string): boolean {
  if (dimensionConstraintCancellation(text)) return false;
  return /(?:限制|條件|条件|要求|constraint|limit|requirement).{0,8}(?:呢|係咩|是什么|有咩|what)?[?？]?$/i.test(clean(text));
}

function detectsPortfolioRecall(text: string): boolean {
  return /(?:(?:總共|总共|依家|而家|目前|currently).{0,18}(?:睇緊|看着|考慮|考虑|considering).{0,10}(?:咩|什么|what)|(?:睇緊|看着|considering).{0,10}(?:咩電器|什么电器|what))/i.test(clean(text));
}

function detectsQuoteReadyRecall(text: string): boolean {
  if (detectTransactionSummaryIntent(text)) return false;
  return /(?:真正|實際|实际|而家|目前|currently).{0,16}(?:準備|准备|ready).{0,8}(?:報價|报价|quote).{0,12}(?:係咩|是什么|有咩|what)|(?:準備|准备|ready).{0,8}(?:報價|报价|quote)/i.test(clean(text));
}

function detectsQuoteProvenanceRecall(text: string): boolean {
  return /(?:邊個|边个|哪些|which).{0,12}(?:價|价|price|quote).{0,12}(?:有來源|有来源|source|來源|来源)/i.test(clean(text));
}

function detectsBrandRequirementRecall(text: string): boolean {
  return /(?:品牌|牌子|brand).{0,16}(?:一定|指定|必須|必须|required|mandatory)|(?:一定|指定|必須|必须|required|mandatory).{0,16}(?:品牌|牌子|brand)/i.test(clean(text));
}

function buildEntityPortfolioAnswer(state: ConversationCommerceState, language: CommerceLanguage, quoteReadyOnly: boolean): string {
  const entities = state.entities.filter((entity) => entity.status !== "cancelled" && (!quoteReadyOnly || entity.status !== "deferred"));
  const labels = entities.map((entity) => `${entityLabel(entity, language)} ${customerRequestedQuantity(entity) === null ? (language === "en" ? "quantity not confirmed" : "數量待確認") : "x" + entity.quantity}`);
  if (language === "en") return labels.length ? `${quoteReadyOnly ? "The currently active items are" : "You are currently considering"}: ${labels.join(", ")}.` : `There are currently no ${quoteReadyOnly ? "active items" : "items under consideration"}.`;
  if (language === "zh-CN") return labels.length ? `${quoteReadyOnly ? "目前有效项目是" : "你目前正在考虑的是"}：${labels.join("、")}。` : `目前没有${quoteReadyOnly ? "有效" : "正在考虑"}的产品。`;
  return labels.length ? `${quoteReadyOnly ? "而家有效嘅項目係" : "你而家睇緊嘅係"}：${labels.join("、")}。` : `而家未有${quoteReadyOnly ? "有效" : "考慮中"}嘅產品。`;
}

function buildScopedConstraintAnswer(input: CommerceRuntimeInput, state: ConversationCommerceState): { reply: string; path: string } | null {
  const categoryResolution = resolveAttributeQueryCategory(input,state);
  if (categoryResolution.ambiguous || !categoryResolution.category) return null;
  const category = categoryResolution.category;
  const active=state.entities.filter(e=>e.category===category&&
    (!categoryResolution.entity_id||e.entity_id===categoryResolution.entity_id)&&
    e.status!=="cancelled"&&e.status!=="deferred");
  if(active.length!==1)return null;
  const entity=active[0];
  const labels: string[] = [];
  for (const [key, raw] of Object.entries(entity.constraints)) {
    const value = numericConstraint(raw);
    const match = key.match(/^(?:max|excluded)_(width|height|depth)_mm$/);
    if (value === null || !match) continue;
    const dimension = dimensionLabel(match[1] as CommerceDimensionAttribute, input.language);
    if (input.language === "en") labels.push(key.startsWith("excluded_") ? `${dimension} ${formatMillimetres(value)} mm is excluded` : `${dimension} up to ${formatMillimetres(value)} mm`);
    else if (input.language === "zh-CN") labels.push(key.startsWith("excluded_") ? `${dimension}不接受 ${formatMillimetres(value)}mm` : `${dimension}上限 ${formatMillimetres(value)}mm`);
    else labels.push(key.startsWith("excluded_") ? `${dimension}唔接受 ${formatMillimetres(value)}mm` : `${dimension}上限 ${formatMillimetres(value)}mm`);
  }
  if (!labels.length) return null;
  const product=entityLabel(entity,input.language);
  const reply = input.language === "en" ? `The current ${product} constraint is: ${labels.join(", ")}.` : input.language === "zh-CN" ? `目前${product}的限制是：${labels.join("、")}。` : `而家${product}嘅限制係：${labels.join("、")}。`;
  return { reply, path: `entities.${state.entities.indexOf(entity)}.constraints` };
}

function buildQuoteProvenanceAnswer(state: ConversationCommerceState, language: CommerceLanguage): string {
  const values = state.quotes.filter((quote) => quote.quote_type === "customer_reported_historical").map((quote) => `${quote.currency} ${quote.amount}`);
  if (language === "en") return values.length ? `The sourced figures on record are the historical prices you provided: ${values.join(", ")}. They are references, not verified current prices.` : "There is no sourced price on record yet, so I cannot confirm a current price.";
  if (language === "zh-CN") return values.length ? `目前有来源的数字是你提供的历史报价：${values.join("、")}。这些只作参考，并非已核实的现价。` : "目前没有已记录来源的价格，所以暂时无法确认现价。";
  return values.length ? `目前有來源嘅數字係你提供過嘅歷史報價：${values.join("、")}。呢啲只係參考，唔係已核實嘅現價。` : "目前未有已記錄來源嘅價錢，所以暫時未能確認現價。";
}

export function detectCurrentPriceValidityQuestion(text: string): boolean {
  const t = clean(text);
  if (!t) return false;
  const historical = /(?:之前|以前|以往|舊|旧|歷史|历史|previous|earlier|old)/i.test(t);
  const price = /(?:報價|报价|價|价|price|quote|quotation|收費|收费|fee)/i.test(t);
  const current = /(?:而家|現在|现在|目前|最新|仲係|还是|仍然|current|latest|still)/i.test(t);
  const validity = /(?:一定|作準|作准|有效|同價|同价|一樣|一样|same|valid|guarantee|guaranteed)/i.test(t);
  return historical && price && (current || validity);
}

function asksToReuseRecordedPrice(text: string, state: ConversationCommerceState): boolean {
  if (!/[?？]/.test(text)) return false;
  const amounts = (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((value) => Number(value.replace(/,/g, "")));
  return amounts.length > 0 && state.quotes.some((quote) => amounts.includes(quote.amount) && (quote.quote_type !== "current_verified" || quote.validity_status !== "current"));
}

function historicalPriceExclusionInstruction(text: string): boolean {
  return /(?:唔好|不要|不可|不能|not|don'?t).{0,30}(?:當|当|用|沿用|treat|use).{0,30}(?:正式價|正式价|現價|现价|落單|下单|order|current\s*price)|(?:舊價|旧价|old\s*(?:price|quote)).{0,30}(?:唔好|不要|not|don'?t).{0,20}(?:用|沿用|use)/i.test(text);
}

function buildHistoricalPriceExclusionAnswer(language: CommerceLanguage): string {
  if (language === "en") return "Understood. Recorded or previous prices will stay historical only and will not be used as a current price or to place an order.";
  if (language === "zh-CN") return "明白。已记录或之前的价格只会保留作历史参考，不会当作现价或用来下单。";
  return "明白。已記錄或之前嘅價錢只會保留做歷史參考，唔會當現價或用嚟落單。";
}

function paymentChecklistIntent(text: string): boolean {
  return /(?:付款|支付|payment).{0,24}(?:前|之前|before).{0,24}(?:checklist|清單|清单|核對|核对)|(?:checklist|清單|清单).{0,24}(?:付款|支付|payment)/i.test(text);
}

function buildPaymentChecklist(state: ConversationCommerceState, language: CommerceLanguage): string {
  const pending = [...new Set([...state.installation.pending_checks, ...state.installation.items.filter((item) => item.status === "pending").map((item) => item.kind)])];
  const items = language === "en"
    ? ["Confirm the final item list and quantities", "Confirm the current written quote and all fees", "Confirm delivery details", pending.length ? "Complete the outstanding technician checks" : "Confirm whether any technician check is still required", "Confirm the order before payment"]
    : language === "zh-CN"
    ? ["核对最终产品及数量", "核实当前书面报价和所有费用", "核对收货资料", pending.length ? "完成待师傅确认项目" : "确认是否仍需师傅检查", "付款前再次确认订单"]
    : ["核對最終產品同數量", "核實最新書面報價同所有費用", "核對收貨資料", pending.length ? "完成待師傅確認項目" : "確認係咪仲需要師傅檢查", "付款前再確認訂單"];
  return items.map((item, index) => `${index + 1}. ${item}`).join("\n");
}

export function detectPreorderUnpaidIntent(text: string): boolean {
  const t = clean(text);
  if (!t) return false;
  const preorder = /(?:想預訂|想预订|想訂|想订|要預訂|要预订|預訂|预订|想預約|想预约|要預約|要预约|預約|预约|reserve|reservation|book(?:ing)?|pre[- ]?order|want to order|place an order)/i.test(t);
  return preorder && scanNegatedTransaction(t).negated_payment;
}

function parseMoneyTerms(text: string): number[] {
  const amounts: number[] = [];
  const re = /(?:HK\$|HKD|\$|元|價|价|費|费|收費|收费|fee|price)\s*((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]{1,10})(?:\.[0-9]{1,2})?)|((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]{1,10})(?:\.[0-9]{1,2})?)\s*(?:元|蚊|dollars?)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[1] ?? m[2];
    if (!raw) continue;
    const value = Number(raw.replace(/,/g, ""));
    if (Number.isFinite(value) && value > 0) amounts.push(value);
  }
  return amounts;
}

export function detectExplicitCalculationRequest(text: string): boolean {
  return /(?:加埋|合共|總共|总共|一共|總數|总数|埋一齊|埋一起|total|altogether|calculate|計下|计下|算下|計算|计算|計幾錢|计多少钱|算幾錢|算多少钱|how much.*(?:total|altogether)|(?:按|用).{0,24}(?:報價|报价|price|quote).{0,24}(?:計|计|算))/i.test(clean(text));
}


/** F4-only: a declarative total budget is not itself an arithmetic request. */
function f4ExplicitArithmeticRequest(text:string):boolean{
 return isHistoricalOrConditionalCustomerCalculationRequest(text)||
 /(?:\b(?:calculate|compute|add up|work out|sum up)\b|\bhow much\b.{0,80}\b(?:total|altogether|combined)\b|\bwhat(?:'s| is)\b.{0,50}\b(?:total|sum)\b|計算|计算|計下|计下|算下|計幾錢|计多少钱|算幾錢|算多少钱|加埋.{0,50}(?:幾多|多少|幾錢)|(?:總共|合共|總數|总数).{0,40}(?:幾多|多少|幾錢|多少钱))/iu.test(text);
}

export function extractCommerceCalculationTerms(
  texts: string[],
  state: ConversationCommerceState,
  options?: { include_historical_state?: boolean },
): { terms: CommerceCalculationTerm[]; currency: string | null } {
  const amounts: number[] = [];
  if (options?.include_historical_state) {
    const latestHistorical = state.quotes.filter((quote) =>
      quote.quote_type === "customer_reported_historical" &&
      quote.provenance.source_type === "customer" && quote.provenance.source_message_id).at(-1);
    if (latestHistorical) amounts.push(latestHistorical.amount);
    let retainedQuoteSeen = false;
    for (const raw of texts) {
      // Money needs a written monetary role or unit. An industry/service name
      // beside a number is not a fee. The retained quote is counted once when
      // its same literal amount also occurs in the supplied historical text.
      for (const amount of parseMoneyTerms(clean(raw))) {
        if (latestHistorical && !retainedQuoteSeen && amount === latestHistorical.amount) {
          retainedQuoteSeen = true;
          continue;
        }
        amounts.push(amount);
      }
    }
  } else {
    for (const raw of texts) {
      const text = clean(raw);
      if (!text) continue;
      for (const amount of parseMoneyTerms(text)) amounts.push(amount);
    }
  }
  const unique: number[] = [];
  const seen = new Map<number, number>();
  for (const amount of amounts) {
    const count = seen.get(amount) ?? 0;
    if (count < 2) {
      seen.set(amount, count + 1);
      unique.push(amount);
    }
  }
  if (!unique.length) return { terms: [], currency: null };

  const currentTurnMultiplier = parseCount(texts[0] ?? "");
  const activeEntities = state.entities.filter(
    (entity) => entity.status !== "cancelled" && entity.status !== "deferred",
  );
  const sourcedCounts=activeEntities.map(customerRequestedQuantity);
  // Unknown customer quantities never become an implicit purchase multiplier.
  const stateMultiplier=sourcedCounts.length > 0 &&
      sourcedCounts.every(value => value !== null && value > 0)
    ? sourcedCounts.reduce<number>((sum,value) => sum + (value ?? 0),0) : null;
  const multiplier = currentTurnMultiplier ?? stateMultiplier;
  if(multiplier===null)return {terms:[],currency:null};

  const currency = state.quotes.find((q) => q.currency)?.currency ?? "HKD";
  return {
    terms: unique.map((amount, index) => ({ label: `customer_term_${index + 1}`, value: amount, multiplier })),
    currency,
  };
}

function calculationExplicitlyUsesHistory(text: string): boolean {
  const t = clean(text);
  if (!t) return false;
  return /(?:(?:之前|以前|以往|舊|旧|歷史|历史|previous|historical|earlier).{0,40}(?:數字|数字|價|价|報價|报价|price|quote|figure|amount).{0,40}(?:計|计|算|calculate|total|合共|總共|总共)|(?:計|计|算|calculate|total|合共|總共|总共).{0,40}(?:之前|以前|以往|舊|旧|歷史|历史|previous|historical|earlier))/i.test(t);
}

interface LoadedCommerceState {
  state: ConversationCommerceState;
  revision: number;
}

export async function loadCommerceState(
  db: CommerceStateDbClient,
  conversation_id: string,
  company_id?: string,
  requireExactScope = false,
): Promise<LoadedCommerceState> {
  const { data, error } = await db.from("conversation_commerce_state").select("company_id, conversation_id, revision, state").eq("conversation_id", conversation_id).maybeSingle();
  if (error) throw new Error("commerce_state_read_failed");
  if (data === null || data === undefined) return { state: createEmptyConversationCommerceState(), revision: 0 };
  if (!isRecord(data) || !isConversationCommerceState(data["state"])) {
    throw new Error("commerce_state_invalid_snapshot");
  }
  // The caller already uses the established conversation/RLS read contract.
  // When identity fields are returned, refuse a mismatched snapshot before
  // either a read-only reply or the existing CAS writer can consume it.
  if ((requireExactScope && (!company_id || data.company_id !== company_id || data.conversation_id !== conversation_id)) ||
    (typeof data.company_id === "string" && company_id && data.company_id !== company_id) ||
    (typeof data.conversation_id === "string" && data.conversation_id !== conversation_id)) {
    throw new Error("commerce_state_scope_mismatch");
  }
  const revision = typeof data["revision"] === "number" ? data["revision"] : Number(data["revision"] ?? 0);
  const state = structuredClone(data["state"]);
  return {
    state: state as ConversationCommerceState,
    revision: Number.isFinite(revision) && revision > 0 ? revision : 0,
  };
}


/** Accept only a unique regular English inflection of a source-owned name.
 * No industry/noun list or loose string similarity supplies entity authority. */
function sourceHasUniqueEnglishInflection(text:string,label:string):boolean {
  const key=label.normalize("NFKC").trim().toLowerCase();
  if(!/^[a-z]{2,}(?:[ -][a-z]{2,})*$/u.test(key) ||
     matchesReferenceLabel(text,key))return false;
  const lastIndex=Math.max(key.lastIndexOf(" "),key.lastIndexOf("-"))+1;
  const prefix=key.slice(0,lastIndex),last=key.slice(lastIndex);
  const endings=new Set<string>();
  if(/[^aeiou]y$/u.test(last))endings.add(last.slice(0,-1)+"ies");
  else if(/(?:s|x|z|ch|sh)$/u.test(last))endings.add(last+"es");
  else endings.add(last+"s");
  if(/[^aeiou]ies$/u.test(last))endings.add(last.slice(0,-3)+"y");
  else if(/(?:ches|shes|xes|zes|sses)$/u.test(last))endings.add(last.slice(0,-2));
  else if(/s$/u.test(last)&&!/ss$/u.test(last))endings.add(last.slice(0,-1));
  return [...endings].filter(form=>form!==last &&
    matchesReferenceLabel(text,prefix+form)).length===1;
}


/** New item quantities must have one customer-authored numeral bound to the
 * corresponding named item. No industry, noun, verb or unit allowlist. */
function attestedItemQuantity(text:string,name:string,proposed:number|null,unit?:string|null):number|null {
 if(proposed===null || !Number.isInteger(proposed) || proposed<0 || proposed>100000 ||
    typeof name!=="string" || !name.trim())return null;
 if(sourceQuantityValueVeto(text,proposed))return null;
 const key=name.normalize("NFKC").trim().toLowerCase();
 const forms=[key];
 if(/^[a-z]{2,}(?:[ -][a-z]{2,})*$/u.test(key)){
  const at=key.lastIndexOf(" ")+1,pre=key.slice(0,at),end=key.slice(at);
  if(/[^aeiou]y$/u.test(end))forms.push(pre+end.slice(0,-1)+"ies");
  else if(/(?:s|x|z|ch|sh)$/u.test(end))forms.push(pre+end+"es");
  else forms.push(pre+end+"s");
  if(/[^aeiou]ies$/u.test(end))forms.push(pre+end.slice(0,-3)+"y");
  else if(/(?:ches|shes|xes|zes|sses)$/u.test(end))forms.push(pre+end.slice(0,-2));
  else if(end.endsWith("s") && !end.endsWith("ss"))forms.push(pre+end.slice(0,-1));
 }
 const words:Record<string,number>={zero:0,one:1,two:2,three:3,four:4,five:5,
   six:6,seven:7,eight:8,nine:9,ten:10};
 const spans=new Map<string,number>();
 for(const [i,clause] of text.normalize("NFKC").toLowerCase()
   .split(/[，,。；;!?！？\n]+|(?<!\d)\.(?=\s|$)|(?<=\d)\.(?!\d)(?=\s|$)/u).map(s=>s.trim()).filter(Boolean).entries()){
  for(const form of [...new Set(forms)]){
   if(!matchesReferenceLabel(clause,form))continue;
   const at=clause.indexOf(form),tail=at+form.length;
   if(at<0)continue;
   for(const m of clause.matchAll(/\d{1,5}|[一二兩两三四五六七八九十]|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/giu)){
    const start=m.index??-1,end=start+m[0].length;
    const n=countTokenValue(m[0])??words[m[0].toLowerCase()]??null;
    if(n===null)continue;
    const before=end<=at?clause.slice(end,at):null;
    const sourceUnit=typeof unit==="string"?unit.normalize("NFKC").trim().toLowerCase():"";
    // English "3 licenses for subscription" binds a semantic unit and one
    // current item. There is no built-in domain vocabulary or unit word list.
    const unitForItem=Boolean(sourceUnit && sourceUnit.length<=36 &&
      before!==null &&
      [" "+sourceUnit+" for "," "+sourceUnit+" of "," "+sourceUnit+" to "].includes(before.toLowerCase()));
    const prefix=before!==null && (/^\s*$/u.test(before) ||
      (/^\s*[\p{Script=Han}]{1,2}\s*$/u.test(before) &&
      (!unit || before.trim()===unit)) || unitForItem);
    const after=start>=tail?clause.slice(tail,start):null;
    const remainder=clause.slice(end).trim();
    const suffix=after!==null && /^\s*(?:[:：×x]\s*)?$/u.test(after) &&
      (remainder==="" || (sourceUnit && (remainder===sourceUnit ||
        remainder.startsWith(sourceUnit) && /^\s/u.test(remainder.slice(sourceUnit.length)))));
    if(prefix||suffix)spans.set(i+":"+start+":"+at,n);
   }
  }
 }
 if(spans.size===1)return [...spans.values()][0]===proposed?proposed:null;
 // A fresh explicitly totaled goal can put its total in a separate clause.
 // Require the same written item name in the turn and the same *semantic
 // customer unit* immediately following exactly one total. A count of people
 // cannot satisfy a different item's written unit.
 const requestedUnit=typeof unit==="string"?unit.normalize("NFKC").trim().toLowerCase():"";
 if(!spans.size && requestedUnit && requestedUnit.length<=36 &&
    matchesReferenceLabel(text,name)){
   const total=[...text.normalize("NFKC").toLowerCase().matchAll(
     /(?:合共|總共|总共|總數|总数|共計|共计|\bin\s+total\b|\btotal(?:\s+of)?\b)\s*([一二兩两三四五六七八九十]|\d{1,4})\s*([\p{L}\p{N}]{1,36})/giu,
   )].filter(match=>countTokenValue(match[1])===proposed &&
     match[2]===requestedUnit);
   if(total.length===1)return proposed;
 }
 return null;
}

function deriveA3RuntimeEvents(
  input: CommerceRuntimeInput,
  hints: CommerceTurnEntityHint[],
  previous: ConversationCommerceState,
): CommerceStateEvent[] {
  const text = clean(input.text);
  const events: CommerceStateEvent[] = [];
  const provenance = {
    source_type: "customer" as const,
    source_message_id: input.source_message_id,
    recorded_at: input.occurred_at ?? null,
  };
  const mentioned = hintsMentionedInTurn(text, hints, previous);
  // A confident reading proposes; source-bound subject and numeral verify.
  // ADD_ITEM cannot borrow counts describing people or a customer's budget.
  const reading=input.semantic_frame;
  // A weak *overall* reading is not quantity authority. However an explicit
  // same-turn additive request can corroborate one separately confident item
  // referent against an existing, uniquely active customer-owned entity ID.
  // The literal name, count and unit must bind in the Visitor's source; a
  // model echo, person count, other topic or unknown target cannot qualify.
  const corroboratedWeakAdditive=(()=>{
    if(!reading || reading.confidence>=0.72 ||
       reading.ambiguity.is_ambiguous || reading.operation!=="ADD_ITEM" ||
       !reading.additive || reading.customer_correction ||
       reading.entities.length!==1 ||
       !detectAdditiveEntityCreationSignal(text) ||
       isReadOnlyCommerceQuestion(text,reading))return null;
    const item=reading.entities[0];
    const active=previous.entities.filter(entity=>
      !["cancelled","deferred","superseded"].includes(entity.status));
    if(active.length!==1 || item.confidence<0.90 ||
       item.entity_ref!==active[0].entity_id ||
       (item.category_hint && item.category_hint!==active[0].category) ||
       active[0].provenance.source_type!=="customer" ||
       !active[0].provenance.source_message_id ||
       !matchesReferenceLabel(text,item.name))return null;
    return attestedItemQuantity(text,item.name,item.quantity,item.unit);
  })();
  const quantity=reading
    ? reading.confidence>=0.72 && !reading.ambiguity.is_ambiguous &&
       reading.entities.length===1
        ? attestedItemQuantity(text,reading.entities[0].name,
            reading.entities[0].quantity,reading.entities[0].unit)
        : corroboratedWeakAdditive
    : parseCount(text);
  const constraintCancellation = dimensionConstraintCancellation(text);
  const semanticRejectsLifecycle=Boolean(input.semantic_frame &&
    input.semantic_frame.confidence>=0.72 &&
    !input.semantic_frame.ambiguity.is_ambiguous &&
    !["DEFER","CANCEL_ITEM","REMOVE_ITEM"].includes(input.semantic_frame.operation));
  const cancelled = !semanticRejectsLifecycle &&
    detectCancellation(text) && !constraintCancellation;
  const deferred = !semanticRejectsLifecycle && detectDeferral(text);
  const reactivated = detectEntityReactivation(text);
  const additive = detectAdditiveEntityCreationSignal(text);
  const explicitCreation = detectExplicitEntityCreationSignal(text) || establishesDurableProductResearch(text);
  const correction = quantity !== null && detectQuantityCorrectionSignal(text);
  const allocationBreakdown = correction && isAllocationBreakdown(text);
  const addressCorrection = parseAddressReplacementCorrection(text);

  const trustedTopicFocus = input.trusted_product_topic_focus;
  if (trustedTopicFocus && validateTrustedProductTopicFocus(input, previous).valid) {
    events.push(...trustedResearchFocusEvents(input, previous));
  }

  // The semantic adapter owns entity mutation when its frame is authoritative,
  // but B2 still needs the customer's exact correction ledger. Record explicit
  // quantity corrections here so a later, superseded tentative statement cannot
  // remain the apparent "latest" correction merely because semantic extraction
  // handled the entity updates.
  if (correction || addressCorrection) {
    events.push({ type: "ADD_CORRECTION", correction: text });
  }

  if (addressCorrection) {
    events.push({
      type: "SET_DELIVERY",
      patch: {},
      address_update: addressCorrection,
      provenance,
    });
  }

  const currentCategories = explicitCategoryKeys(text);
  if (currentCategories.length === 1 && establishesDurableProductResearch(text)) {
    events.push({ type: "SET_CONTEXT", topic: currentCategories[0] });
  }
  // A generic initial advice intent is a durable customer-conversation state
  // even without a known product quantity. Never invent an entity or unit.
  const frame = input.semantic_frame;
  if (previous.entities.length === 0 && frame && frame.confidence >= 0.72 &&
      !frame.ambiguity.is_ambiguous && frame.operation === "ASK_FACT" &&
      ["customer_guidance","ask_for_advice"].includes(frame.intent) &&
      acceptsInitialAdviceGoalReading(input,frame)) {
    events.push({type:"SET_CONTEXT",intent:"customer_guidance"});
  }

  // Persist dimension constraints against the same uniquely scoped product
  // used by the reader, preventing cross-entity carryover.
  const dimensionCategory=resolveAttributeQueryCategory(input,previous);
  const interpretedDimensions = input.semantic_frame?.entities.some(item => Object.keys(item.constraints).some(key => dimensionKeyAxis(key)));
  if(!interpretedDimensions&&!dimensionCategory.ambiguous&&dimensionCategory.category&&!looksInterrogative(text)){
    const category=dimensionCategory.category;
    const candidates=previous.entities.filter(e=>e.category===category&&
      !["cancelled","deferred","superseded"].includes(e.status));
    const target=dimensionCategory.entity_id
      ? candidates.find(e=>e.entity_id===dimensionCategory.entity_id)
      : candidates.length===1?candidates[0]
      : !candidates.length?mentioned.find(h=>h.category===category):null;
    if (target) {
      if (constraintCancellation) {
        const attribute = inferCommerceDimensionAttribute(text) ?? "width";
        for (const key of dimensionConstraintKey(attribute)) {
          events.push({ type: "REMOVE_ENTITY_CONSTRAINT", entity_id: target.entity_id, key, provenance });
        }
      } else {
        const measurement = parseProductDimension(text);
        const attribute = measurement
          ? inferCommerceDimensionAttribute(text, input.semantic_frame) ??
            measurement.attribute ?? contextualConstraintAttribute(input.history ?? [], 0, category)
          : null;
        if (measurement && attribute && (maximumConstraintLanguage(text) || /(?:位得|位置得|接受|照舊|照旧|fit|accept)/i.test(text))) {
          events.push({ type: "SET_ENTITY_CONSTRAINT", entity_id: target.entity_id, key: `max_${attribute}_mm`, value: measurement.value_mm, provenance });
        }
        if (measurement && attribute && /(?:就唔好|就不要|唔接受|不接受|排除|exclude|reject)/i.test(text)) {
          events.push({ type: "SET_ENTITY_CONSTRAINT", entity_id: target.entity_id, key: `excluded_${attribute}_mm`, value: measurement.value_mm, provenance });
        }
      }
    }
  }

  // generate-reply supplies newest-first history.  Reading the tail here used
  // the oldest turns and dropped the immediately preceding delivery context in
  // long conversations (captured production T058).  Keep the bounded newest
  // window and let the shared extractor reject questions/policy/cancellation.
  const deliveryContext = (input.history ?? []).slice(0, MAX_HISTORY_TURNS).some((turn) =>
    /(?:送貨|送货|配送|派送|delivery|deliver)/i.test(turn.content)
  );
  const preferredDeliveryDate = extractDeliveryPreference(text, deliveryContext);
  if (preferredDeliveryDate) {
    events.push({
      type: "SET_DELIVERY",
      patch: { preferred_date: preferredDeliveryDate },
      provenance,
    });
  }

  // Customer specifications are owned by the accepted semantic entity attributes.
  // A literal measurement unit cannot itself select an attribute key or target.

  if (/(?:[\p{L}\p{N}-]+[、,，]){1,}[\p{L}\p{N}-]+(?:都得|均可|皆可|any\s+(?:is|are)\s+fine)/iu.test(text)) {
    events.push({ type: "SET_CUSTOMER_CONSTRAINT", key: "brand_required", value: false });
  }

  // Explicit machine/spec allocations provide their own total; never carry
  // forward a room-plan default or treat the first allocation as the total.
  const specificationAllocation = sourceBoundSpecificationAllocation(input, previous);
  if (specificationAllocation) {
    events.push({type:"SET_ENTITY_QUANTITY",entity_id:specificationAllocation.entity_id,
      quantity:specificationAllocation.quantity,provenance});
  }

  if (
    correction && !allocationBreakdown && quantity !== null &&
    mentioned.length === 0
  ) {
    const active = previous.entities.filter(
      (entity) => entity.status !== "cancelled" && entity.status !== "deferred",
    );
    if (active.length === 1) {
      events.push({
        type: "SET_ENTITY_QUANTITY",
        entity_id: active[0].entity_id,
        quantity,
        provenance,
      });
    }
  }

  if (additive && quantity !== null && mentioned.length === 0) {
    const active = previous.entities.filter(
      (entity) => entity.status !== "cancelled" && entity.status !== "deferred",
    );
    if (active.length === 1) {
      events.push({
        type: "SET_ENTITY_QUANTITY",
        entity_id: active[0].entity_id,
        quantity: active[0].quantity === null ? null : active[0].quantity + quantity,
        provenance,
      });
      events.push({ type: "SET_ENTITY_STATUS", entity_id: active[0].entity_id, status: "tentative", provenance });
    }
  }

  for (const hint of mentioned) {
    const existing = previous.entities.find((entity) =>
      entity.entity_id === hint.entity_id
    );
    if (cancelled || deferred) {
      if (!existing) continue;
      events.push({
        type: "SET_ENTITY_STATUS",
        entity_id: existing.entity_id,
        status: cancelled ? "cancelled" : "deferred",
        provenance,
      });
      continue;
    }
    if (reactivated && existing && ["cancelled", "deferred"].includes(existing.status)) {
      events.push({
        type: "SET_ENTITY_STATUS",
        entity_id: hint.entity_id,
        status: "tentative",
        provenance,
      });
    }
    if (quantity !== null && (additive || mentioned.length === 1)) {
      const existing = previous.entities.find((entity) => entity.entity_id === hint.entity_id);
      if(additive && existing && existing.quantity === null) continue;
      const nextQuantity = additive && existing ? existing.quantity! + quantity : quantity;
      events.push({ type: "SET_ENTITY_QUANTITY", entity_id: hint.entity_id, quantity: nextQuantity, provenance });
    }
    if (quantity !== null || explicitCreation) {
      events.push({ type: "SET_ENTITY_STATUS", entity_id: hint.entity_id, status: "tentative", provenance });
    }
  }

  const checkChanges = sourceBoundSiteCheckChanges(input);
  if (checkChanges.length) {
    const checks = new Set(previous.installation.pending_checks);
    for (const change of checkChanges) {
      if (change.action === "remove") checks.delete(change.check);
      else checks.add(change.check);
    }
    events.push({ type: "SET_PENDING_CHECKS", checks: [...checks] });
  }
  return events;
}

export function customerHistoricalQuoteProof(
  input:CommerceRuntimeInput,
  quote:Extract<CommerceStateEvent,{type:"ADD_QUOTE"}>["quote"],
):boolean {
  const frame=input.semantic_frame;
  if(!frame || frame.confidence<0.72 || frame.ambiguity.is_ambiguous ||
     quote.quote_type!=="customer_reported_historical" ||
     quote.provenance.source_type!=="customer" ||
     quote.provenance.source_message_id!==input.source_message_id)return false;
  const sourceNumbers=[...input.text.matchAll(/(?<![\d.])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?![\d.])/gu)]
    .filter(match=>Number(match[0].replace(/,/g,""))===quote.amount);
  if(sourceNumbers.length!==1)return false;
  const historicalFacts=(frame.customer_facts??[]).filter(fact=>
    /^(?:(?:customer_)?historical|previous|prior|customer_reported)_(?:price|quote|quotation|quoted_price)(?:_amount)?$/i.test(fact.key));
  return historicalFacts.some(fact=>{
    const value=fact.value;
    const amount=typeof value==="number"?value:
      (value && typeof value==="object" && !Array.isArray(value) && "amount" in value &&
       typeof value.amount==="number"?value.amount:null);
    const currency=value && typeof value==="object" && !Array.isArray(value) &&
      "unit" in value && typeof value.unit==="string"?value.unit.toUpperCase():null;
    return amount===quote.amount && (!currency || currency===quote.currency.toUpperCase());
  });
}

// A customer turn is not a merchant transaction readback.  Neither the
// compatibility extractor nor a semantic proposal may authorize a completed
// order, payment, verified quotation, or fulfilment.  Keep the frozen A2
// reducer available for separately authorized events; constrain its callers here.
type CustomerTurnConversion = Partial<ConversationCommerceState["conversion"]>;
function hasProtectedTransactionLifecycle(value: CustomerTurnConversion): boolean {
  return value.funnel_stage === "order_confirmed" || value.funnel_stage === "post_purchase" ||
    (value.order_status !== undefined && ["confirmed", "completed", "cancelled"].includes(value.order_status)) ||
    (value.payment_status !== undefined && ["paid", "failed", "refunded", "partially_refunded"].includes(value.payment_status)) ||
    (value.quotation_status !== undefined && ["verified", "accepted", "expired", "cancelled"].includes(value.quotation_status));
}

function preserveCustomerTurnTransactionAuthority(
  previous: ConversationCommerceState, candidate: ConversationCommerceState,
): ConversationCommerceState {
  // A persisted prior lifecycle is not re-verified by this function. Preserve
  // it verbatim; do not use a customer utterance to promote OR erase it.
  // In particular, a paid word in a historical report or negated list cannot
  // manufacture payment authority. A separately trusted transaction reader
  // must supply any actual business-state change.
  const protectConversion = hasProtectedTransactionLifecycle(previous.conversion) ||
    hasProtectedTransactionLifecycle(candidate.conversion);
  const protectDelivery = previous.delivery.confirmed !== candidate.delivery.confirmed;
  if (!protectConversion && !protectDelivery) return candidate;
  return {
    ...candidate,
    conversion: protectConversion ? {
      ...candidate.conversion,
      funnel_stage: previous.conversion.funnel_stage,
      quotation_status: previous.conversion.quotation_status,
      order_status: previous.conversion.order_status,
      payment_status: previous.conversion.payment_status,
    } : candidate.conversion,
    delivery: protectDelivery ? {...candidate.delivery, confirmed: previous.delivery.confirmed} : candidate.delivery,
  };
}

function enforceQuotationNotOrderEvents(
  text: string,
  state: ConversationCommerceState,
  frame?: CommerceSemanticFrame | null,
): CommerceStateEvent[] {
  // Draft quotation intent remains a supported customer-owned operation. Do
  // not derive a merchant confirmation or downgrade a prior lifecycle from
  // words such as "paid", "booked", or "not paid".
  if (hasProtectedTransactionLifecycle(state.conversion)) return [];
  if (frame && frame.confidence >= 0.72 && !frame.ambiguity.is_ambiguous &&
      frame.operation === "ASK_FACT" &&
      (frame.intent === "customer_guidance" || frame.intent === "ask_for_advice")) return [];
  if (!quotationOnlySignal(text) || state.conversion.quotation_status !== "none") return [];
  const negation = scanNegatedTransaction(text);
  const quoteOnly = explicitQuotationOnlySignal(text) || negation.negated_order || negation.negated_payment;
  const patch: CustomerTurnConversion = {funnel_stage: "quotation", quotation_status: "draft"};
  if (quoteOnly && state.conversion.order_status === "none") patch.order_status = "draft";
  if (quoteOnly && state.conversion.payment_status === "none") patch.payment_status = "pending_quote";
  return [{type: "SET_CONVERSION", patch}];
}

export function detectExplicitEntityCreationSignal(text: string): boolean {
  const t = clean(text);
  if (!t) return false;
  if (parseCount(t) !== null) return true;
  return /(?:另外|再加|再要|加多|加一|加個|加个|多要|多買|多买|新增|想買|想买|要買|要买|購買|购买|訂購|订购|落單|下單|下单|需要|我要|加裝|加装|安裝多|添置|add\s|buy\s|purchase|order\s|need\s|want\s|another|extra|additional)/i.test(t);
}

export function detectAdditiveEntityCreationSignal(text: string): boolean {
  const t = clean(text);
  if (!t) return false;
  return /(?:另外\s*(?:加|要|買|买|訂|订|新增|加裝|加装)|再加|再要|加多|多要|多買|多买|新增多|加裝多|加装多|another|extra|additional|add\s+(?:another|one|two|three|\d))/i.test(t);
}

export function filterGhostUnscopedHints(
  text: string,
  state: ConversationCommerceState,
  hints: CommerceTurnEntityHint[],
): CommerceTurnEntityHint[] {
  const explicitCreation = detectExplicitEntityCreationSignal(text) || establishesDurableProductResearch(text);
  const additive = detectAdditiveEntityCreationSignal(text);
  const categories = new Set(detectCategories(text).map((category) => category.key));
  const rooms = detectRooms(text);

  return hints.filter((hint) => {
    if (!categories.has(hint.category)) return true;
    const roomKey = hint.entity_id.split(":")[1];
    if (rooms.length > 0 && roomKey === "unscoped" &&
      !(establishesDurableProductResearch(text) &&
        !state.entities.some((entity) => entity.category === hint.category))) return false;
    if (additive && rooms.length === 0) return roomKey === "unscoped";
    if (roomKey !== "unscoped") return true;
    if (state.entities.some((e) => e.entity_id === hint.entity_id)) return true;
    if (!explicitCreation) return false;
    const hasConcreteSameCategory = state.entities.some(
      (entity) => entity.category === hint.category && !entity.entity_id.endsWith(":unscoped") && entity.status !== "cancelled" && entity.status !== "deferred",
    );
    if (rooms.length === 0 && hasConcreteSameCategory) return false;
    return true;
  });
}

function enrichExplicitCustomerFacts(input: CommerceRuntimeInput, state: ConversationCommerceState, hints: CommerceTurnEntityHint[]): ConversationCommerceState {
  let reduced = state;
  // Customer-owned, explicitly stated facts bind only to one active product.
  const active = reduced.entities.filter((entity) => !["cancelled", "deferred"].includes(entity.status));
  const categories = detectCategories(input.text);
  const modelHints = hints.filter((hint) => hint.model && clean(input.text).toUpperCase().includes(hint.model.toUpperCase()));
  const named = active.filter((entity) => categories.some((category) => category.key === entity.category));
  const provenance = { source_type: "customer" as const, source_message_id: input.source_message_id, recorded_at: input.occurred_at ?? null };
  const generic = active.filter(entity=>entity.entity_id.startsWith("generic:") &&
    [entity.attributes.product_name,entity.category].some(name=>typeof name === "string" && matchesReferenceLabel(input.text,name)));
  const date = input.text.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0];
  const explicitQuantity=parseCount(input.text);
  if (generic.length===1 && explicitQuantity!==null && generic[0].quantity===explicitQuantity &&
    generic[0].provenance.source_message_id===input.source_message_id && !looksInterrogative(input.text) &&
    !isHistoricalOrConditionalCustomerCalculationRequest(input.text)) {
    reduced=reduceCommerceState(reduced,[{type:"SET_ENTITY_ATTRIBUTE",entity_id:generic[0].entity_id,
      key:"quantity_basis",value:"customer_explicit",provenance}]);
  }
  if(generic.length===1 && date && !/[?？]|should|could|can|what|幾時|係咪/i.test(input.text)) {
    const previousDate = generic[0].attributes.requested_date;
    reduced=reduceCommerceState(reduced,[{type:"SET_ENTITY_ATTRIBUTE",entity_id:generic[0].entity_id,key:"requested_date",value:date,provenance},
      ...(typeof previousDate === "string" && previousDate !== date ? [{type:"ADD_CORRECTION" as const,
        correction:`${generic[0].attributes.product_name ?? generic[0].category} requested date: change from ${previousDate} to ${date}`}] : [])]);
  }
  if (categories.length === 1 && named.length === 1 && new Set(modelHints.map((hint) => hint.model)).size === 1 && !named[0].model) {
    reduced = reduceCommerceState(reduced, [{ type: "UPDATE_ENTITY", entity_id: named[0].entity_id, patch: { model: modelHints[0].model }, provenance }]);
  }
  // No category-specific installation, room, horsepower, sunlight or
  // quantity guesses. Use only source-bound semantic/canonical customer facts.
  return reduced;
}


/** A numeric customer fact is not quantity authority for another entity.
 * Bind the count to one customer-authored clause and the actual target. The
 * anonymous form is limited to a pure, unambiguous contextual count update;
 * a provider's repeated old entity is never sufficient by itself. */
/** A customer-authored purchase goal with a literal aggregate quantity is
 * state, not a request to calculate a total. Both the Visitor text and one
 * unambiguous semantic proposal must agree; industry/profile defaults never
 * supply the subject, count, unit or authority. */
function sourceBoundAffirmativeAggregateGoal(
  input: CommerceRuntimeInput,
  previous: ConversationCommerceState,
): number | null {
  const frame = input.semantic_frame;
  if (!frame || frame.confidence < 0.72 || frame.ambiguity.is_ambiguous ||
      frame.operation !== "ADD_ITEM" || frame.additive || frame.customer_correction ||
      frame.entities.length !== 1) return null;
  const text = clean(input.text);
  if (looksInterrogative(text) || isHistoricalOrConditionalCustomerCalculationRequest(text) ||
      /(?:唔|不|無需|无需|不要|唔好|別|别).{0,12}(?:選購|选购|購買|购买|買|买|訂購|订购)|\b(?:do not|don't|never|not)\s+(?:want|need|buy|purchase)\b/iu.test(text)) return null;
  const proposal = frame.entities[0];
  const quantity = proposal.quantity;
  const unit = proposal.unit;
  if (!input.company_id || !input.conversation_id || !input.source_message_id ||
      frame.explicit_negations.length || frame.requested_facts.length ||
      frame.customer_facts?.length || proposal.confidence < 0.72 ||
      quantity === null || !Number.isSafeInteger(quantity) || quantity <= 0 ||
      quantity > 100000 || !unit || unit.trim() !== unit ||
      !/^[\p{L}\p{M}][\p{L}\p{M}\p{N} '/-]{0,63}$/u.test(unit)) return null;
  const active = previous.entities.filter(entity =>
    !["cancelled", "deferred", "superseded"].includes(entity.status));
  const target = active.find(entity => entity.entity_id === proposal.entity_ref);
  if (!proposal.entity_ref || (target ? !target.provenance.source_message_id :
      previous.entities.some(entity => entity.entity_id === proposal.entity_ref)) ||
      frame.referents.some(ref => ref.source === "persistent_state" &&
        (ref.ref !== proposal.entity_ref || ref.confidence < 0.72))) return null;
  const labels = target ? sourceOwnedSubjectLabels(target) : [proposal.name.normalize("NFKC").trim().toLowerCase()].filter(Boolean);
  const demands = frame.demands ?? [];
  if (demands.some(demand => demand.ambiguity.is_ambiguous || demand.explicit_negations.length ||
      demand.requested_facts.length || !demand.source_quote || !input.text.includes(demand.source_quote) ||
      demand.subject_refs.some(ref => ref !== proposal.entity_ref &&
        !labels.includes(ref.normalize("NFKC").trim().toLowerCase())))) return null;
  const escapedUnit = unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const counts = new RegExp("(?<![0-9.+-])([0-9]+(?:\\.[0-9]+)?|[零〇一二兩两三四五六七八九十百千萬万億亿兆]+)\\s*" +
    escapedUnit + "(?![a-zA-Z0-9])", "gu");
  const parts = input.text.split(/[。；;!?！？\n]+|(?<!\d)\.(?=\s|$)|(?<=\d)\.(?!\d)(?=\s|$)/u);
  const claims = parts.filter(part => {
    if (!labels.some(label => matchesReferenceLabel(part, label))) return false;
    const numbers = [...part.matchAll(counts)];
    if (numbers.length !== 1 || countTokenValue(numbers[0][1]) !== quantity) return false;
    const literal = numbers[0];
    const after = part.slice((literal.index ?? 0) + literal[0].length);
    if (after && !/^[\s,，、:：()（）]/u.test(after) &&
        !labels.some(label => after.normalize("NFKC").toLowerCase().startsWith(label))) return false;
    return active.every(other => other.entity_id === proposal.entity_ref ||
        !sourceOwnedSubjectLabels(other).some(label => (target || !labels.includes(label)) && matchesReferenceLabel(part, label)));
  });
  return claims.length === 1 && !sourceQuantityValueVeto(input.text,quantity) ? quantity : null;
}

function quantityMutationUnitKind(value:string):string {
    const normalized = clean(value).toLowerCase();
    for (const [kind, pattern] of [
      ["generic", /^(?:部|台|件|個|个|units?|items?|pieces?|pcs?)$/iu],
      ["seat", /^(?:位|席|seats?|people|persons?)$/iu],
      ["session", /^(?:堂|課|课|次|sessions?|lessons?)$/iu],
      ["night", /^(?:晚|nights?)$/iu],
      ["box", /^(?:盒|箱|box(?:es)?)$/iu],
      ["pack", /^(?:包|packs?)$/iu],
      ["set", /^(?:套|sets?)$/iu],
      ["bottle", /^(?:樽|瓶|bottles?)$/iu],
      ["pair", /^(?:對|对|雙|双|pairs?)$/iu],
    ] as const) if (pattern.test(normalized)) return kind;
    return normalized;
}

function quantityMutationResidue(residue:string):string {
  return residue
      .replace(/^(?:(?:可唔可以|可不可以|可以|能不能|能否|可否|麻煩|麻烦|請|请|幫我|帮我|替我|協助我|协助我)\s*)+/u, "")
      .replace(/^(?:can|could|would|will)\s+you(?:\s+please)?\s+/iu, "")
      .replace(/(?:好嗎|好吗|得唔得|嗎|吗|呢)[?？.!！。]*$/u, "")
      .replace(/(?:請|请|麻煩|麻烦|再加|加多|另外加|增加|加|再|更正|數量|数量|改(?:做|成|為|为|返)?|變成|变成|要|只(?:要|係|是)?|合共|總共|总共|一共|先|就好|便可|即可)/gu, "")
      .replace(/\b(?:please|actually|correction|change|set|make|it|that|the|quantity|count|to|now|only|need|want|add|another|more|in|total|of)\b/giu, "")
      .replace(/[\s:：,，.。;；!！?？]+/gu, "");
}

/** A reading may propose a replacement count/unit; only the current Visitor
 * literal bound to one existing customer subject supplies the value. No unit
 * equivalence, translation, industry vocabulary or historical text is used. */
/** Initial-null completion owns one literal quantity, not every numeral.
 * An existing literal reference may account for the extra numeral.
 * All enclosing persistent-reference, tenant, operation, unit, lifecycle
 * and competing-subject proofs remain mandatory. */
function hasSingleInitialQuantityOccurrence(source:string,token:{text:string;start:number;end:number;value:number;unit:string}):boolean {
  const numbers=literalCommerceNumberTokens(source);
  if(numbers.length===1)return true;
  if(numbers.length!==2||source.length>1600||!token.unit||
      !Number.isSafeInteger(token.start)||!Number.isSafeInteger(token.end)||
      token.start<0||token.end<=token.start||token.end>source.length||
      source.slice(token.start,token.end)!==token.text||
      splitCustomerOperationClauses(source).length!==1)return false;
  const quantities=literalCommerceQuantityTokens(source,token.unit);
  if(quantities.length!==1||quantities[0].start!==token.start||
      quantities[0].end!==token.end||quantities[0].value!==token.value||
      quantities[0].text!==token.text)return false;
  const owned=numbers.filter(n=>n.start===token.start&&n.end<token.end&&n.value===token.value);
  if(owned.length!==1)return false;
  const remaining=numbers.filter(n=>n!==owned[0]);
  const pointers=literalSourcePointerSpans(source);
  if(remaining.length!==1||pointers.length!==1)return false;
  const reference=pointers[0],other=remaining[0];
  return reference.start<other.start&&other.end<reference.end&&reference.end<=token.start;
}

export function sourceBoundQuantityUnit(
  input: CommerceRuntimeInput,
  previous: ConversationCommerceState,
): { entity_id: string; name: string; quantity: number; unit: string; source_text: string; source_binding?: "reading_quantity"; initial_completion?: true } | null {
  const frame = input.semantic_frame;
  if (!frame || frame.confidence < 0.72 || frame.ambiguity.is_ambiguous ||
      frame.explicit_negations.length ||
      (frame.demands ?? []).some(demand => demand.explicit_negations.length) ||
      frame.additive || frame.entities.length !== 1 ||
      !(frame.operation === "SET_QUANTITY" ||
        frame.operation === "UPDATE_ITEM" && frame.customer_correction) ||
      !input.company_id || !input.conversation_id || !input.source_message_id) return null;
  const proposed = frame.entities[0];
  if (proposed.confidence < 0.72 || proposed.quantity === null ||
      !Number.isFinite(proposed.quantity) || proposed.quantity < 0 || proposed.quantity > 100000) return null;
  const target = previous.entities.find(entity => entity.entity_id === proposed.entity_ref);
  if (!target || target.provenance.source_type !== "customer" ||
      !target.provenance.source_message_id ||
      ["cancelled", "deferred", "superseded"].includes(target.status)) return null;
  const name = proposed.name.normalize("NFKC").trim().toLowerCase();
  if (!name || !sourceOwnedSubjectLabels(target).includes(name)) return null;
  // For an exact structured absolute correction, use the same subject/token
  // proof as the writer. An unambiguous persisted reference can supply the
  // subject, but never a missing or guessed numeric value or unit. Retain the
  // whole-source speech/control boundary and the actual writer's CAS checks.
  const demand=frame.demands?.[0];
  // Initial completion is not replacement. The already accepted Reading selects
  // the target; the persisted single active customer row and exact token/unit
  // prove the operation. Admit only the shared structural source/binding proof,
  // not a sentence list or a guess from the number of unknown fields.
  if (target.quantity===null && !target.quantity_evidence &&
      ["tentative","researching"].includes(target.status) &&
      frame.operation==="SET_QUANTITY" && frame.intent==="customer_requirement" &&
      proposed.entity_ref===target.entity_id && !frame.requested_facts.length &&
      !frame.customer_facts?.length && frame.demands?.length===1 && demand?.source_type==="general" &&
      !demand.ambiguity.is_ambiguous && !demand.requested_facts.length &&
      !Object.keys(demand.constraints).length && demand.subject_refs.length===1 &&
      demand.subject_refs[0]===target.entity_id && frame.referents.length===1 &&
      frame.referents[0].source==="persistent_state" && frame.referents[0].ref===target.entity_id &&
      frame.referents[0].confidence>=.72 &&
      typeof demand.source_quote==="string" &&
      demand.source_quote.normalize("NFKC").trim()===input.text.normalize("NFKC").trim() &&
      !detectAdditiveEntityCreationSignal(input.text) &&
      !hasProtectedTransactionLifecycle(previous.conversion) &&
      [frame.transaction_state,frame.payment_state,frame.booking_state,frame.fulfillment_state].every(v=>v==="none"||v==="unknown") &&
      !Object.keys(proposed.attributes).length && !Object.keys(proposed.constraints).length &&
      !isReadOnlyCommerceQuestion(input.text,frame) &&
      previous.entities.filter(e=>!["cancelled","deferred","superseded"].includes(e.status)).length===1) {
    const proof=bindReadingQuantities(input,previous,0);
    const bound=proof.valid&&proof.bindings.length===1?proof.bindings[0]:null;
    if (bound?.previous?.entity_id===target.entity_id && bound.token && bound.unit &&
        bound.quantity===proposed.quantity &&
        (target.attributes.unit==null||target.attributes.unit===bound.unit) &&
        hasSingleInitialQuantityOccurrence(input.text,bound.token) &&
        sourceBoundInitialQuantityCompletionScope(input.text,frame,bound.token.text,target.entity_id,proposed.name)) {
      const named=matchesReferenceLabel(input.text,name);
      const residue=input.text.slice(0,bound.token.start)+input.text.slice(bound.token.end);
      // Use the existing structural source/binding proof, not a second
      // interpretation of the operation wording. Reject competing subjects.
      const competing=previous.entities.some(entity=>
        entity.entity_id!==target.entity_id &&
        sourceOwnedSubjectLabels(entity).some(label=>matchesReferenceLabel(residue,label)));
      // Initial completion already has a unique active customer subject and a
      // source-bound literal. A non-generic count unit need not repeat the subject
      // label when the proposal and the actual raw token attest the same unit.
      const exactSourceUnit=typeof proposed.unit==="string" &&
        !frame.additive && bound.evidence?.kind==="literal" &&
        Number.isSafeInteger(bound.token.value) &&
        proposed.unit.normalize("NFKC").toLowerCase()===bound.unit.normalize("NFKC").toLowerCase() &&
        bound.token.unit.normalize("NFKC").toLowerCase()===bound.unit.normalize("NFKC").toLowerCase() &&
        bound.token.value===bound.quantity &&
        input.text.slice(bound.token.start,bound.token.end)===bound.token.text;
      if (!competing && (named || quantityMutationUnitKind(bound.unit)==="generic" || exactSourceUnit))
        return {entity_id:target.entity_id,name:proposed.name,quantity:bound.quantity,unit:bound.unit,
          source_text:bound.token.text,source_binding:"reading_quantity",initial_completion:true};
    }
  }
  if(frame.customer_correction && !frame.requested_facts.length && !frame.customer_facts?.length &&
    frame.demands?.length===1 && demand?.source_type==="general" && demand.customer_correction &&
    !demand.requested_facts.length && !Object.keys(demand.constraints).length &&
    demand.subject_refs.length===1 && demand.subject_refs[0]===target.entity_id &&
    frame.referents.length===1 && frame.referents[0].source==="persistent_state" &&
    frame.referents[0].ref===target.entity_id && frame.referents[0].confidence>=.72 &&
    !isReadOnlyCommerceQuestion(input.text,frame) && sourceBoundPureContextDeclaration(input.text) &&
    sourceBoundPoliteQuote(input.text,demand.source_quote) &&
    [frame.transaction_state,frame.payment_state,frame.booking_state,frame.fulfillment_state].every(v=>v==="none"||v==="unknown") &&
    !Object.keys(proposed.attributes).length && !Object.keys(proposed.constraints).length &&
    matchesReferenceLabel(input.text,name) &&
    literalCommerceNumberTokens(input.text).length===1){
    const proof=bindReadingQuantities(input,previous,0);
    const bound=proof.valid&&proof.bindings.length===1?proof.bindings[0]:null;
    if(bound?.previous?.entity_id===target.entity_id&&bound.token&&bound.quantity===proposed.quantity&&bound.unit)
      return {entity_id:target.entity_id,name:proposed.name,quantity:bound.quantity,unit:bound.unit,source_text:bound.token.text,source_binding:"reading_quantity"};
  }
  // Legacy explicit named replacement proof remains intact. It never gets
  // authority from a missing reference or an unproved fractional count.
  if (typeof proposed.unit!=="string" || proposed.unit!==proposed.unit.trim() ||
      !/^[\p{L}\p{M}][\p{L}\p{M}\p{N} '\/-]{0,63}$/u.test(proposed.unit) ||
      !Number.isSafeInteger(proposed.quantity) || !matchesReferenceLabel(input.text,name)) return null;
  const owners = previous.entities.filter(entity =>
    !["cancelled", "deferred", "superseded"].includes(entity.status) &&
    sourceOwnedSubjectLabels(entity).includes(name));
  if (owners.length !== 1 || owners[0].entity_id !== target.entity_id ||
      frame.referents.some(ref => ref.source === "persistent_state" &&
        (ref.confidence < 0.72 || ref.ref !== target.entity_id))) return null;
  // An optional quote is corroboration, not a substitute for the server-owned
  // current source. A supplied empty, foreign or repeated quote is invalid.
  for (const demand of frame.demands ?? []) {
    if (Object.prototype.hasOwnProperty.call(demand, "source_quote")) {
      const quote = demand.source_quote;
      const source = input.text.normalize("NFKC");
      const quoted = typeof quote === "string" ? quote.normalize("NFKC") : "";
      if (!quoted.trim() || source.indexOf(quoted) < 0 ||
          source.indexOf(quoted) !== source.lastIndexOf(quoted)) return null;
    }
    if (demand.ambiguity.is_ambiguous || demand.subject_refs.some(ref =>
        ref !== target.entity_id && ref.normalize("NFKC").trim().toLowerCase() !== name)) return null;
  }
  const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Consume the entire numeral so 30, 3.5 or 三十 cannot attest quantity 3.
  const count = "([0-9]+(?:\\.[0-9]+)?|[零〇一二兩两三四五六七八九十百千萬万億亿兆]+)";
  const pattern = new RegExp(count + "\\s*" + escape(proposed.unit), "gu");
  const literals = [...input.text.matchAll(pattern)].filter(match => {
    const start = match.index ?? 0, end = start + match[0].length;
    const before = input.text.slice(0, start).at(-1) ?? "";
    const after = input.text.slice(end);
    if (/[0-9.]/u.test(before) ||
        after && !/^[\s,，。;；.!?！？:：]/u.test(after) &&
        !after.normalize("NFKC").toLowerCase().startsWith(name)) return false;
    return true;
  });
  if (literals.length !== 1 || countTokenValue(literals[0][1]) !== proposed.quantity) return null;
  const literal = literals[0], at = literal.index ?? 0;
  if(sourceQuantityWriteVeto(input.text,{start:at,end:at+literal[0].length,text:literal[0]})!==null)return null;
  // The legacy explicit-unit verifier must share the same source boundary.
  // Otherwise it can re-admit a rejected initial completion via the old path.
  if(target.quantity===null&&!sourceBoundInitialQuantityCompletionScope(input.text,frame,literal[0],target.entity_id,proposed.name))return null;
  const clauses = input.text.split(/[，,。；;!?！？\n]+/u);
  let offset = 0;
  for (const clause of clauses) {
    const start = input.text.indexOf(clause, offset), end = start + clause.length;
    offset = end + 1;
    if (at < start || at >= end) continue;
    if (!matchesReferenceLabel(clause, name)) return null;
    const competing = previous.entities.filter(entity => entity.entity_id !== target.entity_id &&
      !["cancelled", "deferred", "superseded"].includes(entity.status) &&
      sourceOwnedSubjectLabels(entity).some(label => matchesReferenceLabel(clause, label)));
    if (competing.length) return null;
    return { entity_id: target.entity_id, name: proposed.name, quantity: proposed.quantity,
      unit: proposed.unit, source_text: literal[0] };
  }
  return null;
}

/** An identity-only correction can omit its count while the current source
 * states one exact count in the existing customer's unit. It cannot create a
 * subject, infer/change a unit, borrow a sibling, or override a read-only frame.
 * This admits only an existing event to the original source-quantity verifier. */
function isSourceBoundIdentityQuantityCorrection(
  event: Extract<CommerceStateEvent, { type: "SET_ENTITY_QUANTITY" }>,
  input: CommerceRuntimeInput,
  previous: ConversationCommerceState,
): boolean {
  const frame = input.semantic_frame;
  if (!frame || frame.confidence < 0.72 || frame.ambiguity.is_ambiguous ||
      frame.operation !== "UPDATE_ITEM" || !frame.customer_correction || frame.additive ||
      frame.explicit_negations.length || frame.customer_facts?.length ||
      (frame.demands ?? []).length || frame.entities.length !== 1 ||
      ![input.company_id,input.conversation_id,input.source_message_id]
        .every(value => typeof value === "string" && !!value.trim()) ||
      [frame.transaction_state,frame.payment_state,frame.booking_state,frame.fulfillment_state]
        .some(value => !["none","unknown"].includes(value)) ||
      looksInterrogative(input.text) || isHistoricalOrConditionalCustomerCalculationRequest(input.text)) return false;
  const proposed = frame.entities[0];
  if (proposed.confidence < 0.72 || proposed.quantity !== null || proposed.unit !== null ||
      Object.keys(proposed.attributes).length || Object.keys(proposed.constraints).length) return false;
  const target = previous.entities.find(entity => entity.entity_id === event.entity_id);
  if (!target || target.provenance.source_type !== "customer" || !target.provenance.source_message_id ||
      ["cancelled","deferred","superseded"].includes(target.status)) return false;
  const unit = target.attributes.unit;
  if (typeof unit !== "string" || !unit.trim() || unit !== unit.trim() || unit.length > 64) return false;
  // A compatibility-local ref may be opaque, but a ref that resolves to a
  // saved ID or customer alias may not contradict the independently named owner.
  const ref = proposed.entity_ref.normalize("NFKC").trim().toLowerCase();
  const refOwners = previous.entities.filter(entity =>
    entity.entity_id.normalize("NFKC").trim().toLowerCase() === ref ||
    sourceOwnedSubjectLabels(entity).includes(ref));
  if (refOwners.length > 1 || refOwners.some(entity => entity.entity_id !== target.entity_id)) return false;
  const labels = sourceOwnedSubjectLabels(target);
  const proposedLabels = [proposed.name,proposed.model,proposed.sku]
    .filter((value): value is string => typeof value === "string" && !!value.trim())
    .map(value => value.normalize("NFKC").trim().toLowerCase());
  if (!proposedLabels.length || proposedLabels.some(label => !labels.includes(label)) ||
      !proposedLabels.some(label => matchesReferenceLabel(input.text,label)) ||
      frame.referents.some(ref => ref.confidence < 0.72 || ref.ref !== target.entity_id)) return false;
  // Every current literal subject must identify this same canonical owner.
  // Include inactive siblings so a cancelled named subject cannot borrow it.
  const named = previous.entities.filter(entity => sourceOwnedSubjectLabels(entity)
    .some(label => matchesReferenceLabel(input.text,label)));
  if (named.length !== 1 || named[0].entity_id !== target.entity_id) return false;
  const escapedUnit = unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const count = "([0-9]+(?:\\.[0-9]+)?|[零〇一二兩两三四五六七八九十百千萬万億亿兆]+)";
  const literals = [...input.text.matchAll(new RegExp(count + "\\s*" + escapedUnit, "gu"))]
    .filter(match => !/[0-9.]/u.test(input.text.slice(0,match.index).at(-1) ?? "") &&
      /^(?:$|[\s,，。;；.!?！？:：])/u.test(input.text.slice((match.index ?? 0)+match[0].length)));
  return literals.length === 1 && countTokenValue(literals[0][1]) === event.quantity &&
    sourceQuantityWriteVeto(input.text,{start:literals[0].index??0,end:(literals[0].index??0)+literals[0][0].length,text:literals[0][0]})===null;
}

function hasSourceBoundQuantityMutation(
  event: Extract<CommerceStateEvent, { type: "SET_ENTITY_QUANTITY" }>,
  input: CommerceRuntimeInput,
  previous: ConversationCommerceState,
  hints: CommerceTurnEntityHint[],
): boolean {
  const active = previous.entities.filter(entity =>
    !["cancelled", "deferred", "superseded"].includes(entity.status));
  const target = active.find(entity => entity.entity_id === event.entity_id);
  const quantityReading = input.semantic_frame;
  if (quantityReading && quantityReading.confidence >= 0.72 &&
      ["SET_QUANTITY", "UPDATE_ITEM"].includes(quantityReading.operation) &&
      (quantityReading.explicit_negations.length ||
        (quantityReading.demands ?? []).some(demand => demand.explicit_negations.length))) return false;
  const allocationPattern=specificationAllocationPattern(target?.attributes.unit);
  if(allocationPattern && [...clean(input.text).matchAll(allocationPattern)].length>=2){
    const allocation=sourceBoundSpecificationAllocation(input,previous);
    return allocation?.entity_id===event.entity_id && allocation.quantity===event.quantity;
  }
  const sourceUnit = sourceBoundQuantityUnit(input, previous);
  if (sourceUnit?.entity_id === event.entity_id && sourceUnit.quantity === event.quantity) return true;
  if(event.quantity!==null&&sourceQuantityValueVeto(input.text,event.quantity))return false;
  const proposedUnit = input.semantic_frame?.entities.find(entity => entity.entity_ref === event.entity_id ||
    target && sourceOwnedSubjectLabels(target).includes(entity.name.normalize("NFKC").trim().toLowerCase()));
  // A changed unit is part of the quantity value. Refuse the whole proposed
  // named change when the current source does not attest that new dimension.
  // An unnamed counter remains subject to the existing unique-target/topic
  // and unit compatibility guards below; it gains no unit-write authority.
  if (target && proposedUnit && typeof proposedUnit.unit === "string" &&
      typeof target.attributes.unit === "string" && target.attributes.unit.trim().length > 0 &&
      sourceOwnedSubjectLabels(target).some(label => matchesReferenceLabel(input.text, label)) &&
      proposedUnit.unit !== target.attributes.unit &&
      proposedUnit.quantity === event.quantity &&
      input.semantic_frame && ["SET_QUANTITY", "UPDATE_ITEM"].includes(input.semantic_frame.operation)) return false;
  // A shared category word is not a unique referent when several current
  // items of that category exist. Require one source-named distinct identity.
  const sameCategory=target ? active.filter(entity=>entity.category===target.category) : [];
  // An explicit fresh aggregate selection can update only the one active,
  // customer-owned referent selected by a semantic entity ID and the Visitor's
  // own subject label. A cancelled room or another active item cannot inherit
  // the quantity, and a question or background numeric fact never qualifies.
  const aggregateGoal = sourceBoundAffirmativeAggregateGoal(input, previous);
  if (target && aggregateGoal !== null && event.quantity === aggregateGoal &&
      input.semantic_frame?.entities[0]?.entity_ref === target.entity_id &&
      target.provenance.source_type === "customer") return true;
  if(target && sameCategory.length>1) {
    const unique=[target.model,target.attributes.sku,target.attributes.product_name]
      .filter((v):v is string=>typeof v==="string"&&v.trim().length>=2)
      .filter(label=>matchesReferenceLabel(input.text,label) &&
        sameCategory.every(other=>other.entity_id===target.entity_id ||
          ![other.model,other.attributes.sku,other.attributes.product_name]
            .some(v=>typeof v==="string" && v.toLowerCase()===label.toLowerCase())));
    if(unique.length===0)return false;
  }
  const identities = new Map<string, string[]>();
  for (const hint of hints) identities.set(hint.entity_id,
    [hint.model, hint.category, hint.attributes?.sku, hint.attributes?.product_name,
      ...(hint.aliases ?? [])].filter((value): value is string =>
        typeof value === "string" && value.length >= 2));
  for (const entity of active) identities.set(entity.entity_id,
    [...(identities.get(entity.entity_id) ?? []), entity.model, entity.category,
      entity.attributes.sku, entity.attributes.product_name,entity.attributes.name,
      ...(Array.isArray(entity.attributes.customer_subject_aliases)
        ? entity.attributes.customer_subject_aliases : [])].filter((value): value is string =>
        typeof value === "string" && value.length >= 2));
  const namedTargets = (clause: string): string[] => {
    const categories = new Set(detectCategories(clause).map(category => category.key));
    // A place mentioned in a purchase goal is contextual information, not
    // authority to redirect its item quantity to a separate room entity.
    const specific = [...identities.keys()].filter(id => {
      const stored = previous.entities.find(entity => entity.entity_id === id);
      const hint = hints.find(candidate => candidate.entity_id === id);
      return [stored?.model, stored?.attributes.sku, stored?.attributes.product_name,
        hint?.model, hint?.attributes?.sku, hint?.attributes?.product_name]
        .some(value => typeof value === "string" && value.length >= 2 && matchesReferenceLabel(clause, value));
    });
    return [...identities].filter(([id, labels]) => {
      if (specific.length && !specific.includes(id)) return false;
      // Scoped identities are selected only through source-backed names,
      // never from an industry room taxonomy.
      const stored = previous.entities.find(entity => entity.entity_id === id);
      // Historical inactive hints cannot make a generic category correction
      // ambiguous, or act as authority to revive the cancelled item.
      if (stored && ["cancelled", "deferred", "superseded"].includes(stored.status) &&
        !detectEntityReactivation(clause)) return false;
      return labels.some(label => matchesReferenceLabel(clause, label)) ||
        active.some(entity => entity.entity_id === id && categories.has(entity.category)) ||
        hints.some(hint => hint.entity_id === id && categories.has(hint.category));
    }).map(([id]) => id);
  };
  const normalizeWords = (text: string): string => text.replace(
    /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/giu,
    word => String(["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"].indexOf(word.toLowerCase())),
  );
  // Explicit correction of a named cancelled subject cannot silently edit
  // another active subject. A fresh unqualified goal is not a correction.
  if(detectQuantityCorrectionSignal(input.text) && !detectEntityReactivation(input.text) &&
      previous.entities.some(entity=>
        ["cancelled","deferred","superseded"].includes(entity.status) &&
        entity.provenance.source_type==="customer" &&
        [entity.attributes.name,
         ...(Array.isArray(entity.attributes.customer_subject_aliases)
          ? entity.attributes.customer_subject_aliases : [])]
          .some(label=>typeof label==="string"&&matchesReferenceLabel(input.text,label)))) return false;
  const frame = input.semantic_frame;
  const acceptedFrame = Boolean(frame && frame.confidence >= 0.72 && !frame.ambiguity.is_ambiguous);
  const semanticTargets = acceptedFrame ? (frame?.entities ?? []).filter(entity =>
    entity.confidence >= 0.72 && [entity.entity_ref, entity.name, entity.model, entity.sku]
      .some(value => typeof value === "string" &&
        (value === event.entity_id || (identities.get(event.entity_id) ?? []).some(label =>
          clean(label).toLowerCase() === clean(value).toLowerCase())))) : [];
  const frameTopic = clean(frame?.topic).toLowerCase().replace(/[_\s-]+/g, "_");
  const currentTopic = clean(previous.current_topic).toLowerCase().replace(/[_\s-]+/g, "_");
  const topicalContinuation = !acceptedFrame || !frameTopic || !currentTopic || frameTopic === currentTopic;
  // An echoed model unit is a proposal, not the target's declared dimension.
  // A known entity unit or an actually selected industry supplies that basis.
  const unit = target?.attributes.unit ?? (target
    ? target.quantity === null ? null : industryEntityQuantityUnit(target.entity_id, input.language, target.quantity) : null);
  const extraUnits = [unit]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map(value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const units = [...extraUnits, COUNT_UNIT].join("|");
  const countPattern = new RegExp(`(${COUNT_TOKEN})\\s*(${units})`, "giu");
  const clauses = splitCustomerOperationClauses(input.text);
  const fullTargets = namedTargets(input.text);

  for (const clause of clauses) {
    if (isReadOnlyCommerceQuestion(clause) ||
      /(?:數量|数量|quantity|count).{0,12}(?:不變|不变|唔變|unchanged|same)|(?:keep|leave).{0,50}(?:unchanged|the same)/iu.test(clause)) continue;
    const normalized = normalizeWords(clause);
    const matches = [...normalized.matchAll(countPattern)];
    const localQuantity = parseCount(normalized) ??
      (matches.length === 1 ? countTokenValue(matches[0][1]) : null);
    if (localQuantity === null) continue;
    const additive = detectAdditiveEntityCreationSignal(clause);
    if(additive && target && target.quantity === null)continue;
    const expected = additive && target ? target.quantity! + localQuantity : localQuantity;
    if (event.quantity !== expected) continue;
    if(typeof localQuantity==='number'&&sourceQuantityValueVeto(input.text,localQuantity))continue;
    const literal = matches.filter(match => countTokenValue(match[1]) === localQuantity).at(-1);
    if (!literal) continue;
    const ids = namedTargets(clause);
    // A bare 個/个 followed by a different noun is a background count, even
    // if the product happens to be mentioned elsewhere in the same clause.
    const tail = normalized.slice((literal.index ?? 0) + literal[0].length).trim();
    if (/^(?:個|个)$/u.test(literal[2]) && tail &&
      !/^(?:就好|便可|即可|先|please\b|only\b)/iu.test(tail) &&
      !(identities.get(event.entity_id) ?? []).some(label => matchesReferenceLabel(tail, label))) continue;
    if (ids.length === 1 && ids[0] === event.entity_id) return true;
    // A total clause directly accompanying one named subject shares that
    // subject, but a separately named background noun never does.
    if (ids.length === 0 && fullTargets.length === 1 && fullTargets[0] === event.entity_id &&
      /^(?:即|所以|that is\b|in total\b|total(?:\s+of)?\b|合共|總共|总共|一共|總數|总数|共計|共计)/iu.test(normalized) &&
      !tail) return true;
    if (ids.length > 0 || !target || active.length !== 1 || !topicalContinuation) continue;
    const observedUnit = quantityMutationUnitKind(literal[2]);
    if (observedUnit !== "generic" &&
      (typeof unit !== "string" || observedUnit !== quantityMutationUnitKind(unit))) continue;
    if (frame && (!acceptedFrame || semanticTargets.length !== 1 ||
      !(frame.customer_correction || frame.additive || ["SET_QUANTITY", "UPDATE_ITEM"].includes(frame.operation)))) continue;
    // Removing the one count may leave only operation grammar and pronouns.
    // "now only 6 tabs" and "change browser tabs to 6" cannot satisfy this.
    const residue = quantityMutationResidue(normalized.slice(0, literal.index) + tail);
    if (!residue) return true;
  }
  // A per-scope allocation is admitted by the typed contextual reducer.
  // The scalar fallback has no independent source for a derived sum.
  return false;
}

/** A model-suggested action/subject becomes a candidate only after source-owned
 * unique identity and original company/ticket snapshot verification. It grants
 * no mutation permission: the existing B2 plan still verifies its action. */
function verifiedLifecycleProposal(input:CommerceRuntimeInput,state:ConversationCommerceState):
  {entity:ConversationCommerceState["entities"][number];action:"cancelled"|"deferred"}|null {
  const frame=input.semantic_frame;
  if(!frame||frame.confidence<0.90||frame.ambiguity.is_ambiguous||
    !input.conversation_id||!input.company_id||!input.source_message_id||
    isReadOnlyCommerceQuestion(input.text,frame))return null;
  const action=["CANCEL_ITEM","REMOVE_ITEM"].includes(frame.operation)?"cancelled":
    frame.operation==="DEFER"?"deferred":null;
  if(!action)return null;
  const refs=[...new Set(frame.referents.filter(ref=>
    ref.confidence>=0.90&&["persistent_state","prior_turn"].includes(ref.source)
  ).map(ref=>ref.ref))];
  if(refs.length!==1)return null;
  const entity=state.entities.find(e=>e.entity_id===refs[0]&&
    e.provenance.source_type==="customer"&&Boolean(e.provenance.source_message_id)&&
    !["cancelled","deferred","superseded"].includes(e.status));
  if(!entity||frame.entities.some(e=>e.confidence>=0.72&&e.entity_ref&&
    e.entity_ref!==entity.entity_id))return null;
  // A correction to a named part is not permission to cancel the complete
  // multi-unit subject. The Reading chooses the operation; its target must
  // name one complete, customer-owned canonical subject in the current source.
  // A stored unit is a data constraint, never a classifier vocabulary. An
  // unpartitioned group needs clarification rather than invented child rows.
  if(entity.quantity!==null&&entity.quantity>1){
    const proposed=frame.entities.length===1?frame.entities[0]:null;
    const unit=typeof entity.attributes.unit==="string"?entity.attributes.unit.trim():null;
    const name=proposed?.name.normalize("NFKC").trim().toLowerCase()??"";
    // Reuse the existing whole-subject mutation verifier without granting it
    // the proposed reference. An accepted ref may select a row, but cannot
    // turn a partial phrase into authority over the complete group.
    const whole=resolveSourceOwnedSubject(state,input.text,{mode:"mutation"});
    if(whole.kind!=="one" || whole.entity.entity_id!==entity.entity_id ||
      frame.entities.length>1 || frame.additive || (frame.explicit_negations?.length??0)>0)return null;
    // Earlier accepted sparse readings can name the complete target by their
    // sole ref and current literal alone. Validate optional entity data when
    // supplied; its absence does not create a new input requirement.
    if(proposed && (proposed.confidence<0.90 || proposed.entity_ref!==entity.entity_id ||
      (proposed.quantity!==null && proposed.quantity!==undefined) ||
      !sourceOwnedSubjectLabels(entity).includes(name) ||
      !matchesReferenceLabel(input.text,proposed.name) ||
      (proposed.unit!==null && proposed.unit!==undefined &&
        (!unit || proposed.unit.normalize("NFKC").trim()!==unit.normalize("NFKC")))))return null;
  }
  const sameCategory=state.entities.filter(e=>e.category===entity.category&&
    !["cancelled","deferred","superseded"].includes(e.status));
  if(sameCategory.length!==1){
    // For an unrecognised *action wording*, this check identifies one
    // customer-authored noun only. It does NOT grant a mutation. The single
    // B2 lifecycle parser must still verify the operation before a write.
    const named=sameCategory.filter(candidate=>
      sourceOwnedSubjectLabels(candidate).some(label=>
        matchesReferenceLabel(input.text,label)));
    if(named.length!==1||named[0].entity_id!==entity.entity_id)return null;
  }
  if(state.entities.some(e=>e.entity_id!==entity.entity_id&&
    sourceOwnedSubjectLabels(e).some(label=>matchesReferenceLabel(input.text,label))))return null;
  return {entity,action};
}
function acceptedLifecycleEntityRef(input:CommerceRuntimeInput,state:ConversationCommerceState):string|null {
  const reading=readingLifecycleTarget(input,state);
  if(reading?.kind==='one'&&!isReadOnlyCommerceQuestion(input.text,input.semantic_frame)&&
     !isHistoricalOrConditionalCustomerCalculationRequest(input.text))return reading.entity.entity_id;
  if(reading?.kind==='ambiguous')return null;
  const proposal=verifiedLifecycleProposal(input,state);
  if(!proposal)return null;
  // Single source of lifecycle interpretation guard: no independent second
  // verb list. This parser is only a fail-closed gate, not authority.
  const parsed=resolveEntityLifecyclePlan(input.text,state,
    {accepted_entity_ref:proposal.entity.entity_id});
  if(parsed.kind!=="mutation"||parsed.plans.length!==1||
    parsed.plans[0].action!==proposal.action)return null;
  const plan=parsed.plans[0];
  const targets=state.entities.filter(e=>(plan.target_entity_id
    ?e.entity_id===plan.target_entity_id:e.category===plan.target_category) &&
    (plan.action==="cancelled"||e.status!=="cancelled"));
  if(targets.length!==1||targets[0].entity_id!==proposal.entity.entity_id)return null;
  return proposal.entity.entity_id;
}

/** A compound lifecycle Reading corroborates the complete existing source plan.
 * Focus is not a second mutation target. No model ref may extend the parsed
 * targets, and a partial name cannot cancel an entire canonical aggregate. */
function acceptedCompoundLifecyclePlan(input: CommerceRuntimeInput, state: ConversationCommerceState): boolean {
  const frame = input.semantic_frame;
  if (!frame || frame.confidence < 0.90 || frame.ambiguity.is_ambiguous ||
      !input.company_id?.trim() || !input.conversation_id?.trim() || !input.source_message_id?.trim() ||
      frame.additive || frame.explicit_negations.length || frame.customer_facts?.length ||
      frame.requested_facts.length ||
      ![frame.transaction_state, frame.payment_state, frame.booking_state, frame.fulfillment_state]
        .every(value => value === "none" || value === "unknown")) return false;
  const action = frame.operation === "DEFER" ? "deferred" :
    ["CANCEL_ITEM", "REMOVE_ITEM"].includes(frame.operation) ? "cancelled" : null;
  if (!action) return false;
  // This path never lends a proposed ref to the parser: every clause must
  // independently resolve against the current, customer-owned snapshot.
  const parsed = resolveEntityLifecyclePlan(input.text, state);
  if (parsed.kind !== "mutation" ||
      (parsed.plans.length === 1 && !parsed.plans[0].focus_category) ||
      parsed.plans.some(plan => plan.action !== action)) return false;
  const targets = parsed.plans.map(plan => state.entities.filter(entity =>
    plan.target_entity_id ? entity.entity_id === plan.target_entity_id : entity.category === plan.target_category));
  const activeOwned = (entity: ConversationCommerceState["entities"][number]) =>
    entity.provenance.source_type === "customer" && Boolean(entity.provenance.source_message_id?.trim()) &&
    !["cancelled", "deferred", "superseded"].includes(entity.status);
  if (targets.some(matches => matches.length !== 1 || !activeOwned(matches[0]))) return false;
  const targetIds = targets.map(matches => matches[0].entity_id);
  if (new Set(targetIds).size !== targetIds.length) return false;
  const focusKey = parsed.plans[0].focus_category;
  if (parsed.plans.some(plan => plan.focus_category !== focusKey)) return false;
  const focus = focusKey ? state.entities.filter(entity => entity.category === focusKey && activeOwned(entity)) : [];
  if (focusKey && (focus.length !== 1 || targetIds.includes(focus[0].entity_id))) return false;
  const allowed = [...targets.map(matches => matches[0]), ...focus];
  // Older projected identifiers may be redacted. An exact visible customer
  // name can bind the same already-parsed subject, without guessing its ID
  // or granting the Reading any additional lifecycle target.
  const boundReference = (ref: string): ConversationCommerceState["entities"][number] | null => {
    const direct = allowed.find(entity => entity.entity_id === ref);
    if (direct) return direct;
    const label = ref.normalize("NFKC").trim().toLowerCase();
    if (!label || label.length > 160 || !matchesReferenceLabel(input.text, label)) return null;
    const matches = state.entities.filter(entity => sourceOwnedSubjectLabels(entity).includes(label));
    return matches.length === 1 && activeOwned(matches[0]) &&
      allowed.some(entity => entity.entity_id === matches[0].entity_id) ? matches[0] : null;
  };
  const refs = frame.referents.map(ref => boundReference(ref.ref)?.entity_id ?? null);
  if (refs.some(ref => ref === null) || new Set(refs).size !== refs.length || targetIds.some(id => !refs.includes(id)) ||
      frame.referents.some(ref => ref.confidence < 0.90 ||
        !["persistent_state", "prior_turn"].includes(ref.source))) return false;
  if (frame.entities.some(proposal => {
    const entity = proposal.entity_ref ? boundReference(proposal.entity_ref) : null;
    const unit = typeof entity?.attributes.unit === "string" ? entity.attributes.unit : null;
    return !entity || proposal.confidence < 0.90 || proposal.quantity != null ||
      !sourceOwnedSubjectLabels(entity).includes(proposal.name.normalize("NFKC").trim().toLowerCase()) ||
      (proposal.unit != null && proposal.unit.normalize("NFKC") !== unit?.normalize("NFKC"));
  })) return false;
  const source = input.text.normalize("NFKC").trim();
  if (frame.demands?.some(demand => demand.source_type !== "general" ||
      demand.source_quote?.normalize("NFKC").trim() !== source || demand.ambiguity.is_ambiguous ||
      demand.requested_facts.length || demand.explicit_negations.length ||
      !demand.subject_refs.length || demand.subject_refs.some(ref =>
        !boundReference(ref)))) return false;
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return splitCustomerOperationClauses(input.text).every(clause => {
    const part = resolveEntityLifecyclePlan(clause, state);
    if (part.kind === "mutation") return part.plans.every(plan => {
      const matches = targets.filter(([entity]) => plan.target_entity_id ?
        plan.target_entity_id === entity.entity_id : plan.target_category === entity.category);
      if (plan.action !== action || matches.length !== 1) return false;
      const entity = matches[0][0];
      // The lifecycle parser can recognise a model identifier inside an
      // otherwise unsafe clause. Whole-subject verification must still reject
      // reported/conditional/negated instructions and partial aggregate names.
      // For the parser's exact two-target collective, expand only the subject
      // to each already verified name for this check; nothing is persisted.
      const collective = part.plans.length === 2 && /兩樣都|两样都|\bboth\b/iu.test(clause);
      const label = sourceOwnedSubjectLabels(entity)[0];
      if (!label) return false;
      const completeClause = collective ? clause.replace(/兩樣都|两样都|\bboth\b/giu, () => label) : clause;
      const whole = resolveSourceOwnedSubject({ ...state, entities: [entity] }, completeClause, { mode: "mutation" });
      return whole.kind === "one" && whole.entity.entity_id === entity.entity_id;
    });
    // The only non-mutation clause may focus on the exact retained subject.
    return focus.length === 1 && sourceOwnedSubjectLabels(focus[0]).some(label =>
      new RegExp("^(?:focus on|back to|return to|先搞|先處理|先处理)\\s*" + escape(label) + "[。.!]?\\s*$", "iu")
        .test(clause.normalize("NFKC").trim()));
  });
}
function resolveBoundLifecyclePlan(
  input:CommerceRuntimeInput,state:ConversationCommerceState,
): ReturnType<typeof resolveEntityLifecyclePlan> {
  // A lexical defer/cancel cue can only corroborate a semantic lifecycle
  // proposal. It cannot start lifecycle handling against a confident,
  // non-lifecycle customer request such as "do not check models yet".
  const frame=input.semantic_frame;
  const reading=readingLifecycleTarget(input,state);
  if(reading&&!isReadOnlyCommerceQuestion(input.text,frame)&&!isHistoricalOrConditionalCustomerCalculationRequest(input.text)){
    if(reading.kind==='ambiguous')return{kind:'ambiguous',action:frame?.operation==='DEFER'?'deferred':'cancelled'};
    return{kind:'mutation',plans:[{target_category:reading.entity.category,target_entity_id:reading.entity.entity_id,action:reading.action,focus_category:null}]};
  }
  if(frame && frame.confidence>=0.72 && !frame.ambiguity.is_ambiguous &&
     !["DEFER","CANCEL_ITEM","REMOVE_ITEM"].includes(frame.operation))
    return {kind:"none"};
  const parsed=resolveEntityLifecyclePlan(input.text,state,
    {accepted_entity_ref:acceptedLifecycleEntityRef(input,state)});
  // An existing no-frame strictly source-named lifecycle instruction is a
  // frozen deterministic positive contract. Preserve it. A present but
  // low-confidence/ambiguous interpretation cannot independently authorize
  // a mutation and requires clarification instead.
  if(frame && (frame.confidence<0.72 || frame.ambiguity.is_ambiguous) &&
     parsed.kind==="mutation")
    return {kind:"ambiguous",action:parsed.plans[0]?.action??"deferred"};
  return parsed;
}

function reduceSingleTurn(
  previous: ConversationCommerceState,
  input: CommerceRuntimeInput,
  rawHints: CommerceTurnEntityHint[],
  sourceContext?: ContextualSourceContext,
): ConversationCommerceState {
  const lifecycle = resolveBoundLifecyclePlan(input, previous);
  // A customer asks which option might be deferred; that is advice, not a
  // lifecycle command. Retain independently sourced customer facts in ASK_FACT.
  if (lifecycle.kind === "ambiguous" &&
      !isReadOnlyCommerceQuestion(input.text,input.semantic_frame)) return previous;
  if (lifecycle.kind === "mutation") {
    const events: CommerceStateEvent[] = lifecycle.plans.map((plan) => ({
      type: "SET_ENTITY_STATUS",
      entity_id: previous.entities.find((entity) => (plan.target_entity_id ? entity.entity_id===plan.target_entity_id : entity.category===plan.target_category) &&
        (plan.action === "cancelled" || entity.status !== "cancelled"))!.entity_id,
      status: plan.action,
      provenance: { source_type: "customer", source_message_id: input.source_message_id, recorded_at: input.occurred_at ?? null },
    }));
    if (lifecycle.plans[0].focus_category) events.push({ type: "SET_CONTEXT", topic: lifecycle.plans[0].focus_category });
    return reduceCommerceState(previous, events);
  }
  // A verified factual return to an earlier product changes topic focus only.
  // Room words in that question must not materialize extra purchase entities.
  if (
    input.trusted_product_topic_focus &&
    looksInterrogative(input.text) &&
    validateTrustedProductTopicFocus(input, previous).valid
  ) {
    return reduceCommerceState(previous, trustedResearchFocusEvents(input, previous));
  }
  // READ_ONLY_CURRENT_STATE_QUERY (and other factual interrogatives) emits no
  // state events. Persistence may still record this source-message revision,
  // but its canonical state payload remains byte-for-byte unchanged.
  const durableResearchTurn = establishesDurableProductResearch(input.text);
  const affirmativeAggregateGoal = sourceBoundAffirmativeAggregateGoal(input, previous);
  if (isReadOnlyCurrentStateQuery(input.text, input.semantic_frame) && !durableResearchTurn && affirmativeAggregateGoal === null && !input.trusted_product_topic_focus) {
    return previous;
  }
  // Bare product/service names are references; do not commit an LLM's inferred
  // quantity or new transaction without a customer-authored action.
  if (isBareCommerceSubjectMention(input.text,input.semantic_frame)) return previous;
  const contextual = resolveContextualTurn(input, previous, sourceContext);
  if (contextual.route === "targeted_clarification") return previous;
  if (contextual.route === "contextual_scoped_update") {
    return reduceCommerceState(previous, contextualUpdateEvents(
      contextual, previous, input.source_message_id, input.occurred_at,
      sourceContext ? sourceContext.state_revision + 1 : undefined,
    ));
  }
  const journey = resolveCustomerJourneyTurn(input, previous);
  const f4CustomerAdd= isF4PureAddBackgroundFrame(input.semantic_frame)&&hasF4ContextProof(sourceBoundRequirementAddition(input,previous,sourceContext?.state_revision??0));
  const calculationTurn = (!f4CustomerAdd||f4ExplicitArithmeticRequest(input.text)) && !input.trusted_product_topic_focus && affirmativeAggregateGoal === null && detectExplicitCalculationRequest(input.text);
  const proposedHints = calculationTurn
    ? []
    : rawHints;
  // A correction's schema identifier refers to an existing customer entity.
  // A compatibility hint ID is not authority to create a second SKU entity.
  const boundHints = proposedHints.map(hint => {
    if (!input.semantic_frame?.customer_correction) return hint;
    const identifiers = [hint.model, hint.attributes?.sku, hint.attributes?.product_name, ...(hint.aliases ?? [])]
      .filter((v): v is string => typeof v === "string" && v.length > 1).map(v=>v.toLowerCase());
    const matches = previous.entities.filter(entity => [entity.model, entity.attributes.sku, entity.attributes.product_name]
      .some(v=>typeof v === "string" && identifiers.includes(v.toLowerCase())));
    if (matches.length !== 1) return hint;
    const entity=matches[0];
    return {...hint,entity_id:entity.entity_id,category:entity.category,model:entity.model,
      attributes:{...hint.attributes,...entity.attributes}};
  });
  const resolvedHints = [...boundHints.reduce((map,hint) => {
    const existing=map.get(hint.entity_id);
    map.set(hint.entity_id,existing ? {...existing,aliases:[...new Set([...(existing.aliases??[]),...(hint.aliases??[])])]} : hint);
    return map;
  },new Map<string,CommerceTurnEntityHint>()).values()];
  const hints = calculationTurn
    ? []
    : filterGhostUnscopedHints(input.text, previous, resolvedHints);
  const mentioned = calculationTurn ? [] : hintsMentionedInTurn(input.text, hints, previous);
  const bookingWithoutDelivery = mentioned.some(hintRequiresBookingWithoutDelivery);
  const semanticProposed = !calculationTurn && Boolean(input.semantic_frame && input.semantic_frame.confidence >= 0.72);
  const semanticEventsRaw = semanticProposed
    ? semanticFrameToStateEvents(input.semantic_frame, previous, hints, input.source_message_id, input.occurred_at ?? null)
    : [];
  // Identity-only correction frames contain no corrected value. They cannot
  // suppress an explicitly scoped deterministic customer assignment.
  const semanticAuthoritative = semanticProposed &&
    semanticEventsRaw.some(event => event.type !== "SET_CONTEXT" && event.type !== "ENSURE_ENTITY" &&
      !(event.type==="SET_CUSTOMER_CONSTRAINT" && event.key==="customer_reported_facts"));
  let semanticEvents = bookingWithoutDelivery
    ? semanticEventsRaw.filter((event) => event.type !== "SET_DELIVERY")
    : semanticEventsRaw;
  const semanticRejectsLifecycle=Boolean(input.semantic_frame &&
    input.semantic_frame.confidence>=0.72 &&
    !input.semantic_frame.ambiguity.is_ambiguous &&
    !["DEFER","CANCEL_ITEM","REMOVE_ITEM"].includes(input.semantic_frame.operation));
  const deterministicEvents = calculationTurn ? [] : deriveCommerceEventsFromCustomerTurn({
    text: input.text,
    source_message_id: input.source_message_id,
    occurred_at: input.occurred_at ?? null,
    entity_hints: hints,
    current_language: input.language,
  }).filter(event => {
    // The customer budget is a typed fact, NOT a quotation record.
    // Only a sourced and typed historical customer price can be emitted.
    if(event.type==="ADD_QUOTE")
      return customerHistoricalQuoteProof(input,event.quote);
    // Source words can corroborate, never override the semantic operation.
    if (event.type !== "SET_ENTITY_STATUS") return true;
    // Frozen lexical reducer only proposes events. The active Reading boundary
    // belongs here, before any deterministic status proposal can be applied.
    if (/[?？]/u.test(clean(input.text)) || (input.semantic_frame &&
        (input.semantic_frame.confidence < 0.72 ||
         input.semantic_frame.ambiguity.is_ambiguous ||
         ["ASK_FACT", "ASK_CALCULATION", "NO_STATE_CHANGE"].includes(input.semantic_frame.operation)))) return false;
    if (semanticRejectsLifecycle &&
        (event.status==="cancelled" || event.status==="deferred"))return false;
    if (event.status === "deferred") return detectDeferral(input.text);
    if (event.status === "cancelled") return detectCancellation(input.text);
    return true;
  });
  // Semantic interpretation owns entity mutations, but it has no address
  // component contract. Keep deterministic delivery events so a complete
  // address is present before a later scoped correction is merged.
  const derivedRaw = semanticAuthoritative
    ? deterministicEvents.filter((event) =>
      event.type === "SET_DELIVERY" ||
      (durableResearchTurn && (event.type === "ENSURE_ENTITY" || event.type === "SET_CONTEXT"))
    )
    : deterministicEvents;
  const derivedWithoutConstraintCancellation = dimensionConstraintCancellation(input.text)
    ? derivedRaw.filter((event) => event.type !== "SET_ENTITY_STATUS")
    : derivedRaw;
  const allocationBreakdown = detectQuantityCorrectionSignal(input.text) &&
    isAllocationBreakdown(input.text);
  const derivedWithoutAllocationOverwrite = allocationBreakdown
    ? derivedWithoutConstraintCancellation.filter((event) => event.type !== "SET_ENTITY_QUANTITY")
    : derivedWithoutConstraintCancellation;
  let derived = bookingWithoutDelivery
    ? derivedWithoutAllocationOverwrite.filter((event) =>
      event.type !== "SET_DELIVERY"
    )
    : derivedWithoutAllocationOverwrite;
  let runtimeEvents = calculationTurn ? [] : [
    ...deriveA3RuntimeEvents(input, hints, previous),
  ];
  // A goal turn owns one durable aggregate entity. Room mentions are scopes of
  // that purchase goal, not separate products that can make later binding
  // ambiguous.
  if (journey.status === "advance" && journey.entity_id) {
    const compatible = (event: CommerceStateEvent): boolean => {
      if (event.type === "ENSURE_ENTITY" || event.type === "ADD_ENTITY") {
        return event.entity.entity_id === journey.entity_id;
      }
      if (
        event.type === "UPDATE_ENTITY" || event.type === "SET_ENTITY_STATUS" ||
        event.type === "SET_ENTITY_QUANTITY" || event.type === "SET_ENTITY_ATTRIBUTE" ||
        event.type === "SET_ENTITY_CONSTRAINT" || event.type === "REMOVE_ENTITY_CONSTRAINT"
      ) return event.entity_id === journey.entity_id;
      return true;
    };
    semanticEvents = semanticEvents.filter(compatible);
    derived = derived.filter(compatible);
    runtimeEvents = runtimeEvents.filter(compatible);
  }
  const industryEvent: CommerceStateEvent[] = []; // A legacy caller cannot select an industry.
  const machineQuantity = parseCount(input.text);
  // A customer count belongs to the source's subject, not automatically to a
  // previously active product. An UPDATE_ITEM can carry typed customer facts
  // ("six tabs", "three people", "four bookings") while the provider also
  // echoes a stale entity. Reject that unrelated entity mutation unless this
  // very turn identifies the same commerce entity. Keep typed customer facts.
  const scopedProductReferences = new Set(hintsMentionedInTurn(input.text, hints, previous).map(h => h.entity_id));
  const explicitProductCategories = new Set(detectCategories(input.text).map(category => category.key));
  const sourceNumbers = new Set<number>();
  const collectSourceNumbers = (value: unknown, depth = 0): void => {
    if (depth > 4 || sourceNumbers.size > 24) return;
    if (typeof value === "number" && Number.isFinite(value)) { sourceNumbers.add(value); return; }
    if (Array.isArray(value)) { for (const item of value.slice(0, 12)) collectSourceNumbers(item, depth + 1); return; }
    if (value && typeof value === "object") {
      for (const item of Object.values(value).slice(0, 12)) collectSourceNumbers(item, depth + 1);
    }
  };
  if (input.semantic_frame?.operation === "UPDATE_ITEM" &&
      input.semantic_frame.customer_facts?.length &&
      !input.semantic_frame.ambiguity.is_ambiguous) {
    for (const fact of input.semantic_frame.customer_facts.slice(0, 12))
      collectSourceNumbers(fact.value);
  }
  const isSourceBoundEntity = (id: string): boolean => {
    const entity = previous.entities.find(e => e.entity_id === id);
    return scopedProductReferences.has(id) || Boolean(entity && explicitProductCategories.has(entity.category));
  };
  const sourcedEntities=input.semantic_frame && input.semantic_frame.confidence>=0.72 &&
    !input.semantic_frame.ambiguity.is_ambiguous ? input.semantic_frame.entities : [];
  const itemCountUnknown=sourcedEntities.length>0 &&
    sourcedEntities.every(entity=>entity.quantity===null);
  const guidanceUncounted=itemCountUnknown &&
    input.semantic_frame?.operation==="ASK_FACT" &&
    ["customer_guidance","ask_for_advice"].includes(input.semantic_frame.intent);
  const eventCandidates=[...industryEvent,...journey.events,...semanticEvents,...derived,...runtimeEvents];
  const sourceNames=(name:string):boolean=>{
    if(matchesReferenceLabel(input.text,name))return true;
    if(!sourceHasUniqueEnglishInflection(input.text,name))return false;
    // An inflected name belongs to exactly one confident semantic entity,
    // and any item quantity must also be independently visible in Visitor text.
    const proposals=input.semantic_frame?.entities.filter(entity=>
      entity.confidence>=0.72 && entity.name.toLowerCase()===name.toLowerCase())??[];
    return proposals.length===1 &&
      (proposals[0].quantity===null ||
       attestedItemQuantity(input.text,proposals[0].name,proposals[0].quantity,
         proposals[0].unit)===proposals[0].quantity);
  };
  // If a new entity is not source-attested, drop that creation together with
  // every dependent event; never execute an update against a missing entity.
  const refusedNewIds=new Set(eventCandidates.filter(event=>
    (event.type==="ENSURE_ENTITY"||event.type==="ADD_ENTITY") &&
    !previous.entities.some(entity=>entity.entity_id===event.entity.entity_id) &&
    !(typeof event.entity.attributes.product_name==="string" &&
      sourceNames(event.entity.attributes.product_name))
  ).map(event=>(event.type==="ENSURE_ENTITY"||event.type==="ADD_ENTITY")
    ? event.entity.entity_id:""));
  const quantityEvents = eventCandidates.filter(event => {
    if(event.type==="ADD_QUOTE" && !customerHistoricalQuoteProof(input,event.quote))
      return false;
    if((event.type==="ENSURE_ENTITY"||event.type==="ADD_ENTITY") &&
       refusedNewIds.has(event.entity.entity_id))return false;
    if("entity_id" in event && typeof event.entity_id==="string" &&
       refusedNewIds.has(event.entity_id))return false;
    if(semanticRejectsLifecycle && event.type==="SET_ENTITY_STATUS" &&
      (event.status==="cancelled" || event.status==="deferred"))return false;
    // All candidate events in this reducer originate in the customer turn,
    // including legacy extraction, semantic proposals and journey hints.
    // None is an authorized merchant transaction readback.
    if (event.type === "SET_CONVERSION" &&
        (guidanceUncounted || hasProtectedTransactionLifecycle(event.patch) ||
         hasProtectedTransactionLifecycle(previous.conversion))) return false;
    if(itemCountUnknown && event.type==="SET_ENTITY_QUANTITY" &&
       !isSourceBoundIdentityQuantityCorrection(event,input,previous))return false;
    if (event.type === "ENSURE_ENTITY" || event.type === "ADD_ENTITY") {
      const named=typeof event.entity.attributes.product_name==="string"
        ? event.entity.attributes.product_name : "";
      // The source must contain this name exactly or in one uniquely
      // attested regular inflection; model-only or fuzzy names are rejected.
      if(!named || !sourceNames(named))return false;
    }
    if (event.type === "SET_ENTITY_STATUS" && !["cancelled", "deferred", "superseded"].includes(event.status)) {
      const stored = previous.entities.find(entity => entity.entity_id === event.entity_id);
      // Changing an active quantity must not revive an unrelated cancelled
      // scope. The existing explicit restoration path still needs one target.
      if (stored && ["cancelled", "deferred", "superseded"].includes(stored.status) &&
        !(sourceBoundEntityReactivation(input, previous, event.entity_id) &&
          mentioned.length === 1 && mentioned[0].entity_id === event.entity_id)) return false;
    }
    if (event.type === "SET_ENTITY_QUANTITY" &&
        !hasSourceBoundQuantityMutation(event, input, previous, hints)) return false;
    // A rejected background count must not rewrite the old entity's source
    // merely because the generic extractor also repeated its current status.
    if (event.type === "SET_ENTITY_STATUS" && machineQuantity !== null &&
        previous.entities.some(entity => entity.entity_id === event.entity_id && entity.status === event.status) &&
        !hasSourceBoundQuantityMutation({type:"SET_ENTITY_QUANTITY", entity_id:event.entity_id,
          quantity:machineQuantity, provenance:event.provenance}, input, previous, hints)) return false;
    // A provider may echo stale entity metadata with a customer-only update;
    // an unmentioned product may not be revised by such a preference change.
    if (sourceNumbers.size > 0 && (event.type === "SET_ENTITY_ATTRIBUTE" ||
        event.type === "SET_ENTITY_CONSTRAINT" || event.type === "REMOVE_ENTITY_CONSTRAINT") &&
        !isSourceBoundEntity(event.entity_id) &&
        !hasSourceBoundQuantityMutation({type:"SET_ENTITY_QUANTITY", entity_id:event.entity_id,
          quantity: parseCount(input.text) ?? -1, provenance:{source_type:"customer"}}, input, previous, hints)) return false;
    // A room count describes spatial scope, never machine count. The frozen
    // generic reducer still supports room-based products in their own domain.
    if (event.type !== "SET_ENTITY_QUANTITY" || machineQuantity !== null) return true;
    const sourceUnit = sourceBoundQuantityUnit(input, previous);
    return sourceUnit?.entity_id === event.entity_id && sourceUnit.quantity === event.quantity;
  }).map(event => {
    if (event.type === "ENSURE_ENTITY" || event.type === "ADD_ENTITY") {
      const proposedEntity=event.entity;
      // Capture the discriminated event's entity before nested callbacks:
      // event itself is later replaced with a source-attested copy.
      if(sourcedEntities.length>0 && !previous.entities.some(e=>e.entity_id===proposedEntity.entity_id)){
        const candidates=sourcedEntities.filter(entity=>entity.confidence>=0.72 &&
          (entity.entity_ref===proposedEntity.entity_id ||
           entity.name===proposedEntity.attributes.product_name ||
           (sourcedEntities.length===1 && entity.category_hint===proposedEntity.category)));
        const attested = affirmativeAggregateGoal !== null && sourcedEntities[0]?.entity_ref === proposedEntity.entity_id
          ? affirmativeAggregateGoal : candidates.length===1
          ?attestedItemQuantity(input.text,candidates[0].name,
             candidates[0].quantity,candidates[0].unit):null;
        event={...event,entity:{...event.entity,quantity:attested,
          attributes:{...event.entity.attributes,
            quantity_basis:attested===null?"system_default":"customer_explicit"}}};
      }
      const entityId = event.entity.entity_id;
      const scoped = boundHints.filter(hint => hint.entity_id === entityId);
      if (scoped.length === 1) {
        // A journey may create the same entity before the generic hint event.
        // Carry its validated typed customer requirements into that authorized
        // creation; never guess a referent or promote them to merchant evidence.
        event = {...event, entity: {...event.entity,
          attributes: {...scoped[0].attributes, ...event.entity.attributes},
          constraints: {...scoped[0].constraints, ...event.entity.constraints}}};
      }
    }
    return event;
  });
  // An authorized materialization must precede field updates. Unknown targets
  // still throw; no proposed mutation is silently dropped or guessed.
  const chosenGoal = affirmativeAggregateGoal === null ? undefined :
    previous.entities.find(entity => entity.entity_id === input.semantic_frame?.entities[0]?.entity_ref);
  const newGoalEvents: CommerceStateEvent[] = chosenGoal && affirmativeAggregateGoal !== null
    ? [{ type: "UPDATE_ENTITY", entity_id: chosenGoal.entity_id,
        patch: { quantity: affirmativeAggregateGoal, attributes: {
          quantity_basis: "customer_explicit", unit: input.semantic_frame!.entities[0].unit,
        } },
        provenance: { source_type: "customer", source_message_id: input.source_message_id, recorded_at: input.occurred_at ?? null } }]
    : [];
  const sourceUnit = sourceBoundQuantityUnit(input, previous);
  const unitEvents: CommerceStateEvent[] = sourceUnit && quantityEvents.some(event =>
    event.type === "SET_ENTITY_QUANTITY" && event.entity_id === sourceUnit.entity_id &&
    event.quantity === sourceUnit.quantity)
    ? [{ type: "SET_ENTITY_ATTRIBUTE", entity_id: sourceUnit.entity_id, key: "unit", value: sourceUnit.unit,
         provenance: { source_type: "customer", source_message_id: input.source_message_id, recorded_at: input.occurred_at ?? null } },
       { type: "SET_ENTITY_ATTRIBUTE", entity_id: sourceUnit.entity_id, key: "quantity_basis", value: "customer_explicit",
         provenance: { source_type: "customer", source_message_id: input.source_message_id, recorded_at: input.occurred_at ?? null } }]
    : [];
  const orderedEvents = [
    ...quantityEvents.filter(event => event.type === "ENSURE_ENTITY" || event.type === "ADD_ENTITY"),
    ...quantityEvents.filter(event => event.type !== "ENSURE_ENTITY" && event.type !== "ADD_ENTITY"),
    ...newGoalEvents,
    ...unitEvents,
  ];
  const withoutCorrections=orderedEvents.filter(event=>event.type!=="ADD_CORRECTION");
  const candidate=reduceCommerceState(previous,withoutCorrections);
  // A source replay with identical field/provenance readback must not append
  // the raw clause again beside its already normalized correction ledger.
  let reduced = JSON.stringify(candidate)===JSON.stringify(previous)
    ? candidate : reduceCommerceState(previous,orderedEvents);
  reduced = enrichExplicitCustomerFacts(input,reduced,hints);
  const guard = enforceQuotationNotOrderEvents(clean(input.text), reduced, input.semantic_frame);
  return guard.length ? reduceCommerceState(reduced, guard) : reduced;
}

function restoreExplicitReturnTopic(
  state: ConversationCommerceState,
  text: string,
): ConversationCommerceState {
  const clause = splitCustomerOperationClauses(text).find((part) =>
    /(?:講返|说回|講回|返去|回到|back to|return to|about that)/i.test(part)
  );
  if (!clause) return state;
  const lower = clause.toLowerCase();
  const matches = state.entities.filter((entity) =>
    !["deferred","cancelled","superseded"].includes(entity.status) &&
    [entity.category, entity.model, entity.attributes.product_name].some((value) =>
      typeof value === "string" && value.trim().length >= 2 &&
      matchesReferenceLabel(lower,value))
  );
  return matches.length === 1
    ? reduceCommerceState(state, [{ type: "SET_CONTEXT", topic: matches[0].category }])
    : state;
}

/** Preflight all explicit counted replacements against the same before-state.
 * No earlier defer may turn an unknown later target into a single-item fallback.
 * Conflicting or inactive targets reject the entire compound transition.
 */
function compoundQuantityBindingsValid(
  clauses: string[], state: ConversationCommerceState, hints: CommerceTurnEntityHint[],
): boolean {
  const assignments=new Map<string,number>();
  for(const clause of clauses){
    const quantity=parseCount(clause);
    if(quantity===null || !detectQuantityCorrectionSignal(clause) || isReadOnlyCommerceQuestion(clause)) continue;
    const identities=(entity:ConversationCommerceState["entities"][number])=>
      [entity.model,entity.attributes.sku,entity.attributes.product_name,
        ...hints.filter(h=>h.entity_id===entity.entity_id).flatMap(h=>h.aliases??[])]
      .filter((v):v is string=>typeof v==="string"&&v.length>=2&&v!==entity.category);
    let targets=state.entities.filter(e=>identities(e).some(label=>matchesReferenceLabel(clause,label)));
    if(!targets.length) targets=state.entities.filter(e=>matchesReferenceLabel(clause,e.category));
    const namedSubject=clause.match(/\bchange\s+(.{1,80}?)\s+to\s+\d/iu)?.[1]
      ?? clause.match(/^(?:請|请|麻煩|麻烦)?(?:把|將|将)?(.{2,80}?)(?:改(?:做|成|為|为)|更正(?:為|为)?)\s*\d/u)?.[1];
    if(!targets.length){
      if(namedSubject && !/^(?:it|that|the quantity|quantity|數量|数量)$/iu.test(namedSubject.trim()))return false;
      targets=state.entities.filter(e=>!["deferred","cancelled","superseded"].includes(e.status));
    }
    if(targets.length!==1 || ["deferred","cancelled","superseded"].includes(targets[0].status)) return false;
    const prior=assignments.get(targets[0].entity_id);
    if(prior!==undefined&&prior!==quantity)return false;
    assignments.set(targets[0].entity_id,quantity);
    const lifecycle=resolveEntityLifecyclePlan(clauses.join("。"),state);
    if(lifecycle.kind==="mutation"&&lifecycle.plans.some(p=>p.target_entity_id
      ? p.target_entity_id===targets[0].entity_id : p.target_category===targets[0].category)) return false;
  }
  return true;
}

/** Reduce independent clauses in one CAS write, retaining the same source ID.
 * A factual question is never allowed to veto the preceding customer-owned
 * operations. An unresolved lifecycle target rejects the whole event set.
 */
function reduceTurnOperations(
  previous: ConversationCommerceState,
  input: CommerceRuntimeInput,
  rawHints: CommerceTurnEntityHint[],
  sourceContext?: ContextualSourceContext,
): ConversationCommerceState {
  // Resolve conflicting lifecycle clauses before reducing any one of them.
  if (!isReadOnlyCommerceQuestion(input.text,input.semantic_frame) &&
      resolveBoundLifecyclePlan(input, previous).kind === "ambiguous") return previous;
  const clauses = splitCustomerOperationClauses(input.text);
  // The complete lifecycle plan already resolves all independent clauses.
  // Do not isolate a clause by dropping its validated semantic frame.
  if (clauses.length === 1 && /[?？]/.test(clauses[0]) &&
    /(?:暫緩|暂缓|defer|pause|cancel|取消|唔要|不要)/i.test(clauses[0]) &&
    resolveEntityLifecyclePlan(clauses[0], previous).kind === "none") return previous;
  // Preserve one independently sourced, model-interpreted new item with a
  // literal dimension assignment. Splitting by punctuation before reading its
  // semantic frame loses the source subject and makes the constraint orphaned.
  // All numeric values, unit and dimension must independently match Visitor text.
  const proposed=input.semantic_frame;
  if(proposed?.operation==="ADD_ITEM" && proposed.confidence>=0.90 &&
     !proposed.ambiguity.is_ambiguous && !proposed.additive &&
     !proposed.customer_correction && proposed.entities.length===1 &&
     !looksInterrogative(input.text) && !isBareCommerceSubjectMention(input.text,proposed) &&
     !isHistoricalOrConditionalCustomerCalculationRequest(input.text)){
    const item=proposed.entities[0],proof=parseCommerceDimensionMeasurement(input.text);
    const entries=Object.entries(item.constraints);
    const axis=inferCommerceDimensionAttribute(input.text,proposed);
    if(item.confidence>=0.90 && typeof item.name==="string" &&
       matchesReferenceLabel(input.text,item.name) &&
       proof && proof.value_mm>0 && axis &&
       entries.length===1 && entries[0][0]===`max_${axis}_mm` &&
       typeof entries[0][1]==="number" && entries[0][1]===proof.value_mm &&
       !previous.entities.some(e=>e.entity_id===item.entity_ref &&
         ["cancelled","deferred","superseded"].includes(e.status)))
      return reduceSingleTurn(previous,input,rawHints,sourceContext);
  }
  const semanticCustomerConditions = Boolean(input.semantic_frame?.entities.some((entity) =>
    Object.keys(entity.constraints).length > 0
  ));
  // An enumeration inside one operation (room counts, models, or a two-item
  // correction) must retain the whole-turn parser's aggregate interpretation.
  // Split only when at least two clauses independently express an operation or
  // customer condition; the other clauses may then supply a question or focus.
  const independentOperations = clauses.filter((clause) =>
    /(?:暫緩|暂缓|先擺低|先放低|defer|pause|hold off|取消|cancel|更正|改咗|改為|改做|量錯|其實係|actually|correct|change|最多|上限|at most|maximum|想|需要|want|need)/i.test(clause)
  ).length;
  if (clauses.length > 8 && independentOperations >= 2) return previous;
  if ((independentOperations >= 2 || independentOperations >= 1 &&
    previous.entities.some(entity=>entity.entity_id.startsWith("generic:"))) &&
    !compoundQuantityBindingsValid(clauses,previous,rawHints)) return previous;
  if (clauses.length < 2 || clauses.length > 8 ||
    independentOperations < 2 && !semanticCustomerConditions) {
    const whole = reduceSingleTurn(previous, input, rawHints, sourceContext);
    return restoreExplicitReturnTopic(enrichExplicitCustomerFacts(input,whole,rawHints), input.text);
  }
  let state = previous;
  for (const [index, clause] of clauses.entries()) {
    if (resolveBoundLifecyclePlan({...input,text:clause}, state).kind === "ambiguous") return previous;
    const clauseInput = { ...input, text: clause };
    const clauseGoal = sourceBoundAffirmativeAggregateGoal(clauseInput, state);
    const selected = clauseGoal !== null ? input.semantic_frame?.entities[0]?.entity_ref : undefined;
    const hints = rawHints.filter((hint) => {
      if (selected !== undefined) return hint.entity_id === selected;
      if (state.entities.some((entity) => entity.entity_id === hint.entity_id)) return true;
      // A location or customer condition about an existing aggregate is not
      // another purchase entity. Only an explicit additional item can open a
      // new scoped entity in that category.
      return !state.entities.some((entity) =>
        entity.category === hint.category && entity.entity_id.endsWith(":unscoped")
      ) || detectAdditiveEntityCreationSignal(clause);
    });
    state = reduceSingleTurn(state, {
      ...input,
      text: clause,
      history: index > 0
        ? [{ role: "visitor", content: clauses.slice(0, index).join("。") }, ...(input.history ?? [])]
        : input.history,
      // Only this independently verified clause may inherit its original
      // semantic action; every other clause stays isolated and read-only.
      semantic_frame: clauseGoal !== null || acceptedLifecycleEntityRef(clauseInput, state)
        ? input.semantic_frame : null,
    }, hints, sourceContext);
  }
  // A multi-clause customer correction retains one server-validated semantic
  // customer-fact delta. Individual clause reducers deliberately cannot inherit
  // the whole-turn entity mutation plan, but must not drop an explicitly
  // validated customer-owned correction (or retain a superseded requirement).
  // Apply only the canonical customer-fact event; never infer an entity,
  // merchant fact, policy or lifecycle mutation from this projection.
  if (input.semantic_frame && input.semantic_frame.confidence >= 0.72 &&
      !input.semantic_frame.ambiguity.is_ambiguous &&
      ["UPDATE_ITEM", "ADD_ITEM"].includes(input.semantic_frame.operation) &&
      input.semantic_frame.customer_facts?.length &&
      !isHistoricalOrConditionalCustomerCalculationRequest(input.text)) {
    const customerEvents=semanticFrameToStateEvents(
      input.semantic_frame,state,[],input.source_message_id,input.occurred_at ?? null,
    ).filter(event=>event.type==="SET_CUSTOMER_CONSTRAINT" && event.key==="customer_reported_facts");
    if (customerEvents.length) state=reduceCommerceState(state,customerEvents);
  }
  // A schema-constrained semantic frame may describe a customer preference
  // while its factual question is routed to KB. Bind only customer constraints
  // to one existing, named entity; never copy a proposed merchant fact.
  if (input.semantic_frame && input.semantic_frame.confidence >= 0.72 &&
    !input.semantic_frame.ambiguity.is_ambiguous &&
    !isHistoricalOrConditionalCustomerCalculationRequest(input.text)) {
    const owned: CommerceStateEvent[] = [];
    for (const candidate of input.semantic_frame.entities.slice(0, 8)) {
      if (candidate.confidence < 0.75) continue;
      const names = [candidate.name, candidate.category_hint, candidate.entity_ref]
        .filter((value): value is string => typeof value === "string" && value.length >= 2);
      if (!names.some((name) => matchesReferenceLabel(input.text,name))) continue;
      const targets = state.entities.filter((entity) =>
        entity.status !== "cancelled" && entity.status !== "deferred" &&
        (entity.category === candidate.category_hint || names.includes(entity.category))
      );
      if (targets.length !== 1) continue;
      for (const [key, value] of Object.entries(candidate.constraints).slice(0, 8)) {
        if (!/^[a-z][a-z0-9_]{1,60}$/i.test(key) ||
          /(?:price|stock|availability|suitability|warranty|policy|verified|quote|payment|order)/i.test(key) ||
          value === null || typeof value === "object" ||
          (typeof value === "string" && value.length > 160)) continue;
        owned.push({ type: "SET_ENTITY_CONSTRAINT", entity_id: targets[0].entity_id,
          key, value, provenance: { source_type: "customer",
            source_message_id: input.source_message_id, recorded_at: input.occurred_at ?? null } });
      }
    }
    if (owned.length) state = reduceCommerceState(state, owned);
  }
  const focus = input.trusted_product_topic_focus;
  if (focus && validateTrustedProductTopicFocus(input, state).valid &&
    state.entities.filter((entity) => entity.category === focus.topic &&
      entity.status !== "deferred" && entity.status !== "cancelled").length === 1) {
    state = reduceCommerceState(state, trustedResearchFocusEvents(input, state));
  }
  state = enrichExplicitCustomerFacts(input,state,rawHints);
  return focus ? state : restoreExplicitReturnTopic(state, input.text);
}

/** Generic, source-bound unit correction. A difference in counts is NOT by
 * itself evidence of cancellation; status requires its own customer operation.
 * No number or unit may be borrowed from an unrelated background fact. */
function sourceBoundPartialUnitRetention(
  previous:ConversationCommerceState,input:CommerceRuntimeInput,
):CommerceStateEvent[] | null {
  const frame=input.semantic_frame;
  if(!frame || frame.confidence<0.72 || frame.ambiguity.is_ambiguous ||
    frame.explicit_negations.length ||
    (frame.demands ?? []).some(demand=>demand.explicit_negations.length) ||
    !frame.customer_correction ||
    !["SET_QUANTITY","UPDATE_ITEM"].includes(frame.operation) ||
    frame.entities.length!==1 || frame.additive ||
    detectAdditiveEntityCreationSignal(input.text) ||
    isReadOnlyCommerceQuestion(input.text,frame)) return null;
  const active=previous.entities.filter(e=>!["cancelled","deferred","superseded"].includes(e.status));
  if(active.length!==1) return null;
  const entity=active[0], proposed=frame.entities[0];
  if(proposed.confidence<0.72 || proposed.quantity===null ||
    !Number.isInteger(proposed.quantity) || proposed.quantity<0 ||
    proposed.quantity===entity.quantity) return null;
  const unit=typeof entity.attributes.unit==="string" ? entity.attributes.unit.trim():"";
  if(!unit || unit.length>32 || !/^[\p{L}\p{N}]+$/u.test(unit))return null;
  if(proposed.category_hint && proposed.category_hint!==entity.category)return null;
  if(typeof proposed.unit==="string" && proposed.unit &&
      proposed.unit.toLowerCase()!==unit.toLowerCase())return null;
  const text=clean(input.text).normalize("NFKC");
  // An inactive named scope cannot retarget the single active aggregate.
  if (previous.entities.some(candidate =>
    ["cancelled","deferred","superseded"].includes(candidate.status) &&
    [candidate.attributes.name,
      ...(Array.isArray(candidate.attributes.customer_subject_aliases)
        ? candidate.attributes.customer_subject_aliases : [])]
      .some(alias => typeof alias === "string" && alias.length > 1 &&
        matchesReferenceLabel(text,alias)) && !detectEntityReactivation(text))) return null;
  const names=[entity.model,entity.attributes.product_name].filter(
    (v):v is string=>typeof v==="string" && v.length>1);
  const sourceSubject=names.some(name=>matchesReferenceLabel(text,name));
  const frameSubject=proposed.entity_ref===entity.entity_id ||
    names.some(name=>clean(proposed.name).toLowerCase()===clean(name).toLowerCase());
  if(!sourceSubject && !frameSubject &&
    !(active.length===1 && text.includes(unit) &&
      /(?:更正|改|只(?:保留|留低|留返)|取消|暫緩|暂缓|keep|change|correct)/iu.test(text) &&
      !/(?:分頁|分页|browser\s+tabs?|web\s+pages?)/iu.test(text))) return null;
  const number="([0-9]{1,4}|[一二兩两三四五六七八九十]|one|two|three|four|five|six|seven|eight|nine|ten)";
  const escaped=unit.replace(/[.*+?^$(){}|[\]\\]/g,"\\$&");
  const words:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
  const counted=[...text.matchAll(new RegExp(number+"\\s*"+escaped,"giu"))]
    .filter(m=>text.slice(Math.max(0,(m.index??0)-1),m.index)!=="第")
    .map(m=>countTokenValue(m[1])??words[m[1].toLowerCase()]??null)
    .filter((n):n is number=>n!==null);
  const explicitTotal=counted.includes(proposed.quantity);
  if(entity.quantity===null)return null;
  const delta=entity.quantity-proposed.quantity;
  const cancelled=/(?:取消|唔要|不要|cancel\b|remove\b)/iu.test(text) &&
    !/(?:唔係|不是|並非|并非)\s*(?:要)?取消/iu.test(text);
  const deferred=/(?:暫緩|暂缓|延期|延後|延后|postpone\b|defer\b|hold\s+off)/iu.test(text);
  // The customer's final unit is source-scoped by a quantity and an ordinal
  // status instruction, never by an unrelated browser-tab or capacity count.
  const ordinals=["first","second","third","fourth","fifth","sixth","seventh","eighth","ninth","tenth"];
  const lastOrdinal=entity.quantity>=1 && entity.quantity<=ordinals.length
    ? ordinals[entity.quantity-1] : null;
  const explicitInactiveOrdinal=delta===1 && explicitTotal && lastOrdinal!==null &&
    new RegExp("\\b(?:postpone|defer|cancel|hold\\s+off)\\s+(?:the\\s+)?"+
      lastOrdinal+"\\b","iu").test(text);
  // A numbered member or stated portion links the status to this quantity.
  const scopedInactive=delta>0 && (cancelled||deferred) &&
    (new RegExp("第\\s*"+number+"\\s*"+escaped,"iu").test(text) ||
      /(?:其(?:中|餘|余)|剩低|剩下|另外|other|remaining)/iu.test(text) ||
      explicitInactiveOrdinal) &&
    (counted.includes(delta) || explicitTotal || delta===1);
  const decrementOne=delta===1 && !explicitTotal && cancelled &&
    /(?:其中|其餘|其余|one\s+of|one\s+less)/iu.test(text) &&
    (counted.includes(1) || /一\s*/u.test(text));
  if(!explicitTotal && !decrementOne)return null;
  const provenance={source_type:"customer" as const,source_message_id:input.source_message_id,
    recorded_at:input.occurred_at??null};
  const events:CommerceStateEvent[]=[
    {type:"SET_ENTITY_QUANTITY",entity_id:entity.entity_id,quantity:proposed.quantity,provenance}
  ];
  if(scopedInactive){
    const inactiveStatus=deferred?"deferred":"cancelled";
    const id=entity.entity_id+":unit-status:"+input.source_message_id;
    events.push({type:"ENSURE_ENTITY",entity:{...entity,entity_id:id,quantity:delta,status:inactiveStatus,
      attributes:{...entity.attributes,quantity_basis:"customer_explicit",
        customer_part_of_entity_id:entity.entity_id,customer_unit_partition:"source_bound_status"},
      constraints:{...entity.constraints,source_bound_partial_unit:true},provenance}});
    events.push({type:"SET_ENTITY_CONSTRAINT",entity_id:entity.entity_id,
      key:"customer_inactive_unit_count",value:delta,provenance});
    events.push({type:"SET_ENTITY_CONSTRAINT",entity_id:entity.entity_id,
      key:"customer_inactive_unit_status",value:inactiveStatus,provenance});
  }
  return events;
}


/** NO_STATE_CHANGE is not an entity/transaction mutation. A typed customer
 * measurement may nevertheless become a Commerce customer fact when EACH
 * subject, numeric value and unit is independently visible in the original
 * Visitor sentence. Unproved/model-only facts remain in bounded Memory only;
 * they cannot obtain the Commerce/B2 readback proof. */
/** Literal count-first source proof. No domain name, product classifier or
 * customer phrase table selects the subject. The proposed unit is verified
 * against the original clause; ambiguous or negated counts fail closed. */
function countObservationConflict(text:string,subject:string,unit:string,amount:number):boolean{
  const norm=subject.normalize("NFKC").trim().toLowerCase();
  const u=unit.normalize("NFKC").trim().toLowerCase();
  const fragments=new Set<string>();
  for(const part of norm.split(/[\s-]+/u)){
    if(/^[\p{Script=Han}]+$/u.test(part)){
      const chars=[...part];
      for(let i=0;i+1<chars.length;i++)fragments.add(chars[i]+chars[i+1]);
    }else if(part.length>=3)fragments.add(part);
  }
  return splitCustomerOperationClauses(text.normalize("NFKC")).some(clause=>{
    if(looksInterrogative(clause))return false;
    const c=clause.normalize("NFKC").toLowerCase();
    const proof=countFirstObservation(clause,amount,unit);
    if(proof&&proof.rawSubject.toLowerCase()===norm&&proof.writtenUnit.toLowerCase()===u)return false;
    const direct=c.includes(norm);
    const correction=detectQuantityCorrectionSignal(clause)||
      /(?:取消|暫緩|暂缓|刪除|删除|唔|不|冇|沒有|没有|未|無|无)|\b(?:cancel|defer|pause|remove|not|no|without)\b/iu.test(clause);
    // A partial literal reference plus a contradiction can only VETO an
    // older fact. It cannot supply a new amount or select another entity.
    const overlaps=[...fragments].some(part=>c.includes(part));
    return direct||correction&&(overlaps||c.includes(u));
  });
}

function sourceLiteralCountInvalidations(state:ConversationCommerceState,input:CommerceRuntimeInput):CommerceStateEvent[]{
  if(!input.company_id||!input.conversation_id||!input.source_message_id)return [];
  const prior=state.customer_constraints.customer_reported_facts;
  if(!isRecord(prior))return [];
  const next={...prior};
  let changed=false;
  for(const [key,row] of Object.entries(prior)){
    if(!isRecord(row)||row.source_count_origin!=="literal_customer_clause"||
      !isRecord(row.value)||typeof row.value.amount!=="number"||
      typeof row.source_subject_text!=="string"||typeof row.source_unit_text!=="string"||
      !isRecord(row.provenance)||row.provenance.source_type!=="customer"||
      row.provenance.company_id!==input.company_id||row.provenance.conversation_id!==input.conversation_id||
      row.provenance.source_message_id===input.source_message_id)continue;
    if(!countObservationConflict(input.text,row.source_subject_text,row.source_unit_text,row.value.amount))continue;
    // Retain source provenance as an unresolved observation, not a current
    // number. This blocks the stale count from both recap and B2 readback.
    next[key]={...row,value:null,source_count_status:"unresolved",
      provenance:{...row.provenance,invalidated_by_source_message_id:input.source_message_id}};
    changed=true;
  }
  return changed?[{type:"SET_CUSTOMER_CONSTRAINT",key:"customer_reported_facts",value:next}]:[];
}

function sourceLiteralCountKey(subject:string,unit:string):string|null{
  const key=subject.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu,"_")+"_"+unit.toLowerCase();
  return key.length<=80&&/^[\p{L}\p{M}_-]+$/u.test(key)&&
    !["__proto__","prototype","constructor"].includes(key)?key:null;
}

const LITERAL_COUNT_MAX_RECORDS=8;
const LITERAL_COUNT_REVISION_TTL=32;

function sourceAttestedUninterpretedCountFacts(previous:ConversationCommerceState,input:CommerceRuntimeInput,
  context?:ContextualSourceContext):CommerceStateEvent[]{
  if(!context||context.company_id!==input.company_id||context.conversation_id!==input.conversation_id||
    context.source_message_id!==input.source_message_id||!Number.isSafeInteger(context.state_revision)||context.state_revision<0)return [];
  if(input.semantic_frame||!input.company_id||!input.conversation_id||!input.source_message_id||
    input.text.length>1600||looksInterrogative(input.text)||
    isHistoricalOrConditionalCustomerCalculationRequest(input.text))return [];
  const clauses=countObservationClauses(input.text);
  if(!clauses.length||clauses.length>8)return [];
  const declarations=new Set(sourceBoundCustomerDeclarationClauses(input.text));
  const candidates=clauses.flatMap((clause,idx)=>{
    if(!declarations.has(clause)||
      /(?:價錢|价钱|價格|价格|售價|售价|庫存|库存|付款|已付|訂單|订单|退款|保養|保修|政策|權益|权益)|\b(?:price|cost|stock|inventory|order|paid|payment|refund|warranty|policy|entitlement|sla)\b/iu.test(clause))return [];
    const token=countFirstLiteralNumber(clause);
    if(!token)return [];
    const unit=clause.slice(token.end).trimStart().match(new RegExp("^("+COUNT_UNIT+")","iu"))?.[0];
    if(!unit)return [];
    const proof=countFirstObservation(clause,token.amount,unit);
    if(!proof)return [];
    const key=sourceLiteralCountKey(proof.rawSubject,proof.writtenUnit);
    return key?[{idx,clause,key,amount:token.amount,...proof}]:[];
  });
  if(candidates.length!==1)return [];
  const m=candidates[0],sub=m.rawSubject.toLowerCase(),unit=m.writtenUnit.toLowerCase();
  if(clauses.some((c,i)=>i!==m.idx&&(c.toLowerCase().includes(sub)||c.toLowerCase().includes(unit))))return [];
  const prior=previous.customer_constraints.customer_reported_facts;
  const facts=isRecord(prior)?prior:{};
  // Never create a parallel fact when the typed writer already owns the
  // same source subject/unit; a colliding or ambiguous key stays unbound.
  const existing=Object.entries(facts).filter(([key,row])=>isRecord(row)&&
    typeof row.source_subject_text==="string"&&row.source_subject_text.toLowerCase()===sub&&
    typeof row.source_unit_text==="string"&&row.source_unit_text.toLowerCase()===unit);
  if(existing.length>1||existing.length===1&&existing[0][0]!==m.key)return [];
  if(Object.prototype.hasOwnProperty.call(facts,m.key)){
    const row=facts[m.key];
    if(!isRecord(row)||row.source_count_origin!=="literal_customer_clause"||
      !(isRecord(row.value)||row.value===null&&row.source_count_status==="unresolved")||
      !isRecord(row.provenance)||row.provenance.source_type!=="customer"||
      row.provenance.company_id!==input.company_id||row.provenance.conversation_id!==input.conversation_id||
      row.provenance.source_message_id===input.source_message_id||
      row.provenance.invalidated_by_source_message_id===input.source_message_id||
      isRecord(row.value)&&row.value.amount===m.amount||!detectQuantityCorrectionSignal(input.text))return [];
  }
  // Retain at most eight raw observations (including invalidated entries).
  // Expired raw records are not general Memory facts. A new valid observation
  // can reclaim an expired slot; do not evict active facts or invent relevance.
  const bounded={...facts};
  for(const [key,row] of Object.entries(bounded)){
    if(key!==m.key&&isRecord(row)&&row.source_count_origin==="literal_customer_clause"&&
      typeof row.source_count_expires_after_revision==="number"&&
      row.source_count_expires_after_revision<context.state_revision+1)delete bounded[key];
  }
  const count=Object.entries(bounded).filter(([key,row])=>key!==m.key&&isRecord(row)&&
    row.source_count_origin==="literal_customer_clause").length;
  if(count>=LITERAL_COUNT_MAX_RECORDS)return [];
  return [{type:"SET_CUSTOMER_CONSTRAINT",key:"customer_reported_facts",value:{...bounded,[m.key]:{
    value:{amount:m.amount,unit:m.writtenUnit},source_text:m.clause,
    source_subject_text:m.rawSubject,source_unit_text:m.writtenUnit,
    source_count_order:"count_first",source_count_origin:"literal_customer_clause",
    source_count_visibility:"exact_recall_only",
    source_count_recorded_revision:context.state_revision+1,
    source_count_expires_after_revision:context.state_revision+1+LITERAL_COUNT_REVISION_TTL,
    provenance:{source_type:"customer",source_message_id:input.source_message_id,
      company_id:input.company_id,conversation_id:input.conversation_id,recorded_at:input.occurred_at??null}
  }}}];
}

function literalLengthObservation(clause:string,amount:number,unit:string){
  if(!/^(?:呎|尺|feet|foot|ft)$/iu.test(unit))return null;
  const matches=[...clause.matchAll(/[0-9]+(?:\.[0-9]+)?/gu)];
  if(matches.length!==1 || Number(matches[0][0])!==amount)return null;
  const start=matches[0].index!, writtenUnit=clause.slice(start+matches[0][0].length).trim();
  const rawSubject=clause.slice(0,start).trim().replace(/(?:就|約|约|about|approximately)\s*$/iu,"").trim();
  return writtenUnit===unit && rawSubject.length>=2 && /\p{L}/u.test(rawSubject)?{rawSubject,writtenUnit}:null;
}

/** A NO_STATE_CHANGE customer fact remains a customer observation only.
 * A semantic reading proposes its key/value, but a single original Visitor
 * clause must independently contain its number, subject and written unit.
 * This is not an entity, merchant price, stock, quote or order authority.
 * There are no industry, room, product or canonical-unit vocabulary tables. */
function sourceAttestedGenericNoStateFacts(
  previous:ConversationCommerceState,input:CommerceRuntimeInput,context?:ContextualSourceContext,
):CommerceStateEvent[]{
  const frame=input.semantic_frame;
  if(!frame || frame.operation!=="NO_STATE_CHANGE" || frame.confidence<0.90 ||
     frame.intent!=="customer_context_update" ||
     frame.ambiguity.is_ambiguous || frame.customer_correction || frame.additive ||
     frame.entities.length>0 || !frame.customer_facts?.length ||
     frame.customer_facts.length>8 || (frame.explicit_negations?.length??0)>0 ||
     !input.company_id || !input.conversation_id || !input.source_message_id ||
     looksInterrogative(input.text) ||
     /\b(?:could|would|should|might|maybe|perhaps|suppose|hypothetical|whether|if)\b|(?:可能|假設|假设|假如|如果|會否|会否)/iu.test(input.text) ||
     isHistoricalOrConditionalCustomerCalculationRequest(input.text))return [];
  const clauses=countObservationClauses(input.text);
  if(!clauses.length || clauses.length>8)return [];
  const existing=previous.customer_constraints.customer_reported_facts;
  const prior=existing && typeof existing==="object" && !Array.isArray(existing)
    ? existing as Record<string,unknown> : {};
  const incoming:Record<string,unknown>={...prior};
  const used=new Set<number>();
  const countFirstProofs:Array<{rawSubject:string;writtenUnit:string}>=[];
  let changed=false;
  for(const fact of frame.customer_facts){
    if(!/^[a-z][a-z0-9_]{0,79}$/i.test(fact.key) ||
       ["__proto__","prototype","constructor"].includes(fact.key) ||
       /(?:^|_)(?:price|stock|inventory|verified|quote|order|payment|paid|refund|entitlement|warranty|policy|sla)(?:_|$)/i.test(fact.key))return [];
    const val=fact.value;
    const obj=val && typeof val==="object" && !Array.isArray(val)?val:null;
    const amount=obj && "amount" in obj && typeof obj.amount==="number"
      ?obj.amount:null;
    const customerUnit=obj && "unit" in obj && typeof obj.unit==="string"
      ?obj.unit.trim():null;
    if(!obj || amount===null || !Number.isFinite(amount) || amount<0 || amount>1000000000 ||
       Object.keys(obj).some(key=>key!=="amount"&&key!=="unit") ||
       !customerUnit || customerUnit.length>40)return [];
    const matches=clauses.flatMap((clause,idx)=>{
      if(used.has(idx))return [];
      const countFirst=countFirstObservation(clause,amount,customerUnit);
      if(countFirst)return [{idx,clause,...countFirst}];
      const numbers=[...clause.matchAll(/(?<!\d)\d+(?:\.\d+)?(?!\d)/gu)];
      if(numbers.length!==1 || Number(numbers[0][0])!==amount)return [];
      const hit=numbers[0],at=hit.index??0;
      const rawSubject=clause.slice(0,at).trim();
      const after=clause.slice(at+hit[0].length).trim();
      const writtenUnit=after.match(/^([\p{L}\p{N}%°²]{1,36})/u)?.[1]??null;
      if(rawSubject.length<2 || !/[\p{L}]/u.test(rawSubject) || !writtenUnit ||
       writtenUnit.toLowerCase()!==customerUnit.toLowerCase())return [];
      return [{idx,clause,rawSubject,writtenUnit,countFirst:false}];
    });
    // Equal numeric values in multiple clauses are NOT proof of which
    // arbitrary customer field owns either amount. Fail closed.
    if(matches.length!==1)return [];
    const m=matches[0];used.add(m.idx);
    if(m.countFirst)countFirstProofs.push(m);
    // Existing effective facts must only change through the original
    // correction + source/revision/CAS contract, never NO_STATE_CHANGE.
    if(Object.prototype.hasOwnProperty.call(prior,fact.key))continue;
    const literalDimension=/^(?:呎|尺|feet|foot|ft)$/iu.test(m.writtenUnit);
    const revision=context?.state_revision;
    if(literalDimension){
      const literal=literalLengthObservation(m.clause,amount,m.writtenUnit);
      if(!literal || revision==null || !Number.isSafeInteger(revision) || revision<0 ||
        context?.company_id!==input.company_id || context.conversation_id!==input.conversation_id || context.source_message_id!==input.source_message_id)return [];
      m.rawSubject=literal.rawSubject;
      for(const [key,row] of Object.entries(incoming)){
        if(isRecord(row) && row.source_count_visibility==="exact_recall_only" && typeof row.source_count_expires_after_revision==="number" && row.source_count_expires_after_revision<revision+1)delete incoming[key];
      }
      if(Object.values(incoming).filter(row=>isRecord(row) && row.source_count_visibility==="exact_recall_only").length>=LITERAL_COUNT_MAX_RECORDS)return [];
    }
    incoming[fact.key]={value:val,source_text:m.clause,
      ...(literalDimension?{source_count_origin:"literal_customer_clause",source_count_visibility:"exact_recall_only",source_count_order:"subject_first",source_count_recorded_revision:revision!+1,source_count_expires_after_revision:revision!+1+LITERAL_COUNT_REVISION_TTL}:{}),
      source_subject_text:m.rawSubject,source_unit_text:m.writtenUnit,
      ...(m.countFirst&&!literalDimension?{source_count_order:"count_first"}:{}),
      provenance:{source_type:"customer",source_message_id:input.source_message_id,
        company_id:input.company_id,conversation_id:input.conversation_id,recorded_at:input.occurred_at??null}};
    changed=true;
  }
  if(!changed)return [];
  // Partial clause acceptance is limited to count-first proofs. Unclaimed
  // clauses must not mention a claimed subject OR unit, so another count,
  // correction or contradictory observation cannot be silently discarded.
  if(used.size!==clauses.length &&
    (countFirstProofs.length!==frame.customer_facts.length ||
     clauses.some((clause,idx)=>!used.has(idx)&&countFirstProofs.some(proof=>
       clause.toLowerCase().includes(proof.rawSubject.toLowerCase())||
       clause.toLowerCase().includes(proof.writtenUnit.toLowerCase())))))return [];
  return [{type:"SET_CUSTOMER_CONSTRAINT",key:"customer_reported_facts",value:incoming}];
}


/** A prior collapsed, customer-owned group must be retired once the customer
 * expressly cancels its named part AND states the still-retained unit count.
 * The original whole-group record becomes historical; no active retained
 * quantity is invented by this legacy-only compatibility projection. */
function sourceBoundLegacyCollapsedCancellation(
  previous:ConversationCommerceState,input:CommerceRuntimeInput,
):CommerceStateEvent[]|null {
  if(input.semantic_frame||isReadOnlyCommerceQuestion(input.text)||
    /[?？]|(?:如果|假設|假设|假如|hypothetical|what if)/iu.test(input.text))return null;
  const active=previous.entities.filter(e=>!["cancelled","deferred","superseded"].includes(e.status));
  if(previous.entities.length!==1||active.length!==1||
    !active[0].entity_id.startsWith("generic:")||
    active[0].provenance.source_type!=="customer"||
    !active[0].provenance.source_message_id)return null;
  const entity=active[0],unit=entity.attributes.unit;
  if(typeof unit!=="string"||!/^[\p{L}\p{N}]{1,12}$/u.test(unit)||
    entity.quantity===null||!Number.isInteger(entity.quantity)||entity.quantity<2||entity.quantity>100)return null;
  const prior=(input.history??[]).find(row=>
    row.id===entity.provenance.source_message_id&&
    ["visitor","user","customer"].includes(row.role));
  if(!prior)return null;
  const original=clean(prior.content),text=clean(input.text);
  if(!/(?:更正|correction|correct)/iu.test(text)||
    !/(?:取消|cancel)/iu.test(text)||
    !/(?:只保留|僅保留|仅保留|keep only|retain only)/iu.test(text))return null;
  const number="([一二兩两三四五六七八九十]|[0-9]{1,4})";
  const sourceCounts=[...original.matchAll(new RegExp(number+"\\s*"+unit,"giu"))]
    .map(m=>countTokenValue(m[1]));
  if(!sourceCounts.includes(entity.quantity))return null;
  const countMatch=text.match(new RegExp("(?:只保留|僅保留|仅保留|keep only|retain only)[^，,。;；]{0,60}?"+number+"\\s*"+unit,"iu"));
  const retained=countMatch?countTokenValue(countMatch[1]):null;
  if(retained===null||retained<1||entity.quantity-retained!==1)return null;
  // Require the unit already recorded for this customer-owned entity.
  // A fixed item-classifier list can cancel a different item by mistake.
  const scope=text.match(new RegExp(
    String.raw`(?:更正|correction|correct)\s*[:：]\s*([^，,。;；:：]{1,32}?)\s*(?:那|嗰|這|这|呢)?\s*` +
      unit +
    String.raw`\s*(?:暫時|暂时)?\s*(?:取消|cancel)`,
    "iu",
  ));
  const cancelled=scope?.[1]?.trim()??"";
  if(cancelled.length<2||!original.includes(cancelled))return null;
  const provenance={source_type:"customer" as const,source_message_id:input.source_message_id,
    recorded_at:input.occurred_at??null};
  return [
    {type:"SET_ENTITY_STATUS",entity_id:entity.entity_id,status:"cancelled",provenance},
    {type:"ADD_CORRECTION",correction:text},
  ];
}

function contextualSourceContext(input: CommerceRuntimeInput, revision: number): ContextualSourceContext {
  return { company_id: input.company_id, conversation_id: input.conversation_id,
    source_message_id: input.source_message_id, state_revision: revision };
}

function hasContextualScopeFactProposal(input: CommerceRuntimeInput): boolean {
  return Boolean(input.semantic_frame?.customer_facts?.some(fact =>
    ["contextual_scope_counts", "contextual_goal", "contextual_scope_facts"].includes(fact.key)));
}

function hasContextualScopeAllocation(input: CommerceRuntimeInput): boolean {
  return Boolean(input.semantic_frame?.entities.some(entity =>
    Object.prototype.hasOwnProperty.call(entity.attributes, "scoped_customer_updates")));
}

/** Scope background uses the existing canonical constraint event and one CAS.
 * The model never supplies owner/source/revision receipts. A correction updates
 * only its named scope, preserving each unrelated fact's original provenance. */
function contextualScopeFactState(previous: ConversationCommerceState,
  input: CommerceRuntimeInput, context: ContextualSourceContext | undefined): ConversationCommerceState {
  const proposal = verifiedCurrentScopeFacts({ text: input.text, semantic_frame: input.semantic_frame,
    state: previous, context });
  if (!proposal || !context) return previous;
  const existingGoal = readSourceBoundContextualGoal(previous, context);
  const goal: SourceBoundContextualGoal = existingGoal?.goal_id === proposal.goal.goal_id
    ? existingGoal : { ...proposal.goal, recorded_revision: context.state_revision + 1 };
  const original = previous.customer_constraints.contextual_scope_facts;
  if (original !== undefined && (!Array.isArray(original) || original.length > 24)) return previous;
  const facts: SourceBoundScopeFact[] = Array.isArray(original) ? structuredClone(original) : [];
  for (const proposed of proposal.facts) {
    const indices = facts.flatMap((fact, index) => fact && fact.goal_id === proposed.goal_id &&
      fact.scope === proposed.scope ? [index] : []);
    if (indices.length > 1) return previous;
    const old = indices.length ? facts[indices[0]] : null;
    // An identical assertion is not a new fact or a reason to relabel old
    // facts with the replay/current source. The RPC remains exactly once.
    if (old && old.count === proposed.count && old.subject_label === proposed.subject_label &&
      old.company_id === context.company_id && old.conversation_id === context.conversation_id &&
      Number.isInteger(old.recorded_revision) && old.recorded_revision > 0 &&
      old.recorded_revision <= context.state_revision) continue;
    const fact = { ...proposed, recorded_revision: context.state_revision + 1 };
    if (indices.length) facts[indices[0]] = fact;
    else facts.push(fact);
  }
  if (facts.length > 24) return previous;
  return reduceCommerceState(previous, [
    { type: "SET_CUSTOMER_CONSTRAINT", key: "contextual_goal", value: goal },
    { type: "SET_CUSTOMER_CONSTRAINT", key: "contextual_scope_facts", value: facts },
    { type: "SET_CONTEXT", intent: "customer_guidance", topic: goal.subject_label },
  ]);
}

/** A goal with no product quantity can be cancelled/paused as a goal. Use the
 * existing exact-subject lifecycle verifier over an ephemeral identity view;
 * that view is never sent to the reducer or written as a Commerce entity. */
function contextualGoalLifecycle(input: CommerceRuntimeInput, previous: ConversationCommerceState,
  context: ContextualSourceContext | undefined): { goal: SourceBoundContextualGoal;
    status: "cancelled" | "deferred" } | null {
  if (!context) return null;
  const goal = readSourceBoundContextualGoal(previous, context), frame = input.semantic_frame;
  if (!goal || !frame || frame.confidence < 0.9 || frame.ambiguity.is_ambiguous ||
    frame.additive || frame.customer_facts?.length || frame.requested_facts.length ||
    !["CANCEL_ITEM", "REMOVE_ITEM", "DEFER"].includes(frame.operation) ||
    !matchesReferenceLabel(input.text, goal.subject_label) ||
    previous.entities.some(entity => entity.attributes.contextual_goal_id === goal.goal_id)) return null;
  if (frame.entities.some(entity => entity.name !== goal.subject_label ||
    (entity.entity_ref && entity.entity_ref !== goal.goal_id)) ||
    frame.referents.some(reference => reference.ref !== goal.goal_id ||
      reference.source !== "persistent_state" || reference.confidence < 0.9)) return null;
  const virtualId = "contextual-item:" + goal.goal_id;
  const view = { ...previous, entities: [...previous.entities, {
    entity_id: virtualId, category: goal.subject_label, quantity: null, status: "researching" as const,
    attributes: { product_name: goal.subject_label }, constraints: {},
    provenance: { source_type: "customer" as const, source_message_id: goal.source_message_id },
  }] };
  const plan = resolveEntityLifecyclePlan(input.text, view);
  const status = frame.operation === "DEFER" ? "deferred" : "cancelled";
  if (plan.kind !== "mutation" || plan.plans.length !== 1 ||
    plan.plans[0].action !== status || plan.plans[0].target_category !== goal.subject_label ||
    (plan.plans[0].target_entity_id && plan.plans[0].target_entity_id !== virtualId)) return null;
  return { goal, status };
}

function contextualGoalStatusState(state: ConversationCommerceState,
  goal: SourceBoundContextualGoal, status: "cancelled" | "deferred" | "superseded",
  context: ContextualSourceContext): ConversationCommerceState {
  return reduceCommerceState(state, [{ type: "SET_CUSTOMER_CONSTRAINT", key: "contextual_goal",
    value: { ...goal, status, status_source_message_id: context.source_message_id,
      status_recorded_revision: context.state_revision + 1 } }]);
}

function contextualUpdateCommitted(decision: ContextualDecision,
  state: ConversationCommerceState, sourceMessageId: string, revision: number): boolean {
  if (decision.route !== "contextual_scoped_update") return false;
  const entity = state.entities.find(value => value.entity_id === decision.entity_id &&
    value.category === decision.topic && !["cancelled", "deferred", "superseded"].includes(value.status));
  if (!entity || entity.provenance.source_type !== "customer" ||
    entity.provenance.source_message_id !== sourceMessageId || !decision.updates.length) return false;
  const rows = entity.attributes.scoped_customer_updates;
  if (!Array.isArray(rows)) return false;
  for (const update of decision.updates) {
    const matches = rows.filter(row => isRecord(row) && row.scope === update.scope &&
      row.attribute === update.attribute);
    if (matches.length !== 1) return false;
    const row = matches[0];
    if (row.action !== update.action || row.value !== update.value ||
      row.group_scope !== update.group_scope || row.group_goal_id !== update.group_goal_id ||
      (update.source_text && (row.source_text !== update.source_text ||
        row.source_message_id !== sourceMessageId || typeof row.source_revision !== "number" || !Number.isInteger(row.source_revision) ||
        row.source_revision < 1 || row.source_revision > revision)) ||
      JSON.stringify(row.scope_count_source ?? null) !== JSON.stringify(update.scope_count_source ?? null)) return false;
  }
  return decision.aggregate_quantity === undefined || entity.quantity === decision.aggregate_quantity;
}

type DimensionWrite = { entity_id: string; key: string; value: unknown; remove: boolean };
const dimensionKeyAxis = (key: string): CommerceDimensionAttribute | null => {
  const match = key.match(/^(?:(?:max|min|excluded)_)?(width|height|depth)(?:_max)?(?:_mm)?$/u);
  return match ? match[1] as CommerceDimensionAttribute : null;
};


// Closed numeric/unit verification only. Semantic axis, bound and speech act
// come from the Reading; a literal measurement alone cannot authorize a write.
function literalDimensionSpans(text: string): { quote: string; index: number; value_mm: number }[] {
  const units: Record<string, number> = {
    mm:1, 毫米:1, cm:10, 厘米:10, 公分:10, m:1000, 米:1000, 公尺:1000,
    inch:25.4, inches:25.4, 吋:25.4, 英寸:25.4, 英吋:25.4,
    ft:304.8, foot:304.8, feet:304.8, 呎:304.8, 英尺:304.8,
  };
  return [...text.matchAll(/(?<![\p{Script=Latin}\p{N}_.+\-−])(\d{1,5}(?:\.\d+)?)\s*(mm\b|cm\b|m\b|inches\b|inch\b|feet\b|foot\b|ft\b|毫米|厘米|公分|公尺|英寸|英吋|英尺|米|吋|呎)/giu)]
    .flatMap(match => {
      const scale = units[match[2].toLowerCase()], value = Number(match[1]);
      return scale && Number.isFinite(value) && value > 0
        ? [{ quote: match[0], index: match.index!, value_mm: Math.round(value * scale * 1000) / 1000 }]
        : [];
    });
}
function literalDimensionValue(text: string): number | null {
  const spans = literalDimensionSpans(text);
  return spans.length === 1 && spans[0].index === 0 && spans[0].quote === text ? spans[0].value_mm : null;
}
function dimensionBound(key: string): "maximum" | "minimum" | "excluded" | "exact" | null {
  if (/^(?:max_(?:width|height|depth)|(?:width|height|depth)_max)(?:_mm)?$/u.test(key)) return "maximum";
  if (/^min_(?:width|height|depth)(?:_mm)?$/u.test(key)) return "minimum";
  if (/^excluded_(?:width|height|depth)(?:_mm)?$/u.test(key)) return "excluded";
  return /^(?:width|height|depth)(?:_mm)?$/u.test(key) ? "exact" : null;
}

/** A complete, separately quoted customer dimension statement may coexist
 * with one independently sourced merchant question. Only the existing typed
 * dimension writer owns the statement; the entire original turn remains the
 * authority for validation and the subsequent KB request. No phrase supplies
 * the operation or measurement. Other compound shapes retain fail-closed
 * behavior rather than guessing a partial write.
 */
function sourceBoundMixedDimensionStatement(input: CommerceRuntimeInput): string | null {
  const frame = input.semantic_frame;
  if (!frame || frame.confidence < 0.9 || frame.ambiguity.is_ambiguous ||
      !["ADD_ITEM", "UPDATE_ITEM"].includes(frame.operation) ||
      frame.additive || frame.customer_correction || frame.explicit_negations.length ||
      frame.customer_facts?.length || frame.entities.length !== 1 ||
      [frame.transaction_state, frame.payment_state, frame.booking_state, frame.fulfillment_state]
        .some(value => !["none", "unknown"].includes(value))) return null;
  const item = frame.entities[0], proofs = item.attributes.dimension_source_proofs;
  const entries = Object.entries(item.constraints);
  if (item.quantity !== null || Object.keys(item.attributes).some(key => key !== "dimension_source_proofs") ||
      !entries.length || !isRecord(proofs)) return null;
  const normalize = (value: string) => value.normalize("NFKC").replace(/\s+/gu, " ").trim();
  const clauses: string[] = [];
  for (const [key,value] of entries) {
    const proof = proofs[key];
    if (!dimensionKeyAxis(key) || typeof value !== "number" || !Number.isFinite(value) || value <= 0 ||
        !isRecord(proof) || proof.status !== "current_affirmative" || typeof proof.clause !== "string") return null;
    clauses.push(normalize(proof.clause));
  }
  const statement = clauses[0];
  if (!statement || clauses.some(clause => clause !== statement) ||
      looksInterrogative(statement) || !/[.!;。！；]$/u.test(statement) ||
      item.confidence < 0.9 || !matchesReferenceLabel(statement, item.name) ||
      [item.model, item.sku].some(label => label && !matchesReferenceLabel(statement, label))) return null;
  const demands = frame.demands ?? [];
  const merchant = demands.filter(demand => ["product","policy"].includes(demand.source_type) && demand.requested_facts.length > 0);
  if (merchant.length !== 1 || demands.some(demand => demand.ambiguity.is_ambiguous ||
      demand.customer_correction || demand.explicit_negations.length)) return null;
  const question = normalize(merchant[0].source_quote ?? "");
  if (!question || !looksInterrogative(question) || !/[?？]$/u.test(question) ||
      demands.some(demand => demand !== merchant[0] &&
        !(demand.source_type === "general" && !demand.requested_facts.length &&
          normalize(demand.source_quote ?? "") === statement))) return null;
  const text = normalize(input.text);
  // Exact complete clauses, in either order. No hidden prefix, omitted
  // negation, overlapping question fragment or unaccounted source text.
  if (![statement + " " + question, statement + question,
        question + " " + statement, question + statement].includes(text)) return null;
  return statement;
}

/** Validate proposed dimensions at the complete reduction boundary. A model
 * key, an old message or a copied hint cannot supply the customer's dimension.
 * These technical axis/unit checks corroborate an accepted Reading; they never
 * infer a mutation operation or an industry from prose. */
function sourceBoundDimensionReduction(previous: ConversationCommerceState,
  next: ConversationCommerceState, input: CommerceRuntimeInput, guidanceContextOnly = false): boolean {
  const changed: DimensionWrite[] = [];
  for (const entity of next.entities) {
    const old = previous.entities.find(value => value.entity_id === entity.entity_id);
    for (const key of new Set([...Object.keys(old?.constraints ?? {}), ...Object.keys(entity.constraints)])) {
      if (dimensionKeyAxis(key) && JSON.stringify(old?.constraints[key]) !== JSON.stringify(entity.constraints[key]))
        changed.push({ entity_id: entity.entity_id, key, value: entity.constraints[key],
          remove: !Object.prototype.hasOwnProperty.call(entity.constraints, key) });
    }
  }
  const frame = input.semantic_frame;
  const proposals = frame?.entities.flatMap(item => Object.entries(item.constraints)
    .filter(([key]) => dimensionKeyAxis(key)).map(([key, value]) => ({ item, key, value }))) ?? [];
  if (!changed.length && !proposals.length) return !frame?.entities.some(item => Object.hasOwn(item.attributes, "dimension_source_proofs"));
  // A legacy word/hint-derived dimension event is not an accepted Reading.
  if (!proposals.length) return false;
  if (!frame || frame.confidence < 0.9 || frame.ambiguity.is_ambiguous || frame.additive ||
    !(guidanceContextOnly ? frame.operation === "ASK_FACT" : ["ADD_ITEM", "UPDATE_ITEM"].includes(frame.operation)) ||
    ![input.company_id, input.conversation_id, input.source_message_id].every(value => value.trim()) ||
    [frame.transaction_state, frame.payment_state, frame.booking_state, frame.fulfillment_state]
      .some(value => !["none", "unknown"].includes(value)) ||
    (!guidanceContextOnly && looksInterrogative(input.text) && !sourceBoundMixedDimensionStatement(input)) || /(?:\bif\b|\bwhen\b|hypothetic|假如|如果|假設|假设)/iu.test(input.text)) return false;
  const mixedDimensionStatement = sourceBoundMixedDimensionStatement(input);
  if (mixedDimensionStatement && JSON.stringify(b2JourneyTransactionBoundary(previous)) !==
      JSON.stringify(b2JourneyTransactionBoundary(next))) return false;
  if (guidanceContextOnly && (changed.length || frame.customer_correction || frame.explicit_negations.length ||
    frame.entities.some(item => item.quantity !== null) ||
    JSON.stringify(previous.entities) !== JSON.stringify(next.entities) ||
    JSON.stringify(b2JourneyTransactionBoundary(previous)) !== JSON.stringify(b2JourneyTransactionBoundary(next)))) return false;
  const text = input.text.normalize("NFKC").replace(/\s+/gu, " ").trim();
  if (!text || text.length > 2400) return false;
  const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase();
  const owned = (entity: ConversationCommerceState["entities"][number]) =>
    entity.provenance.source_type === "customer" &&
    typeof entity.provenance.source_message_id === "string" && !!entity.provenance.source_message_id.trim() &&
    !["cancelled", "deferred", "superseded"].includes(entity.status);
  const resolveRef = (ref: string) => previous.entities.filter(entity => entity.entity_id === ref ||
    sourceOwnedSubjectLabels(entity).some(label => normalize(label) === normalize(ref)));
  const targets = new Map<string, string[]>();
  const proposalWrites: (DimensionWrite & { proof: unknown })[] = [];
  for (const item of frame.entities) {
    const keys = Object.keys(item.constraints).filter(key => dimensionKeyAxis(key));
    const proofs = item.attributes.dimension_source_proofs;
    if (keys.length ? !isRecord(proofs) || Object.keys(proofs).length !== keys.length || keys.some(key => !Object.hasOwn(proofs, key))
      : proofs !== undefined) return false;
  }
  for (const { item, key, value } of proposals) {
    if (item.confidence < 0.9 || !item.name.trim() || !matchesReferenceLabel(text, item.name)) return false;
    const refs = resolveRef(item.entity_ref ?? "");
    const named = previous.entities.filter(entity => sourceOwnedSubjectLabels(entity)
      .some(label => normalize(label) === normalize(item.name)));
    let target: ConversationCommerceState["entities"][number] | undefined;
    let contextValue = value;
    if (guidanceContextOnly && isRecord(value)) {
      if (Object.keys(value).length !== 2 || typeof value.amount !== "number" || !Number.isFinite(value.amount) ||
        value.amount <= 0 || typeof value.unit !== "string") return false;
      const measurement = literalDimensionValue(`${value.amount}${value.unit}`);
      if (measurement === null) return false;
      contextValue = measurement;
    }
    if (refs.length || named.length) {
      if (refs.length !== 1 || named.length !== 1 || refs[0].entity_id !== named[0].entity_id || !owned(refs[0])) return false;
      target = refs[0];
    } else {
      if (guidanceContextOnly) {
        // This temporary identity selects source spans only. It is never a
        // reducer entity, a quantity or a persisted dimension constraint.
        const id = item.entity_ref || item.name;
        targets.set(id, [normalize(item.name)]);
        proposalWrites.push({ entity_id: id, key, value: contextValue, remove: false,
          proof: (item.attributes.dimension_source_proofs as Record<string, unknown>)[key] });
        continue;
      }
      if (frame.operation !== "ADD_ITEM") return false;
      const created = next.entities.filter(entity => !previous.entities.some(old => old.entity_id === entity.entity_id) &&
        normalize(String(entity.attributes.product_name ?? "")) === normalize(item.name));
      if (created.length !== 1 || !owned(created[0])) return false;
      target = created[0];
    }
    targets.set(target.entity_id, [...new Set([...sourceOwnedSubjectLabels(target), normalize(item.name)])]);
    proposalWrites.push({ entity_id: target.entity_id, key, value: contextValue, remove: false,
      proof: (item.attributes.dimension_source_proofs as Record<string, unknown>)[key] });
  }
  for (const change of changed) {
    const current = next.entities.find(entity => entity.entity_id === change.entity_id);
    const old = previous.entities.find(entity => entity.entity_id === change.entity_id);
    if (!current || !owned(current) || current.provenance.source_message_id !== input.source_message_id ||
      (old && !owned(old))) return false;
    if (!targets.has(change.entity_id)) {
      // The existing sparse UPDATE_ITEM contract has no entity proposal. Its
      // exact current customer name and unique persisted reference still bind.
      if (proposals.length || !old || frame.operation !== "UPDATE_ITEM" || frame.entities.length) return false;
      const refs = frame.referents.filter(ref => ref.confidence >= 0.9 &&
        ["persistent_state", "prior_turn"].includes(ref.source));
      if (refs.length !== 1 || resolveRef(refs[0].ref).length !== 1 ||
        resolveRef(refs[0].ref)[0].entity_id !== old.entity_id) return false;
      targets.set(old.entity_id, sourceOwnedSubjectLabels(old));
    }
  }
  if (!targets.size) return false;
  const permittedRef = (ref: string) => {
    const existing = resolveRef(ref);
    if (existing.length) return existing.length === 1 && targets.has(existing[0].entity_id);
    return [...targets].some(([id, labels]) => id === ref || labels.some(label => normalize(label) === normalize(ref)));
  };
  if (frame.referents.some(ref => ref.confidence < 0.9 || !permittedRef(ref.ref) ||
    guidanceContextOnly && ["persistent_state", "prior_turn"].includes(ref.source) && resolveRef(ref.ref).length !== 1)) return false;
  for (const demand of frame.demands ?? []) {
    const quote = demand.source_quote?.normalize("NFKC").replace(/\s+/gu, " ").trim();
    // A lookup classification is neither evidence for nor a veto of the
    // independently attested customer statement in this same source quote.
    if (!quote || !text.includes(quote) || demand.ambiguity.is_ambiguous ||
      demand.subject_refs.some(ref => !permittedRef(ref))) return false;
  }
  // A verified dimension cannot incidentally create a shadow item or revise a
  // sibling. Non-entity customer facts still pass through the original reducer.
  for (const entity of next.entities) {
    const old = previous.entities.find(value => value.entity_id === entity.entity_id);
    if (!targets.has(entity.entity_id) && JSON.stringify(entity) !== JSON.stringify(old)) return false;
    if (targets.has(entity.entity_id) && old && (entity.quantity !== old.quantity || entity.status !== old.status)) return false;
    if (mixedDimensionStatement && targets.has(entity.entity_id)) {
      if (!old && (entity.quantity !== null || entity.status !== "tentative")) return false;
      if (old) {
        const { constraints: _priorConstraints, provenance: _priorProvenance, ...priorIdentity } = old;
        const { constraints: _nextConstraints, provenance: _nextProvenance, ...nextIdentity } = entity;
        if (JSON.stringify(priorIdentity) !== JSON.stringify(nextIdentity)) return false;
      }
    }
  }
  // Every actual change must belong to an independently verified Reading.
  // Extra lexical candidates, copied hints and implicit removals fail closed.
  if (changed.some(change => change.remove || !proposalWrites.some(write =>
    write.entity_id === change.entity_id && write.key === change.key && write.value === change.value))) return false;
  const occupied = new Set<number>();
  const keys = new Set<string>();
  const uniqueIndex = (source: string, quote: string): number => {
    const i = source.indexOf(quote);
    return i >= 0 && source.indexOf(quote, i + 1) < 0 ? i : -1;
  };
  for (const write of proposalWrites) {
    const identity = write.entity_id + "\0" + write.key;
    if (keys.has(identity)) return false;
    keys.add(identity);
    const axis = dimensionKeyAxis(write.key), bound = dimensionBound(write.key), proof = write.proof;
    // Preserve the supported canonical maximum/fit contract. Never translate
    // a lower bound into a maximum; unsupported comparisons clarify.
    const withdrawal = write.value === null;
    if (!axis || !bound || bound === "minimum" || !isRecord(proof) ||
      !Object.keys(proof).every(key => ["axis","bound","status","clause","measurement","prior_measurement"].includes(key)) ||
      proof.axis !== axis || proof.bound !== bound ||
      proof.status !== (withdrawal ? "withdrawn" : "current_affirmative") ||
      typeof proof.clause !== "string") return false;
    if (withdrawal) {
      // The old bound comes only from the same-owner committed snapshot.
      // The Reading proposes the field to withdraw, never an unstated old number.
      // A withdrawal cannot be retried across a changed CAS snapshot.
      if (guidanceContextOnly || frame.operation !== "UPDATE_ITEM" || !frame.customer_correction ||
        frame.explicit_negations.length || frame.customer_facts?.length ||
        (frame.demands ?? []).some(demand => demand.explicit_negations.length) ||
        frame.entities.some(item => item.quantity !== null || Object.keys(item.attributes).some(key => key !== "dimension_source_proofs") ||
          Object.keys(item.constraints).some(key => !dimensionKeyAxis(key))) ||
        (proof.measurement !== undefined && proof.measurement !== null)) return false;
      const old = previous.entities.find(entity => entity.entity_id === write.entity_id);
      const oldValue = old?.constraints[write.key];
      if (!old || !owned(old) || typeof oldValue !== "number" ||
        !Number.isFinite(oldValue) || oldValue <= 0 ||
        JSON.stringify(b2JourneyTransactionBoundary(previous)) !== JSON.stringify(b2JourneyTransactionBoundary(next))) return false;
    } else if (typeof proof.measurement !== "string" || typeof write.value !== "number" ||
      !Number.isFinite(write.value) || write.value <= 0) return false;
    const clause = proof.clause.normalize("NFKC").replace(/\s+/gu, " ").trim();
    if (!clause || clause.length > 300) return false;
    const at = uniqueIndex(text, clause);
    const labels = targets.get(write.entity_id) ?? [];
    if (at < 0 || !labels.some(label => matchesReferenceLabel(clause, label)) ||
      previous.entities.some(entity => entity.entity_id !== write.entity_id && sourceOwnedSubjectLabels(entity)
        .some(label => matchesReferenceLabel(clause, label)))) return false;
    const local = literalDimensionSpans(clause);
    if (withdrawal) {
      // No current number is invented when the customer withdraws a bound.
      // If they quote its old number, prove that literal against the stored
      // value; otherwise the clause must not contain another measurement.
      if (proof.prior_measurement !== undefined && proof.prior_measurement !== null) {
        if (typeof proof.prior_measurement !== "string") return false;
        const oldQuote = proof.prior_measurement.normalize("NFKC").replace(/\s+/gu," ").trim();
        const oldSpans = local.filter(span => span.quote === oldQuote);
        if (oldSpans.length !== 1 || oldSpans[0].value_mm !== previous.entities.find(entity => entity.entity_id === write.entity_id)?.constraints[write.key] ||
          occupied.has(at + oldSpans[0].index)) return false;
        occupied.add(at + oldSpans[0].index);
      }
      // Keep the same explicit-axis contradiction veto used for new values.
      // A model supplies the withdrawal intent; no new positive phrase list.
      const axes = [...clause.matchAll(/\b(?:width|wide|wider|height|high|higher|tall|taller|depth|deep|deeper)\b|闊度?|寬度?|宽度?|高度?|深度?/giu)];
      const explicitAxes = new Set(axes.map(token => /(?:width|wide|闊|寬|宽)/iu.test(token[0]) ? "width" :
        /(?:height|high|tall|高)/iu.test(token[0]) ? "height" : "depth"));
      if (explicitAxes.size === 1 && !explicitAxes.has(axis)) return false;
      if (local.some(span => !occupied.has(at + span.index))) return false;
      const committed = next.entities.find(entity => entity.entity_id === write.entity_id);
      const prior = previous.entities.find(entity => entity.entity_id === write.entity_id);
      if (!committed || !prior || committed.constraints[write.key] !== null) return false;
      const { constraints: _oldConstraints, provenance: _oldProvenance, ...oldIdentity } = prior;
      const { constraints: _newConstraints, provenance: _newProvenance, ...newIdentity } = committed;
      if (JSON.stringify(oldIdentity) !== JSON.stringify(newIdentity)) return false;
      // This is an ephemeral candidate null. It is converted to a deletion
      // by the same checked reducer boundary below, never persisted as null.
      continue;
    }
    const measurement = (proof.measurement as string).normalize("NFKC").replace(/\s+/gu, " ").trim();
    if (!measurement) return false;
    const matching = local.filter(span => span.quote === measurement);
    if (matching.length !== 1 || matching[0].value_mm !== write.value) return false;
    const current = matching[0], absolute = at + current.index;
    if (occupied.has(absolute)) return false;
    occupied.add(absolute);
    // Existing explicit axis recognition is a negative contradiction veto only.
    // Absence of a known word or a multi-axis clause supplies no semantic veto.
    const axes = [...clause.matchAll(/\b(?:width|wide|wider|height|high|higher|tall|taller|depth|deep|deeper)\b|闊度?|寬度?|宽度?|高度?|深度?/giu)];
    const axisOf = (token: string) => /(?:width|wide|闊|寬|宽)/iu.test(token) ? "width" :
      /(?:height|high|tall|高)/iu.test(token) ? "height" : "depth";
    const explicitAxes = new Set(axes.map(token => axisOf(token[0])));
    if (explicitAxes.size === 1 && !explicitAxes.has(axis)) return false;
    // Retained explicit-denial safeguards are negative only, never a source
    // of the axis, comparator, subject or value.
    if (/(?:\b(?:not|never|no longer)\s+(?:required|necessary|needed|a requirement|a limit)|\b(?:need not|do(?:es)? not need|don't need|doesn't need|do(?:es)? not have to|don't have to|doesn't have to|previously|formerly|used to|last time|historically)\b|無需|无需|毋須|唔需要|不需要|不用|唔使|不再|之前|以前|上次|曾經|曾经)/iu.test(clause)) return false;
    const previousSpan = local.filter(span => span.index < current.index).at(-1);
    let prefix = clause.slice(previousSpan ? previousSpan.index + previousSpan.quote.length : 0, current.index);
    // Old comparative exception narrows the negative veto only. The Reading,
    // not this pattern, supplies the bound.
    const comparative = prefix.match(/\b(?:no|not)\s+(?:wider|higher|taller|deeper)\s+than\s*$/iu);
    if (comparative) prefix = prefix.slice(0, comparative.index);
    if (/(?:\bnot\b(?!\s+more\s+than)|\bnever\b|不是|唔係|並非|并非|唔好改|不要改)/iu.test(prefix)) return false;
    if (proof.prior_measurement !== undefined && proof.prior_measurement !== null) {
      if (!frame.customer_correction || typeof proof.prior_measurement !== "string") return false;
      const oldQuote = proof.prior_measurement.normalize("NFKC").replace(/\s+/gu, " ").trim();
      const oldSpans = local.filter(span => span.quote === oldQuote);
      const old = previous.entities.find(entity => entity.entity_id === write.entity_id)?.constraints[write.key];
      if (oldSpans.length !== 1 || oldSpans[0].value_mm !== old ||
        occupied.has(at + oldSpans[0].index)) return false;
      occupied.add(at + oldSpans[0].index);
    }
    if (!guidanceContextOnly) {
      const committed = next.entities.find(entity => entity.entity_id === write.entity_id);
      if (!committed || committed.constraints[write.key] !== write.value) return false;
    }
  }
  // No partial interpretation may silently discard another literal dimension.
  // Several independently bound measurements are accepted.
  if (literalDimensionSpans(text).some(span => !occupied.has(span.index))) return false;
  return true;
}

/** A raw scalar fallback cannot contradict already committed per-scope
 * quantities. Partial row updates may leave an explicitly unreconfirmed total;
 * changing the aggregate itself requires the complete current allocation. */
function scopedQuantityReductionConsistent(previous: ConversationCommerceState, next: ConversationCommerceState): boolean {
  for (const old of previous.entities) {
    const entity = next.entities.find(value => value.entity_id === old.entity_id);
    if (!entity || entity.quantity === old.quantity || !Array.isArray(old.attributes.scoped_customer_updates)) continue;
    if (!old.attributes.scoped_customer_updates.some(row => isRecord(row) && row.attribute === "quantity")) continue;
    const rows = entity.attributes.scoped_customer_updates;
    if (!Array.isArray(rows) || !rows.length || rows.some(row => !isRecord(row) || row.attribute !== "quantity" ||
      typeof row.value !== "number" || !Number.isInteger(row.value) || row.value < 0)) return false;
    if (rows.reduce((sum, row) => sum + row.value, 0) !== entity.quantity) return false;
  }
  return true;
}

/** The mixed turn has a single typed dimension owner. Use the existing
 * semantic adapter/reducer, not unrelated history or lexical hint candidates.
 * This only proposes a state; sourceBoundDimensionReduction still verifies
 * the complete original source, every value, exact owner and transaction
 * boundary before the existing CAS writer is allowed to commit it. Recompute
 * the target from the snapshot supplied to this reduction, including retry. */
function mixedDimensionCandidate(previous: ConversationCommerceState,
  input: CommerceRuntimeInput, frame: CommerceSemanticFrame): ConversationCommerceState {
  const item = frame.entities[0];
  const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase();
  const named = previous.entities.filter(entity => sourceOwnedSubjectLabels(entity)
    .some(label => normalize(label) === normalize(item.name)));
  const referenced = previous.entities.filter(entity => entity.entity_id === item.entity_ref ||
    sourceOwnedSubjectLabels(entity).some(label => normalize(label) === normalize(item.entity_ref)));
  let scopedHints = semanticFrameToEntityHints(frame);
  if (named.length || referenced.length) {
    if (frame.operation !== "UPDATE_ITEM" || named.length !== 1 || referenced.length !== 1 ||
        named[0].entity_id !== referenced[0].entity_id) return previous;
    const target = named[0];
    scopedHints = [{ entity_id: target.entity_id, category: target.category,
      model: target.model, aliases: [item.name, item.entity_ref] }];
  } else if (frame.operation !== "ADD_ITEM" || scopedHints.length !== 1 ||
    previous.entities.some(entity => entity.entity_id === scopedHints[0].entity_id)) return previous;
  return reduceCommerceState(previous, semanticFrameToStateEvents(
    frame, previous, scopedHints, input.source_message_id, input.occurred_at ?? null,
  ));
}


/** Build the allowed ADD state projection before CAS. Never feed unproven
 * background facts into a generic semantic-event or quantity writer. */
function f4ContextCandidateState(previous:ConversationCommerceState,input:CommerceRuntimeInput,
  addition:F4ContextAddition,original?:CommerceRuntimeInput):ConversationCommerceState|null {
  const frame=input.semantic_frame;
  if(!frame||(!isF4PureAddBackgroundFrame(frame)&&!isEvidenceOnlyCustomerFactUpdate(frame))||addition.bindings.length!==frame.entities.length)return null;
  if(addition.bindings.some(b=>b.previous&&b.previous.attributes.unit!==b.unit)&&
    sourceBoundQuantityUnit(input,previous)===null)return null;
  const allFacts=frame.customer_facts??[],proof=addition.f4_context_proof;
  if(new Set(allFacts.map(f=>f.key)).size!==allFacts.length)return null;
  const ids=[...proof.admitted_fact_indices,...proof.unproven_fact_indices];
  if(ids.length!==allFacts.length||new Set(ids).size!==allFacts.length||
    ids.some(i=>!Number.isInteger(i)||i<0||i>=allFacts.length))return null;
  const events=[...addition.events];
  const missing=addition.bindings.filter(b=>b.quantity===null&&!b.previous&&
    !events.some(e=>e.type==="ENSURE_ENTITY"&&e.entity.entity_id===b.entity_id));
  if(missing.length){
    const projected={...frame,entities:missing.map(b=>b.proposed),customer_facts:[]};
    const expected=new Set(missing.map(b=>b.entity_id));
    const names=semanticFrameToStateEvents(projected,previous,semanticFrameToEntityHints(projected),
      input.source_message_id,input.occurred_at??null).filter(e=>e.type==="ENSURE_ENTITY"&&expected.has(e.entity.entity_id));
    if(names.length!==missing.length||new Set(names.map(e=>e.type==="ENSURE_ENTITY"?e.entity.entity_id:"")).size!==missing.length)return null;
    events.push(...names);
  }
  const admitted=proof.admitted_fact_indices.map(i=>allFacts[i]);
  if(admitted.length){
    const literalKeys=new Set<string>();
    for(const fact of admitted){
      const literal=/[^\x00-\x7f]/u.test(fact.key);
      const originalFact=original?.semantic_frame?.customer_facts?.[allFacts.indexOf(fact)];
      const repaired=isEvidenceOnlyCustomerFactUpdate(original?.semantic_frame)&&!!originalFact&&originalFact.key!==fact.key;
      if(!literal&&!repaired)continue;
      if(!isEvidenceOnlyCustomerFactUpdate(frame))return null;
      const matches=literal?sourceLiteralCustomerFactRecordMatches:sourceCanonicalCustomerFactRecordMatches;
      if(!matches(input.text,fact.key,fact.value,g2ValueClauseVeto))return null;
      const prior=previous.customer_constraints.customer_reported_facts;
      if(isRecord(prior)&&Object.hasOwn(prior,fact.key)){
        const old=prior[fact.key],sid=sourceLiteralPriorFactId(previous,input,original);
        const rows=input.history?.filter(row=>row.id===sid&&row.role==="visitor")??[];
        if(!sid||rows.length!==1||!isRecord(old)||
          !matches(rows[0].content,fact.key,old.value,g2ValueClauseVeto))return null;
      }
      if(literal)literalKeys.add(fact.key);
    }
    const factEvents=semanticFrameToStateEvents({...frame,entities:[],customer_facts:admitted},
      previous,[],input.source_message_id,input.occurred_at??null,literalKeys)
      .filter(e=>e.type==="SET_CUSTOMER_CONSTRAINT"&&e.key==="customer_reported_facts");
    if(factEvents.length!==1)return null;
    events.push(...factEvents);
  }
  const next=reduceCommerceState(previous,events);
  // The generic adapter merges nested objects. A merged extra leaf would
  // borrow this turn's provenance without an exact source proof. Do not
  // overwrite unrelated retained leaves or promote them to a new source.
  const factRows=next.customer_constraints.customer_reported_facts as Record<string,{value:unknown;provenance?:{source_type?:string;source_message_id?:string}}>|undefined;
  if(admitted.some(f=>!factRows||!Object.hasOwn(factRows,f.key)||
    factRows[f.key].provenance?.source_type!=="customer"||
    factRows[f.key].provenance?.source_message_id!==input.source_message_id||
    canonicalF4State(factRows[f.key].value)!==canonicalF4State(f.value)))return null;
  return next;
}
function canonicalF4State(value:unknown):string {
  return JSON.stringify(value,(_key,v)=>v&&typeof v==="object"&&!Array.isArray(v)?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}


function f4PlanReceipt(original:CommerceRuntimeInput,revision:number,plan:NonNullable<ReturnType<typeof f4BackgroundAddition>>):string {
  return canonicalF4State({
    company_id:original.company_id,conversation_id:original.conversation_id,source_message_id:original.source_message_id,
    previous_revision:revision,source:original.text,projected_source:plan.input.text,
    semantic_frame:plan.input.semantic_frame,proof:plan.addition.f4_context_proof,events:plan.addition.events,
    bindings:plan.addition.bindings.map(b=>({entity_id:b.entity_id,quantity:b.quantity,unit:b.unit,token:b.token,evidence:b.evidence})),
    merchant_quotes:plan.merchant_quotes
  });
}

function sourceBoundTurnReduction(previous: ConversationCommerceState, input: CommerceRuntimeInput,
  hints: CommerceTurnEntityHint[], sourceContext?: ContextualSourceContext): { state: ConversationCommerceState; rejected: boolean; dimension_rejected?: boolean; f4_plan_receipt?:string } {
  const frame = input.semantic_frame;
  if(isReadingMixedQuantityRevision(frame)){
    const checked=readingQuantityStateEvents(input,previous,sourceContext?.state_revision??0);
    const quantity=sourceBoundQuantityUnit(input,previous);
    // Do not let a rejected structured quantity fall back to a legacy writer.
    // The existing exact named quantity verifier also binds the count to its
    // own clause, not a different subject or a residual attribute.
    if(checked?.kind!=='handled'||checked.bindings.length!==1||!quantity||
       checked.bindings[0].entity_id!==quantity.entity_id||checked.bindings[0].quantity!==quantity.quantity||
       checked.bindings[0].unit!==quantity.unit||hasProtectedTransactionLifecycle(previous.conversion))
      return {state:previous,rejected:true};
  }
  if(hasScopedAreaProposal(frame)){
    const receipt=verifiedScopedAreaProposal({state:previous,context:sourceContext,text:input.text,frame,history:input.history});
    return receipt?{state:reduceCommerceState(previous,[{type:"SET_CUSTOMER_CONSTRAINT",key:SCOPED_AREA_KEY,value:receipt}]),rejected:false}:{state:previous,rejected:true};
  }
  if(hasPairedSiteProposal(frame)){
    const receipt=verifiedPairedSiteProposal({state:previous,context:sourceContext,text:input.text,frame,history:input.history});
    return receipt?{state:reduceCommerceState(previous,[{type:"SET_CUSTOMER_CONSTRAINT",key:PAIRED_SITE_KEY,value:receipt}]),rejected:false}:{state:previous,rejected:true};
  }
  // A pure professional safety question is not a customer state mutation.
  // Keep the existing response authority/KB routing and all explicit, mixed
  // source-bound updates. In particular do not let the generic context/hint
  // reducers turn a single advisory question into a commerce revision.
  if (frame && ["ASK_FACT", "NO_STATE_CHANGE"].includes(frame.operation) &&
      frame.confidence >= 0.72 && !frame.ambiguity.is_ambiguous &&
      !frame.customer_correction && !frame.additive && !frame.customer_facts?.length &&
      [frame.transaction_state, frame.payment_state, frame.booking_state, frame.fulfillment_state]
        .every(value => ["none", "unknown"].includes(value)) &&
      !input.trusted_product_topic_focus &&
      isReadOnlyCommerceQuestion(input.text, frame) && looksInterrogative(input.text) &&
      splitCustomerOperationClauses(input.text).length === 1 &&
      !establishesDurableProductResearch(input.text) &&
      resolveBoundLifecyclePlan(input, previous).kind === "none" &&
      frame.entities.every(entity => entity.quantity === null &&
        Object.keys(entity.attributes).length === 0 && Object.keys(entity.constraints).length === 0) &&
      (frame.demands ?? []).every(demand => demand.source_type === "general" &&
        !demand.ambiguity.is_ambiguous && !demand.customer_correction &&
        Object.keys(demand.constraints).length === 0) &&
      requiresProfessionalSiteCheck(input.text)) {
    return { state: previous, rejected: false };
  }
  const guidance = frame?.operation === "ASK_FACT" && frame.entities.some(item =>
    Object.keys(item.constraints).some(key => dimensionKeyAxis(key)))
    ? resolveContextualTurn(input, previous, sourceContext) : null;
  const guidanceContextOnly = guidance?.route === "product_guidance" && guidance.requires_generated_guidance === true;
  // The existing source-bound advice consumer accepted requirements for a
  // generated comparison. Its dimension context must not enter the generic
  // purchase/hint parser and materialize default or duplicate entities.
  // All proposed dimensions are still independently checked below, and an
  // invalid proposal rejects these context/fact events together as one turn.
  const factEvidenceUpdate=frame?.operation==="UPDATE_ITEM"&&semanticFactEvidencePresence(frame)!=="absent";
  const f4Scoped=isF4AddBackgroundFrame(frame)||factEvidenceUpdate;
  const f4Addition=f4Scoped?f4BackgroundAddition(input,previous,sourceContext?.state_revision??0):null;
  // Unproved residual must not enter an authoritative write. The original
  // downstream clarification/merchant/transaction handling is not suppressed.
  if(f4Scoped&&!f4Addition){
    const pure=sourceBoundPureRequirementEnvelope(input.text,frame,"numeric");
    return {state:previous,rejected:factEvidenceUpdate||pure&&!f4ExplicitArithmeticRequest(input.text)};
  }
  const f4Candidate=f4Addition?f4ContextCandidateState(previous,f4Addition.input,f4Addition.addition,input):null;
  if(f4Scoped&&!f4Candidate)return {state:previous,rejected:true};
  const mixedStatement = sourceBoundMixedDimensionStatement(input);
  const candidate = f4Candidate??(mixedStatement && frame ? mixedDimensionCandidate(previous, input, frame)
    : guidanceContextOnly ? reduceCommerceState(previous, [
    { type: "SET_CONTEXT", language: input.language, intent: "customer_guidance", topic: guidance.topic },
    ...sourceBoundMixedCustomerFactEvents(frame, previous, input.text, input.source_message_id, input.occurred_at ?? null),
  ]) : reduceTurnCandidate(previous, input, hints, sourceContext));
  const dimensionAccepted = sourceBoundDimensionReduction(previous, candidate, input, guidanceContextOnly);
  const quantityAccepted = scopedQuantityReductionConsistent(previous, candidate);
  if (!dimensionAccepted || !quantityAccepted) return { state: previous, rejected: true,
    dimension_rejected: !dimensionAccepted && quantityAccepted && Boolean(frame?.entities.some(item =>
      Object.keys(item.constraints).some(key => dimensionKeyAxis(key)))) };
  const removals: CommerceStateEvent[] = [];
  for (const entity of candidate.entities) {
    const old = previous.entities.find(value => value.entity_id === entity.entity_id);
    for (const [key,value] of Object.entries(entity.constraints)) {
      if (!dimensionKeyAxis(key) || value !== null || old?.constraints[key] === null) continue;
      // A changed dimension null has already passed the complete proof
      // boundary above. Preserve unrelated fields and the active entity.
      removals.push({type:"REMOVE_ENTITY_CONSTRAINT",entity_id:entity.entity_id,key,
        provenance:{source_type:"customer",source_message_id:input.source_message_id,recorded_at:input.occurred_at??null}});
    }
  }
  const reduced = removals.length ? reduceCommerceState(candidate, removals) : candidate;
  const area=mixedScopedAreaReceipt(previous,reduced,sourceContext,input.text,frame,input.history??[]);
  const state=area?reduceCommerceState(reduced,[{type:"SET_CUSTOMER_CONSTRAINT",key:SCOPED_AREA_KEY,value:area}]):reduced;
  // Apply the same authority postcondition to every candidate path, including
  // compound turns and source-attested early-return operations.
  const invalidations=sourceLiteralCountInvalidations(state,input);
  const checked=invalidations.length?reduceCommerceState(state,invalidations):state;
  const guarded=preserveCustomerTurnTransactionAuthority(previous,checked);
  if(f4Candidate&&canonicalF4State(guarded)!==canonicalF4State(f4Candidate))return {state:previous,rejected:true};
  return { state: guarded, rejected: false,...(f4Addition?{f4_plan_receipt:f4PlanReceipt(input,sourceContext?.state_revision??0,f4Addition)}:{}) };
}

export function reduceTurn(previous: ConversationCommerceState, input: CommerceRuntimeInput, hints: CommerceTurnEntityHint[],
  sourceContext?: ContextualSourceContext): ConversationCommerceState {
  return sourceBoundTurnReduction(previous, input, hints, sourceContext).state;
}

/** Keep a concrete before/after ledger for generic replacements; raw imperatives are not values. */
function reduceTurnCandidate(previous: ConversationCommerceState,input: CommerceRuntimeInput,hints: CommerceTurnEntityHint[],
  sourceContext?: ContextualSourceContext): ConversationCommerceState {
  // Reserved scope facts have one source-verifying consumer. Never let an
  // unsupported/forged proposal fall into the general semantic fact adapter.
  if (hasContextualScopeFactProposal(input)) return contextualScopeFactState(previous, input, sourceContext);
  const goalLifecycle = contextualGoalLifecycle(input, previous, sourceContext);
  if (goalLifecycle && sourceContext) return contextualGoalStatusState(previous, goalLifecycle.goal,
    goalLifecycle.status, sourceContext);
  // A question that only reads canonical customer/Commerce facts must not
  // create an item, change an entity, or rewrite a transaction. Enforce this
  // at the reducer entry as well as in each response/recall branch: a stray
  // compatibility hint must never turn a read-only question into a purchase.
  // A source-verified mutation is classified by the existing shared guard,
  // not inferred from a product, room, unit or industry word list.
  // Only a supplied, non-mutating semantic reading can enable this extra
  // read-only guard. In a no-frame turn the existing source-attested research
  // and quantity checks remain authoritative (including an explicit first
  // model with unknown quantity), not an inferred shopping transaction.
  if (input.semantic_frame &&
      ["ASK_FACT","ASK_CALCULATION","NO_STATE_CHANGE"].includes(input.semantic_frame.operation) &&
      isReadOnlyCurrentStateQuery(input.text,input.semantic_frame) &&
      !input.trusted_product_topic_focus &&
      // Mixed question + customer-owned correction must retain its factual
      // part after exact sentence/source validation; no invented entity.
      !input.semantic_frame.customer_facts?.length) return previous;
  if (isHistoricalOrConditionalCustomerCalculationRequest(input.text)) return previous;
  const readingFrame=input.semantic_frame;
  if(readingFrame?.entities.some(item=>[item.model,item.sku].some(identity=>identity&&
    !matchesReferenceLabel(input.text,identity)&&!previous.entities.some(e=>e.entity_id===item.entity_ref&&
      (e.model===identity||e.attributes.sku===identity)&&(!readingFrame.demands?.length||readingFrame.referents.some(ref=>ref.ref===e.entity_id&&ref.source==="persistent_state"&&ref.confidence>=.72))))))return previous;

  if(readingFrame&&(readingFrame.confidence<.72||readingFrame.ambiguity.is_ambiguous)&&readingFrame.entities.length)return previous;
  if(readingFrame&&['ASK_FACT','ASK_CALCULATION','NO_STATE_CHANGE'].includes(readingFrame.operation)&&['customer_fact_recall','merchant_fact_query'].includes(readingFrame.intent)&&
     !readingFrame.customer_correction&&!readingFrame.additive&&!readingFrame.customer_facts?.length&&
     readingFrame.entities.every(e=>!Object.keys(e.attributes).length&&!Object.keys(e.constraints).length))return previous;
  if(readingFrame&&['ASK_FACT','ASK_CALCULATION','NO_STATE_CHANGE'].includes(readingFrame.operation)&&readingFrame.entities.some(e=>e.quantity!==null))return reduceCommerceState(previous,sourceBoundMixedCustomerFactEvents(readingFrame,previous,input.text,input.source_message_id,input.occurred_at??null));
  if(readingFrame&&['ASK_FACT','ASK_CALCULATION','NO_STATE_CHANGE'].includes(readingFrame.operation)&&readingFrame.intent!=='customer_guidance'&&readingFrame.entities.length&&!readingFrame.customer_facts?.length&&readingFrame.entities.every(e=>!Object.keys(e.attributes).length&&!Object.keys(e.constraints).length))return previous;
  const readingQuantity=readingQuantityStateEvents(input,previous,sourceContext?.state_revision??0);
  if(readingQuantity?.kind==='rejected')return reduceCommerceState(previous,sourceBoundMixedCustomerFactEvents(readingFrame,previous,input.text,input.source_message_id,input.occurred_at??null));
  if(readingQuantity?.kind==='handled'){
    // Existing unit replacement integrity remains an independent veto. A
    // newly accepted count cannot bypass the original field replacement gate.
    if(readingQuantity.bindings.some(b=>b.previous&&b.previous.attributes.unit!==b.unit)&&
      sourceBoundQuantityUnit(input,previous)===null)return previous;
    let next=reduceCommerceState(previous,readingQuantity.events);
    const facts=sourceBoundMixedCustomerFactEvents(readingFrame,next,input.text,input.source_message_id,input.occurred_at??null);
    if(facts.length)next=reduceCommerceState(next,facts);
    return next;
  }
  const lifecycleReading=readingLifecycleTarget(input,previous);
  if(lifecycleReading?.kind==='ambiguous')return previous;
  if(lifecycleReading?.kind==='one'&&!isReadOnlyCommerceQuestion(input.text,readingFrame)){
    const target=lifecycleReading.entity,quantity=knownCommerceQuantity(target),count=lifecycleReading.count;
    const source={source_type:'customer' as const,source_message_id:input.source_message_id,recorded_at:input.occurred_at??null};
    if(count!==null&&quantity!==null&&count<quantity){
      if(!target.quantity_evidence||!lifecycleReading.token||count===0)return previous;
      const childId=target.entity_id+':unit-status:'+input.source_message_id;
      const revision=sourceContext?.state_revision??0;
      const common={version:1 as const,company_id:input.company_id,conversation_id:input.conversation_id,source_message_id:input.source_message_id,
        state_revision:revision+1,unit:String(target.attributes.unit),token:{...lifecycleReading.token}};
      return reduceCommerceState(previous,[{type:'UPDATE_ENTITY',entity_id:target.entity_id,patch:{quantity:quantity-count,constraints:{...target.constraints,customer_inactive_unit_count:count,customer_inactive_unit_status:lifecycleReading.action},
        quantity_evidence:{...common,entity_id:target.entity_id,kind:'derived',value:quantity-count,delta:-count,
          base:{value:quantity,state_revision:revision,evidence:target.quantity_evidence}}},provenance:source},
        {type:'ADD_ENTITY',entity:{...target,entity_id:childId,quantity:count,status:lifecycleReading.action,
          attributes:{...target.attributes,customer_part_of_entity_id:target.entity_id,quantity_basis:'customer_explicit',customer_unit_partition:'source_bound_status'},constraints:{...target.constraints,source_bound_partial_unit:true},
          quantity_evidence:{...common,entity_id:childId,kind:'literal',value:count},provenance:source}}]);
    }
    return reduceCommerceState(previous,[{type:'SET_ENTITY_STATUS',entity_id:target.entity_id,status:lifecycleReading.action,provenance:source}]);
  }
  const oldCollapsed=sourceBoundLegacyCollapsedCancellation(previous,input);
  if(oldCollapsed)return reduceCommerceState(previous,oldCollapsed);
  // A high-confidence lifecycle proposal without an accepted B2 target/action
  // is never permission to mutate a different item or transaction state.
  if(input.semantic_frame && input.semantic_frame.confidence>=0.72 &&
    ["DEFER","CANCEL_ITEM","REMOVE_ITEM"].includes(input.semantic_frame.operation) &&
    !acceptedLifecycleEntityRef(input,previous) && !acceptedCompoundLifecyclePlan(input,previous))return previous;
  // A missing lifecycle subject blocks all commerce-state side effects in the
  // turn (including quote/order/payment drafts). Visitor and audit persistence
  // remain outside this reducer.
  if (!isReadOnlyCommerceQuestion(input.text,input.semantic_frame) &&
      resolveBoundLifecyclePlan(input,previous).kind==="ambiguous") return previous;
  const partial=sourceBoundPartialUnitRetention(previous,input);
  if(partial){
    let state=reduceCommerceState(previous,partial);
    // Extra browser-tab/background facts are not the entity's quantity.
    const owned=sourceBoundMixedCustomerFactEvents(input.semantic_frame,state,input.text,
      input.source_message_id,input.occurred_at??null);
    if(owned.length)state=reduceCommerceState(state,owned);
    return state;
  }
  let state = reduceTurnOperations(previous,input,hints,sourceContext);
  // A counted room/person in a first service-advice question is not a
  // customer assertion of an additional product or unit. Persist intent only
  // through the existing source/revision-bound Commerce RPC.
  const advisoryFrame=input.semantic_frame;
  if(advisoryFrame?.operation==="ASK_FACT" && advisoryFrame.confidence>=0.90 &&
     !advisoryFrame.ambiguity.is_ambiguous && !advisoryFrame.customer_correction &&
     !advisoryFrame.additive && advisoryFrame.entities.length===0 &&
     !advisoryFrame.customer_facts?.length &&
     ["customer_guidance","ask_for_advice"].includes(advisoryFrame.intent) &&
     acceptsInitialAdviceGoalReading(input,advisoryFrame) &&
     previous.entities.length===0 && state.entities.length===0 &&
     state.current_intent!=="customer_guidance") {
    state=reduceCommerceState(state,[{type:"SET_CONTEXT",intent:"customer_guidance"}]);
  }
  // Persist the customer-authored exact model as an unknown-quantity subject.
  // A no-frame product inquiry is not evidence for count=1 or any industry.
  if (!input.semantic_frame && state.entities.length===0 &&
      /(?:想揀|想选|想買|想买|我想要|我要買|我要买|想選購|想选购|want to buy|want to choose)/iu.test(input.text) &&
      !/(?:如果|假如|假設|假设|what if|hypothetically)/iu.test(input.text)){
    const models=exactProductIdentifiers(input.text);
    if(models.length===1){
      const model=models[0],source={source_type:"customer" as const,source_message_id:input.source_message_id,recorded_at:input.occurred_at??null};
      state=reduceCommerceState(state,[{type:"ENSURE_ENTITY",entity:{
        entity_id:"generic:"+model.toLowerCase(),category:"generic_product",
        brand:null,model,quantity:null,status:"tentative",
        attributes:{product_name:model,customer_subject_aliases:[model],unit:null,quantity_basis:"system_default"},
        constraints:{},provenance:source,
      }}]);
    }
  }
  // Recover a fresh explicitly counted goal WITHOUT a semantic frame.
  // Only a current customer purchase sentence with an independently written
  // total and noun qualifies; unrelated browser tabs, historical models,
  // guesses, merchant facts and transaction state never supply that quantity.
  if(!input.semantic_frame && !/[?？]/u.test(input.text) &&
     !/(?:如果|假如|假設|假设|what if|hypothetically)/iu.test(input.text)){
    const stated=clean(input.text);
    const goal=stated.match(/(?:選購|选购|購買|购买|purchase|buy|order)\s*([^，,。；;！？!?]{2,60})\s*[,，；;]\s*(?:即|所以|即係|即是)?\s*(?:合共|總共|总共|一共|共計|共计|in total|total of)\s*(?:要|需|有|為|为|是|:|：)?\s*([一二兩两三四五六七八九十]|\d{1,4})\s*(部|台|件|個|个|套|份|盒|箱|包|堂|課|课|units?|pieces?|items?|sets?|boxes?|packs?|lessons?|sessions?|seats?|nights?)/iu);
    if(goal && /(?:我要|我想|我哋|我们|需要|\b(?:i|we)\s+(?:want|need)\b)/iu.test(stated.slice(0,goal.index))){
      const noun=clean(goal[1],80),count=countTokenValue(goal[2]),unit=goal[3];
      const slug=noun.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"-").replace(/^-+|-+$/gu,"").slice(0,64);
      const id="generic:customer-goal:"+slug;
      if(noun.length>=2&&slug&&count!==null&&count>0&&count<=1000&&
        state.entities.every(e=>e.entity_id!==id&&e.provenance.source_message_id!==input.source_message_id)){
        state=reduceCommerceState(state,[{type:"ENSURE_ENTITY",entity:{
          entity_id:id,category:"generic_product",brand:null,model:null,
          quantity:count,status:"tentative",
          attributes:{product_name:noun,customer_subject_aliases:[noun],
            quantity_basis:"customer_explicit",unit},
          constraints:{},provenance:{source_type:"customer",
            source_message_id:input.source_message_id,recorded_at:input.occurred_at??null}
        }}]);
      }
    }
  }
  // An explicit customer-owned declaration can accompany ASK_FACT/general
  // guidance. Commit only literal-source-backed changed leaves via the original
  // deterministic reducer and source-message CAS, never a merchant claim or
  // the model's proposed transaction/booking/payment state.
  if (isReadOnlyCommerceQuestion(input.text,input.semantic_frame) ||
      resolveBoundLifecyclePlan(input, previous).kind !== "ambiguous") {
    const customerEvents = sourceBoundMixedCustomerFactEvents(input.semantic_frame,
      state, input.text, input.source_message_id, input.occurred_at ?? null);
    if (customerEvents.length) state = reduceCommerceState(state, customerEvents);
    // Only attested per-clause dimensions can advance customer facts on a
    // typed NO_STATE_CHANGE turn; never let it mutate an entity or transaction.
    const attested=sourceAttestedGenericNoStateFacts(state,input,sourceContext);
    if(attested.length)state=reduceCommerceState(state,attested);
    const literalCounts=sourceAttestedUninterpretedCountFacts(state,input,sourceContext);
    if(literalCounts.length)state=reduceCommerceState(state,literalCounts);
  }
  // Generic current customer fact with exact Visitor provenance; never
  // propagate the old air-conditioning sunlight/room_sunlight schema.
  const observation=customerSunExposure(input.text);
  if(observation){
    const all=state.customer_constraints.customer_reported_facts;
    const original=all && typeof all==="object" && !Array.isArray(all) ? all as Record<string,unknown> : {};
    const scope=/(?:全屋|整間屋|所有房間|the whole house|all rooms|entire premises)/iu.test(input.text)
      ? "whole_premises" : "unscoped";
    const value={value:observation,scope,source_text:input.text,
      provenance:{source_type:"customer" as const,source_message_id:input.source_message_id,recorded_at:input.occurred_at??null}};
    state=reduceCommerceState(state,[{type:"SET_CUSTOMER_CONSTRAINT",key:"customer_reported_facts",
      value:{...original,site_observation:value}}]);
  }
  const currentUnitCorrection = sourceBoundQuantityUnit(input, previous);
  if (detectQuantityCorrectionSignal(input.text) || currentUnitCorrection) {
    for (const entity of state.entities.filter(e=>e.entity_id.startsWith("generic:") || e.entity_id === currentUnitCorrection?.entity_id)) {
      const old=previous.entities.find(e=>e.entity_id===entity.entity_id);
      if (!old || old.quantity===entity.quantity && old.attributes.unit===entity.attributes.unit) continue;
      const unit = typeof entity.attributes.unit === "string" && entity.attributes.unit ? " " + entity.attributes.unit : "";
      const oldUnit = typeof old.attributes.unit === "string" && old.attributes.unit ? " " + old.attributes.unit : "";
      state={...state,latest_corrections:state.latest_corrections.filter(entry=>entry !== input.text &&
        !(input.text.includes(entry) && /change/i.test(entry) && entry.includes(String(entity.attributes.product_name))))};
      state=reduceCommerceState(state,[{type:"ADD_CORRECTION",correction:`${entity.attributes.product_name ?? entity.model ?? entity.category} quantity: change from ${old.quantity}${oldUnit} to ${entity.quantity}${unit}`}]);
    }
  }
  if (sourceContext) {
    const goal = readSourceBoundContextualGoal(previous, sourceContext);
    if (goal) {
      // Once materialized, the entity's canonical status remains the lifecycle
      // authority. Do not add unrelated goal writes to the frozen B2 transition.
      const contextual = resolveContextualTurn(input, previous, sourceContext);
      if (contextual.route === "product_guidance" && contextual.requires_generated_guidance &&
        contextual.topic !== goal.subject_label) {
        // A source-quoted new subject changes focus. Retained old scope
        // counts cannot silently become the new subject's quantities.
        state = reduceCommerceState(state, [{ type: "SET_CONTEXT", topic: contextual.topic }]);
      }
    }
  }
  return state;
}

/** Customer statements can be acknowledged ahead of a KB conflict without
 * treating them as verified merchant facts or exposing storage field names. */
export function acknowledgeCurrentCustomerDimensions(
  state: ConversationCommerceState,
  language: CommerceLanguage,
): string | null {
  const relevant = state.entities.filter((entity) =>
    entity.category === state.current_topic &&
    entity.status !== "cancelled" && entity.status !== "deferred"
  );
  if (relevant.length !== 1) return null;
  const facts = Object.entries(relevant[0].constraints)
    .filter(([key, value]) => /^max_(width|height|depth)_mm$/.test(key) &&
      typeof value === "number" && Number.isFinite(value) && value > 0)
    .slice(0, 3).map(([key, value]) => {
      const dimension = key.split("_")[1];
      const label = language === "en"
        ? dimension : language === "zh-CN"
        ? ({ width: "宽", height: "高", depth: "深" } as Record<string, string>)[dimension]
        : ({ width: "闊", height: "高", depth: "深" } as Record<string, string>)[dimension];
      return language === "en" ? `maximum ${label} ${value} mm` : `最${label} ${value} mm`;
    });
  if (!facts.length) return null;
  return language === "en" ? `I’ve noted your stated condition: ${facts.join(", ")}. `
    : language === "zh-CN" ? `已记下你提供的条件：${facts.join("、")}。`
    : `已記低你提供嘅條件：${facts.join("、")}。`;
}

function resolveContextualTurn(
  input: CommerceRuntimeInput,
  state: ConversationCommerceState,
  context?: ContextualSourceContext,
): ContextualDecision {
  const history = (input.history ?? [])
    .filter((turn) => ["visitor", "user", "customer"].includes(turn.role))
    .slice(0, MAX_HISTORY_TURNS).map((turn) => clean(turn.content));
  const candidate = resolveSemanticContextualCandidate({
    text: input.text, language: input.language, state,
    semantic_frame: input.semantic_frame, context,
  }) ?? resolveIndustryContextualCandidate({
    text: input.text, history, state, language: input.language,
    semantic_frame: input.semantic_frame,
  });
  return resolveContextualCustomerUpdate({
    candidate,
    state,
    read_only: isReadOnlyCurrentStateQuery(input.text, input.semantic_frame),
  });
}

function resolveCustomerJourneyTurn(
  input: CommerceRuntimeInput,
  state: ConversationCommerceState,
): CustomerJourneyPlan {
  const signal = resolveIndustryCustomerJourney({
    text: input.text, state, language: input.language,
    semantic_frame: input.semantic_frame,
  });
  return planCustomerJourney({
    signal, state, source_message_id: input.source_message_id,
    occurred_at: input.occurred_at,
  });
}

function rpcResult(data: unknown): { result: string; applied_revision: number | null } {
  if (!isRecord(data)) return { result: "rpc_transport_error", applied_revision: null };
  const result = typeof data["result"] === "string" ? data["result"] : "rpc_unknown_result";
  const applied = data["applied_revision"];
  return { result, applied_revision: typeof applied === "number" ? applied : null };
}

async function verifiedQuantitySources(db:CommerceStateDbClient,input:Pick<CommerceRuntimeInput,"company_id"|"conversation_id">,state:ConversationCommerceState,requiredSourceId?:string,requiredPriorSourceId?:string):Promise<Array<{id:string;content:string}>|null>{
  try{
    const ticket=await db.from("conversations").select("id,company_id").eq("id",input.conversation_id).maybeSingle();
    if(ticket.error||!isRecord(ticket.data)||ticket.data.id!==input.conversation_id||ticket.data.company_id!==input.company_id)return null;
    const ids=new Set<string>();
    if(requiredSourceId)ids.add(requiredSourceId);
    if(requiredPriorSourceId)ids.add(requiredPriorSourceId);
    const collect=(p:CommerceQuantityEvidence|null|undefined,depth=0):void=>{if(!p||depth>16)return;ids.add(p.source_message_id);if(p.base)collect(p.base.evidence,depth+1);};
    state.entities.forEach(e=>collect(e.quantity_evidence));
    if(!ids.size||ids.size>128)return null;
    const results=await Promise.all([...ids].map(id=>db.from("messages").select("id,conversation_id,role,content,is_recalled").eq("id",id).maybeSingle()));
    if(results.some(r=>r.error||!isRecord(r.data)||r.data.conversation_id!==input.conversation_id||r.data.role!=="visitor"||r.data.is_recalled!==false||typeof r.data.content!=="string"))return null;
    const rows=results.map(r=>r.data as Record<string,unknown>);
    if(new Set(rows.map(r=>r.id)).size!==ids.size||rows.some(r=>typeof r.id!=="string"||!ids.has(r.id)))return null;
    return rows.map(r=>({id:r.id as string,content:r.content as string}));
  }catch{return null;}
}

/** Retain the original byte comparison, including array and key order.
 * Intent, focus, industry, metadata/provenance, constraints and lifecycle
 * are durable Commerce inputs. Locale is presentation for those facts.
 * Never mutate the previous snapshot or strip locale from an actual write. */
export function hasCommerceBusinessDelta(previous: ConversationCommerceState, next: ConversationCommerceState): boolean {
  const before = JSON.stringify(previous);
  if (JSON.stringify(next) === before) return false;
  return next.language === previous.language ||
    JSON.stringify({...next, language: previous.language}) !== before;
}

export async function persistCommerceTurn(
  db: CommerceStateDbClient,
  input: CommerceRuntimeInput,
  hints: CommerceTurnEntityHint[],
): Promise<{
  previous_state: ConversationCommerceState;
  state: ConversationCommerceState;
  previous_revision: number;
  revision: number;
  result: string;
  dimension_rejected?: boolean;
  f4_plan_receipt?:string;
}> {
  const loaded = await loadCommerceState(db, input.conversation_id, input.company_id);
  let expected = loaded.revision;
  let previous = loaded.state;
  // Reading proposes; only same-ticket server-read Visitor text can authorize
  // these field proofs. Re-read every base source in the derived lineage.
  const prewritePlan=f4BackgroundAddition(input,previous,expected);
  // Scope is a conservative source-read fence, never positive write authority.
  // A selected plan is re-derived from the actual same-ticket Visitor below.
  const initialCompletion=sourceBoundQuantityUnit(input,previous);
  const initialSubject=initialCompletion?.initial_completion?previous.entities.find(e=>e.entity_id===initialCompletion.entity_id):null;
  const readingMutation=isReadingMixedQuantityRevision(input.semantic_frame)||!!initialSubject||!!prewritePlan||isF4AddBackgroundFrame(input.semantic_frame)||isEvidenceOnlyCustomerFactUpdate(input.semantic_frame)||readingQuantityStateEvents(input,previous,expected)!==null ||
    readingLifecycleTarget(input,previous)?.kind==="one";
  if(readingMutation){
    try {
      const ticket=await db.from("conversations").select("id,company_id").eq("id",input.conversation_id).maybeSingle();
      const source=await db.from("messages").select("id,conversation_id,role,content,is_recalled").eq("id",input.source_message_id).maybeSingle();
      const row=source.data;
      if(ticket.error||!isRecord(ticket.data)||ticket.data.id!==input.conversation_id||ticket.data.company_id!==input.company_id||
        source.error||!isRecord(row)||row.id!==input.source_message_id||row.conversation_id!==input.conversation_id||
        row.is_recalled!==false||!["visitor","customer","user"].includes(String(row.role))||typeof row.content!=="string"||
        (row.content!==input.text && customerBusinessText(requirementMutationText(clean(row.content)))!==input.text))throw Error("source");
      const ids=new Set<string>([input.source_message_id]);
      const priorFactSource=prewritePlan?sourceLiteralPriorFactId(previous,prewritePlan.input,input):undefined;
      if(priorFactSource)ids.add(priorFactSource);
      if(initialSubject)ids.add(initialSubject.provenance.source_message_id!);
      const collect=(p:CommerceQuantityEvidence|null|undefined):void=>{if(!p)return;ids.add(p.source_message_id);if(p.base)collect(p.base.evidence);};
      previous.entities.forEach(e=>collect(e.quantity_evidence));
      const readRows=await Promise.all([...ids].map(id=>db.from("messages").select("id,conversation_id,role,content,is_recalled").eq("id",id).maybeSingle()));
      const originals={data:readRows.map(result=>result.data).filter(isRecord)};
      if(readRows.some(result=>result.error)||originals.data.length!==ids.size||
        new Set(originals.data.map(r=>r.id)).size!==ids.size||originals.data.some(r=>
          r.conversation_id!==input.conversation_id||r.is_recalled!==false||
          !["visitor","customer","user"].includes(String(r.role))||typeof r.content!=="string"))throw Error("lineage");
      if(initialSubject){
        const prior=originals.data.find(r=>r.id===initialSubject.provenance.source_message_id);
        if(!prior||prior.role!=="visitor"||typeof prior.content!=="string"||prior.id===input.source_message_id||
          !sourceOwnedSubjectLabels(initialSubject).some(label=>matchesReferenceLabel(prior.content as string,label)))throw Error("initial subject lineage");
      }
      if(isReadingMixedQuantityRevision(input.semantic_frame)){
        const target=previous.entities.find(e=>e.entity_id===input.semantic_frame!.entities[0].entity_ref);
        const verifiedRows=originals.data.filter(r=>r.role==="visitor").map(r=>({id:String(r.id),content:String(r.content)}));
        if(!target||!verifyCommerceQuantityEvidence(target,{...input,revision:expected},verifiedRows))throw Error("prior quantity proof");
      }
      input={...input,text:row.content,history:originals.data.map((r:Record<string,unknown>)=>({id:String(r.id),role:String(r.role),content:String(r.content)}))};
    }catch{return{previous_state:previous,state:previous,previous_revision:expected,revision:expected,result:"unverified_customer_requirement"};}
  }
  const aggregateQuantity = sourceBoundAffirmativeAggregateGoal(input, previous);
  const selected = input.semantic_frame?.entities[0];
  const independentlyCountedNewItem = selected && !previous.entities.some(entity => entity.entity_id === selected.entity_ref) &&
    selected.quantity !== null && attestedItemQuantity(input.text, selected.name, selected.quantity, selected.unit) === selected.quantity;
  if (aggregateQuantity !== null && !independentlyCountedNewItem) {
    let verified = false;
    try {
      const ticket = await db.from("conversations").select("id,company_id")
        .eq("id", input.conversation_id).maybeSingle();
      if (!ticket.error && isRecord(ticket.data) && ticket.data.id === input.conversation_id &&
          ticket.data.company_id === input.company_id) {
        const source = await db.from("messages").select("id,conversation_id,role,content,is_recalled")
          .eq("id", input.source_message_id).maybeSingle();
        verified = !source.error && isRecord(source.data) && source.data.id === input.source_message_id &&
          source.data.conversation_id === input.conversation_id && source.data.is_recalled === false &&
          ["visitor", "customer", "user"].includes(String(source.data.role)) && typeof source.data.content === "string" &&
          (source.data.content === input.text ||
            customerBusinessText(requirementMutationText(clean(source.data.content))) === input.text) &&
          sourceBoundAffirmativeAggregateGoal({ ...input, text: source.data.content }, previous) === aggregateQuantity;
      }
    } catch { /* An unavailable source cannot authorize a quantity write. */ }
    if (!verified) return { previous_state: previous, state: previous, previous_revision: expected,
      revision: expected, result: "unverified_customer_requirement" };
  }
  let reduction = sourceBoundTurnReduction(previous, input, hints, contextualSourceContext(input, expected));
  let next = reduction.state;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (reduction.rejected) return { previous_state: previous, state: previous,
      previous_revision: expected, revision: expected, result: "unverified_customer_requirement",
      dimension_rejected: reduction.dimension_rejected };
    // A conversational turn that does not alter the canonical commerce state
    // has no mutation receipt by design. Preserve revision and provenance, and
    // let the B2 readback contract prove the authoritative no-op.
    // Response locale can accompany a business update, but cannot authorize
    // a Commerce revision on its own. Compare inside the CAS retry loop.
    if (!hasCommerceBusinessDelta(previous, next)) {
      return {
        previous_state: previous,
        state: previous,
        previous_revision: expected,
        revision: expected,
        result: "no_semantic_change",
      };
    }
    if(reduction.f4_plan_receipt&&!readingMutation)return {previous_state:previous,state:previous,previous_revision:expected,revision:expected,result:"unverified_customer_requirement"};
    // A previously source-proven quantity must not be overwritten by a
    // legacy fallback lacking its replacement proof (or silently lose its
    // evidence). Run this before every CAS attempt, including a reloaded state.
    const lostQuantityProof=previous.entities.some(old=>{
      if(!old.quantity_evidence)return false;
      const entity=next.entities.find(e=>e.entity_id===old.entity_id);
      if(!entity)return true;
      if(entity.quantity===old.quantity&&entity.attributes.unit===old.attributes.unit&&
        canonicalF4State(entity.quantity_evidence)===canonicalF4State(old.quantity_evidence))return false;
      return !readingMutation||!entity.quantity_evidence||
        entity.quantity_evidence.source_message_id!==input.source_message_id||
        entity.quantity_evidence.state_revision!==expected+1;
    });
    if(lostQuantityProof)return{previous_state:previous,state:previous,previous_revision:expected,revision:expected,result:"unverified_customer_requirement"};
    const newProofs=next.entities.filter(e=>e.quantity_evidence?.source_message_id===input.source_message_id);
    if(newProofs.length){
      const rows=(input.history??[]).filter(r=>r.id&&r.role==="visitor").map(r=>({id:r.id!,content:r.content}));
      if(newProofs.some(e=>!verifyCommerceQuantityEvidence(e,{...input,revision:expected+1},rows)))return{previous_state:previous,state:previous,previous_revision:expected,revision:expected,result:"unverified_customer_requirement"};
    }
    const { data, error } = await db.rpc(COMMERCE_STATE_RPC, {
      p_conversation_id: input.conversation_id,
      p_company_id: input.company_id,
      p_expected_revision: expected,
      p_source_message_id: input.source_message_id,
      p_state: next,
    });
    if (error) {
      return {
        previous_state: previous,
        state: next,
        previous_revision: expected,
        revision: expected,
        result: "rpc_transport_error",
      };
    }
    const parsed = rpcResult(data);
    if (parsed.result === "success") {
      if ((readingMutation || aggregateQuantity !== null || input.semantic_frame?.entities.some(item => Object.keys(item.constraints).some(key => dimensionKeyAxis(key))) ||
          hasContextualScopeFactProposal(input) || hasContextualScopeAllocation(input) || hasScopedAreaProposal(input.semantic_frame) || hasPairedSiteProposal(input.semantic_frame) ||
          contextualGoalLifecycle(input, previous, contextualSourceContext(input, expected))) &&
        parsed.applied_revision !== expected + 1) {
        return { previous_state: previous, state: previous, previous_revision: expected,
          revision: expected, result: "contextual_commit_revision_mismatch" };
      }
      return {
        previous_state: previous,
        state: next,
        previous_revision: expected,
        revision: parsed.applied_revision ?? expected + 1,
        result: "success",
        ...(reduction.f4_plan_receipt?{f4_plan_receipt:reduction.f4_plan_receipt}:{}),
      };
    }
    if (parsed.result === "source_message_already_applied" &&
      (readingMutation || hasContextualScopeFactProposal(input) || hasContextualScopeAllocation(input) || hasScopedAreaProposal(input.semantic_frame) || hasPairedSiteProposal(input.semantic_frame))) {
      // A dedup receipt does not commit the candidate built in this attempt.
      // Read the canonical state before any source-bound acknowledgement.
      const reloaded = await loadCommerceState(db, input.conversation_id, input.company_id);
      return { previous_state: reloaded.state, state: reloaded.state,
        previous_revision: reloaded.revision, revision: reloaded.revision,
        result: "source_message_already_applied" };
    }
    if (parsed.result === "revision_conflict" && attempt === 0) {
      const reloaded = await loadCommerceState(db, input.conversation_id, input.company_id);
      if(readingMutation || aggregateQuantity !== null || hasScopedAreaProposal(input.semantic_frame)||hasPairedSiteProposal(input.semantic_frame))return {previous_state:reloaded.state,state:reloaded.state,previous_revision:reloaded.revision,revision:reloaded.revision,result:"revision_conflict"};
      // A withdrawal is bound to the initial server-read field/revision, not
      // an invented old value from the model. On conflict never delete a newer
      // requirement (including a same-value replacement with new provenance).
      if (input.semantic_frame?.entities.some(item => Object.entries(item.constraints).some(
        ([key,value]) => dimensionKeyAxis(key) && value === null))) return {
        previous_state: reloaded.state, state: reloaded.state,
        previous_revision: reloaded.revision, revision: reloaded.revision,
        result: "unverified_customer_requirement", dimension_rejected: true };
      expected = reloaded.revision;
      previous = reloaded.state;
      reduction = sourceBoundTurnReduction(previous, input, hints, contextualSourceContext(input, expected));
      next = reduction.state;
      continue;
    }
    return {
      previous_state: previous,
      state: next,
      previous_revision: expected,
      revision: expected,
      result: parsed.result,
    };
  }
  return {
    previous_state: previous,
    state: next,
    previous_revision: expected,
    revision: expected,
    result: "revision_conflict",
  };
}

function buildTrustedJourneyProgress(input: {
  runtime_input: CommerceRuntimeInput;
  persisted: Awaited<ReturnType<typeof persistCommerceTurn>>;
  journey: CustomerJourneyPlan;
  contextual: ContextualDecision;
  reply: string;
  route: "product_guidance" | "contextual_scoped_update";
  reason: string;
}): B2TrustedJourneyProgress | undefined {
  const { runtime_input, persisted } = input;
  const proposedCorrection = input.contextual.route === "contextual_scoped_update"
    ? input.contextual.scoped_correction : undefined;
  const scopedCorrection = proposedCorrection ? readVerifiedScopedQuantityCorrection({
    state: persisted.state, company_id: runtime_input.company_id,
    conversation_id: runtime_input.conversation_id,
    source_message_id: runtime_input.source_message_id, source_text: runtime_input.text,
    revision: persisted.revision,
  }) : null;
  if (proposedCorrection && (!scopedCorrection ||
    JSON.stringify(proposedCorrection) !== JSON.stringify(scopedCorrection))) return undefined;
  const committedNow = persisted.result === "success" &&
    persisted.revision === persisted.previous_revision + 1;
  // Recovery after a committed correction may reuse only that exact source's
  // canonical ledger. It grants no new write, revision or allocation authority.
  const replayedCorrection = Boolean(scopedCorrection &&
    ["no_semantic_change", "source_message_already_applied"].includes(persisted.result) &&
    persisted.previous_revision === persisted.revision &&
    JSON.stringify(persisted.previous_state) === JSON.stringify(persisted.state));
  if (!committedNow && !replayedCorrection) return undefined;
  const transaction_before = b2JourneyTransactionBoundary(
    persisted.previous_state,
  );
  const transaction_after = b2JourneyTransactionBoundary(persisted.state);
  if (JSON.stringify(transaction_before) !== JSON.stringify(transaction_after)) {
    return undefined;
  }

  if (
    input.contextual.route === "contextual_scoped_update" &&
    input.route === "contextual_scoped_update"
  ) {
    const contextual = input.contextual;
    const entity = persisted.state.entities.find((candidate) =>
      candidate.entity_id === contextual.entity_id &&
      candidate.category === contextual.topic &&
      candidate.status !== "cancelled" && candidate.status !== "deferred"
    );
    const committed = entity?.attributes.scoped_customer_updates;
    if (!entity || !Array.isArray(committed) || !contextual.updates.length) {
      return undefined;
    }
    if (scopedCorrection && committedNow) {
      const previous = persisted.previous_state.entities.find(value => value.entity_id === entity.entity_id);
      if (!previous || previous.quantity !== scopedCorrection.previous_quantity ||
        scopedCorrection.previous_revision !== persisted.previous_revision ||
        JSON.stringify(previous.attributes.scoped_customer_updates) !== JSON.stringify(scopedCorrection.previous_updates) ||
        persisted.previous_state.entities.length !== persisted.state.entities.length ||
        persisted.previous_state.entities.some(value => value.entity_id !== entity.entity_id &&
          JSON.stringify(value) !== JSON.stringify(persisted.state.entities.find(next => next.entity_id === value.entity_id)))) return undefined;
      // Only the accepted rows, their ledger, quantity and customer provenance
      // may change on this item. A correction cannot borrow sibling attributes.
      const retained = structuredClone(entity);
      retained.quantity = previous.quantity;
      retained.provenance = structuredClone(previous.provenance);
      retained.attributes.scoped_customer_updates = structuredClone(previous.attributes.scoped_customer_updates);
      if (Object.hasOwn(previous.attributes, "scoped_quantity_correction")) {
        retained.attributes.scoped_quantity_correction = structuredClone(previous.attributes.scoped_quantity_correction);
      } else delete retained.attributes.scoped_quantity_correction;
      if (JSON.stringify(retained) !== JSON.stringify(previous)) return undefined;
    }
    const goal = activeCustomerGoal(persisted.state, entity.category)?.goal;
    return {
      contract: "journey-progress-after-accepted-update-v1",
      update_kind: "contextual_scoped_update",
      company_id: runtime_input.company_id,
      source_message_id: runtime_input.source_message_id,
      source_text: runtime_input.text,
      previous_revision: scopedCorrection?.previous_revision ?? persisted.previous_revision,
      committed_revision: persisted.revision,
      entity_id: entity.entity_id,
      category: entity.category,
      journey_stage: goal?.journey_stage ?? "requirements_update",
      next_missing_slot: goal?.missing[0] ?? null,
      response_decision: "confirm_controlled_update",
      response_route: input.route,
      response_reason: input.reason,
      reply: input.reply,
      accepted_updates: structuredClone(contextual.updates),
      committed_updates: structuredClone(committed),
      ...(scopedCorrection ? { scoped_correction: structuredClone(scopedCorrection) } : {}),
      ...(contextual.aggregate_quantity === undefined
        ? {}
        : { aggregate_quantity: contextual.aggregate_quantity }),
      transaction_before,
      transaction_after,
    };
  }

  if (
    input.journey.status !== "advance" || !input.journey.entity_id ||
    !input.journey.goal || input.route !== "product_guidance"
  ) return undefined;
  const previous = activeCustomerGoal(
    persisted.previous_state,
    input.journey.goal.category,
  )?.goal;
  const committed = activeCustomerGoal(
    persisted.state,
    input.journey.goal.category,
  );
  if (
    !committed || committed.entity_id !== input.journey.entity_id ||
    committed.goal.source_message_id !== runtime_input.source_message_id
  ) return undefined;
  const previousCollected = previous?.collected ?? [];
  const acceptedSlots = committed.goal.collected.filter((slot) =>
    !previousCollected.includes(slot)
  );
  const previousCorrections = persisted.previous_state.latest_corrections;
  const acceptedCorrections = persisted.state.latest_corrections.filter((item) =>
    !previousCorrections.includes(item)
  );
  if (!acceptedSlots.length && !acceptedCorrections.length) return undefined;
  return {
    contract: "journey-progress-after-accepted-update-v1",
    update_kind: "customer_goal",
    company_id: runtime_input.company_id,
    source_message_id: runtime_input.source_message_id,
    source_text: runtime_input.text,
    previous_revision: persisted.previous_revision,
    committed_revision: persisted.revision,
    entity_id: committed.entity_id,
    category: committed.goal.category,
    journey_stage: committed.goal.journey_stage,
    next_missing_slot: committed.goal.missing[0] ?? null,
    response_decision: committed.goal.response_intent,
    response_route: input.route,
    response_reason: input.reason,
    reply: input.reply,
    previous_collected: [...previousCollected],
    committed_collected: [...committed.goal.collected],
    previous_missing: [...(previous?.missing ?? [])],
    committed_missing: [...committed.goal.missing],
    accepted_slots: acceptedSlots,
    accepted_corrections: acceptedCorrections,
    transaction_before,
    transaction_after,
  };
}

function statusLabel(status: string, language: CommerceLanguage): string {
  const table: Record<string, Record<CommerceLanguage, string>> = {
    cancelled: { "zh-TW": "已取消", "zh-CN": "已取消", en: "cancelled" },
    deferred: { "zh-TW": "暫緩", "zh-CN": "暂缓", en: "deferred" },
    confirmed: { "zh-TW": "已確認", "zh-CN": "已确认", en: "confirmed" },
    tentative: { "zh-TW": "初步", "zh-CN": "初步", en: "tentative" },
    researching: { "zh-TW": "考慮中", "zh-CN": "考虑中", en: "under consideration" },
  };
  return table[status]?.[language] ?? status;
}

export function buildTransactionSummary(
  state: ConversationCommerceState,
  language: CommerceLanguage,
): string {
  const lines: string[] = [];
  const active = state.entities.filter((e) => e.status !== "cancelled" && e.status !== "deferred");
  const inactive = state.entities.filter((e) => e.status === "cancelled" || e.status === "deferred");
  const historical = state.quotes.filter((q) => q.quote_type === "customer_reported_historical");

  const t = {
    head: { "zh-TW": "我幫你整理咗現時已確認嘅資料：", "zh-CN": "我帮你整理了目前已确认的资料：", en: "Here is what is on record so far:" },
    items: { "zh-TW": "項目", "zh-CN": "项目", en: "Items" },
    none: { "zh-TW": "暫時未有", "zh-CN": "暂时没有", en: "none yet" },
    removed: { "zh-TW": "已取消／暫緩", "zh-CN": "已取消／暂缓", en: "Cancelled / deferred" },
    delivery: { "zh-TW": "送貨安排", "zh-CN": "送货安排", en: "Delivery" },
    pending: { "zh-TW": "待師傅上門確認", "zh-CN": "待师傅上门确认", en: "Pending onsite professional checks" },
    quotes: { "zh-TW": "你提供嘅歷史報價（歷史數字，非現價）", "zh-CN": "你提供的历史报价（历史数字，非现价）", en: "Historical prices you provided (historical, not current)" },
    status: { "zh-TW": "目前狀態", "zh-CN": "目前状态", en: "Current status" },
    tail: { "zh-TW": "最新價格、適用費用同相關條件仍然要確認之後先作準。", "zh-CN": "最新价格、适用费用及相关条件仍需确认后才作准。", en: "Latest pricing, applicable fees and relevant conditions still need to be confirmed." },
  } as const;

  lines.push(t.head[language]);
  const renderEntity = (entity: ConversationCommerceState["entities"][number]) => {
    const constraints = Object.entries(entity.constraints).flatMap(([key, raw]) => {
      const value = numericConstraint(raw);
      const match = key.match(/^(?:max|excluded)_(width|height|depth)_mm$/);
      if (value === null || !match) return [];
      const dimension = dimensionLabel(match[1] as CommerceDimensionAttribute, language);
      const prefix = key.startsWith("excluded_") ? language === "en" ? "exclude" : language === "zh-CN" ? "不接受" : "唔接受" : language === "en" ? "max" : "上限";
      return [`${dimension}${prefix} ${formatMillimetres(value)}mm`];
    });
    const horsepower = clean(entity.attributes.horsepower, 80);
    const details = [horsepower, ...constraints].filter(Boolean);
    return `${entityLabel(entity, language)} ${customerRequestedQuantity(entity) === null ? (language === "en" ? "quantity not yet confirmed" : language === "zh-CN" ? "数量待确认" : "數量待確認") : `x${entity.quantity}`} (${statusLabel(entity.status, language)}${details.length ? `；${details.join("、")}` : ""})`;
  };
  lines.push(`${t.items[language]}: ${active.length ? active.map(renderEntity).join("、") : t.none[language]}`);
  if (inactive.length) lines.push(`${t.removed[language]}: ${inactive.map((e) => `${entityLabel(e, language)} (${statusLabel(e.status, language)})`).join("、")}`);
  const delivery = state.delivery;
  const deliveryParts = [delivery.preferred_date, delivery.preferred_window, delivery.address, delivery.recipient_name, delivery.recipient_phone].map((x) => clean(x, 180)).filter(Boolean);
  lines.push(`${t.delivery[language]}: ${deliveryParts.length ? deliveryParts.join(" / ") : t.none[language]}`);
  const pending = [...state.installation.pending_checks, ...state.installation.items.filter((i) => i.status === "pending").map((i) => i.kind)];
  if (pending.length) lines.push(`${t.pending[language]}: ${[...new Set(pending)].map((item) => pendingCheckLabel(item, language)).join("、")}`);
  if (historical.length) lines.push(`${t.quotes[language]}: ${historical.map((q) => `${q.currency} ${q.amount}`).join("、")}`);
  const orderConfirmed = state.conversion.order_status === "confirmed" || state.conversion.order_status === "completed";
  const paymentPaid = state.conversion.payment_status === "paid";
  if (language === "en") {
    lines.push(orderConfirmed ? "Order: confirmed." : "Order: not yet confirmed.");
    lines.push(paymentPaid ? "Payment: received." : "Payment: no confirmed payment on record yet.");
  } else if (language === "zh-CN") {
    lines.push(orderConfirmed ? "订单：已确认。" : "订单：尚未确认。");
    lines.push(paymentPaid ? "付款：已确认收到。" : "付款：目前未有已付款记录。");
  } else {
    lines.push(orderConfirmed ? "訂單：已確認。" : "訂單：尚未確認。");
    lines.push(paymentPaid ? "付款：已確認收到。" : "付款：目前未有已付款記錄。");
  }
  lines.push(t.tail[language]);
  return lines.join("\n");
}

function buildQuantityAnswer(state: ConversationCommerceState, language: CommerceLanguage): string | null {
  const active = state.entities.filter((e) => e.status !== "cancelled" && e.status !== "deferred");
  if (!active.length) return null;
  if (active.some(e=>customerRequestedQuantity(e) === null)) return language === "en" ? "The requested quantity is not yet confirmed." : language === "zh-CN" ? "所需数量尚未确认。" : "所需數量尚未確認。";
  const total = totalKnownCommerceQuantity(active);
  if(total===null)return language==='en'?'The requested quantity is not yet confirmed.':language==='zh-CN'?'所需数量尚未确认。':'所需數量尚未確認。';
  const breakdown = active.map((e) => `${entityLabel(e, language)} x${e.quantity}`).join("、");
  if (language === "en") return `You currently have ${total} unit(s) in total: ${breakdown}.`;
  if (language === "zh-CN") return `你目前合共 ${total} 个单位：${breakdown}。`;
  return `你而家合共 ${total} 個單位：${breakdown}。`;
}

function buildKnownStateAnswer(language: CommerceLanguage, statePath: string, value: unknown, state: ConversationCommerceState): string {
  if (statePath.startsWith("entities.") && statePath.endsWith(".quantity")) {
    const index = Number(statePath.split(".")[1]);
    const entity = Number.isInteger(index) ? state.entities[index] : null;
    if (entity && entity.status !== "cancelled" && entity.status !== "deferred") {
      if (customerRequestedQuantity(entity) === null) return language === "en" ? "The requested quantity is not yet confirmed." : language === "zh-CN" ? "所需数量尚未确认。" : "所需數量尚未確認。";
      const quantity = typeof value === "number" ? value : entity.quantity;
      const label = entityLabel(entity, language);
      // A canonical quantity has a known count but may have no customer-
      // supplied measurement unit. Express the unit as unrecorded rather
      // than guessing one from the product category. Keep the numeric count
      // independently parseable by the original B2 read-only proof gate.
      const storedUnit = typeof entity.attributes.unit === "string" &&
        entity.attributes.unit.trim() ? entity.attributes.unit.trim() : null;
      if (language === "en") return `Your current ${label} quantity is ${quantity} ${storedUnit ?? "items (measurement unit not recorded)"}.`;
      const unit = storedUnit ? " " + storedUnit : " 個項目（實際計量單位未記錄）";
      if (language === "zh-CN") return `你目前的${label}数量是 ${quantity}${unit}。`;
      return `你而家嘅${label}數量係 ${quantity}${unit}。`;
    }
    const answer = buildQuantityAnswer(state, language);
    if (answer) return answer;
  }
  const rendered = typeof value === "object" ? JSON.stringify(value) : clean(String(value), 300);
  if (statePath === "delivery.preferred_date") {
    if (language === "en") return `Your recorded preferred delivery day is ${rendered}.`;
    if (language === "zh-CN") return `目前记录的首选送货日期是${rendered}。`;
    return `而家記錄嘅首選送貨日係${rendered}。`;
  }
  if (language === "en") return `From what you already told me: ${rendered}.`;
  if (language === "zh-CN") return `按你之前提供的资料：${rendered}。`;
  return `按你之前提供嘅資料：${rendered}。`;
}

/** A partial-unit split is not a cancellation of the entire subject.
 * Recompute the existing source-bound transition from the actual preimage,
 * then require the same owner/ticket/source/revision in a fresh DB readback.
 * No new industry vocabulary, event, mutation or B2 authority is introduced.
 * A rejected or stale partition never falls through to the full-item reply. */
export async function buildVerifiedPartialUnitStatusAnswer(
  db: CommerceStateDbClient, input: CommerceRuntimeInput,
  persisted: Awaited<ReturnType<typeof persistCommerceTurn>>,
): Promise<string | null> {
  if (persisted.result !== "success" ||
      !input.company_id || !input.conversation_id || !input.source_message_id ||
      !Number.isSafeInteger(persisted.previous_revision) ||
      persisted.revision !== persisted.previous_revision + 1) return null;
  const frame = input.semantic_frame;
  const reading=readingLifecycleTarget(input,persisted.previous_state);
  const readingPartial=reading?.kind==="one"&&reading.count!==null&&knownCommerceQuantity(reading.entity)!==null&&reading.count>0&&reading.count<knownCommerceQuantity(reading.entity)!;
  if(!frame||frame.requested_facts.length)return null;
  let expected:ConversationCommerceState;
  if(readingPartial){
    const rows=await verifiedQuantitySources(db,input,persisted.state);
    const current=rows?.filter(r=>r.id===input.source_message_id);
    if(!rows||current?.length!==1)return null;
    expected=reduceTurn(persisted.previous_state,{...input,text:current[0].content,history:rows.map(r=>({...r,role:"visitor"}))},[],contextualSourceContext(input,persisted.previous_revision));
  }else{
    if((frame.demands??[]).some(d=>d.requested_facts.length||d.source_type!=="general"))return null;
    const events=sourceBoundPartialUnitRetention(persisted.previous_state,input);
    if(!events)return null;
    expected=reduceCommerceState(persisted.previous_state,events);
    const owned=sourceBoundMixedCustomerFactEvents(frame,expected,input.text,input.source_message_id,input.occurred_at??null);
    if(owned.length)expected=reduceCommerceState(expected,owned);
  }
  if (JSON.stringify(expected) !== JSON.stringify(persisted.state) ||
      JSON.stringify(b2JourneyTransactionBoundary(persisted.previous_state)) !==
        JSON.stringify(b2JourneyTransactionBoundary(expected))) return null;
  const children = expected.entities.filter(e =>
    e.attributes.customer_unit_partition === "source_bound_status" &&
    e.constraints.source_bound_partial_unit === true &&
    e.provenance.source_type === "customer" &&
    e.provenance.source_message_id === input.source_message_id &&
    ["cancelled","deferred"].includes(e.status));
  if (children.length !== 1) return null;
  const child = children[0], parentId = child.attributes.customer_part_of_entity_id;
  if (typeof parentId !== "string" || !parentId || parentId === child.entity_id ||
      child.entity_id !== parentId + ":unit-status:" + input.source_message_id) return null;
  const parents = expected.entities.filter(e => e.entity_id === parentId);
  const previousParents = persisted.previous_state.entities.filter(e => e.entity_id === parentId);
  if (parents.length !== 1 || previousParents.length !== 1 ||
      persisted.previous_state.entities.some(e => e.entity_id === child.entity_id)) return null;
  const parent = parents[0], before = previousParents[0], unit = parent.attributes.unit;
  const label = customerOwnedDisplayLabel(parent);
  if (!label || typeof unit !== "string" || unit !== unit.trim() || !unit ||
      unit.length > 64 || !/^[\p{L}\p{N}\p{M}]+(?:[ ./_-][\p{L}\p{N}\p{M}]+)*$/u.test(unit) ||
      child.attributes.unit !== unit || before.attributes.unit !== unit ||
      parent.attributes.quantity_basis !== "customer_explicit" ||
      child.attributes.quantity_basis !== "customer_explicit" ||
      before.attributes.quantity_basis !== "customer_explicit" ||
      parent.provenance.source_type !== "customer" || before.provenance.source_type !== "customer" ||
      !before.provenance.source_message_id ||
      parent.provenance.source_message_id !== input.source_message_id ||
      ["cancelled","deferred","superseded"].includes(parent.status) ||
      parent.status !== before.status || parent.category !== child.category ||
      parent.category !== before.category || parent.model !== child.model ||
      parent.model !== before.model || customerOwnedDisplayLabel(child) !== label ||
      customerOwnedDisplayLabel(before) !== label ||
      parent.quantity===null || !Number.isSafeInteger(parent.quantity) || parent.quantity < 1 ||
      child.quantity===null || !Number.isSafeInteger(child.quantity) || child.quantity < 1 ||
      !Number.isSafeInteger(before.quantity) || parent.quantity + child.quantity !== before.quantity ||
      parent.constraints.customer_inactive_unit_count !== child.quantity ||
      parent.constraints.customer_inactive_unit_status !== child.status) return null;
  try {
    const {data,error} = await db.from("conversation_commerce_state")
      .select("company_id,conversation_id,source_message_id,revision,state")
      .eq("conversation_id",input.conversation_id).maybeSingle();
    if (error || !isRecord(data) || data.company_id !== input.company_id ||
        data.conversation_id !== input.conversation_id ||
        data.source_message_id !== input.source_message_id ||
        data.revision !== persisted.revision || !isConversationCommerceState(data.state) ||
        JSON.stringify(data.state) !== JSON.stringify(expected)) return null;
  } catch { return null; }
  const pairs=canonicalUnitPartitions(expected,input.source_message_id).filter(pair=>
    pair.parent.entity_id===parent.entity_id&&pair.child.entity_id===child.entity_id);
  return pairs.length===1?renderCanonicalUnitPartition(pairs[0],input.language):null;
}

function buildResolvedEntityStatusChangeAnswer(input: CommerceRuntimeInput, state: ConversationCommerceState): string | null {
  if (!detectCancellation(input.text) && !detectDeferral(input.text)) return null;
  const changed = state.entities.filter((entity) =>
    ["cancelled", "deferred"].includes(entity.status) &&
    entity.provenance.source_message_id === input.source_message_id
  );
  // Only this turn's uniquely resolved entity may bypass clarification.
  if (changed.length !== 1) return null;
  const entity = changed[0];
  // Partial portions are never whole-item lifecycle acknowledgements.
  if (entity.attributes.customer_unit_partition === "source_bound_status" ||
      entity.constraints.source_bound_partial_unit === true ||
      Object.prototype.hasOwnProperty.call(entity.attributes,"customer_part_of_entity_id")) return null;
  // Generic products share a schema category, never a quantity aggregate.
  // The lifecycle event verifies this specific entity, not unrelated items.
  const label = entityLabel(entity, input.language);
  const status = statusLabel(entity.status, input.language);
  if (input.language === "en") return `${label} is ${status}. Other recorded items remain unchanged.`;
  if (input.language === "zh-CN") return `${label}${status}；其他已记录项目保持不变。`;
  return `${label}${status}；其他已記錄項目保持不變。`;
}

export function buildResolvedAddressCorrectionAnswer(
  input: CommerceRuntimeInput,
  previous: ConversationCommerceState,
  state: ConversationCommerceState,
): string | null {
  const correction = parseAddressReplacementCorrection(input.text);
  if (!correction || input.semantic_frame?.ambiguity.is_ambiguous === true) return null;
  const address = clean(state.delivery.address, 300);
  if (!address || state.delivery.provenance?.source_message_id !== input.source_message_id) return null;

  if (correction.operation === "SCOPED_COMPONENT_UPDATE") {
    const prior = clean(previous.delivery.address, 300);
    const previousComponent = clean(correction.previous, 180);
    const currentComponent = clean(correction.current, 180);
    if (
      !prior || !previousComponent || !currentComponent ||
      !prior.toLocaleLowerCase().includes(previousComponent.toLocaleLowerCase()) ||
      address === currentComponent || address === prior ||
      !address.toLocaleLowerCase().includes(currentComponent.toLocaleLowerCase())
    ) return null;
  } else if (address !== clean(correction.current, 300)) return null;

  if (input.language === "en") return `I've updated the delivery address to ${address}.`;
  if (input.language === "zh-CN") return `已更新送货地址为${address}。`;
  return `已更新送貨地址為${address}。`;
}

/**
 * Post-commit correction precedence contract.
 *
 * A semantic ambiguity bit is pre-commit advisory data. It may not force a
 * clarification after both canonical stores prove the exact correction was
 * committed for this source message. Conversely, a reply is only resolved when
 * memory and commerce independently bind the same complete value/revision and
 * the previous scoped value is durably superseded.
 */
export function resolveCommittedAddressCorrection(
  input: CommittedAddressCorrectionEvidence,
): CommittedAddressCorrectionResolution | null {
  const correction = parseAddressReplacementCorrection(input.text);
  const memory = input.memory;
  const commerce = input.commerce;
  if (!correction || !memory || !commerce) return null;
  if (
    memory.source_message_id !== input.source_message_id ||
    commerce.source_message_id !== input.source_message_id ||
    memory.commerce_state_revision !== commerce.revision ||
    memory.open_questions.length > 0 ||
    commerce.state.unresolved_items.length > 0
  ) return null;

  const address = clean(commerce.state.delivery.address, 300);
  if (
    !address ||
    commerce.state.delivery.provenance?.source_message_id !==
      input.source_message_id
  ) return null;
  const addressKeys = new Set([
    "address",
    "delivery_address",
    "shipping_address",
    "corrected_delivery_address",
  ]);
  const memoryCurrent = memory.current_customer_facts.find((fact) =>
    addressKeys.has(clean(fact.key, 120)) &&
    clean(fact.value, 300) === address &&
    fact.authority === "canonical_commerce" &&
    fact.source_message_id === input.source_message_id
  );
  if (!memoryCurrent) return null;
  const correctionLedgerMatches = memory.latest_corrections.some((entry) => {
    const parsed = parseAddressReplacementCorrection(entry);
    return Boolean(
      parsed && parsed.operation === correction.operation &&
        clean(parsed.previous, 180) === clean(correction.previous, 180) &&
        clean(parsed.current, 180) === clean(correction.current, 180),
    );
  });
  if (!correctionLedgerMatches) return null;

  const current = clean(correction.current, 180);
  if (correction.operation === "SCOPED_COMPONENT_UPDATE") {
    const previous = clean(correction.previous, 180);
    const superseded = memory.cancelled_or_superseded.some((fact) =>
      fact.key === "superseded_delivery_address" &&
      typeof fact.value === "string" &&
      clean(fact.value, 300).toLocaleLowerCase().includes(
        previous.toLocaleLowerCase(),
      ) &&
      fact.source_message_id !== input.source_message_id
    );
    if (
      !previous || !current || !superseded || address === current ||
      !address.toLocaleLowerCase().includes(current.toLocaleLowerCase()) ||
      address.toLocaleLowerCase().includes(previous.toLocaleLowerCase())
    ) return null;
  } else if (!current || address !== current) return null;

  const reply = input.language === "en"
    ? `I've updated the delivery address to ${address}.`
    : input.language === "zh-CN"
    ? `已更新送货地址为${address}。`
    : `已更新送貨地址為${address}。`;
  return {
    status: "RESOLVED",
    operation: correction.operation,
    address,
    source_message_id: input.source_message_id,
    reply,
    reason: "authoritative_address_correction_resolved",
  };
}

function formatCalculationNumber(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
}

function renderCalculationExpression(calculation: { expression: string; result: number }): string {
  const parsed = calculation.expression.split(" + ").map((part) => {
    const match = part.match(/^[^:]+:([0-9.]+)×([0-9.]+)$/);
    return match ? { value: Number(match[1]), multiplier: Number(match[2]) } : null;
  });
  if (parsed.length && parsed.every(Boolean)) {
    const terms = parsed as Array<{ value: number; multiplier: number }>;
    const multiplier = terms[0].multiplier;
    if (terms.every((term) => term.multiplier === multiplier)) {
      const values = terms.map((term) => formatCalculationNumber(term.value)).join(" + ");
      return `${formatCalculationNumber(multiplier)} × (${values}) = ${formatCalculationNumber(calculation.result)}`;
    }
  }
  return `${calculation.expression} = ${formatCalculationNumber(calculation.result)}`;
}

function buildCalculationAnswer(language: CommerceLanguage, calculation: { expression: string; result: number; currency?: string | null }): string {
  const currency = calculation.currency ?? "HKD";
  const rendered = renderCalculationExpression(calculation);
  if (language === "en") return `Based only on the figures in this calculation: ${rendered} (${currency}). Latest prices, applicable fees and conditions still need to be confirmed.`;
  if (language === "zh-CN") return `只按你这次提供的数字计算：${rendered}（${currency}）。最新价格、适用费用及相关条件仍需确认。`;
  return `按你提供嘅歷史報價試算：${rendered}（${currency}）。呢個唔係現行正式報價；最新價格、適用費用同相關條件仍然要確認。`;
}

function buildProfessionalConfirmationAnswer(language: CommerceLanguage, state: ConversationCommerceState): string {
  const active = state.entities.filter((e) => e.status !== "cancelled" && e.status !== "deferred");
  const known = active.length ? active.map((e) => `${entityLabel(e, language)} ${customerRequestedQuantity(e)===null ? (language==="en"?"quantity unconfirmed":"數量待確認") : "x"+e.quantity}`).join("、") : "";
  if (language === "en") return `${known ? `I still have your details on record: ${known}. ` : ""}Installation suitability depends on the actual site conditions and requires an on-site assessment by a qualified professional.`;
  if (language === "zh-CN") return `${known ? `我们已保留您之前提供的资料：${known}。` : ""}安装是否合适，需视实际现场情况，由专业人员评估后才能确认。`;
  return `${known ? `我哋已保留您之前提供嘅資料：${known}。` : ""}安裝是否合適，要視乎實際現場情況，需由專業人員評估後才能確認。`;
}

export function buildCurrentPriceValidityAnswer(language: CommerceLanguage): string {
  if (language === "en") return "Not necessarily. A previous quote is only a reference and does not guarantee the current price. The latest price, applicable fees and relevant conditions need to be confirmed again before they are final.";
  if (language === "zh-CN") return "未必。你之前看到的报价只可作为参考，并不代表目前仍是同一价格。最新价格、适用费用及相关条件需要重新确认后才作准。";
  return "未必。你之前見過嘅報價只可以作參考，唔代表而家仍然係同一個價。最新價格、適用費用同相關條件需要重新確認後先作準。";
}

export function buildPreorderUnpaidAnswer(language: CommerceLanguage, state: ConversationCommerceState): string {
  const active = state.entities.filter((e) => e.status !== "cancelled" && e.status !== "deferred");
  const known = active.length ? active.map((e) => `${entityLabel(e, language)} ${customerRequestedQuantity(e)===null ? (language==="en"?"quantity unconfirmed":"數量待確認") : "x"+e.quantity}`).join("、") : "";
  const nextStep = buildCapabilityAwarePreorderNextStep(state, language);
  if (language === "en") return `${known ? `Got it — you want to reserve ${known}. ` : "Got it — you want to proceed. "}Since payment has not been made yet, this is not a completed or confirmed order. ${nextStep}`;
  if (language === "zh-CN") return `${known ? `好的，我知道你想预订${known}。` : "好的，我知道你想继续预订。"}由于目前还未付款，所以现在还不算已完成或已确认订单。${nextStep}`;
  return `${known ? `好，我知道你想預訂${known}。` : "好，我知道你想繼續預訂。"}因為你仲未付款，所以而家未算完成或已確認訂單。${nextStep}`;
}

/** Read only the committed, source-attested count observation. The reading
 * selects a named fact; it never contributes a value or grants a write.
 * The original visitor clause and exact customer-owned subject/unit must
 * still be available. A stale/invalid typed fact cannot fall through to a
 * different entity's quantity. Legacy no-reading compatibility is unchanged. */
function unsafeCountFactKey(key:unknown):boolean{
  return typeof key!=="string"||!/^[a-z][a-z0-9_]{0,79}$/i.test(key)||
    ["__proto__","prototype","constructor"].includes(key)||
    /(?:^|_)(?:price|stock|inventory|verified|quote|order|payment|paid|refund|entitlement|warranty|policy|sla)(?:_|$)/i.test(key);
}

function readSourceBoundCountFirst(input:CommerceRuntimeInput,state:ConversationCommerceState,revision:number):{kind:"not_applicable"}|{kind:"unresolved"}|{kind:"resolved";path:string;amount:number;unit:string}{
  const frame=input.semantic_frame;
  const facts=state.customer_constraints.customer_reported_facts;
  if(!isRecord(facts))return {kind:"not_applicable"};
  const fail={kind:"unresolved"} as const;
  const typedKey=frame?.operation==="ASK_FACT"&&frame.intent==="customer_fact_recall"&&frame.requested_facts.length===1
    ?frame.requested_facts[0]:null;
  const typed=typedKey&&!unsafeCountFactKey(typedKey)&&Object.prototype.hasOwnProperty.call(facts,typedKey)&&
    isRecord(facts[typedKey])&&facts[typedKey].source_count_order==="count_first"&&
    facts[typedKey].source_count_origin!=="literal_customer_clause"?[typedKey,facts[typedKey]] as const:null;
  const literal=Object.entries(facts).filter(([key,row])=>isRecord(row)&&
    row.source_count_origin==="literal_customer_clause"&&typeof row.source_subject_text==="string"&&
    typeof row.source_unit_text==="string"&&countObservationQueryMatches(input.text,row.source_subject_text,row.source_unit_text));
  if(literal.length>1||typed&&literal.length)return fail;
  const entry=typed??literal[0];
  if(!entry)return {kind:"not_applicable"};
  const [key,row]=entry,raw=!typed;
  if(!isRecord(row)||!(row.source_count_order==="count_first" || raw && row.source_count_order==="subject_first")||
    !Number.isSafeInteger(revision)||revision<1||!input.company_id||!input.conversation_id||!input.source_message_id)return fail;
  if(frame&&(frame.operation!=="ASK_FACT"||frame.confidence<0.90||frame.ambiguity.is_ambiguous||
    frame.customer_correction||frame.additive||frame.explicit_negations.length||frame.entities.length||
    frame.customer_facts?.length||frame.requested_facts.length!==1||unsafeCountFactKey(frame.requested_facts[0])||
    (frame.demands??[]).some(d=>d.source_type!=="general"||d.requested_facts.length!==1||
      d.requested_facts[0]!==frame.requested_facts[0]||d.ambiguity.is_ambiguous||d.customer_correction||d.explicit_negations.length)))return fail;
  if(!raw&&!frame)return fail;
  const val=row.value,provenance=row.provenance;
  if(!isRecord(val)||typeof val.amount!=="number"||typeof val.unit!=="string"||
     !isRecord(provenance)||provenance.source_type!=="customer"||
     typeof provenance.source_message_id!=="string"||!provenance.source_message_id||
     provenance.source_message_id===input.source_message_id||typeof row.source_text!=="string")return fail;
  const subjectFirst=raw && row.source_count_order==="subject_first";
  const proof=subjectFirst?literalLengthObservation(row.source_text,val.amount,val.unit):countFirstObservation(row.source_text,val.amount,val.unit);
  if(!proof||proof.rawSubject!==row.source_subject_text||proof.writtenUnit!==row.source_unit_text||
     !countObservationQueryMatches(input.text,proof.rawSubject,proof.writtenUnit))return fail;
  if(raw&&(!subjectFirst && key!==sourceLiteralCountKey(proof.rawSubject,proof.writtenUnit)||
    provenance.company_id!==input.company_id||provenance.conversation_id!==input.conversation_id||
    row.source_count_visibility!=="exact_recall_only"||
    typeof row.source_count_recorded_revision!=="number"||!Number.isSafeInteger(row.source_count_recorded_revision)||
    typeof row.source_count_expires_after_revision!=="number"||!Number.isSafeInteger(row.source_count_expires_after_revision)||
    row.source_count_expires_after_revision!==row.source_count_recorded_revision+LITERAL_COUNT_REVISION_TTL||
    revision<row.source_count_recorded_revision||revision>row.source_count_expires_after_revision||
    (!subjectFirst && !sourceBoundCustomerDeclarationClauses(row.source_text).includes(row.source_text))))return fail;
  const subject=proof.rawSubject.toLowerCase(),unit=proof.writtenUnit.toLowerCase();
  if(!(frame?.demands??[]).every(d=>d.source_quote.normalize("NFKC").trim()===input.text.normalize("NFKC").trim()&&
     d.subject_refs.every(ref=>ref.normalize("NFKC").toLowerCase()===subject)))return fail;
  const history=(input.history??[]).filter(h=>["visitor","user","customer"].includes(h.role));
  // Typed speech-owned facts always require the actual original ID. A raw
  // CURRENT canonical observation already owns a committed source ID and
  // tenant/ticket provenance. Only the legacy all-ID-less projection can
  // corroborate its unique literal source clause without claiming an ID
  // readback; any supplied IDs keep the exact ID requirement.
  const allIdless=raw&&!subjectFirst&&history.length>0&&history.every(h=>!h.id);
  const origins=history.filter(h=>allIdless
    ?countObservationClauses(h.content).filter(clause=>clause===row.source_text).length===1
    :h.id===provenance.source_message_id);
  if(origins.length!==1||countObservationClauses(origins[0].content).filter(clause=>clause===row.source_text).length!==1||
    (raw&&history.indexOf(origins[0])>LITERAL_COUNT_REVISION_TTL))return fail;
  const later=history.slice(0,history.indexOf(origins[0])).filter(h=>h.id!==input.source_message_id);
  if(later.some(h=>countObservationConflict(h.content,proof.rawSubject,proof.writtenUnit,val.amount as number)))return fail;
  return {kind:"resolved",path:"customer_constraints.customer_reported_facts."+key+".value.amount",amount:val.amount,unit:proof.writtenUnit};
}

export async function runCommerceStateRuntime(
  db: CommerceStateDbClient,
  input: CommerceRuntimeInput,
): Promise<CommerceRuntimeOutcome | null> {
  const recapOriginalText = String(input.text);
  const originalText = clean(input.text);
  const text = customerBusinessText(requirementMutationText(originalText));
  if (!originalText || !input.conversation_id || !input.company_id || !input.source_message_id) return null;

  const language = input.language;

  // Bind adapter-extracted scopes against committed context before semantic
  // inference, so ambiguity is read-only and a unique update can win the
  // shared reply precedence without a phrase-specific generate-reply branch.
  const contextualBefore = await loadCommerceState(db, input.conversation_id, input.company_id);
  if (!text) return { authority: "CONVERSATION_STATE", reply: null,
    revision: contextualBefore.revision, persist_result: "read_only",
    reason: "read_only_handoff_control", route: "commerce_state_answer" };
  // Evidence belongs to the complete generic ADD proof plan. It cannot leave
  // that shape through attributes, a specialized fact, missing subjects or an
  // alternate intent and then reach an independent generic writer/Memory path.
  // F5: a customer-only requirement whose stated background is neither
  // admitted nor positively separated (with or without optional evidence)
  // gets a truthful request to restate that detail. It is never sent to an
  // unrelated KB lookup and never asked for a measurement or quantity it did
  // not give. A real merchant question, or a background clause about the
  // merchant (second person), keeps its original grounded path.
  const f5Frame=input.semantic_frame;
  const f5Evidence=semanticFactEvidencePresence(f5Frame??{})==="present";
  const f5Bound=f5Evidence?bindCustomerFactEvidence(recapOriginalText,f5Frame??{}):null;
  const f5Background=(f5Frame?.demands??[]).filter(d=>!d.subject_refs.length);
  const f5Unresolved=(!f5Bound||f5Bound.valid)&&isF4PureAddBackgroundFrame(f5Frame)&&
    !!f5Frame?.customer_facts?.length&&!sourceBoundInformationSeeking(recapOriginalText)&&
    !f5Background.some(d=>/\b(?:you|your|yours)\b|你|您|貴|贵/iu.test(d.source_quote.normalize("NFKC")))&&
    sourceBoundRequirementAddition({...input,text:recapOriginalText},contextualBefore.state,contextualBefore.revision)?.kind!=="handled";
  const factEvidenceUpdate=isEvidenceOnlyCustomerFactUpdate(f5Frame);
  const unresolvedFactEvidence=factEvidenceUpdate&&!sourceBoundEvidenceOnlyFactAddition({...input,text:recapOriginalText},contextualBefore.state);
  if(f5Unresolved||unresolvedFactEvidence||(f5Evidence&&((!isF4AddBackgroundFrame(f5Frame)&&!factEvidenceUpdate)||!f5Bound!.valid))){
    const reply=(f5Unresolved||unresolvedFactEvidence)&&f5Bound?.valid!==false
      ?(language==="en"
        ?"I have not recorded this yet because I could not confirm one of the details you mentioned. Could you tell me again what you need and restate that detail?"
        :language==="zh-CN"?"我暂时未记录这次内容，因为你提到的其中一项资料我未能确认。可以再讲清楚你的需要和该项资料吗？"
        :"我暫時未記錄今次內容，因為你提到嘅其中一項資料我未能確認。可唔可以再講清楚你嘅需要同嗰項資料？")
      :(language==="en"
        ?"Which item do you want to update? Please restate the exact measurement or quantity and its unit."
        :language==="zh-CN"?"你想更改哪一项？请重新说明确切的尺寸或数量，以及单位。"
        :"你想更改邊一項？請重新講清楚確實嘅尺寸或數量，同埋單位。");
    return {authority:"CONVERSATION_STATE",reply,revision:contextualBefore.revision,
      persist_result:"read_only",reason:"contextual_targeted_clarification",route:"commerce_state_answer",
      contextual_decision:{route:"targeted_clarification",reason:"UNVERIFIED_CUSTOMER_REQUIREMENT",reply,updates:[]}};
  }
  input = { ...input, text };
  if (isCurrentRequirementsRecap(recapOriginalText, retainedRecapTargets(contextualBefore.state)) &&
    resolveEntityLifecyclePlan(text,contextualBefore.state).kind === "none") {
    return { authority: "CONVERSATION_STATE", reply: null,
      revision: contextualBefore.revision, persist_result: "read_only",
      reason: "read_only_current_requirements_recap", route: "commerce_state_answer" };
  }
  // Only a pure, accepted entity-status read may use this legacy recovery.
  // Never let it consume a stripped handoff clause or a mixed request.
  const sourceStatus = text === originalText
    ? sourceBoundLegacyStatusRead(input, contextualBefore.state, contextualBefore.revision)
    : {kind:"not_applicable" as const};
  if (sourceStatus.kind !== "not_applicable") {
    if (sourceStatus.kind === "resolved") {
      // Fresh exact-tenant/ticket readback must attest the same revision and
      // snapshot; a concurrent mutation or partial identity cannot answer.
      const fresh = await loadCommerceState(db,input.conversation_id,input.company_id,true);
      if (fresh.revision === contextualBefore.revision &&
          JSON.stringify(fresh.state) === JSON.stringify(contextualBefore.state)) {
        const decision = resolveCommerceAnswerAuthority({question:text,state:fresh.state,
          requested_state_path:sourceStatus.path,calculation_terms:[],calculation_currency:null,
          requires_professional_site_check:false});
        if (decision.authority === "CONVERSATION_STATE" && decision.state_path === sourceStatus.path)
          return {authority:decision.authority,reply:buildKnownStateAnswer(language,decision.state_path,
            decision.known_value,fresh.state),state_path:decision.state_path,revision:fresh.revision,
            persist_result:"read_only",reason:"read_only_memory_or_current_state_recall_resolved",route:"commerce_state_answer"};
      }
    }
    return {authority:"INSUFFICIENT_INFORMATION",reply:null,state_path:null,revision:contextualBefore.revision,
      persist_result:"read_only",reason:"read_only_memory_or_current_state_recall_unresolved",route:"commerce_state_answer"};
  }
  const sourceMeasurements = sourceAreaFrame(contextualBefore.state, contextualSourceContext(input,contextualBefore.revision),
    recapOriginalText, input.semantic_frame, input.history??[]);
  if(sourceMeasurements) input={...input,semantic_frame:sourceMeasurements};
  if(hasScopedAreaProposal(input.semantic_frame)){
    const preview=verifiedScopedAreaProposal({state:contextualBefore.state,context:contextualSourceContext(input,contextualBefore.revision),
      text:recapOriginalText,frame:input.semantic_frame,history:input.history});
    if(!preview||text!==originalText)return {authority:"INSUFFICIENT_INFORMATION",reply:null,revision:contextualBefore.revision,
      persist_result:"read_only",reason:"unverified_scoped_area_observation",route:"commerce_state_answer"};
    const applied=await persistCommerceTurn(db,{...input,text:recapOriginalText},[]);
    const readback=await loadCommerceState(db,input.conversation_id,input.company_id);
    const receipt=readScopedAreaReceipt(readback.state,contextualSourceContext(input,readback.revision));
    if(applied.result==="success"&&receipt&&readback.revision===applied.revision&&applied.revision===applied.previous_revision+1&&
      JSON.stringify(readback.state)===JSON.stringify(applied.state)&&receipt.recorded_revision===readback.revision&&
      receipt.source_message_id===input.source_message_id)
      return {authority:"CONVERSATION_STATE",reply:scopedAreaReply(receipt,language),revision:readback.revision,
        persist_result:"success",reason:SCOPED_AREA_REASON,state_path:SCOPED_AREA_PATH,route:"commerce_state_answer"};
    return {authority:"INSUFFICIENT_INFORMATION",reply:null,revision:readback.revision,persist_result:applied.result,
      reason:"unverified_scoped_area_readback",route:"commerce_state_answer"};
  }
  if(hasPairedSiteProposal(input.semantic_frame)){
    const preview=verifiedPairedSiteProposal({state:contextualBefore.state,context:contextualSourceContext(input,contextualBefore.revision),
      text:recapOriginalText,frame:input.semantic_frame,history:input.history});
    if(!preview||text!==originalText)return {authority:"INSUFFICIENT_INFORMATION",reply:null,revision:contextualBefore.revision,
      persist_result:"read_only",reason:"unverified_paired_site_observation",route:"commerce_state_answer"};
    const applied=await persistCommerceTurn(db,{...input,text:recapOriginalText},[]);
    const readback=await loadCommerceState(db,input.conversation_id,input.company_id);
    const receipt=readPairedSiteReceipt(readback.state,contextualSourceContext(input,readback.revision));
    if(applied.result==="success"&&receipt&&readback.revision===applied.revision&&applied.revision===applied.previous_revision+1&&
      JSON.stringify(readback.state)===JSON.stringify(applied.state)&&receipt.recorded_revision===readback.revision&&
      (receipt.scope_source_message_id??receipt.source_message_id)===input.source_message_id)
      return {authority:"CONVERSATION_STATE",reply:pairedSiteReply(receipt,language),revision:readback.revision,
        persist_result:"success",reason:PAIRED_SITE_REASON,state_path:PAIRED_SITE_PATH,route:"commerce_state_answer"};
    return {authority:"INSUFFICIENT_INFORMATION",reply:null,revision:readback.revision,persist_result:applied.result,
      reason:"unverified_paired_site_readback",route:"commerce_state_answer"};
  }
  // A fully proved pure ADD is not a calculation merely because its
  // background contains a total budget. Actual arithmetic retains its route.
  const f4InitialProof=isF4PureAddBackgroundFrame(input.semantic_frame)&&
    hasF4ContextProof(sourceBoundRequirementAddition({...input,text:recapOriginalText},contextualBefore.state,contextualBefore.revision));
  // A historical/conditional calculation over values supplied in this turn
  // is read-only: derive a bounded answer from the source message and return
  // before any Commerce persistence call.
  if ((!f4InitialProof||f4ExplicitArithmeticRequest(text)) && isHistoricalOrConditionalCustomerCalculationRequest(text)) {
    const loaded = await loadCommerceState(db, input.conversation_id, input.company_id);
    const typed = deriveTypedCustomerCalculation({
      question: text,
      current_source_message_id: input.source_message_id,
      recent_messages: input.history,
    });
    if (typed.status === "ready" && typed.terms.length) {
      const quantity = typed.quantity ?? 1;
      const perUnit = typed.terms.filter((term) => term.charge_basis === "per_unit")
        .reduce((sum, term) => sum + term.amount, 0);
      const perOrder = typed.terms.filter((term) => term.charge_basis === "per_order")
        .reduce((sum, term) => sum + term.amount, 0);
      const result = Math.round((perUnit * quantity + perOrder) * 100) / 100;
      return {
        authority: "CONVERSATION_STATE", reply: null,
        revision: loaded.revision, persist_result: "read_only",
        reason: "read_only_customer_calculation",
        route: "commerce_state_answer",
        calculation: {
          expression: `${perUnit} × ${quantity} + ${perOrder}`,
          result, currency: typed.terms[0].currency,
        },
      };
    }
    return { authority: "CONVERSATION_STATE", reply: null, revision: loaded.revision,
      persist_result: "read_only", reason: "read_only_customer_calculation", route: "commerce_state_answer" };
  }


  const goalLifecycle = contextualGoalLifecycle(input, contextualBefore.state,
    contextualSourceContext(input, contextualBefore.revision));
  if (goalLifecycle) {
    const persisted = await persistCommerceTurn(db, input, []);
    const goal = persisted.state.customer_constraints.contextual_goal as SourceBoundContextualGoal | undefined;
    const committed = persisted.result === "success" &&
      persisted.revision === persisted.previous_revision + 1 &&
      goal?.goal_id === goalLifecycle.goal.goal_id && goal.status === goalLifecycle.status &&
      goal.status_source_message_id === input.source_message_id &&
      goal.status_recorded_revision === persisted.revision;
    return { authority: "CONVERSATION_STATE", reply: null, revision: persisted.revision,
      persist_result: persisted.result, route: "commerce_state_answer",
      reason: committed ? "contextual_goal_lifecycle_committed" : "contextual_goal_lifecycle_uncommitted" };
  }
  const lifecycleIntent = resolveBoundLifecyclePlan(input, contextualBefore.state);
  const proposedLifecycle=verifiedLifecycleProposal(input,contextualBefore.state);
  if(proposedLifecycle && !acceptedLifecycleEntityRef(input,contextualBefore.state)){
    // A confident model interpretation outside the existing lexical safety
    // gate must not silently disappear, nor may it become a mutation.
    const item=clean(String(proposedLifecycle.entity.attributes.product_name ??
      proposedLifecycle.entity.model ?? proposedLifecycle.entity.attributes.name ?? ""),120);
    if(item){
      const cancel=proposedLifecycle.action==="cancelled";
      return {authority:"CONVERSATION_STATE",reply:language==="en"
        ? `Do you want to ${cancel?"cancel":"pause"} ${item}? Please confirm.`
        : language==="zh-CN"
        ? `请确认：你是想${cancel?"取消":"暂缓"}「${item}」吗？`
        : `請確認：你係想${cancel?"取消":"暫緩"}「${item}」嗎？`,
        revision:contextualBefore.revision,persist_result:"read_only",
        reason:"unmatched_semantic_lifecycle_requires_confirmation",
        route:"commerce_state_answer"};
    }
  }
  if (lifecycleIntent.kind === "ambiguous") {
    const cancel=lifecycleIntent.action === "cancelled";
    return { authority: "CONVERSATION_STATE", reply: language === "en"
      ? (cancel ? "Which product should I cancel? Please name the product." : "Which product should I pause? Please name the product category.")
      : (cancel ? "想取消邊項產品？請講明產品名稱。" : "想暫緩邊項產品？請講明產品名稱。"),
      revision: contextualBefore.revision, persist_result: "read_only",
      reason: "ambiguous_lifecycle_target", route: "commerce_state_answer" };
  }
  // Repeating the same final lifecycle instruction is a source-bound read-only
  // acknowledgement. Preserve the original mutation provenance and revisions.
  if (lifecycleIntent.kind === "mutation" && !splitCustomerOperationClauses(text).some(clause=>
    resolveEntityLifecyclePlan(clause,contextualBefore.state).kind === "none" && hasExplicitSupportedMutation(clause)) && lifecycleIntent.plans.every(plan=>
    contextualBefore.state.entities.some(entity=>(plan.target_entity_id?entity.entity_id===plan.target_entity_id:entity.category===plan.target_category) && entity.status===plan.action)) && !lifecycleIntent.plans.some(plan=>plan.focus_category && plan.focus_category!==contextualBefore.state.current_topic)) {
    // Preserve the existing exact-source durable reply receipt on replay. A
    // later customer turn remains a read-only lifecycle acknowledgement.
    const {data:stored,error:memoryError}=await db.from("conversation_memory_state").select("company_id,memory").eq("conversation_id",input.conversation_id).maybeSingle();
    const {data:commerce,error:commerceError}=await db.from("conversation_commerce_state").select("company_id,source_message_id,revision,state").eq("conversation_id",input.conversation_id).maybeSingle();
    if(!memoryError && !commerceError && isRecord(stored) && stored.company_id===input.company_id && isCanonicalConversationMemory(stored.memory) && isRecord(commerce) && typeof commerce.company_id==="string" && isConversationCommerceState(commerce.state)) {
      const receipt=resumeCommittedLifecycleReply({conversation_id:input.conversation_id,company_id:input.company_id,source_message_id:input.source_message_id,memory:stored.memory,commerce:{company_id:commerce.company_id,source_message_id:typeof commerce.source_message_id==="string"?commerce.source_message_id:null,revision:Number(commerce.revision),state:commerce.state}});
      if(receipt)return {authority:"CONVERSATION_STATE",reply:receipt.reply,revision:receipt.committed_revision,persist_result:"success",reason:"authoritative_scoped_lifecycle_applied",route:"commerce_state_answer",trusted_lifecycle_commit:receipt};
    }
    const names=lifecycleIntent.plans.map(plan=>contextualBefore.state.entities.find(entity=>plan.target_entity_id?entity.entity_id===plan.target_entity_id:entity.category===plan.target_category)!).map(entity=>entityLabel(entity,language));
    const cancelled=lifecycleIntent.plans.every(plan=>plan.action==="cancelled");
    return {authority:"CONVERSATION_STATE",reply:language==="en"?names.join("; ")+(cancelled?" has already been cancelled.":" remains paused."):names.join("、")+(cancelled?"已取消。":"仍然暫緩。"),revision:contextualBefore.revision,persist_result:"read_only",reason:"read_only_lifecycle_already_applied",route:"commerce_state_answer"};
  }
  // A multi-scope allocation with no interpreted entity and no current
  // source-attested subject cannot borrow a different product from old raw
  // history. The original generic count parser only detects the structure;
  // exact entities come from committed, customer-owned canonical state.
  // Preserve an explicitly named new item, corrections, read-only questions
  // and valid additive instructions on their existing guarded paths.
  // A verified research goal may exist before an item is materialized.
  // It is not authority to derive a new allocation from an unparsed turn.
  const activeContextualGoal = readSourceBoundContextualGoal(contextualBefore.state,
    contextualSourceContext(input, contextualBefore.revision));
  const unboundAllocation = !input.semantic_frame &&
    (activeContextualGoal !== null || contextualBefore.state.entities.some(entity=>
      !["cancelled","deferred","superseded"].includes(entity.status))) &&
    isAllocationBreakdown(text) &&
    !isReadOnlyCommerceQuestion(text,input.semantic_frame) &&
    !detectQuantityCorrectionSignal(text) &&
    !detectAdditiveEntityCreationSignal(text) &&
    buildGenericCommerceEntityHints([text]).length===0 &&
    !contextualBefore.state.entities.some(entity=>
      entity.provenance.source_type==="customer" &&
      sourceOwnedSubjectLabels(entity).some(label=>matchesReferenceLabel(text,label)));
  if(unboundAllocation){
    const reply=language==="en"
      ? "Which recorded product or service do these quantities refer to? Please name the item before I update its allocation."
      : language==="zh-CN"
      ? "这些数量是指哪件已记录的产品或哪项服务？请先确认项目，我才会更新分配。"
      : "呢啲數量係指邊件已記錄嘅產品或邊項服務？請先確認項目，我先會更新分配。";
    const contextual_decision:ContextualDecision={
      route:"targeted_clarification",reason:"SOURCE_ENTITY_UNBOUND",
      reply,updates:[],
    };
    return {authority:"CONVERSATION_STATE",reply,
      revision:contextualBefore.revision,persist_result:"read_only",
      reason:"contextual_targeted_clarification",
      route:"commerce_state_answer",contextual_decision};
  }
  let contextualDecision = resolveContextualTurn(input, contextualBefore.state,
    contextualSourceContext(input, contextualBefore.revision));
  const customerJourney = resolveCustomerJourneyTurn(input, contextualBefore.state);
  if (contextualDecision.route === "targeted_clarification") {
    return {
      authority: "CONVERSATION_STATE", reply: contextualDecision.reply,
      revision: contextualBefore.revision, persist_result: "read_only",
      reason: "contextual_targeted_clarification",
      route: "commerce_state_answer", contextual_decision: contextualDecision,
    };
  }

  // Resolve known scoped/aggregate facts before generic clarification.
  if (detectsConstraintRecall(text) || detectsPortfolioRecall(text) || detectsQuoteReadyRecall(text) || detectsQuoteProvenanceRecall(text) || detectsBrandRequirementRecall(text)) {
    const loaded = await loadCommerceState(db, input.conversation_id, input.company_id);
    if (detectsConstraintRecall(text)) {
      const resolved = buildScopedConstraintAnswer(input, loaded.state);
      if (resolved) return { authority: "CONVERSATION_STATE", reply: resolved.reply, revision: loaded.revision, persist_result: "read_only", reason: "read_only_scoped_constraint_recall_resolved", state_path: resolved.path, route: "commerce_state_answer" };
    }
    if (detectsPortfolioRecall(text) || detectsQuoteReadyRecall(text)) {
      const quoteReady = detectsQuoteReadyRecall(text);
      return { authority: "CONVERSATION_STATE", reply: buildEntityPortfolioAnswer(loaded.state, language, quoteReady), revision: loaded.revision, persist_result: "read_only", reason: quoteReady ? "read_only_quote_ready_entities_resolved" : "read_only_entity_portfolio_resolved", state_path: "commerce.authoritative_projection", route: "commerce_state_answer" };
    }
    if (detectsQuoteProvenanceRecall(text)) return { authority: "CONVERSATION_STATE", reply: buildQuoteProvenanceAnswer(loaded.state, language), revision: loaded.revision, persist_result: "read_only", reason: "read_only_quote_provenance_resolved", state_path: "commerce.authoritative_projection", route: "commerce_state_answer" };
    if (detectsBrandRequirementRecall(text) && typeof loaded.state.customer_constraints.brand_required === "boolean") {
      const required = loaded.state.customer_constraints.brand_required;
      const reply = language === "en" ? required ? "Yes. A specific brand is currently required." : "No. You said a specific brand is not mandatory." : language === "zh-CN" ? required ? "是，目前必须指定品牌。" : "不是，你之前说品牌并非必须指定。" : required ? "係，而家必須指定品牌。" : "唔係，你之前講過品牌並非必須指定。";
      return { authority: "CONVERSATION_STATE", reply, revision: loaded.revision, persist_result: "read_only", reason: "read_only_brand_requirement_resolved", state_path: "customer_constraints.brand_required", route: "commerce_state_answer" };
    }
  }

  // Aggregate technician-check questions resolve from the committed snapshot
  // before generic quantity routing or persistence, so a read cannot create a
  // semantic event or rebind the pending facts' provenance.
  if (isReadOnlyCurrentStateAggregateQuery(text, input.semantic_frame) || /(?:有咩|有什么|what).{0,18}(?:仲未|還沒|还没|未|not yet|outstanding|pending).{0,12}(?:confirm|確認|确认)/i.test(text)) {
    const loaded = await loadCommerceState(db, input.conversation_id, input.company_id);
    const aggregateResolution = resolvePendingCheckAggregateQuery(input, loaded.state, loaded.revision);
    if (aggregateResolution) {
      return { ...aggregateResolution, revision: loaded.revision, persist_result: "read_only", route: "commerce_state_answer" };
    }
  }

  // A complete source-bound statement plus an independent merchant question
  // is not a dimension-comparison-only turn. The whole-turn interrogative
  // classifier must not consume its customer-owned statement before the
  // existing CAS reducer can validate it. This flag does not grant a write.
  const mixedDimensionStatement = sourceBoundMixedDimensionStatement(input);
  // Dimension/attribute questions must be bound before the generic recall
  // shortcut. Otherwise an article such as "一部598mm" can be mistaken for
  // a quantity target and inherit the first active entity's known quantity.
  if (
    !mixedDimensionStatement &&
    parseCommerceDimensionMeasurement(text) &&
    isReadOnlyCommerceQuestion(text, input.semantic_frame) &&
    !(contextualDecision.route === "product_guidance" && contextualDecision.requires_generated_guidance &&
      input.semantic_frame?.operation === "ASK_FACT" && input.semantic_frame.entities.some(item =>
        Object.keys(item.constraints).some(key => dimensionKeyAxis(key)))) &&
    !establishesDurableProductResearch(text)
  ) {
    const loaded = await loadCommerceState(db, input.conversation_id, input.company_id);
    const attributeResolution = resolveReadOnlyAttributeConstraintQuery(
      input,
      loaded.state,
      loaded.revision,
    );
    if (attributeResolution) {
      return {
        ...attributeResolution,
        revision: loaded.revision,
        persist_result: "read_only",
        route: "commerce_state_answer",
      };
    }
  }

  if (detectPreorderUnpaidIntent(text)) {
    const loaded = await loadCommerceState(db, input.conversation_id, input.company_id);
    const hasActiveEntity = loaded.state.entities.some(
      (entity) => entity.status !== "cancelled" && entity.status !== "deferred",
    );
    if (hasActiveEntity) {
      return {
        authority: "CONVERSATION_STATE",
        reply: buildPreorderUnpaidAnswer(language, loaded.state),
        revision: loaded.revision,
        persist_result: "read_only",
        reason: "preorder_intent_acknowledged_without_order_or_payment_promotion",
        state_path: "commerce.authoritative_projection",
        route: "commerce_state_answer",
      };
    }
  }

  const sourceCountRead=readSourceBoundCountFirst(input,contextualBefore.state,contextualBefore.revision);
  if(sourceCountRead.kind!=="not_applicable"){
    if(sourceCountRead.kind==="unresolved")return {authority:"INSUFFICIENT_INFORMATION",reply:null,
      state_path:null,revision:contextualBefore.revision,persist_result:"read_only",
      reason:"read_only_memory_or_current_state_recall_unresolved",route:"commerce_state_answer"};
    const decision=resolveCommerceAnswerAuthority({question:text,state:contextualBefore.state,
      requested_state_path:sourceCountRead.path,calculation_terms:[],calculation_currency:null,
      requires_professional_site_check:false});
    if(decision.authority!=="CONVERSATION_STATE"||decision.state_path!==sourceCountRead.path||
       decision.known_value!==sourceCountRead.amount)return {authority:"INSUFFICIENT_INFORMATION",reply:null,
      state_path:null,revision:contextualBefore.revision,persist_result:"read_only",
      reason:"read_only_memory_or_current_state_recall_unresolved",route:"commerce_state_answer"};
    return {authority:"CONVERSATION_STATE",reply:buildKnownStateAnswer(language,sourceCountRead.path,
      String(sourceCountRead.amount)+" "+sourceCountRead.unit,contextualBefore.state),
      state_path:sourceCountRead.path,revision:contextualBefore.revision,persist_result:"read_only",
      reason:"read_only_memory_or_current_state_recall_resolved",route:"commerce_state_answer"};
  }

  // READ_ONLY_MEMORY_OR_CURRENT_STATE_RECALL is resolved from the already
  // committed snapshot. Do not call the state RPC: even an identical payload
  // would create a semantic event/revision and could rebind fact provenance to
  // this question rather than the customer turn that supplied the fact.
  const validatedCustomerFactUpdate = Boolean(input.semantic_frame &&
    input.semantic_frame.confidence >= 0.72 && !input.semantic_frame.ambiguity.is_ambiguous &&
    ["UPDATE_ITEM", "ADD_ITEM"].includes(input.semantic_frame.operation) &&
    input.semantic_frame.customer_facts?.length);
  if (
    !validatedCustomerFactUpdate && !mixedDimensionStatement &&
    isReadOnlyMemoryOrCurrentStateRecall(text, input.semantic_frame) &&
    !input.trusted_product_topic_focus &&
    !/(?:講返|说回|講回|返去|回到|back to|return to|about that)/i.test(text) &&
    !detectExplicitCalculationRequest(text) &&
    contextualDecision.route !== "product_guidance" &&
    customerJourney.status !== "advance"
  ) {
    const loaded = await loadCommerceState(db, input.conversation_id, input.company_id);
    const quantityRead = canonicalQuantityReferent(input, loaded.state, loaded.revision);
    if(quantityRead.kind==="resolved"&&quantityRead.entity.quantity_evidence){
      const rows=await verifiedQuantitySources(db,input,loaded.state);
      if(!rows||!verifyCommerceQuantityEvidence(quantityRead.entity,{...input,revision:loaded.revision},rows))return{authority:"INSUFFICIENT_INFORMATION",reply:null,state_path:null,revision:loaded.revision,persist_result:"read_only",reason:"quantity_field_source_not_verified",route:"commerce_state_answer"};
    }
    if (quantityRead.kind === "unresolved") return {
      authority: "INSUFFICIENT_INFORMATION", state_path: null, reply: null,
      revision: loaded.revision, persist_result: "read_only",
      reason: "read_only_memory_or_current_state_recall_unresolved", route: "commerce_state_answer",
    };
    const requestedStatePath = compatibleQuantityStatePath(input, loaded.state,
      quantityRead.kind === "resolved" ? quantityRead.entity : null);
    if (requestedStatePath === RETIRED_LEGACY_COUNT_RECALL) return {
      authority: "INSUFFICIENT_INFORMATION", state_path: null, reply: null,
      revision: loaded.revision, persist_result: "read_only",
      reason: "read_only_memory_or_current_state_recall_unresolved", route: "commerce_state_answer",
    };
    const decision = resolveCommerceAnswerAuthority({
      question: text,
      state: loaded.state,
      requested_state_path: requestedStatePath,
      calculation_terms: [],
      calculation_currency: null,
      requires_professional_site_check: false,
    });
    const quantityPath=decision.state_path?.match(/^entities\.(\d+)\.quantity$/u);
    if(quantityPath){
      const entity=loaded.state.entities[Number(quantityPath[1])];
      const rows=entity?.quantity_evidence&&quantityRead.kind!=="resolved"?await verifiedQuantitySources(db,input,loaded.state):null;
      if(!entity||knownCommerceQuantity(entity)===null||entity.quantity_evidence&&quantityRead.kind!=="resolved"&&(!rows||!verifyCommerceQuantityEvidence(entity,{...input,revision:loaded.revision},rows)))return{authority:"INSUFFICIENT_INFORMATION",reply:null,state_path:null,revision:loaded.revision,persist_result:"read_only",reason:"quantity_field_source_not_verified",route:"commerce_state_answer"};
    }
    if (decision.authority === "CONVERSATION_STATE" && decision.state_path) {
      return {
        authority: decision.authority,
        state_path: decision.state_path,
        reply: buildKnownStateAnswer(
          language,
          decision.state_path,
          decision.known_value,
          loaded.state,
        ),
        revision: loaded.revision,
        persist_result: "read_only",
        reason: "read_only_memory_or_current_state_recall_resolved",
        route: "commerce_state_answer",
      };
    }
    return {
      authority: decision.authority,
      state_path: decision.state_path ?? null,
      reply: null,
      revision: loaded.revision,
      persist_result: "read_only",
      reason: "read_only_memory_or_current_state_recall_unresolved",
      route: "commerce_state_answer",
    };
  }


  // A source-bound pure customer-fact recall that reached no compatible
  // reader above is still read-only. Do not let it reach the reducer/RPC
  // merely because the older lexical recall vocabulary did not recognize it.
  const recallFrame = input.semantic_frame;
  // Older Readings can carry a requested service facet without a demand array.
  // A single inclusion question with an existing subject supplies no write intent.
  const serviceInclusionRead = recallFrame?.requested_facts.includes("removal_service") &&
    !recallFrame.demands?.length && !mixedDimensionStatement && !input.trusted_product_topic_focus &&
    recallFrame.referents.some(ref => ref.source === "persistent_state" && ref.confidence >= 0.90 &&
      contextualBefore.state.entities.some(entity => entity.entity_id === ref.ref &&
        entity.status !== "cancelled" && entity.status !== "deferred")) &&
    recallFrame.entities.length === 0 && splitCustomerOperationClauses(text).length === 1;
  if (recallFrame?.operation === "ASK_FACT" && (serviceInclusionRead || recallFrame.intent === "customer_fact_recall") &&
      recallFrame.confidence >= 0.90 && !recallFrame.ambiguity.is_ambiguous &&
      !recallFrame.customer_correction && !recallFrame.additive &&
      !recallFrame.explicit_negations.length && !recallFrame.customer_facts?.length &&
      recallFrame.requested_facts.length > 0 &&
      recallFrame.entities.every(entity => !Object.keys(entity.attributes).length &&
        !Object.keys(entity.constraints).length) &&
      [recallFrame.transaction_state, recallFrame.payment_state, recallFrame.booking_state,
        recallFrame.fulfillment_state].every(value => ["none", "unknown"].includes(value)) &&
      (serviceInclusionRead || (recallFrame.demands ?? []).length > 0) &&
      (recallFrame.demands ?? []).every(demand => demand.source_type === "general" &&
        !demand.ambiguity.is_ambiguous && !demand.customer_correction &&
        !demand.explicit_negations.length &&
        demand.source_quote.normalize("NFKC").trim() === text.normalize("NFKC").trim())) {
    return { authority: "INSUFFICIENT_INFORMATION", reply: null, state_path: null,
      revision: contextualBefore.revision, persist_result: "read_only",
      reason: "read_only_memory_or_current_state_recall_unresolved", route: "commerce_state_answer" };
  }

  const historyTexts = (input.history ?? []).filter((turn) => turn.role === "visitor" || turn.role === "user" || turn.role === "customer").slice(0, MAX_HISTORY_TURNS).map((turn) => clean(turn.content));
  const conversationTexts = [text, ...historyTexts];
  const deterministicHints = buildCommerceEntityHints(conversationTexts);
  const semanticHints = semanticFrameToEntityHints(input.semantic_frame);
  const industry = resolveIndustryRuntime({texts:conversationTexts, semantic_frame:input.semantic_frame});
  const proposedHints = input.semantic_frame ? semanticHints : mergeCommerceEntityHints(industry.hints, deterministicHints);
  const canonicalHints: CommerceTurnEntityHint[] = contextualBefore.state.entities.map(entity=>({
    entity_id:entity.entity_id,category:entity.category,model:entity.model,brand:entity.brand,
    aliases:[entity.category,entity.model,entity.attributes.sku,entity.attributes.product_name]
      .filter((v):v is string=>typeof v==="string"&&v.length>=2),
  }));
  const mergedHints = mergeCommerceEntityHints(proposedHints.map(hint=>{
    const identities=[hint.model,hint.attributes?.sku,hint.attributes?.product_name]
      .filter((v):v is string=>typeof v==="string"&&v.length>=2);
    // An unknown explicit identity cannot fall back to its category alias.
    const labels=identities.length ? identities : hint.aliases??[];
    const targets=canonicalHints.filter(canonical=>canonical.category===hint.category &&
      labels.some(label=>typeof label==="string" && canonical.aliases?.some(alias=>alias.toLowerCase()===label.toLowerCase())));
    return targets.length===1 && detectQuantityCorrectionSignal(text)
      ? {...hint,entity_id:targets[0].entity_id} : hint;
  }),canonicalHints);
  // Never materialize the same customer-authored item a second time simply
  // because a generic fallback parser included a trailing question/purpose
  // clause in its proposed name. A single interpreted item must independently
  // match the Visitor's *current* name, exact count and written unit. If it
  // refers to prior state, only the existing customer-source entity_id is
  // eligible. This filter can REMOVE a duplicate hint; it grants no mutation,
  // quantity, transaction, or B2 authority and never scans old raw history.
  const singleSubject = (() => {
    const frame=input.semantic_frame;
    if(!frame || frame.operation!=="ADD_ITEM" || frame.ambiguity.is_ambiguous ||
       frame.entities.length!==1)return null;
    const entity=frame.entities[0];
    if(entity.confidence<0.90 || typeof entity.name!=="string" ||
       entity.name.trim().length<2 || entity.quantity===null ||
       !matchesReferenceLabel(text,entity.name) ||
       attestedItemQuantity(text,entity.name,entity.quantity,entity.unit)!==entity.quantity)return null;
    const existing=contextualBefore.state.entities.find(candidate=>
      candidate.entity_id===entity.entity_ref && candidate.provenance.source_type==="customer" &&
      !!candidate.provenance.source_message_id &&
      !["cancelled","deferred","superseded"].includes(candidate.status));
    if(!existing && frame.confidence<0.90)return null;
    return { name:clean(entity.name,160).toLowerCase(), quantity:entity.quantity,
      retainedId:existing?.entity_id??null,
      interpretedId:existing?null:semanticHints.find(hint=>
        clean(hint.attributes?.product_name,160).toLowerCase()===clean(entity.name,160).toLowerCase())?.entity_id??null };
  })();
  const hints = singleSubject ? mergedHints.filter(hint=>{
    if(contextualBefore.state.entities.some(entity=>entity.entity_id===hint.entity_id) ||
       hint.entity_id===singleSubject.retainedId ||
       hint.entity_id===singleSubject.interpretedId ||
       !hint.entity_id.startsWith("generic:"))return true;
    const candidate=clean(hint.attributes?.product_name,160).toLowerCase();
    const normalized=candidate.replace(/[嗎吗呢咩]+$/u,"");
    const sameCount=hint.quantity===undefined || hint.quantity===singleSubject.quantity;
    return !(sameCount && normalized.startsWith(singleSubject.name));
  }) : mergedHints;
  const runtimeInput = { ...input, industry_identifier: null };

  const persisted = await persistCommerceTurn(db, runtimeInput, hints);
  if (persisted.result === "unverified_customer_requirement") {
    // A rejected dimension proposal is not a storage outage. It never grants
    // write authority. An independent current answer request may still use
    // the ordinary response path, without promoting the rejected proposal.
    const rejected = runtimeInput.semantic_frame;
    if (persisted.dimension_rejected && rejected && rejected.confidence >= 0.90 &&
      !rejected.ambiguity.is_ambiguous && !rejected.additive &&
      ["ASK_FACT","UPDATE_ITEM"].includes(rejected.operation) &&
      [rejected.transaction_state,rejected.payment_state,rejected.booking_state,rejected.fulfillment_state]
        .every(value => ["none","unknown"].includes(value))) {
      const decision = resolveCustomerRequestDecision(runtimeInput.text, rejected);
      const normalized = runtimeInput.text.normalize("NFKC").replace(/\s+/gu," ").trim();
      const independentDemands = (decision.semantic_demands ?? []).filter(demand => {
        const quote = demand.source_quote.normalize("NFKC").replace(/\s+/gu," ").trim();
        return Boolean(quote && normalized.includes(quote) && !demand.ambiguity.is_ambiguous &&
          ["general","product","policy","unknown"].includes(demand.source_type) &&
          // A mutation cannot become a merchant lookup merely because the
          // older request classifier normalized an empty update demand.
          // On UPDATE_ITEM require a distinct actual question, not the update.
          (rejected.operation === "ASK_FACT" ||
            (quote !== normalized && looksInterrogative(quote))));
      });
      // ASK_FACT can be ordinary advice with no separate demand list. For a
      // mutation-classified turn, require a source-bound independent demand;
      // a pure update or withdrawal must never claim it was completed.
      const guidance = decision.kind === "guidance" &&
        ((rejected.operation === "ASK_FACT" && !rejected.customer_correction) ||
          independentDemands.some(demand => demand.source_type === "general" && !demand.customer_correction));
      const merchant = ["merchant_facts","mixed"].includes(decision.kind) &&
        independentDemands.some(demand => ["product","policy","unknown"].includes(demand.source_type) &&
          demand.requested_facts.length > 0 && !demand.customer_correction);
      if (guidance || merchant) return {
        authority: merchant ? "CURRENT_KB_REQUIRED" : "CONVERSATION_STATE",
        reply: null, revision: persisted.previous_revision, persist_result: "read_only",
        reason: "unverified_dimension_context_answer_only",
        route: merchant ? "commerce_kb_required" : "product_guidance",
      };
    }
    // No candidate was written; ask only for the missing proof. Preserve
    // the old exact rejection result consumed by B2 and Memory.
    const knownDimensionSubject = persisted.dimension_rejected && rejected?.entities.length === 1 &&
      matchesReferenceLabel(runtimeInput.text, rejected.entities[0].name) &&
      persisted.previous_state.entities.filter(entity =>
        entity.provenance.source_type === "customer" &&
        !["cancelled","deferred","superseded"].includes(entity.status) &&
        sourceOwnedSubjectLabels(entity).some(label =>
          label.normalize("NFKC").trim().toLowerCase() === rejected.entities[0].name.normalize("NFKC").trim().toLowerCase()) &&
        (entity.entity_id === rejected.entities[0].entity_ref ||
          sourceOwnedSubjectLabels(entity).some(label => label.normalize("NFKC").trim().toLowerCase() === rejected.entities[0].entity_ref.normalize("NFKC").trim().toLowerCase()))).length === 1;
    const reply = knownDimensionSubject
      ? language === "en" ? "Please confirm the exact measurement and unit for this requirement."
        : language === "zh-CN" ? "请确认这项要求的确切尺寸和单位。" : "請確認呢項要求嘅確實尺寸同單位。"
      : language === "en"
      ? "Which item do you want to update? Please restate the exact measurement or quantity and its unit."
      : language === "zh-CN"
      ? "你想更改哪一项？请重新说明确切的尺寸或数量，以及单位。"
      : "你想更改邊一項？請重新講清楚確實嘅尺寸或數量，同埋單位。";
    return { authority: "CONVERSATION_STATE", reply, revision: persisted.previous_revision,
      persist_result: "read_only", reason: "contextual_targeted_clarification", route: "commerce_state_answer",
      contextual_decision: { route: "targeted_clarification", reason: "UNVERIFIED_CUSTOMER_REQUIREMENT",
        reply, updates: [] } };
  }
  if (!["success", "no_semantic_change", "source_message_already_applied"].includes(persisted.result)) {
    // A proposed reducer snapshot is not authority until its CAS commit succeeds.
    // Preserve the failed receipt without returning an uncommitted acknowledgement.
    return { authority: "CONVERSATION_STATE", reply: null, revision: persisted.previous_revision,
      persist_result: persisted.result, reason: "commerce_state_commit_failed", route: "commerce_state_answer" };
  }
  const state = persisted.state;
  if (mixedDimensionStatement && persisted.result === "success") {
    // The dimension mutation is not a merchant answer or a transaction.
    // Verify the existing CAS receipt against the same scoped stored state
    // before continuing the independent question on the ordinary KB path.
    const actual = await loadCommerceState(db, input.conversation_id, input.company_id);
    if (actual.revision !== persisted.revision ||
        persisted.revision !== persisted.previous_revision + 1 ||
        JSON.stringify(actual.state) !== JSON.stringify(state))
      return { authority: "CONVERSATION_STATE", reply: null, revision: persisted.revision,
        persist_result: "dimension_commit_readback_unverified",
        reason: "dimension_commit_readback_unverified", route: "commerce_state_answer" };
    return { authority: "CURRENT_KB_REQUIRED", reply: null, revision: actual.revision,
      persist_result: "success", reason: "source_bound_dimension_with_merchant_question",
      route: "commerce_kb_required" };
  }
  // A dimension-only update may acknowledge only the committed same-owner
  // values, never a raw model proposal or a successful-looking RPC alone.
  const dimensionFrame = runtimeInput.semantic_frame;
  if (persisted.result === "success" && dimensionFrame?.operation === "UPDATE_ITEM" &&
      dimensionFrame.entities.length > 0 && !dimensionFrame.customer_facts?.length &&
      !dimensionFrame.requested_facts.length && (dimensionFrame.demands ?? []).every(demand =>
        demand.source_type === "general" && !demand.requested_facts.length) &&
      dimensionFrame.entities.every(item => item.quantity === null &&
        Object.keys(item.attributes).every(key => key === "dimension_source_proofs") &&
        Object.keys(item.constraints).length > 0 && Object.keys(item.constraints).every(key => dimensionKeyAxis(key)))) {
    let actual: LoadedCommerceState | null = null;
    try { actual = await loadCommerceState(db, input.conversation_id, input.company_id); } catch { /* no unverified acknowledgment */ }
    const rows: string[] = [];
    let path: string | null = null;
    let valid = false;
    if (actual?.revision === persisted.revision && persisted.revision === persisted.previous_revision + 1 &&
        JSON.stringify(actual.state) === JSON.stringify(state)) {
      valid = true;
      for (const item of dimensionFrame.entities) {
        const matches = actual.state.entities.filter(entity =>
          sourceOwnedSubjectLabels(entity).some(label => label.normalize("NFKC").trim().toLowerCase() === item.name.normalize("NFKC").trim().toLowerCase()) &&
          entity.provenance.source_type === "customer" && entity.provenance.source_message_id === input.source_message_id &&
          !["cancelled","deferred","superseded"].includes(entity.status));
        if (matches.length !== 1) { valid = false; break; }
        const entity = matches[0], label = customerOwnedDisplayLabel(entity);
        if (!label) { valid = false; break; }
        for (const [key,value] of Object.entries(item.constraints)) {
          const axis = dimensionKeyAxis(key)!, bound = dimensionBound(key);
          const removed = value === null;
          if (!bound || (removed ? Object.hasOwn(entity.constraints,key) :
            typeof value !== "number" || entity.constraints[key] !== value)) { valid = false; break; }
          const dimension = language === "en" ? axis : axis === "width" ? (language === "zh-CN" ? "宽度" : "闊度") : axis === "height" ? "高度" : "深度";
          const qualifier = bound === "maximum" ? (language === "en" ? "maximum " : "最大") :
            bound === "excluded" ? (language === "en" ? "excluded " : "排除") : "";
          rows.push(label + ": " + qualifier + dimension + (removed ?
            (language === "en" ? " limit removed" : language === "zh-CN" ? "限制已移除" : "限制已移除") :
            " " + value + " mm"));
          path = removed ? "commerce.authoritative_projection" :
            "entities." + actual.state.entities.indexOf(entity) + ".constraints." + key;
        }
        if (!valid) break;
      }
    }
    if (!valid || rows.length !== dimensionFrame.entities.reduce((sum,item) => sum + Object.keys(item.constraints).length,0))
      return { authority:"CONVERSATION_STATE", reply:null, revision:persisted.revision,
        persist_result:"dimension_commit_readback_unverified", reason:"dimension_commit_readback_unverified", route:"commerce_state_answer" };
    return { authority:"CONVERSATION_STATE", reply:(language === "en" ? "Recorded your requirement: " :
      language === "zh-CN" ? "已记录你的要求：" : "已記錄你嘅要求：") + rows.join("; ") + (language === "en" ? "." : "。"),
      revision:persisted.revision, persist_result:"success", reason:"source_bound_dimension_committed",
      state_path:rows.length === 1 ? path : "commerce.authoritative_projection", route:"commerce_state_answer" };
  }
  const reading = runtimeInput.semantic_frame;
  // A pure Reading ADD with quantities is a customer-owned requirement,
  // not a merchant lookup. Rebind every claimed subject/quantity to the
  // authoritative source and the actual same-tenant CAS readback.
  const f4ReadbackAddition=persisted.result==="success"?
    f4BackgroundAddition(runtimeInput,persisted.previous_state,persisted.previous_revision):null;
  const addition = persisted.result === "success"
    ? f4ReadbackAddition?.addition??sourceBoundRequirementAddition(runtimeInput, persisted.previous_state, persisted.previous_revision) : null;
  if (persisted.result === "success" && addition?.kind === "handled" && reading &&
      (isEvidenceOnlyCustomerFactUpdate(reading)||state.entities.some(e => e.provenance.source_type === "customer" &&
        e.provenance.source_message_id === input.source_message_id))) {
    const invalid = (): CommerceRuntimeOutcome => ({authority:"CONVERSATION_STATE",reply:null,
      revision:persisted.revision,persist_result:"quantity_unit_readback_unverified",
      reason:"quantity_unit_commit_unverified",route:"commerce_state_answer"});
    const priorFactSource=f4ReadbackAddition?sourceLiteralPriorFactId(persisted.previous_state,f4ReadbackAddition.input,runtimeInput):undefined;
    const rows = await verifiedQuantitySources(db,input,state,input.source_message_id,priorFactSource);
    const source = rows?.find(row => row.id === input.source_message_id);
    // input.text is the normalized business projection. Identity binds to
    // the original Visitor turn; token proofs below still use its exact bytes.
    if (!rows || !source || source.content !== recapOriginalText ||
        persisted.revision !== persisted.previous_revision + 1) return invalid();
    const exactInput={...runtimeInput,text:source.content,history:rows.map(row=>({...row,role:"visitor"}))};
    const f4Exact=f4BackgroundAddition(exactInput,persisted.previous_state,persisted.previous_revision);
    const checked=f4Exact?.addition??sourceBoundRequirementAddition(exactInput,persisted.previous_state,persisted.previous_revision);
    if (checked?.kind !== "handled" || (!checked.bindings.length&&!isEvidenceOnlyCustomerFactUpdate(reading)) ||
        checked.bindings.length !== reading.entities.length) return invalid();
    // Compare JSON values, not object insertion order (Postgres JSONB).
    const canonical = (value:unknown) => JSON.stringify(value,(_key,v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
    let readback:LoadedCommerceState;
    try { readback = await loadCommerceState(db,input.conversation_id,input.company_id,true); }
    catch { return invalid(); }
    if (readback.revision !== persisted.revision || canonical(readback.state) !== canonical(state) ||
        canonical(b2JourneyTransactionBoundary(readback.state)) !==
          canonical(b2JourneyTransactionBoundary(persisted.previous_state))) return invalid();
    if(isF4AddBackgroundFrame(reading)||isEvidenceOnlyCustomerFactUpdate(reading)){
      if(!f4Exact||!hasF4ContextProof(checked)||!persisted.f4_plan_receipt||
         f4PlanReceipt(exactInput,persisted.previous_revision,f4Exact)!==persisted.f4_plan_receipt)return invalid();
      const expectedContext=f4ContextCandidateState(persisted.previous_state,f4Exact.input,checked,exactInput);
      if(!expectedContext||canonicalF4State(expectedContext)!==canonicalF4State(readback.state))return invalid();
    }
    const ids = new Set(checked.bindings.map(b => b.entity_id));
    const untouched = (s:ConversationCommerceState) => s.entities.filter(e => !ids.has(e.entity_id));
    if (ids.size !== checked.bindings.length ||
        canonical(untouched(readback.state)) !== canonical(untouched(persisted.previous_state))) return invalid();
    const labels:string[] = [];
    for (const b of checked.bindings) {
      const matches = readback.state.entities.filter(e => e.entity_id === b.entity_id);
      const target = matches[0];
      const label = target && customerOwnedDisplayLabel(target);
      if (matches.length !== 1 || !target || !label ||
          label !== safeCustomerDisplayText(b.proposed.name,b.entity_id) ||
          target.provenance.source_type !== "customer" ||
          target.provenance.source_message_id !== input.source_message_id ||
          target.status !== (b.previous?.status ?? "tentative") ||
          ["confirmed","cancelled","deferred","superseded"].includes(target.status) ||
          target.quantity !== b.quantity || (target.attributes.unit ?? null) !== b.unit) return invalid();
      if (b.quantity !== null) {
        if (!b.evidence || canonical(target.quantity_evidence) !== canonical(b.evidence) ||
            target.quantity_evidence?.source_message_id !== input.source_message_id ||
            target.quantity_evidence.state_revision !== persisted.revision ||
            !verifyCommerceQuantityEvidence(target,{...input,revision:readback.revision},rows)) return invalid();
        labels.push(label + ": " + b.quantity + " " + b.unit);
      } else {
        if (b.previous || target.quantity_evidence || b.evidence) return invalid();
        labels.push(label);
      }
    }
    const backgroundValue = "backgrounds" in checked ? checked.backgrounds : undefined;
    if (backgroundValue !== undefined && (!Array.isArray(backgroundValue) ||
        !backgroundValue.every((value:unknown) => typeof value === "string"))) return invalid();
    const admittedBackgrounds = Array.isArray(backgroundValue) ? backgroundValue : [];
    const reply = isEvidenceOnlyCustomerFactUpdate(reading)?
      (language==="en"?"I have recorded your details: ":language==="zh-CN"?"已记录你的资料：":"已記錄你嘅資料：")+
      admittedBackgrounds.join(language==="en"?"; ":"；") : (language === "en" ? "I've noted your requirements: " :
      language === "zh-CN" ? "已记录你的需求：" : "已記錄你的需求：") +
      labels.join(language === "en" ? "; " : "；") + (language === "en" ? "." : "。") +
      (admittedBackgrounds.length ? (language==="en" ? " You also mentioned: " : language==="zh-CN" ? "你还提到：" : "你亦提到：") +
        admittedBackgrounds.join(language==="en" ? "; " : "；") +
        (/[.!?。！？]$/u.test(admittedBackgrounds[admittedBackgrounds.length-1]) ? "" : language==="en" ? "." : "。") : "")+
      (hasF4ContextProof(checked)&&checked.f4_context_proof.unproven_backgrounds.length?
        (language==="en"?" I have not recorded the remaining detail. Could you clarify it?":
          language==="zh-CN"?"其余内容暂未记录，请再说明一下。":"其餘內容暫未記錄，請再說明一下。"):"");
    const admittedFacts=hasF4ContextProof(checked)?checked.f4_context_proof.admitted_fact_indices.map(i=>{
      const proposed=(f4Exact?.input.semantic_frame??reading).customer_facts![i];
      const facts=readback.state.customer_constraints.customer_reported_facts as Record<string,{value:typeof proposed.value}>;
      return {key:proposed.key,value:structuredClone(facts[proposed.key].value)};
    }):undefined;
    // A verified mixed write is NOT permission to skip the merchant lookup.
    if(f4Exact?.merchant_quotes.length)return {authority:"CURRENT_KB_REQUIRED",reply:null,
      revision:readback.revision,persist_result:"success",reason:"reading_add_context_mixed_committed",
      source_owned_add_context_facts:admittedFacts,source_owned_add_merchant_quotes:f4Exact.merchant_quotes,
      source_owned_add_context_reply:reply,
      route:"commerce_kb_required"};
    return {authority:"CONVERSATION_STATE",reply,revision:readback.revision,persist_result:"success",
      ...(admittedFacts?{source_owned_add_context_facts:admittedFacts}:{}),
      reason:isEvidenceOnlyCustomerFactUpdate(reading)?"reading_customer_facts_committed":"reading_add_requirements_committed",state_path:"commerce.authoritative_projection",route:"commerce_state_answer"};
  }
  if (persisted.result === "success" && reading?.operation === "SET_QUANTITY" && reading.additive &&
      reading.entities.length === 1 && !reading.requested_facts.length && reading.demands?.length === 1 &&
      !reading.demands[0].requested_facts.length && ["unknown","general"].includes(reading.demands[0].source_type) &&
      sourceBoundPureRelativeEnvelope(input.text) && sourceBoundPoliteQuote(input.text,reading.demands[0].source_quote)) {
    const targets = state.entities.filter(entity => entity.quantity_evidence?.kind === "derived" &&
      entity.quantity_evidence.source_message_id === input.source_message_id &&
      entity.quantity_evidence.state_revision === persisted.revision);
    if (targets.length === 1) {
      const invalid = (): CommerceRuntimeOutcome => ({authority:"CONVERSATION_STATE",reply:null,
        revision:persisted.revision,persist_result:"quantity_unit_readback_unverified",
        reason:"relative_quantity_commit_unverified",route:"commerce_state_answer"});
      const canonical = (value:unknown) => JSON.stringify(value,(_key,v) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
      let readback:LoadedCommerceState;
      try { readback = await loadCommerceState(db,input.conversation_id,input.company_id,true); }
      catch { return invalid(); }
      if (persisted.revision !== persisted.previous_revision + 1 ||
          readback.revision !== persisted.revision || canonical(readback.state) !== canonical(state)) return invalid();
      const target = readback.state.entities.find(entity => entity.entity_id === targets[0].entity_id);
      if (!target || target.provenance.source_type !== "customer" ||
          target.provenance.source_message_id !== input.source_message_id) return invalid();
      const rows = await verifiedQuantitySources(db, input, readback.state);
      if (!rows || rows.find(row => row.id === input.source_message_id)?.content !== recapOriginalText) return invalid();
      const unchanged = (snapshot: ConversationCommerceState) => snapshot.entities.filter(e => e.entity_id !== target.entity_id);
      if (typeof target.attributes.product_name === "string" && target.attributes.product_name.trim() &&
          rows && verifyCommerceQuantityEvidence(target, {...input, revision:persisted.revision}, rows) &&
          JSON.stringify(unchanged(state)) === JSON.stringify(unchanged(persisted.previous_state)) &&
          JSON.stringify(b2JourneyTransactionBoundary(state)) === JSON.stringify(b2JourneyTransactionBoundary(persisted.previous_state))) {
        const value = target.quantity + " " + target.quantity_evidence!.unit;
        const reply = language === "en" ? `Updated ${target.attributes.product_name} to ${value}.` :
          language === "zh-CN" ? `已将${target.attributes.product_name}的数量更新为 ${value}。` : `已將${target.attributes.product_name}的數量更新為 ${value}。`;
        return {authority:"CONVERSATION_STATE", reply, revision:persisted.revision, persist_result:"success",
          reason:"reading_relative_quantity_committed", state_path:`entities.${readback.state.entities.indexOf(target)}.quantity`, route:"commerce_state_answer"};
      }
    }
  }
  if(persisted.result==="success"&&isReadingMixedQuantityRevision(reading)){
    const invalid=():CommerceRuntimeOutcome=>({authority:"CONVERSATION_STATE",reply:null,revision:persisted.revision,
      persist_result:"quantity_unit_readback_unverified",reason:"quantity_unit_commit_unverified",route:"commerce_state_answer"});
    let readback:LoadedCommerceState;
    try{readback=await loadCommerceState(db,input.conversation_id,input.company_id,true);}catch{return invalid();}
    const targetId=reading!.entities[0].entity_ref;
    const old=persisted.previous_state.entities.find(e=>e.entity_id===targetId);
    const target=readback.state.entities.find(e=>e.entity_id===targetId);
    if(!old||!target||readback.revision!==persisted.previous_revision+1||readback.revision!==persisted.revision||
       canonicalF4State(readback.state)!==canonicalF4State(state))return invalid();
    const rows=await verifiedQuantitySources(db,input,readback.state,input.source_message_id,old.quantity_evidence?.source_message_id);
    // Include recursive predecessor proof rows, even when the current literal
    // replacement no longer references those base sources.
    const priorRows=await verifiedQuantitySources(db,input,persisted.previous_state,input.source_message_id);
    if(!rows||!priorRows||rows.find(r=>r.id===input.source_message_id)?.content!==recapOriginalText||
       !verifyCommerceQuantityEvidence(old,{...input,revision:persisted.previous_revision},priorRows)||
       !verifyCommerceQuantityEvidence(target,{...input,revision:readback.revision},rows))return invalid();
    const exactInput={...runtimeInput,text:recapOriginalText,history:priorRows.map(r=>({...r,role:"visitor"}))};
    const checked=readingQuantityStateEvents(exactInput,persisted.previous_state,persisted.previous_revision);
    const bound=checked?.kind==="handled"&&checked.bindings.length===1?checked.bindings[0]:null;
    const expected=checked?.kind==="handled"?reduceCommerceState(persisted.previous_state,checked.events):null;
    const label=customerOwnedDisplayLabel(target);
    if(!bound||!expected||!label||bound.entity_id!==targetId||target.provenance.source_message_id!==input.source_message_id||
       target.quantity_evidence?.source_message_id!==input.source_message_id||
       canonicalF4State(expected)!==canonicalF4State(readback.state)||
       canonicalF4State(b2JourneyTransactionBoundary(state))!==canonicalF4State(b2JourneyTransactionBoundary(persisted.previous_state)))return invalid();
    const value=String(target.quantity)+" "+target.quantity_evidence.unit;
    const reply=language==="en"?`Updated ${label} to ${value}. I have not recorded the remaining attribute. Could you clarify that detail?`:
      language==="zh-CN"?`已将${label}数量更新为 ${value}。其余属性尚未记录。请提供所需属性的详细内容。`:
      `已將${label}數量更新為 ${value}。其餘屬性尚未記錄。請提供所需屬性的詳細內容。`;
    return {authority:"CONVERSATION_STATE",reply,revision:readback.revision,persist_result:"success",
      reason:"reading_partial_quantity_committed",state_path:`entities.${readback.state.entities.indexOf(target)}.quantity`,route:"commerce_state_answer"};
  }
  const quantityUnit = sourceBoundQuantityUnit(runtimeInput, persisted.previous_state);
  const pureQuantityTurn = quantityUnit && runtimeInput.semantic_frame?.requested_facts.length === 0 &&
    (runtimeInput.semantic_frame.demands ?? []).every(demand => demand.source_type === "general" &&
      demand.requested_facts.length === 0 &&
      (!Object.prototype.hasOwnProperty.call(demand, "source_quote") ||
        clean(demand.source_quote) === clean(runtimeInput.text))) &&
    runtimeInput.semantic_frame.entities.every(entity =>
      Object.keys(entity.attributes).length === 0 && Object.keys(entity.constraints).length === 0);
  if (pureQuantityTurn && persisted.result === "success") {
    // A successful RPC alone is not an acknowledgement: verify the actual
    // same-owner/source/revision readback before saying the unit was changed.
    let readback: LoadedCommerceState | null = null;
    try { readback = await loadCommerceState(db, input.conversation_id, input.company_id); } catch { /* fail closed */ }
    const entity = readback?.state.entities.find(value => value.entity_id === quantityUnit.entity_id);
    let sourceBindingVerified=true;
    if(quantityUnit.source_binding==="reading_quantity"){
      const priorSubject=quantityUnit.initial_completion?persisted.previous_state.entities.find(e=>e.entity_id===quantityUnit.entity_id):null;
      const priorSourceId=priorSubject?.provenance.source_message_id??undefined;
      const rows=readback?await verifiedQuantitySources(db,input,readback.state,input.source_message_id,priorSourceId):null;
      const priorSource=rows?.find(row=>row.id===priorSourceId);
      const priorVerified=!quantityUnit.initial_completion||!!(priorSubject&&priorSource&&priorSource.id!==input.source_message_id&&sourceOwnedSubjectLabels(priorSubject).some(label=>matchesReferenceLabel(priorSource.content,label)));
      const source=rows?.find(row=>row.id===input.source_message_id);
      const checked=source&&source.content===recapOriginalText
        ?bindReadingQuantities({...runtimeInput,text:source.content,history:rows!.map(row=>({...row,role:"visitor"}))},persisted.previous_state,persisted.previous_revision):null;
      const b=checked?.valid&&checked.bindings.length===1?checked.bindings[0]:null;
      sourceBindingVerified=!!(priorVerified&&b?.evidence&&entity&&readback&&b.entity_id===entity.entity_id&&
        JSON.stringify(b.evidence)===JSON.stringify(entity.quantity_evidence)&&
        verifyCommerceQuantityEvidence(entity,{...input,revision:readback.revision},rows!)&&
        JSON.stringify(readback.state.entities.filter(e=>e.entity_id!==entity.entity_id))===
        JSON.stringify(persisted.previous_state.entities.filter(e=>e.entity_id!==entity.entity_id)));
    }
    const verified = sourceBindingVerified && persisted.revision === persisted.previous_revision + 1 &&
      readback?.revision === persisted.revision &&
      JSON.stringify(readback.state) === JSON.stringify(persisted.state) &&
      entity?.provenance.source_type === "customer" && entity.provenance.source_message_id === input.source_message_id &&
      entity.quantity === quantityUnit.quantity && entity.attributes.unit === quantityUnit.unit &&
      !["cancelled", "deferred", "superseded"].includes(entity.status) &&
      JSON.stringify(b2JourneyTransactionBoundary(persisted.previous_state)) ===
        JSON.stringify(b2JourneyTransactionBoundary(readback.state));
    if (!verified || !readback || !entity) return { authority: "CONVERSATION_STATE", reply: null, revision: persisted.revision,
      persist_result: "quantity_unit_readback_unverified", reason: "quantity_unit_commit_unverified", route: "commerce_state_answer" };
    const unitText=String(entity.attributes.unit);
    const value=String(entity.quantity)+(unitText.normalize("NFKC").toLowerCase()===quantityUnit.name.normalize("NFKC").toLowerCase()?"":" "+unitText);
    const reply = language === "en"
      ? `Updated ${quantityUnit.name} to ${value}.`
      : language === "zh-CN"
      ? `已将${quantityUnit.name}数量更新为 ${value}。`
      : `已將${quantityUnit.name}數量更新為 ${value}。`;
    return { authority: "CONVERSATION_STATE", reply, revision: readback.revision,
      persist_result: "success", reason: "source_bound_quantity_unit_committed",
      state_path: `entities.${readback.state.entities.indexOf(entity)}.quantity`, route: "commerce_state_answer" };
  }
  // A CAS retry may load a newer topic, scope count or lifecycle. Rebind the
  // reply to the snapshot that actually produced the committed payload.
  contextualDecision = resolveContextualTurn(runtimeInput, persisted.previous_state,
    contextualSourceContext(runtimeInput, persisted.previous_revision));
  if (contextualDecision.route === "targeted_clarification" && hasContextualScopeAllocation(runtimeInput)) {
    return { authority: "CONVERSATION_STATE", reply: contextualDecision.reply,
      revision: persisted.revision, persist_result: persisted.result,
      reason: "contextual_targeted_clarification", route: "commerce_state_answer",
      contextual_decision: contextualDecision };
  }
  const lifecycleVerified = persisted.result === "success"
    ? verifyEntityLifecycleTransition(text, persisted.previous_state, state, input.source_message_id,
        acceptedLifecycleEntityRef(input,persisted.previous_state),input.semantic_frame&&readingLifecycleTarget(input,persisted.previous_state)?.kind==='one'?{company_id:input.company_id,conversation_id:input.conversation_id,source_message_id:input.source_message_id,text,semantic_frame:input.semantic_frame}:undefined)
    : { valid: false } as const;
  if (lifecycleVerified.valid) {
    const focus = lifecycleVerified.plans[0].focus_category;
    // Presentation follows the snapshot that passed the lifecycle/CAS check.
    // A category is not a translated customer name, and an inactive or
    // unowned entity cannot supply one merely because it shares that category.
    const focusEntities = focus ? state.entities.filter(entity =>
      entity.category === focus && !["cancelled", "deferred", "superseded"].includes(entity.status) &&
      !lifecycleVerified.targetIds.includes(entity.entity_id)) : [];
    const focusEntity = focusEntities.length === 1 &&
      focusEntities[0].provenance.source_type === "customer" &&
      typeof focusEntities[0].provenance.source_message_id === "string" &&
      focusEntities[0].provenance.source_message_id.trim().length > 0 ? focusEntities[0] : null;
    const focusLabel = (focusEntity ? customerOwnedDisplayLabel(focusEntity) : null) ??
      (focus && matchesReferenceLabel(text,focus) ? safeCustomerDisplayText(focus) : null);
    const target = lifecycleVerified.targetIds.map(id =>
      entityLabel(state.entities.find(e => e.entity_id === id)!, language)).join("同");
    const genericEnglish = language === "en" && lifecycleVerified.targetIds.every(id=>state.entities.find(e=>e.entity_id===id)?.entity_id.startsWith("generic:"));
    const acknowledgement = genericEnglish ? lifecycleVerified.targetIds.map(id=>renderEnglishRequirement(state.entities.find(e=>e.entity_id===id)!,entityLabel(state.entities.find(e=>e.entity_id===id)!,language))).join("; ")+"." : lifecycleVerified.plans[0].action === "cancelled"
      ? (language === "en" ? `${target} is cancelled.` : `${target}已取消。`)
      : language === "en"
      ? `Okay, ${target} is ${lifecycleVerified.plans[0].action === "deferred" ? "paused" : "cancelled"}. ${focusLabel ? `We can continue with ${focusLabel}; its requirements remain in place.` : "The other product requirements remain in place."}`
      : `好，${target}${lifecycleVerified.plans[0].action === "deferred" ? "先暫停" : "已取消"}；${focusLabel ? `而家繼續處理${focusLabel}，之前嘅要求同數量會保留。` : "其他產品嘅要求同數量會保留。"}`;
    const targetCategories = new Set(lifecycleVerified.targetIds.map(id =>
      state.entities.find(entity => entity.entity_id === id)!.category));
    // This committed lifecycle receipt may also identify retained siblings.
    // Each count and literal unit must already belong to that customer's
    // canonical item; unrelated totals and unlike units are never combined.
    const retained = state.entities.flatMap(entity => {
      const label = customerOwnedDisplayLabel(entity), unit = entity.attributes.unit;
      const quantity = customerRequestedQuantity(entity);
      if (lifecycleVerified.targetIds.includes(entity.entity_id) || !targetCategories.has(entity.category) ||
        !["researching", "tentative", "confirmed"].includes(entity.status) || !label ||
        entity.provenance.source_type !== "customer" || !entity.provenance.source_message_id?.trim() ||
        entity.attributes.quantity_basis !== "customer_explicit" || quantity === null ||
        !Number.isSafeInteger(quantity) || quantity < 0 ||
        typeof unit !== "string" || !unit.trim() || unit.length > 64 ||
        !/^[\p{L}\p{N}\p{M}]+(?:[ ./_-][\p{L}\p{N}\p{M}]+)*$/u.test(unit)) return [];
      return [`${label}: ${quantity} ${unit}`];
    });
    const reply = acknowledgement + (retained.length ? (language === "en"
      ? " Retained requirements: " + retained.join("; ") + "."
      : language === "zh-CN" ? " 保留的要求：" + retained.join("；") + "。"
      : " 保留嘅要求：" + retained.join("；") + "。") : "");
    return {
      authority: "CONVERSATION_STATE", reply, revision: persisted.revision,
      persist_result: "success", reason: "authoritative_scoped_lifecycle_applied", route: "commerce_state_answer",
      trusted_lifecycle_commit: {
        contract: "entity-lifecycle-commit-v1", company_id: input.company_id,
        ...(input.semantic_frame&&readingLifecycleTarget(input,persisted.previous_state)?.kind==='one'?{reading:{company_id:input.company_id,conversation_id:input.conversation_id,source_message_id:input.source_message_id,text,semantic_frame:input.semantic_frame}}:{}),
        source_message_id: input.source_message_id, source_text: text,
        previous_revision: persisted.previous_revision, committed_revision: persisted.revision,
        plans: lifecycleVerified.plans, target_entity_ids: lifecycleVerified.targetIds,
        previous_state: structuredClone(persisted.previous_state), committed_state: structuredClone(state),
        reply, transaction_before: b2JourneyTransactionBoundary(persisted.previous_state),
        transaction_after: b2JourneyTransactionBoundary(state),
      },
    };
  }
  const readingPortion=readingLifecycleTarget(input,persisted.previous_state);
  if(readingPortion?.kind==="one"&&readingPortion.count!==null&&knownCommerceQuantity(readingPortion.entity)!==null&&readingPortion.count<knownCommerceQuantity(readingPortion.entity)!){
    const reply=await buildVerifiedPartialUnitStatusAnswer(db,runtimeInput,persisted);
    return{authority:"CONVERSATION_STATE",reply,revision:persisted.revision,persist_result:persisted.result,
      reason:reply?"source_bound_partial_unit_status_committed":"partial_unit_status_commit_unverified",route:"commerce_state_answer"};
  }
  if (resolveBoundLifecyclePlan(input, persisted.previous_state).kind === "mutation") {
    return { authority: "CONVERSATION_STATE", reply: null, revision: persisted.revision,
      persist_result: persisted.result, reason: "unverified_lifecycle_commit", route: "commerce_state_answer" };
  }
  if (
    (contextualDecision.route === "product_guidance" ||
      contextualDecision.route === "contextual_scoped_update") &&
    ["success", "no_semantic_change", "source_message_already_applied"].includes(persisted.result)
  ) {
    if (contextualDecision.route === "contextual_scoped_update" &&
      !contextualUpdateCommitted(contextualDecision, persisted.state, input.source_message_id, persisted.revision)) {
      return { authority: "CONVERSATION_STATE", reply: null, revision: persisted.revision,
        persist_result: persisted.result, reason: "contextual_update_commit_unverified", route: "commerce_state_answer" };
    }
    if (contextualDecision.route === "contextual_scoped_update") {
      // The verifier above checks the proposal against the committed values.
      // B2 and reply metadata must now share those exact server-bound rows,
      // including their persisted source ids/revisions, never the raw proposal.
      const accepted = contextualDecision;
      const entity = persisted.state.entities.find(value => value.entity_id === accepted.entity_id)!;
      const rows = entity.attributes.scoped_customer_updates as typeof accepted.updates;
      contextualDecision = { ...accepted, updates: accepted.updates.map(update =>
        structuredClone(rows.find(row => row.scope === update.scope && row.attribute === update.attribute)!)) };
    }
    // Pure customer guidance needs the existing grounded generation path;
    // a classification receipt must not become an empty acknowledgement or
    // a hardcoded request for an unrelated customer measurement.
    const reply = contextualDecision.route === "product_guidance" &&
        contextualDecision.requires_generated_guidance
      ? null : contextualDecision.reply;
    const trustedJourneyProgress = reply === null ? undefined : buildTrustedJourneyProgress({
      runtime_input: runtimeInput, persisted, journey: customerJourney,
      contextual: contextualDecision, reply, route: contextualDecision.route,
      reason: contextualDecision.reason,
    });
    if (contextualDecision.route === "contextual_scoped_update" &&
      contextualDecision.scoped_correction && !trustedJourneyProgress) {
      return { authority: "CONVERSATION_STATE", reply: null, revision: persisted.revision,
        persist_result: persisted.result, reason: "scoped_correction_commit_unverified", route: "commerce_state_answer",
        contextual_decision: contextualDecision };
    }
    return {
      authority: "CONVERSATION_STATE",
      reply,
      revision: persisted.revision,
      persist_result: persisted.result,
      reason: contextualDecision.reason,
      route: contextualDecision.route,
      contextual_decision: contextualDecision,
      trusted_journey_progress: trustedJourneyProgress,
    };
  }
  if (
    contextualDecision.route === "none" &&
    customerJourney.status === "advance" &&
    customerJourney.reply &&
    ["success", "no_semantic_change", "source_message_already_applied"].includes(persisted.result)
  ) {
    const reply = customerJourney.reply;
    return {
      authority: "CONVERSATION_STATE",
      reply,
      revision: persisted.revision,
      persist_result: persisted.result,
      reason: customerJourney.reason,
      route: "product_guidance",
      trusted_journey_progress: buildTrustedJourneyProgress({
        runtime_input: runtimeInput,
        persisted,
        journey: customerJourney,
        contextual: contextualDecision,
        reply,
        route: "product_guidance",
        reason: customerJourney.reason,
      }),
    };
  }
  const readOnlyCurrentStateQuery = isReadOnlyCurrentStateQuery(
    text,
    input.semantic_frame,
  );

  const summaryIntent = detectTransactionSummaryIntent(text);
  const f4FinalProof=isF4PureAddBackgroundFrame(runtimeInput.semantic_frame)&&hasF4ContextProof(sourceBoundRequirementAddition({...runtimeInput,text:recapOriginalText},persisted.previous_state,persisted.previous_revision));
  const wantsCalculation = (!f4FinalProof||f4ExplicitArithmeticRequest(text)) && detectExplicitCalculationRequest(text);
  const historicalCalculation = wantsCalculation && calculationExplicitlyUsesHistory(text);
  const calculationTexts = historicalCalculation ? conversationTexts : [text];
  const calculation = wantsCalculation
    ? extractCommerceCalculationTerms(calculationTexts, state, { include_historical_state: historicalCalculation })
    : { terms: [] as CommerceCalculationTerm[], currency: null };
  const decision = resolveCommerceAnswerAuthority({
    question: text,
    state,
    calculation_terms: calculation.terms,
    calculation_currency: calculation.currency,
    requires_professional_site_check: requiresProfessionalSiteCheck(text),
  });

  const base = {
    revision: persisted.revision,
    persist_result: persisted.result,
    reason: decision.authority === "CONVERSATION_STATE" &&
        readOnlyCurrentStateQuery
      ? "read_only_current_state_query_resolved"
      : decision.reason,
  };

  const currentPartial = state.entities.some(entity =>
    entity.provenance.source_message_id === input.source_message_id &&
    (entity.attributes.customer_unit_partition === "source_bound_status" ||
      entity.constraints.source_bound_partial_unit === true ||
      Object.prototype.hasOwnProperty.call(entity.attributes,"customer_part_of_entity_id")));
  const purePartial = currentPartial && runtimeInput.semantic_frame &&
    runtimeInput.semantic_frame.requested_facts.length === 0 &&
    (runtimeInput.semantic_frame.demands ?? []).every(d =>
      d.requested_facts.length === 0 && d.source_type === "general");
  if (purePartial) {
    const reply = await buildVerifiedPartialUnitStatusAnswer(db,runtimeInput,persisted);
    return { ...base, authority:"CONVERSATION_STATE",reply,
      reason:reply ? "source_bound_partial_unit_status_committed" : "partial_unit_status_commit_unverified",
      route:"commerce_state_answer" };
  }
  const resolvedStatusChangeReply = persisted.result === "success"
    ? buildResolvedEntityStatusChangeAnswer(runtimeInput, state)
    : null;
  if (resolvedStatusChangeReply) {
    return {
      ...base,
      authority: "CONVERSATION_STATE",
      reason: "explicit_entity_status_change_applied",
      reply: resolvedStatusChangeReply,
      route: "commerce_state_answer",
    };
  }

  const resolvedAddressCorrectionReply = persisted.result === "success"
    ? buildResolvedAddressCorrectionAnswer(runtimeInput, persisted.previous_state, state)
    : null;
  if (resolvedAddressCorrectionReply) {
    return {
      ...base,
      authority: "CONVERSATION_STATE",
      reason: "explicit_address_correction_applied",
      reply: resolvedAddressCorrectionReply,
      route: "commerce_state_answer",
    };
  }

  if (decision.authority === "SAFE_PROFESSIONAL_CONFIRMATION") {
    return { ...base, authority: decision.authority, reply: buildProfessionalConfirmationAnswer(language, state), route: "commerce_state_answer" };
  }

  if (detectPreorderUnpaidIntent(text)) {
    return { ...base, authority: "CONVERSATION_STATE", reason: "preorder_intent_acknowledged_without_order_or_payment_promotion", state_path: "commerce.authoritative_projection", reply: buildPreorderUnpaidAnswer(language, state), route: "commerce_state_answer" };
  }

  if (explicitQuotationOnlySignal(text)) {
    const reply = language === "en"
      ? "Understood. This remains at the quotation stage and is not a confirmed order."
      : language === "zh-CN"
      ? "明白，目前只属报价阶段，不是已确认订单。"
      : "明白，而家只係報價階段，唔係已確認訂單。";
    return { ...base, authority: "CONVERSATION_STATE", reason: "quotation_only_state_acknowledged", state_path: "commerce.authoritative_projection", reply, route: "commerce_state_answer" };
  }

  if (historicalPriceExclusionInstruction(text)) {
    return { ...base, authority: "CONVERSATION_STATE", reason: "historical_price_exclusion_acknowledged", state_path: "commerce.authoritative_projection", reply: buildHistoricalPriceExclusionAnswer(language), route: "commerce_state_answer" };
  }

  if (paymentChecklistIntent(text)) {
    return { ...base, authority: "CONVERSATION_STATE", reason: "payment_checklist_from_current_state", state_path: "commerce.authoritative_projection", reply: buildPaymentChecklist(state, language), route: "commerce_transaction_summary" };
  }

  if (decision.authority === "CONVERSATION_STATE" && decision.state_path) {
    return { ...base, authority: decision.authority, state_path: decision.state_path, reply: buildKnownStateAnswer(language, decision.state_path, decision.known_value, state), route: "commerce_state_answer" };
  }

  if (decision.authority === "DETERMINISTIC_CALCULATION" && decision.calculation) {
    return { ...base, authority: decision.authority, calculation: decision.calculation, reply: buildCalculationAnswer(language, decision.calculation), route: "commerce_state_answer" };
  }

  if (detectCurrentPriceValidityQuestion(text) || asksToReuseRecordedPrice(text, state)) {
    return { ...base, authority: "CURRENT_KB_REQUIRED", reason: "previous_quote_not_authoritative_for_current_price", state_path: "commerce.authoritative_projection", reply: buildCurrentPriceValidityAnswer(language), route: "commerce_state_answer" };
  }

  if (summaryIntent && (state.entities.length > 0 || state.quotes.length > 0)) {
    return { ...base, authority: "CONVERSATION_STATE", reason: "read_only_transaction_summary_resolved", state_path: "commerce.authoritative_projection", reply: buildTransactionSummary(state, language), route: "commerce_transaction_summary" };
  }

  const mixedReadback=decision.authority==="CURRENT_KB_REQUIRED"
    ?await verifiedPlainMixedAddReadback(db,runtimeInput,recapOriginalText,persisted):null;
  return {
    ...base,
    ...(mixedReadback??{}),
    authority: decision.authority === "CURRENT_KB_REQUIRED" ? "CURRENT_KB_REQUIRED" : decision.authority,
    reply: null,
    route: "commerce_kb_required",
  };
}

/** Read-only proof of an independently committed, plain mixed ADD.
 * Reuse the exact customer projection and existing source-bound addition
 * proof. This never changes the writer, state, merchant lookup or source. */
async function verifiedPlainMixedAddReadback(
  db:CommerceStateDbClient,input:CommerceRuntimeInput,originalText:string,
  persisted:Awaited<ReturnType<typeof persistCommerceTurn>>,
):Promise<{source_owned_add_context_reply:string;source_owned_add_merchant_quotes:string[]}|null>{
  const f=input.semantic_frame;
  if(!f||f.operation!=="ADD_ITEM"||f.intent!=="mixed_customer_and_merchant_facts"||
    f.customer_facts?.length||isF4AddBackgroundFrame(f)||f.confidence<.72||
    f.ambiguity.is_ambiguous||f.additive||f.customer_correction||f.explicit_negations.length||
    !f.entities.length||!f.demands?.length||
    ![f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].every(v=>v==="none"||v==="unknown")||
    persisted.result!=="success"||persisted.revision!==persisted.previous_revision+1)return null;
  const customer=f.demands.filter(d=>["general","unknown"].includes(d.source_type)&&!d.requested_facts.length);
  const merchant=f.demands.filter(d=>["product","policy"].includes(d.source_type)&&d.requested_facts.length>0);
  if(!customer.length||!merchant.length||customer.length+merchant.length!==f.demands.length||
    f.demands.some(d=>d.ambiguity.is_ambiguous||d.customer_correction||d.explicit_negations.length||
      new Set(d.subject_refs).size!==d.subject_refs.length)||
    customer.some(d=>Object.keys(d.constraints).length)||
    merchant.some(d=>!sourceBoundInformationSeeking(d.source_quote)&&!/[?？]/u.test(d.source_quote))||
    f.requested_facts.some(k=>!merchant.some(d=>d.requested_facts.includes(k))))return null;
  const partition=f4ExactMixedDemandPartition(originalText,f.demands.map(d=>({quote:d.source_quote,merchant:merchant.includes(d)})));
  if(!partition)return null;
  const projection:CommerceSemanticFrame={...f,intent:"customer_requirement",requested_facts:[],demands:customer};
  const sources=await verifiedQuantitySources(db,input,persisted.state,input.source_message_id);
  if(!sources||sources.find(r=>r.id===input.source_message_id)?.content!==originalText)return null;
  const checked=sourceBoundRequirementAddition({...input,text:partition.text.trimEnd(),semantic_frame:projection,
    history:sources.map(r=>({...r,role:"visitor"}))},persisted.previous_state,persisted.previous_revision);
  if(checked?.kind!=="handled"||!checked.bindings.length||checked.bindings.length!==f.entities.length||
    checked.bindings.some(b=>b.previous))return null;
  let actual:LoadedCommerceState;
  try{actual=await loadCommerceState(db,input.conversation_id,input.company_id,true);}catch{return null;}
  if(actual.revision!==persisted.revision||canonicalF4State(actual.state)!==canonicalF4State(persisted.state)||
    canonicalF4State(b2JourneyTransactionBoundary(actual.state))!==canonicalF4State(b2JourneyTransactionBoundary(persisted.previous_state)))return null;
  const ids=new Set(checked.bindings.map(b=>b.entity_id));
  if(ids.size!==checked.bindings.length||
    canonicalF4State(actual.state.entities.filter(e=>!ids.has(e.entity_id)))!==canonicalF4State(persisted.previous_state.entities))return null;
  const labels:string[]=[];
  for(const b of checked.bindings){
    const matches=actual.state.entities.filter(e=>e.entity_id===b.entity_id),target=matches[0];
    const label=target&&customerOwnedDisplayLabel(target);
    if(matches.length!==1||!target||!label||target.status!=="tentative"||
      target.provenance.source_type!=="customer"||target.provenance.source_message_id!==input.source_message_id||
      label!==safeCustomerDisplayText(b.proposed.name,b.entity_id)||target.quantity!==b.quantity||
      (target.attributes.unit??null)!==b.unit)return null;
    if(b.quantity!==null){
      if(!b.evidence||b.evidence.kind!=="literal"||canonicalF4State(target.quantity_evidence)!==canonicalF4State(b.evidence)||
        !verifyCommerceQuantityEvidence(target,{...input,revision:actual.revision},sources))return null;
      labels.push(label+": "+b.quantity+" "+b.unit);
    }else{
      if(b.evidence||target.quantity_evidence)return null;
      labels.push(label);
    }
  }
  const reply=(input.language==="en"?"I've noted your requirements: ":input.language==="zh-CN"?"已记录你的需求：":"已記錄你的需求：")+
    labels.join(input.language==="en"?"; ":"；")+(input.language==="en"?".":"。");
  return {source_owned_add_context_reply:reply,source_owned_add_merchant_quotes:merchant.map(d=>d.source_quote)};
}

/** Extend only the reply-admission proof for an already bound ADD. This never
 * writes a fact, associates an unbound number, or supplies transaction/KB authority.
 * A separated name and quantity must belong to exactly one attested demand;
 * standalone group-count context is independently evidenced and never an item count. */
function sourceBoundSeparatedRequirementClauses(
  input: CommerceRuntimeInput, bindings: ReadingQuantityBinding[],
  statements: string[], ordinary: boolean[],
): boolean {
  const frame=input.semantic_frame;
  if(!frame || frame.operation!=="ADD_ITEM" || frame.additive || frame.customer_correction ||
     !frame.demands?.length || statements.length!==ordinary.length || !bindings.length) return false;
  const norm=(value:string)=>value.normalize("NFKC").replace(/\s+/gu," ").trim();
  const source=norm(input.text);
  // Whole-clause grammar, not a keyword that can consume an unrelated request.
  const need=/^(?:|(?:please\s+)?(?:(?:i|we)\s+)?(?:need|want|require|request|would like|note)(?:\s+(?:a|an|the))?|(?:i|we)(?:'d|’d) like|(?:please\s+)?(?:record|add)|(?:我哋|我地|我們|我们|我)?(?:想要|想|需要|要|要求|麻煩記低|麻烦记低|請記錄|请记录|請加|请加))$/iu;
  const countLead=/^(?:|(?:please\s+)?(?:(?:i|we)\s+)?(?:need|want|require|request|expect|would like|plan for)|(?:quantity|count)\s*:?|(?:我哋|我地|我們|我们|我)?(?:想要|需要|要|預計|预计|預計需要|预计需要|數量|数量)\s*:?)$/iu;
  const groupLead=/^(?:(?:the|our|my|this)\s+(?:crew|team|group|party|family)|i|we)\s+(?:has|have|consists of)$|^(?:我哋|我地|我們|我们|我方|本隊|本队|本組|本组|團隊|团队|隊伍|队伍)(?:共有|合共|有|共|合計|合计)$/iu;
  const groupUnit=/^(?:people|persons?|members?|participants?|adults?|children|staff|workers?|人|位|名|個人|个人|名成員|名成员)$/iu;
  const groupKey=/^(?:party_size|group_size|team_size|crew_size|headcount|head_count|people_count|person_count|member_count|participant_count|staff_count|worker_count|family_size)$/i;
  type Part={label?:string;count?:string};
  const split=new Map<string,Part>(),direct=new Set<string>(),usedFacts=new Set<number>();
  let cursor=0;
  const located:Array<{text:string;start:number;end:number}>=[];
  for(const clause of statements){
    const start=input.text.indexOf(clause,cursor);
    if(start<0)return false;
    const end=start+clause.length;
    located.push({text:clause,start,end});cursor=end;
  }
  const hasToken=(b:ReadingQuantityBinding,c:typeof located[number])=>Boolean(b.token &&
    b.token.start>=c.start && b.token.end<=c.end && input.text.slice(b.token.start,b.token.end)===b.token.text);
  for(let i=0;i<located.length;i++){
    const c=located[i];
    const named=bindings.filter(b=>matchesReferenceLabel(c.text,b.proposed.name));
    const owned=bindings.filter(b=>hasToken(b,c));
    if(ordinary[i]){
      for(const b of named)if(!b.token||owned.includes(b))direct.add(b.entity_id);
      continue;
    }
    // New admissions require an exact, unambiguous clause, never an omitted
    // question, hypothetical, correction, lifecycle action, or advice clause.
    if(/[?？]/u.test(c.text)||looksInterrogative(c.text))return false;
    const text=norm(c.text),at=source.indexOf(text);
    if(!text||at<0||source.indexOf(text,at+1)>=0)return false;
    const numbers=literalCommerceNumberTokens(c.text);
    if(named.length===1&&!owned.length&&!numbers.length){
      const b=named[0],label=norm(b.proposed.name);
      if(!b.token||!label||!text.toLowerCase().endsWith(label.toLowerCase()))return false;
      const prefix=text.slice(0,text.length-label.length);
      if(!need.test(prefix.trim())||(/[a-z0-9]$/i.test(prefix)&&/^[a-z0-9]/i.test(label)))return false;
      const part=split.get(b.entity_id)??{};if(part.label)return false;
      part.label=text;split.set(b.entity_id,part);continue;
    }
    if(!named.length&&owned.length===1&&numbers.length===1){
      const b=owned[0],token=b.token!,n=numbers[0];
      if(c.start+n.start!==token.start||c.start+n.end>token.end||n.value!==b.proposed.quantity||
         !countLead.test(norm(input.text.slice(c.start,token.start)))||norm(input.text.slice(token.end,c.end)))return false;
      const part=split.get(b.entity_id)??{};if(part.count)return false;
      part.count=text;split.set(b.entity_id,part);continue;
    }
    if(!named.length&&!owned.length&&sourceBoundLiteralCustomerContextClause(input.text,c.text,frame))continue;
    if(named.length||owned.length||numbers.length!==1)return false;
    const n=numbers[0];
    // A separately stated group headcount may accompany requirements, but
    // is not a second item or a merchant claim. It must have a unique Reading
    // fact and an independently written customer group/count declaration.
    if(!Number.isSafeInteger(n.value)||n.value<0||!groupLead.test(norm(c.text.slice(0,n.start)))||
       !groupUnit.test(norm(c.text.slice(n.end))))return false;
    const facts=(frame.customer_facts??[]).map((fact,index)=>({fact,index})).filter(({fact})=>
      groupKey.test(fact.key)&&!unsafeCountFactKey(fact.key)&&fact.value===n.value);
    if(facts.length!==1||usedFacts.has(facts[0].index))return false;
    usedFacts.add(facts[0].index);
  }
  for(const [id,part] of split){
    if(!part.label||!part.count||direct.has(id))return false;
    const b=bindings.find(x=>x.entity_id===id)!;
    // No positional guess: both independently attested parts must occur in
    // one unique single-subject demand already validated by the caller.
    const demands=frame.demands.filter(d=>d.subject_refs.length===1&&
      [b.entity_id,b.proposed.entity_ref].includes(d.subject_refs[0])&&
      norm(d.source_quote).includes(part.label!)&&norm(d.source_quote).includes(part.count!));
    if(demands.length!==1)return false;
    const quote=norm(demands[0].source_quote),pos=source.indexOf(quote);
    if(pos<0||source.indexOf(quote,pos+1)>=0)return false;
  }
  return bindings.every(b=>direct.has(b.entity_id)||split.has(b.entity_id));
}
