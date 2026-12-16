import { buildWarmHandoffPackage } from "../../supabase/functions/_shared/warm-handoff.ts";
import { inferCommerceCapabilities, aggregateCommerceCapabilities } from "../../supabase/functions/_shared/commerce-capability-runtime.ts";
import { createEmptyConversationCommerceState } from "../../supabase/functions/_shared/commerce-state-contract.ts";
import { deriveTypedCustomerMoneyFacts } from "../../supabase/functions/_shared/customer-money-facts.ts";
import { deriveTypedCustomerCalculation } from "../../supabase/functions/_shared/conversation-service-runtime.ts";
import { classifyHumanServiceDiscussion } from "../../supabase/functions/_shared/handoff-intent.ts";
import { selectCanonicalGrounding } from "../../supabase/functions/_shared/canonical-grounding.ts";
import { resolveCanonicalKbDirectAnswer } from "../../supabase/functions/_shared/canonical-kb-direct-answer.ts";
import type { KBDocumentCandidate } from "../../supabase/functions/_shared/deterministic-kb-client.ts";

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

Deno.test("R4B handoff keeps literal cross-industry customer topics and chronological last request", () => {
  for (const topic of ["延長絲巾退換期限", "訂閱授權無法登入", "預約課程時段", "批發包裝報價", "冷氣維修"]) {
    const oldest = { role: "visitor", content: topic };
    const newest = { role: "visitor", content: "而家請轉真人，跟進我剛才的要求。" };
    const before = JSON.stringify([newest, oldest]);
    const result = buildWarmHandoffPackage([newest, oldest], "R2", "newest_first");
    assert(result.last_customer_request === newest.content.normalize("NFKC") && result.customer_goal === newest.content.normalize("NFKC"), "last request selected from wrong history end");
    assert(result.conversation_summary === `${topic} / ${newest.content}`.normalize("NFKC"), "literal topic or chronology lost");
    assert(!result.known_facts.some((f) => f.label === "Product"), "word-list category manufactured a product fact");
    assert(JSON.stringify([newest, oldest]) === before, "handoff reordered caller-owned history");
    assert(JSON.stringify(result) === JSON.stringify(buildWarmHandoffPackage([oldest, newest], "R2")), "history order changed handoff semantics");
  }
});

Deno.test("R4B handoff excludes assistant product claims from customer topic evidence", () => {
  const result = buildWarmHandoffPackage([
    { role: "visitor", content: "我想查核訂閱登入問題" },
    { role: "assistant", content: "冷氣型號 FAKE-77 已確認安裝" },
    { role: "visitor", content: "轉真人" },
  ]);
  assert(!result.known_facts.some((f) => f.value.includes("FAKE-77")), "assistant claim became customer fact");
  assert(!result.conversation_summary.includes("冷氣"), "assistant changed customer summary topic");
});

Deno.test("R4B handoff known facts select newest literal value after chronology normalization", () => {
  const result = buildWarmHandoffPackage([
    { role: "visitor", content: "Hong Kong model NEW-22; order number NEW-333" },
    { role: "visitor", content: "Taiwan model OLD-11; order number OLD-444" },
  ], "takeover", "newest_first");
  assert(result.known_facts.find((f) => f.label === "Model")?.value === "NEW-22", "stale model selected");
  assert(result.known_facts.find((f) => f.label === "Order reference")?.value === "NEW-333", "stale order selected");
  assert(result.known_facts.find((f) => f.label === "Region")?.value === "Hong Kong", "stale region selected");
});

Deno.test("R4B bare capability words cannot establish installation or site requirements", () => {
  for (const text of ["安裝", "不要安裝", "有安裝服務嗎？", "install setup mounting at the window", "software installation requires no site visit"]) {
    const capabilities = inferCommerceCapabilities(text, "unknown");
    assert(!capabilities.requires_installation && !capabilities.requires_site_check, "literal mention became positive requirement");
  }
  const state = createEmptyConversationCommerceState();
  state.entities.push({ entity_id: "customer-item", category: "unknown", status: "researching", quantity: 1,
    attributes: { product_name: "customer-item", capabilities: { requires_installation: true, requires_site_check: true } },
    constraints: {}, provenance: { source_type: "customer", source_message_id: "source-owned" } });
  const accepted = aggregateCommerceCapabilities(state);
  assert(accepted.requires_installation && accepted.requires_site_check, "accepted structured capabilities lost at display consumer");
});

Deno.test("R4B customer fee roles retain literal amounts without merchant-price authority", () => {
  assert(deriveTypedCustomerMoneyFacts("安裝服務").facts.length === 0, "role without amount minted a fact");
  const single = deriveTypedCustomerMoneyFacts("假設安裝每單 HKD 317").facts;
  assert(single.length === 1 && single[0].amount === 317 && single[0].role === "installation" && single[0].source === "customer_message", "literal amount/role/source lost");
  const mixed = deriveTypedCustomerMoneyFacts("安裝 HKD 317 HKD 929").facts;
  assert(mixed.length === 2 && mixed.every((f) => f.role === "amount" && f.charge_basis === "unspecified"), "ambiguous role acquired charge authority");
});

Deno.test("R4B historical fee recall is source-bound read-only calculation", () => {
  const input = { question: "假設每件 HKD 23，共2件，加上之前安裝費計算總額", current_source_message_id: "now",
    recent_messages: [{ id: "prior", role: "visitor", content: "之前安裝每單 HKD 317" }] };
  const result = deriveTypedCustomerCalculation(input);
  assert(result.status === "ready" && result.result === 363, "source-owned calculation lost");
  assert(result.current_price_authority === "NONE" && result.transaction_mutation === "NONE", "historical role promoted merchant authority");
  assert(result.terms.some((t) => t.source_message_id === "prior" && t.amount === 317), "historical amount lost exact message source");
  const foreignRole = deriveTypedCustomerCalculation({ ...input, recent_messages: [{ id: "assistant", role: "assistant", content: "之前安裝每單 HKD 317" }] });
  assert(foreignRole.status !== "ready", "assistant-authored price became customer-owned operand");
});

Deno.test("R4B service-process negative guard preserves mixed business requests", () => {
  for (const text of ["真人客服會回答絲巾退貨政策嗎？", "真人客服可以幫忙查訂閱費用嗎？", "真人客服會講冷氣安裝價格嗎？"]) {
    assert(classifyHumanServiceDiscussion(text).kind !== "control_or_process", "business question swallowed by process reply");
  }
});

function productAnswer(request: string, language: "en" | "zh-TW" | "zh-CN", tenant = "34") {
  const content = "商品型號: QZ-41 描述: cotton storage pouch 功能: reusable";
  const chunk = { document_id: "r4b-product", doc_id: "r4b-product", chunk_id: "r4b-chunk", content,
    title: "QZ-41", score: 0.96, chunk_type: "full_content" as const, source_type: "product", status: "published" as const };
  const document: KBDocumentCandidate = { document_id: "r4b-product", title: "QZ-41", source_type: "product", document_score: 0.96,
    chunks: [chunk], citations: [], meta: { document_score: 0.96, highest_chunk_score: 0.96, second_highest_chunk_score: 0,
      returned_summary_count: 0, returned_full_content_count: 1, dropped_without_document_id: 0, dropped_without_content: 0 },
    llm_context: { selected_document_id: "r4b-product", orientation_summary: null,
      full_content_evidence: [{ document_id: "r4b-product", chunk_id: "r4b-chunk", content, score: 0.96, source_type: "product" }] },
    authority: { tenant_id: "34", publication_state: "published", currentness: "current", entity_ids: ["QZ-41"], regions: [], language: null,
      version: null, version_rank: null, updated_at: null, source_priority: null, claims: [] } };
  const selection = selectCanonicalGrounding([document], { minScore: 0.45, requirePublished: true, requestText: request,
    currentTurnText: request, expectedTenantId: tenant, expectedEntityIds: ["QZ-41"], requiresCurrentKb: true });
  return resolveCanonicalKbDirectAnswer({ request, selection, language });
}

Deno.test("R4B generic suitability never invents a room, area or installation condition", () => {
  for (const [request, language] of [["Is QZ-41 suitable?", "en"], ["QZ-41 適唔適合？", "zh-TW"], ["QZ-41 适不适合？", "zh-CN"]] as const) {
    const result = productAnswer(request, language);
    assert(result && /QZ-41/.test(result.reply), "verified product identity disappeared");
    assert(!/room|房|面積|面积|site assessment|安裝|安装/i.test(result.reply), "generic suitability invented an industry-specific use");
    assert(result.evidence_chunks[0].chunk_id === "r4b-chunk", "display changed citation ownership");
  }
});

Deno.test("R4B area-only display repeats source amount without inventing a room", () => {
  const result = productAnswer("QZ-41 suitable for 83呎嗎？", "zh-TW");
  assert(result?.reply.includes("83呎") && !result.reply.includes("房"), "source area lost or industry default retained");
  assert(!result?.reply.includes("現場評估"), "non-room request acquired site-assessment requirement");
});

Deno.test("R4B negated and compound room words cannot add a site-assessment requirement", () => {
  for (const [request, language] of [["Is QZ-41 suitable for 200 sq ft outdoors, not a room?", "en"], ["QZ-41 80平方呎花房貼紙適唔適合？", "zh-TW"]] as const) {
    const result = productAnswer(request, language);
    assert(result && !/site assessment|現場評估|房夠|房间|suitable room area/i.test(result.reply), "literal room word acquired suitability authority");
  }
});

Deno.test("R4B neutral suitability still rejects a different tenant's evidence", () => {
  assert(productAnswer("Is QZ-41 suitable?", "en", "foreign") === null, "display fallback bypassed tenant authority");
});
