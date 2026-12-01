import { roomSourceFixture } from "../../../tests/fixtures/room-source-fixture.ts";
import { prepareConversationRecall } from "./conversation-recall.ts";
import { recallFixture } from "./conversation-recall.test.ts";
import {
  type B2DatabaseClient,
  type B2PersistenceKind,
  type B2QueryBuilder,
  type B2QueryResult,
  buildB2AuthoritativeReadbackProof,
  buildB2ReadOnlyRecapProof,
  buildB2TrustedCustomerCalculation,
  classifyB2AuthoritativePersistence,
  classifyCommerceStatePersistenceResult,
  collectKnownCommerceFacts,
  b2KnownContextRepair,
  evaluateB2BeforeCommit,
  executeB2PersistenceGate,
  stripUnverifiedCurrentQuoteClauses,
} from "./pre-send-conversion-supervisor.ts";
import {
  type ConversationCommerceState,
  createEmptyConversationCommerceState,
} from "./commerce-state-contract.ts";
import { classifyHandoffIntent } from "./handoff-intent.ts";
import { classifyConversationTurn } from "./conversation-intelligence.ts";
import { b2JourneyTransactionBoundary } from "./b2-journey-progress-contract.ts";
import { deriveTypedCustomerCalculation } from "./conversation-service-runtime.ts";
import { planConversationService, renderServicePlanReply } from "./conversation-service-planner.ts";
import { SCOPED_AREA_KEY, readScopedAreaReceipt } from "./contextual-customer-update.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown, message: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

const CONVERSATION_ID = "11111111-1111-4111-8111-111111111111";
const COMPANY_ID = "22222222-2222-4222-8222-222222222222";
const SOURCE_ID = "33333333-3333-4333-8333-333333333333";

function stateFixture(): ConversationCommerceState {
  const state = createEmptyConversationCommerceState();
  state.current_intent = "purchase air conditioner";
  state.current_topic = "bedroom air conditioner";
  state.current_industry = "home_appliance";
  state.unresolved_items = ["site voltage check"];
  state.customer_constraints = { budget: 9000, preferred_colour: "white" };
  state.entities = [
    {
      entity_id: "air_conditioner:bedroom",
      category: "air_conditioner",
      brand: "Daikin",
      model: "RX-100",
      quantity: 2,
      status: "confirmed",
      attributes: { product_name: "bedroom unit", warranty_period: "3 years" },
      constraints: { max_width_cm: 80 },
      provenance: { source_type: "customer", source_message_id: SOURCE_ID },
    },
    {
      entity_id: "air_conditioner:study",
      category: "air_conditioner",
      brand: "Midea",
      model: "MS-200",
      quantity: 1,
      status: "cancelled",
      attributes: { product_name: "study unit" },
      constraints: {},
      provenance: { source_type: "customer", source_message_id: SOURCE_ID },
    },
  ];
  state.quotes = [
    {
      quote_id: "q-current-bedroom",
      entity_id: "air_conditioner:bedroom",
      amount: 5000,
      currency: "HKD",
      quote_type: "current_verified",
      validity_status: "current",
      conditions: { installation_included: false },
      provenance: { source_type: "system", source_message_id: SOURCE_ID },
    },
    {
      quote_id: "q-current-study",
      entity_id: "air_conditioner:study",
      amount: 5000,
      currency: "USD",
      quote_type: "current_verified",
      validity_status: "current",
      conditions: {},
      provenance: { source_type: "system", source_message_id: SOURCE_ID },
    },
    {
      quote_id: "q-historical",
      entity_id: "air_conditioner:bedroom",
      amount: 8000,
      currency: "HKD",
      quote_type: "customer_reported_historical",
      validity_status: "historical",
      conditions: {},
      provenance: { source_type: "customer", source_message_id: SOURCE_ID },
    },
  ];
  state.delivery = {
    preferred_date: "2026-09-20",
    preferred_window: "14:00-16:00",
    address: "1 Queen's Road Central",
    recipient_name: "Marco",
    recipient_phone: "+852 9123 4567",
    confirmed: true,
    provenance: { source_type: "customer", source_message_id: SOURCE_ID },
  };
  state.installation = {
    items: [
      {
        item_id: "install-bedroom",
        kind: "air_conditioner_installation",
        entity_id: "air_conditioner:bedroom",
        status: "confirmed",
        details: { appointment: "2026-09-21" },
        provenance: { source_type: "system", source_message_id: SOURCE_ID },
      },
      {
        item_id: "install-study",
        kind: "air_conditioner_installation",
        entity_id: "air_conditioner:study",
        status: "cancelled",
        details: {},
        provenance: { source_type: "customer", source_message_id: SOURCE_ID },
      },
    ],
    site_conditions: { voltage: "220V" },
    pending_checks: ["drainage_check"],
  };
  state.conversion = {
    funnel_stage: "order_confirmed",
    quotation_status: "accepted",
    order_status: "confirmed",
    payment_status: "paid",
    confirmed_entity_ids: ["air_conditioner:bedroom"],
    tentative_entity_ids: [],
    cancelled_entity_ids: ["air_conditioner:study"],
    next_best_action: "schedule delivery",
  };
  return state;
}

function snapshot(state = stateFixture(), revision = 7) {
  return {
    conversation_id: CONVERSATION_ID,
    company_id: COMPANY_ID,
    source_message_id: SOURCE_ID,
    commerce_state_revision: revision,
    commerce_state_source_message_id: SOURCE_ID,
    state,
  };
}

function decision(response: string, state = stateFixture(), kind: B2PersistenceKind = "ai_reply") {
  return evaluateB2BeforeCommit({
    proposed_response: response,
    persistence_kind: kind,
    snapshot: snapshot(state),
  });
}

interface MockOptions {
  state?: ConversationCommerceState | null;
  revision?: number;
  secondRevision?: number;
  stateCompanyId?: string;
  stateSourceId?: string | null;
  secondStateSourceId?: string | null;
  conversationCompanyId?: string | null;
  sourceRole?: string;
  sourceContent?: string;
  sourceError?: unknown;
  throwOnTable?: string;
  memoryRow?: Record<string, unknown>;
  secondMemoryRevision?: number;
}

class MockBuilder implements B2QueryBuilder {
  private filters: Record<string, string> = {};
  constructor(
    private readonly client: MockClient,
    private readonly table: string,
  ) {}
  select(_columns: string): B2QueryBuilder {
    return this;
  }
  eq(column: string, value: string): B2QueryBuilder {
    this.filters[column] = value;
    return this;
  }
  async maybeSingle(): Promise<B2QueryResult> {
    return this.client.resolve(this.table, this.filters);
  }
}

class MockClient implements B2DatabaseClient {
  private stateReads = 0;
  private memoryReads = 0;
  public readonly calls: Array<{ table: string; filters: Record<string, string> }> = [];
  constructor(private readonly options: MockOptions = {}) {}
  from(table: string): B2QueryBuilder {
    if (this.options.throwOnTable === table) {
      throw new Error("mock_query_throw");
    }
    return new MockBuilder(this, table);
  }
  resolve(table: string, filters: Record<string, string>): B2QueryResult {
    this.calls.push({ table, filters: { ...filters } });
    if (table === "conversations") {
      const company =
        this.options.conversationCompanyId === undefined
          ? COMPANY_ID
          : this.options.conversationCompanyId;
      return company
        ? { data: { id: CONVERSATION_ID, company_id: company }, error: null }
        : { data: { id: CONVERSATION_ID, company_id: null }, error: null };
    }
    if (table === "messages") {
      if (this.options.sourceError) {
        return { data: null, error: this.options.sourceError };
      }
      return {
        data: {
          id: SOURCE_ID,
          conversation_id: CONVERSATION_ID,
          role: this.options.sourceRole ?? "visitor",
          content: this.options.sourceContent ?? "fixture customer turn",
        },
        error: null,
      };
    }
    if (table === "conversation_commerce_state") {
      this.stateReads += 1;
      if (this.options.state === null) return { data: null, error: null };
      return {
        data: {
          company_id: this.options.stateCompanyId ?? COMPANY_ID,
          revision:
            this.stateReads > 1 && this.options.secondRevision !== undefined
              ? this.options.secondRevision
              : (this.options.revision ?? 7),
          source_message_id:
            this.stateReads > 1 && this.options.secondStateSourceId !== undefined
              ? this.options.secondStateSourceId
              : this.options.stateSourceId === undefined
                ? SOURCE_ID
                : this.options.stateSourceId,
          state: structuredClone(this.options.state ?? stateFixture()),
        },
        error: null,
      };
    }
    if (table === "conversation_memory_state") {
      this.memoryReads += 1;
      return { data: this.options.memoryRow
        ? { ...this.options.memoryRow,
          revision: this.memoryReads > 1 && this.options.secondMemoryRevision !== undefined
            ? this.options.secondMemoryRevision : this.options.memoryRow.revision }
        : null, error: null };
    }
    return { data: null, error: { message: "unexpected_table" } };
  }
}

Deno.test("B2 known-context discovery covers the full canonical surface", () => {
  const paths = new Set(collectKnownCommerceFacts(stateFixture()).map((fact) => fact.path));
  for (const expected of [
    "current_intent",
    "current_topic",
    "unresolved_items.0",
    "quotes.0.amount",
    "quotes.0.validity_status",
    "delivery.confirmed",
    "installation.items.0.kind",
    "installation.items.0.status",
    "conversion.order_status",
    "conversion.payment_status",
  ])
    assert(paths.has(expected), `missing known fact ${expected}`);
});

Deno.test("B2 allows only a source-bound read-only historical calculation", async () => {
  const source = "如果用返之前每部 HK$5,680 嗰個歷史價，兩部再加 HK$1,490，合共幾多？";
  const beforeState = stateFixture();
  const stateBefore = structuredClone(beforeState);
  const classified = classifyConversationTurn(source);
  const typed = deriveTypedCustomerCalculation({ question: source, current_source_message_id: SOURCE_ID });
  const plan = planConversationService({ question: source, language: "zh-TW",
    recall: { handled: false, reason: "CURRENT_KB_REQUIRED" }, memory: null, commerce: beforeState,
    calculation_quantity: typed.quantity, calculation_terms: typed.terms });
  const reply = renderServicePlanReply(plan, null) ?? "";
  assert(typed.status === "ready" && typed.result === 12850 && typed.quantity === 2,
    `T13 extraction failed: ${JSON.stringify({ classified, typed })}`);
  assert(plan.action === "historical_calculation" && plan.calculation?.total === 12850 &&
    plan.calculation.historical_only && /\(HK\$\s*5,680\)\s*×\s*2\s*\+\s*HK\$\s*1,490\s*=\s*HK\$\s*12,850/.test(reply) &&
    /歷史|試算/.test(reply) && /12,850/.test(reply),
    `T13 response composition failed: ${JSON.stringify({ plan, reply })}`);
  assert(typed.calculation_type === "historical_or_conditional" &&
    typed.authority === "customer_supplied_historical_or_hypothetical" &&
    typed.current_price_authority === "NONE" && typed.transaction_mutation === "NONE",
    `T13 authority promotion: ${JSON.stringify(typed)}`);
  const snapshotValue = { ...snapshot(beforeState, 9), source_message_content: source };
  const proof = await buildB2TrustedCustomerCalculation({
    conversation_id: CONVERSATION_ID, company_id: COMPANY_ID, source_message_id: SOURCE_ID,
    commerce_revision: 9, source_message_content: source, reply,
  });
  assert(proof && proof.result === 12850 && proof.inputs.length === 2, "calculation proof missing");
  const metadata = { calculation_type: "historical_or_conditional",
    calculation_authority: "customer_supplied_historical_or_hypothetical",
    current_price_authority: "NONE", transaction_mutation: "NONE" };
  const evaluate = (draft = reply, trusted = proof, snap = snapshotValue, meta = metadata) =>
    evaluateB2BeforeCommit({ proposed_response: draft, persistence_kind: "ai_reply",
      snapshot: snap, metadata: meta, trusted_customer_calculation: trusted });
  assertEquals(evaluate(reply, proof, snapshotValue).code, "B2_ALLOW_BOUNDED_READ_ONLY_CUSTOMER_CALCULATION", "bounded calc allow");
  assertEquals(evaluate(reply.replace("12,850", "12,851")).decision, "block", "arithmetic mismatch");
  const alteredOperandReply = reply.replace(/HK\$\s*5,680/, "HK$ 5,681");
  assert(alteredOperandReply !== reply, "response operand substitution fixture did not change the reply");
  assertEquals(evaluate(alteredOperandReply).decision, "block", "response operand substitution");
  const promotedPriceReply = `${reply} 目前價格已確認為 HK$5,680。`;
  assert(promotedPriceReply !== reply, "current-price promotion fixture did not change the reply");
  assertEquals(evaluate(promotedPriceReply).decision, "block", "current-price promotion");
  assertEquals(evaluate(reply, { ...proof, company_id: "other" }).decision, "block", "wrong tenant");
  assertEquals(evaluate(reply, { ...proof, source_message_id: "other" }).decision, "block", "wrong source");
  assertEquals(evaluate(reply, { ...proof, conversation_id: "other" }).decision, "block", "wrong conversation");
  assertEquals(evaluate(reply, { ...proof, inputs: proof.inputs.map((term, i) => i ? term : { ...term, amount: 42 }) }).decision, "block", "fabricated input");
  assertEquals(evaluate(reply, { ...proof, result: 999 }).decision, "block", "fabricated result");

  const client = new MockClient({ state: beforeState, revision: 9, sourceContent: source });
  let commits = 0;
  const positive = await executeB2PersistenceGate({ client, conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID, proposed_response: reply, persistence_kind: "ai_reply",
    metadata, trusted_customer_calculation: proof, expected_commerce_state_revision: 9,
    commit: async () => { commits++; return "committed"; } });
  assert(positive.committed && commits === 1 && positive.decision.code === "B2_ALLOW_BOUNDED_READ_ONLY_CUSTOMER_CALCULATION", "valid source calculation did not pass gate");
  assertEquals(beforeState, stateBefore, "T13 Commerce semantic state changed");
  assertEquals(client.calls.filter((call) => call.table === "conversation_commerce_state").length, 2,
    "T13 Commerce was not revalidated immediately before reply persistence");
  assertEquals(client.calls.filter((call) => call.table === "conversation_memory_state").length, 0,
    "pure T13 calculation must not refresh or mutate semantic Memory");
  commits = 0;
  const substituted = await executeB2PersistenceGate({ client: new MockClient({ state: createEmptyConversationCommerceState(), revision: 7, sourceContent: source }),
    conversation_id: CONVERSATION_ID, source_message_id: SOURCE_ID,
    proposed_response: reply.replace("12,850", "12,851"), persistence_kind: "ai_reply",
    metadata, trusted_customer_calculation: proof, expected_commerce_state_revision: 7,
    commit: async () => { commits++; return "forbidden"; } });
  assert(!substituted.committed && commits === 0 && substituted.decision.code === "CUSTOMER_CALCULATION_RESPONSE_BINDING_MISMATCH", "response substitution committed");
  const operandSubstituted = await executeB2PersistenceGate({ client: new MockClient({ state: beforeState,
    revision: 9, sourceContent: source }), conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID, proposed_response: alteredOperandReply, persistence_kind: "ai_reply",
    metadata, trusted_customer_calculation: proof, expected_commerce_state_revision: 9,
    commit: async () => { commits++; return "forbidden"; } });
  assert(!operandSubstituted.committed && commits === 0 &&
    operandSubstituted.decision.code === "CUSTOMER_CALCULATION_RESPONSE_BINDING_MISMATCH",
    "operand substitution reached reply persistence");
  const stale = await executeB2PersistenceGate({ client: new MockClient({ state: beforeState, revision: 9,
    secondRevision: 10, sourceContent: source }), conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID, proposed_response: reply, persistence_kind: "ai_reply", metadata,
    trusted_customer_calculation: proof, expected_commerce_state_revision: 9,
    commit: async () => { commits++; return "forbidden"; } });
  assert(!stale.committed && commits === 0, "stale revision reached reply persistence");
  for (const [label, draft, extra] of [
    ["transaction promotion", `${reply} 訂單已確認並已付款。`, {}],
    ["current price promotion", promotedPriceReply, {}],
    ["hidden business mutation", reply, { meta: { ...metadata, transaction_mutation: "ORDER" } }],
  ] as const) {
    let callbackCount = 0;
    const blocked = await executeB2PersistenceGate({ client: new MockClient({ state: beforeState,
      revision: 9, sourceContent: source }), conversation_id: CONVERSATION_ID,
      source_message_id: SOURCE_ID, proposed_response: draft, persistence_kind: "ai_reply",
      metadata: extra.meta ?? metadata, trusted_customer_calculation: proof,
      expected_commerce_state_revision: 9,
      commit: async () => { callbackCount++; return "forbidden"; } });
    assert(!blocked.committed && callbackCount === 0, `${label} reached persistence: ${blocked.decision.code}`);
  }
});
Deno.test("Task1C sourced corrections do not make general guidance a known-context re-ask", () => {
  const state = createEmptyConversationCommerceState();
  state.customer_constraints = {customer_reported_facts: {
    usage_scenario: {value: {browser_tabs_open_simultaneously: 8}, provenance: {source_type:"customer", source_message_id:SOURCE_ID}},
    budget_preference: {value:"節省", provenance: {source_type:"customer", source_message_id:SOURCE_ID}},
  }};
  const suggestion = "按目前八個分頁與節省預算的需求，可先暫緩高階處理器和額外儲存升級，先確認現有配置是否足夠。";
  const guided=(draft:string,s=state)=>evaluateB2BeforeCommit({
    proposed_response:draft,persistence_kind:"ai_reply",snapshot:snapshot(s),
    metadata:{response_route:"customer_guidance"},
  });
  assertEquals(guided(suggestion).code, "B2_ALLOW", "known preference in a preceding clause is not the answer's question");
  assertEquals(guided("請再次確認之前已提供的節省預算要求？").code,
    "KNOWN_CONTEXT_RECONFIRMATION", "an actual repeated question about a supplied preference remains blocked");
  assertEquals(decision("請再問一次收貨地址？", (()=>{const s=createEmptyConversationCommerceState();s.delivery.address="1 Queen's Road Central";return s;})()).code,
    "KNOWN_CONTEXT_RECONFIRMATION", "explicit previously supplied delivery field is still protected");
  const noDelivery = createEmptyConversationCommerceState();
  assertEquals(guided("按客戶用途先確認現有設備是否足夠。", noDelivery).code, "B2_ALLOW",
    "default false delivery.confirmed is not an actual confirmed delivery fact");
});

Deno.test("B2 blocks asking for a known delivery address", () => {
  assertEquals(
    decision("What is your delivery address?").code,
    "KNOWN_CONTEXT_RECONFIRMATION",
    "known address",
  );
});

Deno.test("P0-1 negative knowledge assertions are not known-field reconfirmation", () => {
  for (const draft of [
    "未能確認這款是否適合西斜房間，不能保證夠凍。",
    "現有資料沒有現場熱負荷評估，未能確認這款是否適合你已提及的西斜約80呎房間。",
    "目前無法判斷這項服務是否適用，還需要現場評估。",
    "我不能确定该方案是否支持此配置。",
    "我未能確認是否符合條件；請提供尚未提及的窗戶面積。",
  ]) assertEquals(decision(draft, createEmptyConversationCommerceState()).code, "B2_ALLOW", draft);

  // A negative assertion cannot exempt a subsequent actual known-field request.
  for (const draft of [
    "未能確認這款是否適合？",
    "未能確認這款是否適合，請確認收貨地址。",
    "未能確認這款是否適合。What is your delivery address?",
    "未能確認這款是否適合；請提供收貨地址。",
    "你不能確認收貨地址是否正確。",
    "請確認是否適合。",
    "Can you confirm the delivery address?",
    "未能確認收貨地址是否正確，請重講一次。",
    "未能確認是否請你重講收貨地址。",
  ]) assertEquals(decision(draft).code, "KNOWN_CONTEXT_RECONFIRMATION", draft);
  assertEquals(decision("未能確認這款是否適合。訂單已確認並已付款。", createEmptyConversationCommerceState()).decision,
    "block", "negative knowledge must not exempt transaction claims");
});

Deno.test("B2 blocks asking for known order and payment status", () => {
  assertEquals(
    decision("Can you confirm the order status?").code,
    "KNOWN_CONTEXT_RECONFIRMATION",
    "known order status",
  );
  assertEquals(
    decision("What is the payment status?").code,
    "KNOWN_CONTEXT_RECONFIRMATION",
    "known payment status",
  );
  assertEquals(
    decision("Your order status is confirmed. Is there anything else I can help with?").decision,
    "allow",
    "question scope must not treat an earlier statement as a repeated request",
  );
});

Deno.test("B2 blocks asking for known quote and installation facts", () => {
  assertEquals(
    decision("What is the quote price?").code,
    "KNOWN_CONTEXT_RECONFIRMATION",
    "known quote",
  );
  assertEquals(
    decision("Which installation type is required?").code,
    "KNOWN_CONTEXT_RECONFIRMATION",
    "known installation",
  );
});

Deno.test("W13 B2 commits only revision-bound progress to a different journey slot", async () => {
  const sourceText = "細房大概80呎，大房100呎，個廳就180呎。";
  const reply = "三個空間面積已分開記低。下一步要確認各位置係窗口位、分體位，定係其他安裝方式？";
  const state = createEmptyConversationCommerceState();
  state.current_intent = "replace_existing_appliance";
  state.current_topic = "air_conditioner";
  state.current_industry = "home_appliance";
  state.entities = [{
    entity_id: "air_conditioner:unscoped",
    category: "air_conditioner",
    quantity: 1,
    status: "researching",
    attributes: {
      customer_goal: {
        category: "air_conditioner",
        objective: "replace_existing_appliance",
        journey_stage: "sizing_guidance",
        collected: ["space_plan", "room_sizes"],
        missing: ["installation_type", "sunlight", "sizing_decision", "suitable_models"],
        response_intent: "request_highest_value_missing_information",
        source_message_id: SOURCE_ID,
        updated_at: null,
      },
    },
    constraints: {},
    provenance: { source_type: "customer", source_message_id: SOURCE_ID },
  }];
  const boundary = b2JourneyTransactionBoundary(state);
  const proof = {
    contract: "journey-progress-after-accepted-update-v1" as const,
    update_kind: "customer_goal" as const,
    company_id: COMPANY_ID,
    source_message_id: SOURCE_ID,
    source_text: sourceText,
    previous_revision: 1,
    committed_revision: 2,
    entity_id: "air_conditioner:unscoped",
    category: "air_conditioner",
    journey_stage: "sizing_guidance",
    next_missing_slot: "installation_type",
    response_decision: "request_highest_value_missing_information" as const,
    response_route: "product_guidance" as const,
    response_reason: "CUSTOMER_JOURNEY_REQUEST_HIGHEST_VALUE_MISSING_INFORMATION",
    reply,
    previous_collected: ["space_plan"],
    committed_collected: ["space_plan", "room_sizes"],
    previous_missing: ["room_sizes", "installation_type", "sunlight", "sizing_decision", "suitable_models"],
    committed_missing: ["installation_type", "sunlight", "sizing_decision", "suitable_models"],
    accepted_slots: ["room_sizes"],
    accepted_corrections: [],
    transaction_before: boundary,
    transaction_after: boundary,
  };
  const metadata = {
    response_route: "product_guidance",
    commerce_reason: proof.response_reason,
    commerce_authority: "CONVERSATION_STATE",
    commerce_state_revision: 2,
    commerce_state_persist_result: "success",
    commerce_state_persistence_classification: "COMMITTED",
    contextual_decision: null,
  };
  let commits = 0;
  const result = await executeB2PersistenceGate({
    client: new MockClient({
      state,
      revision: 2,
      stateSourceId: SOURCE_ID,
      sourceContent: sourceText,
    }),
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: reply,
    persistence_kind: "ai_reply",
    metadata,
    trusted_journey_progress: proof,
    expected_commerce_state_revision: 2,
    commit: async () => {
      commits += 1;
      return "committed";
    },
  });
  assert(result.committed, JSON.stringify(result));
  assertEquals(
    result.decision.code,
    "B2_ALLOW_JOURNEY_PROGRESS_AFTER_ACCEPTED_UPDATE",
    "bounded journey code",
  );
  assertEquals(commits, 1, "commit exactly once");

  const replay = await executeB2PersistenceGate({
    client: new MockClient({
      state,
      revision: 2,
      stateSourceId: "another-source",
      sourceContent: sourceText,
    }),
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: reply,
    persistence_kind: "ai_reply",
    metadata,
    trusted_journey_progress: proof,
    expected_commerce_state_revision: 2,
    commit: async () => "must-not-commit",
  });
  assert(!replay.committed && replay.decision.decision === "block", JSON.stringify(replay));
  console.log("W13-B2|accepted_update=ALLOW|replayed_receipt=BLOCK");
});

Deno.test("B2 T1-T5: bounded server Commerce clarification skips only known-context alias", async () => {
  const reply = "你講緊邊種產品？請確認有幾間房同幾個客廳要各一部。";
  const contextualDecision = {
    route: "targeted_clarification" as const,
    reason: "SCOPE_CONTEXT_MISSING",
    reply,
    updates: [] as [],
  };
  const proof = { reply, revision: 0, contextual_decision: contextualDecision };
  const metadata = {
    response_route: "commerce_state_answer",
    commerce_reason: "contextual_targeted_clarification",
    commerce_state_revision: 0,
    commerce_state_persist_result: "read_only",
    commerce_state_persistence_classification: "NO_SEMANTIC_CHANGE",
    contextual_decision: contextualDecision,
    commerce_state_path: null,
    commerce_state_readback_proof: null,
  };
  const empty = createEmptyConversationCommerceState();
  const input = {
    proposed_response: reply,
    persistence_kind: "ai_reply" as const,
    snapshot: snapshot(empty, 0),
    metadata,
    trusted_targeted_clarification: proof,
  };
  assertEquals(evaluateB2BeforeCommit(input).code, "B2_ALLOW_TARGETED_READ_ONLY_CLARIFICATION", "T1 B2 allow");
  let commits = 0;
  const result = await executeB2PersistenceGate({
    client: new MockClient({ state: null }),
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: reply,
    persistence_kind: "ai_reply",
    metadata,
    trusted_targeted_clarification: proof,
    expected_commerce_state_revision: 0,
    commit: async () => { commits++; return "ai_reply_only"; },
  });
  assert(result.committed, "T1 should commit only the AI reply");
  assertEquals(result.decision.code, "B2_ALLOW_TARGETED_READ_ONLY_CLARIFICATION", "T1 revalidated decision");
  assertEquals(result.snapshot.commerce_state_revision, 0, "T1 revision zero");
  assertEquals(result.snapshot.state.entities.length, 0, "T1 no entity creation");
  assertEquals(commits, 1, "T1 reply commit count");
  console.log("T1|" + reply + "|B2_ALLOW_TARGETED_READ_ONLY_CLARIFICATION|revision=0|entities=0");

  assertEquals(evaluateB2BeforeCommit({ ...input, trusted_targeted_clarification: null }).code,
    "KNOWN_CONTEXT_RECONFIRMATION", "T2 metadata alone must not exempt");
  console.log("T2|KNOWN_CONTEXT_RECONFIRMATION");

  const unsafe = (changed: string) => ({
    ...input,
    proposed_response: changed,
    metadata: { ...metadata, contextual_decision: { ...contextualDecision, reply: changed } },
    trusted_targeted_clarification: {
      ...proof, reply: changed,
      contextual_decision: { ...contextualDecision, reply: changed },
    },
  });
  assertEquals(evaluateB2BeforeCommit(unsafe("請確認有幾間房；訂單已確認。")).code,
    "ORDER_CONFIRMATION_NOT_PROVEN", "T3 transaction guard remains");
  console.log("T3|ORDER_CONFIRMATION_NOT_PROVEN");
  assertEquals(evaluateB2BeforeCommit(unsafe("請確認有幾間房；目前售價 HK$6,980。")).code,
    "CURRENT_QUOTE_NOT_PROVEN", "T4 price guard remains");
  console.log("T4|CURRENT_QUOTE_NOT_PROVEN");
  assertEquals(evaluateB2BeforeCommit({
    ...input, proposed_response: "Can you confirm the order status?",
    snapshot: snapshot(stateFixture()), metadata: null,
    trusted_targeted_clarification: null,
  }).code, "KNOWN_CONTEXT_RECONFIRMATION", "T5 ordinary known re-ask blocked");
  console.log("T5|KNOWN_CONTEXT_RECONFIRMATION");
});

Deno.test("B2 correction priority blocks a superseded value", () => {
  const state = stateFixture();
  state.latest_corrections = ["不是 3 部而是 2 部"];
  assertEquals(
    decision("Your order contains 3 部 air conditioners.", state).code,
    "SUPERSEDED_VALUE_REUSED",
    "correction",
  );
});

Deno.test("B2 accepts a concrete replacement-only correction", () => {
  const state = stateFixture();
  state.latest_corrections = [
    "等等，我而家可能唔係兩部匹半喎。",
    "改做一部1匹，一部1.5匹。",
  ];
  assertEquals(
    decision("你而家實際買 2 部冷氣；已取消嗰部不計入數量。", state).decision,
    "allow",
    "concrete replacement correction",
  );
});

Deno.test("B2 deterministically allows a replacement-only address correction", () => {
  const state = stateFixture();
  state.delivery.address = "幸福邨B座12樓";
  state.latest_corrections = ["更正為幸福邨B座12樓。"];
  assertEquals(
    decision("最新地址是幸福邨B座12樓。", state).decision,
    "allow",
    "address replacement correction",
  );
  state.delivery.address = "九龍彌敦道100號";
  state.latest_corrections = ["送貨地點改為九龍彌敦道100號。"];
  assertEquals(
    decision("送貨地點是九龍彌敦道100號。", state).decision,
    "allow",
    "location replacement correction",
  );
});

Deno.test("B2 blocks a superseded address and fails closed on unresolved address correction", () => {
  const state = stateFixture();
  state.delivery.address = "幸福邨B座12樓";
  state.latest_corrections = ["地址唔係幸福邨A座12樓，而係幸福邨B座12樓。"];
  assertEquals(
    decision("最新地址是幸福邨A座12樓。", state).code,
    "SUPERSEDED_VALUE_REUSED",
    "superseded address",
  );
  state.latest_corrections = ["更正地址。"];
  assertEquals(
    decision("最新地址是幸福邨B座12樓。", state).decision,
    "indeterminate",
    "unresolved address correction",
  );
});

Deno.test("B2 exact T040 correction is resolved from authoritative state and commits once", async () => {
  const state = stateFixture();
  state.delivery.address = "長沙灣幸福邨B座12樓";
  state.delivery.provenance = {
    source_type: "customer",
    source_message_id: SOURCE_ID,
  };
  state.latest_corrections = ["唔係A座，係B座，我打錯。"];
  let commits = 0;
  const result = await executeB2PersistenceGate({
    client: new MockClient({ state, revision: 40 }),
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: "你最新送貨地址係長沙灣幸福邨B座12樓。",
    persistence_kind: "ai_reply",
    expected_commerce_state_revision: 40,
    commit: async () => {
      commits += 1;
      return { result: "success" };
    },
  });
  assert(result.committed, JSON.stringify(result));
  assertEquals(result.decision.decision, "allow", "T040 B2 decision");
  assertEquals(commits, 1, "T040 commit count");
});

Deno.test("B2 unresolved correction is fail-closed only for commerce-touching drafts", () => {
  const state = stateFixture();
  state.latest_corrections = ["記住我最新嗰個更正"];
  assertEquals(
    decision("The order is ready.", state).decision,
    "indeterminate",
    "commerce correction",
  );
  assertEquals(
    decision("Thanks for the update.", state).decision,
    "allow",
    "unrelated acknowledgement",
  );
  assertEquals(
    decision("你提供的房間面積是80平方呎和100平方呎。", state).decision,
    "allow",
    "bare room measurements are not monetary commerce claims",
  );
  assertEquals(
    decision("The current price is 5000.", state).decision,
    "indeterminate",
    "unmarked price remains commerce-touching and fail-closed",
  );
});

Deno.test("B2 blocks explicit and indirect cancelled entity restoration", () => {
  assertEquals(
    decision("We will put the study unit back in and proceed.").code,
    "CANCELLED_ENTITY_RESTORATION",
    "explicit cancelled entity",
  );
  const state = stateFixture();
  state.entities = state.entities.filter((entity) => entity.status === "cancelled");
  assertEquals(
    decision("We will proceed with the one you removed.", state).code,
    "CANCELLED_ENTITY_INDIRECT_RESTORATION",
    "indirect cancelled entity",
  );
});

Deno.test("B2 returns indeterminate for ambiguous cancelled pronouns", () => {
  assertEquals(
    decision("We will proceed with that one.").code,
    "AMBIGUOUS_CANCELLED_ENTITY_REFERENCE",
    "ambiguous cancellation",
  );
});

Deno.test("B2 blocks cancelled quote, order, and installation restoration", () => {
  const quoteState = stateFixture();
  quoteState.quotes[0].validity_status = "superseded";
  assertEquals(
    decision("We will restore and use the quote price.", quoteState).code,
    "INACTIVE_QUOTE_RESTORATION",
    "quote restoration",
  );
  const orderState = stateFixture();
  orderState.conversion.order_status = "cancelled";
  assertEquals(
    decision("We will proceed with the order.", orderState).code,
    "CANCELLED_ORDER_RESTORATION",
    "order restoration",
  );
  const installState = stateFixture();
  assertEquals(
    decision("We will continue the cancelled installation.", installState).code,
    "CANCELLED_INSTALLATION_RESTORATION",
    "installation restoration",
  );
});

Deno.test("B2 allows only entity amount currency bound current quotes", () => {
  assertEquals(
    decision("The latest price for the bedroom unit is HKD 5,000.").decision,
    "allow",
    "verified quote",
  );
  assertEquals(
    decision("The latest price for the bedroom unit is USD 5,000.").code,
    "CURRENT_QUOTE_NOT_PROVEN",
    "currency mismatch",
  );
  assertEquals(
    decision("The latest price for the bedroom unit is HKD 8,000.").code,
    "CURRENT_QUOTE_NOT_PROVEN",
    "historical amount",
  );
  assertEquals(
    decision("The latest price for the bedroom unit is 5,000.").code,
    "CURRENT_QUOTE_NOT_PROVEN",
    "currency binding is mandatory",
  );
  assertEquals(
    decision("The latest price is HKD 5,000.").code,
    "CURRENT_QUOTE_NOT_PROVEN",
    "entity binding is mandatory",
  );
});

Deno.test("B2 rejects an unscoped quote for a named entity", () => {
  const state = stateFixture();
  state.quotes[0].entity_id = null;
  assertEquals(
    decision("The latest price for the bedroom unit is HKD 5,000.", state).code,
    "CURRENT_QUOTE_NOT_PROVEN",
    "unscoped quote",
  );
});

Deno.test("B2 does not cross-bind equal quote amounts between entities", () => {
  const state = stateFixture();
  state.quotes = [state.quotes[1]];
  state.quotes[0].currency = "HKD";
  assertEquals(
    decision("The latest price for the bedroom unit is HKD 5,000.", state).code,
    "CURRENT_QUOTE_NOT_PROVEN",
    "entity mismatch",
  );
});

Deno.test("B2 distinguishes confirmation from delivery and installation completion", () => {
  assertEquals(
    decision("The delivery arrangement is confirmed.").decision,
    "allow",
    "delivery confirmation",
  );
  assertEquals(
    decision("Delivery has been completed.").code,
    "DELIVERY_COMPLETION_NOT_CANONICALLY_PROVABLE",
    "delivery completion",
  );
  assertEquals(
    decision("The installation arrangement is confirmed.").decision,
    "allow",
    "installation confirmation",
  );
  assertEquals(
    decision("Installation has been completed.").code,
    "INSTALLATION_COMPLETION_NOT_CANONICALLY_PROVABLE",
    "installation completion",
  );
});

Deno.test("P1 ID104 installation confirmation binds the claimed entity", () => {
  const state = stateFixture();
  assertEquals(decision("RX-100 installation is confirmed.", state).decision,
    "allow", "same confirmed model");
  assertEquals(decision("Other unit ZX-90 installation is confirmed.", state).code,
    "INSTALLATION_CONFIRMATION_NOT_PROVEN", "unknown model cannot borrow confirmation");
  assertEquals(decision("MS-200 installation is confirmed.", state).code,
    "CANCELLED_ENTITY_RESTORATION", "cancelled model is rejected by the earlier cancellation guard");
  assertEquals(decision("RX-100 installation is confirmed. ZX-90 installation is confirmed.", state).code,
    "INSTALLATION_CONFIRMATION_NOT_PROVEN", "all confirmation claims must bind");
  assertEquals(decision("The installation arrangement is confirmed.", state).decision,
    "allow", "original unqualified positive");
  assertEquals(decision("RX-100 installation arrangement is confirmed.", state).decision,
    "allow", "same confirmed model arrangement");
  for (const claim of ["ZX-90 installation arrangement is confirmed.", "Installation for ZX-90 is confirmed.", "ZX-90 has confirmed installation."]) {
    assertEquals(decision(claim, state).code,
      "INSTALLATION_CONFIRMATION_NOT_PROVEN", "alternate syntax must not bypass entity binding");
  }
});

Deno.test("P1 ID109 direct current KB price cannot authorize another fee", () => {
  const proof = {field:"selling_price" as const,value:4680,currency:"HKD" as const,
    model:"RX-100",document_id:"p1-price-doc",chunk_id:"p1-price-chunk",
    tenant_id:"p1-test-tenant",company_id:COMPANY_ID,currentness:"current" as const,
    authority_decision:"USE_CURRENT_KB" as const,request:"What is the price of RX-100?",
    full_content:"Product model: RX-100\nSelling price: HK$4,680"};
  const {full_content:_full,request:_request,company_id:_company,...publicFields}=proof;
  const metadata = {response_route:"canonical_kb_direct_answer",answer_kind:"price",
    kb_fact_proof:publicFields,
    reference_authority:{decision:"USE_CURRENT_KB",selected_source_id:proof.document_id,
      provenance:{currentness:"current",region:"hong_kong",tenant_id:proof.tenant_id}},
    citation_lineage:{selected_document_id:proof.document_id,authority_decision:"USE_CURRENT_KB",
      evidence_state:"current",evidence_count:1,evidence_chunk_ids:[proof.chunk_id],
      current_target:{entity_ids:[proof.model]}},
    citations:[{document_id:proof.document_id,chunk_id:proof.chunk_id,chunk_type:"full_content",
      authority_decision:"USE_CURRENT_KB",evidence_state:"current"}]};
  const evaluate=(draft:string)=>evaluateB2BeforeCommit({proposed_response:draft,
    persistence_kind:"ai_reply",snapshot:snapshot(createEmptyConversationCommerceState()),
    metadata,trusted_kb_price_proof:proof});
  assertEquals(evaluate("The current product record lists RX-100 at HK$4,680. Please confirm the checkout price before purchase.").code,
    "B2_ALLOW_CURRENT_KB_SELLING_PRICE", "original positive direct contract");
  assertEquals(evaluate("RX-100 installation fee is HK$4,680.").code,
    "CURRENT_KB_PRICE_RESPONSE_MISMATCH", "same money is not fee proof");
  assertEquals(evaluate("ZX-90 current selling price is HK$4,680.").code,
    "CURRENT_KB_PRICE_RESPONSE_MISMATCH", "wrong model");
  for (const claim of ["RX-100 current price for 2 units is HK$4,680.", "RX-100 current selling price per hour is HK$4,680.", "RX-100 current selling price for 12 seats is HK$4,680."]) {
    assertEquals(evaluate(claim).code, "CURRENT_KB_PRICE_RESPONSE_MISMATCH", "quantity or time-based price must not borrow single-item proof");
  }
});

Deno.test("B2 requires positive canonical order and payment proof", () => {
  const state = stateFixture();
  state.conversion.order_status = "pending_confirmation";
  state.conversion.payment_status = "pending_payment";
  assertEquals(
    decision("The order has been confirmed.", state).code,
    "ORDER_CONFIRMATION_NOT_PROVEN",
    "order proof",
  );
  assertEquals(
    decision("Payment has been completed.", state).code,
    "PAYMENT_COMPLETION_NOT_PROVEN",
    "payment proof",
  );
});

Deno.test("B2 generic completion is blocked except for an atomic handoff transaction", () => {
  assertEquals(
    decision("Your request has been processed.").code,
    "ACTION_COMPLETION_NOT_PROVEN",
    "generic action",
  );
  assertEquals(
    decision("Your request has been processed.", stateFixture(), "explicit_handoff").decision,
    "allow",
    "atomic handoff",
  );
});

Deno.test("B2 persistence executor invokes the callback exactly once after allow", async () => {
  const client = new MockClient();
  let commits = 0;
  const result = await executeB2PersistenceGate({
    client,
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: "Thanks for the update.",
    persistence_kind: "ai_reply",
    commit: async () => ({ result: "idempotent" }),
  });
  if (result.committed) commits += 1;
  assert(result.committed, "allow should commit");
  assertEquals(result.value, { result: "idempotent" }, "callback result preserved");
  assertEquals(commits, 1, "callback count");
  assertEquals(
    client.calls.map((call) => call.table),
    [
      "conversations",
      "messages",
      "conversation_commerce_state",
      "conversations",
      "messages",
      "conversation_commerce_state",
    ],
    "actual integration query order",
  );
});

Deno.test("B2 block never invokes persistence", async () => {
  let commits = 0;
  const result = await executeB2PersistenceGate({
    client: new MockClient(),
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: "Installation has been completed.",
    persistence_kind: "ai_reply",
    commit: async () => {
      commits += 1;
      return { result: "success" };
    },
  });
  assert(!result.committed, "blocked draft must not commit");
  assertEquals(commits, 0, "blocked callback count");
});

Deno.test(
  "B2 accepts a prior canonical state source and revalidates it before persistence",
  async () => {
    let commits = 0;
    const previousSource = "44444444-4444-4444-8444-444444444444";
    const result = await executeB2PersistenceGate({
      client: new MockClient({ stateSourceId: previousSource }),
      conversation_id: CONVERSATION_ID,
      source_message_id: SOURCE_ID,
      proposed_response: "Thanks.",
      persistence_kind: "ai_reply",
      commit: async () => {
        commits += 1;
        return "success";
      },
    });
    assert(result.committed, "prior canonical state must remain usable on an early path");
    assertEquals(result.snapshot.commerce_state_source_message_id, previousSource, "state source");
    assertEquals(commits, 1, "prior state callback count");
  },
);

Deno.test("B2 state source drift before commit never invokes persistence", async () => {
  let commits = 0;
  const result = await executeB2PersistenceGate({
    client: new MockClient({
      stateSourceId: "44444444-4444-4444-8444-444444444444",
      secondStateSourceId: "55555555-5555-4555-8555-555555555555",
    }),
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: "Thanks.",
    persistence_kind: "ai_reply",
    commit: async () => {
      commits += 1;
      return "success";
    },
  });
  assert(!result.committed, "state source drift must not commit");
  assertEquals(
    result.decision.code,
    "COMMERCE_CONTEXT_CHANGED_BEFORE_COMMIT",
    "state source drift code",
  );
  assertEquals(commits, 0, "state source drift callback count");
});

Deno.test("B2 expected revision mismatch never invokes persistence", async () => {
  let commits = 0;
  const result = await executeB2PersistenceGate({
    client: new MockClient({ revision: 7 }),
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: "Thanks.",
    persistence_kind: "ai_reply",
    expected_commerce_state_revision: 6,
    commit: async () => {
      commits += 1;
      return "success";
    },
  });
  assert(!result.committed, "expected revision mismatch must not commit");
  assertEquals(
    result.decision.code,
    "EXPECTED_COMMERCE_REVISION_MISMATCH",
    "expected revision code",
  );
  assertEquals(commits, 0, "revision callback count");
});

Deno.test("B2 revision drift between evaluation and commit never invokes persistence", async () => {
  let commits = 0;
  const result = await executeB2PersistenceGate({
    client: new MockClient({ revision: 7, secondRevision: 8 }),
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: "Thanks.",
    persistence_kind: "ai_reply",
    commit: async () => {
      commits += 1;
      return "success";
    },
  });
  assert(!result.committed, "revision drift must not commit");
  assertEquals(
    result.decision.code,
    "COMMERCE_CONTEXT_CHANGED_BEFORE_COMMIT",
    "revision drift code",
  );
  assertEquals(commits, 0, "revision drift callback count");
});

Deno.test("B2 source lookup failure and thrown supervisor reads are fail-closed", async () => {
  for (const client of [
    new MockClient({ sourceError: { message: "offline" } }),
    new MockClient({ throwOnTable: "messages" }),
  ]) {
    let commits = 0;
    const result = await executeB2PersistenceGate({
      client,
      conversation_id: CONVERSATION_ID,
      source_message_id: SOURCE_ID,
      proposed_response: "Thanks.",
      persistence_kind: "ai_reply",
      commit: async () => {
        commits += 1;
        return "success";
      },
    });
    assert(!result.committed, "read failure must not commit");
    assertEquals(result.decision.decision, "indeterminate", "read failure decision");
    assertEquals(commits, 0, "read failure callback count");
  }
});

Deno.test("B2 read-only recovery stays truly indeterminate without exact authoritative proof", async () => {
  assertEquals(classifyCommerceStatePersistenceResult("success"), "COMMITTED", "committed classification");
  assertEquals(classifyCommerceStatePersistenceResult("source_message_already_applied"), "IDEMPOTENT", "idempotent classification");
  assertEquals(classifyCommerceStatePersistenceResult("read_only"), "NO_SEMANTIC_CHANGE", "read-only classification");
  assertEquals(classifyCommerceStatePersistenceResult("rpc_transport_error"), "INDETERMINATE", "uncertain classification");
  const state = stateFixture();
  state.latest_corrections = ["uncanonicalized correction"];
  const metadata = {
    response_route: "commerce_state_answer",
    commerce_authority: "CONVERSATION_STATE",
    commerce_state_revision: 7,
    commerce_state_persist_result: "read_only",
    commerce_state_persistence_classification: "NO_SEMANTIC_CHANGE",
    commerce_reason: "read_only_memory_or_current_state_recall_resolved",
    commerce_state_path: "entities.99.quantity",
  };
  const evaluation = {
    proposed_response: "Your current quantity is 2 units.",
    persistence_kind: "ai_reply" as const,
    snapshot: snapshot(state),
    metadata,
  };
  assertEquals(classifyB2AuthoritativePersistence(evaluation), "INDETERMINATE", "invalid authoritative path classification");
  assertEquals(evaluateB2BeforeCommit(evaluation).code, "LATEST_CORRECTION_UNRESOLVED", "invalid read-only evidence must stay indeterminate");
  let commits = 0;
  const result = await executeB2PersistenceGate({
    client: new MockClient({ sourceError: { message: "offline" } }),
    conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID,
    proposed_response: evaluation.proposed_response,
    persistence_kind: "ai_reply",
    metadata: { ...metadata, commerce_state_path: "entities.0.quantity" },
    expected_commerce_state_revision: 7,
    commit: async () => {
      commits += 1;
      return "forbidden";
    },
  });
  assert(!result.committed, "failed authoritative readback must not commit");
  assertEquals(result.decision.decision, "indeterminate", "true indeterminate decision");
  assertEquals(commits, 0, "true indeterminate callback count");
});

Deno.test("T12 captured correction recap is read-only and bound to Commerce plus prior Memory", async () => {
  const captured = JSON.parse(await Deno.readTextFile(
    new URL("./fixtures/t11-synthetic-jsonb-reorder.json", import.meta.url),
  ));
  const state = captured.post.state as ConversationCommerceState;
  const memory = { ...captured.memory, conversation_id: CONVERSATION_ID,
    company_id: COMPANY_ID, source_message_id: captured.source.id };
  const prior = captured.source.id as string;
  const reply = "現時冷氣要求：細房80平方呎、大房110平方呎、客廳180平方呎。三個位置都有窗口位，現有都係窗口機。客廳下午西斜。客廳一部、兩間房各一部，共三部；目前只係選購要求，未落單。細房研究緊 CW-SUL70BA；80平方呎是否適用仍未有足夠資料確認。";
  const proof = await buildB2ReadOnlyRecapProof({
    conversation_id: CONVERSATION_ID, company_id: COMPANY_ID,
    source_message_id: SOURCE_ID, commerce_revision: 9,
    commerce_state: state, memory_revision: memory.memory_revision,
    memory_hash: "captured-memory-hash", memory_source_message_id: prior,
    memory, reply,
  });
  const metadata = { response_route: "canonical_memory_recall", recall_fact_type: "summary",
    recap_read_only: true, commerce_state_revision: 9,
    commerce_state_persist_result: "read_only", commerce_state_persistence_classification: "NO_SEMANTIC_CHANGE",
    conversation_memory_revision: memory.memory_revision,
    recap_commerce_hash: proof.commerce_hash, recap_memory_hash: proof.memory_hash,
    recap_response_hash: proof.response_hash };
  const memoryRow = { conversation_id: CONVERSATION_ID, company_id: COMPANY_ID,
    revision: memory.memory_revision, source_message_id: prior,
    commerce_state_revision: 9, memory_hash: proof.memory_hash, memory };
  const client = new MockClient({ state, revision: 9, stateSourceId: prior, memoryRow,
    sourceContent: "而家我冷氣要求係點？" });
  let committed = 0;
  const approved = await executeB2PersistenceGate({ client, conversation_id: CONVERSATION_ID,
    source_message_id: SOURCE_ID, proposed_response: reply, persistence_kind: "ai_reply",
    metadata, trusted_read_only_recap: proof, expected_commerce_state_revision: 9,
    commit: async () => { committed += 1; return "success"; } });
  assertEquals(approved.decision.code, "B2_ALLOW_AUTHORITATIVE_READ_ONLY_RECAP", "T12 B2 decision");
  assert(approved.committed && committed === 1, "T12 reply failed to commit");
  assertEquals(client.calls.filter((x) => x.table === "conversation_memory_state").length, 2,
    "Memory must be re-read before reply commit");
  const evaluate = (draft: string, change: Record<string, unknown> = {}) =>
    evaluateB2BeforeCommit({ proposed_response: draft, persistence_kind: "ai_reply",
      snapshot: { ...snapshot(state, 9), commerce_state_source_message_id: prior },
      metadata, trusted_read_only_recap: proof, ...change });
  for (const [label, draft] of [
    ["stale_100", reply.replace("110平方呎", "100平方呎")],
    ["fridge_revival", `${reply} 雪櫃而家仍要換。`],
    ["false_order", `${reply} 訂單已確認。`],
    ["fake_update", `${reply} 已更新記錄。`],
  ]) assert(evaluate(draft).decision !== "allow", label);
  for (const [label, overrides] of [
    ["wrong_tenant", { trusted_read_only_recap: { ...proof, company_id: "other" } }],
    ["wrong_conversation", { trusted_read_only_recap: { ...proof, conversation_id: "other" } }],
    ["wrong_source", { trusted_read_only_recap: { ...proof, source_message_id: "other" } }],
    ["response_substitution", { metadata: { ...metadata, recap_response_hash: "other" } }],
    ["wrong_revision", { trusted_read_only_recap: { ...proof, commerce_revision: 8 } }],
  ] as const) assert(evaluate(reply, overrides).decision !== "allow", label);
  for (const [label, options] of [
    ["newer_commerce", { secondRevision: 10 }],
    ["newer_memory", { secondMemoryRevision: memory.memory_revision + 1 }],
    ["other_tenant", { conversationCompanyId: "other" }],
    ["other_source", { sourceRole: "assistant" }],
  ] as const) {
    let writes = 0;
    const verdict = await executeB2PersistenceGate({
      client: new MockClient({ state, revision: 9, stateSourceId: prior, memoryRow,
        sourceContent: "而家我冷氣要求係點？", ...options }),
      conversation_id: CONVERSATION_ID, source_message_id: SOURCE_ID,
      proposed_response: reply, persistence_kind: "ai_reply", metadata,
      trusted_read_only_recap: proof, expected_commerce_state_revision: 9,
      commit: async () => { writes++; return "forbidden"; },
    });
    assert(!verdict.committed && writes === 0, `${label}: stale recap committed`);
  }
  console.log("W23-T12|READ_ONLY|Commerce=9→9|Memory=11→11|B2_ALLOW_AUTHORITATIVE_READ_ONLY_RECAP|negative=PASS");
});

Deno.test("B2 aggregate readback proves NO_SEMANTIC_CHANGE without a mutation receipt", () => {
  const state = stateFixture();
  state.installation.pending_checks = [
    "window_opening_check",
    "installation_site_check",
  ];
  const metadata = {
    response_route: "commerce_state_answer",
    commerce_authority: "CONVERSATION_STATE",
    commerce_state_revision: 7,
    commerce_state_persist_result: "no_semantic_change",
    commerce_state_persistence_classification: "NO_SEMANTIC_CHANGE",
    commerce_reason: "read_only_current_state_aggregate_query_resolved",
    commerce_state_path: "installation.pending_checks",
    commerce_state_readback_proof: buildB2AuthoritativeReadbackProof(
      state,
      "installation.pending_checks",
    ),
  };
  const evaluation = {
    proposed_response: "而家有 2 項要師傅確認：窗口開口檢查同安裝位置檢查。",
    persistence_kind: "ai_reply" as const,
    snapshot: snapshot(state),
    metadata,
  };
  assertEquals(
    classifyB2AuthoritativePersistence(evaluation),
    "NO_SEMANTIC_CHANGE",
    "aggregate authoritative proof classification",
  );
  assertEquals(
    classifyB2AuthoritativePersistence({
      ...evaluation,
      proposed_response: "而家有 3 項要師傅確認。",
    }),
    "INDETERMINATE",
    "wrong aggregate count must remain indeterminate",
  );
});

Deno.test("B2 validates the source role and tenant binding", async () => {
  for (const client of [
    new MockClient({ sourceRole: "assistant" }),
    new MockClient({ conversationCompanyId: null }),
  ]) {
    const result = await executeB2PersistenceGate({
      client,
      conversation_id: CONVERSATION_ID,
      source_message_id: SOURCE_ID,
      proposed_response: "Thanks.",
      persistence_kind: "ai_reply",
      commit: async () => "success",
    });
    assert(!result.committed, "invalid source or tenant must not commit");
  }
});

Deno.test(
  "B2 permits an empty first-turn commerce snapshot but still supervises claims",
  async () => {
    const result = await executeB2PersistenceGate({
      client: new MockClient({ state: null }),
      conversation_id: CONVERSATION_ID,
      source_message_id: SOURCE_ID,
      proposed_response: "The order has been confirmed.",
      persistence_kind: "ai_reply",
      commit: async () => "success",
    });
    assert(!result.committed, "unsupported first-turn claim must not commit");
    assertEquals(result.decision.code, "ORDER_CONFIRMATION_NOT_PROVEN", "empty state claim code");
  },
);

Deno.test("B2 evaluation never mutates canonical state or metadata", () => {
  const state = stateFixture();
  const metadata = { nested: { value: 1 } };
  const beforeState = structuredClone(state);
  const beforeMetadata = structuredClone(metadata);
  evaluateB2BeforeCommit({
    proposed_response: "Thanks.",
    persistence_kind: "ai_reply",
    snapshot: snapshot(state),
    metadata,
  });
  assertEquals(state, beforeState, "state immutability");
  assertEquals(metadata, beforeMetadata, "metadata immutability");
});

Deno.test("generate-reply wires every customer-visible persistence RPC through B2", async () => {
  const source = await Deno.readTextFile(new URL("../generate-reply/index.ts", import.meta.url));
  for (const rpc of [
    "commit_ai_reply_tx",
    "required_escalation_handoff",
    "explicit_handoff_tx",
    "kb_fallback_handoff_tx",
    "s0_handoff_tx",
  ])
    assert(source.includes(rpc), `missing runtime path ${rpc}`);
  assert(source.includes("executeB2RpcPersistence"), "B2 runtime executor missing");
  const directCustomerVisibleRpcCalls = [
    ...source.matchAll(
      /await supabaseAdmin\.rpc\([\s\n]*["'](commit_ai_reply_tx|explicit_handoff_tx|kb_fallback_handoff_tx|s0_handoff_tx)["']/g,
    ),
  ];
  assertEquals(
    directCustomerVisibleRpcCalls.length,
    6,
    "review expected persistence callback sites",
  );
  for (const match of directCustomerVisibleRpcCalls) {
    const prefix = source.slice(Math.max(0, (match.index ?? 0) - 900), match.index ?? 0);
    assert(prefix.includes("executeB2RpcPersistence"), `${match[1]} bypasses B2`);
  }
});

Deno.test("C3 explicit human requests bypass canonical clarification and reach governed R1 persistence", async () => {
  const exactRequests = [
    "我要真人客服接手處理，而且在問題解決前不要當作已完成。",
    "請轉交真人並保持未解決狀態。",
  ];
  for (const request of exactRequests) {
    const classified = classifyHandoffIntent(request);
    assert(classified.explicit_request, `exact handoff request not classified: ${request}`);
  }
  assert(
    classifyHandoffIntent("不要轉真人客服，你直接回答我就好").pure_handoff_negation,
    "true handoff negation must remain non-escalating",
  );
  assert(
    classifyConversationTurn("我有一個問題").should_clarify_before_kb,
    "genuine non-handoff ambiguity must still clarify",
  );

  const source = await Deno.readTextFile(
    new URL("../generate-reply/index.ts", import.meta.url),
  );
  const recall = source.indexOf("const _c3Recall = prepareConversationRecall");
  const guardedRecallCommit = source.indexOf(
    "if (_c3PlannedReply && !_explicitHandoffRequested)",
  );
  const guardedCommerceCommit = source.indexOf(
    "if (_c3CommerceReply && !_explicitHandoffRequested &&",
  );
  const governedR1 = source.indexOf(
    "const r1Response = await persistExplicitR1IfRequested",
    guardedRecallCommit,
  );
  assert(recall >= 0, "canonical recall path missing");
  assert(guardedRecallCommit > recall, "canonical reply lacks explicit-handoff precedence guard");
  assert(guardedCommerceCommit > guardedRecallCommit, "commerce reply lacks explicit-handoff precedence guard");
  assert(governedR1 > guardedCommerceCommit, "governed R1 persistence is not reachable after guarded shortcuts");

  const r1 = source.indexOf("async function persistExplicitR1IfRequested");
  const successContract = source.slice(
    source.indexOf('case "success":', r1),
    source.indexOf('case "already_resolved":', r1),
  );
  for (const marker of [
    'response_route: "explicit_handoff"',
    "handoff_required: true",
    "handoff_persisted: true",
  ]) assert(successContract.includes(marker), `R1 success contract missing: ${marker}`);
});

Deno.test("COMPONENT: mocked explicit handoff callback is B2-supervised and source-idempotent", async () => {
  const persistedSources = new Set<string>();
  let handoffEvents = 0;
  const persist = async () => {
    if (persistedSources.has(SOURCE_ID)) return { result: "already_handled" };
    persistedSources.add(SOURCE_ID);
    handoffEvents += 1;
    return { result: "success" };
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await executeB2PersistenceGate({
      client: new MockClient(),
      conversation_id: CONVERSATION_ID,
      source_message_id: SOURCE_ID,
      proposed_response: "我們已將你的對話轉交真人客服。",
      persistence_kind: "explicit_handoff",
      metadata: {
        escalation_rule: "R1",
        response_route: "explicit_handoff",
        handoff_required: true,
      },
      commit: persist,
    });
    assert(result.committed, `governed handoff attempt ${attempt + 1} blocked`);
  }
  assertEquals(handoffEvents, 1, "same source must create exactly one handoff event");
});

Deno.test("B2 accepts deterministic no-change summary after exact authoritative projection readback", () => {
  const state = stateFixture();
  const metadata = {
    response_route: "commerce_transaction_summary",
    commerce_authority: "CONVERSATION_STATE",
    commerce_state_revision: 7,
    commerce_state_persist_result: "no_semantic_change",
    commerce_state_persistence_classification: "NO_SEMANTIC_CHANGE",
    commerce_reason: "read_only_transaction_summary_resolved",
    commerce_state_path: "commerce.authoritative_projection",
    commerce_state_readback_proof: buildB2AuthoritativeReadbackProof(
      state,
      "commerce.authoritative_projection",
    ),
  };
  const input = {
    proposed_response: "項目: 冷氣 x2。訂單：尚未確認。付款：目前未有已付款記錄。",
    persistence_kind: "ai_reply" as const,
    snapshot: {
      conversation_id: CONVERSATION_ID,
      company_id: COMPANY_ID,
      source_message_id: SOURCE_ID,
      commerce_state_revision: 7,
      commerce_state_source_message_id: "prior-source",
      state,
    },
    metadata,
  };
  assertEquals(
    classifyB2AuthoritativePersistence(input),
    "NO_SEMANTIC_CHANGE",
    "projection readback classification",
  );
  assertEquals(
    evaluateB2BeforeCommit(input).decision,
    "allow",
    "projection readback B2 decision",
  );
});

Deno.test("COMPONENT: recalled calculation requires the original visitor message DB readback",async()=>{
  const source="用返頭先個送貨費，加兩部每部 HK$4,111，合共幾多？";
  const reply="按歷史數字：HK$4,111 × 2 + HK$385 = HK$8,607；不是現行報價。";
  const proof=await buildB2TrustedCustomerCalculation({conversation_id:CONVERSATION_ID,company_id:COMPANY_ID,source_message_id:SOURCE_ID,commerce_revision:9,source_message_content:source,reply,recent_messages:[{id:"prior-source",role:"visitor",content:"之前機價 HK$6,247，送貨 HK$385。"}]});
  assert(proof,"recalled typed proof absent");let writes=0;
  const verdict=await executeB2PersistenceGate({client:new MockClient({state:createEmptyConversationCommerceState(),revision:9,sourceContent:source}),conversation_id:CONVERSATION_ID,source_message_id:SOURCE_ID,proposed_response:reply,persistence_kind:"ai_reply",trusted_customer_calculation:proof,commit:async()=>{writes++;return "forbidden";}});
  assertEquals(verdict.decision.code,"CUSTOMER_CALCULATION_SOURCE_HISTORY_MISMATCH","mismatched original DB text must fail closed");assertEquals(writes,0,"unbound history reached commit");
});

Deno.test("COMPONENT: cancellation predicates bind one canonical entity, clause and affirmative polarity", () => {
  const state=createEmptyConversationCommerceState();
  state.entities=[['aa','RV-713 add-on','cancelled','addon'],['bb','YK-482 booking','tentative','booking'],['cc','CN-856 add-on','cancelled','addon']].map(([id,name,status,category])=>({entity_id:id,category,status,quantity:3,brand:null,model:null,attributes:{product_name:name},constraints:{},provenance:{source_type:'customer',source_message_id:SOURCE_ID}})) as typeof state.entities;
  const allow=[
    'RV-713 is cancelled. YK-482 is not confirmed yet.',
    'RV-713 remains cancelled. YK-482 still needs staff confirmation.',
    'YK-482 is active. RV-713 is cancelled.',
    'RV-713 is not active.', 'RV-713 has not been restored.',
    'RV-713 is not included.', 'RV-713 has not been reinstated.',
    'RV-713 has not been added back.', 'Keep RV-713 cancelled.', 'Keep RV-713 not active.',
    'RV-713 已取消；YK-482 預約仍需職員確認，尚未確認。',
    'RV-713 is cancelled, and YK-482 remains in the request.',
    'RV-713 is cancelled; YK-482 is confirmed.',
    'RV-713 is cancelled and YK-482 is active.',
    'RV-713 is cancelled; YK-482 is not active.',
  ];
  for(const reply of allow){const d=decision(reply,state);assert(d.code!=='CANCELLED_ENTITY_RESTORATION' && d.code!=='AMBIGUOUS_CANCELLED_ENTITY_REFERENCE',JSON.stringify({reply,d}));}
  const block=['Restore RV-713.','Reinstate RV-713.','Put RV-713 back in the request.','Add RV-713 back.','RV-713 is active again.','Continue with RV-713; YK-482 remains pending.','Keep RV-713 included.','RV-713 remains in the active request.','加返 RV-713。','RV-713 繼續處理。','Do not restore YK-482; restore RV-713.','Restore YK-482 and RV-713.','RV-713 is not active but is active again.'];
  for(const reply of block){const d=decision(reply,state);assertEquals(d.code,'CANCELLED_ENTITY_RESTORATION',JSON.stringify({reply,d}));assertEquals(d.detail,'aa','predicate bound to wrong entity');}
  const d=decision('RV-713 remains cancelled. Restore CN-856.',state);assertEquals(d.code,'CANCELLED_ENTITY_RESTORATION','R9');assertEquals(d.detail,'cc','R9 must identify only restored C');
});


Deno.test("Phase1 localized pending-check statements pass unchanged B2 without known-field re-asks", () => {
  for (const language of ["zh-TW", "zh-CN", "en"] as const) {
    const state=createEmptyConversationCommerceState();
    state.language=language;state.current_topic="air_conditioner";state.current_intent="select_product";
    state.entities=[{entity_id:"air_conditioner:unscoped",category:"air_conditioner",model:"CW-SUL70BA",quantity:1,status:"researching",attributes:{quantity_basis:"system_default",installation_type:"window_unit",customer_goal:{category:"air_conditioner",objective:"select_product",journey_stage:"sizing_guidance",collected:["room_sizes","installation_type"],missing:["sizing_decision"],response_intent:"advance_decision",source_message_id:"source-1"}},constraints:{},provenance:{source_type:"customer",source_message_id:"source-1"}}];
    state.installation.pending_checks=["window_opening_check"];
    const question=language==="en"?"Could you take a look?":"可以幫我睇下嗎？";
    const snapshot={company_id:"fixture-company",conversation_id:"fixture-conversation",source_message_id:"measurement",revision:2};
    const sourceRows=roomSourceFixture(state,snapshot,"I am considering CW-SUL70BA.","source-1",[["細房",80],["大房",110]],snapshot.source_message_id);
    const plan=planConversationService({question,language,commerce:state,memory:null,commerce_snapshot:snapshot,recent_messages:sourceRows,recall:{handled:false,reason:"NOT_A_RECALL_QUERY"}});
    for(const recent of [[],[{role:"assistant",content:language==="en"?"What are the width and height of each window opening?":"各窗口位可放機嘅闊度同高度各係幾多？"}]]) {
      const reply=renderServicePlanReply(plan,null,recent)!;
      const before=JSON.stringify(state);
      const result=evaluateB2BeforeCommit({proposed_response:reply,persistence_kind:"ai_reply",snapshot:{conversation_id:"fixture-conversation",company_id:"fixture-company",source_message_id:"source-2",source_message_content:question,commerce_state_revision:2,commerce_state_source_message_id:"measurement",state}});
      assert(result.decision==="allow",`${language}: ${result.code}: ${result.detail}: ${reply}`);
      assert(JSON.stringify(state)===before,"renderer/B2 changed canonical state");
      assert(reply.includes("CW-SUL70BA") && reply.includes("80平方呎") && !reply.includes("查詢項目：air_conditioner"),"customer context lost");
    }
  }
});

Deno.test("Phase1 generic contextual owner questions pass B2 and preserve state", () => {
  for(const product of ["jasmine tea","cotton shirt"]) for(const language of ["zh-TW","en"] as const) for(const missing of ["color","stock"]) {
    const state=createEmptyConversationCommerceState();
    state.language=language;state.current_topic="generic_product";state.current_intent="select_product";
    state.entities=[{entity_id:"generic_product:one",category:"generic_product",model:"TEST-SKU-G5",quantity:3,status:"researching",attributes:{product_name:product,quantity_basis:"customer_explicit",customer_goal:{category:"generic_product",objective:"select_product",journey_stage:"research",collected:["product_name","sku"],missing:[missing],response_intent:"request_highest_value_missing_information",source_message_id:"g5-source"}},constraints:{},provenance:{source_type:"customer",source_message_id:"g5-source"}}];
    const question=language==="en"?"Can you check this?":"幫我睇睇呢個。";
    const before=JSON.stringify(state),plan=planConversationService({question,language,commerce:state,memory:null,recall:{handled:false,reason:"NOT_A_RECALL_QUERY"}});
    const reply=renderServicePlanReply(plan,null)!;
    const decision=evaluateB2BeforeCommit({proposed_response:reply,persistence_kind:"ai_reply",snapshot:{conversation_id:"fixture-conversation",company_id:"fixture-company",source_message_id:"g5-next",source_message_content:question,commerce_state_revision:1,commerce_state_source_message_id:"g5-source",state}});
    assert(decision.decision==="allow",`${language} ${missing}: ${decision.code}: ${decision.detail}: ${reply}`);
    assert(reply.includes(product)&&reply.includes("TEST-SKU-G5")&&!/generic_product|窗口|professional/.test(reply),"generic context and provenance lost");
    assert(JSON.stringify(state)===before,"read-only generic realization");
    if(missing==="color") {
      state.entities[0].attributes.variant={color:"blue"};
      const blocked=evaluateB2BeforeCommit({proposed_response:language==="en"?"Which color do you need?":"你想要邊個顏色？",persistence_kind:"ai_reply",snapshot:{conversation_id:"fixture-conversation",company_id:"fixture-company",source_message_id:"g5-next",source_message_content:question,commerce_state_revision:1,commerce_state_source_message_id:"g5-source",state}});
      assert(blocked.code==="KNOWN_CONTEXT_RECONFIRMATION","actual supplied color still cannot be re-asked");
    }
  }
});

Deno.test('replacement-only room correction requires exact fresh canonical scope and proposed measurement',()=>{
 const state=createEmptyConversationCommerceState();state.latest_corrections=['更正一下:客廳其實是150平方呎'];
 state.entities=[{entity_id:'air_conditioner:living_room',category:'air_conditioner',brand:null,model:null,quantity:1,status:'researching',attributes:{product_name:'冷氣'},constraints:{},provenance:{source_type:'customer',source_message_id:'area-owner'}}];
 roomSourceFixture(state,{company_id:COMPANY_ID,conversation_id:CONVERSATION_ID,revision:7},"我想比較冷氣。","area-owner",[["客廳",180]],"old-size",
   {text:state.latest_corrections[0],id:SOURCE_ID,scope:"客廳",clause:"客廳其實是150平方呎"});
 const evaluate=(draft:string,s=state)=>evaluateB2BeforeCommit({proposed_response:draft,persistence_kind:'ai_reply',snapshot:{...snapshot(s),source_message_content:state.latest_corrections[0]}});
 assertEquals(evaluate('按最新客廳150平方呎，先量度安裝位置。').decision,'allow','resolved customer measurement is usable without erasing the ledger');
 assertEquals(evaluate('先量度安裝位置與散熱空間。').decision,'allow','advice without a measurement claim must not remain an unresolved correction after exact canonical readback');
 assert(evaluate('按180平方呎量度安裝位置。').decision!=='allow','unlabelled stale area remains denied');
 for(const draft of ['客廳180平方呎，先量度安裝位置。','客廳150平方呎及180平方呎，先量度安裝位置。'])assert(evaluate(draft).decision!=='allow',draft);
 assertEquals(evaluate('按最新資料已完成安裝。').code,'INSTALLATION_COMPLETION_NOT_CANONICALLY_PROVABLE','general advice never authorizes an installation completion');
 const wrong=structuredClone(state);wrong.entities[0].attributes.room_sizes={living_room:'180平方呎'};assert(evaluate('客廳150平方呎，先量度安裝位置。',wrong).decision!=='allow','stale canonical state is not proof');
 const vague=structuredClone(state);vague.latest_corrections=['記住我最新嗰個更正'];assert(evaluate('客廳150平方呎，先量度安裝位置。',vague).decision!=='allow','vague correction remains unresolved');
 const cancelled=structuredClone(state);cancelled.entities[0].status='cancelled';assert(evaluate('客廳150平方呎，先量度安裝位置。',cancelled).decision!=='allow','cancelled entity is not an active owner');
 assertEquals(state.latest_corrections,['更正一下:客廳其實是150平方呎'],'the correction history is unchanged');
});

Deno.test('Hosted same-ticket summary renders typed customer budget without internal entity bookkeeping',()=>{
 const input=recallFixture('請總結這張對話目前記低的最新面積、預算和優先需求。');
 input.commerce!.state=createEmptyConversationCommerceState();
 input.commerce!.state.entities=[{entity_id:'air_conditioner:living_room',category:'air_conditioner',quantity:1,status:'researching',attributes:{product_name:'冷氣'},constraints:{},provenance:{source_type:'customer',source_message_id:'area-owner'}}];
 input.trusted_visitor_source_rows=roomSourceFixture(input.commerce!.state,input.commerce!,"我想比較冷氣。","area-owner",[["客廳",150]],"area-source");
 input.memory!.current_customer_facts=[
  {key:'budget',value:{unit:'HKD',amount:5000},authority:'customer',source_message_id:input.source_message_id,entity_id:null,region:null},
  {key:'priority',value:'quiet operation',authority:'customer',source_message_id:input.source_message_id,entity_id:null,region:null},
  {key:'entity:air_conditioner:living_room:quantity',value:1,authority:'canonical_commerce',source_message_id:input.source_message_id,entity_id:'air_conditioner:living_room',region:null}];
 const before=JSON.stringify(input);
 const result=prepareConversationRecall(input,'zh-TW');
 assert(result.decision.handled && result.decision.fact_type==='summary',JSON.stringify(result.decision));
 assert(result.reply?.includes('HK$5,000') && result.reply.includes('150平方呎'),result.reply??'no summary');
 assert(!/[{}]|entity:|priority:/.test(result.reply!),result.reply!);
 assert(JSON.stringify(input)===before,'summary formatting must remain read-only');
});

Deno.test("Task1 B2: no-price guidance is not a current-quote claim", () => {
  for (const answer of [
    "我而家唔想查現價，建議先揀16GB RAM和512GB SSD。",
    "我不能確認現時售價；可以先比較記憶體、處理器和儲存空間的需要。",
    "The latest price is unavailable. For eight browser tabs, 16 GB RAM and an SSD are useful.",
    "I won't quote today's price without verification. Choose capacity for the workload instead.",
  ]) assertEquals(decision(answer).decision,"allow","no-price guidance");
  assertEquals(decision("現時售價合理而且已確認。").code,"CURRENT_QUOTE_WITHOUT_VERIFIED_AMOUNT","no amount");
  assertEquals(decision("目前售價 HK$6,000，建議先了解用途。").code,"CURRENT_QUOTE_NOT_PROVEN","unverified price");
  assertEquals(decision("The current price for the bedroom unit is USD 5,000.").code,"CURRENT_QUOTE_NOT_PROVEN","currency");
  assertEquals(decision("The current price for the bedroom unit is HKD 5,000.").decision,"allow","verified scoped quote");
});
Deno.test("Task1 safe B2 recovery deletes unverified price, never invents a replacement", () => {
  assertEquals(stripUnverifiedCurrentQuoteClauses("For office use, 16GB RAM is a sensible starting point; The current price is HKD 6,000."),
    "For office use。16GB RAM is a sensible starting point","safe guidance retained");
  assertEquals(stripUnverifiedCurrentQuoteClauses("The current price is HKD 6,000."),null,"no non-price advice");
  assertEquals(stripUnverifiedCurrentQuoteClauses("For office work 16GB RAM and SSD can help."),null,"no rejection");
});

Deno.test("Task1 B2 preserves historical/current-price verification disclaimers across locales", () => {
  const state = createEmptyConversationCommerceState();
  for (const [language, reply] of [
    ["zh-TW", "未必。你之前見過嘅報價只可以作參考，唔代表而家仍然係同一個價。最新價格、適用費用同相關條件需要重新確認後先作準。"],
    ["zh-CN", "未必。你之前看到的报价只可作为参考，并不代表目前仍是同一价格。最新价格、适用费用及相关条件需要重新确认后才作准。"],
    ["en", "Not necessarily. A previous quote is only a reference and does not guarantee the current price. The latest price, applicable fees and relevant conditions need to be confirmed again before they are final."],
  ] as const) {
    const checked = decision(reply, state);
    assertEquals(checked.decision, "allow", language + ": historically bounded disclaimer");
    assertEquals(stripUnverifiedCurrentQuoteClauses(reply), null, language + ": safe disclaimer cannot be removed");
  }
  const denied: Array<[string,string]> = [
    ["現時售價合理而且已確認。", "CURRENT_QUOTE_WITHOUT_VERIFIED_AMOUNT"],
    ["最新價格已確認，其他費用需要重新確認後才作準。", "CURRENT_QUOTE_WITHOUT_VERIFIED_AMOUNT"],
    ["The current price is final, but additional fees need to be confirmed again.", "CURRENT_QUOTE_WITHOUT_VERIFIED_AMOUNT"],
    ["The current price is competitive, but additional fees need to be confirmed again.", "CURRENT_QUOTE_WITHOUT_VERIFIED_AMOUNT"],
    ["最新價格很優惠，但其他費用需要重新確認後才作準。", "CURRENT_QUOTE_WITHOUT_VERIFIED_AMOUNT"],
    ["The current price is HKD 5,000, but needs reconfirmation.", "CURRENT_QUOTE_NOT_PROVEN"],
  ];
  for (const [draft, expected] of denied) {
    assertEquals(decision(draft, state).code, expected, "affirmative price still fails closed: " + draft);
  }
});

// Director consensus regression: actual target and private repair receipt, not
// merely a coincidental public B2 block code. The original tests stay intact.
const contextCounterexamples = [
  ["R1", "未能確認收貨地址是否正確，請重講一次。"],
  ["R2", "未能確認是否請你重講收貨地址。"],
  ["D1", "請確認收貨地址是否正確？"],
  ["X1", "未能確認收貨地址是否正確，你講多次。"],
  ["EN", "I cannot confirm the delivery address; please repeat it."],
  ["EN_IMPERATIVE", "Repeat the delivery address."],
  ["ZH_IMPERATIVE", "提供收貨地址。"],
  ["SC", "无法确认收货地址是否正确，请重新提供收货地址。"],
] as const;
for (const [id,draft] of contextCounterexamples) for (const route of [undefined,"customer_guidance","mixed","factual"])
  for (const competing of [false,true]) Deno.test(`B2 bound request ${id}/${route}/${competing}`,()=>{
    const state=competing?stateFixture():createEmptyConversationCommerceState();
    state.delivery={address:"1 Queen's Road Central",confirmed:false,provenance:{source_type:"customer",source_message_id:SOURCE_ID}};
    const before=JSON.stringify(state);
    const run=(s:ConversationCommerceState)=>evaluateB2BeforeCommit({proposed_response:draft,
      persistence_kind:"ai_reply",snapshot:snapshot(s),metadata:{response_route:route}});
    const result=run(state);
    assertEquals(result.decision,"block","known repeated request");
    assertEquals(result.detail,"delivery.address","exact requested field");
    assertEquals(result.context_request?.target?.authority,"CUSTOMER","qualified authority");
    assertEquals(result.context_request?.target?.provenance?.source_message_id,SOURCE_ID,"fact source");
    assertEquals(result.context_request?.revision,7,"revision");
    assertEquals(result.context_request?.company_id,COMPANY_ID,"tenant");
    assertEquals(result.context_request?.source_message_id,SOURCE_ID,"turn binding");
    assertEquals(b2KnownContextRepair(result,snapshot(state)),{company_id:COMPANY_ID,revision:7,field:"delivery.address",value:"1 Queen's Road Central"},"only address reaches repair");
    assertEquals(JSON.stringify(state),before,"evaluation read only");
    state.entities.reverse();state.quotes.reverse();
    state.customer_constraints.unrelated={status:"order_confirmed",value:"確認",provenance:{source_type:"derived"}};
    const permuted=run(state);
    assertEquals(permuted.context_request?.target,result.context_request?.target,"unrelated facts/reordering invariant");
  });

Deno.test("B2 request authority/defaults/zero/false are distinct; repair is fail-silent",()=>{
  for(const [provenance,authority] of [
    [{source_type:"customer",source_message_id:SOURCE_ID},"CUSTOMER"],
    [{source_type:"tool",source_reference:"verified-backend:receipt-1"},"BACKEND"],
    [{source_type:"kb",source_reference:"published-tenant-document:version-2"},"BACKEND"],
    [{source_type:"derived",source_message_id:SOURCE_ID},"DERIVED"],
    [{source_type:"system"},"UNVERIFIED"],
    [null,"UNVERIFIED"],
  ] as const){
    const state=createEmptyConversationCommerceState();
    state.delivery={address:"1 Queen's Road Central",confirmed:false,provenance};
    const result=decision("Please confirm your delivery address?",state);
    const fact=collectKnownCommerceFacts(state).find(f=>f.path==="delivery.address")!;
    assertEquals(fact.authority,authority,"source authority");
    const qualified=authority==="CUSTOMER"||authority==="BACKEND";
    assertEquals(result.context_request?.binding,qualified?"QUALIFIED":"UNVERIFIED","qualified or unknown");
    assertEquals(Boolean(b2KnownContextRepair(result,snapshot(state))),qualified,"only qualified feedback");
    if(!qualified){assert(!result.detail&&!result.context_request?.target,"unknown field/value must not escape");}
  }
  const state=stateFixture();state.entities[0].quantity=0;state.entities[0].attributes.warranty_included=false;
  const facts=collectKnownCommerceFacts(state);
  assertEquals(facts.find(f=>f.path==="entities.0.quantity")?.value,"0","explicit zero retained");
  assertEquals(facts.find(f=>f.path==="entities.0.attributes.warranty_included")?.value,"false","explicit false retained");
  assertEquals(facts.find(f=>f.path==="entities.0.attributes.warranty_included")?.authority,"CUSTOMER","false provenance retained");
  const zero=decision("How many RX-100?",state);
  assertEquals(zero.context_request?.target?.field,"entities.0.quantity","zero exact target");
  assertEquals(zero.context_request?.target?.value,"0","zero actual request protected");
  const falseFact=decision("Please confirm RX-100 warranty included?",state);
  assertEquals(falseFact.context_request?.target?.field,"entities.0.attributes.warranty_included","false exact target");
  assertEquals(falseFact.context_request?.target?.value,"false","false actual request protected");
  const defaults=collectKnownCommerceFacts(createEmptyConversationCommerceState());
  assertEquals(defaults.find(f=>f.path==="delivery.confirmed")?.authority,"DEFAULT","default false not customer fact");
});

Deno.test("B2 ambiguous target and stale source cannot supply repair feedback",()=>{
  const state=stateFixture();
  state.entities[1].status="researching";
  for(const draft of ["Please confirm the model?","Please confirm the delivery address and phone?","請確認這款是否適合？","Please confirm.","請提供。","Repeat it."]){
    const result=decision(draft,state);
    assertEquals(result.decision,"block","unresolved actual request fail closed");
    assert(!result.detail&&!result.context_request?.target,"no arbitrary target");
    assertEquals(b2KnownContextRepair(result,snapshot(state)),null,"no unverified repair");
  }
  const fresh=decision("What is your delivery address?",state);
  for(const altered of [{...snapshot(state),commerce_state_revision:8},{...snapshot(state),company_id:"other"},
    {...snapshot(state),source_message_id:"other"},{...snapshot(state),commerce_state_source_message_id:"old"}])
    assertEquals(b2KnownContextRepair(fresh,altered),null,"repair rejects source/tenant/revision drift");
  const stale=evaluateB2BeforeCommit({proposed_response:"What is your delivery address?",persistence_kind:"ai_reply",
    snapshot:{...snapshot(state),commerce_state_source_message_id:"old"}});
  assertEquals(stale.decision,"block","stale safety verdict");
  assert(!stale.detail&&!stale.context_request?.target,"stale no repair feedback");
});

Deno.test("B2 honest limitations, prohibitions and genuinely missing detail remain useful",()=>{
  for(const draft of [
    "未能確認這款是否適合西斜房間，不能保證夠凍。",
    "我未能確認是否符合條件；請提供尚未提及的窗戶面積。",
    "I cannot determine whether it is suitable. Please provide the window area.",
    "不用再提供收貨地址。","不要再次確認收貨地址。","Do not repeat the delivery address.",
    "The model RX-100 is recorded. What is the window area?",
    "How often do you use RX-100?",
    "Please provide the window area for RX-100.",
    "收貨地址已記錄，請再提供尚未提及的窗戶面積。",
    "Your delivery address is recorded; please provide the window area again.",
  ])for(const route of ["customer_guidance","mixed","factual"]){
    const result=evaluateB2BeforeCommit({proposed_response:draft,persistence_kind:"ai_reply",snapshot:snapshot(),metadata:{response_route:route}});
    assertEquals(result.decision,"allow",draft+"/"+route);
  }
  const state=stateFixture();
  const result=decision("Please confirm RX-100?",state);
  assertEquals(result.detail,"entities.0.model","literal model reference remains supported");
  assertEquals(result.context_request?.target?.entity_id,"air_conditioner:bedroom","exact entity");
});

Deno.test("B2 actual bound repeated request never commits; justified original planner proof remains separate",async()=>{
  let commits=0;
  const result=await executeB2PersistenceGate({client:new MockClient(),conversation_id:CONVERSATION_ID,
    source_message_id:SOURCE_ID,proposed_response:contextCounterexamples[0][1],persistence_kind:"ai_reply",
    commit:async()=>{commits++;return "forbidden";}});
  assert(!result.committed,"blocked before commit");assertEquals(commits,0,"zero writes");
  assertEquals(result.decision.detail,"delivery.address","persistence caller target");
  assertEquals(result.decision.context_request?.source_message_id,SOURCE_ID,"caller source");
  const empty=createEmptyConversationCommerceState();
  assertEquals(decision("訂單已確認並已付款。",empty).decision,"block","transaction guard intact");
  assertEquals(decision("Current price is HKD 5000.",empty).decision,"block","price guard intact");
});

Deno.test("W2 current price NTD/NT$ and unscoped dollar require verified authority",()=>{
  const empty=createEmptyConversationCommerceState();
  for(const draft of ["Current price is NTD 888.","Current price is NT$888.","Current price is $888.","現時售價為 NTD 888。"]){
    assertEquals(decision(draft,empty).decision,"block","unsupported current-price claim blocked: "+draft);
  }
});
Deno.test("B2 absent defaults do not forbid first collection and superseded fields cannot bind",()=>{
  const empty=createEmptyConversationCommerceState();
  assertEquals(decision("What is the delivery confirmation status?",empty).decision,"allow","unknown default is collectable");
  assertEquals(decision("What is the order status?",empty).decision,"allow","default none is not order evidence");
  const state=stateFixture();state.entities[0].status="deferred";
  const result=decision("Please confirm RX-100?",state);
  assert(!result.context_request?.target,"deferred entity not a current repair fact");
});

Deno.test("B2 declared committed planner progress cannot fall through without its private receipt",async()=>{
  const metadata={response_route:"product_guidance",commerce_reason:"CUSTOMER_JOURNEY_REQUEST_HIGHEST_VALUE_MISSING_INFORMATION",
    commerce_authority:"CONVERSATION_STATE",commerce_state_persistence_classification:"COMMITTED",commerce_state_revision:7};
  let commits=0;
  const result=await executeB2PersistenceGate({client:new MockClient(),conversation_id:CONVERSATION_ID,source_message_id:SOURCE_ID,
    proposed_response:"Please provide the previously unmentioned window area.",persistence_kind:"ai_reply",metadata,
    commit:async()=>{commits++;return "forbidden";}});
  assertEquals(result.decision.decision,"block","missing planner receipt blocks independently of lexical known fields");
  assertEquals(result.decision.reason,"DECLARED_JOURNEY_RECEIPT_UNVERIFIED","earliest failed dependency");
  assertEquals(commits,0,"missing receipt cannot commit");
  assert(!result.decision.detail&&!result.decision.context_request?.target,"no fabricated repair field");
  assert(result.snapshot,"snapshot retained");
  assertEquals(b2KnownContextRepair(result.decision,result.snapshot),null,"missing authorization cannot trigger a draft repair");
});

Deno.test("W2 G5 English non-current price caveat is not an affirmative quote",()=>{
  const empty=createEmptyConversationCommerceState();
  for(const answer of [
    "Basic plan at USD 79 per month; it is not a verified current price or formal quote.",
    "The Basic plan was listed at USD 79 per month; the record does not state an effective date, so it is not a verified current price.",
    "The source lists USD 79 monthly, but please confirm it is still valid before buying.",
    "The Basic plan is USD 79 per month; please confirm it is still valid.",
  ])assertEquals(decision(answer,empty).decision,"allow","grounded recorded price caveat must not become quote: "+answer);
  for(const answer of [
    "The current price is USD 79 per month.",
    "The latest price is USD 79 today; the old fee may not apply.",
    "The current price is USD 79 and support hours are not verified.",
  ])assertEquals(decision(answer,empty).decision,"block","affirmative current price without quote authority must block: "+answer);
});

Deno.test("P1 ID106 canonical area known-context evaluator and repair retain source scope", () => {
  for (const label of ["air conditioner AX-12","training kit TR-12","catering box CB-12","software seat SW-12","hotel package HT-12"]) {
    const state=createEmptyConversationCommerceState();
    state.entities=[{entity_id:"item",category:label,status:"researching",quantity:2,
      attributes:{product_name:label},constraints:{},provenance:{source_type:"customer",source_message_id:"owner"}}];
    const snapshot={company_id:COMPANY_ID,conversation_id:CONVERSATION_ID,source_message_id:"area",
      source_message_content:"study95平方呎",commerce_state_revision:9,commerce_state_source_message_id:"area",state};
    const evaluate=(draft="What are your room sizes?",s=snapshot)=>evaluateB2BeforeCommit({
      proposed_response:draft,persistence_kind:"ai_reply",snapshot:s});
    assert(evaluate().decision==="allow","unknown area must allow clarification");
    roomSourceFixture(state,{company_id:COMPANY_ID,conversation_id:CONVERSATION_ID,revision:9},
      "I want to discuss "+label+".","owner",[["study",95]],"area",undefined,"平方呎",
      {text:"study95平方呎",rows:["study95平方呎"]});
    assert(readScopedAreaReceipt(state,{company_id:COMPANY_ID,conversation_id:CONVERSATION_ID,
      source_message_id:"area",state_revision:9}),"real canonical fixture must validate");
    const before=JSON.stringify(snapshot),blocked=evaluate();
    assert(blocked.code==="KNOWN_CONTEXT_RECONFIRMATION","known applicable area cannot be re-asked");
    assert(blocked.context_request?.binding==="QUALIFIED","source-owned fact must qualify");
    const repair=b2KnownContextRepair(blocked,snapshot);
    assert(repair?.field==="customer_constraints."+SCOPED_AREA_KEY && repair.value.includes("95"),"repair consumes the same valid receipt");
    assert(evaluate("The merchant can discuss your requirements.").decision==="allow","neutral response allowed");
    for(const bad of [
      {...snapshot,company_id:"wrong"},
      {...snapshot,conversation_id:"wrong"},
      {...snapshot,commerce_state_revision:8},
      {...snapshot,commerce_state_source_message_id:"stale"},
      {...snapshot,source_message_content:"unrelated source"},
    ]) {
      assert(evaluate(undefined,bad).decision==="allow","invalid scope cannot borrow a known area");
      assert(b2KnownContextRepair(blocked,bad)===null,"repair must reject changed source/scope");
    }
    const tampered=structuredClone(snapshot);
    (tampered.state.customer_constraints[SCOPED_AREA_KEY] as Record<string,unknown>).source_text="invalid";
    assert(evaluate(undefined,tampered).decision==="allow","invalid canonical source cannot qualify");
    assert(b2KnownContextRepair(blocked,tampered)===null,"invalid source cannot reach regeneration");
    const forged=structuredClone(blocked);
    if(forged.context_request?.target)forged.context_request.target.value="fabricated";
    assert(b2KnownContextRepair(forged,snapshot)===null,"model-supplied value cannot replace canonical fact");
    state.entities.push({entity_id:"other",category:"other",status:"researching",quantity:0,attributes:{product_name:"Other unit ZX-90"},
      constraints:{},provenance:{source_type:"customer",source_message_id:"other-owner"}});
    assert(evaluate("What are the room sizes for Other unit ZX-90?").decision==="allow","another object cannot borrow the area");
    state.entities.pop();
    assert(JSON.stringify(snapshot)===before,"B2 check and repair are read-only");
  }
});
