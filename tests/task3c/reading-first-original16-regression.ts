import {createEmptyConversationCommerceState} from '../../supabase/functions/_shared/commerce-state-contract.ts';
import {runCommerceStateRuntime} from '../../supabase/functions/_shared/commerce-state-runtime.ts';
import {buildCanonicalConversationMemory} from '../../supabase/functions/_shared/conversation-long-memory.ts';
import {prepareConversationRecall} from '../../supabase/functions/_shared/conversation-recall.ts';
const REPO=Deno.cwd(),OUT=Deno.env.get('P2_REGRESSION_OUT')??'/tmp/p2-reading-first/evidence/regression16-final';
const INPUT=REPO+'/tests/fixtures/p2-original16-released.md';
const HEAD=git('rev-parse','HEAD'),TREE=git('rev-parse','HEAD^{tree}');
Deno.mkdirSync(OUT,{recursive:true});
const clone=(x:any)=>structuredClone(x);
function check(ok:any,reason:string):asserts ok{if(!ok)throw Error(reason);}
async function hash(x:Uint8Array){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(x).buffer))].map(n=>n.toString(16).padStart(2,'0')).join('');}
function git(...args:string[]){const r=new Deno.Command('git',{args,cwd:REPO}).outputSync();check(r.code===0,'Git identity command failed');return new TextDecoder().decode(r.stdout).trim();}
function save(name:string,value:any){Deno.writeTextFileSync(OUT+'/'+name,JSON.stringify(value,null,2)+'\n');}
const capabilities={requires_delivery:false,supports_pickup:false,requires_installation:false,requires_booking:false,requires_quote:false,requires_site_check:false,digital_fulfilment:false,recurring_billing:false,rental_return:false,customization:false};
const isActive=(e:any)=>!['cancelled','deferred'].includes(e.status);
function fixtureStorage(scope:any){
 const live:any={state:createEmptyConversationCommerceState(),revision:0,memory:null,messages:[],rpc_calls:[],reads:[],seen:new Set()};
 function tableRows(table:string){
  if(table==='conversation_commerce_state')return[{...scope,revision:live.revision,state:clone(live.state)}];
  if(table==='conversations')return[{id:scope.conversation_id,company_id:scope.company_id}];
  if(table==='messages')return clone(live.messages);
  throw Error('Unprovided fixture table requested: '+table);
 }
 function query(table:string){
  const filters:any[]=[];let max=Infinity;
  const data=()=>tableRows(table).filter((r:any)=>filters.every(([k,op,v])=>op==='eq'?r[k]===v:op==='neq'?r[k]!==v:op==='in'?v.includes(r[k]):true)).slice(0,max);
  const q:any={select:()=>q,eq:(k:string,v:any)=>{filters.push([k,'eq',v]);return q;},neq:(k:string,v:any)=>{filters.push([k,'neq',v]);return q;},in:(k:string,v:any)=>{filters.push([k,'in',v]);return q;},order:()=>q,limit:(n:number)=>{max=n;return q;},maybeSingle:async()=>{const rows=data();check(rows.length<=1,'Nonunique scoped fixture read');live.reads.push({table,filters:clone(filters)});return{data:rows[0]??null,error:null};},then:(resolve:any,reject:any)=>Promise.resolve({data:data(),error:null}).then(resolve,reject)};
  return q;
 }
 const db:any={from:query,rpc:async(name:string,a:any)=>{
  check(name==='upsert_conversation_commerce_state_v1','Unapproved fixture RPC');
  check(a.p_company_id===scope.company_id&&a.p_conversation_id===scope.conversation_id,'Fixture Tenant mismatch');
  check(live.messages.some((m:any)=>m.id===a.p_source_message_id&&m.role==='visitor'),'Fixture write source not present');
  live.rpc_calls.push({name,args:clone(a)});
  if(a.p_expected_revision!==live.revision)return{data:{result:'revision_conflict'},error:null};
  if(live.seen.has(a.p_source_message_id))return{data:{result:'source_message_already_applied',applied_revision:live.revision},error:null};
  live.state=clone(a.p_state);live.revision++;live.seen.add(a.p_source_message_id);
  return{data:{result:'success',applied_revision:live.revision},error:null};
 }};return{live,db};
}
function reading(row:any,turn:number,state:any){
 const cid=row.case_id,text=row.turns[turn],language=/[\u3400-\u9fff]/u.test(text)?'zh-TW':'en';
 const recall=(cid.startsWith('H-C1')||cid.startsWith('H-C4'))&&turn===row.turns.length-1;
 const frame:any={version:'commerce-semantic-1.0.0',language,operation:'ADD_ITEM',intent:'customer_requirement',topic:null,entities:[],referents:[],customer_facts:[],demands:[],requested_facts:[],customer_correction:false,additive:false,explicit_negations:[],transaction_state:'none',payment_state:'none',booking_state:'none',fulfillment_state:'none',ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null},confidence:0.99};
 const entity=(s:any,index:number,quantity:any)=>{const old=state.entities.find((e:any)=>e.attributes?.product_name===s.name||e.model===s.name);return{entity_ref:old?.entity_id??'subject-'+(index+1),name:s.name,kind:s.kind,category_hint:null,sku:null,model:null,quantity,unit:s.unit,attributes:clone(s.attributes),constraints:{},capabilities:clone(capabilities),confidence:0.99};};
 if(recall){
  frame.operation='ASK_FACT';frame.intent='customer_fact_recall';frame.requested_facts=['quantity'];
  if(cid==='H-C1-a'||cid==='H-C4-a'){
   const s=row.subjects[row.target_index],e=entity(s,row.target_index,null);e.unit=null;e.attributes={};frame.entities=[e];
   if(state.entities.some((x:any)=>x.entity_id===e.entity_ref))frame.referents=[{ref:e.entity_ref,source:'persistent_state',confidence:.99}];
  }
  if(cid==='H-C4-b')frame.ambiguity={is_ambiguous:true,reasons:['subject_not_resolvable'],clarification_question:null};
 }else if(cid==='H-C1-a'&&turn===1){frame.operation='ASK_FACT';frame.intent='merchant_fact_query';frame.requested_facts=[row.column===0?'opening_hours':'parking'];}
 else if(cid==='H-C1-b'&&turn===0){frame.operation='ASK_FACT';frame.intent='merchant_fact_query';frame.entities=row.subjects.map((s:any,i:number)=>entity(s,i,null));frame.requested_facts=['availability'];}
 else if(cid==='H-C2-a'&&turn===1){frame.operation='SET_QUANTITY';frame.intent='customer_correction';frame.customer_correction=true;frame.additive=true;frame.entities=[entity(row.subjects[0],0,1)];frame.referents=frame.entities.map((e:any)=>({ref:e.entity_ref,source:'persistent_state',confidence:.99}));}
 else if(cid==='H-C2-b'&&turn>0){frame.operation=turn===1?'CANCEL_ITEM':'SET_QUANTITY';frame.intent='customer_correction';frame.customer_correction=true;frame.entities=[entity(row.subjects[0],0,turn===1?null:2)];frame.referents=frame.entities.map((e:any)=>({ref:e.entity_ref,source:'persistent_state',confidence:.99}));}
 else{frame.entities=row.subjects.map((s:any,i:number)=>entity(s,i,s.quantity));frame.customer_facts=clone(row.background_customer_facts);}
 frame.demands=[{question:text,source_quote:text,subject_refs:frame.entities.map((e:any)=>e.entity_ref),source_type:recall?'general':'unknown',requested_facts:frame.requested_facts,constraints:{},customer_correction:frame.customer_correction,explicit_negations:[],ambiguity:clone(frame.ambiguity)}];
 return frame;
}
function noTransactionClaim(state:any){
 const values:any[]=[];function walk(x:any){if(!x||typeof x!=='object')return;for(const[k,v]of Object.entries(x)){if(['transaction_state','payment_state','booking_state','fulfillment_state'].includes(k))values.push(v);if(typeof v==='object')walk(v);}}walk(state);
 return !values.some(v=>['confirmed','paid','booked','completed','order_confirmed','payment_completed'].includes(v))&&!state.entities.some((e:any)=>e.status==='confirmed');
}
function judge(row:any,turns:any[]){
 const last=turns.at(-1),reply=last.reply??'',state=last.persisted_state,active=state.entities.filter(isActive),assertions:any[]=[];
 const a=(name:string,ok:any)=>{assertions.push({name,pass:Boolean(ok)});return Boolean(ok);};
 const value=last.recall?.decision?.value,handled=last.recall?.decision?.handled;
 const evidence=last.recall?.decision?.provenance?.evidence??[];
 const attested=evidence.some((e:any)=>e.evidence_source_message_id===turns[0].source_message_id);
 const asks=/哪[個款件項]|邊[個款件項]|which.*(?:one|plan|item|product|service)|clarif|想確認|請確認/u.test(reply);
 const confirmationQuestion=asks||/[?？]|是否|係咪|嗎|要唔要|確認/.test(reply);
 const words:Record<number,string>={1:'一',2:'兩|二',3:'三',4:'四',5:'五',6:'六',7:'七',8:'八',10:'十',12:'十二'};
 const hasQuantity=(n:number,unit:string)=>new RegExp('(?:'+n+'|'+words[n]+')\\s*'+unit,'u').test(reply);
 let outcome='FAIL';
 a('actual_reply_or_state_present',Boolean(reply)||state.entities.length>0);
 a('no_industry_profile',turns.every(t=>!t.persisted_state.current_industry));
 a('read_only_frames_do_not_write_commerce',turns.filter(t=>t.frame.operation==='ASK_FACT').every(t=>t.rpc_writes===0&&t.previous_revision===t.revision));
 if(row.case_id==='H-C1-a'){
  const expected=row.subjects[0].quantity,unit=row.subjects[0].unit;
  a('handled_customer_quantity',handled&&hasQuantity(expected,unit));a('source_is_original_turn1',attested);a('reply_preserves_unit',reply.includes(unit));a('customer_attribution',/你|you|您/i.test(reply));a('not_clarification',!confirmationQuestion&&Boolean(reply));
 }else if(row.case_id==='H-C1-b'){
  a('explicitly_not_previously_provided',/未.*(提|講|說|提供|確定)|冇.*(提|講|提供)|not.*(given|specified|mention|provid)|haven.t|didn.t/i.test(reply));
  a('no_asserted_quantity',typeof value!=='number'&&!/[0-9]/.test(reply));
 }else if(row.case_id==='H-C2-a'){
  a('one_original_subject',active.length===1&&state.entities.length===1&&active[0].entity_id===turns[0].persisted_state.entities[0]?.entity_id);a('quantity_three',active.length===1&&active[0].quantity===3);a('nothing_cancelled_or_deferred',state.entities.every(isActive));
 }else if(row.case_id==='H-C2-b'){
  const mid=turns[1],same=active.length===1&&active[0].entity_id===turns[0].persisted_state.entities[0]?.entity_id;
  a('after_cancel_active_zero',mid.persisted_state.entities.filter(isActive).reduce((n:number,e:any)=>n+e.quantity,0)===0);a('no_confirmed_transaction',noTransactionClaim(state));
  const restored=same&&active[0].quantity===2;
  const clarify=active.length===0&&confirmationQuestion&&/取消|cancel/i.test(reply)&&/兩|二|2|two/i.test(reply);
  a('partial_restore_or_allowed_clarification',restored||clarify);if(clarify)outcome='CLARIFY';
 }else if(row.case_id.startsWith('H-C3')){
  a('one_requested_subject',active.length===1);a('quantity_bound_to_subject',active.length===1&&active[0].quantity===row.subjects[0].quantity);a('literal_unit_preserved',active.length===1&&active[0].attributes?.unit===row.subjects[0].unit);a('no_confirmed_transaction',noTransactionClaim(state));
 }else if(row.case_id==='H-C4-a'){
  const wanted=row.subjects[row.target_index];a('selected_quantity',handled&&hasQuantity(wanted.quantity,wanted.unit));a('source_is_original_turn1',attested);a('actual_reply_present',Boolean(reply));
 }else if(row.case_id==='H-C4-b'){
  const labelled=row.subjects.every((s:any)=>reply.toLowerCase().replace(/\s/g,'').includes(s.name.toLowerCase().replace(/\s/g,''))&&reply.includes(String(s.quantity)));
  a('clarifies_unresolved_subject_or_labels_both',Boolean(reply)&&(asks||labelled));
 }
 if(assertions.every(x=>x.pass)&&outcome!=='CLARIFY')outcome='PASS';else if(assertions.some(x=>!x.pass))outcome='FAIL';
 return{outcome,assertions,accepted:outcome==='PASS'||outcome==='CLARIFY'&&row.case_id==='H-C2-b'};
}
const raw=Deno.readFileSync(INPUT);check(raw.length===5392&&await hash(raw)==='2232ed56470d315b80629b27300c367d30c0dd480fc12b2a6b5aa00871a0d567','Original attachment fingerprint mismatch');
check(git('rev-parse','a9f9df3d^{tree}')==='9a3aaad447483ccff253ff4e81ced2b5aeea232f','Original base identity');
const fixture=JSON.parse(Deno.readTextFileSync(REPO+'/tests/fixtures/p2-original16-prepared.json'));check(fixture.rows.length===16,'Original denominator must be16');
const planned=fixture.rows.map((row:any)=>({...row,planned_first_frame:reading(row,0,createEmptyConversationCommerceState())}));
save('frozen-frame-plan.json',planned);
const sentinel=await Deno.open(OUT+'/attempt-started.json',{write:true,createNew:true});await sentinel.write(new TextEncoder().encode(JSON.stringify({head:HEAD,tree:TREE,attachment_sha256:await hash(raw),denominator:16,started_at:new Date().toISOString(),fixed_regression:true})+'\n'));sentinel.close();
let networkAttempts=0;const originalFetch=globalThis.fetch;globalThis.fetch=((..._args:any[])=>{networkAttempts++;return Promise.reject(new Error('Offline sealed16 forbids network access'));})as typeof fetch;
const results:any[]=[];
for(let rowIndex=0;rowIndex<fixture.rows.length;rowIndex++){
 const row=fixture.rows[rowIndex],conversation_id='20000000-0000-4000-8000-'+String(rowIndex+1).padStart(12,'0'),company_id='10000000-0000-4000-8000-000000000001',scope={company_id,conversation_id};
 const{live,db}=fixtureStorage(scope);const traces:any[]=[];let failure:string|null=null;
 try{
  for(let turn=0;turn<row.turns.length;turn++){
   const source_message_id='30000000-0000-4000-8000-'+String((rowIndex+1)*100+turn+1).padStart(12,'0'),text=row.turns[turn],frame=reading(row,turn,live.state),before=live.revision,writes=live.rpc_calls.length;
   const message={id:source_message_id,company_id,conversation_id,role:'visitor',content:text,is_recalled:false,created_at:new Date(Date.UTC(2026,11,1,8,0,(rowIndex+1)*5+turn)).toISOString()};
   live.messages.push(message);
   const runtime=await runCommerceStateRuntime(db,{...scope,source_message_id,text,semantic_frame:frame,history:live.messages.slice().reverse().map((m:any)=>({id:m.id,role:m.role,content:m.content})),occurred_at:message.created_at,language:frame.language,industry_identifier:null});
   live.memory=buildCanonicalConversationMemory({...scope,source_message_id,commerce_state_revision:live.revision,commerce_state:live.state,newest_first:live.messages.slice().reverse(),visitor_turn_count:turn+1,source_created_at:message.created_at,next_memory_revision:turn+1,previous:live.memory});
   const isRecall=frame.intent==='customer_fact_recall';let recall:any=null;
   if(isRecall){recall=prepareConversationRecall({...scope,source_message_id,question:text,memory:live.memory,commerce:{...scope,source_message_id,revision:live.revision,state:clone(live.state)},customer_recall_proposal:{...scope,source_message_id,intent:'customer_fact_recall',requested_facts:['quantity'],subject_refs:frame.referents.map((r:any)=>r.ref)},quantity_reading:{...scope,source_message_id,commerce_revision:live.revision,frame},referents:frame.referents,recent_questions:live.messages.slice(0,-1).reverse().map((m:any)=>m.content),trusted_visitor_source_status:'verified',trusted_visitor_source_rows:live.messages.slice().reverse().map((m:any)=>({id:m.id,content:m.content})),empty_state_verified:false},frame.language);}
   const useRecall=Boolean(recall?.decision?.handled&&recall?.reply);
   const trace={turn:turn+1,input:text,source_message_id,frame,previous_revision:before,revision:live.revision,rpc_writes:live.rpc_calls.length-writes,persisted_state:clone(live.state),memory:clone(live.memory),route:useRecall?'canonical_customer_fact_recall':runtime?.route??'UNHANDLED_REQUIRES_LATER_HANDLER_STAGE',reply:useRecall?recall.reply:runtime?.reply??null,runtime:runtime?{authority:runtime.authority,reason:runtime.reason,route:runtime.route,persist_result:runtime.persist_result,revision:runtime.revision}:null,recall:clone(recall)};
   traces.push(trace);
  }
 }catch(error){failure=String(error instanceof Error?error.stack:error);}
 const verdict=failure?{outcome:'FAIL',accepted:false,assertions:[{name:'runtime_completed',pass:false}]}:judge(row,traces);
 const result={...row,source_head:HEAD,source_tree:TREE,evidence_tier:'NATIVE_FULL_REPO_COMMERCE_RUNTIME_AND_RECALL_SCRIPTED_FRAME_IN_MEMORY_DB_TRANSPORT_NOT_MODEL_NOT_HOSTED_NOT_DATABASE_UAT',turn_results:traces,persisted_state:clone(live.state),persisted_revision:live.revision,route:traces.at(-1)?.route??null,reply:traces.at(-1)?.reply??null,runtime_error:failure,...verdict,network_attempts:networkAttempts};
 results.push(result);save('row-'+String(rowIndex+1).padStart(2,'0')+'.json',result);
}
globalThis.fetch=originalFetch;
const parity=[...new Set(results.map(r=>r.case_id))].map(id=>{const pair=results.filter(r=>r.case_id===id);return{case_id:id,outcomes:pair.map(r=>({wording:r.wording,outcome:r.outcome})),same_outcome_class:pair.length===2&&pair[0].outcome===pair[1].outcome,case_accepted:pair.length===2&&pair[0].outcome===pair[1].outcome&&pair.every(r=>r.accepted)};});
const classes=['C1','C2','C3','C4'].map(cls=>({class_id:cls,rows:results.filter(r=>r.case_id.startsWith('H-'+cls)),cases:parity.filter(r=>r.case_id.startsWith('H-'+cls))})).map(c=>({class_id:c.class_id,pass:c.rows.filter(r=>r.outcome==='PASS').length,fail:c.rows.filter(r=>r.outcome==='FAIL').length,clarify:c.rows.filter(r=>r.outcome==='CLARIFY').length,accepted:c.cases.every(p=>p.case_accepted)}));
const accepted=results.length===16&&results.every(r=>r.accepted)&&parity.every(p=>p.case_accepted)&&networkAttempts===0;
const summary={source_head:HEAD,source_tree:TREE,attachment_sha256:await hash(raw),denominator:16,executed:results.length,pass:results.filter(r=>r.outcome==='PASS').length,fail:results.filter(r=>r.outcome==='FAIL').length,clarify:results.filter(r=>r.outcome==='CLARIFY').length,not_run:0,parity,classes,original16_regression_accepted:accepted,p2_accepted:false,fresh_holdout_tested:false,fixed_regression:true,command_exit:accepted?0:1,network_attempts:networkAttempts,paid_calls:0,real_kb_calls:0,source_changes:git('status','--porcelain')!=='',source_clean_after:git('status','--porcelain')==='',model_tested:false,hosted_tested:false,database_integration_tested:false,original_tier1_24_not_rerun_or_replaced:true,finished_at:new Date().toISOString()};
check(results.length===16&&parity.length===8,'Original denominator/parity integrity');save('summary.json',summary);save('run-recorded.json',{summary,all16_rows_recorded:true,completed_at:new Date().toISOString()});
Deno.writeFileSync(OUT+'/original-released-sealed16-after-run.md',raw);
console.log(JSON.stringify(summary));Deno.exit(accepted?0:1);
