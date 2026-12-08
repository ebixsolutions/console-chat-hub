import type { CommerceSemanticFrame } from "./commerce-semantic-frame.ts";
import type { CommerceRuntimeOutcome } from "./commerce-state-runtime-base.ts";
import type { RecallCommerceSnapshot } from "./conversation-recall.ts";
import { isReadingMixedQuantityRevision } from "./commerce-semantic-adapter.ts";
import { verifyCommerceQuantityEvidence } from "./commerce-state-contract.ts";
import { isEvidenceOnlyCustomerFactUpdate } from "./commerce-fact-evidence.ts";
import { sourceBoundInformationSeeking } from "./commerce-state-authority.ts";
import { verifyEntityLifecycleTransition } from "./b2-journey-progress-contract.ts";
import { classifyNaturalCustomerIntent, requiresCurrentMerchantEvidence } from "./natural-customer-response.ts";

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
