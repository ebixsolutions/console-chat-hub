import {
  createEmptyConversationCommerceState,
  literalCommerceQuantityTokens,
  type CommerceEntity,
} from "./commerce-state-contract.ts";
import { buildCanonicalConversationMemory } from "./conversation-long-memory.ts";
import type { CommerceSemanticFrame } from "./commerce-semantic-frame.ts";
import {
  isTypedCustomerRequirementRecallFrame,
  loadScopedRecallVisitorSources,
  prepareConversationRecall,
  type ConversationRecallInput,
} from "./conversation-recall.ts";

function assert(value: unknown, message = "assertion failed"): asserts value {
  if (!value) throw new Error(message);
}

// Invented contract cases. No released or exposed replay inputs are used.
function fixture(quantity: number | null = 8): ConversationRecallInput {
  const scope = { company_id: "typed-company", conversation_id: "typed-ticket" };
  const source = quantity === null ? "We need cedar tags." : `We need ${quantity} packs of cedar tags.`;
  const question = "How many packs did we request for cedar tags earlier?";
  const requested = "the count previously recorded for the resolved customer requirement";
  const frame: CommerceSemanticFrame = {
    version: "commerce-semantic-1.0.0", language: "en", operation: "ASK_FACT",
    intent: "customer_fact_recall", topic: null, entities: [],
    referents: [{ ref: "cedar-item", source: "persistent_state", confidence: .99 }],
    customer_facts: [], customer_correction: false, additive: false, explicit_negations: [],
    requested_facts: [requested], transaction_state: "none", payment_state: "none",
    booking_state: "none", fulfillment_state: "none", confidence: .99,
    ambiguity: { is_ambiguous: false, reasons: [], clarification_question: null },
    demands: [{ question, source_quote: question, subject_refs: ["cedar-item"],
      source_type: "general", requested_facts: [requested], constraints: {},
      customer_correction: false, explicit_negations: [],
      ambiguity: { is_ambiguous: false, reasons: [], clarification_question: null } }],
  };
  const state = createEmptyConversationCommerceState();
  const entity: CommerceEntity = {
    entity_id: "cedar-item", category: "generic_product", quantity, status: "tentative",
    attributes: { product_name: "cedar tags", unit: "packs", quantity_basis: "customer_explicit" },
    constraints: {}, provenance: { source_type: "customer", source_message_id: "cedar-source" },
  };
  if (quantity !== null) {
    const token = literalCommerceQuantityTokens(source, "packs")[0];
    entity.quantity_evidence = { version: 1, kind: "literal", ...scope,
      entity_id: entity.entity_id, source_message_id: "cedar-source", state_revision: 3,
      value: quantity, unit: "packs", token: { text: token.text, start: token.start, end: token.end, value: token.value } };
  }
  state.entities = [entity];
  state.conversion.tentative_entity_ids = [entity.entity_id];
  const memory = buildCanonicalConversationMemory({ ...scope, source_message_id: "typed-current",
    commerce_state_revision: 3, commerce_state: state, newest_first: [], visitor_turn_count: 2,
    source_created_at: "2026-12-05T00:00:00Z", next_memory_revision: 4 });
  return { ...scope, source_message_id: "typed-current", question, memory,
    commerce: { ...scope, source_message_id: "cedar-source", revision: 3, state },
    quantity_reading: { ...scope, source_message_id: "typed-current", commerce_revision: 3, frame },
    referents: frame.referents, trusted_visitor_source_status: "verified",
    trusted_visitor_source_rows: [{ id: "cedar-source", content: source }] };
}

Deno.test("typed customer recall: free-text requested facts read verified existing quantity without mutation", () => {
  const input = fixture(), before = JSON.stringify(input);
  const answer = prepareConversationRecall(input, "en");
  assert(answer.decision.handled && answer.decision.fact_type === "quantity", JSON.stringify(answer));
  assert(answer.reply === "You requested 8 packs (cedar tags).", JSON.stringify(answer));
  assert(answer.decision.provenance.evidence[0].evidence_source_message_id === "cedar-source");
  assert(JSON.stringify(input) === before, "recall mutated its inputs");
});

Deno.test("typed customer recall: a verified zero is a quantity and an explicit null is not", () => {
  const zero = prepareConversationRecall(fixture(0), "en");
  assert(zero.decision.handled && zero.decision.value === 0 && zero.reply?.includes("0 packs"));
  const absent = prepareConversationRecall(fixture(null), "en");
  assert(absent.decision.handled && absent.decision.fact_type === "reading_record_quantity_unknown", JSON.stringify(absent));
  assert(absent.reply?.includes("current verified customer record") && absent.reply.includes("no stated quantity"));
  assert(!absent.reply?.includes("history"), "current record must not assert historical absence");
});

Deno.test("typed customer recall: a resolved read-only no-state-change frame is usable", () => {
  const input = fixture(); input.quantity_reading!.frame.operation = "NO_STATE_CHANGE";
  const answer = prepareConversationRecall(input, "en");
  assert(answer.decision.handled && answer.decision.value === 8, JSON.stringify(answer));
});

Deno.test("typed customer recall: paraphrased semantic question does not replace literal source binding", () => {
  const input = fixture();
  input.quantity_reading!.frame.demands![0].question = "Retrieve the earlier customer requirement's count.";
  const answer = prepareConversationRecall(input, "en");
  assert(answer.decision.handled && answer.decision.value === 8, JSON.stringify(answer));
  input.quantity_reading!.frame.demands![0].source_quote = "A different visitor message.";
  assert(!isTypedCustomerRequirementRecallFrame(input.question,input.quantity_reading!.frame));
});

Deno.test("typed customer recall: corrected quantity retains complete recursive source lineage", () => {
  const input = fixture(), entity = input.commerce!.state.entities[0];
  const prior = structuredClone(entity.quantity_evidence!);
  const correction = "Please reduce it by 3 packs.";
  const token = literalCommerceQuantityTokens(correction, "packs")[0];
  entity.quantity = 5; entity.provenance.source_message_id = "quantity-correction";
  entity.quantity_evidence = { ...prior, kind: "derived", state_revision: 4,
    source_message_id: "quantity-correction", value: 5, delta: -3,
    token: { text: token.text, start: token.start, end: token.end, value: token.value },
    base: { value: 8, state_revision: 3, evidence: prior } };
  input.commerce!.revision = 4; input.commerce!.source_message_id = "quantity-correction";
  input.quantity_reading!.commerce_revision = 4;
  input.memory = buildCanonicalConversationMemory({ company_id: input.company_id, conversation_id: input.conversation_id,
    source_message_id: input.source_message_id, commerce_state_revision: 4,
    commerce_state: input.commerce!.state, newest_first: [], visitor_turn_count: 3,
    source_created_at: "2026-12-05T00:01:00Z", next_memory_revision: 5 });
  input.trusted_visitor_source_rows = [{ id: "quantity-correction", content: correction }, ...input.trusted_visitor_source_rows!];
  const answer = prepareConversationRecall(input, "en");
  assert(answer.decision.handled && answer.decision.value === 5, JSON.stringify(answer));
  assert(answer.decision.provenance.evidence[0].evidence_source_message_id === "quantity-correction");
  input.trusted_visitor_source_rows = input.trusted_visitor_source_rows.slice(0, 1);
  const rejected = prepareConversationRecall(input, "en");
  assert(!rejected.decision.handled && rejected.decision.reason === "AMBIGUOUS");
});

Deno.test("typed customer recall: no referent never silently selects an entity or asserts absence", () => {
  for (const count of [1, 2]) {
    const input = fixture(); input.quantity_reading!.frame.referents = [];
    if (count === 2) input.commerce!.state.entities.push({ ...structuredClone(input.commerce!.state.entities[0]),
      entity_id: "other-item", attributes: { product_name: "stone markers" } });
    const answer = prepareConversationRecall(input, "en");
    assert(!answer.decision.handled && answer.decision.reason === "AMBIGUOUS", JSON.stringify(answer));
    assert(!answer.reply?.includes("8") && !answer.reply?.includes("no stated quantity"));
  }
});

for (const [name, change] of [
  ["tenant", (x: ConversationRecallInput) => { x.company_id = "foreign-company"; }],
  ["conversation", (x: ConversationRecallInput) => { x.conversation_id = "foreign-ticket"; }],
  ["turn", (x: ConversationRecallInput) => { x.source_message_id = "other-turn"; }],
  ["stale reading", (x: ConversationRecallInput) => { x.quantity_reading!.commerce_revision = 2; }],
  ["stale memory", (x: ConversationRecallInput) => { x.memory!.commerce_state_revision = 2; }],
  ["unverified read", (x: ConversationRecallInput) => { x.trusted_visitor_source_status = "failed"; }],
  ["altered source", (x: ConversationRecallInput) => { x.trusted_visitor_source_rows = [{ id: "cedar-source", content: "We need 9 packs of cedar tags." }]; }],
  ["missing proof", (x: ConversationRecallInput) => { delete x.commerce!.state.entities[0].quantity_evidence; }],
  ["wrong proof tenant", (x: ConversationRecallInput) => { x.commerce!.state.entities[0].quantity_evidence!.company_id = "foreign-company"; }],
  ["wrong proof entity", (x: ConversationRecallInput) => { x.commerce!.state.entities[0].quantity_evidence!.entity_id = "different-item"; }],
  ["future proof", (x: ConversationRecallInput) => { x.commerce!.state.entities[0].quantity_evidence!.state_revision = 4; }],
  ["projection disagreement", (x: ConversationRecallInput) => { x.memory!.active_entities[0].requested_quantity = 11; }],
  ["inactive subject", (x: ConversationRecallInput) => { x.commerce!.state.entities[0].status = "cancelled"; }],
  ["foreign referent", (x: ConversationRecallInput) => { x.quantity_reading!.frame.referents[0].ref = "other-item"; }],
  ["model referent", (x: ConversationRecallInput) => { x.quantity_reading!.frame.referents[0].source = "unknown"; }],
] as const) Deno.test(`typed customer recall fails closed: ${name}`, () => {
  const input = fixture(); change(input); const before = JSON.stringify(input);
  const answer = prepareConversationRecall(input, "en");
  assert(!answer.decision.handled && answer.decision.reason === "AMBIGUOUS", JSON.stringify(answer));
  assert(!answer.reply?.includes("8 packs"), "unverified quantity escaped");
  assert(JSON.stringify(input) === before, "rejected read changed state");
});

Deno.test("typed customer recall: merchant, mixed, mutation and other-field requests retain their paths", () => {
  for (const kind of ["product", "policy", "transaction"] as const) {
    const input = fixture(); input.quantity_reading!.frame.demands![0].source_type = kind;
    assert(!isTypedCustomerRequirementRecallFrame(input.question, input.quantity_reading!.frame));
  }
  for (const question of ["How many packs did we request and what is their price?",
    "How many packs did we request? Cancel them.", "What are your opening hours?",
    "Can you deliver those packs tomorrow?", "How many packs did we request and is the warranty valid?"]) {
    const input = fixture(), frame = input.quantity_reading!.frame;
    frame.demands![0].question = question; frame.demands![0].source_quote = question;
    assert(!isTypedCustomerRequirementRecallFrame(question, frame), question);
    frame.requested_facts = ["quantity"]; frame.demands![0].requested_facts = ["quantity"];
    assert(!isTypedCustomerRequirementRecallFrame(question, frame), "model field must not override merchant source: " + question);
  }
  for (const field of ["budget", "unknown_field", "the budget the customer stated", "the current stock available"]) {
    const input = fixture(), frame = input.quantity_reading!.frame;
    frame.requested_facts = [field]; frame.demands![0].requested_facts = [field];
    assert(!isTypedCustomerRequirementRecallFrame(input.question, frame), field);
  }
  const input = fixture(); input.quantity_reading!.frame.demands!.push(structuredClone(input.quantity_reading!.frame.demands![0]));
  assert(!isTypedCustomerRequirementRecallFrame(input.question, input.quantity_reading!.frame));
});

Deno.test("typed customer recall: explicit ambiguity remains clarification with one supplied referent", () => {
  const input = fixture(); input.quantity_reading!.frame.ambiguity.is_ambiguous = true;
  const answer = prepareConversationRecall(input, "en");
  assert(!answer.decision.handled && answer.decision.reason === "AMBIGUOUS", JSON.stringify(answer));
});

Deno.test("typed customer recall: free-text field loads exact prior quantity evidence through bounded lookup", async () => {
  const input = fixture(), requested: string[][] = [];
  const result = await loadScopedRecallVisitorSources({ ...input, enabled: true, recent_rows: [],
    requested_facts: input.quantity_reading!.frame.requested_facts,
    fetch_missing: async ids => { requested.push([...ids]); return { error: null,
      rows: [{ id: "cedar-source", conversation_id: input.conversation_id, role: "visitor", is_recalled: false,
        content: "We need 8 packs of cedar tags." }] }; } });
  assert(result.status === "verified" && result.rows.length === 1, JSON.stringify(result));
  assert(JSON.stringify(requested) === JSON.stringify([["cedar-source"]]), JSON.stringify(requested));
});

Deno.test("typed customer recall: current record without quantity still needs a valid entity source", () => {
  const input = fixture(null);
  input.trusted_visitor_source_rows = [{ id: "cedar-source", content: "An unrelated customer statement." }];
  const answer = prepareConversationRecall(input, "en");
  assert(!answer.decision.handled && answer.decision.reason === "AMBIGUOUS", JSON.stringify(answer));
});
