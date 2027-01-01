import { createEmptyConversationCommerceState } from "./commerce-state-contract.ts";
import type { CommerceSemanticFrame } from "./commerce-semantic-frame.ts";
import {
  contextualUpdateEvents,
  resolveContextualCustomerUpdate,
} from "./contextual-customer-update.ts";
import { resolveIndustryContextualCandidate } from "./industry-runtime-adapter.ts";
import { buildCanonicalConversationMemory } from "./conversation-long-memory.ts";
import { prepareConversationRecall, type ConversationRecallInput } from "./conversation-recall.ts";

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function reading(ambiguous = false): CommerceSemanticFrame {
  return {
    version: "commerce-semantic-1.0.0", language: "zh-TW", operation: "SET_QUANTITY",
    intent: "customer_context_update", topic: null, entities: [], referents: [],
    demands: [], customer_facts: [], customer_correction: false, additive: false,
    explicit_negations: [], requested_facts: [], transaction_state: "none",
    payment_state: "none", booking_state: "none", fulfillment_state: "none",
    ambiguity: { is_ambiguous: ambiguous, reasons: ambiguous ? ["unresolved_scope"] : [],
      clarification_question: null }, confidence: 0.95,
  };
}

Deno.test("R4b supplied Reading is not reclassified by the no-Reading room guard", () => {
  const state = createEmptyConversationCommerceState();
  const before = JSON.stringify(state);
  const input = { text: "房各一部", history: [], state, language: "zh-TW" as const };
  const legacy = resolveIndustryContextualCandidate(input);
  assert(legacy?.context_sufficient === false && legacy.clarification.includes("幾間房"),
    "the historical no-Reading refusal changed");
  assert(resolveIndustryContextualCandidate({ ...input, semantic_frame: reading() }) === null,
    "lexical fallback overrode the supplied Reading");
  assert(JSON.stringify(state) === before, "fallback mutated canonical state");
});

Deno.test("R4b structured scope ambiguity stays neutral and cannot emit a state event", () => {
  for (const text of ["展示組各兩份", "Each server pool needs two slots", "實驗艙每個三套"]) {
    const state = createEmptyConversationCommerceState();
    const before = JSON.stringify(state);
    const candidate = resolveIndustryContextualCandidate({ text, history: [], state,
      language: "en", semantic_frame: reading(true) });
    assert(candidate?.topic_source === "semantic" && !candidate.context_sufficient &&
      candidate.topic === "" && candidate.values.length === 0,
      "ambiguous Reading selected a subject or quantity");
    assert(!/room|bedroom|appliance/i.test(candidate.clarification), "clarification invented an industry");
    const decision = resolveContextualCustomerUpdate({ candidate, state });
    assert(decision.route === "targeted_clarification", "structured ambiguity was not clarified");
    assert(contextualUpdateEvents(decision, state, "r4b-ambiguous", null, 1).length === 0 &&
      JSON.stringify(state) === before, "clarification wrote state");
    const readOnly = resolveContextualCustomerUpdate({ candidate, state, read_only: true });
    assert(readOnly.route === "none" && contextualUpdateEvents(readOnly, state, "r4b-read", null, 1).length === 0,
      "read-only turn gained a mutation path");
  }
});

function memoryFor(text: string, role = "visitor") {
  const state = createEmptyConversationCommerceState();
  return {
    state,
    memory: buildCanonicalConversationMemory({
      company_id: "r4b-company", conversation_id: "r4b-conversation", source_message_id: "r4b-read",
      commerce_state_revision: 1, commerce_state: state,
      newest_first: [{ id: "r4b-source", role, content: text }], visitor_turn_count: 1,
      source_created_at: "2026-11-29T00:00:00Z", next_memory_revision: 1,
    }),
  };
}

Deno.test("R4b customer power requirements preserve literal non-industry subjects", () => {
  const { memory, state } = memoryFor("循環系統要2匹，示範台需要1.5匹。");
  const fact = memory.current_customer_facts.find(row => row.key === "horsepower");
  assert(fact?.authority === "customer" && fact.source_message_id === "r4b-source" &&
    fact.entity_id === null && JSON.stringify(fact.value) === JSON.stringify(["循環系統 2匹", "示範台 1.5匹"]),
    "literal subject/value pairs were lost or mapped to an industry");
  assert(state.entities.length === 0 && state.current_industry === null,
    "a declared customer unit created a product or industry");
});

Deno.test("R4b product specifications and unbound units cannot become requested power", () => {
  for (const text of ["循環系統產品規格2匹。", "2匹", "循環系統要2匹嗎？"]) {
    assert(!memoryFor(text).memory.current_customer_facts.some(row => row.key === "horsepower"),
      "specification, unbound unit or question gained customer-request authority: " + text);
  }
  assert(!memoryFor("循環系統要2匹。", "assistant").memory.current_customer_facts.some(row => row.key === "horsepower"),
    "assistant text became customer evidence");
});

function powerRecall(): ConversationRecallInput {
  const text = "循環系統要2匹，示範台需要1.5匹。";
  const { state, memory } = memoryFor(text);
  return { company_id: "r4b-company", conversation_id: "r4b-conversation", source_message_id: "r4b-read",
    question: "我之前要求幾匹？", memory,
    commerce: { company_id: "r4b-company", conversation_id: "r4b-conversation", source_message_id: "r4b-source", revision: 1, state },
    trusted_visitor_source_status: "verified", trusted_visitor_source_rows: [{ id: "r4b-source", content: text }],
    customer_recall_proposal: { company_id: "r4b-company", conversation_id: "r4b-conversation", source_message_id: "r4b-read",
      intent: "customer_fact_recall", requested_facts: ["horsepower"], subject_refs: [] } };
}

Deno.test("R4b literal customer requirement recall needs exact Visitor pairs and tenant revision", () => {
  const input = powerRecall();
  const before = JSON.stringify(input);
  const result = prepareConversationRecall(input, "zh-TW");
  assert(result.decision.handled, "source-owned literal power requirements were not recalled: " + JSON.stringify(result.decision));
  assert(JSON.stringify(input) === before, "recall changed its input");
  const mutants: ConversationRecallInput[] = [];
  const wrongValue = structuredClone(input);
  wrongValue.memory!.current_customer_facts.find(row => row.key === "horsepower")!.value = ["循環系統 2匹", "示範台 2匹"];
  mutants.push(wrongValue);
  const wrongSubject = structuredClone(input);
  wrongSubject.memory!.current_customer_facts.find(row => row.key === "horsepower")!.value = ["另一系統 2匹", "示範台 1.5匹"];
  mutants.push(wrongSubject);
  const spec = structuredClone(input);
  spec.trusted_visitor_source_rows = [{ id: "r4b-source", content: "循環系統產品規格2匹，示範台產品規格1.5匹。" }];
  mutants.push(spec);
  const missing = structuredClone(input); missing.trusted_visitor_source_rows = []; mutants.push(missing);
  const duplicate = structuredClone(input); duplicate.trusted_visitor_source_rows = [...input.trusted_visitor_source_rows!, ...input.trusted_visitor_source_rows!]; mutants.push(duplicate);
  const tenant = structuredClone(input); tenant.memory!.company_id = "other-company"; mutants.push(tenant);
  const revision = structuredClone(input); revision.memory!.commerce_state_revision = 2; mutants.push(revision);
  for (const [index, mutant] of mutants.entries()) assert(!prepareConversationRecall(mutant, "zh-TW").decision.handled,
    "unproven requirement recall accepted mutant " + index);
});

Deno.test("R4b old room aliases and installation wording cannot supply a fact", () => {
  for (const question of ["我之前講房間大小幾多？", "我之前講客廳幾大？", "我之前安排安裝了嗎？", "我的安裝狀態係點？"]) {
    const input = powerRecall();
    input.question = question;
    input.customer_recall_proposal = undefined;
    input.memory!.current_customer_facts = [{ key: "客廳面積", value: "180平方呎", authority: "customer", source_message_id: "r4b-source" }];
    const before = JSON.stringify(input);
    const result = prepareConversationRecall(input, "zh-TW");
    assert(!result.decision.handled, "wording supplied old area or completed installation authority: " + question);
    assert(JSON.stringify(input) === before, "recall wording mutated canonical state");
  }
});
