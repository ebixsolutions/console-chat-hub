import { PAIRED_SITE_KEY,readPairedSiteReceipt,pairedSiteMemoryValue, SCOPED_AREA_KEY,readScopedAreaReceipt,scopedAreaMemoryValue,scopedAreaSources, type ScopedAreaReceipt } from "./contextual-customer-update.ts";
import type { CustomerRequestDecision } from "./commerce-state-authority.ts";
import { customerRequestedQuantity } from "./customer-journey-orchestration.ts";
import { resolveConversationRecall, renderConversationRecall } from "./conversation-recall.ts";
import { knownCommerceQuantity, isConversationCommerceState, type ConversationCommerceState } from "./commerce-state-contract.ts";
import { classifyHandoffIntent } from "./handoff-intent.ts";
import { classifySocialTurn } from "./natural-customer-response.ts";
import { customerBusinessText as businessMessageText, isCurrentRequirementsRecap } from "./commerce-state-authority.ts";
import { industryEntityLabel } from "./industry-runtime-adapter.ts";
import { deriveTypedCustomerMoneyFacts } from "./customer-money-facts.ts";
import { sameCanonicalJson } from "./canonical-json.ts";
import { compactLifecycleReceipt, packLifecycleReceipt, readStoredLifecycleReceipt,
  type StoredLifecycleReceipt } from "./lifecycle-receipt-storage.ts";
import { type B2TrustedCorrectionCommit, type B2TrustedLifecycleCommit, type B2TrustedScopedJourneyProgress,
  type ScopedQuantityCorrectionCommit, readVerifiedScopedQuantityCorrection, scopedQuantityCorrectionSummary,
  verifyLifecycleReceiptTransition, resolveEntityLifecyclePlan } from "./b2-journey-progress-contract.ts";
import {
  projectConversationRuntimeState,
  deriveRequirementFacts,
  type RuntimeHistoryRow,
} from "./conversation-runtime-state-core.ts";
import { readExactMemoryReplyLifecycle } from "./memory-reply-lifecycle-readback.ts";
import { readExactConversationMemoryCommit } from "./authoritative-commit-readback.ts";
import {
  buildFactualReadAnchor,
  factualReadAnchors,
  SEMANTIC_HISTORY_RECOVERY_LIMITS,
  type FactualReadAnchor,
  type FactualReadRequest,
} from "./semantic-history-recovery.ts";
import {
  applyAddressReplacementCorrection,
  parseAddressReplacementCorrection,
} from "./commerce-state-reducer.ts";

export const CONVERSATION_MEMORY_VERSION = "conversation-memory-1.0.0" as const;
export const C3_CONTEXT_INPUT_CHAR_BUDGET = 32_768;
export const C3_MEMORY_JSON_CHAR_BUDGET = 16_384;
export const C3_MEMORY_CONTEXT_CHAR_BUDGET = 12_000;
export const C3_RECENT_CONTEXT_CHAR_BUDGET = 10_000;
export const C3_RECENT_RAW_TURN_LIMIT = 12;

const MAX_CORRECTIONS = 8;
const MAX_FACTS = 16;
// Active customer values cannot be evicted merely because the dialogue spans
// several objects. The unchanged 16,384-character envelope remains enforced.
export const MAX_CURRENT_CUSTOMER_FACTS = 40;
const MAX_CONSTRAINTS = 12;
const MAX_REGIONS = 8;
const MAX_HISTORY = 16;
const MAX_OPEN = 12;
const MAX_ACTIONS = 12;
const MAX_TOPICS = 12;
const MAX_LINEAGE = 12;
const CUSTOMER_ROLES = new Set(["visitor", "customer", "user"]);

export type MemoryAuthority = "canonical_commerce" | "customer" | "current_kb" | "historical";

export interface ConversationMemoryFact {
  key: string;
  value: unknown;
  authority: MemoryAuthority;
  source_message_id?: string | null;
  entity_id?: string | null;
  region?: string | null;
}

const SCOPED_AREA_HISTORY_KEY = `superseded_${SCOPED_AREA_KEY}`;

/** Compact lineage of already source-verified area observations; never a second state writer. */
function scopedAreaSupersededMemoryValue(receipt: ScopedAreaReceipt) {
  return receipt.superseded.map(row => ({
    scope: row.scope, amount: row.amount, unit: row.unit, approximate: row.approximate,
    source_message_id: row.source_message_id, recorded_revision: row.recorded_revision,
  }));
}

function scopedAreaMemoryProjectionMatches(memory: CanonicalConversationMemory | null,
  receipt: ScopedAreaReceipt, value: string | null): boolean {
  if (!memory || !value || memory.company_id !== receipt.company_id ||
      memory.conversation_id !== receipt.conversation_id ||
      memory.source_message_id !== receipt.source_message_id ||
      memory.commerce_state_revision !== receipt.recorded_revision) return false;
  const current = memory.current_customer_facts.filter(f => f.key === SCOPED_AREA_KEY);
  if (current.length !== 1 || current[0].authority !== "canonical_commerce" ||
      current[0].source_message_id !== receipt.source_message_id ||
      // stableFacts normalizes display punctuation before persistence. Compare the
      // complete normalized projection so a truncated fact still fails readback.
      current[0].value !== clean(value, Infinity)) return false;
  const expected = scopedAreaSupersededMemoryValue(receipt);
  const history = memory.cancelled_or_superseded.filter(f => f.key === SCOPED_AREA_HISTORY_KEY);
  if (expected.length ? history.length !== 1 ||
      history[0].authority !== "canonical_commerce" ||
      history[0].source_message_id !== receipt.source_message_id ||
      !sameCanonicalJson(history[0].value, expected) : history.length !== 0) return false;
  if (receipt.action === "correct" && !memory.latest_corrections.includes(receipt.source_text)) return false;
  const sources = new Set([...receipt.current, ...receipt.superseded].map(row => row.source_message_id));
  return !memory.current_customer_facts.some(f =>
    f.key === "room_size" && !!f.source_message_id && sources.has(f.source_message_id));
}

/** Same-ticket, current source/revision, original Visitor history and exact Memory projection.
 * This is a postcondition of the existing CAS commit, not an additional authority to write. */
export function verifyCommittedScopedAreaMemory(input: {
  memory: CanonicalConversationMemory | null;
  commerce: { company_id: string; conversation_id: string; source_message_id: string;
    revision: number; state: ConversationCommerceState } | null;
  history: MemoryHistoryRow[];
}): boolean {
  const { memory, commerce } = input;
  if (!commerce) return false;
  const receipt = readScopedAreaReceipt(commerce.state, {
    company_id: commerce.company_id, conversation_id: commerce.conversation_id,
    source_message_id: commerce.source_message_id, state_revision: commerce.revision,
  });
  if (!receipt || receipt.source_message_id !== commerce.source_message_id ||
      receipt.recorded_revision !== commerce.revision) return false;
  const language = commerce.state.language === "en" ? "en" :
    commerce.state.language === "zh-CN" ? "zh-CN" : "zh-TW";
  const value = scopedAreaMemoryValue(receipt, input.history.flatMap(row =>
    typeof row.role === "string" && typeof row.content === "string"
      ? [{ id: row.id, role: row.role, content: row.content }] : []), language);
  return scopedAreaMemoryProjectionMatches(memory, receipt, value);
}

/** Exact post-commit Memory ↔ Commerce parity; a reply cannot supply its own proof. */
export function verifyCommittedRoomCorrectionMemory(input: {
  memory: CanonicalConversationMemory | null;
  receipt: B2TrustedCorrectionCommit | null;
  commerce: { company_id: string; source_message_id: string | null; revision: number } | null;
}): boolean {
  const { memory, receipt, commerce } = input;
  if (!memory || !receipt || !commerce ||
    memory.company_id !== receipt.company_id ||
    commerce.company_id !== receipt.company_id ||
    memory.source_message_id !== receipt.source_message_id ||
    commerce.source_message_id !== receipt.source_message_id ||
    memory.commerce_state_revision !== receipt.committed_revision ||
    commerce.revision !== receipt.committed_revision ||
    !memory.latest_corrections.includes(receipt.correction)) return false;
  const scopeMatches = (label: string) =>
    receipt.scope === "large_bedroom" ? /(?:大房|large\s*bedroom)/i.test(label)
    : receipt.scope === "small_bedroom" ? /(?:細房|细房|小房|small\s*bedroom)/i.test(label)
    : receipt.scope === "living_room" ? /(?:客廳|客厅|個廳|个厅|living\s*room)/i.test(label)
    : false;
  const current = memory.current_customer_facts.find((fact) =>
    fact.key === "room_size" &&
    fact.source_message_id === receipt.source_message_id &&
    Array.isArray(fact.value) &&
    fact.value.some((item: unknown) =>
      Boolean(item && typeof item === "object" &&
        "label" in item && "value" in item &&
        typeof item.label === "string" &&
        scopeMatches(item.label) &&
        item.value === receipt.current_value))
  );
  const superseded = memory.cancelled_or_superseded.some((fact) =>
    fact.key === "superseded_room_size" &&
    fact.source_message_id === receipt.source_message_id &&
    fact.value !== null && typeof fact.value === "object" &&
    "label" in fact.value && "value" in fact.value &&
    typeof fact.value.label === "string" &&
    scopeMatches(fact.value.label) &&
    fact.value.value === receipt.previous_value
  );
  return Boolean(current && superseded);
}

function scopedCorrectionReceipt(input: {
  receipt: B2TrustedScopedJourneyProgress | null;
  commerce: { company_id: string; source_message_id: string | null; revision: number;
    state: ConversationCommerceState; conversation_id: string } | null;
}): ScopedQuantityCorrectionCommit | null {
  const {receipt,commerce}=input, claimed=receipt?.scoped_correction;
  if(!receipt || !claimed || !commerce || receipt.update_kind!=="contextual_scoped_update" ||
    receipt.company_id!==commerce.company_id || receipt.source_message_id!==commerce.source_message_id ||
    receipt.previous_revision!==claimed.previous_revision || receipt.committed_revision!==commerce.revision ||
    receipt.entity_id!==claimed.entity_id || receipt.aggregate_quantity!==claimed.current_quantity ||
    !commerce.conversation_id?.trim() || commerce.conversation_id!==claimed.conversation_id)return null;
  const ledger=readVerifiedScopedQuantityCorrection({state:commerce.state,company_id:commerce.company_id,
    conversation_id:commerce.conversation_id,source_message_id:receipt.source_message_id,
    source_text:receipt.source_text,revision:commerce.revision});
  const entity=commerce.state.entities.find(value=>value.entity_id===claimed.entity_id);
  if(!ledger || !sameCanonicalJson(ledger,claimed) || !entity ||
    !sameCanonicalJson(receipt.committed_updates,entity.attributes.scoped_customer_updates))return null;
  const changed=new Set(ledger.changes.flatMap(change=>change.target_scopes));
  const current=receipt.committed_updates.filter(row=>changed.has(row.scope));
  return sameCanonicalJson(current,receipt.accepted_updates)?ledger:null;
}

/** Actual post-persistence consumer guard for a generic old/new correction. */
export function verifyCommittedScopedCorrectionMemory(input: {
  memory: CanonicalConversationMemory | null;
  receipt: B2TrustedScopedJourneyProgress | null;
  commerce: { company_id: string; source_message_id: string | null; revision: number;
    state: ConversationCommerceState; conversation_id: string } | null;
}): boolean {
  const ledger=scopedCorrectionReceipt(input), {memory,commerce}=input;
  if(!ledger || !memory || !commerce || memory.company_id!==ledger.company_id ||
    memory.conversation_id!==ledger.conversation_id || memory.source_message_id!==ledger.source_message_id ||
    memory.commerce_state_revision!==ledger.committed_revision ||
    !memory.latest_corrections.includes(ledger.source_text) ||
    !memory.latest_corrections.includes(scopedQuantityCorrectionSummary(ledger)))return false;
  const entity=commerce.state.entities.find(value=>value.entity_id===ledger.entity_id)!;
  const active=memory.active_entities.filter(value=>value.entity_id===ledger.entity_id);
  const current=memory.current_customer_facts.filter(value=>value.key===`entity:${ledger.entity_id}:quantity`);
  const oldQuantity=memory.cancelled_or_superseded.filter(value=>value.key===`superseded_entity:${ledger.entity_id}:quantity`);
  const oldRows=memory.cancelled_or_superseded.filter(value=>value.key===`superseded_entity:${ledger.entity_id}:scoped_customer_updates`);
  return active.length===1 && active[0].quantity===ledger.current_quantity &&
    sameCanonicalJson(active[0].current_requirements,{...entity.attributes,...entity.constraints}) &&
    current.length===1 && current[0].value===ledger.current_quantity && current[0].entity_id===ledger.entity_id &&
    current[0].authority==="canonical_commerce" && current[0].source_message_id===ledger.source_message_id &&
    oldQuantity.length===1 && oldQuantity[0].value===ledger.previous_quantity &&
    oldQuantity[0].entity_id===ledger.entity_id && oldQuantity[0].authority==="canonical_commerce" &&
    oldQuantity[0].source_message_id===ledger.source_message_id &&
    oldRows.length===1 && oldRows[0].entity_id===ledger.entity_id && oldRows[0].authority==="canonical_commerce" &&
    oldRows[0].source_message_id===ledger.source_message_id && sameCanonicalJson(oldRows[0].value,ledger.previous_updates);
}

export function verifyCommittedLifecycleMemory(input: {
  memory: CanonicalConversationMemory | null;
  receipt: StoredLifecycleReceipt | null;
  commerce: { company_id: string; source_message_id: string | null; revision: number; state: ConversationCommerceState } | null;
}): boolean {
  const { memory, commerce } = input;
  const receipt = readStoredLifecycleReceipt(input.receipt);
  if (!memory || !receipt || !commerce || memory.company_id !== receipt.company_id ||
    commerce.company_id !== receipt.company_id ||
    memory.source_message_id !== receipt.source_message_id ||
    commerce.source_message_id !== receipt.source_message_id ||
    memory.commerce_state_revision !== receipt.committed_revision ||
    commerce.revision !== receipt.committed_revision ||
    !sameCanonicalJson(commerce.state, receipt.committed_state) ||
    !verifyLifecycleReceiptTransition(receipt, { company_id: memory.company_id,
      conversation_id: memory.conversation_id, source_message_id: memory.source_message_id }).valid) return false;
  return commerce.state.entities.every((entity) => {
    const active = memory.active_entities.filter((item) => item.entity_id === entity.entity_id);
    const inactive = memory.cancelled_or_superseded.filter((item) =>
      item.key === `entity:${entity.entity_id}` && item.value === entity.status);
    return entity.status === "cancelled" || entity.status === "deferred"
      ? active.length === 0 && inactive.length === 1
      : active.length === 1 && active[0].quantity === entity.quantity &&
        sameCanonicalJson(active[0].current_requirements,
          { ...entity.attributes, ...entity.constraints });
  });
}
export interface ConversationMemoryEntity {
  entity_id: string;
  type: string;
  brand: string | null;
  model: string | null;
  /** Canonical entity/container count. Purchase quantity is separate. */
  quantity: number | null;
  requested_quantity?: number | null;
  status: "active";
  region: string | null;
  current_requirements: Record<string, unknown>;
  transaction_state: Record<string, unknown>;
}

export interface MemoryQuestionLifecycle {
  source_message_id: string; text: string; status: "pending" | "resolved" | "superseded";
  entity_id: string | null; resolution_source_message_id?: string | null; resolution?: string;
}

export interface CanonicalConversationMemory {
  question_lifecycle?: MemoryQuestionLifecycle[];
  question_lifecycle_incomplete?: boolean;
  /** Customer-authored read references, independent of purchase entities. */
  factual_read_anchors?: FactualReadAnchor[];
  /** An index can be compacted; its referenced messages remain recoverable. */
  factual_read_anchors_incomplete?: boolean;
  current_goal_source_message_id?: string | null;
  current_topic_source_message_id?: string | null;
  /** Server-derived receipt kept in the existing bounded memory row for same-source reply retry. */
  pending_lifecycle_reply?: StoredLifecycleReceipt;
  version: typeof CONVERSATION_MEMORY_VERSION;
  memory_revision: number;
  conversation_id: string;
  company_id: string;
  source_message_id: string;
  commerce_state_revision: number | null;
  current_goal: string | null;
  active_entities: ConversationMemoryEntity[];
  latest_corrections: string[];
  current_customer_facts: ConversationMemoryFact[];
  customer_preferences: string[];
  active_constraints: string[];
  current_regions: Array<{ region: string; temporal_scope: "current" | "future" }>;
  transaction_summary: {
    quotation: string;
    order: string;
    payment: string;
    delivery: string;
    installation: string;
  };
  historical_facts: ConversationMemoryFact[];
  cancelled_or_superseded: ConversationMemoryFact[];
  open_questions: string[];
  pending_actions: string[];
  prior_topics: string[];
  current_topic: string | null;
  grounded_reference_lineage: Array<{
    document_id: string;
    evidence_chunk_ids: string[];
    source_message_id: string | null;
  }>;
  handoff_relevant_state: Record<string, unknown>;
  updated_from_turn: number;
  updated_at: string;
}

export interface MemoryHistoryRow extends RuntimeHistoryRow {
  id?: string;
}

export interface PersistedConversationMemory {
  conversation_id: string;
  company_id: string;
  revision: number;
  source_message_id: string;
  commerce_state_revision: number | null;
  memory: CanonicalConversationMemory;
  markdown_projection: string;
  memory_hash: string;
}

export interface LongMemoryDbClient {
  from(table: string): any;
  rpc(fn: string, params: Record<string, unknown>): Promise<{ data: any; error: unknown }>;
}

function clean(value: unknown, max = 800): string {
  return typeof value === "string"
    ? value.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function uniqueStrings(values: unknown[], max: number, size = 500): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const text = clean(value, size);
    const key = text.toLocaleLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    result.push(text);
    if (result.length >= max) break;
  }
  return result;
}

function stableFacts(values: ConversationMemoryFact[], max: number): ConversationMemoryFact[] {
  const byKey = new Map<string, ConversationMemoryFact>();
  for (const fact of values) {
    const key = `${clean(fact.key, 120)}|${clean(fact.entity_id, 120)}|${clean(fact.region, 80)}`;
    if (!key || key === "||") continue;
    byKey.set(key, {
      key: clean(fact.key, 120),
      value: typeof fact.value === "string" ? clean(fact.value, 500) : fact.value,
      authority: fact.authority,
      source_message_id: clean(fact.source_message_id, 80) || null,
      entity_id: clean(fact.entity_id, 120) || null,
      region: clean(fact.region, 80) || null,
    });
  }
  return [...byKey.values()].slice(-max);
}

function languagePreference(text: string): string | null {
  if (/(?:prefer|reply|answer).{0,20}(?:english)|(?:用|以)英文(?:回答|回覆|回复)/i.test(text)) return "English";
  if (/(?:繁體|繁体|traditional chinese)/i.test(text)) return "Traditional Chinese";
  if (/(?:簡體|简体|simplified chinese)/i.test(text)) return "Simplified Chinese";
  return null;
}

function customerPreferences(rows: MemoryHistoryRow[]): string[] {
  const result: string[] = [];
  for (const row of [...rows].reverse()) {
    if (!CUSTOMER_ROLES.has(String(row.role ?? "").toLowerCase())) continue;
    const text = clean(row.content, 700);
    const language = languagePreference(text);
    if (language) result.push(`response_language:${language}`);
    if (/(?:我(?:偏好|喜歡|喜欢)|prefer|preference|i like)/i.test(text)) result.push(text);
  }
  return uniqueStrings(result.reverse(), MAX_FACTS);
}

function smallCustomerCount(raw: string): number | null {
  if (/^\d{1,4}$/.test(raw)) return Number(raw);
  return ({ 一: 1, 二: 2, 兩: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 } as Record<string, number>)[raw] ?? null;
}

export function isLegacyRoomAreaKey(key:unknown):boolean {
  return typeof key==="string" && /(?:^|[_:])(?:room_sizes?|room_areas?|area_sq_?ft)(?:$|[_:])|^(?:area_sqft|客廳面積|客厅面积)$/i.test(key);
}

export function retainedRoomSizes(text: string): Array<{
  member_id: string;
  group: "room" | "living_room";
  label: string;
  value: string;
}> {
  const facts: Array<{
    member_id: string;
    group: "room" | "living_room";
    label: string;
    value: string;
  }> = [];
  const groupCounts = new Map<string, number>();
  for (const clause of text.split(/[，,。;；]|、(?=\s*(?:細房|细房|小房|大房|客廳|客厅|書房|书房|living\s+room|study|(?:small|large)\s+bedroom))/i)) {
    const label = clause.match(
        /([^，,。;；]{0,20}?(?:客廳|客厅|兩間房|两间房|房間|房间|間房|间房|細房|细房|大房|睡房|書房|书房|廳|厅|living\s+room|study|bedrooms?|rooms?))/i,
    )?.[1]?.trim();
    if (!label) continue;
    const group = /(?:客廳|客厅|廳|厅|living\s+room)/i.test(label)
      ? "living_room" as const
      : "room" as const;
    for (
      const measurement of clause.matchAll(
        /(\d+(?:\.\d+)?)\s*(?:平方呎|平方尺|sq\s*ft|sqft|呎|尺)/gi,
      )
    ) {
      const index = (groupCounts.get(group) ?? 0) + 1;
      groupCounts.set(group, index);
      facts.push({
        member_id: `${group}:${index}`,
        group,
        label,
        value: `${measurement[1]}平方呎`,
      });
    }
  }
  return facts;
}

export function roomSizeCorrection(text: string): { label: string; old_value: string; new_value: string } | null {
  const match = text.normalize("NFKC").match(
    /([^，,。;；]{0,20}?(?:客廳|客厅|細房|细房|大房|睡房|房間|房间|living\s+room|bedroom|room))[^。!?！？]{0,32}?(?:唔係|不是|並非|并非|not)\s*(\d+(?:\.\d+)?)\s*(?:平方呎|平方尺|sq\s*ft|sqft|呎|尺)[^。!?！？]{0,24}?(?:應該係|应该是|而係|而是|係|是|改為|改为|更正為|更正为|to)\s*(\d+(?:\.\d+)?)\s*(?:平方呎|平方尺|sq\s*ft|sqft|呎|尺)/iu,
  );
  if (!match) return null;
  return { label: match[1].trim(), old_value: `${match[2]}平方呎`, new_value: `${match[3]}平方呎` };
}

/** Deterministic customer-owned C3 facts, projected oldest-to-newest. */
function retainedCustomerFacts(rows: MemoryHistoryRow[], state: ConversationCommerceState | null): {
  current: ConversationMemoryFact[];
  historical: ConversationMemoryFact[];
  superseded: ConversationMemoryFact[];
} {
  const current: ConversationMemoryFact[] = [];
  const historical: ConversationMemoryFact[] = [];
  const superseded: ConversationMemoryFact[] = [];
  const add = (target: ConversationMemoryFact[], key: string, value: unknown, row: MemoryHistoryRow, entity_id?: string | null, region?: string | null) =>
    target.push({ key, value, authority: target === historical ? "historical" : "customer", source_message_id: clean(row.id, 80) || null, entity_id: entity_id ?? null, region: region ?? null });
  let currentAddress: ConversationMemoryFact | null = null;


  for (const row of [...rows].reverse()) {
    if (!CUSTOMER_ROLES.has(String(row.role ?? "").toLowerCase())) continue;
    const text = clean(row.content, 1000);
    if (!text) continue;
    const money = deriveTypedCustomerMoneyFacts(text);
    if (money.historical) for (const [index,fact] of money.facts.entries()) {
      const matches=(state?.entities ?? []).filter(entity=>[entity.model,entity.attributes.product_name,entity.category.replace(/_/g," "),industryEntityLabel(entity.entity_id,"zh-TW"),industryEntityLabel(entity.entity_id,"en")]
        .some(name=>typeof name === "string" && text.toLowerCase().includes(name.toLowerCase())));
      const target=matches.length===1 ? matches[0] : null;
      add(historical, `money:${row.id}:${index}`, {...fact, semantic_role:fact.role,
        authority:"customer_historical_or_hypothetical",reusable_as_current:false,
        category:target?.category ?? null}, row,target?.entity_id ?? null);
    }
    if (/[?？]/.test(text)) continue;
    const region = /(?:香港|hong\s*kong|\bhk\b)/i.test(text) ? "hong_kong"
      : /(?:台灣|台湾|taiwan)/i.test(text) ? "taiwan"
      : /(?:澳門|澳门|macau|macao)/i.test(text) ? "macau"
      : /(?:新加坡|singapore)/i.test(text) ? "singapore" : null;
    const total = text.match(/(?:合共|總共|总共|目前要買|目前要买|currently(?:\s+need|\s+buy)?)\s*([一二兩两三四五六七八九十]|\d{1,4})\s*(?:部|台|件|units?)/i)
      ?? text.match(/只保留[^。!?！？]{0,60}?([一二兩两三四五六七八九十]|\d{1,4})\s*(?:部|台|件|units?)/i);
    if (total?.[1]) {
      const value = smallCustomerCount(total[1]);
      if (value !== null) add(current, "quantity", value, row, null, region);
    }
    const cancelled = text.match(/([^，。,.!?！？]{1,30}?)(?:那部|嗰部|那個|那个)?\s*(?:暫時|暂时)?\s*(?:取消|唔要|不要)/i);
    if (cancelled?.[1]) add(superseded, "cancelled item", cancelled[1].replace(/^(?:更正|correction)[:：]?\s*/i, "").trim(), row);
    // Generic requirement corrections may contain 型號 or "living room".
    // Neither is address authority. Keep the frozen reducer unchanged and
    // require address context or a concrete address component at this Memory
    // extraction boundary before invoking its address parser.
    const addressContext = /(?:地址|送貨地點|送货地点|收貨地點|收货地点|delivery\s+(?:address|location)|\baddress\b)/i.test(text);
    const addressComponent = /(?:邨|村|苑|街|道|路|大廈|大厦)|(?:[A-Z0-9一二三四五六七八九十]+)\s*(?:座|樓|楼|層|层|室|號|号)|\b(?:building|block|floor|road|street|avenue)\b|\broom\s+[A-Z]*\d+[A-Z]*\b/i.test(text);
    const addressCorrection = addressContext || (addressComponent && retainedRoomSizes(text).length === 0)
      ? parseAddressReplacementCorrection(text) : null;
    const statedAddress = text.match(/(?:送貨地址|送货地址|地址)\s*(?:是|係|為|为|=|:|：)?\s*([^。!?！？]{3,180})/i)?.[1];
    const address: string = addressCorrection
      ? applyAddressReplacementCorrection(
        typeof currentAddress?.value === "string" ? currentAddress.value : null,
        addressCorrection,
      )
      : clean(statedAddress, 180);
    if (address) {
      if (currentAddress && currentAddress.value !== address) {
        superseded.push({
          ...currentAddress,
          key: "superseded_delivery_address",
        });
        const index = current.indexOf(currentAddress);
        if (index >= 0) current.splice(index, 1);
      }
      currentAddress = {
        key: addressCorrection
          ? "corrected_delivery_address"
          : "delivery_address",
        value: address,
        authority: "customer",
        source_message_id: clean(row.id, 80) || null,
        entity_id: null,
        region,
      };
      current.push(currentAddress);
    }
    // Preserve the customer's literal subject, requested value and declared
    // unit. No room/model suffix selects an industry or merchant property;
    // recall still independently checks the exact original Visitor request.
    const horsepowerFacts = [...text.matchAll(/(?:^|[，,。;；!?！？])\s*([^，,。;；!?！？]{1,60}?)\s*(?:要|需要|想要|指定|要求|預計|期望|希望|need|want|request)\s*(\d+(?:\.\d+)?)\s*匹(?![\d.])/giu)].map((m) => `${m[1].trim()} ${m[2]}匹`);
    if (horsepowerFacts.length) add(current, "horsepower", horsepowerFacts, row);
    if (/(?:品牌)\s*(?:不是|並非|并非|唔係)\s*(?:必須|必须)|(?:品牌不限|不指定品牌|no\s+brand\s+(?:is\s+)?(?:required|mandatory))|(?:[\p{L}\p{N}-]+[、,，]){1,}[\p{L}\p{N}-]+(?:都得|均可|皆可|any\s+(?:is|are)\s+fine)/iu.test(text)) add(current, "brand_required", false, row);
    if (/(?:偏好|希望|prefer).{0,30}(?:送貨|送货|delivery)|(?:送貨|送货|delivery).{0,30}(?:偏好|希望|prefer)/i.test(text)) add(current, "delivery_preference", text, row);
  }
  return { current: stableFacts(current, MAX_FACTS), historical: stableFacts(historical, MAX_HISTORY), superseded: stableFacts(superseded, MAX_HISTORY) };
}

function retainedCustomerRegions(rows: MemoryHistoryRow[]): CanonicalConversationMemory["current_regions"] {
  let current: string | null = null;
  const future = new Set<string>();
  for (const row of [...rows].reverse()) {
    if (!CUSTOMER_ROLES.has(String(row.role ?? "").toLowerCase())) continue;
    const text = clean(row.content, 1000);
    if (!text || /[?？]/.test(text) || /^(?:請|请).{0,12}(?:讀回|读回|說明|说明|核對|核对|總結|总结)/i.test(text)) continue;
    const region = /(?:香港|hong\s*kong|\bhk\b)/i.test(text) ? "hong_kong"
      : /(?:台灣|台湾|taiwan)/i.test(text) ? "taiwan"
      : /(?:澳門|澳门|macau|macao)/i.test(text) ? "macau"
      : /(?:新加坡|singapore)/i.test(text) ? "singapore" : null;
    if (!region) continue;
    if (/(?:之後|之后|以後|以后|未來|未来|明年|next\s+year|later|future).{0,40}(?:可能|maybe|may|might|plan|做|進入|进入|need|discussion)/i.test(text)) future.add(region);
    else if (/(?:目前|而家|現在|现在|這次|这次|currently|current)/i.test(text)) current = region;
  }
  if (current) future.delete(current);
  return [
    ...(current ? [{ region: current, temporal_scope: "current" as const }] : []),
    ...[...future].map((region) => ({ region, temporal_scope: "future" as const })),
  ].slice(0, MAX_REGIONS);
}

function lineage(rows: MemoryHistoryRow[]) {
  const result: CanonicalConversationMemory["grounded_reference_lineage"] = [];
  for (const row of rows) {
    if (row.role !== "assistant") continue;
    const metadata = record(row.metadata);
    const citation = record(metadata?.citation_lineage);
    const sourceId = clean(metadata?.source_message_id, 80);
    if (!sourceId) continue;
    // Several demands may bind the same document. Deduplicate validated
    // document/source pairs before applying the final Memory lineage limit.
    const bindings = Array.isArray(citation?.source_bindings) ? citation.source_bindings.map(record) : [citation];
    for (const binding of bindings) {
      const documentId = clean(binding?.selected_document_id, 160);
      const chunkIds = Array.isArray(binding?.evidence_chunk_ids)
        ? uniqueStrings(binding.evidence_chunk_ids as unknown[], 12, 160) : [];
      if (!documentId || !chunkIds.length) continue;
      if (Array.isArray(citation?.source_bindings)) {
        const authority = record(binding?.reference_authority);
        if (authority?.decision !== "USE_CURRENT_KB" || authority.selected_source_id !== documentId) continue;
      }
      const prior = result.find(item => item.document_id === documentId && item.source_message_id === sourceId);
      if (prior) prior.evidence_chunk_ids = uniqueStrings([...prior.evidence_chunk_ids, ...chunkIds], 12, 160);
      else result.push({document_id: documentId, evidence_chunk_ids: chunkIds, source_message_id: sourceId});
    }
  }
  return result.slice(0, MAX_LINEAGE);
}

function projectCommerce(
  state: ConversationCommerceState | null,
): Pick<CanonicalConversationMemory,
  "active_entities" | "transaction_summary" | "historical_facts" |
  "cancelled_or_superseded" | "pending_actions"> {
  if (!state) {
    return {
      active_entities: [],
      transaction_summary: {
        quotation: "unknown", order: "unknown", payment: "unknown",
        delivery: "unknown", installation: "unknown",
      },
      historical_facts: [], cancelled_or_superseded: [], pending_actions: [],
    };
  }
  const activeEntities = state.entities
    .filter((entity) => !["cancelled", "deferred"].includes(entity.status))
    .map((entity) => ({
      entity_id: clean(entity.entity_id, 120),
      type: clean(entity.category, 120) || "unknown",
      brand: clean(entity.brand, 120) || null,
      model: clean(entity.model, 120) || null,
      quantity: knownCommerceQuantity(entity),
      requested_quantity: customerRequestedQuantity(entity),
      status: "active" as const,
      region: clean(entity.attributes?.region, 80) || null,
      current_requirements: Object.fromEntries(Object.entries({ ...entity.attributes, ...entity.constraints }).filter(([key])=>!isLegacyRoomAreaKey(key))),
      transaction_state: {
        confirmed: state.conversion.confirmed_entity_ids.includes(entity.entity_id),
        tentative: state.conversion.tentative_entity_ids.includes(entity.entity_id),
      },
    }))
    .sort((a, b) => a.entity_id.localeCompare(b.entity_id))
    .slice(0, 24);
  const historical = state.quotes
    .filter((quote) => quote.quote_type.includes("historical") || ["historical", "expired", "superseded", "invalid"].includes(quote.validity_status))
    .map((quote) => ({
      key: `quote:${quote.quote_id}`,
      value: { amount: quote.amount, currency: quote.currency, status: quote.validity_status },
      authority: "historical" as const,
      source_message_id: quote.provenance.source_message_id ?? null,
      entity_id: quote.entity_id ?? null,
    }));
  const cancelled = state.entities
    .filter((entity) => ["cancelled", "deferred"].includes(entity.status))
    .map((entity) => ({
      key: `entity:${entity.entity_id}`,
      value: entity.status,
      authority: "canonical_commerce" as const,
      source_message_id: entity.provenance.source_message_id ?? null,
      entity_id: entity.entity_id,
    }));
  const installation = state.installation.items.length === 0
    ? "unknown"
    : state.installation.items.some((item) => item.status === "pending")
    ? "pending"
    : state.installation.items.every((item) => item.status === "confirmed" || item.status === "not_required")
    ? "confirmed"
    : "not_confirmed";
  return {
    active_entities: activeEntities,
    transaction_summary: {
      quotation: state.conversion.quotation_status,
      order: state.conversion.order_status,
      payment: state.conversion.payment_status,
      delivery: state.delivery.confirmed ? "confirmed" : "not_confirmed",
      installation,
    },
    historical_facts: stableFacts(historical, MAX_HISTORY),
    cancelled_or_superseded: stableFacts(cancelled, MAX_HISTORY),
    pending_actions: uniqueStrings([
      ...state.entities.filter(e=>e.entity_id.startsWith("generic:") && !["deferred","cancelled"].includes(e.status) &&
        record(e.attributes.capabilities)?.requires_booking === true && !state.conversion.confirmed_entity_ids.includes(e.entity_id))
        .map(e=>`${e.attributes.product_name ?? e.category}: requested booking needs staff confirmation`),
      ...state.unresolved_items,
      ...state.installation.pending_checks,
      state.conversion.next_best_action,
    ], MAX_ACTIONS),
  };
}

function retainQuestionLifecycle(items: MemoryQuestionLifecycle[], limit: number): {
  items: MemoryQuestionLifecycle[]; incomplete: boolean;
} {
  const pending = items.filter(item => item.status === "pending");
  const retained = pending.slice(-limit);
  const remaining = limit - retained.length;
  if (remaining > 0) retained.push(...items.filter(item => item.status !== "pending").slice(-remaining));
  const ids = new Set(retained.map(item => item.source_message_id));
  return {items: items.filter(item => ids.has(item.source_message_id)), incomplete: pending.length > limit};
}

function fitMemory(memory: CanonicalConversationMemory): CanonicalConversationMemory {
  let fitted = memory;
  const size = () => JSON.stringify(fitted).length;
  if (size() <= C3_MEMORY_JSON_CHAR_BUDGET) return fitted;
  if (fitted.factual_read_anchors?.length) {
    // Drop duplicate excerpts before any locating source ID. The raw customer
    // messages remain in the original message store for on-demand recovery.
    fitted = {...fitted, factual_read_anchors: fitted.factual_read_anchors.map(anchor => ({
      ...anchor, customer_text: anchor.customer_text.slice(0, 160),
      ...(anchor.customer_text.length > 160 ? {text_truncated: true} : {}),
    }))};
    if (size() <= C3_MEMORY_JSON_CHAR_BUDGET) return fitted;
    if ((fitted.factual_read_anchors?.length ?? 0) > 4) fitted = {
      ...fitted, factual_read_anchors: fitted.factual_read_anchors!.slice(-4), factual_read_anchors_incomplete: true,
    };
    if (size() <= C3_MEMORY_JSON_CHAR_BUDGET) return fitted;
  }
  const lifecycle = retainQuestionLifecycle(fitted.question_lifecycle ?? [], 12);
  fitted = { ...fitted, question_lifecycle: lifecycle.items.map(item=>({...item,text:item.text.slice(0,400)})),
    ...(lifecycle.incomplete ? {question_lifecycle_incomplete: true} : {}),
    historical_facts: fitted.historical_facts.slice(-8), prior_topics: fitted.prior_topics.slice(-6) };
  if (size() <= C3_MEMORY_JSON_CHAR_BUDGET) return fitted;
  fitted = { ...fitted, grounded_reference_lineage: fitted.grounded_reference_lineage.slice(0, 6) };
  if (size() <= C3_MEMORY_JSON_CHAR_BUDGET) return fitted;
  fitted = { ...fitted, open_questions: fitted.open_questions.slice(0, 6), pending_actions: fitted.pending_actions.slice(0, 6), active_constraints: fitted.active_constraints.slice(0, 6) };
  if (size() > C3_MEMORY_JSON_CHAR_BUDGET && fitted.factual_read_anchors?.length) {
    fitted = {...fitted, factual_read_anchors_incomplete: true,
      factual_read_anchors: fitted.factual_read_anchors.map(anchor => ({
        ...anchor, customer_text: "", subjects: [], requested_facts: [], text_truncated: true,
      }))};
    if (size() > C3_MEMORY_JSON_CHAR_BUDGET) fitted = {...fitted, factual_read_anchors: []};
  }
  if (size() > C3_MEMORY_JSON_CHAR_BUDGET) throw new Error("C3_CURRENT_FACTS_EXCEED_MEMORY_BUDGET");
  return fitted;
}

/** Exclude a prior semantic courtesy only after the scoped server B2 commit,
 * never from a visitor/model label. Raw transcript remains available for audit. */
function committedSocialAcknowledgementSources(rows: MemoryHistoryRow[], companyId: string,
  conversationId: string): Set<string> {
  const inScope = (row: MemoryHistoryRow) => {
    const scoped = row as MemoryHistoryRow & {conversation_id?:string;is_recalled?:boolean};
    return (scoped.conversation_id === undefined || scoped.conversation_id === conversationId) &&
      scoped.is_recalled !== true;
  };
  const visitors = new Set(rows.filter(row=>inScope(row) && CUSTOMER_ROLES.has(String(row.role ?? "")) &&
    typeof row.id === "string").map(row=>row.id!));
  const result = new Set<string>();
  for (const row of rows) {
    if (!inScope(row) || row.role !== "assistant") continue;
    const meta = record(row.metadata);
    if (!meta || meta.response_route !== "natural_social_acknowledgement" ||
        meta.source_bound_social_acknowledgement !== true || meta.transaction_mutation !== "NONE" ||
        meta.control_commit !== "ai" || meta.b2_gate_contract !== "executeB2PersistenceGate:allow_after_revalidation" ||
        meta.b2_commit_source !== "commit_ai_reply_tx" || meta.b2_expected_company_id !== companyId ||
        meta.degraded === true || meta.generation_success === false || meta.handoff_required === true ||
        typeof meta.source_message_id !== "string" || meta.b2_source_message_id !== meta.source_message_id ||
        !visitors.has(meta.source_message_id)) continue;
    result.add(meta.source_message_id);
  }
  return result;
}

/** Existing memory projection owns unresolved lifecycle; transcript questions are not a queue. */
function questionLifecycle(rows: MemoryHistoryRow[], state: ConversationCommerceState | null,
  prior: CanonicalConversationMemory | null, factualSourceIds: Set<string> = new Set()): {
    items: MemoryQuestionLifecycle[]; incomplete: boolean;
  } {
  const items = new Map((prior?.question_lifecycle ?? []).map(item=>[item.source_message_id,{...item}]));
  const entities = state?.entities ?? [];
  for (const row of [...rows].reverse()) {
    const content=clean(row.content,1600);
    const meta = record(row.metadata);
    if (CUSTOMER_ROLES.has(String(row.role ?? "")) && row.id && !classifySocialTurn(content) &&
      !isCurrentRequirementsRecap(String(row.content)) && (factualSourceIds.has(row.id) ||
        /[?？]|(?:what|how|why|can|could|幾多|有冇|夠唔夠)/i.test(content)) && !items.has(row.id)) {
      const matches = entities.filter(entity=>[entity.model,entity.attributes.product_name,entity.category.replace(/_/g," "),industryEntityLabel(entity.entity_id,"zh-TW"),industryEntityLabel(entity.entity_id,"en")]
        .some(name=>typeof name === "string" && content.toLowerCase().includes(name.toLowerCase())));
      items.set(row.id,{source_message_id:row.id,text:content,status:"pending",entity_id:matches.length===1?matches[0].entity_id:null});
    }
    if (row.role !== "assistant" || !meta || meta.control_commit !== "ai" || typeof meta.source_message_id !== "string") continue;
    let item = items.get(meta.source_message_id);
    // A committed clarification/recovery label is an unresolved outcome,
    // irrespective of question marks or a courteous final sentence.
    const route = String(meta.response_route ?? "");
    const clarification = [
      "product_availability_clarification", "product_referent_clarification",
      "product_shopping_intent", "conversational_clarification",
      "canonical_memory_clarification", "w1_human_confirmation",
      "warm_handoff_data_collection", "kb_no_match_recovery",
    ].includes(route) || meta.escalation_action === "clarification" ||
      /^(?:targeted_clarification|partial_answer_then_question|offer_handoff_or_reframe|customer_issue_next_step)$/.test(String(meta.service_action));
    const incompleteGeneration = meta.degraded === true || meta.generation_success === false ||
      route === "terminal_failure_recovery";
    const site = meta.response_route === "canonical_kb_direct_answer" && /cannot confirm|未能確認|不能确认/i.test(content) && /suitable room|適用面積|适用面积|site assessment|現場評估/i.test(content);
    const stockUnknown = meta.response_route === "canonical_kb_direct_answer" && (meta.answer_kind === "stock_unknown" ||
      Array.isArray(meta.unresolved_fact_fields) && meta.unresolved_fact_fields.includes("stock"));
    const cataloguePending=meta.response_route === "canonical_kb_direct_answer" &&
      (meta.answer_kind === "price_unknown" || meta.identity_confirmation_required===true || Array.isArray(meta.unresolved_fact_fields) &&
        meta.unresolved_fact_fields.some(field=>["price","variant","product_identity"].includes(String(field))));
    const missingCustomerDecision = meta.response_route === "product_guidance" && /[?？]$/.test(content);
    const missingMerchantEvidence=meta.merchant_evidence_unavailable===true ||
      ["no_current_evidence","authority_conflict_unresolved"].includes(String(meta.grounding_state)) ||
      ["no_match","tool_failure","conflict"].includes(String(meta.knowledge_state)) ||
      ["grounding_recovery_clarification","canonical_kb_partial_recovery","kb_no_current_evidence",
        "c1_authority_conflict_clarification","c3_service_no_match","c3_service_tool_failure","c3_service_conflict"].includes(route) ||
      Array.isArray(meta.unresolved_fact_fields) && meta.unresolved_fact_fields.length > 0;
    if (!item && (clarification || site || stockUnknown || cataloguePending || missingCustomerDecision || missingMerchantEvidence || incompleteGeneration)) {
      const source=rows.find(row=>row.id===meta.source_message_id && CUSTOMER_ROLES.has(String(row.role)));
      if (!source || classifySocialTurn(clean(source.content)) || isCurrentRequirementsRecap(String(source.content))) continue;
      const matches=entities.filter(entity=>[entity.model,entity.attributes.product_name,entity.category.replace(/_/g," "),industryEntityLabel(entity.entity_id,"zh-TW"),industryEntityLabel(entity.entity_id,"en")]
        .some(name=>typeof name === "string" && clean(source.content).toLowerCase().includes(name.toLowerCase())));
      item={source_message_id:meta.source_message_id,text:clean(source.content,1600),status:"pending",entity_id:matches.length===1?matches[0].entity_id:null};
      items.set(item.source_message_id,item);
    }
    if (!item) continue;
    item.status = clarification || site || stockUnknown || cataloguePending || missingCustomerDecision || missingMerchantEvidence || incompleteGeneration ? "pending" : "resolved";
    item.resolution_source_message_id = row.id ?? null;
    item.resolution = cataloguePending ? "catalogue source price or product/variant confirmation pending" : missingMerchantEvidence ? "merchant information requires current evidence" : stockUnknown ? "merchant stock confirmation pending" : site ? "professional/site confirmation pending" : clarification || missingCustomerDecision ? "customer information required" : String(meta.response_route ?? "delivered_answer");
    if (site) {
      const target=entities.filter(entity=>entity.model && content.includes(entity.model));
      if(target.length===1) item.entity_id=target[0].entity_id;
      for (const old of items.values()) if(item.entity_id!==null && old.source_message_id!==item.source_message_id && old.status==="pending" &&
        old.entity_id===item.entity_id && old.resolution?.includes("professional")) {
        old.status="superseded";old.resolution="later scoped assessment request";old.resolution_source_message_id=item.source_message_id;
      }
      item.text = `${target[0]?.model ?? "Product"} suitability and site assessment need authoritative professional confirmation`;
    } else if (stockUnknown) {
      const facts=Array.isArray(meta.authoritative_kb_facts)?meta.authoritative_kb_facts:[];
      const sku=facts.find(f=>record(f)?.authority==="CURRENT_KB" && record(f)?.currentness_at_answer==="current")?.model;
      const target=entities.filter(entity=>[entity.model,entity.attributes.sku].some(id=>typeof id==="string" && (id===sku || content.includes(id))));
      if (target.length === 1) item.entity_id=target[0].entity_id;
      item.text = `${sku ?? target[0]?.model ?? target[0]?.attributes.sku ?? "Product"} live stock quantity needs merchant confirmation`;
    } else if (missingCustomerDecision || clarification) {
      item.text=content.split(/(?<=[。.!])/).filter(Boolean).at(-1)?.trim() ?? content;
    }
  }
  for (const item of items.values()) {
    const source = rows.find(row => row.id === item.source_message_id);
    const customerOnly = source && !/[?？]|\b(?:what|how|can|could|price|policy|stock)\b|售價|政策|庫存/i.test(clean(source.content)) &&
      deriveRequirementFacts([source]).current.length > 0;
    if (source && (isCurrentRequirementsRecap(String(source.content)) ||
      customerOnly && !item.entity_id && item.resolution === "customer information required")) {
      item.status = "superseded";
      item.resolution = "read-only recall is not a missing customer requirement";
    }
  }
  for (const item of items.values()) if (item.status === "pending" && item.entity_id &&
    entities.some(entity=>entity.entity_id===item.entity_id && ["cancelled","deferred"].includes(entity.status))) {
    item.status="superseded";item.resolution="entity inactive";
    item.resolution_source_message_id=entities.find(entity=>entity.entity_id===item.entity_id)?.provenance.source_message_id ?? null;
  }
  return retainQuestionLifecycle([...items.values()], 24);
}

/** Business projection only: never grants R1 authority or changes its classifier.
 * Drop the transfer directive and its collection-control clauses, retaining any
 * separate business clauses for the existing canonical reducers/projection.
 */


type F4SourceFence={ids:string[];incomplete:boolean};
const F4_SOURCE_FENCE_KEY="source_owned_add_context_fence";
function nextF4SourceFence(raw:unknown,sourceId:string,guarded:boolean):F4SourceFence|null{
 let ids:string[]=[],incomplete=false;
 if(raw!==undefined&&raw!==null){
  const value=raw as {ids?:unknown;incomplete?:unknown};
  if(typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length!==2||!Array.isArray(value.ids)||value.ids.length>64||typeof value.incomplete!=="boolean"||value.ids.some(id=>typeof id!=="string"||!id||id.length>80||id.trim()!==id)||new Set(value.ids).size!==value.ids.length)throw Error("C3_F4_SOURCE_FENCE_INVALID");
  ids=value.ids.slice();incomplete=value.incomplete;
 }
 if(guarded){if(typeof sourceId!=="string"||!sourceId||sourceId.length>80||sourceId.trim()!==sourceId)throw Error("C3_F4_SOURCE_ID_INVALID");if(!ids.includes(sourceId))ids.push(sourceId)}
 if(ids.length>64){ids=ids.slice(-64);incomplete=true}
 return ids.length||incomplete?{ids,incomplete}:null;
}
function f4RawFactRowAllowed(fence:F4SourceFence|null,row:MemoryHistoryRow,currentId:string):boolean{
 if(!fence)return true;
 const id=typeof row.id==="string"?row.id:null;
 const meta=record(row.metadata);
 const linked=typeof meta?.source_message_id==="string"?meta.source_message_id:null;
 if((id&&fence.ids.includes(id))||(linked&&fence.ids.includes(linked)))return false;
 return !fence.incomplete||id===currentId;
}
/** Internal source ids only, inside the existing open handoff JSON record.
 * No customer fact, raw residual text, database or Reading schema change. */
function f4FenceForMemory(prior:CanonicalConversationMemory|null|undefined,
 args:{conversation_id:string;company_id:string;source_message_id:string;f4_source_guard?:boolean}):F4SourceFence|null{
 const scoped=prior&&prior.company_id===args.company_id&&prior.conversation_id===args.conversation_id?prior:null;
 return nextF4SourceFence(scoped?.handoff_relevant_state?.[F4_SOURCE_FENCE_KEY],args.source_message_id,args.f4_source_guard===true);
}

/** A compacted fence is intentionally conservative: old raw-source
 * inference is not re-enabled simply because the source ID was compacted. */
export function f4MemorySourceDisposition(memory:CanonicalConversationMemory|null,sourceId:string|null):
  "ordinary"|"fenced"|"compacted"|"invalid" {
  try {
    const fence=nextF4SourceFence(memory?.handoff_relevant_state?.[F4_SOURCE_FENCE_KEY],"",false);
    if(!fence)return "ordinary";
    if(sourceId&&fence.ids.includes(sourceId))return "fenced";
    return fence.incomplete?"compacted":"ordinary";
  }catch{return "invalid";}
}
export function f4FactRecordMatches(rows:unknown,key:string,sid:string,value:unknown):boolean{
 if(!rows||typeof rows!=="object"||Array.isArray(rows)||!Object.hasOwn(rows,key)||typeof key!=="string"||!key||typeof sid!=="string"||!sid)return false;
 const entry=(rows as Record<string,unknown>)[key];
 const record=entry&&typeof entry==="object"&&!Array.isArray(entry)?entry as Record<string,unknown>:null;
 const provenance=record?.provenance as Record<string,unknown>|null|undefined;
 return !!record&&Object.hasOwn(record,"value")&&provenance?.source_type==="customer"&&provenance?.source_message_id===sid&&sameCanonicalJson(record.value,value);
}

function f4ProjectionMatches(memory:CanonicalConversationMemory,
 args:{company_id:string;conversation_id:string;source_message_id:string;commerce_state_revision:number|null;
 commerce_state:ConversationCommerceState|null;customer_fact_delta?:ConversationMemoryFact[];f4_source_guard?:boolean},
 expected:F4SourceFence|null):boolean{
 if(!expected)return true;
 if(memory.company_id!==args.company_id||memory.conversation_id!==args.conversation_id||
 memory.source_message_id!==args.source_message_id||memory.commerce_state_revision!==args.commerce_state_revision||
 !sameCanonicalJson(memory.handoff_relevant_state?.[F4_SOURCE_FENCE_KEY],expected))return false;
 if(!args.f4_source_guard)return true;
 const actual=Object.entries(record(args.commerce_state?.customer_constraints?.customer_reported_facts)??{}).flatMap(([key,row])=>{
  const v=record(row),p=record(v?.provenance);
  return p?.source_type==="customer"&&p.source_message_id===args.source_message_id&&v&&Object.hasOwn(v,"value")?[{key,value:v.value}]:[];
 });
 const canonical=(facts:ReadonlyArray<{key:string;value:unknown}>)=>facts.map(f=>({key:f.key,value:f.value})).sort((a,b)=>a.key.localeCompare(b.key));
 const delta=args.customer_fact_delta??[];
 if(delta.some(f=>f.authority!=="customer"||f.source_message_id!==args.source_message_id)||
 new Set(delta.map(f=>f.key)).size!==delta.length||!sameCanonicalJson(canonical(delta),canonical(actual)))return false;
 const current=memory.current_customer_facts.filter(f=>f.source_message_id===args.source_message_id&&
 !(f.authority==="canonical_commerce"&&f.key.startsWith("entity:")&&args.commerce_state?.entities.some(e=>e.entity_id===f.entity_id&&f.key==="entity:"+e.entity_id+":quantity"&&e.quantity===f.value)));
 return current.every(f=>f.authority==="customer")&&sameCanonicalJson(canonical(current),canonical(actual));
}

export function buildCanonicalConversationMemory(args: {
  f4_source_guard?: boolean;
  committed_partial_quantity_entity_id?: string;
  request_decision?: CustomerRequestDecision;
  customer_fact_delta?: ConversationMemoryFact[];
  committed_scoped_correction?: B2TrustedScopedJourneyProgress | null;
  pending_lifecycle_reply?: B2TrustedLifecycleCommit | null;
  source_factual_turn?: boolean;
  factual_read_request?: FactualReadRequest;
  previous?: CanonicalConversationMemory | null;
  conversation_id: string;
  company_id: string;
  source_message_id: string;
  commerce_state_revision: number | null;
  commerce_state: ConversationCommerceState | null;
  newest_first: MemoryHistoryRow[];
  visitor_turn_count: number;
  source_created_at: string;
  next_memory_revision: number;
}): CanonicalConversationMemory {
  // Model-proposed non-ASCII keys never enter Memory independently. The
  // only admitted Unicode delta is a F4 committed customer fact, with the
  // exact same source/key/value in canonical Commerce. Keep the existing
  // equality/fence checks below; an invalid guarded delta cannot be repaired.
  if(args.customer_fact_delta?.some(f=>/[^\x00-\x7f]/u.test(f.key))){
    const exact=(f:ConversationMemoryFact)=>args.f4_source_guard===true&&
      f.authority==="customer"&&f.source_message_id===args.source_message_id&&
      f4FactRecordMatches(args.commerce_state?.customer_constraints.customer_reported_facts,
        f.key,args.source_message_id,f.value);
    if(args.f4_source_guard&&args.customer_fact_delta.some(f=>/[^\x00-\x7f]/u.test(f.key)&&!exact(f)))
      throw new Error("C3_F4_MEMORY_IDENTITY_UNVERIFIED");
    args={...args,customer_fact_delta:args.customer_fact_delta.filter(f=>!/[^\x00-\x7f]/u.test(f.key)||exact(f))};
  }
  // A paired-site Reading is a proposal, never an independent Memory fact.
  const areaProposal=Boolean(args.customer_fact_delta?.some(f=>f.key===SCOPED_AREA_KEY));
  if(areaProposal)args={...args,customer_fact_delta:args.customer_fact_delta?.filter(f=>f.key!==SCOPED_AREA_KEY)};
  const pairedProposal=Boolean(args.customer_fact_delta?.some(f=>f.key===PAIRED_SITE_KEY));
  if(pairedProposal)args={...args,customer_fact_delta:args.customer_fact_delta?.filter(f=>f.key!==PAIRED_SITE_KEY)};
  const scopedCorrection=args.committed_scoped_correction ? scopedCorrectionReceipt({
    receipt:args.committed_scoped_correction,commerce:args.commerce_state && args.commerce_state_revision!==null
      ? {company_id:args.company_id,conversation_id:args.conversation_id,source_message_id:args.source_message_id,
        revision:args.commerce_state_revision,state:args.commerce_state}:null,
  }):null;
  if(args.committed_scoped_correction && !scopedCorrection)throw new Error("C3_SCOPED_CORRECTION_RECEIPT_MISMATCH");
  const f4Fence=f4FenceForMemory(args.previous,args);
  // Preserve raw source history for questions and original-source verification,
  // but do not rederive authoritative facts from a fenced residual.
  const committedSocialSources = committedSocialAcknowledgementSources(args.newest_first, args.company_id, args.conversation_id);
  const nonSocialRows = args.newest_first.filter(row=>!row.id || !committedSocialSources.has(row.id));
  const businessRows = nonSocialRows.filter(row=>f4RawFactRowAllowed(f4Fence,row,args.source_message_id))
    .map(row=>CUSTOMER_ROLES.has(String(row.role ?? ""))
    ? {...row,content:businessMessageText(row.content)} : row)
    .filter(row=>!CUSTOMER_ROLES.has(String(row.role ?? "")) || clean(row.content) && !classifySocialTurn(clean(row.content,1600)) && !isCurrentRequirementsRecap(String(row.content)));
  const runtime = projectConversationRuntimeState(businessRows);
  const requirements = deriveRequirementFacts(businessRows);
  const commerce = projectCommerce(args.commerce_state);
  const retained = retainedCustomerFacts(businessRows,args.commerce_state);
  const retainedRegions = retainedCustomerRegions(businessRows);
  const prior = args.previous &&
      args.previous.conversation_id === args.conversation_id &&
      args.previous.company_id === args.company_id &&
      (!scopedCorrection || args.previous.commerce_state_revision===scopedCorrection.previous_revision &&
        args.newest_first.some(row=>row.id===args.previous!.source_message_id && row.id!==args.source_message_id &&
          CUSTOMER_ROLES.has(String(row.role??""))) &&
        args.previous.active_entities.filter(entity=>entity.entity_id===scopedCorrection.entity_id &&
          entity.quantity===scopedCorrection.previous_quantity &&
          sameCanonicalJson(entity.current_requirements.scoped_customer_updates,scopedCorrection.previous_updates)).length===1)
    ? args.previous
    : null;
  const pair=args.commerce_state&&args.commerce_state_revision!==null?
    readPairedSiteReceipt(args.commerce_state,{company_id:args.company_id,conversation_id:args.conversation_id,
      source_message_id:args.source_message_id,state_revision:args.commerce_state_revision}):null;
  const pairSource=pair?.scope_source_message_id??pair?.source_message_id;
  const priorPair=prior?.commerce_state_revision===args.commerce_state_revision&&
    prior?.current_customer_facts.some(f=>f.key===PAIRED_SITE_KEY&&f.authority==="canonical_commerce"&&f.source_message_id===pairSource);
  const pairLanguage=args.commerce_state?.language==="en"?"en":args.commerce_state?.language==="zh-CN"?"zh-CN":"zh-TW";
  const pairValue=pair&&pair.recorded_revision===args.commerce_state_revision&&
    (pairSource===args.source_message_id||(!pairedProposal&&priorPair))?
    pairedSiteMemoryValue(pair,args.newest_first.flatMap(row=>typeof row.role==="string"&&typeof row.content==="string"?
      [{id:row.id,role:row.role,content:row.content}]:[]),pairLanguage):null;
  const pairFact:ConversationMemoryFact|null=pairValue&&pairSource?{key:PAIRED_SITE_KEY,value:pairValue,
    authority:"canonical_commerce",source_message_id:pairSource}:null;
  const area=args.commerce_state&&args.commerce_state_revision!==null?readScopedAreaReceipt(args.commerce_state,{company_id:args.company_id,conversation_id:args.conversation_id,source_message_id:args.source_message_id,state_revision:args.commerce_state_revision}):null;
  const areaValue=area?scopedAreaMemoryValue(area,args.newest_first.flatMap(row=>typeof row.role==="string"&&typeof row.content==="string"?[{id:row.id,role:row.role,content:row.content}]:[]),pairLanguage):null;
  const areaFact:ConversationMemoryFact|null=area&&areaValue?{key:SCOPED_AREA_KEY,value:areaValue,authority:"canonical_commerce",source_message_id:area.source_message_id}:null;
  const areaHistoryFact: ConversationMemoryFact | null = area && areaValue && area.superseded.length
    ? { key: SCOPED_AREA_HISTORY_KEY, value: scopedAreaSupersededMemoryValue(area),
        authority: "canonical_commerce", source_message_id: area.source_message_id } : null;
  const areaCorrection = area && areaValue && area.action === "correct" &&
    area.source_message_id === args.source_message_id &&
    area.recorded_revision === args.commerce_state_revision ? area : null;
  const competingLegacyArea=(fact:ConversationMemoryFact)=>isLegacyRoomAreaKey(fact.key) || record(record(args.commerce_state?.customer_constraints.customer_reported_facts)?.[fact.key])?.source_count_visibility==="exact_recall_only";
  const currentReadAnchor = args.source_factual_turn || args.factual_read_request
    ? buildFactualReadAnchor({source_message_id: args.source_message_id,
      source_created_at: args.source_created_at, rows: args.newest_first,
      request: args.factual_read_request, previous: prior?.factual_read_anchors}) : null;
  const allReadAnchors = [...factualReadAnchors(prior?.factual_read_anchors)
    .filter(anchor => anchor.source_message_id !== currentReadAnchor?.source_message_id),
    ...(currentReadAnchor ? [currentReadAnchor] : [])];
  const readAnchors = allReadAnchors.slice(-SEMANTIC_HISTORY_RECOVERY_LIMITS.anchor_count);
  const lifecycleResult = questionLifecycle(nonSocialRows,args.commerce_state,prior,
    new Set(readAnchors.map(anchor => anchor.source_message_id)));
  const lifecycle = lifecycleResult.items;
  const open = uniqueStrings(lifecycle.filter(item=>item.status === "pending").map(item=>item.text),MAX_OPEN);
  const genericEntities = (args.commerce_state?.entities ?? []).filter(e=>e.entity_id.startsWith("generic:"));
  const genericGoal = genericEntities.length ? genericEntities.map(e=>`${e.attributes.product_name ?? e.category}: ${knownCommerceQuantity(e)===null?"quantity not yet provided":`${e.quantity} ${e.attributes.unit ?? ""}`}${["cancelled","deferred"].includes(e.status)?` (${args.commerce_state?.language==="en"?e.status:e.status==="deferred"?"已暫緩":"已取消"})`:""}${e.attributes.requested_date?`, requested date ${e.attributes.requested_date}`:""}`).join("; ") : null;
  const entityGoal = !genericEntities.length && args.commerce_state?.entities.length ? args.commerce_state.entities.map(entity=> {
    const label=industryEntityLabel(entity.entity_id,"en") ?? entity.category.replace(/_/g," ");
    const width=typeof entity.constraints.max_width_mm === "number"?`, maximum width ${entity.constraints.max_width_mm} mm`:"";
    return `${entity.model?entity.model+" ":""}${label}: ${customerRequestedQuantity(entity) === null ? "quantity not yet confirmed" : `${entity.quantity} units`}${width}${record(entity.attributes.room_sunlight) ? ", afternoon sun: " + Object.entries(record(entity.attributes.room_sunlight)!).map(([room,value])=>room.replace(/_/g," ")+": "+(value==="none"?"no afternoon sun":value==="strong_afternoon_sun"?"strong afternoon sun":"not confirmed")).join(", ") : entity.attributes.sunlight === "strong_afternoon_sun" ? ", afternoon sun (scope unspecified)" : entity.attributes.sunlight === "none" ? ", no afternoon sun (customer reported)" : ""}${entity.attributes.installation_type === "window_unit" ? ", window units" : ""}${["deferred","cancelled"].includes(entity.status)?` (${entity.status})`:""}`;
  }).join("; "):null;
  const fallbackGoal=businessMessageText(prior?.current_goal) || businessMessageText(args.commerce_state?.current_intent) || runtime.first_customer_turn || null;
  const goalFacts = stableFacts([...(prior?.current_customer_facts ?? []).filter(f=>f.key!==PAIRED_SITE_KEY&&f.key!==SCOPED_AREA_KEY&&!competingLegacyArea(f)), ...(args.customer_fact_delta ?? []).filter(f=>!competingLegacyArea(f)), ...requirements.current.map(f => ({...f,authority:"customer" as const}))],MAX_FACTS);
  const factLabels: Record<string,string> = {product_count:"商品數量",staff_count:"人手",app_interest:"需要 App",current_market:"目前市場",preferred_interface:"使用介面",desired_features:"需要功能",future_markets:"未來市場"};
  const factValue = (value:unknown):string => value===false?"否":value===true?"是":value===null?"未確認":Array.isArray(value)?value.map(factValue).join("、"):typeof value==="object"?JSON.stringify(value):String(value)==="hong_kong"?"香港":String(value)==="web"?"網頁版":String(value);
  const requirementGoal = goalFacts.length ? goalFacts.map(fact => `${factLabels[fact.key] ?? fact.key.replaceAll("_"," ")}: ${factValue(fact.value)}`).join("; ") : null;
  // A live customer-guidance goal is about the current request, not a
  // historical product portfolio. Preserve old entities for a later explicit
  // return, but do not promote their descriptions to this turn's current goal
  // or the same-ticket human handoff summary.
  const sourceBoundGuidanceGoal =
    !args.f4_source_guard && (args.request_decision?.kind === "guidance" || args.request_decision?.kind === "mixed") &&
      args.request_decision.general_request
      ? businessMessageText(args.request_decision.latest_requirements).slice(0,1600)
      : null;
  // The existing typed customer-fact CAS/provenance is a stronger signal of
  // the current conversational goal than an unrelated older commerce entity.
  // Use only a fact already committed for this exact Visitor source message,
  // never a proposal from the semantic model by itself.
  const currentSourceText=businessMessageText(args.newest_first.find(row =>
    row.id === args.source_message_id && CUSTOMER_ROLES.has(String(row.role ?? "")))?.content).slice(0,1600);
  const sourceHasCommittedCustomerFact=Object.values(
    record(args.commerce_state?.customer_constraints?.customer_reported_facts) ?? {},
  ).some(value => record(value)?.source_count_visibility !== "exact_recall_only" && record(record(value)?.provenance)?.source_message_id === args.source_message_id);
  const sourceBoundCustomerFactGoal =
    !args.f4_source_guard && currentSourceText && sourceHasCommittedCustomerFact && !args.request_decision?.merchant_request
      ? currentSourceText : null;
  // Trusted current ASK_FACT takes precedence over a historical Commerce topic,
  // but never creates a product, quotation, entitlement or KB authority.
  const currentFactualRow = args.source_factual_turn || currentReadAnchor
    ? args.newest_first.find(row => row.id === args.source_message_id && CUSTOMER_ROLES.has(String(row.role ?? "")))
    : null;
  const f4MerchantText=args.f4_source_guard&&currentFactualRow&&args.request_decision?.semantic_demands
    ?args.request_decision.semantic_demands.filter(d=>["product","policy"].includes(d.source_type)&&d.requested_facts.length&&
      typeof currentFactualRow.content==="string"&&currentFactualRow.content.includes(d.source_quote))
      .map(d=>d.source_quote).join("; "):"";
  const factualText = args.f4_source_guard?(f4MerchantText||null):
    currentFactualRow && !classifySocialTurn(clean(currentFactualRow.content,1600)) &&
      !classifyHandoffIntent(clean(currentFactualRow.content,1600)).explicit_request &&
      !isCurrentRequirementsRecap(String(currentFactualRow.content))
    ? businessMessageText(currentFactualRow.content).slice(0,1600) : null;
  const sourceBoundFactualGoal = factualText && currentReadAnchor?.subjects.length &&
      !currentReadAnchor.subjects.every(subject => factualText.toLocaleLowerCase().includes(subject.toLocaleLowerCase()))
    ? `${currentReadAnchor.subjects.join(" / ")}: ${factualText}`.slice(0, 1600) : factualText;
  const businessGoal = sourceBoundGuidanceGoal || sourceBoundFactualGoal || sourceBoundCustomerFactGoal || genericGoal || entityGoal || requirementGoal || (!args.f4_source_guard && args.request_decision?.continuation ? clean(args.request_decision.latest_requirements,1600) : null) || (fallbackGoal && !classifyHandoffIntent(fallbackGoal).explicit_request ? fallbackGoal : null);
  const runtimeRegions = [
    ...(runtime.current_requirements.current_market
      ? [{ region: runtime.current_requirements.current_market, temporal_scope: "current" as const }]
      : []),
    ...runtime.current_requirements.future_markets.map((region) => ({ region, temporal_scope: "future" as const })),
  ].filter((item, index, all) => all.findIndex((x) => x.region === item.region && x.temporal_scope === item.temporal_scope) === index)
    .slice(0, MAX_REGIONS);
  const currentRegions = retainedRegions.length ? retainedRegions : runtimeRegions;
  const addressKeys = new Set([
    "address",
    "delivery_address",
    "shipping_address",
    "corrected_delivery_address",
  ]);
  const deliveryPreferenceKeys = new Set([
    "delivery_preference",
    "preferred_date",
    "preferred_delivery_day",
    "delivery_day",
    "delivery_date",
  ]);
  const commerceAddress = clean(args.commerce_state?.delivery.address, 300);
  const retainedAddress = [...retained.current].reverse().find((fact) =>
    addressKeys.has(clean(fact.key, 120)) && typeof fact.value === "string"
  );
  // Customer correction history is the source of truth when it contains a
  // newer scoped replacement. The commerce reducer should converge to the same
  // value, but a stale projection must never overwrite the correction while
  // memory is being rebuilt.
  const retainedAddressValue = clean(retainedAddress?.value, 300);
  const commerceCoversRetainedCorrection = Boolean(
    retainedAddressValue && commerceAddress &&
      commerceAddress.toLocaleLowerCase().includes(
        retainedAddressValue.toLocaleLowerCase(),
      ),
  );
  const currentAddress = commerceCoversRetainedCorrection
    ? commerceAddress
    : retainedAddressValue || commerceAddress;
  const priorAddressFacts = (prior?.current_customer_facts ?? []).filter((fact) =>
    addressKeys.has(clean(fact.key, 120))
  );
  const currentAddressFact: ConversationMemoryFact | null = currentAddress
    ? {
      key: retainedAddressValue && retainedAddress
        ? retainedAddress.key
        : "delivery_address",
      value: currentAddress,
      authority: retainedAddressValue && !commerceCoversRetainedCorrection
        ? "customer"
        : "canonical_commerce",
      source_message_id: retainedAddressValue && !commerceCoversRetainedCorrection
        ? retainedAddress?.source_message_id ?? null
        : clean(args.commerce_state?.delivery.provenance?.source_message_id, 80) ||
          null,
      entity_id: null,
      region: retainedAddress?.region ?? null,
    }
    : null;
  const commerceDeliveryPreference = clean(
    args.commerce_state?.delivery.preferred_date,
    180,
  );
  const currentDeliveryPreferenceFact: ConversationMemoryFact | null =
    commerceDeliveryPreference
      ? {
          key: "delivery_preference",
          value: commerceDeliveryPreference,
          authority: "canonical_commerce",
          source_message_id:
            clean(args.commerce_state?.delivery.provenance?.source_message_id, 80) || null,
          entity_id: null,
          region: null,
        }
      : null;
  const supersededPriorAddresses = priorAddressFacts
    .filter((fact) => clean(fact.value, 300) && clean(fact.value, 300) !== currentAddress)
    .map((fact) => ({ ...fact, key: "superseded_delivery_address" }));
  const requirementFacts: ConversationMemoryFact[] = requirements.current.map(fact => ({ ...fact, authority: "customer" }));
  const canonicalEntityFacts: ConversationMemoryFact[] = (args.commerce_state?.entities ?? []).filter(e=>!['deferred','cancelled'].includes(e.status)).flatMap(e=>[
    ...(customerRequestedQuantity(e) === null ? [] : [{key:`entity:${e.entity_id}:quantity`,value:e.quantity,authority:"canonical_commerce" as const,entity_id:e.entity_id,source_message_id:e.quantity_evidence?.source_message_id??e.provenance.source_message_id}]),
    ...(typeof e.attributes.requested_date === "string" ? [{key:`entity:${e.entity_id}:requested_date`,value:e.attributes.requested_date,authority:"customer" as const,entity_id:e.entity_id,source_message_id:e.provenance.source_message_id}] : [])]);
  // A partial committed quantity may establish the verified subject topic,
  // never the unproved residual attribute text in the raw visitor message.
  const partialEntity=args.committed_partial_quantity_entity_id&&args.f4_source_guard
    ?args.commerce_state?.entities.find(e=>e.entity_id===args.committed_partial_quantity_entity_id&&
      e.provenance.source_type==="customer"&&e.quantity_evidence?.source_message_id===args.source_message_id&&
      e.quantity_evidence?.state_revision===args.commerce_state_revision):null;
  const partialTopic=partialEntity?businessMessageText(partialEntity.attributes.product_name)||null:null;
  const currentTopic = partialTopic || sourceBoundFactualGoal || sourceBoundGuidanceGoal || sourceBoundCustomerFactGoal || (!currentSourceText
    ? businessMessageText(prior?.current_topic) || businessMessageText(args.commerce_state?.current_topic) || runtime.current_topic || null
    : businessMessageText(args.commerce_state?.current_topic) || runtime.current_topic || businessMessageText(prior?.current_topic) || null);
  const memory: CanonicalConversationMemory = {
    version: CONVERSATION_MEMORY_VERSION,
    memory_revision: args.next_memory_revision,
    conversation_id: args.conversation_id,
    company_id: args.company_id,
    source_message_id: args.source_message_id,
    commerce_state_revision: args.commerce_state_revision,
    current_goal: businessGoal,
    ...(readAnchors.length ? {factual_read_anchors: readAnchors} : {}),
    ...(prior?.factual_read_anchors_incomplete || allReadAnchors.length > readAnchors.length
      ? {factual_read_anchors_incomplete: true} : {}),
    current_goal_source_message_id: sourceBoundGuidanceGoal || sourceBoundFactualGoal || sourceBoundCustomerFactGoal
      ? args.source_message_id : prior?.current_goal === businessGoal ? prior.current_goal_source_message_id ?? null
      : null,
    question_lifecycle: lifecycle,
    ...(prior?.question_lifecycle_incomplete || lifecycleResult.incomplete ? {question_lifecycle_incomplete: true} : {}),
    active_entities: commerce.active_entities,
    latest_corrections: uniqueStrings([
      ...(areaCorrection ? [areaCorrection.source_text] : []),
      // The legacy Commerce ledger keeps a 300-character display marker.
      // Only this verified receipt may restore its complete source in Memory.
      ...(scopedCorrection?[scopedCorrection.source_text,scopedQuantityCorrectionSummary(scopedCorrection)]:[]),
      ...(!args.f4_source_guard && (args.customer_fact_delta ?? []).some(f => (prior?.current_customer_facts ?? []).some(old => old.key === f.key && !sameCanonicalJson(old.value,f.value)))
        ? [businessMessageText(args.newest_first.find(row => row.id === args.source_message_id)?.content ?? "")] : []),
      ...runtime.latest_corrections,
      ...(args.commerce_state?.latest_corrections ?? []),
      ...(prior?.latest_corrections ?? []),
    ].map(value => value === areaCorrection?.source_text ? value : businessMessageText(value)).filter(Boolean),
      MAX_CORRECTIONS, scopedCorrection || areaCorrection ? 1200 : 500),
    current_customer_facts: stableFacts([
      ...(prior?.current_customer_facts ?? []).filter((fact) =>
        fact.key!==PAIRED_SITE_KEY && fact.key!==SCOPED_AREA_KEY && !competingLegacyArea(fact) && !fact.key.startsWith("entity:") && !addressKeys.has(clean(fact.key, 120)) &&
        !(currentDeliveryPreferenceFact &&
          deliveryPreferenceKeys.has(clean(fact.key, 120)))
      ),
      ...(args.customer_fact_delta ?? []).filter(f=>!competingLegacyArea(f)).map(f=>({...f,authority:"customer" as const,source_message_id:args.source_message_id})),
      ...(pairFact?[pairFact]:[]),
      ...(areaFact?[areaFact]:[]),
      ...requirementFacts,
      ...canonicalEntityFacts,
      ...retained.current.filter((fact) =>
        !competingLegacyArea(fact) && !addressKeys.has(clean(fact.key, 120)) &&
        !(currentDeliveryPreferenceFact &&
          deliveryPreferenceKeys.has(clean(fact.key, 120)))
      ),
      ...(currentAddressFact ? [currentAddressFact] : []),
      ...(currentDeliveryPreferenceFact ? [currentDeliveryPreferenceFact] : []),
    ], Number.MAX_SAFE_INTEGER),
    customer_preferences: uniqueStrings([
      ...customerPreferences(businessRows),
      ...(prior?.customer_preferences ?? []),
    ], MAX_FACTS),
    active_constraints: uniqueStrings([
      ...runtime.active_constraints,
      ...Object.entries(args.commerce_state?.customer_constraints ?? {})
        .filter(([key, value]) => key !== "customer_reported_facts" &&
          (typeof value === "string" || typeof value === "number" || typeof value === "boolean"))
        .map(([key, value]) => `${key}:${String(value)}`),
      ...(prior?.active_constraints ?? []).filter(value =>
        !value.startsWith("customer_reported_facts:") && !/[:：]\s*[\{\[]/.test(value)),
    ].map(businessMessageText), MAX_CONSTRAINTS),
    current_regions: currentRegions.length ? currentRegions : (prior?.current_regions ?? []).slice(0, MAX_REGIONS),
    transaction_summary: commerce.transaction_summary,
    historical_facts: stableFacts([...(prior?.historical_facts ?? []).filter(f=>!competingLegacyArea(f)), ...commerce.historical_facts, ...retained.historical], MAX_HISTORY),
    cancelled_or_superseded: stableFacts([
      ...(prior?.cancelled_or_superseded ?? []).filter(f => f.key !== SCOPED_AREA_HISTORY_KEY),
      ...(prior?.current_customer_facts ?? []).filter(old=>(args.customer_fact_delta ?? []).some(f=>f.key===old.key && !sameCanonicalJson(f.value,old.value))).map(f=>({...f,key:`superseded_${f.key}`})),
      ...supersededPriorAddresses,
      ...commerce.cancelled_or_superseded,
      ...retained.superseded,
      ...requirements.superseded.map(fact => ({ ...fact, authority: "customer" as const })),
      ...(scopedCorrection ? [{key:`superseded_entity:${scopedCorrection.entity_id}:quantity`,
        value:scopedCorrection.previous_quantity,authority:"canonical_commerce" as const,
        source_message_id:scopedCorrection.source_message_id,entity_id:scopedCorrection.entity_id},
      {key:`superseded_entity:${scopedCorrection.entity_id}:scoped_customer_updates`,
        value:structuredClone(scopedCorrection.previous_updates),authority:"canonical_commerce" as const,
        source_message_id:scopedCorrection.source_message_id,entity_id:scopedCorrection.entity_id}] : []),
      ...(areaHistoryFact ? [areaHistoryFact] : []),
    ], MAX_HISTORY),
    open_questions: open,
    pending_actions: uniqueStrings([...commerce.pending_actions,...lifecycle.filter(item=>item.status === "pending" && item.resolution?.includes("professional")).map(item=>item.text)],MAX_ACTIONS),
    prior_topics: uniqueStrings([...runtime.prior_topics.slice().reverse(), ...(prior?.prior_topics ?? [])], MAX_TOPICS).reverse(),
    current_topic: currentTopic,
    current_topic_source_message_id: partialTopic || sourceBoundFactualGoal || sourceBoundGuidanceGoal || sourceBoundCustomerFactGoal
      ? args.source_message_id : currentTopic === prior?.current_topic ? prior?.current_topic_source_message_id ?? null : null,
    grounded_reference_lineage: [...new Map([...lineage(args.newest_first), ...(prior?.grounded_reference_lineage ?? [])]
      .map(item => [`${item.source_message_id}:${item.document_id}:${item.evidence_chunk_ids.join(",")}`, item])).values()].slice(0, MAX_LINEAGE),
    handoff_relevant_state: {
      ...(f4Fence?{[F4_SOURCE_FENCE_KEY]:f4Fence}:{}),
      current_goal: businessGoal,
      active_entity_ids: commerce.active_entities.map((entity) => entity.entity_id),
      open_questions: open.slice(0,6),
      pending_actions: uniqueStrings([...commerce.pending_actions,...lifecycle.filter(item=>item.status === "pending" && item.resolution?.includes("professional")).map(item=>item.text)],6),
    },
    updated_from_turn: Math.max(0, args.visitor_turn_count),
    updated_at: args.source_created_at,
  };
  if (memory.current_customer_facts.length > MAX_CURRENT_CUSTOMER_FACTS) throw new Error("C3_CURRENT_FACTS_LIMIT");
  let fitted = fitMemory(memory);
  if(args.committed_scoped_correction && !verifyCommittedScopedCorrectionMemory({memory:fitted,
    receipt:args.committed_scoped_correction,commerce:args.commerce_state && args.commerce_state_revision!==null
      ? {company_id:args.company_id,conversation_id:args.conversation_id,source_message_id:args.source_message_id,
        revision:args.commerce_state_revision,state:args.commerce_state}:null}))
    throw new Error("C3_SCOPED_CORRECTION_MEMORY_PARITY_MISMATCH");
  if (args.pending_lifecycle_reply) {
    fitted.pending_lifecycle_reply = structuredClone(args.pending_lifecycle_reply);
    if (JSON.stringify(fitted).length > C3_MEMORY_JSON_CHAR_BUDGET) {
      const compact = compactLifecycleReceipt(args.pending_lifecycle_reply);
      if (!compact) throw new Error("C3_LIFECYCLE_RECEIPT_INVALID");
      fitted.pending_lifecycle_reply = compact;
    }
    if (JSON.stringify(fitted).length > C3_MEMORY_JSON_CHAR_BUDGET) {
      const packed = packLifecycleReceipt(args.pending_lifecycle_reply);
      if (!packed) throw new Error("C3_LIFECYCLE_RECEIPT_INVALID");
      fitted.pending_lifecycle_reply = packed;
    }
    if (JSON.stringify(fitted).length > C3_MEMORY_JSON_CHAR_BUDGET) {
      fitted.prior_topics = fitted.prior_topics.slice(-4);
      fitted.open_questions = fitted.open_questions.slice(0, 3);
      fitted.grounded_reference_lineage = fitted.grounded_reference_lineage.slice(0, 3);
      // Apply the existing bounded-history/excerpt policy to the complete
      // envelope, including the receipt. Current facts and the lossless proof
      // remain intact; the established Memory limit is not increased.
      fitted = fitMemory(fitted);
    }
    if (JSON.stringify(fitted).length > C3_MEMORY_JSON_CHAR_BUDGET) {
      throw new Error("C3_LIFECYCLE_RECEIPT_EXCEEDS_MEMORY_BUDGET");
    }
  }
  if(!f4ProjectionMatches(fitted,args,f4Fence))throw new Error("C3_F4_MEMORY_PROJECTION_UNVERIFIED");
  return fitted;
}

export function isCanonicalConversationMemory(value: unknown): value is CanonicalConversationMemory {
  const row = record(value);
  if (!row || row.version !== CONVERSATION_MEMORY_VERSION) return false;
  if (!Number.isInteger(row.memory_revision) || Number(row.memory_revision) < 1) return false;
  for (const key of ["conversation_id", "company_id", "source_message_id", "updated_at"]) {
    if (!clean(row[key], 100)) return false;
  }
  for (const key of ["active_entities", "latest_corrections", "current_customer_facts", "customer_preferences", "active_constraints", "current_regions", "historical_facts", "cancelled_or_superseded", "open_questions", "pending_actions", "prior_topics", "grounded_reference_lineage"]) {
    if (!Array.isArray(row[key])) return false;
  }
  if (row.factual_read_anchors !== undefined && (!Array.isArray(row.factual_read_anchors) ||
    factualReadAnchors(row.factual_read_anchors).length !== row.factual_read_anchors.length)) return false;
  if (row.factual_read_anchors_incomplete !== undefined && typeof row.factual_read_anchors_incomplete !== "boolean") return false;
  if (row.question_lifecycle_incomplete !== undefined && typeof row.question_lifecycle_incomplete !== "boolean") return false;
  for (const key of ["current_goal_source_message_id", "current_topic_source_message_id"]) {
    if (row[key] !== undefined && row[key] !== null && (typeof row[key] !== "string" || !clean(row[key], 80))) return false;
  }
  try{nextF4SourceFence(record(row.handoff_relevant_state)?.[F4_SOURCE_FENCE_KEY],"",false);}catch{return false;}
  return Boolean(record(row.transaction_summary) && record(row.handoff_relevant_state)) && JSON.stringify(value).length <= C3_MEMORY_JSON_CHAR_BUDGET;
}

/** Render customer-owned, typed facts without exposing JSON, provenance or
 * internal schema fields. Numbers/false/zero remain directly recoverable by
 * the service planner after removal of the unsafe customer_reported_facts dump.
 * This is a bounded read-only projection, not a state mutation or KB authority. */
function displayCurrentCustomerFact(value: unknown, depth = 0): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") {
    const cleaned = clean(value, 140);
    return /customer_reported_facts\s*:|["']provenance["']\s*:/i.test(cleaned) ? "" : cleaned;
  }
  if (depth >= 2 || !value || typeof value !== "object") return "";
  if (Array.isArray(value)) return value.slice(0, 4)
    .map(item => displayCurrentCustomerFact(item, depth + 1)).filter(Boolean).join(" / ").slice(0, 240);
  return Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !/(?:^|_)(?:provenance|metadata|source_message_id|recorded_at|document_id|chunk_id|tenant_id|state_hash)(?:$|_)/i.test(key))
    .slice(0, 8).map(([key, item]) => {
      const rendered = displayCurrentCustomerFact(item, depth + 1);
      return rendered ? `${clean(key.replace(/[_-]/g, " "), 60)}: ${rendered}` : "";
    }).filter(Boolean).join("; ").slice(0, 300);
}

export function buildConversationMemoryMarkdown(memory: CanonicalConversationMemory): string {
  const entityLines = memory.active_entities.map((entity) =>
    `- ${entity.entity_id}: ${entity.quantity ?? "—"} (${entity.type})`
  );
  const tx = memory.transaction_summary;
  const customerFacts = memory.current_customer_facts.filter(fact =>
    !isLegacyRoomAreaKey(fact.key) && !fact.key.startsWith("entity:") && !/(?:provenance|metadata|customer_reported_facts)/i.test(fact.key))
    .slice(-12).map(fact => {
      const value = displayCurrentCustomerFact(fact.value);
      const label = clean(fact.key.replace(/[_-]/g, " "), 70);
      return value && label ? `- ${label}: ${value}` : "";
    }).filter(Boolean).slice(0, 10);
  return [
    "### Current Goal", memory.current_goal || "—", "",
    "### Active Entities", ...(entityLines.length ? entityLines : ["- —"]), "",
    "### Latest Corrections", ...(memory.latest_corrections.length ? memory.latest_corrections.map((x) => `- ${x}`) : ["- —"]), "",
    "### Current Customer Facts", ...(customerFacts.length ? customerFacts : ["- —"]), "",
    "### Transaction State",
    `- Quotation: ${tx.quotation}`,
    `- Order: ${tx.order}`,
    `- Payment: ${tx.payment}`,
    `- Delivery: ${tx.delivery}`,
    `- Installation: ${tx.installation}`, "",
    "### Open Questions", ...(memory.open_questions.length ? memory.open_questions.map((x) => `- ${x}`) : ["- —"]), "",
    "### Pending Actions", ...(memory.pending_actions.length ? memory.pending_actions.map((x) => `- ${x}`) : ["- —"]), "",
    "### Historical / Superseded", ...(memory.historical_facts.concat(memory.cancelled_or_superseded).length
      ? memory.historical_facts.concat(memory.cancelled_or_superseded).map((x) => `- ${x.key}: ${typeof x.value === "string" ? x.value : JSON.stringify(x.value)}`)
      : ["- —"]),
  ].join("\n").slice(0, C3_MEMORY_CONTEXT_CHAR_BUDGET);
}

/** Compatibility API; all classification and selection live in one resolver. */
export function resolveStructuredMemoryResponse(latestInput: string, memory: CanonicalConversationMemory | null): string | null {
  if (!memory) return null;
  const decision = resolveConversationRecall({
    question: latestInput, memory, commerce: null,
    conversation_id: memory.conversation_id, company_id: memory.company_id,
    source_message_id: memory.source_message_id,
  });
  return renderConversationRecall(decision, /[\u4e00-\u9fff]/.test(latestInput) ? "zh-TW" : "en");
}

export function buildBoundedConversationContext(
  memory: CanonicalConversationMemory | null,
  newestFirst: MemoryHistoryRow[],
) {
  const recent: string[] = [];
  let recentChars = 0;
  for (const row of newestFirst.slice(0, C3_RECENT_RAW_TURN_LIMIT).reverse()) {
    const content = clean(row.content, 1600);
    if (!content) continue;
    const line = `${CUSTOMER_ROLES.has(String(row.role ?? "").toLowerCase()) ? "Customer" : "Assistant"}: ${content}`;
    if (recentChars + line.length > C3_RECENT_CONTEXT_CHAR_BUDGET) continue;
    recent.push(line);
    recentChars += line.length;
  }
  const memoryBlock = memory ? buildConversationMemoryMarkdown(memory).slice(0, C3_MEMORY_CONTEXT_CHAR_BUDGET) : "";
  const block = [
    memoryBlock ? "Canonical structured conversation memory (customer-owned facts: canonical commerce, latest valid correction, current customer memory; external business facts still require current published KB):\n" + memoryBlock : "",
    recent.length ? "Recent raw turns (bounded; latest nuance only):\n" + recent.join("\n") : "",
  ].filter(Boolean).join("\n\n");
  return {
    block: block.slice(0, C3_MEMORY_CONTEXT_CHAR_BUDGET + C3_RECENT_CONTEXT_CHAR_BUDGET + 300),
    memory_chars: memoryBlock.length,
    recent_chars: recentChars,
    total_chars: Math.min(block.length, C3_MEMORY_CONTEXT_CHAR_BUDGET + C3_RECENT_CONTEXT_CHAR_BUDGET + 300),
    recent_turns: recent.length,
  };
}

export function composeBoundedGenerationEnvelope(args: {
  required_parts: string[];
  memory_part: string;
  continuity_part: string;
  user: string;
  budget?: number;
}): { system: string; user: string; total_chars: number; memory_included: boolean } {
  const budget = Math.max(8_192, args.budget ?? C3_CONTEXT_INPUT_CHAR_BUDGET);
  const user = clean(args.user, 2_400);
  const required = args.required_parts.map((part) => String(part ?? "").trim()).filter(Boolean);
  const requiredText = required.join("\n\n");
  const separatorReserve = 8;
  const available = budget - user.length - requiredText.length - separatorReserve;
  if (available < 0) {
    throw new Error("C3_REQUIRED_CONTEXT_BUDGET_EXCEEDED");
  }
  const memory = String(args.memory_part ?? "").slice(0, available);
  const continuityAvailable = Math.max(0, available - memory.length - (memory ? 2 : 0));
  const continuity = String(args.continuity_part ?? "").slice(0, continuityAvailable);
  const system = [...required, memory, continuity].filter(Boolean).join("\n\n");
  if (system.length + user.length > budget) throw new Error("C3_CONTEXT_BUDGET_EXCEEDED");
  return { system, user, total_chars: system.length + user.length, memory_included: Boolean(memory) };
}

export async function refreshConversationLongMemory(client: LongMemoryDbClient, args: {
  f4_source_guard?: boolean;
  committed_partial_quantity_entity_id?: string;
  source_factual_turn?: boolean;
  factual_read_request?: FactualReadRequest;
  request_decision?: CustomerRequestDecision;
  customer_fact_delta?: ConversationMemoryFact[];
  committed_scoped_correction?: B2TrustedScopedJourneyProgress | null;
  committed_scoped_area?: boolean;
  pending_lifecycle_reply?: B2TrustedLifecycleCommit | null;
  conversation_id: string;
  company_id: string;
  source_message_id: string;
  source_created_at: string;
  commerce_state_revision: number | null;
  commerce_state: ConversationCommerceState | null;
  newest_first: MemoryHistoryRow[];
  visitor_turn_count: number;
}): Promise<{ ok: true; memory: CanonicalConversationMemory; markdown: string; revision: number; idempotent: boolean } | { ok: false; reason: string }> {
  const areaProofRequired = args.committed_scoped_area === true;
  let expectedF4Fence=f4FenceForMemory(null,args);
  let requiresExactMemoryReadback=Boolean(args.committed_scoped_correction||areaProofRequired||expectedF4Fence);
  const bindF4Prior=(prior:unknown)=>{
    const scoped=isCanonicalConversationMemory(prior)?prior:null;
    if(prior!=null&&!scoped&&record(record(prior)?.handoff_relevant_state)?.[F4_SOURCE_FENCE_KEY]!==undefined)
      throw new Error("C3_F4_PRIOR_MEMORY_FENCE_INVALID");
    expectedF4Fence=f4FenceForMemory(scoped,args);
    requiresExactMemoryReadback=Boolean(args.committed_scoped_correction||areaProofRequired||expectedF4Fence);
  };
  const commerce = args.commerce_state && args.commerce_state_revision !== null
    ? { company_id: args.company_id, conversation_id: args.conversation_id,
        source_message_id: args.source_message_id, revision: args.commerce_state_revision,
        state: args.commerce_state } : null;
  const requiredMemoryMatches = (memory: CanonicalConversationMemory) =>
    (!args.committed_scoped_correction || verifyCommittedScopedCorrectionMemory({
      memory, receipt: args.committed_scoped_correction, commerce,
    })) && (!areaProofRequired || verifyCommittedScopedAreaMemory({
      memory, commerce, history: args.newest_first,
    })) && f4ProjectionMatches(memory,args,expectedF4Fence);
  const verifiedCorrectionReadback = async (memory: CanonicalConversationMemory, markdown: string,
    revision: number, idempotent: boolean) => {
    const readback=await readExactConversationMemoryCommit(client,{conversation_id:args.conversation_id,
      company_id:args.company_id,source_message_id:args.source_message_id,revision,
      commerce_state_revision:args.commerce_state_revision,memory,markdown_projection:markdown});
    if(readback.status!=="committed" || !isCanonicalConversationMemory(readback.value.memory) ||
      !requiredMemoryMatches(readback.value.memory))
      return {ok:false as const,reason:expectedF4Fence?"f4_memory_readback_unverified":areaProofRequired
        ? "scoped_area_memory_readback_unverified" : "scoped_correction_memory_readback_unverified"};
    return {ok:true as const,memory:readback.value.memory,markdown:readback.value.markdown_projection,
      revision:readback.value.revision,idempotent};
  };
  const { data: existing, error: existingError } = await client.from("conversation_memory_state")
    .select("conversation_id,company_id,revision,source_message_id,commerce_state_revision,memory,markdown_projection,memory_hash")
    .eq("conversation_id", args.conversation_id)
    .eq("company_id", args.company_id)
    .maybeSingle();
  if (existingError) return { ok: false, reason: "memory_lookup_failed" };
  bindF4Prior(existing?.memory);
  if (existing?.source_message_id === args.source_message_id && isCanonicalConversationMemory(existing.memory)) {
    if(args.committed_scoped_correction && !verifyCommittedScopedCorrectionMemory({memory:existing.memory,
      receipt:args.committed_scoped_correction,commerce:args.commerce_state && args.commerce_state_revision!==null
        ? {company_id:args.company_id,conversation_id:args.conversation_id,source_message_id:args.source_message_id,
          revision:args.commerce_state_revision,state:args.commerce_state}:null}))
      return {ok:false,reason:"scoped_correction_memory_mismatch"};
    if(requiresExactMemoryReadback)return await verifiedCorrectionReadback(existing.memory,
      String(existing.markdown_projection??""),Number(existing.revision),true);
    return { ok: true, memory: existing.memory, markdown: String(existing.markdown_projection ?? ""), revision: Number(existing.revision), idempotent: true };
  }
  const previous = isCanonicalConversationMemory(existing?.memory) ? existing.memory : null;
  const expectedRevision = Number(existing?.revision ?? 0);
  const memory = buildCanonicalConversationMemory({
    previous,
    ...args,
    next_memory_revision: expectedRevision + 1,
  });
  if ((areaProofRequired||expectedF4Fence) && !requiredMemoryMatches(memory)) return {ok:false,reason:expectedF4Fence?"f4_memory_projection_unverified":"scoped_area_memory_projection_unverified"};
  const markdown = buildConversationMemoryMarkdown(memory);
  const recoverAmbiguousCommit = async (
    candidateMemory: CanonicalConversationMemory,
    candidateMarkdown: string,
    revision: number,
  ) => {
    const receipt = await readExactConversationMemoryCommit(client, {
      conversation_id: args.conversation_id,
      company_id: args.company_id,
      source_message_id: args.source_message_id,
      revision,
      commerce_state_revision: args.commerce_state_revision,
      memory: candidateMemory,
      markdown_projection: candidateMarkdown,
    });
    if (receipt.status !== "committed" || !isCanonicalConversationMemory(receipt.value.memory)) {
      return null;
    }
    if(!requiredMemoryMatches(receipt.value.memory))return null;
    return {
      ok: true as const,
      memory: receipt.value.memory,
      markdown: receipt.value.markdown_projection,
      revision: receipt.value.revision,
      idempotent: true,
    };
  };
  const { data, error } = await client.rpc("c3_commit_conversation_memory_tx", {
    p_conversation_id: args.conversation_id,
    p_company_id: args.company_id,
    p_source_message_id: args.source_message_id,
    p_expected_commerce_revision: args.commerce_state_revision,
    p_expected_memory_revision: expectedRevision,
    p_memory: memory,
    p_markdown_projection: markdown,
    p_updated_from_turn: args.visitor_turn_count,
  });
  if (error) {
    return await recoverAmbiguousCommit(memory, markdown, expectedRevision + 1) ??
      { ok: false, reason: "memory_commit_transport" };
  }
  const result = clean(data?.result, 80);
  if (result === "revision_conflict") {
    const { data: fresh, error: freshError } = await client.from("conversation_memory_state")
      .select("conversation_id,company_id,revision,source_message_id,commerce_state_revision,memory,markdown_projection,memory_hash")
      .eq("conversation_id", args.conversation_id)
      .eq("company_id", args.company_id)
      .maybeSingle();
    if (freshError) return { ok: false, reason: "memory_retry_lookup_failed" };
    bindF4Prior(fresh?.memory);
    if (fresh?.source_message_id === args.source_message_id && isCanonicalConversationMemory(fresh.memory)) {
      if(requiresExactMemoryReadback)return await verifiedCorrectionReadback(fresh.memory,
        String(fresh.markdown_projection??""),Number(fresh.revision),true);
      return { ok: true, memory: fresh.memory, markdown: String(fresh.markdown_projection ?? ""), revision: Number(fresh.revision), idempotent: true };
    }
    const retryRevision = Number(fresh?.revision ?? 0);
    const retryMemory = buildCanonicalConversationMemory({
      previous: isCanonicalConversationMemory(fresh?.memory) ? fresh.memory : null,
      ...args,
      next_memory_revision: retryRevision + 1,
    });
    if ((areaProofRequired||expectedF4Fence) && !requiredMemoryMatches(retryMemory)) return {ok:false,reason:expectedF4Fence?"f4_memory_projection_unverified":"scoped_area_memory_projection_unverified"};
    const retryMarkdown = buildConversationMemoryMarkdown(retryMemory);
    const retry = await client.rpc("c3_commit_conversation_memory_tx", {
      p_conversation_id: args.conversation_id,
      p_company_id: args.company_id,
      p_source_message_id: args.source_message_id,
      p_expected_commerce_revision: args.commerce_state_revision,
      p_expected_memory_revision: retryRevision,
      p_memory: retryMemory,
      p_markdown_projection: retryMarkdown,
      p_updated_from_turn: args.visitor_turn_count,
    });
    if (retry.error) {
      return await recoverAmbiguousCommit(retryMemory, retryMarkdown, retryRevision + 1) ??
        { ok: false, reason: "memory_retry_transport" };
    }
    if (clean(retry.data?.result, 80) !== "success") {
      return await recoverAmbiguousCommit(retryMemory, retryMarkdown, retryRevision + 1) ??
        { ok: false, reason: clean(retry.data?.result, 80) || "memory_retry_failed" };
    }
    if(requiresExactMemoryReadback)return await verifiedCorrectionReadback(retryMemory,retryMarkdown,
      retryRevision+1,Boolean(retry.data.idempotent));
    return { ok: true, memory: retryMemory, markdown: retryMarkdown, revision: Number(retry.data.current_revision ?? retry.data.applied_revision), idempotent: Boolean(retry.data.idempotent) };
  }
  if (result !== "success") {
    return await recoverAmbiguousCommit(memory, markdown, expectedRevision + 1) ??
      { ok: false, reason: result || "memory_commit_unknown" };
  }
  if(requiresExactMemoryReadback)return await verifiedCorrectionReadback(memory,markdown,expectedRevision+1,Boolean(data.idempotent));
  return { ok: true, memory, markdown, revision: Number(data.current_revision ?? data.applied_revision), idempotent: Boolean(data.idempotent) };
}

/** Finalise a delivered lifecycle under its own assistant receipt; customer receipt stays immutable. */
export async function reconcileDeliveredMemoryReply(client: LongMemoryDbClient, args: {
  conversation_id:string; source_message_id:string; reply_message_id:string;
}): Promise<boolean> {
  const {data:reply,error:replyError} = await client.from("messages").select("id,conversation_id,role,content,is_recalled,metadata")
    .eq("id",args.reply_message_id).eq("conversation_id",args.conversation_id).maybeSingle();
  if(replyError || !reply || reply.is_recalled===true || reply.role!=="assistant" || reply.metadata?.source_message_id!==args.source_message_id ||
    reply.metadata?.control_commit!=="ai" || reply.metadata?.b2_gate_contract!=="executeB2PersistenceGate:allow_after_revalidation") return false;
  // Read-only recap/calculation do not introduce a semantic question or mutate memory.
  if(reply.metadata.recap_read_only===true || reply.metadata.transaction_mutation==="NONE" || classifySocialTurn(String(reply.content)) || reply.metadata.response_route==="natural_greeting" || reply.metadata.response_route==="natural_social_acknowledgement" || reply.metadata.response_route==="natural_conversation_closure") return true;
  if(reply.metadata.response_route === "conversation_closure") {
    const {data:social,error:socialError}=await client.from("messages").select("id,role,content").eq("id",args.source_message_id).eq("conversation_id",args.conversation_id).maybeSingle();
    if(!socialError && social?.role==="visitor" && classifySocialTurn(String(social.content))) return true;
  }
  const {data:stored,error} = await client.from("conversation_memory_state").select("*")
    .eq("conversation_id",args.conversation_id).eq("company_id",reply.metadata.b2_expected_company_id).maybeSingle();
  if(error) return false;
  if(!stored) return true; // Social-only and pure read-only turns have no business memory.
  // Unknown-scope recap clarification acknowledges unchanged canonical state,
  // not a new Memory source. Metadata identifies the class; persisted source
  // and a fresh canonical resolver decision independently prove it.
  if(reply.metadata.response_route==="canonical_memory_clarification" &&
    reply.metadata.recall_reason==="ENTITY_REFERENCE_AMBIGUOUS" &&
    reply.metadata.clarification_target==="specific_product_or_item" &&
    reply.metadata.service_action==="partial_answer_then_question") {
    const {data:source,error:sourceError}=await client.from("messages").select("id,conversation_id,role,content")
      .eq("id",args.source_message_id).eq("conversation_id",args.conversation_id).maybeSingle();
    const {data:commerce,error:commerceError}=await client.from("conversation_commerce_state").select("conversation_id,company_id,source_message_id,revision,state")
      .eq("conversation_id",args.conversation_id).eq("company_id",reply.metadata.b2_expected_company_id).maybeSingle();
    if(sourceError || commerceError || !source || source.id!==args.source_message_id ||
      source.conversation_id!==args.conversation_id || !CUSTOMER_ROLES.has(String(source.role)) ||
      !commerce || !isConversationCommerceState(commerce.state) ||
      commerce.conversation_id!==args.conversation_id || commerce.company_id!==reply.metadata.b2_expected_company_id ||
      !Number.isInteger(Number(commerce.revision)) || Number(commerce.revision)<0 ||
      reply.metadata.b2_expected_revision!==Number(commerce.revision) || !isCanonicalConversationMemory(stored.memory) ||
      stored.company_id!==reply.metadata.b2_expected_company_id || stored.conversation_id!==args.conversation_id ||
      stored.memory.company_id!==stored.company_id || stored.memory.conversation_id!==args.conversation_id ||
      stored.memory.source_message_id!==stored.source_message_id ||
      stored.memory.memory_revision!==Number(stored.revision) ||
      stored.memory.commerce_state_revision!==Number(commerce.revision) ||
      Number(stored.commerce_state_revision)!==Number(commerce.revision) ||
      reply.metadata.conversation_memory_revision!==Number(stored.revision)) return false;
    const decision=resolveConversationRecall({
      conversation_id:args.conversation_id,company_id:stored.company_id,source_message_id:args.source_message_id,
      question:String(source.content),memory:stored.memory,
      commerce:{conversation_id:commerce.conversation_id,company_id:commerce.company_id,
        source_message_id:commerce.source_message_id,revision:Number(commerce.revision),state:commerce.state},
    });
    return !decision.handled && decision.reason==="AMBIGUOUS" &&
      decision.detail==="ENTITY_REFERENCE_AMBIGUOUS" && decision.requested_facts.includes("summary");
  }
  // Read-only lifecycle clarification/repetition intentionally keeps the last
  // canonical Memory source. Revalidate the actual customer command and current
  // scoped Commerce/Memory revisions before acknowledging its delivered reply.
  if(reply.metadata.response_route==="commerce_state_answer" &&
    ["ambiguous_lifecycle_target","read_only_lifecycle_already_applied"].includes(String(reply.metadata.commerce_reason)) &&
    reply.metadata.commerce_state_persist_result==="read_only" &&
    reply.metadata.commerce_state_persistence_classification==="NO_SEMANTIC_CHANGE") {
    const {data:source,error:sourceError}=await client.from("messages").select("id,role,content").eq("id",args.source_message_id).eq("conversation_id",args.conversation_id).maybeSingle();
    const {data:commerce,error:commerceError}=await client.from("conversation_commerce_state").select("revision,state").eq("conversation_id",args.conversation_id).eq("company_id",reply.metadata.b2_expected_company_id).maybeSingle();
    if(sourceError || commerceError || source?.role!=="visitor" || !commerce || !isConversationCommerceState(commerce.state) || !isCanonicalConversationMemory(stored.memory) ||
      stored.memory.company_id!==stored.company_id || stored.memory.conversation_id!==args.conversation_id ||
      stored.memory.memory_revision!==Number(stored.revision) || stored.memory.commerce_state_revision!==Number(commerce.revision) ||
      Number(stored.commerce_state_revision)!==Number(commerce.revision) || Number(reply.metadata.b2_expected_revision)!==Number(commerce.revision))return false;
    const currentState:ConversationCommerceState=commerce.state;
    const plan=resolveEntityLifecyclePlan(String(source.content),currentState);
    if(reply.metadata.commerce_reason==="ambiguous_lifecycle_target")return plan.kind==="ambiguous";
    return plan.kind==="mutation" && plan.plans.every(p=>currentState.entities.some(e=>(p.target_entity_id?e.entity_id===p.target_entity_id:e.category===p.target_category) && e.status===p.action)) && !plan.plans.some(p=>p.focus_category && p.focus_category!==currentState.current_topic);
  }
  if(!isCanonicalConversationMemory(stored.memory) || stored.source_message_id!==args.source_message_id ||
    stored.memory.memory_revision!==Number(stored.revision)) return false;
  const {data:source,error:sourceError} = await client.from("messages").select("id,role,content")
    .eq("id",args.source_message_id).eq("conversation_id",args.conversation_id).maybeSingle();
  const {data:commerce,error:commerceError}=await client.from("conversation_commerce_state").select("revision,state")
    .eq("conversation_id",args.conversation_id).eq("company_id",stored.company_id).maybeSingle();
  if(sourceError || !source || commerceError || (commerce?.revision??null)!==stored.commerce_state_revision) return false;
  const prior: CanonicalConversationMemory=stored.memory;
  const lifecycleResult=questionLifecycle([reply,source],commerce?.state??null,prior);
  // The frozen reply-finalization RPC may update lifecycle, not arbitrary
  // Memory fields. An unexpected legacy overflow must not silently drop an
  // unresolved question or pretend the full lifecycle was reconciled.
  if (lifecycleResult.incomplete && !prior.question_lifecycle_incomplete) return false;
  const lifecycle=lifecycleResult.items;
  const open=uniqueStrings(lifecycle.filter(item=>item.status==="pending").map(item=>item.text),MAX_OPEN);
  const professional=prior.question_lifecycle?.filter(item=>item.resolution?.includes("professional")).map(item=>item.text)??[];
  const pending=uniqueStrings([...prior.pending_actions.filter(item=>!professional.includes(item)),...lifecycle.filter(item=>item.status==="pending"&&item.resolution?.includes("professional")).map(item=>item.text)],MAX_ACTIONS);
  const readback = async (memory: CanonicalConversationMemory, markdown: string, parentRevision: number, parentHash: string) =>
    await readExactMemoryReplyLifecycle(client, {
      ...args, company_id: stored.company_id, parent_revision: parentRevision, parent_hash: parentHash,
      commerce_state_revision: stored.commerce_state_revision, memory, markdown_projection: markdown,
      reply_content: String(reply.content),
    });
  if(sameCanonicalJson(lifecycle,prior.question_lifecycle??[]) && sameCanonicalJson(open,prior.open_questions) && sameCanonicalJson(pending,prior.pending_actions)) {
    // Retrying a finalized reply still has to prove its separate receipt. A
    // genuinely unchanged lifecycle can instead prove the original customer commit.
    const {data:receipt,error:receiptError}=await client.from("c3_memory_reply_lifecycle_receipt")
      .select("parent_revision,parent_hash").eq("reply_message_id",args.reply_message_id)
      .eq("conversation_id",args.conversation_id).eq("company_id",stored.company_id).maybeSingle();
    if(receiptError)return false;
    if(receipt)return (await readback(prior,String(stored.markdown_projection),Number(receipt.parent_revision),String(receipt.parent_hash))).status==="committed";
    return (await readExactConversationMemoryCommit(client,{conversation_id:args.conversation_id,company_id:stored.company_id,
      source_message_id:args.source_message_id,revision:Number(stored.revision),commerce_state_revision:stored.commerce_state_revision,
      memory:prior,markdown_projection:String(stored.markdown_projection)})).status==="committed";
  }
  const memory={...prior,memory_revision:Number(stored.revision)+1,question_lifecycle:lifecycle,open_questions:open,pending_actions:pending,
    handoff_relevant_state:{...prior.handoff_relevant_state,open_questions:open.slice(0,6),pending_actions:pending.slice(0,6)}};
  const markdown=buildConversationMemoryMarkdown(memory);
  // No fallback to rewriting the original source receipt. An ambiguous network
  // acknowledgement succeeds only if the distinct durable receipt and full state agree.
  try {
    await client.rpc("c3_finalize_memory_reply_tx",{
      p_conversation_id:args.conversation_id,p_company_id:stored.company_id,p_source_message_id:args.source_message_id,
      p_reply_message_id:args.reply_message_id,p_expected_memory_revision:Number(stored.revision),
      p_expected_memory_hash:String(stored.memory_hash),p_memory:memory,p_markdown_projection:markdown,
    });
  } catch {
    // Continue to exact readback; a thrown transport error is never itself success.
  }
  return (await readback(memory,markdown,Number(stored.revision),String(stored.memory_hash))).status==="committed";
}
