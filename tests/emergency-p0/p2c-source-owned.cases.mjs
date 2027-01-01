// Fresh synthetic handler scenarios, independent of every exposed P2 row.
let ownershipSource=989000;
async function ownershipSeed(items=[['Spruce digitisation',8,'batches']]) {
  const text=items.map(([name,n,unit])=>n===null?`I need ${name}`:`I need ${n} ${unit} of ${name}`).join('; ')+'.';
  const row=repairRow(text,items),f=repairFixture(text,row.frame,{source:uuid(++ownershipSource)});
  repairAssertAck(f,await f.run(),row);return f;
}
function ownershipNext(first,text,frame,options={}) {
  return repairFixture(text,frame,{source:uuid(++ownershipSource),previous:first.tables,
    history:first.tables.messages.slice().reverse(),...options});
}
function ownershipNoKB(f,result) {
  assert.equal(result.status,200,JSON.stringify(result.body));
  assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,0,'customer outcome must not become merchant lookup');
  assert.equal(f.commits.length,1,'one durable reply');
  assert(!f.commits[0].content.includes(repairSentinel),'unverified model draft cannot own reply');
}
function ownershipRead(text,refs=[],unclear=false) {
  const facts=['the quantity recorded in the earlier customer requirement for the selected item'];
  return repairWire.reading(text,{operation:unclear?'NO_STATE_CHANGE':'ASK_FACT',intent:'customer_fact_recall',
    referents:refs.map(repairWire.persistent),facts,unclear,sourceType:'general',subjects:refs});
}
for(const [operation,verb,status] of [['CANCEL_ITEM','Cancel','cancelled'],['DEFER','Defer','deferred']])
test('P2c ownership writer frame survives knowledge projection '+operation,async()=>{
  const first=await ownershipSeed(),before=structuredClone(first.tables.conversation_commerce_state[0]),e=before.state.entities[0];
  const text=`${verb} Spruce digitisation.`;
  const frame=repairWire.reading(text,{operation,intent:'customer_lifecycle',referents:[repairWire.persistent(e.entity_id)],
    entities:[repairWire.entity(e.entity_id,'Spruce digitisation',null,null)],sourceType:'general'});
  const f=ownershipNext(first,text,frame),result=await f.run();ownershipNoKB(f,result);
  const after=f.tables.conversation_commerce_state[0];assert.equal(after.revision,before.revision+1);
  assert.equal(after.state.entities[0].status,status);assert.equal(after.state.entities[0].quantity,8);
  assert.equal(f.tables.conversation_memory_state[0].commerce_state_revision,after.revision);
  assert.match(f.commits[0].content,status==='cancelled'?/cancel|取消/i:/defer|paused|暫緩|暂缓/i);
});
for(const inherited of [false,true])test('P2c ownership polite relative update reaches original B2 reply '+inherited,async()=>{
  const first=await ownershipSeed(),before=structuredClone(first.tables.conversation_commerce_state[0]),e=before.state.entities[0];
  const quote=inherited?'Reduce Spruce digitisation by 3 fewer':'Reduce Spruce digitisation, -3 batches';
  const text='Please, '+quote+'.';
  const frame=repairWire.reading(text,{operation:'SET_QUANTITY',intent:'customer_lifecycle',
    entities:[repairWire.entity(e.entity_id,'Spruce digitisation',-3,inherited?null:'batches')],
    referents:[repairWire.persistent(e.entity_id)],correction:true,relative:true,
    demands:[repairWire.demand(quote,{type:'general',subjects:[e.entity_id],correction:true})]});
  const f=ownershipNext(first,text,frame),result=await f.run();ownershipNoKB(f,result);
  const after=f.tables.conversation_commerce_state[0];assert.equal(after.revision,before.revision+1);
  assert.equal(after.state.entities[0].quantity,5);assert.equal(after.state.entities[0].quantity_evidence.kind,'derived');
  assert(f.commits[0].content.includes('5 batches'),'reply must state the committed quantity');
});
test('P2c ownership literal customer context survives strict and reply paths',async()=>{
  const requirement='I need Spruce digitisation',context='purpose: seasonal exhibition';
  const text=requirement+'; '+context+'.';
  const frame=repairWire.reading(text,{entities:[repairWire.entity('synthetic-spruce','Spruce digitisation',null,null)],
    customerFacts:[{key:'purpose',value:'seasonal exhibition'}],demands:[
      repairWire.demand(requirement,{type:'general',subjects:['synthetic-spruce']}),
      repairWire.demand(context,{type:'general'})]});
  const f=repairFixture(text,frame,{source:uuid(++ownershipSource)}),result=await f.run();ownershipNoKB(f,result);
  assert(repairAcknowledged(f));assert(f.commits[0].content.includes('seasonal exhibition'));
  assert.equal(f.tables.conversation_commerce_state[0].state.entities.length,1);
});
for(const quantity of [8,0,null])test('P2c ownership typed customer record answer '+quantity,async()=>{
  const first=await ownershipSeed([['Spruce digitisation',quantity,'batches']]);
  const before=structuredClone(first.tables.conversation_commerce_state[0]),e=before.state.entities[0];
  const text='How many batches of Spruce digitisation did I request earlier?';
  const f=ownershipNext(first,text,ownershipRead(text,[e.entity_id])),result=await f.run();ownershipNoKB(f,result);
  assert.deepEqual(f.tables.conversation_commerce_state[0],before,'recall must not mutate Commerce');
  const current=f.tables.messages.find(row=>row.role==='visitor'&&row.content===text);
  assert.equal(f.tables.conversation_memory_state[0].source_message_id,current.id,'current question must receive a real Memory receipt');
  const memoryWrite=f.requests.findIndex(r=>r.url.includes('/rpc/c3_commit_conversation_memory_tx'));
  const replyWrite=f.requests.findIndex(r=>r.url.includes('/rpc/commit_ai_reply_tx'));
  assert(memoryWrite>=0&&replyWrite>memoryWrite,'Memory CAS must precede exactly-once reply commit');
  if(quantity===null)assert.match(f.commits[0].content,/not.*(?:record|state)|no.*quantity|未.*(?:數量|数量)/i);
  else assert(f.commits[0].content.includes(String(quantity)+' batches'),'known count/unit must be answered, not generic clarification');
});
test('P2c ownership unresolved two-entity recall clarifies without guessing',async()=>{
  const first=await ownershipSeed([['Spruce digitisation',8,'batches'],['Mica annotation',4,'sets']]);
  const before=structuredClone(first.tables.conversation_commerce_state[0]);
  const text='How many did I request earlier?';
  const f=ownershipNext(first,text,ownershipRead(text,[],true)),result=await f.run();ownershipNoKB(f,result);
  assert.deepEqual(f.tables.conversation_commerce_state[0],before);
  assert.match(f.commits[0].content,/which|specify|邊|哪|指定|確認|确认/i);
  assert(!/8 batches|4 sets/.test(f.commits[0].content));
});
for(const operation of ['ADD_ITEM','SET_QUANTITY','CANCEL_ITEM','ASK_FACT'])test('P2c ownership independent merchant portion remains KB '+operation,async()=>{
  const first=await ownershipSeed(),e=first.tables.conversation_commerce_state[0].state.entities[0];
  const customer=operation==='ADD_ITEM'?'I need Mica annotation':operation==='SET_QUANTITY'?'Reduce Spruce digitisation, -3 batches':operation==='CANCEL_ITEM'?'Cancel Spruce digitisation':'How many batches of Spruce digitisation did I request earlier?';
  const merchant='What is the cancellation policy?',text=customer+'; '+merchant;
  const facts=['cancellation_policy'];
  const frame=repairWire.reading(text,{operation,intent:operation==='ASK_FACT'?'customer_fact_recall':operation==='ADD_ITEM'?'customer_requirement':'customer_lifecycle',
    entities:operation==='ASK_FACT'?[]:[repairWire.entity(operation==='ADD_ITEM'?'mica-annotation':e.entity_id,operation==='ADD_ITEM'?'Mica annotation':'Spruce digitisation',operation==='SET_QUANTITY'?-3:null,operation==='SET_QUANTITY'?'batches':null)],
    referents:operation==='ADD_ITEM'?[]:[repairWire.persistent(e.entity_id)],facts,
    correction:operation==='SET_QUANTITY',relative:operation==='SET_QUANTITY',demands:[
      repairWire.demand(customer,{type:'general',subjects:[e.entity_id]}),
      repairWire.demand(merchant,{type:'policy',subjects:[e.entity_id],facts})]});
  const f=ownershipNext(first,text,frame);await f.run();
  assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,1);
  assert(!repairAcknowledged(f),'customer ACK must not swallow independent policy');
});
for(const operation of ['ADD_ITEM','SET_QUANTITY','CANCEL_ITEM','ASK_FACT'])test('P2c ownership incorrect general label cannot hide merchant request '+operation,async()=>{
  const first=await ownershipSeed(),e=first.tables.conversation_commerce_state[0].state.entities[0];
  const text=operation==='ADD_ITEM'?'I need Mica annotation; explain the return procedure.':
    operation==='SET_QUANTITY'?'Reduce Spruce digitisation, -3 batches; tell me the delivery time.':
    operation==='CANCEL_ITEM'?'Cancel Spruce digitisation; explain the return procedure.':
    'How many batches of Spruce digitisation did I request earlier, and what is the current price?';
  const frame=repairWire.reading(text,{operation,intent:operation==='ASK_FACT'?'customer_fact_recall':operation==='ADD_ITEM'?'customer_requirement':'customer_lifecycle',
    entities:operation==='ASK_FACT'?[]:[repairWire.entity(operation==='ADD_ITEM'?'mica-annotation':e.entity_id,operation==='ADD_ITEM'?'Mica annotation':'Spruce digitisation',operation==='SET_QUANTITY'?-3:null,operation==='SET_QUANTITY'?'batches':null)],
    referents:operation==='ADD_ITEM'?[]:[repairWire.persistent(e.entity_id)],
    facts:operation==='ASK_FACT'?['the quantity previously recorded in this customer conversation']:[],
    correction:operation==='SET_QUANTITY',relative:operation==='SET_QUANTITY',sourceType:'general'});
  const f=ownershipNext(first,text,frame),result=await f.run();
  assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,1,JSON.stringify({result,commits:f.commits.map(c=>({content:c.content,route:c.metadata?.response_route})),events:f.events.slice(-6)}));
  assert(!repairAcknowledged(f));
});

for(const question of ['what is the usual completion time','如何安排退款'])test('P2c ownership punctuationless merchant question '+question,async()=>{
  const first=await ownershipSeed(),e=first.tables.conversation_commerce_state[0].state.entities[0];
  const text='Cancel Spruce digitisation; '+question;
  const frame=repairWire.reading(text,{operation:'CANCEL_ITEM',intent:'customer_lifecycle',
    entities:[repairWire.entity(e.entity_id,'Spruce digitisation',null,null)],
    referents:[repairWire.persistent(e.entity_id)],sourceType:'general'});
  const f=ownershipNext(first,text,frame),result=await f.run();
  assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,1,JSON.stringify(result));
  assert(!repairAcknowledged(f));
});
