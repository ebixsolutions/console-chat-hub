import { validateExactFactGrounding } from "./llm-router.ts";
import { billingSupported, recordPriceInstruction } from "./record-price.ts";
import { applicabilitySystem } from "./factual-evidence-selection.ts";

function check(ok: boolean, message: string) {
  if (!ok) throw new Error(message);
}

// Public synthetic multilingual, cross-domain comparators.
// All assertions run against actual product helpers, not a replica.
const equalDurations: Array<[string,string]> = [
  ["The archive has a 3-month retention period.", "館藏記錄保留三個月。"],
  ["The course includes 12 weeks of access.", "課程權限維持十二個星期。"],
  ["借閱期係三個星期。", "The loan lasts 3 weeks."],
  ["申請審核期為十二個月。", "The review period is 12 months."],
  ["服務時段係兩個星期。", "The service window is 2 weeks."],
  ["保存期限為三個月。", "Retention is 3-month."],
  ["Access lasts 21 days.", "使用期二十一天。"],
  ["工序需要三小時。", "The process takes 3 hours."],
  ["Membership lasts 3 months.", "會員資格維持三個月。"],
];
for(const [answer,source] of equalDurations) Deno.test("exact equivalent duration: "+answer,()=>{
  const r=validateExactFactGrounding(answer,source);
  check(r.ok, JSON.stringify(r));
});
const forbidden: Array<[string,string]> = [
  ["The wait is 12 months.", "等候期一年。"],
  ["The wait is 12 weeks.", "等候期十二個月。"],
  ["借閱期為四個月。", "The loan is 3 months."],
  ["The fee is NT$12.", "使用期十二個月。"],
  ["The fee is 12.", "使用期十二個月。"],
  ["The fee is USD 3.", "使用期三個月。"],
  ["The product identifier is 3-MONTH.", "使用期三個月。"],
  ["The identifier is QX-3-month.", "使用期三個月。"],
  ["The plan includes a 3-month extension.", "有效期三個星期。"],
  ["The course lasts 12 months.", "月費12元，課期三個月。"],
  ["庫存為十二個月。", "The field says 12 units."],
  ["The run lasts 2 years.", "服務期二十年。"],
  ["The archive has a 12-month term.", "期限約十二至十五個月。"],
  ["The installation warranty is 3 months.", "保存三個星期，合共三個單位。"],
  ["The record says HK$412.", "internal cost price: HK$412"],
  ["The term lasts 3-monthsX.", "The term is 3 months."],
];
for(const [answer,source] of forbidden) Deno.test("not an equivalent duration: "+answer,()=>{
  check(!validateExactFactGrounding(answer,source).ok,"unexpected allow");
});
const offer="Library membership monthly NT$99 for the first 3 months only";
Deno.test("verbatim recurring source fragment preserves all figures and qualifiers",()=>{
  check(billingSupported(offer,[offer]),"complete source fragment rejected");
});
Deno.test("cropping introductory period from recurring price is rejected",()=>{
  check(!billingSupported("Library membership monthly NT$99",[offer]),"promotion removed");
});
Deno.test("monthly fee cannot be inferred from annual equivalent",()=>{
  check(!billingSupported("Library membership monthly NT$90",["Library membership annual billing equivalent monthly NT$90"]),"annual to monthly");
});
Deno.test("new amount cannot be retained in partial answer",()=>{
  check(!validateExactFactGrounding("The fee is NT$199.",offer).ok,"invented price");
});
Deno.test("selector and recurring prompt preserve distinct facets and conditions",()=>{
  check(applicabilitySystem.includes("each requested fact")&&applicabilitySystem.includes("distinct facets"),"facets");
  check(recordPriceInstruction.includes("never payment conditions")&&recordPriceInstruction.includes("Never infer currency"),"conditions");
});
