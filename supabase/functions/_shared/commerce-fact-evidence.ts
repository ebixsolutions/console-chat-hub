import { literalCommerceNumberTokens } from "./commerce-state-contract.ts";

/** Optional Reading evidence is untrusted source metadata, never write authority.
 * Quotes keep the existing v8 path transport compact. Positions are derived by
 * the server in NFKC/whitespace-normalized UTF-16, with exact raw boundaries. */
export interface CommerceCustomerFactEvidence {
  version: 1;
  status: "current" | "former" | "negated" | "hypothetical";
  source_quote: string;
  subject_quote: string;
  predicate_quote: string;
  value_quote: string;
}

const evidenceFields = ["version", "status", "source_quote", "subject_quote", "predicate_quote", "value_quote"];
const statuses = ["current", "former", "negated", "hypothetical"];
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const factEvidenceText = (s: string): string => s.normalize("NFKC").replace(/\s+/gu, " ").trim();

export const COMMERCE_CUSTOMER_FACT_EVIDENCE_SCHEMA = {
  type: "object", additionalProperties: false, required: [...evidenceFields],
  properties: {
    version: {type: "number", enum: [1]},
    status: {type: "string", enum: [...statuses]},
    source_quote: {type: "string", minLength: 1, maxLength: 1600},
    subject_quote: {type: "string", maxLength: 160},
    predicate_quote: {type: "string", minLength: 1, maxLength: 160},
    value_quote: {type: "string", minLength: 1, maxLength: 600},
  },
};

export function normalizeCustomerFactEvidence(value: unknown): CommerceCustomerFactEvidence | null {
  if (!object(value) || Object.keys(value).length !== evidenceFields.length ||
      evidenceFields.some(k => !Object.hasOwn(value, k)) ||
      Object.keys(value).some(k => !evidenceFields.includes(k)) || value.version !== 1 ||
      typeof value.status !== "string" || !statuses.includes(value.status)) return null;
  const lengths: Record<string, number> = {source_quote:1600, subject_quote:160, predicate_quote:160, value_quote:600};
  for (const [key, max] of Object.entries(lengths)) {
    const quote = value[key];
    if (typeof quote !== "string" || quote.length > max || quote !== quote.trim() ||
        (key !== "subject_quote" && !quote) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(quote)) return null;
  }
  // Preserve the original proposals; normalization must not silently repair them.
  return {...value} as unknown as CommerceCustomerFactEvidence;
}

export interface FactEvidenceSpan {start: number; end: number; raw_start: number; raw_end: number}
export interface BoundCustomerFactEvidence {
  proposal: CommerceCustomerFactEvidence;
  clause: FactEvidenceSpan;
  subject: FactEvidenceSpan | null;
  predicate: FactEvidenceSpan;
  value: FactEvidenceSpan;
  demand_index: number;
}
/** Closed operation shape for standalone evidence-bearing customer context.
 * Optional evidence never turns an entity update or merchant/control operation
 * into a customer fact write. This is admission to source verification only. */
export function isEvidenceOnlyCustomerFactUpdate(frame:unknown):boolean {
  if(!object(frame)||frame.operation!=="UPDATE_ITEM"||frame.intent!=="customer_context_update"||
    typeof frame.confidence!=="number"||frame.confidence<.72||frame.confidence>1||
    !object(frame.ambiguity)||frame.ambiguity.is_ambiguous!==false||frame.additive!==false||
    frame.customer_correction!==false||
    ![frame.entities,frame.referents,frame.requested_facts,frame.explicit_negations].every(v=>Array.isArray(v)&&v.length===0)||
    ![frame.transaction_state,frame.payment_state,frame.booking_state,frame.fulfillment_state].every(v=>v==="none"||v==="unknown")||
    !Array.isArray(frame.customer_facts)||!frame.customer_facts.length||frame.customer_facts.length>16||
    !Array.isArray(frame.demands)||!frame.demands.length)return false;
  return frame.customer_facts.every(f=>object(f)&&typeof f.key==="string"&&
    !["paired_site_observation","scoped_area_observations","contextual_goal","contextual_scope_facts","contextual_scope_counts"].includes(f.key)&&
    Object.hasOwn(f,"evidence")&&normalizeCustomerFactEvidence(f.evidence)!==null)&&
    frame.demands.every(d=>object(d)&&d.source_type==="general"&&d.customer_correction===false&&
      object(d.ambiguity)&&d.ambiguity.is_ambiguous===false&&
      [d.subject_refs,d.requested_facts,d.explicit_negations].every(v=>Array.isArray(v)&&v.length===0)&&
      object(d.constraints)&&Object.keys(d.constraints).length===0);
}

type EvidenceFrame = {
  operation?: string;
  customer_facts?: ReadonlyArray<{evidence?: unknown}>;
  demands?: ReadonlyArray<{source_quote: string; source_type: string; requested_facts: readonly string[]}>;
};

/** Complete source mapping, including NFKC expansions and surrogate boundaries.
 * Prefix equality rejects cross-boundary normalization. Ambiguous raw spans are
 * refused instead of selecting an arbitrary first occurrence. */
export function bindCustomerFactEvidence(
  rawSource: string, frame: EvidenceFrame,
): {valid: true; bindings: Map<number, BoundCustomerFactEvidence>} | {valid: false} {
  if (!frame || (frame.customer_facts !== undefined && !Array.isArray(frame.customer_facts))) return {valid:false};
  const facts = frame.customer_facts ?? [];
  if (facts.some(f => !object(f))) return {valid:false};
  const present = facts.map((f, i) => Object.hasOwn(f, "evidence") ? i : -1).filter(i => i >= 0);
  const bindings = new Map<number, BoundCustomerFactEvidence>();
  if (!present.length) return {valid:true, bindings};
  if ((frame.operation !== "ADD_ITEM" && !isEvidenceOnlyCustomerFactUpdate(frame)) || typeof rawSource !== "string" || !rawSource ||
      rawSource.length > 6000 || present.length > 16) return {valid:false};
  const source = factEvidenceText(rawSource);
  if (!source || source.length > 3000) return {valid:false};
  const untrimmed = (s:string) => s.normalize("NFKC").replace(/\s+/gu, " ");
  const lead = untrimmed(rawSource).startsWith(" ") ? 1 : 0;
  const boundaries = new Map<number, number[]>();
  for (let i = 0; i <= rawSource.length;) {
    const prefix = untrimmed(rawSource.slice(0, i)), at = prefix.length - lead;
    if (at >= 0 && at <= source.length && prefix.slice(lead) === source.slice(0, at)) {
      const bucket = boundaries.get(at) ?? []; bucket.push(i); boundaries.set(at, bucket);
    }
    if (i === rawSource.length) break;
    i += (rawSource.codePointAt(i) ?? 0) > 0xffff ? 2 : 1;
  }
  const rawSpan = (start:number, end:number): FactEvidenceSpan | null => {
    const matches = new Map<string, FactEvidenceSpan>();
    for (const a of boundaries.get(start) ?? []) for (const b of boundaries.get(end) ?? []) {
      if (b <= a) continue;
      const s = rawSource.slice(a, b), left = s.length - s.trimStart().length, right = s.trimEnd().length;
      if (right <= left || factEvidenceText(s) !== source.slice(start, end)) continue;
      const ra = a + left, rb = a + right;
      if (untrimmed(rawSource.slice(0, ra)).length - lead !== start ||
          untrimmed(rawSource.slice(0, rb)).length - lead !== end) continue;
      matches.set(ra + ":" + rb, {start, end, raw_start:ra, raw_end:rb});
    }
    return matches.size === 1 ? [...matches.values()][0] : null;
  };
  const unique = (quote:string, from=0, to=source.length): FactEvidenceSpan | null => {
    const q = factEvidenceText(quote), haystack = source.slice(from, to);
    if(!q)return null;
    // Latin/number quotes bind tokens, not a substring inside another token
    // (the copula "am" is distinct from the start of "ambidextrous"). True
    // repeated anchors remain ambiguous; no first-occurrence fallback exists.
    const word=/[\p{Script=Latin}\p{N}_]/u,positions:number[]=[];
    for(let at=haystack.indexOf(q);at>=0;at=haystack.indexOf(q,at+1)){
      const start=from+at,end=start+q.length;
      if(word.test(q[0])&&word.test(source[start-1]??"") ||
        word.test(q[q.length-1])&&word.test(source[end]??""))continue;
      positions.push(start);
      if(positions.length>1)return null;
    }
    return positions.length===1?rawSpan(positions[0],positions[0]+q.length):null;
  };
  for (const index of present) {
    const proposal = normalizeCustomerFactEvidence(facts[index].evidence);
    if (!proposal) return {valid:false};
    const clause = unique(proposal.source_quote);
    if (!clause) return {valid:false};
    const owners = (frame.demands ?? []).flatMap((d, i) => {
      const span = unique(d.source_quote);
      return span && clause.start >= span.start && clause.end <= span.end &&
        ["general", "unknown"].includes(d.source_type) && !d.requested_facts.length ? [i] : [];
    });
    if (owners.length !== 1) return {valid:false};
    const subject = proposal.subject_quote ? unique(proposal.subject_quote, clause.start, clause.end) : null;
    const predicate = unique(proposal.predicate_quote, clause.start, clause.end);
    const value = unique(proposal.value_quote, clause.start, clause.end);
    if ((proposal.subject_quote && !subject) || !predicate || !value ||
        predicate.start < value.end && value.start < predicate.end ||
        subject && subject.start < value.end && value.start < subject.end) return {valid:false};
    bindings.set(index, {proposal, clause, subject, predicate, value, demand_index:owners[0]});
  }
  return {valid:true, bindings};
}

/** Verify semantic roles against the actual bound clause, not the model labels.
 * This supplements (never replaces) typed-value, complete-scope and CAS proofs. */
export function verifyBoundCustomerFactEvidenceRoles(
  rawSource:string, key:string, binding:BoundCustomerFactEvidence,
  all?:readonly BoundCustomerFactEvidence[],
):boolean {
  // The server-owned relation registry is the authoritative verdict. Callers
  // that do not supply every sibling binding get the original proof only.
  if(all){
    const verdict=registryFactRelation(rawSource,key,binding,all);
    if(verdict==="PROVEN")return true;
    // A registry contradiction, qualifier or incomplete clause is final; only
    // text the registry does not model may use the original key-aware proof.
    if(verdict!=="UNKNOWN"&&verdict!=="DECLINED")return false;
  }
  if(typeof rawSource!=="string" || rawSource.length>6000 ||
    typeof key!=="string" || !/^[a-z][a-z0-9_]{0,79}$/iu.test(key) ||
    !binding || !binding.proposal) return false;
  const proposal=normalizeCustomerFactEvidence(binding.proposal);
  if(!proposal || proposal.status!=="current")return false;
  const source=factEvidenceText(rawSource);
  const matches=(span:FactEvidenceSpan|null,quote:string):boolean=>{
    if(!span)return quote==="";
    if(![span.start,span.end,span.raw_start,span.raw_end].every(Number.isInteger) ||
      span.start<0 || span.end<=span.start || span.end>source.length ||
      span.raw_start<0 || span.raw_end<=span.raw_start || span.raw_end>rawSource.length)return false;
    return source.slice(span.start,span.end)===factEvidenceText(quote) &&
      factEvidenceText(rawSource.slice(span.raw_start,span.raw_end))===source.slice(span.start,span.end);
  };
  if(!matches(binding.clause,proposal.source_quote) ||
    !matches(binding.subject,proposal.subject_quote) ||
    !matches(binding.predicate,proposal.predicate_quote) ||
    !matches(binding.value,proposal.value_quote))return false;
  for(const span of [binding.subject,binding.predicate,binding.value])
    if(span && (span.start<binding.clause.start || span.end>binding.clause.end))return false;
  const clause=source.slice(binding.clause.start,binding.clause.end);
  const valueStart=binding.value.start-binding.clause.start;
  const valueEnd=binding.value.end-binding.clause.start;
  const skeleton=clause.slice(0,valueStart)+"@0@"+clause.slice(valueEnd);
  if(!proveCompositionalFactRelation({skeleton,slots:[{
    key,value:proposal.value_quote,numeric:/[0-9]/u.test(proposal.value_quote),
  }]}))return false;
  const lower=clause.toLowerCase();
  const predicateStart=binding.predicate.start-binding.clause.start;
  const predicateEnd=binding.predicate.end-binding.clause.start;
  const subjectStart=binding.subject?binding.subject.start-binding.clause.start:-1;
  const subjectEnd=binding.subject?binding.subject.end-binding.clause.start:-1;
  const overlapsValue=(a:number,b:number)=>a<valueEnd&&valueStart<b;
  const implicit=implicitFactRelation(skeleton,key,proposal.value_quote);
  if(implicit)return Boolean(binding.subject && subjectStart===0 &&
    [implicit.ownerEnd,implicit.subjectEnd].includes(subjectEnd) &&
    predicateStart===implicit.predicateStart &&
    [implicit.verbEnd,implicit.predicateEnd].includes(predicateEnd) &&
    valueStart===implicit.valueStart);
  for(const label of compositionalFactLabels(key)){
    const positions:number[]=[];
    for(let at=lower.indexOf(label);at>=0;at=lower.indexOf(label,at+1)){
      const end=at+label.length;
      if(overlapsValue(at,end) ||
        /^[a-z0-9]/iu.test(label)&&/[a-z0-9]$/iu.test(clause.slice(0,at)) ||
        /[a-z0-9]$/iu.test(label)&&/^[a-z0-9]/iu.test(clause.slice(end)))continue;
      positions.push(at);
    }
    if(positions.length!==1)continue;
    const labelStart=positions[0],labelEnd=labelStart+label.length;
    const prefix=clause.slice(0,valueStart).trim().toLowerCase();
    const suffix=clause.slice(valueEnd).replace(/[\s.!！。;；]+/gu,"");
    const direct=(prefix===label+":"||prefix===label+"："||
      new RegExp("^"+label.replace(/[.*+?^$\{\}()|[\]\\]/gu,"\\$&")+"\\s*[:：]$","iu").test(prefix))&&!suffix;
    if(direct){
      if(binding.subject || proposal.subject_quote!=="")continue;
      const pred=clause.slice(predicateStart,predicateEnd).trim().toLowerCase();
      if(pred===label || pred.replace(/\s*[:：]$/u,"")===label)return true;
      continue;
    }
    const ownerText=compositionalFactOwner(clause.slice(0,labelStart)+"#field#"+clause.slice(labelEnd));
    const ownerBase=/^(?:(?:my|our|i|we)\b|我哋|我地|我們|我们|我|本方)/iu.exec(clause);
    if(!ownerText || !ownerBase || !binding.subject || subjectStart!==0)continue;
    // A pronoun or its full directly owned field noun phrase is a source-owned
    // subject. Arbitrary third-party nouns/qualifiers never disappear here.
    const ownerEnd=ownerText.length;
    const fullOwnedField=labelStart>=ownerEnd&&
      /^[\s嘅的]*$/u.test(clause.slice(ownerEnd,labelStart))&&subjectEnd===labelEnd;
    const ownerEnds=new Set([ownerEnd,ownerBase[0].length,ownerText.replace(/[嘅的]$/u,"").length]);
    if(!ownerEnds.has(subjectEnd)&&!fullOwnedField)continue;
    const relationSpans:Array<[number,number]>=[];
    const verbs=/\b(?:is|are|has|have|use|uses|prefer|expect)\b|['’](?:re|m)\b|係|是|為|为|有|用|預計|预计|偏好/giu;
    for(const m of clause.matchAll(verbs)){
      const a=m.index!,b=a+m[0].length;
      if(a>=ownerEnd&&!overlapsValue(a,b))relationSpans.push([a,b]);
    }
    const chars=clause.slice(predicateStart,predicateEnd).split("");
    let hasRelation=false;
    const erase=(a:number,b:number,relation:boolean)=>{
      if(a<predicateStart||b>predicateEnd)return;
      if(relation)hasRelation=true;
      for(let i=a;i<b;i++)chars[i-predicateStart]=" ";
    };
    erase(labelStart,labelEnd,true);
    for(const [a,b] of relationSpans)erase(a,b,true);
    // A complete predicate phrase may include the explicit owner; an owner
    // token alone can never satisfy hasRelation (the swapped-role witness).
    erase(0,ownerEnd,false);
    const remainder=chars.join("").replace(/\b(?:the|a|an|of|for|at|in|exactly|currently|now|only|total)\b/giu," ")
      .replace(/嘅|的/gu," ").replace(/[\s:：,，.。;；!！]+/gu,"");
    if(hasRelation&&!remainder)return true;
  }
  return false;
}

/** Read original wire paths BEFORE any decoder recovery can discard evidence.
 * This is recovery eligibility, not parsing or source authority. A value field
 * named evidence is business data and is deliberately outside this namespace. */
export function semanticFactEvidencePresence(wire: unknown): "present" | "absent" | "invalid" {
  if (!object(wire)) return "invalid";
  const scan = (value:Record<string,unknown>): "present" | "absent" | "invalid" => {
    if (Object.hasOwn(value, "customer_facts")) {
      if (!Array.isArray(value.customer_facts) || value.customer_facts.length > 16) return "invalid";
      for (const fact of value.customer_facts) {
        if (!object(fact)) return "invalid";
        if (Object.hasOwn(fact, "evidence")) return "present";
      }
    }
    const key = (s:unknown):string|null => typeof s === "string" ? s : object(s) && typeof s.key === "string" ? s.key : null;
    let count = 0;
    for (const name of ["nodes", "containers", "strings", "numbers", "booleans"]) {
      if (!Object.hasOwn(value, name)) continue;
      const nodes = value[name];
      if (!Array.isArray(nodes) || (count += nodes.length) > 32768) return "invalid";
      for (const node of nodes) {
        if (!object(node) || !Array.isArray(node.path)) return "invalid";
        if (node.path.length >= 3 && key(node.path[0]) === "customer_facts" && key(node.path[2]) === "evidence") return "present";
      }
    }
    return "absent";
  };
  // Legacy JSON transport is inspected once; no recursive/unbounded decoding.
  const outer = scan(wire);
  if (outer !== "absent") return outer;
  if (Object.hasOwn(wire, "delta_json")) {
    if (typeof wire.delta_json !== "string" || wire.delta_json.length > 24000) return "invalid";
    try {
      const delta:unknown = JSON.parse(wire.delta_json);
      if (!object(delta) || Object.hasOwn(delta, "delta_json")) return "invalid";
      return scan(delta);
    } catch { return "invalid"; }
  }
  return "absent";
}

/** Positive courtesy proof: arbitrary unmatched text is not harmless. */
export function sourceBoundHarmlessRemark(text:string):boolean {
  const q = factEvidenceText(text).replace(/^[,，;；.!！。\s]+|[,，;；.!！。~～\s]+$/gu, "");
  if(!q||q.length>80||/[0-9?？@]/u.test(q))return false;
  // Original closed courtesy forms.
  if(/^(?:(?:many |much )?thanks(?: (?:very much|so much|a lot|for your help|again))?|thank you(?: (?:very much|so much|for your help|again))?|much appreciated|cheers|good (?:morning|afternoon|evening)|hello|hi|hey)$/iu.test(q) ||
    /^(?:你好|您好|哈囉|哈啰|嗨|早晨|早上好|午安|晚安|多謝(?:晒|你|你哋|幫忙|帮忙)?|謝謝(?:你|幫忙)?|谢谢(?:你|帮忙)?|唔該(?:晒|你)?|感謝(?:你|幫忙)?|感谢(?:你|帮忙)?)$/u.test(q))return true;
  // F5: positively typed courtesy families (thanks / well-wishing / apology
  // for the trouble / sign-off). Each is a complete closed construction over
  // typed slots; any other word, a request, a fact or a question is not
  // courtesy, and unknown text is never treated as harmless.
  const good="(?:good|great|nice|lovely|wonderful|pleasant|fantastic)";
  const period="(?:day|week|weekend|morning|afternoon|evening|night|one|holiday)";
  const en=[
    "(?:thanks|thank you|many thanks|thanks a lot|thanks so much|thank you so much|thank you very much)(?: (?:in advance|again|for (?:your|the) (?:help|time|assistance|support|patience)|for helping))?",
    "(?:i |we )?(?:really |truly )?appreciate (?:it|that|your help|your time|the help)",
    "(?:i |we )?hope (?:you are|you're|you’re|your (?:day|week|weekend) is) (?:having |doing )?(?:well|(?:going )?(?:well|great)|(?:a |an )?"+good+"(?: "+period+")?)",
    "(?:have|wishing you|wish you) (?:a|an) "+good+" "+period+"(?: ahead)?",
    "(?:sorry|apologies) (?:to bother you|for the trouble|for the bother|to trouble you)",
    "(?:take care|best wishes|kind regards|best regards|regards|all the best)",
  ];
  if(en.some(p=>new RegExp("^(?:"+p+")$","iu").test(q)))return true;
  const zh=[
    "(?:麻煩|麻烦|辛苦|有勞|有劳|拜託|拜托|打擾|打扰|勞煩|劳烦)(?:你|您|你哋|你們|你们|大家)?(?:晒|了|啦|喇|囉)?",
    "(?:唔好意思|不好意思|抱歉)(?:[,，]?(?:打擾|打扰|麻煩|麻烦)(?:你|您)?(?:晒|了|啦)?)?",
    "(?:多謝|謝謝|谢谢|感謝|感谢|唔該|唔该)(?:你|您|你哋|你們|你们)?(?:嘅|的)?(?:幫忙|帮忙|協助|协助|時間|时间|耐心)?(?:晒|了|啦)?",
    "(?:祝|願|愿)(?:你|您|你哋|你們|你们)?(?:有(?:個|个)?)?(?:工作順利|工作顺利|生意興隆|生意兴隆|一切順利|一切顺利|順利|顺利|愉快|開心|开心|(?:美好|愉快|開心|开心)(?:嘅|的)?(?:一天|一日|週末|周末))",
  ];
  return zh.some(p=>new RegExp("^(?:"+p+")$","u").test(q));
}

/** Small typed relations compose across source clauses. This proves only the
 * relations whose subject, field and affirmative predicate are all represented;
 * an unmatched word or a model status is never a safe/proven default. */
// Closed nominal classes describe activity/group types, not whole utterances.
// Current position alone never turns an unknown word or predicate into a noun.
const currentOwnerNominalClasses = [
  {kind:"charitable",en:["charity","charitable","fundraising"],zh:["義賣","义卖","籌款","筹款","慈善","公益"]},
  {kind:"ceremony",en:["birthday","wedding","graduation","anniversary"],zh:["生日","婚禮","婚礼","畢業","毕业","週年","周年"]},
  {kind:"learning",en:["education","educational","training","learning","study"],zh:["教育","學習","学习","培訓","培训","訓練","训练","研習","研习"]},
  {kind:"community",en:["community","neighbourhood","neighborhood","team","club"],zh:["社區","社区","團隊","团队","社團","社团"]},
] as const;
const currentOwnerEnglishNominal="(?:"+currentOwnerNominalClasses.flatMap(x=>[...x.en]).join("|")+")";
const currentOwnerChineseNominal="(?:"+currentOwnerNominalClasses.flatMap(x=>[...x.zh]).join("|")+")";
const currentEnglishOwner = new RegExp("^(?:my|our)\\s+current\\s+(?:"+currentOwnerEnglishNominal+"\\s+){0,2}(?:event|session|workshop|fundraiser|team|group|party|crew)\\b(?=\\s*(?:#field#|is\\b|are\\b|has\\b|have\\b|use\\b|uses\\b|prefer\\b|expect\\b))","iu");
const currentChineseOwner = new RegExp("^(?:我哋|我地|我們|我们|我|本方)(?:嘅|的)?(?:今次|本次|這次|这次|呢次)"+currentOwnerChineseNominal+"{0,2}(?:籌款活動|筹款活动|工作坊|研習班|研习班|活動|活动|場次|场次|團隊|团队|小組|小组|組別|组别|派對|派对|隊伍|队伍|班底)(?:嘅|的)?(?=\\s*(?:#field#|係|是|為|为|有|用|預計|预计|偏好))","u");

/** Explicit customer-owned event/group heads; no arbitrary noun/qualifier erasure. */
function compositionalFactOwner(text:string):string|null {
  // At most two independently classified nominal atoms may qualify a typed
  // head, and only under an explicit current-occasion modifier. The same
  // parser owns both full-clause relation proof and quoted-role verification.
  const current=currentEnglishOwner.exec(text)??currentChineseOwner.exec(text);
  if(current)return current[0];
  const english=/^(?:(?:my|our)\b(?:\s+(?:event|session|workshop|fundraiser|team|group|party|crew)\b)?|(?:i|we)\b)/iu.exec(text);
  if(english)return english[0];
  const chinese=/^(?:我哋|我地|我們|我们|我|本方)(?:嘅|的)?(?:(?:籌款活動|筹款活动|工作坊|研習班|研习班|活動|活动|場次|场次|團隊|团队|小組|小组|組別|组别|派對|派对|隊伍|队伍|班底)(?:嘅|的)?)?/u.exec(text);
  return chinese?chinese[0]:null;
}

type ImplicitFactRelation={ownerEnd:number;subjectEnd:number;predicateStart:number;
  verbEnd:number;predicateEnd:number;valueStart:number};

function isLiteralCalendarDate(value:string):boolean {
  const q=factEvidenceText(value).toLowerCase();
  const months=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  let day:number,month:number,year:number|undefined;
  const iso=/^(\d{4})-(\d{2})-(\d{2})$/u.exec(q);
  if(iso){year=Number(iso[1]);month=Number(iso[2]);day=Number(iso[3]);}
  else{
    const names="(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|october|oct|november|nov|december|dec)";
    const dayFirst=new RegExp("^(\\d{1,2})\\s+"+names+"(?:\\s+(\\d{4}))?$","u").exec(q);
    const monthFirst=new RegExp("^"+names+"\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?$","u").exec(q);
    if(!dayFirst&&!monthFirst)return false;
    const found=dayFirst??monthFirst!;
    day=Number(found[dayFirst?1:2]);month=months.indexOf(found[dayFirst?2:1].slice(0,3))+1;
    year=found[3]===undefined?undefined:Number(found[3]);
  }
  if(month<1||month>12||day<1||year!==undefined&&(year<1000||year>9999))return false;
  const leap=year===undefined || year%4===0&&(year%100!==0||year%400===0);
  return day<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1];
}

function isLiteralClockTime(value:string):boolean {
  const q=factEvidenceText(value).toLowerCase();
  if(q==="noon"||q==="midnight")return true;
  const twelve=/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/u.exec(q);
  if(twelve)return Number(twelve[1])>=1&&Number(twelve[1])<=12&&Number(twelve[2]??0)<60;
  const clock=/^(\d{1,2}):(\d{2})$/u.exec(q);
  return !!clock&&Number(clock[1])<=23&&Number(clock[2])<60;
}

/** Typed implicit relations have no literal fact-key label in the utterance.
 * Derive their key and anchors from an owned, affirmative source construction;
 * neither model key/status nor a date-shaped value creates authority alone. */
function implicitFactRelation(skeleton:string,key:string,value:string):ImplicitFactRelation|null {
  const q=skeleton.replace(/[.!！。;；\s]+$/gu,"");
  const handed=/^(I|we)\s+(am|are)\s+(@[0-9]+@)$/iu.exec(q);
  if(handed && key.toLowerCase()==="handedness" &&
    ((handed[1].toLowerCase()==="i"&&handed[2].toLowerCase()==="am")||
      (handed[1].toLowerCase()==="we"&&handed[2].toLowerCase()==="are")) &&
    /^(?:(?:left|right)[\s\-‐‑]handed|ambidextrous)$/iu.test(factEvidenceText(value))){
    const subjectEnd=handed[1].length,predicateStart=q.indexOf(handed[2],subjectEnd),verbEnd=predicateStart+handed[2].length;
    return {ownerEnd:subjectEnd,subjectEnd,predicateStart,verbEnd,predicateEnd:verbEnd,valueStart:q.indexOf(handed[3],verbEnd)};
  }
  const calendar=/^((my|our)\s+(stall|shop|store|office|studio|clinic|venue|event|session|workshop|class|course|meeting|party|ceremony))\s+(opens|closes|starts|begins|ends|finishes)\s+(on|at)\s+(@[0-9]+@)$/iu.exec(q);
  if(!calendar)return null;
  const action:Record<string,string>={opens:"opening",closes:"closing",starts:"start",begins:"start",ends:"end",finishes:"end"};
  const role=calendar[5].toLowerCase()==="on"?"date":"time";
  if(key.toLowerCase()!==calendar[3].toLowerCase()+"_"+action[calendar[4].toLowerCase()]+"_"+role ||
    !(role==="date"?isLiteralCalendarDate(value):isLiteralClockTime(value)))return null;
  const subjectEnd=calendar[1].length,predicateStart=q.indexOf(calendar[4],subjectEnd),verbEnd=predicateStart+calendar[4].length;
  const valueStart=q.indexOf(calendar[6],verbEnd),predicateEnd=q.slice(0,valueStart).trimEnd().length;
  return {ownerEnd:calendar[2].length,subjectEnd,predicateStart,verbEnd,predicateEnd,valueStart};
}

function compositionalFactLabels(key:string):string[] {
  const words=key.toLowerCase().replace(/_/gu," ");
  const exact=[words,key.toLowerCase()];
  const groups:Array<[RegExp,string[]]>=[
    // Distinct semantic roles are not interchangeable spellings: a guest or
    // participant count is not the party size, a budget is not a ceiling.
    [/^(?:party_size|group_size|headcount|people_count)$/u,["party size","group size","headcount","people","persons","人","位"]],
    [/^(?:guest_count|number_of_guests)$/u,["guests","嘉賓","嘉宾","賓客","宾客"]],
    [/^participant_count$/u,["participants","參加者","参加者"]],
    [/^attendee_count$/u,["attendees"]],
    [/^budget$/u,["budget","預算","预算"]],
    [/^(?:budget_limit|maximum_budget|max_budget)$/u,["budget limit","maximum budget","預算上限","预算上限","最高預算","最高预算"]],
    [/^(?:theme|event_theme)$/u,["theme","主題","主题"]],
    [/^(?:colour|color|preferred_color|preferred_colour)$/u,["colour","color","顏色","颜色"]],
    [/^(?:style|preferred_style)$/u,["style","風格","风格"]],
    [/^(?:duration|event_duration|session_duration)$/u,["duration","lasts","lasting","時長","时长","需時","需时"]],
    [/^(?:event_date|date)$/u,["event date","date","日期"]],
    [/^(?:venue|location|event_location)$/u,["venue","location","場地","场地","地點","地点"]],
    [/^(?:preference|priority)$/u,["preference","priority","prefer","偏好","優先","优先"]],
  ];
  for(const [rx,labels] of groups)if(rx.test(key.toLowerCase()))exact.push(...labels);
  return [...new Set(exact)].filter(Boolean).sort((a,b)=>b.length-a.length);
}

export function proveCompositionalFactRelation(input:{
  skeleton:string; slots:ReadonlyArray<{key:string; value:string; numeric:boolean; labelOnly?:boolean}>;
}):boolean {
  const skeleton=factEvidenceText(input.skeleton).toLowerCase(), slots=input.slots;
  if (!skeleton || skeleton.length>1600 || !slots.length || slots.length>16 ||
      /\b(?:not|never|no|former|formerly|previous|previously|earlier|past|historical|old|used to|was|were|instead|if|unless|maybe|perhaps|might|could|would|suppose|hypothetical|wish|calculate|compute|order|buy|purchase|pay|refund|cancel|book|ship|deliver|confirm|ignore|agent|human)\b|唔係|不是|不再|未必|假設|假设|如果|以前|之前|曾經|曾经|原先|原本|取消|退款|付款|落單|下單|下单|真人|計算|计算/u.test(skeleton)) return false;
  const markers=[...skeleton.matchAll(/@([0-9]+)@/gu)].map(m=>Number(m[1]));
  if(markers.length!==slots.length || new Set(markers).size!==slots.length ||
      markers.some(i=>!slots[i])) return false;
  const parts=skeleton.split(/\s+(?:and|also|and also)\s+|同埋|以及|並且|并且|而且/iu)
    .map(p=>p.replace(/^[,，;；.。!！\s]+|[,，;；.。!！\s]+$/gu, ""));
  let inheritedOwner=false;
  for(const part of parts){
    const ms=[...part.matchAll(/@([0-9]+)@/gu)];
    if(ms.length!==1)return false;
    const i=Number(ms[0][1]),slot=slots[i];
    if(!slot || slot.labelOnly || !/^[a-z][a-z0-9_]{0,79}$/iu.test(slot.key))return false;
    if(implicitFactRelation(part,slot.key,slot.value)){inheritedOwner=true;continue;}
    let matched=false;
    for(const label of compositionalFactLabels(slot.key)){
      const from=part.indexOf(label);
      if(from<0 || part.indexOf(label,from+1)>=0 ||
          /^[a-z0-9]/iu.test(label)&&/[a-z0-9]$/iu.test(part.slice(0,from)) ||
          /[a-z0-9]$/iu.test(label)&&/^[a-z0-9]/iu.test(part.slice(from+label.length)))continue;
      let rest=part.slice(0,from)+"#field#"+part.slice(from+label.length);
      const directLabel=/^#field#\s*[:：]\s*@[0-9]+@$/u.test(rest);
      // Explicit keyed labels remain independently meaningful. The surrounding
      // complete-plan proof still rejects every omitted action or other clause.
      if(directLabel){matched=true;break;}
      const owned=/^(?:(?:my|our)\b|(?:i|we)(?:\b|'|’)|我哋|我地|我們|我们|我|本方)/iu.test(rest);
      if(!owned&&!inheritedOwner)continue;
      // Consume a customer-owned subject, never an arbitrary trailing noun.
      const ownerText=compositionalFactOwner(rest);
      if(ownerText){
        const tail=rest.slice(ownerText.length);
        rest="#owner#"+(/^['’](?:re|m)\b/iu.test(tail)
          ?" are "+tail.replace(/^['’](?:re|m)\s*/iu,""):tail);
      }
      const affirmative=/(?:\b(?:is|are|has|have|use|uses|prefer|expect)\b|[:：]|係|是|為|为|有|用|預計|预计|偏好)/iu.test(rest) ||
        /^(?:duration|event_duration|session_duration)$/u.test(slot.key)&&label==="lasts";
      if(!affirmative)continue;
      rest=rest.replace(/#owner#|#field#|@[0-9]+@/gu," ")
        .replace(/\b(?:is|are|has|have|use|uses|prefer|expect|the|a|an|of|for|at|in|exactly|currently|now|only|total|in total)\b/giu," ")
        .replace(/(?:係|是|為|为|有|用|預計|预计|偏好|嘅|的|一共|合共|共有|現在|现在|而家|共)/gu," ")
        .replace(/[\s:：,，.。;；!！]+/gu,"");
      if(rest)continue;
      matched=true;inheritedOwner=owned||inheritedOwner;break;
    }
    if(!matched)return false;
  }
  return parts.length===slots.length;
}

/* ===========================================================================
 * G1 — server-owned customer-fact relation registry (versioned).
 *
 * Evidence proposes segments; it never authorises a key. A proposed key is
 * admitted on this route only when the fact's OWN local relation (owner chain
 * -> relation -> value -> tail) parses under one typed production below AND
 * the key is exactly the canonical key family that production derives from
 * the source: the complete possessor chain is in the key, no key token is
 * unsupported by the source, a qualifier that has no approved value
 * representation leaves the fact unproven, and protected transaction /
 * financial / booking / fulfilment meaning is never written from a customer
 * clause. Clause coverage is only the final completeness check. Anything
 * unknown is UNPROVEN (never harmless, never authoritative).
 * The same tables feed the interpreter instruction (registry key guidance).
 * ======================================================================== */
export const CUSTOMER_FACT_REGISTRY_VERSION = "g1-2026-12-06.1";

/** Never derivable from a customer clause (key tokens). */
export const CUSTOMER_FACT_PROTECTED_KEY_TOKENS: readonly string[] = [
  "order","invoice","balance","payment","paid","unpaid","refund","refunded","deposit","credit","debt","owed","outstanding",
  "booking","booked","reservation","reserved","confirmed","confirmation","fulfilment","fulfillment","fulfilled",
  "shipped","shipment","dispatched","delivered","tracking","status","receipt","transaction","price","quote","quotation",
  "discount","coupon","voucher","warranty","stock","inventory","availability","policy","account","verified","approved",
];
/** Protected transaction/financial/booking/fulfilment authority by key. */
export function customerFactKeyProtected(key:string):boolean {
  return typeof key!=="string"||key.toLowerCase().split(/[_-]+/u).some(t=>CUSTOMER_FACT_PROTECTED_KEY_TOKENS.includes(t));
}
const regProtectedSource=/\b(?:invoice|balance|paid|unpaid|payment|refund(?:ed|s)?|deposit|credit|owe[sd]?|outstanding|order(?:ed|s)?|book(?:ed|ing)|reserv(?:ed|ation)|confirm(?:ed|ation)|shipped|dispatched|delivered|tracking|receipt|transaction|warranty|stock|discount|coupon|voucher|quot(?:e|ed|ation)|price[sd]?)\b|發票|发票|餘額|余额|結餘|结余|付款|已付|未付|退款|訂金|订金|按金|押金|欠|訂單|订单|落單|下單|下单|預訂|预订|預約|预约|確認|确认|發貨|发货|出貨|出货|送達|送达|收據|收据|保養|保修|折扣|優惠|优惠|報價|报价|價錢|价钱|價格|价格|存貨|库存|有貨|有货|缺貨|缺货/iu;
/** Known contradiction of a current customer-owned fact: negation, former or
 * hypothetical scope, second person. Never admitted by any route. */
const regScopeEn=/\b(?:not|no|never|none|neither|nor|without|used to|previous|previously|former|formerly|was|were|had|if|unless|would|could|might|maybe|perhaps|probably|possibly|suppose|supposed|wish|hope|your|yours|you)\b|n['’]t\b/iu;
const regScopeZh=/冇|沒|没|唔(?:係|系|會|会|再|用|要|想|需|鍾意|钟意|喺)|不(?:是|會|会|再|用|要|想|需|喜|在)|未(?:必|有|曾)|並非|并非|以前|原本|之前|曾經|曾经|原先|過去|过去|如果|假如|假設|假设|要是|倘若|除非|可能|或者|也許|也许|你|您|貴|贵/u;
/** The registry declines (questions, requests, concessions, obligations and
 * other wording it does not model); an original key-aware proof may still hold. */
const regDeclineEn=/\b(?:before|earlier|when|once|until|may|should|must|think|guess|unsure|whether|please|can|instead|except|but|although|though)\b|\?/iu;
const regDeclineZh=/不|未|唔|無|无|非|別|别|舊|旧|應該|应该|好似|似乎|請|请|麻煩|麻烦|嗎|吗|咩|？|但|不過|不过|雖然|虽然|改|換|换|搬/u;
/** Operators and scope that change the value and have no approved value
 * representation: the fact is unproven on every route (never erased). */
const regQualifier=/\b(?:only|just|merely|solely|about|around|approximately|approx|roughly|nearly|almost|at least|at most|up to|under|over|above|below|more than|less than|fewer than|between|or so|or more|or less|give or take|ish)\b|~|≈|只|僅|仅|淨係|净系|大約|大约|大概|約|约|左右|上下|最多|最少|至少|以上|以下|以內|以内|超過|超过|差唔多|差不多|幾乎|几乎|將近|将近/iu;
export function customerFactQualifierPresent(text:string):boolean {
  return typeof text!=="string"||regQualifier.test(factEvidenceText(text));
}

const regCanon:Record<string,string>={color:"colour",favorite:"favourite",max:"maximum",num:"number",storey:"floor",story:"floor",
  bicycle:"bike",mum:"mother",mom:"mother",dad:"father",kid:"child",children:"child",people:"person",persons:"person"};
const regSing=(w:string):string=>{
  const x=w.toLowerCase().replace(/['’]s$/u,"");
  if(regCanon[x])return regCanon[x];
  const s=/(?:[^s]s|ies)$/u.test(x)&&x.length>3?(x.endsWith("ies")?x.slice(0,-3)+"y":x.slice(0,-1)):x;
  return regCanon[s]??s;
};
const regEsc=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/gu,"\\$&");
const regColours=/^(?:(?:light|dark|deep|pale|bright|navy|sky|royal|olive|lime|hot|baby)\s+)?(?:red|blue|green|yellow|orange|purple|violet|pink|brown|black|white|grey|gray|gold|golden|silver|beige|cream|ivory|navy|teal|turquoise|maroon|burgundy|coral|magenta|cyan|khaki|tan|lavender|mint|peach|rose)$|^(?:淺|浅|深|粉|淡)?(?:紅|红|藍|蓝|綠|绿|黃|黄|橙|紫|粉紅|粉红|啡|棕|黑|白|灰|金|銀|银|米|杏|青|天藍|天蓝|寶藍|宝蓝|海軍藍|海军蓝)色?$/iu;
const regMaterials=/^(?:cotton|linen|silk|wool|leather|suede|denim|polyester|nylon|velvet|canvas|wood|wooden|oak|pine|bamboo|metal|steel|stainless steel|aluminium|aluminum|iron|brass|copper|glass|plastic|ceramic|marble|granite|concrete|rubber|paper|cardboard)$|^(?:棉|純棉|纯棉|亞麻|亚麻|麻|絲|丝|真絲|真丝|羊毛|皮|真皮|牛仔|滌綸|涤纶|尼龍|尼龙|絨|绒|帆布|木|實木|实木|橡木|松木|竹|金屬|金属|鋼|钢|不鏽鋼|不锈钢|鋁|铝|鐵|铁|銅|铜|玻璃|塑膠|塑胶|塑料|陶瓷|大理石|石|水泥|橡膠|橡胶|紙|纸)$/iu;
const regMoney=/^(?:(?:hk|us|nt|s|a|c)?\$|£|€|¥|hkd|usd|twd|rmb|cny)\s*[0-9][0-9,]*(?:\.[0-9]+)?$|^[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:蚊|元|塊|块|圓|圆|港元|港幣|港币|美元|台幣|台币|人民幣|人民币|dollars?|hkd|usd|twd|rmb|cny)?$/iu;
const regInt=/^[0-9][0-9,]*$/u;
const regNumber="[0-9][0-9,]*(?:\\.[0-9]+)?\\s*";
// One dimension per relation role; a unit of another dimension never proves it.
const regLengthUnit=new RegExp("^"+regNumber+"(?:mm|cm|m|km|in|inch|inches|ft|feet|foot|yd|yards?|毫米|厘米|公分|米|公里|吋|寸|呎|尺)$","iu");
const regMassUnit=new RegExp("^"+regNumber+"(?:g|kg|lb|lbs|pounds?|oz|克|公斤|千克|磅|安士)$","iu");
const regDuration=/^[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:seconds?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|秒|分鐘|分钟|小時|小时|個鐘|个钟|粒鐘|日|天|星期|個星期|个星期|週|周|個月|个月|年)$/iu;
const regYears=/^[0-9]{1,3}(?:\s*(?:years?|歲|岁))?$/iu;
const regFloor=/^(?:(?:the\s+)?(?:[0-9]{1,3}(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|ground|top|basement|mezzanine)\s+(?:floor|level|storey)|(?:floor|level)\s+[0-9]{1,3}|[0-9]{1,3}\/f|(?:地下|頂樓|顶楼|閣樓|阁楼|[0-9一二三四五六七八九十百]{1,4}(?:樓|楼|層|层)))$/iu;
const regZhNumber=(t:string):number=>{
  if(/^[0-9]+$/u.test(t))return Number(t);
  const d:Record<string,number>={"一":1,"二":2,"兩":2,"两":2,"三":3,"四":4,"五":5,"六":6,"七":7,"八":8,"九":9};
  const m=/^([一二兩两三四五六七八九])?(十)?([一二三四五六七八九])?$/u.exec(t);
  if(!m||!t)return NaN;
  return m[2]?(m[1]?d[m[1]]:1)*10+(m[3]?d[m[3]]:0):(m[1]&&!m[3]?d[m[1]]:NaN);
};
/** A real day or calendar date literal (weekday / relative day / valid date). */
function regDayLiteral(value:string):boolean {
  const q=factEvidenceText(value);
  if(/^(?:(?:this|next|coming)\s+)?(?:mon|tues?|wed(?:nes)?|thur?s?|fri|sat(?:ur)?|sun)(?:day)?$|^(?:today|tomorrow)$/iu.test(q)||
    /^(?:(?:今個|今个|本|這|这|呢個|呢个|下|下個|下个)?(?:星期|禮拜|礼拜|週|周)[一二三四五六日天]|今日|今天|聽日|明天|後日|后天)$/u.test(q))return true;
  if(isLiteralCalendarDate(q))return true;
  const zh=/^([0-9一二兩两三四五六七八九十]{1,3})月([0-9一二兩两三四五六七八九十]{1,3})(?:日|號|号)$/u.exec(q);
  if(!zh)return false;
  const month=regZhNumber(zh[1]),day=regZhNumber(zh[2]);
  return month>=1&&month<=12&&day>=1&&day<=[31,29,31,30,31,30,31,31,30,31,30,31][month-1];
}
/** A real clock time or named part of day; never an empty or out-of-range literal. */
function regTimeLiteral(value:string):boolean {
  const q=factEvidenceText(value);
  if(!q)return false;
  if(isLiteralClockTime(q)||/^(?:the\s+)?(?:morning|afternoon|evening|night)$/iu.test(q))return true;
  const zh=/^(上午|下午|上晝|上昼|下晝|下昼|朝早|早上|晏晝|晏昼|中午|傍晚|夜晚|晚上)?(?:([0-9一二兩两三四五六七八九十]{1,3})(?:點|点|時|时)(?:(半)|([0-9一二兩两三四五六七八九十]{1,3})分?)?)?$/u.exec(q);
  if(!zh||(!zh[1]&&!zh[2]))return false;
  if(!zh[2])return true;
  const hour=regZhNumber(zh[2]),minute=zh[4]?regZhNumber(zh[4]):0;
  return hour>=0&&hour<=(zh[1]?12:23)&&minute>=0&&minute<60;
}

/** zh noun -> canonical English key tokens (alternatives). Bounded on purpose:
 * an unlisted head stays unproven rather than guessed. */
const regZhNouns:Record<string,string[]>={
  "店":["shop","store"],"舖":["shop","store"],"铺":["shop","store"],"舖頭":["shop","store"],"铺头":["shop","store"],"店舖":["shop","store"],"店铺":["shop","store"],"商店":["shop","store"],
  "公司":["company","office"],"辦公室":["office"],"办公室":["office"],"寫字樓":["office"],"写字楼":["office"],"屋企":["home","house"],"家":["home","house"],"屋":["home","house"],"住所":["home","residence"],
  "教室":["classroom"],"課室":["classroom"],"课室":["classroom"],"學校":["school"],"学校":["school"],"補習社":["centre","center","tutorial_centre","tutoring_centre","learning_centre"],"补习社":["centre","center","tutorial_centre","tutoring_centre","learning_centre"],
  "餐廳":["restaurant"],"餐厅":["restaurant"],"咖啡店":["cafe","coffee_shop"],"工作室":["studio"],"花園":["garden"],"花园":["garden"],"廚房":["kitchen"],"厨房":["kitchen"],"房":["room"],"房間":["room"],"房间":["room"],
  "客廳":["living_room","lounge"],"客厅":["living_room","lounge"],"睡房":["bedroom"],"臥室":["bedroom"],"卧室":["bedroom"],"浴室":["bathroom"],"露台":["balcony"],"陽台":["balcony"],"阳台":["balcony"],"倉":["warehouse"],"倉庫":["warehouse"],"仓库":["warehouse"],
  "診所":["clinic"],"诊所":["clinic"],"檔口":["stall"],"档口":["stall"],"攤位":["stall","booth"],"摊位":["stall","booth"],"場地":["venue"],"场地":["venue"],"車":["car"],"车":["car"],"單車":["bike"],"单车":["bike"],"自行車":["bike"],"自行车":["bike"],
  "電話":["phone"],"电话":["phone"],"手機":["phone","mobile"],"手机":["phone","mobile"],"電腦":["computer","laptop"],"电脑":["computer","laptop"],"窗簾":["curtain"],"窗帘":["curtain"],"狗":["dog"],"貓":["cat"],"猫":["cat"],
  "枱":["table"],"檯":["table"],"桌":["table"],"桌子":["table"],"書枱":["desk"],"书桌":["desk"],"梳化":["sofa","couch"],"沙發":["sofa","couch"],"沙发":["sofa","couch"],"床":["bed"],"門":["door"],"门":["door"],"窗":["window"],"牆":["wall"],"墙":["wall"],
  "女":["daughter"],"女兒":["daughter"],"女儿":["daughter"],"囡囡":["daughter"],"仔":["son"],"兒子":["son"],"儿子":["son"],"小朋友":["child"],"孩子":["child"],"太太":["wife"],"老婆":["wife"],"先生":["husband"],"老公":["husband"],
  "媽媽":["mother"],"妈妈":["mother"],"爸爸":["father"],"朋友":["friend"],"同事":["colleague"],"老闆":["boss"],"老板":["boss"],"學生":["student"],"学生":["student"],"團隊":["team"],"团队":["team"],"小組":["group"],"小组":["group"],
  "活動":["event"],"活动":["event"],"派對":["party"],"派对":["party"],"婚禮":["wedding"],"婚礼":["wedding"],"生日會":["birthday_party"],"生日会":["birthday_party"],"會議":["meeting"],"会议":["meeting"],"工作坊":["workshop"],"課程":["course"],"课程":["course"],"班":["class"],
  "預算":["budget"],"预算":["budget"],"主題":["theme"],"主题":["theme"],"顏色":["colour"],"颜色":["colour"],"風格":["style"],"风格":["style"],"尺寸":["size"],"大小":["size"],"尺碼":["size"],"尺码":["size"],"碼數":["size"],"码数":["size"],
  "材質":["material","fabric"],"材质":["material","fabric"],"物料":["material","fabric"],"質地":["material","fabric"],"质地":["material","fabric"],"闊度":["width"],"宽度":["width"],"高度":["height"],"長度":["length"],"长度":["length"],"重量":["weight"],"面積":["area"],"面积":["area"],
  "日期":["date"],"時間":["time"],"时间":["time"],"地點":["location","venue"],"地点":["location","venue"],"地址":["address"],"人數":["headcount","head_count","party_size","group_size","people_count","number_of_people"],"人数":["headcount","head_count","party_size","group_size","people_count","number_of_people"],
};
const regZhPeople:Record<string,string>={"人":"person","位":"person","嘉賓":"guest","嘉宾":"guest","賓客":"guest","宾客":"guest","客人":"guest","參加者":"participant","参加者":"participant","出席者":"attendee","學生":"student","学生":"student","成員":"member","成员":"member","員工":"staff","员工":"staff","同事":"colleague","義工":"volunteer","义工":"volunteer","小朋友":"child","大人":"adult"};
const regEnPeople=/^(?:person|guest|member|participant|attendee|student|staff|employee|colleague|volunteer|child|adult|player|visitor|customer|client|trainee)$/u;
const regBound="(?:maximum|limit|cap|ceiling|upper_limit)";
const regBudgetBound="(?:(?:budget|spend|spending)_"+regBound+"|"+regBound+"_(?:budget|spend|spending)|"+regBound+")";
const regSelfGroup="(?:(?:party|group|team)_(?:size|count|headcount)|headcount|head_count|person_count|number_of_person|person)";

type RegOther={subject:FactEvidenceSpan|null;predicate:FactEvidenceSpan;value:FactEvidenceSpan;clause:FactEvidenceSpan;proposal:CommerceCustomerFactEvidence};
/** keys: canonical key patterns this relation derives ([] = the relation is
 * understood but its value is outside the typed domain). ownerEnd: end of the
 * first-person owner; npEnd: end of the complete owned noun phrase. */
type RegParse={keys:string[];ownerEnd:number;npEnd:number};
// A customer-owned occasion may be keyed by its own noun or by the class "event".
const regEventHead=/^(?:event|session|workshop|fundraiser|party|ceremony|meeting|class|course|wedding|birthday|celebration|gathering|conference|seminar|exhibition|show|festival)$/u;
const regHeadKey=(head:string[]):string=>head.map(w=>regEventHead.test(w)&&w!=="event"?"(?:"+w+"|event)":w).join("_");

function regEnglish(left:string,right:string,value:string,inherited:boolean):RegParse|null {
  const L=left.toLowerCase();
  const stop=/^(?:is|are|am|has|have|will|faces?|lasts?|runs?|seats?|holds?|fits?|accommodates?|weighs?|measures?|prefers?|likes?|loves?|uses?|lives?|works?|stays?|and|or|the|a|an|of|in|on|at|for|to|exactly|currently|now)$/u;
  const poss=/^(my|our)\s+/u.exec(L),self=/^(i|we)(?=\s|['’])/u.exec(L);
  if(poss){
    const words=L.slice(poss[0].length).split(/\s+/u).filter(Boolean);
    for(let h=1;h<=Math.min(3,words.length);h++){
      const head=words.slice(0,h);
      if(head.some(w=>stop.test(w)||!/^[a-z][a-z-]*(?:['’]s)?$/u.test(w)))break;
      if(/['’]s$/u.test(head[h-1]))continue;
      const ownerText=poss[0]+head.join(" ");
      if(!L.startsWith(ownerText))return null;
      const parsed=regEnglishRelation(L.slice(ownerText.length),right,value,head.map(regSing),false,poss[0].trimEnd().length,ownerText.length);
      if(parsed)return parsed;
    }
    return null;
  }
  if(self)return regEnglishRelation(L.slice(self[0].length),right,value,[],true,self[0].length,self[0].length);
  return inherited?regEnglishRelation(L,right,value,[],false,0,0,true):null;
}

function regEnglishRelation(rest:string,right:string,value:string,head:string[],first:boolean,ownerEnd:number,npEnd:number,ownerless=false):RegParse|null {
  const R=right.toLowerCase().trim(),V=factEvidenceText(value);
  const H=regHeadKey(head),pre=H?H+"_":"";
  // Value-neutral adverbs only. only/just and every other operator are
  // qualifiers handled before parsing; nothing here erases meaning.
  const adv="(?:\\s+(?:exactly|currently|now))?";
  const m=(rx:string)=>new RegExp("^\\s*"+rx+"\\s*$","u").exec(rest);
  const out=(keys:string[],_words?:string[]):RegParse=>({keys,ownerEnd,npEnd});
  const invalid=():RegParse=>({keys:[],ownerEnd,npEnd});
  let x:RegExpExecArray|null;
  if(ownerless&&!/^\s*(?:will|['’]ll|plan to|intend to|am going to|are going to)\b/u.test(rest))return null;
  // Typed copula over an owned noun phrase.
  if(!first&&head.length&&(x=m("(is|are)"+adv+"(\\s+(?:a|an))?"))){
    if(x[2]){return R?null:out([pre+"(?:type|kind|category|model|variety|style)"],[x[1]]);}
    const measure=/^(wide|tall|long|deep|high|thick|heavy|old|years old)$/u.exec(R);
    if(measure){
      const field:Record<string,string>={wide:"width",tall:"height",long:"length",deep:"depth",high:"height",thick:"thickness",heavy:"weight",old:"age","years old":"age"};
      // The unit must belong to the relation's own dimension.
      const ok=/old$/u.test(measure[1])?regYears.test(V)||/^[0-9]{1,3}\s*(?:months?|weeks?|days?)$/iu.test(V):
        measure[1]==="heavy"?regMassUnit.test(V):regLengthUnit.test(V);
      return ok?out([pre+field[measure[1]]]):invalid();
    }
    if(R&&!/^in total$/u.test(R))return null;
    const last=head[head.length-1],keys=[H];
    if(regColours.test(V)&&last!=="colour")keys.push(pre+"colour");
    if(regMaterials.test(V)&&!/^(?:material|fabric)$/u.test(last))keys.push(pre+"(?:material|fabric)");
    if(regMoney.test(V)&&/^(?:maximum|limit|cap|ceiling)$/u.test(last)&&head.length===1)keys.push(regBudgetBound);
    if(regMoney.test(V)&&head.some(w=>/^(?:maximum|limit|cap|ceiling)$/u.test(w))&&head.some(w=>/^(?:budget|spend|spending)$/u.test(w)))keys.push(regBudgetBound);
    return out(keys,[x[1]]);
  }
  // Locative relation of an owned place/item, or the customer's own residence/work.
  if(!first&&head.length&&!R&&(x=m("(is|are)"+adv+"\\s+(on|in|at|near|located in|located at|located on|based in)(?:\\s+the)?")))
    return out([pre+(regFloor.test(V)?"(?:floor|level)":"(?:location|address|area|place|site|district)")],[x[1],x[2]]);
  if(first&&!R&&(x=m("(live|am based|are based|stay)\\s+(in|at|on|near)")))
    return out(["(?:home|residence|living)_(?:location|address|area|district|estate|city|town)","(?:location|address|area|district|city|town)"],[x[1],x[2]]);
  if(first&&!R&&(x=m("(work)\\s+(in|at)")))return out(["(?:work|workplace|office)_(?:location|address|area|district|place)","workplace"],[x[1],x[2]]);
  // Possession of a counted population or thing.
  if((x=m("(has|have)"+adv))&&(first||head.length)){
    const noun=/^([a-z][a-z-]*)(?:\s+in total)?$/u.exec(R);
    if(!noun)return null;
    if(!regInt.test(V))return invalid();
    // The complete owner chain stays in the key; a counted role (guests,
    // participants, trainees) is never promoted to the size of the party.
    const n=regSing(noun[1]),keys=[pre+n+"_(?:count|number|total)",pre+"number_of_"+n,pre+n];
    if(!head.length&&n==="person")keys.push(regSelfGroup);
    // The members of a customer-owned group are that group's size; guests,
    // visitors and customers of a group are not.
    if(head.length===1&&/^(?:party|group|team|class|crew|family)$/u.test(head[0])&&
      /^(?:person|member|participant|attendee|student|staff|employee|volunteer|player|trainee)$/u.test(n))keys.push(H+"_(?:size|count|headcount)");
    return out(keys,[x[1],noun[1]]);
  }
  // Verb relations with a server-owned field alias.
  if(!first&&head.length&&!R){
    const verbs:Array<[string,string,(v:string)=>boolean]>=[
      ["faces?","(?:aspect|orientation|facing|direction)",v=>/^(?:north|south|east|west|north[- ]?east|north[- ]?west|south[- ]?east|south[- ]?west)$/iu.test(v)],
      ["(?:lasts?|runs?)(?:\\s+for)?","duration",v=>regDuration.test(v)],
      ["(?:seats?|holds?|fits?|accommodates?)","(?:capacity|seating|seats?)",v=>regInt.test(v)],
      ["weighs?","weight",v=>regMassUnit.test(v)],
      // No axis is stated, so no axis is guessed.
      ["measures?","(?:size|dimension|measurement)",v=>regLengthUnit.test(v)],
    ];
    for(const [verb,field,domain] of verbs)if((x=m("("+verb+")"+adv))&&domain(V))return out([pre+field],[x[1]]);
  }
  if(first&&!R&&(x=m("(prefer|like|love)"+adv)))
    return out(regColours.test(V)?["(?:colour_preference|favourite_colour|preferred_colour|preference)"]:["preference"],[x[1]]);
  if(first&&!R&&(x=m("(am|are)"+adv+"\\s+(?:a|an)")))return out(["(?:occupation|job|role|profession|job_title)"],[x[1]]);
  if(first&&(x=m("(am|are)"+adv))&&/^years old$/u.test(R)&&regYears.test(V))return out(["age"],[x[1],"years old"]);
  // Stated future intent with its own day/time; never a confirmed booking.
  const intent="(?:will|['’]ll|plan to|intend to|am going to|are going to)\\s+(pick up|collect|come by|come|visit|arrive|drop by|stop by)";
  if((first||ownerless)&&(x=new RegExp("^\\s*"+intent+"((?:\\s+(?:on|at)\\s+@)*)(?:\\s+(on|at))?\\s*$","u").exec(rest))&&/^(?:(?:\s*(?:on|at)\s+@)*)$/u.test(R)){
    const noun:Record<string,string>={"pick up":"(?:pickup|pick_up|collection)",collect:"(?:collection|pickup)","come by":"(?:visit|arrival)",come:"(?:visit|arrival)",visit:"visit",arrive:"arrival","drop by":"visit","stop by":"visit"};
    const role=regTimeLiteral(V)?"time":regDayLiteral(V)?"(?:day|date)":null;
    if(!role||(x[3]&&((x[3]==="at")!==(role==="time"))))return invalid();
    return out([noun[x[1]]+"_"+role]);
  }
  return null;
}

function regChinese(left:string,right:string,value:string,inherited:boolean):RegParse|null {
  const V=factEvidenceText(value),R=right.trim();
  const owner=/^(我哋|我地|我們|我们|我|本方)/u.exec(left);
  const plural=!!owner&&owner[1]!=="我";
  let rest=owner?left.slice(owner[0].length):left;
  if(!owner&&!inherited&&!/^(?:總預算|总预算|預算|预算)/u.test(left))return null;
  const ownerEnd=owner?owner[0].length:0;
  const adv="(?:而家|現在|现在|目前|一共|合共|總共|总共|共)?";
  const stripped=rest.replace(new RegExp(adv+"$","u"),"");
  const rel=/(係|是|為|为|有|喺|在|位於|位于|向|朝)$/u.exec(stripped);
  const npEnd=rel?ownerEnd+stripped.length-rel[1].length:ownerEnd;
  // Stated future collection/visit intent: values precede the verb.
  const intentTail=/^(@*)(嚟攞|來拿|来拿|來取|来取|取貨|取货|自取|嚟|到訪|到访)$/u.exec(R.replace(/\s+/gu,""));
  if(intentTail&&(owner||inherited)&&/^(?:(?:預計|预计|打算|會|会|將|将)?@*)$/u.test(rest.replace(/\s+/gu,""))){
    const noun=/攞|拿|取/u.test(intentTail[2])?"(?:pickup|pick_up|collection)":"(?:visit|arrival)";
    const role=regDayLiteral(V)?"(?:day|date)":regTimeLiteral(V)?"time":null;
    return {keys:role?[noun+"_"+role]:[],ownerEnd,npEnd:ownerEnd};
  }
  if(!rel)return null;
  const np=stripped.slice(0,stripped.length-rel[1].length)
    .replace(/^(?:嘅|的)/u,"").replace(/^(?:間|架|隻|只|個|个|部|張|张|條|条|對|对|件|位|台|把|輛|辆|棟|栋|層|层|班)/u,"");
  // np = head(嘅|的)?field — both through the bounded lexicon only.
  const parts=np?np.split(/嘅|的/u).filter(Boolean):[];
  const alts:string[][]=[];
  for(const part of parts){
    if(/^(?:總預算|总预算)$/u.test(part)){if(!regMoney.test(V))return null;alts.push(["budget","total_budget"]);continue;}
    if(/^(?:預算上限|预算上限|最高預算|最高预算)$/u.test(part)){if(!regMoney.test(V))return null;alts.push([regBudgetBound]);continue;}
    if(/^(?:預算|预算)$/u.test(part)&&!regMoney.test(V))return null;
    const a=regZhNouns[part];if(!a)return null;alts.push(a);
  }
  if(parts.length>2)return null;
  const heads=alts.reduce<string[]>((acc,a)=>acc.length?acc.flatMap(p=>a.map(q=>p+"_"+q)):[...a],[]);
  const H=heads.length?"(?:"+heads.join("|")+")":"",pre=H?H+"_":"";
  if(/^(?:係|是|為|为)$/u.test(rel[1])){
    if(!parts.length)return null;
    const tail=/^(材質|材质|物料|質地|质地|款式|款|型號|型号|類型|类型|顏色|颜色|色)?$/u.exec(R);
    if(!tail)return null;
    const keys:string[]=[];
    if(/^(?:材質|材质|物料|質地|质地)$/u.test(tail[1]??"")){if(regMaterials.test(V))keys.push(pre+"(?:material|fabric)");}
    else if(/^(?:款式|款|型號|型号|類型|类型)$/u.test(tail[1]??"")||/(?:款|型|式)$/u.test(V))keys.push(pre+"(?:type|style|model|kind)");
    else if(/^(?:顏色|颜色|色)$/u.test(tail[1]??"")){if(regColours.test(V))keys.push(pre+"colour");}
    else {
      keys.push(H);
      if(regColours.test(V))keys.push(pre+"colour");
      if(regMaterials.test(V))keys.push(pre+"(?:material|fabric)");
    }
    return keys.length?{keys,ownerEnd,npEnd}:null;
  }
  if(/^(?:喺|在|位於|位于)$/u.test(rel[1])){
    if(!parts.length||R)return null;
    return {keys:[pre+(regFloor.test(V)?"(?:floor|level)":"(?:location|address|area|place|site|district)")],ownerEnd,npEnd};
  }
  if(/^(?:向|朝)$/u.test(rel[1])){
    if(!parts.length||!/^(?:東|东|南|西|北|東南|东南|東北|东北|西南|西北)?$/u.test(R)&&R)return null;
    return /^(?:東|东|南|西|北|東南|东南|東北|东北|西南|西北)(?:面|邊|边|方)?$/u.test(V)?{keys:[pre+"(?:aspect|orientation|facing|direction)"],ownerEnd,npEnd}:null;
  }
  if(rel[1]==="有"){
    const noun=/^(?:個|个|位|名)?(人|位|嘉賓|嘉宾|賓客|宾客|客人|參加者|参加者|出席者|學生|学生|成員|成员|員工|员工|同事|義工|义工|小朋友|大人)?$/u.exec(R);
    if(!noun||(!noun[1]&&!/^(?:個|个|位|名)$/u.test(R))||!owner)return null;
    if(!regInt.test(V))return {keys:[],ownerEnd,npEnd};
    const n=regZhPeople[noun[1]??"人"]??"person";
    const keys=[pre+n+"_(?:count|number|total)",pre+"number_of_"+n,pre+n];
    if(!parts.length&&plural&&n==="person")keys.push(regSelfGroup);
    if(parts.length===1&&/^(?:person|member|participant|attendee|student|staff|volunteer)$/u.test(n)&&alts[0].some(a=>/^(?:team|group|class|party)$/u.test(a)))keys.push(H+"_(?:size|count|headcount)");
    return {keys,ownerEnd,npEnd};
  }
  return null;
}

/** Registry proof of ONE fact from its own bound spans. `all` are every valid
 * binding of the same frame; siblings only supply value placeholders and the
 * final clause-coverage check, never a value, owner or relation. */
export type RegistryFactVerdict="PROVEN"|"MISMATCH"|"EXCLUDED"|"INCOMPLETE"|"QUALIFIED"|"DECLINED"|"UNKNOWN";
/** One authoritative semantic verdict per fact, shared by the evidence and the
 * no-evidence route.
 * PROVEN     the registry derives exactly this key, owner chain, typed value.
 * MISMATCH   the relation is understood and contradicts the key, the roles or
 *            the typed value domain. Never admitted by any route.
 * EXCLUDED   protected meaning/key, negated, former, hypothetical or second
 *            person. Never admitted by any route.
 * INCOMPLETE a coordinated part of the clause carries no proved fact (a
 *            possible omitted action). Never admitted, never separated.
 * QUALIFIED  an operator/scope with no approved value representation. Never
 *            admitted; may be positively separated.
 * DECLINED   wording the registry does not model (not first-person-initial,
 *            question/request/concession). Only an original key-aware proof
 *            may admit it; never separated.
 * UNKNOWN    affirmative customer-owned text outside the registry. Only an
 *            original key-aware proof may admit it; may be positively separated. */
export function registryFactRelation(
  rawSource:string,key:string,binding:BoundCustomerFactEvidence,all:readonly BoundCustomerFactEvidence[],
):RegistryFactVerdict {
  if(typeof rawSource!=="string"||rawSource.length>6000||!binding||!Array.isArray(all)||!all.includes(binding))return "EXCLUDED";
  const proposal=normalizeCustomerFactEvidence(binding.proposal);
  if(!proposal||proposal.status!=="current")return "EXCLUDED";
  const source=factEvidenceText(rawSource),c=binding.clause;
  const siblings=all.filter(x=>x.clause.start===c.start&&x.clause.end===c.end);
  if(siblings.some(x=>normalizeCustomerFactEvidence(x.proposal)?.status!=="current"))return "EXCLUDED";
  const cut=(s:FactEvidenceSpan):[number,number]=>[s.start-c.start,s.end-c.start];
  return registryRelationCore(source.slice(c.start,c.end),key,siblings.map(x=>cut(x.value)),siblings.indexOf(binding),
    {subject:binding.subject?cut(binding.subject):null,predicate:cut(binding.predicate)});
}

/** G4: the same server-owned relation contract applied to a clause whose value
 * spans the server allocated itself (a frame that carries no evidence). The
 * server parses every role, so nothing here is taken from a model label. */
export function registryClauseRelation(
  clause:string,key:string,values:ReadonlyArray<readonly [number,number]>,self:number,
):RegistryFactVerdict {
  if(typeof clause!=="string"||!clause||clause.length>1600||!Array.isArray(values)||!values.length||values.length>16||
    !Number.isInteger(self)||self<0||self>=values.length||
    values.some(([a,b])=>!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>clause.length))return "EXCLUDED";
  return registryRelationCore(clause,key,values.map(([a,b])=>[a,b] as [number,number]),self,null);
}

// Shared existing coordination splitter: also inspect an unmasked proposed
// value before considering a new source identity.
const regFactClauseSplitter=/\s+(?:and also|and|also|plus)\s+|[,，;；、]|同埋|以及|並且|并且|而且|另外/giu;
function registryRelationCore(
  clause:string,key:string,values:Array<[number,number]>,self:number,
  roles:{subject:[number,number]|null;predicate:[number,number]}|null,
  nameOnly?:{literalKey?:string},
):RegistryFactVerdict {
  if(typeof key!=="string"||!/^[a-z][a-z0-9_]{0,79}$/u.test(key)||self<0)return "EXCLUDED";
  const tokens=key.split("_").filter(Boolean);
  if(tokens.some(t=>CUSTOMER_FACT_PROTECTED_KEY_TOKENS.includes(t)||["__proto__","prototype","constructor"].includes(t)))return "EXCLUDED";
  if(regProtectedSource.test(clause)||regScopeEn.test(clause)||regScopeZh.test(clause))return "EXCLUDED";
  if(!/^\s*(?:(?:my|our|i|we)\b|我哋|我地|我們|我们|我|本方)/iu.test(clause)||
    regDeclineEn.test(clause)||regDeclineZh.test(clause))return "DECLINED";
  if(regQualifier.test(clause))return "QUALIFIED";
  // No two facts may claim overlapping value text; each value is its own slot.
  for(const a of values)for(const b of values)if(a!==b&&a[0]<b[1]&&b[0]<a[1])return "EXCLUDED";
  // Mask values, then split coordination. A value is never split or borrowed.
  const chars=clause.split("");
  for(const [a,b] of values)for(let i=a;i<b;i++)chars[i]=i===a?"\u0001":"\u0002";
  const masked=chars.join("");
  const bounds:Array<[number,number]>=[];let at=0;
  for(const m of masked.matchAll(regFactClauseSplitter)){bounds.push([at,m.index!]);at=m.index!+m[0].length;}
  bounds.push([at,masked.length]);
  const [vs,ve]=values[self];
  let mine:[number,number]|null=null,inherited=false,firstOwner=false;
  for(const [a,b] of bounds){
    const text=masked.slice(a,b).replace(/[.!！。\s]+$/u,"");
    if(!text.trim())continue;
    // Final completeness: every conjunct carries at least one bound value.
    if(!text.includes("\u0001"))return "INCOMPLETE";
    const owned=/^\s*(?:(?:my|our|i|we)\b|我哋|我地|我們|我们|我|本方)/iu.test(text);
    if(vs>=a&&ve<=b){mine=[a,b];inherited=firstOwner&&!owned;}
    if(owned)firstOwner=true;
  }
  if(!mine)return "EXCLUDED";
  const lead=masked.slice(mine[0],vs).length-masked.slice(mine[0],vs).trimStart().length;
  const start=mine[0]+lead;
  const hole=(s:string)=>s.replace(/\u0001\u0002*/gu,"@");
  const left=hole(masked.slice(start,vs)),right=hole(masked.slice(ve,mine[1]).replace(/[.!！。\s]+$/u,""));
  if(/@/u.test(left+right)&&!/(?:pick|collect|come|visit|arrive|drop|stop|攞|拿|取|嚟|到)/iu.test(left+right))return "MISMATCH";
  const zh=/[\p{Script=Han}]/u.test(left+right);
  const value=clause.slice(vs,ve);
  const parsed=zh?regChinese(left,right,value,inherited):regEnglish(left,right,value,inherited);
  if(!parsed)return "UNKNOWN";
  // Understood relation whose literal is outside the typed domain.
  if(!parsed.keys.length)return "MISMATCH";
  const canonical=tokens.map(regSing).join("_");
  const nameMismatch=!parsed.keys.some(k=>k&&new RegExp("^(?:"+k+")$","u").test(canonical));
  if(nameMismatch&&!nameOnly)return "MISMATCH";
  if(!roles)return nameMismatch?"MISMATCH":"PROVEN";
  // The server has parsed and consumed every token of this conjunct (owner,
  // owned noun phrase, relation, value, tail), so completeness and qualifiers
  // are proved by that parse and never by the model's spans. The model's role
  // quotes must then be exactly roles of this relation: the subject is the
  // owner side from its first token, the predicate lies wholly inside this
  // relation's own non-owner, non-value text, and no role overlaps another.
  // A single contiguous predicate quote is therefore sufficient for
  // discontinuous relations (has ... guests): either segment identifies it.
  const boundary=(i:number)=>i<=0||i>=clause.length||/[\s,，.。;；:：!！'’]/u.test(clause[i])||
    /[\s,，.。;；:：!！]/u.test(clause[i-1])||/[\p{Script=Han}]/u.test(clause[i-1]+clause[i]);
  const ownerEnd=start+parsed.ownerEnd,npEnd=start+parsed.npEnd;
  let subjectEnd=ownerEnd;
  if(roles.subject){
    const [ss,se]=roles.subject;
    if(ss!==start||se>npEnd||se>vs||(parsed.ownerEnd>0&&se<ownerEnd)||!boundary(se))return "MISMATCH";
    subjectEnd=se;
  } else if(!inherited)return "MISMATCH";
  const [ps,pe]=roles.predicate;
  // No role may borrow a sibling fact's value text.
  if(values.some(([a,b],i)=>i!==self&&((ps<b&&a<pe)||(start<b&&a<subjectEnd))))return "MISMATCH";
  const leftSide=ps>=subjectEnd&&pe<=vs,rightSide=ps>=ve&&pe<=mine[1];
  if((!leftSide&&!rightSide)||!boundary(ps)||!boundary(pe))return "MISMATCH";
  const text=clause.slice(ps,pe).replace(/\b(?:the|a|an|exactly|currently|now|in total)\b/giu," ")
    .replace(/嘅|的|而家|現在|现在|目前|一共|合共|總共|总共/gu," ").replace(/[\s,，.。;；:：!！]+/gu,"");
  if(!text)return "MISMATCH";
  if(nameMismatch){
    // This witness is available only after the unchanged structural/role
    // checks above. No typed-value or role contradiction can produce it.
    // Intersect registry patterns with the ONE complete literal owned NP,
    // not with aliases inferred from the value (e.g. a material word).
    if(nameOnly&&!zh&&roles.subject?.[0]===start&&roles.subject[1]===npEnd){
      const subject=clause.slice(start,npEnd);
      const owner=/^(?:my|our)\s+/iu.exec(subject);
      const words=owner?subject.slice(owner[0].length).trim().split(/\s+/u):[];
      if(words.length&&words.every(w=>/^[a-z][a-z-]*(?:['’]s)?$/iu.test(w))){
        const literal=words.map(regSing).join("_");
        if(/^[a-z][a-z0-9_]{0,79}$/u.test(literal)&&!customerFactKeyProtected(literal)&&
          parsed.keys.filter(k=>k&&new RegExp("^(?:"+k+")$","u").test(literal)).length===1)
          nameOnly.literalKey=literal;
      }
    }
    return "MISMATCH";
  }
  return "PROVEN";
}
export function proveRegistryFactRelation(
  rawSource:string,key:string,binding:BoundCustomerFactEvidence,all:readonly BoundCustomerFactEvidence[],
):boolean {
  return registryFactRelation(rawSource,key,binding,all)==="PROVEN";
}

/** Key grounding for the original shape catalogue's relations that never read
 * the proposed key (first-person / owned-noun / value-only shapes). Every key
 * token must be supported by this clause: literally present (owner noun or
 * value word; zh through the bounded lexicon), or a relation-neutral
 * classifier. A key that names something the clause does not say is not
 * grounded and is never stored. */
const regNeutralKeyTokens=/^(?:type|kind|category|source|usage|use|supply|preference|preferred|habit|current)$/u;
const regContextKeyTokens=/^(?:occasion|context|purpose|background)$/u;
const regZhValueTokens:Record<string,string[]>={"水":["water"],"電":["electric","electricity","power"],"电":["electric","electricity","power"],
  "氣":["gas"],"气":["gas"],"屋企":["home","house","household"],"家中":["home","house","household"],"家裡":["home","house","household"],"家里":["home","house","household"],"住所":["home","residence"]};
export function customerFactKeyGrounded(key:string,clause:string):boolean {
  if(typeof key!=="string"||typeof clause!=="string"||!/^[a-z][a-z0-9_]{0,79}$/u.test(key)||customerFactKeyProtected(key))return false;
  const text=factEvidenceText(clause).toLowerCase();
  const literal=new Set<string>((text.match(/[a-z][a-z-]*/gu)??[]).map(regSing));
  // A closed compound of a substance noun names that substance (rainwater).
  for(const word of [...literal])if(/^(?:rain|ground|sea|fresh|salt|tap|spring|drinking)water$/u.test(word))literal.add("water");
  for(const [zh,tokens] of [...Object.entries(regZhNouns),...Object.entries(regZhValueTokens)])
    if(text.includes(zh))for(const t of tokens)for(const part of t.split("_"))literal.add(regSing(part));
  const tokens=key.split("_").filter(Boolean).map(regSing);
  if(tokens.every(t=>regContextKeyTokens.test(t)))return true;
  return tokens.every(t=>literal.has(t)||regNeutralKeyTokens.test(t))&&tokens.some(t=>literal.has(t));
}

/** G2: an opaque source-literal key is a label, not a semantic translation.
 * Shape alone is never admission; the actual source and complete roles must
 * also be proved. Preserve the whole owner/field spelling; no alias/hash. */
export function literalCustomerFactIdentityParts(key:string):{owner:string;field:string}|null {
  if(typeof key!=="string"||key.length>64||factEvidenceText(key)!==key||! /^\p{Script=Han}+$/u.test(key))return null;
  const m=/^(我哋|我地|我們|我们|我|本方)(?:嘅|的)?/u.exec(key);
  if(!m)return null;
  const field=key.slice(m[0].length);
  if(field.length<2||/[嘅的]/u.test(field))return null;
  return {owner:m[1],field};
}

/** Reuse the registry's owner and field vocabulary only as boundaries, never
 * translate an unknown subject. A complete opaque nominal label is retained.
 * Standard Unicode word segmentation limits ambiguous unmarked owner chains;
 * no new business noun/phrase table is introduced. */
function literalOwnedFieldSubject(subject:string):boolean {
  const parts=literalCustomerFactIdentityParts(subject);
  if(!parts)return false;
  // An explicit possessive boundary is mandatory for every new opaque
  // field. No report/speech vocabulary is added; known registry vetoes remain.
  const explicit=subject.slice(parts.owner.length).startsWith("嘅")||subject.slice(parts.owner.length).startsWith("的");
  if(!explicit)return false;
  const suffixes=Object.keys(regZhNouns).filter(label=>parts.field.endsWith(label)&&parts.field.length>label.length)
    .sort((a,b)=>b.length-a.length);
  if(!suffixes.length)return false;
  const suffix=suffixes[0],opaque=parts.field.slice(0,-suffix.length);
  // No empty qualifier, partial Han word, or another recognized owner noun
  // may be used to turn a third-party/ambiguous chain into a new identity.
  if(opaque.length<2)return false;
  let atoms:string[];
  try{atoms=Array.from(new Intl.Segmenter("zh",{granularity:"word"}).segment(opaque),x=>x.segment);}
  catch{return false;}
  if(!atoms.length||atoms.join("")!==opaque||atoms.some(w=>! /^\p{Script=Han}+$/u.test(w)||Object.hasOwn(regZhNouns,w)))return false;
  return true;
}
type DirectFactClauseVeto=(fragment:string)=>boolean;
/** A new identity must not absorb a second action or quantity. Reuse the
 * existing source clause grammar (not the proposed Reading's partition).
 * Calendar numerals need an independent, bounded nonquantity proof. */
function directFactLiteralSafe(literal:string,identity:string,clauseVeto:DirectFactClauseVeto):boolean {
  if(!literal||literal.length>500||/[.!?。！？]/u.test(literal)||
    Array.from(literal.matchAll(regFactClauseSplitter)).length!==0)return false;
  let atoms:Array<{segment:string;index:number}>;
  try{atoms=Array.from(new Intl.Segmenter("zh",{granularity:"word"}).segment(literal))
    .filter(s=>s.isWordLike).map(s=>({segment:s.segment,index:s.index}));}
  catch{return false;}
  if(!atoms.length)return false;
  if(clauseVeto(literal)||atoms.some(s=>clauseVeto(literal.slice(s.index))||clauseVeto(s.segment)))return false;
  // A complete typed colour plus an unrepresented residual is ambiguous.
  if(!regColours.test(literal)&&atoms.some(s=>s.index>0&&regColours.test(literal.slice(0,s.index).trimEnd())))return false;
  // Cover both complete value and word spans so a declined numeric scan
  // does not turn malformed/embedded numerals into opaque text.
  const numbers=new Map<string,{value:number;text:string;start:number;end:number}>();
  const add=(part:string,offset:number)=>{for(const token of literalCommerceNumberTokens(part)){
    const t={...token,start:offset+token.start,end:offset+token.end};
    numbers.set(t.start+":"+t.end,t);
  }};
  add(literal,0);for(const s of atoms)add(s.segment,s.index);
  const numeric=[...numbers.values()];
  if(!numeric.length)return !/\p{N}/u.test(literal);
  if(regDayLiteral(literal)||regTimeLiteral(literal))return true;
  // A valid leading calendar month can qualify the SAME known nominal
  // field. Do not infer a quantity/duration or allow another numeral.
  if(numeric.length!==1)return false;
  const t=numeric[0],parts=literalCustomerFactIdentityParts(identity);
  if(!parts||t.start!==0||regZhNumber(t.text)!==t.value||
    !Number.isInteger(t.value)||t.value<1||t.value>12||literal[t.end]!=="月")return false;
  const tail=literal.slice(t.end+1);
  const field=Object.keys(regZhNouns).filter(label=>parts.field.endsWith(label))
    .sort((a,b)=>b.length-a.length)[0];
  return !!field&&tail.startsWith(field)&&!/\p{N}/u.test(tail);
}
function directFactSourceSafe(text:string):boolean {
  return !!text&&text.length<=1600&&!/["“”「」『』«»\u0000-\u001f]/u.test(text)&&
    !regProtectedSource.test(text)&&!regScopeEn.test(text)&&!regScopeZh.test(text)&&
    !regDeclineEn.test(text)&&!regDeclineZh.test(text)&&!regQualifier.test(text);
}
/** Re-prove a previously committed literal field from its actual Visitor
 * source, not from a model-provided key or a Memory-only value. */
export function sourceLiteralCustomerFactRecordMatches(raw:string,key:string,value:unknown,clauseVeto:DirectFactClauseVeto):boolean {
  if(typeof raw!=="string"||typeof value!=="string"||!value||value.length>500||!literalOwnedFieldSubject(key))return false;
  const source=factEvidenceText(raw),literal=factEvidenceText(value);
  if(!directFactLiteralSafe(literal,key,clauseVeto)||!directFactSourceSafe(source))return false;
  const core=source.replace(/[.!！。]+$/u,"").trimEnd();
  if(!core.startsWith(key)||!core.endsWith(literal)||core.length<=key.length+literal.length)return false;
  const relation=core.slice(key.length,core.length-literal.length).trim();
  return /^(?:係|是|為|为)$/u.test(relation);
}
/** Validate the prior exact source for a repaired ASCII identity. The
 * current source must have the full owned noun, one value span, no residual,
 * and its literal normalized NP must equal the key. */
export function sourceCanonicalCustomerFactRecordMatches(raw:string,key:string,value:unknown,clauseVeto:DirectFactClauseVeto):boolean {
  if(typeof raw!=="string"||typeof value!=="string"||!directFactLiteralSafe(factEvidenceText(value),key,clauseVeto)||
     !/^[a-z][a-z0-9_]{0,79}$/u.test(key)||customerFactKeyProtected(key))return false;
  const source=factEvidenceText(raw),literal=factEvidenceText(value);
  if(!directFactSourceSafe(source))return false;
  const core=source.replace(/[.!！。]+$/u,"").trimEnd();
  if(!core.endsWith(literal)||core.length<=literal.length)return false;
  const at=core.length-literal.length,head=core.slice(0,at);
  const parsed=/^(my|our)\s+([a-z][a-z-]*(?:['’]s)?(?:\s+[a-z][a-z-]*(?:['’]s)?)*)\s+(is|are)\s+$/iu.exec(head);
  if(!parsed||parsed[2].toLowerCase().split(/\s+/u).map(regSing).join("_")!==key)return false;
  return registryRelationCore(source,key,[[at,at+literal.length]],0,null)==="PROVEN";
}

/** A new identity is considered only for a single complete bound assertion.
 * Every role is anchored both to normalized and exact original source. */
function directBoundCustomerFact(raw:string,b:BoundCustomerFactEvidence,value:unknown,clauseVeto:DirectFactClauseVeto):{clause:string;subject:string;predicate:string;literal:string}|null {
  if(typeof value!=="string"||!value||value.length>500||!b.subject||b.proposal.status!=="current")return null;
  const source=factEvidenceText(raw),literal=factEvidenceText(value),c=b.clause,s=b.subject,p=b.predicate,v=b.value;
  const span=(x:FactEvidenceSpan,quote:string)=>x.start>=0&&x.end>x.start&&x.end<=source.length&&
    x.raw_start>=0&&x.raw_end>x.raw_start&&x.raw_end<=raw.length&&
    source.slice(x.start,x.end)===factEvidenceText(quote)&&
    factEvidenceText(raw.slice(x.raw_start,x.raw_end))===source.slice(x.start,x.end);
  if(!directFactLiteralSafe(literal,b.proposal.subject_quote,clauseVeto)||!span(c,b.proposal.source_quote)||!span(s,b.proposal.subject_quote)||!span(p,b.proposal.predicate_quote)||
     !span(v,b.proposal.value_quote)||source.slice(v.start,v.end)!==literal||
     c.start!==0||s.start!==c.start||s.end>p.start||p.end>v.start||v.end>c.end||
     source.slice(s.end,p.start).trim()||source.slice(p.end,v.start).trim()||
     source.slice(v.end).replace(/[\s.!！。]+/gu,"")||!directFactSourceSafe(source))return null;
  return {clause:source.slice(c.start,c.end),subject:source.slice(s.start,s.end),predicate:source.slice(p.start,p.end),literal};
}
/** Single authority for a previously unproved standalone fact's identity.
 * Existing admitted keys are untouched. Raw non-ASCII model keys cannot enter
 * either route. New identities are never used as evidence labels on the wire. */
export function resolveBoundCustomerFactIdentity(raw:string,key:string,value:unknown,b:BoundCustomerFactEvidence,all:readonly BoundCustomerFactEvidence[],clauseVeto:DirectFactClauseVeto):string|null {
  if(typeof key!=="string"||!/^[a-z][a-z0-9_]{0,79}$/iu.test(key)||customerFactKeyProtected(key))return null;
  if(verifyBoundCustomerFactEvidenceRoles(raw,key,b,all))return key;
  if(all.length!==1||all[0]!==b)return null;
  const exact=directBoundCustomerFact(raw,b,value,clauseVeto);
  if(!exact)return null;
  const verdict=registryFactRelation(raw,key,b,all);
  if(verdict==="MISMATCH"&&!/[\p{Script=Han}]/u.test(exact.subject)&&/^(?:is|are)$/iu.test(exact.predicate)){
    const witness:{literalKey?:string}={};
    const c=b.clause,s=b.subject!;
    const cut=(x:FactEvidenceSpan):[number,number]=>[x.start-c.start,x.end-c.start];
    registryRelationCore(exact.clause,key,[cut(b.value)],0,{subject:cut(s),predicate:cut(b.predicate)},witness);
    return witness.literalKey??null;
  }
  if((verdict==="UNKNOWN"||verdict==="DECLINED")&&/^(?:係|是|為|为)$/u.test(exact.predicate)&&
    sourceLiteralCustomerFactRecordMatches(raw,exact.subject,value,clauseVeto))return exact.subject;
  return null;
}

/** Interpreter-side guidance generated from the same registry (no duplicate table). */
export const CUSTOMER_FACT_REGISTRY_KEY_GUIDANCE =
  "customer_facts keys are snake_case and are composed only from words the customer actually used: "+
  "<owned noun>[_<owned noun>]_<field>. Keep every possessor in the key (my daughter's school -> daughter_school_...). "+
  "Fields: type|kind|model|style (X is a Y), colour, material, floor, location|address|area, aspect, duration, capacity, "+
  "weight, width|height|length|depth|age, <noun>_count / number_of_<noun> / group_size|party_size|headcount, budget, "+
  "budget_limit|budget_cap|spend_ceiling (stated upper bound), preference|favourite_colour, occupation, "+
  "pickup|collection|visit|arrival + _day|_date|_time. Never emit a customer fact for an order, invoice, balance, payment, "+
  "refund, booking, delivery status, price, stock or policy. An approximate, bounded, former, negated or hypothetical "+
  "statement is reported with its true status and is not a current exact fact.";
