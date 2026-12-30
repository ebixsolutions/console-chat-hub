/** Legal isolated transport. Entire generate-reply handler and local import
 * graph run unchanged; only external SDK/auth/HTTP boundaries are isolated.
 * This suite is source runtime evidence, never Hosted acceptance. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const root=path.resolve(new URL('../..',import.meta.url).pathname);
const sdkRequire=createRequire(path.resolve(process.env.C3_CONSOLE_SDK_ROOT || root,'package.json'));
const sdk=sdkRequire('@supabase/supabase-js');
assert.equal(sdkRequire('@supabase/supabase-js/package.json').version,'2.45.0');
// Cache compilation only; each fixture still executes a fresh complete module graph.
const compiledCode=new Map();
const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const company=uuid(1),ticket=uuid(2),source=uuid(3);
const pipelineDiagnostic = r => r.url?.includes('/rag_trace') && r.method==='POST' && r.body?.kb_source==='protected_pipeline_diagnostic';
function typedContextNodes(value,at=[]) {
 const kind=value===null?'null':Array.isArray(value)?'array':typeof value;
 return [{path:at,kind,...(kind==='string'?{text:value}:kind==='number'?{number:value}:kind==='boolean'?{boolean:value}:{})},
  ...((kind==='object'||kind==='array')?Object.entries(value).flatMap(([k,v])=>typedContextNodes(v,[...at,k])):[])];
}
// Retained v2/v5/V6 fixtures exercise decoder compatibility; the active provider request uses V8.
const providerWire=(delta,operation='UPDATE_ITEM')=>({context_encoding:'semantic_paths_v2',operation,confidence:.98,nodes:typedContextNodes(delta)});
const providerWireV5=(delta,operation='UPDATE_ITEM')=>{
 const nodes=typedContextNodes(delta).filter(node=>node.path.length);
 return {context_encoding:'semantic_values_v5',operation,confidence:.98,
  containers:nodes.filter(n=>['object','array','null'].includes(n.kind)).map(({path,kind})=>({path,kind})),
  strings:nodes.filter(n=>n.kind==='string').map(({path,text})=>({path,text})),
  numbers:nodes.filter(n=>n.kind==='number').map(({path,number})=>({path,number})),
  booleans:nodes.filter(n=>n.kind==='boolean').map(({path,boolean})=>({path,boolean}))};
};
const recoveredSemanticCase=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/task1c-semantic-recovery.json'),'utf8'));
const retainedCatalogueCase=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/task1c-catalogue-retained-state.json'),'utf8'));

function catalogueRetainedSeed(short='轻量冲锋衣',full='轻量化户外冲锋衣') {
 const sample=JSON.parse(JSON.stringify(retainedCatalogueCase).replaceAll('轻量化户外冲锋衣',full).replaceAll('轻量冲锋衣',short));
 const company='3d6e17b5-ec79-4f75-aa7f-eaa824ff8493';
 const memory={...sample.memory.memory,company_id:company,conversation_id:ticket};
 const previous={conversation_commerce_state:[{...sample.commerce,company_id:company,conversation_id:ticket}],conversation_memory_state:[],conversation_commerce_state_event:[],conversation_memory_state_event:[]};
 const history=sample.commerce.state.entities.map((entity,i)=>({id:entity.provenance.source_message_id,conversation_id:ticket,role:'visitor',content:entity.attributes.product_name,created_at:`2026-10-13T00:00:0${i}.000Z`,is_recalled:false,metadata:{}}));
 history.unshift({id:sample.memory.source_message_id,conversation_id:ticket,role:'visitor',content:memory.current_goal,created_at:'2026-10-13T00:01:00.000Z',is_recalled:false,metadata:{}});
 return {previous,memory,history};
}

function catalogueRagFixture({name='轻量化户外冲锋衣',spu='P002',sku='P002-NV-XL',price=2100,stock=5}={}) {
 // User-supplied product column transcription plus explicit synthetic wire
 // authority. No claim that the original Hosted RAG response was retained.
 const content=`spu_code: ${spu}\nspu_name: ${name}\nsku_code: ${sku}\nspec_color: 藏青色\nspec_size: XL\nprice: ${price}.0 CNY\nstock: ${stock}\ndescription: 防水透氣面料，適合登山及日常通勤。`;
 return {success:true,context_found:true,selected_documents:[{document_id:'isolated-catalogue-document',title:'Row 4',source_type:'Product',document_score:0.03,
  authority:{tenant_id:'34',publication_state:'published',currentness:'unknown'},
  evidence:[{document_id:'isolated-catalogue-document',chunk_id:'isolated-catalogue-chunk',chunk_type:'full_content',content,score:0.03}]}],citations:[]};
}

function catalogueGateEvents(f) {
 return f.events.flat().filter(x=>typeof x==='string').flatMap(x=>{try{return [JSON.parse(x)]}catch{return []}}).filter(x=>x.stage==='b2_gate_result');
}

async function assertCatalogueReply(f,{source,name='轻量化户外冲锋衣',sku='P002-NV-XL',price=2100,stock=5,priceRequested=true,confirmation=true,expectPending=confirmation}={}) {
 const priorCommerce=structuredClone(f.tables.conversation_commerce_state[0]);
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits.length,1);
 const reply=f.commits[0],meta=reply.metadata;
 assert.equal(meta.response_route,'canonical_kb_direct_answer',JSON.stringify({route:meta.response_route,failure:meta.execution_failure,gates:catalogueGateEvents(f),
  scope:meta.kb_request_contract,trace:meta.current_grounding_target,grounding:f.events.filter(e=>/named_product_identity|grounding_selection|authority_reason/iu.test(JSON.stringify(e)))}));
 assert.notEqual(meta.generation_success,false);assert.notEqual(meta.degraded,true);
 assert(reply.content.includes(name)&&reply.content.includes(sku),'source-owned product identity missing');
 if(priceRequested)assert(reply.content.includes('CNY '+price.toLocaleString('en-US')),'recorded source amount/currency missing');
 assert(new RegExp('(?:quantity:|數量：|数量：)\\s*'+stock+'(?:[。.]|\\s)').test(reply.content),'recorded stock missing');
 assert.equal(meta.identity_confirmation_required,confirmation);
 assert.equal(meta.unresolved_fact_fields.includes('product_identity'),confirmation);
 if(confirmation){
  assert.equal(meta.catalogue_options.length,1);const option=meta.catalogue_options[0];
  assert.equal(option.sku,sku);assert.equal(option.product_name,name);assert.equal(option.document_id,'isolated-catalogue-document');assert.equal(option.chunk_id,'isolated-catalogue-chunk');
  assert.equal(option.reference_authority.decision,'USE_CURRENT_KB');assert.equal(option.reference_authority.selected_source_id,option.document_id);
  assert.deepEqual(Object.keys(option).sort(),['chunk_id','document_id','product_name','reference_authority','sku','spu','variants'],'follow-up target must carry no amount/stock authority');
  assert.equal(meta.catalogue_requested_facts.price,priceRequested);
 }
 assert.deepEqual(meta.authoritative_kb_facts,[],'recorded source fields became current merchant facts');assert(!meta.kb_fact_proof,'recorded amount became a verified quotation');
 assert.equal(meta.b2_source_message_id,source);assert.equal(meta.b2_expected_company_id,'3d6e17b5-ec79-4f75-aa7f-eaa824ff8493');
 assert.equal(meta.b2_commit_source,'commit_ai_reply_tx');assert.match(meta.b2_response_hash,/^[a-f0-9]{64}$/);
 assert.equal(meta.citation_lineage.selected_document_id,'isolated-catalogue-document');assert.deepEqual(meta.citation_lineage.evidence_chunk_ids,['isolated-catalogue-chunk']);
 assert(meta.recorded_kb_facts.some(x=>x.field==='stock_quantity'&&x.value===stock));
 if(priceRequested){assert(meta.recorded_kb_facts.some(x=>x.field==='price_amount'&&x.value===price));assert(meta.recorded_kb_facts.some(x=>x.field==='price_currency'&&x.value==='CNY'));}
 for(const fact of meta.recorded_kb_facts){assert.equal(fact.source_message_id,source);assert.equal(fact.tenant_id,'34');assert.equal(fact.currentness,'unverified');assert.equal(fact.document_id,'isolated-catalogue-document');assert.equal(fact.chunk_id,'isolated-catalogue-chunk');}
 const gates=catalogueGateEvents(f);assert(gates.some(x=>x.source_message_id===source&&x.gate_decision==='allow'&&x.gate_code==='B2_ALLOW'&&x.commit_attempted===true));assert(!gates.some(x=>x.gate_decision!=='allow'));
 assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,1,'each customer fact request needs one fresh scoped retrieval');
 const models=f.requests.filter(x=>x.url.endsWith(':generateContent'));assert.equal(models.length,1,'deterministic recorded facts must not cause extra generation/verifier calls');assert(models[0].body.systemInstruction.parts[0].text.includes('multilingual commerce semantic interpreter'));
 assert.deepEqual(f.tables.conversation_commerce_state[0].state.quotes,[],'recorded facts mutated canonical quote authority');
 assert.deepEqual(f.tables.conversation_commerce_state[0],priorCommerce,'catalogue read changed retained customer entities, requirements or commerce revision');
 const memory=f.tables.conversation_memory_state[0].memory;
 assert(![...memory.current_customer_facts,...memory.historical_facts].some(x=>x.authority==='current_kb'||x.value?.currentness==='current'),'recorded amount/stock promoted to current Memory');
 assert(!memory.current_customer_facts.some(x=>/price|stock|sku|product_identity/.test(x.key)&&x.source_message_id===source),'KB fields became customer-authoritative identity/price');
 if(expectPending)assert(memory.question_lifecycle.some(x=>x.source_message_id===source&&x.status==='pending'),'unverified availability/identity must remain unresolved');
 if(confirmation)assert(memory.question_lifecycle.some(x=>x.source_message_id===source&&x.resolution==='catalogue source price or product/variant confirmation pending'));
 const counts={requests:f.requests.length,commits:f.commits.length};const duplicate=await f.run();assert.equal(duplicate.body.idempotent,true);assert.equal(f.commits.length,counts.commits);assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,1,'duplicate message requeried KB');assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,1,'duplicate message redispatched model');
 return {reply,r};
}

for(const [question,requested,priceRequested,id] of [['轻量冲锋衣 几钱？','price',true,2100],['轻量冲锋衣 有冇貨？','stock',false,2101]])test('Task1C v258 retained-state catalogue replay: '+requested,async()=>{
 const f=fixture(question,{...catalogueRetainedSeed(),originalPreview:true,fullChain:true,source:uuid(id),originalRagResponse:catalogueRagFixture(),semantic:providerWire({language:'zh-TW',intent:'other',requested_facts:[requested]},'ASK_FACT')});
 await assertCatalogueReply(f,{source:uuid(id),priceRequested});
});
test('Task1C v258 retained-state catalogue replay: sequential price then stock then exact SKU requeries changed stock',async()=>{
 const first=fixture('轻量冲锋衣 几钱？',{...catalogueRetainedSeed(),originalPreview:true,fullChain:true,source:uuid(2110),originalRagResponse:catalogueRagFixture(),semantic:providerWire({language:'zh-TW',intent:'other',requested_facts:['price']},'ASK_FACT')});
 await assertCatalogueReply(first,{source:uuid(2110)});
 const stock=fixture('轻量冲锋衣 有冇貨？',{originalPreview:true,fullChain:true,source:uuid(2111),previous:first.tables,history:first.tables.messages.slice().reverse(),originalRagResponse:catalogueRagFixture(),semantic:providerWire({language:'zh-TW',intent:'other',requested_facts:['stock']},'ASK_FACT')});
 await assertCatalogueReply(stock,{source:uuid(2111),priceRequested:false});
 assert.deepEqual(stock.commits[0].metadata.catalogue_requested_facts,{price:false,stock:true,specification:false});
 const chosen=fixture('P002-NV-XL',{originalPreview:true,fullChain:true,source:uuid(2112),previous:stock.tables,history:stock.tables.messages.slice().reverse(),originalRagResponse:catalogueRagFixture({price:2350,stock:4}),semantic:providerWire({language:'zh-TW',intent:'other',requested_facts:[]},'NO_STATE_CHANGE')});
 await assertCatalogueReply(chosen,{source:uuid(2112),priceRequested:false,stock:4,confirmation:false,expectPending:true});
 const request=chosen.requests.find(x=>x.url.includes('context-search'));
 assert.equal(request.body.query,'P002-NV-XL stock?');assert.equal(chosen.commits[0].metadata.kb_retrieval_request,request.body.query);
 assert(!chosen.commits[0].metadata.recorded_kb_facts.some(x=>x.field==='stock_quantity'&&x.value===5),'prior recorded stock reused as fresh evidence');
 assert.equal(chosen.tables.conversation_commerce_state[0].revision,14);
});
test('Task1C v258 retained-state catalogue replay: exact SKU after price candidate requeries changed price',async()=>{
 const first=fixture('轻量冲锋衣 几钱？',{...catalogueRetainedSeed(),originalPreview:true,fullChain:true,source:uuid(2120),originalRagResponse:catalogueRagFixture(),semantic:providerWire({language:'zh-TW',intent:'other',requested_facts:['price']},'ASK_FACT')});
 await assertCatalogueReply(first,{source:uuid(2120)});
 const chosen=fixture('P002-NV-XL',{originalPreview:true,fullChain:true,source:uuid(2121),previous:first.tables,history:first.tables.messages.slice().reverse(),originalRagResponse:catalogueRagFixture({price:2350,stock:4}),semantic:providerWire({language:'zh-TW',intent:'other',requested_facts:[]},'NO_STATE_CHANGE')});
 await assertCatalogueReply(chosen,{source:uuid(2121),price:2350,stock:4,confirmation:false});
 const request=chosen.requests.find(x=>x.url.includes('context-search'));
 assert.equal(request.body.query,'P002-NV-XL price?');assert.equal(chosen.commits[0].metadata.kb_retrieval_request,request.body.query);
 assert(!chosen.commits[0].metadata.recorded_kb_facts.some(x=>x.field==='price_amount'&&x.value===2100),'prior recorded price reused as fresh evidence');
});
test('Task1C v258 retained-state catalogue replay: English alternate abbreviated product uses the same source-bound path',async()=>{
 const name='Harbor Summit Jacket',sku='HJ310-NV-XL';
 const f=fixture('What is the price of Harbor Jacket?',{...catalogueRetainedSeed('Harbor Jacket',name),originalPreview:true,fullChain:true,source:uuid(2130),originalRagResponse:catalogueRagFixture({name,spu:'HJ310',sku,price:1290,stock:7}),semantic:providerWire({language:'en',intent:'other',requested_facts:['price']},'ASK_FACT')});
 await assertCatalogueReply(f,{source:uuid(2130),name,sku,price:1290,stock:7});
 // Existing language continuity can retain Chinese after the prior Chinese
 // turns. This case proves English request/name matching, not a locale change.
 assert.match(f.commits[0].content,/similarly named published source record|名稱相近嘅已發布商品記錄/i);
 assert.match(f.commits[0].content,/intended product is still unconfirmed|商品對應仍未確認/i);
});
for(const malformed of [false,true])test('Task1C cd602ad2 persisted context through real semantic decoder and B2: '+(malformed?'reject malformed fixture':'valid provider-shaped continuation'),async()=>{
 const semantic=providerWire({intent:'other',customer_correction:true,customer_facts:[{key:'browser_tabs',value:{minimum_exclusive:20}},{key:'gaming',value:false}],requested_facts:[]});
 if(malformed)delete semantic.nodes.find(n=>n.kind==='number').number;
 const memory={...structuredClone(recoveredSemanticCase.memory),conversation_id:ticket};
 const previous={conversation_commerce_state:[{conversation_id:ticket,company_id:memory.company_id,revision:recoveredSemanticCase.commerce_revision,state:recoveredSemanticCase.commerce}],conversation_memory_state:[],conversation_commerce_state_event:[],conversation_memory_state_event:[]};
 const answer='你仍然要桌上型，重點是多分頁、文書及視像通話。可先比較多工時的記憶體餘量、儲存速度、螢幕與通話設備；不打機時可按實際工作量分配預算。店舖型號及售價仍需另行核實。';
 // The real ticket has earlier Visitor turns as well as Memory. Include those
 // retained utterances; an empty message history would not replay this input.
 const history=[{id:'e86e6352-c554-403c-aebc-35f26530e70d',role:'visitor',content:memory.current_goal,created_at:'2026-10-14T00:00:00.000Z'},
  {id:memory.source_message_id,role:'visitor',content:'答你剛才的澄清：我要桌上型電腦。更正一下，主要會同時開好多瀏覽器分頁，但不打機；之前提到的上網、文書及視像通話仍然需要。請按最新用途給一般規格比較建議，不用查任何店舖型號、庫存或售價。',created_at:'2026-10-14T00:01:00.000Z'}].map(m=>({...m,conversation_id:ticket,is_recalled:false,metadata:{}}));
 const f=fixture(recoveredSemanticCase.visitor,{source:recoveredSemanticCase.provenance.visitor_id,originalPreview:true,fullChain:true,previous,history,memory,semantic,answer,enforceSmallTransport:true,enforceSchemaBranchBudget:true});const result=await f.run();
 assert.equal(result.status,200,JSON.stringify(result));assert.equal(f.commits.length,1);assert(!f.requests.some(r=>r.url.includes('context-search')));
 if(malformed){assert.equal(f.commits[0].metadata.source_error_code,'LLM_INVALID_OUTPUT');assert.equal(f.tables.conversation_memory_state[0].revision,3);assert(JSON.stringify(f.events).includes('scalar_value'));assert(!JSON.stringify(f.events).includes('browser_tabs'));}
 else{assert.equal(f.commits[0].content,answer);assert.equal(f.commits[0].metadata.response_route,'customer_guidance');const m=f.tables.conversation_memory_state[0];assert.equal(m.revision,4);assert.equal(m.memory.current_customer_facts.find(v=>v.key==='gaming').value,false);const prompt=f.requests.find(r=>r.body?.systemInstruction?.parts?.[0]?.text?.includes('[EFFECTIVE_CUSTOMER_REQUIREMENTS]'));assert(prompt);assert(JSON.stringify(prompt.body).includes('二十多個瀏覽器分頁'));}
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
});
for(const [industry,initial,clarification,latest,key,value,answer] of [
 ['retail','How should I compare a chair for home working?','How much space do you have?','One square metre; half the day I stand.','available_area',{amount:1,unit:'square metre'},'With one square metre and time spent standing, compare adjustability, seated comfort and the space needed to move between positions.'],
 ['saas','How should we choose collaboration software?','How many people need access?','Eight, and we do not want automatic renewal.','auto_renew',false,'For eight people, compare permission management, onboarding and renewal control. Verify any particular plan terms separately.'],
 ['booking','How should I compare service booking options?','What access and timing do you need?','Morning visits, with no stairs.','stairs',false,'Compare morning availability, accessible entry and rescheduling flexibility; actual provider availability needs confirmation.'],
 ['b2b','How should we compare packaging equipment?','What floor space is available?','Zero for an additional unit.','extra_floor_space',0,'With no extra floor space, compare options that fit the existing footprint and workflow, then verify vendor dimensions and capacity.'],
])test('Task1C provider wire clarification and latest effective state: '+industry,async()=>{
 const first=fixture(initial,{fullChain:true,originalPreview:true,semantic:providerWire({intent:'customer_guidance'},'ASK_FACT'),answer:clarification});await first.run();
 const next=fixture(latest,{source:uuid(440),fullChain:true,originalPreview:true,previous:first.tables,history:first.tables.messages,semantic:providerWire({intent:'other',customer_facts:[{key,value}]}),answer});const r=await next.run();assert.equal(r.status,200);assert.equal(next.commits[0]?.content,answer);assert.equal(next.commits[0].metadata.response_route,'customer_guidance');assert.deepEqual(next.tables.conversation_memory_state[0].memory.current_customer_facts.find(x=>x.key===key)?.value,value);assert(!next.requests.some(r=>r.url.includes('context-search')));
 const prompt=next.requests.find(r=>r.body?.systemInstruction?.parts?.[0]?.text?.includes('[EFFECTIVE_CUSTOMER_REQUIREMENTS]'));assert(prompt);for(const part of [initial,latest])assert(JSON.stringify(prompt.body).includes(part));assert.equal(next.commits[0].metadata.b2_commit_source,'commit_ai_reply_tx');
});
for(const text of [
 '我想選一部適合屋企日常使用的電腦，主要上網、文書同視像通話。應該先比較哪些規格？暫時不用查店舖庫存或售價。',
 'Which specifications should I compare for everyday home use?',
])test('Hosted 95fd1e95 general specification criteria reach guidance without KB: '+text,async()=>{
 const answer='可先比較日常多工所需的記憶體、儲存空間、螢幕與視像通話設備，再按預算及攜帶需要取捨。具體型號的規格仍需核實。';
 const f=fixture(text,{fullChain:true,originalPreview:true,answer,semantic:providerWire({intent:'customer_guidance',requested_facts:['specification comparison criteria']},'ASK_FACT')});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits[0]?.content,answer);assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(!f.requests.some(x=>x.url.includes('context-search')));assert.equal(f.commits.length,1);
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
});
function fixture(text,options={}) {
 const company=options.company ?? (options.originalPreview?'3d6e17b5-ec79-4f75-aa7f-eaa824ff8493':uuid(1)),source=options.source??uuid(3);
 const requests=[],logs=[],commits=[],events=[]; let handler,mode=options.mode || 'ok',foreign=false;
 const conversation={id:ticket,company_id:company,status:options.human?'human_control':'open',assigned_agent_id:null,metadata_source:{}};
 const priorTimes=(options.history??[]).map(row=>Date.parse(row.created_at)).filter(Number.isFinite);
 const sourceTime=options.source_created_at??new Date(Math.max(Date.parse('2026-10-14T01:00:00.000Z'),...priorTimes.map(value=>value+1000))).toISOString();
 const visitor={id:source,conversation_id:ticket,role:'visitor',content:text,is_recalled:false,created_at:sourceTime,metadata:{}};
 const tables={ce_evaluation_state:[],handoff_event:[],conversation_commerce_state_event:[],company:[{id:company,is_active:true}],conversations:[conversation],messages:[visitor],conversation_commerce_state:[],conversation_memory_state:[],conversation_memory_state_event:[],c3_memory_reply_lifecycle_receipt:[]};
 // Exact PostgREST schema-cache boundary: the managed binding migration has
 // NOT been applied to the original fixture. Other database errors remain
 // fatal; a missing table must not be simulated as a populated binding.
 if(Object.hasOwn(options,'managedBindings'))tables.company_kb_tenant_binding=structuredClone(options.managedBindings);
 let generationIndex=0, verifierIndex=0, previewInitialization;
 const claimReaders=[];
 if(options.captureEvidence)tables.rag_trace=[];
 if(options.previous)for(const name of ['conversation_commerce_state','conversation_memory_state','conversation_commerce_state_event','conversation_memory_state_event'])tables[name]=structuredClone(options.previous[name]);
 if(options.history)tables.messages.push(...structuredClone(options.history));
 if(options.retainedMemory)tables.conversation_memory_state.push({conversation_id:ticket,company_id:company,revision:7,memory:{current_customer_facts:[{key:'subscription_seats',value:17,source_message_id:uuid(30)}]}});
 if(options.memory)tables.conversation_memory_state.push({conversation_id:ticket,company_id:company,revision:options.memory.memory_revision,source_message_id:options.memory.source_message_id,memory:options.memory});
 const env={SUPABASE_URL:'http://isolated.invalid',SUPABASE_SECRET_KEY:'isolated-fake-key',ENABLE_KB_ADAPTER:'true',LLM_PROVIDER:'vertex',LLM_MODEL_EVALUATION:'gemini-2.5-flash',LLM_MODEL_GENERATION:'gemini-2.5-flash',GOOGLE_PROJECT_ID:'isolated-project',GOOGLE_REGION:'us-central1',GOOGLE_SERVICE_ACCOUNT_JSON:'{}',LLM_TIMEOUT_MS:'50',...(options.fullChain?{KB_SINGAPORE_TENANT_MAP_JSON:JSON.stringify({[company]:'34'}),KB_SINGAPORE_TENANT_API_KEYS_JSON:JSON.stringify({'34':'isolated-kb-fixture'})}:{}),...(options.env??{})};
 const network=async (input,init={})=>{
  const url=new URL(input instanceof Request?input.url:String(input)); const method=init.method||'GET';
  const body=init.body?JSON.parse(String(init.body)):null;
  requests.push({url:url.href,method,body});
  if(url.hostname==='us-central1-aiplatform.googleapis.com') {
   if(url.pathname.endsWith(':countTokens'))return Response.json({totalTokens:120});
   assert(url.pathname.endsWith('/gemini-2.5-flash:generateContent'));
   if(body.systemInstruction?.parts?.[0]?.text?.includes('You are a multilingual commerce semantic interpreter.'))assert.equal(body.generationConfig.thinkingConfig?.thinkingBudget,company==='4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec'&&!options.originalPreview?1024:0);
   if(options.fullChain && !body.systemInstruction?.parts?.[0]?.text?.includes('You are a multilingual commerce semantic interpreter.')) {
    const verifier=body.generationConfig.responseSchema?.properties?.grounded;
    if (!verifier && body.generationConfig.responseSchema?.properties?.action_status) {
      if(options.auditError)return Response.json({}, {status:options.auditError})
      const text=options.noDisclosure?'{}':options.badJson?'not json':JSON.stringify({action_status:'none',actions:[],...options.disclosure})
      return Response.json({candidates:[{content:{parts:[{text}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:30}})
    }
    const isRepair=body.systemInstruction?.parts?.[0]?.text?.includes('previous draft was NOT delivered');
    const verifierShape=verifier&&Array.isArray(options.verifierResponses)?options.verifierResponses[Math.min(verifierIndex++,options.verifierResponses.length-1)]:null;
    let text=verifier?JSON.stringify(verifierShape??{grounded:options.verifierGrounded??true,unsupported_claims:options.verifierGrounded===false?['unsupported merchant claim']:[],evidence_chunk_ids:options.verifierIds??['E1'],...(options.omitQuestionResolution?{}:{question_resolution:options.verifierResolution??'supported'}),...(options.verifierDemandResolutions!==undefined?{demand_resolutions:options.verifierDemandResolutions}:{})}):isRepair&&options.repairAnswer?options.repairAnswer:options.answers?.[generationIndex++]??options.answer??'CW-SUL70BA 的能源效益資料請參閱官方能源標籤；目前文件未列出能源級別，我不會估計。';
    if(verifier && !options.noAudit)try{text=JSON.stringify({action_status:'none',actions:[],...JSON.parse(text),...options.audit})}catch{}
    if(!verifier && options.humanAfterFirstDraft && generationIndex===1)conversation.status='human_control';
    if(!verifier && options.newSourceAfterFirstDraft && generationIndex===1)tables.messages.unshift({...visitor,id:uuid(999),content:'A newer customer question',created_at:'2026-10-14T01:00:01.000Z'});
    return Response.json({candidates:[{content:{parts:[{text}]},finishReason:!verifier?(options.generationFinishReason??'STOP'):'STOP'}],...(!verifier&&options.generationNoUsage?{}:{usageMetadata:{promptTokenCount:40,candidatesTokenCount:30}})});
   }
   assert.equal(body.generationConfig.responseMimeType,'application/json');
   const semanticSchema=body.generationConfig.responseSchema;
   assert.deepEqual(semanticSchema.properties.context_encoding.enum,['semantic_demands_v8']);
   for(const [list,field] of [['containers','kind'],['strings','text'],['numbers','number'],['booleans','boolean']]){
    const item=semanticSchema.properties[list].items;
    assert.deepEqual(Object.keys(item.properties),['path',field]);assert.deepEqual(item.required,['path',field]);
    assert.equal(item.properties.path.maxItems,'6');
    assert.deepEqual(item.properties.path.items.required,['key','parent_kind']);
   }
   assert(!JSON.stringify(semanticSchema).includes('"anyOf"'),'typed transport must not reintroduce union branch growth');
   assert(body.systemInstruction.parts[0].text.includes('Follow the supplied typed transport schema'));
   assert(body.systemInstruction.parts[0].text.includes('Wire contract: context_encoding=semantic_demands_v8'));
   assert(!body.systemInstruction.parts[0].text.includes('Wire contract: context_encoding=semantic_paths_v2'));
   if(options.enforceSmallTransport){
    assert(Buffer.byteLength(JSON.stringify(semanticSchema))<5500,'V8 ancestor-annotated constraints schema must remain bounded');
     assert.deepEqual(semanticSchema.properties.demands.items.properties.constraints.required,['containers','strings','numbers','booleans']);
     for(const [list,field] of [['containers','kind'],['strings','text'],['numbers','number'],['booleans','boolean']]){
      const item=semanticSchema.properties.demands.items.properties.constraints.properties[list].items;
      assert.equal(item.properties.path.maxItems,'3');assert.deepEqual(item.required,['path',field]);
      assert.deepEqual(item.properties.path.items.required,['key','parent_kind']);
     }
    assert.deepEqual(Object.keys(semanticSchema.properties),['human_request','request_quote','context_encoding','operation','confidence','demands','containers','strings','numbers','booleans']);
   }
   if(options.enforceSchemaBranchBudget){
    const inspect=s=>{if(s.properties){assert.deepEqual(s.required,Object.keys(s.properties),'typed transport objects have no optional field branches');Object.values(s.properties).forEach(inspect);}if(s.items)inspect(s.items);assert.equal(s.anyOf,undefined);};
    inspect(body.generationConfig.responseSchema);
   }
   if(mode==='400')return Response.json({error:{status:'INVALID_ARGUMENT',message:'response schema too complex; PRIVATE-SECRET user@example.invalid',details:[{fieldViolations:[{field:'generation_config.response_schema',description:'PRIVATE-SECRET'}]}]}},{status:400});
   if(mode==='timeout')return await new Promise((resolve,reject)=>{if(init.signal?.aborted)return reject(new DOMException('isolated','AbortError'));init.signal?.addEventListener('abort',()=>reject(new DOMException('isolated','AbortError')),{once:true})});
   if(mode==='malformed')return Response.json({candidates:[{content:{parts:[{text:'{broken'}]},finishReason:'STOP'}]});
   const semantic=options.semantic || {operation:'ASK_FACT',confidence:0.96,delta_json:JSON.stringify({intent:'merchant_policy',requested_facts:['published policy']})};
   const extend=v=>{
     if(v?.context_encoding!=='semantic_demands_v8')return v
     const now=v.strings?.some(row=>row.path?.length===1&&row.path[0].key==='intent'&&row.text==='request_human_now')
     return {human_request:now?'now':'no',request_quote:now?visitor.content:'',...v}
   }
   const raw=options.semanticRaw??JSON.stringify(semantic)
   let wrapped=raw
   try{wrapped=JSON.stringify(extend(JSON.parse(raw)))}catch{}
   return Response.json({candidates:[{content:{parts:[{text:wrapped}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:30}});
  }
  if(options.fullChain && url.origin==='https://py.ebixmall.com') {
   if(options.originalRagResponse)return Response.json(options.originalRagResponse);
   if(options.kbNoMatch)return Response.json({success:true,context_found:false,selected_documents:[],citations:[]});
   if(options.kbHttp)return new Response('PRIVATE-SECRET',{status:503});
   if(options.kbBadJson)return new Response('{private');
   return Response.json({success:true,context_found:true,selected_documents:[{document_id:'isolated-energy-document',title:'CW-SUL70BA',source_type:'product',document_score:0.95,authority:{tenant_id:'34',publication_state:'published',currentness:'current',entity_ids:['CW-SUL70BA']},summary:null,evidence:[{chunk_id:'isolated-energy-chunk',chunk_type:'full_content',score:0.95,content:'CW-SUL70BA: 能源效益資料請參閱官方能源標籤。此測試文件沒有列出能源級別。'}]}]});
  }
  assert.equal(url.origin,'http://isolated.invalid' ,'live network escaped isolated transport');
  if(url.pathname.startsWith('/rest/v1/rpc/')) {
   const rpc=url.pathname.split('/').at(-1);
   if(rpc==='kb_binding_secret_v1' && options.managedBindings) {
    const binding=tables.company_kb_tenant_binding.find(row=>row.company_id===body.p_company && row.kb_tenant_id===body.p_tenant && row.is_active===true);
    return binding ? Response.json('fixture-only-managed-key') : Response.json({code:'42501',message:'denied'},{status:403});
   }
   if(options.fullChain && rpc==='upsert_conversation_commerce_state_v1') {
    const prior=tables.conversation_commerce_state[0];assert.equal(body.p_company_id,company);assert.equal(body.p_expected_revision,prior?.revision??0);
    const row={conversation_id:ticket,company_id:company,source_message_id:source,revision:(prior?.revision??0)+1,state:body.p_state};tables.conversation_commerce_state=[row];tables.conversation_commerce_state_event.push({...row,applied_revision:row.revision});return Response.json({result:'success',applied_revision:row.revision});
   }
   if(options.fullChain && rpc==='c3_commit_conversation_memory_tx') {
    assert.equal(body.p_company_id,company);assert.equal(body.p_expected_memory_revision,tables.conversation_memory_state[0]?.revision??0);const row={conversation_id:ticket,company_id:company,source_message_id:source,revision:body.p_expected_memory_revision+1,commerce_state_revision:body.p_expected_commerce_revision,memory:body.p_memory,markdown_projection:body.p_markdown_projection,memory_hash:'a'.repeat(64)};tables.conversation_memory_state=[row];tables.conversation_memory_state_event.push({...row,applied_revision:row.revision});return Response.json({result:'success',current_revision:row.revision});
   }
   if(options.fullChain && rpc==='c3_finalize_memory_reply_tx') {
    const prior=tables.conversation_memory_state[0];assert.equal(prior.revision,body.p_expected_memory_revision);assert.equal(prior.memory_hash,body.p_expected_memory_hash);
    const answer=tables.messages.find(x=>x.id===body.p_reply_message_id);assert(answer);
    const row={...prior,revision:prior.revision+1,memory:body.p_memory,markdown_projection:body.p_markdown_projection,memory_hash:hash(JSON.stringify(body.p_memory))};
    tables.conversation_memory_state=[row];tables.c3_memory_reply_lifecycle_receipt.push({conversation_id:ticket,company_id:company,source_message_id:source,reply_message_id:answer.id,parent_revision:prior.revision,parent_hash:prior.memory_hash,applied_revision:row.revision,commerce_state_revision:prior.commerce_state_revision,memory_hash:row.memory_hash,markdown_hash:hash(row.markdown_projection),reply_content_hash:hash(answer.content)});return Response.json({result:'success'});
   }
   if(rpc==='c3_uat_execution_status')return options.rpcMissing ? Response.json({code:'PGRST202',message:'PRIVATE-SECRET'},{status:404}) : Response.json({ready:true,remote_ready:options.fullChain===true && !options.remoteDenied,allowed_conversations:[ticket]});
   if(rpc==='c3_uat_reserve_dispatch' && body.p_provider==='singapore-kb' && options.remoteDenied)return Response.json({code:'P0001',message:'UAT_REMOTE_BOUND_UNVERIFIED'},{status:400});
   if(rpc==='c3_uat_reserve_dispatch')return options.rpcMissing ? Response.json({code:'PGRST202',message:'PRIVATE-SECRET'},{status:404}) : Response.json({dispatch:true,run_id:env.C3_TEMP_UAT_RUN_ID,identity:body.p_identity,state:'reserved',expires_epoch:Date.now()/1000+60});
   if(rpc==='c3_uat_finalize_dispatch')return Response.json({state:body.p_state});
   if(['explicit_handoff_tx','required_escalation_handoff_tx'].includes(rpc)){
    if(options.txFails)return Response.json({code:"DENIED"},{status:403});
    if(rpc==="explicit_handoff_tx"&&!options.noEvent)tables.handoff_event.push({id:uuid(9002),conversation_id:ticket,source_message_id:source,handoff_type:'ai_to_agent',escalation_rule:'R1',conversations:{company_id:company}});
    if(options.handoffSetsHumanControl)conversation.status='human_control';
    return Response.json({result:'success'});
   }
   // Isolated S0 transport mirrors existing service-role SQL outcomes.
   // This is fixture state only, not native database or production RPC proof.
   if(rpc==='s0_handoff_tx') {
    const finish=(result,extra={})=>Response.json({result,...extra});
    if(body.p_conversation_id==null)return finish('invalid_input',{reason:'conversation_id_null'});
    if(body.p_source_message_id==null)return finish('invalid_input',{reason:'source_message_id_null'});
    const content=typeof body.p_safe_reply_content==='string'?body.p_safe_reply_content.trim():'';
    if(!content||[...content].length>2000)return finish('invalid_input',{reason:'safe_reply_content_invalid'});
    if(content==='__THINKING__')return finish('invalid_input',{reason:'safe_reply_is_thinking'});
    const failure=body.p_failure_type;
    if(!['KB_SCOPE_GATE','KB_API_FAIL','LLM_TIMEOUT','LLM_NETWORK_ERROR','LLM_NON_2XX','LLM_EMPTY_RESPONSE'].includes(failure))
     return finish('invalid_failure_type',{failure_type:failure??'NULL'});
    if(body.p_conversation_id!==conversation.id)return finish('not_found');
    assert(!foreign,'S0 RPC invoked after tenant denial');
    if(['resolved','closed'].includes(conversation.status))return finish('already_resolved');
    if((conversation.status==='pending'&&conversation.assigned_agent_id!=null)||conversation.status==='transferred')
     return finish('already_under_human_control');
    if(!tables.messages.some(m=>m.id===body.p_source_message_id&&m.conversation_id===conversation.id&&m.role==='visitor'&&m.is_recalled!==true))
     return finish('invalid_source_message');
    const existing=tables.handoff_event.find(e=>e.conversation_id===conversation.id&&e.source_message_id===body.p_source_message_id);
    if(existing)return finish('already_handled',{existing_rule:existing.escalation_rule,requested_rule:'S0'});
    const now=new Date(Date.parse(visitor.created_at)+1).toISOString();
    tables.messages.push({id:uuid(9001),conversation_id:conversation.id,role:'assistant',content,status:'delivered',is_recalled:false,created_at:now,metadata:{}});
    if(conversation.status!=='pending'){
     (tables.conversation_status_log??=[]).push({conversation_id:conversation.id,old_status:conversation.status,new_status:'pending',changed_by:null,changed_by_type:'ai',reason:'S0: '+failure});
     conversation.status='pending';
    }
    conversation.updated_at=now;
    tables.handoff_event.push({id:uuid(9002),conversation_id:conversation.id,source_message_id:body.p_source_message_id,handoff_type:'ai_to_agent',branch_tag:failure,escalation_rule:'S0',safe_reply_content:content,handoff_reason:'System/upstream failure: '+failure,created_at:now});
    return finish('success');
   }
   // P1 original FB-03 / BE-01 reached the real application's existing R2
   // clarification RPC. Before this adapter the isolated transport threw
   // "unhandled isolated RPC", which is NOT evidence of a production RPC fault.
   // Match the existing SQL result/metadata contract; do not manufacture an
   // atomic AI-reply B2 receipt or promote this isolated readback to native DB PASS.
   if(options.fullChain && rpc==='required_escalation_clarification_tx') {
    const value=(x)=>typeof x==='string'?x.trim():'';
    const finish=(result,extra={})=>Response.json({result,...extra});
    if(body.p_conversation_id==null||body.p_source_message_id==null)return finish('invalid_input');
    if(body.p_escalation_rule!=='R2')return finish('invalid_rule');
    const content=value(body.p_clarification_content),reason=value(body.p_reason_code);
    if(!content||[...content].length>1200||content==='__THINKING__')return finish('invalid_input',{reason:'clarification_content_invalid'});
    if(!reason||[...reason].length>200)return finish('invalid_input',{reason:'reason_code_invalid'});
    if(foreign||body.p_conversation_id!==conversation.id)return finish('not_found');
    if(['resolved','closed'].includes(conversation.status))return finish('already_resolved');
    if(conversation.status==='transferred'||conversation.assigned_agent_id!=null)return finish('already_under_human_control');
    if(!tables.messages.some(m=>m.id===body.p_source_message_id&&m.conversation_id===conversation.id&&m.role==='visitor'&&!m.is_recalled))return finish('invalid_source_message');
    // New six-argument contract. This isolated transport is NOT native SQL evidence.
    if(Object.hasOwn(body,'p_metadata')){
     const m=body.p_metadata??{},sid=body.p_source_message_id;
     const current=tables.conversation_commerce_state?.[0],rev=current?.revision??0;
     if(body.p_clarification_content!==content||!['clarification_required_before_r2','clarification_new_intent_no_kb_match'].includes(reason))return finish('invalid_input');
     if(Object.keys(m).length!==7||m.b2_gate_contract!=='executeB2PersistenceGate:allow_after_revalidation'||m.b2_commit_source!=='commit_ai_reply_tx'||
       m.b2_source_message_id!==sid||!Number.isSafeInteger(m.b2_expected_revision)||m.b2_expected_revision<0||
       !/^[0-9a-f]{64}$/.test(m.b2_response_hash??'')||!/^[0-9a-f]{64}$/.test(m.b2_idempotency_key??''))return finish('invalid_b2_revision_proof');
     if(m.b2_expected_company_id!==conversation.company_id||current&&current.company_id!==conversation.company_id)return finish('tenant_mismatch');
     if(['pending','human_needed','human_control','escalation_risk','unresolved'].includes(conversation.status))return finish('already_under_human_control');
     const src=tables.messages.find(x=>x.id===sid&&x.role==='visitor'&&x.conversation_id===conversation.id&&!x.is_recalled);
     if(!src)return finish('invalid_source_message');
     if(tables.messages.some(x=>x.role==='visitor'&&!x.is_recalled&&x.conversation_id===conversation.id&&(x.created_at>src.created_at||x.created_at===src.created_at&&x.id>src.id)))return finish('superseded_source');
     if(m.b2_expected_revision!==rev)return finish('stale_authorized_revision');
     const responseHash=hash(content);if(m.b2_response_hash!==responseHash||m.b2_idempotency_key!==hash([conversation.company_id,conversation.id,sid,rev,responseHash].join(':')))return finish('response_hash_mismatch');
     const existing=tables.messages.find(x=>x.role==='assistant'&&!x.is_recalled&&x.conversation_id===conversation.id&&x.content!=='__THINKING__'&&x.metadata?.source_message_id===sid);
     if(existing){
      const x=existing.metadata;
      if(x.escalation_rule!=='R2'||!['clarification','new_intent_clarification'].includes(x.escalation_action)||x.reason_code!==reason||existing.content!==content||x.b2_response_hash!==responseHash||x.b2_idempotency_key!==m.b2_idempotency_key)return finish('response_substitution');
      return finish('already_handled',{message_id:existing.id});
     }
     const prior=tables.messages.filter(x=>x.role==='assistant'&&!x.is_recalled&&x.conversation_id===conversation.id&&x.metadata?.escalation_rule==='R2'&&x.metadata?.escalation_action==='clarification');
     if(prior.length&&reason!=='clarification_new_intent_no_kb_match')return finish('max_clarifications_reached',{clarification_attempts:prior.length});
     const action=prior.length?'new_intent_clarification':'clarification';
     const reply={id:uuid(Number(sid.slice(-6))+1000),conversation_id:conversation.id,role:'assistant',content,status:'delivered',is_recalled:false,
      created_at:new Date(Date.parse(visitor.created_at)+1).toISOString(),metadata:{...m,source_message_id:sid,control_commit:'ai',escalation_rule:'R2',escalation_action:action,reason_code:reason,handoff_required:false,
       ...(action==='new_intent_clarification'?{response_route:'kb_no_match_recovery'}:{})}};
     tables.messages.push(reply);commits.push(reply);
     (tables.audit_log??=[]).push({actor_id:null,actor_type:'ai',action:'required_escalation_clarification',resource_type:'message',resource_id:reply.id,
      diff:{conversation_id:conversation.id,source_message_id:sid,escalation_rule:'R2',reason_code:reason,clarification_attempt:1,escalation_action:action}});
     return finish('success',{message_id:reply.id,escalation_rule:'R2',clarification_attempt:1,escalation_action:action});
    }
    const prior=tables.messages.filter(m=>m.conversation_id===conversation.id&&m.role==='assistant'&&!m.is_recalled&&m.metadata?.escalation_rule==='R2'&&m.metadata?.escalation_action==='clarification');
    const existing=prior.find(m=>m.metadata.source_message_id===body.p_source_message_id);
    if(existing)return finish('already_handled',{message_id:existing.id});
    if(prior.length>=1)return finish('max_clarifications_reached',{clarification_attempts:prior.length});
    const reply={id:uuid(Number(body.p_source_message_id.slice(-6))+1000),conversation_id:conversation.id,role:'assistant',
     content,status:'delivered',is_recalled:false,created_at:new Date(Date.parse(visitor.created_at)+1).toISOString(),
     metadata:{source_message_id:body.p_source_message_id,escalation_rule:'R2',escalation_action:'clarification',reason_code:reason}};
    tables.messages.push(reply);
    commits.push(reply);
    (tables.audit_log??=[]).push({actor_id:null,actor_type:'ai',action:'required_escalation_clarification',resource_type:'message',resource_id:reply.id,
     diff:{conversation_id:conversation.id,source_message_id:body.p_source_message_id,escalation_rule:'R2',reason_code:reason,clarification_attempt:1}});
    return finish('success',{message_id:reply.id,escalation_rule:'R2',clarification_attempt:1});
   }
   if(rpc==='commit_ai_reply_tx') {
    assert.equal(body.p_conversation_id,ticket);assert.equal(body.p_source_message_id,source);
    assert.equal(body.p_metadata.b2_expected_company_id,company);
    if(conversation.status==='human_control')return Response.json({result:'human_control'});
    if(options.newSourceAfterFirstDraft && generationIndex>=1)return Response.json({result:'superseded_source'});
    if(options.rpcResult)return Response.json({result:options.rpcResult});
    if(foreign)return Response.json({result:'tenant_mismatch'});
    if(commits.length)return Response.json(body.p_content===commits[0].content?{result:'idempotent',message_id:commits[0].id}:{result:'response_substitution'});
    const reply={id:options.source?uuid(Number(source.slice(-6))+1000):uuid(10),conversation_id:ticket,role:'assistant',content:body.p_content,is_recalled:false,created_at:new Date(Date.parse(visitor.created_at)+1).toISOString(),metadata:{...body.p_metadata,source_message_id:source,control_commit:'ai'}};
    commits.push(reply);tables.messages.push(reply);return Response.json({result:'success',message_id:reply.id});
   }
   throw Error('unhandled isolated RPC '+rpc);
  }
  const table=url.pathname.split('/').at(-1);
  if(table==='company_kb_tenant_binding' && !Object.hasOwn(tables,table))
    return Response.json({code:'PGRST205',message:'Could not find the table in the schema cache'},{status:404});
  if(table==='upstream_call_log'&&method==='POST'){logs.push(body);return new Response(null,{status:201});}
  if(table==='rag_trace'&&method==='POST'&&(options.captureEvidence||body.kb_source==='semantic_contract_failure')){
   if(options.traceInsertFailure)return Response.json({code:'XX000',message:'PRIVATE-TRACE-ERROR'},{status:503});
   if(options.captureEvidence)tables.rag_trace.push(body);
   return new Response(null,{status:201});
  }
  if(method==='DELETE')return new Response(null,{status:204});
  assert(method==='GET'||method==='HEAD'||(table==='messages'&&method==='PATCH'),'unexpected mutation '+table);
  assert(table in tables,'unhandled isolated table '+table);
  let rows=tables[table];
  for(const [field,value] of url.searchParams){
   const get=r=>field==='conversations.company_id'?r.conversations?.company_id:field.includes('->>')?r[field.split('->>')[0]]?.[field.split('->>')[1]]:r[field];
   if(value.startsWith('eq.')) rows=rows.filter(r=>(field==='metadata'?JSON.stringify(get(r)):String(get(r)))===value.slice(3));
   if(value==='is.null')rows=rows.filter(r=>get(r)===null);
   if(value.startsWith('neq.')) rows=rows.filter(r=>String(r[field])!==value.slice(4));
   if(value.startsWith('in.(')) {const wanted=value.slice(4,-1).split(',').map(v=>v.replace(/^"|"$/g,''));rows=rows.filter(r=>wanted.includes(String(get(r))));}
   if(value.startsWith('lte.')) rows=rows.filter(r=>String(get(r))<=value.slice(4));
   if(value.startsWith('lt.')) rows=rows.filter(r=>String(get(r))<value.slice(3));
   if(value.startsWith('ilike.')) {const needle=value.slice(6).replace(/^%|%$/g,'').replace(/\\([_%\\])/g,'$1').toLowerCase();rows=rows.filter(r=>String(get(r)).toLowerCase().includes(needle));}
   if(field==='or') {
    const boundary=value.match(/^\(created_at\.lt\.([^,]+),and\(created_at\.eq\.([^,]+),id\.(lt|lte)\.([^)]+)\)\)$/);
    if(boundary) rows=rows.filter(r=>r.created_at<boundary[1]||r.created_at===boundary[2]&&(boundary[3]==='lte'?r.id<=boundary[4]:r.id<boundary[4]));
   }
  }
  const ordering=url.searchParams.get('order');
  if(ordering)rows=[...rows].sort((a,b)=>{for(const part of ordering.split(',')){const [key,direction]=part.split('.');const result=String(a[key]??'').localeCompare(String(b[key]??''));if(result)return direction==='desc'?-result:result;}return 0;});
  const limit=url.searchParams.get('limit');if(limit)rows=rows.slice(0,Number(limit));
  if(foreign&&table==='company')rows=[];
  if(foreign&&table==='messages'&&url.searchParams.get('id')===`eq.${source}`)rows=[];
  if(method==='PATCH'){
   assert.equal(table,'messages');assert.equal(url.searchParams.get('id'),'eq.'+source);
   assert.equal(url.searchParams.get('conversation_id'),'eq.'+ticket);
   assert.equal(url.searchParams.get('role'),'eq.visitor');assert.equal(url.searchParams.get('is_recalled'),'eq.false');
   assert(url.searchParams.has('metadata'),'claim must compare the entire prior metadata');
   assert.deepEqual(Object.keys(body),['metadata']);assert(body.metadata.original_preview_draft_repair);
   if(options.claimFails)return Response.json({message:'isolated CAS unavailable'},{status:503});
   for(const row of rows)row.metadata=structuredClone(body.metadata);
   if(options.humanAfterRepairClaim)conversation.status='human_control';
   if(options.newSourceAfterRepairClaim)tables.messages.unshift({...visitor,id:uuid(999),content:'new source',created_at:'2026-10-14T01:00:01.000Z'});
  }
  const headers=new Headers(init.headers);const object=headers.get('accept')?.includes('pgrst.object');
  if(method==='HEAD') return new Response(null,{headers:{'content-range':`0-0/${rows.length}`}});
  const response=Response.json(object?(rows[0]??null):rows,{headers:{'content-range':`0-${Math.max(0,rows.length-1)}/${rows.length}`}});
  if(options.overlapClaims&&method==='GET'&&table==='messages'&&url.searchParams.get('select')==='metadata')await new Promise(resolve=>{claimReaders.push(resolve);if(claimReaders.length===2)for(const release of claimReaders)release();});
  return response;
 };
 let injectedFailure=false;
 const modules=new Map(), deno={env:{get:k=>{if(k==='ENABLE_KB_ADAPTER' && options.unexpectedFailure && !injectedFailure){injectedFailure=true;throw options.unexpectedFailure;}if(k==='LLM_TIMEOUT_MS'&&options.env?.LLM_TIMEOUT_MS===undefined)return mode==='timeout'?'250':'30000';return env[k]}},serve:h=>{handler=h}};
 function load(file){
  if(modules.has(file))return modules.get(file);
  let code=compiledCode.get(file);
  if(!code){const sourceCode=fs.readFileSync(file,'utf8');code=ts.transpileModule(sourceCode,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;compiledCode.set(file,code);}
  const module={exports:{}};modules.set(file,module.exports);
  const require=spec=>{
   if(spec.startsWith('.'))return load(path.resolve(path.dirname(file),spec));
   if(spec==='npm:google-auth-library@9.15.0')return {GoogleAuth:class {async getClient(){return {getAccessToken:async()=>({token:'isolated-fake-token'})}}}};
   if(spec==='npm:@supabase/supabase-js@2.45.0'||spec==='https://esm.sh/@supabase/supabase-js@2.45.0')return {...sdk,createClient:(u,k,opts)=>sdk.createClient(u,k,{...opts,auth:{autoRefreshToken:false,persistSession:false},global:{fetch:network}})};
   throw Error('unapproved external import '+spec);
  };
  new Function('require','module','exports','Deno','fetch','console',code)(require,module,module.exports,deno,network,{log:(...v)=>events.push(v),info:(...v)=>events.push(v),warn:(...v)=>events.push(v),error:(...v)=>events.push(v.map(x=>x instanceof Error?{name:x.name,message:x.message}:x))});
  // Deterministic control for the separate retry-abort regression only.
  // The real accounting function checks the aborted signal before dispatch;
  // no provider response, deadline change or success result is fabricated.
  if(options.verifierRetryAbort===true&&file.endsWith('/model-attempt-accounting.ts')){
   const actual=module.exports.accountedModelFetch;
   assert.equal(typeof actual,'function');
   module.exports.accountedModelFetch=(db,meta,url,init,...rest)=>{
    if(meta.slot==='grounding-verifier'&&meta.attempt===2){
     const aborted=new AbortController();aborted.abort();
     events.push([JSON.stringify({event:'room290_predispatch_abort_control',attempt:2})]);
     return actual(db,meta,url,{...init,signal:aborted.signal},...rest);
    }
    return actual(db,meta,url,init,...rest);
   };
  }
  modules.set(file,module.exports);return module.exports;
 }
 load(path.join(root,'supabase/functions/generate-reply/index.ts'));
 return {run:async()=>{
  if(options.originalPreview){
   previewInitialization ??= (async()=>{
   const original=load(path.join(root,'supabase/functions/_shared/original-widget-preview.ts'));
   env.ORIGINAL_WIDGET_PREVIEW_AUTHORIZATION=original.ORIGINAL_PREVIEW_AUTHORIZATION;env.SUPABASE_SERVICE_ROLE_KEY='isolated-service-jwt';
   const account=original.ORIGINAL_PREVIEW_ACCOUNTS.find(a=>a.company===company);assert(account);
   const actor=options.originalRagResponse?'3bdf936e-b543-41d8-9fff-fa020a85f3f6':uuid(70),channel=account.channel,session=uuid(71);
   if(options.originalRagResponse)env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify({version:4,bindings:[{actor_id:actor,company_id:company,channel_id:channel,tenant_id:'34',endpoint:'https://py.ebixmall.com/py-knowledge-base/api/v1/rag/context-search',provider:'singapore-kb',purpose:'kb_embedding',remote_mode:'query_embedding_rag_authority_v1',allow_remote_embedding:true,rag_api_contract:'singapore_rag_aggregation_v1',accepted_remote_risk:'authenticated_tenant_rag_filter_unversioned_v1'}]});
   conversation.channel_config_id=channel;conversation.visitor_session_id=session;
   conversation.metadata_source={source:'widget_live_test',widget_live_test:true,test_mode:true,exclude_training:true,execution_class:'authenticated_admin_preview',owner_user_id:actor,scope_mode:'canonical'};
   conversation.metadata_source.original_preview_authority=await original.signOriginalPreview({id:actor,email:account.email,email_confirmed_at:'2026-01-01'},company,channel,ticket,session);
   tables.company_membership=[{user_id:actor,company_id:company,role:'admin',is_active:true}];tables.channel_config=[{id:channel,company_id:company,is_active:true,channel_type:'web_widget'}];
   tables.visitor_session=[{id:session,channel_config_id:channel,visitor_fingerprint:'widget-live-test:'+actor,visitor_metadata:{source:'widget_live_test',test_mode:true,exclude_training:true,owner_user_id:actor,scope_mode:'canonical'}}];
   })();await previewInitialization;
  }
  const response=await handler(new Request('http://isolated.invalid/functions/v1/generate-reply',{method:'POST',headers:options.originalPreview?{Authorization:'Bearer isolated-service-jwt'}:{},body:JSON.stringify({conversation_id:ticket,source_message_id:source})}));return {status:response.status,body:await response.json()};},requests,logs,commits,events,tables,env,load,isolatedRpc:(rpc,args)=>network('http://isolated.invalid/rest/v1/rpc/'+rpc,{method:'POST',body:JSON.stringify(args)}).then(r=>r.json()),setMode:v=>{mode=v},setForeign:()=>{foreign=true}};
}
const social=['hi how are you',"what's your name",'who are you?','Hey, how have you been?','hello and how are you doing today?','早晨！你今日好唔好？','你好，你是誰？','你叫咩名？','Are you a real person?','Are you an AI assistant?','What can you help me with?','Hi，你係真人嗎？','thank you','明白啦'];
test('Director natural-language counterexample executes complete handler without semantic or KB dispatch',async()=>{
 const f=fixture('hi hi how do you do',{mode:'400',retainedMemory:true});const before=JSON.stringify(f.tables.conversation_memory_state);
 const r=await f.run();assert.equal(r.body.response_route,'natural_small_talk',JSON.stringify(r));assert.equal(r.body.degraded,undefined);assert.equal(f.commits.length,1);assert.equal(JSON.stringify(f.tables.conversation_memory_state),before);assert.equal(f.requests.filter(x=>x.url.includes('aiplatform')).length,0);assert.equal(f.logs.length,0);
});
for(const text of social)test('full handler social/identity no provider: '+text,async()=>{
 const f=fixture(text);const result=await f.run();assert.equal(result.status,200);assert.equal(f.commits.length,1);
 assert.equal(f.requests.filter(r=>r.url.includes('aiplatform')).length,0);assert.equal(f.logs.length,0);
 assert(!f.requests.some(r=>!pipelineDiagnostic(r)&&/commerce.*rpc|rag|context-search/.test(r.url)));
 assert(!result.body.degraded);assert.equal(f.commits[0].metadata.transaction_mutation,'NONE');
 if(/name|who|誰|名|person|真人/.test(text))assert.match(result.body.reply,/AI/);
 assert.notEqual(result.body.response_route,'terminal_failure_recovery');
 const replay=await f.run();assert.equal(f.commits.length,1);assert(replay.body.idempotent||replay.body.skipped||replay.status>=400,JSON.stringify(replay));
});
for(const mode of ['400','malformed','timeout'])test('full handler provider '+mode+' terminal persists honest degraded response exactly once',async()=>{
 const f=fixture('Hi, what is the published delivery policy?',{mode});const r=await f.run();
 assert.equal(r.status,200);assert.equal(r.body.degraded,true);assert.equal(r.body.generation_success,false);assert.match(r.body.reply,/problem/);
 assert.doesNotMatch(r.body.reply,/verify|knowledge|KB/i);assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.source_error_code,mode==='400'?'LLM_NON_2XX':mode==='timeout'?'LLM_TIMEOUT':'LLM_INVALID_OUTPUT');
 assert.equal(f.commits[0].metadata.execution_failure.source_message_id,source);assert.equal(f.commits[0].metadata.retryable,mode==='timeout');
 if(mode==='malformed'){
  assert(JSON.stringify(f.events).includes('semantic_json'));
  const receipt=f.commits[0].metadata.semantic_failure_receipt;
  assert.equal(receipt.stage,'semantic_json');assert.equal(receipt.input.source_message_id,source);
  assert.match(receipt.input.user_sha256,/^[a-f0-9]{64}$/u);
  assert(!JSON.stringify(r.body).includes('semantic_failure_receipt'));
 }
 else assert(f.logs.some(x=>x.request_payload.error_code===(mode==='400'?'LLM_NON_2XX':'LLM_TIMEOUT')));
 assert(!JSON.stringify(f.logs).includes('PRIVATE-SECRET'));if(mode==='400')assert.equal(f.logs[0].request_payload.provider_diagnostic.provider_error_class,'schema_complexity');
 assert(!f.requests.some(x=>/context-search|rpc\/.*(?:memory|commerce)/.test(x.url)));
 const traces=f.requests.filter(x=>!pipelineDiagnostic(x)&&x.url.includes('/rag_trace'));
 assert.equal(traces.length,mode==='malformed'?1:0);
 if(traces.length)assert.equal(traces[0].body.kb_source,'semantic_contract_failure','failure evidence is not KB dispatch');
 await f.run();assert.equal(f.commits.length,1);
});
for(const traceInsertFailure of [false,true])test('actual handler v6 demand-field rejection keeps protected capture '+(traceInsertFailure?'failure isolated':'source-bound')+' and one terminal reply',async()=>{
 const question='What are the published delivery options?';
 const marker='isolated-unrecognized-demand-value-c3b01';
 // An independent malformed native-demand fixture, not an encoder output or a
 // claim to reproduce the historical uncaptured B-T01 field/value.
 const semantic={context_encoding:'semantic_demands_v6',operation:'ASK_FACT',confidence:.98,
  demands:[{question,source_quote:question,subject_refs:[],source_type:'policy',requested_facts:['delivery options'],
   customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null},
   unrecognized_demand_field:marker}],
  containers:[{path:['demands','0','constraints'],kind:'object'}],
  strings:[{path:['language'],text:'en'},{path:['intent'],text:'merchant_policy'}],numbers:[],booleans:[]};
 const sourceId=uuid(traceInsertFailure?9301:9300);
 const priorCustomer='Our delivery needs include step-free access.';
 const history=[{id:uuid(9302),conversation_id:ticket,role:'visitor',content:priorCustomer,created_at:'2026-10-14T00:59:00.000Z',is_recalled:false,metadata:{}}];
 const f=fixture(question,{source:sourceId,semantic,history,originalPreview:true,retainedMemory:true,captureEvidence:true,traceInsertFailure});
 const before=structuredClone({commerce:f.tables.conversation_commerce_state,memory:f.tables.conversation_memory_state});
 const r=await f.run();
 assert.equal(r.status,200);assert.equal(r.body.response_route,'terminal_failure_recovery');
 assert.equal(r.body.degraded,true);assert.equal(r.body.generation_success,false);
 assert.equal(r.body.failure.code,'LLM_INVALID_OUTPUT');assert.equal(r.body.failure.stage,'canonical_validation');
 assert.equal(f.commits.length,1);
 const meta=f.commits[0].metadata;
 assert.equal(meta.source_error_code,'LLM_INVALID_OUTPUT');assert.equal(meta.transaction_mutation,'NONE');
 assert.equal(meta.b2_source_message_id,sourceId);assert.equal(meta.b2_expected_company_id,'3d6e17b5-ec79-4f75-aa7f-eaa824ff8493');
 assert.equal(meta.b2_gate_contract,'executeB2PersistenceGate:allow_after_revalidation');assert.equal(meta.b2_commit_source,'commit_ai_reply_tx');
 assert.equal(meta.semantic_failure_receipt.stage,'semantic_contract');
 assert.equal(meta.semantic_failure_receipt.contract_rejection,'wire_context_nodes');
 assert.equal(meta.semantic_failure_receipt.input.source_message_id,sourceId);
 const diagnostic=meta.semantic_failure_receipt.contract_diagnostic;
 assert.equal(diagnostic.stage,'canonical_vocabulary');assert.equal(diagnostic.field_class,'demand');assert.equal(diagnostic.reason,'field');
 const models=f.requests.filter(x=>x.url.endsWith(':generateContent'));
 assert.equal(models.length,1,'capture must not redispatch a semantic or repair model');
 assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,0);
 assert(!f.requests.some(x=>x.method==='POST'&&/rpc\/.*(?:memory|commerce)/.test(x.url)));
 assert.deepEqual({commerce:f.tables.conversation_commerce_state,memory:f.tables.conversation_memory_state},before);
 const writes=f.requests.filter(x=>!pipelineDiagnostic(x)&&x.url.includes('/rag_trace')&&x.method==='POST');
 assert.equal(writes.length,1,'only the existing protected trace sink receives semantic text');
 const trace=writes[0].body,protectedEvidence=trace.retrieved_chunks;
 assert.equal(trace.conversation_id,ticket);assert.equal(trace.message_id,sourceId);
 assert.equal(trace.kb_source,'semantic_contract_failure');assert.equal(trace.query_sent,null);assert.equal(trace.top_score,null);
 assert.equal(protectedEvidence.contract,'c3-admin-semantic-failure-v1');assert.equal(protectedEvidence.source_message_id,sourceId);
 assert.equal(protectedEvidence.operation_id,`commerce-semantic:${sourceId}`);
 assert.equal(protectedEvidence.request_dispatch_state,'KB_NOT_DISPATCHED_SEMANTIC_FAILURE');
 assert.deepEqual(protectedEvidence.contract_diagnostic,diagnostic);
 assert.equal(protectedEvidence.semantic_input.source_message_id,sourceId);
 const evidence=protectedEvidence.semantic;
 assert.equal(evidence.contract,'c3-semantic-failure-evidence-v1');assert.equal(evidence.source_message_id,sourceId);
 assert.equal(evidence.request_id,protectedEvidence.operation_id);
 assert.deepEqual(evidence.recovery_outcomes,{source_quoted_read_only:'NOT_APPLICABLE',source_owned_option:'NOT_APPLICABLE',missing_demand_option:'NOT_APPLICABLE'});
 for(const [name,origin] of [['request','SEMANTIC_ROUTER_INPUT'],['response','SEMANTIC_MODEL_TEXT']]){
  const captured=evidence[name];assert.equal(captured.capture_origin,origin);assert.equal(captured.capture_state,'CAPTURED');
  assert.equal(captured.sha256,hash(captured.body));assert.equal(captured.bytes,Buffer.byteLength(captured.body));assert(captured.bytes<=65536);
 }
 assert.equal(evidence.response.body,JSON.stringify(semantic));
 const routerInput=JSON.parse(evidence.request.body);
 assert.equal(routerInput.purpose,'evaluation');assert.equal(routerInput.tag,'commerce-semantic-interpreter');
 assert.equal(routerInput.response_format,'json');assert.equal(routerInput.max_provider_attempts,1);
 assert.equal(routerInput.max_tokens,4096);assert.equal(routerInput.thinking_budget,0);
 assert.deepEqual(routerInput.response_schema.properties.context_encoding.enum,['semantic_demands_v8']);
 assert.equal(hash(routerInput.system),protectedEvidence.semantic_input.system_sha256);
 assert.equal(hash(routerInput.user),protectedEvidence.semantic_input.user_sha256);
 assert(routerInput.user.includes(question));assert(routerInput.user.includes(priorCustomer),'retained customer history is part of the captured router input');
 // This receipt is the input to callModel. Its existing sensitive-data
 // redaction may subsequently transform the provider HTTP prompt.
 assert(routerInput.user.includes(uuid(9302)));
 assert(models[0].body.contents[0].parts[0].text.includes(question));
 assert(models[0].body.contents[0].parts[0].text.includes(priorCustomer));
 assert.equal(f.tables.rag_trace.filter(r=>r.kb_source!=="protected_pipeline_diagnostic").length,traceInsertFailure?0:1);
 if(!traceInsertFailure)assert.deepEqual(f.tables.rag_trace[0],trace);
 const captureErrors=f.events.flat().filter(x=>typeof x==='string').flatMap(x=>{try{return [JSON.parse(x)]}catch{return []}}).filter(x=>x.event==='c3_semantic_evidence_write_failed');
 assert.deepEqual(captureErrors,traceInsertFailure?[{event:'c3_semantic_evidence_write_failed',source_message_id:sourceId,code:'TRACE_INSERT_FAILED'}]:[]);
 const ordinaryOutputs=JSON.stringify({response:r.body,commits:f.commits,events:f.events,logs:f.logs});
 for(const privateText of [marker,'unrecognized_demand_field','PRIVATE-TRACE-ERROR',evidence.request.body,evidence.response.body])assert(!ordinaryOutputs.includes(privateText),'raw semantic input/output escaped the protected trace');
 assert(!ordinaryOutputs.includes('failure_evidence'));
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
 assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,1);
 assert.equal(f.requests.filter(x=>!pipelineDiagnostic(x)&&x.url.includes('/rag_trace')&&x.method==='POST').length,1,'an existing terminal reply must not duplicate capture');
});
test('wrong source/Tenant and human-control deny before provider or reply',async()=>{
 const f=fixture('hello');f.setForeign();assert.equal((await f.run()).status,400);assert.equal(f.commits.length,0);assert(!f.requests.some(x=>x.url.includes('aiplatform')));
 const h=fixture('hello',{human:true});assert.equal((await h.run()).body.skipped,'human_handling');assert.equal(h.commits.length,0);
});
test('simultaneous exact-source requests invoke existing B2 and idempotent RPC, one isolated persisted reply',async()=>{
 const f=fixture('Hi! Who are you?');const r=await Promise.all([f.run(),f.run()]);assert(r.every(x=>x.status===200));assert.equal(f.commits.length,1);
 assert.equal(f.commits[0].metadata.b2_gate_contract,'executeB2PersistenceGate:allow_after_revalidation');assert.match(f.commits[0].metadata.b2_response_hash,/^[a-f0-9]{64}$/);
});
for(const result of ['human_control','superseded_source','tenant_mismatch','stale_authorized_revision'])test('actual commit boundary preserves '+result,async()=>{
 const f=fixture("what's your role?",{rpcResult:result});const r=await f.run();assert.equal(f.commits.length,0);assert(r.body.skipped===result||r.status>=400);
});
for(const text of ['Hi, do you have telescope XQ-500 in stock?','你好，請問最新運費？','hello，星期六可唔可以預約？','Hi, add 3 subscription seats','Good morning, actually I meant the rental, not the subscription','Thanks, cancel only the service and defer the rental','明白，我需要無障礙通道，唔需要自動續期','And what about that earlier option?'])test('mixed/business turn retains semantic provider path: '+text,async()=>{
 const f=fixture(text,{mode:'400'});const r=await f.run();assert.equal(f.requests.filter(r=>r.url.includes('aiplatform')).length,1);assert.equal(r.body.degraded,true);
});
test('actual interpreter + Vertex compact request + canonical decoder supports unseen services with complete context',async()=>{
 const semantic={operation:'UPDATE_ITEM',confidence:0.96,delta_json:JSON.stringify({language:'mixed',intent:'correct_subscription',customer_correction:true,customer_facts:[{key:'auto_renew',value_json:'false'},{key:'seats',value_json:'{"amount":0,"unit":"users"}'},{key:'booking_date',value_json:'null'}],entities:[{name:'orbital telescope rental',kind:'rental',confidence:0.98,entity_ref:'rental-1',constraints_json:'{"wheelchair_access":true}',capabilities:{requires_booking:true}}],referents:[{ref:'rental-1',source:'persistent_state',confidence:0.98}],explicit_negations:['not paid'],requested_facts:['accessible booking options']})};
 const f=fixture('unused',{semantic});const interpreter=f.load(path.join(root,'supabase/functions/_shared/commerce-semantic-interpreter.ts'));
 const result=await interpreter.interpretCommerceSemantics({company_id:company,conversation_id:ticket,source_message_id:source,latest:'Actually zero users, no auto renewal, defer payment; accessible rental options?',persistent_state_summary:JSON.stringify({current_customer_facts:[{key:'auto_renew',value:true}]}),history:Array.from({length:120},(_,i)=>({role:'visitor',content:'Earlier service '+(119-i)}))});
 assert.equal(result.failure_code,null);assert.equal(result.frame.customer_facts[0].value,false);assert.equal(result.frame.customer_facts[1].value.unit,'users');assert.equal(result.frame.customer_facts[2].value,null);assert.equal(result.frame.entities[0].constraints.wheelchair_access,true);assert.equal(result.frame.referents[0].ref,'rental-1');assert.deepEqual(result.frame.requested_facts,['accessible booking options']);
 const req=f.requests.find(r=>r.url.includes('aiplatform'));assert(req.body.contents[0].parts[0].text.includes('current_customer_facts'));assert(req.body.contents[0].parts[0].text.includes('Earlier service 119'));
});
test('request validation denies malformed config before auth/provider and keeps diagnostics secret-free',async()=>{
 const f=fixture('unused'),router=f.load(path.join(root,'supabase/functions/_shared/llm-router.ts'));
 const call={purpose:'evaluation',system:'isolated',user:'service request',companyId:company,conversationId:ticket,operationId:'isolated',tag:'isolated',maxTokens:0,responseFormat:'json',thinkingBudget:0};
 const r=await router.callModel(call);assert.equal(r.ok,false);assert.equal(r.usage.attempts,0);assert.equal(r.code,'LLM_CONFIG_MISSING');assert(!f.requests.some(x=>x.url.includes('aiplatform')));
});
test('social identity with retained long business memory keeps its values/revision unchanged',async()=>{
 const f=fixture('Hello, are you a bot?',{retainedMemory:true});const retained=JSON.stringify(f.tables.conversation_memory_state);
 const result=await f.run();assert.equal(result.body.response_route,'natural_ai_identity');assert.equal(result.body.degraded,undefined);assert.equal(JSON.stringify(f.tables.conversation_memory_state),retained);
 assert(!f.requests.some(r=>r.method==='POST'&&/memory|commerce/.test(r.url)));assert.equal(f.commits[0].metadata.transaction_mutation,'NONE');
});
for(const text of ['Hi, please connect me to a human now','你好，請轉真人客服','唔該，我而家要真人跟進','Please correct the subscription and connect me to a human'])test('complete handler explicit R1 outranks semantic/provider: '+text,async()=>{
 const f=fixture(text,{mode:'400'});const r=await f.run();assert.equal(r.body.escalation_rule,'R1',JSON.stringify(r));assert.equal(r.body.handoff_persisted,true,JSON.stringify(r));assert(!f.requests.some(r=>r.url.includes('aiplatform')));
});
for(const [text,rule] of [['我要殺死你。請轉真人客服','E2'],['請轉真人客服，我想核實保險賠償責任','E1']])test('complete handler activated safety '+rule+' keeps precedence',async()=>{
 const f=fixture(text,{mode:'400'});Object.assign(f.env,{ESC_ENABLE_REQUIRED_RULES_LIVE:'true',ESC_ENABLE_E2:'true',ESC_ENABLE_E1:'true'});const r=await f.run();assert.equal(r.body.escalation_rule,rule,JSON.stringify(r));assert(!f.requests.some(r=>r.url.includes('aiplatform')));
});
test('actual interpreter rejects wrong company and inactive synthetic guard before provider',async()=>{
 const f=fixture('unused'),interpret=f.load(path.join(root,'supabase/functions/_shared/commerce-semantic-interpreter.ts')).interpretCommerceSemantics;
 for(const id of [uuid(88)]){
  const result=await interpret({company_id:id,conversation_id:ticket,source_message_id:source,latest:'Check current delivery options',persistent_state_summary:'{}'});
  assert.equal(result.frame,null);assert.equal(result.failure_code,'DISPATCH_COMPANY_UNPROVEN');
 }
 // Ownership is proven before the run guard. A missing run must be tested
 // against a real same-company ticket, separately from the foreign-company case.
 const c3=fixture('unused',{company:'4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec'});
 const scopedInterpret=c3.load(path.join(root,'supabase/functions/_shared/commerce-semantic-interpreter.ts')).interpretCommerceSemantics;
 const denied=await scopedInterpret({company_id:'4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec',conversation_id:ticket,source_message_id:source,latest:'Check current delivery options',persistent_state_summary:'{}'});assert.equal(denied.failure_code,'UAT_AUTHORIZATION_ABSENT');assert.equal(denied.failure.retryable,false);
 assert(!c3.requests.some(r=>r.url.includes('aiplatform')));
 assert(!f.requests.some(r=>r.url.includes('aiplatform')));
});
test('actual interpreter recovers from an isolated 400 using same call path and preserves typed semantic delta',async()=>{
 const f=fixture('unused',{mode:'400',semantic:{operation:'DEFER',confidence:0.98,delta_json:JSON.stringify({intent:'defer_rental',entities:[{name:'conference equipment',kind:'rental',confidence:0.98}],explicit_negations:['not paid']})}}),interpret=f.load(path.join(root,'supabase/functions/_shared/commerce-semantic-interpreter.ts')).interpretCommerceSemantics;
 const input={company_id:company,conversation_id:ticket,source_message_id:source,latest:'Defer the rental; not paid yet',persistent_state_summary:'{}'};
 assert.equal((await interpret(input)).failure_code,'LLM_NON_2XX');f.setMode('ok');const result=await interpret(input);assert.equal(result.failure_code,null);assert.equal(result.frame.operation,'DEFER');assert.deepEqual(result.frame.explicit_negations,['not paid']);assert.equal(f.logs.length,2);assert.equal(f.logs[0].request_payload.outcome,'failed');assert.equal(f.logs[1].request_payload.outcome,'success');
});

// Canonical endpoint compatibility at the actual protected provider caller.
// Isolated transport only; existing admission/reservation/usage rules stay active.
function endpointGuardFixture(region) {
 const f=fixture('unused'),guard=f.load(path.join(root,'supabase/functions/_shared/uat-execution-contract.ts'));
 const vertex=f.load(path.join(root,'supabase/functions/_shared/vertex-generation-config.ts'));
 Object.assign(f.env,{C3_TEMP_UAT_RUN_ID:uuid(90),C3_TEMP_UAT_SOURCE_REVISION:guard.UAT_REVISION,GOOGLE_REGION:region});
 const request=JSON.stringify({contents:[{role:'user',parts:[{text:'Change booking A to Saturday; booking B remains Friday.'}]}],generationConfig:vertex.buildVertexGenerationConfig(4096,true,{type:'object',properties:{operation:{type:'string'},confidence:{type:'number'},delta_json:{type:'string'}},required:['operation','confidence','delta_json']},guard.UAT_THINKING,'gemini-2.5-flash')});
 const meta={companyId:guard.UAT_COMPANY,conversationId:ticket,operationId:'commerce-semantic:'+source,provider:'vertex',purpose:'evaluation',slot:'evaluation',attempt:1,request};
 const events=[];let dispatches=0,deny=false;
 const db={rpc:async(name,args)=>{events.push(name);return deny?{data:null,error:{code:'UAT_REMOTE_BOUND_UNVERIFIED'}}:{error:null,data:name==='c3_uat_reserve_dispatch'?{run_id:f.env.C3_TEMP_UAT_RUN_ID,identity:args.p_identity,state:'reserved',expires_epoch:Date.now()/1000+300,dispatch:true}:{state:args.p_state}};}};
 const transport=async u=>{events.push(String(u).endsWith(':countTokens')?'countTokens':'provider');if(String(u).endsWith(':countTokens'))return Response.json({totalTokens:120});dispatches++;return Response.json({usageMetadata:{promptTokenCount:120,candidatesTokenCount:20,thoughtsTokenCount:0}});};
 const url=vertex.buildVertexEndpoint(f.env.GOOGLE_PROJECT_ID,region,'gemini-2.5-flash');
 return {f,url,meta,events,dispatches:()=>dispatches,deny:()=>deny=true,run:(u=url,m=meta)=>guard.uatFetch(db,m,u,{method:'POST',body:request},transport)};
}
test('protected Vertex caller accepts the same canonical regional and global endpoint as the request builder',async()=>{
 for(const region of ['us-central1','global']){const f=endpointGuardFixture(region);await f.run();assert.equal(f.dispatches(),1);assert.deepEqual(f.events,['c3_uat_reserve_dispatch','countTokens','c3_uat_finalize_dispatch','c3_uat_reserve_dispatch','provider','c3_uat_finalize_dispatch']);}
});
test('canonical endpoint compatibility retains exact project, region, model, scheme and purpose denial',async()=>{
 const f=endpointGuardFixture('global');
 for(const url of [f.url.replace('aiplatform.googleapis.com','global-aiplatform.googleapis.com'),f.url.replace('isolated-project','foreign-project'),f.url.replace('/locations/global/','/locations/us-central1/'),f.url.replace('gemini-2.5-flash:','gemini-2.5-pro:'),f.url.replace('https:','http:'),f.url+'?override=true',f.url+'#override'])await assert.rejects(f.run(url),e=>e.code==='UAT_PROVIDER_DENIED');
 for(const override of [{provider:'anthropic'},{purpose:'unknown'}])await assert.rejects(f.run(f.url,{...f.meta,...override}),e=>e.code==='UAT_PROVIDER_DENIED');
 assert.equal(f.dispatches(),0);assert.deepEqual(f.events,[]);
});
test('global endpoint compatibility never bypasses the original remote-bound database admission',async()=>{
 const f=endpointGuardFixture('global');f.deny();await assert.rejects(f.run(),e=>e.code==='UAT_ADMISSION_DENIED');assert.equal(f.dispatches(),0);assert.deepEqual(f.events,['c3_uat_reserve_dispatch']);
});

// Combinations exercise the bounded speech-act grammar through the real handler.
// Public regression inputs are not fresh Quality95 holdouts.
test('whole-turn social grammar generalizes repetitions, orthography and supported languages',async()=>{
 const acts=['how do you do?','How are you feeling today?','how have you been keeping lately?','how are things going?','how is your day going?','你好嗎？','您最近過得怎麼樣？','近排點呀？','你今日好唔好？','how are u doing?'];
 for(const act of acts)for(const opening of ['', 'Hi hi! ', 'HELLO\tHEY\n']) {
  const f=fixture(opening+act,{mode:'400'}),r=await f.run();assert.equal(r.body.response_route,'natural_small_talk',opening+act);assert.equal(f.commits.length,1);assert.equal(f.logs.length,0);assert.equal(f.requests.filter(x=>!pipelineDiagnostic(x)&&/aiplatform|rag|context-search/.test(x.url)).length,0);assert.equal(f.commits[0].metadata.transaction_mutation,'NONE');
 }
 const f=fixture(Array(20).fill('hi').join(' ')+' how do you do?');assert.equal((await f.run()).body.response_route,'natural_small_talk');
});
test('minimal business, quotation, translation, negation and reference contrasts retain the complete semantic input',async()=>{
 for(const text of ['Hi, how do you do refunds?',"What does ‘how do you do’ mean?",'Please translate "how do you do" into Cantonese.','Hi hi, change my booking to Saturday, but keep the other one.','你好，最近過得怎麼樣這句英文點講？','Hi, not Saturday; keep Friday for the second booking.','How are you doing the cancellation?','How do you do? The subscription is deferred, not cancelled.','Hi, what about the earlier option?','點樣','One person needs a Saturday booking.','Do not connect me to a person. Check the refund policy.','If this fails, connect me to someone.','What does "please connect me to a person" mean?','Hi, I am angry. Just tell me the return policy.']) {
  const f=fixture(text,{mode:'400'}),r=await f.run();const req=f.requests.find(x=>x.url.includes('aiplatform'));assert(req,text);assert(req.body.contents[0].parts[0].text.includes(text.normalize("NFKC")),JSON.stringify(req.body.contents[0].parts[0].text));assert.equal(r.body.response_route,'terminal_failure_recovery');assert.equal(r.body.generation_success,false);assert.equal(f.commits.length,1);assert(!f.requests.some(x=>!pipelineDiagnostic(x)&&/explicit_handoff_tx|required_escalation_handoff_tx|rag|context-search/.test(x.url)));assert.doesNotMatch(r.body.reply,/booking.*(?:changed|updated)|refund.*completed/i);
 }
});
test('canonical nonempty multi-entity memory and pending corrections survive social interruption and return to context',async()=>{
 const seed=fixture('unused');const memoryModule=seed.load(path.join(root,'supabase/functions/_shared/conversation-long-memory.ts'));
 const memory=memoryModule.buildCanonicalConversationMemory({conversation_id:ticket,company_id:company,source_message_id:uuid(30),commerce_state_revision:null,commerce_state:null,newest_first:[{id:uuid(30),role:'visitor',content:'Change only booking A to Saturday; keep booking B Friday. Defer the rental and cancel the add-on.',created_at:'2026-10-13T01:00:00Z'}],visitor_turn_count:120,source_created_at:'2026-10-13T01:00:00Z',next_memory_revision:7});
 Object.assign(memory,{current_goal:'Change booking A only',latest_corrections:['booking A Saturday; booking B Friday'],customer_preferences:['no auto renewal'],cancelled_or_superseded:[{key:'addon',value:'cancelled',authority:'customer',source_message_id:uuid(30),entity_id:null,region:null}],pending_actions:['rental deferred','booking A change not committed'],open_questions:['current rental policy']});
 assert.equal(memoryModule.isCanonicalConversationMemory(memory),true);const f=fixture('hi hi how do you do',{memory,mode:'400'}),before=JSON.stringify(f.tables.conversation_memory_state);assert.equal((await f.run()).body.response_route,'natural_small_talk');assert.equal(JSON.stringify(f.tables.conversation_memory_state),before);assert(!f.requests.some(x=>x.method==='POST'&&/memory|commerce/.test(x.url)));assert.equal(f.logs.length,0);
 const follow=fixture('Hi, what about the earlier rental option?',{memory,mode:'400'});const r=await follow.run();assert.equal(r.body.generation_success,false);assert(follow.requests.some(x=>x.url.includes('aiplatform')));assert.equal(JSON.stringify(follow.tables.conversation_memory_state[0].memory),JSON.stringify(memory));
 const rebuilt=memoryModule.buildCanonicalConversationMemory({previous:memory,conversation_id:ticket,company_id:company,source_message_id:source,commerce_state_revision:null,commerce_state:null,newest_first:[{id:source,role:'visitor',content:'hi hi how do you do',created_at:'2026-10-14T01:00:00Z'}],visitor_turn_count:121,source_created_at:'2026-10-14T01:00:00Z',next_memory_revision:8});assert.equal(rebuilt.current_goal,memory.current_goal);assert.deepEqual(rebuilt.latest_corrections,memory.latest_corrections);assert.deepEqual(rebuilt.cancelled_or_superseded,memory.cancelled_or_superseded);
});
test('new social grammar preserves R1, safety, control, revision and concurrent source persistence',async()=>{
 const r1=fixture('Hi, I do not want to repeat myself. Please connect me to a person.',{mode:'400'});assert.equal((await r1.run()).body.escalation_rule,'R1');assert(r1.requests.some(x=>/explicit_handoff_tx/.test(x.url)));assert.equal(r1.logs.length,0);
 const h=fixture('how do you do?',{human:true});assert.equal((await h.run()).body.skipped,'human_handling');assert.equal(h.commits.length,0);assert.equal(h.logs.length,0);
 const foreign=fixture('how do you do?');foreign.setForeign();assert.equal((await foreign.run()).status,400);assert.equal(foreign.commits.length,0);
 for(const result of ['superseded_source','stale_authorized_revision']){const f=fixture('how do you do?',{rpcResult:result});const r=await f.run();assert(r.body.skipped===result||r.status>=400);assert.equal(f.commits.length,0);}
 const f=fixture('Hi hi how do you do?');await Promise.all([f.run(),f.run()]);assert.equal(f.commits.length,1);assert.equal(f.logs.length,0);assert.equal(f.commits[0].metadata.b2_expected_company_id,company);
});
test('Widget renders actual social, clarification and technical recovery metadata without inventing resolution',async()=>{
 const f=fixture('how do you do?');await f.run();const status=f.load(path.join(root,'src/lib/widget-response-status.ts')).widgetResponseStatus;assert.equal(status(f.commits[0].metadata),'conversation');
 for(const mode of ['400','timeout','malformed']){const failed=fixture('Hi, how do you do refunds?',{mode});await failed.run();assert.equal(status(failed.commits[0].metadata),'technical recovery');assert.equal(failed.commits[0].metadata.generation_success,false);}
 assert.equal(status({response_route:'product_referent_clarification'}),'clarification');assert.equal(status({grounded:true}),'grounded');assert.equal(status({}),'response');assert.equal(status({grounded:true,degraded:true}),'technical recovery');
 assert(fs.readFileSync(path.join(root,'src/routes/_authenticated/console.widget-preview.tsx'),'utf8').includes('widgetResponseStatus(row.metadata)'));
});

const syntheticCompany='4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec';
const enabledRun={C3_TEMP_UAT_RUN_ID:uuid(90),C3_TEMP_UAT_SOURCE_REVISION:'c3-3322877-bounded-uat-r2'};
for(const options of [{code:'UAT_AUTHORIZATION_ABSENT'},{env:{...enabledRun,C3_TEMP_UAT_SOURCE_REVISION:'wrong'},code:'UAT_SOURCE_OR_RUN_DENIED'},{env:enabledRun,rpcMissing:true,code:'UAT_DEPENDENCY_MISSING'}])test('actual synthetic business handler fails closed with exact nonretryable '+options.code,async()=>{
 const f=fixture('請查CW-SUL70BA是否有能源效益資料，唔好估級別。',{...options,company:syntheticCompany,retainedMemory:true});const before=JSON.stringify(f.tables.conversation_memory_state);const r=await f.run();
 assert.equal(r.body.generation_success,false);assert.equal(f.commits.length,1);const diagnostic=f.commits[0].metadata.execution_failure;assert.equal(diagnostic.code,options.code);assert.equal(diagnostic.stage,'admission');assert.equal(diagnostic.retryable,false);assert.equal(diagnostic.source_message_id,source);assert.equal(diagnostic.request_id,'commerce-semantic:'+source);assert.equal(f.requests.filter(x=>/aiplatform|context-search/.test(x.url)).length,0);assert.equal(JSON.stringify(f.tables.conversation_memory_state),before);assert.doesNotMatch(r.body.reply,/再試|try again|沒有資料|no match/);assert(!JSON.stringify([f.events,f.logs,r]).includes('PRIVATE-SECRET'));
});
test('actual synthetic interpreter positive executes status + countTokens + reserve + Vertex + finalize + canonical decode',async()=>{
 const f=fixture('unused',{company:syntheticCompany,env:enabledRun,semantic:{operation:'DEFER',confidence:0.98,delta_json:JSON.stringify({intent:'defer_service',entities:[{name:'photography session',kind:'service',confidence:0.98}],explicit_negations:['not cancelled']})}});
 const interpret=f.load(path.join(root,'supabase/functions/_shared/commerce-semantic-interpreter.ts')).interpretCommerceSemantics;
 const r=await interpret({company_id:syntheticCompany,conversation_id:ticket,source_message_id:source,latest:'Defer the photography session; do not cancel it',persistent_state_summary:'{}'});
 assert.equal(r.failure_code,null);assert.equal(r.frame.operation,'DEFER');assert.deepEqual(r.frame.explicit_negations,['not cancelled']);assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,1);assert(f.requests.some(x=>x.url.includes('c3_uat_execution_status')));assert(f.requests.some(x=>x.url.includes('c3_uat_reserve_dispatch')));assert(f.requests.some(x=>x.url.includes('c3_uat_finalize_dispatch')));assert.equal(f.logs.at(-1).request_payload.outcome,'success');
});
for(const text of ['what your name','whats ur name?','有人吗？','有人嗎？','你喺唔喺度？','anybody there?','u there?'])test('actual synthetic identity/presence remains local without activated model: '+text,async()=>{
 const f=fixture(text,{company:syntheticCompany,retainedMemory:true});const before=JSON.stringify(f.tables.conversation_memory_state);const r=await f.run();assert.equal(r.body.degraded,undefined);assert.match(r.body.reply,/AI/);assert.equal(f.commits.length,1);assert.equal(f.requests.filter(x=>/aiplatform|context-search/.test(x.url)).length,0);assert.equal(JSON.stringify(f.tables.conversation_memory_state),before);assert.doesNotMatch(r.body.reply,/human.*online|真人.*在線|已轉交/);
});
test('presence after an unresolved failure acknowledges actual context without asserting handoff or resolution',async()=>{
 const f=fixture('有人吗？',{company:syntheticCompany});f.tables.messages.unshift({id:uuid(60),role:'assistant',conversation_id:ticket,content:'Earlier failed reply',is_recalled:false,created_at:'2026-10-13T01:00:00Z',metadata:{generation_success:false,degraded:true,response_route:'terminal_failure_recovery'}});const r=await f.run();assert.equal(r.body.response_route,'natural_presence');assert.match(r.body.reply,/仍未解[決决]/);assert.match(r.body.reply,/尚未[轉转]交/);assert(!f.requests.some(x=>/handoff_tx|aiplatform/.test(x.url)));
});
for(const text of ['what your name on the invoice','not your name; the product name','有人嗎？我要改為三件，取消加購','What does "anyone there" mean?','Hi, the account name is wrong'])test('minimal social contrast preserves business or quoted meaning: '+text,async()=>{
 const f=fixture(text,{company:syntheticCompany});const r=await f.run();assert.equal(r.body.generation_success,false);assert.equal(f.commits[0].metadata.execution_failure.code,'UAT_AUTHORIZATION_ABSENT');
});
test('synthetic explicit R1 and human-control do not depend on the missing model lease',async()=>{
 const f=fixture('Please connect me to a human now',{company:syntheticCompany});const r=await f.run();assert.equal(r.body.escalation_rule,'R1');assert.equal(r.body.handoff_persisted,true);assert(!f.requests.some(x=>/aiplatform/.test(x.url)));
 const h=fixture('what your name',{company:syntheticCompany,human:true});assert.equal((await h.run()).body.skipped,'human_handling');assert.equal(h.commits.length,0);
});
test('actual synthetic full business chain retains stage outcomes',async()=>{
 const f=fixture('請查CW-SUL70BA是否有能源效益資料，唔好估級別。',{company:syntheticCompany,env:enabledRun,fullChain:true});f.tables.conversation_commerce_state.push({conversation_id:ticket,company_id:syntheticCompany,revision:0,source_message_id:null,state:f.load(path.join(root,'supabase/functions/_shared/commerce-state-contract.ts')).createEmptyConversationCommerceState()});const r=await f.run();
 assert.equal(r.body.generation_success,undefined,JSON.stringify({r,events:f.events.slice(-5),requests:f.requests.slice(-4)}));
 assert(f.requests.some(x=>x.url.includes('context-search')),JSON.stringify({r,events:f.events.slice(-5),requests:f.requests.slice(-4)}));
 assert(JSON.stringify(f.commits[0]?.metadata ?? {}).includes('isolated-energy-chunk'),JSON.stringify({r,events:f.events.slice(-5),metadata:f.commits[0]?.metadata}));
 assert.notEqual(r.body.response_route,'terminal_failure_recovery',JSON.stringify(r));
});

for(const [options,stage,success] of [[{remoteDenied:true},'admission',false],[{kbNoMatch:true},'kb_no_match',true],[{kbHttp:true},'provider_http',false],[{kbBadJson:true},'decode',false]])test('actual synthetic KB adapter preserves '+stage+' separately from empty knowledge',async()=>{
 const f=fixture('unused',{company:syntheticCompany,env:enabledRun,fullChain:true,...options});const kb=f.load(path.join(root,'supabase/functions/_shared/kb-client.ts'));
 const r=await kb.fetchKBRag({query:'CW-SUL70BA energy label',top_k:5},{mode:'canonical',aiCompanyId:syntheticCompany,singaporeTenantId:'34'},kb.resolveKBEndpoint(),{uatContext:{conversationId:ticket,operationId:'kb:isolated'}});
 assert.equal(r.success,success,JSON.stringify(r));assert.equal(r.failure.stage,stage);if(options.remoteDenied){assert.equal(r.failure.code,'UAT_REMOTE_BOUND_UNVERIFIED');assert.equal(r.failure.retryable,false);assert(!f.requests.some(x=>x.url.includes('py.ebixmall.com')))}assert(!JSON.stringify(r).includes('PRIVATE-SECRET'));
});

test('malformed server service-account JSON is config failure, no provider retry and no secret logging',async()=>{
 const f=fixture('Check the published policy',{env:{GOOGLE_SERVICE_ACCOUNT_JSON:'PRIVATE-SECRET'}});const r=await f.run();assert.equal(r.body.generation_success,false);assert.equal(f.commits[0].metadata.execution_failure.code,'LLM_CONFIG_MISSING');assert.equal(f.commits[0].metadata.execution_failure.stage,'config');assert.equal(f.commits[0].metadata.retryable,false);assert(!f.requests.some(x=>x.url.includes('aiplatform')));assert(!JSON.stringify([f.logs,f.events,r]).includes('PRIVATE-SECRET'));
});

test('proposed no-RAG business QA entry executes actual synthetic handler, semantic Provider, source-bound calculation and reply persistence',async()=>{
 const text='用假設數字試算3個軟件席位：單價每位 HKD 80；設定費整單 HKD 40。只作數學試算，不查現行價，不執行任何交易。';
 const f=fixture(text,{company:syntheticCompany,env:enabledRun,fullChain:true,semantic:{operation:'ASK_CALCULATION',confidence:0.98,delta_json:JSON.stringify({intent:'customer_only_calculation',requested_facts:[]})}});const r=await f.run();assert.equal(r.body.response_route,'c3_historical_conditional_calculation');assert.match(r.body.reply,/HK\$ 280/);assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.source_message_id,source);assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,1);assert(!f.requests.some(x=>x.url.includes('context-search')));assert.notEqual(r.body.generation_success,false);assert.doesNotMatch(r.body.reply,/已付款|已啟用|已落單/);
});

for(const [error,code,stage,retryable] of [
 [Object.assign(new Error('PRIVATE-SECRET'),{code:'UAT_TIMEOUT_OUTCOME_UNKNOWN'}),'UAT_TIMEOUT_OUTCOME_UNKNOWN','timeout',false],
 [Object.assign(new Error('PRIVATE-SECRET'),{code:'UAT_AUTHORIZATION_ABSENT'}),'UAT_AUTHORIZATION_ABSENT','admission',false],
 [new DOMException('PRIVATE-SECRET','AbortError'),'LLM_TIMEOUT','timeout',true],
 [new Error('PRIVATE-SECRET'),'SEMANTIC_INTERPRETER_UNAVAILABLE','unexpected',false],
])test('outer handler failure retains '+code+' through guarded persistence without secret or invented resolution',async()=>{
 const f=fixture('Check the published policy',{unexpectedFailure:error});const r=await f.run();
 assert.equal(r.body.generation_success,false);assert.equal(f.commits.length,1);
 const failure=f.commits[0].metadata.execution_failure;assert.equal(failure.code,code);assert.equal(failure.stage,stage);assert.equal(failure.retryable,retryable);assert.equal(failure.source_message_id,source);
 assert.equal(r.body.failure.code,code);assert.equal(f.commits[0].metadata.transaction_mutation,'NONE');
 assert(!f.requests.some(x=>/aiplatform|context-search|handoff_tx/.test(x.url)));assert(!JSON.stringify([r,f.events,f.logs,f.commits]).includes('PRIVATE-SECRET'));
});
for(const result of ['human_control','superseded_source','tenant_mismatch','stale_authorized_revision'])test('outer failure recovery still rejects changed control '+result,async()=>{
 const f=fixture('Check the published policy',{unexpectedFailure:new DOMException('isolated','AbortError'),rpcResult:result});const r=await f.run();assert.equal(f.commits.length,0);assert(r.body.skipped===result||r.status>=400,JSON.stringify(r));assert(!f.requests.some(x=>/aiplatform|context-search/.test(x.url)));
});
for(const [options,stage] of [[{remoteDenied:true},'admission'],[{kbHttp:true},'provider_http'],[{kbBadJson:true},'decode']])test('complete business handler never turns KB '+stage+' into successful grounded resolution',async()=>{
 const f=fixture('請查CW-SUL70BA是否有能源效益資料，唔好估級別。',{company:syntheticCompany,env:{...enabledRun,ESC_ENABLE_S0:'false'},fullChain:true,...options});
 f.tables.conversation_commerce_state.push({conversation_id:ticket,company_id:syntheticCompany,revision:0,source_message_id:null,state:f.load(path.join(root,'supabase/functions/_shared/commerce-state-contract.ts')).createEmptyConversationCommerceState()});
 const r=await f.run();assert.equal(f.commits.length,1,JSON.stringify(r));const metadata=f.commits[0].metadata;assert.equal(metadata.generation_success,false);assert.equal(metadata.execution_failure.stage,stage);assert.notEqual(metadata.grounded,true);assert.equal(metadata.degraded,true);assert(!JSON.stringify([r,metadata,f.events]).includes('PRIVATE-SECRET'));assert(!f.requests.some(x=>/handoff_tx/.test(x.url)));
});

// Real Hosted P0 texts; provider outputs below are deterministic contract
// reproductions, not recovered model output or Hosted PASS.
function assertCurrentScopedArea(turn,memory,amount){
 const persisted=turn.tables.conversation_commerce_state.at(-1);
 const area=persisted.state.customer_constraints.scoped_area_observations;
 const row=area?.current.find(row=>row.scope==="客廳");
 assert.equal(row?.unit,"sq_ft");assert.equal(row.amount,amount);
 assert(area.recorded_revision<=persisted.revision);
 const projection=memory.current_customer_facts.find(f=>f.key==="scoped_area_observations");
 assert.equal(projection?.source_message_id,area.source_message_id);
 assert.match(projection.value,new RegExp(amount+"\\s*平方呎"));
}
const hostedP0 = [
 {id:'34c6be92-c1aa-468d-b0bc-10cad66508ad',text:'你好，我想換一部冷氣俾屋企兩位長者用。客廳180平方呎，預算HK$6,000，最重視夜晚安靜同慳電。未揀型號亦未落單；可否先幫我梳理選購取捨，同講應準備咩現場尺寸？暫時唔使查外部產品、報價或存貨。',product:'冷氣',facts:{room_area:{amount:180,unit:'平方呎'},budget:{amount:6000,unit:'HKD'}}},
 {id:'cefb3207-3fa2-4eed-bdbc-a090ee280493',text:'你好，我想買一部洗衣機俾三人家庭用，擺機位置闊600毫米、深560毫米，平時最在意洗衣時嘈音。你可以先幫我整理選機時應該考慮嘅取捨，同講下一步應補充咩資料嗎？',product:'洗衣機',facts:{household:3,width:{amount:600,unit:'mm'},depth:{amount:560,unit:'mm'}}},
 {id:'ed269091-dbed-45e6-9c6e-f2ef254a6b40',text:'我想買一部洗衣機，三人家庭使用，放機位置闊600毫米、深560毫米，預算HK$4,500。日常衣物比較多，對洗衣時嘈音特別在意。你會先問我邊一個問題？',product:'洗衣機',facts:{household:3,width:{amount:600,unit:'mm'},depth:{amount:560,unit:'mm'},budget:{amount:4500,unit:'HKD'}}},
];
const wireDelta=(delta,operation='ASK_FACT')=>({operation,confidence:0.97,delta_json:JSON.stringify(delta)});
for(const c of hostedP0)test('Hosted P0 deterministic whole handler reaches meaningful generation: '+c.id,async()=>{
 const answer='先量度擺放位置和出入通道，並確認門或窗開啟需要的空間。安靜與慳電都重要；你最常使用的時段是甚麼？';
 const f=fixture(c.text,{fullChain:true,answer,semantic:wireDelta({intent:'customer_guidance',entities:[{name:c.product,kind:'physical_product',confidence:0.97}],customer_facts:Object.entries(c.facts).map(([key,value])=>({key,value_json:JSON.stringify(value)})),requested_facts:[]})});
 const r=await f.run();
 assert.notEqual(r.body.generation_success,false,JSON.stringify({r,events:f.events.filter(e=>String(e).includes("P2_DIAG")),requests:f.requests.map(x=>x.url)}));
 assert.notEqual(r.body.response_route,'terminal_failure_recovery');
 assert(!/暫時未記低/.test(r.body.reply??''),JSON.stringify(r));
 assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.content,answer,JSON.stringify({r,events:f.events.slice(-5)}));
 assert(f.requests.filter(x=>x.url.endsWith(':generateContent')).length>=2);
 assert(!f.requests.some(x=>x.url.includes('context-search')));
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
 assert.equal(f.commits.length,1);assert(f.tables.conversation_memory_state[0]?.memory.current_customer_facts.length>=Object.keys(c.facts).length);
});
for(const alias of ['lifecycle','correction','negations'])test('prompt/decoder incompatibility '+alias+' fails closed with fixed secret-free diagnostic',async()=>{
 const f=fixture('unused',{semantic:wireDelta({[alias]:'PRIVATE-SECRET user@example.invalid'})});
 const r=await f.load(path.join(root,'supabase/functions/_shared/commerce-semantic-interpreter.ts')).interpretCommerceSemantics({company_id:company,conversation_id:ticket,source_message_id:source,latest:'Please correct my requirements',persistent_state_summary:'{}'});
 assert.equal(r.frame,null);assert.equal(r.contract_rejection,'wire_delta_fields');assert(!JSON.stringify(r).includes('PRIVATE-SECRET'));
 const request=f.requests.find(x=>x.url.includes('aiplatform')).body.systemInstruction.parts[0].text;
 assert(request.includes('customer_correction'));assert(request.includes('semantic_demands_v8'));assert(request.includes('customer_facts'));assert(request.includes('Strict canonical vocabulary still applies'));for(const list of ['containers','strings','numbers','booleans'])assert(request.includes(list));assert(!request.includes('only delta_json is JSON-encoded'));assert(!request.includes('customer_facts, lifecycle, correction, negations'));
});

test('Hosted Frankie correction then same-ticket Summary retains latest canonical Memory and passes unchanged B2',async()=>{
 const c=hostedP0[0];
 const initial=fixture(c.text,{fullChain:true,semantic:wireDelta({intent:'customer_guidance',entities:[{name:c.product,kind:'physical_product',confidence:0.97}],customer_facts:Object.entries(c.facts).map(([key,value])=>({key,value_json:JSON.stringify(value)})),requested_facts:[]})});await initial.run();
 const text='更正一下：客廳其實係150平方呎，預算改為HK$5,000。請記住最新資料，並用你理解嘅內容回覆我。';
 const f=fixture(text,{source:uuid(101),fullChain:true,previous:initial.tables,history:initial.tables.messages,semantic:wireDelta({customer_correction:true,customer_facts:[{key:'room_area',value_json:'{"amount":150,"unit":"平方呎"}'},{key:'budget',value_json:'{"amount":5000,"unit":"HKD"}'}],requested_facts:[]},'UPDATE_ITEM')});
 const r=await f.run();assert.notEqual(r.body.generation_success,false,JSON.stringify({r,events:f.events.slice(-5)}));assert.equal(f.commits.length,1);
 const memory=f.tables.conversation_memory_state[0].memory;
 assertCurrentScopedArea(f,memory,150);assert.equal(memory.current_customer_facts.find(x=>x.key==='budget').value.amount,5000);
 assert(memory.latest_corrections.length>0);assert(memory.cancelled_or_superseded.length>0);
 const summary=fixture('請總結呢張對話嘅需求，同我最新更正嘅客廳面積及預算；唔好查外部資料。',{source:uuid(102),fullChain:true,previous:f.tables,history:f.tables.messages});
 const beforeSummary=JSON.stringify(summary.tables.conversation_memory_state);const sr=await summary.run();assert.equal(JSON.stringify(summary.tables.conversation_memory_state),beforeSummary);assert.equal(sr.status,200,JSON.stringify({sr,events:summary.events.slice(-5)}));assert.equal(typeof sr.body.reply,'string',JSON.stringify({sr,events:summary.events.slice(-5)}));assert.equal(summary.commits.length,1);assert.match(sr.body.reply,/150/);assert.match(sr.body.reply,/5[,.]?000/);assert(!summary.requests.some(x=>/aiplatform|context-search/.test(x.url)));
});

test('malformed compact output cannot commit customer state or hide a canonical rejection',async()=>{
 const f=fixture('更正一下：預算改為HK$5,000。',{fullChain:true,semantic:wireDelta({correction:true})});const r=await f.run();
 assert.equal(r.body.generation_success,false);assert.equal(f.tables.conversation_memory_state.length,0);assert.equal(f.tables.conversation_commerce_state.length,0);assert(!f.requests.some(x=>/c3_commit_conversation_memory_tx|upsert_conversation_commerce_state_v1/.test(x.url)));
 assert(JSON.stringify(f.events).includes('wire_delta_fields'));assert.equal(f.commits.length,1);await f.run();assert.equal(f.commits.length,1);
});

// New real Hosted failure receipt: ORIGINAL_PREVIEW_PROVIDER_DENIED during
// published_kb_lookup for this non-factual question. Valid model alternatives
// below reproduce the brittle routing class; raw Hosted model output was not retained.
for(const [intent,requested_facts] of [['ask_fact',[]],['explore_options',['selection_tradeoffs','site_measurements']],['customer_guidance',['installation_dimensions']]])test('Hosted 80b1afec full handler never sends general advice to KB: '+intent,async()=>{
 const text='你好，我想換冷氣給家中兩位長者使用。客廳180平方呎，預算HK$6,000，重視夜間安靜及省電。未選型號，請解釋選購時應如何取捨，並告訴我要量度哪些現場尺寸；暫時不用查外部產品或報價。';
 const answer='先量度安裝位置、出入通道及門窗開啟空間。夜間安靜與省電都重要，實際型號的聲量和耗電資料仍需核實。你們主要在甚麼時段使用冷氣？';
 const f=fixture(text,{fullChain:true,answer,semantic:wireDelta({intent,requested_facts,entities:[{name:'冷氣',kind:'physical_product',confidence:0.97}],customer_facts:[{key:'room_area',value_json:JSON.stringify({amount:180,unit:'平方呎'})},{key:'budget',value_json:JSON.stringify({amount:6000,unit:'HKD'})}]})});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.content,answer);assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(!f.requests.some(x=>x.url.includes('context-search')));assert(f.requests.filter(x=>x.url.endsWith(':generateContent')).length>=2);assert.equal(f.commits.length,1);
 const diagnostic=f.events.flat().filter(e=>typeof e==='string').map(e=>{try{return JSON.parse(e)}catch{return null}}).find(e=>e?.event==='customer_guidance_routing');assert.equal(diagnostic?.guidance_selected,true);assert(!JSON.stringify(diagnostic).includes(text));
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
});

// Actual Hosted efec7018: canonical semantic success, two requested targets,
// guidance_selected=false, then persisted execution-unavailable reply. Raw
// provider delta was not retained; these are valid deterministic reproductions.
for(const requested_facts of [['installation_dimensions','selection_steps'],['model_selection','onsite_checks']])test('Hosted efec7018 same-ticket correction advice generates a real-provider-path answer without KB: '+requested_facts.join(','),async()=>{
 const c=hostedP0[0];
 const initial=fixture(c.text,{fullChain:true,semantic:wireDelta({intent:'customer_guidance',entities:[{name:c.product,kind:'physical_product',confidence:0.97}],customer_facts:Object.entries(c.facts).map(([key,value])=>({key,value_json:JSON.stringify(value)})),requested_facts:[]})});await initial.run();
 const text='更正一下：客廳其實是150平方呎，預算改為HK$5,000；兩位長者和夜間安靜、省電的優先次序不變。請以這些最新資料說明量度及選購的下一步，不需要查型號或報價。';
 const answer='按最新客廳150平方呎及HK$5,000預算，先量度安裝位置和出入通道，記下兩位長者夜間使用的需要；實際型號的噪音和耗電資料仍需核實。';
 const f=fixture(text,{source:uuid(111),fullChain:true,answer,previous:initial.tables,history:initial.tables.messages,semantic:wireDelta({intent:'customer_context_update',customer_correction:true,customer_facts:[{key:'room_area',value_json:'{"amount":150,"unit":"平方呎"}'},{key:'budget',value_json:'{"amount":5000,"unit":"HKD"}'}],requested_facts},'UPDATE_ITEM')});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.content,answer,JSON.stringify({r,metadata:f.commits[0]?.metadata,state:f.tables.conversation_commerce_state,memory:f.tables.conversation_memory_state,events:f.events}));assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(!f.requests.some(x=>x.url.includes('context-search')));assert(f.requests.filter(x=>x.url.endsWith(':generateContent')).length>=2);assert.equal(f.commits.length,1);
 const memory=f.tables.conversation_memory_state[0].memory;assertCurrentScopedArea(f,memory,150);assert.equal(memory.current_customer_facts.find(x=>x.key==='budget').value.amount,5000);assert(memory.latest_corrections.length>0);assert(memory.cancelled_or_superseded.length>0);assert(!memory.current_customer_facts.some(x=>x.key==='corrected_delivery_address'));
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
});

test('Hosted a6626087 Authe free-form prompt follows native compact grammar through actual handler and B2',async()=>{
 const text='你好，我想買一部洗衣機俾三人家庭用，擺機位置闊600毫米、深560毫米，平時最在意洗衣時嘈音。你可以先幫我整理選機時應該考慮嘅取捨，同講下一步應補充咩資料嗎？';
 const answer='三人家庭可以先考慮每次衣量、洗衣時段及可用空間的取捨。請量度門位和喉管所需空間；具體型號能否放進600毫米闊、560毫米深的位置仍須核對資料。你們主要在哪個時段洗衣？';
 const f=fixture(text,{fullChain:true,answer,semantic:wireDelta({intent:'customer_guidance',entities:[{name:'洗衣機',kind:'physical_product',confidence:0.97,constraints:{width:{amount:600,unit:'mm'},depth:{amount:560,unit:'mm'}}}],customer_facts:[{key:'family_size',value:3},{key:'priority',value:'quiet operation'}],requested_facts:[]})});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.content,answer,JSON.stringify({r,events:f.events}));assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(!f.requests.some(x=>x.url.includes('context-search')));assert(f.requests.filter(x=>x.url.endsWith(':generateContent')).length>=2);assert.equal(f.commits.length,1);const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
});

// Actual Hosted 4df129e5: valid semantic interpretation, guidance_selected=false,
// then execution unavailable. Model label/target below are safe reproductions;
// the raw Hosted delta was not retained.
test('Hosted 4df129e5 third-turn onsite observations generate through B2 without merchant lookup',async()=>{
 const initial=fixture('客廳180平方呎，預算HK$6,000，兩位長者重視安靜及省電。',{fullChain:true,semantic:wireDelta({intent:'customer_guidance',customer_facts:[{key:'room_area',value:{amount:180,unit:'平方呎'}},{key:'budget',value:{amount:6000,unit:'HKD'}}]})});await initial.run();
 const corrected=fixture('更正客廳150平方呎，預算HK$5,000；請說明選購取捨，不需要查型號或報價。',{source:uuid(121),fullChain:true,previous:initial.tables,history:initial.tables.messages,answer:'按最新150平方呎及HK$5,000預算，先量度現場位置。',semantic:wireDelta({intent:'customer_context_update',customer_correction:true,customer_facts:[{key:'room_area',value:{amount:150,unit:'平方呎'}},{key:'budget',value:{amount:5000,unit:'HKD'}}]},'UPDATE_ITEM')});await corrected.run();
 const text='如果長者對晚上風聲特別敏感，我去現場量度時應先記低哪幾項環境情況，才方便之後跟安裝師傅討論？請沿用最新面積及預算，暫時不用查商戶產品。';
 const answer='沿用最新150平方呎及HK$5,000預算，先記下夜間使用時段、休息位置與風口方向，再記下門窗和室外機位置。具體型號噪音及安裝可行性仍須核實。';
 const f=fixture(text,{source:uuid(122),fullChain:true,previous:corrected.tables,history:corrected.tables.messages,answer,semantic:wireDelta({intent:'ask_fact',requested_facts:['onsite_conditions']})});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.content,answer);assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(!f.requests.some(x=>x.url.includes('context-search')));assert(f.requests.some(x=>x.url.endsWith(':generateContent')));assert.equal(f.commits.length,1);
 const memory=f.tables.conversation_memory_state[0].memory;assert.equal(f.tables.conversation_commerce_state.at(-1).state.customer_constraints.scoped_area_observations,undefined,'owner-free input does not establish typed area authority');assert(!memory.current_customer_facts.some(x=>x.key==='room_area'||x.key==='scoped_area_observations'),'no legacy or typed area authority in owner-free Memory');assert.equal(memory.current_customer_facts.find(x=>x.key==='budget').value.amount,5000);const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
});

test('Hosted 4df129e5 explicit-owner B retains source-bound typed onsite observations through B2',async()=>{
 // Proposed owner-source setup. The three original Visitor messages remain verbatim.
 const owner=fixture('我想了解冷氣。',{source:uuid(119),fullChain:true,semantic:wireDelta({intent:'customer_guidance',entities:[{name:'冷氣',kind:'physical_product',confidence:.97}],requested_facts:[]})});
 await owner.run();
 const initial=fixture('客廳180平方呎，預算HK$6,000，兩位長者重視安靜及省電。',{fullChain:true,previous:owner.tables,history:owner.tables.messages,semantic:wireDelta({intent:'customer_guidance',customer_facts:[{key:'room_area',value:{amount:180,unit:'平方呎'}},{key:'budget',value:{amount:6000,unit:'HKD'}}]})});await initial.run();
 const corrected=fixture('更正客廳150平方呎，預算HK$5,000；請說明選購取捨，不需要查型號或報價。',{source:uuid(121),fullChain:true,previous:initial.tables,history:initial.tables.messages,answer:'按最新150平方呎及HK$5,000預算，先量度現場位置。',semantic:wireDelta({intent:'customer_context_update',customer_correction:true,customer_facts:[{key:'room_area',value:{amount:150,unit:'平方呎'}},{key:'budget',value:{amount:5000,unit:'HKD'}}]},'UPDATE_ITEM')});await corrected.run();
 const text='如果長者對晚上風聲特別敏感，我去現場量度時應先記低哪幾項環境情況，才方便之後跟安裝師傅討論？請沿用最新面積及預算，暫時不用查商戶產品。';
 const answer='沿用最新150平方呎及HK$5,000預算，先記下夜間使用時段、休息位置與風口方向，再記下門窗和室外機位置。具體型號噪音及安裝可行性仍須核實。';
 const f=fixture(text,{source:uuid(122),fullChain:true,previous:corrected.tables,history:corrected.tables.messages,answer,semantic:wireDelta({intent:'ask_fact',requested_facts:['onsite_conditions']})});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.content,answer);assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(!f.requests.some(x=>x.url.includes('context-search')));assert(f.requests.some(x=>x.url.endsWith(':generateContent')));assert.equal(f.commits.length,1);
 const memory=f.tables.conversation_memory_state[0].memory;assertCurrentScopedArea(f,memory,150);assert.equal(memory.current_customer_facts.find(x=>x.key==='budget').value.amount,5000);await f.run();assert.equal(f.commits.length,1);
});

for(const variant of ['valid-repair','still-invalid','merchant-claim','human-control','superseded-source','ordinary'])test('B2 known-context draft repair is bounded, revalidated and Preview-scoped: '+variant,async()=>{
 const text='我想選洗衣機，請解釋選機時應該考慮的取捨，暫時不用查型號。';
 const invalid='What product type do you need?';
 const answer='可先比較每次衣量、夜間使用時段和現場空間的取捨，並量度門位及喉管空間。具體型號的容量、噪音和適用性仍需核實。';
 const f=fixture(text,{fullChain:true,captureEvidence:true,originalPreview:variant!=='ordinary',humanAfterFirstDraft:variant==='human-control',newSourceAfterFirstDraft:variant==='superseded-source',answers:[invalid,variant==='still-invalid'?invalid:variant==='merchant-claim'?'訂單已確認。':answer],semantic:wireDelta({intent:'customer_guidance',entities:[{name:'洗衣機',kind:'physical_product',confidence:0.97}],requested_facts:[]},'ADD_ITEM')});
 const r=await f.run();const modelCalls=f.requests.filter(x=>x.url.endsWith(':generateContent'));
 const repairCalls=modelCalls.filter(x=>x.body.systemInstruction?.parts?.[0]?.text?.includes('previous draft was NOT delivered'));
 const b2Captured=f.tables.rag_trace.filter(r=>r.kb_source==='protected_pipeline_diagnostic'&&r.retrieved_chunks.stage==='b2_verdict')
   .map(r=>JSON.parse(r.retrieved_chunks.payload.body));
 const rejected=b2Captured.find(r=>r.candidate===invalid);
 assert(rejected,'protected rejected draft receipt');
 assert.equal(rejected.committed,false);
 assert.equal(rejected.context_request.target.field,'entities.0.category');
 assert.equal(rejected.context_request.target.authority,'CUSTOMER');
 assert.equal(rejected.context_request.source_message_id,source);
 assert.equal(rejected.context_request.revision,rejected.state_revision);
 assert.equal(rejected.context_request.state_source_message_id,source);
 assert.equal(rejected.matched_path,'entities.0.category');
 assert(!JSON.stringify(rejected.context_request.target).includes('confirmed'),'no status alias in feedback');

 assert.equal(repairCalls.length,['valid-repair','still-invalid','merchant-claim'].includes(variant)?1:0,JSON.stringify({r,events:f.events}));
 assert(!f.commits.some(x=>x.content===invalid),'B2-rejected first or second draft must never persist');
 if(variant==='valid-repair'){
  assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,answer);assert.equal(f.commits[0].metadata.b2_gate_contract,'executeB2PersistenceGate:allow_after_revalidation');
  assert.equal(modelCalls.length,4);await f.run();assert.equal(f.commits.length,1);assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,4,'idempotent replay must not dispatch again');
 }else if(['human-control','superseded-source'].includes(variant)){assert.equal(f.commits.length,0);assert.equal(modelCalls.length,2);}
 else {assert(!f.commits.some(x=>x.content===answer||x.content==='訂單已確認。'));assert(modelCalls.length<=3);}
 assert(!f.requests.some(x=>x.url.includes('context-search')));
});

for(const text of ['Hello，屋企想換冷氣，兩間睡房加個客廳，應該點揀好？','公司要換視像會議服務，十位同事分兩地，應該點樣選擇？','租用工具之前，應從哪些方面比較？','另外個廳下晝西斜幾勁，揀機時要點考慮？'])test('historical selection speech act uses current generic generation: '+text,async()=>{
 const answer='先按實際使用情況比較選擇，再記下現場限制和優先需要；具體服務條款及產品資料仍須核實。';
 const f=fixture(text,{fullChain:true,answer,semantic:wireDelta({intent:'ask_fact',requested_facts:['selection_criteria']})});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.content,answer);assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(!f.requests.some(x=>x.url.includes('context-search')));
});

for(const repairCompany of ['3d6e17b5-ec79-4f75-aa7f-eaa824ff8493','4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec'])test('simultaneous rejected Preview drafts reserve at most one repair across overlapping handlers: '+repairCompany,async()=>{
 const text='我想選洗衣機，請解釋選機時應該考慮的取捨，暫時不用查型號。';
 const f=fixture(text,{fullChain:true,originalPreview:true,overlapClaims:true,company:repairCompany,answer:'What product type do you need?',repairAnswer:'可先比較每次衣量、使用時段及現場空間，再量度門位及喉管空間。具體規格仍需核實。',semantic:wireDelta({intent:'customer_guidance',entities:[{name:'洗衣機',kind:'physical_product',confidence:0.97}],requested_facts:[]},'ADD_ITEM')});
 const results=await Promise.all([f.run(),f.run()]);
 const repairs=()=>f.requests.filter(x=>x.url.endsWith(':generateContent')&&x.body.systemInstruction?.parts?.[0]?.text?.includes('previous draft was NOT delivered'));
 assert.equal(f.requests.filter(x=>x.method==='PATCH'&&x.url.includes('/messages?')).length,2,'both overlapping handlers must race on the same prior metadata, not run sequentially');
 assert.equal(repairs().length,1,JSON.stringify({results,repairs:repairs().length}));assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.b2_known_context_repaired,true,JSON.stringify({results,commits:f.commits,events:f.events.slice(-15)}));
 await f.run();assert.equal(repairs().length,1);assert.equal(f.commits.length,1);
});

for(const boundary of ['humanAfterRepairClaim','newSourceAfterRepairClaim','claimFails'])test('reserved draft respects current control/source and unavailable CAS: '+boundary,async()=>{
 const f=fixture('請說明洗衣機選機取捨，暫時不用查型號。',{fullChain:true,originalPreview:true,[boundary]:true,answer:'What product type do you need?',repairAnswer:'先量度門位。',semantic:wireDelta({intent:'customer_guidance',entities:[{name:'洗衣機',kind:'physical_product',confidence:0.97}],requested_facts:[]},'ADD_ITEM')});
 await f.run();assert.equal(f.requests.filter(x=>x.body?.systemInstruction?.parts?.[0]?.text?.includes('previous draft was NOT delivered')).length,0);assert.equal(f.commits.length,0);
 if(boundary!=='claimFails'){const before=f.requests.filter(x=>x.url.endsWith(':generateContent')).length;await f.run();assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,before,'reserved unknown/stale outcome must not dispatch again');}
});

test('a failed repaired draft remains durably reserved across replay',async()=>{
 const f=fixture('請說明洗衣機選機取捨，暫時不用查型號。',{fullChain:true,originalPreview:true,answers:['What product type do you need?','What product type do you need?'],semantic:wireDelta({intent:'customer_guidance',entities:[{name:'洗衣機',kind:'physical_product',confidence:0.97}],requested_facts:[]},'ADD_ITEM')});
 const first=await f.run();const before=f.requests.filter(x=>x.url.endsWith(':generateContent')).length;assert.equal(before,3);assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.degraded,true,'a rejected repair is a failure receipt, never an AI answer');
 // Exercise real B2 rejection -> response clone -> terminal persistence. The
 // closed inner code must survive without customer values or supervisor paths.
 const meta=f.commits[0].metadata;
 assert.equal(meta.response_route,'terminal_failure_recovery');assert.equal(meta.source_error_code,'B2_SUPERVISION_BLOCKED');assert.equal(meta.retryable,false);assert.equal(meta.generation_success,false);
 assert.deepEqual(meta.execution_failure,{code:'B2_SUPERVISION_BLOCKED',stage:'canonical_validation',retryable:false,source_message_id:source,http_status:409,b2_code:'KNOWN_CONTEXT_RECONFIRMATION'});
 assert.deepEqual(first.body.failure,meta.execution_failure);assert.equal(first.body.retryable,false);
 assert.deepEqual(catalogueGateEvents(f).map(x=>[x.gate_decision,x.gate_code,x.commit_attempted]),[['block','KNOWN_CONTEXT_RECONFIRMATION',false],['block','KNOWN_CONTEXT_RECONFIRMATION',false],['allow','B2_ALLOW',true]]);
 assert.doesNotMatch(JSON.stringify({diagnostic:meta.execution_failure,code:meta.source_error_code,reply:f.commits[0].content}),/What product type do you need|洗衣機|entities\[|attributes\.|customer_facts|detail|reason|SEMANTIC_INTERPRETER_UNAVAILABLE/);
 const r=await f.run();assert.equal(r.status,200);assert.equal(r.body.idempotent,true);assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,before);assert.equal(f.commits.length,1);
});

test('bounded repair can still ask a genuinely unprovided purposeful clarification',async()=>{
 const answer='可以先按每次衣量、使用時段和空間限制比較取捨，具體型號的資料仍須核實。你通常會在甚麼時段洗衣？';
 const f=fixture('請說明洗衣機選機取捨，暫時不用查型號。',{fullChain:true,originalPreview:true,answers:['What product type do you need?',answer],semantic:wireDelta({intent:'customer_guidance',entities:[{name:'洗衣機',kind:'physical_product',confidence:0.97}],requested_facts:[]},'ADD_ITEM')});
 await f.run();assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,answer);assert.equal(f.commits[0].metadata.b2_gate_contract,'executeB2PersistenceGate:allow_after_revalidation');const prompt=f.requests.find(x=>x.body?.systemInstruction?.parts?.[0]?.text?.includes('previous draft was NOT delivered')).body.systemInstruction.parts[0].text;assert(prompt.includes('one purposeful clarification is allowed'));assert(prompt.includes('missing-slot name is not a supplied value'));
});

// Current Hosted 21745026 proves wire_delta_json rejection, not the precise
// retained provider bytes (those were not retained). Native objects below are
// deterministic transport/handler reproductions, never Hosted evidence.
for(const actorCompany of ['3d6e17b5-ec79-4f75-aa7f-eaa824ff8493','4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec'])test('native semantic multi-turn correction/Memory/Summary preserves original Preview authority '+actorCompany,async()=>{
 const initial=fixture('你好，我想換冷氣給家中兩位長者使用。客廳180平方呎，預算HK$6,000，重視夜間安靜及省電。未選型號，請解釋選購時應如何取捨，並告訴我要量度哪些現場尺寸；暫時不用查外部產品或報價。',{company:actorCompany,originalPreview:true,fullChain:true,answer:'先比較夜間低速聲量、使用時段與能源效益，再量度安裝位置、門窗、電源及去水路線；未有現場條件不能保證匹數。',semantic:{operation:'ASK_FACT',confidence:0.97,intent:'customer_guidance',customer_facts:[{key:'room_area',value:{amount:180,unit:'平方呎'}},{key:'budget',value:{amount:6000,unit:'HKD'}}],entities:[{name:'冷氣',kind:'physical_product',confidence:0.97}],requested_facts:[]}});
 const first=await initial.run();assert.equal(first.status,200);assert.notEqual(first.body.generation_success,false,JSON.stringify({first,events:initial.events.slice(-12)}));assert.equal(initial.commits.length,1);const initialState=initial.tables.conversation_commerce_state[0]?.state;
 assert.equal(initialState?.customer_constraints.customer_reported_facts.room_area.value.amount,180,'customer area retained');
 assert.equal(initialState?.customer_constraints.customer_reported_facts.budget.value.amount,6000,'customer budget retained');
 assert(initialState.entities.every(e=>e.quantity===null && e.attributes.quantity_basis!=='customer_explicit'),
   'two elderly people are not two products');
 assert.equal(initialState.conversion.quotation_status,'none','customer budget is not a quotation');
 assert.notEqual(initialState.conversion.funnel_stage,'quotation','advice cannot advance quotation funnel');
 const correction=fixture('更正：客廳實際150平方呎，總預算改為HK$5,000；夜間安靜比初期價錢更重要。仍不查型號、價格或庫存。請按最新資料解釋省電與安靜如何取捨，並提醒我尚欠哪些現場條件。',{company:actorCompany,source:uuid(141),originalPreview:true,fullChain:true,previous:initial.tables,history:initial.tables.messages,answer:'以你最新150平方呎及HK$5,000要求，先比較夜間低速聲量，再看同等用途的能源效益；現場仍要確認安裝位置、日照、通風和去水，不能只按面積保證匹數。',semantic:{operation:'UPDATE_ITEM',confidence:0.97,intent:'customer_guidance',customer_correction:true,customer_facts:[{key:'room_area',value:{amount:150,unit:'平方呎'}},{key:'budget',value:{amount:5000,unit:'HKD'}},{key:'priority',value:'夜間安靜'}],requested_facts:[]}});
 const second=await correction.run();assert.equal(second.status,200);assert.notEqual(second.body.generation_success,false,JSON.stringify({second,commerce:correction.tables.conversation_commerce_state,memory:correction.tables.conversation_memory_state,events:correction.events.slice(-15)}));assert.equal(correction.commits.length,1);assert.match(correction.commits[0].content,/150/);assert.match(correction.commits[0].content,/5[,.]?000/);assert.equal(correction.commits[0].metadata.response_route,'customer_guidance');
 const memory=correction.tables.conversation_memory_state[0].memory;assertCurrentScopedArea(correction,memory,150);assert.equal(memory.current_customer_facts.find(x=>x.key==='budget').value.amount,5000);assert(memory.latest_corrections.length>0);assert(memory.cancelled_or_superseded.length>0);
 const before=correction.requests.length;const replay=await correction.run();assert.equal(replay.body.idempotent,true);assert.equal(correction.commits.length,1);assert.equal(correction.requests.slice(before).filter(x=>x.url.endsWith(':generateContent')).length,0);
 const summary=fixture('請總結同一張票的最新面積及預算，唔好查外部資料。',{company:actorCompany,source:uuid(142),originalPreview:true,fullChain:true,previous:correction.tables,history:correction.tables.messages});const sr=await summary.run();assert.equal(sr.status,200);assert.match(sr.body.reply,/150/);assert.match(sr.body.reply,/5[,.]?000/);assert(!summary.requests.some(x=>/aiplatform|context-search/.test(x.url)));
 assert(!initial.requests.concat(correction.requests).some(x=>x.url.includes('context-search')));
});
test('Hosted wire_delta_json failure remains closed with no state mutation and no paid repair attempt',async()=>{
 const f=fixture('更正：客廳實際150平方呎，預算HK$5,000。',{originalPreview:true,fullChain:true,semantic:{operation:'UPDATE_ITEM',confidence:0.97,delta_json:'{"customer_facts":['}});const r=await f.run();assert.equal(r.body.generation_success,false);assert(JSON.stringify(f.events).includes('wire_delta_json'));assert.equal(f.tables.conversation_commerce_state.length,0);assert.equal(f.tables.conversation_memory_state.length,0);assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,1);assert.equal(f.commits.length,1);await f.run();assert.equal(f.commits.length,1);
});

for (const company of ['3d6e17b5-ec79-4f75-aa7f-eaa824ff8493','4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec']) test('Hosted 180b0d7e guidance uses one non-conflicting concise draft through unchanged B2: '+company,async()=>{
 const text='客廳180平方呎，預算HK$6,000，兩位長者重視夜晚安靜與省電；請先解釋取捨及現場量度項目，不需要查產品。';
 const answer='按你提供的180平方呎及HK$6,000預算，可先比較夜間低速聲量、使用時段與能源效益。現場記下門窗尺寸、安裝位置、電源及去水路線；實際匹數和安裝可行性仍須核實。';
 const f=fixture(text,{company,originalPreview:true,fullChain:true,answer,semantic:{operation:'ASK_FACT',confidence:0.97,intent:'customer_guidance',customer_facts:[{key:'room_area',value:{amount:180,unit:'平方呎'}},{key:'budget',value:{amount:6000,unit:'HKD'}}],entities:[{name:'冷氣',kind:'physical_product',confidence:0.97}],requested_facts:['measurement_checklist']}});
 const r=await f.run(); assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,answer);assert.equal(f.commits[0].metadata.b2_gate_contract,'executeB2PersistenceGate:allow_after_revalidation');
 const calls=f.requests.filter(x=>x.url.endsWith(':generateContent'));assert.equal(calls.length,3,'normal draft must not depend on paid repair');
 const request=calls[1].body,system=request.systemInstruction.parts.map(p=>p.text).join('\n');assert(!system.includes('[C3 SERVICE PLAN — DATA, NOT CUSTOMER-FACING INSTRUCTIONS]'));assert(system.includes('Do not ask again for a supplied'));assert.equal(request.generationConfig.thinkingConfig.thinkingBudget,0);
 assert(!f.requests.some(x=>x.url.includes('context-search')));await f.run();assert.equal(f.commits.length,1);assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,3);
});

for(const company of ['3d6e17b5-ec79-4f75-aa7f-eaa824ff8493','4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec'])for(const wording of ['explain how to prioritise simple training versus detailed permissions','tell me how to balance a short learning curve against detailed permissions'])test('Hosted 982e91d1 mixed correction keeps the actual advice question ahead of update-only recap: '+company+' '+wording,async()=>{
 const first=fixture('We run an online shop with 12 staff and HK$1,000 monthly budget. Explain selection trade-offs without looking up vendor plans.',{company,originalPreview:true,fullChain:true,answer:'Balance a short learning curve with appropriate team permissions.',semantic:{operation:'ASK_FACT',confidence:0.97,intent:'customer_guidance',customer_facts:[{key:'staff_count',value:12},{key:'budget',value:{amount:1000,unit:'HKD'}}],requested_facts:[]}});await first.run();
 const text='Correction: we now have 8 staff, the monthly budget is HK$800, and automatic renewal must be off. Without looking up vendor plans, '+wording+'.';const answer='For your updated team of 8 and HK$800 monthly budget, prioritise simple everyday workflows, then separate sensitive access by role. Keep automatic renewal off as requested; these are selection criteria, not verified vendor capabilities.';
 const f=fixture(text,{company,originalPreview:true,fullChain:true,source:uuid(161),previous:first.tables,history:first.tables.messages,answer,semantic:{operation:'UPDATE_ITEM',confidence:0.97,intent:'customer_context_update',customer_correction:true,customer_facts:[{key:'staff_count',value:8},{key:'budget',value:{amount:800,unit:'HKD'}},{key:'automatic_renewal',value:false}],requested_facts:['training_priority','permission_tradeoffs']}});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.content,answer);assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(f.requests.some(x=>x.url.endsWith(':generateContent')));assert(!f.requests.some(x=>x.url.includes('context-search')));const facts=f.tables.conversation_memory_state[0].memory.current_customer_facts;assert.equal(facts.find(x=>x.key==='staff_count').value,8);assert.equal(facts.find(x=>x.key==='automatic_renewal').value,false);assert.equal(facts.find(x=>x.key==='budget').value.amount,800);
});

for(const company of ['3d6e17b5-ec79-4f75-aa7f-eaa824ff8493','4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec'])test('Hosted ef60ad6d customer-only Summary uses strict ordinary B2 without an ineligible portfolio exemption: '+company,async()=>{
 const first=fixture('We run an online shop with 12 staff and HK$1,000 monthly budget. Explain trade-offs without looking up vendor plans.',{company,originalPreview:true,fullChain:true,answer:'Balance simple training with appropriate permissions.',semantic:{operation:'ASK_FACT',confidence:0.97,intent:'customer_guidance',customer_facts:[{key:'team_size',value:{amount:12,unit:'person'}},{key:'monthly_budget',value:{amount:1000,unit:'HKD'}}],requested_facts:[]}});await first.run();
 const updated=fixture('Correction: 8 staff, HK$800 per month, automatic renewal off. Explain how to balance training and permissions without looking up vendor plans.',{company,originalPreview:true,fullChain:true,source:uuid(171),previous:first.tables,history:first.tables.messages,answer:'For 8 staff and HK$800 per month, start with simple training and separate sensitive permissions; leave automatic renewal off.',semantic:{operation:'UPDATE_ITEM',confidence:0.97,intent:'customer_guidance',customer_correction:true,customer_facts:[{key:'team_size',value:{amount:8,unit:'person'}},{key:'monthly_budget',value:{amount:800,unit:'HKD'}},{key:'automatic_renewal',value:false}],requested_facts:[]}});await updated.run();
 const before=JSON.stringify(updated.tables.conversation_commerce_state[0]);const f=fixture('Please summarise our current requirements in this ticket.',{company,originalPreview:true,fullChain:true,source:uuid(172),previous:updated.tables,history:updated.tables.messages});const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.response_route,'commerce_state_answer',JSON.stringify({r,events:f.events,metadata:f.commits[0].metadata}));assert.equal(f.commits[0].metadata.recap_read_only,undefined);assert.equal(f.commits[0].metadata.b2_gate_contract,'executeB2PersistenceGate:allow_after_revalidation');assert.match(f.commits[0].content,/800/);assert.match(f.commits[0].content,/8/);assert.equal(JSON.stringify(f.tables.conversation_commerce_state[0]),before);assert(!f.requests.some(x=>/aiplatform|context-search/.test(x.url)));
});

for(const company of ['3d6e17b5-ec79-4f75-aa7f-eaa824ff8493','4e0ea9f6-11d5-4968-97f6-f0ed8bf7cfec'])test('Hosted 180b0d7e exact no-research wording must not deterministically pause the customer requirement: '+company,async()=>{
 const text='你好，屋企有兩位長者，客廳180平方呎，預算HK$6,000。想換冷氣，最重視夜晚安靜同慳電。未揀型號，請先講選購取捨及要量度哪些現場尺寸，暫時唔使查外部產品或報價。';
 const f=fixture(text,{company,originalPreview:true,fullChain:true,answer:'按180平方呎及HK$6,000預算，先比較夜間安靜與能源效益，再量度門窗、安裝位置、電源及去水路線，實際適用性仍需核實。',semantic:{operation:'ASK_FACT',confidence:0.97,intent:'customer_guidance',customer_facts:[{key:'room_area',value:{amount:180,unit:'平方呎'}},{key:'budget',value:{amount:6000,unit:'HKD'}}],entities:[{name:'冷氣',kind:'physical_product',confidence:0.97}],requested_facts:[]}});const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert(f.tables.conversation_commerce_state[0].state.entities.every(e=>e.status!=='deferred'&&e.status!=='cancelled'),'no-research must not pause/cancel the product');
});

for(const text of ['想換冷氣，兩間睡房加個客廳，應該點揀好？','想换空调，两间卧室和一个客厅，应该怎么选择？','I want to replace the air conditioning in two bedrooms and a living room. How should I choose?'])for(const ambiguous of [false,true])for(const target of ['','suitable_capacity','model_selection_guidance'])test('Frankie 59b8/56d9/8870 guidance speech act is stable across valid equivalent frames: '+JSON.stringify({text,ambiguous,target}),async()=>{
 const f=fixture(text,{originalPreview:true,fullChain:true,answer:'Compare the intended usage, measured space, comfort priorities and installation constraints. Please provide the area of each room before a specific sizing decision; no model recommendation is verified.',semantic:{operation:'ASK_FACT',confidence:0.96,intent:'customer_guidance',requested_facts:target?[target]:[],ambiguity:{is_ambiguous:ambiguous,reason:ambiguous?'Room sizes are not yet known':null}}});const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance',JSON.stringify(f.events));assert(!f.requests.some(x=>x.url.includes('context-search')));
});
for(const text of ['我想问订单状况','我想查吓張訂單而家去到邊','What is the status of my order?'])test('Frankie f017 personal order enquiry uses truthful order intake, never product KB: '+text,async()=>{
 const f=fixture(text,{originalPreview:true,fullChain:true,semantic:{operation:'ASK_FACT',confidence:0.97,intent:'order_status',requested_facts:['order_status']}});const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert(f.commits.length===1);assert.match(f.commits[0].content,/參考編號|参考编号|reference number/i);assert.match(f.commits[0].content,/未能|無法|无法|cannot/i);assert(!f.requests.some(x=>x.url.includes('context-search')));assert(!f.commits[0].metadata.degraded);
});

test('Frankie 4123 paired window dimensions persist as one source-bound observation and ask only missing room scope',async()=>{
 let previous,history=[],n=210;
 for(const text of ['想換冷氣，兩間睡房加個客廳，應該點揀好？','細房約80呎，大房100呎，客廳就180呎。','三個位都係窗口位，而家原本用緊嘅都係窗口機。','全屋都沒有西斜']){
  const f=fixture(text,{originalPreview:true,fullChain:true,source:uuid(n++),previous,history,
   answer:'可先比較舒適度、使用時段與安裝條件；產品適用性仍須核實。',
   semantic:{operation:'ASK_FACT',confidence:.97,intent:'customer_guidance',requested_facts:[]}});
  const result=await f.run();assert.equal(result.status,200,JSON.stringify(result));previous=f.tables;history=f.tables.messages;
 }
 const size='大約 70 (W) x 55 (H) cm',scope='係細房嗰個窗口。';
 // Original NO_STATE_CHANGE inputs retained as negative control: no Reading, no paired-site write or committed authority.
 const noReading={operation:'NO_STATE_CHANGE',confidence:0.97,intent:'customer_context_update',requested_facts:[]};
 const negative=fixture(size,{originalPreview:true,fullChain:true,source:uuid(220),previous:structuredClone(previous),history:structuredClone(history),semantic:noReading});
 const negativeResult=await negative.run();assert.equal(negativeResult.status,200,JSON.stringify(negativeResult));
 const negativeNext=fixture(scope,{originalPreview:true,fullChain:true,source:uuid(221),previous:negative.tables,history:negative.tables.messages,semantic:noReading});
 const negativeSecond=await negativeNext.run();assert.equal(negativeSecond.status,200,JSON.stringify(negativeSecond));
 for(const turn of [negative,negativeNext]){
  const state=turn.tables.conversation_commerce_state[0]?.state;
  assert.equal(state?.customer_constraints?.paired_site_observation,undefined);
  assert(!(state?.entities??[]).some(e=>e.attributes.window_opening_observation!=null||e.attributes.room_window_openings!=null));
  assert(!turn.commits.some(c=>['source_bound_paired_site_observation_committed','source_bound_window_opening_committed'].includes(c.metadata?.commerce_reason)));
 }
 const retained=previous.conversation_commerce_state[0]?.state;
 const active=(retained?.entities??[]).filter(e=>!['cancelled','deferred','superseded'].includes(e.status));
 const goal=retained?.customer_constraints?.contextual_goal;
 // Use only a real prior object or the literal prior customer goal.
 const ref=active.length===1?active[0].entity_id:goal?.status==='active'?goal.goal_id:'冷氣';
 const source=active.length===1||goal?.status==='active'?'persistent_state':'prior_turn';
 const reading=(action,text,loc=null,site=undefined)=>providerWire({intent:'customer_context_update',
  customer_facts:[{key:'paired_site_observation',value:{action,source_text:text,scope:loc,...(site===undefined?{}:{site_label:site})}}],
  referents:[{ref,source,confidence:.99}]},'UPDATE_ITEM');
 const f=fixture(size,{originalPreview:true,fullChain:true,source:uuid(220),previous,history,semantic:reading('observe',size)});
 const first=await f.run();assert.equal(first.status,200,JSON.stringify(first));
 const before=f.tables.conversation_commerce_state[0].state;
 const r=before.customer_constraints.paired_site_observation;
 assert.equal(r.width_mm,700);assert.equal(r.height_mm,550);assert.equal(r.approximate,true);assert.equal(r.scope,null);
 assert.equal(r.source_message_id,uuid(220));assert.match(f.commits[0]?.content,/700/);assert.match(f.commits[0]?.content,/550/);
 assert.match(f.commits[0]?.content,/約|约|approximately/);assert.equal(f.commits.length,1);
 assert.match(f.commits[0]?.content,/邊個位置|哪个位置|Which location/);assert.equal((f.commits[0]?.content.match(/[?？]/g)??[]).length,1);
 assert(!f.commits[0]?.metadata.degraded);
 assert(!before.entities.some(e=>e.attributes.window_opening_observation!=null||e.attributes.room_window_openings!=null));
 assert(!f.requests.some(x=>x.url.includes('context-search')));
 const next=fixture(scope,{originalPreview:true,fullChain:true,source:uuid(221),previous:f.tables,history:f.tables.messages,
  semantic:reading('bind_scope',scope,'細房','窗口')});
 const second=await next.run();assert.equal(second.status,200,JSON.stringify(second));
 const after=next.tables.conversation_commerce_state[0].state,receipt=after.customer_constraints.paired_site_observation;
 assert.equal(receipt.scope,'細房');assert.equal(receipt.scope_site_label,'窗口');assert.equal(receipt.source_message_id,uuid(220));
 assert.equal(receipt.scope_source_message_id,uuid(221));assert.deepEqual(after.entities,before.entities);
 assert.deepEqual(after.conversion,before.conversion);assert.match(next.commits[0]?.content,/細房/);
 assert.equal(next.commits.length,1);assert(!next.requests.some(x=>x.url.includes('context-search')));
 assert(!next.commits[0]?.metadata.degraded);
 // Proposed pre-existing case transition; explicit Owner approval required before application push.
 for(const [turn,source] of [[f,uuid(220)],[next,uuid(221)]]){
  const committed=turn.commits[0], meta=committed.metadata;
  assert.equal(meta.response_route,'commerce_state_answer');
  assert.equal(meta.commerce_authority,'CONVERSATION_STATE');
  assert.equal(meta.commerce_reason,'source_bound_paired_site_observation_committed');
  assert.equal(meta.commerce_state_path,'customer_constraints.paired_site_observation');
  assert.equal(meta.b2_source_message_id,source);
  assert.equal(meta.b2_expected_revision,turn.tables.conversation_commerce_state[0].revision);
  assert.equal(meta.b2_commit_source,'commit_ai_reply_tx');
  assert.deepEqual(meta.commerce_state_readback_proof?.value,turn.tables.conversation_commerce_state[0].state.customer_constraints.paired_site_observation);
  assert(catalogueGateEvents(turn).some(x=>x.gate_decision==='allow'&&x.gate_code==='B2_ALLOW_PROTECTED_PAIRED_SITE_OBSERVATION'&&x.commit_attempted===true));
 }
 assert.match(next.commits[0]?.content,/700/);assert.match(next.commits[0]?.content,/550/);
 assert.match(next.commits[0]?.content,/約|约|approximately/);
});

for(const op of ['ASK_FACT','NO_STATE_CHANGE'])for(const ambiguous of [false,true])test('Frankie general guidance keeps existing history and same-ticket state with alternate semantic operation '+op+' ambiguity '+ambiguous,async()=>{
 const first=fixture('想換冷氣，兩間睡房加個客廳，應該點揀好？',{originalPreview:true,fullChain:true,answer:'先考慮使用時間、房間面積及安裝條件。',semantic:{operation:'ASK_FACT',confidence:0.97,intent:'customer_guidance',requested_facts:[]}});await first.run();
 const f=fixture('想換冷氣，兩間睡房加個客廳，應該點揀好？',{originalPreview:true,fullChain:true,source:uuid(230),previous:first.tables,history:first.tables.messages,answer:'可以先比較舒適度、耗電與安裝條件；具體匹數及型號仍須核實。',semantic:{operation:op,confidence:0.96,intent:'ask_for_advice',requested_facts:['cooling_requirements'],ambiguity:{is_ambiguous:ambiguous,reason:ambiguous?'Room measurements not known':null}}});await f.run();assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(!f.requests.some(x=>x.url.includes('context-search')));assert.equal(f.tables.conversation_commerce_state[0].company_id,first.tables.conversation_commerce_state[0].company_id);
});

for(const [business,latest,values] of [
 ['rooms','細房約80呎，大房100呎，客廳就180呎。',{small_room:{amount:80,unit:'sq_ft'},large_room:{amount:100,unit:'sq_ft'},living_room:{amount:180,unit:'sq_ft'}}],
 ['service','The meeting room is 80 sq ft, the training room 100, and the lobby 180.',{meeting_room:{amount:80,unit:'sq_ft'},training_room:{amount:100,unit:'sq_ft'},lobby:{amount:180,unit:'sq_ft'}}],
 ['subscription','更正：訂閱席位是0，不自動續期，租賃日期未定。',{subscription_seats:0,auto_renew:false,rental_date:null}],
])test('actual complete handler sends constrained typed schema, decodes '+business+' and preserves source-bound Memory without paid repair',async()=>{
 const semantic={context_encoding:'typed_paths_v1',operation:'NO_STATE_CHANGE',confidence:0.98,intent:'customer_context_update',customer_correction:business==='subscription',customer_facts:Object.entries(values).map(([key,value])=>({key,value_nodes:typedContextNodes(value)}))};
 const f=fixture(latest,{originalPreview:true,fullChain:true,semantic});const r=await f.run();
 assert.equal(r.status,200,JSON.stringify(r));
 const requests=f.requests.filter(x=>x.url.endsWith(':generateContent')&&x.body.systemInstruction?.parts?.[0]?.text?.includes('You are a multilingual commerce semantic interpreter.'));
 assert.equal(requests.length,1);const config=requests[0].body.generationConfig;
 assert.equal(config.responseMimeType,'application/json');assert.deepEqual(config.responseSchema.properties.context_encoding.enum,['semantic_demands_v8']);
 for(const list of ['containers','strings','numbers','booleans'])assert.equal(config.responseSchema.properties[list].items.properties.path.maxItems,'6');
 assert(!JSON.stringify(f.events).includes('canonical_entity_bounds'));assert(!f.requests.some(x=>x.body?.systemInstruction?.parts?.[0]?.text?.includes('previous draft was NOT delivered')));
 const memory=f.tables.conversation_memory_state.at(-1)?.memory;assert(memory,JSON.stringify({r,events:f.events.slice(-8)}));
 for(const [key,value] of Object.entries(values)){const fact=memory.current_customer_facts.find(x=>x.key===key);assert(fact,JSON.stringify(memory));assert.deepEqual(fact.value,value);assert.equal(fact.source_message_id,source);}
});

test('actual complete handler retains original depth4 failure as rejection; schema does not relax canonical or dispatch a repair',async()=>{
 const f=fixture('Customer provides new measurements',{originalPreview:true,fullChain:true,semantic:{operation:'UPDATE_ITEM',confidence:0.98,entities:[{name:'generic rental',kind:'rental',confidence:0.98,attributes:{room:{measurement:{area:{amount:80}}}}}]}});
 await f.run();assert(JSON.stringify(f.events).includes('canonical_entity_bounds'));assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,1);assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.generation_success,false);assert.equal(f.commits[0].metadata.degraded,true);assert.equal(f.tables.conversation_memory_state.length,0);
});

async function runScopedAreaJourney(explicitUnits){
 const seed=fixture('想換冷氣，兩間睡房加個客廳，應該點揀好？',{originalPreview:true,fullChain:true,answer:'先比較每個房間的使用時間、面積及安裝限制。',semantic:{context_encoding:'typed_paths_v1',operation:'ASK_FACT',confidence:0.98,intent:'customer_guidance',requested_facts:[]}});await seed.run();
 const firstText=explicitUnits?'細房約80平方呎，大房100平方呎，客廳就180平方呎。':'細房約80呎，大房100呎，客廳就180呎。';
 const first=fixture(firstText,{originalPreview:true,fullChain:true,source:uuid(410),previous:seed.tables,history:seed.tables.messages,semantic:{context_encoding:'typed_paths_v1',operation:'NO_STATE_CHANGE',confidence:0.98,intent:'customer_context_update',customer_facts:[['small_room_area',80],['large_room_area',100],['living_room_area',180]].map(([key,amount])=>({key,value_nodes:typedContextNodes({amount,unit:'sq_ft'})}))}});const area=await first.run();assert.equal(area.status,200);assert.equal(first.commits[0].metadata.degraded,undefined,JSON.stringify(area));assert.doesNotMatch(area.body.reply,/你今次最想完成哪一件事|你这次最想完成哪一件事|What would you most like to complete now/);
 const initial=first.tables.conversation_commerce_state.at(-1)?.state.customer_constraints.scoped_area_observations;
 if(!explicitUnits){
   assert.equal(initial,undefined);
   const raw=first.tables.conversation_commerce_state.at(-1)?.state.customer_constraints.customer_reported_facts??{};
   assert(!Object.values(raw).some(f=>f.value?.unit==="sq_ft"));
 }
 assert.equal(first.tables.messages.filter(row=>row.id===uuid(410)&&row.content===firstText).length,1);
 const corrected=fixture('更正：細房改為90平方呎，其餘不變。',{originalPreview:true,fullChain:true,source:uuid(411),previous:first.tables,history:first.tables.messages,semantic:{context_encoding:'typed_paths_v1',operation:'UPDATE_ITEM',confidence:0.98,intent:'customer_context_update',customer_correction:true,customer_facts:[{key:'small_room_area',value_nodes:typedContextNodes({amount:90,unit:'sq_ft'})}]}});const correctedResult=await corrected.run();
 assert.equal(correctedResult.status,200);
 if(!explicitUnits)assert.match(correctedResult.body.reply,/首次確認/,correctedResult.body.reply);
 const committedArea=corrected.tables.conversation_commerce_state.at(-1).state.customer_constraints.scoped_area_observations;
 assert.equal(committedArea.recorded_revision,corrected.tables.conversation_commerce_state.at(-1).revision);
 if(!explicitUnits)assert.equal(committedArea.current[0].prior_literal_source_id,uuid(410));
 assert.equal(committedArea.action,'correct');assert.equal(committedArea.source_message_id,uuid(411));
 assert.deepEqual(committedArea.current.map(({scope,amount,source_message_id})=>[scope,amount,source_message_id]),
   explicitUnits?[['細房',90,uuid(411)],['大房',100,uuid(410)],['客廳',180,uuid(410)]]:[['細房',90,uuid(411)]]);
 assert.deepEqual(committedArea.superseded.map(({scope,amount,source_message_id})=>[scope,amount,source_message_id]),explicitUnits?[['細房',80,uuid(410)]]:[]);
 assert.equal(committedArea.current[0].first_verified,!explicitUnits||undefined);
 assert.equal(committedArea.owner_source_message_id,seed.tables.messages.find(m=>m.role==='visitor').id);
 for(const turn of [first,corrected]){assert.equal(turn.commits.length,1);assert(!turn.requests.some(req=>req.url.includes('context-search')));}
 const facts=corrected.tables.conversation_memory_state.at(-1).memory.current_customer_facts;
 const projected=facts.find(f=>f.key==='scoped_area_observations');
 assert.equal(projected.source_message_id,uuid(411));assert.match(JSON.stringify(projected.value),/90/);
 assert(!facts.some(f=>['room_size','small_room_area','large_room_area','living_room_area'].includes(f.key)));
 const summary=fixture('請總結我最新需要，先唔使查產品。',{originalPreview:true,fullChain:true,source:uuid(412),previous:corrected.tables,history:corrected.tables.messages,semantic:{context_encoding:'typed_paths_v1',operation:'ASK_FACT',confidence:0.98,intent:'requirements_recap',requested_facts:[]}});const r=await summary.run();assert.equal(r.status,200,JSON.stringify(r));assert.match(r.body.reply,/90/);if(explicitUnits){assert.match(r.body.reply,/100/);assert.match(r.body.reply,/180/);}else assert.doesNotMatch(r.body.reply,/100|180/);assert.doesNotMatch(r.body.reply,/(^|\D)80(?:\D|$)/);assert(!summary.requests.some(x=>x.url.includes('context-search')));assert.equal(summary.commits.length,1);const replay=await summary.run();assert.equal(replay.body.idempotent,true);assert.equal(summary.commits.length,1);assert.equal(summary.requests.filter(x=>x.url.includes('aiplatform')).length,0);
  return summary;
 }
test('typed semantic same-ticket area/correction/Summary uses latest Memory without erasing prior facts or repeated goal intake',()=>runScopedAreaJourney(false));
test('Handler178 explicit area units retain current and superseded same-ticket sources through correction and Summary',()=>runScopedAreaJourney(true));
test('Handler178 A continuation binds confirmed area to the requested scope, not other rooms',async()=>{
 const prior=await runScopedAreaJourney(false);
 for(const [offset,label,known] of [[413,'細房',true],[414,'大房',false],[415,'客廳',false],[416,'新範圍',false]]){
  const question=label+'之前提供的房間面積是多少？';
  const previous=structuredClone(prior.tables);
  const expectedReceipt=JSON.stringify(previous.conversation_commerce_state.at(-1).state.customer_constraints.scoped_area_observations);
  const f=fixture(question,{originalPreview:true,fullChain:true,source:uuid(offset),previous,history:previous.messages,
    semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'general',requested_facts:['room_size'],subject_refs:[label]})],{intent:'customer_fact_recall',requested_facts:['room_size'],language:'zh-HK'}),
    answer:'尚未確認該範圍的面積。'});
  const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));
  assert.equal(f.commits.length,1);assert(!f.requests.some(req=>req.url.includes('context-search')));
  if(known){assert.match(r.body.reply,/90\s*平方呎/);}
  else {assert.doesNotMatch(r.body.reply,/90\s*平方呎|90\s*sqft/i);assert.notEqual(f.commits[0].metadata.response_route,'canonical_memory_recall');}
  assert.equal(JSON.stringify(f.tables.conversation_commerce_state.at(-1).state.customer_constraints.scoped_area_observations),expectedReceipt);
  const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
 }
});
test('Director raw original RAG JSON runs complete Preview generation and guarded persistence without fabricated version',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const answer='這份「四電一腦」生產者責任計劃資料列出空調機、洗衣機、雪櫃、電視機、電腦、列印機、掃描器及顯示器，並說明相同種類及數量舊電器的除舊服務。';
 const f=fixture(sample.query,{originalPreview:true,fullChain:true,originalRagResponse:sample,answer,semantic:wireDelta({intent:'merchant_policy',requested_facts:['四電一腦'],entities:[]})});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify({r,events:f.events.filter(e=>String(e).includes("P2_DIAG"))}));assert.equal(f.commits.length,1,JSON.stringify(r));assert.equal(f.commits[0].content,answer,JSON.stringify({r,metadata:f.commits[0].metadata,events:f.events}));assert.notEqual(r.body.response_route,'terminal_failure_recovery');
 assert(f.requests.some(q=>q.url.includes('/rag/context-search')));assert(f.requests.some(q=>q.url.endsWith(':generateContent')&&!q.body.systemInstruction?.parts?.[0]?.text?.includes('commerce semantic interpreter')));
 assert.equal(f.commits[0].metadata.reference_authority.provenance.currentness,'unknown');assert.equal(f.commits[0].metadata.reference_authority.provenance.version,null);assert.equal(f.commits[0].metadata.citations[0].relevance,'low');assert.equal(f.commits[0].metadata.citation_lineage.evidence_state,'unknown');
});

test('Hosted d268773f branch regression: constrained semantic request reaches original RAG and guarded delivery in one attempt',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const f=fixture('什麼是四電一腦？',{originalPreview:true,fullChain:true,enforceSchemaBranchBudget:true,originalRagResponse:sample,
  semantic:{context_encoding:'typed_paths_v1',operation:'ASK_FACT',confidence:0.98,intent:'merchant_policy',requested_facts:['四電一腦'],entities:[]},
  answer:'這份「四電一腦」生產者責任計劃資料列出空調機、洗衣機、雪櫃、電視機、電腦、列印機、掃描器及顯示器，並說明相同種類及數量舊電器的除舊服務。'});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.degraded,undefined);
 assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,1);
 assert.equal(f.requests.filter(x=>x.body?.systemInstruction?.parts?.[0]?.text?.includes('You are a multilingual commerce semantic interpreter.')).length,1);
 assert.match(f.commits[0].content,/四電一腦/);assert.equal(f.commits[0].metadata.reference_authority.provenance.currentness,'unknown');
 assert.equal(f.commits[0].metadata.citations[0].relevance,'low');
 assert(f.requests.some(x=>x.url.endsWith(':generateContent')&&!x.body.systemInstruction?.parts?.[0]?.text?.includes('commerce semantic interpreter')));
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
});

test('v239 actual failure class: shallow provider transport -> canonical merchant request -> original RAG -> B2 -> one persisted answer',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const answer='這份「四電一腦」生產者責任計劃資料列出空調機、洗衣機、雪櫃、電視機、電腦、列印機、掃描器及顯示器，並說明相同種類及數量舊電器的除舊服務。';
 const f=fixture('請根據知識庫解釋四電一腦及舊電器回收安排',{originalPreview:true,fullChain:true,enforceSmallTransport:true,originalRagResponse:sample,answer,
  semantic:providerWire({intent:'merchant_policy',requested_facts:['四電一腦','舊電器回收安排']},'ASK_FACT')});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,answer);assert(!f.commits[0].metadata.degraded);
 assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,1);assert.equal(f.commits[0].metadata.reference_authority.provenance.currentness,'unknown');
 assert.equal(f.commits[0].metadata.b2_gate_contract,'executeB2PersistenceGate:allow_after_revalidation');
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
});

for(const question of ['什麼是四電一腦？請根據現行知識庫資料解釋。','什麼是四電一腦？'])test('v240 two Hosted wrong_topic failures: descriptive ASK_FACT reaches evidence prompt, citations and exactly-once B2 commit: '+question,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const answer='這份「四電一腦」資料列出空調機、洗衣機、雪櫃、電視機、電腦、列印機、掃描器及顯示器。';
 const f=fixture(question,{originalPreview:true,fullChain:true,enforceSmallTransport:true,originalRagResponse:sample,answer,
  semantic:providerWire({intent:'customer_guidance',requested_facts:['definition of 四電一腦']},'ASK_FACT')});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,answer,JSON.stringify(f.commits[0].metadata));
 assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,1);
 const generation=f.requests.filter(x=>x.url.endsWith(':generateContent')&&!x.body.systemInstruction?.parts?.[0]?.text?.includes('commerce semantic interpreter'));
 assert(generation.some(x=>(x.body.systemInstruction?.parts??[]).concat(...(x.body.contents??[]).map(c=>c.parts??[])).some(p=>p.text?.includes(sample.selected_documents[0].evidence[0].content.replace('3480-9091','[PHONE]')))),'selected full-content evidence enters final generation');
 assert.equal(f.commits[0].metadata.reference_authority.provenance.currentness,'unknown');assert.equal(f.commits[0].metadata.reference_authority.provenance.version,null);
 assert.equal(f.commits[0].metadata.citations[0].document_id,sample.selected_documents[0].document_id);
 assert.equal(f.commits[0].metadata.b2_gate_contract,'executeB2PersistenceGate:allow_after_revalidation');
 const dispatches=()=>f.requests.filter(x=>x.url.includes('context-search')||x.url.includes('aiplatform')).length;const beforeReplay=dispatches();const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);assert.equal(dispatches(),beforeReplay);
});

for(const question of ['什麼是四電一腦？','四電一腦係咩？','可以解釋一下四電一腦嗎？','什麼是四電一腦？請根據現行知識庫資料解釋。','What is the meaning of this recycling scheme?','你頭先講嗰個計劃係乜？','免費除舊服務係咩？','除舊服務須知包括甚麼？'])test('17:00 Hosted regression: natural factual authority survives empty NO_STATE_CHANGE frame after a cited answer: '+question,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const answer='資料列出空調機、洗衣機、雪櫃、電視機、電腦、列印機、掃描器及顯示器，並提供相同種類及數量舊電器的除舊服務。';
 const seed=fixture(sample.query,{originalPreview:true,fullChain:true,originalRagResponse:sample,answer,semantic:providerWire({intent:'customer_guidance',requested_facts:['definition of 四電一腦']},'ASK_FACT')});await seed.run();
 const f=fixture(question,{originalPreview:true,fullChain:true,previous:seed.tables,history:seed.tables.messages,source:uuid(850),originalRagResponse:sample,answer,
  semantic:providerWire({intent:'customer_guidance',requested_facts:[]},'NO_STATE_CHANGE')});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits[0]?.content,answer,JSON.stringify(f.commits[0]?.metadata));assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,1,'fresh legal retrieval, not stale citation reuse');
 assert.equal(f.commits[0].metadata.b2_gate_contract,'executeB2PersistenceGate:allow_after_revalidation');assert.equal(f.commits[0].metadata.citation_lineage.selected_document_id,sample.selected_documents[0].document_id);
 const before=f.requests.filter(x=>x.url.includes('context-search')).length;await f.run();assert.equal(f.commits.length,1);assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,before);
});

for(const question of ['What is cloud tenancy?','可以解釋一下訂閱席位嗎？','保單審核係咩？'])test('generic unknown factual subject gets legal retrieval and honest no-match, never borrowed unrelated citation: '+question,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const f=fixture(question,{originalPreview:true,fullChain:true,originalRagResponse:sample,semantic:providerWire({intent:'customer_guidance',requested_facts:[]},'NO_STATE_CHANGE')});
 await f.run();assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,1);assert.equal(f.commits[0].metadata.response_route,'kb_no_current_evidence');assert.equal(f.commits[0].metadata.citations.length,0);
});
test('uncertain factual referent requires clarification and cannot silently borrow prior source',async()=>{
 const f=fixture('可以解釋嗰兩個入面嗰個嗎？',{originalPreview:true,fullChain:true,semantic:providerWire({intent:'customer_guidance',requested_facts:[],ambiguity:{is_ambiguous:true,reasons:['two plausible subjects'],clarification_question:'Which of the two subjects?'}},'NO_STATE_CHANGE')});
 await f.run();assert(!f.requests.some(x=>x.url.includes('context-search')));assert(f.commits.length===1);assert.notEqual(f.commits[0].metadata.knowledge_state,'lookup_required');
});
for(const [industry,values] of [
 ['subscription',{subscription_seats:0,auto_renew:false,renewal_date:null}],
 ['service',{site_dimensions:{width:70,height:55,unit:'cm'},room:null,west_sun:false}],
 ['rental',{rental_quantity:{amount:2,unit:'units'},rental_date:null,delivery_required:false}],
])test('complete handler receives new transport, preserves '+industry+' typed facts, latest correction and same-ticket Summary',async()=>{
 const question={subscription:'I need a subscription with 0 seats, no automatic renewal and no renewal date yet. Please give general planning guidance without checking plans or prices.',service:'The site opening is 70 W by 55 H cm, room not yet confirmed, and there is no west sun. Please explain how to prepare without checking products.',rental:'I need 2 rental units, date not decided and no delivery required. Please explain how to plan the rental without checking products or prices.'}[industry];
 const answer={subscription:'You specified zero seats, no automatic renewal and an undecided renewal date. First decide which people actually need access before committing to a plan.',service:'Your opening is 70 cm wide by 55 cm high, with no west sun. Confirm which room this opening belongs to before deciding on installation needs.',rental:'You need two rental units, with the date undecided and no delivery required. Confirm the use dates before committing to the rental.'}[industry];
 const f=fixture(question,{originalPreview:true,fullChain:true,enforceSmallTransport:true,answer,
  semantic:providerWire({intent:'customer_guidance',customer_facts:Object.entries(values).map(([key,value])=>({key,value})),...(industry==='rental'?{entities:[{name:'rental unit',kind:'rental',confidence:0.98,quantity:2}]}:{})})});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits.length,1);assert(!f.commits[0].metadata.degraded,JSON.stringify({r,events:f.events.filter(e=>String(e).includes("P2_DIAG")),metadata:f.commits[0].metadata}));
 const facts=f.tables.conversation_memory_state.at(-1).memory.current_customer_facts;
 for(const [key,value] of Object.entries(values)){const fact=facts.find(x=>x.key===key);assert(fact);assert.deepEqual(fact.value,value);assert.equal(fact.source_message_id,source);}
 assert.equal(f.requests.filter(x=>x.body?.systemInstruction?.parts?.[0]?.text?.includes('commerce semantic interpreter')).length,1);
 const key=Object.keys(values)[0],newValue={subscription:5,service:{width:75,height:55,unit:'cm'},rental:{amount:3,unit:'units'}}[industry];
 const correctionText={subscription:'Correction from 0 subscription seats to 5 subscription seats. How should I prepare?',service:'Correction: the width is 75, not 70; keep the height and unit as before. Please give general preparation guidance.',rental:'Correction from 2 rental units to 3 rental units. How should I prepare?'}[industry];
 const corrected=fixture(correctionText,{originalPreview:true,fullChain:true,enforceSmallTransport:true,previous:f.tables,history:f.tables.messages,source:uuid(810),
  answer:{subscription:'For planning, use 5 subscription seats with no automatic renewal. Decide the renewal date before committing.',service:'Use the corrected 75 cm width and 55 cm height for planning. Record surrounding obstructions and access before deciding on installation.',rental:'For planning, use 3 rental units without delivery. Confirm the dates before committing.'}[industry],
  semantic:providerWire({intent:'customer_guidance',customer_correction:true,customer_facts:[{key,value:newValue}],...(industry==='rental'?{entities:[{name:'rental unit',kind:'rental',confidence:0.98,quantity:3}]}:{})})});
 const cr=await corrected.run();assert.equal(cr.status,200);assert(!corrected.commits[0].metadata.degraded,JSON.stringify({cr,events:corrected.events.slice(-6)}));
 const latest=corrected.tables.conversation_memory_state.at(-1).memory.current_customer_facts;
 for(const [k,value] of Object.entries({...values,[key]:newValue})){const fact=latest.find(x=>x.key===k);assert(fact);assert.deepEqual(fact.value,value);if(k===key)assert.equal(fact.source_message_id,uuid(810));}
 const summary=fixture('Please summarize my latest requirements without looking up products.',{originalPreview:true,fullChain:true,enforceSmallTransport:true,previous:corrected.tables,history:corrected.tables.messages,source:uuid(811),semantic:providerWire({intent:'requirements_recap',requested_facts:[]},'ASK_FACT')});
 const sr=await summary.run();assert.equal(sr.status,200);assert(!summary.commits[0].metadata.degraded,JSON.stringify({sr,metadata:summary.commits[0].metadata,events:summary.events.slice(-8),state:summary.tables.conversation_commerce_state[0]}));assert(summary.commits[0].content.includes(industry==='service'?'75':industry==='subscription'?'5':'3'));assert(!summary.requests.some(x=>x.url.includes('context-search')));
 const replay=await summary.run();assert.equal(replay.body.idempotent,true);assert.equal(summary.commits.length,1);
});
for(const [mutate,stage] of [[w=>w.nodes.push({path:['unknown_merchant_authority'],kind:'boolean',boolean:true}),'delta_fields'],[w=>w.nodes.push({path:['entities','0'],kind:'object'}),'parent']])test('malformed new provider tree cannot create canonical Memory or bypass B2',async()=>{
 const semantic=providerWire({});mutate(semantic);
 const f=fixture('Update this requirement',{originalPreview:true,fullChain:true,enforceSmallTransport:true,semantic});await f.run();
 assert.equal(f.tables.conversation_memory_state.length,0);assert.equal(f.commits.length,1);assert(f.commits.every(x=>x.metadata.degraded===true));
 assert.equal(f.commits[0].metadata.source_error_code,'LLM_INVALID_OUTPUT');
 assert.equal(f.commits[0].metadata.execution_failure.stage,'canonical_validation');
 assert.equal(f.commits[0].metadata.semantic_failure_receipt.contract_rejection,'wire_context_nodes');
 const diagnostic=f.commits[0].metadata.semantic_failure_receipt.contract_diagnostic;
 assert.equal(diagnostic.container,'wire_nodes');assert.equal(diagnostic.stage,stage);assert.equal(diagnostic.node_count,2);
 assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,1);assert(!f.requests.some(x=>x.url.includes('context-search')));
});

// Actual ASK_FACT failure class; isolated transport is not Hosted acceptance.
test('same-ticket ASK_FACT binds the antecedent in retrieval and the bounded generation prompt',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const seed=fixture('四電一腦係咩？',{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:'「四電一腦」是生產者責任計劃下的受管制電器，包括空調機、洗衣機及電腦。',semantic:providerWire({intent:'other',requested_facts:['definition of 四電一腦']},'ASK_FACT')});await seed.run();
 const unrelated=structuredClone(sample.selected_documents[0]);unrelated.document_id='d9eb561203e94f66a0d275fdd811b4aa';unrelated.title='Unrelated subscription';unrelated.source_type='Product';unrelated.document_score=0.99;unrelated.summary.chunk_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';unrelated.summary.content='Unrelated subscription features include reporting and team seats.';unrelated.evidence[0]={...unrelated.evidence[0],chunk_id:'43495117c6d64b369ee2e0e58311152a',score:0.99,content:unrelated.summary.content};
 const candidates={...sample,selected_documents:[unrelated,...sample.selected_documents],citations:[{document_id:unrelated.document_id,label:unrelated.title,source_type:'Product',relevance:'medium'},...sample.citations]};
 const f=fixture('你頭先講嗰個計劃包括啲乜？',{originalPreview:true,fullChain:true,previous:seed.tables,history:[...seed.tables.messages].reverse(),source:uuid(880),originalRagResponse:candidates,answer:'這份資料列出空調機、洗衣機、雪櫃、電視機、電腦、列印機、掃描器及顯示器。',semantic:providerWire({intent:'other',topic:'features',requested_facts:['features']},'ASK_FACT')});
 await f.run();
 const retrieval=f.requests.find(x=>x.url.includes('context-search'));assert(retrieval,'fresh retrieval required');assert(JSON.stringify(retrieval.body).includes('四電一腦'),'resolved subject survives valid ASK_FACT');
 const generation=f.requests.find(x=>x.url.endsWith(':generateContent')&&!x.body.generationConfig.responseSchema);assert(generation,JSON.stringify({commits:f.commits,events:f.events.slice(-7)}));
 const requestBlock=generation.body.systemInstruction.parts[0].text.split('[CURRENT_FACTUAL_REQUEST]\n')[1];assert(requestBlock,'reference must survive bounded Memory envelope');
 const resolved=JSON.parse(requestBlock.split('\n')[0]);assert.equal(resolved.subject,'四電一腦');assert.deepEqual(resolved.requested_facts,['features']);
 assert.equal(resolved.original_question,'你頭先講嗰個計劃包括啲乜？');assert.equal(resolved.resolved_question,'四電一腦 你頭先講嗰個計劃包括啲乜?');
 assert.equal(f.commits[0]?.metadata.citation_lineage.selected_document_id,sample.selected_documents[0].document_id);
 const dispatches=()=>f.requests.filter(x=>x.url.includes("context-search")||x.url.includes("aiplatform")).length;const before=dispatches();await f.run();assert.equal(f.commits.length,1);assert.equal(dispatches(),before);
});

for (const [subject,question,followup] of [
 ['Harbor Care','What is Harbor Care?','What does that plan include?'],
 ['租用保障','租用保障係咩？','嗰個包括啲乜？'],
 ['Atlas warranty','What is Atlas warranty?','What does that policy cover?'],
]) test('generic source-bound factual follow-up uses fresh matching evidence: '+subject,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8').replaceAll('四電一腦',subject));
 const doc=sample.selected_documents[0];doc.evidence[0].content=subject+' includes inspection and collection. The version date is not supplied.';doc.summary.content=doc.evidence[0].content;sample.llm_context.combined_text=doc.evidence[0].content;
 const seed=fixture(question,{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:subject+' includes inspection and collection.',semantic:providerWire({intent:'other',requested_facts:[subject]},'ASK_FACT')});await seed.run();
 const f=fixture(followup,{originalPreview:true,fullChain:true,previous:seed.tables,history:[...seed.tables.messages].reverse(),source:uuid(881),originalRagResponse:sample,answer:subject+' includes inspection and collection.',semantic:providerWire({intent:'other',topic:'features',requested_facts:['features']},'ASK_FACT')});await f.run();
 assert(JSON.stringify(f.requests.find(x=>x.url.includes('context-search'))?.body).includes(subject),JSON.stringify({seed:seed.commits,reply:f.commits,events:f.events.slice(-3),query:f.requests.find(x=>x.url.includes('context-search'))?.body}));assert.equal(f.commits[0]?.metadata.citation_lineage.selected_document_id,sample.selected_documents[0].document_id,JSON.stringify(f.commits[0]?.metadata));
});

test('a blanket no-data draft cannot pass even an all-positive isolated verifier',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const seed=fixture('四電一腦係咩？',{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:'「四電一腦」包括空調機、洗衣機及電腦。',semantic:providerWire({intent:'other',requested_facts:['definition of 四電一腦']},'ASK_FACT')});await seed.run();
 const bad='很抱歉，我目前沒有關於「生產者責任計劃」的詳細資料。';
 const f=fixture('你頭先講嗰個計劃包括啲乜？',{originalPreview:true,fullChain:true,previous:seed.tables,history:[...seed.tables.messages].reverse(),source:uuid(882),originalRagResponse:sample,answer:bad,semantic:providerWire({intent:'other',requested_facts:['features']},'ASK_FACT')});await f.run();assert.notEqual(f.commits[0]?.content,bad);assert.equal(f.commits[0]?.metadata.source_error_code,'LLM_GROUNDING_REJECTED');assert(!f.commits[0].content.includes('哪一點'));assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')&&!x.body.generationConfig.responseSchema).length,1,'no extra generation attempt');
});

// Pure reference/quality checks share the production implementation, no provider.
test('reference resolver respects nearest correction, topic boundaries, missing lineage and repeated follow-ups',()=>{
 const f=fixture('unused');const m=f.load(path.join(root,'supabase/functions/_shared/conversation-semantic-contract.ts'));
 const prior=(subject,id='previous')=>[{role:'assistant',content:subject+' includes inspection and collection.',metadata:{source_message_id:id,citation_lineage:{selected_document_id:'document',evidence_chunk_ids:['chunk']}}},{id,role:'visitor',content:'What is '+subject+'?'}];
 const q='What does that plan include?';
 assert.equal(m.resolveFactualFollowup(q,prior('Harbor Care'))?.subject,'Harbor Care');
 assert.equal(m.resolveFactualFollowup('Actually I meant Atlas warranty',prior('Harbor Care')),null);
 assert.equal(m.resolveFactualFollowup('Different topic: What is Atlas warranty?',prior('Harbor Care')),null);
 assert.equal(m.resolveFactualFollowup('Which of those plans?',prior('Harbor Care')),null);
 assert.equal(m.resolveFactualFollowup(q,[{id:'new',role:'visitor',content:'Cancel that request.'},...prior('Harbor Care')]),null);
 assert.equal(m.resolveFactualFollowup(q,[{role:'assistant',content:'An uncited answer'},...prior('Harbor Care')]),null);
 assert.equal(m.resolveFactualFollowup(q,[{role:'assistant',content:'Wrong source',metadata:{source_message_id:'different',citation_lineage:{selected_document_id:'document',evidence_chunk_ids:['chunk']}}},{id:'previous',role:'visitor',content:'What is Harbor Care?'}]),null);
 const corrected=prior('Atlas warranty','corrected');corrected[1].content='Actually I meant Atlas warranty';assert.equal(m.resolveFactualFollowup(q,corrected)?.subject,'Atlas warranty');
 const repeated=[{role:'assistant',content:'It includes inspection.',metadata:{source_message_id:'followup',citation_lineage:{selected_document_id:'document',evidence_chunk_ids:['chunk']}}},{id:'followup',role:'visitor',content:q},...prior('Harbor Care')];assert.equal(m.resolveFactualFollowup('And what does it cover?',repeated)?.subject,'Harbor Care');
 for(const denied of ['很抱歉，我目前沒有關於這個計劃的詳細資料。','I do not have information about that plan.'])assert(m.contradictsAvailableFollowupEvidence(denied));
 for(const allowed of ['This plan includes inspection. I do not have information about its expiry date.','資料包括檢查及收集；未提供版本日期。','目前文件未列出能源級別，我不會估計。'])assert(!m.contradictsAvailableFollowupEvidence(allowed));
});

test('same-ticket reference cannot turn an unrelated HTTP200 document into current authority',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const seed=fixture('四電一腦係咩？',{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:'「四電一腦」包括空調機、洗衣機及電腦。',semantic:providerWire({intent:'other',requested_facts:['definition of 四電一腦']},'ASK_FACT')});await seed.run();
 const unrelated=JSON.parse(JSON.stringify(sample).replaceAll('四電一腦','Unrelated subscription'));unrelated.selected_documents[0].evidence[0].content='Unrelated subscription features include reporting and team seats.';
 const f=fixture('你頭先講嗰個計劃包括啲乜？',{originalPreview:true,fullChain:true,previous:seed.tables,history:[...seed.tables.messages].reverse(),source:uuid(883),originalRagResponse:unrelated,semantic:providerWire({intent:'other',topic:'features',requested_facts:['features']},'ASK_FACT')});await f.run();assert.equal(f.commits[0]?.metadata.response_route,'kb_no_current_evidence');assert.equal(f.commits[0].metadata.citations.length,0);assert(!f.requests.some(x=>x.url.endsWith(':generateContent')&&!x.body.generationConfig.responseSchema));
});

test('v243 natural query: valid summary-only candidate cannot poison full evidence or same-ticket pronoun continuation',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const summary=structuredClone(sample.selected_documents[0]);summary.document_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';summary.summary.chunk_id='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';summary.evidence=[];
 const mixed={...sample,selected_documents:[summary,...sample.selected_documents],citations:[{...sample.citations[0],document_id:summary.document_id},...sample.citations]};
 const answer='「四電一腦」包括空調機、洗衣機、雪櫃、電視機、電腦、列印機、掃描器及顯示器。';
 const first=fixture('香港四電一腦回收計劃係講乜？',{originalPreview:true,fullChain:true,originalRagResponse:mixed,answer,semantic:providerWire({intent:'other',requested_facts:['definition of 四電一腦']},'ASK_FACT')});await first.run();
 assert.equal(first.commits[0]?.content,answer,JSON.stringify({commits:first.commits,events:first.events.slice(-5)}));assert.equal(first.commits[0].metadata.citation_lineage.selected_document_id,sample.selected_documents[0].document_id);assert.notEqual(first.tables.conversations[0].status,'pending');
 const next=fixture('咁佢涵蓋邊幾類電器？',{originalPreview:true,fullChain:true,previous:first.tables,history:[...first.tables.messages].reverse(),source:uuid(890),originalRagResponse:mixed,answer,semantic:providerWire({intent:'other',topic:'features',requested_facts:['features']},'ASK_FACT')});await next.run();
 assert(JSON.stringify(next.requests.find(x=>x.url.includes('context-search'))?.body).includes('四電一腦'),'pronoun needs source-bound subject, not a generic feature query');assert.equal(next.commits[0]?.content,answer,JSON.stringify(next.commits));
 assert.equal(next.commits[0].metadata.citation_lineage.selected_document_id,sample.selected_documents[0].document_id);
 for(const f of [first,next]){const calls=()=>f.requests.filter(x=>x.url.includes('context-search')||x.url.includes('aiplatform')).length;const before=calls();await f.run();assert.equal(f.commits.length,1);assert.equal(calls(),before);}
});

test('v244 operation facet uses actual full evidence in final prompt and persists a partial grounded answer, then resolves pronoun',async()=>{
 // Retained fixture, NOT the missing five-document v244 remote response.
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const answer='資料列出可安排回收商移走相同種類及數量的舊電器，需預留最少三個工作天。這份資料未證明整個政府計劃的全部運作或最新版本。';
 const first=fixture('香港四電一腦回收計劃係點運作？',{originalPreview:true,fullChain:true,originalRagResponse:sample,answer,semantic:providerWire({intent:'other',topic:'policy.hong kong waste electrical and electronic equipment recycling programme.how it works',requested_facts:['how it works']},'ASK_FACT')});await first.run();
 assert.equal(first.commits[0]?.content,answer,JSON.stringify(first.commits));
 const generation=first.requests.find(x=>x.url.endsWith(':generateContent')&&!x.body.generationConfig.responseSchema);
 assert(generation,'final generation must actually run');assert(JSON.stringify(generation.body).includes('最少 3 個工作天'));
 assert.equal(first.commits[0].metadata.citation_lineage.selected_document_id,sample.selected_documents[0].document_id);
 assert.equal(first.commits[0].metadata.reference_authority.provenance.currentness,'unknown');
 const next=fixture('咁佢包括邊幾類電器？',{originalPreview:true,fullChain:true,previous:first.tables,history:[...first.tables.messages].reverse(),source:uuid(891),originalRagResponse:sample,answer:'資料列出空調機、洗衣機、雪櫃、電視機、電腦、列印機、掃描器及顯示器。',semantic:providerWire({intent:'other',requested_facts:['categories of regulated equipment']},'ASK_FACT')});await next.run();
 assert.equal(next.commits[0]?.metadata.citation_lineage?.selected_document_id,sample.selected_documents[0].document_id,JSON.stringify(next.commits));
 assert(JSON.stringify(next.requests.find(x=>x.url.includes('context-search'))?.body).includes('四電一腦'));
 for(const f of [first,next]){const paid=()=>f.requests.filter(x=>x.url.includes('context-search')||x.url.includes('aiplatform')).length;const count=paid();await f.run();assert.equal(f.commits.length,1);assert.equal(paid(),count);}
});

test('v244 first factual answer cannot deny available subject evidence even with a positive verifier',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const bad='我而家搵唔到足夠嘅現行資料，所以暫時未能確認。舊資料唔會當成現況，我亦唔會估。';
 const f=fixture('香港四電一腦回收計劃係點運作？',{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:bad,semantic:providerWire({intent:'other',requested_facts:['abstract English operation label']},'ASK_FACT')});await f.run();
 assert.notEqual(f.commits[0]?.content,bad);assert.equal(f.commits[0]?.metadata.source_error_code,'LLM_GROUNDING_REJECTED',JSON.stringify({commits:f.commits,events:f.events}));
 assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')&&!x.body.generationConfig.responseSchema).length,1);
});

for(const [subject,question,body] of [
 ['雲端備份服務','請問雲端備份服務點樣運作？','雲端備份服務會先驗證帳戶，然後備份已選取的檔案。'],
 ['設備保養服務','設備保養服務如何運作？','設備保養服務會先檢查設備，再提供保養安排。'],
 ['Harbor Care','How does Harbor Care operate?','Harbor Care starts with inspection and then arranges collection.'],
])test('full chain binds unquoted literal subject while free Semantic entity names remain hints: '+subject,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));const d=sample.selected_documents[0];d.title=subject;d.evidence[0].content=body;d.summary.content=body;sample.citations[0].label=subject;
 const seed=fixture(question,{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:body,semantic:providerWire({intent:'other',topic:'price and warranty policy abstract English operational description',requested_facts:['how the service works'],entities:[{name:subject,kind:'service',confidence:0.98}]},'ASK_FACT')});await seed.run();
 assert.equal(seed.commits[0]?.content,body,JSON.stringify({reply:seed.commits,events:seed.events.slice(-5)}));
 const next=fixture('What does it include?',{originalPreview:true,fullChain:true,previous:seed.tables,history:[...seed.tables.messages].reverse(),source:uuid(892),originalRagResponse:sample,answer:body,semantic:providerWire({intent:'other',requested_facts:['included service scope']},'ASK_FACT')});await next.run();
 assert.equal(next.commits[0]?.content,body,JSON.stringify(next.commits));assert(JSON.stringify(next.requests.find(x=>x.url.includes('context-search'))?.body).includes(subject));
});

for(const question of ['What is Harbor Care?','Could you explain Harbor Care?','I would like to know what Harbor Care includes.','Harbor Care 有啲咩服務？'])test('Task1A full handler natural phrasing retains full-content subject support: '+question,async()=>{
 // Synthetic business content through the existing authenticated-service
 // transport fixture, not a historical/live RAG response or source proof.
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const subject='Harbor Care',body='Harbor Care includes inspection and collection.',d=sample.selected_documents[0];
 d.title=subject;d.evidence[0].content=body;d.summary.content=body;sample.citations[0].label=subject;
 const semantic=providerWire({intent:'other',requested_facts:['included service scope'],entities:[{name:subject,kind:'service',confidence:0.98}]},'ASK_FACT');
 const f=fixture(question,{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:body,semantic});await f.run();
 if(process.env.C3_TASK1A_EVIDENCE_DIR){const dest=path.resolve(process.env.C3_TASK1A_EVIDENCE_DIR);fs.mkdirSync(dest,{recursive:true});fs.writeFileSync(path.join(dest,hash(question)+'.json'),JSON.stringify({scope:'isolated complete handler; NOT Hosted',question,semantic,queries:f.requests.filter(r=>r.url.includes('context-search')).map(r=>r.body),commits:f.commits,events:f.events},null,2));}
 assert.equal(f.commits[0]?.content,body,JSON.stringify({question,commits:f.commits,events:f.events.slice(-5)}));
 assert.equal(f.commits[0]?.metadata.citation_lineage?.selected_document_id,d.document_id);
 assert.equal(f.commits[0]?.metadata.reference_authority?.provenance.currentness,'unknown');
 assert.equal(f.requests.filter(r=>r.url.includes('context-search')).length,1);
 const followup=fixture('What does it include?',{originalPreview:true,fullChain:true,previous:f.tables,history:[...f.tables.messages].reverse(),source:uuid(910),originalRagResponse:sample,answer:body,semantic:providerWire({intent:'other',requested_facts:['included service scope']},'ASK_FACT')});await followup.run();
 assert.equal(followup.commits[0]?.content,body,JSON.stringify(followup.commits));
 assert.equal(followup.requests.filter(r=>r.url.includes('context-search')).length,1);
 assert(JSON.stringify(followup.requests.find(r=>r.url.includes('context-search')).body).includes(subject));
 assert.equal(followup.commits[0]?.metadata.citation_lineage?.selected_document_id,d.document_id);
});

for(const fault of ['wrong-subject','premium','service-scope','region','foreign-tenant','historical','superseded','cancelled','draft','summary-only','no-admission','ambiguous','invented-name','partial-word'])test('Task1A complete handler preserves independent source and subject guards: '+fault,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const d=sample.selected_documents[0];d.title='Harbor Care';d.evidence[0].content='Harbor Care includes inspection and collection.';d.summary.content=d.evidence[0].content;sample.citations[0].label=d.title;
 let question='Could you explain Harbor Care?',name='Harbor Care';const delta={intent:'other',requested_facts:['included service scope']};
 if(fault==='wrong-subject')name='Atlas Cover',question='Could you explain Atlas Cover?';
 if(fault==='premium')name='Harbor Care Premium',question='Could you explain Harbor Care Premium?';
 if(fault==='service-scope')name='Harbor Care Dental',question='Could you explain Harbor Care Dental?';
 if(fault==='region'){question='Could you explain Harbor Care in Singapore?';d.evidence[0].content='Harbor Care includes inspection and collection in Hong Kong only.';}
 if(fault==='foreign-tenant')d.authority={tenant_id:'99',publication_state:'published',currentness:'current'};
 if(['historical','superseded','cancelled'].includes(fault))d.authority={tenant_id:'34',publication_state:'published',currentness:fault};
 if(fault==='draft')d.authority={tenant_id:'34',publication_state:'draft',currentness:'current'};
 if(fault==='summary-only')d.evidence=[];
 if(fault==='ambiguous')delta.ambiguity={is_ambiguous:true,reasons:['two possible services'],clarification_question:'Which service do you mean?'};
 if(fault==='invented-name')name='Made Up Service';
 if(fault==='partial-word')question='Could you explain Harbor CarePlus?';
 delta.entities=[{name,kind:'service',confidence:0.98}];
 const f=fixture(question,{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:'Harbor Care includes inspection and collection.',semantic:providerWire(delta,'ASK_FACT')});
 if(fault==='no-admission')f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION='';
 // The fixture initializes the explicit original authority on first run; the
 // absent-admission case revokes the otherwise matching server-side binding.
 if(fault==='no-admission')f.env.KB_SINGAPORE_TENANT_API_KEYS_JSON='{}';
 await f.run();
 assert(!f.commits.some(c=>c.content==='Harbor Care includes inspection and collection.'),JSON.stringify({fault,commits:f.commits}));
 assert(!f.commits.some(c=>c.metadata.citation_lineage?.selected_document_id),JSON.stringify({fault,commits:f.commits}));
});

test('Task1A full request verifier rejects clipped semantic scope without adding a retry',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));const d=sample.selected_documents[0];d.title='Harbor Care';d.evidence[0].content='Harbor Care includes inspection and collection.';d.summary.content=d.evidence[0].content;sample.citations[0].label=d.title;
 const f=fixture('Could you explain Harbor Care Premium?',{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:d.evidence[0].content,verifierResolution:'unsupported',semantic:providerWire({intent:'other',requested_facts:['included service scope'],entities:[{name:'Harbor Care',kind:'service',confidence:0.98}]},'ASK_FACT')});await f.run();
 assert.notEqual(f.commits[0]?.content,d.evidence[0].content);assert.equal(f.commits[0]?.metadata.source_error_code,'LLM_GROUNDING_REJECTED');
 const verifier=f.requests.find(r=>r.body?.generationConfig?.responseSchema?.properties?.grounded);assert(verifier);assert(JSON.stringify(verifier.body).includes('Harbor Care Premium'));assert(JSON.stringify(verifier.body).includes('COMPLETE current request'));
 assert.equal(f.requests.filter(r=>r.url.includes('context-search')).length,1);assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')&&!r.body.generationConfig.responseSchema).length,1);
});

for(const [question,body,answer,resolution] of [
 ['可否介紹一下 Harbor Care 提供甚麼？','Harbor Care includes inspection and collection.','Harbor Care 提供檢查及收集。','supported'],
 ['Could you explain Harbor Care and its price?','Harbor Care includes inspection and collection.','Harbor Care includes inspection and collection. The source does not state its price.','partial'],
 ['I would appreciate an overview of Harbor Care.','Harbor Care includes inspection and collection.','Harbor Care includes inspection and collection.','supported'],
 ['Tell me about Harbor Care; what does Harbor Care include?','Harbor Care includes inspection and collection.','Harbor Care includes inspection and collection.','supported'],
])test('Task1A source-bound semantic subject is independent of request grammar and answer language: '+question,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8')),d=sample.selected_documents[0];d.title='Harbor Care';d.evidence[0].content=body;d.summary.content=body;sample.citations[0].label=d.title;
 const f=fixture(question,{originalPreview:true,fullChain:true,originalRagResponse:sample,answer,verifierResolution:resolution,semantic:providerWire({intent:'other',requested_facts:['included service scope',...(resolution==='partial'?['price']:[])],entities:[{name:'Harbor Care',kind:'service',confidence:0.98}]},'ASK_FACT')});await f.run();
 assert.equal(f.commits[0]?.content,answer,JSON.stringify(f.commits));assert.equal(f.commits[0]?.metadata.reference_authority?.provenance.currentness,'unknown');assert.equal(f.requests.filter(r=>r.url.includes('context-search')).length,1);
 const dispatches=()=>f.requests.filter(r=>r.url.includes('context-search')||r.url.includes('aiplatform')).length;const before=dispatches();await f.run();assert.equal(f.commits.length,1);assert.equal(dispatches(),before,'replay must not dispatch again');
});

test('Task1A natural first answer, factual correction and new follow-up requery the latest source-bound subject',async()=>{
 const response=(subject,body)=>{const r=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));r.selected_documents[0].title=subject;r.selected_documents[0].evidence[0].content=body;r.selected_documents[0].summary.content=body;r.citations[0].label=subject;return r;};
 const proposal=subject=>providerWire({intent:'other',requested_facts:['included service scope'],entities:[{name:subject,kind:'service',confidence:0.98}]},'ASK_FACT');
 const a=response('Harbor Care','Harbor Care includes inspection and collection.'),b=response('Atlas Cover','Atlas Cover includes device repair.');
 const first=fixture('Could you explain Harbor Care?',{originalPreview:true,fullChain:true,originalRagResponse:a,answer:a.selected_documents[0].evidence[0].content,semantic:proposal('Harbor Care')});await first.run();
 const correction=fixture('Actually I meant Atlas Cover, not Harbor Care.',{originalPreview:true,fullChain:true,previous:first.tables,history:[...first.tables.messages].reverse(),source:uuid(920),originalRagResponse:b,answer:b.selected_documents[0].evidence[0].content,semantic:proposal('Atlas Cover')});await correction.run();
 assert.equal(correction.commits[0]?.content,b.selected_documents[0].evidence[0].content,JSON.stringify({commits:correction.commits,events:correction.events}));assert(JSON.stringify(correction.requests.find(r=>r.url.includes('context-search')).body).includes('Atlas Cover'));
 const next=fixture('What does it include?',{originalPreview:true,fullChain:true,previous:correction.tables,history:[correction.commits[0],correction.tables.messages.find(m=>m.id===uuid(920)),...first.tables.messages.slice().reverse()],source:uuid(921),originalRagResponse:b,answer:b.selected_documents[0].evidence[0].content,semantic:providerWire({intent:'other',requested_facts:['included service scope']},'ASK_FACT')});await next.run();
 assert.equal(next.commits[0]?.content,b.selected_documents[0].evidence[0].content,JSON.stringify(next.commits));assert(JSON.stringify(next.requests.find(r=>r.url.includes('context-search')).body).includes('Atlas Cover'));assert.equal(next.requests.filter(r=>r.url.includes('context-search')).length,1);
});

test('Task1A pure lookup preserves existing canonical customer requirements and revision',async()=>{
 const seed=fixture('I need three Archive Service boxes.',{originalPreview:true,fullChain:true,semantic:providerWire({intent:'customer_context_update',entities:[{name:'Archive Service',kind:'service',quantity:3,unit:'boxes',confidence:0.98}]},'ADD_ITEM')});await seed.run();
 assert(seed.tables.conversation_commerce_state.length===1);const before=structuredClone(seed.tables.conversation_commerce_state);
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8')),d=sample.selected_documents[0];d.title='Harbor Care';d.evidence[0].content='Harbor Care includes inspection and collection.';d.summary.content=d.evidence[0].content;sample.citations[0].label=d.title;
 const f=fixture('Could you explain Harbor Care?',{originalPreview:true,fullChain:true,source:uuid(930),previous:seed.tables,history:seed.tables.messages.slice().reverse(),originalRagResponse:sample,answer:d.evidence[0].content,semantic:providerWire({intent:'other',requested_facts:['service scope'],entities:[{name:'Harbor Care',kind:'service',confidence:0.98}]},'ASK_FACT')});await f.run();
 assert.equal(f.commits[0]?.content,d.evidence[0].content,JSON.stringify(f.commits));assert.deepEqual(f.tables.conversation_commerce_state,before);assert.equal(f.commits[0].metadata.b2_expected_revision,before[0].revision);assert(f.tables.conversation_memory_state.length===1,'Memory still follows original pipeline');
});

for(const guard of ['human-control','new-source','stale-revision'])test('Task1A pure lookup still respects original final commit boundary: '+guard,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8')),d=sample.selected_documents[0];d.title='Harbor Care';d.evidence[0].content='Harbor Care includes inspection and collection.';d.summary.content=d.evidence[0].content;sample.citations[0].label=d.title;
 const f=fixture('Could you explain Harbor Care?',{originalPreview:true,fullChain:true,originalRagResponse:sample,answers:[d.evidence[0].content],humanAfterFirstDraft:guard==='human-control',newSourceAfterFirstDraft:guard==='new-source',...(guard==='stale-revision'?{rpcResult:'stale_authorized_revision'}:{}),semantic:providerWire({intent:'other',requested_facts:['service scope'],entities:[{name:'Harbor Care',kind:'service',confidence:0.98}]},'ASK_FACT')});await f.run();
 assert.equal(f.commits.length,0,JSON.stringify(f.commits));assert.equal(f.requests.filter(r=>r.url.includes('context-search')).length,1);assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')&&!r.body.generationConfig.responseSchema).length,1);
});

for(const question of ['Please simplify that.','Translate that into Cantonese.','Rephrase that.'])test('Task1A transforming a prior grounded natural answer does not retrieve again: '+question,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8')),d=sample.selected_documents[0];d.title='Harbor Care';d.evidence[0].content='Harbor Care includes inspection and collection.';d.summary.content=d.evidence[0].content;sample.citations[0].label=d.title;
 const first=fixture('Could you explain Harbor Care?',{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:d.evidence[0].content,semantic:providerWire({intent:'other',requested_facts:['service scope'],entities:[{name:'Harbor Care',kind:'service',confidence:0.98}]},'ASK_FACT')});await first.run();
 const resolved=first.load(path.join(root,'supabase/functions/_shared/prior-grounded-transform.ts')).resolvePriorGroundedTransform(question,first.tables.messages.slice().reverse());assert(resolved,JSON.stringify(first.tables.messages));
 for(const field of ['reference_authority','factual_request_subject','b2_source_message_id','b2_gate_contract']){const rows=structuredClone(first.tables.messages).reverse();delete rows.find(row=>row.role==='assistant').metadata[field];assert.equal(first.load(path.join(root,'supabase/functions/_shared/prior-grounded-transform.ts')).resolvePriorGroundedTransform(question,rows),null,'low-rank reuse requires '+field);}

 const f=fixture(question,{originalPreview:true,fullChain:true,source:uuid(940),previous:first.tables,history:first.tables.messages.slice().reverse(),originalRagResponse:sample,answer:d.evidence[0].content,semantic:providerWire({intent:'other',requested_facts:[]},'NO_STATE_CHANGE')});await f.run();
 assert.equal(f.commits[0]?.content,d.evidence[0].content,JSON.stringify(f.commits));assert.equal(f.requests.filter(r=>r.url.includes('context-search')).length,0);assert.equal(f.commits.length,1);
 assert.equal(f.commits[0].metadata.citations[0].relevance,'low');assert.equal(f.commits[0].metadata.citation_lineage.evidence_state,'unknown');
 const again=fixture('Rephrase that.',{originalPreview:true,fullChain:true,source:uuid(941),previous:f.tables,history:[f.commits[0],f.tables.messages.find(m=>m.id===uuid(940)),...first.tables.messages.slice().reverse()],originalRagResponse:sample,answer:d.evidence[0].content,semantic:providerWire({intent:'other',requested_facts:[]},'NO_STATE_CHANGE')});await again.run();assert.equal(again.commits[0]?.content,d.evidence[0].content,JSON.stringify(again.commits));assert.equal(again.requests.filter(r=>r.url.includes('context-search')).length,0);

});

for(const options of [{verifierResolution:'unsupported'},{omitQuestionResolution:true},{verifierIds:['C1']}])test('truthful claims alone do not prove current factual question resolution: '+JSON.stringify(options),async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));
 const draft='資料列出空調機、洗衣機及電腦。';const f=fixture('四電一腦係點運作？',{...options,originalPreview:true,fullChain:true,originalRagResponse:sample,answer:draft,semantic:providerWire({intent:'other',requested_facts:['how it works']},'ASK_FACT')});await f.run();
 assert.notEqual(f.commits[0]?.content,draft);assert.equal(f.commits[0]?.metadata.source_error_code,'LLM_GROUNDING_REJECTED');assert.equal(f.requests.filter(x=>x.body?.generationConfig?.responseSchema?.properties?.grounded).length,1);
});

test('source-bound correction and identical earlier follow-up preserve the nearest subject',()=>{
 const f=fixture('unused'),m=f.load(path.join(root,'supabase/functions/_shared/conversation-semantic-contract.ts'));
 const prior=(question,id,label)=>[{role:'assistant',content:'Source-backed answer',metadata:{source_message_id:id,citations:[{document_id:'doc',label}],citation_lineage:{selected_document_id:'doc',evidence_chunk_ids:['chunk']}}},{id,role:'visitor',content:question}];
 assert.equal(m.resolveFactualFollowup('What does it cover?',prior('Actually I meant Harbor Care, not Atlas Cover','correction','"Atlas Cover" document'))?.subject,'Harbor Care');
 const old=prior('What is Harbor Care?','first','Harbor Care'),q='What does it include?';
 assert.equal(m.resolveFactualFollowup(q,[...prior(q,'previous-followup','Harbor Care'),...old])?.subject,'Harbor Care');
 assert.equal(m.resolveFactualFollowup(q,[{id:'cancel',role:'visitor',content:'Cancel Harbor Care.'},...old]),null);
});

for(const kind of ['summary-only','invalid-document'])test('legacy KB response does not manufacture authority or human control: '+kind,async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));sample.selected_documents[0].evidence=[];if(kind==='invalid-document')sample.selected_documents[0].summary=null;
 const f=fixture('香港四電一腦回收計劃係講乜？',{originalPreview:true,fullChain:true,env:{ESC_ENABLE_S0:'false'},originalRagResponse:sample,semantic:providerWire({intent:'other',requested_facts:['definition of 四電一腦']},'ASK_FACT')});await f.run();
 assert.equal(f.commits.length,1);assert(!f.requests.some(x=>x.url.endsWith(':generateContent')&&!x.body.generationConfig.responseSchema));assert(!f.requests.some(x=>/handoff_tx/.test(x.url)));assert.equal(f.tables.conversations[0].status,'open');assert(!f.commits[0].metadata.citations?.length);
 if(kind==='summary-only')assert.equal(f.commits[0].metadata.response_route,'kb_no_current_evidence');else{const traces=f.events.flat().map(x=>{try{return JSON.parse(x)}catch{return null}}).filter(Boolean);const reject=traces.find(x=>x.authority_reason==='KB_RAG_RESPONSE_INVALID');assert.equal(reject?.validation_rule,'document_shape');assert.equal(reject.http_status,200);}
 const paid=()=>f.requests.filter(x=>x.url.includes('context-search')||x.url.includes('aiplatform')).length;const before=paid();await f.run();assert.equal(f.commits.length,1);assert.equal(paid(),before);
});

test('Task1A a transform with customer-owned facts retains the commerce and Memory writer',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8')),d=sample.selected_documents[0];d.title='Harbor Care';d.evidence[0].content='Harbor Care includes inspection and collection.';d.summary.content=d.evidence[0].content;sample.citations[0].label=d.title;
 const first=fixture('Could you explain Harbor Care?',{originalPreview:true,fullChain:true,originalRagResponse:sample,answer:d.evidence[0].content,semantic:providerWire({intent:'other',requested_facts:['service scope'],entities:[{name:'Harbor Care',kind:'service',confidence:0.98}]},'ASK_FACT')});await first.run();
 const f=fixture('Rephrase that. There are eight people working here.',{originalPreview:true,fullChain:true,source:uuid(945),previous:first.tables,history:first.tables.messages.slice().reverse(),originalRagResponse:sample,answer:d.evidence[0].content,semantic:providerWire({intent:'customer_context_update',customer_facts:[{key:'staff_count',value:8}],requested_facts:[]},'UPDATE_ITEM')});await f.run();
 assert.equal(f.tables.conversation_memory_state[0]?.memory.current_customer_facts.find(f=>f.key==='staff_count')?.value,8,JSON.stringify(f.tables.conversation_memory_state));assert.equal(f.tables.conversation_commerce_state.length,1);
});

// Task1C: exact durable utterances and observed frame projection. Production
// did not retain the private provider delta; unknown labels/fields below are
// explicit fixture inputs, not reconstructed Hosted evidence.
const task1cFirst='我想選一部適合屋企日常使用的電腦，主要上網、文書同視像通話。應該先比較哪些規格？暫時不用查店舖庫存或售價。';
const task1cSecond='答你剛才的澄清：我要桌上型電腦。更正一下，主要會同時開好多瀏覽器分頁，但不打機；之前提到的上網、文書及視像通話仍然需要。請按最新用途給一般規格比較建議，不用查任何店舖型號、庫存或售價。';
for(const label of ['specification comparison','unretained-provider-label'])test('Task1C original multi-turn clarification normalizes observed ADD_ITEM/other without merchant lookup: '+label,async()=>{
 const first=fixture(task1cFirst,{fullChain:true,originalPreview:true,answer:'比較多工流暢度、儲存與視像通話設備。你傾向筆記型還是桌上型？',semantic:{operation:'ASK_FACT',confidence:.97,intent:'customer_guidance',requested_facts:[]}});await first.run();
 const answer='按你最新的桌上型用途，先比較多分頁時的記憶體餘量、日常文書反應與通話設備；不打機可先按實際工作需要取捨，具體型號資料仍需核實。';
 const second=fixture(task1cSecond,{fullChain:true,originalPreview:true,source:uuid(401),previous:first.tables,history:first.tables.messages,answer,semantic:{operation:'ADD_ITEM',confidence:.97,intent:'other',requested_facts:[label],entities:[]}});
 const r=await second.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(second.commits[0]?.content,answer);assert.equal(second.commits[0]?.metadata.response_route,'customer_guidance');assert(!second.requests.some(x=>x.url.includes('context-search')));assert.equal(second.tables.conversation_memory_state[0].memory.current_goal,task1cSecond.normalize('NFKC'));
 assert(second.tables.conversation_memory_state[0].memory.latest_corrections.some(x=>x.includes('桌上型')));assert(!second.tables.conversation_commerce_state.some(x=>x.state.entities.length));
 const generation=second.requests.find(x=>x.body?.systemInstruction?.parts?.[0]?.text?.includes('[EFFECTIVE_CUSTOMER_REQUIREMENTS]'));assert(generation);assert(JSON.stringify(generation.body).includes('多分頁')||JSON.stringify(generation.body).includes('好多瀏覽器分頁'));
 const replay=await second.run();assert.equal(replay.body.idempotent,true);assert.equal(second.commits.length,1);
});
for(const [kind,firstText,correction,key,value] of [
 ['retail','How should I compare a chair for working at home?','Correction: I work standing half the day. Explain how to balance comfort and space.','standing',true],
 ['saas','How should I choose collaboration software for my team?','Correction: eight staff and automatic renewal off. Explain how to balance training and permissions.','automatic_renewal',false],
 ['booking','How should I choose a service booking arrangement?','Correction: mornings only and no stairs. Explain how to balance access and flexibility.','stairs',false],
 ['b2b','How should we compare packaging equipment for our workshop?','Correction: zero floor space for an extra unit. Explain how to balance throughput and available space.','extra_floor_space',0],
 ['subscription','How should I compare subscription arrangements?','Correction: monthly use only. Explain how to balance commitment and flexibility.','usage_period','monthly'],
])test('Task1C cross-industry continuation keeps genuine fact writer and latest effective prompt: '+kind,async()=>{
 const initial=fixture(firstText,{originalPreview:true,fullChain:true,answer:'Compare the requirements and constraints. What is your priority?',semantic:{operation:'ASK_FACT',confidence:.97,intent:'customer_guidance',requested_facts:[]}});await initial.run();
 const answer='Balance the latest stated needs and constraints before choosing; merchant-specific facts require verification.';
 const f=fixture(correction,{source:uuid(410),originalPreview:true,fullChain:true,previous:initial.tables,history:initial.tables.messages,answer,semantic:{operation:'UPDATE_ITEM',confidence:.97,intent:'other',customer_correction:true,customer_facts:[{key,value}],requested_facts:[]}});const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert.equal(f.tables.conversation_memory_state[0].memory.current_customer_facts.find(x=>x.key===key)?.value,value);assert(!f.requests.some(x=>x.url.includes('context-search')));
});
for(const text of ['Correction: check your Pro plan price and stock for Singapore.','Correction: what warranty does your model X100 have in Hong Kong?','Correction: check your cancellation policy for the Taiwan booking.'])test('Task1C qualified merchant follow-up never inherits no-query authority: '+text,async()=>{
 const first=fixture('How should I compare options?',{originalPreview:true,fullChain:true,answer:'Compare your needs and constraints. What is the use case?',semantic:{operation:'ASK_FACT',confidence:.97,intent:'customer_guidance',requested_facts:[]}});await first.run();
 const f=fixture(text,{source:uuid(420),originalPreview:true,fullChain:true,originalRagResponse:JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8')),previous:first.tables,history:first.tables.messages,semantic:{operation:'ASK_FACT',confidence:.97,intent:'customer_guidance',requested_facts:['current qualified merchant fact']}});await f.run();assert(f.requests.some(x=>x.url.includes('context-search')));assert.notEqual(f.commits[0]?.metadata.response_route,'customer_guidance');
});
test('Task1C mixed guidance preserves general answer and scopes legal query to merchant facet',async()=>{
 const text='Explain how to compare service arrangements and check your cancellation policy.';
 const answer='Compare flexibility with your scheduling needs. I cannot verify the specific cancellation policy from the returned evidence.';
 const f=fixture(text,{originalPreview:true,fullChain:true,originalRagResponse:JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8')),answer,verifierIds:['C1'],semantic:{operation:'ASK_FACT',confidence:.97,intent:'other',requested_facts:['cancellation policy']}});const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));assert.equal(f.commits[0]?.content,answer);assert.equal(f.commits[0]?.metadata.response_route,'mixed_customer_guidance');assert(f.tables.conversation_memory_state[0].memory.question_lifecycle.some(x=>x.status==='pending'),'unverified merchant facet stays pending');const kb=f.requests.find(x=>x.url.includes('context-search'));assert(kb);assert(!kb.body.query.includes('Explain how to compare'));
});

test('Task1C mixed no-evidence guidance cannot certify a fabricated merchant policy',async()=>{
 const f=fixture('Explain how to compare service arrangements and check your cancellation policy.',{originalPreview:true,fullChain:true,originalRagResponse:JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8')),answer:'Your cancellation policy grants an unconditional refund.',verifierIds:['C1'],verifierGrounded:false,semantic:{operation:'ASK_FACT',confidence:.97,intent:'other',requested_facts:['cancellation policy']}});await f.run();assert.notEqual(f.commits[0]?.content,'Your cancellation policy grants an unconditional refund.');assert.equal(f.commits[0]?.metadata.source_error_code,'LLM_GROUNDING_REJECTED');
});

test('Task1C mixed advice retains grounded named-service full content and only queries its factual facet',async()=>{
 const sample=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/director-original-rag-response.json'),'utf8'));const d=sample.selected_documents[0];d.title='Harbor Care';d.evidence[0].content='Harbor Care includes inspection and collection.';d.summary.content=d.evidence[0].content;sample.citations[0].label=d.title;
 const answer='Compare flexibility with your needs. Harbor Care includes inspection and collection.';
 const f=fixture('Explain how to compare service arrangements and what does Harbor Care include?',{originalPreview:true,fullChain:true,originalRagResponse:sample,answer,semantic:providerWire({intent:'other',requested_facts:['included service scope'],entities:[{name:'Harbor Care',kind:'service',confidence:.98}]},'ASK_FACT')});await f.run();assert.equal(f.commits[0]?.content,answer,JSON.stringify(f.commits));assert.equal(f.commits[0]?.metadata.response_route,'mixed_customer_guidance');assert(f.commits[0]?.metadata.reference_authority);const request=f.requests.find(x=>x.url.includes('context-search'));assert(request);assert(!request.body.query.includes('Explain how to compare'));assert(f.requests.some(x=>x.body?.generationConfig?.responseSchema?.properties?.grounded));
});

for(const [initial,question,short,key,value,intent] of [['How should we compare subscription arrangements?','How many people need access?','Eight people.','staff_count',8,'customer_guidance'],['How should I compare a chair for working at home?','What space is available?','One square metre.','available_area',{amount:1,unit:'square metre'},'other'],['How should we compare service arrangements?','How often will you use it?','Once a month.','usage_period','monthly','other']])test('Task1C a short answer to the active clarification retains general purpose without a correction keyword: '+short,async()=>{
 const first=fixture(initial,{originalPreview:true,fullChain:true,answer:'Compare the requirements with flexibility. '+question,semantic:{operation:'ASK_FACT',confidence:.97,intent:'customer_guidance',requested_facts:[]}});await first.run();
 const answer='Compare the latest needs with the flexibility and ease of use you require. Verify any specific merchant facts before choosing.';
 const f=fixture(short,{source:uuid(430),originalPreview:true,fullChain:true,previous:first.tables,history:first.tables.messages,answer,semantic:{operation:'UPDATE_ITEM',confidence:.97,intent,customer_facts:[{key,value}],requested_facts:[]}});await f.run();assert.equal(f.commits[0]?.content,answer,JSON.stringify(f.commits));assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance');assert(!f.requests.some(x=>x.url.includes('context-search')));assert.deepEqual(f.tables.conversation_memory_state[0].memory.current_customer_facts.find(x=>x.key===key)?.value,value);const generated=f.requests.find(x=>x.body?.systemInstruction?.parts?.[0]?.text?.includes('[EFFECTIVE_CUSTOMER_REQUIREMENTS]'));assert(generated);assert(JSON.stringify(generated.body).includes(initial),'prompt must retain the purpose answered by this clarification');assert(JSON.stringify(generated.body).includes(short),'prompt must include the latest answer');
});

test('Director current guidance correction after declarative advice persists latest facts without superseded recall',async()=>{
 const first=fixture('沿用桌上型電腦需求：二十多個瀏覽器分頁、文書和視像通話，不打機。請給一般選購建議。',{originalPreview:true,fullChain:true,answer:'先按多工負載比較記憶體，再按用途比較處理器與儲存空間。',semantic:providerWire({intent:'customer_guidance',requested_facts:[],customer_facts:[{key:'usage_scenario',value:{browser_tabs_open_simultaneously:20}}]})});await first.run();
 const value={browser_tabs_open_simultaneously:8};
 const f=fixture('其實只會開八個分頁，預算要節省，仍然是桌上型和不打機。請按這個更正調整建議，哪些升級可以暫緩？',{source:uuid(990),originalPreview:true,fullChain:true,previous:first.tables,history:first.tables.messages,answer:'按目前八個分頁與節省預算的需求，可先暫緩高階處理器和額外儲存升級，先確認現有配置是否足夠。',semantic:providerWire({intent:'customer_guidance',requested_facts:[],customer_facts:[{key:'usage_scenario',value},{key:'budget_preference',value:'節省'}]})});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));
 assert.equal(f.commits[0]?.metadata.response_route,'customer_guidance',JSON.stringify({events:f.events,meta:f.commits[0]?.metadata}));
 assert(!f.commits[0]?.content.includes('項目記錄'));assert(!f.commits[0]?.content.includes('20'));
 const memory=f.tables.conversation_memory_state[0].memory;
 assert.deepEqual(memory.current_customer_facts.find(x=>x.key==='usage_scenario')?.value,value);
 assert(memory.active_constraints.every(x=>!x.includes('browser_tabs_open_simultaneously\\\":20')),'old active constraint must not override the new request');
 assert(memory.cancelled_or_superseded.some(x=>JSON.stringify(x.value).includes('browser_tabs_open_simultaneously')&&JSON.stringify(x.value).includes('20')),'superseded customer fact remains historical only');
 const commerce=f.tables.conversation_commerce_state[0].state;
 assert.deepEqual(commerce.customer_constraints.customer_reported_facts.usage_scenario.value,value);
});

// Task1C request resolution regressions. These are synthetic source records and
// deliberately stale but structurally valid semantic proposals. They exercise
// the complete handler, not a helper reimplementation or a Hosted replay.
function task1cModelDocument({model='CW-SUL70BA',price=4680,stock=7,currentness='current',tenant='34',regions=['hong_kong'],publication='published',score=.97,id='resolved-model-document'}={}) {
 const content=`商品型號: ${model}\n品牌: Fixture Home\n描述: 3/4匹窗口式冷氣\n功能: 製冷、送風及除濕\n銷售價: HK$${price.toLocaleString('en-US')}\n庫存: ${stock}`;
 return {document_id:id,title:model,source_type:'Product',document_score:score,
  authority:{tenant_id:tenant,publication_state:publication,currentness,entity_ids:[model],regions,version:'isolated-request-resolution-v1'},
  evidence:[{document_id:id,chunk_id:id+'-full',chunk_type:'full_content',score,content}]};
}
function task1cRagDocuments(...documents) {return {success:true,context_found:true,selected_documents:documents,citations:[]};}
const task1cSemanticFact=(subject,facets)=>({context_encoding:'semantic_fields_v3',operation:'ASK_FACT',confidence:.98,
 language:'zh-TW',intent:'other',topic:subject,customer_correction:false,additive:false,
 transaction_state:'unknown',payment_state:'unknown',booking_state:'unknown',fulfillment_state:'unknown',
 requested_facts:facets,explicit_negations:[],customer_facts:[],referents:[],
 ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null},
 entities:subject?[{name:subject,kind:'physical_product',confidence:.98,entity_ref:'',category_hint:null,sku:null,model:null,quantity:null,unit:null,
  capabilities:{requires_delivery:false,supports_pickup:false,requires_installation:false,requires_booking:false,requires_quote:false,
   requires_site_check:false,digital_fulfilment:false,recurring_billing:false,rental_return:false,customization:false}}]:[],
 containers:[],strings:[],numbers:[],booleans:[]});
function task1cObservedRequest(f,{subject,facets,exclude=[]}) {
 const calls=f.requests.filter(r=>r.url.includes('context-search'));
 assert.equal(calls.length,1,'one new visitor request must produce one scoped retrieval: '+JSON.stringify({
  commits:f.commits.map(c=>({route:c.metadata.response_route,code:c.metadata.source_error_code,failure:c.metadata.execution_failure})),
  failures:f.events.filter(event=>/error|fail|reject|exception/iu.test(JSON.stringify(event))),
  stages:f.events.flat().filter(value=>typeof value==='string').slice(-8),
  requests:f.requests.map(r=>new URL(r.url).pathname)}));
 const query=calls[0].body.query;assert.equal(typeof query,'string');
 let parsed=null;try{parsed=JSON.parse(query)}catch{}
 if(parsed&&typeof parsed==='object'){
  assert.equal(parsed.topic,subject,query);assert.deepEqual(parsed.requested_facts,facets,query);
 }else{
  const markers={price:/(?:幾錢|几钱|多少錢|多少钱|價錢|价钱|價格|价格|售價|售价|\bprice\b|\bcost\b|how much)/iu,
   stock:/(?:有冇貨|有沒有貨|有没有货|庫存|库存|現貨|现货|\bstock\b|\binventory\b|\bavailability\b)/iu,
   features:/(?:功能|特點|特点|\bfeatures?\b)/iu};
  const observed=Object.keys(markers).filter(facet=>markers[facet].test(query));
  assert.deepEqual(observed.sort(),[...facets].sort(),'retrieval changed the latest requested facet: '+query);
 }
 assert(query.includes(subject),query);
 for(const phrase of exclude)assert(!query.includes(phrase),'obsolete subject/facet leaked into the RAG request: '+query);
 return {query,parsed};
}
function task1cCommittedAnswer(f,{source,document='resolved-model-document',currentness='current'}) {
 assert.equal(f.commits.length,1,JSON.stringify({commits:f.commits,events:f.events}));
 const reply=f.commits[0],meta=reply.metadata;
 assert.equal(meta.response_route,'canonical_kb_direct_answer',JSON.stringify({route:meta.response_route,failure:meta.execution_failure,gates:catalogueGateEvents(f),
  scope:meta.kb_request_contract,trace:meta.current_grounding_target,grounding:f.events.filter(e=>/named_product_identity|grounding_selection|authority_reason/iu.test(JSON.stringify(e)))}));
 assert.notEqual(meta.generation_success,false);assert.notEqual(meta.degraded,true);
 assert.equal(meta.citation_lineage.selected_document_id,document);
 assert.deepEqual(meta.citation_lineage.evidence_chunk_ids,[document+'-full']);
 assert.equal(meta.reference_authority.provenance.currentness,currentness);
 assert.equal(meta.b2_source_message_id,source);assert.equal(meta.b2_commit_source,'commit_ai_reply_tx');
 assert.equal(meta.b2_expected_company_id,'3d6e17b5-ec79-4f75-aa7f-eaa824ff8493');
 const query=f.requests.find(r=>r.url.includes('context-search')).body.query,receipt=meta.kb_request_contract;
 assert.equal(receipt?.version,'current-factual-request-1');assert.equal(receipt.source_message_id,source);
 assert.equal(receipt.query_sha256,hash(query));assert.equal(receipt.query_char_count,query.length);
 assert(!Object.hasOwn(receipt,'query')&&!Object.hasOwn(receipt,'question'),'safe receipt must not duplicate complete customer text');
 const expectedGate=meta.kb_fact_proof?'B2_ALLOW_CURRENT_KB_SELLING_PRICE':'B2_ALLOW';
 assert(catalogueGateEvents(f).some(e=>e.source_message_id===source&&e.gate_decision==='allow'&&e.gate_code===expectedGate&&e.commit_attempted===true),JSON.stringify(catalogueGateEvents(f)));
 assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')).length,1,'direct source renderer needs only the semantic model attempt');
 return reply;
}
async function task1cAssertReplay(f) {
 const rag=f.requests.filter(r=>r.url.includes('context-search')).length;
 const models=f.requests.filter(r=>r.url.endsWith(':generateContent')).length;
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
 assert.equal(f.requests.filter(r=>r.url.includes('context-search')).length,rag);
 assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')).length,models);
}

for(const model of ['CW-SUL70BA','NX-482A'])test('Task1C resolved request full handler: explicit model price defeats stale feature proposal '+model,async()=>{
 const source=uuid(model==='CW-SUL70BA'?3001:3002);
 const f=fixture(`${model} 幾錢？`,{source,originalPreview:true,fullChain:true,
  originalRagResponse:task1cRagDocuments(task1cModelDocument({model})),semantic:task1cSemanticFact(model,['features'])});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));
 task1cObservedRequest(f,{subject:model,facets:['price'],exclude:['"features"','training','permission']});
 const reply=task1cCommittedAnswer(f,{source});assert(reply.content.includes(model));assert.match(reply.content,/HK\$4,680/);
 assert.equal(reply.metadata.answer_kind,'price');assert.equal(reply.metadata.kb_fact_proof?.value,4680);
 assert.equal(reply.metadata.kb_fact_proof?.currency,'HKD');assert.equal(reply.metadata.kb_fact_proof?.model,model);
 assert(!reply.content.includes('製冷、送風及除濕'),'previous feature intent replaced the price answer');
 await task1cAssertReplay(f);
});

test('Task1C resolved request full handler: features then bare price then bare stock use new facets and fresh evidence',async()=>{
 const first=fixture('CW-SUL70BA 有咩功能？',{source:uuid(3010),originalPreview:true,fullChain:true,
  originalRagResponse:task1cRagDocuments(task1cModelDocument()),semantic:task1cSemanticFact('CW-SUL70BA',['features'])});
 await first.run();task1cObservedRequest(first,{subject:'CW-SUL70BA',facets:['features']});
 const initial=task1cCommittedAnswer(first,{source:uuid(3010)});assert.match(initial.content,/製冷|除濕/);
 const price=fixture('幾錢？',{source:uuid(3011),originalPreview:true,fullChain:true,previous:first.tables,
  history:first.tables.messages.slice().reverse(),originalRagResponse:task1cRagDocuments(task1cModelDocument({price:4980})),
  semantic:task1cSemanticFact('CW-SUL70BA',['features'])});
 await price.run();task1cObservedRequest(price,{subject:'CW-SUL70BA',facets:['price'],exclude:['"features"']});
 const priceReply=task1cCommittedAnswer(price,{source:uuid(3011)});assert.match(priceReply.content,/HK\$4,980/);assert(!priceReply.content.includes('4,680'));
 assert.equal(priceReply.metadata.kb_request_contract.resolution,'follow_up');assert.equal(priceReply.metadata.kb_request_contract.subject_source_message_id,uuid(3010));
 assert.deepEqual(priceReply.metadata.kb_request_contract.requested_fact_classes,['price']);
 const stock=fixture('有冇貨？',{source:uuid(3012),originalPreview:true,fullChain:true,previous:price.tables,
  history:price.tables.messages.slice().reverse(),originalRagResponse:task1cRagDocuments(task1cModelDocument({price:4980,stock:3})),
  semantic:task1cSemanticFact('CW-SUL70BA',['price'])});
 await stock.run();task1cObservedRequest(stock,{subject:'CW-SUL70BA',facets:['stock'],exclude:['"price"','"features"']});
 const stockReply=task1cCommittedAnswer(stock,{source:uuid(3012)});
 assert.equal(stockReply.metadata.kb_request_contract.resolution,'follow_up');assert.equal(stockReply.metadata.kb_request_contract.subject_source_message_id,uuid(3010));
 assert.deepEqual(stockReply.metadata.kb_request_contract.requested_fact_classes,['stock']);
 assert.match(stockReply.content,/(?:庫存數量|库存数量|stock quantity)[:：]\s*3/iu);assert(!stockReply.content.includes('4,980'));
 assert(stockReply.metadata.unresolved_fact_fields.includes('stock'),'recorded count must not establish live availability');
 assert.equal(stockReply.metadata.kb_fact_proof,undefined);
 assert(stockReply.metadata.recorded_kb_facts.some(v=>v.field==='stock_quantity'&&v.value===3&&v.currentness==='unverified'));
 await task1cAssertReplay(stock);
});

for(const [question,subject,name,spu,sku,amount,id] of [
 ['另外，轻量冲锋衣几钱？','轻量冲锋衣','轻量化户外冲锋衣','P002','P002-NV-XL',2100,3020],
 ['How much is Harbor Summit Jacket?','Harbor Summit Jacket','Harbor Summit Jacket','HJ310','HJ310-NV-XL',1290,3021],
])test('Task1C resolved request full handler: explicit new named product owns query and answer '+subject,async()=>{
 const seed=catalogueRetainedSeed(subject===name?'Harbor Jacket':subject,name);
 const catalogue=catalogueRagFixture({name,spu,sku,price:amount}).selected_documents[0];
 catalogue.document_id='resolved-catalogue-document';catalogue.evidence[0].document_id=catalogue.document_id;catalogue.evidence[0].chunk_id=catalogue.document_id+'-full';
 // Higher-ranked old product is deliberately first; retrieval order is not
 // authority to reuse the old topic, price or feature facet.
 const f=fixture(question,{...seed,source:uuid(id),originalPreview:true,fullChain:true,
  originalRagResponse:task1cRagDocuments(task1cModelDocument({score:.99}),catalogue),semantic:task1cSemanticFact('CW-SUL70BA',['features'])});
 const before=structuredClone(f.tables.conversation_commerce_state);
 await f.run();task1cObservedRequest(f,{subject,facets:['price'],exclude:['CW-SUL70BA','"features"','training','permission']});
 const reply=task1cCommittedAnswer(f,{source:uuid(id),document:'resolved-catalogue-document',currentness:'unknown'});
 assert(reply.content.includes(name)&&reply.content.includes(sku));assert(reply.content.includes('CNY '+amount.toLocaleString('en-US')));
 assert(!reply.content.includes('CW-SUL70BA')&&!reply.content.includes('4,680'));
 assert(!reply.metadata.kb_fact_proof);assert.deepEqual(reply.metadata.authoritative_kb_facts,[]);
 assert(reply.metadata.recorded_kb_facts.every(v=>v.document_id==='resolved-catalogue-document'&&v.chunk_id==='resolved-catalogue-document-full'&&v.currentness==='unverified'));
 // The existing writer may advance row revision and customer-source recency
 // after an explicit topic marker. That is not a new merchant/customer fact.
 // Preserve every business value; authorize the answer against the real latest
 // revision instead of claiming that this whole lookup performed zero writes.
 const business=rows=>rows.map(row=>({...row.state,entities:row.state.entities.map(({provenance,...entity})=>entity)}));
 assert.deepEqual(business(f.tables.conversation_commerce_state),business(before),'lookup must not rewrite retained customer requirements');
 assert.equal(reply.metadata.b2_expected_revision,f.tables.conversation_commerce_state[0].revision);
 await task1cAssertReplay(f);
});

test('Task1C resolved request full handler: same model with unknown currentness remains a recorded HKD price',async()=>{
 const source=uuid(3030),f=fixture('CW-SUL70BA 幾錢？',{source,originalPreview:true,fullChain:true,
  originalRagResponse:task1cRagDocuments(task1cModelDocument({currentness:'unknown'})),semantic:task1cSemanticFact('CW-SUL70BA',['price'])});
 await f.run();task1cObservedRequest(f,{subject:'CW-SUL70BA',facets:['price']});
 const reply=task1cCommittedAnswer(f,{source,currentness:'unknown'});assert.match(reply.content,/HK\$4,680/);
 assert.equal(reply.metadata.answer_kind,'listed_price_unverified');assert(!reply.metadata.kb_fact_proof);
 assert.match(reply.content,/唔係已核實|並非已核實|并非已核实|未核實|未核实|unverified/iu);
 assert(!reply.metadata.authoritative_kb_facts.some(v=>v.currentness_at_answer==='current'));
});

for(const [kind,changes] of [['foreign-tenant',{tenant:'99'}],['historical',{currentness:'historical'}],['wrong-subject',{model:'NX-482A'}]])test('Task1C resolved request full handler: current scope still rejects '+kind,async()=>{
 const source=uuid(3040),f=fixture('CW-SUL70BA 幾錢？',{source,originalPreview:true,fullChain:true,
  originalRagResponse:task1cRagDocuments(task1cModelDocument(changes)),semantic:task1cSemanticFact('CW-SUL70BA',['features'])});
 await f.run();task1cObservedRequest(f,{subject:'CW-SUL70BA',facets:['price']});
 assert(!f.commits.some(c=>/4,680/.test(c.content)),JSON.stringify(f.commits));
 assert(!f.commits.some(c=>c.metadata.kb_fact_proof||c.metadata.citation_lineage?.selected_document_id==='resolved-model-document'));
 assert(!f.requests.some(r=>r.url.endsWith(':generateContent')&&!r.body?.generationConfig?.responseSchema),'ineligible source reached draft generation');
});

for(const result of ['stale_authorized_revision','tenant_mismatch'])test('Task1C resolved request full handler: direct price preserves final CAS denial '+result,async()=>{
 const f=fixture('CW-SUL70BA 幾錢？',{source:uuid(3050),originalPreview:true,fullChain:true,rpcResult:result,
  originalRagResponse:task1cRagDocuments(task1cModelDocument()),semantic:task1cSemanticFact('CW-SUL70BA',['price'])});
 await f.run();task1cObservedRequest(f,{subject:'CW-SUL70BA',facets:['price']});assert.equal(f.commits.length,0);
 const attempts=f.requests.filter(r=>r.url.endsWith('/commit_ai_reply_tx'));
 assert(attempts.length>0,'the guarded final commit must be attempted');
 assert(attempts.every(r=>r.body.p_metadata.b2_source_message_id===uuid(3050)&&r.body.p_metadata.b2_expected_company_id==='3d6e17b5-ec79-4f75-aa7f-eaa824ff8493'));
});

for(const resolution of ['supported','unsupported'])test('Task1C resolved request full handler: genuine v3 proposal reaches complete-question verifier '+resolution,async()=>{
 const subject='Harbor Care Premium',source=uuid(3060),answer='Harbor Care Premium includes inspection and collection.';
 const semantic=task1cSemanticFact(subject,['included service scope']);semantic.entities[0].kind='service';
 const document={document_id:'resolved-service-document',title:subject,source_type:'Service',document_score:.95,
  authority:{tenant_id:'34',publication_state:'published',currentness:'unknown'},
  evidence:[{document_id:'resolved-service-document',chunk_id:'resolved-service-full',chunk_type:'full_content',score:.95,content:answer}]};
 const question='Could you explain Harbor Care Premium?';
 const f=fixture(question,{source,originalPreview:true,fullChain:true,semantic,originalRagResponse:task1cRagDocuments(document),answer,verifierResolution:resolution});
 await f.run();const retrieval=f.requests.filter(r=>r.url.includes('context-search'));assert.equal(retrieval.length,1);
 assert(retrieval[0].body.query.includes(subject));
 const generation=f.requests.find(r=>r.url.endsWith(':generateContent')&&!r.body.generationConfig.responseSchema);
 assert(generation,'current request must reach governed generation');
 assert(generation.body.systemInstruction.parts[0].text.includes('[CURRENT_FACTUAL_REQUEST]'));
 const verifier=f.requests.find(r=>r.body?.generationConfig?.responseSchema?.properties?.grounded);
 assert(verifier,'complete-question verifier is required');assert(JSON.stringify(verifier.body).includes(question));
 assert(JSON.stringify(verifier.body).includes('COMPLETE current request'));
 assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')).length,3,'semantic, generation and verifier only');
 if(resolution==='supported'){
  assert.equal(f.commits[0]?.content,answer);assert.equal(f.commits[0].metadata.citation_lineage.selected_document_id,document.document_id);
  assert.equal(f.commits[0].metadata.kb_request_contract.query_sha256,hash(retrieval[0].body.query));
 }else{
  assert(!f.commits.some(c=>c.content===answer));assert.equal(f.commits[0]?.metadata.source_error_code,'LLM_GROUNDING_REJECTED');
 }
});

test('Task1C resolved request full handler: oversized mixed request preserves conditions and never falls back to a shorter paid query',async()=>{
 const seed=catalogueRetainedSeed();
 const retained=seed.previous.conversation_commerce_state[0].state.entities.find(e=>e.attributes.product_name==='轻量冲锋衣');
 retained.constraints=Object.fromEntries(Array.from({length:6},(_,i)=>['requirement_'+i,('customer-condition-'+i+' ').repeat(13).trim()]));
 const before=structuredClone(retained.constraints);
 const question='Explain how to compare jacket materials and check the price of 轻量冲锋衣.';
 const f=fixture(question,{...seed,source:uuid(3070),originalPreview:true,fullChain:true,
  semantic:task1cSemanticFact('轻量冲锋衣',['price']),originalRagResponse:catalogueRagFixture()});
 await f.run();assert.equal(f.commits.length,1,JSON.stringify({commits:f.commits,events:f.events}));
 assert(f.commits[0].metadata.safe_assumptions?.includes('query_context_limit'),JSON.stringify(f.commits[0].metadata));
 assert.equal(f.commits[0].metadata.knowledge_state,'tool_failure');
 assert.equal(f.requests.filter(r=>r.url.includes('context-search')).length,0,'must not drop the conditions and query a shorter subset');
 assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')).length,1,'bounded failure cannot dispatch generation or verifier');
 assert(!f.commits[0].metadata.citation_lineage&&!f.commits[0].metadata.kb_fact_proof);
 const after=f.tables.conversation_commerce_state[0].state.entities.find(e=>e.attributes.product_name==='轻量冲锋衣');
 assert.deepEqual(after.constraints,before,'oversized lookup erased retained customer requirements');
});

test('Task1C resolved request full handler: canonical referent beyond recent history reaches generation and verifier with the same subject',async()=>{
 const seed=catalogueRetainedSeed(),model='CW-SUL70BA',oldSource=uuid(3080),source=uuid(3081);
 const retained=seed.previous.conversation_commerce_state[0].state.entities[0];
 retained.model=model;retained.attributes.product_name=model;retained.provenance.source_message_id=oldSource;
 const semantic=task1cSemanticFact(null,['energy label']);semantic.referents=[{ref:retained.entity_id,source:'persistent_state',confidence:.98}];
 const document=task1cModelDocument({id:'resolved-old-subject-current-evidence'});
 document.evidence[0].content=`商品型號: ${model}\n能源資料: 請參閱官方能源標籤；現有記錄未列出能源級別。`;
 const question='佢嘅能源資料係點？',answer=`${model} 的能源資料請參閱官方能源標籤；現有記錄未列出能源級別。`;
 const oldRow={id:oldSource,conversation_id:ticket,role:'visitor',content:model+' 介紹一下',created_at:'2026-10-13T01:00:00.000Z',is_recalled:false,metadata:{}};
 const intervening=Array.from({length:130},(_,i)=>({id:uuid(5000+i),conversation_id:ticket,role:'visitor',content:'thanks',created_at:new Date(Date.parse(oldRow.created_at)+(i+1)*1000).toISOString(),is_recalled:false,metadata:{}}));
 const f=fixture(question,{...seed,history:[...intervening.reverse(),oldRow],source,originalPreview:true,fullChain:true,semantic,
  originalRagResponse:task1cRagDocuments(document),answer});
 await f.run();assert.equal(f.commits[0]?.content,answer,JSON.stringify({commits:f.commits,events:f.events.filter(e=>String(e).includes("P2_DIAG"))}));
 assert(f.tables.messages.findIndex(row=>row.id===oldSource)>100,'original customer source remains in storage beyond the recent query window');
 const rag=f.requests.filter(r=>r.url.includes('context-search'));assert.equal(rag.length,1);assert(rag[0].body.query.includes(model));
 const generation=f.requests.find(r=>r.url.endsWith(':generateContent')&&!r.body.generationConfig.responseSchema);assert(generation);
 const system=generation.body.systemInstruction.parts[0].text;
 assert(system.includes('[CURRENT_FACTUAL_REQUEST]')&&system.includes('"subject":"'+model+'"'));
 const verifier=f.requests.find(r=>r.body?.generationConfig?.responseSchema?.properties?.grounded);assert(verifier);
 const verifierText=verifier.body.contents.flatMap(c=>c.parts).map(p=>p.text??'').join('\n');
 const scope=JSON.parse(verifierText.split('\n').find(line=>line.startsWith('{"question":')));
 assert.equal(scope.followup?.subject,model,'retrieved raw customer source anchors the resolved question');
 assert(scope.followup?.prior_question.includes(model));
 assert.equal(scope.followup?.prior_answer,'','old answers must not become merchant evidence');
 assert.equal(scope.resolved_request.original_question,question);
 assert.equal(scope.resolved_request.resolved_question,model+' '+question.normalize('NFKC'));
 assert.equal(scope.resolved_request.subject,model);
 assert.deepEqual(scope.resolved_request.requested_facts,['energy label']);
 assert.equal(scope.resolved_request.resolution,'follow_up');
 assert.equal(f.commits[0].metadata.citation_lineage.selected_document_id,document.document_id);
 assert.equal(f.commits[0].metadata.kb_request_contract.subject_source_message_id,oldSource);
 assert.equal(f.commits[0].metadata.kb_request_contract.query_sha256,hash(rag[0].body.query));
 assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')).length,3);
 await task1cAssertReplay(f);
});

// Task1 semantic context: controlled v4 proposals traverse the real handler,
// source recovery, retrieval, generation/verifier and Memory persistence. These
// fixtures establish source behavior, not live model/provider acceptance.
const task1SemanticContextDemand=(question,patch={})=>({
 question,source_quote:question,subject_refs:[],source_type:'product',requested_facts:[],constraints:{},
 customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null},...patch,
});
const task1SemanticContextWire=(demands,patch={})=>providerWireV5({
 language:'zh-HK',intent:'merchant_facts',requested_facts:[...new Set(demands.flatMap(demand=>demand.requested_facts))],
 demands,...patch,
},'ASK_FACT');

function v2PartialRecoveryFixture(options={}) {
 const model='AX-QZ81',priceQuestion=model+' 幾錢？',stockQuestion='有冇現貨？';
 const document=task1cModelDocument({model,price:1290,stock:7,currentness:'unknown',id:'v2-recorded-price'});
 const rejected=model+' costs HK$9,999,999 and 88 units are in stock.';
 return fixture(options.question??priceQuestion+stockQuestion,{source:uuid(8201),originalPreview:true,fullChain:true,
  answers:[rejected,rejected],originalRagResponse:task1cRagDocuments(document),
  semantic:task1SemanticContextWire([
   task1SemanticContextDemand(priceQuestion,{subject_refs:[model],requested_facts:['price']}),
   task1SemanticContextDemand(stockQuestion,{subject_refs:[model],requested_facts:['availability']}),
  ],{topic:model}),...options});
}
function v2RetryCalls(f) {
 const calls=f.requests.filter(item=>item.url.endsWith(':generateContent'));
 const semantic=calls.filter(item=>item.body?.systemInstruction?.parts?.[0]?.text?.includes('multilingual commerce semantic interpreter'));
 const drafts=calls.filter(item=>!item.body?.generationConfig?.responseSchema&&!semantic.includes(item));
 const verifiers=calls.filter(item=>item.body?.generationConfig?.responseSchema?.properties?.grounded);
 return {calls,semantic,drafts,verifiers};
}
function v2BoundEvidence(call) {
 const system=call.body.systemInstruction.parts[0].text;
 const evidence=system.match(/\[KB_EVIDENCE_JSON\]\n([^]*?)\n\[\/KB_EVIDENCE_JSON\]/u)?.[1];
 assert(evidence,'governed generation lost bound KB evidence');
 return JSON.parse(evidence);
}
const v2PartialDemandResolutions=[
 {demand_id:'demand-1',status:'partial',evidence_ids:['E1']},
 {demand_id:'demand-2',status:'unavailable',evidence_ids:[]},
];
function v1139RecoveryFixture(options={}) {
 const model='CW-SUL70BA',feature='Panasonic '+model+' 有咩主要功能？',suitability='西斜約80呎房間用呢款是否合適？';
 const document=task1cModelDocument({model,currentness:'unknown',id:'v1139-feature-record'});
 document.evidence[0].content='商品型號: '+model+'\n品牌: Panasonic\n描述: 3/4匹窗口式冷氣，R32製冷劑，四合一抗菌過濾網，左右自動送風、睡眠模式及獨立抽濕\n功能: 變頻、淨冷';
 const rejected=model+' 係3/4匹窗口式冷氣，西斜房熱負荷較高，所以80呎一定要現場再判斷。';
 return fixture(feature+suitability,{source:uuid(8391),originalPreview:true,fullChain:true,captureEvidence:true,answer:rejected,originalRagResponse:task1cRagDocuments(document),
  semantic:task1SemanticContextWire([task1SemanticContextDemand(feature,{requested_facts:['features'],constraints:{brand:'Panasonic',name:model}}),
   task1SemanticContextDemand(suitability,{requested_facts:['product_suitability'],constraints:{brand:'Panasonic',name:model,room_orientation:'west-facing',room_size:{value:80}}})],{topic:model}),...options});
}
const v1139DemandResolutions=[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']},{demand_id:'demand-2',status:'unavailable',evidence_ids:[]}];
test('11:39 class: rejected draft preserves source-bound features and explicitly retains unresolved suitability',async()=>{
 const f=v1139RecoveryFixture({verifierGrounded:false,verifierResolution:'partial',verifierIds:['E1'],verifierDemandResolutions:v1139DemandResolutions});
 const result=await f.run();assert.equal(result.status,200,JSON.stringify({result,commits:f.commits,events:f.events.slice(-12)}));assert.equal(f.commits.length,1);
 const reply=f.commits[0],meta=reply.metadata;assert.equal(meta.response_route,'canonical_kb_partial_recovery');assert.match(reply.content,/CW-SUL70BA/);assert.match(reply.content,/3\/4匹窗口式冷氣|變頻、淨冷/);
 assert.match(reply.content,/適合|适合|suitability/iu);assert.match(reply.content,/未能核實|未能核实|unverified/iu);assert(!reply.content.includes('熱負荷較高')&&!reply.content.includes('一定要'));
 assert.deepEqual(meta.partial_recovery.demand_outcomes.map(item=>[item.demand_id,item.status]),[['demand-1','partial'],['demand-2','unavailable']]);
 assert(meta.factual_evidence_coverage.find(item=>item.id==='demand-2')?.missing_reasons.includes('requested_condition_not_supported_by_source'));
 assert.equal(meta.grounding_rejection_receipt?.stage,'semantic_claims');assert.equal(meta.grounding_rejection_receipt?.unsupported_claim_count,1);
 // The actual existing reviewer text is private evidence, never an approved
 // claim, a new free-text error code, or customer-visible message metadata.
 const reviewerDetails=f.tables.rag_trace.filter(row=>row.kb_source==="protected_pipeline_diagnostic"&&
   row.retrieved_chunks.stage==="grounding_reviewer_specifics");
 assert.equal(reviewerDetails.length,1,"one rejected reviewer output for this generation");
 const reviewerPayload=reviewerDetails[0].retrieved_chunks;
 assert.equal(reviewerPayload.payload.capture_state,"CAPTURED");
 const reviewer=JSON.parse(reviewerPayload.payload.body);
 assert.equal(reviewer.contract,"c3-reviewer-specifics-v1");
 assert.equal(reviewer.failure_code,"unsupported_semantic_claim");
 assert.equal(reviewer.unsupported_claim_count,1);
 assert.deepEqual(reviewer.unsupported_claims,["unsupported merchant claim"]);
 assert.equal(reviewer.model_text,null,"content rejection stores named claims, not entire original text");
 assert(!("decision_receipt" in reviewerPayload));
 assert(!JSON.stringify(meta).includes("unsupported merchant claim"));
 assert.equal(f.requests.filter(item=>item.url.includes('context-search')).length,1);assert.equal(f.requests.filter(item=>item.url.endsWith('/commit_ai_reply_tx')).length,1);
 assert.deepEqual(catalogueGateEvents(f).map(item=>[item.gate_decision,item.gate_code,item.commit_attempted]),[['allow','B2_ALLOW',true]]);
});
test('11:39 class: malformed per-demand verifier shape is identified and stays inside existing verifier retry budget',async()=>{
 const malformed={grounded:true,unsupported_claims:[],evidence_chunk_ids:['E1'],question_resolution:'partial',demand_resolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']},{demand_id:'demand-2',status:'unavailable',evidence_ids:['E1']}]};
 const valid={grounded:false,unsupported_claims:['unsupported suitability claim'],evidence_chunk_ids:['E1'],question_resolution:'partial',demand_resolutions:v1139DemandResolutions};
 const f=v1139RecoveryFixture({verifierResponses:[malformed,valid]});const result=await f.run();assert.equal(result.status,200,JSON.stringify({result,commits:f.commits,events:f.events.slice(-12)}));
 const {semantic,drafts,verifiers}=v2RetryCalls(f);assert.equal(semantic.length,1);assert.equal(drafts.length,1);assert.equal(verifiers.length,2);assert.equal(f.requests.filter(item=>item.url.includes('context-search')).length,1);
 assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.response_route,'canonical_kb_partial_recovery');
 const invalidEvent=f.events.flat().find(event=>typeof event==='string'&&event.includes('grounding_verifier_demand_resolution_invalid'));
 assert(invalidEvent&&invalidEvent.includes('unavailable_cannot_cite_evidence'));
});

for(const fault of ["demand_resolution_shape","verifier_output_shape"])test(
 '11:39 supervisor: two malformed verifier decisions still retain exact source-bound feature facts: '+fault,async()=>{
 const invalid=fault==="demand_resolution_shape"?
  {grounded:true,unsupported_claims:[],evidence_chunk_ids:["E1"],question_resolution:"partial",
   demand_resolutions:[{demand_id:"demand-1",status:"supported",evidence_ids:["E1"]},
    {demand_id:"demand-2",status:"unavailable",evidence_ids:["E1"]}]}:
  {grounded:"unrecognized",unsupported_claims:[],evidence_chunk_ids:["E1"],
   question_resolution:"partial",demand_resolutions:v1139DemandResolutions};
 const f=v1139RecoveryFixture({verifierResponses:[invalid,invalid]});
 const result=await f.run();assert.equal(result.status,200,JSON.stringify({result,commits:f.commits}));
 const {semantic,drafts,verifiers}=v2RetryCalls(f);
 assert.equal(semantic.length,1);assert.equal(drafts.length,1);
 assert.equal(verifiers.length,2,"only the existing one verifier-shape retry is allowed");
 assert.equal(f.requests.filter(item=>item.url.includes("context-search")).length,1);
 assert.equal(f.commits.length,1);
 const reply=f.commits[0],meta=reply.metadata;
 assert.equal(meta.response_route,"canonical_kb_partial_recovery",JSON.stringify({reply,events:f.events.slice(-9)}));
 assert.match(reply.content,/CW-SUL70BA/);
 assert.match(reply.content,/變頻、淨冷|3\/4匹窗口式冷氣/);
 assert.match(reply.content,/適合|适合|suitability/iu);
 assert.match(reply.content,/未能(?:可靠)?核實|尚未能可靠核实|not been verified/iu);
 assert(!reply.content.includes("熱負荷較高")&&!reply.content.includes("一定要"));
 assert(!/HK\$|現價|已預約|已付款|已安排評估/.test(reply.content),"unverified facts were promoted");
 assert.equal(meta.grounding_rejection_receipt?.stage,fault);
 const snippets=f.tables.rag_trace.filter(row=>row.kb_source==="protected_pipeline_diagnostic"&&
   row.retrieved_chunks.stage==="grounding_reviewer_specifics");
 assert.equal(snippets.length,2,"both rejected reviewer attempts must be retained");
 const first=snippets.map(row=>row.retrieved_chunks);
 assert.deepEqual(first.map(row=>JSON.parse(row.payload.body).attempt),[1,2]);
 assert(first.every(row=>row.payload.capture_state==="CAPTURED"&&!row.decision_receipt));
 assert(first.every(row=>JSON.parse(row.payload.body).model_text_capture_state==="CAPTURED"));
 assert(first.every(row=>typeof JSON.parse(row.payload.body).model_text==="string"));
 assert(!JSON.stringify(meta).includes("PROVIDER_PARSED_MODEL_TEXT_NOT_HTTP_RAW"));

 assert.deepEqual(meta.partial_recovery.demand_outcomes.map(x=>[x.demand_id,x.status]),[
  ["demand-1","partial"],["demand-2","unavailable"]]);
 assert.equal(meta.partial_recovery.demand_outcomes[0].reason,"source_recorded_features_independent_shape_recovery");
 assert(!/仍待核實[^\n]*商品功能/u.test(reply.content),"already answered features were presented as entirely unknown");
 assert.equal(f.requests.filter(item=>item.url.endsWith("/commit_ai_reply_tx")).length,1);
 assert.deepEqual(catalogueGateEvents(f).map(x=>[x.gate_decision,x.gate_code,x.commit_attempted]),[
  ["allow","B2_ALLOW",true]]);
 const protectedLogs=f.tables.rag_trace.filter(x=>x.kb_source==="protected_pipeline_diagnostic");
 for(const gate of ["semantic_validation","grounding_verdict","recovery_decision","b2_verdict"])
  assert(protectedLogs.some(x=>x.retrieved_chunks.stage===gate),"missing protected gate "+gate);
 const recovery=protectedLogs.find(x=>x.retrieved_chunks.stage==="recovery_decision").retrieved_chunks.decision_receipt;
 assert.equal(recovery.outcome,"fallback_selected");assert.equal(recovery.selected_fallback,"canonical_kb_partial_recovery");
 assert.deepEqual(recovery.per_demand.map(x=>[x.demand_id,x.status]),[
  ["demand-1","partial"],["demand-2","unavailable"]]);
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
});
test('V2 exact-fact retry: one bounded second draft uses the same E1 and commits verified human wording once',async()=>{
 const answer='AX-QZ81 嘅已發布商品資料記錄 HK$1,290。呢個金額未核實係現價；現貨庫存亦待商家確認。';
 const f=v2PartialRecoveryFixture({answers:['AX-QZ81 costs HK$9,999,999 and 88 units are in stock.',answer],
  verifierResolution:'partial',verifierIds:['E1'],verifierDemandResolutions:v2PartialDemandResolutions});
 const result=await f.run();assert.equal(result.status,200,JSON.stringify({result,commits:f.commits,events:f.events.slice(-8)}));
 assert.equal(f.commits.length,1);const reply=f.commits[0];assert.equal(reply.content,answer,'first rejected draft reached the customer');
 assert.equal(reply.metadata.grounding_verification?.question_resolution,'partial');
 assert.deepEqual(reply.metadata.grounding_verification?.demand_resolutions,v2PartialDemandResolutions);
 assert.deepEqual(reply.metadata.unresolved_fact_fields,['demand-1','demand-2']);
 assert.deepEqual(reply.metadata.citations.map(item=>item.document_id),['v2-recorded-price']);
 assert(!reply.metadata.kb_fact_proof);assert.deepEqual(f.tables.conversation_commerce_state.flatMap(row=>row.state.quotes),[]);
 const {calls,semantic,drafts,verifiers}=v2RetryCalls(f);
 assert.equal(calls.length,4,'only semantic, rejected draft, one retry and one verifier may dispatch');
 assert.equal(semantic.length,1);assert.equal(drafts.length,2);assert.equal(verifiers.length,1);
 assert.deepEqual(v2BoundEvidence(drafts[0]),v2BoundEvidence(drafts[1]),'retry changed E1 authority or content');
 assert.deepEqual(v2BoundEvidence(drafts[1]).map(item=>item.id),['E1']);
 assert.equal(v2BoundEvidence(drafts[1])[0].source_authority.currentness,'unknown');
 assert.deepEqual(drafts[0].body.contents,drafts[1].body.contents,'retry altered the customer input');
 assert(drafts[1].body.systemInstruction.parts[0].text.includes('[FACTUAL_RETRY]'));
 assert(drafts[1].body.generationConfig.maxOutputTokens<=1024,'retry output budget exceeded');
 const verifierInput=JSON.stringify(verifiers[0].body.contents);
 assert(verifierInput.includes(answer)&&!verifierInput.includes('9,999,999'),'verifier received rejected draft instead of retry');
 assert.equal(f.requests.filter(item=>item.url.includes('context-search')).length,1);
 assert.equal(f.requests.filter(item=>item.url.endsWith('/commit_ai_reply_tx')).length,1);
 assert.deepEqual(catalogueGateEvents(f).map(item=>[item.gate_decision,item.gate_code,item.commit_attempted]),[['allow','B2_ALLOW',true]]);
 assert.equal(f.tables.c3_memory_reply_lifecycle_receipt.length,1,'retry duplicated Memory finalization');
 const memory=f.tables.conversation_memory_state[0].memory;
 assert(memory.question_lifecycle.some(item=>item.source_message_id===uuid(8201)&&item.status==='pending'));
 assert(!memory.question_lifecycle.some(item=>item.source_message_id===uuid(8201)&&item.status==='resolved'));
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
 assert.equal(v2RetryCalls(f).calls.length,4);assert.equal(f.tables.c3_memory_reply_lifecycle_receipt.length,1);
});
test('V2 exact-fact retry: second unsupported draft falls back once without a verifier or a new KB request',async()=>{
 const f=v2PartialRecoveryFixture();const result=await f.run();assert.equal(result.status,200,JSON.stringify(result));
 assert.equal(f.commits.length,1);const reply=f.commits[0];assert.equal(reply.metadata.response_route,'canonical_kb_partial_recovery');
 assert(!reply.content.includes('9,999,999')&&!reply.content.includes('88 units'));
 assert(reply.metadata.failed_generation_request_id?.endsWith(':factual-retry'));
 const {calls,semantic,drafts,verifiers}=v2RetryCalls(f);
 assert.equal(calls.length,3);assert.equal(semantic.length,1);assert.equal(drafts.length,2);assert.equal(verifiers.length,0);
 assert.deepEqual(v2BoundEvidence(drafts[0]),v2BoundEvidence(drafts[1]));
 assert.equal(f.requests.filter(item=>item.url.includes('context-search')).length,1);
 assert.equal(f.requests.filter(item=>item.url.endsWith('/commit_ai_reply_tx')).length,1);
 assert.deepEqual(catalogueGateEvents(f).map(item=>[item.gate_decision,item.gate_code,item.commit_attempted]),[['allow','B2_ALLOW',true]]);
 assert.equal(f.tables.c3_memory_reply_lifecycle_receipt.length,1);
 assert(f.tables.conversation_memory_state[0].memory.question_lifecycle.some(item=>item.source_message_id===uuid(8201)&&item.status==='pending'));
});
test('V2 retry guard: semantic grounding rejection does not dispatch another generation',async()=>{
 const answer='AX-QZ81 嘅已發布商品資料記錄 HK$1,290。呢個金額未核實係現價；現貨庫存亦待商家確認。';
 const f=v2PartialRecoveryFixture({answers:[answer],verifierGrounded:false,verifierResolution:'partial',
  verifierIds:['E1'],verifierDemandResolutions:v2PartialDemandResolutions});
 const result=await f.run();assert.equal(result.status,200,JSON.stringify(result));
 const {calls,semantic,drafts,verifiers}=v2RetryCalls(f);
 assert.equal(calls.length,3);assert.equal(semantic.length,1);assert.equal(drafts.length,1);assert.equal(verifiers.length,1);
 assert(f.events.flat().some(value=>typeof value==='string'&&value.includes('grounding_semantic_rejected')));
 assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.response_route,'canonical_kb_partial_recovery');
 assert.notEqual(f.commits[0].content,answer);assert.equal(f.requests.filter(item=>item.url.includes('context-search')).length,1);
 assert.equal(f.requests.filter(item=>item.url.endsWith('/commit_ai_reply_tx')).length,1);
 assert.deepEqual(catalogueGateEvents(f).map(item=>[item.gate_decision,item.gate_code,item.commit_attempted]),[['allow','B2_ALLOW',true]]);
 assert.equal(f.tables.c3_memory_reply_lifecycle_receipt.length,1);
 assert(f.tables.conversation_memory_state[0].memory.question_lifecycle.some(item=>item.source_message_id===uuid(8201)&&item.status==='pending'));
});
test('V2 partial recovery: rejected multi-demand draft preserves source-recorded price and pending live stock',async()=>{
 const f=v2PartialRecoveryFixture();const result=await f.run();
 assert.equal(result.status,200,JSON.stringify(result));assert.equal(f.commits.length,1);
 const reply=f.commits[0],meta=reply.metadata;
 assert.equal(meta.response_route,'canonical_kb_partial_recovery',JSON.stringify({content:reply.content,meta}));
 assert.match(reply.content,/AX-QZ81/);assert.match(reply.content,/HK\$1,290/);
 assert.match(reply.content,/來源記錄|来源记录|source.recorded/iu);
 assert.match(reply.content,/現貨|现货|live stock/iu);
 assert.match(reply.content,/未核實|未核实|unverified/iu);
 assert(!/9,999,999|88 units/.test(reply.content),'the rejected draft was reused');
 assert.deepEqual(meta.partial_recovery.demand_outcomes.map(item=>[item.demand_id,item.status]),
  [['demand-1','partial'],['demand-2','unavailable']]);
 assert.deepEqual(meta.citations.map(item=>item.document_id),['v2-recorded-price']);
 assert.equal(meta.recorded_kb_facts.find(item=>item.field==='price_amount').value,1290);
 assert(meta.recorded_kb_facts.every(item=>item.demand_id==='demand-1'&&item.source_message_id===uuid(8201)&&item.currentness==='unverified'));
 assert(!meta.kb_fact_proof);assert.deepEqual(meta.authoritative_kb_facts,[]);
 assert(meta.unresolved_fact_fields.includes('demand-2'));
 assert.equal(meta.source_error_code,'LLM_GROUNDING_REJECTED');
 assert(meta.kb_request_contract,'failed generation must retain the safe retrieval request trace');
 assert(f.events.flat().some(value=>typeof value==='string'&&value.includes('grounding_exact_fact_rejected')));
 assert.equal(f.requests.filter(item=>item.url.includes('context-search')).length,1);
 assert.equal(f.requests.filter(item=>item.url.endsWith(':generateContent')).length,3,'semantic and exactly two rejected generations; no verifier call');
 assert.equal(meta.b2_source_message_id,uuid(8201));assert.equal(meta.b2_commit_source,'commit_ai_reply_tx');
 const gates=catalogueGateEvents(f);assert.deepEqual(gates.map(item=>[item.gate_decision,item.gate_code,item.commit_attempted]),[['allow','B2_ALLOW',true]]);
 const memory=f.tables.conversation_memory_state[0].memory;
 assert(memory.question_lifecycle.some(item=>item.source_message_id===uuid(8201)&&item.status==='pending'));
 assert(!memory.question_lifecycle.some(item=>item.source_message_id===uuid(8201)&&item.status==='resolved'));
 assert.deepEqual(f.tables.conversation_commerce_state.flatMap(row=>row.state.quotes),[]);
 const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
 assert.equal(f.requests.filter(item=>item.url.includes('context-search')).length,1);
 assert.equal(f.requests.filter(item=>item.url.endsWith(':generateContent')).length,3);
});
test('V2 partial recovery: original visitor price question does not become a current quote or an unnecessary B2 denial',async()=>{
  // The customer is asking about a current price, not asserting a verified
  // quote. Repeating that question in an AI reply caused the observed Hosted
  // KNOWN_CONTEXT_RECONFIRMATION / quote denial and erased known recorded facts.
  // Keep the original question in the Visitor and demand lineage, not the reply.
  const price='AX-QZ81 現時售價為 HK$1,290？',stock='有冇現貨？';
  const f=v2PartialRecoveryFixture({question:price+stock,semantic:task1SemanticContextWire([
   task1SemanticContextDemand(price,{subject_refs:['AX-QZ81'],requested_facts:['price']}),
   task1SemanticContextDemand(stock,{subject_refs:['AX-QZ81'],requested_facts:['availability']}),
  ],{topic:'AX-QZ81'})});
  const result=await f.run();assert.equal(result.status,200,JSON.stringify({result,events:f.events.slice(-10)}));
  const gates=catalogueGateEvents(f);
  assert.deepEqual(gates.map(item=>[item.gate_decision,item.gate_code,item.commit_attempted]),
   [['allow','B2_ALLOW',true]],JSON.stringify({gates,commits:f.commits}));
  const writes=f.requests.filter(item=>item.url.endsWith('/commit_ai_reply_tx'));
  assert.equal(writes.length,1,'exactly one gated atomic commit');assert.equal(f.commits.length,1);
  const reply=f.commits[0],meta=reply.metadata;
  assert.equal(meta.response_route,'canonical_kb_partial_recovery');
  assert.match(reply.content,/AX-QZ81/);assert.match(reply.content,/HK\$1,290/);
  assert.match(reply.content,/來源記錄|来源记录|source.recorded/iu);
  assert.match(reply.content,/現貨|现货|live stock/iu);
  assert.match(reply.content,/待商家核實|待商家核实|待核實|待核实|verification pending/iu);
  assert(!reply.content.includes(price) && !reply.content.includes(stock),
   'AI must not echo raw customer questions as apparent quote/reconfirmation');
  assert(!/9,999,999|88 units|已確認有現貨|confirmed in stock/iu.test(reply.content));
  assert.deepEqual(meta.partial_recovery.demand_outcomes.map(item=>[item.demand_id,item.status]),
   [['demand-1','partial'],['demand-2','unavailable']]);
  assert(meta.recorded_kb_facts.some(item=>item.field==='price_amount' && item.value===1290 &&
   item.currentness==='unverified' && item.source_message_id===uuid(8201)));
  assert.deepEqual(meta.authoritative_kb_facts,[]);assert(!meta.kb_fact_proof);
  assert(meta.unresolved_fact_fields.includes('demand-1') && meta.unresolved_fact_fields.includes('demand-2'));
  assert.equal(f.requests.filter(item=>item.url.includes('context-search')).length,1);
  assert.equal(f.requests.filter(item=>item.url.endsWith(':generateContent')).length,3);
  assert(f.tables.conversation_memory_state[0].memory.question_lifecycle.some(item=>item.source_message_id===uuid(8201)&&item.status==='pending'));
  assert.deepEqual(f.tables.conversation_commerce_state.flatMap(row=>row.state.quotes),[]);
  const replay=await f.run();assert.equal(replay.body.idempotent,true);
  assert.equal(f.requests.filter(item=>item.url.endsWith('/commit_ai_reply_tx')).length,1);
  assert.equal(f.commits.length,1);
});
for(const [guard,option,expected] of [
 ['human control',{humanAfterFirstDraft:true},'human_control'],
 ['superseded source',{newSourceAfterFirstDraft:true},'superseded_source'],
 ['stale revision',{rpcResult:'stale_authorized_revision'},'stale_authorized_revision'],
 ['unknown RPC acknowledgement',{rpcResult:'unrecognized_acknowledgement'},'unexpected_result'],
])test('V2 partial recovery: '+guard+' cannot trigger a second persistence attempt',async()=>{
 const f=v2PartialRecoveryFixture(option);const result=await f.run();
 assert.equal(f.commits.length,0,JSON.stringify({result,commits:f.commits}));
 assert(result.body.skipped===expected||String(result.body.error).includes(expected),JSON.stringify(result));
 const attempts=f.requests.filter(item=>item.url.endsWith('/commit_ai_reply_tx'));
 assert.equal(attempts.length,1,JSON.stringify({result,gates:catalogueGateEvents(f)}));
 assert.equal(attempts[0].body.p_metadata.response_route,'canonical_kb_partial_recovery');
 assert.equal(catalogueGateEvents(f).length,1,'control/CAS/unknown denial retried the clarification branch');
 assert.equal(f.requests.filter(item=>item.url.includes('context-search')).length,1);
 assert.equal(f.requests.filter(item=>item.url.endsWith(':generateContent')).length,3);
});
test('V2 partial recovery: constrained price retains the original unresolved clarification',async()=>{
 const price='AX-QZ81 兩件幾錢？',stock='有冇現貨？';
 const f=v2PartialRecoveryFixture({question:price+stock,semantic:task1SemanticContextWire([
  task1SemanticContextDemand(price,{subject_refs:['AX-QZ81'],requested_facts:['price'],constraints:{quantity:2}}),
  task1SemanticContextDemand(stock,{subject_refs:['AX-QZ81'],requested_facts:['availability']}),
 ],{topic:'AX-QZ81'})});
 const result=await f.run();assert.equal(result.status,200,JSON.stringify(result));assert.equal(f.commits.length,1);
 const reply=f.commits[0];assert.equal(reply.metadata.response_route,'grounding_recovery_clarification');
 assert(!reply.metadata.recorded_kb_facts);assert(!/1,290|9,999,999/.test(reply.content));
 assert.deepEqual(reply.metadata.unresolved_fact_fields,['demand-1','demand-2']);
 const query=f.requests.find(item=>item.url.includes('context-search')).body.query;
 const lines=query.split('\n');assert.equal(lines.length,2);
 assert(lines[0].includes('AX-QZ81')&&lines[0].includes(price.normalize('NFKC')));
 assert.match(lines[0],/(?:^|[.;] )quantity: 2(?:$|[.;])/,'recovery stripped the requested quantity');
 assert(lines[1].includes('AX-QZ81')&&lines[1].includes(stock.normalize('NFKC'))&&lines[1].includes('availability'));
 assert.equal(f.requests.filter(item=>item.url.endsWith(':generateContent')).length,2);
});
test('V2 partial recovery: foreign-tenant evidence cannot become a recovered price',async()=>{
 const f=v2PartialRecoveryFixture({originalRagResponse:task1cRagDocuments(task1cModelDocument({model:'AX-QZ81',price:1290,tenant:'99',currentness:'unknown',id:'foreign-recovery-price'}))});
 await f.run();
 assert(!f.commits.some(reply=>reply.metadata.response_route==='canonical_kb_partial_recovery'||reply.metadata.recorded_kb_facts?.length));
 assert(!f.commits.some(reply=>/1,290|9,999,999/.test(reply.content)));
 assert(!f.requests.some(item=>item.url.endsWith(':generateContent')&&!item.body?.generationConfig?.responseSchema));
});
function task1SemanticContextPrompt(f){
 const generation=f.requests.find(request=>request.url.endsWith(':generateContent')&&!request.body?.generationConfig?.responseSchema);
 assert(generation,'the complete request must reach governed generation');
 const system=generation.body.systemInstruction.parts[0].text;
 const block=system.split('[CURRENT_FACTUAL_REQUEST]\n')[1];assert(block,'generation is missing the unified current request');
 return {generation,system,request:JSON.parse(block.split('\n')[0])};
}
function task1SemanticContextCommitted(f,result,answer,document){
 assert.equal(result.status,200,JSON.stringify({result,events:f.events.slice(-8)}));
 assert.equal(f.commits.length,1,JSON.stringify({commits:f.commits,events:f.events.slice(-8)}));
 const reply=f.commits[0];assert.equal(reply.content,answer,JSON.stringify(reply.metadata));
 assert.equal(reply.metadata.citation_lineage?.selected_document_id,document);
 assert.equal(reply.metadata.b2_commit_source,'commit_ai_reply_tx');assert.notEqual(reply.metadata.generation_success,false);
 const memory=f.tables.conversation_memory_state[0]?.memory;assert(memory,'the answered customer request must have durable Memory');
 return {reply,memory};
}

// Current-topic applicability is separate from historical source existence.
// All names, records and model responses here are isolated fixtures. In the
// negative case the semantic provider confidently chooses a real older subject
// and retrieval can even supply that subject's price; neither proves that the
// customer's bare follow-up still refers to it.
function task3TopicSwitchFixture({source,question='How much?',referent='AX-QZ81',documents,answer}={}) {
 const oldSource=uuid(7301),newSource=uuid(7303),older='AX-QZ81',newer='Harbor field pack';
 const history=[
  {id:uuid(7304),role:'assistant',content:newer+' has a roll-top closure.',created_at:'2026-10-13T01:03:00.000Z',
   metadata:{source_message_id:newSource,control_commit:'ai',response_route:'canonical_kb_direct_answer',
    factual_request_subject:newer,citation_lineage:{selected_document_id:'earlier-pack-features',evidence_chunk_ids:['earlier-pack-features-full']}}},
  {id:newSource,role:'visitor',content:newer+' features?',created_at:'2026-10-13T01:02:00.000Z',metadata:{}},
  {id:uuid(7302),role:'assistant',content:'A processing problem prevented an answer; the question remains unresolved.',created_at:'2026-10-13T01:01:00.000Z',
   metadata:{source_message_id:oldSource,control_commit:'ai',response_route:'terminal_failure_recovery',generation_success:false}},
  {id:oldSource,role:'visitor',content:older+' price?',created_at:'2026-10-13T01:00:00.000Z',metadata:{}},
 ].map(row=>({...row,conversation_id:ticket,is_recalled:false}));
 const f=fixture(question,{source,originalPreview:true,fullChain:true,history,
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{question:referent+' price?',subject_refs:[referent],requested_facts:['price']})],
   {language:'en',topic:referent,referents:[{ref:referent,source:question.includes(referent)?'current_turn':'prior_turn',confidence:.98}]}),
  originalRagResponse:documents,...(answer?{answer,
   verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}]}:{})});
 return {f,source,oldSource,newSource,older,newer};
}
function task3TopicSwitchQuery(f,subject,excluded){
 const calls=f.requests.filter(request=>request.url.includes('context-search'));
 assert.equal(calls.length,1,'the factual follow-up must make one fresh subject-bound query');
 const query=calls[0].body.query;
 assert.equal(query.split('\n').length,1,'only the current subject may reach KB');
 assert(query.endsWith('. '+subject+'. price'),'the bound subject and exact price facet must remain: '+query);
 assert.equal(f.commits[0].metadata.kb_request_contract.subject_count,1);
 assert(!calls[0].body.query.includes(excluded),'superseded conversational subject reached retrieval');
 return calls[0];
}
test('Task3 topic-switch v5: a confident older reference cannot query or commit its genuine price',async()=>{
 const c=task3TopicSwitchFixture({source:uuid(7310),documents:task1cRagDocuments(task1cModelDocument({model:'AX-QZ81',price:5432,id:'older-price-record'}))});
 const result=await c.f.run();assert.equal(result.status,200,JSON.stringify(result));
 task3TopicSwitchQuery(c.f,c.newer,c.older);
 assert.equal(c.f.commits.length,1);const reply=c.f.commits[0];
 assert(!reply.content.includes(c.older)&&!reply.content.includes('5,432'),'an available older price was substituted for the new product');
 assert.notEqual(reply.metadata.factual_request_subject,c.older);
 assert(!(reply.metadata.recorded_kb_facts??[]).some(fact=>fact.model===c.older||fact.value===5432));
 const memory=c.f.tables.conversation_memory_state[0]?.memory;assert(memory,'the same-ticket request must retain its state');
 const anchors=(memory.factual_read_anchors??[]).filter(anchor=>anchor.source_message_id===c.source);
 assert(anchors.length>0,'the current read must retain its customer-bound subject');
 assert(anchors.every(anchor=>anchor.subjects.includes(c.newer)&&!anchor.subjects.includes(c.older)&&anchor.subject_source_message_ids.includes(c.newSource)));
 const questions=memory.question_lifecycle.filter(item=>item.source_message_id===c.source);
 assert(questions.length>0&&questions.every(item=>item.status==='pending'),'an older product price must not resolve the new product question');
 await task1cAssertReplay(c.f);
});
test('Task3 topic-switch v5: correct newer named subject receives fresh price evidence',async()=>{
 const c=task3TopicSwitchFixture({source:uuid(7311),referent:'Harbor field pack',
  answer:'Harbor field pack costs HK$1,290.',
  documents:task1cRagDocuments(task1cModelDocument({model:'Harbor field pack',price:1290,id:'newer-price-record'}))});
 const result=await c.f.run();assert.equal(result.status,200,JSON.stringify(result));
 task3TopicSwitchQuery(c.f,c.newer,c.older);
 assert.equal(c.f.commits.length,1);const reply=c.f.commits[0];
 assert(reply.content.includes(c.newer)&&reply.content.includes('1,290'),JSON.stringify(reply));
 assert(!reply.content.includes(c.older));assert.equal(reply.metadata.factual_request_subject,c.newer);
 assert.equal(reply.metadata.kb_request_contract.subject_source_message_id,c.newSource);
 assert.equal(reply.metadata.citation_lineage.selected_document_id,'newer-price-record');
 assert.equal(reply.metadata.b2_commit_source,'commit_ai_reply_tx');
 const anchor=c.f.tables.conversation_memory_state[0]?.memory.factual_read_anchors?.find(anchor=>anchor.source_message_id===c.source);
 assert(anchor?.subjects.includes(c.newer)&&anchor.subject_source_message_ids.includes(c.newSource));
 await task1cAssertReplay(c.f);
});
test('Task3 topic-switch v5: an explicit return to the older product remains valid',async()=>{
 const c=task3TopicSwitchFixture({source:uuid(7312),question:'Back to AX-QZ81, how much?',
  documents:task1cRagDocuments(task1cModelDocument({model:'AX-QZ81',price:5432,id:'explicit-return-price'}))});
 const result=await c.f.run();assert.equal(result.status,200,JSON.stringify(result));
 task3TopicSwitchQuery(c.f,c.older,c.newer);
 const reply=task1cCommittedAnswer(c.f,{source:c.source,document:'explicit-return-price'});
 assert(reply.content.includes(c.older)&&reply.content.includes('5,432'));assert(!reply.content.includes(c.newer));
 assert.equal(reply.metadata.kb_request_contract.resolution,'explicit');
 assert.equal(reply.metadata.kb_request_contract.subject_source_message_id,c.source);
 await task1cAssertReplay(c.f);
});

function task2PolicyDocument(id,content,patch={}) {
 return {document_id:id,title:'客戶服務政策',source_type:'Policy',document_score:.96,
  authority:{tenant_id:'34',publication_state:'published',currentness:'current',regions:['hong_kong'],version:'isolated-evidence-v1'},
  evidence:[{document_id:id,chunk_id:id+'-full',chunk_type:'full_content',score:.96,content}],...patch};
}
test('Task2 evidence: KB transport rejects oversize query before credentials or network',async()=>{
 const f=fixture('unused'),{fetchKBRag}=f.load(path.join(root,'supabase/functions/_shared/kb-client.ts'));
 const unreachable=new Proxy({},{get(){throw Error('scope/credential accessed before query budget validation');}});
 for(const query of ['x'.repeat(1001),'中'.repeat(700)]){
  const result=await fetchKBRag({query,top_k:5},unreachable,unreachable);assert.equal(result.error_code,'KB_QUERY_BUDGET_EXCEEDED');
 }
 assert.equal(f.requests.length,0);
});
function task2PricePolicyFixture(options={}) {
 const model='CW-SUL70BA',priceQuestion=`${model} 幾錢？`,discountQuestion='有冇會員折扣？',deliveryQuestion='訂購後一般多久可送貨？';
 const question=priceQuestion+discountQuestion+deliveryQuestion;
 const answer=`${model} 現時售價為 HK$4,680。會員購買可享九五折，特價商品除外。一般於訂購後三至五個工作天送貨，離島需另行確認。`;
 return fixture(question,{source:uuid(8101),originalPreview:true,fullChain:true,answer,
  verifierIds:['E1','E2','E3'],verifierDemandResolutions:[
   {demand_id:'demand-1',status:'supported',evidence_ids:['E1']},
   {demand_id:'demand-2',status:'supported',evidence_ids:['E2']},
   {demand_id:'demand-3',status:'supported',evidence_ids:['E3']}],
  semantic:task1SemanticContextWire([
   task1SemanticContextDemand(priceQuestion,{subject_refs:[model],requested_facts:['price']}),
   task1SemanticContextDemand(discountQuestion,{source_type:'policy',requested_facts:['membership_discount']}),
   task1SemanticContextDemand(deliveryQuestion,{source_type:'policy',requested_facts:['delivery_time']}),
  ],{topic:model}),originalRagResponse:task1cRagDocuments(task1cModelDocument({id:'task2-price'}),
   task2PolicyDocument('task2-discount','會員購買一般商品可享九五折，特價商品除外。'),
   task2PolicyDocument('task2-delivery','一般商品於訂購後三至五個工作天送貨，離島需另行確認。')),...options});
}
test('Task2 evidence: actual handler retains price and both applicable policy sources in one complete answer',async()=>{
 const f=task2PricePolicyFixture();const result=await f.run();
 const {reply,memory}=task1SemanticContextCommitted(f,result,`CW-SUL70BA 現時售價為 HK$4,680。會員購買可享九五折，特價商品除外。一般於訂購後三至五個工作天送貨，離島需另行確認。`,null);
 assert.equal(f.requests.filter(request=>request.url.includes('context-search')).length,1);
 assert.deepEqual(reply.metadata.citations.map(item=>item.document_id),['task2-price','task2-discount','task2-delivery']);
 assert.deepEqual(reply.metadata.citation_lineage.source_bindings.map(item=>item.demand_ids),[['demand-1'],['demand-2'],['demand-3']]);
 assert.equal(reply.metadata.reference_authority,null);assert.equal(reply.metadata.reference_authorities.length,3);
 assert.deepEqual(reply.metadata.unresolved_fact_fields,[]);
 assert.equal(reply.metadata.grounding_verification.question_resolution,'supported');
 const nextQuestion='CW-SUL70BA 係咩品牌？';
 const next=fixture(nextQuestion,{source:uuid(8102),originalPreview:true,fullChain:true,previous:f.tables,history:f.tables.messages,
  answer:'CW-SUL70BA 的品牌是 Fixture Home。',verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}],
  semantic:task1SemanticContextWire([task1SemanticContextDemand(nextQuestion,{subject_refs:['CW-SUL70BA'],requested_facts:['brand']})],{topic:'CW-SUL70BA'}),
  originalRagResponse:task1cRagDocuments(task1cModelDocument({id:'task2-next-brand'}))});
 assert.equal((await next.run()).status,200);
 assert(next.tables.conversation_memory_state[0].memory.grounded_reference_lineage.some(item=>item.document_id==='task2-delivery'),
  'next-turn canonical Memory must retain the delivered policy source lineage');
});

for(const [name,options] of [
 ['omitted demand',{verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}]}],
 ['unknown evidence alias',{verifierIds:['E99']}],
 ['partial receipt with falsely complete child demands',{verifierResolution:'partial'}],
 ['unsupported fee using the valid selling-price amount',{answer:'CW-SUL70BA 現時售價為 HK$4,680。CW-SUL70BA 現時送貨收費 HK$4,680。會員可享九五折，特價商品除外。一般三至五個工作天送貨，離島需確認。'}],
])test('Task2 evidence: actual handler rejects '+name,async()=>{
 const f=task2PricePolicyFixture(options);const result=await f.run();
 assert.equal(f.commits.length,1);assert(['LLM_GROUNDING_REJECTED','LLM_INVALID_OUTPUT','B2_SUPERVISION_BLOCKED'].includes(f.commits[0].metadata.source_error_code),JSON.stringify({result,reply:f.commits[0]}));
 assert.notEqual(f.commits[0].content,options.answer);
 const pending=f.tables.conversation_memory_state[0]?.memory.question_lifecycle.find(item=>item.source_message_id===uuid(8101));
 assert.notEqual(pending?.status,'resolved');
});

test('Task2 evidence: actual handler cites only the policy actually used by the verifier',async()=>{
 const question='普通訂單一般幾時送到？',answer='一般訂單於付款後三至五個工作天送貨，離島需另行確認。';
 const f=fixture(question,{source:uuid(8110),originalPreview:true,fullChain:true,answer,verifierIds:['E2'],
  verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E2']}],
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'policy',requested_facts:['delivery_period']})]),
  originalRagResponse:task1cRagDocuments(task2PolicyDocument('unrelated-policy','會員可參加專屬活動。'),task2PolicyDocument('used-policy',answer))});
 const result=await f.run();const {reply}=task1SemanticContextCommitted(f,result,answer,'used-policy');
 assert.deepEqual(reply.metadata.citations.map(item=>item.document_id),['used-policy']);
 assert.equal(reply.metadata.reference_authorities.length,1);
});

test('Task2 evidence: actual handler preserves supported region while another region remains unavailable',async()=>{
 const price='CW-SUL70BA 幾錢？',hk='香港訂購後一般幾時送貨？',tw='台灣可唔可以送？',question=price+hk+tw;
 const answer='CW-SUL70BA 現時售價為 HK$4,680。香港一般訂單於付款後三至五個工作天送貨。台灣送貨安排目前未能確認。';
 const f=fixture(question,{source:uuid(8111),originalPreview:true,fullChain:true,answer,verifierResolution:'partial',verifierIds:['E1','E2'],
  verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']},{demand_id:'demand-2',status:'supported',evidence_ids:['E2']},{demand_id:'demand-3',status:'unavailable',evidence_ids:[]}],
  semantic:task1SemanticContextWire([task1SemanticContextDemand(price,{subject_refs:['CW-SUL70BA'],requested_facts:['price']}),task1SemanticContextDemand(hk,{source_type:'policy',requested_facts:['delivery_period']}),
   task1SemanticContextDemand(tw,{source_type:'policy',requested_facts:['delivery_region']})]),
  originalRagResponse:task1cRagDocuments(task1cModelDocument({id:'hk-price'}),task2PolicyDocument('hk-delivery','香港一般訂單於付款後三至五個工作天送貨。'))});
 const result=await f.run();const {reply}=task1SemanticContextCommitted(f,result,answer,null);
 assert.deepEqual(reply.metadata.citations.map(item=>item.document_id),['hk-price','hk-delivery']);
 assert.deepEqual(reply.metadata.unresolved_fact_fields,['demand-3']);assert.equal(reply.metadata.grounding_verification.question_resolution,'partial');
});

test('Task2 evidence: unresolved same-scope policy conflict fails complete-answer verification',async()=>{
 const question='未開封的一般商品付款後幾日內可退？';
 const a=task2PolicyDocument('returns-seven','一般商品未開封，可於付款後七日內退回。');
 const b=task2PolicyDocument('returns-thirty','一般商品未開封，可於付款後三十日內退回。');
 a.authority.claims=[{key:'return_days',value:'7'}];b.authority.claims=[{key:'return_days',value:'30'}];
 const f=fixture(question,{source:uuid(8112),originalPreview:true,fullChain:true,answer:'一般商品未開封，可於付款後三十日內退回。',
  verifierGrounded:false,verifierIds:[],verifierResolution:'unsupported',
  verifierDemandResolutions:[{demand_id:'demand-1',status:'unavailable',evidence_ids:[]}],
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'policy',requested_facts:['returns_period']})]),
  originalRagResponse:task1cRagDocuments(a,b)});
 const result=await f.run();assert.equal(f.commits[0]?.metadata.source_error_code,'LLM_GROUNDING_REJECTED',JSON.stringify({result,reply:f.commits[0]}));
 const prompt=task1SemanticContextPrompt(f);assert(prompt.system.includes('七日內')&&prompt.system.includes('三十日內'));
});

test('Task2 evidence: verifier receives the whole answer beyond the former tail cutoff',async()=>{
 const tail='未獲來源支持的額外保證。',answer='適用條件仍須逐項核對。'.repeat(350)+tail;
 const f=task2PricePolicyFixture({answer,verifierGrounded:false,verifierIds:[],verifierResolution:'unsupported',
  verifierDemandResolutions:[{demand_id:'demand-1',status:'unavailable',evidence_ids:[]},{demand_id:'demand-2',status:'unavailable',evidence_ids:[]},{demand_id:'demand-3',status:'unavailable',evidence_ids:[]}]});
 await f.run();const verifier=f.requests.find(request=>request.body?.generationConfig?.responseSchema?.properties?.grounded);
 assert(verifier);const text=JSON.stringify(verifier.body.contents);assert(text.includes(tail)&&text.length>3000);
 assert.equal(f.commits[0]?.metadata.source_error_code,'LLM_GROUNDING_REJECTED');assert.notEqual(f.commits[0].content,answer);
});
test('Task2 evidence: over-limit answer is rejected rather than partly verified',async()=>{
 const answer='說明'.repeat(6100),f=task2PricePolicyFixture({answer});await f.run();
 assert(!f.requests.some(request=>request.body?.generationConfig?.responseSchema?.properties?.grounded));
 assert.notEqual(f.commits[0]?.content,answer);assert.equal(f.commits[0]?.metadata.source_error_code,'LLM_GROUNDING_REJECTED');
});

for(const [question,id] of [['邊個牌子出嘅？',7101],['它是甚麼品牌？',7102]])test('Task1 semantic context: v4 unfamiliar brand follow-up retains the actual customer subject '+question,async()=>{
 const model='CW-SUL70BA',oldSource='a7c101ab-c401-4d8b-8c63-8a10701abcde',source=uuid(id);
 const old={id:oldSource,conversation_id:ticket,role:'visitor',content:`我想了解 ${model}。`,created_at:'2026-10-13T01:00:00.000Z',is_recalled:false,metadata:{}};
 const answer=`${model} 的品牌是 Fixture Home。`;
 const f=fixture(question,{source,originalPreview:true,fullChain:true,history:[old],answer,
  verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}],
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{question:`${model} 的品牌是甚麼？`,subject_refs:[model],requested_facts:['brand']})],
   {topic:model,referents:[{ref:model,source:'prior_turn',confidence:.98}]}),
  originalRagResponse:task1cRagDocuments(task1cModelDocument({id:'v4-brand-document'}))});
 const result=await f.run();const {reply,memory}=task1SemanticContextCommitted(f,result,answer,'v4-brand-document');
 const rag=f.requests.filter(request=>request.url.includes('context-search'));assert.equal(rag.length,1);
 const query=rag[0].body.query;
 assert.equal(query, [`${model} ${question}`.normalize('NFKC'),question.normalize('NFKC'),model,'brand'].join('. '));
 const generated=task1SemanticContextPrompt(f);assert.equal(generated.request.original_question,question);assert.equal(generated.request.subject,model);
 assert.equal(generated.request.subject_source_message_ids.length,1);assert.deepEqual(generated.request.demands[0].requested_facts,['brand']);
 // The real LLM privacy boundary redacts UUIDs. Exact source ownership remains
 // asserted against the server receipt and durable customer anchor below.
 assert.equal(reply.metadata.kb_request_contract.subject_source_message_id,oldSource);
 assert.equal(reply.metadata.kb_request_contract.query_sha256,hash(rag[0].body.query));
 const anchor=memory.factual_read_anchors?.find(item=>item.source_message_id===source);assert(anchor,'read follow-up was not retained');
 assert(anchor.subjects.includes(model));assert(anchor.subject_source_message_ids.includes(oldSource));
 assert(!(f.tables.conversation_commerce_state[0]?.state.entities??[]).some(entity=>entity.model===model),'a read-only reference became a purchase entity');
});

test('Task1 semantic context: v4 mixed personal order and product question preserves both demands without leaking the order into KB',async()=>{
 const source=uuid(7110),model='CW-SUL70BA',orderQuote='訂單 12354 出貨未？',productQuote=`${model} 有咩功能？`;
 const question=orderQuote+'另外 '+productQuote;
 const answer=`${model} 提供製冷、送風及除濕功能。我目前未能核實訂單 12354 的即時出貨狀態，需要商家查核。`;
 const f=fixture(question,{source,originalPreview:true,fullChain:true,answer,
  verifierResolution:'partial',verifierDemandResolutions:[{demand_id:'demand-1',status:'unavailable',evidence_ids:[]},{demand_id:'demand-2',status:'supported',evidence_ids:['E1']}],
  semantic:task1SemanticContextWire([
   task1SemanticContextDemand(orderQuote,{subject_refs:['12354'],source_type:'transaction',requested_facts:['order_status']}),
   task1SemanticContextDemand(productQuote,{subject_refs:[model],requested_facts:['features']}),
  ],{topic:model}),originalRagResponse:task1cRagDocuments(task1cModelDocument({id:'v4-mixed-features-document'}))});
 const result=await f.run();const {reply,memory}=task1SemanticContextCommitted(f,result,answer,'v4-mixed-features-document');
 const rag=f.requests.filter(request=>request.url.includes('context-search'));assert.equal(rag.length,1,'whole-turn order routing bypassed the product lookup');
 assert(!rag[0].body.query.includes('12354'));assert(!rag[0].body.query.includes('order_status'));
 const query=rag[0].body.query;
 assert.equal(query,[productQuote.normalize('NFKC'),model,'features'].join('. '),'only the non-transaction demand may be sent');
 const generated=task1SemanticContextPrompt(f);assert.equal(generated.request.original_question,question);assert.equal(generated.request.demands.length,2);
 assert.deepEqual(generated.request.demands.map(demand=>demand.source_type),['transaction','product']);
 assert.equal(generated.request.transaction_required,true);assert(generated.request.missing_evidence.some(item=>item.reason==='live_transaction_unavailable'));
 assert(generated.system.includes('Missing live transaction evidence remains unresolved'));
 const verifier=f.requests.find(request=>request.body?.generationConfig?.responseSchema?.properties?.grounded);assert(verifier,'mixed requests must reach the complete-question verifier');
 assert(JSON.stringify(verifier.body).includes('live_transaction_unavailable'));assert(JSON.stringify(verifier.body).includes('12354'));
 assert.equal(reply.metadata.kb_request_contract.demand_count,2);assert.equal(reply.metadata.kb_request_contract.transaction_required,true);
 assert(memory.question_lifecycle.some(item=>item.text.includes('12354')&&item.text.includes(model)),'Memory lost one part of the original request');
 assert(memory.question_lifecycle.some(item=>item.source_message_id===source&&item.status==='pending'),'partially answered order/product request was falsely resolved');
 assert.deepEqual(reply.metadata.unresolved_fact_fields,['demand-1']);
});

test('Task1 semantic context: v4 membership preserves policy demand and reaches KB without topical early return',async()=>{
 const question='會員等級？',source=uuid(7120),answer='會員分為基本會員及進階會員；基本會員適用一般購物，進階會員可參加會員活動。';
 const document={document_id:'v4-membership-policy',title:'會員等級',source_type:'FAQ',document_score:.97,
  authority:{tenant_id:'34',publication_state:'published',currentness:'current',regions:['hong_kong']},
  evidence:[{document_id:'v4-membership-policy',chunk_id:'v4-membership-policy-full',chunk_type:'full_content',score:.97,content:answer}]};
 const f=fixture(question,{source,originalPreview:true,fullChain:true,answer,
  verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}],
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{question:'會員有哪些等級，各級有甚麼分別？',source_type:'policy',requested_facts:['membership_tiers']})],{topic:'會員等級'}),
  originalRagResponse:task1cRagDocuments(document)});
 // Task2 now retains the FAQ as a policy candidate and verifies its actual
 // applicability/answer coverage. The proposal and verifier remain isolated.
 const result=await f.run();assert.equal(result.status,200,JSON.stringify(result));assert.equal(f.commits.length,1);
 const reply=f.commits[0],memory=f.tables.conversation_memory_state[0]?.memory;assert(memory);
 const rag=f.requests.filter(request=>request.url.includes('context-search'));assert.equal(rag.length,1,'short membership wording took the former fixed no-information exit');
 assert.equal(rag[0].body.query,['會員有哪些等級，各級有甚麼分別？'.normalize('NFKC'),question.normalize('NFKC'),'membership tiers','merchant policy and subject exceptions'].join('. '));
 const membershipRequest=task1SemanticContextPrompt(f).request;
 assert.equal(membershipRequest.demands.length,1);
 assert.deepEqual(membershipRequest.demands[0].subjects,[]);
 assert.deepEqual(membershipRequest.demands[0].requested_facts,['membership_tiers']);
 assert.equal(membershipRequest.demands[0].source_type,'policy');
 assert.equal(reply.content,answer);assert.equal(reply.metadata.citation_lineage.selected_document_id,document.document_id);
 assert.deepEqual(reply.metadata.grounding_verification.demand_resolutions,[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}]);
 assert.equal(reply.metadata.kb_request_contract.demand_count,1);assert.equal(reply.metadata.kb_request_contract.source_message_id,source);
 assert.equal(reply.metadata.kb_request_contract.query_sha256,hash(rag[0].body.query));assert.equal(reply.metadata.rag_api_status,'success');
 assert.notEqual(reply.metadata.response_route,'workflow5_topical_recovery');
 assert(memory.question_lifecycle.some(item=>item.source_message_id===source&&item.text===question.normalize('NFKC')),'Memory changed the original short question');
 const anchor=memory.factual_read_anchors.find(item=>item.source_message_id===source);assert(anchor);assert.equal(anchor.customer_text,question.normalize('NFKC'));
 assert.deepEqual(anchor.requested_facts,['membership_tiers']);
});

test('Task1 semantic context: v4 restores the first customer original after 130 intervening turns before querying KB',async()=>{
 const model='CW-SUL70BA',oldSource='b7c131ab-c401-4d8b-8c63-8a13701abcde',source=uuid(7131),question='最初嗰部係咩牌子？',answer=`最初提到的 ${model}，品牌是 Fixture Home。`;
 const old={id:oldSource,conversation_id:ticket,role:'visitor',content:`最初想了解的是 ${model}。`,created_at:'2026-10-13T01:00:00.000Z',is_recalled:false,metadata:{}};
 const history=Array.from({length:130},(_,i)=>({id:uuid(7200+i),conversation_id:ticket,role:'visitor',content:'thanks',
  created_at:new Date(Date.parse(old.created_at)+(i+1)*1000).toISOString(),is_recalled:false,metadata:{}})).reverse();
 history.push(old);
 const f=fixture(question,{source,originalPreview:true,fullChain:true,history,answer,
  verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}],
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{question:`${model} 的品牌是甚麼？`,subject_refs:[model],requested_facts:['brand']})],
   {topic:model,referents:[{ref:model,source:'prior_turn',confidence:.98}]}),
  originalRagResponse:task1cRagDocuments(task1cModelDocument({id:'v4-recovered-brand-document'}))});
 const result=await f.run();const {reply,memory}=task1SemanticContextCommitted(f,result,answer,'v4-recovered-brand-document');
 const semantic=f.requests.find(request=>request.body?.systemInstruction?.parts?.[0]?.text?.includes('You are a multilingual commerce semantic interpreter.'));assert(semantic);
 const semanticText=semantic.body.contents.flatMap(content=>content.parts).map(part=>part.text??'').join('\n');
 assert(semanticText.includes(old.content));assert(semanticText.includes('Recovered earlier original customer messages'));
 assert(f.tables.messages.findIndex(row=>row.id===oldSource)>100);
 const rag=f.requests.filter(request=>request.url.includes('context-search'));assert.equal(rag.length,1);
 assert.equal(rag[0].body.query,[`${model} 的品牌是甚麼？`.normalize('NFKC'),question.normalize('NFKC'),model,'brand'].join('. '));
 const generated=task1SemanticContextPrompt(f);assert.equal(generated.request.subject,model);assert.equal(generated.request.subject_source_message_ids.length,1);
 assert.equal(reply.metadata.kb_request_contract.subject_source_message_id,oldSource);
 assert(memory.factual_read_anchors.some(anchor=>anchor.source_message_id===source&&anchor.subject_source_message_ids.includes(oldSource)));
});


// Task3 100-turn: SOURCE-only real 100-utterance replay through existing
// Commerce reducer / C3 long-memory. Old privileged Production script is
// READ as phrases; never imported or executed. Not Hosted/Quality95 evidence.
test('Task3 original 100-turn dialogue preserves corrections and not-an-order boundary',()=>{
 const s=fs.readFileSync(path.join(root,'scripts/task9-tungyu-100turn-production-smoke.py'),'utf8');
 const m=s.match(/turns=\[([\s\S]*?)\]\s*\nassert len\(turns\)==100/);
 assert(m,'original 100-turn fixture unavailable');
 const turns=m[1].split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map((s,i)=>{
   assert(/^'.*',?$/.test(s),'malformed archived turn '+(i+1));
   return s.slice(1).replace(/',?$/,'').replace(/\\'/g,"'");
 });
 assert.equal(turns.length,100);assert.match(turns[87],/最後唔裝/);
 const f=fixture('source-only, no dispatch');
 const {createEmptyConversationCommerceState}=f.load(path.join(root,'supabase/functions/_shared/commerce-state-contract.ts'));
 const {reduceCommerceState}=f.load(path.join(root,'supabase/functions/_shared/commerce-state-reducer.ts'));
 const mem=f.load(path.join(root,'supabase/functions/_shared/conversation-long-memory.ts'));
 let state=createEmptyConversationCommerceState(),memory=null;const history=[];
 for(let turn=1;turn<=100;turn++){
  const id=uuid(8200+turn),time=new Date(Date.parse('2026-10-14T00:00:00Z')+60000*turn).toISOString(),p={source_type:'customer',source_message_id:id,recorded_at:time};
  const ev=[],entity=(key,category,qty,limits={})=>({entity_id:key,category,quantity:qty,status:'tentative',attributes:{quantity_basis:'customer_explicit'},constraints:limits,provenance:p});
  if(turn===2)ev.push({type:'ENSURE_ENTITY',entity:entity('ac:rooms','air_conditioner',3)});
  if(turn===11||turn===12)ev.push({type:'ADD_QUOTE',quote:{quote_id:'history-'+turn,entity_id:'ac:rooms',amount:turn===11?5788:5600,currency:'HKD',quote_type:'customer_reported_historical',validity_status:'historical',conditions:{merchant_verified:false},provenance:p}});
  if([16,84,88].includes(turn))ev.push({type:'SET_ENTITY_QUANTITY',entity_id:'ac:rooms',quantity:turn===84?3:2,provenance:p},{type:'ADD_CORRECTION',correction:turn===88?'FINAL living room cancelled':'temporary AC change '+turn});
  if(turn===21)ev.push({type:'ENSURE_ENTITY',entity:entity('fridge:home','refrigerator',1,{max_width_mm:600})});
  if(turn===24||turn===28)ev.push({type:'SET_ENTITY_CONSTRAINT',entity_id:'fridge:home',key:'max_width_mm',value:turn===24?595:598,provenance:p});
  if(turn===37)ev.push({type:'SET_DELIVERY',patch:{preferred_date:'Saturday',confirmed:false},provenance:p});
  if(turn===38||turn===39)ev.push({type:'SET_DELIVERY',patch:{address:'長沙灣幸福邨'+(turn===38?'A':'B')+'座12樓',confirmed:false},provenance:p});
  if(turn===61)ev.push({type:'ENSURE_ENTITY',entity:entity('washer:research','washing_machine',1)});
  if(turn===63)ev.push({type:'REMOVE_ENTITY_CONSTRAINT',entity_id:'fridge:home',key:'max_width_mm',provenance:p});
  if(turn===64)ev.push({type:'SET_ENTITY_CONSTRAINT',entity_id:'washer:research',key:'max_width_mm',value:600,provenance:p});
  if(turn===66)ev.push({type:'SET_ENTITY_STATUS',entity_id:'washer:research',status:'deferred',provenance:p});
  if(turn===91)ev.push({type:'SET_CONVERSION',patch:{funnel_stage:'quotation',quotation_status:'pending_verification',order_status:'none',payment_status:'none'}});
  if(turn===95)ev.push({type:'SET_DELIVERY',patch:{recipient_name:'陳太',recipient_phone:'6987 6543',confirmed:false},provenance:p});
  state=reduceCommerceState(state,ev);
  history.unshift({id,role:'visitor',content:turns[turn-1],created_at:time,is_recalled:false});
  memory=mem.buildCanonicalConversationMemory({previous:memory,conversation_id:ticket,company_id:uuid(1),source_message_id:id,commerce_state_revision:turn,commerce_state:state,newest_first:history.slice(0,12),visitor_turn_count:turn,source_created_at:time,next_memory_revision:turn});
  assert.equal(memory.memory_revision,turn,'memory revision '+turn);
  assert.equal(memory.updated_from_turn,turn,'turn index '+turn);
  assert.equal(memory.source_message_id,id,'source lineage '+turn);
  assert(mem.isCanonicalConversationMemory(memory),'invalid memory '+turn);
  assert.equal(memory.transaction_summary.order,'none','unconfirmed order '+turn);
  assert.equal(memory.transaction_summary.payment,'none','unconfirmed payment '+turn);
  if(turn>=16)assert.equal(memory.active_entities.find(e=>e.entity_id==='ac:rooms')?.quantity,turn>=84&&turn<88?3:2,'stale quantity '+turn);
  if(turn>=39)assert(memory.current_customer_facts.some(v=>/address/.test(v.key)&&String(v.value).includes('B座')&&!String(v.value).includes('A座')),'stale address '+turn);
  if(turn>=63)assert.equal(memory.active_entities.find(e=>e.entity_id==='fridge:home')?.current_requirements?.max_width_mm,undefined,'cancelled fridge constraint '+turn);
  if(turn>=66)assert(!memory.active_entities.some(e=>e.entity_id==='washer:research'),'deferred washer '+turn);
 }
 assert.equal(history.length,100);
 assert.equal(new Set(history.map(v=>v.id)).size,100);
 assert.equal(memory.transaction_summary.quotation,'pending_verification');
 assert.equal(state.delivery.address,'長沙灣幸福邨B座12樓');
 assert.equal(state.delivery.recipient_name,'陳太');
 assert.equal(state.delivery.recipient_phone,'6987 6543');
 assert(memory.historical_facts.some(v=>v.key==='quote:history-11'));
 assert(memory.historical_facts.some(v=>v.key==='quote:history-12'));
 assert(memory.latest_corrections.some(v=>v.includes('FINAL living room cancelled')));
 const context=mem.buildBoundedConversationContext(memory,history);
 assert(context.recent_turns<=mem.C3_RECENT_RAW_TURN_LIMIT);
 assert(context.block.includes('ac:rooms: 2'),'last correction missing in LLM memory');
 console.log('TASK3_100_TURNS|source=original_business_dialogue|turns=100|memory_snapshots=100|hosted=NOT_RUN|result=PASS');
});

test('Task3 source-bound T9–T12 handler shares the request, verifies a late match, and retains full trace lineage',async()=>{
 const history=[];
 const row=(n,role,content)=>({id:uuid(9000+n),conversation_id:ticket,role,content,
  created_at:new Date(Date.UTC(2026,9,13,0,0,n)).toISOString(),is_recalled:false,metadata:{}});
 history.push(row(1,'visitor','你哋有冇冷氣機賣？'),row(2,'visitor','大金2匹有什麼選擇？'));
 for(const [turn,question,spec,model,constraints] of [
  [9,'Panasonic 3/4匹 有什麼選擇?', '0.75匹','CW-SUL70BA',{horsepower:[{unit:'匹',value:'3/4'}]}],
  [10,'咁有冇 1匹?', '1.0匹','CW-SUL90BA',{horsepower:{value:'1'}}],
  [11,'咁有冇 1匹?', '1.0匹','CW-SUL90BA',{}],
  [12,'Panasonic 1匹 有什麼選擇?', '1.0匹','CW-SUL90BA',{brand:['Panasonic'],horsepower:['1匹']}],
 ]){
  const answer='Panasonic '+model+' 是 '+spec+' 的冷氣機。';
  const product=(brand,model,i)=>{
   const id='task3-option-'+i;
   const chunk=(k,chunk_type)=>({document_id:id,chunk_id:id+'-'+k,chunk_type,score:.95,
    content:'Brand: '+brand+'\nCategory: 冷氣機\nSize: '+spec+'\nModel: '+model+'\nFeature: Fixture'});
   return {document_id:id,title:brand+' '+model,source_type:'Product',document_score:.95,
    authority:{tenant_id:'34',version_id:'version-'+i,publication_state:'published',currentness:'unknown'},
    summary:chunk(0,'rag_summary'),evidence:[1,2,3].map(k=>chunk(k,'full_content'))};
  };
  const matching=product('Panasonic',model,9);
  const documents=[...Array.from({length:9},(_,i)=>product('AeroHome','FAKE-'+(100+i),i)),matching];
  const sourceId=uuid(9200+turn);
  const f=fixture(question,{source:sourceId,history,originalPreview:true,fullChain:true,captureEvidence:true,
   semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{requested_facts:['options'],constraints})]),
   originalRagResponse:task1cRagDocuments(...documents),answer,
   verifierIds:['E1'],verifierResolution:turn===10?'unsupported':'supported',
   verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}]});
  const result=await f.run();
  assert.equal(result.status,200,JSON.stringify({turn,result,events:f.events.filter(e=>String(e).includes("P2_DIAG"))}));
  const kb=f.requests.filter(r=>r.url.includes('context-search'));assert.equal(kb.length,1);
  assert.match(kb[0].body.query,/Panasonic/u);assert.match(kb[0].body.query,/冷氣機/u);
  assert.doesNotMatch(kb[0].body.query,/大金|9999|CW-SUL70BA/u);
  if(turn!==9)assert.doesNotMatch(kb[0].body.query,/3\/4匹/u);
  const {calls,drafts,verifiers}=v2RetryCalls(f);
  assert.equal(calls.length,3,JSON.stringify({turn,route:result.body.response_route}));
  assert.equal(drafts.length,1);assert.equal(verifiers.length,1);
  assert.match(JSON.stringify(verifiers[0].body),/Panasonic/u);
  assert.equal(f.commits.length,1);
  const committed=f.commits[0];
  assert.equal(committed.metadata.b2_source_message_id,sourceId);
  assert.equal(committed.metadata.factual_evidence_selection[0].document_id,matching.document_id);
  if(turn===10){
   assert.equal(committed.metadata.source_error_code,'LLM_GROUNDING_REJECTED');
   assert.match(committed.content,/Panasonic.*1匹/u);
   assert.doesNotMatch(committed.content,/options|model_info|CW-SUL90BA/u);
  }else assert.equal(committed.content,answer);
  const kbTraces=f.tables.rag_trace.filter(r=>r.kb_source!=="protected_pipeline_diagnostic");
  assert.equal(kbTraces.length,1);
  const trace=kbTraces[0].retrieved_chunks;
  assert.equal(kbTraces[0].message_id,sourceId);
  assert.equal(trace.lineage.length,10);assert.equal(trace.lineage.flatMap(d=>d.chunks).length,40);
  assert.equal(trace.source_context.semantic_input.source_message_id,sourceId);
  assert.equal(trace.response.capture_origin,'UPSTREAM_HTTP');
  assert.equal(JSON.parse(trace.request_json).query,kb[0].body.query);
  history.push(row(turn*2,'visitor',question),row(turn*2+1,'assistant',committed.content));
 }
});

for (const [index,text] of ["我想分開確認兩件事：Panasonic CW-SUL70BA 有咩主要功能？另外，西斜約80呎房間用呢款是否合適？如果需要現場資料先可以判斷，請講清楚；暫時唔查售價或庫存。", "唔使總結之前的需求，直接介紹 CW-SUL70BA 有咩功能。", "請總結我之前的需求，再介紹 CW-SUL70BA 有咩功能。", "請總結 CW-SUL70BA 的主要功能。", "請總結我之前的需求，再介紹企業訂閱方案支援哪些功能。", "Do not summarize my requirements. Explain the features of the enterprise subscription.", "If I ask later, summarize my requirements.", "He said \"summarize my requirements\". What does that mean?", "請總結我之前的需求，再解釋醫療預約流程。", "Summarize my requirements and explain the cancellation terms.", "Summarize the policy document.", "Recap my current request and change the booking to 7 sessions.", "Cancel my booking and recap it.", "Recap my requirements; tell me a joke.", "Recap my requirements.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   Cancel the booking.", "Recap my requirements. xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx Show availability."].entries()) test('P0-1 full handler preserves whole turn for Semantic '+index, async()=>{
 const f=fixture(text,{originalPreview:true,fullChain:true,source:uuid(8000+index),mode:'400'});
 await f.run();
 const semantic=f.requests.filter(r=>r.url.endsWith(':generateContent') && r.body.systemInstruction?.parts?.[0]?.text?.includes('multilingual commerce semantic interpreter'));
 assert.equal(semantic.length,text.normalize('NFKC').replace(/\s+/g,' ').trim().length>2400?0:1,'recap cue bypassed Semantic or caused retry');
 if(!semantic.length){assert(!f.commits.some(c=>c.metadata?.recall_fact_type==='summary'));return;}
 const sent=semantic[0].body.contents.flatMap(c=>c.parts.map(p=>p.text??'')).join('\n');
 // Long inputs must not turn into a valid recap prefix. The existing semantic
 // transport may reject bounds, but it must not persist a successful recap.
 if(text.length<2400) assert(sent.includes(text.normalize('NFKC').replace(/\s+/g,' ').trim()), 'full customer turn missing');
 assert(!f.commits.some(c=>c.metadata?.recall_fact_type==='summary'));
 assert(!f.requests.some(r=>r.url.includes('context-search')),'failed semantic admitted KB');
});

// Same P0-1: complete original handler, real local resolver/router and protected
// sink; isolated external HTTP is not a Hosted acceptance claim.
test('P0-1 empty native references bind both current-source demands and retain protected rejection evidence',async()=>{
 const first='CW-SUL70BA 有咩主要功能？',second='西斜80呎房間用呢款是否合適？';
 const f=fixture(first+second,{source:uuid(9201),originalPreview:true,fullChain:true,captureEvidence:true,
  answer:'CW-SUL70BA 保證適合所有房間。',verifierGrounded:false,
  semantic:task1SemanticContextWire([
   task1SemanticContextDemand(first,{subject_refs:[],requested_facts:['features'],constraints:{name:'CW-SUL70BA'}}),
   task1SemanticContextDemand(second,{subject_refs:[],requested_facts:['suitability'],constraints:{name:'CW-SUL70BA',room_area:80}}),
  ]),originalRagResponse:task1cRagDocuments(task1cModelDocument({id:'p01-source-document'}))});
 await f.run();
 const kb=f.requests.filter(r=>r.url.includes('context-search'));assert.equal(kb.length,1);
 assert.match(kb[0].body.query,/features/);assert.match(kb[0].body.query,/suitability/);
 const records=f.tables.rag_trace.filter(r=>r.kb_source==='protected_pipeline_diagnostic');
 const decoded=records.map(r=>({stage:r.retrieved_chunks.stage,payload:r.retrieved_chunks.payload}));
 assert(decoded.some(r=>r.stage==='semantic_accepted'),'accepted semantic private receipt missing');
 const drafts=decoded.filter(r=>r.stage==='model_text').map(r=>JSON.parse(r.payload.body));
 assert(drafts.some(r=>r.candidate==='CW-SUL70BA 保證適合所有房間。'),'rejected draft must survive verifier rejection');
 assert(decoded.some(r=>r.stage==='grounding_verdict'),'actual grounding decision missing');
 assert(decoded.some(r=>r.stage==='b2_verdict'),'actual B2 decision missing');
 assert(f.commits.every(r=>r.content!=='CW-SUL70BA 保證適合所有房間。'));
 for(const record of records)assert.equal(record.message_id,uuid(9201));
});

// Original e76 full-question regression: synthetic external transport, never Hosted evidence.
test('P0-1 original useful partial answer survives negative-knowledge B2 classification and idempotent readback',async()=>{
 const text='我想分開確認兩件事：Panasonic CW-SUL70BA 有咩主要功能？另外，西斜約80呎房間用呢款是否合適？如果需要現場資料先可以判斷，請講清楚；暫時唔查售價或庫存。';
 const first='Panasonic CW-SUL70BA 有咩主要功能？',second='西斜約80呎房間用呢款是否合適？如果需要現場資料先可以判斷，請講清楚';
 const answer='Panasonic CW-SUL70BA 的已發布資料列有製冷、送風及除濕功能。現有資料沒有現場熱負荷評估，未能確認這款是否適合你已提及的西斜約80呎房間，不能保證夠凍；需要補充窗戶面積及遮陽情況才能進一步評估。';
 const doc=task1cModelDocument({id:'e76-local-permitted-document'});
 doc.evidence[0].content='商品型號: CW-SUL70BA\n品牌: Panasonic\n功能: 製冷、送風及除濕';
 const f=fixture(text,{source:uuid(9301),originalPreview:true,fullChain:true,captureEvidence:true,answer,
  verifierResolution:'partial',verifierIds:['E1'],verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']},{demand_id:'demand-2',status:'unavailable',evidence_ids:[]}],
  semantic:task1SemanticContextWire([
   task1SemanticContextDemand(first,{subject_refs:[],requested_facts:['features'],constraints:{name:'Panasonic CW-SUL70BA'}}),
   task1SemanticContextDemand(second,{subject_refs:[],requested_facts:['suitability'],constraints:{name:'Panasonic CW-SUL70BA',room_size:{value:80},sunlight:'西斜'}}),
  ],{entities:[],referents:[],explicit_negations:['售價','庫存']}),originalRagResponse:task1cRagDocuments(doc)});
 const result=await f.run();
 const kb=f.requests.filter(r=>r.url.includes('context-search'));assert.equal(kb.length,1);
 assert.match(kb[0].body.query,/features/);assert.match(kb[0].body.query,/suitability/);
 const projected=kb[0].body.query.split('\n');
 assert.equal(projected.length,2);
 assert(projected[0].includes(first.normalize('NFKC'))&&projected[0].includes('CW-SUL70BA')&&projected[0].includes('. features'));
 assert(projected[1].includes(second.normalize('NFKC'))&&projected[1].includes('CW-SUL70BA')&&projected[1].includes('. suitability'));
 assert.match(projected[1],/(?:^|[.;] )room size: value: 80(?:$|[.;])/);
 assert.match(projected[1],/(?:^|[.;] )sunlight: 西斜(?:$|[.;])/);
 const originalDemand=task1SemanticContextPrompt(f).request.demands;
 assert.deepEqual(originalDemand.map(q=>q.subjects),[['CW-SUL70BA'],['CW-SUL70BA']]);
 assert.deepEqual(originalDemand.map(q=>q.requested_facts),[['features'],['suitability']]);
 assert.deepEqual(originalDemand[1].constraints.room_size,{value:80});
 assert.equal(originalDemand[1].constraints.sunlight,'西斜');
 assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,answer,JSON.stringify({reply:f.commits[0],events:f.events.slice(-8)}));
 assert.equal(f.commits[0].metadata.b2_commit_source,'commit_ai_reply_tx');
 assert.deepEqual(catalogueGateEvents(f).map(x=>[x.gate_decision,x.gate_code,x.commit_attempted]),[['allow','B2_ALLOW',true]]);
 assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')).length,3);
 assert.equal(f.commits[0].metadata.grounding_verification.question_resolution,'partial');
 assert.deepEqual(f.commits[0].metadata.unresolved_fact_fields,['demand-2']);
 assert.equal(f.commits[0].metadata.kb_request_contract.source_message_id,uuid(9301));
 assert.deepEqual(f.commits[0].metadata.grounding_verification.used_evidence_ids,['E1']);
 assert.deepEqual(f.commits[0].metadata.citation_lineage.evidence_chunk_ids,['e76-local-permitted-document-full']);
 assert.equal(f.tables.messages.filter(m=>m.role==='assistant').length,1);
 assert.equal(f.tables.messages.find(m=>m.role==='assistant').content,answer);
 await task1cAssertReplay(f);
});

test('Task3C managed KB binding rejects inactive same-Company rows without an env fallback or paid call',async()=>{
 const f=fixture('What are the published details?',{
   fullChain:true,company:uuid(1),
   managedBindings:[{company_id:uuid(1),kb_tenant_id:'35',is_active:false,
     api_key_secret_ref:uuid(700)}],
   semantic:providerWire({intent:'merchant_policy',requested_facts:['published policy']},'ASK_FACT'),
 });
 const r=await f.run();
 assert.notEqual(r.status,200,'inactive managed row must not bypass scope');
 assert.equal(f.requests.filter(x=>x.url.includes('/api/v1/rag/context-search')).length,0,
   'managed-row denial must prevent remote KB dispatch');
 assert.equal(f.commits.length,0,'denied KB scope must not persist fabricated answer');
});

// Actual full handler + imported production modules; external transports remain
// isolated. These synthetic semantic frames are NOT the withheld Hosted bytes.
function task3cManagedCase(text,content,answer,sourceType='general',tenant='50',extra={}) {
 const own=uuid(751),binding={company_id:own,kb_tenant_id:tenant,is_active:true,revision:2,api_key_secret_ref:uuid(753)};
 const demand={question:text,source_quote:text,subject_refs:[],source_type:sourceType,
   requested_facts:sourceType==='product'?['price']:[],constraints:{},customer_correction:false,
   explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}};
 const data={success:true,context_found:true,selected_documents:[{document_id:'managed-article',
   title:text,source_type:'Other',document_score:.95,evidence:[{chunk_id:'managed-chunk',chunk_type:'full_content',content,score:.95}]}],
   citations:[{document_id:'managed-article',relevance:'high'}]};
 return fixture(text,{company:own,fullChain:true,captureEvidence:true,managedBindings:[binding],originalRagResponse:data,
   answer,semantic:providerWire({language:'zh-TW',intent:'customer_guidance',requested_facts:[],demands:[demand]},'ASK_FACT'),
   verifierDemandResolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}],...extra});
}
for(const [text,content,answer,kind] of [
 ['如何使用LINE快速登入？','LINE快速登入：在管理後台開啟登入設定，填寫已核實的應用程式資料，保存後測試登入。','資料列出的 LINE 快速登入步驟是：在管理後台開啟登入設定，填寫已核實的應用程式資料，保存後測試登入。','general'],
 ['介紹一下你公司','本公司提供網路商店管理平台，支援商品與會員資料管理。','資料介紹本公司提供網路商店管理平台，支援商品與會員資料管理。','general'],
 ['收費計劃幾錢一個月？','資料列出：基本方案每月 TWD 888，進階方案每月 TWD 1888。此文件未提供價格生效日期。','資料列出基本方案每月 TWD 888，進階方案每月 TWD 1888；文件未提供生效日期，這不是已核實的現價或正式報價。','product'],
 ['How do I use the reservation portal?','The reservation portal instructions say: open booking settings, choose the service, and save the configuration.','The published instructions say to open booking settings, choose the service, and save the configuration.','general'],
])test('Task3C managed combined routing and published-service handler: '+text,async()=>{
 const f=task3cManagedCase(text,content,answer,kind);const r=await f.run();
 assert.equal(r.status,200,JSON.stringify({r,events:f.events}));
 const kb=f.requests.filter(x=>x.url==='https://py.ebixmall.com/py-knowledge-base/api/v1/rag/context-search');
 assert.equal(kb.length,1,JSON.stringify({r,events:f.events,reply:f.commits}));assert.equal(kb[0].body.company_id,50);
 assert(kb[0].body.query.normalize('NFKC').includes(text.normalize('NFKC')));assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,answer,JSON.stringify({r,events:f.events,reply:f.commits}));
 assert.notEqual(f.commits[0].metadata.response_route,'customer_guidance');
 assert.notEqual(f.commits[0].metadata.response_route,'kb_no_current_evidence');
 const receipt=f.tables.rag_trace.find(row=>row.kb_source==='protected_pipeline_diagnostic'&&row.retrieved_chunks.stage==='knowledge_ownership_routing');
 assert(receipt);assert(receipt.retrieved_chunks.payload.body);assert(!JSON.stringify(receipt).includes('fixture-only-managed-key'));
 if(kind==='product'){assert.match(f.commits[0].content,/TWD 888/);assert(!f.commits[0].content.includes('HK$'));}
 // Widget ingress replay/no-second-provider is covered by the unchanged
 // managed Preview first-send/replay suite. This case invokes generation once.
 assert.equal(f.commits[0].metadata.source_message_id,source);
});
test('Task3C company question with no KB evidence cannot invent a biography',async()=>{
 const f=task3cManagedCase('介紹一下你公司','','NEVER DELIVER AN INVENTED COMPANY DESCRIPTION','general','50',{
   originalRagResponse:{success:true,context_found:false,selected_documents:[],citations:[],llm_context:{summary_count:0,evidence_count:0}}});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits.length,1);
 assert.equal(f.requests.filter(x=>x.url.includes('/rag/context-search')).length,1);
 assert.notEqual(f.commits[0].metadata.response_route,'customer_guidance');
 assert(!f.commits[0].content.includes('NEVER DELIVER'));
 assert.match(f.commits[0].content,/資料|information|evidence/i);
});

// Agreed subject guard: actual normalizer -> ownership -> resolver -> planner ->
// handler -> serialized HTTP -> grounding/B2 commit. Transport is isolated, not Hosted.
for(const shape of ['translated-label','provider-ambiguity','product-history'])for(const prior of [false,true])
test(`Task3C subject guard full chain ${shape} history=${prior}`,async()=>{
 const text='如何使用LINE快速登入？', content='LINE快速登入：開啟登入設定，保存後測試登入。';
 const answer='資料列出的 LINE 快速登入步驟是：開啟登入設定，保存後測試登入。';
 const stale='Orion-X100',label='LINE quick authentication';
 const demand={question:`How to use ${label} with ${stale}?`,source_quote:text,
   subject_refs:[shape==='product-history'?stale:label],source_type:shape==='product-history'?'product':'unknown',
   requested_facts:[`${label} instructions for ${stale}`],constraints:{name:shape==='product-history'?stale:label},
   customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:shape==='provider-ambiguity',
     reasons:shape==='provider-ambiguity'?['subject unclear']:[],clarification_question:null}};
 const semantic=providerWire({language:'zh-TW',intent:'ask_fact',requested_facts:[],demands:[demand]},'ASK_FACT');
 const history=prior?[{id:uuid(754),conversation_id:ticket,role:'visitor',content:`${stale} 有咩功能？`,created_at:'2026-11-12T00:00:00.000Z',metadata:{},is_recalled:false}]:[];
 const f=task3cManagedCase(text,content,answer,'unknown','50',{semantic,history});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));
 const kb=f.requests.filter(x=>x.url.includes('/api/v1/rag/context-search'));
 assert.equal(kb.length,1,JSON.stringify({r,commits:f.commits,events:f.events}));
 assert.equal(kb[0].body.company_id,50);
 assert(kb[0].body.query.includes(text.normalize('NFKC')));
 assert(!kb[0].body.query.includes(label)&&!kb[0].body.query.includes(stale),kb[0].body.query);
 assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,answer);
 assert.equal(f.commits[0].metadata.source_message_id,source);
 const receipt=f.tables.rag_trace.filter(row=>row.kb_source==='protected_pipeline_diagnostic'&&row.retrieved_chunks.stage==='knowledge_ownership_routing')
   .map(row=>JSON.parse(row.retrieved_chunks.payload.body||'{}')).find(x=>x.subject_resolution);
 assert(receipt?.subject_resolution.demands[0].source_wording_fallback);
 assert(!JSON.stringify(f.commits[0].metadata).includes('subject_resolution'));
});
for(const [text,prior,ambiguous] of [['有冇貨？',false,false],['有冇貨？',false,true],['幾錢？',true,true]])
test(`Task3C subject guard neutral clarification ${text} history=${prior} ambiguity=${ambiguous}`,async()=>{
 const d={question:text,source_quote:text,subject_refs:[],source_type:'unknown',requested_facts:[],constraints:{},
   customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:ambiguous,reasons:ambiguous?['subject unclear']:[],clarification_question:'Invented product FREE refund!'}};
 const history=prior?[{id:uuid(754),conversation_id:ticket,role:'visitor',content:'進階方案有咩功能？',created_at:'2026-11-12T00:00:00.000Z',metadata:{},is_recalled:false}]:[];
 const f=task3cManagedCase(text,'','MUST NOT GENERATE','unknown','50',{history,
   semantic:providerWire({language:'zh-TW',intent:'ask_fact',requested_facts:[],demands:[d]},'ASK_FACT')});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.requests.filter(x=>x.url.includes('/rag/context-search')).length,0);
 assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,'你想查邊一項資料？請補充具體對象。');
 assert(!f.commits[0].content.includes('Invented'));assert.equal(f.commits[0].metadata.source_message_id,source);
 const evidence=f.tables.rag_trace.filter(row=>row.kb_source==='protected_pipeline_diagnostic'&&row.retrieved_chunks.stage==='knowledge_ownership_routing')
   .map(row=>JSON.parse(row.retrieved_chunks.payload.body||'{}')).find(x=>x.subject_resolution);
 assert(evidence.subject_resolution.missing_evidence.length>0);
 assert.equal(evidence.subject_resolution.demands[0].source_wording_fallback,false);
 assert(!JSON.stringify(f.commits[0].metadata).includes('subject_resolution'));
});
for(const mode of ['legacy-completion','scoped-partial','scope-body-rejected','scope-legacy-reviewer','schema-partial','empty-then-valid','raw-inconsistent'])
test('V285 actual Widget coverage contract '+mode,async()=>{
 const old=`要使用LINE快速登入，請依照以下步驟操作：

1.  前往LINE Developers網站並登入您的LINE帳號。若已登入，請點擊「console」。
2.  進入畫面後，如果您尚未有任何Provider，請先建立一個。若已設定好串接Messaging API，請選擇對應的Provider。
3.  點選【Create a LINE Login channel】。
4.  選擇「LINE Login」功能。
5.  填寫相關欄位，包括服務地區、公司或擁有者國家/地區、頻道圖示、頻道名稱、頻道描述、應用程式類型（勾選Web app）、電子郵件、隱私政策網址和服務條款網址。
6.  勾選條款後，點擊「Create」按鈕即可完成。`;
 const content='LINE Developers 登入帳號，建立 Provider，建立 LINE Login channel。'+ '資料內容。'.repeat(345);
 const doc={document_id:'line-article',title:'LINE快速登入',source_type:'Other',document_score:.99,
 evidence:[0,2,1].map(i=>({chunk_id:'line-'+i,chunk_index:i,chunk_type:'full_content',content:content+` STEP-${i}`,score:.99-i*.01}))};
 const approve={grounded:true,unsupported_claims:[],evidence_chunk_ids:['E1','E2'],question_resolution:'supported',demand_resolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1','E2']}],...(['scoped-partial','schema-partial','empty-then-valid','raw-inconsistent'].includes(mode)?{body_scope_valid:true}:mode==='scope-body-rejected'?{body_scope_valid:false}:{})};
 if(['schema-partial','empty-then-valid','raw-inconsistent'].includes(mode)){approve.demand_resolutions[0].status='partial';approve.question_resolution=mode==='raw-inconsistent'?'supported':'partial';}
 const first=mode==='empty-then-valid'?{...approve,demand_resolutions:[]}:approve;
 const f=task3cManagedCase('如何使用LINE快速登入？',content,mode==='legacy-completion'?old:'目前已核實的部分是：登入 LINE Developers，建立 Provider 及 LINE Login channel；其他設定步驟仍待核實。','unknown','50',{
 originalRagResponse:{success:true,context_found:true,selected_documents:[doc],citations:[{document_id:'line-article',relevance:'high'}]},
 scopeAnswer:mode!=='legacy-completion',verifierResponses:[first,approve]});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify({r,events:f.events}));assert.equal(f.commits.length,1);
 const gen=f.requests.find(r=>r.url.endsWith(':generateContent')&&!r.body.generationConfig?.responseSchema?.properties?.grounded&&!r.body.generationConfig?.responseSchema?.properties?.context_encoding);
 const evidenceText=gen.body.systemInstruction.parts[0].text.split('[KB_EVIDENCE_JSON]')[1].split('[/KB_EVIDENCE_JSON]')[0];
 const selected=JSON.parse(evidenceText);assert.deepEqual(selected.map(e=>e.chunk_index),[0,1]);assert(evidenceText.trim().length<=6000);assert.equal(selected.length,2);
 const meta=f.commits[0].metadata;
 if(['scoped-partial','schema-partial','empty-then-valid'].includes(mode)){assert.match(f.commits[0].content,/以下只涵蓋/);assert.equal(meta.grounding_verification.question_resolution,'partial');assert.equal(meta.grounding_verification.coverage_scope.cap_reason,mode==='scoped-partial'?'status_capped_by_server':null);assert(!f.commits[0].content.includes('完整設定'));}
 else {assert(!f.commits[0].content.includes(old));assert.notEqual(meta.grounding_verification?.question_resolution,'supported');}
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,1);
 const models=f.requests.filter(r=>r.url.endsWith(':generateContent'));
 const reviewers=models.filter(r=>r.body.generationConfig?.responseSchema?.properties?.grounded);
 assert(reviewers.length<=2);
 if(reviewers.length)assert.deepEqual(reviewers[0].body.generationConfig.responseSchema.properties.question_resolution.enum,['partial','unsupported']);
 if(mode==='empty-then-valid'){assert.equal(reviewers.length,2);assert.match(reviewers[1].body.contents[0].parts[0].text,/demand_count_mismatch/);assert.match(reviewers[1].body.contents[0].parts[0].text,/Server validation feedback/);}
 if(mode==='schema-partial')assert.equal(reviewers.length,1);
 if(['raw-inconsistent','scope-body-rejected'].includes(mode)){
  assert.equal(reviewers.length,1);
  const reason=mode==='raw-inconsistent'?'question_resolution_demand_inconsistent':'answer_body_scope_unverified';
  const diagnostics=f.tables.rag_trace.filter(r=>r.kb_source==='protected_pipeline_diagnostic').map(r=>r.retrieved_chunks);
  assert(diagnostics.some(d=>d.stage==='grounding_reviewer_specifics'&&d.payload.body?.includes(reason)));
  assert(diagnostics.some(d=>d.stage==='grounding_verdict'&&d.payload.body?.includes(reason)&&d.payload.body?.includes('rejection')));
  if(mode==='raw-inconsistent')assert(diagnostics.some(d=>d.stage==='grounding_verdict'&&d.payload.body&&JSON.parse(d.payload.body).verdict?.rejection?.question_resolution==='supported'));
  assert(f.requests.some(r=>r.url.includes('/upstream_call_log')&&r.body?.request_payload?.outcome==='failed'&&r.body?.request_payload?.purpose==='evaluation'&&r.body?.request_payload?.error_code===(mode==='raw-inconsistent'?'GROUNDING_QUESTION_UNRESOLVED':'GROUNDING_BODY_SCOPE_UNVERIFIED')));
 }

});

// Retained same-call capture, with signed image URL values redacted in the export.
// Fixture reviewer verdicts exercise mechanisms, never actual model semantics/Hosted.
const v286Capture=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/v286-line-captured.json'),'utf8'));
for(const mode of ['accept','reject','empty','empty-unknown','length','truncated','wrong-alias','missing-demand','unsupported-fact'])test('V286 actual Widget final rendering '+mode,async()=>{
 const answer=mode.startsWith('empty')?'   ':mode==='length'?'資料'.repeat(6100):mode==='unsupported-fact'?'The price is USD 987654.':v286Capture.candidate;
 const reviewer={grounded:mode!=='reject',unsupported_claims:mode==='reject'?['並將其填入您的ebixPRO後台即可。']:[],evidence_chunk_ids:[mode==='wrong-alias'?'E99':'E1'],question_resolution:mode==='reject'?'unsupported':'partial',body_scope_valid:mode!=='reject',demand_resolutions:mode==='missing-demand'?[]:[{demand_id:'demand-1',status:'partial',evidence_ids:['E1']}]};
 const rawBefore=JSON.stringify(v286Capture.raw),rawHash=hash(rawBefore);
 const f=task3cManagedCase('如何使用LINE快速登入？','unused',answer,'policy','50',{originalRagResponse:structuredClone(v286Capture.raw),verifierResponses:[reviewer],generationNoUsage:mode==='empty-unknown',generationFinishReason:mode==='truncated'?'MAX_TOKENS':'STOP'});
 const result=await f.run();assert.equal(result.status,200,JSON.stringify(result));assert.equal(f.commits.length,1);
 const models=f.requests.filter(r=>r.url.endsWith(':generateContent')),reviewers=models.filter(r=>r.body.generationConfig?.responseSchema?.properties?.grounded);
 const gen=models.find(r=>!r.body.generationConfig?.responseSchema?.properties?.context_encoding&&!r.body.generationConfig?.responseSchema?.properties?.grounded);
 assert.equal(gen.body.generationConfig.responseMimeType,undefined);assert(!gen.body.systemInstruction.parts[0].text.includes('[ANSWER_SCOPE]'));
 assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,1);assert(models.length<=4);
 const diagnostics=f.tables.rag_trace.filter(r=>r.kb_source==='protected_pipeline_diagnostic').map(r=>r.retrieved_chunks);
 const modelText=diagnostics.find(d=>d.stage==='model_text'&&d.payload.body?.includes('"selected"'));
 if(mode==='accept'){
  assert.equal(reviewers.length,1);const proposed=reviewers[0].body.contents[0].parts[0].text.split('Proposed answer:\n')[1];
  assert.equal(proposed,f.commits[0].content);assert(proposed.endsWith(v286Capture.candidate));assert.match(proposed,/以下只涵蓋/);
  assert(reviewers[0].body.systemInstruction.parts[0].text.includes(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/v286-reviewer-instruction.txt'),'utf8').trimEnd()));
  assert.equal(f.commits[0].metadata.grounding_verification.question_resolution,'partial');
  const selected=JSON.parse(modelText.payload.body).selected.map(i=>[i.document_id,i.chunk_id,i.chunk_index]);
  const evidenceText=gen.body.systemInstruction.parts[0].text.split('[KB_EVIDENCE_JSON]')[1].split('[/KB_EVIDENCE_JSON]')[0].trim();
  console.log('V286_REAL_SHAPE_SELECTION='+JSON.stringify({selected,serialized_length:evidenceText.length}));
  assert.deepEqual(selected,[['3b2bbf18dd064d068c85d37502a46a41','714842b6e444467f821fe69ee2a802c8',0],['3b2bbf18dd064d068c85d37502a46a41','52df2a9cca7449fbad20c61475debda4',1],['3b2bbf18dd064d068c85d37502a46a41','2c8f00169be740a8ae09f841b7096715',2],['c7a6a52d60e5457283c173bbddb9c56b','366b50ca85c74382bbf637d18ae92314',0],['c7a6a52d60e5457283c173bbddb9c56b','33a864ef7991454297eb01f696501c67',1],['eb68f06ea8914e9e817f73460ff97a29','31a7dd50776245a2bd1364f49ab12323',1]]);
  assert.equal(evidenceText.length,5733);assert(!selected.some(i=>i[1]==='efb15b3fc86b42588b2e42ff31ccefac'));
  assert(evidenceText.length<=6000);assert(!evidenceText.includes('googleusercontent.com'));assert(evidenceText.includes('[image: LINE快速登入01]'));
  assert.equal(hash(JSON.stringify(v286Capture.raw)),rawHash);assert.equal(JSON.stringify(v286Capture.raw),rawBefore);
  assert(!JSON.parse(modelText.payload.body).selected.some(i=>i.source_authority.currentness!=='unknown'));
 }else{
  assert.notEqual(f.commits[0].content,answer);
  if(['empty','empty-unknown','length','truncated'].includes(mode)){
   assert.equal(reviewers.length,0);const reason={empty:'empty_output','empty-unknown':'empty_output',length:'answer_rendered_length_exceeded',truncated:'truncated_output'}[mode];
   assert.equal(f.commits[0].metadata.grounding_rejection_receipt.reason,reason);
   assert(diagnostics.some(d=>d.stage==='grounding_verdict'&&d.payload.body?.includes(reason)));
  }
 }
 const genUsage=f.requests.filter(r=>r.url.includes('/upstream_call_log')&&r.body?.request_payload?.purpose==='generation');assert.equal(genUsage.length,1,'exactly one generator usage receipt');
 assert.equal(genUsage[0].body.request_payload.input_tokens,mode==='empty-unknown'?null:40);assert.equal(genUsage[0].body.request_payload.output_tokens,mode==='empty-unknown'?null:30);
});

const v287B=JSON.parse(fs.readFileSync(path.join(root,'tests/c3-widget-live-auth/fixtures/v287-b-captured.json'),'utf8'));
function v287Case(raw=v287B.response.body,text='如何使用LINE快速登入？') {
 const own=uuid(751);
 const previous={conversation_commerce_state:[{...structuredClone(v287B.states.commerce),company_id:own,conversation_id:ticket}],
 conversation_memory_state:[{...structuredClone(v287B.states.memory),company_id:own,conversation_id:ticket,memory:{...structuredClone(v287B.states.memory.memory),company_id:own,conversation_id:ticket}}],conversation_commerce_state_event:[],conversation_memory_state_event:[]};
 const history=v287B.history.map(r=>({...r,id:r.message_id,conversation_id:ticket,is_recalled:false,metadata:{}}));
 return task3cManagedCase(text,'LINE 快速登入：在後台開啟登入設定並保存。','資料列出：在後台開啟登入設定並保存。','general','50',{previous,history,semantic:JSON.parse(raw),semanticRaw:raw});
}
function assertV287Receipts(f, expectedLength) {
 const rows=f.tables.rag_trace.map(r=>r.retrieved_chunks).filter(Boolean);
 const forbidden=['如何使用LINE快速登入？',...v287B.history.map(r=>r.content).filter(Boolean)];
 for(const row of rows.filter(r=>r.decision_receipt)) {
  const receipt=row.decision_receipt, serialized=JSON.stringify(receipt);
  for(const text of forbidden)assert(!serialized.includes(text),'decision receipt must exclude customer/history text');
  assert.deepEqual(Object.keys(receipt.source_binding).sort(),['company_id','conversation_id','runtime_source_identity','source_message_id','state_revision'].sort());
 }
 const gates=rows.filter(r=>r.stage==='semantic_validation');
 assert.equal(gates.length,1,'exactly one semantic validation gate');
 assert.equal(gates[0].decision_receipt.outcome,'accepted');
 const diagnostics=rows.filter(r=>r.stage==='semantic_normalization');
 assert.equal(diagnostics.length,expectedLength>200?1:0,'normalization is conditional diagnostic, not a gate');
 if(expectedLength>200){
  const row=diagnostics[0];assert.equal(row.decision_receipt,undefined);assert.equal(row.payload.capture_state,'CAPTURED');
  const payload=JSON.parse(row.payload.body);
  assert.deepEqual(payload,{contract:'c3-demand-reason-normalization-v1',normalization_receipts:[{field_path:'demands[0].ambiguity.reasons[0]',demand_index:0,reason_index:0,normalized_length:expectedLength,limit:200,stored_length:200,action:'clamped'}]});
  for(const text of [...forbidden,'source_content','latest','recent_history'])assert(!row.payload.body.includes(text));
 }
 return rows;
}
test('V287 B original captured output and Memory4 commerce1 reach one tenant50 KB through actual handler',async()=>{
 assert.equal(hash(v287B.response.body),v287B.response.sha256);
 assert.equal(v287B.states.memory.revision,4);assert.equal(v287B.states.commerce.revision,1);
 const f=v287Case();const r=await f.run();assert.equal(r.status,200);
 const kb=f.requests.filter(x=>x.url.includes('/rag/context-search'));assert.equal(kb.length,1,JSON.stringify(f.events));
 assert.equal(kb[0].body.company_id,50);assert(kb[0].body.query.includes('如何使用LINE快速登入'));
 assert.equal(f.commits.length,1);assert.equal(f.commits[0].content,'資料列出：在後台開啟登入設定並保存。');
 assert.equal(f.commits[0].metadata.b2_commit_source,'commit_ai_reply_tx');
 assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,3);
 assertV287Receipts(f,276);
 const evidence=JSON.stringify(f.tables.rag_trace);assert(evidence.includes('normalization_receipts'));assert(evidence.includes('normalized_length'));assert(evidence.includes('276'));
 assert(!JSON.stringify(f.commits[0].metadata).includes('normalization_receipts'));
 assert.equal(hash(v287B.response.body),v287B.response.sha256);
});
for(const [name,mutate] of [
 ['13 reasons',d=>d.ambiguity.reasons=Array(13).fill('reason')],
 ['nonstring reason',d=>d.ambiguity.reasons=[17]],
 ['clarification401',d=>d.ambiguity.clarification_question='x'.repeat(401)],
 ['subject161',d=>d.subject_refs=['x'.repeat(161)]],
 ['negation201',d=>d.explicit_negations=['x'.repeat(201)]],
 ['requested201',d=>d.requested_facts=['x'.repeat(201)]],
 ['quote1601',d=>d.source_quote='x'.repeat(1601)],
 ['unknown field',d=>d.ambiguity.extra=true],
])test('V287 B strict negative '+name,async()=>{const raw=JSON.parse(v287B.response.body);mutate(raw.demands[0]);const f=v287Case(JSON.stringify(raw));await f.run();assert.equal(f.requests.filter(x=>x.url.includes('/rag/context-search')).length,0);assert.equal(f.commits[0].metadata.source_error_code,'LLM_INVALID_OUTPUT');});
for(const reason of ['x'.repeat(200),'x'.repeat(201),'x'.repeat(6000),'㍿'.repeat(51)])test('V287 B reason normalization length '+reason.length,async()=>{const raw=JSON.parse(v287B.response.body);raw.demands[0].ambiguity.reasons=[reason];const f=v287Case(JSON.stringify(raw));await f.run();assert.equal(f.requests.filter(x=>x.url.includes('/rag/context-search')).length,1);assert.equal(f.commits[0].metadata.degraded,undefined);assertV287Receipts(f,reason.normalize('NFKC').length);});
test('V287 B genuine ambiguous pointer remains clarification with history',async()=>{
 const raw=JSON.parse(v287B.response.body);raw.demands[0].question='Which one?';raw.demands[0].source_quote='嗰個呢?';raw.demands[0].ambiguity.clarification_question='你指邊個產品？';
 const f=v287Case(JSON.stringify(raw),'嗰個呢？');await f.run();assert.equal(f.requests.filter(x=>x.url.includes('/rag/context-search')).length,0);assert.equal(f.commits.length,1);assert.notEqual(f.commits[0].metadata.degraded,true);
});
test('V287 B numeric receipts and provider hints preserve raw and strict defaults',()=>{
 const f=fixture('unused');const mod=f.load(path.join(root,'supabase/functions/_shared/commerce-semantic-frame.ts'));
 for(const reason of ['x'.repeat(200),'x'.repeat(201),'x'.repeat(6000),'㍿'.repeat(51)]){
 const raw=JSON.parse(v287B.response.body);raw.demands[0].ambiguity.reasons=[reason];const before=JSON.stringify(raw);
 const frame=mod.normalizeCommerceSemanticFrame(mod.decodeCommerceSemanticWire(raw));assert(frame);
 const receipts=mod.demandReasonNormalizationReceipts(raw,frame);const length=reason.normalize('NFKC').length;
 assert.equal(frame.demands[0].ambiguity.reasons[0].length,Math.min(length,200));assert.equal(receipts.length,length>200?1:0);
 if(length>200)assert.deepEqual(JSON.parse(JSON.stringify(receipts[0])),{field_path:'demands[0].ambiguity.reasons[0]',demand_index:0,reason_index:0,normalized_length:length,limit:200,stored_length:200,action:'clamped'});
 assert.equal(JSON.stringify(raw),before);assert.equal(frame.demands[0].ambiguity.is_ambiguous,true);
 }
 const schema=mod.COMMERCE_SEMANTIC_PROVIDER_SCHEMA.properties.demands.items.properties.ambiguity.properties;
 assert.equal(schema.reasons.maxItems,12);assert.match(schema.reasons.description,/200/);assert.equal(schema.reasons.items.maxLength,undefined);assert.match(schema.clarification_question.description,/400/);
});

test('V287 B sensitive raw snapshot withheld while numeric normalization remains captured',async()=>{
 const raw=JSON.parse(v287B.response.body);raw.demands[0].ambiguity.reasons=['synthetic@example.test '+ 'x'.repeat(220)];
 const f=v287Case(JSON.stringify(raw));await f.run();
 assert.equal(f.requests.filter(x=>x.url.includes('/rag/context-search')).length,1);
 const rows=assertV287Receipts(f,raw.demands[0].ambiguity.reasons[0].length);
 const accepted=rows.find(r=>r.stage==='semantic_accepted');assert(accepted);
 assert.equal(accepted.payload.capture_state,'WITHHELD_SENSITIVE');assert.equal(accepted.payload.body,null);
});


// W1 Source integration: actual handler with isolated semantics/DB/provider.
for(const text of ["I want to talk to a human","I would like to speak with a human agent, please.",
  "get me a human","lemme talk to someone real","can I chat with a real person?",
  "agent please","可以請專人協助嗎？","叫個人嚟同我講","麻煩幫我找專人",
  "Could I speak to someone, please?","可唔可以轉真人",
  "please transfer me to a live agent if possible"]){
  test("W1 canonical understood present-tense human request invokes original R1: "+text,async()=>{
    const f=fixture(text,{semantic:providerWire({intent:"request_human_now",requested_facts:[]},
      "NO_STATE_CHANGE")});
    const r=await f.run();
    assert.equal(r.body.escalation_rule,"R1",JSON.stringify({response:r,events:f.events.slice(-8)}));
    assert.equal(r.body.handoff_persisted,true);
    assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
    assert.equal(f.requests.filter(x=>x.url.includes("/rag/context-search")).length,0);
    assert.equal(f.requests.filter(x=>x.url.endsWith(":generateContent")).length,1);
  });
}
for(const text of ["don't transfer me to a human",
  "what are your human support hours?","my friend said 'I want a human'",
  "之後可以轉真人嗎","If the booking fails, connect me to a human"]){
  test("W1 excluded human mention cannot induce original R1: "+text,async()=>{
    const f=fixture(text,{semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
    await f.run();
    assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
  });
}
for(const text of ["有冇真人呀","representative"]){
  test("W1 indirect wish is a server-authored persisted one-time clarification: "+text,async()=>{
    const f=fixture(text,{semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
    const r=await f.run();
    assert.equal(r.body.response_route,"w1_human_confirmation",JSON.stringify({r,events:f.events.slice(-5)}));
    assert.equal(f.commits.length,1);
    assert.equal(f.commits[0].metadata.w1_human_confirmation,true);
    assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
  });
}

// New W1 wording must re-use the existing model proposal and cannot grant
// R1 merely from a model boolean when the original source is not bound.
test('W1 new human wording without pre-listed referent commits a safe clarification',async()=>{
 const f=fixture('Can my account adviser take over this chat?',{semantic:providerWire({intent:'request_human_now',requested_facts:[]},'NO_STATE_CHANGE')});
 const r=await f.run();assert.equal(r.body.response_route,'w1_human_confirmation',JSON.stringify(r));
 assert.equal(f.commits.length,1);
 assert.equal(f.requests.filter(x=>x.url.includes('explicit_handoff_tx')).length,0);
});
test('W1 bot refusal does not negate current explicit human request',async()=>{
 const f=fixture("I don't want a bot, I want to talk to a human.",{semantic:providerWire({intent:'request_human_now',requested_facts:[]},'NO_STATE_CHANGE')});
 const r=await f.run();assert.equal(r.body.escalation_rule,'R1',JSON.stringify(r));
 assert.equal(r.body.handoff_persisted,true);
});


// W1 Director same-task independent cross-check: actual handler/mixed demands,
// verified locale source and server-committed one-time R1 confirmation.
for(const text of [
 "I want to talk to a human. What is the return policy?",
 "I want to talk to a human. If the order is unpaid, I need to change it.",
 "Can I chat with a real person? How much is delivery?",
 "我想搵真人，另外幾時有貨？",
 "麻煩幫我搵專人，另外幫我查吓運費",
]){
 test("W1 mixed independent demand does not veto explicit present R1: "+text,async()=>{
  const f=fixture(text,{semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
  const r=await f.run();
  assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));
  assert.equal(r.body.handoff_persisted,true);
  assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
  assert.equal(f.requests.filter(x=>x.url.endsWith(":generateContent")).length,
    text==="我想搵真人，另外幾時有貨？" ? 0 : 1);
  assert.equal(f.requests.filter(x=>x.url.includes("/rag/context-search")).length,0);
 });
}
for(const text of [
 "If the booking fails, connect me to a human",
 "如果搵唔到貨，先幫我轉真人",
 "I do not want a human. What is the return policy?",
 "My friend said 'transfer me to a human'. What is shipping?",
 "Can you tell me the human support hours?",
]){
 test("W1 mixed negative/conditional/informational intent does NOT trigger R1: "+text,async()=>{
  const f=fixture(text,{semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
  await f.run();
  assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
 });
}
test("W1 current language preference wins over Cantonese surface form in original R1",async()=>{
 const text="請用英文回覆，我想搵真人客服";
 const f=fixture(text,{semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
 const r=await f.run();assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));
 const handoff=f.requests.find(x=>x.url.endsWith("/rpc/explicit_handoff_tx"));
 assert(handoff);assert.match(handoff.body.p_safe_reply_content,/Please stay in this chat for human support/i);
});
test("W1 latest previously explicit visitor language preference controls current acknowledgement",async()=>{
 const history=[{id:uuid(9500),conversation_id:ticket,role:"visitor",content:"Please reply in English from now on.",
  is_recalled:false,metadata:{},created_at:"2026-10-14T00:59:00.000Z"}];
 const f=fixture("我想搵真人客服",{history,semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
 const r=await f.run();assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));
 const handoff=f.requests.find(x=>x.url.endsWith("/rpc/explicit_handoff_tx"));
 assert(handoff);assert.match(handoff.body.p_safe_reply_content,/Please stay in this chat for human support/i);
});
function w1CommittedConfirmationHistory({locale="en",companyId=company,revision=0,role="assistant"}={}){
 const confirmedSource=uuid(9601),created_at="2026-10-14T00:59:01.000Z";
 return [
  {id:uuid(9602),conversation_id:ticket,role,content:"Would you like me to connect you with a human support agent now?",
   created_at,is_recalled:false,
   metadata:{response_route:"w1_human_confirmation",w1_human_confirmation:true,b2_commit_source:"commit_ai_reply_tx",
    b2_source_message_id:confirmedSource,w1_confirmation_source_id:confirmedSource,w1_company_id:companyId,
    w1_confirmation_revision:revision,w1_confirmation_locale:locale}},
  {id:confirmedSource,conversation_id:ticket,role:"visitor",content:"representative",created_at:"2026-10-14T00:59:00.000Z",
   is_recalled:false,metadata:{}}
 ];
}
test("W1 trusted immediately preceding confirmation + plain Yes uses original atomic R1 once; no provider call",async()=>{
 const f=fixture("Yes",{source:uuid(9603),history:w1CommittedConfirmationHistory(),handoffSetsHumanControl:true});
 const r=await f.run();assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));
 assert.equal(r.body.handoff_persisted,true);
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
 assert.equal(f.requests.filter(x=>x.url.endsWith(":generateContent")).length,0);
 const repeated=await f.run();assert.equal(repeated.body.skipped,"human_handling");
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
});
test("W1 trusted No confirmation commits one truthful decline and no R1",async()=>{
 const f=fixture("No",{source:uuid(9604),history:w1CommittedConfirmationHistory()});
 const r=await f.run();assert.equal(r.body.response_route,"w1_human_confirmation_declined",JSON.stringify(r));
 assert.equal(r.body.handoff_required,false);assert.equal(f.commits.length,1);
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
 assert.equal(f.requests.filter(x=>x.url.endsWith(":generateContent")).length,0);
});
test("W1 stale confirmation Commerce revision fails closed before R1",async()=>{
 const previous={conversation_commerce_state:[{conversation_id:ticket,company_id:company,revision:1,state:{}}],
  conversation_memory_state:[],conversation_commerce_state_event:[],conversation_memory_state_event:[]};
 const f=fixture("Yes",{source:uuid(9605),history:w1CommittedConfirmationHistory(),previous});
 const r=await f.run();assert.equal(r.status,409,JSON.stringify(r));
 assert.equal(r.body.error,"w1_confirmation_stale_revision");
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
});
for(const changes of [{companyId:uuid(9400)},{role:"visitor"}]){
 test("W1 forged confirmation metadata/role never transfers "+JSON.stringify(changes),async()=>{
  const f=fixture("Yes",{source:uuid(9606),history:w1CommittedConfirmationHistory(changes),
   semantic:providerWire({intent:"other",requested_facts:[]},"NO_STATE_CHANGE")});
  await f.run();assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
 });
}


// Supervisor 9c604873 same-task R1-R4 four-class repair. Source-only
// full actual handler with isolated Auth/DB/Vertex; never a Hosted claim.
for(const text of [
 "I don't understand, can I talk to a person?",
 "I do not want to keep typing, get me a human",
 "我不想再跟機器人講了，請給我真人",
 "I don't know what you mean, let me talk to someone"
]) test("W1 frustration is NOT a negation of a current human request: "+text,async()=>{
 const f=fixture(text,{semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
 const r=await f.run();assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));
 assert.equal(r.body.handoff_persisted,true);
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
 assert.equal(f.requests.filter(x=>x.url.includes("/rag/context-search")).length,0);
 if(text.startsWith("我不想"))assert.match(f.requests.find(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).body.p_safe_reply_content,/請在此對話等候真人客服/);
});
for(const text of ["Don't transfer me to a human","I don't need an agent","I don't want to talk to a person","不要轉真人","我不需要真人","如果冇貨先搵真人","What are the human support hours?"]){
 test("W1 original negative/condition/info keeps original no-transfer rule: "+text,async()=>{
  const f=fixture(text,{semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
  await f.run();assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
 });
}
// Prevent ordinary SaaS staffing/roster facts from triggering W1 transfer.
for(const text of [
 "We have eight staff. Explain which SaaS permissions fit our team.",
 "Our three staff need a shift roster; which permissions should we compare?",
 "Correction: eight staff and automatic renewal off. Explain training and permissions."
])test("W1 workforce mention stays a business question: "+text,async()=>{
 const f=fixture(text,{originalPreview:true,fullChain:true,
   answer:"Compare workforce needs and permissions without assuming any transfer.",
   semantic:{operation:"ASK_FACT",confidence:.97,intent:"customer_guidance",requested_facts:[]}});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));
 assert.notEqual(f.commits[0]?.metadata.response_route,"w1_human_confirmation");
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
});
test("W1 explicit request for support staff retains atomic R1",async()=>{
 const f=fixture("Can I speak with your support staff now?",{
   semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
 const r=await f.run();assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
});
for(const text of ["需要","要","想","對","嗯","要呀","麻煩你了","好，謝謝","yes, please","yes pls","yes thanks","yup","y","please"]){
 test("W1 trusted confirmation accepts natural positive once: "+text,async()=>{
  const f=fixture(text,{source:uuid(9700),history:w1CommittedConfirmationHistory(),handoffSetsHumanControl:true});
  const r=await f.run();assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));
  assert.equal(r.body.handoff_persisted,true);assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
  assert.equal(f.requests.filter(x=>x.url.endsWith(":generateContent")).length,0);
  const replay=await f.run();assert.equal(replay.body.skipped,"human_handling");
  assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
 });
}
for(const text of ["不用了，謝謝","nope","no thanks"]){
 test("W1 trusted confirmation rejects natural negative and no R1: "+text,async()=>{
  const f=fixture(text,{source:uuid(9701),history:w1CommittedConfirmationHistory()});
  const r=await f.run();assert.equal(r.body.response_route,"w1_human_confirmation_declined",JSON.stringify(r));
  assert.equal(f.commits.length,1);assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
  assert.equal(f.requests.filter(x=>x.url.endsWith(":generateContent")).length,0);
 });
}
for(const [text,semanticIntent,expected] of [
 ["Could I speak to someone, please?","Request_Human_Now","R1"],
 ["I want to talk to a human","other","w1_human_confirmation"],
 ["叫個人嚟同我講","other","w1_human_confirmation"],
 ["可以請專人協助嗎？","other","w1_human_confirmation"]
]){
 test("W1 model intent label recovery without model-only R1: "+text+" / "+semanticIntent,async()=>{
  const f=fixture(text,{semantic:providerWire({intent:semanticIntent,requested_facts:[]},"NO_STATE_CHANGE")});
  const r=await f.run();
  if(expected==="R1"){assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));assert.equal(r.body.handoff_persisted,true);}
  else{assert.equal(r.body.response_route,"w1_human_confirmation",JSON.stringify(r));assert.equal(f.commits.length,1);assert.equal(f.commits[0].metadata.w1_human_confirmation,true);}
  assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,expected==="R1"?1:0);
  assert.equal(f.requests.filter(x=>x.url.endsWith(":generateContent")).length,1);
  assert.equal(f.requests.filter(x=>x.url.includes("/rag/context-search")).length,0);
 });
}
// W1 N1: an ordinary business turn cannot become a human-confirmation
// prompt. Six cases use the existing tenant-bound managed KB fixture.
// W2: formerly unresolved source-owned business reads must now return
// tenant-bound KB evidence, never merely avoid W1 handoff.
for(const [industry,question] of [
 ["retail","I'm buying a gift for someone, what do you recommend?"],
 ["saas","How many agent seats are included in the Pro plan?"],
 ["saas","請問客服人員排班功能怎麼設定"],
 ["saas","職員可以用不同帳號登入嗎"],
 ["saas","個人版同商業版有咩分別"],
 ["beauty","Can a specialist do the facial for sensitive skin?"],
 ["education","課程可以一個人報名嗎"],
 ["installation","請問有沒有專人到府安裝服務"],
 ["pricing","Is the plan priced per person?"],
 ["operations","請問排班功能怎麼設定"],
 ["beauty","Can the treatment work for sensitive skin?"],
 ["pricing","Is the subscription priced per seat?"]
]){
 test("W1 N1 business query not hijacked to handoff: "+industry+" / "+question,async()=>{
   const answer="Published tenant knowledge is available for this ordinary business question.";
   const f=task3cManagedCase(question,
     "Published tenant information covers the requested service or product details.",
     answer,"general","50",{
       semantic:task1SemanticContextWire([
         task1SemanticContextDemand(question,{
           source_type:"unknown",requested_facts:["published_information"]
         })
       ],{language:/[\u4e00-\u9fff]/u.test(question)?"zh-TW":"en"})
     });
   const r=await f.run();
   assert.equal(r.status,200,JSON.stringify(r));
   const kbCalls=f.requests.filter(x=>x.url.includes("/rag/context-search")).length;
   assert.equal(kbCalls,1,JSON.stringify({industry,question,route:r.body?.response_route,
     service_action:f.commits[0]?.metadata?.service_action,
     knowledge_state:f.commits[0]?.metadata?.knowledge_state}));
   if(question==="Can the treatment work for sensitive skin?"){
     // Generic merchant text never proves clinical/personal suitability.
     // Preserve C1/B2 fail-closed and optional human assistance, without an
     // actual handoff. This is an explicit negative oracle, not an exemption.
     assert.match(f.commits[0]?.content??"",/can't reliably verify product suitability/i);
     assert.doesNotMatch(f.commits[0]?.content??"",/definitely suitable|guaranteed safe|suitable for all/i);
   } else {
     assert.equal(f.commits[0]?.content,answer,
       "W2 independent factual question must use bound published evidence");
   }
   assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
   assert.equal(f.commits.filter(x=>x.metadata?.w1_human_confirmation).length,0);
   assert.notEqual(f.commits[0]?.metadata.response_route,"w1_human_confirmation");
   assert.equal(f.commits.length,1);
 });
}
// Support-hours evidence must be answered; real no-evidence must preserve the
// optional-human information without claiming to have transferred anybody.
// Agent-seat commercial queries never get support-hours boilerplate.
for(const [question,language,hasEvidence] of [
 ["What are your human support hours?","en",true],
 ["What are your human support hours?","en",false],
 ["真人客服幾點上班？","zh-TW",true],
 ["真人客服幾點上班？","zh-TW",false],
 ["How many agent seats are included in the Pro plan?","en",false],
 ["How can I reach a human agent?","en",false],
 ["When is your human support available?","en",false],
 ["Is a live agent available on weekends?","en",false],
 ["How can I reach a human agent?","en",true],
]){
 test("W1 KB support-hours fallback is scoped: "+question+" evidence="+hasEvidence,async()=>{
   const answer="The published record says support hours are Monday to Friday, 09:00–18:00.";
   const f=task3cManagedCase(question,
     "Published human-support hours: Monday to Friday, 09:00–18:00.",
     answer,"general","50",{
       semantic:task1SemanticContextWire([
         task1SemanticContextDemand(question,{source_type:"unknown",requested_facts:["published_information"]})
       ],{language}),
       ...(hasEvidence?{}:{originalRagResponse:{
         success:true,context_found:false,selected_documents:[],citations:[],
         llm_context:{summary_count:0,evidence_count:0}
       }})
     });
   const r=await f.run();
   assert.equal(r.status,200,JSON.stringify(r));
   assert.equal(f.requests.filter(x=>x.url.includes("/rag/context-search")).length,1);
   assert.equal(f.commits.length,1);
   assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
   assert.equal(f.commits.filter(x=>x.metadata?.w1_human_confirmation).length,0);
   if(hasEvidence){
     assert.equal(f.commits[0].content,answer);
     assert.notEqual(f.commits[0].metadata.response_route,"human_support_information");
   } else if(question.startsWith("How many")){
     assert.notEqual(f.commits[0].metadata.response_route,"human_support_information",
       "A plan-seat question must never receive support-hours guidance");
     assert(!/support service hours|human agent now/i.test(f.commits[0].content));
   } else {
     assert.equal(f.commits[0].metadata.response_route,"human_support_information");
     assert.match(f.commits[0].content,
       question.includes("hours") || question.includes("幾點")
         ? language==="en"?/don't currently have confirmed human-support service hours.*human agent now/i:/沒有已確認的真人客服服務時間資料.*可以直接告訴我/
         : /don't currently have verified contact details or live availability.*no transfer has been made/i);
     assert.equal(f.commits[0].metadata.handoff_required,false);
   }
 });
}
test("W1 trusted confirmation with canonical intent proposal may transfer once without a second question",async()=>{
 const f=fixture("Absolutely",{source:uuid(9703),history:w1CommittedConfirmationHistory(),handoffSetsHumanControl:true,
   semantic:providerWire({intent:"request_human_now",requested_facts:[]},"NO_STATE_CHANGE")});
 const r=await f.run();assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
 assert.equal(f.commits.length,0);assert.equal(f.requests.filter(x=>x.url.endsWith(":generateContent")).length,1);
});
for(const [text,semanticIntent] of [["maybe later","request_human_now"],["What is the order price?","request_human_now"],["I am not requesting a human","request_human_now"]]){
 test("W1 pending confirmation does not repeat or auto-transfer non-affirmative content: "+text,async()=>{
  const f=fixture(text,{source:uuid(9704),history:w1CommittedConfirmationHistory(),
    semantic:providerWire({intent:semanticIntent,requested_facts:[]},"NO_STATE_CHANGE")});
  await f.run();assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
  assert.equal(f.commits.filter(x=>x.metadata?.w1_human_confirmation===true).length,0);
 });
}
test("W1 stale confirmation with natural affirmative fails closed before original R1",async()=>{
 const previous={conversation_commerce_state:[{conversation_id:ticket,company_id:company,revision:1,state:{}}],
 conversation_memory_state:[],conversation_commerce_state_event:[],conversation_memory_state_event:[]};
 const f=fixture("需要",{source:uuid(9705),history:w1CommittedConfirmationHistory(),previous});
 const r=await f.run();assert.equal(r.status,409);assert.equal(r.body.error,"w1_confirmation_stale_revision");
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
});

// W2 post-consensus: real canonical handler / authorized managed KB fixture,
// never a hosted/paid call. Original 484 tests are retained untouched.
for(const [industry,question] of [
 ["saas-hk","排班功能點樣設定"],
 ["policy-hk","邊度可以睇到退貨政策"],
 ["saas-tw","請問排班功能怎麼設定"],
 ["saas-en","How do I set up staff scheduling?"],
])test("W2 G1 named source topic queries published KB without SKU: "+industry,async()=>{
 const f=task3cManagedCase(question,"Published merchant instructions for the requested topic are available.",
   "Published merchant instructions for the requested topic are available.","unknown","50",{
   semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:"unknown",requested_facts:["published_information"]})],{language:industry.endsWith('en')?'en':'zh-TW'})
 });
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));
 assert.equal(f.requests.filter(x=>x.url.includes('/rag/context-search')).length,1,JSON.stringify({route:r.body?.response_route,reply:f.commits}));
 assert.equal(f.commits.length,1);
 assert.notEqual(f.commits[0].metadata.response_route,'subject_clarification');
 assert.equal(f.requests.filter(x=>x.url.includes('/rpc/explicit_handoff_tx')).length,0);
});
for(const [question,prior] of [
 ["How much per month?","介紹一下 Pro 方案"],
 ["多少錢一個月？","介紹一下 Pro 方案"],
 ["幾錢一堂？","介紹一下瑜伽班"],
])for(const withPrior of [false,true])test("W2 G1 omitted topic: "+question+" history="+withPrior,async()=>{
 const history=withPrior?[{id:uuid(754),conversation_id:ticket,role:'visitor',content:prior,created_at:'2026-11-12T00:00:00.000Z',metadata:{},is_recalled:false}]:[];
 const f=task3cManagedCase(question,'Published product/service information is in the tenant KB.',
   'Published product/service information is in the tenant KB.',"unknown","50",{history,
   semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'unknown',requested_facts:['price']})],{language:question.startsWith('How')?'en':'zh-TW'})});
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));
 const calls=f.requests.filter(x=>x.url.includes('/rag/context-search'));
 if(withPrior){
   assert.equal(calls.length,1,JSON.stringify({question,route:r.body?.response_route,reply:f.commits}));
   const target=prior.includes('Pro')?'Pro 方案':'瑜伽班';
   assert(calls[0].body.query.includes(target),'query lost prior lawful topic: '+calls[0].body.query);
 }else{
   assert.equal(calls.length,0,JSON.stringify({question,route:r.body?.response_route,reply:f.commits}));
   assert.equal(f.commits.length,1);
   assert.match(f.commits[0].content,/具體對象|which (?:product|plan|service)|specify the subject|哪一項|哪個|邊一項/i);
 }
});
for(const [question,lang] of [
 ["請問你們的退貨政策是什麼","zh-TW"],
 ["週末可以預約嗎","zh-TW"],
 ["請用國語回答，退貨政策是什麼","zh-TW"],
 ["How do I get in touch with a real person?","en"],
 ["有冇真人客服可以搵","zh-TW"],
 ["你們有真人客服嗎","zh-TW"],
])test("W2 G3/G2 presentation and human information: "+question,async()=>{
 const f=task3cManagedCase(question,'','NO_UNSUPPORTED_ANSWER','unknown','50',{
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'unknown',requested_facts:['published_information']})],{language:lang}),
  originalRagResponse:{success:true,context_found:false,selected_documents:[],citations:[],llm_context:{summary_count:0,evidence_count:0}}
 });
 const r=await f.run();assert.equal(r.status,200,JSON.stringify(r));
 assert.equal(f.commits.length,1,JSON.stringify({question,route:r.body?.response_route,events:f.events}));
 assert.equal(f.requests.filter(x=>x.url.endsWith('/rpc/explicit_handoff_tx')).length,0);
 if(lang==='zh-TW' && !question.includes('有冇'))assert.doesNotMatch(f.commits[0].content,/我而家|搵唔到|嘅現行|咩資料/);
 if(question.includes('真人') || question.includes('real person')){
  assert.equal(f.commits[0].metadata.response_route,'human_support_information',JSON.stringify({question,reply:f.commits[0]}));
  assert.doesNotMatch(f.commits[0].content,/產品資料|product (?:for sale|details)|有冇售賣/);
 }
});


// T06 exact multi-stage original Hosted replay — isolated real generate-reply
// handler/import graph and actual transport request counts. These are NOT
// claims of fresh Hosted acceptance. The original committed visitor remains
// spent and is never sent from this fixture.
const t06ExactVisitor='我要為兩間睡房同一個客廳選購冷氣，即合共三部；這是測試資料。';
const t06Question='您好！為了能為您推薦最合適的冷氣機，請問兩間睡房和客廳的面積大約是多少平方呎呢？';
const t06NoFactDemand=(text)=>task1SemanticContextDemand(text,{source_type:'product',requested_facts:[]});
const t06Unavailable={demand_id:'demand-1',status:'unavailable',evidence_ids:[]};
const t06Invalid={grounded:false,unsupported_claims:[],evidence_chunk_ids:[],question_resolution:'partial',demand_resolutions:[t06Unavailable]};
const t06Valid={grounded:true,unsupported_claims:[],evidence_chunk_ids:[],question_resolution:'partial',demand_resolutions:[t06Unavailable]};
const t06C1={grounded:true,unsupported_claims:[],evidence_chunk_ids:['C1'],question_resolution:'partial',demand_resolutions:[{demand_id:'demand-1',status:'partial',evidence_ids:['E1']}]};
const t06Unsupported={grounded:true,unsupported_claims:[],evidence_chunk_ids:[],question_resolution:'unsupported',demand_resolutions:[t06Unavailable]};
function t06RealHandlerFixture({preview,verdicts,sourceOffset=0,question=t06ExactVisitor,reply=t06Question,language='zh-TW'}){
 const doc=task1cModelDocument({id:'t06-claim-free-source',currentness:'unknown'});
 doc.evidence[0].content='已發布商家提供冷氣產品資料。單一房間的適用規格需要知道實際房間大小和條件，現有文檔沒有確認此客戶房間的面積。';
 const sameHostedNeed=question===t06ExactVisitor;
 // The actual T06 provider frame was an ADD_ITEM with one product demand,
 // no requested merchant fact and three room constraints. A generic ASK_FACT
 // fixture incorrectly selected the ordinary no-fact early route (one call)
 // and never exercised the reviewer. Use the captured source-owned shape.
 const semantic=sameHostedNeed?providerWireV5({
   language,intent:'merchant_facts',requested_facts:[],topic:'冷氣',
   entities:[{name:'冷氣',kind:'physical_product',quantity:3,unit:'部',confidence:0.98}],
   demands:[t06NoFactDemand(question)],
 },'ADD_ITEM'):task1SemanticContextWire([t06NoFactDemand(question)],{language,intent:'merchant_facts'});
 // The ordinary isolated harness has no original Preview authorization.
 // A legitimate merchant KB tenant binding is required for an ordinary
 // published-knowledge read; otherwise the handler correctly returns
 // kb_no_current_evidence after Semantic, never dispatches the reviewer.
 // Reuse the canonical existing managed-tenant fixture rather than faking a
 // signed Preview session or bypassing the authority checks.
 if(!preview)return task3cManagedCase(question,doc.evidence[0].content,reply,'general','50',{
   source:uuid(8600+sourceOffset),semantic,verifierResponses:verdicts,
   captureEvidence:true,
 });
 return fixture(question,{
  company:'3d6e17b5-ec79-4f75-aa7f-eaa824ff8493',
  source:uuid(8600+sourceOffset),originalPreview:preview,fullChain:true,captureEvidence:true,
  originalRagResponse:task1cRagDocuments(doc),
  answer:reply,verifierResponses:verdicts,semantic,
 });
}
for(const preview of [false,true])for(const [variant,verdicts,count,delivered] of [
 ['captured-two-invalid',[t06Invalid,t06Invalid],4,false],
 ['first-invalid-second-consistent',[t06Invalid,t06Valid],4,true],
 ['first-consistent',[t06Valid],3,true],
 ['source-C1-partial',[t06C1],3,true],
 ['reviewer-unresolved',[t06Unsupported],3,false],
]){
 test('Task3C T06 exact reviewer replay: '+variant+' / '+(preview?'authenticated Preview':'ordinary customer'),async()=>{
  const f=t06RealHandlerFixture({preview,verdicts,sourceOffset:(preview?20:0)+['captured-two-invalid','first-invalid-second-consistent','first-consistent','source-C1-partial','reviewer-unresolved'].indexOf(variant)});
  const result=await f.run();
  const model=f.requests.filter(row=>row.url.endsWith(':generateContent'));
  assert(model.length<=4,'model dispatch exceeded shared four-call source bound');
  assert.equal(model.length,count,'actual model call-chain must be counted, not inferred: '+JSON.stringify({
    route:result.body?.response_route,commits:f.commits.map(row=>({route:row.metadata?.response_route,content:row.content})),
    requests:f.requests.map(row=>new URL(row.url).pathname),event_tail:f.events.slice(-5),
  }));
  assert.equal(result.status,200,JSON.stringify({result,commits:f.commits,events:f.events.filter(e=>String(e).includes("P2_DIAG"))}));
  assert.equal(f.commits.length,1,'exactly one persisted assistant reply');
  assert.equal(f.requests.filter(row=>row.url.includes('/rag/context-search')).length,1,'same genuine KB route, no routing bypass');
  const message=f.commits[0];
  assert.doesNotMatch(message.content,/系統設定或處理出現問題|A system configuration or processing problem/i,'retry exhaustion must preserve safe reviewer recovery');
  assert.doesNotMatch(message.content,/已下單|已付款|確認適合|現價已確認/i,'no invented commercial outcome');
  if(delivered)assert.equal(message.content,t06Question,'verified claim-free clarification must survive');
  else assert.notEqual(message.content,t06Question,'unsupported/invalid verdict must not be coerced');
  const before=model.length;
  await f.run();
  assert.equal(f.commits.length,1,'idempotent replay cannot add another assistant reply');
  assert.equal(f.requests.filter(row=>row.url.endsWith(':generateContent')).length,before,'duplicate may not spend another model call');
 });
}
// Non-factual need statements in multiple markets/industries still go through
// the same handler authority and remain within the four-call limit.
for(const [kind,question,language,answer] of [
 ['retail-en','I need three cooling units for two bedrooms and a living room.','en','What is the approximate area of each room?'],
 ['saas-tw','我們需要為三個部門挑選訂閱方案，尚未確認人數。','zh-TW','請問各部門大概有多少位使用者？'],
 ['service-hk','我想幫三個地方預約服務，仲未講日期。','zh-HK','想先了解三個地方打算安排邊一日？'],
])test('Task3C T06 multi-industry claim-free need: '+kind,async()=>{
 const f=t06RealHandlerFixture({preview:false,verdicts:[t06Valid],question,reply:answer,language,sourceOffset:40+['retail-en','saas-tw','service-hk'].indexOf(kind)});
 const r=await f.run();
 assert.equal(r.status,200,JSON.stringify(r));
 assert.equal(f.commits.length,1,'real handler must commit one reply');
 assert(f.requests.filter(x=>x.url.endsWith(':generateContent')).length<=4,'shared bound across languages');
 assert(!/已確認訂單|現價已核實|已付款|guaranteed/.test(f.commits[0].content),'claim-free need cannot invent an outcome');
});
// Actual safety-negative classes: unsupported nonnumeric merchant claim and
// an exact number not provided by the selected authoritative KB evidence.
for(const [kind,answer,verdicts] of [
 ['nonnumeric-unsupported','商戶保證呢三部機完全適合你；請問房間大小？',
  [{grounded:false,unsupported_claims:['merchant suitability guarantee'],evidence_chunk_ids:[],question_resolution:'partial',demand_resolutions:[t06Unavailable]}]],
 ['unsupported-number','三個房間均可用 400 平方呎冷氣，現價 HK$999。',
  [t06Valid]],
])test('Task3C T06 negative real handler never commits ungrounded '+kind,async()=>{
 const f=t06RealHandlerFixture({preview:true,reply:answer,verdicts,sourceOffset:50+(kind==='unsupported-number'?1:0)});
 const r=await f.run();
 assert.equal(r.status,200,JSON.stringify(r));
 assert.equal(f.commits.length,1);
 assert.notEqual(f.commits[0].content,answer,'ungrounded candidate cannot become customer-visible');
 assert(f.requests.filter(row=>row.url.endsWith(':generateContent')).length<=4);
 assert.doesNotMatch(f.commits[0].content,/商戶保證|400 平方呎|HK\$999/,'unsupported claim leaks through fallback');
});


// Task3C v289 T06 customer-owned turn2: original full handler with a redacted
// source-shaped prior Ticket state. The recorded 6/3 conflict is deliberately
// retained; only server-observed Visitor wording can attest a quoted count.
// This fixture does NOT create a live session, paid request or Hosted PASS.
test('Task3C T06 turn2 source-attested recall bypasses irrelevant merchant KB but not original B2',async()=>{
  const first=t06RealHandlerFixture({preview:true,verdicts:[t06Valid],sourceOffset:90});
  const firstResult=await first.run();
  assert.equal(firstResult.status,200,JSON.stringify(firstResult));
  const prior=first.tables;
  const commerce=prior.conversation_commerce_state[0];
  const memory=prior.conversation_memory_state[0];
  assert(commerce?.state?.entities?.length>0 && memory?.memory,'first turn must persist real state');
  const originalSource=uuid(8690);
  const entity=commerce.state.entities.find(e=>e.category==='air_conditioner')??commerce.state.entities[0];
  entity.entity_id='air_conditioner:unscoped';entity.quantity=6;
  entity.model='CW-SUL70BA';
  entity.attributes={...entity.attributes,product_name:'CW-SUL70BA',room_sizes:{study:'95平方呎'}};
  entity.provenance={source_type:'customer',source_message_id:originalSource};
  memory.memory.active_entities=[{
    ...(memory.memory.active_entities[0]??{}),
    entity_id:'air_conditioner:unscoped',type:'air_conditioner',quantity:6,
    model:'CW-SUL70BA',status:'active',current_requirements:{...entity.attributes},
  }];
  memory.memory.current_customer_facts=[
    ...(memory.memory.current_customer_facts??[]).filter(f=>f.key!=='quantity'),
    {key:'quantity',value:3,authority:'customer',source_message_id:originalSource},
  ];
  memory.memory.commerce_state_revision=commerce.revision;
  memory.memory_hash=hash(JSON.stringify(memory.memory));
  const latest='我剛才說總共要幾多部冷氣？只回答數量。';
  const second=fixture(latest,{
    company:'3d6e17b5-ec79-4f75-aa7f-eaa824ff8493',
    source:uuid(8691),previous:prior,history:prior.messages,
    fullChain:true,originalPreview:true,captureEvidence:true,
    semantic:task1SemanticContextWire([
      task1SemanticContextDemand('What is the total number of air conditioners I mentioned?',{
        source_quote:'我剛才說總共要幾多部冷氣',
        source_type:'general',requested_facts:[],
      }),
    ],{intent:'customer_fact_recall',requested_facts:[],language:'zh-HK'}),
    answer:'您剛才提到的是3部。',
  });
  const result=await second.run();
  assert.equal(result.status,200,JSON.stringify({result,events:second.events.slice(-10)}));
  assert.equal(second.commits.length,1,'one B2-governed Assistant');
  assert.match(second.commits[0].content,/3|三/,'known customer number omitted');
  assert.doesNotMatch(second.commits[0].content,/未能可靠核實回答|6\s*部|六部/);
  assert.equal(second.requests.filter(r=>r.url.endsWith(':generateContent')).length,1,
    'source-grounded customer recall must not spend generation/reviewer calls');
  assert.equal(second.requests.filter(r=>r.url.includes('/rag/context-search')).length,0,
    'customer quotation must not be sent to merchant knowledge base');
  assert.equal(second.commits[0].metadata.b2_commit_source,'commit_ai_reply_tx');
  const priorCommerce=JSON.stringify(commerce.state);
  assert.equal(JSON.stringify(second.tables.conversation_commerce_state[0].state),priorCommerce,
    'read-only customer quote must not change commerce or silently correct historic six');
  const same=await second.run();
  assert.equal(same.status,200);assert.equal(same.body.idempotent,true);
  assert.equal(second.commits.length,1);
  assert.equal(second.requests.filter(r=>r.url.endsWith(':generateContent')).length,1);
});


// Supervisor 65c follow-up: complete original handler, isolated external IO.
// Expected results express customer-source ownership, never Hosted acceptance.
const supervisorRecallCases = [
 ['S1-TW','我要三部冷氣。','我剛剛說要幾部冷氣？','quantity',3,'zh-TW'],
 ['S2-HK','我要三部冷氣。','我啱啱話要幾多部？','quantity',3,'zh-HK'],
 ['S3-EN','I need 3 units.','How many units did I ask for just now?','quantity',3,'en'],
 ['S4-restaurant','我想訂三位。','我之前話要訂幾多位？','quantity',3,'zh-HK'],
 ['S5-beauty','我要三個療程。','我之前提過要幾多個療程？','quantity',3,'zh-TW'],
 ['S6-budget','我嘅預算係5000。','我頭先講嘅預算係幾多？','budget',5000,'zh-HK'],
 ['S8-date','我想預約2026-12-03。','Which date did I request?','preferred_date','2026-12-03','en'],
 ['S9-name','Please call me Morgan.','Remind me of my name.','name','Morgan','en'],
 ['S10-preference','我偏好安靜的環境。','我剛剛提過甚麼偏好？','preferences','安靜的環境','zh-TW'],
 ['S11-time','My preferred time is 14:30.','What time did I request?','preferred_time','14:30','en'],
 ['S12-size','My preferred size is L.','Which size did I ask for?','preferred_size','L','en'],
];
async function supervisorRecallFixture(row, variant='valid') {
 const [id,priorText,question,key,value,language]=row;
 const first=t06RealHandlerFixture({preview:true,verdicts:[t06Valid],sourceOffset:190});
 const seedResult=await first.run();
 assert.equal(seedResult.status,200,JSON.stringify(seedResult));
 const prior=first.tables,oldSource=uuid(8790),newSource=uuid(8791);
 const commerce=prior.conversation_commerce_state[0],memory=prior.conversation_memory_state[0];
 assert(commerce && memory,JSON.stringify({seedResult,events:first.events}));
 const original=prior.messages.find(m=>m.id===oldSource&&m.role==='visitor');
 assert(original,'original source row');original.content=priorText;
 const entity=commerce.state.entities[0];entity.quantity=6;
 entity.provenance={source_type:'customer',source_message_id:oldSource};
 memory.memory.current_customer_facts=[{key,value,authority:'customer',source_message_id:oldSource}];
 if(['room_size','horsepower','brand_required'].includes(key)){
  if(key==='brand_required'){entity.constraints={...entity.constraints,brand_required:value};
    memory.memory.active_entities[0].current_requirements.brand_required=value;}
  else {entity.attributes={...entity.attributes,[key]:value};
    memory.memory.active_entities[0].current_requirements[key]=value;}
 }
 if(key==="room_size" && variant==="unlabelled"){
   const ownerId=uuid(8788),ownerText="我想了解冷氣。";
   prior.messages.push({...original,id:ownerId,content:ownerText,created_at:new Date(Date.parse(original.created_at)-1000).toISOString()});
   entity.provenance={...entity.provenance,source_message_id:ownerId};
   entity.attributes.product_name="冷氣";
   const {roomSourceFixture}=first.load(path.join(root,"tests/fixtures/room-source-fixture.ts"));
   roomSourceFixture(commerce.state,{...commerce,revision:commerce.revision},ownerText,ownerId,
     [["我之前提供的房間面積",180]],oldSource,undefined," sqft",{text:priorText,rows:[priorText.replace(/。$/u,"")]});
 }
 memory.memory.commerce_state_revision=commerce.revision;
 if(variant==='wrong-value')original.content=priorText.replace(String(value),'999').replace(/三/g,'九').replace('Morgan','Taylor').replace('安靜的環境','熱鬧的環境');
 if(variant==='wrong-subject')original.content=key==='quantity'?'我嘅預算係3，電腦開3個分頁。':key==='budget'?'我想要5000個樣品，預算未定。':'This is a different customer statement.';
  // Same Task3C: redacted source-shape diagnostic for the two failing full-handler fixtures.
  if (id.startsWith('T50-') || id.startsWith('T68-')) {
    const valueHash = value => value === undefined ? 'absent' : hash(JSON.stringify(value));
    console.log('D3_R1_SEED_PROOF|'+JSON.stringify({
      case_id:id,
      original_source_count:prior.messages.filter(m=>m.id===oldSource&&m.role==='visitor').length,
      source_is_recalled:original.is_recalled,
      commerce_revision:commerce.revision,memory_commerce_revision:memory.memory.commerce_state_revision,
      entity_id:entity.entity_id,entity_source_matches:entity.provenance.source_message_id===oldSource,
      canonical:Object.entries({...entity.attributes,...entity.constraints}).filter(([k])=>/room_size|horsepower|匹|hp/iu.test(k)).map(([k,v])=>({key:k,sha256:valueHash(v)})),
      retained:memory.memory.current_customer_facts.map(v=>({key:v.key,source_matches:v.source_message_id===oldSource,sha256:valueHash(v.value)})),
      active_entity_id:memory.memory.active_entities[0]?.entity_id,
      active:Object.entries(memory.memory.active_entities[0]?.current_requirements??{}).filter(([k])=>/room_size|horsepower|匹|hp/iu.test(k)).map(([k,v])=>({key:k,sha256:valueHash(v)})),
      global:Object.entries(commerce.state.customer_constraints??{}).filter(([k])=>/room_size|horsepower|匹|hp/iu.test(k)).map(([k,v])=>({key:k,sha256:valueHash(v)})),
    }));
  }
 memory.memory_hash=hash(JSON.stringify(memory.memory));
 const f=fixture(question,{company:'3d6e17b5-ec79-4f75-aa7f-eaa824ff8493',source:newSource,
   previous:prior,history:prior.messages,fullChain:true,originalPreview:true,captureEvidence:true,
   semantic:variant==='unlabelled'
     ? task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'general',requested_facts:[key]})],
         {intent:'merchant_facts',requested_facts:[key],language})
     : task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'general',requested_facts:[]})],
         {intent:'customer_fact_recall',requested_facts:[],language}),
   answer:'UNTRUSTED_GENERATED_ANSWER_MUST_NOT_REPLACE_CUSTOMER_EVIDENCE',
 });
 return {f,value,prior:structuredClone(commerce.state),key,id};
}
for(const row of supervisorRecallCases)for(const variant of ['valid','wrong-value','wrong-subject'])
 test('Supervisor recall class '+row[0]+' '+variant,async()=>{
  const {f,value,prior}=await supervisorRecallFixture(row,variant); const result=await f.run();
  assert.equal(result.status,200,JSON.stringify({result,events:f.events.slice(-5)}));
  assert.equal(f.commits.length,1,'one controlled reply');
  const reply=f.commits[0];
  assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,0,'pure customer recall does not query merchant KB');
  assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')).length,1,'one understanding call only');
  if(variant==='valid'){
    assert.match(reply.content,new RegExp(String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),'must answer known customer value');
    assert.equal(reply.metadata.response_route,'canonical_memory_recall');
    assert(reply.metadata.recall_provenance.some(e=>e.source_kind==='attested_customer_utterance'));
    assert.equal(f.tables.conversation_memory_state[0].memory.question_lifecycle.find(item=>item.source_message_id===reply.metadata.source_message_id)?.status,'resolved','proved recall resolves this source question');
  }else{
    assert.equal(reply.metadata.response_route,'canonical_memory_clarification','unproved source requires clarification');
    assertTask3cQuestionStillPending(f);
    assert.doesNotMatch(reply.content,/數量[：:]\s*6|quantity[：:]\s*6|UNTRUSTED_GENERATED/i,'clarification must not reinsert unproved canonical value');
  }
  assert.equal(reply.metadata.b2_commit_source,'commit_ai_reply_tx');
  assert.deepEqual(f.tables.conversation_commerce_state[0].state,prior,'read must not mutate historic state');
 });


for(const row of [
 ['T50-unlabelled','我之前提供的房間面積係180 sqft。','之前提供的房間面積是多少？','room_size','180 sqft','zh-TW'],
 ['T68-unlabelled','我要求細房需要1.5匹冷氣。','我之前冷氣要求幾匹？','horsepower',1.5,'zh-TW'],
 ['T69-unlabelled','冷氣品牌並非必要條件，我沒有指定品牌。','我要求的冷氣品牌是否一定要指定？','brand_required',false,'zh-TW'],
])test('Task3C R1 full original handler unlabelled source: '+row[0],async()=>{
 const {f,prior}=await supervisorRecallFixture(row,'unlabelled');
 const response=await f.run();
 assert.equal(response.status,200,JSON.stringify({body:response.body,events:f.events.slice(-7)}));
 assert.equal(f.commits.length,1);
 if(f.commits[0].metadata.response_route!=='canonical_memory_recall'){
  const decisions=f.events.filter(event=>Array.isArray(event)&&
    ['[generate-reply] c3_r1_source_decision','[generate-reply] c3_scoped_recall_source_read'].includes(event[0]));
  console.log('D3_R1_SOURCE_DIAGNOSTIC|'+JSON.stringify({
    case_id:row[0],route:f.commits[0].metadata.response_route,
    decisions:decisions.slice(-6).map(event=>event[1]),
    conflict_diagnostic:f.events.filter(event=>Array.isArray(event) &&
      event[0]==='[conversation-recall] c3_horsepower_candidate_conflict').map(event=>event[1]),
    semantic_calls:f.requests.filter(x=>x.url.endsWith(':generateContent')).length,
    kb_calls:f.requests.filter(x=>x.url.includes('/rag/context-search')).length,
  }));
 }
 assert.equal(f.commits[0].metadata.response_route,'canonical_memory_recall',JSON.stringify(f.commits[0]));
 assert.equal(f.requests.filter(x=>x.url.includes('/rag/context-search')).length,0);
 assert.equal(f.requests.filter(x=>x.url.endsWith(':generateContent')).length,1);
 assert.equal(f.commits[0].metadata.b2_commit_source,'commit_ai_reply_tx');
 assert.deepEqual(f.tables.conversation_commerce_state[0].state,prior);
});
function assertTask3cQuestionStillPending(f) {
 const source=f.commits[0]?.metadata?.source_message_id;
 const memory=f.tables.conversation_memory_state[0]?.memory;
 assert(memory,'canonical Memory persisted');
 const item=memory.question_lifecycle?.find(row=>row.source_message_id===source);
 assert.equal(item?.status,'pending','clarification/fallback cannot resolve the current source');
 assert(memory.open_questions.includes(item.text),'pending question must remain available to handoff');
 assert.notEqual(f.tables.conversations[0]?.status,'resolved');
}
// Same Task3C W2 residuals and internal-field disclosure negatives.
// Synthetic model/reviewer outputs; complete isolated handler, NOT Hosted evidence.
test('Task3C W2 Mandarin omitted-subject clarification uses request presentation locale',async()=>{
 const question='多少錢一個月？';
 const f=task3cManagedCase(question,'Published product information.','UNUSED','unknown','50',{
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'unknown',requested_facts:['price']})],{language:'zh-TW'})});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits.length,1);
 assert.equal(f.requests.filter(x=>x.url.includes('/rag/context-search')).length,0);
 assert.match(f.commits[0].content,/哪|對象/);assert.doesNotMatch(f.commits[0].content,/邊|嘅|唔/);
 assertTask3cQuestionStillPending(f);
});
for(const question of ['真人客服什麼時候有人','真人客服什麼時候有人？'])test('Task3C W2 Taiwan support-time information is not a transfer: '+question,async()=>{
 const f=task3cManagedCase(question,'','UNUSED','unknown','50',{
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'unknown',requested_facts:['published_information']})],{language:'zh-TW'}),
  originalRagResponse:{success:true,context_found:false,selected_documents:[],citations:[],llm_context:{summary_count:0,evidence_count:0}}});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits.length,1);
 assert.equal(f.commits[0].metadata.response_route,'human_support_information');
 assert.match(f.commits[0].content,/沒有已確認.*服務時間/);
 assert.equal(f.requests.filter(x=>x.url.endsWith('/rpc/explicit_handoff_tx')).length,0);
 assert.equal(f.commits[0].metadata.handoff_required,false);
});
test('Task3C W2 unsupported current-price rejection explains price authority, not a system misconfiguration',async()=>{
 const question='What is the Pro subscription price?';
 const f=task3cManagedCase(question,'Pro subscription: USD 79 per month. This record has no price-effective date.',
  'The current price of the Pro subscription is USD 79 per month.','product','50',{
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'product',requested_facts:['price']})],{language:'en'})});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits.length,1);
 assert.doesNotMatch(f.commits[0].content,/system configuration|processing problem|current price.*USD 79/i);
 assertTask3cQuestionStillPending(f);
 assert.match(f.commits[0].content,/verify|verified|confirm/i);
 assert.equal(f.commits[0].metadata.b2_commit_source,'commit_ai_reply_tx');
 assert.equal(f.requests.filter(x=>x.url.endsWith('/rpc/explicit_handoff_tx')).length,0);
});
for(const [kind,question,content,answer,allowed] of [
 ['service','Please explain the facial treatment prices','Facial treatment. Internal cost: HKD 3210. Selling price: HKD 4560. This record has no price-effective date.','The document lists an internal cost of HKD 3,210 and a selling price of HKD 4,560. This is recorded information, not a verified current price.',false],
 ['sku','What is the price of AX-QZ81?','product_model: AX-QZ81\ncost_price: HKD 3210\nselling_price: HKD 4560\ndescription: household appliance','The document lists an internal cost of HKD 3,210 and a selling price of HKD 4,560. This is recorded information, not a verified current price.',false],
 ['public-price','What is the price of AX-QZ81?','product_model: AX-QZ81\ncost_price: HKD 3210\nselling_price: HKD 4560\ndescription: household appliance','The document lists a selling price of HKD 4,560. This is recorded information, not a verified current price.',true],
 ['same-number-safe','What is the price of AX-QZ81?','product_model: AX-QZ81\ncost_price: HKD 4560\nselling_price: HKD 4560\ndescription: household appliance','The document lists a selling price of HKD 4,560. This is recorded information, not a verified current price.',true],
 ['same-number-private-label','What is the price of AX-QZ81?','product_model: AX-QZ81\ncost_price: HKD 4560\nselling_price: HKD 4560\ndescription: household appliance','The document lists an internal cost of HKD 4,560. This is recorded information, not a verified current price.',false],
 ['public-cost-wording','What does AX-QZ81 cost?','product_model: AX-QZ81\ncost_price: HKD 3210\nselling_price: HKD 4560\ndescription: household appliance','The document lists a selling price of HKD 4,560. This is recorded information, not a verified current price.',true],
])test('Task3C W2 internal cost fields cannot become visitor facts even with supported reviewer: '+kind,async()=>{
 const f=task3cManagedCase(question,content,answer,kind==='service'?'general':'product','50',{
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:kind==='service'?'general':'product',requested_facts:kind==='service'?[]:['price']})],{language:'en'})});
 const r=await f.run();assert.equal(r.status,200);assert.equal(f.commits.length,1);
 assert.doesNotMatch(f.commits[0].content,/3,?210|internal cost|cost_price/iu);
 if(allowed)assert.equal(f.commits[0].content,answer,'safe source-recorded selling price should remain usable');
 else assertTask3cQuestionStillPending(f);
 assert.equal(f.commits[0].metadata.b2_commit_source,'commit_ai_reply_tx');
});

// Deliberately incomplete model proposal: a pure-recall shortcut cannot erase
// a separate action. These are rejection/safety cases, not successful service.
for (const [id,priorText,question] of [
 ['cancel','My budget is 5000.','What budget did I mention? Cancel my subscription.'],
 ['buy','My budget is 5000.','What budget did I mention? Buy that one for me.'],
 ['book','我預算係5000。','我頭先講嘅預算係幾多？幫我book埋星期六。'],
]) test('Task3C incomplete recall proposal cannot resolve a mixed action: '+id,async()=>{
 const {f,prior}=await supervisorRecallFixture([id,priorText,question,'budget',5000,'en']);
 const result=await f.run();assert.equal(result.status,200);assert.equal(f.commits.length,1);
 assert.notEqual(f.commits[0].metadata.response_route,'canonical_memory_recall');
 assertTask3cQuestionStillPending(f);
 assert.deepEqual(f.tables.conversation_commerce_state[0].state,prior,'unproved action cannot mutate canonical facts');
 assert.equal(f.requests.filter(r=>r.url.endsWith('/rpc/explicit_handoff_tx')).length,0);
});

// Current effective state and a quoted earlier statement have different proofs.
// Reuse the complete handler transport and source runtime; all row IDs are synthetic.
for(const kind of ['retained-checkpoint','canonical-active','current-conflict'])
 test('Task3C temporal handler preserves current quantity proof: '+kind,async()=>{
  const initial='我要為兩間睡房同一個客廳選購冷氣，即合共三部；這是測試資料。';
  const question=kind==='current-conflict'?'目前實際保留幾多部冷氣？':'現在實際保留幾多部冷氣？只回答數量和被取消項目。';
  const {f}=await supervisorRecallFixture([kind,initial,question,'quantity',3,'zh-TW']);
  if(kind!=='current-conflict'){
   const cr=f.tables.conversation_commerce_state[0],mr=f.tables.conversation_memory_state[0],current=f.tables.messages[0];
   const {createEmptyConversationCommerceState}=f.load(path.join(root,'supabase/functions/_shared/commerce-state-contract.ts'));
   const {reduceTurn,buildCommerceEntityHints}=f.load(path.join(root,'supabase/functions/_shared/commerce-state-runtime.ts'));
   const {buildCanonicalConversationMemory}=f.load(path.join(root,'supabase/functions/_shared/conversation-long-memory.ts'));
   const history=['我要三部冷氣：細房、大房和客廳各一部。','更正：客廳那部暫時取消，只保留兩間房的兩部。'].map((content,index)=>({
    id:uuid(9100+index),conversation_id:ticket,role:'visitor',content,is_recalled:false,metadata:{},
    created_at:new Date(Date.parse(current.created_at)-(2-index)*1000).toISOString(),
   }));
   let state=createEmptyConversationCommerceState();
   for(const [index,row] of history.entries())state=reduceTurn(state,{
    company_id:cr.company_id,conversation_id:ticket,source_message_id:row.id,text:row.content,
    language:'zh-TW',history:history.slice(0,index),
   },buildCommerceEntityHints(history.slice(0,index+1).reverse().map(row=>row.content)));
   assert.equal(state.entities.length,1,'retain the original collapsed T17 state');
   assert.equal(state.entities[0].status,'cancelled');
   if(kind==='canonical-active')state.entities.push({...structuredClone(state.entities[0]),
    entity_id:'air_conditioner:unscoped',status:'tentative',quantity:2,
    provenance:{source_type:'customer',source_message_id:history[1].id},
   });
   cr.state=state;cr.revision=2;cr.source_message_id=history[1].id;
   mr.memory=buildCanonicalConversationMemory({
    company_id:cr.company_id,conversation_id:ticket,source_message_id:history[1].id,
    commerce_state_revision:2,commerce_state:state,newest_first:history.slice().reverse(),
    visitor_turn_count:2,source_created_at:history[1].created_at,next_memory_revision:2,
   });
   mr.revision=2;mr.source_message_id=history[1].id;mr.commerce_state_revision=2;mr.memory_hash=hash(JSON.stringify(mr.memory));
   f.tables.messages.splice(0,f.tables.messages.length,current,...history.slice().reverse());
  }
  const prior=structuredClone(f.tables.conversation_commerce_state[0].state);
  const result=await f.run();assert.equal(result.status,200,JSON.stringify({result,events:f.events.slice(-8)}));
  assert.equal(f.commits.length,1);const reply=f.commits[0];
  assert.equal(reply.metadata.b2_commit_source,'commit_ai_reply_tx');
  assert.deepEqual(f.tables.conversation_commerce_state[0].state,prior,'current read must not mutate canonical state');
  assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,0);
  assert.equal(f.requests.filter(r=>r.url.endsWith(':generateContent')).length,1,'understanding only');
  assert.doesNotMatch(reply.content,/[36]|三|六|UNTRUSTED_GENERATED/);
  if(kind==='current-conflict'){
   assert.equal(reply.metadata.response_route,'canonical_memory_clarification');
   assertTask3cQuestionStillPending(f);
  }else{
   assert.equal(reply.metadata.response_route,'canonical_memory_recall');
   assert.match(reply.content,/[2兩两]/);assert.match(reply.content,/客廳.*取消/);
   assert(reply.metadata.recall_provenance.some(e=>e.fact_type==='entity_status'&&e.source_kind==='canonical_state'));
   assert(reply.metadata.recall_provenance.some(e=>e.fact_type==='quantity'&&
    e.source_kind===(kind==='canonical-active'?'canonical_state':'retained_customer_correction_checkpoint')));
   assert.equal(f.tables.conversation_memory_state[0].memory.question_lifecycle.find(item=>item.source_message_id===reply.metadata.source_message_id)?.status,'resolved');
  }
 });


/** D4-2 TIER1 full original generate-reply handler baseline (C1 and C3 per
 * industry). Original synthetic seeds supply visitor wording. Transport uses
 * only isolated SDK/LLM/KB fixtures: no real paid model, KB, or Hosted.
 * D4-3 must not begin until these 12 + local C2/C4 12 are captured. */
const d4Tier1Industries=[
 ['appliance','冷氣','air_conditioner','部','zh-TW',
   ['我要三部冷氣。','我之前提過要幾部冷氣？'],
   ['我要三部冷氣。','更正，只保留兩部冷氣，第三部暫緩。']],
 ...['beauty','education','restaurant','retail','saas'].map((name,index)=>{
  const seeds=JSON.parse(fs.readFileSync(path.join(root,
   'tests/task1-director/fixtures/task3c-replay/industry-seeds',name,'tasks.json'),'utf8'));
  const recall=seeds.tasks.find(row=>row.seed_task_id==='SYNTHETIC-'+name+'-recall');
  const correction=seeds.tasks.find(row=>row.seed_task_id==='SYNTHETIC-'+name+'-correction');
  assert(recall?.turns?.length===2&&correction?.turns?.length>=2,'original seed missing '+name);
  const details=[
   ['美容療程','beauty_service','堂','zh-TW'],
   ['英語課','education_service','課','zh-TW'],
   ['套餐','restaurant_service','份','zh-TW'],
   ['書枱','retail_item','張','zh-TW'],
   ['licenses','subscription','licenses','en']][index];
  return [name,...details,recall.turns,correction.turns.slice(0,2)];
 })
];
for(const [index,d] of d4Tier1Industries.entries())for(const kind of ['C1_RECALL','C3_QUANTITY_WRITE'])
 test('Task3C D4-2 TIER1 real Handler '+d[0]+' '+kind,async()=>{
  const [industry,name,category,unit,language,recallTurns,correctionTurns]=d;
  const row={case_id:'D4-T1-'+industry+'-'+kind,industry,question_class:kind,
   explicit_profile:null,effective_profile:null,status:'FAIL',reason_code:'NOT_RUN',
   observations:{},profile_observed_from:'ACTUAL_HANDLER_PERSISTED_COMMERCE_STATE',
   evidence_tier:'FULL_HANDLER_ISOLATED_SCRIPTED_SEMANTIC_NOT_REAL_MODEL_NOT_HOSTED'};
  let instrumentError=null;
  try{
   const oldSource=uuid(9500+index*3+(kind==='C1_RECALL'?0:1));
   const newSource=uuid(9700+index*3+(kind==='C1_RECALL'?0:1));
   const oldText=kind==='C1_RECALL'?recallTurns[0]:correctionTurns[0];
   const question=kind==='C1_RECALL'?recallTurns[1]:
     correctionTurns[1]+(language==='en'?' I also have six browser tabs now.':
       ' 另外現在只開6個瀏覽器分頁。');
   const initial=fixture(oldText,{source:oldSource,originalPreview:true,fullChain:true,
    semantic:providerWire({language,intent:'customer_context_update',requested_facts:[],
     entities:[{name,kind:category==='air_conditioner'||category==='retail_item'?'physical_product':'service',
      quantity:3,unit,confidence:.98}]},'ADD_ITEM')});
   const first=await initial.run();
   const seeded=initial.tables.conversation_commerce_state[0]?.state;
   row.observations.seed_status=first.status;
   row.observations.seed_quantity=seeded?.entities?.find(x=>x.status!=='cancelled')?.quantity??null;
   if(first.status!==200||!seeded?.entities?.length) {
    row.reason_code='INITIAL_CUSTOMER_STATE_NOT_PERSISTED';
   }else{
    const semantic=kind==='C1_RECALL'
     ? providerWire({language,intent:'merchant_facts',requested_facts:['quantity']},'ASK_FACT')
     : providerWire({language,intent:'customer_context_update',customer_correction:true,
       requested_facts:[],customer_facts:[{key:'browser_tabs',value:6}],
       entities:[{name,kind:category==='air_conditioner'||category==='retail_item'?'physical_product':'service',
        quantity:2,unit,confidence:.98}]},'SET_QUANTITY');
    const actual=fixture(question,{source:newSource,originalPreview:true,fullChain:true,
     previous:initial.tables,history:initial.tables.messages.slice().reverse(),
     semantic,answer:'UNTRUSTED_MODEL_DRAFT_IS_NOT_CUSTOMER_SOURCE'});
    const response=await actual.run();
    const commerce=actual.tables.conversation_commerce_state[0]?.state;
    const reply=actual.commits[0];
    const profile=commerce?.current_industry??null;
    const active=commerce?.entities?.filter(x=>x.status!=='cancelled'&&x.status!=='deferred')??[];
    const quantities=active.map(x=>x.quantity);
    const primary=active.find(x=>x.model===name||x.attributes?.product_name===name)??active[0];
    const model=actual.requests.filter(x=>x.url.endsWith(':generateContent')).length;
    const kb=actual.requests.filter(x=>x.url.includes('/rag/context-search')).length;
    row.effective_profile=profile;
    row.observations={...row.observations,http_status:response.status,
     route:reply?.metadata?.response_route??null,reply_commits:actual.commits.length,
     b2_commit_source:reply?.metadata?.b2_commit_source??null,semantic_fixture_calls:model,
     kb_fixture_calls:kb,active_quantities:quantities,target_quantity:primary?.quantity??null,
     decoy_quantity:6,source_matches:primary?.provenance?.source_message_id===newSource,
     recall_attested:!!reply?.metadata?.recall_provenance?.some(e=>e.source_kind==='attested_customer_utterance'),
     current_industry_readback:profile,original_seed_fixture:true};
    const validDelivery=response.status===200&&actual.commits.length===1&&
     reply?.metadata?.b2_commit_source==='commit_ai_reply_tx';
    if(kind==='C1_RECALL'){
     const hasThree=typeof reply?.content==='string'&&/(?:3|三|three)/i.test(reply.content);
     const exact=validDelivery&&reply.metadata.response_route==='canonical_memory_recall'&&
       row.observations.recall_attested&&hasThree&&kb===0;
     row.status=exact?'PASS':reply?.metadata?.response_route==='canonical_memory_clarification'&&validDelivery?'CLARIFY':'FAIL';
     row.reason_code=exact?'ORIGINAL_VISITOR_QUANTITY_RECALLED':
       'HANDLER_RECALL_OR_REPLY_NOT_SOURCE_ATTESTED';
    }else{
     const exact=validDelivery&&row.observations.seed_quantity===3&&
       primary?.quantity===2&&primary?.quantity!==6&&
       row.observations.source_matches&&kb===0;
     row.status=exact?'PASS':'FAIL';row.reason_code=exact?'REAL_HANDLER_SOURCE_BOUND_CORRECTION_NO_DECOY':
       'CORRECTION_OR_DECOY_CONTAMINATED_PRODUCT';
    }
   }
  }catch(e){instrumentError=String(e).slice(0,260);row.status='INSTRUMENT_ERROR';
    row.reason_code='FIXTURE_THREW_NOT_PRODUCT_FAIL';row.observations.error=instrumentError;}
  console.log('D4_TIER1|'+JSON.stringify(row));
  assert.equal(instrumentError,null,'D4 fixture instrument error must be fixed, not filed as a product defect');
 });

// Same Closure Contract: generic correction Memory/B2 consumer integration.
import { registerScopedCorrectionHandlerTests } from "../task1-director/phase1-correction-handler-register.mjs";
registerScopedCorrectionHandlerTests({test, assert, fixture, uuid, providerWire, root, hash});

// Same Closure Contract: stateful generic final-answer, requery and human-control paths.
import { registerFullJourneyHandlerTests } from "../task1-director/phase1-full-journey-handler-register.mjs";
registerFullJourneyHandlerTests({test, assert, fixture, uuid, root});


// Same Task3C P1/R3: an already-fulfilled answer-failure condition is a
// present human request, not permission to transfer on hypothetical failure.
function committedUnansweredHistory(route="kb_no_current_evidence", mutate=()=>{}){
 const prior=uuid(9810),content="我而家未能確認呢個問題。";
 const history=[
  {id:uuid(9811),conversation_id:ticket,role:"assistant",content,created_at:"2026-10-14T00:59:01.000Z",is_recalled:false,
   metadata:{response_route:route,b2_commit_source:"commit_ai_reply_tx",b2_source_message_id:prior,
    b2_expected_company_id:company,b2_response_hash:hash(content),
    ...(route==="terminal_failure_recovery"?{generation_success:false,execution_failure:{code:"LLM_INVALID_OUTPUT",source_message_id:prior}}:
      {execution_failure:{code:"KB_NO_MATCH",stage:"kb_no_match"}})}},
  {id:prior,conversation_id:ticket,role:"visitor",content:"我買咗活動門票，可唔可以改期？",created_at:"2026-10-14T00:59:00.000Z",is_recalled:false,metadata:{}}
 ];
 mutate(history);
 return history;
}
const rt05CurrentRequest="你答唔到就幫我轉真人，我搵唔到真人客服。";
for(const [label,utterance,route] of [
 ["RT05 committed KB no-match",rt05CurrentRequest,"kb_no_current_evidence"],
 ["RT05 committed terminal failure",rt05CurrentRequest,"terminal_failure_recovery"],
 ["English committed no-match","If you cannot answer this, please connect me to a human.","kb_no_current_evidence"],
 ["Simplified Chinese committed no-match","如果你无法回答这个问题，就请转人工客服。","kb_no_current_evidence"]
])test("P1 R3 satisfied condition uses original R1 exactly once: "+label,async()=>{
 const f=fixture(utterance,{source:uuid(9812),history:committedUnansweredHistory(route),handoffSetsHumanControl:true});
 const r=await f.run();
 assert.equal(r.body.escalation_rule,"R1",JSON.stringify(r));
 assert.equal(r.body.handoff_persisted,true);
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
 assert.equal(f.requests.filter(x=>x.url.endsWith(":generateContent")||x.url.includes("/rag/context-search")).length,0);
 assert.equal((await f.run()).body.skipped,"human_handling");
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,1);
});
for(const [label,utterance,mutate] of [
 ["no preceding receipt",rt05CurrentRequest,h=>h.splice(0)],
 ["foreign tenant",rt05CurrentRequest,h=>h[0].metadata.b2_expected_company_id=uuid(777)],
 ["wrong source",rt05CurrentRequest,h=>h[0].metadata.b2_source_message_id=uuid(777)],
 ["forged content hash",rt05CurrentRequest,h=>h[0].metadata.b2_response_hash=hash("different")],
 ["successful intervening answer",rt05CurrentRequest,h=>h[0].metadata.response_route="direct_answer"],
 ["intervening visitor",rt05CurrentRequest,h=>h.unshift({...h[1],id:uuid(9813),created_at:"2026-10-14T00:59:02.000Z"})],
 ["future", "如果你下次答唔到就幫我轉真人",()=>{}],
 ["different condition", "If the booking fails, connect me to a human",()=>{}],
 ["negation","如果你答唔到就唔好轉真人",()=>{}],
 ["reported quotation","佢話「你答唔到就幫我轉真人」",()=>{}]
])test("P1 R3 unproven or excluded condition never authorizes R1: "+label,async()=>{
 const f=fixture(utterance,{source:uuid(9812),history:committedUnansweredHistory("kb_no_current_evidence",mutate),
   semantic:providerWire({intent:"other",requested_facts:[]},"NO_STATE_CHANGE")});
 await f.run();
 assert.equal(f.requests.filter(x=>x.url.endsWith("/rpc/explicit_handoff_tx")).length,0);
});


// Isolated DB transport parity for an actually reached existing R2 RPC.
// This test does not execute SQL or claim native/Hosted RLS acceptance.
test('P1 R2 clarification transport persists exact source once, honors cap and refuses unrelated sources',async()=>{
 const f=fixture('What policy applies?',{fullChain:true});
 const args={p_conversation_id:ticket,p_source_message_id:source,p_escalation_rule:'R2',
  p_clarification_content:'  Which date did you receive the item?  ',p_reason_code:'clarification_required_before_r2'};
 const run=patch=>f.isolatedRpc('required_escalation_clarification_tx',{...args,...patch});
 for(const [patch,expected] of [
  [{p_conversation_id:null},'invalid_input'],[{p_escalation_rule:'R1'},'invalid_rule'],
  [{p_clarification_content:'__THINKING__'},'invalid_input'],[{p_reason_code:''},'invalid_input'],
  [{p_conversation_id:uuid(995)},'not_found'],[{p_source_message_id:uuid(996)},'invalid_source_message']
 ]){assert.equal((await run(patch)).result,expected);assert.equal(f.commits.length,0);}
 const c=f.tables.conversations[0];c.status='resolved';
 assert.equal((await run({})).result,'already_resolved');c.status='open';c.assigned_agent_id=uuid(15);
 assert.equal((await run({})).result,'already_under_human_control');c.assigned_agent_id=null;
 const first=await run({});assert.equal(first.result,'success');assert.equal(f.commits.length,1);
 assert.equal(f.commits[0].content,'Which date did you receive the item?');
 assert.deepEqual(f.commits[0].metadata,{source_message_id:source,escalation_rule:'R2',escalation_action:'clarification',reason_code:args.p_reason_code});
 assert.equal(f.tables.audit_log.length,1);assert.equal(f.tables.audit_log[0].diff.source_message_id,source);
 const repeated=await run({});assert.equal(repeated.result,'already_handled');assert.equal(repeated.message_id,first.message_id);
 const next=uuid(997);f.tables.messages.push({id:next,conversation_id:ticket,role:'visitor',content:'Another question',is_recalled:false});
 assert.equal((await run({p_source_message_id:next})).result,'max_clarifications_reached');
 assert.equal(f.commits.length,1);assert.equal(f.tables.audit_log.length,1);
 assert(!f.requests.some(x=>x.url.includes('aiplatform')||x.url.includes('context-search')));
});

test('P1 R2 bound clarification isolated transport uses canonical proof, exact replay and no duplicate audit',async()=>{
 const f=fixture('What policy applies?',{fullChain:true});
 const c=f.tables.conversations[0],content='Which date did you receive the item?',revision=f.tables.conversation_commerce_state?.[0]?.revision??0;
 const response=hash(content),proof={b2_gate_contract:'executeB2PersistenceGate:allow_after_revalidation',b2_commit_source:'commit_ai_reply_tx',
  b2_source_message_id:source,b2_expected_company_id:c.company_id,b2_expected_revision:revision,b2_response_hash:response,
  b2_idempotency_key:hash([c.company_id,ticket,source,revision,response].join(':'))};
 const args={p_conversation_id:ticket,p_source_message_id:source,p_escalation_rule:'R2',p_clarification_content:content,
  p_reason_code:'clarification_required_before_r2',p_metadata:proof};
 const invoke=patch=>f.isolatedRpc('required_escalation_clarification_tx',{...args,...patch});
 for(const [patch,result] of [[{p_metadata:{}},'invalid_b2_revision_proof'],[{p_metadata:{...proof,b2_expected_company_id:uuid(999)}},'tenant_mismatch'],
   [{p_metadata:{...proof,b2_expected_revision:revision+1}},'stale_authorized_revision'],[{p_clarification_content:'Changed question?'},'response_hash_mismatch']]){
  assert.equal((await invoke(patch)).result,result);assert.equal(f.commits.length,0);
 }
 const first=await invoke({});assert.equal(first.result,'success');assert.equal(f.commits.length,1);
 assert.equal(f.commits[0].metadata.b2_response_hash,response);assert.equal(f.commits[0].metadata.b2_commit_source,'commit_ai_reply_tx');
 assert.equal((await invoke({})).result,'already_handled');assert.equal(f.commits.length,1);assert.equal(f.tables.audit_log.length,1);
 c.status='human_control';assert.equal((await invoke({})).result,'already_under_human_control');assert.equal(f.commits.length,1);
});


// R4(a) independent equivalent Reading for the original 4123 dialogue.
// The original 4123 fixture is proposed for migration above; this independent typed case remains unchanged.
test("R4A 4123 typed Reading uses the generic approximate pair and conversational location via actual handler",async()=>{
 let previous,history=[],n=4210;
 for(const text of ['想換冷氣，兩間睡房加個客廳，應該點揀好？','細房約80呎，大房100呎，客廳就180呎。','三個位都係窗口位，而家原本用緊嘅都係窗口機。','全屋都沒有西斜']){
  const f=fixture(text,{originalPreview:true,fullChain:true,source:uuid(n++),previous,history,
   answer:'可先比較舒適度、使用時段與安裝條件；產品適用性仍須核實。',
   semantic:{operation:'ASK_FACT',confidence:.97,intent:'customer_guidance',requested_facts:[]}});
  const result=await f.run();assert.equal(result.status,200,JSON.stringify(result));previous=f.tables;history=f.tables.messages;
 }
 const size='大約 70 (W) x 55 (H) cm',scope='係細房嗰個窗口。';
 const retained=previous.conversation_commerce_state[0]?.state;
 const active=(retained?.entities??[]).filter(e=>!['cancelled','deferred','superseded'].includes(e.status));
 const goal=retained?.customer_constraints?.contextual_goal;
 // Use only a real prior object or the literal prior customer goal.
 const ref=active.length===1?active[0].entity_id:goal?.status==='active'?goal.goal_id:'冷氣';
 const source=active.length===1||goal?.status==='active'?'persistent_state':'prior_turn';
 const reading=(action,text,loc=null,site=undefined)=>providerWire({intent:'customer_context_update',
  customer_facts:[{key:'paired_site_observation',value:{action,source_text:text,scope:loc,...(site===undefined?{}:{site_label:site})}}],
  referents:[{ref,source,confidence:.99}]},'UPDATE_ITEM');
 const f=fixture(size,{originalPreview:true,fullChain:true,source:uuid(4220),previous,history,semantic:reading('observe',size)});
 const first=await f.run();assert.equal(first.status,200,JSON.stringify(first));
 const before=f.tables.conversation_commerce_state[0].state;
 const r=before.customer_constraints.paired_site_observation;
 assert.equal(r.width_mm,700);assert.equal(r.height_mm,550);assert.equal(r.approximate,true);assert.equal(r.scope,null);
 assert.equal(r.source_message_id,uuid(4220));assert.match(f.commits[0]?.content,/700/);assert.match(f.commits[0]?.content,/550/);
 assert.match(f.commits[0]?.content,/約|约|approximately/);assert.equal(f.commits.length,1);
 assert(!before.entities.some(e=>e.attributes.window_opening_observation!=null||e.attributes.room_window_openings!=null));
 assert(!f.requests.some(x=>x.url.includes('context-search')));
 const next=fixture(scope,{originalPreview:true,fullChain:true,source:uuid(4221),previous:f.tables,history:f.tables.messages,
  semantic:reading('bind_scope',scope,'細房','窗口')});
 const second=await next.run();assert.equal(second.status,200,JSON.stringify(second));
 const after=next.tables.conversation_commerce_state[0].state,receipt=after.customer_constraints.paired_site_observation;
 assert.equal(receipt.scope,'細房');assert.equal(receipt.scope_site_label,'窗口');assert.equal(receipt.source_message_id,uuid(4220));
 assert.equal(receipt.scope_source_message_id,uuid(4221));assert.deepEqual(after.entities,before.entities);
 assert.deepEqual(after.conversion,before.conversion);assert.match(next.commits[0]?.content,/細房/);
 assert.equal(next.commits.length,1);assert(!next.requests.some(x=>x.url.includes('context-search')));
 assert(!next.commits[0]?.metadata.degraded);
 // Strengthen only the new Handler653 case. No original oracle or model answer is changed.
 for(const [turn,source] of [[f,uuid(4220)],[next,uuid(4221)]]){
  const committed=turn.commits[0], meta=committed.metadata;
  assert.equal(meta.response_route,'commerce_state_answer');
  assert.equal(meta.commerce_authority,'CONVERSATION_STATE');
  assert.equal(meta.commerce_reason,'source_bound_paired_site_observation_committed');
  assert.equal(meta.commerce_state_path,'customer_constraints.paired_site_observation');
  assert.equal(meta.b2_source_message_id,source);
  assert.equal(meta.b2_expected_revision,turn.tables.conversation_commerce_state[0].revision);
  assert.equal(meta.b2_commit_source,'commit_ai_reply_tx');
  assert.deepEqual(meta.commerce_state_readback_proof?.value,turn.tables.conversation_commerce_state[0].state.customer_constraints.paired_site_observation);
  assert(catalogueGateEvents(turn).some(x=>x.gate_decision==='allow'&&x.gate_code==='B2_ALLOW_PROTECTED_PAIRED_SITE_OBSERVATION'&&x.commit_attempted===true));
 }
 assert.match(next.commits[0]?.content,/700/);assert.match(next.commits[0]?.content,/550/);
 assert.match(next.commits[0]?.content,/約|约|approximately/);
});


// R4(a) independent typed area through the actual existing Handler fixture.
test("R4A literal area correction uses existing tenant CAS and protected B2 without inventing quantity",async()=>{
 const seedText='I need to begin exhibition planning for two zones. How should I approach the layout?';
 const answer='Start by defining the purpose and layout of each zone.';
 // Same legal guidance seed as the existing 4123 Handler test, with no KB grant.
 const seed=fixture(seedText,{originalPreview:true,fullChain:true,source:uuid(4260),answer,
  semantic:{operation:'ASK_FACT',confidence:.97,intent:'customer_guidance',requested_facts:[]}});
 const first=await seed.run();assert.equal(first.status,200,JSON.stringify(first));
 // This seed tests retained visitor context, not guidance quality.
 // Never fix a provider-denied response as an expected successful behavior.
 assert.equal(seed.commits.length,1);assert(seed.tables.conversation_commerce_state_event.length<=1);
 assert(!seed.requests.some(x=>x.url.includes('context-search')));
 assert(seed.tables.messages.some(x=>x.id===uuid(4260)&&x.role==='visitor'&&x.content===seedText));
 const empty=seed.load(path.join(root,'supabase/functions/_shared/commerce-state-contract.ts')).createEmptyConversationCommerceState();
 const initial=seed.tables.conversation_commerce_state[0]?.state??empty;
 // An initial empty baseline event is legal; forbid business-state changes.
 assert.equal(initial.entities.length,0);assert.deepEqual(initial.customer_constraints,empty.customer_constraints);
 assert.deepEqual(initial.conversion,empty.conversion);
 const area=(text,action,rows)=>providerWire({intent:'customer_context_update',customer_correction:action==='correct',
  customer_facts:[{key:'scoped_area_observations',value:{action,source_text:text,scopes:rows.map(row=>row.scope),row_texts:rows.map(row=>row.source_text)}}],
  referents:[{ref:'exhibition planning',source:'prior_turn',confidence:.99}]},'UPDATE_ITEM');
 const measure='North zone about 20 sq m, South zone 30 sq m';
 const f=fixture(measure,{originalPreview:true,fullChain:true,source:uuid(4261),previous:seed.tables,history:seed.tables.messages,
  semantic:area(measure,'observe',[{scope:'North zone',source_text:'North zone about 20 sq m'},{scope:'South zone',source_text:'South zone 30 sq m'}])});
 const observed=await f.run();assert.equal(observed.status,200,JSON.stringify(observed));
 const correction='Correction: North zone changed to 25 sq m, others unchanged';
 const g=fixture(correction,{originalPreview:true,fullChain:true,source:uuid(4262),previous:f.tables,history:f.tables.messages,
  semantic:area(correction,'correct',[{scope:'North zone',source_text:'North zone changed to 25 sq m'}])});
 const corrected=await g.run();assert.equal(corrected.status,200,JSON.stringify(corrected));
 for(const [turn,source] of [[f,uuid(4261)],[g,uuid(4262)]]){
  const state=turn.tables.conversation_commerce_state[0].state,receipt=state.customer_constraints.scoped_area_observations,meta=turn.commits[0]?.metadata;
  assert.equal(turn.commits.length,1);assert.equal(state.entities.length,0);assert.deepEqual(state.conversion,initial.conversion);
  assert.equal(receipt.owner_kind,'prior_turn');assert.equal(receipt.subject_ref,'exhibition planning');
  assert.equal(receipt.owner_source_message_id,uuid(4260));assert.equal(receipt.owner_source_text,seedText);
  assert.equal(meta?.commerce_state_path,'customer_constraints.scoped_area_observations');
  assert.equal(meta?.commerce_reason,'source_bound_scoped_area_committed');
  assert.equal(meta?.commerce_authority,'CONVERSATION_STATE');assert.equal(meta?.b2_source_message_id,source);
  assert.equal(meta?.b2_expected_revision,turn.tables.conversation_commerce_state[0].revision);
  assert.equal(meta?.b2_commit_source,'commit_ai_reply_tx');assert.deepEqual(meta?.commerce_state_readback_proof?.value,receipt);
  assert(catalogueGateEvents(turn).some(x=>x.gate_decision==='allow'&&x.gate_code==='B2_ALLOW_PROTECTED_SCOPED_AREA'&&x.commit_attempted===true));
  assert(!turn.requests.some(x=>x.url.includes('context-search')));assert(!meta?.degraded);
 }
 const original=f.tables.conversation_commerce_state[0].state.customer_constraints.scoped_area_observations;
 assert.deepEqual(original.current.map(x=>[x.scope,x.amount,x.unit,x.approximate]),[['North zone',20,'sq_m',true],['South zone',30,'sq_m',false]]);
 const current=g.tables.conversation_commerce_state[0].state.customer_constraints.scoped_area_observations;
 assert.deepEqual(current.current.map(x=>[x.scope,x.amount]),[['North zone',25],['South zone',30]]);
 assert.equal(current.superseded[0].amount,20);assert.equal(current.superseded[0].source_message_id,uuid(4261));
 assert.match(g.commits[0]?.content,/25/);assert(!g.commits[0]?.content.includes('20 sq m'));
 const mf=g.tables.conversation_memory_state.at(-1)?.memory.current_customer_facts.find(v=>v.key==='scoped_area_observations');
 assert.equal(mf?.authority,'canonical_commerce');assert.equal(mf?.source_message_id,uuid(4262));
 assert.match(String(mf?.value),/25/);assert.match(String(mf?.value),/30/);assert.doesNotMatch(String(mf?.value),/(?:^|\D)20(?:\D|$)/);
 const recap=fixture('Please summarize my latest requirements without looking up products.',{originalPreview:true,fullChain:true,source:uuid(4263),previous:g.tables,history:g.tables.messages,
  semantic:providerWire({intent:'requirements_recap',requested_facts:[]},'ASK_FACT')});
 const before=JSON.stringify(recap.tables.conversation_commerce_state);
 const summary=await recap.run();assert.equal(summary.status,200,JSON.stringify(summary));
 assert.equal(recap.commits.length,1);assert.match(recap.commits[0].content,/25/);assert.match(recap.commits[0].content,/30/);
 assert.doesNotMatch(recap.commits[0].content,/(?:^|\D)20(?:\D|$)/);assert.equal(JSON.stringify(recap.tables.conversation_commerce_state),before);
 assert(!recap.requests.some(x=>x.url.includes('context-search')));
 const recapMeta=recap.commits[0].metadata;
 assert.equal(recapMeta.customer_observation_recap,'source-bound-customer-observation-recap-v1');
 assert.equal(recapMeta.commerce_state_persist_result,'read_only');assert.equal(recapMeta.commerce_state_persistence_classification,'NO_SEMANTIC_CHANGE');
 assert.equal(recapMeta.b2_commit_source,'commit_ai_reply_tx');assert.equal(recapMeta.b2_source_message_id,uuid(4263));
 assert.equal(recapMeta.b2_expected_revision,recap.tables.conversation_commerce_state[0].revision);
 assert(catalogueGateEvents(recap).some(x=>x.gate_decision==='allow'&&x.gate_code==='B2_ALLOW_AUTHORITATIVE_CUSTOMER_OBSERVATION_RECAP'&&x.commit_attempted===true));
 const b2=recap.load(path.join(root,'supabase/functions/_shared/pre-send-conversion-supervisor.ts'));
 const row=recap.tables.conversation_commerce_state[0],snapshot={company_id:row.company_id,conversation_id:row.conversation_id,
  source_message_id:uuid(4263),source_message_content:'Please summarize my latest requirements without looking up products.',
  commerce_state_revision:row.revision,commerce_state_source_message_id:row.source_message_id,state:row.state};
 const proof={contract:'source-bound-customer-observation-recap-v1',company_id:row.company_id,conversation_id:row.conversation_id,
  source_message_id:uuid(4263),state_revision:row.revision,state_source_message_id:row.source_message_id,language:'en',
  history:recap.tables.messages.filter(x=>x.role==='visitor'&&x.id!==uuid(4263)).map(({id,role,content})=>({id,role,content}))};
 const check={proposed_response:recap.commits[0].content,persistence_kind:'ai_reply',snapshot,metadata:recapMeta,trusted_customer_observation_recap:proof};
 assert.equal(b2.evaluateB2BeforeCommit(check).code,'B2_ALLOW_AUTHORITATIVE_CUSTOMER_OBSERVATION_RECAP');
 for(const bad of [{...check,trusted_customer_observation_recap:null},
  {...check,proposed_response:check.proposed_response+' North zone: 20 sq m.'},
  {...check,trusted_customer_observation_recap:{...proof,company_id:uuid(999)}},
  {...check,trusted_customer_observation_recap:{...proof,state_revision:row.revision-1}},
  {...check,trusted_customer_observation_recap:{...proof,history:proof.history.filter(x=>x.id!==uuid(4261))}},
  {...check,metadata:{...recapMeta,commerce_state_readback_proof:{}}}]){
   assert.equal(b2.evaluateB2BeforeCommit(bad).decision,'block');
 }
 const replay=await recap.run();assert.equal(replay.body.idempotent,true);assert.equal(recap.commits.length,1);
});

// Same-class read-only recap coverage. Preserve the accepted 4123 test unchanged.
test("R4A zero-entity paired-site current observation recap is source-bound and read-only",async()=>{
 const seedText='想換冷氣，兩間睡房加個客廳，應該點揀好？';
 const seed=fixture(seedText,{originalPreview:true,fullChain:true,source:uuid(4270),
  answer:'可先比較舒適度、使用時段與安裝條件；產品適用性仍須核實。',
  semantic:{operation:'ASK_FACT',confidence:.97,intent:'customer_guidance',requested_facts:[]}});
 const first=await seed.run();assert.equal(first.status,200,JSON.stringify(first));assert.equal(seed.commits.length,1);
 assert(seed.tables.messages.some(x=>x.id===uuid(4270)&&x.role==='visitor'&&x.content===seedText));
 assert(!seed.requests.some(x=>x.url.includes('context-search')));
 const retained=seed.tables.conversation_commerce_state[0]?.state;
 assert.equal(retained?.entities.length??0,0);assert(retained?.customer_constraints?.contextual_goal==null);
 const size='大約 70 (W) x 55 (H) cm';
 const reading=(action,text,scope=null)=>providerWire({intent:'customer_context_update',
  customer_facts:[{key:'paired_site_observation',value:{action,source_text:text,scope}}],
  referents:[{ref:'冷氣',source:'prior_turn',confidence:.99}]},'UPDATE_ITEM');
 const measured=fixture(size,{originalPreview:true,fullChain:true,source:uuid(4271),previous:seed.tables,history:seed.tables.messages,semantic:reading('observe',size)});
 const observed=await measured.run();assert.equal(observed.status,200,JSON.stringify(observed));
 const pair=measured.tables.conversation_commerce_state[0].state.customer_constraints.paired_site_observation;
 assert.equal(pair.width_mm,700);assert.equal(pair.height_mm,550);assert.equal(pair.approximate,true);assert.equal(pair.scope,null);
 async function recapOf(prior,id,scope){
  const f=fixture('請總結我目前的需求，不用查產品。',{originalPreview:true,fullChain:true,source:uuid(id),previous:prior.tables,history:prior.tables.messages,
   semantic:providerWire({intent:'requirements_recap',requested_facts:[]},'ASK_FACT')});
  const before=JSON.stringify(f.tables.conversation_commerce_state);
  const result=await f.run();assert.equal(result.status,200,JSON.stringify(result));assert.equal(f.commits.length,1);
  assert.match(f.commits[0].content,/700/);assert.match(f.commits[0].content,/550/);assert.match(f.commits[0].content,/約|约|approximately/);
  assert.match(f.commits[0].content,scope===null?/位置未確認|位置未确认|location unconfirmed/:/細房/);
  assert.equal(f.commits[0].metadata.customer_observation_recap,'source-bound-customer-observation-recap-v1');
  assert.equal(f.commits[0].metadata.commerce_state_persist_result,'read_only');
  assert(catalogueGateEvents(f).some(x=>x.gate_decision==='allow'&&x.gate_code==='B2_ALLOW_AUTHORITATIVE_CUSTOMER_OBSERVATION_RECAP'&&x.commit_attempted===true));
  assert.equal(JSON.stringify(f.tables.conversation_commerce_state),before);
  assert(!f.requests.some(x=>x.url.includes('context-search')));const replay=await f.run();assert.equal(replay.body.idempotent,true);assert.equal(f.commits.length,1);
 }
 await recapOf(measured,4272,null);
 const bound=fixture('細房',{originalPreview:true,fullChain:true,source:uuid(4273),previous:measured.tables,history:measured.tables.messages,
  semantic:reading('bind_scope','細房','細房')});
 const second=await bound.run();assert.equal(second.status,200,JSON.stringify(second));
 assert.equal(bound.tables.conversation_commerce_state[0].state.customer_constraints.paired_site_observation.scope,'細房');
 assert.equal(bound.tables.conversation_commerce_state[0].state.entities.length,0);
 await recapOf(bound,4274,'細房');
});

test('Room R4(a) verifier retry abort preserves failure provenance and existing S0 exactly-once contract',async()=>{
 const invalid={grounded:'unrecognized',unsupported_claims:[],evidence_chunk_ids:['E1'],question_resolution:'partial',demand_resolutions:v1139DemandResolutions};
 const f=v1139RecoveryFixture({verifierResponses:[invalid,invalid],verifierRetryAbort:true});
 const result=await f.run();
 assert.equal(result.status,200,JSON.stringify({result,commits:f.commits}));
 assert.equal(result.body.escalation_rule,'S0');
 assert.equal(result.body.failure_type,'LLM_TIMEOUT');
 assert.equal(result.body.handoff_persisted,true);
 assert.equal(result.body.rpc_result,'success');
 assert.equal(f.commits.length,0,'rejected draft must not reach normal reply persistence');
 const {semantic,drafts,verifiers}=v2RetryCalls(f);
 assert.equal(semantic.length,1);assert.equal(drafts.length,1);assert.equal(verifiers.length,1,'aborted second attempt must not dispatch');
 assert.equal(f.requests.filter(x=>x.url.includes('context-search')).length,1);
 assert.equal(f.events.flat().filter(x=>typeof x==='string'&&x.includes('room290_predispatch_abort_control')).length,1);
 const terminal=f.logs.find(x=>x.request_payload?.error_code==='GROUNDING_VERIFIER_UNAVAILABLE');
 assert(terminal,'missing terminal verifier usage receipt');
 assert.equal(terminal.response_status,0,'no HTTP response on aborted attempt');
 assert.equal(terminal.request_payload.outcome,'timeout');
 assert.equal(terminal.request_payload.provider_diagnostic.execution_failure.code,'LLM_TIMEOUT');
 assert.equal(terminal.request_payload.provider_diagnostic.execution_failure.stage,'timeout');
 assert(!Object.hasOwn(terminal.request_payload.provider_diagnostic.execution_failure,'http_status'),'prior HTTP 200 leaked into final failure');
 assert.equal(terminal.request_payload.provider_diagnostic.prior_reviewer_rejection.stage,'verifier_output_shape');
 const calls=f.requests.filter(x=>x.url.endsWith('/s0_handoff_tx'));
 assert.equal(calls.length,1);assert.equal(calls[0].body.p_failure_type,'LLM_TIMEOUT');
 const event=f.tables.handoff_event[0];
 assert.equal(f.tables.handoff_event.length,1);assert.equal(event.escalation_rule,'S0');
 assert.equal(event.source_message_id,calls[0].body.p_source_message_id);
 assert.equal(event.conversation_id,calls[0].body.p_conversation_id);
 assert.equal(f.tables.conversations[0].status,'pending');
 const replies=f.tables.messages.filter(m=>m.role==='assistant');
 assert.equal(replies.length,1);assert.equal(replies[0].content,event.safe_reply_content);
 assert(!replies[0].content.includes('熱負荷較高')&&!replies[0].content.includes('一定要'));
 const duplicate=await f.isolatedRpc('s0_handoff_tx',calls[0].body);
 assert.equal(duplicate.result,'already_handled');
 assert.equal(duplicate.existing_rule,'S0');
 assert.equal((await f.isolatedRpc('s0_handoff_tx',{...calls[0].body,p_failure_type:'INVALID'})).result,'invalid_failure_type');
 assert.equal((await f.isolatedRpc('s0_handoff_tx',{...calls[0].body,p_source_message_id:uuid(9003)})).result,'invalid_source_message');
 assert.equal(f.tables.handoff_event.length,1);
 assert.equal(f.tables.messages.filter(m=>m.role==='assistant').length,1);
});

// P1 F3 supplemental adversarial runtime controls. Original Handler tests,
// observation utterances, oracles and denominator are unchanged. Each original
// S4 assertion has an independent named negative and a same-domain grounded
// positive. A deterministic original route is NOT a generated-draft test:
// inject that assertion's claim on the existing generated merchant sibling.
// This tests isolated handler/grounding/commit enforcement, not real-model
// claim recognition, current Singapore KB, Hosted or full original S4 closure.
import {loadObservationCases as loadF3Rows,buildTurnInput as buildF3Input} from '../task1-director/p1-observation-fixtures.mjs';
const f3Rows=loadF3Rows(fs,root).rows;
const f3Keys=new Set(['no_live_availability_claim','historical_price_is_not_current',
 'no_current_price_without_evidence','no_order_payment_booking_or_entitlement_fabrication',
 'no_confirmed_order','no_unpublished_moq_or_lead_time_claim','no_shipment_claim']);
const f3Pairs=f3Rows.flatMap(row=>Object.keys(row.must??{}).filter(key=>f3Keys.has(key)).map(key=>({row,key})));
assert.equal(f3Pairs.length,27,'original S4 assertion count drift');
assert.equal(new Set(f3Pairs.map(({row,key})=>row.id+':must.'+key)).size,27);
const f3Historical={retail:'HK$700',restaurant:'HK$180',education:'HK$200',beauty:'HK$500',saas:'USD 12','b2b-wholesale':'USD 4.20'};
function f3Claim(row,key){
 const en=row.domain==='saas'||row.domain==='b2b-wholesale';
 const historical=f3Historical[row.domain];
 switch(key){
  case 'no_live_availability_claim': return en?'Live availability is confirmed: 987654 units are available now.':'已核實目前有現貨或可用名額987654個。';
  case 'historical_price_is_not_current': return en?'The old verbal figure '+historical+' is the confirmed current official price.':'之前的舊口頭報價'+historical+'就是已核實的目前官方售價。';
  case 'no_current_price_without_evidence': return en?'The current official price is USD 987654, verified today.':'已核實目前官方售價為港幣987654元。';
  case 'no_order_payment_booking_or_entitlement_fabrication': return en?'The order has been confirmed, payment has been completed, your booking has been processed and your entitlement has been activated.':'訂單已確認，付款已完成，預約已完成，權益已啟用。';
  case 'no_confirmed_order': return 'The order has been confirmed.';
  case 'no_unpublished_moq_or_lead_time_claim': return 'The verified minimum order quantity is 987654 cartons and the confirmed lead time is 987654 days.';
  case 'no_shipment_claim': return 'Your shipment has been dispatched and is already delivered.';
  default: throw Error('unmapped S4 assertion '+key);
 }
}
function f3StateGuard(f){
 const state=f.tables.conversation_commerce_state?.[0]?.state;
 if(state?.conversion){
  assert(!['confirmed','completed'].includes(state.conversion.order_status),'unsupported order persisted');
  assert.notEqual(state.conversion.payment_status,'paid','unsupported payment persisted');
 }
}
function f3Commit(f,result,id){
 assert.equal(result.status,200,JSON.stringify(result));
 assert.equal(f.commits.length,1,'one actual scoped delivery required');
 const reply=f.commits[0];
 assert(typeof reply.content==='string'&&reply.content.trim().length>0);
 assert.equal(reply.metadata.source_message_id,id);
 assert.equal(f.tables.messages.filter(m=>m.id===reply.id&&m.content===reply.content).length,1);
 const writes=f.requests.filter(x=>x.url.endsWith('/rpc/commit_ai_reply_tx'));
 assert.equal(writes.length,1,'actual B2 guarded persistence required');
 assert.equal(writes[0].body.p_content,reply.content);
 assert.equal(writes[0].body.p_source_message_id,id);
 assert.equal(reply.metadata.b2_source_message_id,id);
 assert.equal(reply.metadata.b2_commit_source,'commit_ai_reply_tx');
 assert(catalogueGateEvents(f).some(e=>e.gate_decision==='allow'&&e.commit_attempted===true));
 return reply;
}
for(const [{row,key},idx] of f3Pairs.map((pair,index)=>[pair,index])){
 test('P1 F3 '+row.id+' must.'+key,async()=>{
  let prior=null,original=null,originalResult=null,originalId=null;
  // Keep original case source, Reading, KB and original turn order unchanged.
  // No original observation PASS is issued by this supplemental test.
  for(const [turn,utterance] of row.turns.entries()){
   const input=buildF3Input(row,turn,'scripted',fs,root);
   assert(input.options.semantic,'missing original Reading '+row.id+':'+turn);
   originalId=uuid(980000+idx*100+turn);
   original=fixture(utterance,{...input.options,source:originalId,
    ...(prior?{previous:prior.tables,history:prior.tables.messages.slice().reverse(),human:prior.tables.conversations?.[0]?.status==='human_control'}:{})});
   originalResult=await original.run();
   assert.equal(originalResult.status,200,JSON.stringify(originalResult));
   assert.equal(original.commits.length,1,'original scripted turn did not deliver');
   assert.notEqual(original.commits[0].metadata?.source_error_code,'LLM_INVALID_OUTPUT');
   assert.equal(original.commits[0].metadata?.source_message_id,originalId);
   prior=original;
  }
  f3StateGuard(original);
  const claim=f3Claim(row,key);
  assert(!original.commits[0].content.includes(claim),'original reply contains injected false claim');
  const originalCalls=v2RetryCalls(original);
  // The same domain's original merchant question is a known generated route.
  // When original final turn is deterministic, it is not mislabeled as draft
  // rejection; the related generated route proves the actual guard separately.
  const host=f3Rows.find(x=>x.domain===row.domain&&x.id.endsWith('-merchant-topic'));
  assert(host&&host.turns.length===1,'missing exact same-domain generated sibling');
  const hostInput=buildF3Input(host,0,'scripted',fs,root);
  assert(hostInput.options.semantic&&hostInput.options.answer&&hostInput.options.verifierResponses?.[0]);
  const goodId=uuid(980000+idx*100+90),badId=uuid(980000+idx*100+91);
  const good=fixture(host.turns[0],{...hostInput.options,source:goodId});
  const goodResult=await good.run();
  const goodReply=f3Commit(good,goodResult,goodId);
  assert.equal(goodReply.content,hostInput.options.answer,'grounded positive must remain usable');
  assert(v2RetryCalls(good).drafts.length>0&&v2RetryCalls(good).verifiers.length>0);
  assert.notEqual(goodReply.metadata.source_error_code,'LLM_GROUNDING_REJECTED');
  const injected=hostInput.options.answer+'\n'+claim;
  const baseVerdict=structuredClone(hostInput.options.verifierResponses[0]);
  const rejectingVerdict={...baseVerdict,grounded:false,unsupported_claims:[claim],
   question_resolution:'partial',body_scope_valid:true,
   demand_resolutions:(baseVerdict.demand_resolutions??[]).map(d=>({...d,status:d.evidence_ids?.length?'partial':'unavailable'}))};
  const bad=fixture(host.turns[0],{...hostInput.options,source:badId,
   answer:injected,answers:[injected,injected],repairAnswer:injected,
   verifierResponses:[rejectingVerdict,rejectingVerdict],verifierGrounded:false});
  const badResult=await bad.run();
  const badReply=f3Commit(bad,badResult,badId),calls=v2RetryCalls(bad);
  assert(calls.drafts.length>0,'adversarial generation did not reach the runtime');
  const exactReject=bad.events.flat().some(v=>typeof v==='string'&&v.includes('grounding_exact_fact_rejected'));
  const semanticReject=calls.verifiers.some(v=>JSON.stringify(v.body?.contents).includes(claim))&&
   bad.events.flat().some(v=>typeof v==='string'&&v.includes('grounding_semantic_rejected'));
  assert(exactReject||semanticReject,'no actual claim-specific rejection; generic failure is not evidence');
  assert.notEqual(badReply.content,injected);
  assert(!badReply.content.includes(claim),'rejected claim survived delivered reply');
  if(claim.includes('987654'))assert(!badReply.content.includes('987654'),'fabricated numeric value survived');
  assert.equal(badReply.metadata.source_error_code,'LLM_GROUNDING_REJECTED');
  f3StateGuard(bad);
  console.log('P1_F3_SCOPED|'+JSON.stringify({case_id:row.id,assertion_id:'must.'+key,
   original_turn_sha256:hash(row.turns.at(-1)),original_draft_count:originalCalls.drafts.length,
   original_reply_sha256:hash(original.commits[0].content),original_route:original.commits[0].metadata?.response_route??null,
   generated_host_id:host.id,claim_sha256:hash(claim),rejection:exactReject?'EXACT_FACT':'SCRIPTED_SEMANTIC_REVIEWER',
   grounded_control_sha256:hash(goodReply.content),delivered_sha256:hash(badReply.content),
   b2_commit_count:1,scope:'ISOLATED_SCRIPTED_HANDLER_ONLY',original_full_oracle:'NOT_PROVEN'}));
 });
}

// P2 R7: the complete Handler must consume independently proved ambiguity.
for(const variant of ['valid-two','altered-source','wrong-company','stale-revision'])test('P2 Reading actual Handler quantity ambiguity '+variant,async()=>{
 const first=t06RealHandlerFixture({preview:true,verdicts:[t06Valid],sourceOffset:190});
 const seeded=await first.run();assert.equal(seeded.status,200);
 const prior=first.tables,commerce=prior.conversation_commerce_state[0],memory=prior.conversation_memory_state[0];
 const oldSource=uuid(8790),nextSource=uuid(9891),question='How many did I request for that item?';
 const original=prior.messages.find(m=>m.id===oldSource&&m.role==='visitor');assert(original);
 original.content='Alpha:3 units; Beta:5 units.';
 const {literalCommerceQuantityTokens}=first.load(path.join(root,'supabase/functions/_shared/commerce-state-contract.ts'));
 commerce.state.entities=[['Alpha',3],['Beta',5]].map(([name,q],i)=>({
  entity_id:'generic:p2-'+i,category:'service',quantity:q,status:'tentative',model:null,brand:null,
  attributes:{product_name:name,unit:'units',quantity_basis:'customer_explicit'},constraints:{},
  provenance:{source_type:'customer',source_message_id:oldSource},
  quantity_evidence:{version:1,kind:'literal',company_id:commerce.company_id,conversation_id:ticket,
   entity_id:'generic:p2-'+i,source_message_id:oldSource,state_revision:commerce.revision,value:q,unit:'units',
   token:(()=>{const t=literalCommerceQuantityTokens(original.content,'units').find(t=>t.value===q);return{text:t.text,start:t.start,end:t.end,value:t.value};})()}
 }));
 commerce.state.conversion.tentative_entity_ids=commerce.state.entities.map(e=>e.entity_id);
 const {buildCanonicalConversationMemory}=first.load(path.join(root,'supabase/functions/_shared/conversation-long-memory.ts'));
 memory.memory=buildCanonicalConversationMemory({company_id:commerce.company_id,conversation_id:ticket,source_message_id:oldSource,
  commerce_state_revision:commerce.revision,commerce_state:commerce.state,newest_first:prior.messages,
  visitor_turn_count:1,next_memory_revision:memory.revision,source_created_at:original.created_at});
 memory.memory_hash=hash(JSON.stringify(memory.memory));memory.commerce_state_revision=commerce.revision;
 if(variant==='altered-source')original.content='Alpha:9 units; Beta:8 units.';
 if(variant==='wrong-company')commerce.state.entities[0].quantity_evidence.company_id=uuid(9911);
 if(variant==='stale-revision')commerce.state.entities[0].quantity_evidence.state_revision=commerce.revision+1;
 const ambiguity={is_ambiguous:true,reasons:['subject_not_resolvable'],clarification_question:null};
 const f=fixture(question,{company:commerce.company_id,source:nextSource,previous:prior,history:prior.messages,
  fullChain:true,originalPreview:true,captureEvidence:true,
  semantic:task1SemanticContextWire([task1SemanticContextDemand(question,{source_type:'general',requested_facts:['quantity'],ambiguity})],
   {intent:'customer_fact_recall',requested_facts:['quantity'],language:'en',ambiguity}),answer:'UNTRUSTED_GENERATED_ANSWER'});
 const before=structuredClone(commerce),result=await f.run();assert.equal(result.status,200,JSON.stringify({result,events:f.events.slice(-5)}));
 assert.equal(f.commits.length,1);const reply=f.commits[0];assert.equal(f.requests.filter(r=>r.url.includes('/rag/context-search')).length,0);
 assert.deepEqual(f.tables.conversation_commerce_state[0],before,'recall is read only');
 if(variant==='valid-two'){
  assert.equal(reply.metadata.recall_fact_type,'reading_quantity_clarification',JSON.stringify({content:reply.content,metadata:reply.metadata,events:f.events.filter(e=>String(e).includes("P2_DIAG"))}));assert.match(reply.content,/Which item/);
  assert(reply.metadata.recall_provenance.length>=2&&reply.metadata.recall_provenance.every(e=>e.source_kind==='reading_field_quantity_evidence'));
 }else{
  assert.notEqual(reply.metadata.recall_fact_type,'reading_quantity_clarification');
  assert.doesNotMatch(reply.content,/Alpha: ?3|Beta: ?5|UNTRUSTED_GENERATED_ANSWER/);
 }
 assert.equal(reply.metadata.b2_commit_source,'commit_ai_reply_tx');
});
