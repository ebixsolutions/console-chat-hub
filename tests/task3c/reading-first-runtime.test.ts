import {productFactualFacets} from "../../supabase/functions/_shared/natural-customer-response.ts";
import {BOUNDED_JSON_STORAGE_LIMITS} from '../../supabase/functions/_shared/bounded-json-storage.ts';
import {decodeCommerceSemanticWire,normalizeCommerceSemanticFrame} from "../../supabase/functions/_shared/commerce-semantic-frame.ts";
import {createEmptyConversationCommerceState,knownCommerceQuantity,totalKnownCommerceQuantity,verifyCommerceQuantityEvidence} from '../../supabase/functions/_shared/commerce-state-contract.ts';
import {runCommerceStateRuntime} from '../../supabase/functions/_shared/commerce-state-runtime.ts';
import {buildCanonicalConversationMemory} from '../../supabase/functions/_shared/conversation-long-memory.ts';
import {prepareConversationRecall} from '../../supabase/functions/_shared/conversation-recall.ts';
import {bindReadingQuantities,readingLifecycleTarget} from '../../supabase/functions/_shared/commerce-semantic-adapter.ts';
import {reduceCommerceState} from '../../supabase/functions/_shared/commerce-state-reducer.ts';
const clone=(x:any)=>structuredClone(x);
function check(ok:any,reason='assertion failed'):asserts ok{if(!ok)throw Error(reason);}
const capabilities={requires_delivery:false,supports_pickup:false,requires_installation:false,requires_booking:false,requires_quote:false,requires_site_check:false,digital_fulfilment:false,recurring_billing:false,rental_return:false,customization:false};
const scope={company_id:'company-reading',conversation_id:'ticket-reading'};
function frame(text:string,name='Alpha',quantity:number|null=3,unit='units',patch:any={}){return {version:'commerce-semantic-1.0.0',language:'en',operation:'ADD_ITEM',intent:'customer_requirement',topic:null,entities:[{entity_ref:'alpha',name,kind:'service',quantity,unit,attributes:{},constraints:{},capabilities,confidence:.99}],referents:[],customer_facts:[],requested_facts:[],customer_correction:false,additive:false,explicit_negations:[],transaction_state:'none',payment_state:'none',booking_state:'none',fulfillment_state:'none',ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null},confidence:.99,demands:[{question:text,source_quote:text,subject_refs:['alpha'],source_type:'unknown',requested_facts:[],constraints:{},customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}],...patch} as any;}
function setup(){const storage=fixtureStorage(scope);let next=0;return {...storage,async turn(text:string,f:any,options:any={}){const id='message-'+(++next);storage.live.messages.push({id,...scope,role:'visitor',content:text,is_recalled:false,...options.row});const before=storage.live.revision;const out=await runCommerceStateRuntime(storage.db,{...scope,source_message_id:id,text,semantic_frame:f,history:storage.live.messages.map((m:any)=>({id:m.id,role:m.role,content:m.content})),language:'en'});return{id,out,before};}};}
function fixtureStorage(scope:any){
 const live:any={state:createEmptyConversationCommerceState(),source_message_id:null,revision:0,memory:null,messages:[],rpc_calls:[],reads:[],seen:new Set()};
 function tableRows(table:string){
  if(table==='conversation_commerce_state')return[{...scope,revision:live.revision,source_message_id:live.source_message_id,state:clone(live.state)}];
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
  live.state=clone(a.p_state);live.source_message_id=a.p_source_message_id;live.revision++;live.seen.add(a.p_source_message_id);
  return{data:{result:'success',applied_revision:live.revision},error:null};
 }};return{live,db};
}
for(const [text,name,q,unit]of [['Alpha: I have considered the schedule and would like three sessions.','Alpha',3,'sessions'],['四堂；我想報數學。','數學',4,'堂'],['Beta；after the unrelated discussion, ２ bundles.','Beta',2,'bundles']] as const)Deno.test('P2 R1 complete nonadjacent literal '+name,async()=>{const x=setup();await x.turn(text,frame(text,name,q,unit));check(x.live.state.entities.length===1&&x.live.state.entities[0].quantity===q);check(verifyCommerceQuantityEvidence(x.live.state.entities[0],{...scope,revision:x.live.revision},x.live.messages));});
for(const [text,q,unit,facts]of [['Alpha costs $3 units.',3,'units',[]],['Alpha on 2026/12/03.',3,'03',[]],['Alpha has 12 people; I want 2 units.',12,'people',[{key:'party_size',value:12}]],['Alpha:3 units and another 3 units.',3,'units',[]],['Alpha:3 units.',3,'sessions',[]]] as const)Deno.test('P2 R1 refuses nonunique/date/price/background/wrong-unit '+text,async()=>{const x=setup();await x.turn(text,frame(text,'Alpha',q,unit,{customer_facts:facts}));check(!x.live.state.entities.some((e:any)=>e.quantity===q));});
Deno.test('P2 R3 null propagation, legacy zero unknown, explicit attested zero distinct',async()=>{const x=setup();await x.turn('Alpha:0 units.',frame('Alpha:0 units.','Alpha',0));const e=x.live.state.entities[0];check(e.quantity===0&&knownCommerceQuantity(e)===0);check(knownCommerceQuantity({...e,quantity_evidence:null})===null);check(totalKnownCommerceQuantity([e,{...e,quantity:null}])===null);check(totalKnownCommerceQuantity([e])===0);check(totalKnownCommerceQuantity([{...e,quantity:1,quantity_evidence:null,attributes:{...e.attributes,quantity_basis:"system_default"}}])===null);});
Deno.test('P2 R4 field source survives unrelated attributes, invalidates quantity/unit replacement',async()=>{const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const e=x.live.state.entities[0];const changed=reduceCommerceState(x.live.state,[{type:'SET_ENTITY_ATTRIBUTE',entity_id:e.entity_id,key:'color',value:'blue',provenance:{source_type:'customer',source_message_id:'later'}}]);check(verifyCommerceQuantityEvidence(changed.entities[0],{...scope,revision:x.live.revision},x.live.messages));const bad=reduceCommerceState(changed,[{type:'SET_ENTITY_ATTRIBUTE',entity_id:e.entity_id,key:'unit',value:'sessions',provenance:{source_type:'customer',source_message_id:'later'}}]);check(!verifyCommerceQuantityEvidence(bad.entities[0],{...scope,revision:x.live.revision},x.live.messages));});
Deno.test('P2 R5 signed deltas preserve base chain, unknown base and stale sources fail closed',async()=>{const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const id=x.live.state.entities[0].entity_id;for(const [text,n,expected]of [['+2 units.',2,5],['−1 units.',-1,4]] as const){const f=frame(text,'Alpha',n,'units',{operation:'SET_QUANTITY',customer_correction:true,additive:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});f.entities[0].entity_ref=id;await x.turn(text,f);check(x.live.state.entities[0].quantity===expected);check(verifyCommerceQuantityEvidence(x.live.state.entities[0],{...scope,revision:x.live.revision},x.live.messages));}const saved=clone(x.live.state);x.live.messages[0].content='Alpha:9 units.';const t='+1 units.',f=frame(t,'Alpha',1,'units',{operation:'SET_QUANTITY',additive:true,customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});f.entities[0].entity_ref=id;await x.turn(t,f);check(JSON.stringify(x.live.state)===JSON.stringify(saved));});
for(const variant of ['wrong-company','wrong-ticket','recalled','assistant'] as const)Deno.test('P2 R4 actual source ownership '+variant,async()=>{const x=setup(),row:any={};if(variant==='wrong-company')row.company_id='foreign';if(variant==='wrong-ticket')row.conversation_id='foreign';if(variant==='recalled')row.is_recalled=true;if(variant==='assistant')row.role='assistant';const originalFrom=x.db.from;if(variant==='wrong-company')x.db.from=(table:string)=>{if(table==='conversations')return{select:()=>({eq:()=>({maybeSingle:async()=>({data:{id:scope.conversation_id,company_id:'foreign'},error:null})})})};return originalFrom(table);};await x.turn('Alpha:3 units.',frame('Alpha:3 units.'),{row});check(x.live.revision===0);});
Deno.test('P2 R6 Reading lifecycle without sentence patterns, cancel and partial restore same entity',async()=>{const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const id=x.live.state.entities[0].entity_id;const f=frame('Alpha.', 'Alpha',null,'units',{operation:'CANCEL_ITEM',customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});f.entities[0].entity_ref=id;await x.turn('Alpha.',f);check(x.live.state.entities[0].status==='cancelled');const t='2 units.',restore=frame(t,'Alpha',2,'units',{operation:'SET_QUANTITY',customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});restore.entities[0].entity_ref=id;await x.turn(t,restore);check(x.live.state.entities.length===1&&x.live.state.entities[0].entity_id===id&&x.live.state.entities[0].quantity===2&&x.live.state.entities[0].status==='tentative');});
Deno.test('P2 R1 two current subjects and swapped Reading association',async()=>{
 const text='Alpha:3 units; Beta:5 units.',f=frame(text);f.entities.push({...clone(f.entities[0]),entity_ref:'beta',name:'Beta',quantity:5});f.demands[0].subject_refs=['alpha','beta'];const x=setup();await x.turn(text,f);check(x.live.state.entities.length===2&&x.live.state.entities[0].quantity===3&&x.live.state.entities[1].quantity===5);
 const bad=clone(f);bad.entities[0].quantity=5;bad.entities[1].quantity=3;const y=setup();await y.turn(text,bad);check(y.live.revision===0);
});
Deno.test('P2 R5 replay and unknown base never double-apply a relative delta',async()=>{
 const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const id=x.live.state.entities[0].entity_id,text='+2 units.',f=frame(text,'Alpha',2,'units',{operation:'SET_QUANTITY',additive:true,customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});f.entities[0].entity_ref=id;const first=await x.turn(text,f),before=JSON.stringify(x.live.state),revision=x.live.revision;
 await runCommerceStateRuntime(x.db,{...scope,source_message_id:first.id,text,semantic_frame:f,history:x.live.messages,language:'en'});check(JSON.stringify(x.live.state)===before&&x.live.revision===revision);
 x.live.state.entities[0].quantity=null;x.live.state.entities[0].quantity_evidence=null;await x.turn(text,f);check(x.live.state.entities[0].quantity===null&&x.live.revision===revision);
});
for(const receipt of ['revision_conflict','false-success','transport'])Deno.test('P2 R4 CAS/transport '+receipt,async()=>{
 const x=setup();x.db.rpc=async()=>receipt==='transport'?{data:null,error:{message:'transport'}}:{data:{result:receipt==='false-success'?'success':'revision_conflict',applied_revision:0},error:null};const t=await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));check(x.live.revision===0&&x.live.state.entities.length===0);check(t.out?.persist_result!=='success');
});
Deno.test('P2 R6 count and unit mismatches cannot cancel an entire aggregate',async()=>{
 const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const id=x.live.state.entities[0].entity_id;
 for(const text of ['2 sessions.','4 units.','one Alpha.']){const f=frame(text,'Alpha',null,'units',{operation:'CANCEL_ITEM',customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});f.entities[0].entity_ref=id;const before=JSON.stringify(x.live.state);await x.turn(text,f);check(JSON.stringify(x.live.state)===before,text);}
});

for(const [text,q,unit] of [['Alpha:二零二六 units.',6,'units'],['Alpha:二點五 units.',5,'units'],['Alpha:AX3 units.',3,'units'],['Alpha:3 USD.',3,'USD']])Deno.test('P2 R1 complete numeral and money primitive '+text,async()=>{const x=setup();await x.turn(text as string,frame(text as string,'Alpha',q as number,unit as string));check(x.live.revision===0);});

Deno.test('P2 R6 smaller count follows the verified partial partition path',async()=>{
 const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const id=x.live.state.entities[0].entity_id,text='2 units.',f=frame(text,'Alpha',2,'units',{operation:'CANCEL_ITEM',customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});f.entities[0].entity_ref=id;const t=await x.turn(text,f);const active=x.live.state.entities.filter((e:any)=>e.status!=='cancelled'),inactive=x.live.state.entities.filter((e:any)=>e.status==='cancelled');check(active.length===1&&active[0].quantity===1&&inactive.length===1&&inactive[0].quantity===2);check(t.out?.reply?.includes('1')&&t.out?.reply?.includes('2'),JSON.stringify(t.out));
});

Deno.test('P2 R1 two equal literal counts remain independently bound',async()=>{const text='Alpha:2 units; Beta:2 units.',f=frame(text,'Alpha',2);f.entities.push({...clone(f.entities[0]),entity_ref:'beta',name:'Beta'});f.demands[0].subject_refs=['alpha','beta'];const x=setup();await x.turn(text,f);check(x.live.state.entities.length===2&&x.live.state.entities.every((e:any)=>e.quantity===2));check(x.live.state.entities[0].quantity_evidence.token.start!==x.live.state.entities[1].quantity_evidence.token.start);});

for(const text of ['Alpha:負4 units.','Alpha:负四 units.','Alpha:+4 units.','Alpha:--4 units.'])Deno.test('P2 R1 full numeric sign cannot be truncated or treated as an absolute count '+text,async()=>{const x=setup();await x.turn(text,frame(text,'Alpha',4));check(x.live.revision===0);});
Deno.test('P2 R5 Chinese signed delta and explicit opposite sign are independently checked',async()=>{const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const id=x.live.state.entities[0].entity_id;for(const [text,q,wanted]of [['負一 units.',-1,2],['+1 units.',-1,2]]as const){const f=frame(text,'Alpha',q,'units',{operation:'SET_QUANTITY',additive:true,customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});f.entities[0].entity_ref=id;await x.turn(text,f);check(x.live.state.entities[0].quantity===wanted);check(verifyCommerceQuantityEvidence(x.live.state.entities[0],{...scope,revision:x.live.revision},x.live.messages));}});

Deno.test('P2 R4 absolute field evidence cannot launder a signed delta as a literal total',async()=>{const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const e=clone(x.live.state.entities[0]),text='Alpha:+3 units.';e.quantity_evidence.token={text:'+3 units',start:6,end:14,value:3};check(!verifyCommerceQuantityEvidence(e,{...scope,revision:x.live.revision},[{id:e.quantity_evidence.source_message_id,content:text}]));});

function v8Fixture(f:any){
 const encode=(value:any)=>{const out:any={containers:[],strings:[],numbers:[],booleans:[]};const visit=(v:any,path:any[])=>{const kind=v===null?'null':Array.isArray(v)?'array':typeof v;if(path.length){const bucket=['object','array','null'].includes(kind)?'containers':kind==='string'?'strings':kind==='number'?'numbers':'booleans';out[bucket].push({path,...(bucket==='containers'?{kind}:bucket==='strings'?{text:v}:bucket==='numbers'?{number:v}:{boolean:v})});}if(v&&typeof v==='object')for(const[k,x]of Object.entries(v))visit(x,[...path,{key:k,parent_kind:Array.isArray(v)?'array':'object'}]);};visit(value,[]);return out;};
 const{version,operation,confidence,demands,...delta}=f;return{context_encoding:'semantic_demands_v8',operation,confidence,demands:demands.map((d:any)=>({...d,constraints:encode(d.constraints)})),...encode(delta)};
}
Deno.test('P2 R5 active V8 decoder admits signed relative counts only inside the existing additive operation',async()=>{
 const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const id=x.live.state.entities[0].entity_id,text='−1 units.',f=frame(text,'Alpha',-1,'units',{operation:'SET_QUANTITY',additive:true,customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});f.entities[0].entity_ref=id;
 const accepted=normalizeCommerceSemanticFrame(decodeCommerceSemanticWire(v8Fixture(f)));check(accepted&&accepted.entities[0].quantity===-1&&accepted.additive);await x.turn(text,accepted);check(x.live.state.entities[0].quantity===2);
 f.additive=false;check(normalizeCommerceSemanticFrame(decodeCommerceSemanticWire(v8Fixture(f)))===null,'absolute negative count must remain invalid');
});

Deno.test('P2 R1 Unicode numeric signs and separated sign primitives never become an unsigned absolute count',async()=>{const signs=new Set(['−','負','负','正']);for(let n=0;n<65536;n++){const c=String.fromCharCode(n);if(['+','-'].includes(c.normalize('NFKC')))signs.add(c);}for(const sign of signs)for(const gap of ['', ' ']){const text='Alpha:'+sign+gap+'4 units.',x=setup();await x.turn(text,frame(text,'Alpha',4));check(x.live.revision===0,JSON.stringify({sign,gap}));}for(const sign of ['negative ','minus ','positive ','plus ']){const text='Alpha:'+sign+'four units.',x=setup();await x.turn(text,frame(text,'Alpha',4));check(x.live.revision===0,sign);}});
Deno.test('P2 R5 full-width and separated sign preserve the actual signed direction',async()=>{const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const id=x.live.state.entities[0].entity_id;for(const [text,q,wanted]of [['－ 1 units.',-1,2],['＋1 units.',1,3],['minus one units.',-1,2]]as const){const f=frame(text,'Alpha',q,'units',{operation:'SET_QUANTITY',additive:true,customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}]});f.entities[0].entity_ref=id;await x.turn(text,f);check(x.live.state.entities[0].quantity===wanted,text);check(verifyCommerceQuantityEvidence(x.live.state.entities[0],{...scope,revision:x.live.revision},x.live.messages));}});

Deno.test('P2 R1 grouped numerals remain complete and cannot attest a suffix zero',async()=>{const x=setup();await x.turn('Alpha:1,000 units.',frame('Alpha:1,000 units.','Alpha',1000));check(x.live.state.entities[0]?.quantity===1000);for(const text of ['Alpha:1,000 units.','Alpha:1,00 units.','Alpha:＄1,000 units.']){const y=setup();await y.turn(text,frame(text,'Alpha',0));check(y.live.revision===0,text);}const money=setup(),price='Alpha:＄1,000 units.';await money.turn(price,frame(price,'Alpha',1000));check(money.live.revision===0);});
Deno.test('P2 R1 numeric/calendar primitives exclude malformed Han powers and date units',async()=>{for(const[text,q,unit]of [['Alpha:零十 units.',10,'units'],['Alpha:十百 units.',110,'units'],['Alpha:15 March.',15,'March'],['Alpha:3 ＵＳＤ.',3,'ＵＳＤ']]as const){const x=setup();await x.turn(text,frame(text,'Alpha',q,unit));check(x.live.revision===0,text);}for(const[text,n]of [['一百零一',101],['一千零一',1001],['十萬',100000],['兩萬三千四百五十六',23456]]as const){const x=setup(),q='Alpha:'+text+' units.';await x.turn(q,frame(q,'Alpha',n));check(x.live.state.entities[0]?.quantity===n,q);}});

Deno.test('P2 R4 legacy quantity recall also rejects a signed original as a positive historical total',async()=>{const x=setup();await x.turn('Alpha:4 units.',frame('Alpha:4 units.','Alpha',4));const e=x.live.state.entities[0];e.quantity_evidence=null;x.live.messages[0].content='Alpha:負4 units.';const question='How many units did I previously request for Alpha?',sid='recall-source';const m=buildCanonicalConversationMemory({...scope,source_message_id:sid,source_created_at:'2026-12-01T00:00:00Z',commerce_state_revision:x.live.revision,commerce_state:x.live.state,newest_first:x.live.messages,visitor_turn_count:2,next_memory_revision:2});const f=frame(question,'Alpha',null,'units',{operation:'ASK_FACT',intent:'customer_fact_recall',entities:[],requested_facts:['quantity'],referents:[{ref:e.entity_id,source:'persistent_state',confidence:.99}]});f.demands[0].subject_refs=[e.entity_id];f.demands[0].source_type='general';f.demands[0].requested_facts=['quantity'];const r=prepareConversationRecall({...scope,source_message_id:sid,question,memory:m,commerce:{...scope,source_message_id:x.live.messages[0].id,revision:x.live.revision,state:x.live.state},quantity_reading:{...scope,source_message_id:sid,commerce_revision:x.live.revision,frame:f},trusted_visitor_source_status:'verified',trusted_visitor_source_rows:x.live.messages.map((r:any)=>({id:r.id,content:r.content}))},'en');check(!r.decision.handled,JSON.stringify(r));});

import {commerceQuantityUnitSourceMessageId,literalInheritedUnitDeltaTokens} from '../../supabase/functions/_shared/commerce-state-contract.ts';
import {readStoredLifecycleReceipt,compactLifecycleReceipt,packLifecycleReceipt} from '../../supabase/functions/_shared/lifecycle-receipt-storage.ts';
import {verifyCommittedLifecycleMemory} from '../../supabase/functions/_shared/conversation-long-memory.ts';
import {resumeCommittedLifecycleReply} from '../../supabase/functions/_shared/revision-bound-reply.ts';
import {evaluateB2BeforeCommit} from '../../supabase/functions/_shared/pre-send-conversion-supervisor.ts';

for(const operation of ['CANCEL_ITEM','DEFER'] as const) Deno.test('P2 L01 Reading lifecycle proof roundtrip, Memory, resume and B2 '+operation,async()=>{
 const x=setup(),initial='Alpha:4 units; Beta:6 units.',f=frame(initial,'Alpha',4);
 f.entities.push({...clone(f.entities[0]),entity_ref:'beta',name:'Beta',quantity:6});
 f.demands[0].subject_refs=['alpha','beta'];
 const initialReading=normalizeCommerceSemanticFrame(decodeCommerceSemanticWire(v8Fixture(f)));
 check(initialReading,'initial Reading must pass the V8 normalizer');
 await x.turn(initial,initialReading);
 const before=clone(x.live.state),keep=clone(before.entities[0]),target=before.entities[1];
 check(keep.quantity===4&&target.quantity===6&&target.quantity_evidence);
 const text=operation==='CANCEL_ITEM'?'Drop Beta.':'Put Beta aside.';
 const reading=frame(text,'Beta',null,'units',{operation,entities:[],customer_correction:true,
   referents:[{ref:target.entity_id,source:'persistent_state',confidence:.99}]});
 reading.demands[0].subject_refs=[target.entity_id];reading.demands[0].customer_correction=true;
 const normalized=normalizeCommerceSemanticFrame(decodeCommerceSemanticWire(v8Fixture(reading)));
 check(normalized,'lifecycle Reading must pass the V8 normalizer');
 const t=await x.turn(text,normalized),receipt=t.out?.trusted_lifecycle_commit;
 check(receipt?.reading,'actual committed lifecycle must retain the Reading');
 check(x.live.revision===2&&x.live.state.entities[1].status===(operation==='CANCEL_ITEM'?'cancelled':'deferred'));
 check(JSON.stringify(x.live.state.entities[0])===JSON.stringify(keep),'sibling drift');
 const sourceCreated='2026-12-02T00:00:01Z';
 const memory=buildCanonicalConversationMemory({...scope,source_message_id:t.id,source_created_at:sourceCreated,
   commerce_state_revision:x.live.revision,commerce_state:x.live.state,newest_first:x.live.messages.slice().reverse().map((m:any)=>({...m,created_at:sourceCreated})),
   visitor_turn_count:2,next_memory_revision:2,pending_lifecycle_reply:receipt});
 const commerce={...scope,source_message_id:t.id,revision:x.live.revision,state:x.live.state};
 const snapshot={...scope,source_message_id:t.id,source_message_content:text,commerce_state_revision:x.live.revision,commerce_state_source_message_id:t.id,state:x.live.state};
 const metadata={response_route:'commerce_state_answer',commerce_reason:'authoritative_scoped_lifecycle_applied',commerce_authority:'CONVERSATION_STATE',
   commerce_state_persist_result:'success',commerce_state_persistence_classification:'COMMITTED',commerce_state_revision:x.live.revision};
 const packed=packLifecycleReceipt(receipt);
 check(packed && JSON.stringify(packed.committed_state_json).length <= BOUNDED_JSON_STORAGE_LIMITS.encodedCharacters,'encoded state exceeds storage budget');
 for(const stored of [receipt,compactLifecycleReceipt(receipt),packed]){
   check(stored,'lossless receipt storage failed');const full=readStoredLifecycleReceipt(JSON.parse(JSON.stringify(stored)));
   check(full&&JSON.stringify(full.reading)===JSON.stringify(receipt.reading),'Reading lost in stored receipt');
   const m={...memory,pending_lifecycle_reply:stored};
   check(verifyCommittedLifecycleMemory({memory:m,receipt:stored,commerce}),'Memory must revalidate same transition');
   check(resumeCommittedLifecycleReply({...scope,source_message_id:t.id,memory:m,commerce})?.reply===receipt.reply);
   check(evaluateB2BeforeCommit({proposed_response:receipt.reply,persistence_kind:'ai_reply',metadata,snapshot,trusted_lifecycle_commit:full}).decision==='allow');
 }
 for(const field of ['company_id','source_message_id','text'] as const){
   const bad=clone(receipt);bad.reading[field]='tampered';check(readStoredLifecycleReceipt(bad)===null,field);
   check(evaluateB2BeforeCommit({proposed_response:receipt.reply,persistence_kind:'ai_reply',metadata,snapshot,trusted_lifecycle_commit:bad}).decision!=='allow',field);
 }
 const wrongTicket=clone(receipt);wrongTicket.reading.conversation_id='foreign-ticket';
 check(!verifyCommittedLifecycleMemory({memory,receipt:wrongTicket,commerce}));
 check(evaluateB2BeforeCommit({proposed_response:receipt.reply,persistence_kind:'ai_reply',metadata,snapshot,trusted_lifecycle_commit:wrongTicket}).decision!=='allow');
 const badTarget=clone(receipt);badTarget.reading.semantic_frame.referents[0].ref=keep.entity_id;check(readStoredLifecycleReceipt(badTarget)===null);
 const badRevision=clone(receipt);badRevision.committed_revision++;check(readStoredLifecycleReceipt(badRevision)===null);
 const stale={...commerce,revision:commerce.revision+1};check(!verifyCommittedLifecycleMemory({memory,receipt,commerce:stale}));
 check(resumeCommittedLifecycleReply({...scope,source_message_id:t.id,memory,commerce:stale})===null);
 const noReading=clone(receipt);delete noReading.reading;check(readStoredLifecycleReceipt(noReading)===null,'new nonlexical receipt must not fall back');
 const stable=JSON.stringify(x.live.state),revision=x.live.revision;
 await runCommerceStateRuntime(x.db,{...scope,source_message_id:t.id,text,semantic_frame:reading,history:x.live.messages,language:'en'});
 check(x.live.revision===revision&&JSON.stringify(x.live.state)===stable,'replay must not mutate again');
});

Deno.test('P2 Q05 inherited unit relative proof, recursive lineage, recall and replay',async()=>{
 const x=setup();const first=await x.turn('Alpha:8 units.',frame('Alpha:8 units.','Alpha',8));
 const id=x.live.state.entities[0].entity_id;
 let lastSource='';
 for(const [text,delta,expected,raw] of [['Make it two fewer.',-2,6,'two'],['Make it one more.',1,7,'one']] as const){
   const f=frame(text,'Alpha',delta,'units',{operation:'SET_QUANTITY',customer_correction:true,additive:true,
     referents:[{ref:id,source:'persistent_state',confidence:.99}]});
   f.entities[0].entity_ref=id;f.demands[0].subject_refs=[id];f.demands[0].customer_correction=true;
   const t=await x.turn(text,f);lastSource=t.id;const e=x.live.state.entities[0],p=e.quantity_evidence;
   check(e.entity_id===id&&e.quantity===expected&&p?.unit_source==='attested_base'&&p.delta===delta);
   check(p.token.text===raw&&text.slice(p.token.start,p.token.end)===raw,'inherited unit must not appear in current token');
   check(verifyCommerceQuantityEvidence(e,{...scope,revision:x.live.revision},x.live.messages));
   check(commerceQuantityUnitSourceMessageId(p)===first.id,'original written unit provenance lost');
   for(const field of ['scope','span','delta','origin','unit','base'] as const){
     const bad=clone(e);if(field==='scope')bad.quantity_evidence.company_id='foreign';
     if(field==='span')bad.quantity_evidence.token.end++;
     if(field==='delta')bad.quantity_evidence.delta=-delta;
     if(field==='origin')delete bad.quantity_evidence.unit_source;
     if(field==='unit')bad.quantity_evidence.unit='visits';
     if(field==='base')bad.quantity_evidence.base.evidence.source_message_id='missing';
     check(!verifyCommerceQuantityEvidence(bad,{...scope,revision:x.live.revision},x.live.messages),field);
   }
   const saved=JSON.stringify(x.live.state),revision=x.live.revision;
   await runCommerceStateRuntime(x.db,{...scope,source_message_id:t.id,text,semantic_frame:f,history:x.live.messages,language:'en'});
   check(x.live.revision===revision&&JSON.stringify(x.live.state)===saved,'relative replay');
 }
 const question='How many units did I request for Alpha?',sid='recall-inherited-unit';
 const memory=buildCanonicalConversationMemory({...scope,source_message_id:sid,source_created_at:'2026-12-02T00:00:03Z',
   commerce_state_revision:x.live.revision,commerce_state:x.live.state,newest_first:x.live.messages,visitor_turn_count:4,next_memory_revision:4});
 const f=frame(question,'Alpha',null,'units',{operation:'ASK_FACT',intent:'customer_fact_recall',entities:[],
   requested_facts:['quantity'],referents:[{ref:id,source:'persistent_state',confidence:.99}]});
 f.demands[0].subject_refs=[id];f.demands[0].source_type='general';f.demands[0].requested_facts=['quantity'];
 const reply=prepareConversationRecall({...scope,source_message_id:sid,question,memory,
   commerce:{...scope,source_message_id:lastSource,revision:x.live.revision,state:x.live.state},
   quantity_reading:{...scope,source_message_id:sid,commerce_revision:x.live.revision,frame:f},
   trusted_visitor_source_status:'verified',trusted_visitor_source_rows:x.live.messages.map((m:any)=>({id:m.id,content:m.content}))},'en');
 check(reply.decision.handled&&reply.reply?.includes('7 units'));
 const proof=(reply.metadata.recall_provenance as any[])[0];
 check(proof.source_message_id===lastSource&&proof.quantity_unit_source_message_id===first.id&&proof.entity_id===id);
});

Deno.test('P2 Q05 no bare absolute, wrong unit, date, price, ambiguity or contradictory sign',async()=>{
 const x=setup();await x.turn('Alpha:8 units.',frame('Alpha:8 units.','Alpha',8));const id=x.live.state.entities[0].entity_id;
 const badTexts=['Make it two fewer visits.','Make it $2 fewer.','May 2 fewer.','Make it two more.','Make it two fewer; 3 people.','Change it to 2.','-2 visits.','Temperature is -2.'];
 for(const text of badTexts){const f=frame(text,'Alpha',-2,'units',{operation:'SET_QUANTITY',customer_correction:true,additive:true,
    referents:[{ref:id,source:'persistent_state',confidence:.99}]});
   f.entities[0].entity_ref=id;f.demands[0].subject_refs=[id];f.demands[0].customer_correction=true;
   const result=bindReadingQuantities({...scope,source_message_id:'new-probe',text,semantic_frame:f,history:x.live.messages},x.live.state,x.live.revision);
   check(!result.valid,text);
 }
 for(const fault of ['wrong-unit','missing-ref','wrong-subject','fact','absolute','missing-quote'] as const){
   const text='Make it two fewer.',f=frame(text,'Alpha',-2,'units',{operation:'SET_QUANTITY',customer_correction:true,additive:true,
     referents:[{ref:id,source:'persistent_state',confidence:.99}]});
   f.entities[0].entity_ref=id;f.demands[0].subject_refs=[id];f.demands[0].customer_correction=true;
   if(fault==='wrong-unit')f.entities[0].unit='visits';if(fault==='missing-ref')f.referents=[];
   if(fault==='wrong-subject')f.demands[0].subject_refs=['other'];if(fault==='fact')f.customer_facts=[{key:'party_size',value:2}];
   if(fault==='absolute'){f.additive=false;f.entities[0].quantity=2;}if(fault==='missing-quote')f.demands[0].source_quote='fewer.';
   check(!bindReadingQuantities({...scope,source_message_id:'new-probe',text,semantic_frame:f,history:x.live.messages},x.live.state,x.live.revision).valid,fault);
 }
 check(literalInheritedUnitDeltaTokens('Make it one fewer.','units',-1).length===1);
 check(literalInheritedUnitDeltaTokens('Make it one fewer.','units',1).length===0);
 check(x.live.revision===1&&x.live.state.entities[0].quantity===8);
});

Deno.test("P2 ADD acknowledges every committed quantity and retains prior requirements",async()=>{
 const x=setup(), a="Alpha: 3 units.";
 const first=await x.turn(a,frame(a));
 check(first.out,"missing first ADD outcome");
 check(first.out.reason==="reading_add_requirements_committed");
 check(first.out.reply==="I've noted your requirements: Alpha: 3 units.");
 const keep=clone(x.live.state.entities[0]), b="Beta: 5 sessions; Gamma: 2 crates.";
 const f=frame(b,"Beta",5,"sessions");
 f.entities=[{...f.entities[0],entity_ref:"beta"},{...f.entities[0],entity_ref:"gamma",name:"Gamma",quantity:2,unit:"crates"}];
 f.demands[0].subject_refs=["beta","gamma"];
 const next=await x.turn(b,f);
 check(next.out,"missing ADD readback outcome");
 check(next.out.reason==="reading_add_requirements_committed");
 check(next.out.reply==="I've noted your requirements: Beta: 5 sessions; Gamma: 2 crates.");
 check(next.out.revision===2&&JSON.stringify(x.live.state.entities[0])===JSON.stringify(keep));
 check(x.live.rpc_calls.length===2);
});
Deno.test("P2 ADD rejects changed authoritative readback after successful CAS",async()=>{
 const x=setup(),original=x.db.rpc;
 x.db.rpc=async(name:string,args:any)=>{const result=await original(name,args);
   if(result.data?.result==="success")x.live.state.entities[0].quantity=99;return result;};
 const a="Alpha: 3 units.", next=await x.turn(a,frame(a));
 check(next.out,"missing ADD readback outcome");
 check(next.out.reason!=="reading_add_requirements_committed");
 check(next.out.reply===null);
});
for(const [label,patch] of [
 ["merchant-fact",{requested_facts:["price"]}],
 ["transaction",{transaction_state:"confirmed"}],
 ["ambiguous",{ambiguity:{is_ambiguous:true,reasons:["unclear"],clarification_question:null}}],
 ["wrong-unit",{}],
] as const)Deno.test("P2 ADD cannot acknowledge "+label,async()=>{
 const x=setup(),a=label==="merchant-fact"?"Alpha: 3 units. What is the price?":"Alpha: 3 units.";
 const f=frame(a,"Alpha",3,label==="wrong-unit"?"sessions":"units",patch);
 if(label==="merchant-fact"){f.demands[0].requested_facts=["price"];f.demands[0].source_type="product";}
 const result=await x.turn(a,f);
 check(result.out,"missing rejected ADD outcome");
 check(result.out.reason!=="reading_add_requirements_committed");
});
Deno.test("P2 ADD recalled source cannot produce committed acknowledgement",async()=>{
 const x=setup(),a="Alpha: 3 units.";
 const result=await x.turn(a,frame(a),{row:{is_recalled:true}});
 check(result.out,"missing rejected ADD outcome");
 check(result.out.reason!=="reading_add_requirements_committed");
});

Deno.test("P2 specification words preserve genuine requests across English and Chinese text",()=>{
 for(const text of ["Inspection bundle: 8 visits.","Empower programme","Weightlifting sessions","Multidimensional assessment"]){
   check(!productFactualFacets(text).includes("specification"),text);
 }
 for(const text of ["What are the specs?","Product specifications","尺寸及重量","查一下power consumption","What are its dimensions?","Rated voltage","Maximum capacity","What is the weight?"]){
   check(productFactualFacets(text).includes("specification"),text);
 }
});
