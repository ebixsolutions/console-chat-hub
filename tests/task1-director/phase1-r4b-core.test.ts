/** R4(b) source execution only. These Reading fixtures do not prove model quality,
 * Hosted UAT or Supabase live persistence. Original tests and case IDs are intact. */
import { strict as assert } from "node:assert";
import { createEmptyConversationCommerceState, type CommerceEntity, type ConversationCommerceState } from "../../supabase/functions/_shared/commerce-state-contract.ts";
import { resolveCommerceAnswerAuthority, isCurrentRequirementsRecap } from "../../supabase/functions/_shared/commerce-state-authority.ts";
import { buildCommerceEntityHints, extractCommerceCalculationTerms, reduceTurn, requiresProfessionalSiteCheck, runCommerceStateRuntime, type CommerceStateDbClient, type CommerceRuntimeInput } from "../../supabase/functions/_shared/commerce-state-runtime-base.ts";
import { shouldRefreshCanonicalMemory } from "../../supabase/functions/_shared/conversation-resolution-contract.ts";
import { COMMERCE_SEMANTIC_FRAME_VERSION, type CommerceSemanticFrame, type CommerceSemanticCapabilities } from "../../supabase/functions/_shared/commerce-semantic-frame.ts";

const company = "a4000000-0000-4000-8000-000000000001";
const conversation = "a4000000-0000-4000-8000-000000000002";
const source = "a4000000-0000-4000-8000-000000000003";
const current = "a4000000-0000-4000-8000-000000000004";
const caps: CommerceSemanticCapabilities = {
  requires_delivery: false, supports_pickup: false, requires_installation: false,
  requires_booking: false, requires_quote: false, requires_site_check: false,
  digital_fulfilment: false, recurring_billing: false, rental_return: false, customization: false,
};
function state(name = "Festival lighting", status: CommerceEntity["status"] = "tentative") {
  const s = createEmptyConversationCommerceState();
  s.entities = [{ entity_id: "legacy:living_room", category: "historical_category", model: null,
    brand: null, quantity: 2, status, attributes: { product_name: name, quantity_basis: "customer_explicit", unit: "sets" },
    constraints: {}, provenance: { source_type: "customer", source_message_id: source } }];
  return s;
}
function reading(operation: CommerceSemanticFrame["operation"], s: ConversationCommerceState): CommerceSemanticFrame {
  return { version: COMMERCE_SEMANTIC_FRAME_VERSION, language: "en", operation, intent: "customer_requirement",
    topic: null, entities: s.entities.map(e => ({ entity_ref: e.entity_id, name: String(e.attributes.product_name),
      kind: "service", category_hint: null, sku: null, model: null, quantity: null, unit: null,
      attributes: {}, constraints: {}, capabilities: { ...caps }, confidence: 0.99 })),
    referents: [], demands: [], customer_facts: [], customer_correction: false, additive: false,
    explicit_negations: [], requested_facts: [], transaction_state: "none", payment_state: "none",
    booking_state: "none", fulfillment_state: "none", confidence: 0.99,
    ambiguity: { is_ambiguous: false, reasons: [], clarification_question: null } };
}
function turn(text: string, frame?: CommerceSemanticFrame | null): CommerceRuntimeInput {
  return { company_id: company, conversation_id: conversation, source_message_id: current,
    text, language: "en", history: [], semantic_frame: frame };
}
function hints(s: ConversationCommerceState) {
  return s.entities.map(e => ({ entity_id: e.entity_id, category: e.category,
    aliases: [String(e.attributes.product_name)], attributes: { ...e.attributes } }));
}

Deno.test("R4B CORE15 recap field words require the complete read-only speech act", () => {
  assert.equal(isCurrentRequirementsRecap("請總結目前要求：客廳面積"), true);
  assert.equal(isCurrentRequirementsRecap("客廳面積"), false);
  assert.equal(isCurrentRequirementsRecap("請總結目前要求：客廳面積，取消服務"), false);
});
for (const name of ["Festival lighting", "Workspace subscription", "修甲服務"]) {
  Deno.test(`R4B CORE16-18 exact source label controls status: ${name}`, () => {
    const s = state(name, "cancelled"), before = JSON.stringify(s);
    assert.equal(resolveCommerceAnswerAuthority({ question: `${name} status`, state: s }).known_value, "cancelled");
    for (const question of ["living room status", "客廳仲要嗎？", "bedroom status", "廚房狀態", "unrelated subscription status"]) {
      assert.notEqual(resolveCommerceAnswerAuthority({ question, state: s }).authority, "CONVERSATION_STATE", question);
    }
    assert.equal(JSON.stringify(s), before);
  });
}
Deno.test("R4B CORE16-18 duplicate and noncustomer identities remain unresolved", () => {
  const s = state(); s.entities.push({ ...structuredClone(s.entities[0]), entity_id: "second" });
  assert.notEqual(resolveCommerceAnswerAuthority({ question: "Festival lighting status", state: s }).authority, "CONVERSATION_STATE");
  s.entities = s.entities.slice(0, 1); s.entities[0].provenance.source_type = "system";
  assert.notEqual(resolveCommerceAnswerAuthority({ question: "Festival lighting status", state: s }).authority, "CONVERSATION_STATE");
});

for (const operation of ["ASK_FACT", "NO_STATE_CHANGE", "ASK_CALCULATION"] as const) {
  Deno.test(`R4B CORE19,28 contrary Reading cannot reactivate: ${operation}`, () => {
    const s = state("Festival lighting", "cancelled"), frame = reading(operation, s);
    const text = "restore Festival lighting";
    // The frozen extractor is a proposal generator, not a Reading authority.
    // Assert the actual reducer boundary; no contrary Reading may revive or
    // change the quantity/identity of the original customer-owned entity.
    const next = reduceTurn(s, turn(text, frame), hints(s));
    assert.equal(next.entities[0].status, "cancelled");
    assert.equal(next.entities[0].entity_id, s.entities[0].entity_id);
    assert.equal(next.entities[0].quantity, s.entities[0].quantity);
  });
}
Deno.test("R4B CORE19,28 named accepted reactivation keeps source target and no-frame contract", () => {
  for (const name of ["Festival lighting", "Workspace subscription"]) {
    const s = state(name, "cancelled"), text = `restore ${name}`;
    for (const frame of [reading("UPDATE_ITEM", s), null]) {
      const next = reduceTurn(s, turn(text, frame), hints(s));
      assert.equal(next.entities.length, 1);
      assert.equal(next.entities[0].status, "tentative", name + ":" + (frame?.operation ?? "no-frame"));
      assert.equal(next.entities[0].entity_id, s.entities[0].entity_id);
    }
  }
});
Deno.test("R4B CORE28 source negation, condition and quotation never authorize restoration", () => {
  const s = state("Festival lighting", "cancelled");
  for (const text of ["do not restore Festival lighting", "If I restore Festival lighting", 'The guide says "restore Festival lighting"']) {
    for (const frame of [reading("UPDATE_ITEM", s), null]) {
      const next = reduceTurn(s, turn(text, frame), hints(s));
      assert.equal(next.entities[0].status, "cancelled", text);
    }
  }
});
Deno.test("R4B CORE28 ambiguous and wrong target reactivation has no authority", () => {
  const s = state("Festival lighting", "cancelled");
  for (const alter of ["ambiguous", "target", "confidence", "negation"] as const) {
    const frame = reading("UPDATE_ITEM", s);
    if (alter === "ambiguous") frame.ambiguity.is_ambiguous = true;
    if (alter === "target") frame.entities[0].entity_ref = "unrelated";
    if (alter === "confidence") frame.confidence = 0.60;
    if (alter === "negation") frame.explicit_negations = ["do not restore"];
    const next = reduceTurn(s, turn("restore Festival lighting", frame), hints(s));
    assert.equal(next.entities[0].status, "cancelled", alter);
  }
});

for (const text of ["installation release 42", "安裝版本 42", "The drainage guide is available", "Please discuss dismantle documentation", "add installation check?"]) {
  Deno.test(`R4B CORE29 noun alone cannot create a pending check: ${text}`, () => {
    const s = state();
    const next = reduceTurn(s, turn(text), []);
    assert.deepEqual(next.installation.pending_checks, []);
  });
}
Deno.test("R4B CORE29 explicit historical check commands preserve unrelated checks", () => {
  const s = state(); s.installation.pending_checks = ["installation_site_check"];
  const added = reduceTurn(s, turn("新增一項排水檢查，請師傅確認。"), []);
  assert.deepEqual(added.installation.pending_checks, ["installation_site_check", "drainage_check"]);
  const removed = reduceTurn(added, turn("取消排水檢查。"), []);
  assert.deepEqual(removed.installation.pending_checks, ["installation_site_check"]);
});
function checkFrame(s: ConversationCommerceState, text: string) {
  const frame = reading("UPDATE_ITEM", s); frame.entities[0].capabilities.requires_site_check = true;
  frame.demands = [{ question: text, source_quote: text, subject_refs: [s.entities[0].entity_id],
    source_type: "general", requested_facts: ["site_check"], constraints: {}, customer_correction: false,
    explicit_negations: [], ambiguity: { is_ambiguous: false, reasons: [], clarification_question: null } }];
  return frame;
}
Deno.test("R4B CORE29 source-bound capability supports an unfamiliar service", () => {
  const s = state("Acoustic consultation Z9"), text = "Please add a site check for Acoustic consultation Z9";
  const next = reduceTurn(s, turn(text, checkFrame(s, text)), hints(s));
  assert.deepEqual(next.installation.pending_checks, [text]);
  assert.equal(next.current_industry, null);
  assert.equal(next.entities.length, 1);
});
Deno.test("R4B CORE29 forged or read-only capability proposal cannot create a check", () => {
  const s = state(), text = "Please discuss Festival lighting";
  for (const alter of ["source", "subject", "ambiguous", "read-only"] as const) {
    const frame = checkFrame(s, text);
    if (alter === "source") frame.demands![0].source_quote = "unwritten site request";
    if (alter === "subject") frame.demands![0].subject_refs = ["unrelated"];
    if (alter === "ambiguous") frame.ambiguity.is_ambiguous = true;
    if (alter === "read-only") frame.operation = "ASK_FACT";
    assert.deepEqual(reduceTurn(s, turn(text, frame), hints(s)).installation.pending_checks, [], alter);
  }
});
Deno.test("R4B CORE30 safety route remains a veto, not a merchant promise", () => {
  assert.equal(requiresProfessionalSiteCheck("窗口夠唔夠安全安裝冷氣？"), true);
  assert.equal(requiresProfessionalSiteCheck("想預約師傅上門按摩"), false);
  const s = state(), before = JSON.stringify(s);
  const answer = resolveCommerceAnswerAuthority({ question: "Is remote approval safe?", state: s,
    unsafe_to_remote_confirm: true });
  assert.equal(answer.authority, "SAFE_PROFESSIONAL_CONFIRMATION");
  assert.equal(JSON.stringify(s), before);
});
Deno.test("R4B CORE31 calculation requires money roles or units, never service words", () => {
  const s = state();
  const options = { include_historical_state: true };
  assert.deepEqual(extractCommerceCalculationTerms(["installation 550; dismantle 250"], s, options).terms, []);
  assert.deepEqual(extractCommerceCalculationTerms(["consultation fee 550; licence price 250"], s, options).terms.map(t => t.value), [550, 250]);
  assert.deepEqual(extractCommerceCalculationTerms(["安裝費550元，窗架550元"], s, options).terms.map(t => t.value), [550, 550]);
});
Deno.test("R4B CORE31 retained historical quote is not counted twice", () => {
  const s = state(); s.quotes = [{ quote_id: "prior", entity_id: s.entities[0].entity_id,
    amount: 2000, currency: "HKD", quote_type: "customer_reported_historical", validity_status: "historical", conditions: {},
    provenance: { source_type: "customer", source_message_id: source } }];
  assert.deepEqual(extractCommerceCalculationTerms(["prior price 2000; service fee 150"], s,
    { include_historical_state: true }).terms.map(t => t.value), [2000, 150]);
});

Deno.test("R4B CORE24-27,32 room wording alone cannot create an industry entity or quantity", () => {
  for (const text of ["兩間房加個廳", "living room", "客廳", "安裝多"]) {
    const s = createEmptyConversationCommerceState();
    const next = reduceTurn(s, turn(text), buildCommerceEntityHints([text]));
    assert.deepEqual(next.entities, [], text);
    assert.equal(next.current_industry, null, text);
  }
});
Deno.test("R4B CORE33 source-explicit absence keeps generic scope and old industry history", () => {
  const s = state(); s.entities[0].attributes.sunlight = "strong_afternoon_sun";
  const text = "所有房間都冇下午西曬";
  const next = reduceTurn(s, turn(text), []);
  const facts = next.customer_constraints.customer_reported_facts as Record<string, { value: string; scope: string; source_text: string }>;
  assert.equal(facts.site_observation.value, "none");
  assert.equal(facts.site_observation.scope, "whole_premises");
  assert.equal(facts.site_observation.source_text, text);
  assert.equal(next.entities[0].attributes.sunlight, "strong_afternoon_sun");
  assert.equal(next.current_industry, null);
});

Deno.test("R4B CORE29 professional guidance retains current-source Memory receipt without Commerce mutation", () => {
  const unchanged = { authority: "SAFE_PROFESSIONAL_CONFIRMATION" as const,
    reply: "A qualified assessment is required.", state_path: null, revision: 7,
    persist_result: "no_semantic_change", reason: "remote_confirmation_not_safe_or_not_authoritative",
    route: "commerce_state_answer" as const };
  const input = { outcome: unchanged, explicit_handoff: false, customer_owned_delta: false, semantic_fact_delta: false };
  assert.equal(shouldRefreshCanonicalMemory(input), true);
  assert.equal(unchanged.persist_result, "no_semantic_change");
  assert.equal(unchanged.revision, 7);
  assert.equal(shouldRefreshCanonicalMemory({ ...input, outcome: { ...unchanged,
    authority: "CONVERSATION_STATE", persist_result: "read_only", reason: "read_only_current_requirements_recap" } }), false);
});

Deno.test("R4B legacy entity status: exact Visitor ID, literal Reading, same revision and no writes", async () => {
  for (const name of ["Studio equipment", "Workshop enrolment", "展示架"]) {
    const s = state(name, "cancelled"), proposal = reading("ASK_FACT", s);
    delete s.entities[0].attributes.product_name;
    proposal.requested_facts = ["entity_status"];
    proposal.referents = [{ref:s.entities[0].entity_id,source:"persistent_state",confidence:0.99}];
    const text = name + " status?";
    proposal.demands = [{question:text,source_quote:text,subject_refs:[s.entities[0].entity_id],
      source_type:"general",requested_facts:["entity_status"],constraints:{},customer_correction:false,
      explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}];
    const origin = {id:source,role:"visitor",content:"Cancel "+name+"."};
    let writes = 0, reads = 0, drift = false, missingScope = false;
    const db: CommerceStateDbClient = {
      from: () => ({select: () => ({eq: () => ({maybeSingle: async () => {
        reads++;
        return {data:{company_id:missingScope?undefined:company,conversation_id:conversation,
          revision:drift&&reads>1?8:7,state:s},error:null};
      }})})}),
      rpc: async () => { writes++; throw new Error("read_only_must_not_write"); },
    };
    const invoke = (frame: CommerceSemanticFrame, history: CommerceRuntimeInput["history"]) => {
      reads = 0;
      return runCommerceStateRuntime(db,{...turn(text,frame),history});
    };
    const before = JSON.stringify(s), valid = await invoke(proposal,[origin]);
    assert.equal(valid?.authority,"CONVERSATION_STATE",JSON.stringify(valid));
    assert.equal(valid?.state_path,"entities.0.status");
    assert.equal(valid?.persist_result,"read_only");
    assert.equal(valid?.revision,7);
    assert.match(valid?.reply??"",/cancelled/i);
    for (const history of [[], [{...origin,id:"wrong-source"}], [{...origin,role:"assistant"}],
      [origin,origin], [{...origin,content:"Cancel an unrelated item."}]]) {
      const result = await invoke(proposal,history);
      assert.equal(result?.authority,"INSUFFICIENT_INFORMATION",JSON.stringify(result));
      assert.equal(result?.reply,null);
    }
    const ambiguous = structuredClone(proposal);
    ambiguous.ambiguity.is_ambiguous = true;
    assert.equal((await invoke(ambiguous,[origin]))?.authority,"INSUFFICIENT_INFORMATION");
    const foreign = structuredClone(proposal);
    foreign.entities[0].entity_ref = "unrelated";
    assert.equal((await invoke(foreign,[origin]))?.authority,"INSUFFICIENT_INFORMATION");
    drift = true;
    assert.equal((await invoke(proposal,[origin]))?.authority,"INSUFFICIENT_INFORMATION");
    drift = false; missingScope = true;
    await assert.rejects(() => invoke(proposal,[origin]),/commerce_state_scope_mismatch/);
    assert.equal(writes,0);
    assert.equal(JSON.stringify(s),before);
    assert.notEqual(resolveCommerceAnswerAuthority({question:"legacy:living_room status",state:s}).authority,"CONVERSATION_STATE");
  }
});

Deno.test("P1 F1 professional site-check: five-category three-language valid-Reading parity", async () => {
  const locales = [
    { language: "zh-TW", names: ["冷氣機", "梳化", "電視掛牆架", "健身單車", "招牌燈箱"], question: (name: string) => name + " 安裝需唔需要師傅上門？", suffix: "安裝是否合適，要視乎實際現場情況，需由專業人員評估後才能確認。" },
    { language: "zh-CN", names: ["空调", "沙发", "电视挂墙架", "健身单车", "招牌灯箱"], question: (name: string) => name + " 安装需要师傅上门吗？", suffix: "安装是否合适，需视实际现场情况，由专业人员评估后才能确认。" },
    { language: "en", names: ["Air conditioner", "Sofa", "TV wall mount", "Exercise bicycle", "Sign lightbox"], question: (name: string) => "Does installation of " + name + " require an on-site technician?", suffix: "Installation suitability depends on the actual site conditions and requires an on-site assessment by a qualified professional." },
  ] as const;
  let cells = 0;
  for (const locale of locales) {
    let normalized: string | undefined;
    for (const name of locale.names) {
      const s = state(name), text = locale.question(name), frame = reading("ASK_FACT", s);
      frame.language = locale.language;
      frame.referents = [{ref:s.entities[0].entity_id,source:"persistent_state",confidence:0.99}];
      frame.requested_facts = ["site_check"];
      frame.demands = [{question:text,source_quote:text,subject_refs:[s.entities[0].entity_id],
        source_type:"general",requested_facts:["site_check"],constraints:{},customer_correction:false,
        explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}];
      const before = JSON.stringify(s);
      let writes = 0;
      const db: CommerceStateDbClient = {
        from: () => ({select: () => ({eq: () => ({maybeSingle: async () => ({
          data:{company_id:company,conversation_id:conversation,revision:7,state:s},error:null
        })})})}),
        rpc: async () => { writes++; throw new Error("professional_confirmation_must_not_write"); },
      };
      assert.equal(requiresProfessionalSiteCheck(text), true, text);
      const result = await runCommerceStateRuntime(db,{...turn(text,frame),language:locale.language,
        history:[{id:source,role:"visitor",content:name}]});
      assert.equal(result?.authority,"SAFE_PROFESSIONAL_CONFIRMATION",JSON.stringify(result));
      assert.equal(result?.revision,7);
      assert.equal(writes,0);
      assert.equal(JSON.stringify(s),before);
      const reply=result?.reply??"";
      assert.ok(reply.includes(name), "known item prefix lost: "+reply);
      assert.ok(reply.endsWith(locale.suffix),reply);
      const generic=reply.split(name).join("[ITEM]");
      assert.doesNotMatch(generic,/窗口|窗台|承托|墙|牆|window|wall|our technician|我哋師傅|我们的师傅/i);
      if(normalized===undefined)normalized=generic; else assert.equal(generic,normalized);
      cells++;
    }
  }
  assert.equal(cells,15);
});

Deno.test("P1 F1 explicit source-bound site-check command still mutates when professional safety vocabulary is present", () => {
  const s = state("Acoustic consultation Z9");
  const text = "Please add a site check for Acoustic consultation Z9 before installation with an on-site technician";
  assert.equal(requiresProfessionalSiteCheck(text), true);
  const next = reduceTurn(s, turn(text, checkFrame(s, text)), hints(s));
  assert.deepEqual(next.installation.pending_checks, [text]);
  assert.equal(next.entities.length, 1);
});
