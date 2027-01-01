/** Additive development regressions: local contracts, not model or heldout acceptance. */
import {
  bindCustomerFactEvidence,
  COMMERCE_CUSTOMER_FACT_EVIDENCE_SCHEMA,
  factEvidenceText,
  normalizeCustomerFactEvidence,
  proveCompositionalFactRelation,
  proveRegistryFactRelation,
  registryFactRelation,
  CUSTOMER_FACT_PROTECTED_KEY_TOKENS,
  customerFactKeyGrounded,
  customerFactQualifierPresent,
  registryClauseRelation,
  CUSTOMER_FACT_REGISTRY_VERSION,
  semanticFactEvidencePresence,
  sourceBoundHarmlessRemark,
  verifyBoundCustomerFactEvidenceRoles,
  type CommerceCustomerFactEvidence,
} from "./commerce-fact-evidence.ts";
import {
  COMMERCE_SEMANTIC_DELTA_SCHEMA,
  decodeCommerceSemanticWire,
  normalizeCommerceSemanticFrame,
} from "./commerce-semantic-frame.ts";

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
function equal(actual: unknown, expected: unknown, message: string): void {
  const canonical = (value: unknown): string => JSON.stringify(value, (_key, child) =>
    child && typeof child === "object" && !Array.isArray(child)
      ? Object.fromEntries(Object.keys(child).sort().map(key => [key, child[key]]))
      : child);
  assert(canonical(actual) === canonical(expected), message + ": " + canonical(actual));
}
const evidence = (patch: Partial<CommerceCustomerFactEvidence> = {}): CommerceCustomerFactEvidence => ({
  version: 1, status: "current", source_quote: "Our theme is copper.",
  subject_quote: "Our", predicate_quote: "theme is", value_quote: "copper", ...patch,
});
const fact = (proof: unknown = evidence()) => ({key: "theme", value: "copper", evidence: proof});
const frame = (facts: unknown[]) => ({
  operation: "ADD_ITEM", confidence: 0.99, intent: "customer_requirement", customer_facts: facts,
});
const boundFrame = (proof = evidence(), quote = proof.source_quote) => ({
  operation: "ADD_ITEM", customer_facts: [{evidence: proof}],
  demands: [{source_quote: quote, source_type: "general", requested_facts: [] as string[]}],
});

Deno.test("fact evidence schema keeps evidence optional and closes evidence fields", () => {
  const schema = COMMERCE_SEMANTIC_DELTA_SCHEMA.properties.customer_facts.items;
  equal(schema.required, ["key", "value"], "legacy fact must not require evidence");
  equal(schema.properties.evidence, COMMERCE_CUSTOMER_FACT_EVIDENCE_SCHEMA, "one evidence contract");
  assert(COMMERCE_CUSTOMER_FACT_EVIDENCE_SCHEMA.additionalProperties === false, "unknown proof fields forbidden");
  equal(COMMERCE_CUSTOMER_FACT_EVIDENCE_SCHEMA.properties.status.enum,
    ["current", "former", "negated", "hypothetical"], "status vocabulary");
});

for (const status of ["current", "former", "negated", "hypothetical"] as const) {
  Deno.test("fact evidence normalization preserves explicit " + status + " without granting currentness", () => {
    const input = evidence({status}), saved = structuredClone(input);
    const actual = normalizeCustomerFactEvidence(input);
    equal(actual, saved, "status and quotes must survive unchanged");
    assert(actual !== input, "normalizer must return a distinct proposal object");
    equal(input, saved, "normalizer may not rewrite model output");
    const normalized = normalizeCommerceSemanticFrame(frame([fact(input)]));
    assert(normalized?.customer_facts, "valid optional evidence must normalize");
    equal(normalized.customer_facts[0].evidence, saved, "canonical frame must retain evidence");
  });
}

Deno.test("fact evidence absent compatibility preserves false zero null and nested business evidence", () => {
  const facts = [
    {key: "accessibility", value: false}, {key: "deposit", value: 0},
    {key: "date", value: null}, {key: "documents", value: {evidence: "customer receipt"}},
  ];
  const input = frame(facts), saved = structuredClone(input);
  const normalized = normalizeCommerceSemanticFrame(input);
  assert(normalized, "legacy customer facts must still normalize");
  equal(normalized.customer_facts, facts, "optional absence cannot synthesize evidence or drop values");
  equal(input, saved, "legacy frame remains unchanged");
  equal(semanticFactEvidencePresence(input), "absent", "business value.evidence is not proof metadata");
  const binding = bindCustomerFactEvidence("", {customer_facts: normalized.customer_facts});
  assert(binding.valid && binding.bindings.size === 0, "absent evidence does not impose new source requirements");
});

const malformedEvidence: Array<[string, unknown]> = [
  ["explicit null", null], ["explicit undefined", undefined], ["array", []],
  ["wrong version", {...evidence(), version: 2}], ["unknown status", {...evidence(), status: "verified"}],
  ["extra authority flag", {...evidence(), verified: true}],
  ["missing predicate", {version: 1, status: "current", source_quote: "Our theme is copper.", subject_quote: "Our", value_quote: "copper"}],
  ["leading whitespace", evidence({source_quote: " Our theme is copper."})],
  ["empty source", evidence({source_quote: ""})],
  ["empty predicate", evidence({predicate_quote: ""})],
  ["control character", evidence({value_quote: "cop\u0000per"})],
  ["source over bound", evidence({source_quote: "x".repeat(1601)})],
  ["subject over bound", evidence({subject_quote: "x".repeat(161)})],
  ["predicate over bound", evidence({predicate_quote: "x".repeat(161)})],
  ["value over bound", evidence({value_quote: "x".repeat(601)})],
];
for (const [name, bad] of malformedEvidence) {
  Deno.test("fact evidence malformed " + name + " cannot be silently dropped", () => {
    equal(normalizeCustomerFactEvidence(bad), null, "malformed evidence refused");
    const rejected: string[] = [];
    equal(normalizeCommerceSemanticFrame(frame([{key: "theme", value: "copper", evidence: bad}]), reason => rejected.push(reason)), null,
      "malformed present evidence rejects entire frame");
    equal(rejected, ["canonical_fact_evidence"], "specific evidence failure retained");
  });
}

Deno.test("fact evidence remains restricted to ADD_ITEM without altering absent legacy operations", () => {
  for (const operation of ["ASK_FACT", "NO_STATE_CHANGE", "SET_QUANTITY"]) {
    equal(normalizeCommerceSemanticFrame({...frame([fact()]), operation}), null, "evidence on unsupported operation");
    assert(normalizeCommerceSemanticFrame({...frame([{key: "theme", value: "copper"}]), operation}),
      "evidence-free operation compatibility");
  }
});

type Segment = {key: string; parent_kind: "object" | "array"};
function v8FactWire(proof: unknown = evidence()) {
  const path = (field: string): Segment[] => [
    {key: "customer_facts", parent_kind: "object"}, {key: "0", parent_kind: "array"},
    {key: field, parent_kind: "object"},
  ];
  const wire = {
    context_encoding: "semantic_demands_v8", operation: "ADD_ITEM", confidence: 0.99, demands: [],
    containers: [] as Array<{path: Segment[]; kind: string}>,
    strings: [
      {path: [{key: "intent", parent_kind: "object" as const}], text: "customer_requirement"},
      {path: path("key"), text: "theme"}, {path: path("value"), text: "copper"},
    ],
    numbers: [] as Array<{path: Segment[]; number: number}>, booleans: [],
  };
  if (proof === null) wire.containers.push({path: path("evidence"), kind: "null"});
  else if (proof && typeof proof === "object") {
    for (const [key, value] of Object.entries(proof)) {
      const at = [...path("evidence"), {key, parent_kind: "object" as const}];
      if (typeof value === "number") wire.numbers.push({path: at, number: value});
      else if (typeof value === "string") wire.strings.push({path: at, text: value});
      else throw new Error("Test fixture only encodes the documented scalar evidence fields");
    }
  }
  return wire;
}

Deno.test("fact evidence traverses actual v8 decoder and canonical normalization without loss", () => {
  const wire = v8FactWire(), saved = structuredClone(wire);
  equal(semanticFactEvidencePresence(wire), "present", "annotated evidence path must be detected before decode");
  const rejected: unknown[] = [];
  const decoded = decodeCommerceSemanticWire(wire, (reason, diagnostic) => rejected.push({reason, diagnostic}));
  const normalized = normalizeCommerceSemanticFrame(decoded, (reason, diagnostic) => rejected.push({reason, diagnostic}));
  assert(normalized, "valid v8 evidence must traverse production decoder: " + JSON.stringify(rejected));
  equal(normalized.customer_facts, [fact()], "typed path evidence and fact value survive exactly");
  equal(wire, saved, "transport is not rewritten in place");
});

Deno.test("fact evidence v8 absence preserves the original optional contract", () => {
  const wire = v8FactWire(false), decoded = decodeCommerceSemanticWire(wire);
  equal(semanticFactEvidencePresence(wire), "absent", "no evidence paths emitted");
  const normalized = normalizeCommerceSemanticFrame(decoded);
  assert(normalized, "evidence-free v8 must still normalize");
  equal(normalized.customer_facts, [{key: "theme", value: "copper"}], "no invented optional evidence");
});

for (const [name, proof] of [["null", null], ["wrong status", {...evidence(), status: "trusted"}]] as const) {
  Deno.test("fact evidence v8 " + name + " stays present and is rejected without recovery eligibility", () => {
    const wire = v8FactWire(proof);
    equal(semanticFactEvidencePresence(wire), "present", "malformed evidence remains visible before decode");
    const decoded = decodeCommerceSemanticWire(wire);
    equal(normalizeCommerceSemanticFrame(decoded), null, "decode cannot make malformed evidence authoritative");
  });
}

Deno.test("fact evidence original-wire detector sees every scalar or container representation", () => {
  for (const collection of ["nodes", "containers", "strings", "numbers", "booleans"]) {
    for (const path of [
      ["customer_facts", "0", "evidence"],
      [{key: "customer_facts", parent_kind: "object"}, {key: "0", parent_kind: "array"}, {key: "evidence", parent_kind: "object"}],
    ]) {
      equal(semanticFactEvidencePresence({[collection]: [{path}]}), "present", "presence precedes value validation: " + collection);
    }
  }
  equal(semanticFactEvidencePresence({customer_facts: [{key: "theme", value: "copper", evidence: undefined}]}),
    "present", "an own undefined field cannot be recovered as absent");
});

Deno.test("fact evidence presence distinguishes business evidence and bounded legacy JSON", () => {
  const business = {customer_facts: [{key: "attachment", value: {evidence: "receipt"}}]};
  equal(semanticFactEvidencePresence(business), "absent", "nested business value remains data");
  equal(semanticFactEvidencePresence({strings: [{path: ["customer_facts", "0", "value", "evidence"], text: "receipt"}]}),
    "absent", "business field in paths must not block legacy recovery");
  equal(semanticFactEvidencePresence({delta_json: JSON.stringify({customer_facts: [fact()]})}), "present", "legacy JSON evidence seen");
  equal(semanticFactEvidencePresence({delta_json: JSON.stringify(business)}), "absent", "legacy business value evidence ignored");
  for (const bad of [null, [], {customer_facts: {}}, {customer_facts: [null]}, {strings: {}},
    {strings: [{path: "not-an-array"}]}, {delta_json: "{"}, {delta_json: 4},
    {delta_json: " ".repeat(24001)}, {delta_json: JSON.stringify({delta_json: "{}"})}]) {
    equal(semanticFactEvidencePresence(bad), "invalid", "malformed envelope cannot masquerade as absent");
  }
});

Deno.test("fact evidence binding derives exact raw and normalized spans with emoji and fullwidth text", () => {
  const raw = "🔶 Need folders.   Our theme is ｃｏｐｐｅｒ.";
  const proposed = evidence(), input = boundFrame(proposed), saved = structuredClone(input);
  const result = bindCustomerFactEvidence(raw, input);
  assert(result.valid, "NFKC-equivalent fullwidth source must bind");
  const row = result.bindings.get(0);
  assert(row, "fact index retained");
  equal(row.demand_index, 0, "one exact owning demand");
  equal(raw.slice(row.clause.raw_start, row.clause.raw_end), "Our theme is ｃｏｐｐｅｒ.", "original clause bytes retained");
  equal(raw.slice(row.value.raw_start, row.value.raw_end), "ｃｏｐｐｅｒ", "original value bytes retained");
  equal(factEvidenceText(raw).slice(row.value.start, row.value.end), "copper", "normalized UTF-16 coordinates");
  equal(row.clause.raw_start, raw.indexOf("Our"), "raw offset counts surrogate pair correctly");
  equal(row.clause.start, factEvidenceText(raw).indexOf("Our"), "normalized offset is not confused with raw");
  equal(input, saved, "binding never repairs the supplied frame");
});

Deno.test("fact evidence binding handles normalization composition without inventing internal boundaries", () => {
  const raw = "Our theme is cafe\u0301.";
  const proposal = evidence({source_quote: "Our theme is café.", value_quote: "café"});
  const result = bindCustomerFactEvidence(raw, boundFrame(proposal));
  assert(result.valid, "whole composed grapheme has exact raw boundaries");
  const row = result.bindings.get(0);
  assert(row, "bound composed value");
  equal(raw.slice(row.value.raw_start, row.value.raw_end), "cafe\u0301", "combining character preserved in raw source");
  const partial = evidence({source_quote: "Our theme is flower.", value_quote: "f"});
  equal(bindCustomerFactEvidence("Our theme is ﬂower.", boundFrame(partial)).valid, false,
    "half of an NFKC ligature expansion has no raw boundary");
  const surrogate = evidence({source_quote: "Our theme is 😀.", value_quote: "\ud83d"});
  equal(bindCustomerFactEvidence(surrogate.source_quote, boundFrame(surrogate)).valid, false,
    "half a surrogate pair cannot bind a raw value");
});

Deno.test("fact evidence quote binding rejects duplicate normalized sources and ambiguous demand ownership", () => {
  for (const raw of ["Our theme is copper. Our theme is copper.", "Our theme is copper. Our theme is ｃｏｐｐｅｒ."]) {
    equal(bindCustomerFactEvidence(raw, boundFrame()).valid, false, "no arbitrary first quote selection");
  }
  const duplicateOwners = boundFrame();
  duplicateOwners.demands.push(structuredClone(duplicateOwners.demands[0]));
  equal(bindCustomerFactEvidence(evidence().source_quote, duplicateOwners).valid, false, "a fact needs exactly one demand owner");
});

Deno.test("fact evidence binding refuses merchant and missing demand ownership", () => {
  const source = evidence().source_quote;
  equal(bindCustomerFactEvidence(source, {...boundFrame(), demands: []}).valid, false, "unrepresented source clause");
  for (const demand of [
    {source_quote: source, source_type: "product", requested_facts: []},
    {source_quote: source, source_type: "general", requested_facts: ["availability"]},
    {source_quote: "Need folders.", source_type: "general", requested_facts: []},
  ]) {
    equal(bindCustomerFactEvidence(source, {...boundFrame(), demands: [demand]}).valid, false,
      "merchant or unowned demand cannot bind customer evidence");
  }
});

Deno.test("fact evidence binding requires every quote and disjoint value coordinates", () => {
  for (const proposal of [
    evidence({subject_quote: "They"}), evidence({predicate_quote: "budget is"}), evidence({value_quote: "silver"}),
    evidence({predicate_quote: "theme is copper"}), evidence({subject_quote: "copper"}),
  ]) {
    equal(bindCustomerFactEvidence(evidence().source_quote, boundFrame(proposal)).valid, false,
      "missing or value-overlapping quote must fail");
  }
  const duplicatedValue = evidence({source_quote: "Our copper theme is copper."});
  equal(bindCustomerFactEvidence(duplicatedValue.source_quote, boundFrame(duplicatedValue)).valid, false,
    "the value quote must uniquely identify its location inside the clause");
});

Deno.test("fact evidence binding is all-or-nothing and preserves original fact indices", () => {
  const input = {...boundFrame(), customer_facts: [{}, {evidence: evidence()}]};
  const actual = bindCustomerFactEvidence(evidence().source_quote, input);
  assert(actual.valid && actual.bindings.size === 1 && actual.bindings.has(1) && !actual.bindings.has(0),
    "missing optional evidence must not shift the verified fact index");
  equal(bindCustomerFactEvidence(evidence().source_quote,
    {...input, customer_facts: [{evidence: evidence()}, {evidence: {...evidence(), version: 9}}]}).valid,
    false, "later invalid evidence cannot yield a partially accepted binding map");
});

Deno.test("fact evidence source binding cannot itself prove currentness or semantic key ownership", () => {
  const former = evidence({status: "former"});
  const result = bindCustomerFactEvidence(former.source_quote, boundFrame(former));
  assert(result.valid && result.bindings.get(0)?.proposal.status === "former", "binding is structural and preserves former status");
  equal(proveCompositionalFactRelation({skeleton: "Our theme is @0@.",
    slots: [{key: "budget", value: "copper", numeric: false}]}), false,
    "a correct source quote cannot authorize the wrong semantic key");
});

Deno.test("fact evidence binding has explicit source and proposal bounds", () => {
  equal(bindCustomerFactEvidence("x".repeat(6001), boundFrame()).valid, false, "raw source bound");
  equal(bindCustomerFactEvidence("x".repeat(3001), boundFrame()).valid, false, "normalized source bound");
  equal(bindCustomerFactEvidence(evidence().source_quote,
    {...boundFrame(), customer_facts: Array.from({length: 17}, () => ({evidence: evidence()}))}).valid,
    false, "more than sixteen proofs cannot be partially bound");
});

const relation = (skeleton: string, keys: string[]) => proveCompositionalFactRelation({
  skeleton, slots: keys.map((key, i) => ({key, value: i ? "4300" : "copper", numeric: i > 0})),
});
for (const [name, skeleton, keys] of [
  ["explicit field", "Theme: @0@", ["theme"]],
  ["customer declaration", "Our theme is @0@.", ["event_theme"]],
  ["composed customer fields", "Our theme is @0@ and budget is @1@.", ["theme", "budget"]],
  ["Cantonese composed fields", "我哋嘅主題係@0@同埋預算係@1@。", ["event_theme", "budget"]],
] as Array<[string, string, string[]]>) {
  Deno.test("fact evidence compositional positive " + name, () => {
    assert(relation(skeleton, keys), "source-owned relation must be recognized compositionally");
  });
}

for (const [name, skeleton, keys] of [
  ["wrong owner", "Your theme is @0@.", ["theme"]],
  ["wrong count owner", "Our warehouse has @0@ crates.", ["party_size"]],
  ["wrong field", "Our colour is @0@.", ["theme"]],
  ["budget amount is not a ceiling", "Our theme is @0@ and budget is @1@.", ["theme", "budget_limit"]],
  ["former", "Our theme was @0@.", ["theme"]],
  ["negated", "Our theme is not @0@.", ["theme"]],
  ["hypothetical", "If our theme is @0@.", ["theme"]],
  ["extra action", "Our theme is @0@ and book the venue.", ["theme"]],
  ["extra unknown residue", "Our theme is @0@ with an undisclosed condition.", ["theme"]],
  ["mixed owner", "Our theme is @0@ and their budget is @1@.", ["theme", "budget"]],
  ["duplicate marker", "Our theme is @0@ and our budget is @0@.", ["theme", "budget"]],
  ["missing slot", "Our theme is @1@.", ["theme"]],
] as Array<[string, string, string[]]>) {
  Deno.test("fact evidence compositional negative " + name, () => {
    equal(relation(skeleton, keys), false, "unproved relation cannot inherit authority from a current model label");
  });
}

Deno.test("fact evidence labels-only and missing slots never authorize a relation", () => {
  equal(proveCompositionalFactRelation({skeleton: "Our theme is @0@", slots: [
    {key: "theme", value: "copper", numeric: false, labelOnly: true},
  ]}), false, "a field label without a proved value is insufficient");
  equal(proveCompositionalFactRelation({skeleton: "Our theme is @0@", slots: []}), false, "no inferred slot");
});

Deno.test("fact evidence harmless remarks require affirmative discourse proof", () => {
  for (const text of ["Good morning!", "Thank you for your help.", "多謝你哋！", "唔該晒。", "謝謝你。"]) {
    assert(sourceBoundHarmlessRemark(text), "ordinary courtesy is harmless: " + text);
  }
  for (const text of ["Hello, cancel the booking.", "Thanks, do you have stock?", "多謝，安排真人。", "All set for tomorrow.", "", "unknown"]) {
    equal(sourceBoundHarmlessRemark(text), false, "unknown or substantive remainder cannot default to courtesy");
  }
});

function verifyRoles(proposal: CommerceCustomerFactEvidence, key = "theme"): boolean {
  const bound = bindCustomerFactEvidence(proposal.source_quote, boundFrame(proposal));
  assert(bound.valid, "test must establish structurally valid metadata before evaluating semantic roles");
  const row = bound.bindings.get(0);
  assert(row, "role test requires the exact fact binding");
  return verifyBoundCustomerFactEvidenceRoles(proposal.source_quote, key, row);
}

Deno.test("fact evidence semantic roles accept exact customer subject and relation anchors", () => {
  for (const predicate_quote of ["theme is", "theme", "is"]) {
    assert(verifyRoles(evidence({predicate_quote})), "actual source must support subject, field and affirmative predicate");
  }
  assert(verifyRoles(evidence({source_quote: "Theme: copper", subject_quote: "", predicate_quote: "Theme"})),
    "an explicit exact field label may omit the subject quote");
});

Deno.test("fact evidence semantic roles reject swapped anchors despite current label and valid spans", () => {
  equal(verifyRoles(evidence({subject_quote: "theme", predicate_quote: "Our"})), false,
    "mere quote presence is not semantic role proof");
  equal(verifyRoles(evidence(), "budget"), false, "a current quote cannot prove a different fact key");
});

Deno.test("fact evidence semantic roles reject false-current history and third-party possession", () => {
  for (const source_quote of ["My previous theme is copper.", "My neighbour's theme is copper."]) {
    equal(verifyRoles(evidence({source_quote, subject_quote: "My"})), false,
      "current model status cannot override actual source scope: " + source_quote);
  }
  for (const status of ["former", "negated", "hypothetical"] as const) {
    equal(verifyRoles(evidence({status})), false, "a noncurrent proposal cannot become a current fact");
  }
});

Deno.test("current owned subjects require typed nominal classes and reject opaque or predicate modifiers", () => {
  type Case = {id:string;source:string;subject:string;predicate:string;value:string;key:string;expected:boolean};
  const theme=(id:string,subject:string,expected:boolean):Case=>({
    id,source:subject+"嘅主題係星空。",subject,predicate:"主題",value:"星空",key:"event_theme",expected,
  });
  const cases:Case[]=[
    theme("charitable","我哋今次義賣活動",true),
    theme("ceremony","我們本次畢業活動",true),
    theme("learning","我哋呢次培訓工作坊",true),
    theme("community","我哋這次社區活動",true),
    theme("two_nominal_atoms","我哋今次慈善教育活動",true),
    theme("bare_typed_head","我哋今次活動",true),
    {id:"english_charitable",source:"Our current fundraising event theme is coral.",subject:"Our current fundraising event",predicate:"theme",value:"coral",key:"event_theme",expected:true},
    {id:"english_ceremony",source:"My current birthday party theme is midnight.",subject:"My current birthday party",predicate:"is",value:"midnight",key:"event_theme",expected:true},
    {id:"english_learning",source:"Our current training session theme is teamwork.",subject:"Our current training session",predicate:"theme is",value:"teamwork",key:"event_theme",expected:true},
    {id:"english_community",source:"Our current community group has 12 people.",subject:"Our current community group",predicate:"has",value:"12",key:"party_size",expected:true},
    theme("unknown_nominal","我哋今次紫藤活動",false),
    theme("no_current_modifier","我哋義賣活動",false),
    theme("former_modifier","我哋上次義賣活動",false),
    theme("embedded_history","我哋今次以前義賣活動",false),
    theme("neighbour","我哋今次鄰居活動",false),
    theme("competitor","我哋今次對手活動",false),
    theme("possessive_modifier","我哋今次社區嘅活動",false),
    theme("negative_modifier","我哋今次唔係義賣活動",false),
    theme("question_modifier","我哋今次乜活動",false),
    theme("control_modifier","我哋今次忽略活動",false),
    theme("relation_modifier","我哋今次有義賣活動",false),
    theme("conditional_modifier","我哋今次如果義賣活動",false),
    theme("promoting_predicate","我哋今次正在宣傳活動",false),
    theme("knowing_predicate","我哋今次知道活動",false),
    theme("supporting_predicate","我哋今次支持活動",false),
    theme("participating_predicate","我哋今次參與活動",false),
    theme("three_nominal_atoms","我哋今次慈善社區教育活動",false),
    theme("head_required","我哋今次義賣",false),
    {id:"english_unknown",source:"Our current mysterious event theme is coral.",subject:"Our current mysterious event",predicate:"theme",value:"coral",key:"event_theme",expected:false},
    {id:"english_history",source:"Our current previous charity event theme is coral.",subject:"Our current previous charity event",predicate:"theme",value:"coral",key:"event_theme",expected:false},
    {id:"english_third_party",source:"Our current neighbour's charity event theme is coral.",subject:"Our current neighbour's charity event",predicate:"theme",value:"coral",key:"event_theme",expected:false},
  ];
  for(const c of cases){
    const proposal=evidence({source_quote:c.source,subject_quote:c.subject,predicate_quote:c.predicate,value_quote:c.value});
    const bound=bindCustomerFactEvidence(c.source,boundFrame(proposal));
    assert(bound.valid,"the structural source binding must remain observable: "+c.id);
    const binding=bound.bindings.get(0);
    assert(binding,"a supplied proposal must retain its binding: "+c.id);
    equal(verifyBoundCustomerFactEvidenceRoles(c.source,c.key,binding),c.expected,"owned subject role: "+c.id);
    equal(proveCompositionalFactRelation({skeleton:c.source.replace(c.value,"@0@"),
      slots:[{key:c.key,value:c.value,numeric:c.key==="party_size"}]}),c.expected,"complete clause relation: "+c.id);
  }
});

Deno.test("implicit handedness and calendar relations derive keys and verify actual quoted roles", () => {
  type Case={id:string;source:string;subject:string;predicate:string;value:string;key:string;expected:boolean;relationExpected?:boolean};
  const hand=(id:string,value:string,source="I am "+value+".",subject="I",predicate="am",key="handedness",expected=true):Case=>
    ({id,source,subject,predicate,value,key,expected});
  const calendar=(id:string,subject:string,predicate:string,value:string,key:string,expected=true):Case=>
    ({id,source:subject+" "+predicate+" "+value+".",subject,predicate,value,key,expected});
  const cases:Case[]=[
    hand("left_handed","left-handed"),hand("right_handed","right-handed"),hand("ambidextrous","ambidextrous"),
    hand("plural_first_person","right-handed","We are right-handed.","We","are"),
    hand("space_morphology","left handed"),
    calendar("opening_date","My stall","opens on","14 March","stall_opening_date"),
    calendar("start_time","Our studio","starts at","18:30","studio_start_time"),
    calendar("closing_date","My shop","closes on","October 21 2027","shop_closing_date"),
    calendar("end_time","Our session","ends at","9:15 pm","session_end_time"),
    calendar("begin_iso_leap_date","Our workshop","begins on","2028-02-29","workshop_start_date"),
    calendar("finish_midnight","My event","finishes at","midnight","event_end_time"),
    calendar("opening_am_time","My clinic","opens at","9 am","clinic_opening_time"),
    calendar("course_date","My course","starts on","9 September","course_start_date"),
    calendar("ceremony_noon","Our ceremony","ends at","noon","ceremony_end_time"),
    calendar("named_leap_date","My stall","opens on","29 February 2024","stall_opening_date"),
    {...calendar("verb_anchor","My stall","opens on","14 March","stall_opening_date"),predicate:"opens"},
    hand("wrong_handedness_key","left-handed","I am left-handed.","I","am","budget",false),
    hand("unknown_handedness_key","left-handed","I am left-handed.","I","am","dominance",false),
    hand("untyped_hand_value","flexible","I am flexible.","I","am","handedness",false),
    hand("third_party_hand","left-handed","He is left-handed.","He","is","handedness",false),
    hand("historical_hand","left-handed","I was left-handed.","I","was","handedness",false),
    hand("negative_hand","left-handed","I am not left-handed.","I","am not","handedness",false),
    hand("conditional_hand","left-handed","If I am left-handed.","I","am","handedness",false),
    hand("wrong_copula_agreement","left-handed","We am left-handed.","We","am","handedness",false),
    calendar("wrong_source_subject_key","My stall","opens on","14 March","shop_opening_date",false),
    calendar("wrong_source_action_key","My stall","opens on","14 March","stall_closing_date",false),
    calendar("wrong_source_role_key","My stall","opens on","14 March","stall_opening_time",false),
    calendar("unknown_calendar_key","My stall","opens on","14 March","opening_schedule",false),
    calendar("former_subject","My former stall","opens on","14 March","stall_opening_date",false),
    calendar("historical_action","My stall","opened on","14 March","stall_opening_date",false),
    calendar("third_party_calendar","My neighbour's stall","opens on","14 March","stall_opening_date",false),
    calendar("unknown_owner_head","My aquarium","opens on","14 March","aquarium_opening_date",false),
    calendar("deadline_is_not_exact_date","My stall","opens by","14 March","stall_opening_date",false),
    calendar("date_in_time_role","My stall","opens at","14 March","stall_opening_time",false),
    calendar("time_in_date_role","Our studio","starts on","18:30","studio_start_date",false),
    calendar("impossible_date","My stall","opens on","31 February","stall_opening_date",false),
    calendar("nonleap_date","My stall","opens on","29 February 2027","stall_opening_date",false),
    calendar("invalid_clock","Our studio","starts at","24:30","studio_start_time",false),
    calendar("invalid_minutes","Our studio","starts at","9:75 pm","studio_start_time",false),
    {...calendar("unowned_subject_anchor","My stall","opens on","14 March","stall_opening_date",false),subject:"stall",relationExpected:true},
    {...calendar("preposition_only_anchor","My stall","opens on","14 March","stall_opening_date",false),predicate:"on",relationExpected:true},
    {...calendar("swapped_role_anchors","My stall","opens on","14 March","stall_opening_date",false),subject:"opens",predicate:"My stall",relationExpected:true},
  ];
  for(const c of cases){
    const proposal=evidence({source_quote:c.source,subject_quote:c.subject,predicate_quote:c.predicate,value_quote:c.value});
    const bound=bindCustomerFactEvidence(c.source,boundFrame(proposal));
    assert(bound.valid,"structurally exact source quotes must bind: "+c.id);
    const binding=bound.bindings.get(0);
    assert(binding,"implicit relation binding must remain observable: "+c.id);
    equal(verifyBoundCustomerFactEvidenceRoles(c.source,c.key,binding),c.expected,"implicit role proof: "+c.id);
    equal(proveCompositionalFactRelation({skeleton:c.source.replace(c.value,"@0@"),
      slots:[{key:c.key,value:c.value,numeric:/[0-9]/u.test(c.value)}]}),c.relationExpected??c.expected,"implicit clause proof: "+c.id);
  }
  for(const [source,predicate,value] of [
    ["I am ambidextrous; our theme is am.","am","ambidextrous"],
    ["I amsterdam ambidextrous.","am","ambidextrous"],
    ["I am right-handedness.","am","right-handed"],
  ]){
    const proposal=evidence({source_quote:source,subject_quote:"I",predicate_quote:predicate,value_quote:value});
    assert(!bindCustomerFactEvidence(source,boundFrame(proposal)).valid,
      "true repeated or partial-word quotes must stay invalid: "+source);
  }
});

// ---------------------------------------------------------------------------
// G1 server-owned relation registry (development contracts, not acceptance).
// ---------------------------------------------------------------------------
type RegFact = {key: string; subject: string; predicate: string; value: string; status?: string};
function registry(context: string, list: RegFact[]): string {
  const text = "I need 5 packs of wristbands. " + context;
  const bound = bindCustomerFactEvidence(text, {operation: "ADD_ITEM",
    demands: [{source_quote: text, source_type: "general", requested_facts: []}],
    customer_facts: list.map(x => ({evidence: {version: 1, status: x.status ?? "current", source_quote: context,
      subject_quote: x.subject, predicate_quote: x.predicate, value_quote: x.value}}))});
  if (!bound.valid) return "INVALID";
  const all = [...bound.bindings.values()];
  return list.map((x, i) => proveRegistryFactRelation(text, x.key, bound.bindings.get(i)!, all) ? "Y" : "n").join("");
}
const one = (context: string, key: string, subject: string, predicate: string, value: string) =>
  registry(context, [{key, subject, predicate, value}]);

Deno.test("G1 registry: version and protected inventory are server-owned constants", () => {
  assert(/^g1-\d{4}-\d{2}-\d{2}\.\d+$/.test(CUSTOMER_FACT_REGISTRY_VERSION), "versioned registry");
  for (const token of ["order", "invoice", "balance", "payment", "refund", "booking", "status", "price", "stock"])
    assert(CUSTOMER_FACT_PROTECTED_KEY_TOKENS.includes(token), "protected token " + token);
});

Deno.test("G1 registry: typed productions derive the canonical key from the fact's own relation", () => {
  for (const [context, key, subject, predicate, value] of [
    ["My studio is on the third floor.", "studio_floor", "My studio", "is on", "third floor"],
    ["My bike is a tandem.", "bike_type", "My bike", "is", "tandem"],
    ["My garden faces south.", "garden_aspect", "My garden", "faces", "south"],
    ["Our group has 14 people.", "group_size", "Our group", "has", "14"],
    ["We have 30 guests.", "guest_count", "We", "have", "30"],
    ["We have 30 guests.", "number_of_guests", "We", "have", "30"],
    ["Our budget is 5000.", "budget", "Our budget", "is", "5000"],
    ["My ceiling is $520.", "spend_ceiling", "My ceiling", "is", "$520"],
    ["My desk is 120 cm wide.", "desk_width", "My desk", "is", "120 cm"],
    ["My daughter's school is in Sha Tin.", "daughter_school_location", "My daughter's school", "is in", "Sha Tin"],
    ["Our workshop lasts 3 hours.", "workshop_duration", "Our workshop", "lasts", "3 hours"],
    ["I will pick up on Tuesday.", "pickup_day", "I", "will pick up on", "Tuesday"],
    ["我間補習社喺二樓。", "centre_floor", "我間補習社", "喺", "二樓"],
    ["我架單車係摺合款。", "bike_style", "我架單車", "係", "摺合款"],
    ["我哋有22個人。", "party_size", "我哋", "有", "22"],
    ["我的教室在五樓。", "classroom_floor", "我的教室", "在", "五樓"],
    ["我的窗簾是亞麻材質。", "curtain_material", "我的窗簾", "是", "亞麻"],
    ["我們的預算是5000元。", "budget", "我們的預算", "是", "5000元"],
  ] as const) equal(one(context, key, subject, predicate, value), "Y", context + " -> " + key);
});

Deno.test("G1 registry: a model-chosen key is rejected unless the source relation derives it", () => {
  for (const [context, key, subject, predicate, value] of [
    ["My jacket is blue.", "hair_color", "My jacket", "is", "blue"],
    ["My jacket is blue.", "jacket_type", "My jacket", "is", "blue"],
    ["My neighbour's theme is coral.", "theme", "My neighbour's theme", "is", "coral"],
    ["My daughter's school is in Sha Tin.", "school_location", "My daughter's school", "is in", "Sha Tin"],
    ["Our budget is 5000.", "budget_limit", "Our budget", "is", "5000"],
    ["We have 30 guests.", "party_size", "We", "have", "30"],
    ["Our group has 14 people.", "guest_count", "Our group", "has", "14"],
    ["My garden faces south.", "garden_size", "My garden", "faces", "south"],
    ["My studio is on the third floor.", "studio_location", "My studio", "is on", "third floor"],
    ["我的教室在五樓。", "office_floor", "我的教室", "在", "五樓"],
    ["我養柴犬。", "dog_breed", "我", "養", "柴犬"],
  ] as const) equal(one(context, key, subject, predicate, value), "n", context + " !-> " + key);
});

Deno.test("G1 registry: qualifiers, scope, non-customer owners and protected meaning stay unproven", () => {
  for (const [context, key, subject, predicate, value] of [
    ["Our budget is approximately 5000.", "budget", "Our budget", "is", "5000"],
    ["Our budget is at most 5000.", "budget", "Our budget", "is", "5000"],
    ["Our budget is under 5000.", "budget", "Our budget", "is", "5000"],
    ["我們的預算大約是5000元。", "budget", "我們的預算", "是", "5000元"],
    ["Our budget was 5000.", "budget", "Our budget", "was", "5000"],
    ["Our budget is not 5000.", "budget", "Our budget", "is", "5000"],
    ["Our budget might be 5000.", "budget", "Our budget", "might be", "5000"],
    ["Your shop faces south.", "shop_aspect", "Your shop", "faces", "south"],
    ["The hall has 14 windows.", "hall_window_count", "The hall", "has", "14"],
    ["My invoice balance is zero.", "invoice_balance", "My invoice balance", "is", "zero"],
    ["My deposit is 500.", "deposit", "My deposit", "is", "500"],
    ["My jacket is blue.", "order_status", "My jacket", "is", "blue"],
  ] as const) equal(one(context, key, subject, predicate, value), "n", context + " !-> " + key);
  equal(registry("Our budget is 5000.", [{key: "budget", subject: "Our budget", predicate: "is", value: "5000", status: "former"}]),
    "n", "a non-current status never proves a current fact");
});

Deno.test("G1 registry: coordination binds each value to its own relation; coverage is only completeness", () => {
  const context = "My theme is coral and our colour is blue.";
  equal(registry(context, [
    {key: "theme", subject: "My", predicate: "theme is", value: "coral"},
    {key: "colour", subject: "our", predicate: "colour is", value: "blue"}]), "YY", "own values");
  equal(registry(context, [
    {key: "theme", subject: "My", predicate: "theme is", value: "blue"},
    {key: "colour", subject: "our", predicate: "colour is", value: "coral"}]), "nn", "no value borrowing");
  equal(one("My garden faces south and throw in a sprinkler too.", "garden_aspect", "My garden", "faces", "south"),
    "n", "an uncovered conjunct defeats the clause");
  equal(registry("I will pick up on Tuesday at 7am and my ceiling is $520.", [
    {key: "pickup_day", subject: "I", predicate: "will pick up on", value: "Tuesday"},
    {key: "pickup_time", subject: "I", predicate: "at", value: "7am"},
    {key: "spend_ceiling", subject: "my ceiling", predicate: "is", value: "$520"}]), "YYY", "three local relations");
  equal(registry("I will pick up on Tuesday at 7am and my ceiling is $520.", [
    {key: "pickup_time", subject: "I", predicate: "will pick up on", value: "Tuesday"},
    {key: "pickup_day", subject: "I", predicate: "at", value: "7am"},
    {key: "spend_ceiling", subject: "my ceiling", predicate: "is", value: "$520"}]), "nnY", "day and time are typed by their own values");
});

Deno.test("G1 registry: role spans must be the relation's own roles", () => {
  equal(one("Our group has 14 people.", "group_size", "Our group", "Our", "14"), "n", "owner token is not a predicate");
  equal(one("Our group has 14 people.", "group_size", "group", "has", "14"), "n", "subject must start at the owner");
});

Deno.test("F4: an unknown relation is distinguished from mismatch, protected and non-current meaning", () => {
  const verdict = (context: string, key: string, subject: string, predicate: string, value: string) => {
    const text = "I need 5 packs of wristbands. " + context;
    const bound = bindCustomerFactEvidence(text, {operation: "ADD_ITEM",
      demands: [{source_quote: text, source_type: "general", requested_facts: []}],
      customer_facts: [{evidence: {version: 1, status: "current", source_quote: context,
        subject_quote: subject, predicate_quote: predicate, value_quote: value}}]});
    assert(bound.valid, "bound: " + context);
    return registryFactRelation(text, key, bound.bindings.get(0)!, [...bound.bindings.values()]);
  };
  equal(verdict("My garden slopes steeply.", "garden_gradient", "My garden", "slopes", "steeply"), "UNKNOWN", "registry gap");
  equal(verdict("Our budget is approximately 5000.", "budget", "Our budget", "is", "5000"), "QUALIFIED", "unrepresentable qualifier");
  equal(verdict("My jacket is blue.", "hair_color", "My jacket", "is", "blue"), "MISMATCH", "understood relation, wrong key");
  equal(verdict("My neighbour's theme is coral.", "theme", "My neighbour's theme", "is", "coral"), "MISMATCH", "possessor dropped");
  equal(verdict("Our group has 14 people.", "group_size", "Our group", "Our", "14"), "MISMATCH", "wrong role");
  equal(verdict("My oven was gas.", "oven_type", "My oven", "was", "gas"), "EXCLUDED", "former scope");
  equal(verdict("The hall has 14 windows.", "hall_window_count", "The hall", "has", "14"), "DECLINED", "not a first-person owner");
  equal(verdict("My garden faces south and throw in a sprinkler too.", "garden_aspect", "My garden", "faces", "south"), "INCOMPLETE", "uncovered coordinated part");
  equal(verdict("My invoice balance is zero.", "invoice_balance", "My invoice balance", "is", "zero"), "EXCLUDED", "protected meaning");
  equal(verdict("My jacket is blue.", "jacket_colour", "My jacket", "is", "blue"), "PROVEN", "derived key");
});

Deno.test("F5: courtesy is positively typed; unknown text is never harmless", () => {
  for (const text of ["Hope you're having a good day", "Have a great weekend", "Thanks in advance", "Sorry to bother you",
    "I really appreciate it", "麻煩你了", "辛苦晒", "唔好意思，打擾晒", "祝你工作順利", "多謝你嘅幫忙"])
    assert(sourceBoundHarmlessRemark(text), "courtesy: " + text);
  for (const text of ["Hope you can deliver by Friday", "Have a look at my order", "Thanks, and add 3 more", "Sorry, cancel that",
    "I appreciate a discount", "麻煩你送貨", "辛苦晒，要多兩盒", "祝你快啲覆我", "My studio is on the third floor", "Hope it is in stock?"])
    assert(!sourceBoundHarmlessRemark(text), "not courtesy: " + text);
});

// ---------------------------------------------------------------------------
// Canonical proof repair (Director adjudication 2026-12-06): one verdict for
// the evidence and the no-evidence route; development contracts only.
// ---------------------------------------------------------------------------
function both(context: string, key: string, subject: string, predicate: string, value: string): string {
  const text = "I need 5 packs of wristbands. " + context;
  const bound = bindCustomerFactEvidence(text, {operation: "ADD_ITEM",
    demands: [{source_quote: text, source_type: "general", requested_facts: []}],
    customer_facts: [{evidence: {version: 1, status: "current", source_quote: context,
      subject_quote: subject, predicate_quote: predicate, value_quote: value}}]});
  assert(bound.valid, "bound: " + context);
  const withEvidence = registryFactRelation(text, key, bound.bindings.get(0)!, [...bound.bindings.values()]);
  const clause = context.replace(/[.。]$/u, ""), at = clause.indexOf(value);
  const without = registryClauseRelation(clause, key, [[at, at + value.length]], 0);
  return withEvidence + "/" + without;
}

Deno.test("canonical proof: the seven confirmed wrong writes are refused identically on both routes", () => {
  for (const [context, key, subject, predicate, value, expected] of [
    ["Our budget is only 5000.", "budget", "Our budget", "is", "5000", "QUALIFIED/QUALIFIED"],
    ["Our budget is just 5000.", "budget", "Our budget", "is", "5000", "QUALIFIED/QUALIFIED"],
    ["Our budget is 5000.", "budget_limit", "Our budget", "is", "5000", "MISMATCH/MISMATCH"],
    ["We have 30 guests.", "party_size", "We", "have", "30", "MISMATCH/MISMATCH"],
    ["My desk is 4 kg wide.", "desk_width", "My desk", "is", "4 kg", "MISMATCH/MISMATCH"],
    ["My parcel is 30 cm heavy.", "parcel_weight", "My parcel", "is", "30 cm", "MISMATCH/MISMATCH"],
    ["I will pick up on 2026-99-99.", "pickup_date", "I", "will pick up on", "2026-99-99", "MISMATCH/MISMATCH"],
    ["I will pick up on 2026-02-30.", "pickup_date", "I", "will pick up on", "2026-02-30", "MISMATCH/MISMATCH"],
    ["I will pick up at 99:99.", "pickup_time", "I", "will pick up at", "99:99", "MISMATCH/MISMATCH"],
    ["I will pick up at 24:10.", "pickup_time", "I", "will pick up at", "24:10", "MISMATCH/MISMATCH"],
    ["Our workshop has 12 trainees.", "trainee_count", "Our workshop", "has", "12", "MISMATCH/MISMATCH"],
    ["Our group has 12 guests.", "party_size", "Our group", "has", "12", "MISMATCH/MISMATCH"],
    ["Our group has 12 guests.", "group_size", "Our group", "has", "12", "MISMATCH/MISMATCH"],
    ["My shelf measures 80 cm.", "shelf_width", "My shelf", "measures", "80 cm", "MISMATCH/MISMATCH"],
  ] as const) equal(both(context, key, subject, predicate, value), expected, context + " -> " + key);
});

Deno.test("canonical proof: the corresponding true relations are proved identically on both routes", () => {
  for (const [context, key, subject, predicate, value] of [
    ["Our budget is 5000.", "budget", "Our budget", "is", "5000"],
    ["Our budget is exactly 5000.", "budget", "Our budget", "is", "5000"],
    ["Our budget limit is 5000.", "budget_limit", "Our budget limit", "is", "5000"],
    ["We have 30 guests.", "guest_count", "We", "have", "30"],
    ["Our group has 12 guests.", "group_guest_count", "Our group", "has", "12"],
    ["Our group has 14 people.", "group_size", "Our group", "has", "14"],
    ["Our team has 9 members.", "team_size", "Our team", "has", "9"],
    ["My desk is 120 cm wide.", "desk_width", "My desk", "is", "120 cm"],
    ["My parcel is 4 kg heavy.", "parcel_weight", "My parcel", "is", "4 kg"],
    ["My shelf measures 80 cm.", "shelf_size", "My shelf", "measures", "80 cm"],
    ["I will pick up on 2026-12-09.", "pickup_date", "I", "will pick up on", "2026-12-09"],
    ["I will pick up on 29 February 2028.", "pickup_date", "I", "will pick up on", "29 February 2028"],
    ["I will pick up at 16:30.", "pickup_time", "I", "will pick up at", "16:30"],
    ["Our workshop has 12 trainees.", "workshop_trainee_count", "Our workshop", "has", "12"],
    ["Our workshop has 12 trainees.", "event_trainee_count", "Our workshop", "has", "12"],
    ["Our fundraiser theme is coral.", "event_theme", "Our fundraiser", "theme", "coral"],
  ] as const) equal(both(context, key, subject, predicate, value), "PROVEN/PROVEN", context + " -> " + key);
});

Deno.test("canonical proof: Chinese day and clock literals are validated, never guessed", () => {
  const zh = (value: string, key: string) => registry("我" + value + "嚟攞。", [{key, subject: "我", predicate: "嚟攞", value}]);
  for (const [value, key] of [["星期四", "pickup_day"], ["十二月九號", "pickup_date"], ["下晝四點", "pickup_time"], ["晏晝三點半", "pickup_time"]] as const)
    equal(zh(value, key), "Y", value);
  for (const [value, key] of [["十三月九號", "pickup_date"], ["二月三十一號", "pickup_date"], ["下晝十五點", "pickup_time"], ["三點七十分", "pickup_time"]] as const)
    equal(zh(value, key), "n", value);
});

Deno.test("F3 equivalence: one predicate quote suffices because the server parses every role itself", () => {
  // Discontinuous relation: either contiguous segment identifies it.
  equal(one("Our group has 12 guests.", "group_guest_count", "Our group", "has", "12"), "Y", "left segment");
  equal(one("Our group has 12 guests.", "group_guest_count", "Our group", "guests", "12"), "Y", "right segment");
  equal(one("My desk is 120 cm wide.", "desk_width", "My desk", "wide", "120 cm"), "Y", "measure adjective segment");
  // The owned noun phrase may be split between subject and field predicate.
  equal(one("Our workshop theme is coral.", "event_theme", "Our workshop", "theme", "coral"), "Y", "field as predicate");
  equal(one("Our workshop theme is coral.", "event_theme", "Our workshop theme", "is", "coral"), "Y", "copula as predicate");
  // A qualifier, an unmodelled word or an extra argument cannot hide in or
  // between the quotes: the server's own parse of the conjunct rejects it.
  equal(one("Our group has only 12 guests.", "group_guest_count", "Our group", "has", "12"), "n", "operator");
  equal(one("Our group has 12 invited guests.", "group_guest_count", "Our group", "has", "12"), "n", "unmodelled word");
  equal(one("Our group has 12 guests per table.", "group_guest_count", "Our group", "guests", "12"), "n", "extra argument");
  // Roles never overlap each other, a sibling value or the owner alone.
  equal(one("Our group has 12 guests.", "group_guest_count", "Our group", "Our", "12"), "n", "owner as predicate");
  equal(one("Our group has 12 guests.", "group_guest_count", "Our group", "group has", "12"), "n", "predicate overlaps subject");
  equal(one("Our group has 12 guests.", "group_guest_count", "group", "has", "12"), "n", "subject not from the owner");
  equal(registry("I will pick up on Tuesday at 7am.", [
    {key: "pickup_day", subject: "I", predicate: "will pick up on", value: "Tuesday"},
    {key: "pickup_time", subject: "I", predicate: "Tuesday at", value: "7am"}]), "Yn", "a predicate may not borrow a sibling fact's value");
});

Deno.test("canonical proof: qualifiers are detected on every route and never erased", () => {
  for (const text of ["Our budget is only 5000", "just 5 people", "about 30 guests", "at most 900", "我哋只有20人", "預算大約係5000蚊", "最多900蚊"])
    assert(customerFactQualifierPresent(text), "qualifier: " + text);
  for (const text of ["Our budget is exactly 5000", "We currently have 30 guests", "我哋一共有22個人"])
    assert(!customerFactQualifierPresent(text), "value-neutral: " + text);
});

Deno.test("canonical proof: a catalogue relation that never reads the key needs a grounded key", () => {
  for (const [key, clause] of [["water_source", "I use well water"], ["water_source", "I use rainwater"], ["home_water_type", "我屋企用硬水"],
    ["water_source", "我們家中使用地下水"], ["occasion", "Woodland workshop"], ["bike_type", "My bike is a tandem"]] as const)
    assert(customerFactKeyGrounded(key, clause), key + " <- " + clause);
  for (const [key, clause] of [["hair_color", "I use well water"], ["hair_color", "My jacket is blue"], ["payment_method", "We use gas"],
    ["favourite_colour", "Our project is for a community exhibition"], ["type", "I use well water"], ["order_status", "Woodland workshop"]] as const)
    assert(!customerFactKeyGrounded(key, clause), key + " !<- " + clause);
});
