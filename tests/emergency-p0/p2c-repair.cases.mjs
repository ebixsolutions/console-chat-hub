// New synthetic engineering evidence; never the consumed P2c holdout.
const repairEmptyRag={success:true,context_found:false,selected_documents:[],citations:[]};
const repairSentinel='UNTRUSTED_REPAIR_DRAFT';
const repairFixture=(text,frame,options={})=>fixture(text,{fullChain:true,originalPreview:true,
 captureEvidence:true,originalRagResponse:repairEmptyRag,semantic:repairWire.encodeV8(text,frame),
 answer:repairSentinel,verifierGrounded:false,...options});
function repairCanonical(f,text,frame){
 const m=f.load(path.join(root,'supabase/functions/_shared/commerce-semantic-frame.ts'));
 const reject=()=>{throw Error('synthetic Reading rejected');};
 return m.normalizeCommerceSemanticFrame(m.decodeCommerceSemanticWire(repairWire.encodeV8(text,frame),reject),reject);
}
function repairRow(text,items,quotes=[text],language='en'){
 const entities=items.map(([name,quantity,unit],i)=>repairWire.entity('repair-'+i,name,quantity,unit));
 const demands=quotes.map(q=>repairWire.demand(q,{type:'general',subjects:entities.filter(e=>q.includes(e.name)).map(e=>e.entity_ref)}));
 return {text,items,frame:repairWire.reading(text,{entities,demands,language})};
}
const repairRows=[
 repairRow('I need 4 sessions of Cedar coaching.',[['Cedar coaching',4,'sessions']]),
 repairRow('Please note 6 visits of Basin inspection.',[['Basin inspection',6,'visits']]),
 repairRow('I need 4 sessions of Cedar coaching; I need 2 visits of Basin inspection.',
  [['Cedar coaching',4,'sessions'],['Basin inspection',2,'visits']],
  ['I need 4 sessions of Cedar coaching','I need 2 visits of Basin inspection']),
 repairRow('我需要霞光攝影3節，仲要潮汐剪接2節。',
  [['霞光攝影',3,'節'],['潮汐剪接',2,'節']],['我需要霞光攝影3節','仲要潮汐剪接2節'],'yue-HK'),
 repairRow('我需要霞光攝影3節，另外 I need 2 visits of Basin inspection.',
  [['霞光攝影',3,'節'],['Basin inspection',2,'visits']],undefined,'yue-en'),
 repairRow('I need 4 sessions of Cedar coaching; I also need Basin inspection.',
  [['Cedar coaching',4,'sessions'],['Basin inspection',null,null]],
  ['I need 4 sessions of Cedar coaching','I also need Basin inspection']),
 repairRow('I need ４ sessions of Cedar coaching.',[['Cedar coaching',4,'sessions']]),
 repairRow('I need  4 sessions of Cedar coaching.\nI need 2 visits of Basin inspection.',
  [['Cedar coaching',4,'sessions'],['Basin inspection',2,'visits']]),
 repairRow('I need 4 sessions of Cedar coaching; I need 2 visits of Basin inspection; I need 5 lessons of Ridge tuition.',
  [['Cedar coaching',4,'sessions'],['Basin inspection',2,'visits'],['Ridge tuition',5,'lessons']],
  ['I need 4 sessions of Cedar coaching','I need 2 visits of Basin inspection','I need 5 lessons of Ridge tuition']),
 repairRow('I need Cedar coaching.',[['Cedar coaching',null,null]]),
 repairRow('I need Cedar coaching; I also need Basin inspection.',
  [['Cedar coaching',null,null],['Basin inspection',null,null]],['I need Cedar coaching','I also need Basin inspection'])
];
test('P2c repair canonical quote uses only documented NFKC and whitespace',()=>{
 const text='我需要霞光攝影3節，  另外記低潮汐剪接。';
 const row=repairRow(text,[['霞光攝影',3,'節']],undefined,'yue-HK');
 const f=repairFixture(text,row.frame),actual=repairCanonical(f,text,row.frame);
 const before=structuredClone(row.frame);
 repairWire.assertCanonical(actual,row.frame);
 assert.deepEqual(row.frame,before,'comparison must not rewrite the original frame');
 for(const change of [a=>a.demands[0].source_quote+='改',a=>a.demands[0].subject_refs=['wrong'],
  a=>a.demands[0].requested_facts=['stock'],a=>a.demands[0].source_type='product',
  a=>a.entities[0].quantity=7,a=>a.entities[0].unit='visits',a=>a.operation='ASK_FACT']){
  const altered=structuredClone(actual);change(altered);assert.throws(()=>repairWire.assertCanonical(altered,row.frame));
 }
 const unbound=structuredClone(row.frame);unbound.demands[0].source_quote='invented text';
 assert.throws(()=>repairWire.encodeV8(text,unbound),/unbound source_quote/);
});
const repairAcknowledged=f=>f.commits.some(c=>/noted your requirements|已記錄你的需求|已记录你的需求/.test(c.content));
const repairMerchantCases=[
 ['merchant stock','Are 4 sessions of Cedar coaching available?'],
 ['merchant price','I need 4 sessions of Cedar coaching; what is the price?'],
 ['merchant procedure','I need 4 sessions of Cedar coaching; explain the enrolment procedure.'],
 ['merchant ownership','I need 4 sessions of Cedar coaching; explain your enrolment process.'],
 ['conjoined procedure','I need 4 sessions of Cedar coaching and explain the enrolment procedure.'],
 ['imperative procedure','Explain the enrolment procedure for 4 sessions of Cedar coaching.']
];
for(const [id,text] of repairMerchantCases)test('P2c repair general label retains '+id,async()=>{
 const row=repairRow(text,[['Cedar coaching',4,'sessions']]);const f=repairFixture(text,row.frame);
 const result=await f.run();assert.equal(result.status,200);assert(!repairAcknowledged(f),'merchant demand was swallowed');
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,1,'merchant evidence remains required');
 assert.equal(f.commits.length,1);assert(!f.commits[0].content.includes(repairSentinel));
});
test('P2c repair mixed demand retains merchant obligation',async()=>{
 const first='I need 4 sessions of Cedar coaching',second='What is the cancellation policy?';const text=first+'; '+second;
 const row=repairRow(text,[['Cedar coaching',4,'sessions']],[first,second]);
 row.frame.demands[1]=repairWire.demand(second,{subjects:['repair-0'],type:'policy',facts:['cancellation_policy']});
 const f=repairFixture(text,row.frame);const result=await f.run();assert.equal(result.status,200);
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,1);assert(!repairAcknowledged(f));
 assert.equal(f.tables.conversation_commerce_state[0].state.entities[0].quantity,4);
});
test('P2c repair uncovered source clause cannot become pure acknowledgement',async()=>{
 const first='I need 4 sessions of Cedar coaching',text=first+'; explain the enrolment procedure.';
 const row=repairRow(text,[['Cedar coaching',4,'sessions']],[first]);const f=repairFixture(text,row.frame);
 const result=await f.run();assert.equal(result.status,200);assert(!repairAcknowledged(f));
});
test('P2c repair advice obligation is not a mutation acknowledgement',async()=>{
 const text='I need 4 sessions of Cedar coaching; explain the general selection criteria.';
 const row=repairRow(text,[['Cedar coaching',4,'sessions']]);const f=repairFixture(text,row.frame);
 const result=await f.run();assert.equal(result.status,200);assert(!repairAcknowledged(f));
});
test('P2c repair explicit human request retains control precedence',async()=>{
 const text='I need 4 sessions of Cedar coaching. I want to speak to a human agent now.';
 const row=repairRow(text,[['Cedar coaching',4,'sessions']]);const f=repairFixture(text,row.frame,{handoffSetsHumanControl:true});
 const result=await f.run();assert.equal(result.status,200);assert(!repairAcknowledged(f));
 assert.equal(f.tables.conversations[0].status,'human_control');
});
test('P2c repair transaction proposal cannot use customer requirement receipt',async()=>{
 const text='Place an order for 4 sessions of Cedar coaching.';const row=repairRow(text,[['Cedar coaching',4,'sessions']]);
 row.frame.transaction_state='requested';const f=repairFixture(text,row.frame);await f.run();assert(!repairAcknowledged(f));
 assert(!f.tables.conversation_commerce_state.some(s=>s.state.entities.some(e=>e.status==='confirmed')));
});
for(const variant of ['wrong-quantity','missing-demand-subject','unrepresented-entity','ambiguous'])test('P2c repair source proof rejects '+variant,async()=>{
 const row=structuredClone(repairRows[2]);
 if(variant==='wrong-quantity')row.frame.entities[0].quantity=9;
 if(variant==='missing-demand-subject')row.frame.demands[1].subject_refs=[];
 if(variant==='unrepresented-entity')row.frame.demands=[repairWire.demand(row.text,{type:'general',subjects:['repair-0']})];
 if(variant==='ambiguous')row.frame.ambiguity=repairWire.ambiguity(true);
 const f=repairFixture(row.text,row.frame);await f.run();assert(!repairAcknowledged(f));
});
for(const variant of ['company','source','revision','quantity','status'])test('P2c repair committed readback rejects altered '+variant,async()=>{
 const row=repairRows[2],f=repairFixture(row.text,row.frame);let stored=f.tables.conversation_commerce_state;
 // Corrupt only the isolated database's returned record; product modules run unchanged.
 Object.defineProperty(f.tables,'conversation_commerce_state',{get:()=>stored,set:value=>{
  stored=structuredClone(value);const x=stored[0];if(!x)return;
  if(variant==='company')x.company_id=uuid(912);
  if(variant==='source')x.source_message_id=uuid(913);
  if(variant==='revision')x.revision+=1;
  if(variant==='quantity')x.state.entities[0].quantity+=1;
  if(variant==='status')x.state.entities[0].status='confirmed';
 }});
 const result=await f.run();assert(!repairAcknowledged(f));
 // A safe fallback may still be delivered; it cannot acknowledge this corrupt record.
 assert(f.commits.every(c=>c.metadata?.response_route!=='commerce_state_answer'));
});
test('P2c repair reply CAS conflict never claims delivered acknowledgement',async()=>{
 const row=repairRows[2],f=repairFixture(row.text,row.frame,{rpcResult:'revision_conflict'});
 const result=await f.run();assert.equal(f.commits.length,0);assert(!repairAcknowledged(f));assert.equal(result.body.success,false);
});
function repairAssertAck(f,result,row){
 assert.equal(result.status,200,JSON.stringify(result));
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,0,'pure requirements must not query KB');
 assert.equal(f.commits.length,1,'one committed reply');
 const c=f.commits[0];assert.notEqual(c.metadata?.no_answer,true);
 assert(!c.content.includes(repairSentinel));
 assert.match(c.content,/noted your requirements|已記錄你的需求|已记录你的需求/);
 const state=f.tables.conversation_commerce_state[0],memory=f.tables.conversation_memory_state[0];
 assert.equal(state.company_id,memory.company_id);assert.equal(state.conversation_id,ticket);
 assert.equal(state.source_message_id,c.metadata.source_message_id);
 assert.equal(memory.commerce_state_revision,state.revision);
 for(const [name,quantity,unit] of row.items){
  const matches=state.state.entities.filter(e=>e.attributes.product_name===name);assert.equal(matches.length,1);
  const e=matches[0];assert.equal(e.quantity,quantity);assert.equal(e.attributes.unit??null,unit);
  assert.equal(e.status,'tentative');assert.equal(e.provenance.source_type,'customer');
  assert.equal(e.provenance.source_message_id,state.source_message_id);assert(c.content.includes(name));
  if(quantity!==null){assert.equal(e.quantity_evidence.source_message_id,state.source_message_id);
   assert.equal(e.quantity_evidence.state_revision,state.revision);assert(c.content.includes(String(quantity)));}
  else assert(!e.quantity_evidence);
 }
 const messages=f.tables.messages.filter(m=>m.role==='assistant'&&m.metadata?.source_message_id===state.source_message_id);
 assert.equal(messages.length,1);assert.equal(messages[0].content,c.content);
}
for(const [i,row] of repairRows.entries())test('P2c repair source-owned requirement '+i,async()=>{
 const f=repairFixture(row.text,row.frame);repairWire.assertCanonical(repairCanonical(f,row.text,row.frame),row.frame);
 const result=await f.run();
 if(process.env.C3_REPAIR_EVIDENCE_DIR){
  fs.mkdirSync(process.env.C3_REPAIR_EVIDENCE_DIR,{recursive:true});
  fs.writeFileSync(path.join(process.env.C3_REPAIR_EVIDENCE_DIR,`synthetic-${i}.json`),JSON.stringify({
   scope:'NEW_SYNTHETIC_ONLY',result,tables:f.tables,events:f.events,logs:f.logs,requests:f.requests,commits:f.commits}));
 }
 repairAssertAck(f,result,row);
 if(i===2){const before=structuredClone(f.tables.conversation_commerce_state[0]);const requests=f.requests.length;
  const again=await f.run();assert.equal(again.status,200);assert.equal(f.commits.length,1);
  assert.deepEqual(f.tables.conversation_commerce_state[0],before);
  assert.equal(f.requests.slice(requests).filter(r=>r.url.includes('/rag/context-search')||r.url.includes(':generateContent')).length,0);
 }
});
test('P2c repair existing unknown type keeps source-owned ADD behavior',async()=>{
 const row=structuredClone(repairRows[0]);row.frame.demands[0].source_type='unknown';
 const f=repairFixture(row.text,row.frame);const result=await f.run();repairAssertAck(f,result,row);
});

// Separated clauses: old V8 class failures, plus new same-class controls.
const separatedRequirementRows=[
 {text:'Request equipment calibration. I need 7 visits.',name:'equipment calibration',quantity:7,unit:'visits',language:'en'},
 {text:'The crew has 11 people. Need 3 crates of filters.',name:'filters',quantity:3,unit:'crates',language:'en',facts:[{key:'party_size',value:11}]},
 {text:'想要校準服務。預計十二趟。',name:'校準服務',quantity:12,unit:'趟',language:'yue-HK'},
 {text:'I need 5 sessions. Request Willow tuition.',name:'Willow tuition',quantity:5,unit:'sessions',language:'en'},
 {text:'Our team has 4 members. Need 4 sessions of Birch coaching.',name:'Birch coaching',quantity:4,unit:'sessions',language:'en',facts:[{key:'team_size',value:4}]},
];
function separatedRequirementRow(x){
 const entity=repairWire.entity('separated-0',x.name,x.quantity,x.unit);
 return {text:x.text,items:[[x.name,x.quantity,x.unit]],frame:repairWire.reading(x.text,{entities:[entity],language:x.language??'en',customerFacts:x.facts??[]})};
}
for(const [i,x] of separatedRequirementRows.entries())test('P2c repair separated requirement '+i,async()=>{
 const row=separatedRequirementRow(x),f=repairFixture(row.text,row.frame);
 repairWire.assertCanonical(repairCanonical(f,row.text,row.frame),row.frame);
 const result=await f.run();repairAssertAck(f,result,row);
 assert.equal(f.tables.conversation_commerce_state[0].state.entities.length,1,'background fact must not create an item');
 assert.equal(result.body.no_answer,false);
});
for(const [i,x] of [
 {text:'Request Willow tuition. Need 5 sessions and explain the procedure.',name:'Willow tuition',quantity:5,unit:'sessions'},
 {text:'Request Willow tuition. Need 5 sessions. What is the price?',name:'Willow tuition',quantity:5,unit:'sessions'},
 {text:'Request Willow tuition. Need 5 sessions. I want a human agent.',name:'Willow tuition',quantity:5,unit:'sessions'},
 {text:'Request Willow tuition. Need 5 sessions. Book it now.',name:'Willow tuition',quantity:5,unit:'sessions'},
 {text:'The warehouse has 11 pieces. Need 3 crates of filters.',name:'filters',quantity:3,unit:'crates',facts:[{key:'party_size',value:11}]},
 {text:'The crew has 11 people. Need 3 crates of filters.',name:'filters',quantity:3,unit:'crates',facts:[{key:'party_size',value:12}]},
 {text:'The crew has 11 people. Need 3 crates of filters.',name:'filters',quantity:3,unit:'crates'},
 {text:'Request Willow tuition. Need 5 sessions. Need 2 lessons.',name:'Willow tuition',quantity:5,unit:'sessions'},
 {text:'Request Willow tuition. Need 5 sessions. Need 5 sessions.',name:'Willow tuition',quantity:5,unit:'sessions'},
 {text:'Request Willow tuition. Need 5 sessions.',name:'Willow tuition',quantity:5,unit:'lessons'},
].entries())test('P2c repair separated proof negative '+i,async()=>{
 const row=separatedRequirementRow(x),human=x.text.includes('human agent'),f=repairFixture(row.text,row.frame,human?{handoffSetsHumanControl:true}:{});
 const api=f.load(path.join(root,'supabase/functions/_shared/commerce-state-runtime-base.ts'));
 const canonical=repairCanonical(f,row.text,row.frame);
 const proposal=api.sourceBoundRequirementAddition({company_id:uuid(701),conversation_id:ticket,source_message_id:uuid(702),text:row.text,language:'en',semantic_frame:canonical},null,0);
 assert.equal(proposal,null,'unproved extra clause must not grant local requirement admission');
 await f.run();assert(!repairAcknowledged(f),'unproved extra clause was swallowed');
 assert(f.commits.length<=1);assert(!f.tables.conversation_commerce_state.some(r=>r.state.entities.some(e=>e.status==='confirmed')));
 if(human)assert.equal(f.tables.conversations[0].status,'human_control');
});
test('P2c repair separated demand scope never guesses between subjects',()=>{
 const text='Request Willow tuition. Need 5 sessions. Request Birch coaching. Need 4 sessions.';
 const items=[repairWire.entity('separated-0','Willow tuition',5,'sessions'),repairWire.entity('separated-1','Birch coaching',4,'sessions')];
 const frame=repairWire.reading(text,{entities:items}),f=repairFixture(text,frame);
 const api=f.load(path.join(root,'supabase/functions/_shared/commerce-state-runtime-base.ts'));
 assert.equal(api.sourceBoundRequirementAddition({company_id:uuid(701),conversation_id:ticket,source_message_id:uuid(702),text,language:'en',semantic_frame:repairCanonical(f,text,frame)},null,0),null);
});

test('P2c repair separated independent demands retain their own count',async()=>{
 const a='Request Willow tuition. Need 5 sessions',b='Request Birch coaching. Need 4 sessions',text=a+'. '+b+'.';
 const row=repairRow(text,[['Willow tuition',5,'sessions'],['Birch coaching',4,'sessions']],[a,b]);
 const f=repairFixture(row.text,row.frame);const result=await f.run();repairAssertAck(f,result,row);
 assert.equal(f.tables.conversation_commerce_state[0].state.entities.length,2);
});


// New independent synthetic requirements. Never read or replay the exposed dataset.
function ownershipRepairRow(parts,items,customerFacts=[],language='en'){
 const text=parts.map(p=>p[0]).join('; '), entities=items.map(([name,quantity,unit],i)=>repairWire.entity('owner-scope-'+i,name,quantity,unit));
 const demands=parts.map(([q,refs,type='general',facts=[]])=>repairWire.demand(q,{subjects:refs.map(i=>entities[i].entity_ref),type,facts}));
 return {text,items,frame:repairWire.reading(text,{entities,demands,customerFacts,language})};
}
const ownershipRepairRows=[
 ownershipRepairRow([['We need 7 packs of opal swatches',[0]]],[['opal swatches',7,'packs']]),
 ownershipRepairRow([['We need 7 packs of opal swatches',[0]],['I also need 2 sets of linen samples',[1]]],[['opal swatches',7,'packs'],['linen samples',2,'sets']]),
 // Director-ruled semantic correction (2026-12-06): the owned noun chain stays in the key (was trainee_count).
 ownershipRepairRow([['Our workshop has 13 trainees',[]],['We need 7 packs of opal swatches',[0]]],[['opal swatches',7,'packs']],[{key:'workshop_trainee_count',value:13}]),
 ownershipRepairRow([['Our workshop has 13 trainees. We need 7 packs of opal swatches',[0]]],[['opal swatches',7,'packs']],[{key:'workshop_trainee_count',value:13}]),
 ownershipRepairRow([['Request opal swatches',[0]],['Need 7 packs',[0]]],[['opal swatches',7,'packs']]),
 ownershipRepairRow([['我需要7包琥珀色布樣',[0]],['另外需要2套素色紙樣',[1]]],[['琥珀色布樣',7,'包'],['素色紙樣',2,'套']],[],'yue-HK'),
 ownershipRepairRow([['我們需要3套壓克力樣片',[0]],['以及需要4包色卡',[1]]],[['壓克力樣片',3,'套'],['色卡',4,'包']],[],'zh-TW')
];
for(const [i,row] of ownershipRepairRows.entries())test('P2c repair ownership independent declaration '+i,async()=>{
 const f=repairFixture(row.text,row.frame), canonical=repairCanonical(f,row.text,row.frame);
 const authority=f.load(path.join(root,'supabase/functions/_shared/commerce-state-authority.ts'));
 const runtime=f.load(path.join(root,'supabase/functions/_shared/commerce-state-runtime-base.ts'));
 const scope=authority.sourceBoundCustomerRequirementScope(row.text,canonical);
 assert.equal(scope.allCustomer,true);
 assert.equal(scope.quotes.length,row.frame.demands.length);
 const proof=runtime.sourceBoundRequirementAddition({company_id:uuid(701),conversation_id:ticket,source_message_id:uuid(702),text:row.text,language:'en',semantic_frame:canonical},null,0);
 assert.equal(proof?.kind,'handled');
 const result=await f.run();repairAssertAck(f,result,row);
 assert.equal(f.tables.conversation_commerce_state[0].state.entities.length,row.items.length);
 if(row.frame.customer_facts.length){
  assert(f.commits[0].content.includes('Our workshop has 13 trainees'));
  const memory=f.tables.conversation_memory_state[0].memory;
  assert(memory.current_customer_facts.some(v=>v.key==='workshop_trainee_count'&&v.value===13));
 }
});
test('P2c repair ownership mixed read remains scoped to merchant demand',async()=>{
 const a='We need 7 packs of opal swatches', b='What is the price of opal swatches?';
 const row=ownershipRepairRow([[a,[0]],[b,[0],'product',['price']]],[['opal swatches',7,'packs']]);
 row.frame.requested_facts=['price'];
 const f=repairFixture(row.text,row.frame),canonical=repairCanonical(f,row.text,row.frame);
 const authority=f.load(path.join(root,'supabase/functions/_shared/commerce-state-authority.ts'));
 const decision=authority.resolveCustomerRequestDecision(row.text,canonical);
 assert.equal(decision.kind,'mixed');assert.equal(decision.merchant_request,b);
 assert.deepEqual(decision.customer_requirement_quotes,[a]);
 const result=await f.run();assert.equal(result.status,200);
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,1);
 assert(!repairAcknowledged(f));
});
for(const [i,text] of ['What is the price of opal swatches?','We need opal swatches; explain the ordering procedure.','We need opal swatches; are they available?','We need opal swatches; I want a human agent now.'].entries())test('P2c repair ownership negative obligation '+i,async()=>{
 const row=repairRow(text,[['opal swatches',null,null]]),f=repairFixture(text,row.frame,i===3?{handoffSetsHumanControl:true}:{});
 const authority=f.load(path.join(root,'supabase/functions/_shared/commerce-state-authority.ts'));
 const decision=authority.resolveCustomerRequestDecision(text,repairCanonical(f,text,row.frame));
 assert(!decision.customer_requirement_quotes?.length);
 await f.run();assert(!repairAcknowledged(f));
 if(i===3)assert.equal(f.tables.conversations[0].status,'human_control');
});

test('P2c repair ownership omitted greeting is not an omitted read',async()=>{
 const row=ownershipRepairRow([['We need 8 rolls of tracing paper',[0]]],[['tracing paper',8,'rolls']]);
 row.text='Hello, '+row.text;
 const f=repairFixture(row.text,row.frame);const result=await f.run();repairAssertAck(f,result,row);
});
test('P2c repair ownership shared reference context is not another item',async()=>{
 const row=ownershipRepairRow([['We need 8 rolls of tracing paper',[0]],['Our project is for display panels',[0]]],[['tracing paper',8,'rolls']],[{key:'purpose',value:'display panels'}]);
 const f=repairFixture(row.text,row.frame);const result=await f.run();repairAssertAck(f,result,row);
 assert.equal(f.tables.conversation_commerce_state[0].state.entities.length,1);
 assert(f.commits[0].content.includes('display panels'));
});
test('P2c repair ownership independent policy uses shared current subject only',async()=>{
 const a='We need 8 rolls of tracing paper',b='What is the cancellation policy?';
 const row=ownershipRepairRow([[a,[0]],[b,[0],'policy',['cancellation_policy']]],[['tracing paper',8,'rolls']]);
 row.frame.requested_facts=['cancellation_policy'];
 const f=repairFixture(row.text,row.frame),canonical=repairCanonical(f,row.text,row.frame);
 const authority=f.load(path.join(root,'supabase/functions/_shared/commerce-state-authority.ts'));
 const d=authority.resolveCustomerRequestDecision(row.text,canonical);
 assert.equal(d.kind,'mixed');assert.equal(d.merchant_request,b);assert.deepEqual(d.customer_requirement_quotes,[a]);
 const result=await f.run();assert.equal(result.status,200);
 const requests=f.requests.filter(r=>r.url.includes('/rag/context-search'));
 assert.equal(requests.length,1);assert(!JSON.stringify(requests[0].body).includes(a));
 assert(/cancellation.policy/i.test(JSON.stringify(requests[0].body)));
 assert(!repairAcknowledged(f));assert.equal(f.tables.conversation_commerce_state[0].state.entities[0].quantity,8);
});

/* Generic engineering regressions for the ownership/commit boundary.
 * All fixtures here are original synthetic data; no sealed inputs are read. */
for(const [i,row] of [
 repairRow('We require 9 visits of juniper tuning.',[['juniper tuning',9,'visits']],['9 visits of juniper tuning']),
 repairRow('我需要琉璃裝裱七次；另外琥珀雕刻六次。',[['琉璃裝裱',7,'次'],['琥珀雕刻',6,'次']],['我需要琉璃裝裱七次','另外琥珀雕刻六次'],'yue-HK'),
 repairRow('I would like 3 rentals of copper easels; 5 rentals of marble stands.',[['copper easels',3,'rentals'],['marble stands',5,'rentals']],['3 rentals of copper easels','5 rentals of marble stands']),
].entries())test('P2c repair declaration envelope '+i,async()=>{
 const f=repairFixture(row.text,row.frame);
 repairWire.assertCanonical(repairCanonical(f,row.text,row.frame),row.frame);
 const result=await f.run();repairAssertAck(f,result,row);
 assert.equal(f.tables.conversation_commerce_state[0].state.entities.length,row.items.length);
});
test('P2c repair literal background cannot supply a missing quantity',async()=>{
 const a='We need ashwood mounting',b='For a travelling display';
 const row=ownershipRepairRow([[a,[0]],[b,[0]]],[['ashwood mounting',null,null]],[{key:'display_context',value:'travelling display'}]);
 const f=repairFixture(row.text,row.frame),result=await f.run();repairAssertAck(f,result,row);
 assert.equal(f.tables.conversation_commerce_state[0].state.entities[0].quantity,null);
 assert(!f.tables.conversation_commerce_state[0].state.entities[0].quantity_evidence);
 assert(f.tables.conversation_memory_state[0].memory.current_customer_facts.some(x=>x.key==='display_context'&&x.value==='travelling display'));
});
for(const [i,text] of ['We require 9 visits of juniper tuning; what is your availability?',
 'We require 9 visits of juniper tuning; describe the service procedure.',
 'We need to know the price of juniper tuning.',
 'We require 9 visits of juniper tuning; I want a human agent now.'].entries())test('P2c repair envelope preserves independent controls '+i,async()=>{
 const row=repairRow(text,[['juniper tuning',9,'visits']]),f=repairFixture(text,row.frame,i===3?{handoffSetsHumanControl:true}:{});
 const result=await f.run();assert(!repairAcknowledged(f));
 if(i===3)assert.equal(f.tables.conversations[0].status,'human_control');
 else assert(f.requests.some(r=>r.url.includes('/rag/context-search'))||result.body?.no_answer===true);
});
test('P2c repair relative correction preserves source ownership after CAS',async()=>{
 const row=repairRow('We need 9 visits of juniper tuning.',[['juniper tuning',9,'visits']]);
 const first=repairFixture(row.text,row.frame,{source:uuid(987001)});repairAssertAck(first,await first.run(),row);
 const before=structuredClone(first.tables.conversation_commerce_state[0]),e=before.state.entities[0];
 const text='Reduce juniper tuning，-2 visits.';
 const frame=repairWire.reading(text,{operation:'SET_QUANTITY',intent:'customer_lifecycle',entities:[repairWire.entity(e.entity_id,'juniper tuning',-2,'visits')],referents:[repairWire.persistent(e.entity_id)],correction:true,relative:true,sourceType:'general'});
 const second=repairFixture(text,frame,{source:uuid(987002),previous:first.tables,history:first.tables.messages.slice().reverse()});
 const result=await second.run();assert.equal(result.status,200);
 assert.equal(second.requests.filter(r=>r.url.includes('/rag/context-search')).length,0);
 assert.equal(second.commits.length,1);assert.equal(result.body.no_answer,false);
 const after=second.tables.conversation_commerce_state[0],target=after.state.entities.find(x=>x.entity_id===e.entity_id);
 assert.equal(after.revision,before.revision+1);assert.equal(target.quantity,7);
 assert.equal(target.quantity_evidence.kind,'derived');assert.equal(target.quantity_evidence.source_message_id,after.source_message_id);
 assert.equal(second.tables.conversation_memory_state[0].commerce_state_revision,after.revision);
 assert(second.commits[0].content.includes('7 visits'));assert(!second.commits[0].content.includes(repairSentinel));
});

test('P2c repair source ownership cannot attest a model-only context',()=>{
 const row=ownershipRepairRow([['We need ashwood mounting',[0]],['Our purpose is a touring exhibit',[0]]],[['ashwood mounting',null,null]],[{key:'purpose',value:'invented context'}]);
 const f=repairFixture(row.text,row.frame);
 const runtime=f.load(path.join(root,'supabase/functions/_shared/commerce-state-runtime-base.ts'));
 const proof=runtime.sourceBoundRequirementAddition({company_id:uuid(987003),conversation_id:ticket,source_message_id:uuid(987004),text:row.text,language:'en',semantic_frame:repairCanonical(f,row.text,row.frame)},null,0);
 assert(!(proof&&proof.source_ownership_verified===true));
});
test('P2c repair pure relative source envelope rejects an independent read',()=>{
 const f=repairFixture('We need juniper tuning.',repairRow('We need juniper tuning.',[['juniper tuning',null,null]]).frame);
 const a=f.load(path.join(root,'supabase/functions/_shared/commerce-state-authority.ts'));
 assert.equal(a.sourceBoundPureRelativeEnvelope('Reduce juniper tuning by -2 visits; what is the cost?'),false);
 assert.equal(a.sourceBoundPureRelativeEnvelope('Reduce juniper tuning by -2 visits; describe your policy.'),false);
});


// Independent engineering regressions, no exposed dataset access.
for(const [text,quote,name,quantity,unit,language] of [
  ['Please, we want 5 sets of Elm drawing boards.','5 sets of Elm drawing boards.','Elm drawing boards',5,'sets','en'],
  ['Kindly note 7 rolls of Fern craft ribbon.','7 rolls of Fern craft ribbon.','Fern craft ribbon',7,'rolls','en'],
  ['我想要青嶼陶藝3節。','青嶼陶藝3節。','青嶼陶藝',3,'節','yue-HK'],
])test('P2c repair compositional declaration introducer '+name,async()=>{
  const row=repairRow(text,[[name,quantity,unit]],[quote],language);
  const f=repairFixture(text,row.frame);
  const api=f.load(path.join(root,'supabase/functions/_shared/commerce-state-runtime-base.ts'));
  const canonical=repairCanonical(f,text,row.frame);
  const proposal=api.sourceBoundRequirementAddition({company_id:uuid(701),conversation_id:ticket,source_message_id:uuid(702),text,language:language==='en'?'en':'zh-TW',semantic_frame:canonical},null,0);
  assert.equal(proposal?.kind,'handled');
  const result=await f.run();repairAssertAck(f,result,row);
});
for(const [text,name,quantity,unit,language] of [
  ['I would like to know whether 5 sets of Elm drawing boards include clips','Elm drawing boards',5,'sets','en'],
  ['我想知青嶼陶藝3節包唔包材料','青嶼陶藝',3,'節','yue-HK'],
  ['Fern craft ribbon 7 rolls 可唔可以改色','Fern craft ribbon',7,'rolls','yue-en'],
])test('P2c repair shared source-level question veto '+name,async()=>{
  const row=repairRow(text,[[name,quantity,unit]],undefined,language);
  const f=repairFixture(text,row.frame),canonical=repairCanonical(f,text,row.frame);
  const authority=f.load(path.join(root,'supabase/functions/_shared/commerce-state-authority.ts'));
  const api=f.load(path.join(root,'supabase/functions/_shared/commerce-state-runtime-base.ts'));
  assert.equal(authority.sourceBoundInformationSeeking(text),true);
  assert.equal(authority.sourceBoundCustomerRequirementScope(text,canonical).allCustomer,false);
  assert.equal(api.sourceBoundRequirementAddition({company_id:uuid(701),conversation_id:ticket,source_message_id:uuid(702),text,language:language==='en'?'en':'zh-TW',semantic_frame:canonical},null,0),null);
  const result=await f.run();assert.equal(result.status,200);
  assert(!repairAcknowledged(f));assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,1);
  assert.equal(f.commits.length,1);
});
