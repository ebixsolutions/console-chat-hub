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
  if (frame.operation !== "ADD_ITEM" || typeof rawSource !== "string" || !rawSource ||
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
):boolean {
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
  const q = factEvidenceText(text).replace(/^[,，;；.!！。\s]+|[,，;；.!！。\s]+$/gu, "");
  return /^(?:(?:many |much )?thanks(?: (?:very much|so much|a lot|for your help|again))?|thank you(?: (?:very much|so much|for your help|again))?|much appreciated|cheers|good (?:morning|afternoon|evening)|hello|hi|hey)$/iu.test(q) ||
    /^(?:你好|您好|哈囉|哈啰|嗨|早晨|早上好|午安|晚安|多謝(?:晒|你|你哋|幫忙|帮忙)?|謝謝(?:你|幫忙)?|谢谢(?:你|帮忙)?|唔該(?:晒|你)?|感謝(?:你|幫忙)?|感谢(?:你|帮忙)?)$/u.test(q);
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
    [/^(?:party_size|group_size|headcount|guest_count|participant_count|attendee_count|people_count|number_of_guests)$/u,
      ["party size","group size","headcount","guests","participants","attendees","people","persons","人","位","嘉賓","嘉宾","賓客","宾客","參加者","参加者"]],
    [/^(?:budget|budget_limit|maximum_budget|max_budget)$/u,["budget","budget limit","maximum budget","預算","预算"]],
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
