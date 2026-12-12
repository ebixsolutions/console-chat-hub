export const COMMERCE_STATE_VERSION = "commerce-state-1.0.0" as const;

export type CommerceEntityStatus =
  | "researching"
  | "tentative"
  | "confirmed"
  | "deferred"
  | "cancelled";

export type CommerceQuoteType =
  | "customer_reported_historical"
  | "staff_reported_historical"
  | "current_verified"
  | "unverified";

export type CommerceQuoteValidity =
  | "unknown"
  | "historical"
  | "current"
  | "expired"
  | "superseded"
  | "invalid";

export type CommerceFunnelStage =
  | "discovery"
  | "research"
  | "consideration"
  | "quotation"
  | "checkout_ready"
  | "order_pending_confirmation"
  | "order_confirmed"
  | "post_purchase";

export type CommerceQuotationStatus =
  | "none"
  | "draft"
  | "pending_verification"
  | "verified"
  | "accepted"
  | "expired"
  | "cancelled";

export type CommerceOrderStatus =
  | "none"
  | "draft"
  | "pending_confirmation"
  | "confirmed"
  | "cancelled"
  | "completed";

export type CommercePaymentStatus =
  | "none"
  | "pending_quote"
  | "pending_payment"
  | "paid"
  | "failed"
  | "refunded"
  | "partially_refunded";

export interface CommerceProvenance {
  source_type:
    | "customer"
    | "human_agent"
    | "kb"
    | "system"
    | "tool"
    | "derived";
  source_message_id?: string | null;
  source_reference?: string | null;
  recorded_at?: string | null;
}

export interface CommerceEntity {
  entity_id: string;
  category: string;
  brand?: string | null;
  model?: string | null;
  quantity: number | null;
  quantity_evidence?: CommerceQuantityEvidence | null;
  status: CommerceEntityStatus;
  attributes: Record<string, unknown>;
  constraints: Record<string, unknown>;
  provenance: CommerceProvenance;
}

/** Server-bound field lineage. A later update to another entity field cannot
 * become the source of an earlier quantity. Values remain subject to the
 * scoped Visitor-source read when consumed; this is not model authority. */
export interface CommerceQuantityEvidence {
  version: 1;
  kind: "literal" | "derived";
  company_id: string;
  conversation_id: string;
  entity_id: string;
  source_message_id: string;
  state_revision: number;
  value: number;
  unit: string;
  token: { text: string; start: number; end: number; value: number };
  base?: { value: number; state_revision: number; evidence: CommerceQuantityEvidence };
  delta?: number;
  /** Only a derived relative count may inherit a previously attested unit. */
  unit_source?: "attested_base";
}

/** Old unattested zeroes represented absence. This is read compatibility,
 * never a migration or a licence to turn an unknown value into zero. */
export function knownCommerceQuantity(entity: Pick<CommerceEntity, "quantity" | "attributes" | "provenance" | "quantity_evidence">): number | null {
  const value = entity.quantity;
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  if (value === 0 && !entity.quantity_evidence) return null;
  return value;
}

export function totalKnownCommerceQuantity(entities: readonly CommerceEntity[]): number | null {
  const values = entities.map(entity=>entity.attributes.quantity_basis==="system_default"?null:knownCommerceQuantity(entity));
  return values.some(value => value === null) ? null : (values as number[]).reduce((sum, value) => sum + value, 0);
}

export interface CommerceQuantityToken { text: string; start: number; end: number; value: number; unit: string }

export function quantityTokenValue(token: string): number | null {
  const text = token.normalize("NFKC").trim().toLowerCase().replace(/−/g, "-").replace(/^[負负]/u, "-").replace(/^正/u,"+").replace(/^(?:minus|negative)\s+/u,"-").replace(/^(?:plus|positive)\s+/u,"+");
  if (/^[+-]?\d+(?:\.\d+)?$/.test(text)) return Number(text);
  if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/u.test(text)) return Number(text.replace(/,/g,""));
  if (/^[+-]/u.test(text)) { const body=text.slice(1).trim(); if(/^[+\-−負负正]/u.test(body))return null; const value=quantityTokenValue(body); return value===null?null:(text[0]==="-"?-value:value); }
  const digits: Record<string, number> = {零:0,〇:0,一:1,二:2,兩:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
  if (/^[零〇一二兩两三四五六七八九]{2,}$/.test(text)) return Number([...text].map(char=>digits[char]).join(""));
  const powers: Record<string, number> = {十:10,百:100,千:1000,萬:10000,万:10000};
  if (/^[零〇一二兩两三四五六七八九十百千萬万]+$/.test(text)) {
    if(/[零〇][十百千萬万]/u.test(text)||(text.match(/[萬万]/gu)??[]).length>1)return null;
    let total=0,part=0,digit=0,lastPower=10000;
    for (const char of text) {
      if (char in digits) digit=digits[char];
      else if (powers[char]>=10000) { total+=(part+digit||1)*powers[char];part=0;digit=0;lastPower=10000; }
      else { if(powers[char]>=lastPower)return null;lastPower=powers[char];part+=(digit||1)*powers[char];digit=0; }
    }
    return total+part+digit;
  }
  const words:Record<string,number>={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
  const terms=text.split(/[ -]+/);let total=0,part=0;
  for (const word of terms) {
    if (word in words) part+=words[word];
    else if(word==="hundred")part=(part||1)*100;
    else if(word==="thousand"){total+=(part||1)*1000;part=0;}
    else if(word!=="and")return null;
  }
  return terms.length ? total+part : null;
}

export function commerceQuantityHasExplicitSign(text:string):boolean {
  return /^(?:[+\-−負负正]|(?:minus|negative|plus|positive)\s+)/iu.test(text.normalize("NFKC").trimStart());
}

/** Numeric syntax, not utterance/industry classification. The unit is supplied
 * by the Reading and the actual written bytes are retained in the token. */
/** Complete numeric occurrences used only to allocate existing Reading claims.
 * Offsets refer to original bytes/UTF-16 source positions, as field evidence does. */
const COMMERCE_LITERAL_NUMBER_PATTERN="(?:(?:[+\\-−負负正＋－﹢﹣⁺⁻₊₋]|(?:minus|negative|plus|positive)\\s+)\\s*)?(?:[0-9０-９]{1,3}(?:[,，][0-9０-９]{3})+(?:[.．][0-9０-９]+)?|[0-9０-９]+(?:[.．][0-9０-９]+)?|[零〇一二兩两三四五六七八九十百千萬万]+|(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)(?:[ -]+(?:one|two|three|four|five|six|seven|eight|nine|hundred|thousand))*)";
export function literalCommerceNumberTokens(source:string):Array<{value:number;text:string;start:number;end:number}>{
  const out:Array<{value:number;text:string;start:number;end:number}>=[];
  for(const m of source.matchAll(new RegExp(COMMERCE_LITERAL_NUMBER_PATTERN,"giu"))){
    const start=m.index!,end=start+m[0].length,before=source.slice(0,start).normalize("NFKC"),after=source.slice(end).normalize("NFKC");
    if(/[\p{N}.零〇一二兩两三四五六七八九十百千萬万點点]$/u.test(before)||/[+\-−負负正]\s*$/u.test(before)||/[A-Za-z_]$/u.test(before)||
       /^[.點点]\s*[\p{N}零〇一二兩两三四五六七八九]/u.test(after)||/^[eE][+\-]?\d/u.test(after)||
       /[A-Za-z]$/u.test(m[0])&&/^[A-Za-z_]/u.test(after))continue;
    const value=quantityTokenValue(m[0]);if(value===null||!Number.isFinite(value))continue;
    out.push({value,text:m[0],start,end});
  }return out;
}

// A fractional value has meaning only with an explicit physical-measure unit.
// This is a unit-dimension contract, not an utterance or product vocabulary.
// Preserve literal unit spelling; never infer a missing unit or convert it.
const FRACTIONAL_REQUIREMENT_UNITS = new Set([
  "mm","cm","m","km","in","inch","inches","ft","foot","feet","yd","yard","yards",
  "毫米","厘米","公分","米","公里","吋","寸","呎","尺",
  "g","kg","mg","lb","lbs","pound","pounds","oz","克","公斤","千克","磅","安士",
  "ml","l","litre","litres","liter","liters","毫升","升","公升",
  "sq ft","sq m","平方米","平方公尺","平方呎",
  "millimetre","millimetres","millimeter","millimeters","centimetre","centimetres","centimeter","centimeters","metre","metres","meter","meters","kilometre","kilometres","kilometer","kilometers","公厘","公釐","公尺","英尺","英吋","英寸",
  "milligram","milligrams","gram","grams","kilogram","kilograms","ounce","ounces","tonne","tonnes","公克","毫克","公噸","盎司","斤",
  "millilitre","millilitres","milliliter","milliliters","gallon","gallons","加侖","cc",
  "square metre","square metres","square meter","square meters","square foot","square feet","平方英尺","坪","m²","㎡","平方公分","sqft",
].map(unit=>unit.normalize("NFKC").toLowerCase()));
export function isLiteralCommerceQuantityValue(value:number,unit:string):boolean {
  return Number.isFinite(value) && Math.abs(value)<=100000 &&
    (Number.isSafeInteger(value)||FRACTIONAL_REQUIREMENT_UNITS.has(unit.normalize("NFKC").toLowerCase()));
}
export function literalCommerceQuantityTokens(source:string,unit:string):CommerceQuantityToken[] {
  if(!unit||unit.trim()!==unit||unit.length>64||!/^\p{L}[\p{L}\p{M}\p{N} '/-]*$/u.test(unit.normalize("NFKC")))return[];
  if(/^(?:USD|HKD|TWD|NTD|CNY|RMB|EUR|GBP|JPY|CAD|AUD|SGD|dollars?|元|蚊)$/iu.test(unit.normalize("NFKC")))return[];
  if(/^(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)$/iu.test(unit.normalize("NFKC")))return[];
  // The approved V2 area aliases m² and ㎡ normalize to the same string.
  // Match only their literal approved spellings, never an unapproved m2
  // source. Keep the raw token and offsets in the evidence receipt.
  const areaCollision=unit.normalize("NFKC").toLowerCase()==="m2";
  const escaped=areaCollision ? "(?:m²|㎡)" : unit.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const number=COMMERCE_LITERAL_NUMBER_PATTERN;
  const pattern=new RegExp("("+number+")(\\s*)("+escaped+")(?![A-Za-z0-9])","giu"),out:CommerceQuantityToken[]=[];
  for(const m of source.matchAll(pattern)){
    const start=m.index!,end=start+m[0].length,before=source.slice(0,start),after=source.slice(end);
    if(/[0-9０-９][,，]$/u.test(before)||/[\p{N}.．零〇一二兩两三四五六七八九十百千萬万點点]$/u.test(before.normalize("NFKC"))||/[+\-−負负正]\s*$/u.test(before.normalize("NFKC"))||/[A-Za-z_]$/u.test(before)||
       /(?:[$€£¥￥]|\b(?:USD|HKD|TWD|CNY))\s*$/iu.test(before.normalize("NFKC"))||/^[/:：]/u.test(after))continue;
    if(areaCollision&&/^[\p{N}A-Za-z]/u.test(after.normalize("NFKC")))continue;
    const value=quantityTokenValue(m[1]);if(value===null||!isLiteralCommerceQuantityValue(value,m[3]))continue;
    // Calendar/time syntax cannot become an item counter, including a unit
    // echo supplied by an incorrect Reading. No business noun list is used.
    const dateSpans=[...source.matchAll(/[0-9０-９]{1,4}\s*(?:[-/]\s*[0-9０-９]{1,2}\s*[-/]\s*[0-9０-９]{1,4}|月\s*[0-9０-９]{1,2}\s*[日號号]|[:：]\s*[0-9０-９]{2})/gu)];
    if(dateSpans.some(d=>start<d.index!+d[0].length&&end>d.index!))continue;
    out.push({text:m[0],start,end,value,unit:m[3]});
  }
  return out;
}

/** Numeric comparison syntax, not item or intent classification. A single
 * bare signed numeral or terminal comparative count can attest a delta; its
 * unit is NOT written here and must be verified against the prior proof.
 * A bare absolute count, arbitrary following unit, price or date is rejected. */
export function literalInheritedUnitDeltaTokens(source:string,unit:string,delta:number):CommerceQuantityToken[] {
  if(!unit||unit.trim()!==unit||unit.length>64||!Number.isSafeInteger(delta)||delta===0||
     Math.abs(delta)>100000||literalCommerceQuantityTokens(source,unit).length)return[];
  const numbers=literalCommerceNumberTokens(source);
  if(numbers.length!==1)return[];
  const token=numbers[0],before=source.slice(0,token.start).normalize("NFKC"),
    after=source.slice(token.end).normalize("NFKC");
  if(!Number.isSafeInteger(token.value)||Math.abs(token.value)!==Math.abs(delta)||
     /(?:[$€£¥￥]|\b(?:USD|HKD|TWD|NTD|CNY|RMB|EUR|GBP|JPY|CAD|AUD|SGD))\s*$/iu.test(before)||
     /[\p{N},.:/]\s*$/u.test(before)||
     /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s*$/iu.test(before))return[];
  const signed=commerceQuantityHasExplicitSign(token.text);
  const comparative=after.match(/^\s+(fewer|less|more)\s*[.!?。！？]*\s*$/iu);
  if(comparative){
    if(signed||token.value<=0||(comparative[1].toLowerCase()==="more"?1:-1)!==Math.sign(delta))return[];
  }else if(!signed||before.trim()||token.value!==delta||!/^\s*[.!?。！？]*\s*$/u.test(after))return[];
  // token.text/offsets contain only the actual current numeric occurrence.
  return [{...token,unit}];
}

/** Call only after verifyCommerceQuantityEvidence. Inherited units retain
 * the source that actually supplied the written unit, even over many deltas. */
export function commerceQuantityUnitSourceMessageId(proof:CommerceQuantityEvidence):string|null {
  let current=proof;
  for(let depth=0;depth<=16;depth++){
    if(current.unit_source!=="attested_base")return current.source_message_id;
    if(!current.base?.evidence)return null;
    current=current.base.evidence;
  }
  return null;
}

export function verifyCommerceQuantityEvidence(entity:CommerceEntity,scope:{company_id:string;conversation_id:string;revision:number},
  rows:ReadonlyArray<{id:string;content:string}>,depth=0):boolean {
  const proof=entity.quantity_evidence;
  if(!proof||depth>16||typeof proof.unit!=="string"||!proof.token||!Number.isSafeInteger(proof.token.start)||!Number.isSafeInteger(proof.token.end)||proof.token.start<0||proof.token.end<=proof.token.start||proof.version!==1||proof.company_id!==scope.company_id||proof.conversation_id!==scope.conversation_id||
     proof.entity_id!==entity.entity_id||proof.value!==entity.quantity||proof.unit!==entity.attributes.unit||
     !Number.isSafeInteger(proof.state_revision)||proof.state_revision<1||proof.state_revision>scope.revision||
     !isLiteralCommerceQuantityValue(proof.value,proof.unit)||proof.value<0||
     (proof.kind==="derived"&&!Number.isSafeInteger(proof.value)))return false;
  const sources=rows.filter(row=>row.id===proof.source_message_id);if(sources.length!==1)return false;
  const token=proof.token;
  if(proof.unit_source!==undefined&&proof.unit_source!=="attested_base")return false;
  const inherited=proof.unit_source==="attested_base";
  if(inherited&&(proof.kind!=="derived"||!proof.base?.evidence||
     proof.base.evidence.unit!==proof.unit||proof.base.state_revision+1!==proof.state_revision||
     !Number.isSafeInteger(proof.delta)))return false;
  const tokens=inherited?literalInheritedUnitDeltaTokens(sources[0].content,proof.unit,proof.delta!):
    literalCommerceQuantityTokens(sources[0].content,proof.unit);
  if(sources[0].content.slice(token.start,token.end)!==token.text||
     !tokens.some(t=>t.start===token.start&&t.end===token.end&&t.value===token.value&&
       (proof.unit.normalize("NFKC").toLowerCase()!=="m2"||t.unit===proof.unit)))return false;
  if(proof.kind==="literal")return !proof.base&&proof.delta===undefined&&token.value===proof.value&&!commerceQuantityHasExplicitSign(token.text);
  if(proof.kind!=="derived"||!proof.base||!Number.isSafeInteger(proof.delta)||proof.delta===0||
     Math.abs(proof.delta!)!==Math.abs(token.value)||(commerceQuantityHasExplicitSign(token.text)&&proof.delta!==token.value)||proof.base.state_revision>=proof.state_revision||
     (proof.base.value+proof.delta!)!==proof.value||proof.base.evidence.source_message_id===proof.source_message_id)return false;
  return verifyCommerceQuantityEvidence({...entity,quantity:proof.base.value,quantity_evidence:proof.base.evidence},
    {...scope,revision:proof.base.state_revision},rows,depth+1);
}

export interface CommerceQuote {
  quote_id: string;
  entity_id?: string | null;
  amount: number;
  currency: string;
  quote_type: CommerceQuoteType;
  validity_status: CommerceQuoteValidity;
  source_label?: string | null;
  conditions: Record<string, unknown>;
  provenance: CommerceProvenance;
}

export interface CommerceDeliveryState {
  preferred_date?: string | null;
  preferred_window?: string | null;
  address?: string | null;
  recipient_name?: string | null;
  recipient_phone?: string | null;
  confirmed: boolean;
  provenance?: CommerceProvenance | null;
}

export interface CommerceInstallationItem {
  item_id: string;
  kind: string;
  entity_id?: string | null;
  status: "pending" | "confirmed" | "not_required" | "cancelled";
  details: Record<string, unknown>;
  provenance: CommerceProvenance;
}

export interface CommerceInstallationState {
  items: CommerceInstallationItem[];
  site_conditions: Record<string, unknown>;
  pending_checks: string[];
}

export interface CommerceConversionState {
  funnel_stage: CommerceFunnelStage;
  quotation_status: CommerceQuotationStatus;
  order_status: CommerceOrderStatus;
  payment_status: CommercePaymentStatus;
  confirmed_entity_ids: string[];
  tentative_entity_ids: string[];
  cancelled_entity_ids: string[];
  next_best_action?: string | null;
}

export interface ConversationCommerceState {
  version: typeof COMMERCE_STATE_VERSION;
  language?: "zh-TW" | "zh-CN" | "en" | null;
  current_intent?: string | null;
  current_topic?: string | null;
  current_industry?: string | null;
  latest_corrections: string[];
  unresolved_items: string[];
  customer_constraints: Record<string, unknown>;
  entities: CommerceEntity[];
  quotes: CommerceQuote[];
  delivery: CommerceDeliveryState;
  installation: CommerceInstallationState;
  conversion: CommerceConversionState;
  metadata: Record<string, unknown>;
}

export interface PersistedConversationCommerceState {
  conversation_id: string;
  company_id: string;
  revision: number;
  source_message_id: string | null;
  state_hash: string;
  state: ConversationCommerceState;
  created_at: string;
  updated_at: string;
}

export interface CommerceStateApplicationReceipt {
  conversation_id: string;
  company_id: string;
  source_message_id: string;
  applied_revision: number;
  state_hash: string;
  created_at: string;
}

export function createEmptyConversationCommerceState(): ConversationCommerceState {
  return {
    version: COMMERCE_STATE_VERSION,
    language: null,
    current_intent: null,
    current_topic: null,
    current_industry: null,
    latest_corrections: [],
    unresolved_items: [],
    customer_constraints: {},
    entities: [],
    quotes: [],
    delivery: { confirmed: false },
    installation: { items: [], site_conditions: {}, pending_checks: [] },
    conversion: {
      funnel_stage: "discovery",
      quotation_status: "none",
      order_status: "none",
      payment_status: "none",
      confirmed_entity_ids: [],
      tentative_entity_ids: [],
      cancelled_entity_ids: [],
      next_best_action: null,
    },
    metadata: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isConversationCommerceState(value: unknown): value is ConversationCommerceState {
  if (!isRecord(value) || value.version !== COMMERCE_STATE_VERSION) return false;
  if (!Array.isArray(value.latest_corrections)) return false;
  if (!Array.isArray(value.unresolved_items)) return false;
  if (!isRecord(value.customer_constraints)) return false;
  if (!Array.isArray(value.entities) || !Array.isArray(value.quotes)) return false;
  if (!isRecord(value.delivery) || !isRecord(value.installation) || !isRecord(value.conversion)) return false;
  if (!isRecord(value.metadata)) return false;
  return true;
}
