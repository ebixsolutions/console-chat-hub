import { sourceBoundPoliteQuote, sourceBoundPureRelativeEnvelope, sourceBoundInitialQuantityCompletionScope } from "./commerce-state-authority.ts";
import {resolveSourceOwnedSubject} from "./commerce-subject-resolution.ts";
import type {
  CommerceEntity,
  CommerceQuantityEvidence,
  CommerceQuantityToken,
  CommerceProvenance,
  ConversationCommerceState,
} from "./commerce-state-contract.ts";
import {knownCommerceQuantity,literalCommerceQuantityTokens,verifyCommerceQuantityEvidence,commerceQuantityHasExplicitSign,literalCommerceNumberTokens,literalInheritedUnitDeltaTokens,isLiteralCommerceQuantityValue} from "./commerce-state-contract.ts";
import type {
  CommerceStateEvent,
  CommerceTurnEntityHint,
} from "./commerce-state-reducer.ts";
import type {
  CommerceSemanticEntity,
  CommerceSemanticFrame,
} from "./commerce-semantic-frame.ts";
import { mergeDecisionContext, type DecisionValue } from "./bounded-decision-context.ts";

export interface ReadingQuantityInput {
  company_id:string;conversation_id:string;source_message_id:string;text:string;
  occurred_at?:string|null;semantic_frame?:CommerceSemanticFrame|null;
  history?:Array<{id?:string|null;role?:string|null;content?:unknown}>;
}
export interface ReadingQuantityBinding {
  proposed:CommerceSemanticEntity;entity_id:string;previous:CommerceEntity|null;
  token:CommerceQuantityToken|null;quantity:number|null;unit:string|null;
  evidence:CommerceQuantityEvidence|null;
}
export type ReadingQuantityResult={valid:true;bindings:ReadingQuantityBinding[]}|{valid:false;reason:string};

function quantitySubjectLabels(entity:CommerceEntity):string[]{
  return [...new Set([entity.attributes.product_name,entity.model,entity.attributes.sku,
    ...(Array.isArray(entity.attributes.customer_subject_aliases)?entity.attributes.customer_subject_aliases:[])]
    .filter((v):v is string=>typeof v==='string'&&Boolean(v.trim())).map(v=>clean(v).toLowerCase()))];
}
function quantityLabelSpans(text:string,label:string):Array<{start:number;end:number}>{
  const needle=clean(label).toLowerCase(),source=text.normalize('NFKC').toLowerCase();if(!needle)return[];
  const out:Array<{start:number;end:number}>=[];let at=source.indexOf(needle);
  while(at>=0){const end=at+needle.length;
    if(!(/^[A-Za-z0-9]/.test(needle)&&/[A-Za-z0-9]$/.test(source.slice(0,at)))&&
       !(/[A-Za-z0-9]$/.test(needle)&&/^[A-Za-z0-9]/.test(source.slice(end))))out.push({start:at,end});
    at=source.indexOf(needle,at+1);
  }return out;
}
export interface ReadingFactToken {
  value:number;marker:string;start:number;end:number;text:string;
}

/** Allocate complete, independently supported occurrences. Matching is on
 * normalized units; offsets and consumed text always refer to the raw source. */
export function readingFactTokenOwnership(text:string,frame:CommerceSemanticFrame,bindings:ReadingQuantityBinding[]):ReadingFactToken[]|null{
  const items=bindings.filter(b=>b.token!==null),values=new Set(items.map(b=>Math.abs(b.proposed.quantity!)));
  const claims:Array<{value:number;unit:string|null}>=[];
  const norm=(v:string)=>v.normalize("NFKC").trim().toLowerCase();
  const overlap=(a:{start:number;end:number},b:{start:number;end:number})=>a.start<b.end&&a.end>b.start;
  const compoundContinuation=(next:string)=>/^(?:\/|-|'|\^)(?=\s*[\p{L}\p{N}\p{M}_])/u.test(next);
  type NumberToken=ReturnType<typeof literalCommerceNumberTokens>[number];
  const moneyPrefix=(source:string,token:NumberToken):ReadingFactToken|null=>{
    const prefix=source.slice(0,token.start).match(/([^\s])\s*$/u);
    if(!prefix||!/^[\$€£¥]$/u.test(norm(prefix[1])))return null;
    const start=token.start-prefix[0].length;
    return{value:token.value,marker:norm(prefix[1]),start,end:token.end,text:source.slice(start,token.end)};
  };
  // A scalar "2 adults" or "兩位" supplies its own literal unit. A bare
  // number, or a sentence with no complete scalar representation, does not.
  function scalarUnit(value:string,token:NumberToken,tokens:NumberToken[]):string|null{
    if(tokens.length!==1)return null;
    const money=moneyPrefix(value,token);
    if(money&&money.start===0&&money.end===value.trimEnd().length)return money.marker;
    if(value.slice(0,token.start).trim())return null;
    const suffix=value.slice(token.end).trim();
    return suffix&&suffix.length<=64&&/^[\p{L}\p{M}][\p{L}\p{M}\p{N} '/-]*$/u.test(suffix.normalize('NFKC'))?norm(suffix):null;
  }
  function walk(value:unknown,unit:string|null=null):void{
    if(typeof value==='number'&&values.has(Math.abs(value)))claims.push({value,unit});
    else if(typeof value==='string'){
      const tokens=literalCommerceNumberTokens(value);
      for(const t of tokens)if(values.has(Math.abs(t.value)))claims.push({value:t.value,unit:unit??scalarUnit(value,t,tokens)});
    }else if(Array.isArray(value))value.forEach(v=>walk(v,unit));
    else if(value&&typeof value==='object'){
      const object=value as Record<string,unknown>,ownUnit=typeof object.unit==='string'?norm(object.unit):unit;
      for(const [key,v]of Object.entries(object))if(key!=='unit')walk(v,ownUnit);
    }
  }
  for(const fact of frame.customer_facts??[])walk(fact.value);
  if(!claims.length)return[];if(claims.length>64)return null;
  const numbers=literalCommerceNumberTokens(text);
  const limitFor=(token:NumberToken)=>Math.min(text.length,token.end+256,...numbers.filter(n=>n.start>token.start).map(n=>n.start));
  function make(token:NumberToken,marker:string,end:number):ReadingFactToken|null{
    const candidate={value:token.value,marker,start:token.start,end,text:text.slice(token.start,end)};
    if(numbers.some(other=>other!==token&&overlap(other,candidate)))return null;
    return candidate;
  }
  function typed(token:NumberToken,unit:string):ReadingFactToken|null{
    if(!unit||unit.length>64)return null;
    const money=moneyPrefix(text,token);if(money)return money.marker===unit?money:null;
    const start=token.end+(text.slice(token.end).match(/^\s*/u)?.[0].length??0),limit=limitFor(token);
    // Increment raw code-point boundaries, never normalized string indices.
    // This also handles NFKC expansion and combining sequences without
    // swallowing a later character or a second numeric occurrence.
    for(let end=start;end<limit;){
      end+=(text.codePointAt(end)??0)>0xffff?2:1;
      if(end>limit)break;
      const written=text.slice(start,end).normalize('NFKC').toLowerCase();
      if(written!==unit)continue;
      const next=text.slice(end).normalize('NFKC');
      const last=Array.from(unit).at(-1)!;
      const wordUnit=/^[\p{L}\p{N}_]$/u.test(last)&&!/^\p{Script=Han}$/u.test(last);
      const continuation=/^[\p{L}\p{N}\p{M}_]/u.test(next)&&!/^\p{Script=Han}/u.test(next);
      if(/^\p{M}/u.test(next)||wordUnit&&continuation||compoundContinuation(next))continue;
      return make(token,unit,end);
    }return null;
  }
  function bare(token:NumberToken):ReadingFactToken|null{
    const money=moneyPrefix(text,token);if(money)return money;
    const start=token.end+(text.slice(token.end).match(/^\s*/u)?.[0].length??0),limit=limitFor(token);
    const point=(at:number)=>text.slice(at,at+((text.codePointAt(at)??0)>0xffff?2:1));
    const word=(value:string,first:boolean)=>new RegExp(first?'^(?:(?!\\p{Script=Han})[\\p{L}\\p{M}])+$':'^(?:(?!\\p{Script=Han})[\\p{L}\\p{M}\\p{N}])+$','u').test(value);
    const first=point(start).normalize('NFKC');let end=start;
    if(word(first,true)){
      // Consume the complete normalized alphabetic/alphanumeric marker,
      // including compatibility glyphs, at raw code-point boundaries.
      while(end<limit){const raw=point(end);if(!word(raw.normalize('NFKC'),false))break;end+=raw.length;}
    }else if(/^[\p{Script=Han}\p{M}]+$/u.test(first)){
      while(end<limit){const raw=point(end);if(!/^[\p{Script=Han}\p{M}]+$/u.test(raw.normalize('NFKC')))break;end+=raw.length;}
    }else{
      const suffix=text.slice(start).match(/^([/.:：-])(?=\s*[0-9０-９])/u);
      if(suffix)end=start+suffix[0].length;
    }
    if(end<=start||end>limit)return null;
    const marker=norm(text.slice(start,end)),next=text.slice(end).normalize('NFKC');
    if(!marker||marker.length>64)return null;
    // Do not guess an abbreviated Han unit out of sentence text, or take
    // an alphabetic prefix from a longer identifier/measurement.
    if(/\p{Script=Han}/u.test(marker)){
      if(numbers.some(n=>n.start===end)&&Array.from(marker).length!==1)return null;
      if(/^[\p{L}\p{M}\p{N}_]/u.test(next)&&!numbers.some(n=>n.start===end))return null;
    }else if(/^[\p{L}\p{M}\p{N}_]/u.test(next)&&!/^\p{Script=Han}/u.test(next))return null;
    if(/^\p{M}/u.test(next)||compoundContinuation(next))return null;
    return make(token,marker,end);
  }

  const options=claims.map(claim=>numbers.filter(t=>t.value===claim.value).map(t=>claim.unit!==null?typed(t,claim.unit):bare(t))
    .filter((t):t is ReadingFactToken=>t!==null).filter(t=>!items.some(item=>overlap(t,item.token!)||
      Math.abs(item.proposed.quantity!)===Math.abs(t.value)&&norm(item.unit!)===t.marker)));
  if(options.some(o=>!o.length||o.length>32))return null;
  let solutions=0,attempts=0,owned:ReadingFactToken[]=[];const used:ReadingFactToken[]=[];
  function allocate(index:number):void{
    if(solutions>1||++attempts>4096)return;if(index===options.length){solutions++;owned=used.slice();return;}
    for(const token of options[index])if(!used.some(prior=>overlap(prior,token))){used.push(token);allocate(index+1);used.pop();}
  }
  allocate(0);return solutions===1&&attempts<=4096?owned:null;
}

/** Reading owns the proposed association. Verification binds complete literal
 * occurrences, distinct subjects and actual prior refs, never clause adjacency
 * or the relative position of a label and its count. */
/** Owner-approved H1(7), 2026-12-09: closed, veto-only markers.
 * Their absence is NEVER quantity admission. Existing ownership/unit/CAS
 * requirements remain mandatory. */
const QUANTITY_VETO_NEG=/(?:不是|唔係|唔系|不要|不必|唔好|冇|沒有|没有|並非|并非|不需要|唔需要|無需|无需|不得|\b(?:do\s+not|don['’]t|not|no|never)\b)/iu;
const QUANTITY_VETO_ALT=/(?:或者|還是|还是|定係|定系|或|\bor\b)/iu;
const QUANTITY_VETO_COND=/(?:如果|假如|若|\b(?:if|unless)\b)/iu;
const QUANTITY_VETO_QUOTES=new Map<string,string>([['「','」'],['『','』'],['“','”'],['"','"'],['‘','’']]);
type QuantitySourceSpan={start:number;end:number;text:string};

/** Count-owning clause only. Quotes can cross punctuation; conditional
 * antecedents govern a consequent across commas, not other sentences.
 * Adjacent alternative connectors veto rather than authorize a count. */
export function sourceQuantityWriteVeto(source:string,token:QuantitySourceSpan):string|null {
  if(!Number.isSafeInteger(token.start)||!Number.isSafeInteger(token.end)||
    token.start<0||token.end<=token.start||token.end>source.length||
    source.slice(token.start,token.end)!==token.text)return 'UNVERIFIED_SPAN';
  const stack:{start:number;close:string}[]=[],spans:{start:number;end:number}[]=[];
  for(let i=0;i<source.length;i++){
    const c=source[i],top=stack.at(-1);
    if(top&&c===top.close){stack.pop();spans.push({start:top.start,end:i+1});continue;}
    const close=QUANTITY_VETO_QUOTES.get(c);if(close)stack.push({start:i,close});
  }
  for(const open of stack)spans.push({start:open.start,end:source.length});
  if(spans.some(s=>token.start<s.end&&token.end>s.start))return 'QUOTATION';
  const masked=source.split('');for(const s of spans)masked.fill(' ',s.start,s.end);
  const raw=masked.join(''),hard:number[]=[],soft:number[]=[];
  for(let i=0;i<raw.length;i++){
    const c=raw[i],previous=raw[i-1]??'',next=raw[i+1]??'';
    const numeric=/[0-9０-９]/u.test(previous)&&/[0-9０-９]/u.test(next);
    if(/[。；;!?！？\r\n]/u.test(c)||c==='.'&&!numeric&&(!next||/\s/u.test(next)))hard.push(i);
    else if(/[，,、]/u.test(c)&&!numeric)soft.push(i);
  }
  const hs=1+(hard.filter(i=>i<token.start).at(-1)??-1),he=hard.find(i=>i>=token.end)??raw.length;
  const cuts=[hs-1,...soft.filter(i=>i>=hs&&i<he),he];
  const at=cuts.findIndex((p,i)=>i+1<cuts.length&&p<token.start&&cuts[i+1]>=token.end);
  if(at<0)return 'UNVERIFIED_CLAUSE';
  const start=cuts[at]+1,end=cuts[at+1],normalize=(s:string)=>s.normalize('NFKC');
  const clause=normalize(raw.slice(start,end));
  if(QUANTITY_VETO_NEG.test(normalize(raw.slice(start,token.start))))return 'NEGATION';
  if(QUANTITY_VETO_ALT.test(clause))return 'ALTERNATIVE';
  const begins=(re:RegExp,s:string)=>{const t=normalize(s).trimStart(),m=re.exec(t);return !!m&&m.index===0;};
  if(QUANTITY_VETO_COND.test(clause)||
    cuts.slice(0,at).some((p,i)=>begins(QUANTITY_VETO_COND,raw.slice(p+1,cuts[i+1]))))return 'CONDITIONAL';
  if((at>0&&begins(QUANTITY_VETO_ALT,raw.slice(cuts[at-1]+1,cuts[at])))||
    (at+2<cuts.length&&begins(QUANTITY_VETO_ALT,raw.slice(end+1,cuts[at+2]))))return 'ALTERNATIVE';
  return null;
}

/** Compatibility events have no bound span. A marked matching numeral
 * cannot be ignored in favor of another unproved occurrence of its value.
 * Exact Reading bindings instead use their actual selected token. */
export function sourceQuantityValueVeto(source:string,value:number):boolean {
  return literalCommerceNumberTokens(source).some(token=>token.value===value&&
    sourceQuantityWriteVeto(source,token)!==null);
}

function bindReadingQuantityProposals(input:ReadingQuantityInput,state:ConversationCommerceState,revision:number,subjectOnly:boolean):ReadingQuantityResult {
  const f=input.semantic_frame;
  const reject=(reason:string):ReadingQuantityResult=>({valid:false,reason});
  if(subjectOnly&&(!f||f.operation!=="ADD_ITEM"||!f.entities.length||f.entities.some(e=>e.quantity!==null||e.unit!==null||
      Object.keys(e.attributes).length||Object.keys(e.constraints).length)))return reject("NOT_NAME_ONLY_SUBJECT_PROPOSAL");
  if(!f||f.confidence<.72||f.ambiguity.is_ambiguous||!input.company_id||!input.conversation_id||!input.source_message_id||
    !['ADD_ITEM','SET_QUANTITY','UPDATE_ITEM'].includes(f.operation)||f.explicit_negations.length||
    (f.demands??[]).some(d=>d.ambiguity.is_ambiguous||d.explicit_negations.length||Object.hasOwn(d,'source_quote')&&(!d.source_quote||!input.text.normalize('NFKC').replace(/\s+/gu,' ').includes(d.source_quote.normalize('NFKC').replace(/\s+/gu,' ')))))return reject('INVALID_OR_UNBOUND_READING');
  const hints=semanticFrameToEntityHints(f),bindings:ReadingQuantityBinding[]=[];
  for(const item of f.entities){
    if(item.confidence<.72||!item.name||!item.entity_ref)return reject('UNATTESTED_SUBJECT');
    const byRef=state.entities.filter(e=>e.entity_id===item.entity_ref||e.entity_id===hints.find(h=>h.aliases?.includes(item.entity_ref))?.entity_id);
    const named=state.entities.filter(e=>quantitySubjectLabels(e).includes(clean(item.name).toLowerCase()));
    if(byRef.length>1||named.length>1||byRef.length&&named.length&&byRef[0].entity_id!==named[0].entity_id)return reject('CONFLICTING_SUBJECT');
    const old=byRef[0]??named[0]??null;
    if(old&&!quantitySubjectLabels(old).includes(clean(item.name).toLowerCase()))return reject('WRONG_REFERENT_NAME');
    const ownSpans=quantityLabelSpans(input.text,item.name);
    const ref=old&&(f.referents??[]).filter(r=>r.source==='persistent_state'&&r.ref===old.entity_id&&r.confidence>=.72).length===1;
    if(!ownSpans.length&&!ref)return reject('SUBJECT_NOT_IN_SOURCE_OR_PERSISTED_REFERENT');
    const others=state.entities.filter(e=>e.entity_id!==old?.entity_id&&quantitySubjectLabels(e).some(l=>quantityLabelSpans(input.text,l).length));
    if(!ownSpans.length&&ref&&others.length)return reject('REFERENT_CONTRADICTED_BY_SOURCE');
    if(others.some(e=>quantitySubjectLabels(e).some(l=>l.length>clean(item.name).length&&l.includes(clean(item.name).toLowerCase())&&quantityLabelSpans(input.text,l).length)))return reject('PARTIAL_LABEL_BORROWS_OTHER_SUBJECT');
    if(old&&(old.provenance.source_type!=='customer'||!old.provenance.source_message_id))return reject('PRIOR_SUBJECT_NOT_CUSTOMER_OWNED');
    const id=old?.entity_id??hints.find(h=>h.aliases?.includes(item.entity_ref))?.entity_id;
    if(!id||bindings.some(b=>b.entity_id===id))return reject('DUPLICATE_OR_UNRESOLVED_SUBJECT');
    const quantity=item.quantity;
    if(quantity===null){bindings.push({proposed:item,entity_id:id,previous:old,token:null,quantity:null,unit:item.unit,evidence:null});continue;}
    // A null Reading unit may use the verified base only for the same closed
    // relative envelope; the model need not invent a unit absent in this turn.
    // The base proof is reverified below before any event is admitted.
    const d=f.demands?.[0];
    const inheritedScope=f.additive&&f.customer_correction&&
       ['SET_QUANTITY','UPDATE_ITEM'].includes(f.operation)&&f.entities.length===1&&
       old&&ref&&!['cancelled','deferred','superseded'].includes(old.status)&&old.quantity_evidence&&
       knownCommerceQuantity(old)!==null&&!f.customer_facts?.length&&!f.requested_facts.length&&
       f.demands?.length===1&&d&&d.customer_correction&&d.source_quote&&
       sourceBoundPoliteQuote(input.text,d.source_quote)&&d.subject_refs.length===1&&
       d.subject_refs[0]===old.entity_id&&!d.requested_facts.length&&!Object.keys(d.constraints).length&&
       [f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].every(v=>['none','unknown'].includes(v));
    const baseUnit=typeof old?.attributes.unit==='string'?old.attributes.unit:null;
    // A count can use a noun/classifier actually present with this named item.
    // No generic item unit is synthesized, and no unit is borrowed from facts.
    const sourceUnitCandidates = item.unit===null && (f.operation==='ADD_ITEM'&&!old || !!old&&['SET_QUANTITY','UPDATE_ITEM'].includes(f.operation)&&(f.customer_correction||f.operation==='SET_QUANTITY'&&old.quantity===null)) && !f.additive
      ? literalCommerceNumberTokens(input.text).filter(n=>n.value===quantity).flatMap(n=>ownSpans.flatMap(label=>{
          if(label.start<n.end)return [];
          const gap=input.text.slice(n.end,label.start).normalize('NFKC').trim();
          let unit:string|null=null;
          if(!gap)unit=input.text.slice(label.start,label.end).normalize('NFKC');
          else {
            const marker=gap.match(/^([\p{L}\p{M}]+)(?:\s+of)?$/u)?.[1];
            if(marker&&/^(?:pcs?|pieces?|units?|sets?|pairs?|boxes|box|packs?|packets?|cases?|cartons?|copies|copy|bottles?|bags?|rolls?|個|个|件|套|對|对|雙|双|箱|盒|包|組|组|份|張|张|本|冊|册|支|瓶|袋|卷|部|台)$/iu.test(marker))unit=marker;
          }
          if(!unit||unit.length>80)return [];
          return literalCommerceQuantityTokens(input.text,unit).some(t=>t.start===n.start&&t.value===quantity&&t.end<=label.end)?[unit]:[];
        })) : [];
    const literalCountUnit=sourceUnitCandidates.length===1?sourceUnitCandidates[0]:null;
    const unit=item.unit??literalCountUnit??(inheritedScope&&d?.source_type==='general'&&sourceBoundPureRelativeEnvelope(input.text)&&
      baseUnit&&literalInheritedUnitDeltaTokens(input.text,baseUnit,quantity).length===1?baseUnit:null);
    if(!unit||!isLiteralCommerceQuantityValue(quantity,unit)||(f.additive&&!Number.isSafeInteger(quantity))||(!f.additive&&quantity<0))return reject('INVALID_QUANTITY_OR_UNIT');
    const literalTokens=literalCommerceQuantityTokens(input.text,unit);
    let tokens=literalTokens.filter(t=>Math.abs(t.value)===Math.abs(quantity));
    let inheritedUnit=false;
    // Only an exact, single, source-bound relative correction may inherit its
    // existing verified unit. Never fall back from an explicit wrong count.
    if(!literalTokens.length&&inheritedScope&&old?.attributes.unit===unit){
      tokens=literalInheritedUnitDeltaTokens(input.text,unit,quantity);
      inheritedUnit=tokens.length===1;
    }
    let token=tokens[0];
    if(tokens.length!==1){
      const claims=f.entities.filter(e=>e.quantity!==null&&Math.abs(e.quantity)===Math.abs(quantity)&&e.unit===unit);
      if(tokens.length!==claims.length||claims.length<2||claims.some(e=>quantityLabelSpans(input.text,e.name).length!==1))return reject('MISSING_OR_AMBIGUOUS_LITERAL_TOKEN');
      claims.sort((a,b)=>quantityLabelSpans(input.text,a.name)[0].start-quantityLabelSpans(input.text,b.name)[0].start);
      token=tokens[claims.indexOf(item)];
    }
    if(!token)return reject('MISSING_OR_AMBIGUOUS_LITERAL_TOKEN');if(!f.additive&&(commerceQuantityHasExplicitSign(token.text)||token.value!==quantity)||f.additive&&(commerceQuantityHasExplicitSign(token.text)?token.value!==quantity:token.value<0&&quantity>=0))return reject('SIGNED_TOKEN_CONTRADICTION');
    const sourceVeto=sourceQuantityWriteVeto(input.text,token);
    if(sourceVeto!==null)return reject('QUANTITY_SOURCE_VETO_'+sourceVeto);
    // First completion of an unknown quantity must not turn a source read or
    // conditional into a write, even when Reading has a valid literal/ref.
    if(old?.quantity===null&&!f.additive&&!sourceBoundInitialQuantityCompletionScope(input.text,f,token.text,old.entity_id,item.name))
      return reject('UNPROVEN_INITIAL_QUANTITY_MUTATION_SCOPE');
    // Fractional physical measures need the same source-level safety proof
    // on every quantity admission, not only initial persisted completion.
    // The approved V2 ambiguity boundary also keeps 尺/寸 out of the generic
    // fractional quantity lane: a typed measurement must be proven separately.
    if(!Number.isSafeInteger(quantity)){
      if(['尺','寸'].includes(token.unit.normalize('NFKC')))return reject('AMBIGUOUS_FRACTIONAL_UNIT_REQUIRES_TYPED_PROOF');
      if(!sourceBoundInitialQuantityCompletionScope(input.text,f,token.text,old?.entity_id??item.entity_ref,item.name))
        return reject('UNPROVEN_FRACTIONAL_QUANTITY_MUTATION_SCOPE');
    }
    if(bindings.some(b=>b.token&&token.start<b.token.end&&token.end>b.token.start))return reject('LITERAL_TOKEN_ALREADY_CLAIMED');
    let value=quantity,evidence:CommerceQuantityEvidence={version:1,kind:'literal',company_id:input.company_id,conversation_id:input.conversation_id,entity_id:id,source_message_id:input.source_message_id,state_revision:revision+1,value,unit:token.unit,token:{text:token.text,start:token.start,end:token.end,value:token.value}};
    if(f.additive){
      if(!old||!ref||old.attributes.unit!==token.unit||knownCommerceQuantity(old)===null||!old.quantity_evidence)return reject('DELTA_BASE_NOT_ATTESTED');
      const rows=(input.history??[]).filter(r=>['visitor','customer','user'].includes(r.role??'')&&typeof r.id==='string'&&typeof r.content==='string').map(r=>({id:r.id!,content:r.content as string}));
      if(!verifyCommerceQuantityEvidence(old,{...input,revision},rows))return reject('DELTA_BASE_SOURCE_OR_REVISION_INVALID');
      value=old.quantity!+quantity;if(!Number.isSafeInteger(value)||value<0||value>100000||quantity===0)return reject('DELTA_OUT_OF_BOUNDS');
      evidence={...evidence,kind:'derived',value,delta:quantity,...(inheritedUnit?{unit_source:'attested_base' as const}:{}),base:{value:old.quantity!,state_revision:revision,evidence:structuredClone(old.quantity_evidence)}};
    }
    bindings.push({proposed:item,entity_id:id,previous:old,token,quantity:value,unit:token.unit,evidence});
  }
  if(!subjectOnly&&readingFactTokenOwnership(input.text,f,bindings)===null)return reject('UNPROVEN_OR_OVERLAPPING_CUSTOMER_FACT_TOKEN');
  const selected=new Set(bindings.map(b=>b.entity_id));
  if(f.referents.some(r=>r.source==='persistent_state'&&(r.confidence<.72||!selected.has(r.ref))))return reject('FOREIGN_OR_WEAK_REFERENT');
  // Two distinct current labels and distinct literal occurrences must agree
  // in their source ordering, in either count-before-label or label-before-
  // count text. A crossed Reading cannot borrow a different item's token.
  const current=bindings.filter(b=>b.token&&quantityLabelSpans(input.text,b.proposed.name).length===1);
  if(current.length>1){const labels=current.slice().sort((a,b)=>quantityLabelSpans(input.text,a.proposed.name)[0].start-quantityLabelSpans(input.text,b.proposed.name)[0].start),tokens=current.slice().sort((a,b)=>a.token!.start-b.token!.start);if(labels.some((b,i)=>b.entity_id!==tokens[i].entity_id))return reject('CROSSED_SUBJECT_TOKEN_BINDING');}
  return{valid:true,bindings};
}

export function bindReadingQuantities(input:ReadingQuantityInput,state:ConversationCommerceState,revision:number):ReadingQuantityResult {
  return bindReadingQuantityProposals(input,state,revision,false);
}

/** Identity-only bindings have no quantity evidence and grant no mutation or
 * fact authority. The caller must finish the one complete source/fact plan. */
export function bindReadingNameOnlySubjects(input:ReadingQuantityInput,state:ConversationCommerceState,revision:number):ReadingQuantityResult {
  return bindReadingQuantityProposals(input,state,revision,true);
}

/** B: a proposed absolute correction with a separate, not yet authorized
 * attribute facet. This is a scope discriminator, never write authority. */
export function isReadingMixedQuantityRevision(f:CommerceSemanticFrame|null|undefined):boolean {
  return !!f&&f.operation==='UPDATE_ITEM'&&f.customer_correction&&!f.additive&&
    f.intent==='customer_requirement'&&f.entities.length===1&&f.entities[0].quantity!==null&&
    Object.keys(persistedSemanticAttributes(f.entities[0])).length>0&&
    !Object.keys(f.entities[0].constraints).length&&!Object.hasOwn(f.entities[0].attributes,'dimension_source_proofs')&&
    !!f.demands?.length&&!f.requested_facts.length&&!f.customer_facts?.length;
}

export function readingQuantityStateEvents(input:ReadingQuantityInput,state:ConversationCommerceState,revision:number):
  {kind:'handled';events:CommerceStateEvent[];bindings:ReadingQuantityBinding[]}|{kind:'rejected';reason:string}|null {
  const f=input.semantic_frame;
  if(!f||!f.demands?.length||!['ADD_ITEM','SET_QUANTITY','UPDATE_ITEM'].includes(f.operation)||!f.entities.length)return null;
  // Other typed requirement/dimension consumers retain their existing proof
  // boundary. This quantity path cannot independently admit nested facts.
  const mixedRevision=isReadingMixedQuantityRevision(f);
  if(f.entities.some(e=>Object.keys(e.constraints).length||Object.entries(persistedSemanticAttributes(e)).some(([,v])=>
    typeof v!=='string'||!input.text.normalize('NFKC').includes(v.normalize('NFKC')))))
    return mixedRevision?{kind:'rejected',reason:'UNBOUND_RESIDUAL_ATTRIBUTE'}:null;
  if(f.entities.every(e=>e.quantity===null))return null;
  if(![f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].every(v=>['none','unknown'].includes(v)))return null;
  const result=bindReadingQuantities(input,state,revision);if(!result.valid)return{kind:'rejected',reason:result.reason};
  if(mixedRevision){
    const b=result.bindings[0],old=b?.previous,d=f.demands?.[0];
    // One existing, active, customer-owned subject and a single current
    // literal count. The shared speech/control guard rejects conditional,
    // read-only and negated instructions regardless of Reading labels.
    if(result.bindings.length!==1||!old||!old.quantity_evidence||!b.token||!b.evidence||
      b.evidence.kind!=='literal'||old.attributes.unit!==b.unit||
      ['confirmed','cancelled','deferred','superseded'].includes(old.status)||
      f.demands?.length!==1||!d||d.source_type!=='general'||!d.customer_correction||
      d.requested_facts.length||Object.keys(d.constraints).length||d.subject_refs.length!==1||
      d.subject_refs[0]!==old.entity_id||b.proposed.entity_ref!==old.entity_id||
      f.referents.length!==1||f.referents[0].source!=='persistent_state'||f.referents[0].ref!==old.entity_id||
      f.referents[0].confidence<.72||!sourceBoundPoliteQuote(input.text,d.source_quote)||
      literalCommerceNumberTokens(input.text).length!==1||
      !sourceBoundInitialQuantityCompletionScope(input.text,f,b.token.text,old.entity_id,b.proposed.name))
      return{kind:'rejected',reason:'UNPROVEN_MIXED_QUANTITY_REVISION'};
  }
  const p:CommerceProvenance={source_type:'customer',source_message_id:input.source_message_id,recorded_at:input.occurred_at??null};
  const events:CommerceStateEvent[]=[];
  for(const b of result.bindings){
    const old=b.previous;
    if(old?.quantity_evidence?.source_message_id===input.source_message_id)continue;
    if(old&&b.quantity===null)continue;
    if(!old){
      if(f.operation!=='ADD_ITEM')return{kind:'rejected',reason:'QUANTITY_TARGET_MISSING'};
      const hint=semanticFrameToEntityHints(f).find(h=>h.entity_id===b.entity_id);
      if(!hint)return{kind:'rejected',reason:'QUANTITY_SUBJECT_MISSING'};
      events.push({type:'ENSURE_ENTITY',entity:{entity_id:b.entity_id,category:hint.category,model:b.proposed.model,brand:null,
        quantity:b.quantity,quantity_evidence:b.evidence,status:'tentative',attributes:{...hint.attributes,
          product_name:b.proposed.name,unit:b.unit,quantity_basis:b.quantity===null?'unknown':'customer_explicit',
          semantic_attributes:persistedSemanticAttributes(b.proposed),capabilities:b.proposed.capabilities},constraints:{},provenance:p}});
    }else{
      const restoring=['cancelled','deferred'].includes(old.status);
      if(restoring&&(!f.customer_correction||f.additive||b.quantity===null))return{kind:'rejected',reason:'RESTORE_NOT_AUTHORIZED'};
      events.push({type:'UPDATE_ENTITY',entity_id:old.entity_id,patch:{quantity:b.quantity,quantity_evidence:b.evidence,
        ...(restoring?{status:'tentative' as const}:{}),attributes:{unit:b.unit,quantity_basis:'customer_explicit'}},provenance:p});
      if(old.quantity!==b.quantity||old.attributes.unit!==b.unit)events.push({type:'ADD_CORRECTION',correction:`${b.proposed.name} quantity: change from ${old.quantity===null?'unknown':old.quantity} ${old.attributes.unit??''} to ${b.quantity} ${b.unit??''}`});
    }
  }
  return{kind:'handled',events,bindings:result.bindings};
}

export function readingLifecycleTarget(input:ReadingQuantityInput,state:ConversationCommerceState):
  {kind:'one';entity:CommerceEntity;action:'cancelled'|'deferred';count:number|null;token:CommerceQuantityToken|null}|{kind:'ambiguous'}|null {
  const f=input.semantic_frame;
  if(!f||!f.demands?.length||!['CANCEL_ITEM','REMOVE_ITEM','DEFER'].includes(f.operation))return null;
  if(f.confidence<.72||f.ambiguity.is_ambiguous||f.additive||f.requested_facts.length||
    !input.company_id||!input.conversation_id||!input.source_message_id||
    ![f.transaction_state,f.payment_state,f.booking_state,f.fulfillment_state].every(v=>['none','unknown'].includes(v))||
    (f.demands??[]).some(d=>d.ambiguity.is_ambiguous||d.requested_facts.length||Object.hasOwn(d,'source_quote')&&(!d.source_quote||!input.text.normalize('NFKC').replace(/\s+/gu,' ').includes(d.source_quote.normalize('NFKC').replace(/\s+/gu,' ')))))return{kind:'ambiguous'};
  if(f.entities.length>1)return null; // original independently bound compound path
  const active=state.entities.filter(e=>!['cancelled','deferred'].includes(e.status));
  const named=active.filter(e=>quantitySubjectLabels(e).some(l=>quantityLabelSpans(input.text,l).length));
  const refs=[...new Set(f.referents.filter(r=>r.source==='persistent_state'&&r.confidence>=.72).map(r=>r.ref))];
  if(named.length>1)return null; // existing independently bound compound/focus path
  if(refs.length>1)return null; // original compound lifecycle proof must resolve each target
  const target=refs.length?active.find(e=>e.entity_id===refs[0]):named[0]??(active.length===1?active[0]:null);
  if(!target||target.provenance.source_type!=='customer'||!target.provenance.source_message_id||
     named.length&&named[0].entity_id!==target.entity_id||f.referents.some(r=>r.source==='persistent_state'&&(r.confidence<.72||r.ref!==target.entity_id)))return{kind:'ambiguous'};
  const proposed=f.entities[0];
  if(proposed&&(proposed.confidence<.72||!quantitySubjectLabels(target).includes(clean(proposed.name).toLowerCase())||
    state.entities.some(e=>e.entity_id===proposed.entity_ref&&e.entity_id!==target.entity_id)))return{kind:'ambiguous'};
  const loose=resolveSourceOwnedSubject(state,input.text,{include_inactive:true});
  const exact=resolveSourceOwnedSubject(state,input.text,{include_inactive:true,mode:'mutation',accepted_entity_ref:target.entity_id});
  if(loose.kind!=='none'&&(exact.kind!=='one'||exact.entity.entity_id!==target.entity_id))return{kind:'ambiguous'};
  const unit=typeof target.attributes.unit==='string'?target.attributes.unit:null;
  if(proposed?.unit&&proposed.unit!==unit)return{kind:'ambiguous'};
  const tokens=unit?literalCommerceQuantityTokens(input.text,unit):[];
  if(tokens.length>1)return{kind:'ambiguous'};
  // Any independently written count must be accounted for with its literal
  // unit. A sparse Reading cannot turn a smaller/wrong-unit portion into all.
  let residual=input.text;
  for(const label of quantitySubjectLabels(target))for(const span of quantityLabelSpans(input.text,label))residual=residual.slice(0,span.start)+' '.repeat(span.end-span.start)+residual.slice(span.end);
  for(const token of tokens)residual=residual.slice(0,token.start)+' '.repeat(token.end-token.start)+residual.slice(token.end);
  if(/(?<![A-Za-z0-9])[+\-−]?[0-9０-９]+|[零〇一二兩两三四五六七八九十百千萬万]+|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|hundred|thousand)\b/iu.test(residual))return{kind:'ambiguous'};

  const value=knownCommerceQuantity(target),token=tokens[0]??null;
  if(token&&(value===null||token.value<0||token.value>value||proposed?.quantity!==null&&proposed?.quantity!==undefined&&proposed.quantity!==token.value))return{kind:'ambiguous'};
  if(!token&&proposed?.quantity!==null&&proposed?.quantity!==undefined)return{kind:'ambiguous'};
  return{kind:'one',entity:target,action:f.operation==='DEFER'?'deferred':'cancelled',count:token?.value??null,token};
}

function clean(value: unknown, max = 200): string {
  return typeof value === "string"
    ? value.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

// Source evidence is transient Reading metadata, not a customer attribute.
function persistedSemanticAttributes(entity: CommerceSemanticEntity): Record<string, DecisionValue> {
  const { dimension_source_proofs: _proofs, ...attributes } = entity.attributes;
  return attributes;
}

function slugify(raw: string): string {
  return clean(raw, 160)
    .toLowerCase()
    .replace(/["'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function categoryFor(entity: CommerceSemanticEntity): string {
  // Untrusted model category hints never enable Phase1 industry behaviour.
  switch (entity.kind) {
    case "digital_good":
      return "digital_good";
    case "service":
      return "service";
    case "rental":
      return "rental";
    case "subscription":
      return "subscription";
    case "ticket":
      return "ticket";
    case "custom_item":
      return "custom_item";
    case "b2b_product":
      return "b2b_product";
    case "physical_product":
      return "generic_product";
    default:
      return "generic_item";
  }
}

function entityId(entity: CommerceSemanticEntity): string {
  const explicit = clean(entity.entity_ref, 120);
  if (
    explicit && !/^(?:semantic|current|prior|item|entity):?\d*$/i.test(explicit)
  ) {
    return explicit.startsWith("generic:")
      ? explicit
      : `generic:${slugify(explicit)}`;
  }
  return `generic:${slugify(entity.name) || "item"}`;
}

export function semanticFrameToEntityHints(
  frame: CommerceSemanticFrame | null | undefined,
): CommerceTurnEntityHint[] {
  if (!frame) return [];
  const out: CommerceTurnEntityHint[] = [];
  const seen = new Set<string>();
  for (const entity of frame.entities) {
    if (!entity.name || entity.confidence < 0.45) continue;
    const id = entityId(entity);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      entity_id: id,
      category: categoryFor(entity),
      aliases: [
        ...new Set(
          [entity.name, entity.entity_ref, entity.sku ?? "", entity.model ?? ""]
            .map((x) => clean(x, 160))
            .filter(Boolean),
        ),
      ],
      quantity: entity.quantity ?? undefined,
      model: entity.model,
      attributes: {
        semantic_frame_version: frame.version,
        semantic_operation: frame.operation,
        product_name: entity.name,
        customer_subject_aliases: [entity.name,entity.model,entity.sku].filter((label):label is string=>typeof label==="string"&&label.trim().length>=2),
        commerce_kind: entity.kind,
        unit: entity.unit,
        sku: entity.sku,
        semantic_confidence: entity.confidence,
        semantic_transaction_state: frame.transaction_state,
        semantic_payment_state: frame.payment_state,
        semantic_booking_state: frame.booking_state,
        semantic_fulfillment_state: frame.fulfillment_state,
        semantic_attributes: persistedSemanticAttributes(entity),
        capabilities: entity.capabilities,
      },
      constraints: entity.constraints,
    });
  }
  return out;
}

export function mergeCommerceEntityHints(
  semantic: CommerceTurnEntityHint[],
  deterministic: CommerceTurnEntityHint[],
): CommerceTurnEntityHint[] {
  const map = new Map<string, CommerceTurnEntityHint>();
  for (const hint of deterministic) map.set(hint.entity_id, hint);
  for (const hint of semantic) {
    const semanticAliases = (hint.aliases ?? []).map((x) =>
      clean(x).toLowerCase()
    ).filter(Boolean);
    const compatibleCandidates = [...map.values()].filter((candidate) => {
      const aliases = [
        candidate.entity_id,
        candidate.category,
        ...(candidate.aliases ?? []),
      ]
        .map((x) => clean(x).toLowerCase())
        .filter(Boolean);
      return semanticAliases.some((a) => aliases.includes(a));
    });
    const compatible = compatibleCandidates.length === 1
      ? compatibleCandidates[0]
      : undefined;
    const key = compatible?.entity_id ?? hint.entity_id;
    const existing = map.get(key);
    const normalized = compatible
      ? {
        ...hint,
        entity_id: compatible.entity_id,
        category: compatible.category,
      }
      : hint;
    if (!existing) {
      map.set(key, normalized);
      continue;
    }
    map.set(key, {
      ...existing,
      aliases: [
        ...new Set([
          ...(existing.aliases ?? []),
          ...(normalized.aliases ?? []),
        ]),
      ],
      quantity: normalized.quantity ?? existing.quantity,
      model: normalized.model ?? existing.model,
      attributes: {
        ...(existing.attributes ?? {}),
        ...(normalized.attributes ?? {}),
      },
      constraints: {
        ...(existing.constraints ?? {}),
        ...(normalized.constraints ?? {}),
      },
    });
  }
  return [...map.values()];
}

function provenance(
  sourceMessageId: string,
  occurredAt?: string | null,
): CommerceProvenance {
  return {
    source_type: "customer",
    source_message_id: sourceMessageId,
    recorded_at: occurredAt ?? null,
  };
}

function resolveHintId(
  entity: CommerceSemanticEntity,
  hints: CommerceTurnEntityHint[],
  previous: ConversationCommerceState,
): string | null {
  const wanted = [
    entity.name,
    entity.entity_ref,
    entity.sku ?? "",
    entity.model ?? "",
  ]
    .map((x) => clean(x).toLowerCase())
    .filter(Boolean);
  const hinted = hints.filter((hint) => {
    const aliases = [hint.entity_id, hint.category, ...(hint.aliases ?? [])]
      .map((x) => clean(x).toLowerCase())
      .filter(Boolean);
    return wanted.some((a) => aliases.includes(a));
  });
  if (hinted.length > 1) return null;
  if (hinted.length === 1) return hinted[0].entity_id;
  const direct = entityId(entity);
  if (previous.entities.some((x) => x.entity_id === direct)) return direct;
  return direct;
}

/** Customer-owned fact values have a bounded, language-neutral shape. */
function plainDecisionObject(value: unknown): value is Record<string, DecisionValue> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

/** Return only leaf facts actually stated in a non-question customer clause.
 * A model's ASK_FACT proposal cannot by itself mutate canonical Commerce.
 * The user's literal assertion, the typed frame, and the existing CAS writer
 * must all agree. Unobserved or ambiguous leaves are deliberately omitted. */
export function sourceBoundCustomerDeclarationClauses(sourceText:string):string[] {
  return sourceText.normalize("NFKC").split(/[，,。;；!?！？\n]/u)
    .map(part => part.trim()).filter(part => part &&
      !/(?:嗎|吗|係咪|系咪|是否|有冇|有没有|有沒有|幾多|几多|多少|是不是|what|how many|do i|do we|is it|are there)\s*$/iu.test(part) &&
      /(?:仍然|依然|仲係|而家|目前|現在|现在|只(?:係|是|會|会|要|有)|其實|其实|更正|改(?:成|為|为)|預算|预算|想|需要|唔|不(?:需要|會|玩)|\b(?:i|we)\s+(?:have|need|want|prefer)|\b(?:still|currently|now|actually|only|budget|instead)\b)/iu.test(part));
}

export function sourceBoundMixedCustomerFactEvents(
  frame: CommerceSemanticFrame | null | undefined,
  previous: ConversationCommerceState,
  sourceText: string,
  sourceMessageId: string,
  occurredAt?: string | null,
): CommerceStateEvent[] {
  if (!frame || frame.operation !== "ASK_FACT" || frame.confidence < 0.72 ||
    frame.ambiguity.is_ambiguous || !frame.customer_facts?.length || frame.additive) return [];
  // Restrict extraction to declarations, never merchant factual questions,
  // hypotheticals, order/payment claims, or a model-only inferred preference.
  const statements = sourceBoundCustomerDeclarationClauses(sourceText);
  if (!statements.length) return [];
  const assertion = statements.join(" ").toLowerCase();
  const chineseDigits: Record<string, number> = {
    "零":0,"〇":0,"一":1,"二":2,"兩":2,"两":2,"三":3,"四":4,
    "五":5,"六":6,"七":7,"八":8,"九":9,"十":10,
  };
  const numericMentions = [...assertion.matchAll(/(?<![0-9])\d+(?:\.\d+)?(?![0-9])|[零〇一二兩两三四五六七八九十]+/gu)]
    .map(match => {
      if (/^\d/.test(match[0])) return Number(match[0]);
      const token = match[0];
      if (token === "十") return 10;
      if (token.includes("十")) {
        const [tens, ones] = token.split("十");
        return (tens ? chineseDigits[tens] ?? NaN : 1) * 10 +
          (ones ? chineseDigits[ones] ?? NaN : 0);
      }
      return token.length === 1 ? chineseDigits[token] ?? NaN : NaN;
    }).filter(Number.isFinite);
  const distinctNumerics = [...new Set(numericMentions)];
  const supported = (value: DecisionValue, priorValue: unknown): DecisionValue | undefined => {
    // No replay or provenance change for unchanged values.
    if (JSON.stringify(value) === JSON.stringify(priorValue)) return undefined;
    // When an ASK_FACT declaration mentions several different quantities,
    // the same number could refer to a different entity/field. Require a
    // single unambiguous number; explicit multi-field updates already use the
    // original UPDATE_ITEM reducer instead of this fallback.
    if (typeof value === "number") return distinctNumerics.length === 1 &&
      distinctNumerics[0] === value ? value : undefined;
    if (typeof value === "string") return value.length > 1 &&
      assertion.includes(value.normalize("NFKC").toLowerCase()) ? value : undefined;
    // Negative statements and true/false are often about *different* items.
    // Without field-specific literal identity a boolean/null remains read-only.
    if (!plainDecisionObject(value)) return undefined;
    const old = plainDecisionObject(priorValue) ? priorValue : {};
    const delta: Record<string, DecisionValue> = {};
    for (const [key, child] of Object.entries(value)) {
      if (["__proto__", "prototype", "constructor"].includes(key)) continue;
      const result = supported(child, old[key]);
      if (result !== undefined) delta[key] = result;
    }
    return Object.keys(delta).length ? delta : undefined;
  };
  const oldFacts = plainDecisionObject(previous.customer_constraints.customer_reported_facts)
    ? previous.customer_constraints.customer_reported_facts : {};
  const safeFacts: CommerceSemanticFrame["customer_facts"] = [];
  for (const fact of frame.customer_facts.slice(0, 12)) {
    if(fact.key==="paired_site_observation"||fact.key==="scoped_area_observations")continue;
    if (!/^[a-z][a-z0-9_]{0,79}$/i.test(fact.key) ||
      ["__proto__", "prototype", "constructor"].includes(fact.key)) continue;
    const old = (oldFacts as Record<string, unknown>)[fact.key];
    const prior = plainDecisionObject(old) ? old.value : undefined;
    const value = supported(fact.value, prior);
    if (value !== undefined) safeFacts.push({ key: fact.key, value });
  }
  if (!safeFacts.length) return [];
  return semanticFrameToStateEvents({ ...frame, operation: "UPDATE_ITEM", customer_facts: safeFacts,
    entities: [], additive: false, customer_correction: false },
    previous, [], sourceMessageId, occurredAt)
    .filter(event => event.type === "SET_CUSTOMER_CONSTRAINT" && event.key === "customer_reported_facts");
}

export function semanticFrameToStateEvents(
  frame: CommerceSemanticFrame | null | undefined,
  previous: ConversationCommerceState,
  hints: CommerceTurnEntityHint[],
  sourceMessageId: string,
  occurredAt?: string | null,
  provedLiteralCustomerFactKeys?: ReadonlySet<string>,
): CommerceStateEvent[] {
  // Defense in depth: ambiguous or low-confidence semantic interpretation is read-only.
  // The canonical normalizer also forces NO_STATE_CHANGE for ambiguity, but the
  // deterministic adapter independently refuses mutations so model output can never
  // advance commerce state merely by claiming an operation.
  if (!frame || frame.confidence < 0.62 || frame.ambiguity.is_ambiguous) {
    return [];
  }
  const p = provenance(sourceMessageId, occurredAt);
  const events: CommerceStateEvent[] = [];
  // Generic customer background/requirements have a canonical owner even when
  // there is no purchasable entity. Use the existing constraint event/CAS path,
  // keeping typed values and server provenance, never merchant authority.
  const customerFacts=(frame.customer_facts ?? []).filter(f=>f.key!=="paired_site_observation"&&f.key!=="scoped_area_observations"&&
    (!/[^\x00-\x7f]/u.test(f.key)||provedLiteralCustomerFactKeys?.has(f.key)===true));
  if(frame.operation!=="NO_STATE_CHANGE" && customerFacts.length) {
    const old=previous.customer_constraints.customer_reported_facts;
    const facts:Record<string,unknown>=old && typeof old==="object" && !Array.isArray(old) ? {...old as Record<string,unknown>} : {};
    for (const fact of customerFacts) {
      if (["__proto__", "prototype", "constructor"].includes(fact.key)) continue;
      const previousFact = facts[fact.key];
      const previousValue = previousFact && typeof previousFact === "object" && !Array.isArray(previousFact)
        ? (previousFact as Record<string, unknown>).value : undefined;
      // A partial correction to a nested customer preference must not erase
      // unrelated previously asserted fields (including explicit false/zero).
      const value = plainDecisionObject(previousValue) && plainDecisionObject(fact.value)
        ? mergeDecisionContext(previousValue, fact.value) : fact.value;
      facts[fact.key] = { value, provenance: p };
    }
    events.push({type:"SET_CUSTOMER_CONSTRAINT",key:"customer_reported_facts",value:facts});
  }

  for (const entity of frame.entities) {
    if (entity.confidence < 0.55) continue;
    const id = resolveHintId(entity, hints, previous);
    if (!id) continue;
    const existing = previous.entities.find((x) => x.entity_id === id);
    const hint = hints.find((x) => x.entity_id === id);

    if (frame.operation === "ADD_ITEM") {
        if (existing && frame.additive && entity.quantity !== null && existing.quantity !== null) {
        events.push({
          type: "SET_ENTITY_QUANTITY",
          entity_id: id,
          quantity: existing.quantity + entity.quantity,
          provenance: p,
        });
      } else if (!existing) {
        // No default quantity=1 without a customer-attested source value.
        events.push({
          type: "ENSURE_ENTITY",
          entity: {
            entity_id: id,
            category: hint?.category ?? categoryFor(entity),
            brand: null,
            model: entity.model,
            quantity: entity.quantity,
            status: "tentative",
            attributes: {
              ...(hint?.attributes ?? {}),
              // The accepted frame preserves the visitor's literal subject
              // even before a product-specific hint or profile exists.
              product_name: clean(entity.name,160),
              customer_subject_aliases: [entity.name,entity.model,entity.sku].filter((label):label is string=>typeof label==="string"&&label.trim().length>=2),
              unit: entity.unit,
              commerce_kind: entity.kind,
              quantity_basis: entity.quantity === null ? "system_default" : "customer_explicit",
              semantic_attributes: persistedSemanticAttributes(entity),
              capabilities: entity.capabilities,
            },
            constraints: {
              ...(hint?.constraints ?? {}),
              ...entity.constraints,
            },
            provenance: p,
          },
        });
      } else if (entity.quantity !== null && !frame.additive) {
        events.push({
          type: "SET_ENTITY_QUANTITY",
          entity_id: id,
          quantity: entity.quantity,
          provenance: p,
        });
      }
    }

    if (
      (frame.operation === "SET_QUANTITY" || frame.customer_correction) &&
      entity.quantity !== null &&
      existing && (!frame.additive || existing.quantity !== null)
    ) {
      events.push({
        type: "SET_ENTITY_QUANTITY",
        entity_id: id,
        quantity: frame.additive ? existing.quantity! + entity.quantity : entity.quantity,
        provenance: p,
      });
    }

    if (
      (frame.operation === "UPDATE_ITEM" || frame.customer_correction) &&
      existing &&
      frame.operation !== "CANCEL_ITEM" &&
      frame.operation !== "REMOVE_ITEM"
    ) {
      const customerAttributes = persistedSemanticAttributes(entity);
      if (Object.keys(customerAttributes).length) {
        events.push({
          type: "SET_ENTITY_ATTRIBUTE",
          entity_id: id,
          key: "semantic_attributes",
          value: mergeDecisionContext(
            existing.attributes.semantic_attributes,
            customerAttributes,
          ),
          provenance: p,
        });
      }
      for (const [key, value] of Object.entries(entity.constraints)) {
        events.push({
          type: "SET_ENTITY_CONSTRAINT",
          entity_id: id,
          key,
          value,
          provenance: p,
        });
      }
    }

    if (
      (frame.operation === "CANCEL_ITEM" ||
        frame.operation === "REMOVE_ITEM") && existing
    ) {
      events.push({
        type: "SET_ENTITY_STATUS",
        entity_id: id,
        status: "cancelled",
        provenance: p,
      });
    }
  }

  if (frame.operation === "REQUEST_QUOTE") {
    events.push({
      type: "SET_CONVERSION",
      patch: { funnel_stage: "quotation", quotation_status: "draft" },
    });
  }
  return events;
}
