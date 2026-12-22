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

const positives:Array<[string,number,string,any[]]>=[
 ['我哋2位；Alpha要2份。',2,'份',[{key:'party_size',value:2}]],
 ['我們兩位；Alpha要兩份。',2,'份',[{key:'party_size',value:2}]],
 ['我们两位；Alpha要两份。',2,'份',[{key:'party_size',value:2}]],
 ['2 adults; Alpha:2 tickets.',2,'tickets',[{key:'party_size',value:2}]],
 ['two adults; Alpha:two tickets.',2,'tickets',[{key:'party_size',value:2}]],
 ['two adults；Alpha要2份。',2,'份',[{key:'party_size',value:2}]],
 ['12號；Alpha要12個。',12,'個',[{key:'date',value:12}]],
 ['3點；Alpha要3堂。',3,'堂',[{key:'time',value:3}]],
 ['$2；Alpha:2 tickets.',2,'tickets',[{key:'budget',value:2}]],
 ['2 adults; Alpha:after discussing the schedule, 2 tickets.',2,'tickets',[{key:'party_size',value:2}]],
 ['2 adults; Alpha:2 tickets.',2,'tickets',[{key:'party_size',value:{amount:2,unit:'adults'}}]],
 ['2 adults; Alpha:2 tickets.',2,'tickets',[{key:'party_size',value:'2 adults'}]],
];
for(const[text,q,unit,facts]of positives)Deno.test('P2 L1 distinct proven numeric occurrence '+text,async()=>{const x=setup();const t=await x.turn(text,frame(text,'Alpha',q,unit,{customer_facts:facts}));check(x.live.state.entities.length===1&&x.live.state.entities[0].quantity===q,JSON.stringify(t.out));check(verifyCommerceQuantityEvidence(x.live.state.entities[0],{...scope,revision:x.live.revision},x.live.messages));});
const negatives:Array<[string,number,string,any[]]>=[
 ['Alpha:2 tickets.',2,'tickets',[{key:'party_size',value:2}]],
 ['Alpha要兩份。',2,'份',[{key:'party_size',value:2}]],
 ['Alpha:2 tickets; 2 tickets.',2,'tickets',[{key:'party_size',value:2}]],
 ['2 adults;2 children;Alpha:2 tickets.',2,'tickets',[{key:'party_size',value:2}]],
 ['2 adults;Alpha:2 tickets.',2,'tickets',[{key:'a',value:2},{key:'b',value:2}]],
 ['2 adults;2 children;Alpha:2 tickets.',2,'tickets',[{key:'a',value:2},{key:'b',value:2}]],
 ['2 adults;Alpha:2 tickets.',2,'tickets',[{key:'party_size',value:{amount:2,unit:'seats'}}]],
 ['2;Alpha:2 tickets.',2,'tickets',[{key:'party_size',value:2}]],
 ['2 adults;Beta:2 tickets.',2,'tickets',[{key:'party_size',value:2}]],
 ['Alpha:2 people; I want 3 tickets.',2,'people',[{key:'party_size',value:2}]],
 ['Alpha:$2 tickets.',2,'tickets',[{key:'budget',value:2}]],
 ['Alpha:2 March.',2,'March',[{key:'date',value:2}]],
];
for(const[text,q,unit,facts]of negatives)Deno.test('P2 L1 unproven overlapping duplicate or foreign ownership '+JSON.stringify([text,facts]),async()=>{const x=setup();const before=JSON.stringify(x.live.state);await x.turn(text,frame(text,'Alpha',q,unit,{customer_facts:facts}));check(JSON.stringify(x.live.state.entities)===JSON.stringify(JSON.parse(before).entities));check(x.live.state.entities.length===0);});
Deno.test('P2 L1 derived delta and background count retain separate source positions',async()=>{const x=setup();await x.turn('Alpha:3 units.',frame('Alpha:3 units.'));const id=x.live.state.entities[0].entity_id,text='2 adults;Alpha:+2 units.',f=frame(text,'Alpha',2,'units',{operation:'SET_QUANTITY',additive:true,customer_correction:true,referents:[{ref:id,source:'persistent_state',confidence:.99}],customer_facts:[{key:'party_size',value:2}]});f.entities[0].entity_ref=id;await x.turn(text,f);check(x.live.state.entities[0].quantity===5);check(verifyCommerceQuantityEvidence(x.live.state.entities[0],{...scope,revision:x.live.revision},x.live.messages));});
Deno.test('P2 L1 typed distinct fact units prove unique claims; duplicate unit owners remain rejected',async()=>{for(const duplicate of [false,true]){const x=setup(),text='2 adults;2 children;Alpha:2 tickets.',f=frame(text,'Alpha',2,'tickets',{customer_facts:[{key:'a',value:{amount:2,unit:'adults'}},{key:'b',value:{amount:2,unit:duplicate?'adults':'children'}}]});await x.turn(text,f);check(duplicate?x.live.state.entities.length===0:x.live.state.entities[0]?.quantity===2);}});
