import { createEmptyConversationCommerceState, type ConversationCommerceState } from "./commerce-state-contract.ts";
import { runCommerceStateRuntime, type CommerceRuntimeInput, type CommerceStateDbClient } from "./commerce-state-runtime-base.ts";
import type { CommerceSemanticFrame, CommerceCustomerFactEvidence } from "./commerce-semantic-frame.ts";

// Independent development regressions. The real canonical runtime/writer/readback
// execute against an in-memory storage seam. These are not handler, live-model,
// Hosted, RLS, formal holdout or UAT acceptance.
function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
function equal(actual: unknown, expected: unknown, label: string) {
  assert(JSON.stringify(actual) === JSON.stringify(expected),
    label + ": " + JSON.stringify({actual, expected}));
}
const scope = {company_id: "fact-evidence-company", conversation_id: "fact-evidence-conversation"};
const occurredAt = "2026-12-06T04:00:00.000Z";
const ambiguity = {is_ambiguous: false, reasons: [], clarification_question: null};
const capabilities = {
  requires_delivery: false, supports_pickup: false, requires_installation: false,
  requires_booking: false, requires_quote: false, requires_site_check: false,
  digital_fulfilment: false, recurring_billing: false, rental_return: false, customization: false,
};
type Fact = NonNullable<CommerceSemanticFrame["customer_facts"]>[number];
type Demand = NonNullable<CommerceSemanticFrame["demands"]>[number];
type Spec = {
  background?: string;
  requirement: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  facts?: Fact[];
  merchant?: string;
};
function demand(quote: string, refs: string[] = [], merchant = false): Demand {
  return {
    question: quote, source_quote: quote, subject_refs: refs,
    source_type: merchant ? "product" : "general",
    requested_facts: merchant ? ["price"] : [],
    constraints: {}, customer_correction: false, explicit_negations: [], ambiguity,
  };
}
function reading(spec: Spec): {text: string; frame: CommerceSemanticFrame} {
  const ref = "development-requested-item";
  const text = [spec.background, spec.requirement, spec.merchant].filter(Boolean).join(" ");
  return {text, frame: {
    version: "commerce-semantic-1.0.0", language: "en", operation: "ADD_ITEM",
    intent: spec.merchant ? "mixed_customer_and_merchant_facts" : "customer_requirement",
    topic: null,
    entities: [{
      entity_ref: ref, name: spec.name, kind: "physical_product", category_hint: null,
      sku: null, model: null, quantity: spec.quantity, unit: spec.unit,
      attributes: {}, constraints: {}, capabilities, confidence: .99,
    }],
    referents: [], customer_facts: spec.facts ?? [], requested_facts: [],
    customer_correction: false, additive: false, explicit_negations: [],
    transaction_state: "none", payment_state: "none", booking_state: "none", fulfillment_state: "none",
    ambiguity, confidence: .99,
    demands: [
      ...(spec.background ? [demand(spec.background)] : []),
      demand(spec.requirement, [ref]),
      ...(spec.merchant ? [demand(spec.merchant, [ref], true)] : []),
    ],
  }};
}
function proof(source: string, subject: string, predicate: string, value: string): CommerceCustomerFactEvidence {
  return {version: 1, status: "current", source_quote: source, subject_quote: subject,
    predicate_quote: predicate, value_quote: value};
}
function storage(corruptFactReadback = false) {
  const live = {
    state: createEmptyConversationCommerceState(), revision: 0, source: null as string | null,
    writes: 0, stateReads: 0, corruptReadbacks: 0,
    rows: new Map<string, {id: string; conversation_id: string; role: string; content: string; is_recalled: boolean}>(),
  };
  const db: CommerceStateDbClient = {
    from: (table: string) => ({select: () => ({eq: (_column: string, id: string) => ({
      maybeSingle: async () => {
        if (table === "conversations") return {data: {id: scope.conversation_id, company_id: scope.company_id}, error: null};
        if (table === "messages") return {data: live.rows.get(id) ?? null, error: null};
        live.stateReads++;
        if (!live.revision) return {data: null, error: null};
        const state = structuredClone(live.state);
        if (corruptFactReadback) {
          const rows = state.customer_constraints.customer_reported_facts as Record<string, {value: unknown}> | undefined;
          if (rows?.event_theme) {
            rows.event_theme.value = "corrupted-at-readback";
            live.corruptReadbacks++;
          }
        }
        return {data: {...scope, source_message_id: live.source, revision: live.revision, state}, error: null};
      },
    })})}),
    rpc: async (_name, params) => {
      live.writes++;
      if (params.p_company_id !== scope.company_id || params.p_conversation_id !== scope.conversation_id) {
        return {data: {result: "scope_mismatch"}, error: null};
      }
      if (params.p_expected_revision !== live.revision) return {data: {result: "revision_conflict"}, error: null};
      live.state = structuredClone(params.p_state as ConversationCommerceState);
      live.revision++;
      live.source = String(params.p_source_message_id);
      return {data: {result: "success", applied_revision: live.revision}, error: null};
    },
  };
  async function run(turn: {text: string; frame: CommerceSemanticFrame}, id: string) {
    const language = turn.frame.language;
    assert(language === "en" || language === "zh-TW" || language === "zh-CN", "fixture uses a canonical runtime language");
    const input: CommerceRuntimeInput = {
      ...scope, source_message_id: id, text: turn.text, language, occurred_at: occurredAt,
      semantic_frame: turn.frame, history: [...live.rows.values()].map(row => ({...row, role: "visitor"})),
    };
    live.rows.set(id, {id, conversation_id: scope.conversation_id, role: "visitor", content: turn.text, is_recalled: false});
    return await runCommerceStateRuntime(db, input);
  }
  return {live, run};
}
function facts(state: ConversationCommerceState): Record<string, {value: unknown; provenance: Record<string, unknown>}> {
  const value = state.customer_constraints.customer_reported_facts;
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, {value: unknown; provenance: Record<string, unknown>}> : {};
}
function assertFact(state: ConversationCommerceState, key: string, value: unknown, source: string) {
  const rows = facts(state);
  equal(Object.keys(rows).sort(), [key], "exact persisted fact keys");
  equal(rows[key]?.value, value, "exact typed persisted fact value");
  equal(rows[key]?.provenance.source_type, "customer", "server customer provenance");
  equal(rows[key]?.provenance.source_message_id, source, "actual source provenance");
  equal(rows[key]?.provenance.recorded_at, occurredAt, "actual occurrence provenance");
}
function assertItem(state: ConversationCommerceState, name: string, quantity: number | null, unit: string | null, source: string) {
  equal(state.entities.length, 1, "exact one admitted requirement");
  const entity = state.entities[0];
  equal(entity.attributes.product_name, name, "canonical product name attribute");
  equal(entity.quantity, quantity, "known quantity or explicit null");
  assert(unit === null ? entity.attributes.unit == null : entity.attributes.unit === unit,
    "canonical unit must be source-proved: " + JSON.stringify(entity));
  equal(entity.provenance.source_message_id, source, "entity source provenance");
  if (quantity === null) assert(!entity.quantity_evidence, "name-only requirement has no invented count evidence");
}
const themeSource = "Our fundraiser theme is coral.";
function themeTurn(withEvidence: boolean, spec: Partial<Spec> = {}) {
  const fact: Fact = {key: "event_theme", value: "coral"};
  if (withEvidence) fact.evidence = proof(themeSource, "Our fundraiser", "theme", "coral");
  return reading({
    background: themeSource, requirement: "I need 4 packs of sketchbooks.",
    name: "sketchbooks", quantity: 4, unit: "packs", facts: [fact], ...spec,
  });
}
for (const sample of [
  {background:"I am left-handed.",key:"handedness",value:"left-handed",subject:"I",predicate:"am"},
  {background:"I am ambidextrous.",key:"handedness",value:"ambidextrous",subject:"I",predicate:"am"},
  {background:"My stall opens on 14 March.",key:"stall_opening_date",value:"14 March",subject:"My stall",predicate:"opens on"},
  {background:"Our studio starts at 18:30.",key:"studio_start_time",value:"18:30",subject:"Our studio",predicate:"starts at"},
]) for (const annotated of [false,true]) {
  Deno.test("Reading fact evidence runtime: supported implicit relation retains writer behavior " +
    sample.key + " " + sample.value + " annotated=" + annotated, async () => {
    const fixture=storage(),source="implicit-"+sample.key+"-"+annotated;
    const fact:Fact={key:sample.key,value:sample.value};
    if(annotated)fact.evidence=proof(sample.background,sample.subject,sample.predicate,sample.value);
    const turn=reading({background:sample.background,requirement:"I need 2 sets of sketch pads.",
      name:"sketch pads",quantity:2,unit:"sets",facts:[fact]});
    const out=await fixture.run(turn,source);
    equal(out?.reason,"reading_add_requirements_committed","truthful optional metadata preserves a supported fact");
    equal(fixture.live.writes,1,"one canonical write");equal(fixture.live.revision,1,"one applied revision");
    assert(fixture.live.stateReads>=2,"actual readback");
    assertFact(fixture.live.state,sample.key,sample.value,source);assertItem(fixture.live.state,"sketch pads",2,"sets",source);
    assert(out?.reply?.includes(sample.value),"required implicit fact must be echoed after readback");
  });
}
for (const outside of ["attributes", "no-entity"] as const) {
  Deno.test("Reading fact evidence runtime: alternate writer cannot accept " + outside, async () => {
    const fixture=storage(),turn=themeTurn(true);
    turn.frame.customer_facts![0].value="invented-gold";
    if(outside==="attributes")turn.frame.entities[0].attributes={description:"sketchbooks"};
    else turn.frame.entities=[];
    const out=await fixture.run(turn,"outside-proof-plan-"+outside);
    equal(fixture.live.writes,0,"evidence outside the shared proof plan cannot reach any writer");
    equal(fixture.live.revision,0,"no application revision");
    equal(out?.persist_result,"read_only","unsupported evidence stays read-only");
    assert(!out?.source_owned_add_context_facts?.length,"no fact export to Memory");
    assert(!out?.reply?.includes("invented-gold"),"no fabricated value echo");
  });
}
for (const withEvidence of [true, false]) {
  Deno.test("Reading fact evidence runtime: current owned theme persists and echoes " +
    (withEvidence ? "with evidence" : "without optional evidence"), async () => {
    const fixture = storage(), source = withEvidence ? "theme-evidence-source" : "theme-legacy-source";
    const out = await fixture.run(themeTurn(withEvidence), source);
    assert(out, "runtime outcome required");
    equal(out.reason, "reading_add_requirements_committed", "confirmed legal ADD");
    equal(out.route, "commerce_state_answer", "no merchant KB diversion");
    equal(out.persist_result, "success", "successful canonical write and readback");
    equal(fixture.live.writes, 1, "single canonical CAS request");
    equal(fixture.live.revision, 1, "single applied revision");
    assert(fixture.live.stateReads >= 2, "independent state readback occurred");
    assertFact(fixture.live.state, "event_theme", "coral", source);
    assertItem(fixture.live.state, "sketchbooks", 4, "packs", source);
    equal(out.source_owned_add_context_facts, [{key: "event_theme", value: "coral"}], "readback fact projection");
    assert(out.reply?.includes("coral"), "required fact echoed after readback");
    assert(!out.reply?.includes("not recorded"), "proven required fact cannot be downgraded to neutral partial");
  });
}

Deno.test("Reading fact evidence runtime: harmless thanks records requirement without fact or KB", async () => {
  const fixture = storage(), source = "courtesy-source";
  const out = await fixture.run(reading({
    background: "Thank you.", requirement: "I need 2 boxes of ribbons.",
    name: "ribbons", quantity: 2, unit: "boxes",
  }), source);
  assert(out, "runtime outcome required");
  equal(out.reason, "reading_add_requirements_committed", "courtesy must not block confirmation");
  equal(out.route, "commerce_state_answer", "courtesy must not trigger KB");
  equal(fixture.live.writes, 1, "single canonical write");
  equal(fixture.live.revision, 1, "single applied revision");
  equal(facts(fixture.live.state), {}, "no invented courtesy fact");
  assertItem(fixture.live.state, "ribbons", 2, "boxes", source);
  assert(out.reply && !/clarify|not recorded/i.test(out.reply), "harmless courtesy needs no clarification");
});

Deno.test("Reading fact evidence runtime: name-only requirement keeps null count and unit alongside current context", async () => {
  const fixture = storage(), source = "name-only-theme-source";
  const out = await fixture.run(themeTurn(true, {
    requirement: "I need table signs.", name: "table signs", quantity: null, unit: null,
  }), source);
  assert(out, "runtime outcome required");
  equal(out.reason, "reading_add_requirements_committed", "name-only confirmation");
  equal(fixture.live.writes, 1, "single canonical write");
  assertItem(fixture.live.state, "table signs", null, null, source);
  assertFact(fixture.live.state, "event_theme", "coral", source);
  assert(out.reply?.includes("coral"), "name-only context fact still required");
});

for (const withEvidence of [true, false]) {
  Deno.test("Reading fact evidence runtime: numeric background does not become name-only item quantity " +
    (withEvidence ? "with evidence" : "without optional evidence"), async () => {
    const fixture = storage(), source = withEvidence ? "name-count-evidence" : "name-count-legacy";
    const background = "Our group has 12 guests.";
    const fact: Fact = {key: "group_guest_count", value: 12};
    if (withEvidence) fact.evidence = proof(background, "Our group", "guests", "12");
    const out = await fixture.run(reading({
      background, requirement: "Please add name badges.", name: "name badges",
      quantity: null, unit: null, facts: [fact],
    }), source);
    assert(out, "runtime outcome required");
    equal(out.reason, "reading_add_requirements_committed", "separate name-only requirement accepted");
    equal(fixture.live.writes, 1, "single canonical write");
    equal(fixture.live.revision, 1, "single applied revision");
    assertItem(fixture.live.state, "name badges", null, null, source);
    assertFact(fixture.live.state, "group_guest_count", 12, source);
    equal(Object.keys(facts(fixture.live.state)).sort(), ["group_guest_count"], "no invented party size or other fact");
    equal(out.source_owned_add_context_facts, [{key: "group_guest_count", value: 12}], "numeric fact remains correctly owned");
    assert(out.reply?.includes("12"), "known group guest count echoed");
  });
}

Deno.test("Reading fact evidence runtime: absent frame unit uses only actual source count unit", async () => {
  const fixture = storage(), source = "literal-count-unit-source";
  const out = await fixture.run(reading({
    requirement: "I need 6 notebooks.", name: "notebooks", quantity: 6, unit: null,
  }), source);
  assert(out, "runtime outcome required");
  equal(out.reason, "reading_add_requirements_committed", "actual noun count accepted");
  equal(fixture.live.writes, 1, "single canonical write");
  equal(fixture.live.revision, 1, "single applied revision");
  assertItem(fixture.live.state, "notebooks", 6, "notebooks", source);
  equal(fixture.live.state.entities[0].quantity_evidence?.unit, "notebooks", "unit has source evidence");
  const token = fixture.live.state.entities[0].quantity_evidence?.token;
  // The existing literal quantity contract binds the full number+unit surface.
  equal(token?.text, "6 notebooks", "complete source quantity and unit token");
  equal(token?.value, 6, "literal token retains its numeric value");
  assert(token && "I need 6 notebooks.".slice(token.start, token.end) === token.text,
    "quantity evidence offsets identify the exact original number+unit span");
  equal(facts(fixture.live.state), {}, "item count is not an invented customer fact");
});

function assertNoCurrentPromotion(
  fixture: ReturnType<typeof storage>,
  out: Awaited<ReturnType<ReturnType<typeof storage>["run"]>>,
  label: string,
) {
  equal(facts(fixture.live.state), {}, label + ": no canonical fact promotion");
  assert(out?.reason !== "reading_add_requirements_committed", label + ": no committed-success ACK");
  assert(!out?.source_owned_add_context_facts?.length, label + ": no downstream admitted-fact projection");
  assert(!out?.reply?.startsWith("I've noted your requirements:"), label + ": no success template");
}

Deno.test("Reading fact evidence runtime: adjective cannot be guessed as the missing item unit", async () => {
  const fixture = storage();
  const out = await fixture.run(reading({
    requirement: "I need 6 red notebooks.", name: "notebooks", quantity: 6, unit: null,
  }), "adjective-unit-source");
  assertNoCurrentPromotion(fixture, out, "unrepresented adjective");
  equal(fixture.live.writes, 0, "malformed frame is not admitted through a guessed unit");
  equal(fixture.live.revision, 0, "no false quantity revision");
  assert(!fixture.live.state.entities.some(entity => entity.attributes.unit === "red"), "adjective is never a unit");
});

Deno.test("Reading fact evidence runtime: exact numeric span cannot authorize a wrong semantic owner or key", async () => {
  const fixture = storage(), background = "The hall has 14 windows.";
  const out = await fixture.run(reading({
    background, requirement: "I need 2 boxes of pens.", name: "pens", quantity: 2, unit: "boxes",
    facts: [{key: "party_size", value: 14, evidence: proof(background, "The hall", "windows", "14")}],
  }), "wrong-owner-key-source");
  assertNoCurrentPromotion(fixture, out, "window count is not party size");
  equal(fixture.live.writes, 0, "wrong-owner evidence does not authorize the combined frame");
  equal(fixture.live.revision, 0, "no malformed fact revision");
});

for (const [kind, background] of [
  ["negated", "Our fundraiser theme is not coral."],
  ["former", "Our fundraiser theme was coral last season."],
  ["hypothetical", "Our fundraiser theme could be coral."],
] as const) {
  Deno.test("Reading fact evidence runtime: " + kind + " source is not authorized by a model current label", async () => {
    const fixture = storage();
    const out = await fixture.run(reading({
      background, requirement: "I need 4 packs of sketchbooks.",
      name: "sketchbooks", quantity: 4, unit: "packs",
      facts: [{key: "event_theme", value: "coral",
        evidence: proof(background, "Our fundraiser", "theme", "coral")}],
    }), kind + "-mislabelled-current-source");
    assertNoCurrentPromotion(fixture, out, kind + " current-label contradiction");
    equal(fixture.live.writes, 0, "invalid current evidence cannot silently fall back to a wider write path");
    equal(fixture.live.revision, 0, "contradictory evidence has no new state revision");
  });
}

Deno.test("Reading fact evidence runtime: corrupt fact readback prevents success acknowledgement and fact export", async () => {
  const fixture = storage(true), source = "corrupt-fact-readback-source";
  const out = await fixture.run(themeTurn(true), source);
  equal(fixture.live.writes, 1, "one real canonical write occurred before the readback fault");
  equal(fixture.live.revision, 1, "no compensating or second write");
  assert(fixture.live.corruptReadbacks > 0, "fault was actually injected into postcommit readback");
  assertFact(fixture.live.state, "event_theme", "coral", source);
  assert(out?.reason !== "reading_add_requirements_committed", "corrupt readback cannot return committed-success ACK");
  assert(!out?.reply?.startsWith("I've noted your requirements:"), "no success reply before exact readback");
  assert(!out?.source_owned_add_context_facts?.length, "unverified readback cannot feed Memory or Summary");
});

Deno.test("Reading fact evidence runtime: mixed context preserves exact merchant question and KB route", async () => {
  const fixture = storage(), source = "mixed-context-merchant-source";
  const merchant = "What is the current price of sketchbooks?";
  const out = await fixture.run(themeTurn(true, {merchant}), source);
  assert(out, "runtime outcome required");
  equal(fixture.live.writes, 1, "single customer-state application before merchant processing");
  equal(fixture.live.revision, 1, "single applied revision");
  assertFact(fixture.live.state, "event_theme", "coral", source);
  assertItem(fixture.live.state, "sketchbooks", 4, "packs", source);
  equal(out.reason, "reading_add_context_mixed_committed", "mixed write is explicitly retained");
  equal(out.route, "commerce_kb_required", "merchant lookup remains required");
  equal(out.authority, "CURRENT_KB_REQUIRED", "customer fact cannot answer merchant price");
  equal(out.reply, null, "runtime does not substitute a pure customer ACK for the handler's merchant answer");
  equal(out.source_owned_add_merchant_quotes, [merchant], "exact merchant demand reaches handler");
  equal(out.source_owned_add_context_facts, [{key: "event_theme", value: "coral"}], "only readback customer fact exported");
  // Actual KB request/response, Memory and delivery are separately asserted by
  // handler suites; this runtime-only test does not claim those effects ran.
});

Deno.test("Reading fact evidence runtime: natural Cantonese owned theme and Chinese count retain exact source facts", async () => {
  const fixture = storage(), source = "cantonese-theme-source";
  const background = "我哋今次義賣活動嘅主題係星空。";
  const turn = reading({
    background, requirement: "我想要三盒彩色筆。", name: "彩色筆", quantity: 3, unit: "盒",
    facts: [{key: "event_theme", value: "星空",
      evidence: proof(background, "我哋今次義賣活動", "主題", "星空")}],
  });
  turn.frame.language = "zh-TW";
  const out = await fixture.run(turn, source);
  assert(out, "runtime outcome required");
  equal(out.reason, "reading_add_requirements_committed", "clear Cantonese ownership and relation");
  equal(out.route, "commerce_state_answer", "known customer context requires no merchant lookup");
  equal(fixture.live.writes, 1, "single canonical write");
  equal(fixture.live.revision, 1, "single applied revision");
  assertFact(fixture.live.state, "event_theme", "星空", source);
  assertItem(fixture.live.state, "彩色筆", 3, "盒", source);
  equal(out.source_owned_add_context_facts, [{key: "event_theme", value: "星空"}], "readback typed context");
  assert(out.reply?.includes("星空"), "the required customer fact is echoed in the reply");
});

Deno.test("Reading fact evidence runtime: compound source independently owns two facts through individual evidence clauses", async () => {
  const fixture = storage(), source = "compound-two-facts-source";
  const first = "Our workshop theme is coral";
  const second = "our group has 12 guests.";
  const turn = reading({
    background: first + " and " + second,
    requirement: "I need 4 packs of sketchbooks.",
    name: "sketchbooks", quantity: 4, unit: "packs",
    facts: [
      {key: "event_theme", value: "coral", evidence: proof(first, "Our workshop", "theme", "coral")},
      {key: "group_guest_count", value: 12, evidence: proof(second, "our group", "guests", "12")},
    ],
  });
  const out = await fixture.run(turn, source);
  assert(out, "runtime outcome required");
  equal(out.reason, "reading_add_requirements_committed", "each current relation is separately proved");
  equal(out.route, "commerce_state_answer", "compound customer context needs no merchant KB");
  equal(fixture.live.writes, 1, "one atomic canonical write for both facts and requirement");
  equal(fixture.live.revision, 1, "one applied revision for the full plan");
  const rows = facts(fixture.live.state);
  equal(Object.keys(rows).sort(), ["event_theme", "group_guest_count"], "exact compound fact keys");
  equal(rows.event_theme?.value, "coral", "theme remains a native string");
  equal(rows.group_guest_count?.value, 12, "group guest count remains a native number");
  for (const key of ["event_theme", "group_guest_count"]) {
    equal(rows[key]?.provenance.source_type, "customer", key + " customer provenance");
    equal(rows[key]?.provenance.source_message_id, source, key + " source provenance");
    equal(rows[key]?.provenance.recorded_at, occurredAt, key + " actual occurrence provenance");
  }
  assertItem(fixture.live.state, "sketchbooks", 4, "packs", source);
  equal(out.source_owned_add_context_facts?.slice().sort((a, b) => a.key.localeCompare(b.key)),
    [{key: "event_theme", value: "coral"}, {key: "group_guest_count", value: 12}],
    "complete independent readback projection");
  assert(out.reply?.includes("coral") && out.reply.includes("12"), "both required facts are echoed");
  assert(!out.reply?.includes("not recorded"), "neither proved compound fact is downgraded");
});

// ---------------------------------------------------------------------------
// G1 registry route / F1-F5 successor regressions (development, not acceptance).
// ---------------------------------------------------------------------------
type RegistryFact = {key: string; value: string | number; subject: string; predicate: string; quote: string};
function registryTurn(background: string, list: RegistryFact[], withEvidence = true, zh = false) {
  const turn = reading({
    background, requirement: zh ? "我想要五包手帶。" : "I need 5 packs of wristbands.",
    name: zh ? "手帶" : "wristbands", quantity: 5, unit: zh ? "包" : "packs",
    facts: list.map((x): Fact => withEvidence
      ? {key: x.key, value: x.value, evidence: proof(background, x.subject, x.predicate, x.quote)}
      : {key: x.key, value: x.value}),
  });
  if (zh) turn.frame.language = "zh-TW";
  return turn;
}
function assertSeparated(fixture: ReturnType<typeof storage>, out: Awaited<ReturnType<ReturnType<typeof storage>["run"]>>,
  source: string, forbidden: string[], label: string) {
  assert(out, label + ": runtime outcome required");
  equal(facts(fixture.live.state), {}, label + ": unproved fact is not stored");
  equal(out.route, "commerce_state_answer", label + ": no KB route");
  equal(fixture.live.writes, 1, label + ": only the independently proved requirement is written");
  assertItem(fixture.live.state, "wristbands", 5, "packs", source);
  assert(!out.source_owned_add_context_facts?.length, label + ": no admitted-fact projection");
  assert(out.reply && /not recorded the remaining detail/i.test(out.reply), label + ": truthful targeted clarification");
  for (const word of forbidden) assert(!out.reply.includes(word), label + ": unproved value is not echoed as recorded: " + word);
}

for (const sample of [
  {id: "owned place floor", background: "My studio is on the third floor.",
    fact: {key: "studio_floor", value: "third floor", subject: "My studio", predicate: "is on", quote: "third floor"}},
  {id: "classification", background: "My bike is a tandem.",
    fact: {key: "bike_type", value: "tandem", subject: "My bike", predicate: "is", quote: "tandem"}},
  {id: "full possessor chain", background: "My neighbour's theme is coral.",
    fact: {key: "neighbour_theme", value: "coral", subject: "My neighbour's theme", predicate: "is", quote: "coral"}},
  {id: "typed colour of owned item", background: "My jacket is blue.",
    fact: {key: "jacket_colour", value: "blue", subject: "My jacket", predicate: "is", quote: "blue"}},
]) Deno.test("G1 registry runtime: " + sample.id + " is stored, read back and echoed", async () => {
  const fixture = storage(), source = "registry-" + sample.id.replace(/ /g, "-");
  const out = await fixture.run(registryTurn(sample.background, [sample.fact]), source);
  assert(out, "runtime outcome required");
  equal(out.reason, "reading_add_requirements_committed", "registry relation admits the complete turn");
  equal(out.route, "commerce_state_answer", "no KB for customer context");
  equal(fixture.live.writes, 1, "single canonical write");
  assertFact(fixture.live.state, sample.fact.key, sample.fact.value, source);
  assertItem(fixture.live.state, "wristbands", 5, "packs", source);
  equal(out.source_owned_add_context_facts, [{key: sample.fact.key, value: sample.fact.value}], "typed readback projection");
  assert(out.reply?.includes(String(sample.fact.value)), "required fact echoed");
  assert(!/not recorded/i.test(out.reply ?? ""), "no downgrade of a proved fact");
});

Deno.test("G1 registry runtime: Chinese shared-owner clause proves each fact from its own conjunct", async () => {
  const fixture = storage(), source = "registry-zh-compound";
  const background = "我星期四下晝四點嚟攞，預算上限係900蚊。";
  const out = await fixture.run(registryTurn(background, [
    {key: "pickup_day", value: "星期四", subject: "我", predicate: "嚟攞", quote: "星期四"},
    {key: "pickup_time", value: "下晝四點", subject: "我", predicate: "嚟攞", quote: "下晝四點"},
    {key: "budget_cap", value: "900蚊", subject: "預算上限", predicate: "係", quote: "900蚊"},
  ], true, true), source);
  assert(out, "runtime outcome required");
  equal(out.reason, "reading_add_requirements_committed", "three local relations");
  const stored = facts(fixture.live.state);
  equal(Object.keys(stored).sort(), ["budget_cap", "pickup_day", "pickup_time"], "exactly the three proposed keys");
  equal([stored.pickup_day.value, stored.pickup_time.value, stored.budget_cap.value], ["星期四", "下晝四點", "900蚊"], "exact values");
  for (const fact of Object.values(stored)) equal([fact.provenance.source_type, fact.provenance.source_message_id],
    ["customer", source], "customer provenance on the current message");
  equal(fixture.live.writes, 1, "single canonical write");
});

for (const sample of [
  {id: "C02 approximation has no approved value representation", background: "Our budget is approximately 5000.", forbidden: [],
    fact: {key: "budget", value: 5000, subject: "Our budget", predicate: "is", quote: "5000"}},
  {id: "unknown relation stays unproven", background: "My garden slopes steeply.", forbidden: [],
    fact: {key: "garden_gradient", value: "steeply", subject: "My garden", predicate: "slopes", quote: "steeply"}},
]) Deno.test("F1-F4 runtime: " + sample.id + " -> requirement only, targeted clarification, no fact", async () => {
  const fixture = storage(), source = "separated-" + sample.id.slice(0, 3);
  const out = await fixture.run(registryTurn(sample.background, [sample.fact]), source);
  assertSeparated(fixture, out, source, sample.forbidden, sample.id);
});

for (const sample of [
  {id: "C01 key names a different owned thing", background: "My jacket is blue.",
    fact: {key: "hair_color", value: "blue", subject: "My jacket", predicate: "is", quote: "blue"}},
  {id: "C03 inner possessor missing from key", background: "My neighbour's theme is coral.",
    fact: {key: "theme", value: "coral", subject: "My neighbour's theme", predicate: "is", quote: "coral"}},
  {id: "role spans exchanged", background: "Our group has 14 people.",
    fact: {key: "group_size", value: 14, subject: "Our group", predicate: "Our", quote: "14"}},
]) Deno.test("F2 mismatch runtime: " + sample.id + " keeps the original complete rejection", async () => {
  const fixture = storage();
  const out = await fixture.run(registryTurn(sample.background, [sample.fact]), "mismatch-source");
  assertNoCurrentPromotion(fixture, out, sample.id);
  equal(fixture.live.writes, 0, "an understood relation that contradicts the proposal authorises nothing");
  equal(fixture.live.revision, 0, "no revision");
});

for (const sample of [
  {id: "C04 financial balance", background: "My invoice balance is zero.",
    fact: {key: "outstanding_balance", value: 0, subject: "My invoice balance", predicate: "is", quote: "zero"}},
  {id: "protected key over a harmless clause", background: "My jacket is blue.",
    fact: {key: "order_status", value: "blue", subject: "My jacket", predicate: "is", quote: "blue"}},
  {id: "deposit amount", background: "My deposit is 500.",
    fact: {key: "deposit", value: 500, subject: "My deposit", predicate: "is", quote: "500"}},
]) Deno.test("F2 protected runtime: " + sample.id + " is never written from a customer clause", async () => {
  const fixture = storage();
  const out = await fixture.run(registryTurn(sample.background, [sample.fact]), "protected-source");
  equal(facts(fixture.live.state), {}, "no protected or mis-keyed fact");
  assert(!out?.source_owned_add_context_facts?.length, "no admitted-fact projection");
  assert(!Object.keys(facts(fixture.live.state)).some(k => /balance|order|deposit/.test(k)), "no protected key in state");
});

Deno.test("F2 runtime: two facts cannot exchange values across coordinated relations", async () => {
  const fixture = storage(), background = "My theme is coral and our colour is blue.";
  const out = await fixture.run(registryTurn(background, [
    {key: "theme", value: "blue", subject: "My", predicate: "theme is", quote: "blue"},
    {key: "colour", value: "coral", subject: "our", predicate: "colour is", quote: "coral"},
  ]), "swap-source");
  equal(facts(fixture.live.state), {}, "swapped values are never stored");
  assert(!out?.source_owned_add_context_facts?.length, "no admitted-fact projection");
  const straight = storage(), source = "swap-straight-source";
  const ok = await straight.run(registryTurn(background, [
    {key: "theme", value: "coral", subject: "My", predicate: "theme is", quote: "coral"},
    {key: "colour", value: "blue", subject: "our", predicate: "colour is", quote: "blue"},
  ]), source);
  equal(ok?.reason, "reading_add_requirements_committed", "each value with its own relation is admitted");
  const stored = facts(straight.live.state);
  equal(Object.keys(stored).sort(), ["colour", "theme"], "exactly the two proposed keys");
  equal([stored.theme.value, stored.colour.value], ["coral", "blue"], "each value stays with its own relation");
});

Deno.test("F2 runtime: an omitted coordinated action is never covered by a proved neighbour relation", async () => {
  const fixture = storage(), background = "My garden faces south and throw in a sprinkler too.";
  const out = await fixture.run(registryTurn(background, [
    {key: "garden_aspect", value: "south", subject: "My garden", predicate: "faces", quote: "south"}]), "omitted-action");
  equal(facts(fixture.live.state), {}, "incomplete clause stores no fact");
  assert(!(out?.reply ?? "").startsWith("I've noted your requirements:") || /not recorded/i.test(out?.reply ?? ""),
    "never a silent complete acknowledgement");
});

for (const remark of ["Hope you're having a good day.", "Thanks in advance.", "Sorry to bother you."])
  Deno.test("F5 runtime: positively typed courtesy needs no KB or clarification: " + remark, async () => {
    const fixture = storage(), source = "f5-courtesy";
    const out = await fixture.run(reading({background: remark, requirement: "I need 2 boxes of ribbons.",
      name: "ribbons", quantity: 2, unit: "boxes"}), source);
    assert(out, "runtime outcome required");
    equal(out.reason, "reading_add_requirements_committed", "courtesy does not block confirmation");
    equal(out.route, "commerce_state_answer", "no KB");
    equal(facts(fixture.live.state), {}, "no invented fact");
    assertItem(fixture.live.state, "ribbons", 2, "boxes", source);
    assert(out.reply && !/clarify|not recorded/i.test(out.reply), "no needless clarification");
  });

Deno.test("F5 runtime: hypothetical customer-only evidence asks for the detail and never reaches a KB route", async () => {
  const fixture = storage(), background = "If our group had 14 people we would come Saturday.";
  const out = await fixture.run(registryTurn(background, [
    {key: "group_size", value: 14, subject: "our group", predicate: "had", quote: "14"}]), "f5-hypothetical");
  assert(out, "runtime outcome required");
  equal(out.route, "commerce_state_answer", "customer-only unresolved context is not a KB lookup");
  equal(out.persist_result, "read_only", "nothing is written");
  equal(facts(fixture.live.state), {}, "no hypothetical promotion");
  equal(fixture.live.writes, 0, "no write");
  assert(!(out.reply ?? "").includes("Saturday") && !(out.reply ?? "").includes("14"), "no hypothetical echo");
});

// ---------------------------------------------------------------------------
// Canonical proof repair: actual runtime, both routes, same final outcome.
// ---------------------------------------------------------------------------
for (const sample of [
  {id: "only loses the operator", background: "Our budget is only 5000.", separated: true,
    fact: {key: "budget", value: 5000, subject: "Our budget", predicate: "is", quote: "5000"}},
  {id: "budget is not a ceiling", background: "Our budget is 5000.", separated: false,
    fact: {key: "budget_limit", value: 5000, subject: "Our budget", predicate: "is", quote: "5000"}},
  {id: "guests are not the party size", background: "We have 30 guests.", separated: false,
    fact: {key: "party_size", value: 30, subject: "We", predicate: "have", quote: "30"}},
  {id: "mass unit is not a width", background: "My desk is 4 kg wide.", separated: false,
    fact: {key: "desk_width", value: "4 kg", subject: "My desk", predicate: "is", quote: "4 kg"}},
  {id: "invalid calendar date", background: "I will pick up on 2026-99-99.", separated: false,
    fact: {key: "pickup_date", value: "2026-99-99", subject: "I", predicate: "will pick up on", quote: "2026-99-99"}},
  {id: "invalid clock time", background: "I will pick up at 99:99.", separated: false,
    fact: {key: "pickup_time", value: "99:99", subject: "I", predicate: "will pick up at", quote: "99:99"}},
  {id: "owned noun chain dropped", background: "Our workshop has 12 trainees.", separated: false,
    fact: {key: "trainee_count", value: 12, subject: "Our workshop", predicate: "has", quote: "12"}},
  {id: "ungrounded key over a usage relation", background: "I use well water.", separated: true,
    fact: {key: "hair_color", value: "well water", subject: "I", predicate: "use", quote: "well water"}},
]) for (const withEvidence of [true, false])
  Deno.test("canonical proof runtime: " + sample.id + " is never stored " + (withEvidence ? "with" : "without") + " evidence", async () => {
    const fixture = storage(), source = "canonical-negative";
    const out = await fixture.run(registryTurn(sample.background, [sample.fact], withEvidence), source);
    assert(out, "runtime outcome required");
    equal(facts(fixture.live.state), {}, "no canonical fact");
    assert(!out.source_owned_add_context_facts?.length, "no admitted-fact projection");
    equal(out.route, "commerce_state_answer", "no KB route");
    assert(!/You also mentioned/i.test(out.reply ?? ""), "nothing echoed as recorded");
    assert(!/measurement or quantity/i.test(out.reply ?? ""), "no quantity prompt for a background detail");
    if (sample.separated) assertSeparated(fixture, out, source, [], sample.id);
    else {
      equal(fixture.live.writes, 0, "an understood contradiction authorises nothing");
      assert(/could not confirm one of the details/i.test(out.reply ?? ""), "truthful request to restate that detail");
    }
  });

for (const sample of [
  {background: "Our budget is exactly 5000.", fact: {key: "budget", value: 5000, subject: "Our budget", predicate: "is", quote: "5000"}},
  {background: "Our budget limit is 5000.", fact: {key: "budget_limit", value: 5000, subject: "Our budget limit", predicate: "is", quote: "5000"}},
  {background: "We have 30 guests.", fact: {key: "guest_count", value: 30, subject: "We", predicate: "guests", quote: "30"}},
  {background: "My desk is 120 cm wide.", fact: {key: "desk_width", value: "120 cm", subject: "My desk", predicate: "wide", quote: "120 cm"}},
  {background: "I will pick up on 2026-12-09.", fact: {key: "pickup_date", value: "2026-12-09", subject: "I", predicate: "will pick up on", quote: "2026-12-09"}},
  {background: "I will pick up at 16:30.", fact: {key: "pickup_time", value: "16:30", subject: "I", predicate: "will pick up at", quote: "16:30"}},
  {background: "Our workshop has 12 trainees.", fact: {key: "workshop_trainee_count", value: 12, subject: "Our workshop", predicate: "has", quote: "12"}},
  {background: "I use well water.", fact: {key: "water_source", value: "well water", subject: "I", predicate: "use", quote: "well water"}},
]) for (const withEvidence of [true, false])
  Deno.test("canonical proof runtime: true relation " + sample.fact.key + " is stored identically " + (withEvidence ? "with" : "without") + " evidence", async () => {
    const fixture = storage(), source = "canonical-positive";
    const out = await fixture.run(registryTurn(sample.background, [sample.fact], withEvidence), source);
    assert(out, "runtime outcome required");
    equal(out.reason, "reading_add_requirements_committed", "complete turn admitted");
    equal(fixture.live.writes, 1, "single canonical write");
    assertFact(fixture.live.state, sample.fact.key, sample.fact.value, source);
    assertItem(fixture.live.state, "wristbands", 5, "packs", source);
    equal(out.source_owned_add_context_facts, [{key: sample.fact.key, value: sample.fact.value}], "typed readback projection");
    assert(!/not recorded/i.test(out.reply ?? ""), "no downgrade");
  });

Deno.test("F4 runtime: separation needs the model's own separate demand, not the absence of a keyword", async () => {
  const fixture = storage(), background = "My garden slopes steeply.";
  const turn = registryTurn(background, [{key: "garden_gradient", value: "steeply", subject: "My garden", predicate: "slopes", quote: "steeply"}]);
  // The same unresolved clause attached to the requested entity is not separable.
  turn.frame.demands![0].subject_refs = [turn.frame.entities[0].entity_ref];
  const out = await fixture.run(turn, "not-separate");
  equal(facts(fixture.live.state), {}, "no fact");
  equal(fixture.live.writes, 0, "no partial commit without a positively separate demand");
  for (const reference of ["My garden slopes steeply too.", "My garden needs them shaded."]) {
    const other = storage();
    const result = await other.run(registryTurn(reference, [{key: "garden_gradient", value: reference.includes("steeply") ? "steeply" : "shaded",
      subject: "My garden", predicate: reference.includes("steeply") ? "slopes" : "needs", quote: reference.includes("steeply") ? "steeply" : "shaded"}]), "reference");
    equal(facts(other.live.state), {}, "no fact");
    equal(other.live.writes, 0, "a clause that refers into the requirement is never separated: " + reference);
    assert(!(result?.reply ?? "").startsWith("I've noted your requirements:"), "no acknowledgement");
  }
});
