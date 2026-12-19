import type {GroundingDemand, GroundingDemandResolution, GroundingEvidenceItem} from "./grounding-evidence.ts";

export const recordPriceInstruction =
  "For one-off listings, attribute each amount to its source field and exact owner record. A catalogue card price belongs only to the named item within that card; a leading orphan price or a neighbouring item price does not establish the requested item price. Never aggregate prices from separate records under one item. If an amount lacks a clear owner, omit it and answer other supported facets. Use the customer's language and the structure 'The record for <subject> lists <amount> (<field role>)'. Put the amount before its role. A record describes what was listed, never what the customer will pay. Preserve the distinct role of every amount. Do not claim a live quote or write any validity disclaimer. The server handles validity separately. Distinguish selling, reference and separate service amounts. Mention inclusions or exclusions only if explicit. Never infer currency, calculate rates or substitute an annual plan's monthly equivalent for monthly billing. For recurring prices quote only the applicable sentence or rate row, one per line. Copy the plan name, active period label, currency, amount and per-period unit exactly. Omit alternative column headings, never payment conditions. Keep annual billing and monthly-equivalent qualifications together. If a period is unclear, omit that amount.";

type Period = "monthly" | "annual" | "annual_equivalent" | "ambiguous" | "none";
// Billing syntax only. Never classify or remove a model-written caveat.
export function billingPeriod(text: string): Period {
  const monthly = /\bmonthly\b|(?:per\s+|\/\s*|a\s+)(?:months?|mo)\b|月[繳缴費费付額额均払]|每月|每個月|每个月|\/\s*月|월납|매월/iu.test(text);
  const annual = /\b(?:annual(?:ly)?|yearly)\b|(?:per\s+|\/\s*|a\s+)(?:years?|yr)\b|年[繳缴費费付額额払]|每年|\/\s*年|연납|매년/iu.test(text);
  const equivalent = /\bequivalent\b|折合|等效|等值|攤分|摊分|月均|換算|换算|환산/iu.test(text);
  if (equivalent) return monthly && annual ? "annual_equivalent" : "ambiguous";
  return monthly && annual ? "ambiguous" : monthly ? "monthly" : annual ? "annual" : "none";
}

// Compare only against cited passages. Never join a plan in one passage to
// a price in another. A complete sentence is usable even in a flattened FAQ.
const fragments = (s: string) => s.split(/[。！？!?；;\n]|\.(?=\s|$)/u)
  .map(x => x.trim()).filter(Boolean);
const singleAmount = (s: string) => (s.match(/\p{N}+(?:[.,]\p{N}+)*/gu) ?? []).length === 1;
// A semantic projection may omit the price facet. Only recover a blank
// facet when the question has a cycle and evidence actually gives a rate.
export function rateContext(question:string, items:readonly GroundingEvidenceItem[]):boolean {
  return billingPeriod(question) !== "none" && items.some(item =>
    /\d\s*(?:元|円|원)?\s*(?:\/\s*(?:月|年|months?\b|years?\b|mo\b|yr\b)|per\s+(?:month|year)\b)/iu.test(item.content));
}

const cadence = /(?:\/\s*(?:月|年|months?\b|years?\b|mo\b|yr\b)|per\s+(?:month|year)\b)$/iu;

// An alternative column must be a whole period label. A period embedded
// in a payment obligation must never be discarded as a column heading.
const optionLabel = /^(?:每(?:個|个)?月|每年|[月年][繳缴付費费額额払]|monthly|annual(?:ly)?|yearly|월납|매월|연납|매년)(?:優惠|优惠)?$/iu;
const terms = /契約|契约|合約|合约|合同|綁約|绑约|結算|结算|繳|缴|付款|預付|预付|限定|全年|bill(?:ed|ing)?|pay(?:able|ment)?|contract|commitment/iu;
const cellBoundary = /[|｜•▪・·]|\s+[-–—]\s+|#{2,}/u;
function endsRate(end: string): boolean {
  if (!end.trim()) return true;
  // A link's label is visible text. Never inspect a URL for billing terms.
  const link = end.match(/^\s*\[([^\]]*)\]/u);
  const cells = end.split(cellBoundary, 2);
  if (!link && (cells.length < 2 || cells[0].trim())) return false;
  const next = (link?.[1] ?? cells[1]).trim();
  return next.length > 0 && billingPeriod(next) === "none" && !terms.test(next);
}

// A flattened table can interleave billing options and amounts. Accept only
// a verbatim row with its own explicit rate unit. A second column heading
// can be skipped only between two period labels, never a payment condition.
function tableRate(row: string, source: string, role: Period): boolean {
  if (!cadence.test(row) || billingPeriod(row.match(cadence)![0]) !== role) return false;
  const fields = row.match(/^(.{1,96}?)\s+(\S+)\s+([^\d|｜]{0,28}\d[\d,.]*[^\d|｜]{0,18})$/u);
  if (!fields || billingPeriod(fields[2]) !== role || billingPeriod(fields[1]) !== "none") return false;
  const prefix = fields[1]+" "+fields[2];
  for (let i = source.indexOf(prefix); i >= 0; i = source.indexOf(prefix,i+1)) {
    if (i && !/[\s|｜:：]/u.test(source[i-1])) continue;
    const rest = source.slice(i+prefix.length);
    const divider = rest.match(/^\s*[|｜]\s*([^\s|｜\d]{1,16})\s+/u);
    const other = divider ? billingPeriod(divider[1]) : "none";
    if (divider && (other !== (role === "monthly" ? "annual" : "monthly") ||
        !optionLabel.test(divider[1]))) continue;
    const tail = rest.slice(divider?.[0].length ?? 0).trimStart();
    if (!tail.startsWith(fields[3])) continue;
    const end = tail.slice(fields[3].length);
    // Stop at a real cell boundary. Do not truncate an inline qualification.
    if (!endsRate(end)) continue;
    const before = source.slice(0,i).trimEnd().split(cellBoundary).pop() ?? "";
    // A repeated column pair above the first row starts a table, provided
    // the row repeats the active label and the adjacent option heading.
    if (terms.test(before) && billingPeriod(before) === "none") continue;
    if (billingPeriod(before) !== "none") {
      const columns = before.trim().split(/\s+/u).slice(-2);
      if (!divider || columns.length !== 2 || columns[0] !== fields[2] ||
          billingPeriod(columns[1]) !== other || !divider[1].startsWith(columns[1])) continue;
    }
    return true;
  }
  return false;
}

// A headed paragraph can carry a single explicit rate without a table.
// Bind the heading, currency, amount, period and "from" qualifier; reject
// conditional, introductory, comparative and multiple-price paragraphs.
// General semantic/grounding verification still checks the translated label,
// all other claims and conditions. Never infer a rate from a bare amount.
const paragraphCondition = /\b(?:if|unless|subject to|provided that|only|first|initial|introductory|trial|promotional|promotion|discounted|eligible|eligibility|prepaid|minimum commitment|afterwards|thereafter|billed|billing commitment|contract|restricted to|limited to|applicable to|applies to|available to|valid in|requires|requirement|residents|eligibility criteria)\b|僅限|仅限|只限|僅對|仅对|限定|限於|限于|限時|限时|首[\p{N}一二兩两三四五六七八九十個个]|前[\p{N}一二兩两三四五六七八九十個个]|首次|試用|试用|優惠期|优惠期|優惠價|优惠价|促銷價|促销价|預付|预付|綁約|绑约|合約|合约|契約|契约|需年繳|须年缴|條件|条件|限新|適用|适用|限於|限于|若|倘|必須|必须|須先|须先|才可|方可/iu;
const fromRate = /(?:元|円|圓|圆|\p{N})\s*起|\b(?:starting\s+(?:at|from)|from|and up)\b/iu;
const paragraphHeading = /\*\*([^*\n:：]{2,100})(?:[:：]\*\*|\*\*[:：])/gu;
function paragraphRate(row:string, source:string, role:Period):boolean {
  if(!["monthly","annual"].includes(role)||!singleAmount(row)||paragraphCondition.test(source))return false;
  const claims=recordAmounts(row);
  if(claims.size!==1)return false;
  const headings=[...source.matchAll(paragraphHeading)];
  if(!headings.length)return false;
  const leading=source.slice(0,headings[0].index);
  if(billingPeriod(leading)!=="none"||recordAmounts(leading).size)return false;
  const label=(row.replace(/^\s*[-*•]\s*/u,"").replace(/\*\*/gu,"").split(/[:：]/u)[0]??"").trim();
  const labels=label.replace(/\s*\([^()]{1,100}\)\s*$/u,"").trim();
  // Currency and rate wording must be explicit and contiguous in the source.
  const rate=new RegExp(String.raw`(?:^|[。！？!?；;\n.]\s*|^\s*)(?<rate>(?:月費|月费|年費|年费|每月|每年|(?:monthly|annual|yearly)\s+(?:fee|price|rate))\s*(?:為|为|是|is|[:：])?\s*(?:${RX_MARKER}\s*${RX_AMOUNT}(?:\s*(?:元|圓|圆|円))?|\d+(?:,\d{3})*(?:\.\d+)?\s*(?:元|圓|圆|円|USD|EUR|GBP|HKD|TWD))\s*(?:起|and up)?)(?=\s*[,，。；;!！?？.\n]|\s*$)`, "giu");
  for(let i=0;i<headings.length;i++){
    const h=headings[i],name=h[1].trim();
    if(labels.normalize("NFC")!==name.normalize("NFC"))continue;
    const body=source.slice(h.index!+h[0].length,headings[i+1]?.index??source.length).trim();
    const found=[...body.matchAll(rate)];
    if(found.length!==1)continue;
    const phrase=found[0].groups!.rate;
    if(billingPeriod(phrase)!==role||fromRate.test(phrase)!==fromRate.test(row))continue;
    const amounts=recordAmounts(phrase);
    if(amounts.size!==1||![...claims].every(x=>amounts.has(x)))continue;
    const remaining=body.slice(0,found[0].index)+body.slice(found[0].index!+found[0][0].length);
    if(recordAmounts(remaining).size||billingPeriod(remaining)!=="none"||terms.test(remaining))continue;
    return true;
  }
  return false;
}

export function billingSupported(answer: string, used: readonly string[]): boolean {
  if (!/\p{N}/u.test(answer)) return true;
  if ([answer,...used].every(s => billingPeriod(s) === "none")) return true;
  const parts = used.map(fragments);
  const answerRows=fragments(answer);
  const numericRows=answerRows.filter(row=>/\p{N}/u.test(row));
  return answerRows.every(row => {
    const role = billingPeriod(row);
    // A non-factual rate-list introduction may precede its explicit rows.
    // Never skip another period, payment condition or unsupported amount.
    if(!/\p{N}/u.test(row)&&/[:：]$/u.test(row)&&
       ["monthly","annual"].includes(role)&&!paragraphCondition.test(row)&&!terms.test(row)&&
       numericRows.length>0&&numericRows.every(x=>billingPeriod(x)===role))return true;
    if(used.some(source=>paragraphRate(row,source,role)))return true;
    if (role === "none" || role === "ambiguous") return false;
    return parts.some(records => records.some((record,i) => {
      const previous = records[i-1];
      if (previous && !/\p{N}/u.test(previous) && billingPeriod(previous) !== "none" &&
          billingPeriod(previous) !== role) return false;
      const following = records[i+1];
      if (following && !/\p{N}/u.test(following) && billingPeriod(following) !== "none" &&
          billingPeriod(following) !== role) return false;
      if (record === row) return true;
      // Multiple figures (for example a rate with an explicit introductory
      // duration) are allowed only as the exact complete source fragment,
      // above. Never extract a shorter rate from such a fragment.
      return singleAmount(row) && role !== "annual_equivalent" && tableRate(row,record,role);
    }));
  });
}

export function priceNotice(items: readonly GroundingEvidenceItem[], language: string): string {
  if (!items.length) return "";
  // Even a current KB record does not prove an executable quotation.
  const current = items.every(item => item.source_authority.currentness === "current");
  if (language === "en") return current
    ? "These are recorded amounts only. Please confirm the payable amount with the merchant."
    : "The validity of this record is unconfirmed. Please confirm the payable amount with the merchant.";
  if (language === "zh-CN") return current
    ? "以上仅为资料记录，实际应付金额由商家核实。"
    : "资料有效性尚未核实，实际应付金额由商家核实。";
  if (language === "yue-Hant") return current
    ? "以上只係資料記錄，實際要付嘅金額由商戶核實。"
    : "資料嘅有效性仲未核實，實際要付嘅金額由商戶核實。";
  return current ? "以上僅為資料記錄，實際應付金額由商戶核實。"
    : "資料有效性尚未核實，實際應付金額由商戶核實。";
}

// Public record ownership is a narrower restriction than numeric grounding.
// Never mutate the selected evidence or infer an amount from a URL/adjacent
// item. The existing semantic and exact guards still apply to every answer.
type OwnedPriceRecord = {label:string; amounts:Set<string>};
const RX_AMOUNT = String.raw`\d+(?:,\d{3})*(?:\.\d+)?`;
const RX_MARKER = String.raw`(?:[A-Z]{0,3}\p{Sc}|NTD|TWD|HKD|USD|EUR|GBP|JPY|KRW|CAD|AUD|CNY|RMB|CHF|SGD|新台幣|台幣|港幣|港元|美元|美金)`;
const normalizeRecordText=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
function recordAmounts(s:string): Set<string> {
  const out=new Set<string>();
  // Preserve the explicit currency marker or literal suffix, do not infer it.
  const text=s.normalize("NFKC").replace(/https?:\/\/[^\s)\]>]+/gu,"");
  for(const m of text.matchAll(new RegExp(String.raw`(?<![A-Za-z0-9])(?<currency>${RX_MARKER})\s*(?<amount>${RX_AMOUNT})(?![A-Za-z0-9]|[.,]\d)|(?<![A-Za-z0-9.,])(?<suffixAmount>${RX_AMOUNT})\s*(?<suffix>元|円|圓|圆|美元|港元|台幣|NTD|TWD|HKD|USD|EUR|GBP|JPY|KRW|CAD|AUD|CNY|RMB|CHF|SGD)(?![A-Za-z0-9])`,"giu"))){
    const value=(m.groups?.amount??m.groups?.suffixAmount??"").replace(/,/g,"");
    const amount=value.replace(/^0+(?=\d)/,"").replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
    const currency=(m.groups?.currency??m.groups?.suffix??"").toUpperCase();
    const aliases:Record<string,string>={"NT$":"TWD","NTD":"TWD","新台幣":"TWD","台幣":"TWD","HK$":"HKD","港幣":"HKD","港元":"HKD","US$":"USD","美元":"USD","美金":"USD"};
    if(amount)out.add((aliases[currency]??currency)+":"+amount);
  }
  // Also catch explicitly labelled unqualified prices, not arbitrary numbers.
  for(const m of text.matchAll(new RegExp(String.raw`(?:售[價价]|[價格价格]{2}|selling price|list price|price)\s*[:：=]\s*(?<amount>${RX_AMOUNT})(?![A-Za-z0-9]|[.,]\d)`,"giu"))){
    const amount=(m.groups?.amount??"").replace(/,/g,"").replace(/^0+(?=\d)/,"").replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
    if(amount)out.add(":"+amount);
  }
  for(const m of text.matchAll(new RegExp(String.raw`(?<![\p{L}\p{N}.,])(?<amount>${RX_AMOUNT})\s*\((?:selling price|list price|reference price|price|售[價价]|[價格价格]{2})\)`,"giu"))){
    const amount=(m.groups?.amount??"").replace(/,/g,"").replace(/^0+(?=\d)/,"").replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
    if(amount&&!new RegExp(String.raw`${RX_MARKER}\s*$`,"iu").test(text.slice(Math.max(0,m.index!-12),m.index)))out.add(":"+amount);
  }
  return out;
}
function explicitRecordRows(content:string):{catalogue:boolean;rows:OwnedPriceRecord[]} {
  const rows:OwnedPriceRecord[]=[];
  // Flattened Markdown catalogue cards retain their bold linked title and
  // a following price heading. An orphan amount BEFORE a title never owns it.
  const cards=[...content.matchAll(/\[\*\*([^\]\n]{1,300})\*\*\]\([^\s)]+\)\s*(#{2,6}\s*[^#\n]{1,120})?/gu)];
  for(const card of cards){
    const heading=card[2]??"";
    const bounded=heading.split(/\[!?\[?|\* \* \*|[|;]/u)[0];
    const amounts=recordAmounts(bounded);
    if(amounts.size)rows.push({label:card[1],amounts});
  }
  // Plain, explicitly delimited record rows (table / labelled line) are
  // independent. Do not carry a preceding price across any row boundary.
  // A page's own explicit heading and labelled price, before the first
  // related-item card, form an independent record. No orphan price ownership.
  if(cards.length){
    const lead=content.slice(0,cards[0].index);
    const heading=lead.match(/^\s*#\s+([^#\n]{2,200})\n/u);
    if(heading){
      const body=lead.slice(heading[0].length);
      const fields=[...body.matchAll(/^\s*(?:price|selling price|list price|[價格价格]{2}|售[價价])\s*[:：=]\s*([^\n]+)$/gimu)];
      if(fields.length===1 && !/^\s*#{1,6}\s/mu.test(body.slice(0,fields[0].index))){
        const owned=recordAmounts(fields[0][1]),all=recordAmounts(body);
        // Unknown/competing prices or non-main headings never establish ownership.
        if(owned.size===1&&all.size===1&&[...owned].every(amount=>all.has(amount)))
          rows.push({label:heading[1].trim(),amounts:owned});
      }
    }
  }
  const plain:OwnedPriceRecord[]=[];
  for(const line of content.split(/[\n;；]|[。!?！？]|,(?!\d)|，/u)){
    const table=line.trim().replace(/^\|/,"").match(/^\s*([^|:\n]{1,200})\s*\|(.+)$/u);
    const labelled=line.trim().match(/^\s*([^:：\n]{1,160})[:：]\s*(.+)$/u);
    const plainPrice=line.trim().match(new RegExp(String.raw`^([^:：|\n]{2,140}?)\s+(${RX_MARKER}\s*${RX_AMOUNT}(?:\s.*)?)$`,"u"));
    const match=table??labelled??plainPrice;
    if(!match)continue;
    const label=match[1].trim(), amounts=recordAmounts(match[2]);
    if(!label||!amounts.size||recordAmounts(label).size||billingPeriod(label)!=="none")continue;
    // A price field alone is not a subject row.
    if(/^(?:price|selling price|list price|reference price|[價格价格]{2}|售[價价])$/iu.test(label))continue;
    plain.push({label,amounts});
  }
  const distinct=new Set(plain.map(row=>normalizeRecordText(row.label)));
  if(distinct.size>=2)rows.push(...plain);
  // Multiple linked items or an item card with an unowned price are catalogue
  // content even if truncation leaves only one complete price row.
  return {catalogue:cards.length>=2 || cards.length>0&&recordAmounts(content).size>1 || distinct.size>=2,rows};
}

export function subjectRecordPricesSupported(answer:string, used:readonly GroundingEvidenceItem[],
    demands:readonly GroundingDemand[], resolutions:readonly GroundingDemandResolution[]):boolean {
  const claims=recordAmounts(answer);
  if(!claims.size)return true;
  const product=demands.filter(d=>d.source_type==="product"&&!d.blocked);
  if(!product.length)return true; // recurring tariffs remain under billingSupported
  const records=used.map(item=>({item,parsed:explicitRecordRows(item.content)}));
  // This guard targets record ownership, not an unrelated supported scalar
  // or every ordinary one-price product page. Other exact/billing gates remain.
  const risk=records.some(r=>r.parsed.catalogue)||claims.size>1&&new Set(records.map(r=>r.item.document_id)).size>1;
  if(!risk)return true;
  // Bind to the actual verified demand and used evidence, not another demand's
  // selected context. When a response spans multiple demands, check each
  // independently, and do not pool amounts across unrelated records.
  const groups:OwnedPriceRecord[]=[];
  const normAnswer=normalizeRecordText(answer);
  for(const demand of product){
    const resolution=resolutions.find(r=>r.demand_id===demand.id);
    if(!resolution||resolution.status==="unavailable")continue;
    const scopeRecords=records.filter(r=>r.item.demand_ids.includes(demand.id)&&resolution.evidence_ids.includes(r.item.id));
    let subjects:string[]=[];
    try{
      const raw=JSON.parse(demand.request_scope??"{}");
      if(Array.isArray(raw.subjects))subjects=raw.subjects.filter((x:unknown)=>typeof x==="string").map(normalizeRecordText).filter((x:string)=>x.length>=2);
    }catch{return false;}
    const owned=scopeRecords.flatMap(r=>r.parsed.rows);
    const matching=owned.filter(rec=>subjects.some(s=>normalizeRecordText(rec.label).includes(s)));
    const subjectRows=matching.length?matching:owned.filter(rec=>normAnswer.includes(normalizeRecordText(rec.label)));
    for(const row of subjectRows)groups.push(row);
    // A normal single-item page may span several chunks. Its unambiguous
    // non-catalogue record prices remain usable, including variants/roles.
    const direct=new Map<string,Set<string>>();
    for(const {item,parsed} of scopeRecords){
      if(parsed.catalogue)continue;
      const amounts=direct.get(item.document_id)??new Set<string>();
      for(const amount of recordAmounts(item.content))amounts.add(amount);
      direct.set(item.document_id,amounts);
    }
    for(const [label,amounts] of direct)groups.push({label,amounts});
  }
  // A single named product cannot acquire two separate records' values just
  // because both are present in the KB. A true same-record multiple price
  // claim still requires the unchanged billing/semantic/qualifier checks.
  if(product.length===1)return groups.some(g=>[...claims].every(x=>g.amounts.has(x)));
  return fragments(answer).every(part=>{
    const values=recordAmounts(part);
    if(!values.size)return true;
    const named=groups.filter(g=>normalizeRecordText(part).includes(normalizeRecordText(g.label)));
    return (named.length?named:groups).some(g=>[...values].every(x=>g.amounts.has(x)));
  });
}
