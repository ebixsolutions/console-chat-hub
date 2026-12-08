import type { CommerceSemanticFrame } from "./commerce-semantic-frame.ts";
import { sourceBoundRequirementAddition, type CommerceRuntimeOutcome } from "./commerce-state-runtime-base.ts";
import type { RecallCommerceSnapshot } from "./conversation-recall.ts";
import { isReadingMixedQuantityRevision } from "./commerce-semantic-adapter.ts";
import { verifyCommerceQuantityEvidence, type ConversationCommerceState } from "./commerce-state-contract.ts";
import { isEvidenceOnlyCustomerFactUpdate } from "./commerce-fact-evidence.ts";
import { sourceBoundInformationSeeking, f4ExactMixedDemandPartition } from "./commerce-state-authority.ts";
import { verifyEntityLifecycleTransition, b2JourneyTransactionBoundary } from "./b2-journey-progress-contract.ts";
import { classifyNaturalCustomerIntent, requiresCurrentMerchantEvidence } from "./natural-customer-response.ts";

import { f4MemorySourceDisposition, type CanonicalConversationMemory } from "./conversation-long-memory.ts";
import { customerOwnedDisplayLabel, safeCustomerDisplayText } from "./commerce-subject-resolution.ts";
import { matchesReferenceLabel } from "./industry-agent-registry.ts";

const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.entries(value)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => JSON.stringify(key) + ":" + canonical(item)).join(",") + "}";
  return JSON.stringify(value);
};

/** The writer already proves exact source spans, the state transition and its
 * complete readback. This admission rebinds that result to the handler's scoped
 * snapshot. A model classification, successful transport or reason alone is
 * never sufficient; the existing Memory/B2/human-control commit still follows. */
export function isCommittedCustomerOwnedMutation(input: {
  company_id: string;
  conversation_id: string;
  source_message_id: string;
  text: string;
  source_verified: boolean;
  frame: CommerceSemanticFrame | null;
  outcome: CommerceRuntimeOutcome | null;
  snapshot: RecallCommerceSnapshot | null;
}): boolean {
  const { frame: f, outcome: o, snapshot: s } = input;
  if (!input.source_verified || !input.company_id || !input.conversation_id ||
      !input.source_message_id || !f || !o || !s || f.confidence < .72 ||
      f.ambiguity.is_ambiguous || f.requested_facts.length || !f.demands?.length ||
      f.demands.some(d => (d.source_type !== "general" &&
        !(d.source_type === "unknown" && o.reason === "reading_add_requirements_committed")) || d.requested_facts.length ||
        d.ambiguity.is_ambiguous) ||
      [f.transaction_state, f.payment_state, f.booking_state, f.fulfillment_state]
        .some(state => state !== "none" && state !== "unknown") ||
      /[?？]/u.test(input.text) || sourceBoundInformationSeeking(input.text) ||
      requiresCurrentMerchantEvidence(classifyNaturalCustomerIntent(input.text)) ||
      o.authority !== "CONVERSATION_STATE" || o.persist_result !== "success" ||
      o.route !== "commerce_state_answer" || !o.reply?.trim() ||
      !Number.isSafeInteger(o.revision) || o.revision < 1 ||
      s.company_id !== input.company_id || s.conversation_id !== input.conversation_id ||
      s.source_message_id !== input.source_message_id || s.revision !== o.revision) return false;

  if(o.reason==="reading_partial_quantity_committed"){
    if(!isReadingMixedQuantityRevision(f))return false;
    const target=s.state.entities.find(e=>e.entity_id===f.entities[0].entity_ref);
    return !!target&&target.provenance.source_type==="customer"&&target.provenance.source_message_id===input.source_message_id&&
      target.quantity_evidence?.kind==="literal"&&target.quantity_evidence.source_message_id===input.source_message_id&&
      target.quantity_evidence.state_revision===s.revision&&target.quantity===f.entities[0].quantity&&
      target.attributes.unit===f.entities[0].unit&&
      o.state_path===`entities.${s.state.entities.indexOf(target)}.quantity`&&
      verifyCommerceQuantityEvidence(target,{...input,revision:s.revision},[{id:input.source_message_id,content:input.text}]);
  }
  if (o.reason === "reading_customer_facts_committed") {
    if(!isEvidenceOnlyCustomerFactUpdate(f)||!o.source_owned_add_context_facts?.length||
      o.source_owned_add_context_facts.length!==f.customer_facts?.length)return false;
    const facts=s.state.customer_constraints.customer_reported_facts;
    if(!facts||typeof facts!=="object"||Array.isArray(facts))return false;
    const rows=facts as Record<string,{value:unknown;provenance?:{source_type?:string;source_message_id?:string}}>;
    return o.source_owned_add_context_facts.every(fact=>rows[fact.key]?.provenance?.source_type==="customer"&&
      rows[fact.key].provenance?.source_message_id===input.source_message_id&&
      canonical(rows[fact.key].value)===canonical(fact.value));
  }
  if (o.reason === "reading_add_requirements_committed") {
    return f.operation === "ADD_ITEM" && f.intent === "customer_requirement" && !f.additive;
  }
  if (o.reason === "reading_relative_quantity_committed") {
    return f.operation === "SET_QUANTITY" && ["customer_requirement", "customer_lifecycle"].includes(f.intent) &&
      f.additive && f.customer_correction;
  }
  if (o.reason !== "authoritative_scoped_lifecycle_applied" ||
      !["CANCEL_ITEM", "REMOVE_ITEM", "DEFER"].includes(f.operation) ||
      f.intent !== "customer_lifecycle" || f.additive) return false;
  const proof = o.trusted_lifecycle_commit;
  if (!proof || proof.contract !== "entity-lifecycle-commit-v1" ||
      proof.company_id !== input.company_id || proof.source_message_id !== input.source_message_id ||
      proof.source_text !== input.text || proof.committed_revision !== s.revision ||
      proof.previous_revision !== s.revision - 1 || proof.reply !== o.reply ||
      !proof.target_entity_ids.length || canonical(proof.committed_state) !== canonical(s.state)) return false;
  const transition = verifyEntityLifecycleTransition(input.text, proof.previous_state, s.state,
    input.source_message_id, null, proof.reading);
  return transition.valid && canonical(transition.targetIds) === canonical(proof.target_entity_ids) &&
    canonical(transition.plans) === canonical(proof.plans);
}


/** The semantic decoder normalizes NFKC/whitespace. Recover a unique exact
 * raw interval before partitioning, never shift the original quantity span.
 * Prefix equality excludes normalization across the proposed boundaries. */
function rawDemandQuote(source:string,quote:string):string|null {
  if(source.length>1600||!quote||quote.length>1600)return null;
  const normalize=(v:string)=>v.normalize("NFKC").replace(/\s+/gu," ");
  const whole=normalize(source).trimStart(),q=normalize(quote).trim();
  const at=whole.indexOf(q);if(at<0||whole.indexOf(q,at+1)>=0)return null;
  const starts:number[]=[],ends:number[]=[];
  for(let i=0;i<=source.length;i++){
    const pre=normalize(source.slice(0,i)).trimStart();
    if(pre.length===at&&whole.startsWith(pre))starts.push(i);
    if(pre.length===at+q.length&&whole.startsWith(pre))ends.push(i);
  }
  const matches=starts.flatMap(a=>ends.filter(b=>b>a&&source.slice(a,b).trim()===source.slice(a,b)&&normalize(source.slice(a,b))===q).map(b=>source.slice(a,b)));
  return matches.length===1?matches[0]:null;
}

/** R27 option Yi: prove recorded requirements independently of the proposed
 * read selector. The selector is Reading-owned under the explicit offline
 * engineering decision; it is not independent proof of question meaning.
 * The caller retains every original merchant/risk/control/revision guard. */
export function committedRequirementsReadback(input:{
  company_id:string;conversation_id:string;source_message_id:string;text:string;
  source_verified:boolean;frame:CommerceSemanticFrame|null;outcome:CommerceRuntimeOutcome|null;
  snapshot:RecallCommerceSnapshot|null;previous:ConversationCommerceState|null;previous_revision:number;
  memory:CanonicalConversationMemory|null;rows:ReadonlyArray<{id:string;content:string}>;
  language:string;
}):string|null {
  const {frame:f,outcome:o,snapshot:s,previous:p,memory:m}=input;
  if(!input.source_verified||!input.company_id||!input.conversation_id||!input.source_message_id||!f||!o||!s||!p||!m||
    f.operation!=="ADD_ITEM"||f.confidence<.72||f.ambiguity.is_ambiguous||f.additive||f.customer_correction||
    f.explicit_negations.length||f.customer_facts?.length||f.requested_facts.some(k=>k!=="current_requirements")||
    !f.demands?.length||f.demands.length<2||!f.entities.length||f.entities.some(e=>e.quantity===null||Object.keys(e.attributes).length||Object.keys(e.constraints).length)||
    [f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].some(v=>v!=="none"&&v!=="unknown")||
    o.persist_result!=="success"||o.revision!==s.revision||s.revision!==input.previous_revision+1||
    s.company_id!==input.company_id||s.conversation_id!==input.conversation_id||s.source_message_id!==input.source_message_id||
    m.company_id!==input.company_id||m.conversation_id!==input.conversation_id||m.source_message_id!==input.source_message_id||m.commerce_state_revision!==s.revision||
    canonical(b2JourneyTransactionBoundary(p))!==canonical(b2JourneyTransactionBoundary(s.state)))return null;
  const active=s.state.entities.filter(e=>!["cancelled","deferred","superseded"].includes(e.status));
  if(!active.length||active.length>24||new Set(active.map(e=>e.entity_id)).size!==active.length)return null;
  const labels=active.map(customerOwnedDisplayLabel);if(labels.some(l=>!l))return null;
  const reads=f.demands.filter(d=>d.requested_facts.length===1&&d.requested_facts[0]==="current_requirements");
  if(!reads.length||f.demands.some(d=>d.source_type!=="general"||d.ambiguity.is_ambiguous||d.explicit_negations.length||d.customer_correction||Object.keys(d.constraints).length||
    (d.requested_facts.length>0&&!reads.includes(d)))||reads.some(d=>d.subject_refs.some(ref=>!active.some(e=>e.entity_id===ref)&&!f.entities.some(e=>e.entity_ref===ref))))return null;
  const raw=f.demands.map(d=>rawDemandQuote(input.text,d.source_quote));
  if(raw.some(q=>q===null))return null;
  const split=f4ExactMixedDemandPartition(input.text,f.demands.map((d,i)=>({quote:raw[i]!,merchant:reads.includes(d)})));
  if(!split)return null;
  const declarations=f.demands.filter(d=>!reads.includes(d));
  // Reuse the pure declaration writer's full-span ownership/binding proof
  // against the exact prior state. Padding the independent read preserves
  // the literal quantity token offsets in the original visitor message.
  const projection={...f,demands:declarations,requested_facts:[]};
  const checked=sourceBoundRequirementAddition({...input,text:split.text.trimEnd(),language:input.language==="en"?"en":input.language==="zh-CN"?"zh-CN":"zh-TW",semantic_frame:projection,
    history:input.rows.map(row=>({...row,role:"visitor"}))},p,input.previous_revision);
  if(checked?.kind!=="handled"||checked.bindings.length!==f.entities.length||!checked.bindings.length||checked.bindings.some(b=>!!b.previous||!b.evidence||b.evidence.kind!=="literal"))return null;
  const ids=new Set(checked.bindings.map(b=>b.entity_id));
  if(ids.size!==checked.bindings.length||canonical(s.state.entities.filter(e=>!ids.has(e.entity_id)))!==canonical(p.entities))return null;
  if(checked.bindings.some(b=>{const e=s.state.entities.find(e=>e.entity_id===b.entity_id);return !e||e.status!=="tentative"||e.provenance.source_message_id!==input.source_message_id||e.quantity!==b.quantity||e.attributes.unit!==b.unit||canonical(e.quantity_evidence)!==canonical(b.evidence)||customerOwnedDisplayLabel(e)!==safeCustomerDisplayText(b.proposed.name,b.entity_id);} ))return null;
  // Memory is a consistency/fence check only. Never use its raw values to
  // answer, or reuse a rejected/compacted Visitor message as evidence.
  if(m.active_entities.length!==active.length||active.some(e=>m.active_entities.filter(a=>a.entity_id===e.entity_id).length!==1))return null;
  const rows=input.rows;
  if(new Set(rows.map(r=>r.id)).size!==rows.length||rows.find(r=>r.id===input.source_message_id)?.content!==input.text)return null;
  const items:string[]=[];
  for(const e of active){
    const label=customerOwnedDisplayLabel(e);const sid=e.provenance.source_message_id;
    if(!label||!sid||f4MemorySourceDisposition(m,sid)!=="ordinary"||e.provenance.source_type!=="customer"||e.status!=="tentative")return null;
    const source=rows.find(r=>r.id===sid);
    if(!source||!matchesReferenceLabel(source.content,label)||Object.keys(e.constraints).length||Object.keys((e.attributes.semantic_attributes??{}) as object).length)return null;
    if(e.quantity!==null){const proof=e.quantity_evidence;if(!proof||proof.kind!=="literal"||f4MemorySourceDisposition(m,proof.source_message_id)!=="ordinary"||!verifyCommerceQuantityEvidence(e,{...input,revision:s.revision},rows))return null;items.push(`${label}: ${e.quantity} ${proof.unit}`);}
    else {if(e.quantity_evidence)return null;items.push(label);}
  }
  const recap=(input.language==="en"?"Your recorded requirements in this conversation: ":input.language==="yue-HK"?"呢個對話已記低嘅需求：":input.language==="zh-CN"?"本次对话已记录的需求：":"本次對話已記錄的需求：")+items.join(input.language==="en"?"; ":"；")+(input.language==="en"?".":"。");
  return recap+"\n"+(input.language==="en"?"If you need store information, I can look it up for you.":input.language==="yue-HK"?"如果你想查店舖資料，我可以幫你查。":input.language==="zh-CN"?"如需查询店铺资料，我可以帮你查询。":"如需查詢店舖資料，我可以幫你查詢。");
}
