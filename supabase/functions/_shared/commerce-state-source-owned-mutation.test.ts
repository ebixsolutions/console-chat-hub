import { createEmptyConversationCommerceState, type ConversationCommerceState } from "./commerce-state-contract.ts";
import { runCommerceStateRuntime, sourceBoundRequirementAddition, sourceBoundRelativeQuantityCorrection,
  type CommerceRuntimeInput, type CommerceStateDbClient } from "./commerce-state-runtime-base.ts";
import { sourceBoundLiteralCustomerContextClause, sourceBoundPoliteQuote, sourceBoundInformationSeeking, classifyF4ContextRelation, f4FactSurfaceSpans, f4UniqueSpanAllocation, f4ProtectedClauseSlices } from "./commerce-state-authority.ts";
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

// Independently declared F4 relation cases. Full source/handler/storage tests remain required.
Deno.test("F4 scoped clause relation: exact skeleton dispositions",()=>{
  const cases=[
  {
    "id": "EN date",
    "skeleton": "My stall opens on @0@",
    "slots": [
      {
        "key": "stall_opening_date",
        "value": "14 March",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "EN attribute",
    "skeleton": "I am @0@",
    "slots": [
      {
        "key": "handedness",
        "value": "left-handed",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "EN resource",
    "skeleton": "I use @0@",
    "slots": [
      {
        "key": "water_source",
        "value": "well water",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "EN three facts",
    "skeleton": "I'll come by @0@ around @1@ and my budget is @2@ in total",
    "slots": [
      {
        "key": "planned_visit_day",
        "value": "Friday",
        "numeric": false
      },
      {
        "key": "planned_visit_time",
        "value": "4pm",
        "numeric": false
      },
      {
        "key": "total_budget",
        "value": "$300",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "EN count",
    "skeleton": "there are @0@ dogs at home",
    "slots": [
      {
        "key": "household_dog_count",
        "value": "2",
        "numeric": true
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "YUE time",
    "skeleton": "我@0@@1@會嚟",
    "slots": [
      {
        "key": "planned_visit_day",
        "value": "星期六",
        "numeric": false
      },
      {
        "key": "planned_visit_time",
        "value": "下午三點",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "YUE context",
    "skeleton": "我屋企用@0@",
    "slots": [
      {
        "key": "home_water_type",
        "value": "硬水",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "YUE duration",
    "skeleton": "我對鞋著咗@0@",
    "slots": [
      {
        "key": "shoe_age",
        "value": "五年",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "YUE budget",
    "skeleton": "預算總共@0@",
    "slots": [
      {
        "key": "total_budget",
        "value": "2000蚊",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "YUE pickup",
    "skeleton": "@0@嚟攞",
    "slots": [
      {
        "key": "planned_pickup_day",
        "value": "下星期二",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "ZH written",
    "skeleton": "我們家中使用@0@",
    "slots": [
      {
        "key": "water_source",
        "value": "地下水",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "ZH multi",
    "skeleton": "我@0@@1@到訪以及預算為@2@",
    "slots": [
      {
        "key": "visit_day",
        "value": "週日",
        "numeric": false
      },
      {
        "key": "visit_time",
        "value": "上午十點",
        "numeric": false
      },
      {
        "key": "budget",
        "value": "500元",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "bare literal",
    "skeleton": "@0@",
    "slots": [
      {
        "key": "purpose",
        "value": "Greenhouse project",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "literal label",
    "skeleton": "Workshop theme: @0@",
    "slots": [
      {
        "key": "workshop_theme",
        "value": "woodland",
        "numeric": false
      }
    ],
    "expected": "PROVEN"
  },
  {
    "id": "partial scalar",
    "skeleton": "I have @0@",
    "slots": [
      {
        "key": "unspecified_count",
        "value": "4",
        "numeric": true
      }
    ],
    "expected": "UNPROVEN_SAFE"
  },
  {
    "id": "partial unmatched count",
    "skeleton": "there are @0@ dogs at home",
    "slots": [
      {
        "key": "unspecified_count",
        "value": "2",
        "numeric": true
      }
    ],
    "expected": "UNPROVEN_SAFE"
  },
  {
    "id": "old value",
    "skeleton": "My home used to have @0@ but now it is soft water",
    "slots": [
      {
        "key": "home_water_type",
        "value": "hard water",
        "numeric": false
      }
    ],
    "expected": "UNSAFE"
  },
  {
    "id": "extra bare number",
    "skeleton": "My home has @0@ at door 987",
    "slots": [
      {
        "key": "home_water_type",
        "value": "hard water",
        "numeric": false
      }
    ],
    "expected": "UNSAFE"
  },
  {
    "id": "omitted demand",
    "skeleton": "I'll come by @0@ and I also want a dust cover",
    "slots": [
      {
        "key": "planned_visit_day",
        "value": "Saturday",
        "numeric": false
      }
    ],
    "expected": "UNSAFE"
  },
  {
    "id": "unsupported relation",
    "skeleton": "Ceremony themed @0@",
    "slots": [
      {
        "key": "theme",
        "value": "woodland",
        "numeric": false
      }
    ],
    "expected": "UNSAFE"
  },
  {
    "id": "wrong label",
    "skeleton": "Unstated theme: @0@",
    "slots": [
      {
        "key": "theme",
        "value": "woodland",
        "numeric": false
      }
    ],
    "expected": "UNSAFE"
  },
  {
    "id": "mixed calculation",
    "skeleton": "budget @0@ and calculate @1@",
    "slots": [
      {
        "key": "budget",
        "value": "$300",
        "numeric": false
      },
      {
        "key": "fee",
        "value": "$20",
        "numeric": false
      }
    ],
    "expected": "UNSAFE"
  },
  {
    "id": "missing slot",
    "skeleton": "I use @0@",
    "slots": [
      {
        "key": "water_source",
        "value": "well water",
        "numeric": false
      },
      {
        "key": "purpose",
        "value": "test",
        "numeric": false
      }
    ],
    "expected": "UNSAFE"
  },
  {
    "id": "duplicate slot",
    "skeleton": "I use @0@ and I have @0@",
    "slots": [
      {
        "key": "water_source",
        "value": "well water",
        "numeric": false
      }
    ],
    "expected": "UNSAFE"
  },
  {
    "id": "extra action",
    "skeleton": "我屋企用@0@順便要防塵袋",
    "slots": [
      {
        "key": "home_water_type",
        "value": "硬水",
        "numeric": false
      }
    ],
    "expected": "UNSAFE"
  },
  {
    "id": "bare scalar",
    "skeleton": "@0@",
    "slots": [
      {
        "key": "count",
        "value": "2",
        "numeric": true
      }
    ],
    "expected": "UNSAFE"
  }
];
  for(const row of cases)assert(classifyF4ContextRelation({skeleton:row.skeleton,slots:row.slots})===row.expected,row.id);
});

Deno.test("F4 natural background and false admissions use the shared actual runtime path",async()=>{
  const positives=[
    {clause:"I use well water",value:"well water",key:"water_source"},
    {clause:"我屋企用硬水",value:"硬水",key:"home_water_type"},
    {clause:"我們家中使用地下水",value:"地下水",key:"water_source"},
    {clause:"預算總共750蚊",value:"750蚊",key:"total_budget"},
  ];
  for(const row of positives){
    const f=storage(),{text,reading}=withContext(row.clause,row.value,{key:row.key,nameOnly:false});
    const result=await f.run(text,reading,"f4-context");
    assert(result?.reason==="reading_add_requirements_committed"&&result.reply?.includes(row.clause),"required background "+row.key);
    assert(f.live.writes===1&&f.live.revision===1,"one actual write");
    const facts=f.live.state.customer_constraints.customer_reported_facts as Record<string,{value:unknown}>;
    assert(facts?.[row.key]?.value===row.value,"actual recorded background "+row.key);
  }
  for(const clause of ["My home used to have hard water but now it is soft water","My home has hard water at door 987","我屋企用硬水順便要防塵袋"]){
    const f=storage(),{text,reading}=withContext(clause,"hard water",{key:"home_water_type",nameOnly:false});
    if(clause.startsWith("我"))reading.customer_facts=[{key:"home_water_type",value:"硬水"}];
    const result=await f.run(text,reading,"f4-context");
    assert(result?.reason!=="reading_add_requirements_committed","unsafe admission "+clause);
    assert(f.live.writes===0&&!f.live.state.customer_constraints.customer_reported_facts,"no unproved fact persistence");
  }
});

Deno.test("F4 exact typed spans do not match unit prefixes or overlap",()=>{
 const good=f4FactSurfaceSpans("Budget: 750 HKD",{amount:750,unit:"HKD"});
 assert(good.length===1&&"Budget: 750 HKD".slice(good[0].start,good[0].end)==="750 HKD","typed money");
 assert(!f4FactSurfaceSpans("Width: 560 mm",{amount:560,unit:"m"}).length,"partial unit");
 assert(f4FactSurfaceSpans("Width: ５６０ mm".normalize("NFKC"),{amount:560,unit:"mm"}).length===1,"typed normalized value");
 const zero=f4FactSurfaceSpans("Count: 0",0);assert(zero.length===1,"zero");
 const same=f4FactSurfaceSpans("a: 4; b: 4",4);
 assert(same.length===2&&f4UniqueSpanAllocation([same,same])===null,"ambiguous equal occurrences");
});
Deno.test("F4 combined natural context and typed amount use actual source-bound writer",async()=>{
 const typed=storage(),t=withContext("Budget: 750 HKD","750 HKD",{key:"budget",nameOnly:false});
 t.reading.customer_facts=[{key:"budget",value:{amount:750,unit:"HKD"}}];
 const result=await typed.run(t.text,t.reading,"typed-f4");
 assert(result?.reason==="reading_add_requirements_committed","typed source result");
 assert(typed.live.writes===1,"typed one write");
 const rows=typed.live.state.customer_constraints.customer_reported_facts as Record<string,{value:unknown}>;
 assert(JSON.stringify(rows?.budget?.value)===JSON.stringify({amount:750,unit:"HKD"}),"typed actual value");
 const combined=storage(),{reading}=withContext("I use well water","well water",{key:"water_source",nameOnly:false});
 const source="I need 16 sets of Studio kit and I use well water.";
 reading.demands=[{...reading.demands![0],question:source,source_quote:source}];
 const both=await combined.run(source,reading,"combined-f4");
 assert(both?.reason==="reading_add_requirements_committed"&&both.reply?.includes("well water"),"combined committed requirement and fact");
 assert(combined.live.writes===1,"combined one write");
});



Deno.test("F4 explicitly labelled nested fields are complete and exact",()=>{
 const src="Pickup window: start 10:00, end 12:00";
 const matches=f4FactSurfaceSpans(src,{start:"10:00",end:"12:00"});
 assert(matches.length===1&&src.slice(matches[0].start,matches[0].end)==="start 10:00, end 12:00","complete nested span");
 assert(!f4FactSurfaceSpans("Pickup window: start 10:00, extra 9, end 12:00",{start:"10:00",end:"12:00"}).length,"unowned number");
});
Deno.test("F4 mixed committed customer context still requires independent merchant KB",async()=>{
 const f=storage(),v=withContext("I use well water","well water",{key:"water_source"});
 const question="What is the price?",text=v.text+" "+question,reading=v.reading;
 reading.intent="mixed_customer_and_merchant_facts";
 reading.requested_facts=["price"];
 reading.demands=[...reading.demands!,{...reading.demands![0],question,source_quote:question,source_type:"product",requested_facts:["price"]}];
 const result=await f.run(text,reading,"f4-mixed");
 assert(result?.authority==="CURRENT_KB_REQUIRED"&&result.reason==="reading_add_context_mixed_committed"&&result.route==="commerce_kb_required","mixed state must not bypass KB");
 assert(result.source_owned_add_merchant_quotes?.length===1&&result.source_owned_add_merchant_quotes[0]===question,"merchant facet");
 assert(f.live.writes===1&&f.live.revision===1&&f.live.state.entities[0].quantity===16,"actual one source commit");
 const facts=f.live.state.customer_constraints.customer_reported_facts as Record<string,{value:unknown}>;
 assert(facts.water_source?.value==="well water","actual background");
 const no=storage(),bad=await no.run(v.text+" Also add a cover. "+question,reading,"f4-omitted");
 assert(no.live.writes===0&&bad?.reason!=="reading_add_requirements_committed","unowned second demand");
});
Deno.test("F4 complete nested context writes exactly stated object; partial merge cannot relabel old leaf",async()=>{
 const f=storage(),v=withContext("Pickup window: start 10:00, end 12:00","unused",{key:"pickup_window"});
 v.reading.customer_facts=[{key:"pickup_window",value:{start:"10:00",end:"12:00"}}];
 const result=await f.run(v.text,v.reading,"f4-nested");
 assert(result?.reason==="reading_add_requirements_committed","full nested relation");
 const factRows=f.live.state.customer_constraints.customer_reported_facts as Record<string,{value:unknown}>;
 assert(JSON.stringify(factRows.pickup_window?.value)===JSON.stringify({start:"10:00",end:"12:00"}),"actual nested value");
 const next=withContext("Pickup window: start 11:00","unused",{key:"pickup_window"});
 next.reading.customer_facts=[{key:"pickup_window",value:{start:"11:00"}}];
 const previous=JSON.stringify(f.live.state.customer_constraints.customer_reported_facts);
 await f.run(next.text,next.reading,"f4-nested-partial");
 assert(JSON.stringify(f.live.state.customer_constraints.customer_reported_facts)===previous,"unproved prior leaf relabelled");
});
Deno.test("F4 population counts and purpose are independent of named requirements",async()=>{
 const rows=[
   {clause:"Our team has 9 participants",key:"team_size",value:9,nameOnly:true},
   {clause:"The crew has 16 people",key:"party_size",value:16,nameOnly:false},
   // Director-ruled semantic correction (2026-12-06): the owned noun chain stays in the key.
   {clause:"Our workshop has 12 trainees",key:"workshop_trainee_count",value:12,nameOnly:false},
   {clause:"Our project is for a community exhibition",key:"purpose",value:"community exhibition",nameOnly:false},
   {clause:"For a mobile demonstration",key:"display_context",value:"mobile demonstration",nameOnly:true},
 ];
 for(const [i,row] of rows.entries()){
   const f=storage(),v=withContext(row.clause,String(row.value),{key:row.key,nameOnly:row.nameOnly});
   v.reading.customer_facts=[{key:row.key,value:row.value}];
   if(i%2===0)v.reading.demands=[{...v.reading.demands![0],question:v.text,source_quote:v.text}];
   else v.reading.demands![1].subject_refs=["studio-kit"];
   assert(sourceBoundRequirementAddition(f.input(v.text,v.reading,"f4-rel-"+i),null,0)?.kind==="handled","relation admission "+row.clause);
   const outcome=await f.run(v.text,v.reading,"f4-rel-"+i);
   assert(outcome?.reason==="reading_add_requirements_committed"&&f.live.writes===1&&f.live.revision===1,"committed relation "+row.clause);
   assert(f.live.state.entities.length===1&&f.live.state.entities[0].quantity===(row.nameOnly?null:16),"independent item quantity");
   if(row.nameOnly)assert(!f.live.state.entities[0].quantity_evidence,"name-only no quantity evidence");
   const facts=f.live.state.customer_constraints.customer_reported_facts as Record<string,{value:unknown}>;
   assert(facts?.[row.key]?.value===row.value,"actual persisted contextual value");
 }
});
Deno.test("F4 safe unknown relation does not write or echo an unsupported fact",async()=>{
 const f=storage(),v=withContext("我哋而家用緊竹編托盤","竹編托盤",{key:"surface_context",nameOnly:true});
 const outcome=await f.run(v.text,v.reading,"f4-context-unproven");
 assert(outcome?.reason==="reading_add_requirements_committed"&&f.live.writes===1,"safe partial must commit proved requirement");
 assert(!outcome.reply?.includes("竹編托盤")&&/not recorded/i.test(outcome.reply??""),"no echo and explicit neutral clarification");
 assert(f.live.state.entities.length===1&&f.live.state.entities[0].quantity===null,"missing quantity stays missing");
 const facts=f.live.state.customer_constraints.customer_reported_facts as Record<string,{value:unknown}>|undefined;
 assert(!facts||!Object.hasOwn(facts,"surface_context"),"unproven fact not persisted");
});

Deno.test("F4 independently owned unknown-label requirements retain the verified relation plan",async()=>{
 for(const [i,row] of [
   {clause:"Our crew has 14 members",key:"crew_size",value:14},
   {clause:"For a travelling exhibition",key:"purpose",value:"travelling exhibition"},
 ].entries()){
   const f=storage(),v=withContext(row.clause,String(row.value),{key:row.key,nameOnly:i===1});
   v.reading.customer_facts=[{key:row.key,value:row.value}];
   v.reading.demands=v.reading.demands!.map(d=>({...d,source_type:"unknown" as const}));
   const proof=sourceBoundRequirementAddition(f.input(v.text,v.reading,"s4-"+i),null,0);
   assert(proof?.kind==="handled","unknown source label is not a merchant demand");
   const out=await f.run(v.text,v.reading,"s4-"+i);
   assert(out?.reason==="reading_add_requirements_committed"&&f.live.writes===1,"exact customer commit");
   assert(f.live.state.entities.length===1&&f.live.state.entities[0].quantity===(i===1?null:16),"background cannot set quantity");
 }
});
Deno.test("F4 compact legacy quantity proof is not authority to persist background fields",async()=>{
 for(const [i,row] of [
   {text:"6 adults; Studio kit:6 sets.",quantity:6,facts:[{key:"party_size",value:6}],ok:true},
   {text:"6 adults; 6 children; Studio kit:6 sets.",quantity:6,facts:[{key:"a",value:{amount:6,unit:"adults"}},{key:"b",value:{amount:6,unit:"children"}}],ok:true},
   {text:"6 adults; 19; Studio kit:6 sets.",quantity:6,facts:[{key:"party_size",value:6}],ok:false},
   {text:"6 adults; Studio kit:6 sets; buy a cover.",quantity:6,facts:[{key:"party_size",value:6}],ok:false},
   {text:"6 adults; Studio kit:6 sets; add Studio kit.",quantity:6,facts:[{key:"party_size",value:6}],ok:false},
   {text:"Formerly 6 adults; Studio kit:6 sets.",quantity:6,facts:[{key:"party_size",value:6}],ok:false},
 ].entries()){
   const f=storage(),reading=frame(row.text,row.quantity);
   reading.customer_facts=row.facts;
   reading.demands=reading.demands!.map(d=>({...d,source_type:"unknown" as const}));
   const out=await f.run(row.text,reading,"s1-numeric-"+i);
   assert(f.live.state.entities.length===(row.ok?1:0),"quantity admission "+row.text);
   if(row.ok){
     assert(f.live.writes===1&&f.live.state.entities[0].quantity===6,"single attested count");
     const facts=f.live.state.customer_constraints.customer_reported_facts as Record<string,unknown>|undefined;
     assert(!facts||!Object.keys(facts).length,"compact unknown facts never promoted");
     assert(out?.reason==="reading_add_requirements_committed","actual readback acknowledgement");
   }
 }
});
Deno.test("F4 name-only recording introducers preserve current customer source proof",async()=>{
 const f=storage(),v=withContext("I use rainwater","rainwater",{key:"water_source",nameOnly:true});
 const text="Please note down a Studio kit; I use rainwater.";
 v.reading.demands=[{...v.reading.demands![0],question:text,source_quote:text,source_type:"unknown"}];
 const out=await f.run(text,v.reading,"s1-name");
 assert(out?.reason==="reading_add_requirements_committed"&&f.live.writes===1,"actual name-only commit");
 assert(f.live.state.entities[0].quantity===null&&!f.live.state.entities[0].quantity_evidence,"no fabricated count");
});

Deno.test("F4 relation scope is independent of proposed key spelling",()=>{
 for(const row of [
   {skeleton:"My budget is @0@",key:"arbitrary_field",value:"$420"},
   {skeleton:"I'll come by @0@",key:"arbitrary_field",value:"Monday"},
   {skeleton:"我對手套用咗@0@",key:"arbitrary_field",value:"三年"},
 ]){
   assert(classifyF4ContextRelation({skeleton:row.skeleton,slots:[{key:row.key,value:row.value,numeric:false}]})==="UNPROVEN_SAFE","safe shape but unknown field");
 }
 assert(classifyF4ContextRelation({skeleton:"My budget is @0@ and buy a cover",slots:[{key:"budget",value:"$420",numeric:false}]})==="UNSAFE","key cannot hide an action");
});
