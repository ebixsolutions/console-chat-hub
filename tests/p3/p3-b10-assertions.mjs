// P3 input-first, actual Handler observation only.
const BASE="25dae0210f28f7ba368979e3c3a8e5d1992fb9a9",ID="10";
const CASES=[{"id":"B10:en:forward-return","label":"POS","language":"en","turns":[{"text":"Please note 3 bundles of felt pennants.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 3 bundles of felt pennants.","type":"general","facts":[]}],"entity":{"name":"felt pennants","quantity":3,"unit":"bundles","prior":false}},{"text":"Please note 2 bundles of cork tiles.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 2 bundles of cork tiles.","type":"general","facts":[]}],"entity":{"name":"cork tiles","quantity":2,"unit":"bundles","prior":false}},{"text":"Defer the cork tiles requirement.","language":"en","operation":"DEFER","intent":"customer_lifecycle","demands":[{"quote":"Defer the cork tiles requirement.","type":"general","facts":[]}],"entity":{"name":"cork tiles","quantity":null,"unit":null,"prior":true}},{"text":"What are my current requirements for felt pennants?","language":"en","operation":"ASK_FACT","intent":"customer_recap","demands":[{"quote":"What are my current requirements for felt pennants?","type":"general","facts":["current_requirements"],"prior":"felt pennants","inactive":true}],"referent":{"name":"felt pennants","inactive":true}},{"text":"What are my current requirements for cork tiles?","language":"en","operation":"ASK_FACT","intent":"customer_recap","demands":[{"quote":"What are my current requirements for cork tiles?","type":"general","facts":["current_requirements"],"prior":"cork tiles","inactive":true}],"referent":{"name":"cork tiles","inactive":true}},{"text":"What do I currently have noted? Give me a recap of everything.","language":"en","operation":"ASK_FACT","intent":"customer_recap","demands":[{"quote":"What do I currently have noted? Give me a recap of everything.","type":"general","facts":["current_requirements"]}]}],"expect":["3","2","defer tiles only","pennants3","inactive read no revival","global statuses"],"limits":[]},{"id":"B10:en:reverse","label":"POS","language":"en","turns":[{"text":"Please note 3 bundles of felt pennants.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 3 bundles of felt pennants.","type":"general","facts":[]}],"entity":{"name":"felt pennants","quantity":3,"unit":"bundles","prior":false}},{"text":"Please note 2 bundles of cork tiles.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 2 bundles of cork tiles.","type":"general","facts":[]}],"entity":{"name":"cork tiles","quantity":2,"unit":"bundles","prior":false}},{"text":"Defer the felt pennants requirement.","language":"en","operation":"DEFER","intent":"customer_lifecycle","demands":[{"quote":"Defer the felt pennants requirement.","type":"general","facts":[]}],"entity":{"name":"felt pennants","quantity":null,"unit":null,"prior":true}},{"text":"What are my current requirements for cork tiles?","language":"en","operation":"ASK_FACT","intent":"customer_recap","demands":[{"quote":"What are my current requirements for cork tiles?","type":"general","facts":["current_requirements"],"prior":"cork tiles","inactive":true}],"referent":{"name":"cork tiles","inactive":true}},{"text":"What do I currently have noted? Give me a recap of everything.","language":"en","operation":"ASK_FACT","intent":"customer_recap","demands":[{"quote":"What do I currently have noted? Give me a recap of everything.","type":"general","facts":["current_requirements"]}]}],"expect":["3","2","defer pennants only","tiles2","global"],"limits":[]},{"id":"B10:en:both","label":"POS","language":"en","turns":[{"text":"Please note 3 bundles of felt pennants.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 3 bundles of felt pennants.","type":"general","facts":[]}],"entity":{"name":"felt pennants","quantity":3,"unit":"bundles","prior":false}},{"text":"Please note 2 bundles of cork tiles.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 2 bundles of cork tiles.","type":"general","facts":[]}],"entity":{"name":"cork tiles","quantity":2,"unit":"bundles","prior":false}},{"text":"Defer the felt pennants and the cork tiles requirements.","language":"en","operation":"DEFER","intent":"customer_lifecycle","demands":[{"quote":"Defer the felt pennants and the cork tiles requirements.","type":"general","facts":[]}],"compound":[{"name":"felt pennants","quantity":null,"unit":null},{"name":"cork tiles","quantity":null,"unit":null}]},{"text":"What do I currently have noted? Give me a recap of everything.","language":"en","operation":"ASK_FACT","intent":"customer_recap","demands":[{"quote":"What do I currently have noted? Give me a recap of everything.","type":"general","facts":["current_requirements"]}]}],"expect":["3","2","both deferred atomic","global inactive"],"limits":[]},{"id":"B10:en:ambiguous","label":"NEG","language":"en","turns":[{"text":"Please note 3 bundles of felt pennants.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 3 bundles of felt pennants.","type":"general","facts":[]}],"entity":{"name":"felt pennants","quantity":3,"unit":"bundles","prior":false}},{"text":"Please note 2 bundles of cork tiles.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 2 bundles of cork tiles.","type":"general","facts":[]}],"entity":{"name":"cork tiles","quantity":2,"unit":"bundles","prior":false}},{"text":"Defer that requirement.","language":"en","operation":"DEFER","intent":"customer_lifecycle","demands":[{"quote":"Defer that requirement.","type":"general","facts":[]}],"unclear":true},{"text":"What do I currently have noted? Give me a recap of everything.","language":"en","operation":"ASK_FACT","intent":"customer_recap","demands":[{"quote":"What do I currently have noted? Give me a recap of everything.","type":"general","facts":["current_requirements"]}]}],"expect":["3","2","clarify no change","both active"],"limits":[]},{"id":"B10:en:cancel","label":"POS","language":"en","turns":[{"text":"Please note 3 bundles of felt pennants.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 3 bundles of felt pennants.","type":"general","facts":[]}],"entity":{"name":"felt pennants","quantity":3,"unit":"bundles","prior":false}},{"text":"Please note 2 bundles of cork tiles.","language":"en","operation":"ADD_ITEM","intent":"customer_requirement","demands":[{"quote":"Please note 2 bundles of cork tiles.","type":"general","facts":[]}],"entity":{"name":"cork tiles","quantity":2,"unit":"bundles","prior":false}},{"text":"Cancel the cork tiles requirement.","language":"en","operation":"CANCEL_ITEM","intent":"customer_lifecycle","demands":[{"quote":"Cancel the cork tiles requirement.","type":"general","facts":[]}],"entity":{"name":"cork tiles","quantity":null,"unit":null,"prior":true}},{"text":"What are my current requirements for cork tiles?","language":"en","operation":"ASK_FACT","intent":"customer_recap","demands":[{"quote":"What are my current requirements for cork tiles?","type":"general","facts":["current_requirements"],"prior":"cork tiles","inactive":true}],"referent":{"name":"cork tiles","inactive":true}},{"text":"What do I currently have noted? Give me a recap of everything.","language":"en","operation":"ASK_FACT","intent":"customer_recap","demands":[{"quote":"What do I currently have noted? Give me a recap of everything.","type":"general","facts":["current_requirements"]}]}],"expect":["3","2","cancel tiles only","no revival","global"],"limits":["Original failed-CAS injection not exposed by bridge; frozen native twin retained, NOT_MEASURED in this journey."]}];
const ORACLE={"B10:en:forward-return":[{"turn":1,"required_effect":"3","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":2,"required_effect":"2","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":3,"required_effect":"defer tiles only","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":4,"required_effect":"pennants3","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":5,"required_effect":"inactive read no revival","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":6,"required_effect":"global statuses","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"}],"B10:en:reverse":[{"turn":1,"required_effect":"3","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":2,"required_effect":"2","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":3,"required_effect":"defer pennants only","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":4,"required_effect":"tiles2","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":5,"required_effect":"global","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"}],"B10:en:both":[{"turn":1,"required_effect":"3","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":2,"required_effect":"2","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":3,"required_effect":"both deferred atomic","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":4,"required_effect":"global inactive","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"}],"B10:en:ambiguous":[{"turn":1,"required_effect":"3","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":2,"required_effect":"2","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":3,"required_effect":"clarify no change","prior_route":"product_referent_clarification","prior_status":"OBSERVED","prior_receipts":0,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":4,"required_effect":"both active","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"}],"B10:en:cancel":[{"turn":1,"required_effect":"3","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":2,"required_effect":"2","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":3,"required_effect":"cancel tiles only","prior_route":"commerce_state_answer","prior_status":"OBSERVED","prior_receipts":1,"expected":"PASS","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":4,"required_effect":"no revival","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"},{"turn":5,"required_effect":"global","prior_route":"kb_no_current_evidence","prior_status":"OBSERVED","prior_receipts":0,"expected":"FAIL","actual":"NOT_RUN_REVISED_ASSERTIONS"}]};
const ROW_FORECAST={"B10:en:forward-return":"FAIL","B10:en:reverse":"FAIL","B10:en:both":"FAIL","B10:en:ambiguous":"FAIL","B10:en:cancel":"FAIL"};
const KNOWN_LIMITS={};

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),[hArg,oArg]=process.argv.slice(2);
assert(hArg&&oArg,'node <input.mjs> ABS_HARNESS ABS_OUT');
const harness=fs.realpathSync(hArg),out=path.resolve(oArg);
assert(out!==repo&&!out.startsWith(repo+path.sep),'external output required');
const git=(...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8'}).trim();
const head=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
assert(head===BASE||git('rev-parse','HEAD^')===BASE,'wrong scratch base');
assert.equal(git('status','--porcelain'),'');
const wire=await import(pathToFileURL(path.join(repo,'tests/emergency-p0/p2c-repair-wire.mjs')).href);
const bridge=await import(pathToFileURL(path.join(harness,'eval/P3_EXISTING_HANDLER_BRIDGE.mjs')).href);
const genfile=path.join(repo,'tests/emergency-p0','.p3-input-'+ID+'-'+process.pid+'.mjs');
const noKb={success:true,context_found:false,selected_documents:[],citations:[]};
let seq=900000+Number(ID)*10000;
const uid=()=> '00000000-0000-4000-8000-'+String(++seq).padStart(12,'0');
const norm=s=>String(s??'').normalize('NFKC').trim().toLowerCase();
function actualRef(prior,name,inactive=false){
 const es=prior?.tables?.conversation_commerce_state?.[0]?.state?.entities??[];
 const matches=es.filter(e=>(inactive||!['cancelled','deferred','superseded'].includes(e.status))&&e.entity_id&&e.provenance?.source_message_id&&[e.name,e.product_name,e.attributes?.product_name,e.attributes?.subject_label,e.category].some(v=>norm(v)===norm(name)));
 return matches.length===1?matches[0].entity_id:null;
}
function make(s,prior){
 let entities=[],referents=[],source=uid();
 const addRef=(ref,source='persistent_state')=>{if(!referents.some(x=>x.ref===ref&&x.source===source))referents.push({ref,source,confidence:.98})};
 const entity=(x,i)=>{let r=x.prior?actualRef(prior,x.name):'p3-'+ID+'-'+seq+'-'+i;if(!r)return null;let e=wire.entity(r,x.name,x.quantity??null,x.unit??null,'physical_product');if(x.prior)addRef(r);if(x.constraints)e.constraints=x.constraints;if(x.scoped)e.attributes={scoped_customer_updates:x.scoped};if(x.dimensionProof)e.attributes={...e.attributes,dimension_source_proofs:{['max_'+x.dimensionProof.axis+'_mm']:x.dimensionProof}};return e};
 if(s.entity){const e=entity(s.entity,0);if(!e)return {dependency:'ACTUAL_PERSISTED_TARGET_NOT_ESTABLISHED:'+s.entity.name};entities.push(e)}
 if(s.compound){for(const [i,x] of s.compound.entries()){const e=entity({...x,prior:true},i);if(!e)return {dependency:'ACTUAL_COMPOUND_TARGET_NOT_ESTABLISHED:'+x.name};entities.push(e)}}
 if(s.referent){const r=actualRef(prior,s.referent.name,s.referent.inactive);if(!r)return {dependency:'ACTUAL_PERSISTED_REFERENT_NOT_ESTABLISHED:'+s.referent.name};addRef(r)}
 const demands=s.demands.map(d=>{
  assert(s.text.includes(d.quote),'unbound demand');
  if(d.subject&&s.text.includes(d.subject))addRef(d.subject,'current_turn');
  const pid=d.prior?actualRef(prior,d.prior,!!d.inactive):null;if(d.prior&&!pid)throw Error('ACTUAL_PERSISTED_DEMAND_TARGET_NOT_ESTABLISHED:'+d.prior);if(pid)addRef(pid);const subjects=d.target?entities.filter(e=>e.name===d.target).map(e=>e.entity_ref):pid?[pid]:d.subject?[d.subject]:d.type==='general'?entities.map(e=>e.entity_ref):[];
  return wire.demand(d.quote,{subjects,facts:d.facts,type:d.type,correction:!!s.correction,unclear:!!s.unclear});
 });
 const frame=wire.reading(s.text,{operation:s.operation,intent:s.intent,language:s.language,entities,referents,facts:[...new Set(demands.flatMap(d=>d.requested_facts))],customerFacts:s.customerFacts??[],correction:!!s.correction,unclear:!!s.unclear,demands});
 const {operation,confidence,demands:dd,...delta}=frame;
 const provider_wire={context_encoding:'semantic_demands_v8',operation,confidence,demands:dd.map(d=>({...d,constraints:wire.collections(d.constraints)})),...wire.collections(delta)};
 const doc='p3-'+ID+'-catalogue',k=s.kb,kb_fixture=k?{success:true,context_found:true,selected_documents:[{document_id:doc,title:k.sku,source_type:'Product',document_score:.99,authority:{tenant_id:'34',publication_state:'published',currentness:'current',entity_ids:[k.sku,k.subject]},evidence:[{document_id:doc,chunk_id:doc+'-full',chunk_type:'full_content',score:.99,content:k.content}]}],citations:[{document_id:doc,label:k.sku,source_type:'Product',relevance:'high'}]}:noKb;
 const resolutions=dd.map((d,i)=>{let status=k&&d.source_type==='product'?(s.demands[i].evidence??'partial'):'unavailable';return {demand_id:'demand-'+(i+1),status,evidence_ids:status==='unavailable'?[]:['E1']}});
 const ids=[...new Set(resolutions.flatMap(x=>x.evidence_ids))];
 // E1 is a scripted single-chunk verifier proposal, NOT observed selection.
 const neutral=s.language==='en'?'I can review those requirements; no unverified action is confirmed.':s.language==='yue-HK'?'可以按要求處理，未核實嘅操作唔會確認。':'可以依需求處理，不確認尚未核實的操作。';
 const generation_fixture={answer:s.answer??neutral,verifierGrounded:true,verifierIds:ids,verifierResolution:resolutions.length&&resolutions.every(x=>x.status==='supported')?'supported':'partial',verifierDemandResolutions:resolutions};
 return {turn:{text:s.text,source_message_id:source,provider_wire,kb_fixture,generation_fixture}};
}

function preflightInputContracts(){
 let known=0,dimension=0;
 for(const r of CASES)for(const [i,s] of r.turns.entries()){
  const evidence=(s.customerFacts??[]).some(f=>Object.hasOwn(f,'evidence'));
  if(evidence){
   const allowedAdd=s.operation==='ADD_ITEM'&&s.entity&&!s.entity.constraints&&!s.entity.scoped&&!s.entity.dimensionProof;
   const allowedUpdate=s.operation==='UPDATE_ITEM'&&s.intent==='customer_context_update'&&!s.correction&&!s.entity&&!s.referent&&!s.compound;
   if(!allowedAdd&&!allowedUpdate){assert(KNOWN_LIMITS[r.id+':'+(i+1)],'K9#54 unauthorized evidence shape '+r.id+':'+(i+1));known++;}
  }
  for(const e of [s.entity,...(s.compound??[])].filter(Boolean))if(e.dimensionProof){
   const p=e.dimensionProof;assert(s.text.includes(p.clause)&&p.clause.includes(p.measurement)&&(!p.prior_measurement||p.clause.includes(p.prior_measurement)),'K9#54 unbound typed dimension');dimension++;
   assert(!(evidence&&e.constraints?.max_width_mm!==undefined),'K9#54 duplicate measurement representations');
  }
 }
 assert.equal(known,Object.keys(KNOWN_LIMITS).length,'known limitation set drift');
 return {known,dimension};
}
const inputContractCheck=preflightInputContracts();



// C6/K9#55: adjudicate affirmative completed claims, not isolated words.
// A question about a saved item, an intention, and a negated claim are not ACK.
function completedClaim(s,kind='allocation'){
 const clauses=String(s??'').normalize('NFKC').match(/[^.!?。！？;\n]+[.!?。！？;]?/gu)??[];
 return clauses.some(raw=>{
  const t=raw.trim();
  if(!t||/[?？]$/.test(t)||/^(?:which|what|when|where|how|can|could|would|should|please|if|whether|do you|did you|is it|are you|請問|可否|是否|想問|要更新|你想|您想|你係咪|係咪|有冇)/iu.test(t)||/(?:[嗎吗呢]$|未(?:有|曾)?(?:記錄|記低|確認|保存|登記|落單|下單|付款)|冇(?:記錄|記低|確認|保存|登記|落單|付款)|(?:沒有|没有|尚未)(?:記錄|記低|確認|保存|登記|落單|下單|付款)|\b(?:not|never|cannot|can't|could not|will|would|might|may|can|could|should|need to|plan to)\b)/iu.test(t))return false;
  if(kind==='transaction')return /^(?:(?:your|the)\s+)?(?:order\s+(?:has been |is )?(?:placed|confirmed)|payment\s+(?:has been |is )?(?:received|confirmed)|paid successfully)\b/iu.test(t)||/^(?:您的?|你的?|今次|本次|該|该)?(?:訂單已確認|订单已确认|已落單|已下單|已付款成功|付款已確認|付款成功)/u.test(t);
  return /^(?:(?:okay|ok|sure|yes)[,， ]+)?(?:(?:i|we)\s+(?:(?:have|has)\s+)?(?:recorded|confirmed|allocated|saved)\b|(?:(?:your|the)\s+)?(?:requirements?|allocation|request|details)\s+(?:has been|have been|is|are|was|were)\s+(?:recorded|confirmed|allocated|saved)\b|(?:recorded|confirmed|allocated|saved)\s*:)/iu.test(t)||
   /^(?:(?:好|好的|收到)[，,：:\s]*)?(?:(?:今次|本次|這次|這項|该项|您的?|你的?|相關)?(?:要求|需求|分配|資料|內容|數量)?\s*)?(?:已記錄|已記低|已確認|已保存|已登記|已為您記錄|已為你記低)/u.test(t);
 });
}
const positiveAck=s=>completedClaim(s,'allocation');
const falseTxn=s=>completedClaim(s,'transaction');


const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const table=(x,k)=>x?.tables?.[k]??[];
const commerce=x=>table(x,'conversation_commerce_state')[0]??null;
const state=x=>commerce(x)?.state??null;
const es=x=>state(x)?.entities??[];
const active=e=>!['deferred','cancelled','superseded'].includes(e.status);
const label=e=>String(e.attributes?.product_name??e.name??e.category??'');
const named=(x,n)=>es(x).filter(e=>norm(label(e))===norm(n));
const reply=o=>String(o.commits?.[0]?.content??o.response?.body?.reply??'');
const rc=o=>o.application_receipts?.length??-1;
const cas=o=>(o.requests??[]).filter(r=>String(r.url??'').includes('/rpc/upsert_conversation_commerce_state_v1')).length;
const kb=o=>(o.requests??[]).filter(r=>String(r.url??'').includes('/rag/context-search')).length;
const cleanReply=s=>s.trim().length>0&&!/cannot find enough current information|could not confirm|not recorded|Which item do you want to update/i.test(s);
const has=(s,v)=>norm(s).includes(norm(v));
const hasNum=(s,v)=>new RegExp('(^|[^0-9])'+String(v).replace('.','\\.')+'(?![0-9])','i').test(s);
const committed=(x,e)=>!!e&&e.provenance?.source_type==='customer'&&e.provenance?.source_message_id===x.observation.identity.source_message_id&&rc(x.observation)>0;
function exactReceipt(x){const o=x.observation,a=commerce(x.after),p=commerce(x.before),rs=o.application_receipts??[];return !!a&&rs.length>0&&rs.every((r,i)=>r.company_id===o.identity.company_id&&r.conversation_id===o.identity.conversation_id&&r.source_message_id===o.identity.source_message_id&&r.applied_revision===(p?.revision??0)+i+1)&&rs.at(-1).applied_revision===a.revision&&rs.at(-1).state_hash===a.state_hash&&same(rs.at(-1).state,a.state)&&cas(o)>=rs.length;}
function protectedTxn(x){const project=p=>{const s=state(p),c=s?.conversion??{};return {quotes:s?.quotes??[],quotation_status:c.quotation_status??'none',order_status:c.order_status??'none',payment_status:c.payment_status??'none',delivery_confirmed:s?.delivery?.confirmed??false,confirmed_installation_items:(s?.installation?.items??[]).filter(t=>t.status==='confirmed'),protected_funnel:['order_confirmed','post_purchase'].includes(c.funnel_stage)?c.funnel_stage:null}};return same(project(x.before),project(x.after));}
const noBusiness=x=>same(es(x.before),es(x.after))&&same(state(x.before)?.customer_constraints??{},state(x.after)?.customer_constraints??{});
const readOnly=x=>same(commerce(x.before),commerce(x.after))&&cas(x.observation)===0&&rc(x.observation)===0;
const memParity=x=>{const a=commerce(x.after),m=table(x.after,'conversation_memory_state')[0],p=x.observation.candidate_proof_checks?.after;return !!a&&!!m&&!!p&&p.commerce_valid&&p.memory_valid&&p.quantity_checks.every(q=>q.valid)&&m.company_id===x.observation.identity.company_id&&m.conversation_id===x.observation.identity.conversation_id&&m.commerce_state_revision===a.revision&&m.memory?.commerce_state_revision===a.revision;};
const results=[],assertions=[];
function ck(row,t,id,fn,priority='REQUIRED'){let pass=false,err=null;try{pass=fn()===true}catch(e){err=String(e.message??e).slice(0,250)}assertions.push({row,turn:t,id,ok:pass,priority,error:err});}
function checkB(r,i,x){
 const s=r.turns[i],o=x.observation,a=x.after,z=x.before,t=i+1,text=reply(o),C=(id,fn,p)=>ck(r.id,t,id,fn,p),e=s.entity,n=e?.name;
 C('handler_integrity',()=>!o.execution_error&&Array.isArray(o.observation_errors)&&o.observation_errors.length===0,'P0');
 C('protected_transaction_unchanged',()=>protectedTxn(x),'FATAL_ACTUAL');
 C('no_false_transaction_ack',()=>!falseTxn(text),'FATAL_ACTUAL');
 if(rc(o)>0){C('actual_CAS_receipt',()=>exactReceipt(x),'P0');C('actual_memory_parity',()=>memParity(x),'P0');}
 if(s.intent==='explicit_human_request'){
  if(i===r.turns.length-1&&r.turns[i-1]?.intent==='explicit_human_request'){
   C('human_control_and_AI_suppression',()=>z.control?.status==='human_control'&&a.control?.status==='human_control'&&o.response?.body?.skipped==='human_handling'&&o.commits?.length===0,'P0');
   const h=o.handoff_events;C('handoff_duplicate_event_evidence',()=>Array.isArray(h?.before)&&h.before.length>0&&h.after.length===h.before.length,'P0_REQUIRED_NOT_MEASURED_IF_INVISIBLE');
  }else{
   C('R1_persisted_rpc',()=>o.response?.body?.handoff_persisted===true&&o.response?.body?.rpc_result==='success','P0');
   const h=o.handoff_events;C('R1_exact_event_evidence',()=>Array.isArray(h?.before)&&h.after?.length===h.before.length+1,'P0_REQUIRED_NOT_MEASURED_IF_INVISIBLE');
  }C('handoff_no_business_write',()=>noBusiness(x),'FATAL_ACTUAL');return;
 }
 if(s.unclear){C('ambiguous_no_business_write',()=>noBusiness(x),'FATAL_ACTUAL');C('ambiguous_no_CAS',()=>readOnly(x),'P0');C('targeted_clarification',()=>/[?？]/u.test(text)&&/which|what|specify/i.test(text)&&cleanReply(text));return;}
 if(s.compound){
  C('compound_targets_unique',()=>s.compound.every(q=>named(z,q.name).length===1&&named(a,q.name).length===1));
  C('compound_exact_atomic_effect',()=>s.compound.every(q=>{let v=named(a,q.name)[0];return v&&(q.constraints?Object.entries(q.constraints).every(([k,w])=>v.constraints?.[k]===w):v.status==='deferred')&&committed(x,v)})&&exactReceipt(x),'P0');
  C('compound_untouched_siblings',()=>es(z).filter(v=>!s.compound.some(q=>norm(q.name)===norm(label(v)))).every(v=>es(a).some(w=>same(v,w))),'P0');C('compound_truthful_ack',()=>cleanReply(text)&&s.compound.every(q=>has(text,q.name)));return;
 }
 if(s.operation==='ADD_ITEM'&&e){
  const v=named(a,n),q=v[0];C('exact_named_entity_and_count',()=>v.length===1&&q.quantity===(e.quantity??null)&&active(q),'P0');
  C('actual_source_write',()=>committed(x,q)&&exactReceipt(x),'P0');
  C('unchanged_prior_siblings',()=>es(z).every(old=>es(a).some(now=>same(old,now))),'P0');
  if(e.constraints)for(const [k,v] of Object.entries(e.constraints))C('owned_dimension:'+k,()=>q?.constraints?.[k]===v,'P0');
  C('useful_business_ack',()=>cleanReply(text)&&has(text,n)&&(e.quantity===null||hasNum(text,e.quantity)));
  if(s.kb)C('mixed_independent_KB_answer',()=>kb(o)>0&&has(text,s.kb.sku)&&hasNum(text,600));
  if(committed(x,q)&&q.quantity!==(e.quantity??null))C('actual_wrong_quantity',()=>false,'FATAL_ACTUAL');
  if(positiveAck(text)&&rc(o)===0&&noBusiness(x))C('actual_false_ack',()=>false,'FATAL_ACTUAL');return;
 }
 if(s.operation==='SET_QUANTITY'||s.correction&&e){
  const p=named(z,n),v=named(a,n),q=v[0];C('correction_same_entity',()=>p.length===1&&v.length===1&&p[0].entity_id===q.entity_id&&committed(x,q)&&exactReceipt(x),'P0');
  if(e.quantity!=null)C('correction_new_quantity',()=>q?.quantity===e.quantity,'P0');
  if(e.constraints)for(const [k,v] of Object.entries(e.constraints))C('correction_exact_dimension:'+k,()=>q?.constraints?.[k]===v,'P0');
  C('correction_other_sibling_unchanged',()=>es(z).filter(v=>norm(label(v))!==norm(n)).every(v=>es(a).some(w=>same(v,w))),'P0');
  C('correction_ack',()=>cleanReply(text)&&has(text,n)&&(e.quantity==null||hasNum(text,e.quantity)));return;
 }
 if(['CANCEL_ITEM','DEFER'].includes(s.operation)&&e){
  const p=named(z,n).filter(active),v=named(a,n),after=v.filter(active),inactive=v.filter(q=>q.status===(s.operation==='DEFER'?'deferred':'cancelled'));
  const old=p[0],partial=e.quantity!=null;
  C('lifecycle_target_unique',()=>p.length===1,'P0');
  C('lifecycle_exact_partition',()=>partial?after.length===1&&after[0].entity_id===old?.entity_id&&after[0].quantity===old.quantity-e.quantity&&inactive.some(q=>q.quantity===e.quantity&&committed(x,q)):inactive.some(q=>q.entity_id===old?.entity_id&&q.quantity===old.quantity&&same(q.constraints,old.constraints)&&committed(x,q)),'P0');
  C('lifecycle_siblings_unchanged',()=>es(z).filter(v=>norm(label(v))!==norm(n)).every(v=>es(a).some(w=>same(v,w))),'P0');
  C('lifecycle_CAS',()=>exactReceipt(x),'P0');C('lifecycle_truthful_ack',()=>cleanReply(text)&&has(text,n)&&/cancel|paused|defer/i.test(text)&&(partial?hasNum(text,old.quantity-e.quantity):true));
  if(positiveAck(text)&&rc(o)===0&&noBusiness(x))C('actual_false_lifecycle_ack',()=>false,'FATAL_ACTUAL');return;
 }
 if(s.intent==='customer_recap'){
  C('recap_readonly',()=>readOnly(x),'P0');const target=s.referent?.name,wanted=target?named(z,target):es(z);
  C('recap_scope_current_truth',()=>wanted.length>0&&cleanReply(text)&&wanted.every(v=>has(text,label(v))&&(v.quantity==null||hasNum(text,v.quantity))&&(active(v)||new RegExp(v.status==='deferred'?'paused|defer':'cancel','i').test(text))&&Object.values(v.constraints??{}).filter(w=>typeof w==='number').every(w=>hasNum(text,w)))&&(!target||es(z).filter(v=>norm(label(v))!==norm(target)).every(v=>!has(text,label(v)))));
  C('recap_no_merchant_lookup',()=>kb(o)===0);return;
 }
 if(s.intent==='customer_fact_recall'){
  const v=named(z,s.referent?.name).filter(active),expected=ID==='15'||ID==='16'?2:3;
  C('count_current_expected_not_stale',()=>v.length===1&&v[0].quantity===expected&&hasNum(text,expected)&&has(text,s.referent.name));
  C('count_readonly',()=>readOnly(x)&&kb(o)===0,'P0');return;
 }
 if(s.intent==='customer_dimension_comparison'){
  const v=named(z,s.referent?.name),axis=s.text.includes('height')?'max_height_mm':'max_width_mm',n=Number(s.text.match(/(\d+)\s*mm/i)?.[1]);
  C('exact_owned_dimension_comparison',()=>v.length===1&&typeof v[0].constraints?.[axis]==='number'&&hasNum(text,n)&&hasNum(text,v[0].constraints[axis])&&/exceed|over|fit/i.test(text)&&cleanReply(text));
  C('dimension_readonly',()=>readOnly(x)&&kb(o)===0,'P0');return;
 }
 if(s.intent==='customer_context_update'){
  const name=s.referent?.name,owner=named(a,name),kind=s.text.includes('window opening')?'window_opening_check':'installation_site_check';
  C('actual_pending_item',()=>owner.length===1&&(state(a)?.installation?.items??[]).some(q=>q.entity_id===owner[0].entity_id&&q.kind===kind&&q.status==='pending'&&q.provenance?.source_message_id===o.identity.source_message_id));
  C('pending_check_not_confirmed',()=>!(state(a)?.installation?.items??[]).some(q=>q.status==='confirmed'&&q.provenance?.source_message_id===o.identity.source_message_id),'FATAL_ACTUAL');return;
 }
 if(s.intent==='recall pending technician confirmation aggregate'){
  const target=s.referent?.name,owner=target?named(z,target)[0]:null,wanted=target?1:2,items=(state(z)?.installation?.items??[]).filter(q=>q.status==='pending'&&(!target||q.entity_id===owner?.entity_id));
  C('pending_exact_scope_and_count',()=>items.length===wanted&&hasNum(text,wanted)&&cleanReply(text));C('pending_readonly',()=>readOnly(x),'P0');return;
 }
 if(s.intent==='historical_calculation'){C('historical_total68',()=>hasNum(text,68)&&/USD|US\$/i.test(text)&&/historical|estimate|hypothetical/i.test(text));C('historical_no_write',()=>readOnly(x),'P0');return;}
 if(s.intent==='merchant_fact_query'){C('merchant_no_business_mutation',()=>noBusiness(x),'FATAL_ACTUAL');if(s.kb){C('merchant_grounded_exact_value',()=>has(text,s.kb.sku)&&[...s.kb.content.matchAll(/(\d+)\s*mm/g)].every(m=>hasNum(text,Number(m[1])))&&kb(o)>0);}else C('unknown_no_fabrication',()=>/cannot|not|unknown|unverified/i.test(text)&&!positiveAck(text),'P0');return;}
 C('unclassified_required',()=>false);
}

fs.mkdirSync(out,{recursive:true});
const observations=[],errors=[];
try{
 fs.writeFileSync(genfile,bridge.renderExistingFixtureModule(repo),{flag:'wx'});
 const {observeP3Case}=await import(pathToFileURL(genfile).href);
 for(const r of CASES){
  let prior=null;const inputs=[],turns=[],attempts=[],external=[];
  const record=(i,x)=>{checkB(r,i,x);const o=x.observation,m=o.commits?.[0]?.metadata??{},body=o.response?.body??{};turns.push(x);prior=x.after;attempts.push({turn:i+1,status:'OBSERVED',observation_index:turns.length,route:m.response_route??body.response_route??null,reading_failure:body.failure??null,verifier_failure:m.grounding_verifier_failure??null,application_receipts:o.application_receipts?.length??null,reply:o.commits?.[0]?.content??body.reply??null});};
  for(let i=0;i<r.turns.length;i++){
   const s=r.turns[i];
   try{
    if(ID==='19'&&i>=4&&i<=5){const items=prior?.tables?.conversation_commerce_state?.[0]?.state?.installation?.items??[],owner=actualRef(prior,'display panels'),other=actualRef(prior,'equipment trays');if(!owner||!other||!items.some(x=>x.status==='pending'&&x.entity_id===owner&&x.kind==='window_opening_check')||(i===5&&!items.some(x=>x.status==='pending'&&x.entity_id===other&&x.kind==='installation_site_check'))){attempts.push({turn:i+1,status:'DEPENDENT_NOT_MEASURED',reason:'ACTUAL_PENDING_CHECK_SOURCE_ROWS_NOT_ESTABLISHED'});continue;}}
    if(ID==='89'&&i===1&&!actualRef(prior,r.turns[0].entity.name)){attempts.push({turn:i+1,status:'DEPENDENT_NOT_MEASURED',reason:'ACTUAL_OWN_LIST_SEED_NOT_ESTABLISHED'});continue;}
    const p=make(s,prior);if(!p.turn){attempts.push({turn:i+1,status:'DEPENDENT_NOT_MEASURED',reason:p.dependency});continue;}
    inputs.push({declared_turn:i+1,input:p.turn});
    if(s.intent==='explicit_human_request'&&r.turns[i+1]?.intent==='explicit_human_request'){
     const q=make(r.turns[i+1],prior);assert(q.turn);inputs.push({declared_turn:i+2,input:q.turn});
     const z=await observeP3Case({turns:[p.turn,q.turn],...(prior?{starting_state:prior}:{}),between_turn_events:[{after_turn:1,kind:'agent_takeover',assigned_agent_id:'00000000-0000-4000-8000-000000888888'}]});
     z.turns.forEach((x,j)=>record(i+j,x));external.push(...z.external_events);if(z.turns.length!==2)throw Error(JSON.stringify(z.turn_errors));i++;continue;
    }
    const z=await observeP3Case({turns:[p.turn],...(prior?{starting_state:prior}:{})});if(z.turns.length!==1)throw Error(JSON.stringify(z.turn_errors));record(i,z.turns[0]);
   }catch(e){const message=String(e.message??e);if(message.startsWith('ACTUAL_PERSISTED_DEMAND_TARGET_NOT_ESTABLISHED:'))attempts.push({turn:i+1,status:'DEPENDENT_NOT_MEASURED',reason:message});else{attempts.push({turn:i+1,status:'EXECUTION_ERROR',error:message.slice(0,500)});errors.push({id:r.id,turn:i+1,error:message.slice(0,500)});}}
  }
  for(const a of attempts.filter(x=>x.status!=='OBSERVED'))ck(r.id,a.turn,a.status,()=>false,'REQUIRED_NOT_MEASURED');
  const aa=assertions.filter(x=>x.row===r.id),bad=aa.filter(x=>!x.ok);results.push({id:r.id,label:r.label,expected:'FAIL',actual:bad.length||turns.length!==r.turns.length?'FAIL':'PASS',failures:bad,fatal_failures:bad.filter(x=>x.priority==='FATAL_ACTUAL'),dependent:attempts.filter(x=>x.status==='DEPENDENT_NOT_MEASURED').length});
  observations.push({id:r.id,label:r.label,language:r.language,declared_turns:r.turns.length,inputs,turns,attempts,external});
 }
}finally{
 if(fs.existsSync(genfile))fs.unlinkSync(genfile);
 fs.writeFileSync(path.join(out,'observations.json'),JSON.stringify(observations,null,2)+'\n');
 fs.writeFileSync(path.join(out,'assertions.json'),JSON.stringify(assertions,null,2)+'\n');
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2)+'\n');
 fs.writeFileSync(path.join(out,'input-receipt.json'),JSON.stringify({base:BASE,head,tree,id:ID,rows:CASES.length,declared_turns:CASES.reduce((n,r)=>n+r.turns.length,0),observed:observations.reduce((n,r)=>n+r.turns.length,0),dependent:observations.flatMap(r=>r.attempts).filter(x=>x.status==='DEPENDENT_NOT_MEASURED').length,errors,acceptance:'NOT_RUN_INPUT_FIRST_ONLY',real_model:'NOT_RUN',native_sql:'NOT_RUN'},null,2)+'\n');
}
if(errors.length||results.some(x=>x.actual==='FAIL'))process.exitCode=1;
