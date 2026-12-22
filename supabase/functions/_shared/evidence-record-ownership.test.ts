import { normalizeApplicabilityRows } from "./factual-evidence-selection.ts";
import { validateExactFactGrounding } from "./llm-router.ts";
import { subjectRecordPricesSupported, billingSupported } from "./record-price.ts";
import type { GroundingDemand, GroundingEvidenceItem, GroundingDemandResolution } from "./grounding-evidence.ts";
function equal(actual:unknown,expected:unknown){if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error(JSON.stringify({actual,expected}));}
const rows=[{number:1,allowed:[1,2,3]},{number:2,allowed:[4,5]}];
for(const [name,input,expected] of [
 ["duplicate positive union",[[1,1,3],[1,2],[2,4]],[[1,1,3,2],[2,4]]],
 ["duplicate positive overlap",[[1,1,2],[1,2,3],[2,4]],[[1,1,2,3],[2,4]]],
 ["original abstain/conflict",[[1],[2,-1]],[[1],[2,-1]]],
 ["out of scope",[[1,4],[1,2],[2,4]],null],
 ["conflict mixed",[[1,1],[1,-1],[2,4]],null],
 ["abstention mixed",[[1],[1,2],[2,4]],null],
 ["unknown demand",[[1,1],[3,4]],null],
 ["missing demand",[[1,1],[1,2]],null],
 ["reversed demand",[[2,4],[1,1]],null],
 ["repeated ID within row",[[1,1,1],[2,4]],null],
 ["negative with positive",[[1,-1,2],[2,4]],null],
 ["invalid number",[[1,1.5],[2,4]],null],
] as const) Deno.test("selector "+name,()=>equal(normalizeApplicabilityRows(input,rows),expected));

for(const [name,answer,source,expected] of [
 ["half-year to numeric","The loan period is 6 months.","借閱期半年。",true],
 ["half-year to words","The loan period is six months.","借閱期半年。",true],
 ["half-year to literal","The loan period is half a year.","借閱期半年。",true],
 ["literal to Han","借閱期半年。","The loan period is half a year.",true],
 ["year and a half is not half","The loan period is 6 months.","借閱期一年半。",false],
 ["no unit conversion","The loan period is 14 days.","借閱期兩星期。",false],
 ["unsupported half year","The loan period is half a year.","借閱期兩個月。",false],
 ["six months is not money","The fee is USD 6.","借閱期半年。",false],
 ["six words mismatch","The loan period is six months.","借閱期三個月。",false],
 ["model not duration","Model 6-Month.","借閱期半年。",false],
] as const) Deno.test("fixed equivalence "+name,()=>equal(validateExactFactGrounding(answer,source).ok,expected));

const demand:GroundingDemand={id:"d1",source_type:"product",request_scope:JSON.stringify({subjects:["Meteor telescope"]}),evidence_ids:["E1","E2"],missing_reasons:[],blocked:false};
function item(id:string,doc:string,content:string):GroundingEvidenceItem{return {id,document_id:doc,chunk_id:id,content,source_type:"Product",scope:"discovery_candidate",demand_ids:["d1"],demand_scopes:{d1:"discovery_candidate"},source_authority:{authority_class:"PUBLISHED_KB_SERVICE",currentness:"unknown",version:null,regions:[]}}}
const list=item("E1","catalogue","#### USD 38 [![Meteor telescope](https://example.invalid/a)](https://example.invalid/a) [**Meteor telescope**](https://example.invalid/a) #### USD 120 [![Comet tripod](https://example.invalid/b)](https://example.invalid/b) [**Comet tripod**](https://example.invalid/b) #### USD 38");
const detail=item("E2","detail","Meteor telescope. Selling price: USD 120. Includes lens cap.");
const res:GroundingDemandResolution={demand_id:"d1",status:"supported",evidence_ids:["E1","E2"]};
const supported=(answer:string,items:GroundingEvidenceItem[]=[list,detail],d:GroundingDemand=demand,r:GroundingDemandResolution=res)=>subjectRecordPricesSupported(answer,items,[d],[r]);
for(const [name,answer,expect] of [
 ["correct record","The record for Meteor telescope lists USD 120 (selling price).",true],
 ["adjacent price alone","The record for Meteor telescope lists USD 38 (selling price).",false],
 ["mixed record amounts","The record for Meteor telescope lists USD 38 (selling price) and USD 120 (selling price).",false],
 ["correct amount then adjacent comma","Meteor telescope: USD 120, USD 38.",false],
 ["other facts still allowed","Meteor telescope includes a lens cap.",true],
] as const)Deno.test("record guard "+name,()=>equal(supported(answer),expect));
Deno.test("correct one-price detail unchanged",()=>equal(supported("Meteor telescope USD 120.",[detail]),true));
Deno.test("single subject catalogue title bound",()=>equal(supported("Meteor telescope USD 120.",[list]),true));
Deno.test("table multiple products no price pooling",()=>equal(supported("Meteor telescope USD 38.",[item("E1","table","| Meteor telescope | USD 120 |\n| Comet tripod | USD 38 |")]),false));
Deno.test("table correct product",()=>equal(supported("Meteor telescope USD 120.",[item("E1","table","| Meteor telescope | USD 120 |\n| Comet tripod | USD 38 |")]),true));
Deno.test("same product one-off price alternatives",()=>equal(supported("Meteor telescope USD 120 (selling price), USD 150 (reference price).",[item("E2","detail","Meteor telescope. Selling price: USD 120. Reference price: USD 150.")]),true));
Deno.test("policy monthly fee remains existing billing contract",()=>{
 const policy={...demand,source_type:"policy" as const};
 const phrase="USD 25 / month";
 equal(supported(phrase,[item("E1","policy",phrase)],policy),true);
 equal(billingSupported(phrase,[phrase]),true);
});
Deno.test("Han adjacency does not conceal two source record prices",()=>{
  const row=item("E1","table","| Meteor telescope | 售價USD120 |\n| Comet tripod | 售價USD38 |");
  equal(supported("Meteor telescope售價USD38。",[row]),false);
  equal(supported("Meteor telescope售價USD120。",[row]),true);
});
Deno.test("source price ownership preserves written suffix currency",()=>{
  const row=item("E1","table","| Meteor telescope | 120 USD |\n| Comet tripod | 38 USD |");
  equal(supported("Meteor telescope costs 38 USD.",[row]),false);
  equal(supported("Meteor telescope costs 120 USD.",[row]),true);
});
Deno.test("a labelled main-page price survives related cards",()=>{
 const page=item("E1","main","# Meteor telescope\nPrice: USD 120\n[**Comet tripod**](https://example.invalid/b) #### USD 38\n[**Other stand**](https://example.invalid/c) #### USD 24");
 equal(supported("Meteor telescope USD 120 (selling price).",[page]),true);
 equal(supported("Meteor telescope USD 38 (selling price).",[page]),false);
 equal(supported("Meteor telescope USD 120 and USD 38.",[page]),false);
 const orphan=item("E1","main","Price: USD 120\n[**Comet tripod**](https://example.invalid/b) #### USD 38");
 equal(supported("Meteor telescope USD 120.",[orphan]),false);
 const secondary=item("E1","main","# Meteor telescope\n## Other record\nPrice: USD 120\n[**Comet tripod**](https://example.invalid/b) #### USD 38");
 equal(supported("Meteor telescope USD 120.",[secondary]),false);
});
