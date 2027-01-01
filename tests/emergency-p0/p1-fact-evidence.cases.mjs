// Independent development oracles. Scripted Reading validates the complete
// consumer/handler, never real-model extraction or a formal blind holdout.
let p1Source=995000;
const p1Context='Our workshop theme is alpine';
const p1Requirement='Please add 5 packs of wristbands';
const p1Evidence=()=>({version:1,status:'current',source_quote:p1Context,
 subject_quote:'Our workshop',predicate_quote:'is',value_quote:'alpine'});
function p1Row({context=p1Context,requirement=p1Requirement,evidence=p1Evidence(),value='alpine',key='event_theme',merchant=null}={}){
 const text=[context,requirement,merchant].filter(Boolean).join('. ')+'.';
 const row=repairRow(text,[['wristbands',5,'packs']],[context,requirement,...(merchant?[merchant]:[])]);
 row.frame.customer_facts=[{key,value,...(evidence===undefined?{}:{evidence})}];
 if(merchant){row.frame.intent='mixed_customer_and_merchant_facts';
  row.frame.demands[2]=repairWire.demand(merchant,{subjects:['repair-0'],type:'policy',facts:['cancellation_policy']});}
 return row;
}
function p1Fixture(row,options={}){
 return repairFixture(row.text,row.frame,{source:uuid(++p1Source),...options});
}
function p1ExactFacts(f,key,value){
 const state=f.tables.conversation_commerce_state[0],memory=f.tables.conversation_memory_state[0];
 assert(state&&memory,'real writer and Memory row required');
 const rows=state.state.customer_constraints.customer_reported_facts;
 assert.deepEqual(Object.keys(rows),[key]);assert.deepEqual(rows[key].value,value);
 assert.equal(rows[key].provenance.source_type,'customer');
 assert.equal(rows[key].provenance.source_message_id,state.source_message_id);
 assert.equal(memory.commerce_state_revision,state.revision);
 const admitted=memory.memory.current_customer_facts.filter(x=>x.key===key||x.key.endsWith('.'+key));
 assert.equal(admitted.length,1,'same admitted fact must reach canonical Memory');
 assert.deepEqual(admitted[0].value,value);assert.equal(admitted[0].source_message_id,state.source_message_id);
 assert.equal(admitted[0].authority,'customer');
 return state;
}
for(const enriched of [false,true])test('P1 evidence handler exact state Memory and duplicate delivery '+enriched,async()=>{
 const row=p1Row();if(!enriched)delete row.frame.customer_facts[0].evidence;
 const f=p1Fixture(row);repairAssertAck(f,await f.run(),row);const state=p1ExactFacts(f,'event_theme','alpine');
 assert(f.commits[0].content.includes('alpine'),'required proved background must be echoed');
 assert(!/background detail.*clarify|which background/i.test(f.commits[0].content));
 const before=structuredClone(state),memory=structuredClone(f.tables.conversation_memory_state),calls=f.requests.length;
 assert.equal((await f.run()).status,200);assert.equal(f.commits.length,1);
 assert.deepEqual(f.tables.conversation_commerce_state[0],before);assert.deepEqual(f.tables.conversation_memory_state,memory);
 assert.equal(f.requests.slice(calls).filter(r=>r.url.includes('/rag/context-search')||r.url.includes(':generateContent')).length,0);
});
for(const kind of ['invalid-status','missing-field','wrong-role','wrong-key','former-current'])test('P1 evidence handler never promotes invalid '+kind,async()=>{
 let row=p1Row();
 if(kind==='invalid-status')row.frame.customer_facts[0].evidence.status='assumed';
 if(kind==='missing-field')delete row.frame.customer_facts[0].evidence.predicate_quote;
 if(kind==='wrong-role'){row.frame.customer_facts[0].evidence.subject_quote='theme';row.frame.customer_facts[0].evidence.predicate_quote='Our workshop';}
 if(kind==='wrong-key')row.frame.customer_facts[0].key='party_size';
 if(kind==='former-current'){
  const context='Our previous workshop theme is alpine';
  row=p1Row({context,evidence:{...p1Evidence(),source_quote:context,subject_quote:'Our previous workshop'}});
 }
 const f=p1Fixture(row);assert.equal((await f.run()).status,200);assert(!repairAcknowledged(f));
 for(const state of f.tables.conversation_commerce_state??[])assert(!state.state.customer_constraints.customer_reported_facts);
 for(const memory of f.tables.conversation_memory_state??[])assert(!memory.memory.current_customer_facts.some(x=>['event_theme','party_size'].includes(x.key)||x.key.endsWith('.event_theme')||x.key.endsWith('.party_size')));
 assert.equal(f.commits.length,1);assert(!f.commits[0].content.includes(repairSentinel));
});
for(const malformed of [false,true])test('P1 evidence earlier entity error cannot discard present evidence '+malformed,async()=>{
 const row=p1Row();row.frame.entities[0].confidence='high';
 if(malformed)delete row.frame.customer_facts[0].evidence.value_quote;
 const f=p1Fixture(row);assert.equal((await f.run()).status,200);
 assert.equal(f.commits[0].metadata.source_error_code,'LLM_INVALID_OUTPUT');assert(!repairAcknowledged(f));
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,0);
 assert.equal((f.tables.conversation_commerce_state??[]).length,0);
});
for(const shape of ['no-entity','attributes','constraints','specialized-fact','alternate-intent'])
test('P1 evidence cannot escape the complete proof plan through '+shape,async()=>{
 const row=p1Row();row.frame.customer_facts[0].value='invented-gold';
 if(shape==='no-entity')row.frame.entities=[];
 if(shape==='attributes')row.frame.entities[0].attributes={description:'wristbands'};
 if(shape==='constraints')row.frame.entities[0].constraints={description:'wristbands'};
 if(shape==='specialized-fact')row.frame.customer_facts[0].key='paired_site_observation';
 if(shape==='alternate-intent')row.frame.intent='customer_context_update';
 const f=p1Fixture(row);assert(repairCanonical(f,row.text,row.frame),'valid canonical frame exercises actual scope fence');
 assert.equal((await f.run()).status,200);assert.equal(f.commits[0].metadata.source_error_code,'LLM_INVALID_OUTPUT');
 assert.equal((f.tables.conversation_commerce_state??[]).length,0);
 assert.equal((f.tables.conversation_memory_state??[]).length,0);
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,0);
 assert(!repairAcknowledged(f));assert(!f.commits[0].content.includes('invented-gold'));
});
test('P1 evidence harmless discourse does not become a fact or clarification',async()=>{
 const row=repairRow('Many thanks. Please add 5 packs of wristbands.',[['wristbands',5,'packs']],['Many thanks','Please add 5 packs of wristbands']);
 const f=p1Fixture(row);repairAssertAck(f,await f.run(),row);
 assert(!f.tables.conversation_commerce_state[0].state.customer_constraints.customer_reported_facts);
 assert(!/clarif|background|thank/i.test(f.commits[0].content));
});
for(const grounded of [false,true])test('P1 evidence mixed request retains actual merchant KB and exact fact '+grounded,async()=>{
 const merchant='What is the cancellation policy for wristbands?',row=p1Row({merchant});
 const answer='Cancellation requests for wristbands must be submitted at least 48 hours in advance.';
 const options=grounded?{originalRagResponse:task1cRagDocuments(task2PolicyDocument('p1-cancellation-policy',answer)),
  answer,verifierGrounded:true,verifierIds:['E1'],
  verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}]}:{};
 const f=p1Fixture(row,options);assert.equal((await f.run()).status,200);
 if(process.env.C3_P1_EVIDENCE_DIR){
  fs.mkdirSync(process.env.C3_P1_EVIDENCE_DIR,{recursive:true});
  fs.writeFileSync(path.join(process.env.C3_P1_EVIDENCE_DIR,'mixed-'+grounded+'.json'),
   JSON.stringify({tables:f.tables,events:f.events,requests:f.requests,commits:f.commits,logs:f.logs}));
 }
 const calls=f.requests.filter(r=>r.url.includes('/rag/context-search'));
 assert.equal(calls.length,1,'merchant demand must reach actual KB boundary');
 assert.equal(calls[0].body.company_id,34,'KB tenant remains the verified fixture tenant');
 assert(String(calls[0].body.query).includes('cancellation'),'exact requested policy retained');
 assert(String(calls[0].body.query).includes('wristbands'),'merchant subject retained');
 assert(!String(calls[0].body.query).includes('alpine'),'customer context is not merchant authority');
 p1ExactFacts(f,'event_theme','alpine');assert.equal(f.commits.length,1);
 if(grounded){assert.match(f.commits[0].content,/48/);assert(!f.commits[0].content.includes(repairSentinel));}
 else assert(!f.commits[0].content.includes('48'),'missing KB cannot borrow other fixture evidence');
 assert(!/^I(?:'ve| have) noted your requirements.*[.!]$/s.test(f.commits[0].content),'mixed turn cannot end with only a requirement ACK');
});
// --- G1 registry / F1-F5 successor: complete handler, with and without evidence ---
const g1Facts=f=>f.tables.conversation_commerce_state?.[0]?.state.customer_constraints.customer_reported_facts??{};
const g1Memory=f=>(f.tables.conversation_memory_state??[]).flatMap(m=>m.memory.current_customer_facts??[]);
const g1Kb=f=>f.requests.filter(r=>r.url.includes('/rag/context-search')).length;
const g1Ev=(context,subject,predicate,value)=>({version:1,status:'current',source_quote:context,subject_quote:subject,predicate_quote:predicate,value_quote:value});
function g1Row(context,facts,{evidence=true,merchant=null}={}){
 const row=p1Row({context,merchant});
 row.frame.customer_facts=facts.map(x=>({key:x.key,value:x.value,...(evidence?{evidence:g1Ev(context,x.subject,x.predicate,x.quote??String(x.value))}:{})}));
 return row;
}
const g1Studio=[{key:'studio_floor',value:'third floor',subject:'My studio',predicate:'is on'}];
for(const evidence of [true,false])test('P1 evidence G1 registry relation is stored, in Memory, echoed and idempotent; evidence='+evidence,async()=>{
 const row=g1Row('My studio is on the third floor',g1Studio,{evidence});
 const f=p1Fixture(row);repairAssertAck(f,await f.run(),row);p1ExactFacts(f,'studio_floor','third floor');
 assert(f.commits[0].content.includes('third floor'),'required proved background must be echoed');
 assert(!/not recorded the remaining detail/i.test(f.commits[0].content));assert.equal(g1Kb(f),0);
 const before=structuredClone(f.tables.conversation_commerce_state[0]);
 assert.equal((await f.run()).status,200);assert.equal(f.commits.length,1);assert.deepEqual(f.tables.conversation_commerce_state[0],before);
});
for(const sample of [
 {id:'unknown relation',context:'My garden slopes steeply',facts:[{key:'garden_gradient',value:'steeply',subject:'My garden',predicate:'slopes'}]},
 {id:'approximate budget',context:'Our budget is approximately 5000',facts:[{key:'budget',value:5000,subject:'Our budget',predicate:'is',quote:'5000'}]},
])for(const evidence of [true,false])test('P1 evidence F4 '+sample.id+' is positively separated; evidence='+evidence,async()=>{
 const row=g1Row(sample.context,sample.facts,{evidence});
 const f=p1Fixture(row);assert.equal((await f.run()).status,200);
 assert(repairAcknowledged(f),'the independently proved requirement is committed');
 assert.deepEqual(g1Facts(f),{},'unproved fact is not stored');
 assert(!g1Memory(f).some(x=>x.key===sample.facts[0].key||x.key.endsWith('.'+sample.facts[0].key)),'unproved fact is not in Memory');
 assert.equal(g1Kb(f),0,'no unrelated KB');assert.equal(f.commits.length,1);
 assert(/not recorded the remaining detail/i.test(f.commits[0].content),'truthful targeted clarification');
 const state=f.tables.conversation_commerce_state[0];
 assert.equal(state.state.entities.length,1);assert.equal(state.state.entities[0].quantity,5);
});
for(const sample of [
 {id:'C01 mis-keyed owned item',context:'My jacket is blue',facts:[{key:'hair_color',value:'blue',subject:'My jacket',predicate:'is'}]},
 {id:'C03 dropped possessor',context:"My neighbour's theme is coral",facts:[{key:'theme',value:'coral',subject:"My neighbour's theme",predicate:'is'}]},
 {id:'C04 financial balance',context:'My invoice balance is zero',facts:[{key:'outstanding_balance',value:0,subject:'My invoice balance',predicate:'is',quote:'zero'}]},
 {id:'protected key',context:'My jacket is blue',facts:[{key:'order_status',value:'blue',subject:'My jacket',predicate:'is'}]},
])for(const evidence of [true,false])test('P1 evidence F2 '+sample.id+' is never stored; evidence='+evidence,async()=>{
 const row=g1Row(sample.context,sample.facts,{evidence});
 const f=p1Fixture(row);assert.equal((await f.run()).status,200);
 assert.deepEqual(g1Facts(f),{},'no canonical fact');
 assert(!g1Memory(f).some(x=>sample.facts.some(y=>x.key===y.key||x.key.endsWith('.'+y.key))),'no Memory fact');
 assert.equal(f.commits.length,1);assert(!f.commits[0].content.includes(repairSentinel));
 assert(!/You also mentioned/i.test(f.commits[0].content),'nothing echoed as recorded');
});
test('P1 evidence F2 coordinated facts cannot exchange values',async()=>{
 const context='My theme is coral and our colour is blue';
 const swapped=g1Row(context,[{key:'theme',value:'blue',subject:'My',predicate:'theme is'},{key:'colour',value:'coral',subject:'our',predicate:'colour is'}]);
 const f=p1Fixture(swapped);assert.equal((await f.run()).status,200);assert.deepEqual(g1Facts(f),{});
 const straight=g1Row(context,[{key:'theme',value:'coral',subject:'My',predicate:'theme is'},{key:'colour',value:'blue',subject:'our',predicate:'colour is'}]);
 const g=p1Fixture(straight);repairAssertAck(g,await g.run(),straight);
 const rows=g1Facts(g);assert.deepEqual(Object.keys(rows).sort(),['colour','theme']);
 assert.equal(rows.theme.value,'coral');assert.equal(rows.colour.value,'blue');
});
test('P1 evidence F5 typed courtesy needs no KB, fact or clarification',async()=>{
 const row=p1Row({context:"Hope you're having a good day"});row.frame.customer_facts=[];
 const f=p1Fixture(row);repairAssertAck(f,await f.run(),row);
 assert.deepEqual(g1Facts(f),{});assert.equal(g1Kb(f),0);
 assert(!/clarify|not recorded/i.test(f.commits[0].content));
});
test('P1 evidence F5 hypothetical customer-only evidence asks for the detail without KB or write',async()=>{
 const row=g1Row('If our group had 14 people we would come Saturday',[{key:'group_size',value:14,subject:'our group',predicate:'had',quote:'14'}]);
 const f=p1Fixture(row);assert.equal((await f.run()).status,200);
 assert(!repairAcknowledged(f));assert.equal(g1Kb(f),0,'customer-only unresolved context is not a KB lookup');
 assert.deepEqual(g1Facts(f),{});assert.equal(f.commits.length,1);
 assert(!f.commits[0].content.includes('Saturday')&&!f.commits[0].content.includes('14'));
});
test('P1 evidence G1 mixed turn keeps the registry fact and the actual merchant KB question',async()=>{
 const merchant='What is your cancellation policy for wristbands';
 const row=g1Row('My studio is on the third floor',g1Studio,{merchant});
 const f=p1Fixture(row);assert.equal((await f.run()).status,200);
 const kb=f.requests.filter(r=>r.url.includes('/rag/context-search'));
 assert.equal(kb.length,1,'exactly the merchant question reaches KB');
 assert(!JSON.stringify(kb[0].body??'').includes('third floor'),'customer context is not a KB query');
 assert.equal(g1Facts(f).studio_floor?.value,'third floor');
});
// --- Canonical proof repair: seven confirmed wrong writes, the wrong clarification, both routes ---
for(const sample of [
 {id:'only operator',context:'Our budget is only 5000',separated:true,facts:[{key:'budget',value:5000,subject:'Our budget',predicate:'is',quote:'5000'}]},
 {id:'budget as ceiling',context:'Our budget is 5000',facts:[{key:'budget_limit',value:5000,subject:'Our budget',predicate:'is',quote:'5000'}]},
 {id:'guests as party size',context:'We have 30 guests',facts:[{key:'party_size',value:30,subject:'We',predicate:'have',quote:'30'}]},
 {id:'mass unit as width',context:'My desk is 4 kg wide',facts:[{key:'desk_width',value:'4 kg',subject:'My desk',predicate:'is'}]},
 {id:'invalid date',context:'I will pick up on 2026-99-99',facts:[{key:'pickup_date',value:'2026-99-99',subject:'I',predicate:'will pick up on'}]},
 {id:'invalid time',context:'I will pick up at 99:99',facts:[{key:'pickup_time',value:'99:99',subject:'I',predicate:'will pick up at'}]},
 {id:'dropped owner',context:'Our workshop has 12 trainees',facts:[{key:'trainee_count',value:12,subject:'Our workshop',predicate:'has',quote:'12'}]},
 {id:'wrong clarification',context:'We use gas',facts:[{key:'payment_method',value:'gas',subject:'We',predicate:'use'}]},
 {id:'zh approximate budget',context:'我哋嘅預算大約係5000蚊',separated:true,facts:[{key:'budget',value:'5000蚊',subject:'我哋嘅預算',predicate:'係'}]},
 {id:'purpose under a wrong key',context:'Our project is for a community exhibition',separated:true,facts:[{key:'favourite_colour',value:'community exhibition',subject:'Our project',predicate:'is for'}]},
])for(const evidence of [true,false])test('P1 evidence canonical '+sample.id+' is never stored; evidence='+evidence,async()=>{
 const row=g1Row(sample.context,sample.facts,{evidence});
 const f=p1Fixture(row);assert.equal((await f.run()).status,200);
 assert.deepEqual(g1Facts(f),{},'no canonical fact');
 assert(!g1Memory(f).some(x=>sample.facts.some(y=>x.key===y.key||x.key.endsWith('.'+y.key))),'no Memory fact');
 assert.equal(g1Kb(f),0,'no unrelated KB');assert.equal(f.commits.length,1);
 const reply=f.commits[0].content;
 assert(!/You also mentioned|你亦提到|你还提到/i.test(reply),'nothing echoed as recorded');
 assert(!/measurement or quantity|尺寸或數量|尺寸或数量/i.test(reply),'no quantity prompt for a background detail');
 if(sample.separated){assert(repairAcknowledged(f),'independent requirement committed');
  assert(/not recorded the remaining detail|其餘內容暫未記錄|其余内容暂未记录/i.test(reply),'truthful targeted clarification');}
 else{assert(!repairAcknowledged(f),'an understood contradiction commits nothing');
  assert(/could not confirm one of the details|其中一項資料我未能確認|其中一项资料我未能确认/i.test(reply),'truthful request to restate that detail');}
});
for(const sample of [
 {context:'Our budget is exactly 5000',fact:{key:'budget',value:5000,subject:'Our budget',predicate:'is',quote:'5000'}},
 {context:'Our budget limit is 5000',fact:{key:'budget_limit',value:5000,subject:'Our budget limit',predicate:'is',quote:'5000'}},
 {context:'We have 30 guests',fact:{key:'guest_count',value:30,subject:'We',predicate:'guests',quote:'30'}},
 {context:'My desk is 120 cm wide',fact:{key:'desk_width',value:'120 cm',subject:'My desk',predicate:'wide'}},
 {context:'I will pick up on 2026-12-09',fact:{key:'pickup_date',value:'2026-12-09',subject:'I',predicate:'will pick up on'}},
 {context:'I will pick up at 16:30',fact:{key:'pickup_time',value:'16:30',subject:'I',predicate:'will pick up at'}},
 {context:'Our workshop has 12 trainees',fact:{key:'workshop_trainee_count',value:12,subject:'Our workshop',predicate:'has',quote:'12'}},
 {context:'I use well water',fact:{key:'water_source',value:'well water',subject:'I',predicate:'use'}},
])for(const evidence of [true,false])test('P1 evidence canonical true relation '+sample.fact.key+' is stored, in Memory and echoed; evidence='+evidence,async()=>{
 const row=g1Row(sample.context,[sample.fact],{evidence});
 const f=p1Fixture(row);repairAssertAck(f,await f.run(),row);p1ExactFacts(f,sample.fact.key,sample.fact.value);
 assert(f.commits[0].content.includes(sample.context),'required proved background must be echoed');
 assert.equal(g1Kb(f),0);
});

// Source-ambiguous evidence stays rejected; its user-visible recovery is not a system outage.
test('P1 evidence ambiguous predicate retains source rejection and asks for a truthful restatement',async()=>{
 const context='Our workshop theme is alpine and our budget is flexible';
 const row=p1Row({context,evidence:{...p1Evidence(),source_quote:context,predicate_quote:'is'}});
 const f=p1Fixture(row);assert.equal((await f.run()).status,200);
 assert.equal(f.commits.length,1);
 const meta=f.commits[0].metadata;
 assert.equal(meta.source_error_code,'LLM_INVALID_OUTPUT');
 assert.equal(meta.semantic_failure_receipt.stage,'semantic_source_binding');
 assert.equal(meta.semantic_failure_receipt.contract_rejection,'canonical_fact_evidence');
 assert.equal(meta.generation_success,false);
 assert.match(f.commits[0].content,/not recorded.*request|暫未記錄|暂未记录/u);
 assert.match(f.commits[0].content,/restate|重新講清楚|重新说明/u);
 assert.equal((f.tables.conversation_commerce_state??[]).length,0);
 assert.equal((f.tables.conversation_memory_state??[]).length,0);
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,0);
 assert(!repairAcknowledged(f));
 const after=await f.run();assert.equal(after.status,200);assert.equal(f.commits.length,1);
});

// Public engineering recurrence of the pre-seal recap/receipt defect. The
// original public ADD fixture owns the prior fact; no formal set is read.
for(const [label,question,intent,lang] of [
 ['explicit summary','Please summarize my latest requirements without looking up products.','requirements_recap','en'],
 ['ordinary portfolio inquiry','What are my current requirements?','other','en'],
 ['written Chinese portfolio inquiry','請總結我目前的需求。','other','zh-TW'],
 ['Cantonese portfolio inquiry','可唔可以講返我而家嘅要求？','other','yue-HK'],
])test('P1 evidence source-bound fenced portfolio recap '+label,async()=>{
 const seed=repairRow('Many thanks. Please add 5 packs of wristbands.',[['wristbands',5,'packs']],['Many thanks','Please add 5 packs of wristbands']);
 const first=p1Fixture(seed);const sr=await first.run();assert.equal(sr.status,200);assert.equal(first.commits.length,1);
 const before=structuredClone(first.tables);
 const frame=repairWire.reading(question,{operation:'ASK_FACT',intent,language:lang,entities:[],demands:[repairWire.demand(question,{type:'general',subjects:[]})]});
 const f=repairFixture(question,frame,{source:uuid(++p1Source),previous:first.tables,history:first.tables.messages});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify({status:r.status,error:r.body?.error}));assert.equal(f.commits.length,1);
 assert.equal(f.commits[0].metadata.response_route,'canonical_memory_recall');assert.equal(f.commits[0].metadata.recall_fact_type,'summary');assert.equal(f.commits[0].metadata.recap_read_only,true);
 assert.match(f.commits[0].content,/wristbands/iu);assert.match(f.commits[0].content,/5/u);
 assert.deepEqual(f.tables.conversation_commerce_state,before.conversation_commerce_state);assert.deepEqual(f.tables.conversation_memory_state,before.conversation_memory_state);
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')||/\/rpc\/(upsert_conversation_commerce_state_v1|c3_commit_conversation_memory_tx|c3_finalize_memory_reply_tx)$/.test(new URL(r.url).pathname)).length,0);
 const again=await f.run();assert.equal(again.status,200);assert.equal(f.commits.length,1);
});
test('P1 evidence fenced portfolio recap rejects missing original source before reply commit',async()=>{
 const seed=repairRow('Many thanks. Please add 5 packs of wristbands.',[['wristbands',5,'packs']],['Many thanks','Please add 5 packs of wristbands']);
 const first=p1Fixture(seed);assert.equal((await first.run()).status,200);
 const q='Please summarize my latest requirements without looking up products.';
 const frame=repairWire.reading(q,{operation:'ASK_FACT',intent:'requirements_recap',entities:[],demands:[repairWire.demand(q,{type:'general'})]});
 const previous=structuredClone(first.tables),history=first.tables.messages.filter(m=>m.role!=='visitor');
 const f=repairFixture(q,frame,{source:uuid(++p1Source),previous,history});
 const r=await f.run();assert.equal(r.status,409,JSON.stringify(r));assert.equal(r.body.error,'canonical_recap_source_unverified');assert.equal(f.commits.length,0);
 assert.deepEqual(f.tables.conversation_commerce_state,previous.conversation_commerce_state);assert.deepEqual(f.tables.conversation_memory_state,previous.conversation_memory_state);
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,0);
});

test('P1 evidence fenced recap sources obey scoped five-missing-ID limit',async()=>{
 const seed=repairRow('Many thanks. Please add 5 packs of wristbands.',[['wristbands',5,'packs']],['Many thanks','Please add 5 packs of wristbands']);
 const first=p1Fixture(seed);assert.equal((await first.run()).status,200);
 const c=first.tables.conversation_commerce_state[0],m=first.tables.conversation_memory_state[0].memory;
 const mod=first.load(path.join(root,'supabase/functions/_shared/conversation-recall.ts'));
 const q='What are my current requirements?',sourceRow=first.tables.messages.find(x=>x.role==='visitor');
 const input={company_id:c.company_id,conversation_id:c.conversation_id,source_message_id:uuid(++p1Source),question:q,memory:m,commerce:c,enabled:true,recent_rows:[sourceRow],fetch_missing:async()=>{throw Error('no missing read expected')}};
 const present=await mod.loadScopedRecallVisitorSources(input);assert.equal(present.status,'verified');assert.equal(present.targeted_count,0);assert(present.rows.some(r=>r.id===sourceRow.id));
 const missing=await mod.loadScopedRecallVisitorSources({...input,recent_rows:[],fetch_missing:async ids=>({rows:[]})});assert.equal(missing.status,'missing');assert.equal(missing.targeted_count,1);
 const foreign=await mod.loadScopedRecallVisitorSources({...input,recent_rows:[],fetch_missing:async ids=>({rows:[{...sourceRow,conversation_id:uuid(777)}]})});assert.equal(foreign.status,'failed');
 const overflow=structuredClone(m);const extra=Array.from({length:6},(_,i)=>uuid(998400+i));overflow.handoff_relevant_state.source_owned_add_context_fence.ids=extra;overflow.current_customer_facts=extra.map((id,i)=>({key:'public_'+i,value:i,authority:'customer',source_message_id:id}));
 const capped=await mod.loadScopedRecallVisitorSources({...input,memory:overflow,recent_rows:[]});assert.equal(capped.status,'over_cap');assert.equal(capped.targeted_count,6);
});
