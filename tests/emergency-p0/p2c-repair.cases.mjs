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
