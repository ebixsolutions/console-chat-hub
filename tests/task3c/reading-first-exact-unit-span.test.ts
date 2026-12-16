import {decodeCommerceSemanticWire,normalizeCommerceSemanticFrame} from "../../supabase/functions/_shared/commerce-semantic-frame.ts";
import {createEmptyConversationCommerceState,knownCommerceQuantity,totalKnownCommerceQuantity,verifyCommerceQuantityEvidence} from '../../supabase/functions/_shared/commerce-state-contract.ts';
import {runCommerceStateRuntime} from '../../supabase/functions/_shared/commerce-state-runtime.ts';
import {buildCanonicalConversationMemory} from '../../supabase/functions/_shared/conversation-long-memory.ts';
import {prepareConversationRecall} from '../../supabase/functions/_shared/conversation-recall.ts';
import {bindReadingQuantities,readingLifecycleTarget,readingFactTokenOwnership} from '../../supabase/functions/_shared/commerce-semantic-adapter.ts';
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

// All offsets below are explicit raw-source slices, not normalized indices.
const positive:Array<[string,string,number,string,any,string,string]>=[
 ['我哋兩位要兩份套餐','套餐',2,'份',{amount:2,unit:'位'},'兩位','兩份'],
 ['我哋2位要2份套餐','套餐',2,'份',{amount:2,unit:'位'},'2位','2份'],
 ['我们两位要两份套餐','套餐',2,'份',{amount:2,unit:'位'},'两位','两份'],
 ['兩份套餐畀兩位','套餐',2,'份',{amount:2,unit:'位'},'兩位','兩份'],
 ['我哋2位要two tickets','tickets',2,'tickets',{amount:2,unit:'位'},'2位','two tickets'],
 ['2 adults and 2 tickets','tickets',2,'tickets',{amount:2,unit:'adults'},'2 adults','2 tickets'],
 ['我哋２位要２份套餐','套餐',2,'份',{amount:2,unit:'位'},'２位','２份'],
 ['我哋2㎜要2份套餐','套餐',2,'份',{amount:2,unit:'mm'},'2㎜','2份'],
 ['我哋2ﬂ要2份套餐','套餐',2,'份',{amount:2,unit:'fl'},'2ﬂ','2份'],
 ['我哋2m\u0301要2份套餐','套餐',2,'份',{amount:2,unit:'ḿ'},'2m\u0301','2份'],
 ['🙂我哋兩位要兩份套餐','套餐',2,'份',{amount:2,unit:'位'},'兩位','兩份'],
 ['ﬃ我哋兩位要兩份套餐','套餐',2,'份',{amount:2,unit:'位'},'兩位','兩份'],
 ['我哋2ｍｍ要2份套餐','套餐',2,'份',{amount:2,unit:'mm'},'2ｍｍ','2份'],
 ['我哋兩位要兩份套餐','套餐',2,'份','兩位','兩位','兩份'],
 ['12號要12個蛋糕','蛋糕',12,'個','12號','12號','12個'],
 ['2 adults and 2 tickets','tickets',2,'tickets',2,'2 adults','2 tickets'],
 ['我哋兩位，要兩份套餐','套餐',2,'份',2,'兩位','兩份'],
 ['2位2份套餐','套餐',2,'份',2,'2位','2份'],
 ['我哋2m²要2份套餐','套餐',2,'份',{amount:2,unit:'m2'},'2m²','2份'],
 ['＄2要2份套餐','套餐',2,'份',{amount:2,unit:'$'},'＄2','2份'],
 ['3:30要3份套餐','套餐',3,'份',{amount:3,unit:':'},'3:','3份'],
 ['我哋2m²要2份套餐','套餐',2,'份',2,'2m²','2份'],
 ['我哋2㎜要2份套餐','套餐',2,'份',2,'2㎜','2份'],
 ['我哋2ｍｍ要2份套餐','套餐',2,'份',2,'2ｍｍ','2份'],
 ['我哋2m/mm要2份套餐','套餐',2,'份',{amount:2,unit:'m/mm'},'2m/mm','2份'],
 ['我哋2m/mm要2份套餐','套餐',2,'份','2m/mm','2m/mm','2份'],
];
for(const [i,row]of positive.entries())Deno.test('P2 exact span positive '+String(i+1).padStart(2,'0'),async()=>{
 const[text,name,q,unit,value,factText,itemText]=row,x=setup(),prior=clone(x.live.state),f=frame(text,name,q,unit,{customer_facts:[{key:'background',value}]});
 const t=await x.turn(text,f),entity=x.live.state.entities[0];check(entity&&entity.quantity===q,'actual stored quantity: '+JSON.stringify(t.out));
 const proposed=bindReadingQuantities({...scope,text,source_message_id:t.id,semantic_frame:f},prior,0);check(proposed.valid,'independent bindings');
 const facts=readingFactTokenOwnership(text,f,proposed.bindings);check(facts!==null&&facts.length===1,'one independently assigned fact');
 const fact=facts[0],item=entity.quantity_evidence.token;
 check(fact.text===factText&&text.slice(fact.start,fact.end)===factText,'exact fact slice '+JSON.stringify(fact));
 check(fact.start===text.indexOf(factText)&&fact.end===text.indexOf(factText)+factText.length,'raw fact offsets');
 check(item.text===itemText&&text.slice(item.start,item.end)===itemText,'exact persisted item slice');
 check(item.start===text.indexOf(itemText)&&item.end===text.indexOf(itemText)+itemText.length,'raw item offsets');
 check(fact.end<=item.start||item.end<=fact.start,'independent disjoint spans');
 check(verifyCommerceQuantityEvidence(entity,{...scope,revision:x.live.revision},x.live.messages),'source-bound persisted evidence');
});
const negative:Array<[string,string,string,any]>=[
 ['我哋2mm要2份套餐','套餐','份',{amount:2,unit:'m'}],
 ['我哋2ｍｍ要2份套餐','套餐','份',{amount:2,unit:'m'}],
 ['我哋2m²要2份套餐','套餐','份',{amount:2,unit:'m'}],
 ['我哋2mmm要2份套餐','套餐','份',{amount:2,unit:'mm'}],
 ['我哋2m要2份套餐','套餐','份',{amount:2,unit:'mm'}],
 ['我哋2mm2要2份套餐','套餐','份',{amount:2,unit:'mm'}],
 ['我哋2mm²要2份套餐','套餐','份',{amount:2,unit:'mm'}],
 ['我哋2mm_evil要2份套餐','套餐','份',{amount:2,unit:'mm'}],
 ['我哋2m\u0301要2份套餐','套餐','份',{amount:2,unit:'m'}],
 ['要兩份套餐','套餐','份',{amount:2,unit:'位'}],
 ['我哋2個人要2個蛋糕','蛋糕','個',{amount:2,unit:'個'}],
 ['我哋2個人要2個蛋糕','蛋糕','個',2],
 ['我哋2個人要2個蛋糕','蛋糕','個','2個'],
 ['我哋兩位要兩份套餐','套餐','份',2],
 ['我哋2位要2份套餐','套餐','份','2'],
 ['我哋兩位要兩份套餐','套餐','份',{amount:2,unit:'位要兩份'}],
 ['我哋2mm要2份套餐','套餐','份','2 m'],
 ['我哋兩位要兩份套餐','別的產品','份',{amount:2,unit:'位'}],
 ['2 adults 2 children 2 tickets','tickets','tickets',2],
 ['我哋2μm要2份套餐','套餐','份',{amount:2,unit:'μ'}],
 ['2位2mm2份套餐','套餐','份',[{amount:2,unit:'位'},{amount:2,unit:'mm'}]],
 ['2mm_evil要2份套餐','套餐','份',2],
 ['2m/mm要2份套餐','套餐','份',{amount:2,unit:'m'}],
 ['2m-mm要2份套餐','套餐','份',{amount:2,unit:'m'}],
 ["2m'foo要2份套餐",'套餐','份',{amount:2,unit:'m'}],
 ['2m^2要2份套餐','套餐','份',{amount:2,unit:'m'}],
 ['2m/mm要2份套餐','套餐','份',2],
 ['2m／mm要2份套餐','套餐','份',{amount:2,unit:'m'}],
];
for(const[i,[text,name,unit,value]]of negative.entries())Deno.test('P2 exact span negative '+String(i+1).padStart(2,'0'),async()=>{const x=setup(),f=frame(text,name,2,unit,{customer_facts:[{key:'background',value}]});await x.turn(text,f);check(x.live.state.entities.length===0,'unproven numeric ownership must not materialize quantity');});
Deno.test('P2 exact spans keep multiple typed owners distinct without merging across counts',async()=>{const text='2位2mm要2份套餐',x=setup(),f=frame(text,'套餐',2,'份',{customer_facts:[{key:'a',value:{amount:2,unit:'位'}},{key:'b',value:{amount:2,unit:'mm'}}]});const prior=clone(x.live.state),t=await x.turn(text,f);check(x.live.state.entities[0]?.quantity===2);const bound=bindReadingQuantities({...scope,text,source_message_id:t.id,semantic_frame:f},prior,0);check(bound.valid);const facts=readingFactTokenOwnership(text,f,bound.bindings);check(facts?.length===2);check(facts[0].text==='2位'&&facts[1].text==='2mm');check(facts[0].end===facts[1].start&&facts[1].end+1===x.live.state.entities[0].quantity_evidence.token.start);});
