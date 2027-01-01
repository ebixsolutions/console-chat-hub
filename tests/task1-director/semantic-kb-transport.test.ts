import { projectSemanticKbTransportQuery, type CurrentFactualDemand, type CurrentFactualRequest } from "../../supabase/functions/_shared/current-factual-request.ts";

function eq(actual: unknown, expected: unknown, label="assertion") {
  if (JSON.stringify(actual)!==JSON.stringify(expected)) throw Error(label+": "+JSON.stringify({actual,expected}));
}
function demand(quote: string, facts: string[], overrides: Partial<CurrentFactualDemand> = {}): CurrentFactualDemand {
  return {id:"demand-1",question:quote,source_quote:quote,subjects:[],subject_source_message_ids:[],source_type:"policy",
    requested_facts:facts,constraints:{},customer_correction:false,explicit_negations:[],
    ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null},...overrides};
}
function req(ds: CurrentFactualDemand[], overrides: Partial<CurrentFactualRequest>={}): CurrentFactualRequest {
 const q=ds.map(d=>d.source_quote).join("\n");
 return {version:"current-factual-request-1",source_message_id:"synthetic",original_question:q,interpretation_source:"semantic_demands",
 applicable:true,question:q,merchant_request:q,subject:null,subjects:[],requested_facts:ds.flatMap(d=>d.requested_facts),
 query:JSON.stringify({questions:ds}),answer_request:q,resolution:"explicit",subject_source_message_id:null,subject_source_message_ids:[],
 demands:ds,kb_required:true,transaction_required:false,unresolved_demand_ids:[],missing_evidence:[],topic_changed:false,context_turns:[],
 needs_subject_clarification:false,...overrides};
}
const cases=[
 ["English pickup setup",demand("How do I set up 7-11 shipping?",["shipping_setup"]),true],
 ["Cantonese pickup setup",demand("7-11 取貨點點設定？",["delivery_setup"]),true],
 ["English timed returns",demand("Return within 7-14 days?",["returns_period"]),true],
 ["Class scheduling",demand("Class transfer for 3-5 April?",["class_rescheduling"]),true],
 ["Venue policy",demand("Museum entry 10:00-19:00?",["opening_hours"]),true],
 ["Payment method rather than price",demand("How do I pay when collecting at 12-34?",["payment_methods"]),true],
 ["Shipping fee amount",demand("Shipping service 100-200?",["delivery_fee"]),false],
 ["Price comparison",demand("Price 100-200?",["price"]),false],
 ["Monetary typed nested constraint",demand("Shipping 100-200?",["delivery_terms"],{constraints:{selection:{budget:{minimum:100,maximum:200}}}}),false],
 ["Explicit currency with missed typed amount",demand("運費 100-200 元？",["delivery_terms"]),false],
 ["Current explicit source price with wrong semantic label",demand("How much does shipping 100-200 cost?",["delivery_terms"]),false],
 ["Unknown/product intent",demand("Model 12-34",["model_info"],{source_type:"unknown"}),false],
 ["Product implicit range",demand("Item 100-200?",["features"],{source_type:"product"}),false],
 ["No keyword requirement for policy identifier",demand("Form 12-34?",["registration_procedure"]),true],
] as const;
for(const [name,d,convert] of cases) Deno.test("semantic wire: "+name,()=>{
 const r=req([d]), before=JSON.stringify(r), out=projectSemanticKbTransportQuery(r);
 eq(JSON.stringify(r),before,"canonical request immutable");
 eq(out.includes("\u2011"),convert,"numeric hyphen behavior");
 eq(out.replaceAll("\u2011","-").match(/\d+/g)?.slice(0,d.source_quote.match(/\d+/g)?.length),d.source_quote.match(/\d+/g),"original digits");
 if (!convert) eq(out.includes(d.source_quote),true,"unchanged monetary or uncertain meaning");
 eq(out.includes("merchant policy and subject exceptions"),d.source_type==="policy","policy intent reaches wire");
});
Deno.test("semantic wire: mixed real price disables typography, keeps two demands",()=>{
 const a=demand("Delivery in 3-5 days?",["delivery_period"]);
 const b=demand("Price 100-200?",["price"],{id:"demand-2",source_type:"product"});
 const out=projectSemanticKbTransportQuery(req([a,b]));
 eq(out.split("\n").length,2);eq(out.includes("\u2011"),false);eq(out.includes(a.source_quote)&&out.includes(b.source_quote),true);
});
Deno.test("semantic wire: private and unbound/ambiguous demands are excluded, original unchanged",()=>{
 const a=demand("Course transfer 1-2?",["course_transfer"],{explicit_negations:["not cancellation"]});
 const b=demand("Private order 123456",["order_status"],{id:"b",source_type:"transaction"});
 const c=demand("UNBOUND 77-88",["policy"],{id:"c"});
 const d=demand("AMBIGUOUS 91-92",["policy"],{id:"d",ambiguity:{is_ambiguous:true,reasons:["ambiguous"],clarification_question:"Which one?"}});
 const r=req([a,b,c,d],{missing_evidence:[{demand_id:"c",reason:"source_quote_unbound"}]}),before=JSON.stringify(r);
 const out=projectSemanticKbTransportQuery(r);
 eq(out.split("\n").length,1);eq(out.includes("not cancellation"),true);
 for(const excluded of ["123456","UNBOUND","AMBIGUOUS","order status"])eq(out.includes(excluded),false);
 eq(JSON.stringify(r),before);
});
Deno.test("semantic wire: legacy / empty / over-budget keep admitted behavior",()=>{
 const r=req([demand("Delivery 1-2?",["delivery_period"])]);
 eq(projectSemanticKbTransportQuery({...r,interpretation_source:"legacy_compatibility"}),r.query);
 eq(projectSemanticKbTransportQuery({...r,query:""}),"");
 eq(projectSemanticKbTransportQuery({...r,demands:[]}),"");
 eq(projectSemanticKbTransportQuery({...r,demands:[{...r.demands[0],question:"x".repeat(1200)}]}),r.query);
});
