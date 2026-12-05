import { createEmptyConversationCommerceState, type ConversationCommerceState } from "./commerce-state-contract.ts";
import { runCommerceStateRuntime, sourceBoundRequirementAddition, sourceBoundRelativeQuantityCorrection,
  type CommerceRuntimeInput, type CommerceStateDbClient } from "./commerce-state-runtime-base.ts";
import { sourceBoundLiteralCustomerContextClause, sourceBoundPoliteQuote, sourceBoundInformationSeeking } from "./commerce-state-authority.ts";
import type { CommerceSemanticFrame } from "./commerce-semantic-frame.ts";

// Independently invented examples. The storage fixture exercises the real
// writer and source/readback checks; it is not Hosted/handler acceptance.
function assert(value:unknown,message:string):asserts value {if(!value)throw new Error(message);}
const owner={company_id:"synthetic-company",conversation_id:"synthetic-conversation"};
const ambiguity={is_ambiguous:false,reasons:[],clarification_question:null};
const capabilities={requires_delivery:false,supports_pickup:false,requires_installation:false,requires_booking:false,
  requires_quote:false,requires_site_check:false,digital_fulfilment:false,recurring_billing:false,rental_return:false,customization:false};
function frame(text:string,quantity:number|null=16):CommerceSemanticFrame {
  return {version:"commerce-semantic-1.0.0",language:"en",operation:"ADD_ITEM",intent:"customer_requirement",topic:null,
    entities:[{entity_ref:"studio-kit",name:"Studio kit",kind:"physical_product",category_hint:null,sku:null,model:null,quantity,
      unit:quantity===null?null:"sets",attributes:{},constraints:{},capabilities,confidence:.99}],referents:[],customer_facts:[],requested_facts:[],
    customer_correction:false,additive:false,explicit_negations:[],transaction_state:"none",payment_state:"none",booking_state:"none",fulfillment_state:"none",
    ambiguity,confidence:.99,demands:[{question:text,source_quote:text,subject_refs:["studio-kit"],source_type:"general",requested_facts:[],
      constraints:{},customer_correction:false,explicit_negations:[],ambiguity}]};
}
function storage() {
  const live={state:createEmptyConversationCommerceState(),revision:0,source:null as string|null,writes:0,
    failure:"" as string,rows:new Map<string,{id:string;conversation_id:string;role:string;content:string;is_recalled:boolean}>()};
  const db:CommerceStateDbClient={from:(table:string)=>({select:()=>({eq:(_column:string,id:string)=>({maybeSingle:async()=>{
    if(table==="conversations")return{data:{id:owner.conversation_id,company_id:owner.company_id},error:null};
    if(table==="messages")return{data:live.rows.get(id)??null,error:null};
    if(live.revision>1&&live.failure==="read_error")return{data:null,error:{message:"synthetic read failure"}};
    if(live.revision>1&&live.failure==="missing_readback")return{data:null,error:null};
    const state=structuredClone(live.state);
    if(live.revision>1&&live.failure==="corrupt_readback")state.entities[0].quantity=999;
    return{data:live.revision?{...owner,company_id:live.revision>1&&live.failure==="foreign_readback"?"other-company":owner.company_id,
      source_message_id:live.source,revision:live.revision,state}:null,error:null};
  }})})}),
    rpc:async(_name,params)=>{
      live.writes++;
      if(live.failure==="transport")return{data:null,error:{message:"synthetic storage failure"}};
      if(live.failure==="false_success")return{data:{result:"success",applied_revision:live.revision+1},error:null};
      if(params.p_company_id!==owner.company_id||params.p_conversation_id!==owner.conversation_id)return{data:{result:"scope_mismatch"},error:null};
      if(params.p_expected_revision!==live.revision)return{data:{result:"revision_conflict"},error:null};
      live.state=structuredClone(params.p_state as ConversationCommerceState);live.revision++;live.source=String(params.p_source_message_id);
      return{data:{result:"success",applied_revision:live.failure==="wrong_revision"?live.revision+7:live.revision},error:null};
    }};
  const input=(text:string,reading:CommerceSemanticFrame,id:string):CommerceRuntimeInput=>({...owner,source_message_id:id,text,language:"en",semantic_frame:reading,
    history:[...live.rows.values()].map(row=>({...row,role:"visitor"}))});
  const run=async(text:string,reading:CommerceSemanticFrame,id:string)=>{
    const turn=input(text,reading,id);live.rows.set(id,{id,conversation_id:owner.conversation_id,role:"visitor",content:text,is_recalled:false});
    return await runCommerceStateRuntime(db,turn);
  };
  return{live,db,input,run};
}
async function seed() {
  const f=storage(),text="I need 16 sets of Studio kit.";
  const result=await f.run(text,frame(text),"seed-source");
  assert(result?.reason==="reading_add_requirements_committed",JSON.stringify(result));
  assert(f.live.state.entities.length===1&&f.live.state.entities[0].quantity===16,"seed quantity");return f;
}
function relative(text:string,quote:string,id:string):CommerceSemanticFrame {
  const f=frame(text,-5);f.operation="SET_QUANTITY";f.intent="customer_requirement";f.customer_correction=true;f.additive=true;
  f.entities[0].entity_ref=id;f.referents=[{ref:id,source:"persistent_state",confidence:.99}];
  f.demands![0]={...f.demands![0],source_quote:quote,subject_refs:[id],customer_correction:true};return f;
}

Deno.test("source quote permits only existing polite lead and punctuation",()=>{
  for(const text of ["Please, Reduce Studio kit by 5 sets!","Kindly Reduce Studio kit by 5 sets.","Reduce Studio kit by 5 sets"])
    assert(sourceBoundPoliteQuote(text,"Reduce Studio kit by 5 sets"),text);
  for(const text of ["Maybe Reduce Studio kit by 5 sets", "Reduce Studio kit by 5 sets and book it", "Reduce Studio kit by 5 sets?",
    "Please Reduce Studio kit by 5 sets; Reduce Studio kit by 5 sets"])
    assert(!sourceBoundPoliteQuote(text,"Reduce Studio kit by 5 sets"),text);
});

Deno.test("relative polite framing commits exact quantity and acknowledges verified source",async()=>{
  const f=await seed(),quote="Reduce Studio kit by 5 sets",text="Please, "+quote+"!";
  const reading=relative(text,quote,f.live.state.entities[0].entity_id);
  assert(sourceBoundRelativeQuantityCorrection(f.input(text,reading,"correction"),f.live.state,1)?.kind==="handled","admission");
  const result=await f.run(text,reading,"correction");
  assert(result?.reason==="reading_relative_quantity_committed"&&result.persist_result==="success"&&result.reply?.includes("11 sets"),JSON.stringify(result));
  assert(result.state_path==="entities.0.quantity","readback target must use its canonical nonnegative index");
  assert(f.live.state.entities[0].quantity===11&&f.live.revision===2&&f.live.writes===2,"one exact correction commit");
});

Deno.test("direct read speech acts remain visible under general Reading labels",async()=>{
  for(const suffix of ["tell me the next steps", "explain the preparation process", "please describe the available options",
    "give me further information", "I request more details", "麻煩幫我解釋相關流程", "請介紹處理方法"]){
    const f=await seed(),text="Reduce Studio kit, -5 sets; "+suffix+".";
    assert(sourceBoundInformationSeeking(text),suffix);
    const reading=relative(text,text,f.live.state.entities[0].entity_id);
    const result=await f.run(text,reading,"mixed-correction");
    assert(result?.reason!=="reading_relative_quantity_committed",suffix+": "+JSON.stringify(result));
  }
  for(const text of ["I show artwork at events", "We compare materials internally", "Our instructions are handwritten", "I need Studio kit; Theme: woodland"])
    assert(!sourceBoundInformationSeeking(text),"declaration is not a direct read: "+text);
});

Deno.test("relative framing also preserves the inherited unit source",async()=>{
  for(const supplied of [false,true]){
    const f=await seed(),quote="Change Studio kit to 5 fewer",text="Please, "+quote+"!";
    const reading=relative(text,quote,f.live.state.entities[0].entity_id);
    if(!supplied)reading.entities[0].unit=null;
    const result=await f.run(text,reading,"correction");
    assert(result?.reason==="reading_relative_quantity_committed"&&result.reply?.includes("11 sets"),JSON.stringify(result));
    const proof=f.live.state.entities[0].quantity_evidence;
    assert(proof?.kind==="derived"&&proof.unit_source==="attested_base"&&proof.base?.evidence.source_message_id==="seed-source","inherited source retained");
  }
});

Deno.test("missing Reading unit cannot borrow an unverified base or conceal another unit",async()=>{
  for(const variant of ["missing proof","missing base unit","foreign proof","explicit other unit"]){
    const f=await seed(),quote=variant==="explicit other unit"?"Change Studio kit to 5 fewer packs":"Change Studio kit to 5 fewer",text="Please, "+quote+"!";
    const reading=relative(text,quote,f.live.state.entities[0].entity_id);reading.entities[0].unit=null;
    const entity=f.live.state.entities[0];
    if(variant==="missing proof")delete entity.quantity_evidence;
    if(variant==="missing base unit")delete entity.attributes.unit;
    if(variant==="foreign proof")entity.quantity_evidence!.company_id="another-company";
    assert(sourceBoundRelativeQuantityCorrection(f.input(text,reading,"probe"),f.live.state,1)===null,variant);
  }
});

Deno.test("relative quote cannot omit substantive clauses or relax demand guards",async()=>{
  const f=await seed(),quote="Reduce Studio kit by 5 sets",id=f.live.state.entities[0].entity_id;
  for(const text of ["Maybe "+quote,quote+" and reserve a room",quote+"; warranty policy applies",quote+"?"]){
    const reading=relative(text,quote,id);
    assert(sourceBoundRelativeQuantityCorrection(f.input(text,reading,"probe"),f.live.state,1)===null,text);
  }
  for(const change of ["merchant","ambiguous","weak","wrong_subject","transaction","information"]){
    const text="Please, "+quote+"!",reading=relative(text,quote,id);
    if(change==="merchant"){reading.demands![0].source_type="product";reading.demands![0].requested_facts=["price"];}
    if(change==="ambiguous")reading.ambiguity={...ambiguity,is_ambiguous:true};
    if(change==="weak")reading.confidence=.5;
    if(change==="wrong_subject")reading.demands![0].subject_refs=["another-item"];
    if(change==="transaction")reading.transaction_state="confirmed";
    if(change==="information")reading.requested_facts=["current stock"];
    assert(sourceBoundRelativeQuantityCorrection(f.input(text,reading,"probe"),f.live.state,1)===null,change);
  }
});

Deno.test("relative failed persistence or unverifiable readback never gets a committed acknowledgement",async()=>{
  for(const failure of ["transport","false_success","read_error","missing_readback","corrupt_readback","foreign_readback","wrong_revision"]){
    const f=await seed(),quote="Reduce Studio kit by 5 sets",text="Please, "+quote+"!";
    f.live.failure=failure;
    const result=await f.run(text,relative(text,quote,f.live.state.entities[0].entity_id),"correction");
    assert(result?.reason!=="reading_relative_quantity_committed",failure+": "+JSON.stringify(result));
    if(failure==="transport"||failure==="false_success")assert(f.live.state.entities[0].quantity===16,failure);
  }
});

function withContext(context:string,value:string,options:{nameOnly?:boolean;key?:string}={}){
  const requirement=options.nameOnly?"I need Studio kit":"I need 16 sets of Studio kit",text=requirement+"; "+context+".";
  const reading=frame(text,options.nameOnly?null:16);reading.customer_facts=[{key:options.key??"theme",value}];
  reading.demands=[{...reading.demands![0],question:requirement,source_quote:requirement},
    {...reading.demands![0],question:context,source_quote:context,subject_refs:[]}];
  return{text,reading};
}

Deno.test("ADD admits fully literal context through strict and extended source paths",async()=>{
  for(const row of [{clause:"Woodland workshop",value:"Woodland workshop",key:"occasion",nameOnly:true},
    {clause:"Theme: woodland",value:"woodland",key:"theme",nameOnly:false},
    {clause:"Workshop theme: woodland",value:"woodland",key:"workshop_theme",nameOnly:true}]){
    const f=storage(),{text,reading}=withContext(row.clause,row.value,row);
    assert(sourceBoundLiteralCustomerContextClause(text,row.clause,reading),"literal coverage "+row.clause);
    assert(sourceBoundRequirementAddition(f.input(text,reading,"addition"),null,0)?.kind==="handled","admission "+row.clause);
    const result=await f.run(text,reading,"addition");
    assert(result?.reason==="reading_add_requirements_committed"&&result.reply?.includes(row.clause),JSON.stringify(result));
    assert(f.live.writes===1&&f.live.revision===1&&f.live.state.entities.length===1,"one source-owned commit");
    assert(f.live.state.entities[0].quantity===(row.nameOnly?null:16),"context cannot supply a quantity");
  }
});

Deno.test("ADD literal context does not infer ownership from a partial or fabricated value",()=>{
  for(const row of [{clause:"Ceremony themed woodland",value:"woodland"},{clause:"Theme: woodland",value:"desert"},
    {clause:"Unstated theme: woodland",value:"woodland"},{clause:"Theme: woodland; unseen action",value:"woodland"}]){
    const f=storage(),{text,reading}=withContext(row.clause,row.value,{nameOnly:true});
    assert(!sourceBoundLiteralCustomerContextClause(text,row.clause,reading),row.clause);
    assert(sourceBoundRequirementAddition(f.input(text,reading,"addition"),null,0)===null,row.clause);
  }
});

Deno.test("ADD literal frame cannot hide merchant reads transactions or indirect questions",()=>{
  for(const clause of ["Your warranty: lifetime", "Please tell me the delivery time", "I want to know whether woodland is available",
    "Cancel the purchase", "Book now", "Theme: woodland?"]){
    const f=storage(),{text,reading}=withContext(clause,clause,{nameOnly:true});
    assert(!sourceBoundLiteralCustomerContextClause(text,clause,reading),clause);
    assert(sourceBoundRequirementAddition(f.input(text,reading,"addition"),null,0)===null,clause);
  }
});

Deno.test("ADD mixed merchant demand cannot gain customer-only ownership",()=>{
  const f=storage(),{text,reading}=withContext("Theme: woodland","woodland");
  reading.demands![1].source_type="policy";reading.demands![1].requested_facts=["warranty"];
  assert(sourceBoundRequirementAddition(f.input(text,reading,"addition"),null,0)===null,"merchant demand");
});

Deno.test("ADD no success acknowledgement without the committed readback",async()=>{
  for(const failure of ["transport","false_success"]){
    const f=storage(),{text,reading}=withContext("Theme: woodland","woodland");f.live.failure=failure;
    const result=await f.run(text,reading,"addition");
    assert(result?.reason!=="reading_add_requirements_committed"&&f.live.revision===0,JSON.stringify(result));
  }
});
