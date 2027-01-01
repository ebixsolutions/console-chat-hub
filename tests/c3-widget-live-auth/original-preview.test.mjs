import './semantic-bounds.test.mjs';
import './semantic-provider-transport.test.mjs';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
// Actual wrapper + signed persisted authority + paid-dispatch boundary. Only
// Auth/DB/Widget transport/provider are isolated adapters. Never Hosted PASS.
const f={};globalThis.Deno={env:{get:k=>f.env?.[k]},serve(){}};
const out=await build({stdin:{contents:`export {createKBRequestBudget,kbErrorFamily,knowledgeFailureState} from './supabase/functions/_shared/kb-error-contract.ts'; export {createWidgetLiveHandler} from './supabase/functions/widget-live-ai-test/index.ts'; export * from './supabase/functions/_shared/original-widget-preview.ts'; export {authenticatedInboxAuthority,trustedDispatchScope} from './supabase/functions/_shared/uat-execution-contract.ts'; export {accountedModelFetch,authorizeOriginalPreviewKB,consumeOriginalPreviewKBPermit} from './supabase/functions/_shared/model-attempt-accounting.ts'; export {prepareRemoteRetrieval,signRemote} from './supabase/functions/_shared/remote-model-accounting.ts'; export {selectCanonicalGrounding,deriveCurrentGroundingTarget} from './supabase/functions/_shared/canonical-grounding.ts'; export {kbTransportWindow,createKBStageDiagnostics,fetchKBRag,resolveTenantScope,resolveKBEndpoint} from './supabase/functions/_shared/kb-client.ts';`,resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'sdk-transport-only',setup(b){if(process.env.C3_KB_ADMISSION_SOURCE_REF)b.onLoad({filter:/supabase\/functions\/_shared\/(kb-client|model-attempt-accounting|remote-model-accounting)\.ts$/},a=>({contents:execFileSync('git',['show',process.env.C3_KB_ADMISSION_SOURCE_REF+':'+a.path.slice(process.cwd().length+1)],{encoding:'utf8'}),loader:'ts'}));b.onResolve({filter:/^https:\/\/esm.sh\//},a=>({path:a.path,namespace:'sdk'}));b.onLoad({filter:/.*/,namespace:'sdk'},()=>({contents:'export const createClient=(url,key)=>globalThis.__c3KbClient(url,key);'}));}}]});
const {createKBRequestBudget,kbErrorFamily,knowledgeFailureState,createWidgetLiveHandler,ORIGINAL_PREVIEW_AUTHORIZATION,ORIGINAL_PREVIEW_ACCOUNTS,signOriginalPreview,verifyOriginalPreview,verifyManagedPreview,MANAGED_PREVIEW_CLASS,authenticatedInboxAuthority,trustedDispatchScope,accountedModelFetch,authorizeOriginalPreviewKB,consumeOriginalPreviewKBPermit,kbTransportWindow,createKBStageDiagnostics,fetchKBRag,resolveTenantScope,resolveKBEndpoint,selectCanonicalGrounding,deriveCurrentGroundingTarget,prepareRemoteRetrieval,signRemote}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
const realFetch=globalThis.fetch;const realKbClient=globalThis.__c3KbClient;test.after(()=>{globalThis.fetch=realFetch;if(realKbClient===undefined)delete globalThis.__c3KbClient;else globalThis.__c3KbClient=realKbClient;});
const body=JSON.stringify({contents:[{role:'user',parts:[{text:'Compare options for my business.'}]}],generationConfig:{maxOutputTokens:2048}});
const semanticConfigBundle=await build({stdin:{contents:"export {COMMERCE_SEMANTIC_PROVIDER_SCHEMA,COMMERCE_SEMANTIC_SYSTEM_PROMPT} from './supabase/functions/_shared/commerce-semantic-frame.ts'; export {buildVertexGenerationConfig} from './supabase/functions/_shared/vertex-generation-config.ts';",resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm'});
const {COMMERCE_SEMANTIC_PROVIDER_SCHEMA,COMMERCE_SEMANTIC_SYSTEM_PROMPT,buildVertexGenerationConfig}=await import('data:text/javascript;base64,'+Buffer.from(semanticConfigBundle.outputFiles[0].text).toString('base64'));
function setup(account,{grant=true}={}){
 f.account=account;f.user={id:crypto.randomUUID(),email:account.email,email_confirmed_at:'2026-01-01T00:00:00Z'};
 f.env={SUPABASE_URL:'https://nrfxhqabwblzxoushgnm.supabase.co',SUPABASE_ANON_KEY:'public',SUPABASE_SECRET_KEY:'isolated-secret-not-production',LLM_PROVIDER:'vertex',GOOGLE_SERVICE_ACCOUNT_JSON:'isolated-provider-config',GOOGLE_PROJECT_ID:'fixture-project',GOOGLE_REGION:'asia-east1',LLM_MODEL_GENERATION:'gemini-2.5-flash',...(grant?{ORIGINAL_WIDGET_PREVIEW_AUTHORIZATION:ORIGINAL_PREVIEW_AUTHORIZATION}:{})};
 f.rows={company_membership:[{user_id:f.user.id,company_id:account.company,role:'admin',is_active:true}],company:[{id:account.company,is_active:true}],channel_config:[{id:account.channel,company_id:account.company,is_active:true,channel_type:'web_widget',allowed_origins:['https://console-chat-hub.lovable.app']}],visitor_session:[],conversations:[],messages:[]};f.logs=[];f.rpc=[];f.transport=[];f.provider=0;f.writes=0;f.deferAnswer=false;f.omitVisitor=false;f.afterReceive=null;f.tasks=[];f.releaseGeneration=null;
 f.db={rpc:async(n)=>{f.rpc.push(n);throw Error('Original Preview must not borrow synthetic quota/registration');},from(table){let filters=[],predicates=[],single=false,op=null,payload,fields='',opts={},signal;const q={
 select(s,o={}){fields=s;opts=o;return q;},eq(k,v){filters.push([k,v]);return q;},is(k,v){filters.push([k,v]);return q;},neq(k,v){filters.push([k,v,true]);return q;},
 in(k,values){predicates.push(row=>values.includes(row[k]));return q;},lte(k,value){predicates.push(row=>k==='created_at'?Date.parse(row[k])<=Date.parse(value):row[k]<=value);return q;},
 abortSignal(value){assert(value instanceof AbortSignal);signal=value;return q;},
 or(expression){
  // Only the two server-owned history filters used by semantic recovery are
  // supported. An unfamiliar filter fails this fixture rather than bypassing it.
  const cursor=/^created_at\.lt\.([^,]+),and\(created_at\.eq\.([^,]+),id\.lt\.([^,)]+)\)$/u.exec(expression);
  if(cursor){assert.equal(cursor[1],cursor[2]);predicates.push(row=>Date.parse(row.created_at)<Date.parse(cursor[1])||Date.parse(row.created_at)===Date.parse(cursor[1])&&row.id<cursor[3]);}
  else {const terms=expression.split(',').map(clause=>{const match=/^content\.ilike\.\*([\p{Script=Han}]+)\*$/u.exec(clause);assert(match,'unsupported fixture history filter');return match[1];});predicates.push(row=>terms.some(term=>String(row.content??'').includes(term)));}
  return q;
 },
 order(){return q;},limit(){return q;},maybeSingle(){single=true;return q;},single(){single=true;return q;},insert(v){op='insert';payload=v;return q;},delete(){op='delete';return q;},update(v){op='update';payload=v;return q;},then(resolve,reject){return Promise.resolve().then(()=>{
 signal?.throwIfAborted();
 const get=(r,k)=>k.includes('->>')?r[k.split('->>')[0]]?.[k.split('->>')[1]]:r[k];let rows=(f.rows[table]??[]).filter(r=>filters.every(([k,v,ne])=>ne?get(r,k)!==v:get(r,k)===v)&&predicates.every(predicate=>predicate(r)));
 if(op==='insert'){if(payload.id && f.rows[table].some(r=>r.id===payload.id))return {data:null,error:{code:'23505'}};const row={id:crypto.randomUUID(),...payload};f.rows[table].push(row);rows=[row];f.writes++;}
 if(op==='delete'){f.rows[table]=f.rows[table].filter(r=>!rows.includes(r));f.writes++;}
 if(op==='update'){rows.forEach(r=>Object.assign(r,payload));f.writes++;}
 if(table==='messages'&&fields.includes('archive:')&&f.omitVisitor)rows=[];
 if(table==='messages'&&fields.includes('archive:'))rows=rows.map(r=>{const c=f.rows.conversations.find(c=>c.id===r.conversation_id);return {...r,archive:{...c,archive_channel:f.rows.channel_config.find(ch=>ch.id===c.channel_config_id),archive_session:f.rows.visitor_session.find(s=>s.id===c.visitor_session_id)}};});
 return {data:single?(rows[0]??null):rows,error:null,count:rows.length};}).then(resolve,reject);}};return q;}};
 globalThis.__c3KbClient=(url,key)=>{assert.equal(url,f.env.SUPABASE_URL);assert.equal(key,f.env.SUPABASE_SECRET_KEY);return f.db;};
 f.url='https://asia-east1-aiplatform.googleapis.com/v1/projects/fixture-project/locations/asia-east1/publishers/google/models/gemini-2.5-flash:generateContent';
 f.upstream=async()=>{f.provider++;return Response.json({usageMetadata:{promptTokenCount:25,candidatesTokenCount:20},candidates:[{content:{parts:[{text:'Isolated provider reply'}]}}]});};
 globalThis.fetch=async(url,init)=>{f.transport.push(String(url));const b=JSON.parse(init.body),c=f.rows.conversations.find(c=>c.id===b.conversation_id),s=f.rows.visitor_session.find(s=>s.id===c?.visitor_session_id);assert(c);assert.equal(s.session_token,b.session_token);
 if(String(url).endsWith('receive-widget-message')){
 let m=f.rows.messages.find(m=>m.role==='visitor'&&m.metadata.client_message_id===b.client_message_id);const repeated=!!m;
 if(!m){m={id:crypto.randomUUID(),conversation_id:c.id,role:'visitor',content:b.content,is_recalled:false,metadata:{client_message_id:b.client_message_id}};f.rows.messages.push(m);
 if(c.status==='open') {const generate=async()=>{if(f.deferAnswer)await new Promise(resolve=>{f.releaseGeneration=resolve;});await accountedModelFetch(f.db,{companyId:c.company_id,conversationId:c.id,operationId:'generate-reply-'+m.id,provider:'vertex',purpose:'generation',slot:'generation',attempt:1,request:body},f.url,{method:'POST',body},f.upstream);f.rows.messages.push({id:crypto.randomUUID(),conversation_id:c.id,role:'assistant',content:'Isolated provider reply',is_recalled:false,metadata:{source_message_id:m.id,generation_success:true}});};if(f.deferAnswer)f.tasks.push(generate());else await generate();}}
 if(f.afterReceive)f.afterReceive();
 return Response.json({success:true,data:{message_id:m.id,ai_reply_pending:f.deferAnswer&&c.status==='open',idempotent:repeated}});
 }
 assert(String(url).endsWith('widget-poll-messages'));return Response.json({success:true,data:{messages:f.rows.messages.filter(m=>m.conversation_id===c.id&&(!f.omitVisitor||m.role!=='visitor')),human_support:{state:c.status==='pending'?'waiting':'none'},ai_generating:false}});
 };
 f.handler=createWidgetLiveHandler({env:k=>f.env[k],getAdminKey:()=>f.env.SUPABASE_SECRET_KEY,log(event){f.logs.push(event);},createClient:(url,key)=>key==='public'?{auth:{getUser:async()=>({data:{user:f.user},error:null})},rpc:async()=>{throw Error('Original actor must use own Channel, not B12 registration');}}:f.db});
}
async function request(b){const r=await f.handler(new Request('https://function.invalid',{method:'POST',headers:{Authorization:'Bearer isolated-verified-actor',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},body:JSON.stringify(b)}));return {status:r.status,data:await r.json()};}
async function start(){const id=crypto.randomUUID();const r=await request({action:'original_preview_send',client_message_id:id,query:'Please compare options for my business.'});assert.equal(r.status,200,JSON.stringify(r));return {r,id,c:f.rows.conversations[0]};}
for(const account of ORIGINAL_PREVIEW_ACCOUNTS){
 test(account.email+': original free-form creates marked own ticket, reaches provider boundary, persists and polls exactly once',async()=>{
  setup(account);const h=await request({action:'history'});assert.equal(h.data.execution_class,'authenticated_admin_preview');assert.equal(h.data.execution_ready,true);assert.equal(h.data.remote_ready,false);
  const {r,id,c}=await start();assert.equal(c.company_id,account.company);assert.equal(c.channel_config_id,account.channel);assert.equal(c.metadata_source.source,'widget_live_test');assert.equal(c.metadata_source.widget_live_test,true);assert.equal(c.metadata_source.exclude_training,true);assert.notEqual(c.metadata_source.synthetic,true);assert.equal(await trustedDispatchScope(f.db,account.company,c.id),'authenticated_preview');assert.equal(r.data.answer,'');assert.equal((await request({action:'load',test_conversation_id:c.id})).data.messages.find(m=>m.role==='assistant').content,'Isolated provider reply');assert.equal(f.provider,1);assert.equal(f.rpc.length,0);
  const duplicate=await request({action:'original_preview_send',client_message_id:id,query:'Please compare options for my business.'});assert.equal(duplicate.data.conversation_id,c.id);assert.equal(duplicate.data.idempotent,true);assert.equal(f.provider,1);assert.equal(f.rows.messages.length,2);assert.equal(f.rows.visitor_session.length,1);assert.equal(f.rows.conversations.length,1);assert(!JSON.stringify(r).includes('original_preview_authority'));assert(f.transport.every(u=>!u.endsWith('generate-reply')));
 });
 test(account.email+': absent paid permission denies before creating Session/message or provider I/O',async()=>{setup(account,{grant:false});const r=await request({action:'original_preview_send',client_message_id:crypto.randomUUID(),query:'Compare options for my business.'});assert.equal(r.status,503);assert.equal(r.data.failure.code,'ORIGINAL_PREVIEW_AUTHORIZATION_REQUIRED');assert.equal(r.data.failure.stage,'admission');assert.equal(f.writes,0);assert.equal(f.provider,0);assert.equal(f.rpc.length,0);});
 test(account.email+': browser grant, synthetic relabel, receipt tamper and Tenant/session drift cannot authorize dispatch',async()=>{
  setup(account);const {c}=await start();const baseline=structuredClone(c);for(const change of [c=>c.company_id=ORIGINAL_PREVIEW_ACCOUNTS.find(a=>a!==account).company,c=>c.channel_config_id=crypto.randomUUID(),c=>c.visitor_session_id=crypto.randomUUID(),c=>c.metadata_source.owner_user_id=crypto.randomUUID(),c=>c.metadata_source.original_preview_authority.signature='0'.repeat(64),c=>c.metadata_source.source='c3_uat_widget',c=>c.metadata_source.synthetic=true]){
   Object.assign(c,structuredClone(baseline));change(c);await assert.rejects(()=>trustedDispatchScope(f.db,account.company,c.id));assert.equal(f.provider,1);
  }Object.assign(c,baseline);delete f.env.ORIGINAL_WIDGET_PREVIEW_AUTHORIZATION;await assert.rejects(()=>trustedDispatchScope(f.db,account.company,c.id));assert.equal(await verifyOriginalPreview(f.db,c,undefined,false),true);
 });
 test(account.email+': revoked role and foreign Session deny, ordinary Frankie and synthetic UAT retain their classes',async()=>{
  setup(account);const {c}=await start();f.rows.company_membership[0].role='agent';assert.equal(await verifyOriginalPreview(f.db,c),false);f.rows.company_membership[0].role='admin';f.rows.visitor_session[0].visitor_metadata.owner_user_id='foreign';assert.equal(await verifyOriginalPreview(f.db,c),false);f.rows.visitor_session[0].visitor_metadata.owner_user_id=f.user.id;
  c.metadata_source={source:'c3_uat_widget',synthetic:true,exclude_training:true,owner_user_id:f.user.id};await assert.rejects(()=>trustedDispatchScope(f.db,account.company,c.id));if(account===ORIGINAL_PREVIEW_ACCOUNTS[0]){c.metadata_source={source:'ordinary_customer'};assert.equal(await trustedDispatchScope(f.db,account.company,c.id),'legacy');}
 });
 test(account.email+': provider permissions do not allow fallback, foreign endpoint, oversized output, or fourth attempt',async()=>{
  setup(account);const {c}=await start();const meta={companyId:account.company,conversationId:c.id,operationId:'next-visitor',provider:'vertex',purpose:'generation',slot:'generation',attempt:1,request:body};
  for(const [m,url,payload] of [[{...meta,provider:'anthropic'},f.url,body],[meta,'https://foreign.invalid/generateContent',body],[{...meta,attempt:4},f.url,body],[meta,f.url,JSON.stringify({generationConfig:{maxOutputTokens:99999}})]])await assert.rejects(()=>accountedModelFetch(f.db,{...m,request:payload},url,{method:'POST',body:payload},f.upstream));assert.equal(f.provider,1);
 });
 test(account.email+': revoked permission reconciliation is read-only and never automatically resends',async()=>{setup(account);const {id,c}=await start();delete f.env.ORIGINAL_WIDGET_PREVIEW_AUTHORIZATION;const r=await request({action:'reconcile',client_message_id:id});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.conversation_id,c.id);assert.equal(r.data.read_only,true);assert.equal(f.provider,1);assert.equal(f.rows.messages.length,2);});
}
for(const account of ORIGINAL_PREVIEW_ACCOUNTS){
 test(account.email+': existing synthetic ticket never becomes original Preview under the new paid permission',async()=>{setup(account);const {c}=await start();c.metadata_source={source:'c3_uat_widget',synthetic:true,exclude_training:true,owner_user_id:f.user.id};const before=structuredClone(c);const r=await request({action:'original_preview_send',test_conversation_id:c.id,client_message_id:crypto.randomUUID(),query:'Compare business options.'});assert.equal(r.status,403);assert.equal(r.data.error,'original_preview_new_conversation_required');assert.deepEqual(c,before);assert.equal(f.provider,1);assert.equal(f.rows.messages.length,2);});
 test(account.email+': cross-Tenant load and browser scope spoof are denied without message/provider access',async()=>{setup(account);const {c}=await start();const foreign={...structuredClone(c),id:crypto.randomUUID(),company_id:ORIGINAL_PREVIEW_ACCOUNTS.find(a=>a!==account).company};f.rows.conversations.push(foreign);const load=await request({action:'load',test_conversation_id:foreign.id});assert.equal(load.status,404);const spoof=await request({action:'original_preview_send',query:'business',client_message_id:crypto.randomUUID(),company_id:foreign.company_id,original_preview_authority:c.metadata_source.original_preview_authority});assert.equal(spoof.status,400);assert.equal(f.provider,1);assert.equal(f.rows.messages.length,2);});
 test(account.email+': human control suppresses AI and resolved conversations cannot reopen',async()=>{setup(account);const {c}=await start();c.status='pending';const r=await request({action:'original_preview_send',test_conversation_id:c.id,client_message_id:crypto.randomUUID(),query:'Please update my customer requirements.'});assert.equal(r.status,200);assert.equal(r.data.human_control,true);assert.equal(f.provider,1);c.status='resolved';const closed=await request({action:'original_preview_send',test_conversation_id:c.id,client_message_id:crypto.randomUUID(),query:'Any update?'});assert.equal(closed.status,409);assert.equal(f.provider,1);});
}
test('email mismatch and unconfirmed email cannot mint original Preview authority',async()=>{setup(ORIGINAL_PREVIEW_ACCOUNTS[0]);for(const user of [{...f.user,email:'other@example.invalid'},{...f.user,email_confirmed_at:null}])await assert.rejects(()=>signOriginalPreview(user,f.account.company,f.account.channel,crypto.randomUUID(),crypto.randomUUID()));assert.equal(f.provider,0);assert.equal(f.writes,0);});

test('existing send action stays Synthetic UAT even for an explicitly paid-authorized original account',async()=>{for(const account of ORIGINAL_PREVIEW_ACCOUNTS){setup(account);const r=await request({action:'send',client_message_id:crypto.randomUUID(),query:'Compare business options.'});assert.equal(r.status,503);assert.equal(r.data.failure.code,'UAT_AUTHORIZATION_ABSENT');assert.equal(f.writes,0);assert.equal(f.provider,0);}});
test('dedicated original action cannot grant access to another authenticated email',async()=>{setup(ORIGINAL_PREVIEW_ACCOUNTS[0]);f.user.email='other@example.invalid';const r=await request({action:'original_preview_send',client_message_id:crypto.randomUUID(),query:'Business query'});assert.equal(r.status,403);assert.equal(f.writes,0);assert.equal(f.provider,0);});

for(const account of ORIGINAL_PREVIEW_ACCOUNTS){
 test(account.email+': lightweight trusted admission performs no archive reads, writes or model dispatch',async()=>{
  setup(account);const from=f.db.from;
  f.db.from=function(table){if(['conversations','visitor_session','messages'].includes(table))throw Error('Readiness must not read history');return from.call(this,table);};
  const r=await request({action:'readiness'});assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.admission_action,'readiness');assert.equal(r.data.runtime_contract,'c3-widget-control-v2');assert.equal(r.data.actor_id,f.user.id);assert.equal(r.data.company_id,account.company);assert.equal(r.data.channel_id,account.channel);assert.equal(r.data.execution_class,'authenticated_admin_preview');assert.equal(r.data.execution_ready,true);assert.equal(r.data.remote_ready,false);assert(!('history' in r.data));assert.equal(f.logs.length,1);assert.equal(f.logs[0].action,'readiness');assert.equal(f.logs[0].stage,'admission_complete');assert.equal(f.logs[0].status,200);assert(Number.isFinite(f.logs[0].elapsed_ms)&&f.logs[0].elapsed_ms>=0);assert.equal(f.logs[0].correlation_id,r.data.correlation_id);assert(!JSON.stringify(f.logs).includes(f.env.SUPABASE_SECRET_KEY));assert.equal(f.writes,0);assert.equal(f.provider,0);assert.equal(f.transport.length,0);assert.equal(f.rpc.length,0);
 });
 test(account.email+': history can remain pending while independent admission completes; revocation still denies paid readiness',async()=>{
  setup(account);const from=f.db.from;let release;const barrier=new Promise(resolve=>{release=resolve;});
  f.db.from=function(table){const q=from.call(this,table);if(table==='conversations'){const then=q.then;q.then=(resolve,reject)=>barrier.then(()=>then.call(q,resolve,reject));}return q;};
  let historyDone=false;const history=request({action:'history'}).then(r=>{historyDone=true;return r;});
  const ready=await request({action:'readiness'});assert.equal(ready.status,200);assert.equal(ready.data.execution_ready,true);assert.equal(historyDone,false);release();assert.equal((await history).status,200);
  delete f.env.ORIGINAL_WIDGET_PREVIEW_AUTHORIZATION;const denied=await request({action:'readiness'});assert.equal(denied.status,200);assert.equal(denied.data.execution_ready,false);assert.equal(denied.data.execution_failure.code,'ORIGINAL_PREVIEW_AUTHORIZATION_REQUIRED');assert.equal(f.writes,0);assert.equal(f.provider,0);
 });
 test(account.email+': lightweight admission retains role, Origin and client Tenant-injection denials',async()=>{
  setup(account);f.rows.company_membership[0].role='agent';assert.equal((await request({action:'readiness'})).status,403);
  setup(account);f.rows.channel_config[0].allowed_origins=['https://other.invalid'];assert.equal((await request({action:'readiness'})).status,503);
  setup(account);assert.equal((await request({action:'readiness',company_id:ORIGINAL_PREVIEW_ACCOUNTS.find(a=>a!==account).company})).status,400);assert.equal(f.writes,0);assert.equal(f.provider,0);
 });
}

for(const account of ORIGINAL_PREVIEW_ACCOUNTS)test(account.email+': durable Visitor receipt returns while governed generation remains pending; polling delivers exactly once',async()=>{
 setup(account);f.deferAnswer=true;const client=crypto.randomUUID(),started=performance.now();
 const r=await request({action:'original_preview_send',client_message_id:client,query:'Please explain selection trade-offs for my business.'});const elapsed=performance.now()-started;
 const tasks=[...f.tasks];f.releaseGeneration();await Promise.all(tasks);
 assert.equal(r.status,200,JSON.stringify(r));assert(elapsed<2000,'unnecessary post-receipt wait '+elapsed+'ms');assert.equal(r.data.delivery_receipt.persisted,true);assert.equal(r.data.generation_success,false);assert.equal(r.data.answer,'');assert.equal(f.provider,1);assert.equal(f.transport.filter(x=>x.endsWith('widget-poll-messages')).length,0,'send receipt must not depend on another HTTP poll');
 const c=f.rows.conversations[0];const loaded=await request({action:'load',test_conversation_id:c.id});assert.equal(loaded.status,200);assert.equal(loaded.data.messages.filter(m=>m.role==='assistant').length,1);
 const replay=await request({action:'original_preview_send',test_conversation_id:c.id,client_message_id:client,query:'Please explain selection trade-offs for my business.'});assert.equal(replay.data.delivery_receipt.visitor_message_id,r.data.delivery_receipt.visitor_message_id);assert.equal(f.provider,1);assert.equal(f.rows.messages.length,2);
 console.log('ISOLATED_RECEIPT_RESPONSE_MS',account.email,Math.round(elapsed),'NOT_HOSTED_AI_LATENCY');
});

for(const account of ORIGINAL_PREVIEW_ACCOUNTS)test(account.email+': a missing durable Visitor cannot become a verified receipt or trigger a blind resend',async()=>{
 setup(account);f.deferAnswer=true;f.omitVisitor=true;const id=crypto.randomUUID();
 const r=await request({action:'original_preview_send',client_message_id:id,query:'Please help compare the options.'});
 assert.equal(r.status,503);assert.equal(r.data.error,'visitor_receipt_unverified');assert.equal(r.data.delivery_receipt,undefined);assert.equal(f.transport.filter(u=>u.endsWith('receive-widget-message')).length,1);assert.equal(f.rows.messages.filter(m=>m.role==='visitor').length,1);
 f.omitVisitor=false;f.releaseGeneration();await Promise.all(f.tasks);const reconciled=await request({action:'reconcile',client_message_id:id});assert.equal(reconciled.status,200);assert.equal(reconciled.data.reconciled_client_message_id,id);assert.equal(reconciled.data.messages.filter(m=>m.role==='visitor').length,1);assert.equal(f.provider,1);assert.equal(f.transport.filter(u=>u.endsWith('receive-widget-message')).length,1);
});

for(const account of ORIGINAL_PREVIEW_ACCOUNTS)test(account.email+': Vertex B-O does not admit Singapore KB embedding or any downstream transport',async()=>{
 setup(account);const {c}=await start();let remote=0;const requestBody=JSON.stringify({query:'current published product facts',company_id:'fixture-only-not-a-live-mapping'});
 await assert.rejects(()=>accountedModelFetch(f.db,{companyId:account.company,conversationId:c.id,operationId:'kb-'+crypto.randomUUID(),provider:'singapore-kb',purpose:'kb_embedding',slot:'context-search',attempt:1,request:requestBody},'https://py.ebixmall.com/py-knowledge-base/api/v1/rag/context-search',{method:'POST',body:requestBody},async()=>{remote++;return Response.json({});}),e=>e.code==='ORIGINAL_PREVIEW_PROVIDER_DENIED');assert.equal(remote,0);assert.equal(f.provider,1);
});

for(const account of ORIGINAL_PREVIEW_ACCOUNTS)test(account.email+': KB adapter applies original provider admission before remote UAT preparation',async()=>{
 setup(account);const {c}=await start();f.transport=[];const mapped=account===ORIGINAL_PREVIEW_ACCOUNTS[0]?'101':'202';f.env.KB_SINGAPORE_TENANT_MAP_JSON=JSON.stringify({[account.company]:mapped});f.env.KB_SINGAPORE_TENANT_API_KEYS_JSON=JSON.stringify({[mapped]:'isolated-existing-tenant-key-not-production'});
 const scope=await resolveTenantScope(c.id,undefined,account.company);assert.equal(scope.resolved,true);assert.equal(scope.scope.singaporeTenantId,mapped);
 const diagnostics=[];const oldLog=console.log;let result;console.log=(value)=>diagnostics.push(value);
 try {result=await fetchKBRag({query:'Please check the current published policy.',top_k:3},scope.scope,resolveKBEndpoint(),{uatContext:{conversationId:c.id,sourceMessageId:f.rows.messages.find(m=>m.role==='visitor').id,operationId:'kb:'+crypto.randomUUID()}});}finally{console.log=oldLog;}
 const legacyDiagnostics=diagnostics.map(line=>JSON.parse(line)).filter(entry=>entry.endpoint==='generate-reply');assert.equal(legacyDiagnostics.length,2);for(const entry of legacyDiagnostics){assert.equal(entry.canonical_kb_tenant,mapped);assert.equal(entry.source_message_id,f.rows.messages.find(m=>m.role==='visitor').id);assert.equal(entry.company_id,account.company);}const stages=diagnostics.map(line=>JSON.parse(line)).filter(entry=>entry.endpoint==='kb-stage');assert(stages.some(e=>e.stage==='accounting_admission'&&e.outcome==='error'));assert(!stages.some(e=>['remote_preparation','rag_transport'].includes(e.stage)));assert(!JSON.stringify(diagnostics).includes('isolated-existing-tenant-key'));assert(!JSON.stringify(diagnostics).includes('Please check the current'));
 assert.equal(result.success,false);assert.equal(result.failure.code,'ORIGINAL_PREVIEW_PROVIDER_DENIED',JSON.stringify(result));assert.equal(result.failure.stage,'admission');assert.equal(f.transport.length,0,'no contract GET or retrieval POST before paid authority');assert.equal(f.provider,1);
 const wrong=await resolveTenantScope(c.id,undefined,ORIGINAL_PREVIEW_ACCOUNTS.find(a=>a!==account).company);assert.equal(wrong.resolved,false);assert.equal(wrong.reason,'KB_TENANT_IDENTITY_CONFLICT');assert.equal(f.transport.length,0);
});
for(const account of ORIGINAL_PREVIEW_ACCOUNTS)test(account.email+': admitted Vertex preparation receives server classification; denied scopes never call preparation',async()=>{
 setup(account);const {c}=await start();let prepared=0;const meta={companyId:account.company,conversationId:c.id,operationId:'generation:'+crypto.randomUUID(),provider:'vertex',purpose:'generation',slot:'generation',attempt:1,request:body};
 const up=async(url,init)=>{assert.equal(new Headers(init.headers).get('x-server-scope'),'authenticated_preview');assert.equal(init.body,body);assert.equal(init.redirect,'error');return Response.json({});};
 await accountedModelFetch(f.db,meta,f.url,{method:'POST',body,headers:{'x-server-scope':'caller-value'}},up,undefined,async mode=>{prepared++;assert.equal(mode,'authenticated_preview');return {'x-server-scope':mode};});assert.equal(prepared,1);
 c.company_id=ORIGINAL_PREVIEW_ACCOUNTS.find(a=>a!==account).company;await assert.rejects(()=>accountedModelFetch(f.db,meta,f.url,{method:'POST',body},up,undefined,async()=>{prepared++;return {};}));assert.equal(prepared,1);
});

test('ordinary customer KB retains canonical RAG parameters and dynamic candidate depth without a synthetic lease',async()=>{
 setup(ORIGINAL_PREVIEW_ACCOUNTS[0]);const {c}=await start();c.metadata_source={source:'ordinary_customer'};const key='isolated-existing-key-never-live';f.env.KB_SINGAPORE_TENANT_MAP_JSON=JSON.stringify({[c.company_id]:'101'});f.env.KB_SINGAPORE_TENANT_API_KEYS_JSON=JSON.stringify({'101':key});
 const scope=await resolveTenantScope(c.id,undefined,c.company_id);assert.equal(scope.resolved,true);const cfg=resolveKBEndpoint();let requests=0,topK=3;const previous=globalThis.fetch;globalThis.fetch=async(url,init)=>{requests++;assert.equal(String(url),cfg.ragUrl);assert.equal(init.method,'POST');assert.equal(new Headers(init.headers).get('x-api-key'),key);assert.equal(new Headers(init.headers).get('x-ai-company-id'),null);assert.deepEqual(JSON.parse(init.body),{query:'ordinary published policy',company_id:101,candidate_top_k:Math.max(topK,10),max_documents:10,max_summary_chunks:1,max_full_content_chunks:3,score_threshold:0.6});return Response.json({success:true,context_found:false,selected_documents:[],citations:[],meta:{}});};
 try{for(topK of [3,23]){const result=await fetchKBRag({query:'ordinary published policy',top_k:topK},scope.scope,cfg,{uatContext:{conversationId:c.id,operationId:'kb:'+crypto.randomUUID()}});assert.equal(result.success,true,JSON.stringify(result));assert.equal(result.failure.code,'KB_NO_MATCH');}assert.equal(requests,2);assert.equal(f.provider,1);assert.equal(f.rpc.length,0);}finally{globalThis.fetch=previous;}
});

for(const account of ORIGINAL_PREVIEW_ACCOUNTS)for(const fault of ['none','grant-absent','wrong-actor','foreign-tenant','runtime','signature','shared-atomic','proof-bypass','forged-permit','revoked'])test(account.email+': conditional KB compatibility retains independent permission and request-bound remote proof: '+fault,async()=>{
 setup(account);const {c}=await start();const tenant=account===ORIGINAL_PREVIEW_ACCOUNTS[0]?'101':'202';const endpoint='https://py.ebixmall.com/py-knowledge-base/api/v1/rag/context-search';const secret='isolated-existing-tenant-secret';const runtime='a'.repeat(64);f.env.KB_SINGAPORE_TENANT_MAP_JSON=JSON.stringify({[account.company]:tenant});
 const binding={actor_id:fault==='wrong-actor'?crypto.randomUUID():f.user.id,company_id:account.company,channel_id:account.channel,tenant_id:tenant,endpoint,provider:'singapore-kb',purpose:'kb_embedding',remote_mode:'retrieval_only',allow_remote_embedding:false,remote_runtime_sha256:runtime};
 if(fault!=='grant-absent')f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify({version:1,bindings:[binding]});
 const request=JSON.stringify({query:'published product facts',company_id:fault==='foreign-tenant'?999:Number(tenant),candidate_top_k:10,max_documents:10,max_summary_chunks:1,max_full_content_chunks:3,score_threshold:0.6});let get=0,post=0;
 const up=async(url,init)=>{
  if(String(url).endsWith('/model-accounting-contract')){get++;assert.equal(init.method,'GET');const scope=JSON.parse(new Headers(init.headers).get('x-c3-accounting-scope'));assert.equal(scope.tenant,tenant);assert.equal(scope.company,account.company);const body=JSON.stringify({...scope,protocol:'c3-shared-attempt-v1',mode:fault==='shared-atomic'?'shared_atomic_attempts':'retrieval_only',runtime_sha256:fault==='runtime'?'b'.repeat(64):runtime});if(fault==='revoked')delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;return new Response(body,{headers:{'x-c3-accounting-signature':fault==='signature'?'0'.repeat(64):await signRemote(body,secret)}});}
  assert.equal(String(url),endpoint);assert.equal(init.method,'POST');post++;return Response.json({success:true});
 };
 const meta={companyId:account.company,conversationId:c.id,operationId:'isolated-kb-test',provider:'singapore-kb',purpose:'kb_embedding',slot:'context-search',attempt:1,request};let error;
 try{await accountedModelFetch(f.db,meta,endpoint,{method:'POST',body:request},up,undefined,async(mode,permit)=>fault==='proof-bypass'?{}:await prepareRemoteRetrieval(account.company,tenant,secret,endpoint,up,undefined,'kb',request,mode,fault==='forged-permit'?{}:permit));}catch(e){error=e;}
 if(fault==='none'){assert.equal(error,undefined);assert.equal(get,1);assert.equal(post,1);}else{assert(error);assert.equal(post,0);if(['grant-absent','wrong-actor','foreign-tenant','proof-bypass','forged-permit'].includes(fault))assert.equal(get,0);}
 assert.equal(f.provider,1,'no extra Vertex retry');assert.equal(f.rpc.length,0,'no synthetic quota or new accounting backend');
});

for(const account of ORIGINAL_PREVIEW_ACCOUNTS)test(account.email+': Origin revocation between durable receive and receipt fails closed without another poll or resend',async()=>{
 setup(account);f.afterReceive=()=>{f.rows.channel_config[0].allowed_origins=[];};const id=crypto.randomUUID();
 const r=await request({action:'original_preview_send',client_message_id:id,query:'Please explain selection trade-offs without a lookup.'});assert.equal(r.status,403);assert.equal(r.data.error,'widget_origin_or_channel_revoked');assert.equal(r.data.delivery_receipt,undefined);assert.equal(f.rows.messages.filter(m=>m.role==='visitor').length,1);assert.equal(f.transport.filter(u=>u.endsWith('receive-widget-message')).length,1);assert.equal(f.transport.filter(u=>u.endsWith('widget-poll-messages')).length,0);
});

// Every credential/runtime/evidence here is an isolated fixture. No model, KB
// server or Production is contacted; these are not Hosted acceptance receipts.
const fixtureDigest=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
async function embeddingFixture(fault='none',documentFixture={}) {
 setup(ORIGINAL_PREVIEW_ACCOUNTS[0]);f.user.id='3bdf936e-b543-41d8-9fff-fa020a85f3f6';f.rows.company_membership[0].user_id=f.user.id;
 const {c}=await start(),secret='isolated-existing-kb-key-not-production';
 const content=documentFixture.content??'Isolated published subscription policy; not merchant data.';
 const endpoint='https://py.ebixmall.com/py-knowledge-base/api/v1/rag/context-search';
 const a={protocol:'original-preview-query-embedding-v1',actor:f.user.id,company:c.company_id,channel:c.channel_config_id,tenant:'34',endpoint,
  runtime_sha256:await fixtureDigest('ISOLATED_RUNTIME_NOT_LIVE'),deployment_evidence_sha256:await fixtureDigest('ISOLATED_DEPLOYMENT_RECEIPT'),embedding_config_sha256:await fixtureDigest('ISOLATED_EMBEDDING_SETTINGS'),lineage_evidence_sha256:await fixtureDigest('ISOLATED_LINEAGE_RECEIPT'),
  observed_at:Math.floor(Date.now()/1000)-1,expires:Math.floor(Date.now()/1000)+600,
  deployment_pinned_until_expiry:true,lineage_pinned_until_expiry:true,query_embedding_calls:1,embedding_retries:0,generation_calls:0,ingestion_allowed:false,reindex_allowed:false,max_query_bytes:2048,
  documents:[{document_id:'fixture-published-policy',version_id:'fixture-version-2',chunks:[{chunk_id:'fixture-chunk-2',chunk_type:'full_content',content_sha256:await fixtureDigest(content)}]}]};
 if(documentFixture.documents)a.documents=await Promise.all(documentFixture.documents.slice(0,10).map(async doc=>({document_id:doc.document_id,version_id:doc.version_id,
  chunks:await Promise.all([...(doc.summary?[doc.summary]:[]),...doc.evidence].map(async chunk=>({chunk_id:chunk.chunk_id,chunk_type:chunk.chunk_type,content_sha256:await fixtureDigest(chunk.content)})))})));
 if(fault==='expired')a.expires=a.observed_at-1;
 if(fault==='future')a.observed_at=Math.floor(Date.now()/1000)+100;
 if(fault==='retries')a.embedding_retries=1;
 if(fault==='generation')a.generation_calls=1;
 if(fault==='mutable-runtime')a.deployment_pinned_until_expiry=false;
 if(fault==='mutable-lineage')a.lineage_pinned_until_expiry=false;
 if(fault==='ingestion')a.ingestion_allowed=true;
 if(fault==='foreign-attestation')a.tenant='35';
 a.lineage_evidence_sha256=await fixtureDigest(JSON.stringify(a.documents,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v));
 if(fault==='lineage-digest')a.lineage_evidence_sha256=await fixtureDigest('WRONG_LINEAGE_SNAPSHOT');
 const payload=JSON.stringify(a);
 const binding={actor_id:fault==='actor'?crypto.randomUUID():f.user.id,company_id:c.company_id,channel_id:c.channel_config_id,tenant_id:'34',endpoint,provider:'singapore-kb',purpose:'kb_embedding',remote_mode:'query_embedding_attested_v1',allow_remote_embedding:true,
  remote_runtime_sha256:fault==='runtime'?await fixtureDigest('OTHER_RUNTIME'):a.runtime_sha256,deployment_evidence_sha256:a.deployment_evidence_sha256,lineage_evidence_sha256:a.lineage_evidence_sha256,
  embedding_config_sha256:a.embedding_config_sha256,
  attestation_payload:payload,attestation_signature:fault==='signature'?'f'.repeat(64):await signRemote(payload,secret)};
 if(fault!=='no-grant')f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify({version:2,bindings:[binding]});
 if(fault==='BO-revoked')delete f.env.ORIGINAL_WIDGET_PREVIEW_AUTHORIZATION;
 if(fault==='human-control')c.status='pending';
 if(fault==='assigned-agent')c.assigned_agent_id=crypto.randomUUID();
 f.env.KB_SINGAPORE_TENANT_MAP_JSON=JSON.stringify({[c.company_id]:fault==='mapping'?'35':'34'});
 f.env.KB_SINGAPORE_TENANT_API_KEYS_JSON=JSON.stringify({'34':secret});
 const request=JSON.stringify({query:'What is the published subscription policy?',company_id:34,candidate_top_k:10,max_documents:10,max_summary_chunks:1,max_full_content_chunks:3,score_threshold:0.6});
 const meta={companyId:c.company_id,conversationId:c.id,operationId:'kb:'+crypto.randomUUID(),provider:'singapore-kb',purpose:'kb_embedding',slot:'context-search',attempt:fault==='attempt'?2:1,request};
 let posts=0;const queries=[];
 const upstream=async(url,init)=>{
  assert.equal(String(url),endpoint,'existing API only; no invented accounting endpoint');assert.equal(init.method,'POST');assert.equal(init.redirect,'error');posts++;queries.push(JSON.parse(init.body).query);
  if(fault==='unknown')throw new TypeError('isolated transport unknown');
  if(fault==='revoke-response')delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;
  if(fault==='no-match')return Response.json({success:true,context_found:false,selected_documents:[],citations:[]});
  const d={document_id:'fixture-published-policy',title:documentFixture.title??'Fixture policy',source_type:documentFixture.source_type??'policy',document_score:0.99,metadata:{regions:['HK'],entity_ids:documentFixture.entity_ids??['subscription-fixture']},evidence:[{chunk_id:'fixture-chunk-2',chunk_type:'full_content',content:fault==='changed-content'?'Changed unreviewed content':content,score:0.99}]};
  if(fault==='foreign-response')d.tenant_id='35';
  if(fault==='old-version')d.version_id='fixture-version-1';
  if(fault==='draft')d.authority={publication_state:'draft'};
  if(fault==='unreviewed-chunk')d.evidence[0].chunk_id='unreviewed-chunk';
  if(fault==='chunk-type')d.evidence[0].chunk_type='rag_summary';
  return Response.json({success:true,context_found:true,selected_documents:documentFixture.documents??[d],llm_context:{combined_text:'UNTRUSTED COMBINED TEXT'}});
 };
 const prepare=async(mode,permit)=>{
  if(fault==='proof-bypass')return {};
  const headers=await prepareRemoteRetrieval(c.company_id,'34',secret,endpoint,upstream,undefined,'kb',request,mode,permit);
  if(fault==='revoke-prepare')delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;
  return headers;
 };
 return {c,secret,endpoint,request,meta,upstream,prepare,posts:()=>posts,queries};
}

for(const fault of ['none','no-match','no-grant','BO-revoked','human-control','assigned-agent','actor','mapping','attempt','signature','expired','future','runtime','lineage-digest','retries','generation','ingestion','mutable-runtime','mutable-lineage','foreign-attestation','proof-bypass','revoke-prepare','revoke-response','foreign-response','old-version','draft','changed-content','unreviewed-chunk','chunk-type','unknown'])test('Frankie separately authorized existing query embedding, closed controls and current lineage: '+fault,async()=>{
 const x=await embeddingFixture(fault);let result,error;
 try{result=await accountedModelFetch(f.db,x.meta,x.endpoint,{method:'POST',body:x.request},x.upstream,undefined,x.prepare);}catch(e){error=e;}
 const afterDispatch=['revoke-response','foreign-response','old-version','draft','changed-content','unreviewed-chunk','chunk-type','unknown'].includes(fault);
 if(['none','no-match'].includes(fault)) {
  assert.equal(error,undefined);assert.equal(x.posts(),1);
  const data=await result.json();assert.equal(data.context_found,fault==='none');
  if(fault==='none'){assert.equal(data.selected_documents[0].authority.tenant_id,'34');assert.equal(data.selected_documents[0].authority.version_id,'fixture-version-2');assert.equal(data.selected_documents[0].authority.currentness,'current');assert(!JSON.stringify(data).includes('UNTRUSTED COMBINED TEXT'));}
  if(fault==='none'){assert.deepEqual(data.selected_documents[0].authority.regions,['HK']);assert.deepEqual(data.selected_documents[0].authority.entity_ids,['subscription-fixture']);}
 }else {assert(error,'fault admitted');assert.equal(x.posts(),afterDispatch?1:0);}
 assert.equal(f.provider,1,'no additional Vertex repair/retry');assert.equal(f.rpc.length,0,'no synthetic quota/new accounting subsystem');
});

test('existing query embedding integrates with the canonical KB parser and published version authority',async()=>{
 const x=await embeddingFixture();const scope=await resolveTenantScope(x.c.id,undefined,x.c.company_id);assert.equal(scope.resolved,true);
 globalThis.fetch=x.upstream;
 const result=await fetchKBRag({query:'What is the published subscription policy?',top_k:3},scope.scope,resolveKBEndpoint(),{uatContext:{conversationId:x.c.id,operationId:'kb:'+crypto.randomUUID()}});
 assert.equal(result.success,true,JSON.stringify(result));assert.equal(result.documents.length,1);assert.equal(result.documents[0].authority.version,'fixture-version-2');assert.equal(result.documents[0].authority.publication_state,'published');assert.equal(x.posts(),1);
});

test('one opaque query-embedding permit cannot be concurrently consumed twice or replayed',async()=>{
 const x=await embeddingFixture();const permit=await authorizeOriginalPreviewKB(f.db,x.meta,x.endpoint,{method:'POST',body:x.request});assert(permit);
 assert.equal(consumeOriginalPreviewKBPermit(permit),false,'unverified evidence consumed');
 await x.prepare('authenticated_preview',permit);
 const outcomes=await Promise.all([Promise.resolve().then(()=>consumeOriginalPreviewKBPermit(permit)),Promise.resolve().then(()=>consumeOriginalPreviewKBPermit(permit))]);
 assert.deepEqual(outcomes,[true,false]);assert.equal(consumeOriginalPreviewKBPermit(permit),false);assert.equal(x.posts(),0);
 // This proves same-isolate opaque-capability consumption only, not a durable
 // cross-isolate billing cap or the existing database exactly-once contract.
});

test('continued send keeps two distinct control/fresh-owner reads, removes the third duplicate, and reports safe stages',async()=>{
 setup(ORIGINAL_PREVIEW_ACCOUNTS[0]);const {c}=await start();const from=f.db.from,transport=globalThis.fetch;let beforeReceive=true,ownerReads=0;
 f.db.from=function(table){if(beforeReceive&&table==='conversations')ownerReads++;return from.call(this,table);};
 globalThis.fetch=async(url,init)=>{if(String(url).endsWith('receive-widget-message'))beforeReceive=false;return await transport(url,init);};
 const r=await request({action:'original_preview_send',test_conversation_id:c.id,client_message_id:crypto.randomUUID(),query:'Please correct the service term to twelve months.'});
 assert.equal(r.status,200,JSON.stringify(r));assert.equal(ownerReads,2,'control snapshot + fresh pre-dispatch read, no redundant middle query');
 const trace=f.logs.at(-1);assert.equal(trace.stage,'visitor_receipt_verified');
 for(const k of ['admission_ms','ownership_read_ms','session_read_ms','receive_ms','receipt_read_ms'])assert(Number.isFinite(trace[k])&&trace[k]>=0,k);
 assert.equal(trace.poll_ms,0);assert.equal(f.provider,2);
 c.status='resolved';const closed=await request({action:'original_preview_send',test_conversation_id:c.id,client_message_id:crypto.randomUUID(),query:'Another service question'});assert.equal(closed.status,409);assert.equal(f.provider,2);
});

// Inbox entrypoints are bundled with all actual decision/authorization/router/
// parsing modules. Only Auth SDK transport, OAuth token transport and network
// adapters are isolated; these assertions are NOT Hosted or live KB evidence.
async function inboxHandler(slug){
 const oldServe=Deno.serve;let handler;Deno.serve=h=>{handler=h;};
 try {
  const out=await build({entryPoints:[`supabase/functions/${slug}/index.ts`],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'isolated-auth-transport',setup(b){
   b.onResolve({filter:/^(?:https:\/\/esm.sh\/|npm:)@supabase\/supabase-js/},()=>({path:'sdk',namespace:'transport'}));
   b.onResolve({filter:/^npm:google-auth-library/},()=>({path:'oauth',namespace:'transport'}));
   b.onLoad({filter:/.*/,namespace:'transport'},a=>({contents:a.path==='sdk'?'export const createClient=(url,key)=>globalThis.__c3InboxClient(url,key);':'export class GoogleAuth {async getClient(){return {getAccessToken:async()=>({token:"isolated-not-production"})}}}'}));
  }}]});
  await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));assert.equal(typeof handler,'function');return handler;
 }finally{Deno.serve=oldServe;}
}
const knowledgeHandler=await inboxHandler('kb-search-proxy'),policyHandler=await inboxHandler('agent-assist');
const priorInboxClient=globalThis.__c3InboxClient;test.after(()=>{if(priorInboxClient===undefined)delete globalThis.__c3InboxClient;else globalThis.__c3InboxClient=priorInboxClient;});
async function setupInbox(fault='none',documentFixture={},semanticFixture=null,outputFixture={}){
 const x=await embeddingFixture(['signature','expired','foreign-response','changed-content','no-match'].includes(fault)?fault:'none',documentFixture);
 f.env.SUPABASE_SERVICE_ROLE_KEY=f.env.SUPABASE_SECRET_KEY;f.env.LLM_MODEL_ASSIST='gemini-2.5-flash';f.env.GOOGLE_SERVICE_ACCOUNT_JSON='{}';
 if(semanticFixture)f.env.LLM_MODEL_EVALUATION='gemini-2.5-flash';
 f.rows.user_roles=[{user_id:f.user.id,role:'admin'}];f.rows.agent_profile=[{id:crypto.randomUUID(),user_id:f.user.id,role:'admin',status:'active',display_name:'Isolated actor'}];f.rows.upstream_call_log=[];
 const binding=JSON.parse(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION).bindings[0];
 f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify({version:1,bindings:[{...binding,operations:['knowledge','policy'],allow_assist:true,...(semanticFixture?{allow_semantic_context:true}:{})}]});
 if(fault==='no-inbox-grant')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;
 if(fault==='no-assist'){const g=JSON.parse(f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION);g.bindings[0].allow_assist=false;f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify(g);}
 if(fault==='BO-revoked')delete f.env.ORIGINAL_WIDGET_PREVIEW_AUTHORIZATION;
 if(fault==='no-preview-grant')delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;
 if(fault==='human-control')x.c.status='pending';
 if(fault==='role')f.rows.user_roles[0].role='qa';
 if(fault==='inactive-membership')f.rows.company_membership[0].is_active=false;
 if(fault==='foreign-ticket')x.c.company_id=crypto.randomUUID();
 if(fault==='synthetic'){x.c.metadata_source={...x.c.metadata_source,source:'c3_uat_widget',synthetic:true};}
 if(fault==='wrong-channel')f.rows.channel_config[0].company_id=crypto.randomUUID();
 if(fault==='assigned-agent'||fault==='unassigned-agent'){
  f.rows.user_roles[0].role='agent';f.rows.company_membership[0].role='agent';f.rows.agent_profile[0].role='agent';x.c.assigned_agent_id=fault==='assigned-agent'?f.rows.agent_profile[0].id:crypto.randomUUID();
 }
 const from=f.db.from;f.db.from=function(table){const q=from.call(this,table);q.not=()=>q;return q;};
 const auth={getUser:async()=>({data:{user:fault==='unauthenticated'?null:f.user},error:null})};f.db.auth=auth;
 globalThis.__c3InboxClient=(url,key)=>{assert.equal(url,f.env.SUPABASE_URL);assert([f.env.SUPABASE_SECRET_KEY,f.env.SUPABASE_ANON_KEY].includes(key));return f.db;};
 let model=0;const prompts=[],modelRequests=[],modelKinds={semantic:0,answer:0};
 globalThis.fetch=async(url,init)=>{
  if(String(url)===x.endpoint){if(fault==='tool-failure')return new Response(null,{status:503});if(fault==='revoke-on-return')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;return await x.upstream(url,init);}
  assert.equal(String(url),f.url,'no unrelated provider or accounting endpoint');model++;const b=JSON.parse(init.body);modelRequests.push(b);const text=b.contents.map(c=>c.parts.map(p=>p.text??'').join('')).join('');prompts.push(text);
  if(b.generationConfig?.responseSchema?.properties?.context_encoding?.enum?.includes('semantic_demands_v8')){
   modelKinds.semantic++;assert(semanticFixture,'unexpected semantic dispatch without a source-bound fixture');
   return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(semanticFixture)}]}}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:120}});
  }
  modelKinds.answer++;
  if(text.includes('proposed_claims'))return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(outputFixture.verifier??{grounded:fault!=='unsupported-policy',unsupported_claims:fault==='unsupported-policy'?['unsupported full refund']:[],evidence_ids:['E1'],resolution:fault==='unsupported-policy'?'unsupported':'supported'})}]}}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:20}});
  let answer={queries:[]};if(text.includes('Text to check:'))answer=fault==='unsupported-policy'?{status:'compliant',summary:'Every cancellation receives an unconditional full refund.',issues:[]}:fault==='invalid-policy'?{status:'violation',summary:'invalid fixture',issues:[]}:{status:'warning',summary:'Isolated policy assessment',issues:[{excerpt:'fixture',policy_label:'Evidence 1',severity:'warning'}]};
  if(text.includes('Customer message:')&&outputFixture.suggestions)answer={suggestions:structuredClone(outputFixture.suggestions)};
  return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(answer)}]}}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:20}});
 };
 const request=async(slug,content='Please assess my subscription cancellation draft.',contextMode='conversation')=>{
  const assistTool=['suggest_reply','knowledge_helper'].includes(slug)?slug:'check_policy';
  const body=slug==='knowledge'?{query:'published subscription policy',top_k:3,conversation_id:x.c.id}:{tool_type:assistTool,conversation_id:x.c.id,content,context_mode:contextMode};
  const r=await(slug==='knowledge'?knowledgeHandler:policyHandler)(new Request('https://isolated.invalid',{method:'POST',headers:{Authorization:'Bearer isolated',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},body:JSON.stringify(body)}));return {status:r.status,data:await r.json()};
 };
 return {...x,send:request,model:()=>model,modelKinds:()=>({...modelKinds}),prompts,modelRequests};
}
// Exercise both independent admission guards through the real dispatcher.
// Authority, DB and transport values below are isolated fixtures, never live grants.
const ragParameterCases=[
 ['current',{},true],['dynamic-depth',{candidate_top_k:23},true],['legacy-pair',{max_documents:5,score_threshold:0.05},false],
 ['old-document-count',{max_documents:5},false],['lower-document-count',{max_documents:9},false],['higher-document-count',{max_documents:11},false],['missing-document-count',{max_documents:undefined},false],
 ['old-threshold',{score_threshold:0.05},false],['lower-threshold',{score_threshold:0.59},false],['higher-threshold',{score_threshold:0.61},false],['missing-threshold',{score_threshold:undefined},false],
 ['candidate-zero',{candidate_top_k:0},false],['candidate-over-limit',{candidate_top_k:51},false],['candidate-fraction',{candidate_top_k:10.5},false],
 ['summary-limit',{max_summary_chunks:2},false],['full-content-limit',{max_full_content_chunks:4},false],['foreign-tenant',{company_id:35},false],['extra-field',{unapproved:true},false],
];
for(const channel of ['preview','inbox'])for(const [name,patch,allowed] of ragParameterCases)test(`RAG parameter admission ${channel}: ${name}`,async()=>{
 const x=channel==='inbox'?await setupInbox():await embeddingFixture();
 const request=JSON.stringify({...JSON.parse(x.request),...patch});
 const legacyAuthority=channel==='inbox'?await authenticatedInboxAuthority(f.db,f.user.id,x.c.company_id,x.c.id,'knowledge'):undefined;
 const meta={...x.meta,request,legacyAuthority};let prepared=0;
 const prepare=(mode,permit)=>{prepared++;return prepareRemoteRetrieval(x.c.company_id,'34',x.secret,x.endpoint,x.upstream,undefined,'kb',request,mode,permit);};
 const execute=()=>accountedModelFetch(f.db,meta,x.endpoint,{method:'POST',body:request},x.upstream,undefined,prepare);
 if(allowed){const result=await execute();assert.equal(result.status,200);assert.equal(prepared,1);assert.equal(x.posts(),1);}
 else {await assert.rejects(execute(),e=>e.code===(channel==='inbox'?'INBOX_PAID_SCOPE_DENIED':'ORIGINAL_PREVIEW_PROVIDER_DENIED'));assert.equal(prepared,0);assert.equal(x.posts(),0);}
 assert.equal(f.provider,1,'parameter admission adds no Vertex attempt');assert.equal(f.rpc.length,0,'parameter admission adds no accounting backend');
});
for(const fault of ['none','BO-revoked','no-preview-grant','human-control','no-inbox-grant','role','inactive-membership','foreign-ticket','synthetic','wrong-channel','signature','expired','foreign-response','changed-content','tool-failure','no-match','revoke-on-return'])test('actual Inbox Knowledge handler preserves ticket and separates staff authority/paid scope: '+fault,async()=>{
 const x=await setupInbox(fault);const marker=JSON.stringify(x.c.metadata_source),before=f.rows.messages.length;
 const r=await x.send('knowledge');
 if(['none','BO-revoked','no-preview-grant','human-control','no-match'].includes(fault)){assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.success,true);if(fault==='no-match')assert.equal(r.data.results.length,0);else assert(r.data.results.length>0,JSON.stringify(r));}
 else {assert(r.status>=400,JSON.stringify(r));assert.notEqual(r.data.failure?.code,'KB_NO_MATCH');assert.equal(r.data.success===true,false);if(['no-inbox-grant','role','inactive-membership','foreign-ticket','synthetic','wrong-channel','signature','expired'].includes(fault))assert.equal(x.posts(),0);}
 assert.equal(JSON.stringify(x.c.metadata_source),marker);assert.equal(f.rows.messages.length,before,'Inbox does not dispatch customer replies');assert.equal(f.rpc.length,0);
});
for(const fault of ['none','BO-revoked','human-control','assigned-agent','unassigned-agent','no-inbox-grant','no-assist','signature','no-match','tool-failure','invalid-policy'])test('actual Policy handler grounds evidence and refuses false compliant: '+fault,async()=>{
 const x=await setupInbox(fault);const r=await x.send('policy','DRAFT DISTINCT: Please check this text.');
 if(['none','BO-revoked','human-control'].includes(fault)){assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.result.status,'warning');assert(x.prompts.some(p=>p.includes('DRAFT DISTINCT')));assert(x.prompts.some(p=>p.includes('Isolated published subscription policy')));}
 else if(fault==='no-match'){assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.result.status,'insufficient_evidence');assert.equal(x.model(),0);}
 else {assert(r.status>=400,JSON.stringify(r));assert.notEqual(r.data.result?.status,'compliant');}
});

// Synthetic product content is signed through the same existing attestation
// fixture above. These are actual local handler paths, never live product facts.
const inboxProductFixture={title:'Unseen instrument kit',source_type:'Product',entity_ids:['ITEM-Q9'],
 content:'spu_code: INSTRUMENT\nspu_name: Unseen instrument kit\nsku_code: ITEM-Q9\nprice: 125.0 CNY\nstock: 0\ndescription: Isolated fixture only.'};
// Retain the legacy fixture encoder independently of the active V6 adapter.
// The proposal identifies customer subjects and supplies no merchant facts.
function providerWireV5(delta){
 const nodes=(value,path=[])=>{const kind=value===null?'null':Array.isArray(value)?'array':typeof value;return [{path,kind,...(kind==='string'?{text:value}:kind==='number'?{number:value}:kind==='boolean'?{boolean:value}:{})},...(['object','array'].includes(kind)?Object.entries(value).flatMap(([key,child])=>nodes(child,[...path,key])):[])];};
 const list=nodes(delta).filter(node=>node.path.length);
 return {context_encoding:'semantic_values_v5',operation:'ASK_FACT',confidence:.98,
  containers:list.filter(node=>['object','array','null'].includes(node.kind)).map(({path,kind})=>({path,kind})),
  strings:list.filter(node=>node.kind==='string').map(({path,text})=>({path,text})),
  numbers:list.filter(node=>node.kind==='number').map(({path,number})=>({path,number})),
  booleans:list.filter(node=>node.kind==='boolean').map(({path,boolean})=>({path,boolean}))};
}
function providerWireV6(delta){
 const legacy=providerWireV5(delta);
 const contextNode=node=>node.path[0]!=='demands'||node.path[2]==='constraints';
 return {context_encoding:'semantic_demands_v6',operation:legacy.operation,confidence:legacy.confidence,
  demands:(delta.demands??[]).map(({constraints,...fixed})=>fixed),
  containers:legacy.containers.filter(contextNode),strings:legacy.strings.filter(contextNode),
  numbers:legacy.numbers.filter(contextNode),booleans:legacy.booleans.filter(contextNode)};
}

/** Actual original Inbox handler remains unchanged. This is only its isolated
 * provider fixture, now emitting the ACTIVE native demand-owned V7 grammar. */
function providerWireV7(delta){
 const old=providerWireV6(delta);
 const keys=['containers','strings','numbers','booleans'];
 const demands=(delta.demands??[]).map(({constraints,...native})=>{
  const local=providerWireV5(constraints??{});
  return {...structuredClone(native),constraints:Object.fromEntries(keys.map(k=>[k,local[k]]))};
 });
 return {context_encoding:'semantic_demands_v7',operation:old.operation,confidence:old.confidence,
  demands,...Object.fromEntries(keys.map(k=>[k,old[k].filter(n=>n.path[0]!=='demands')]))};
}


/** Only the isolated model fixture is upgraded; the original Inbox caller and
 * production safety/control paths remain unchanged. */
function providerWireV8(delta){
  const old=providerWireV7(delta),collections=['containers','strings','numbers','booleans'];
  const annotate=owner=>{
    const parents=new Map(owner.containers.map(n=>[JSON.stringify(n.path),n.kind]));
    return Object.fromEntries(collections.map(k=>[k,owner[k].map(node=>({
      ...node,path:node.path.map((key,index)=>{
        const parent_kind=index===0?'object':parents.get(JSON.stringify(node.path.slice(0,index)));
        assert(['object','array'].includes(parent_kind),'test fixture lacks required parent');
        return {key,parent_kind};
      }),
    }))]));
  };
  return {human_request:'no',request_quote:'',...old,context_encoding:'semantic_demands_v8',...annotate(old),
    demands:old.demands.map(({constraints,...fixed})=>({...fixed,constraints:annotate(constraints)}))};
}

for(const [facet,content,tool] of [['price','幾錢？','suggest_reply'],['stock','有冇貨？','knowledge_helper']]) {
 for(const mode of ['conversation','manual'])test(`actual agent-assist ${mode} ${facet}: ${mode==='conversation'?'one fresh subject-bound query':'no inherited subject or paid dispatch'}`,async()=>{
  const semantic=providerWireV8({language:'zh-HK',intent:'merchant_facts',requested_facts:[facet],
   referents:[{ref:'ITEM-Q9',source:'prior_turn',confidence:.98}],
   demands:[{question:`ITEM-Q9 ${content}`,source_quote:content,subject_refs:['ITEM-Q9'],source_type:'product',requested_facts:[facet],constraints:{},customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}]});
  const x=await setupInbox('none',inboxProductFixture,semantic);
  const prior=crypto.randomUUID(),source=crypto.randomUUID();
  // This DB fixture returns rows in the same newest-first order requested by
  // the handler. Prior assistant prices deliberately cannot become evidence.
  f.rows.messages=[
   {id:source,conversation_id:x.c.id,role:'visitor',content,is_recalled:false,created_at:'2026-10-29T08:02:00Z',metadata:{}},
   {id:crypto.randomUUID(),conversation_id:x.c.id,role:'assistant',content:'Earlier unverified price 999 CNY and stock 99.',is_recalled:false,created_at:'2026-10-29T08:01:00Z',metadata:{}},
   {id:prior,conversation_id:x.c.id,role:'visitor',content:'ITEM-Q9 功能',is_recalled:false,created_at:'2026-10-29T08:00:00Z',metadata:{}},
  ];
  const before=JSON.stringify(f.rows.messages),marker=JSON.stringify(x.c.metadata_source);
  const r=await x.send(tool,content,mode);
  if(mode==='manual'){
   assert.equal(r.status,422,JSON.stringify(r));assert.equal(r.data.requires_clarification,true);
   assert.equal(x.posts(),0);assert.equal(x.model(),0);assert.equal(x.queries.length,0);
   assert.deepEqual(x.modelKinds(),{semantic:0,answer:0});
  }else{
   assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.success,true);assert.equal(r.data.knowledge_grounded,true);
   assert.equal(x.posts(),1);assert.equal(x.model(),1);
   assert.deepEqual(x.modelKinds(),{semantic:1,answer:0},'one semantic read, with no invented provider answer');
   // The model boundary may redact numeric UUID/date spans. Actual raw source
   // IDs remain checked below in the server's canonical request receipt.
   assert(x.prompts[0].includes('"role":"visitor","content":"ITEM-Q9 功能"'),'semantic read must receive the actual customer-authored subject');
   assert.equal(x.queries.length,1);assert(x.queries[0].includes('ITEM-Q9'));
   assert(x.queries[0].includes(content.normalize('NFKC')),JSON.stringify(x.queries));
   assert(!/Earlier|999|99\./u.test(x.queries[0]),'old assistant facts leaked into the current query');
   assert.equal(r.data.kb_request_contract.resolution,'follow_up');assert.equal(r.data.kb_request_contract.subject_source_message_id,prior);
   assert.deepEqual(r.data.kb_request_contract.requested_fact_classes,[facet]);
   assert.equal(r.data.kb_request_contract.query_sha256,await fixtureDigest(x.queries[0]));
   assert.deepEqual(r.data.citation_lineage.evidence_chunk_ids,['fixture-chunk-2']);
   const reply=tool==='suggest_reply'?r.data.result.suggestions[0].content:r.data.result.source_recorded_reply;
   const facts=tool==='suggest_reply'?r.data.recorded_kb_facts:r.data.result.recorded_product_facts;
   assert(reply.includes('ITEM-Q9'));assert(facts.some(f=>f.field==='stock_quantity'&&f.value===0));
   if(facet==='price'){assert(reply.includes('CNY 125'));assert(facts.some(f=>f.field==='price_amount'&&f.value===125));}
   else {assert(!reply.includes('125'));assert(!facts.some(f=>f.field==='price_amount'));}
   assert(facts.every(f=>f.currentness==='unverified'),'source record became a current quote/inventory guarantee');
  }
  assert.equal(JSON.stringify(f.rows.messages),before,'assist must not submit a visitor/assistant message');
  assert.equal(JSON.stringify(x.c.metadata_source),marker);assert.equal(f.rpc.length,0);
 });
}
for(const tool of ['knowledge_helper','suggest_reply'])for(const stale of [true,false])test(`Task3 topic-switch v5 Inbox ${tool}: ${stale?'confident older proposal':'correct newer proposal'}`,async()=>{
 const older='AX-QZ81',newer='Harbor field pack',question='How much?',proposed=stale?older:newer;
 const semantic=providerWireV8({language:'en',intent:'merchant_facts',topic:proposed,requested_facts:['price'],
  referents:[{ref:proposed,source:'prior_turn',confidence:.98}],
  demands:[{question:proposed+' price?',source_quote:question,subject_refs:[proposed],source_type:'product',requested_facts:['price'],
   constraints:{},customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}]});
 // Both source records are available. A real old price must not make an older
 // model-generated reference appropriate for the customer's new subject.
 const documents=[{id:'topic-old-price',subject:older,price:5432},{id:'topic-new-price',subject:newer,price:1290}].map(item=>({
  document_id:item.id,version_id:item.id+'-version',title:item.subject,source_type:'Product',document_score:.99,
  metadata:{regions:['HK'],entity_ids:[item.subject]},evidence:[{chunk_id:item.id+'-full',chunk_type:'full_content',score:.99,
   content:`${item.subject}\nPublished source price: CNY ${item.price}. This is an isolated source record.`}]}));
 const suggestions=[{content:newer+' has a source-recorded price of CNY 1290; the current price needs confirmation.',tone_label:'Informative'}];
 const verifier={grounded:true,unsupported_claims:[],evidence_ids:['E1'],resolution:'supported',
  demand_resolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']}]};
 const x=await setupInbox('none',{documents},semantic,{suggestions,verifier});
 const currentSource=crypto.randomUUID(),newSource=crypto.randomUUID(),oldSource=crypto.randomUUID();
 f.rows.messages=[
  {id:currentSource,role:'visitor',content:question,created_at:'2026-10-29T08:04:00Z',metadata:{}},
  {id:crypto.randomUUID(),role:'assistant',content:newer+' has a roll-top closure.',created_at:'2026-10-29T08:03:00Z',
   metadata:{source_message_id:newSource,control_commit:'ai',response_route:'canonical_kb_direct_answer',factual_request_subject:newer}},
  {id:newSource,role:'visitor',content:newer+' features?',created_at:'2026-10-29T08:02:00Z',metadata:{}},
  {id:crypto.randomUUID(),role:'assistant',content:'A processing problem prevented an answer.',created_at:'2026-10-29T08:01:00Z',
   metadata:{source_message_id:oldSource,control_commit:'ai',response_route:'terminal_failure_recovery',generation_success:false}},
  {id:oldSource,role:'visitor',content:older+' price?',created_at:'2026-10-29T08:00:00Z',metadata:{}},
 ].map(row=>({...row,conversation_id:x.c.id,is_recalled:false}));
 const before=JSON.stringify(f.rows.messages),marker=JSON.stringify(x.c.metadata_source);
 const result=await x.send(tool,question,'conversation');
 assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.data.success,true);
 assert.equal(x.posts(),1);assert.equal(x.queries.length,1);
 const query=JSON.parse(x.queries[0]);assert.deepEqual(query.questions[0].subjects,[newer]);
 assert.deepEqual(query.questions[0].requested_facts,['price']);assert(!x.queries[0].includes(older));
 assert.equal(result.data.kb_request_contract.subject_source_message_id,newSource);
 assert.equal(result.data.kb_request_contract.query_sha256,await fixtureDigest(x.queries[0]));
 assert.equal(result.data.selected_document_id,'topic-new-price');
 if(tool==='suggest_reply'&&stale&&(JSON.stringify(result.data).includes(older)||JSON.stringify(result.data).includes('5432'))){
  // Synthetic fixture only: identify the exact leaking response path, never
  // weaken the original source-leak regression or log live customer data.
  const leaks=[];
  const walk=(value,path)=>{
   if(typeof value==='string'){if(value.includes(older)||value.includes('5432'))leaks.push(path);}
   else if(typeof value==='number'){if(value===5432)leaks.push(path);}
   else if(value&&typeof value==='object')for(const [key,child] of Object.entries(value))walk(child,path+'.'+key);
  };
  walk(result.data,'data');
  console.error('D3_SOURCE_LEAK_PATHS|'+JSON.stringify(leaks.slice(0,20)));
 }
 assert(!JSON.stringify(result.data).includes(older)&&!JSON.stringify(result.data).includes('5432'),'older source leaked into the current assistance');
 if(tool==='suggest_reply'){
  assert.equal(result.data.draft_only,true);assert.deepEqual(result.data.result.suggestions,suggestions);
  assert.deepEqual(x.modelKinds(),{semantic:1,answer:2});
 }else{
  assert.equal(result.data.result.status,'available');
  assert(result.data.result.evidence.every(item=>item.document_id==='topic-new-price'));
  assert.deepEqual(x.modelKinds(),{semantic:1,answer:0});
 }
 assert.equal(JSON.stringify(f.rows.messages),before,'assistance must not send or persist a customer/agent reply');
 assert.equal(JSON.stringify(x.c.metadata_source),marker);assert.equal(f.rpc.length,0);
});

async function task2AssistFixture(fault='none'){
 const first='訂購後一般幾時送貨？',second='偏遠地區有咩例外？',question=first+second;
 const semantic=providerWireV8({language:'zh-HK',intent:'merchant_facts',requested_facts:['delivery_period','delivery_exceptions'],
  demands:[first,second].map((quote,index)=>({question:quote,source_quote:quote,subject_refs:[],source_type:'policy',requested_facts:[index?'delivery_exceptions':'delivery_period'],constraints:{},customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}))});
 const documents=['一般訂單付款後三至五個工作天送貨。','偏遠地區需另外預約送貨時間，不適用一般時段。'].map((content,index)=>({
  document_id:'task2-assist-policy-'+index,version_id:'task2-assist-version-'+index,title:'送貨政策',source_type:'policy',document_score:.99,
  metadata:{regions:['HK'],entity_ids:[]},evidence:[{chunk_id:'task2-assist-chunk-'+index,chunk_type:'full_content',content,score:.99}]}));
 const suggestions=[{content:'已發布資料列明，一般訂單付款後三至五個工作天送貨；偏遠地區需另外預約時間，不適用一般時段。',tone_label:'Informative'}];
 const verifier={grounded:true,unsupported_claims:[],evidence_ids:['E1','E2'],resolution:'supported',
  demand_resolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1']},{demand_id:'demand-2',status:'supported',evidence_ids:['E2']}]};
 if(fault==='unavailable'){
  suggestions[0].content='目前未能確認一般送貨時間及偏遠地區安排，需要核實適用條件。';
  verifier.evidence_ids=[];verifier.resolution='partial';verifier.demand_resolutions.forEach(item=>{item.status='unavailable';item.evidence_ids=[];});
 }
 if(fault==='omitted-demand')verifier.demand_resolutions.pop();
 if(fault==='partial-inconsistent')verifier.resolution='partial';
 if(fault==='oversized-draft')suggestions[0].content='說明'.repeat(501);
 if(fault==='split-drafts'){
  suggestions[0].content='一般訂單付款後三至五個工作天送貨。';suggestions.push({content:'偏遠地區需另外預約。',tone_label:'Neutral'});
  verifier.grounded=false;verifier.unsupported_claims=['Each separate draft omits one demand.'];verifier.resolution='unsupported';
 }
 const x=await setupInbox('none',{documents},semantic,{suggestions,verifier});
 f.rows.messages=[{id:crypto.randomUUID(),conversation_id:x.c.id,role:'visitor',content:question,is_recalled:false,created_at:'2026-10-29T08:00:00Z',metadata:{}}];
 return {...x,question,suggestions};
}
for(const tool of ['knowledge_helper','suggest_reply'])test('Task2 actual agent-assist keeps complementary policy documents: '+tool,async()=>{
 const x=await task2AssistFixture();const r=await x.send(tool,x.question);assert.equal(r.status,200,JSON.stringify(r));
 assert.equal(x.posts(),1);assert.deepEqual(r.data.citations.map(item=>item.document_id),['task2-assist-policy-0','task2-assist-policy-1']);
 assert.equal(r.data.selected_document_id,null);assert.equal(r.data.reference_authority,null);assert.equal(r.data.reference_authorities.length,tool==='knowledge_helper'?4:2);
 if(tool==='knowledge_helper'){assert.equal(x.model(),1);assert.equal(r.data.answer_verified,false);assert.equal(r.data.result.evidence.length,2);}
 else{
  assert.equal(x.model(),3);assert.deepEqual(x.modelKinds(),{semantic:1,answer:2});assert.deepEqual(r.data.result.suggestions,x.suggestions);
  assert.deepEqual(r.data.unresolved_fact_fields,[]);const verifier=x.modelRequests.find(request=>JSON.stringify(request.contents).includes('proposed_claims'));assert(verifier);
  assert.equal(verifier.generationConfig.maxOutputTokens,800);assert(JSON.stringify(verifier.systemInstruction).includes('every suggestion independently'));
  const payload=JSON.parse(verifier.contents[0].parts[0].text);assert.deepEqual(JSON.parse(payload.proposed_claims).suggestions,x.suggestions);
 }
 assert.equal(f.rpc.length,0);
});
test('Task2 actual agent-assist unavailable result cannot cite a merely retrieved source',async()=>{
 const x=await task2AssistFixture('unavailable');const r=await x.send('suggest_reply',x.question);assert.equal(r.status,200,JSON.stringify(r));
 assert.equal(r.data.knowledge_grounded,false);assert.equal(r.data.selected_document_id,null);assert.equal(r.data.citation_lineage,null);
 assert.equal(r.data.reference_authority,null);assert.deepEqual(r.data.citations,[]);assert.deepEqual(r.data.unresolved_fact_fields,['demand-1','demand-2']);
});
for(const fault of ['omitted-demand','partial-inconsistent','oversized-draft','split-drafts'])test('Task2 actual agent-assist rejects incomplete coverage: '+fault,async()=>{
 const x=await task2AssistFixture(fault);const r=await x.send('suggest_reply',x.question);assert.equal(r.status,502,JSON.stringify(r));
 assert.equal(r.data.success,false);assert.equal(f.rpc.length,0);assert.equal(x.model(),fault==='oversized-draft'?2:3);
});

async function sourceFieldAssistFixture(stage='local_grounding',documentFixture=inboxProductFixture){
 const quotes=['ITEM-Q9 price?','Is ITEM-Q9 in stock?'],question=quotes.join(' ');
 const semantic=providerWireV8({language:'en',intent:'merchant_facts',topic:'ITEM-Q9',requested_facts:['price','availability'],
  demands:quotes.map((quote,index)=>({question:quote,source_quote:quote,subject_refs:['ITEM-Q9'],source_type:'product',
   requested_facts:[index?'availability':'price'],constraints:{},customer_correction:false,explicit_negations:[],
   ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}))});
 const rejected=stage==='local_grounding'
  ?'ITEM-Q9 costs CNY 9999 and is available now. Rejected draft marker.'
  :'ITEM-Q9 has price 125.0 CNY and guaranteed immediate availability. Rejected draft marker.';
 const x=await setupInbox('none',documentFixture,semantic,{suggestions:[{content:rejected,tone_label:'Informative'}],
  verifier:{grounded:false,unsupported_claims:['The source does not establish immediate availability.'],evidence_ids:[],resolution:'unsupported',demand_resolutions:[]}});
 const source=crypto.randomUUID();
 f.rows.messages=[{id:source,conversation_id:x.c.id,role:'visitor',content:question,is_recalled:false,created_at:'2026-10-29T08:00:00Z',metadata:{}}];
 return {...x,question,source,rejected};
}
for(const stage of ['local_grounding','independent_verifier'])test('Task3 Inbox source-field recovery preserves known price after '+stage,async()=>{
 const x=await sourceFieldAssistFixture(stage),before=JSON.stringify(f.rows.messages),marker=JSON.stringify(x.c.metadata_source);
 const r=await x.send('suggest_reply',x.question);
 assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.success,true);assert.equal(r.data.draft_only,true);
 assert.equal(r.data.response_route,'canonical_kb_partial_recovery');
 const expectedCode=stage==='independent_verifier'?'LLM_INVALID_OUTPUT':'LLM_GROUNDING_REJECTED';
 const expectedStage=stage==='independent_verifier'?'verifier_demand_resolution_shape':stage;
 assert.equal(r.data.source_error_code,expectedCode);assert.equal(r.data.source_rejection_stage,expectedStage);
 if(stage==='independent_verifier'){assert.equal(r.data.grounding_rejection_receipt?.stage,'demand_resolution_shape');assert.equal(r.data.grounding_rejection_receipt?.reason,'demand_count_mismatch');}
 assert.equal(r.data.knowledge_grounded,true);
 assert.equal(r.data.result.suggestions.length,1);const reply=r.data.result.suggestions[0].content;
 assert(reply.includes('ITEM-Q9')&&/CNY\s*125/u.test(reply),reply);
 assert(!/9999|Rejected draft marker|guaranteed immediate availability/u.test(reply),reply);
 assert(/unverified|未核實|未核实/u.test(reply),reply);
 assert(reply.includes('Is ITEM-Q9 in stock?')&&reply.includes('stock quantity of 0')&&
  reply.includes('not a live availability guarantee'),'stock zero must be source-recorded and live availability pending');
 assert.equal(r.data.partial_recovery.contract,'canonical-source-field-recovery-1');
 assert.equal(r.data.partial_recovery.question_resolution,'partial');
 assert.deepEqual(r.data.partial_recovery.demand_outcomes.map(item=>[item.demand_id,item.status]),[['demand-1','partial'],['demand-2','partial']]);
 assert.deepEqual(r.data.unresolved_fact_fields,['demand-1','demand-2']);assert.deepEqual(r.data.authoritative_kb_facts,[]);
 assert(r.data.recorded_kb_facts.some(item=>item.field==='price_amount'&&item.value===125));
 assert(r.data.recorded_kb_facts.some(item=>item.field==='price_currency'&&item.value==='CNY'));
 assert(r.data.recorded_kb_facts.some(item=>item.field==='stock_quantity'&&item.value===0&&item.source_field==='stock'));
 assert(!/is in stock now|available now|guaranteed immediate availability/i.test(reply),'stock snapshot became live availability');
 assert(r.data.recorded_kb_facts.every(item=>item.currentness==='unverified'&&item.source_message_id===x.source&&item.company_id===x.c.company_id&&item.tenant_id==='34'));
 assert.deepEqual(r.data.citations.map(item=>item.chunk_id),['fixture-chunk-2']);
 assert.deepEqual(r.data.citation_lineage.evidence_chunk_ids,['fixture-chunk-2']);
 assert.equal(x.posts(),1);assert.deepEqual(x.modelKinds(),{semantic:1,answer:stage==='local_grounding'?1:2},'recovery must not request another answer or verifier');
 assert.equal(JSON.stringify(f.rows.messages),before,'recovered suggestion must remain unsent');
 assert.equal(JSON.stringify(x.c.metadata_source),marker);assert.equal(f.rpc.length,0);
});
test('Task3 Inbox known stock 0 survives missing price without inventing a price or available inventory',async()=>{
 const x=await sourceFieldAssistFixture('local_grounding',{...inboxProductFixture,content:inboxProductFixture.content.replace('price: 125.0 CNY','price: unavailable')});
 const before=JSON.stringify(f.rows.messages),r=await x.send('suggest_reply',x.question);
 assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.success,true);
 assert.equal(r.data.response_route,'canonical_kb_partial_recovery');assert.equal(r.data.source_error_code,'LLM_GROUNDING_REJECTED');
 assert(r.data.draft_only===true&&r.data.knowledge_grounded===true);
 const reply=r.data.result.suggestions[0].content;
 assert(reply.includes('stock quantity of 0')&&reply.includes('not a live availability guarantee'));
 assert(!reply.includes('CNY 125')&&!reply.includes('125.0')&&!reply.includes('available now'),'missing price or live availability invented');
 assert.deepEqual(r.data.partial_recovery.demand_outcomes.map(item=>[item.demand_id,item.status]),
  [['demand-1','unavailable'],['demand-2','partial']]);
 assert.deepEqual(r.data.recorded_kb_facts.map(item=>[item.field,item.value]),[['stock_quantity',0]]);
 assert.deepEqual(r.data.unresolved_fact_fields,['demand-1','demand-2']);
 assert.equal(x.posts(),1);assert.deepEqual(x.modelKinds(),{semantic:1,answer:1});
 assert.equal(JSON.stringify(f.rows.messages),before);assert.equal(f.rpc.length,0);
});
test('Task3 Inbox missing both price and stock remains rejected, not a fabricated partial recovery',async()=>{
 const missing={...inboxProductFixture,content:inboxProductFixture.content.replace('price: 125.0 CNY','price: unavailable').replace('stock: 0','stock: unknown')};
 const x=await sourceFieldAssistFixture('local_grounding',missing);
 const before=JSON.stringify(f.rows.messages),r=await x.send('suggest_reply',x.question);
 assert.equal(r.status,502,JSON.stringify(r));assert.equal(r.data.failure.code,'LLM_GROUNDING_REJECTED');
 assert(!r.data.result&&!r.data.partial_recovery&&!r.data.recorded_kb_facts);
 assert.equal(x.posts(),1);assert.deepEqual(x.modelKinds(),{semantic:1,answer:1});
 assert.equal(JSON.stringify(f.rows.messages),before);assert.equal(f.rpc.length,0);
});
for(const tool of ['knowledge_helper','policy'])test('Task3 Inbox source-field recovery preserves '+tool+' semantics',async()=>{
 const x=await sourceFieldAssistFixture(),before=JSON.stringify(f.rows.messages),r=await x.send(tool,x.question);
 assert.equal(r.status,200,JSON.stringify(r));assert(!r.data.partial_recovery);assert(!r.data.result.suggestions);
 if(tool==='knowledge_helper'){
  assert.equal(r.data.result.status,'available');assert.equal(r.data.answer_verified,false);
  assert(r.data.result.evidence.some(item=>item.content.includes('price: 125.0 CNY')));
  assert.deepEqual(x.modelKinds(),{semantic:1,answer:0});
 }else{
  assert.equal(r.data.result.status,'insufficient_evidence');assert.equal(r.data.knowledge_grounded,false);
  assert.deepEqual(x.modelKinds(),{semantic:0,answer:0});
 }
 assert.equal(x.posts(),1);assert.equal(JSON.stringify(f.rows.messages),before);assert.equal(f.rpc.length,0);
});

for(const fault of ['none','default-denied','opt-in-false','assist-disabled','policy-authority','arbitrary-evaluation','wrong-slot','wrong-schema','missing-schema','wrong-system','wrong-purpose','attempt-two','oversized-output','prepare-hook','missing-source','wrong-source','foreign-source','recalled-source','assistant-source','source-time-drift','source-content-changed','replay','new-operation-replay','grant-revoked','grant-revoked-during-source-read','membership-revoked-during-source-read'])test('Inbox semantic context has separate opt-in and never grants answer grounding: '+fault,async()=>{
 const x=await setupInbox('none',{},providerWireV8({demands:[]}));
 const grant=JSON.parse(f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION);
 if(fault==='default-denied')delete grant.bindings[0].allow_semantic_context;
 if(fault==='opt-in-false')grant.bindings[0].allow_semantic_context=false;
 if(fault==='assist-disabled')grant.bindings[0].allow_assist=false;
 f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify(grant);
 const authority=await authenticatedInboxAuthority(f.db,f.user.id,x.c.company_id,x.c.id,fault==='policy-authority'?'policy':'knowledge');
 if(fault==='grant-revoked')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;
 const source={id:crypto.randomUUID(),conversation_id:x.c.id,role:'visitor',content:'幾錢？',is_recalled:false,created_at:'2026-10-29T08:02:00Z',metadata:{}};
 f.rows.messages=[source];
 if(fault==='foreign-source')source.conversation_id=crypto.randomUUID();
 if(fault==='recalled-source')source.is_recalled=true;
 if(fault==='assistant-source')source.role='assistant';
 if(['grant-revoked-during-source-read','membership-revoked-during-source-read'].includes(fault)){
  const from=f.db.from;f.db.from=function(table){const query=from.call(this,table);if(table==='messages'){const then=query.then;query.then=(resolve,reject)=>then.call(query,result=>{if(fault==='grant-revoked-during-source-read')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;else f.rows.company_membership[0].is_active=false;return resolve(result);},reject);}return query;};
 }
 const request={systemInstruction:{parts:[{text:COMMERCE_SEMANTIC_SYSTEM_PROMPT}]},contents:[{role:'user',parts:[{text:'Latest customer turn: 幾錢？'}]}],
  generationConfig:buildVertexGenerationConfig(4096,true,COMMERCE_SEMANTIC_PROVIDER_SCHEMA,0,'gemini-2.5-flash')};
 if(fault==='wrong-system')request.systemInstruction.parts[0].text='Answer the customer using invented merchant facts.';
 if(fault==='wrong-schema')request.generationConfig.responseSchema={type:'OBJECT',properties:{context_encoding:{type:'STRING',enum:['semantic_values_v5']}}};
 if(fault==='missing-schema'||fault==='arbitrary-evaluation')delete request.generationConfig.responseSchema;
 if(fault==='oversized-output')request.generationConfig.maxOutputTokens=4097;
 const payload=JSON.stringify(request);
 const meta={companyId:x.c.company_id,conversationId:x.c.id,operationId:`agent-assist:semantic:${x.c.id}:${crypto.randomUUID()}`,legacyAuthority:authority,
  provider:'vertex',purpose:fault==='wrong-purpose'?'assist':'evaluation',slot:fault==='wrong-slot'?'agent-assist-suggest_reply':fault==='arbitrary-evaluation'?'grounding-verifier':'commerce-semantic-interpreter',attempt:fault==='attempt-two'?2:1,request:payload,
  semanticSource:{messageId:source.id,createdAt:source.created_at,contentSha256:await fixtureDigest(source.content)}};
 if(fault==='missing-source')delete meta.semanticSource;
 if(fault==='wrong-source')meta.semanticSource.messageId=crypto.randomUUID();
 if(fault==='source-time-drift')meta.semanticSource.createdAt='2026-10-29T08:03:00Z';
 if(fault==='source-content-changed')source.content='同一訊息識別碼下已經更改的客戶原文';
 let semanticPosts=0,prepares=0;const upstream=async()=>{semanticPosts++;return Response.json({});};
 const dispatch=patch=>accountedModelFetch(f.db,{...meta,...patch},f.url,{method:'POST',body:payload},upstream,undefined,fault==='prepare-hook'?async()=>{prepares++;return {};}:undefined);
 if(['none','replay','new-operation-replay'].includes(fault)){
  await dispatch();assert.equal(semanticPosts,1);
  if(fault!=='none')await assert.rejects(()=>dispatch(fault==='new-operation-replay'?{operationId:`agent-assist:semantic:${x.c.id}:${crypto.randomUUID()}`}:{ }));
  // Understanding the question never creates evidence for a merchant answer.
  await assert.rejects(()=>accountedModelFetch(f.db,{...meta,operationId:`answer:${crypto.randomUUID()}`,purpose:'assist',slot:'agent-assist-suggest_reply',request:body},f.url,{method:'POST',body},upstream),error=>error.code==='INBOX_PAID_SCOPE_DENIED');
  assert.equal(semanticPosts,1);
 }else{
  await assert.rejects(()=>dispatch(),error=>error.code===(fault==='membership-revoked-during-source-read'?'INBOX_AUTHORITY_DENIED':'INBOX_PAID_SCOPE_DENIED'));assert.equal(semanticPosts,0);
 }
 assert.equal(x.posts(),0,'semantic admission must not fabricate a KB receipt');
 assert.equal(x.model(),0);assert.equal(prepares,0);assert.equal(f.rpc.length,0);
});
for(const fault of ['none','role-revoked','membership-revoked','channel-revoked','forged','foreign-conversation','operation'])test('opaque Inbox context rechecks revocation and cannot be serialized/spoofed: '+fault,async()=>{
 const x=await setupInbox();const token=await authenticatedInboxAuthority(f.db,f.user.id,x.c.company_id,x.c.id,'knowledge');
 if(fault==='role-revoked')f.rows.user_roles=[];
 if(fault==='membership-revoked')f.rows.company_membership[0].is_active=false;
 if(fault==='channel-revoked')f.rows.channel_config[0].is_active=false;
 if(fault==='operation'){const g=JSON.parse(f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION);g.bindings[0].operations=['policy'];f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify(g);}
 const meta={...x.meta,legacyAuthority:fault==='forged'?JSON.parse(JSON.stringify(token)):token,conversationId:fault==='foreign-conversation'?crypto.randomUUID():x.c.id};let error;
 try {await accountedModelFetch(f.db,meta,x.endpoint,{method:'POST',body:x.request},x.upstream,undefined,x.prepare);}catch(e){error=e;}
 if(fault==='none'){assert.equal(error,undefined);assert.equal(x.posts(),1);}else {assert(error);assert.equal(x.posts(),0);}
});

for(const fault of ['none','missing','duplicate','runtime','config','expired','signature','revoked'])test('standing permission consumes independently renewable signed evidence: '+fault,async()=>{
 const x=await setupInbox(fault==='expired'||fault==='signature'?fault:'none');
 const original=JSON.parse(f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION),b=original.bindings[0];
 const keys=['remote_mode','remote_runtime_sha256','deployment_evidence_sha256','embedding_config_sha256','lineage_evidence_sha256','attestation_payload','attestation_signature'];
 const record=Object.fromEntries(keys.map(k=>[k,b[k]]));record.reference_id='frankie-tenant34-query-embedding';
 for(const k of ['deployment_evidence_sha256','lineage_evidence_sha256','attestation_payload','attestation_signature'])delete b[k];
 b.evidence_reference=record.reference_id;
 f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify(original);
 if(fault==='runtime')record.remote_runtime_sha256='b'.repeat(64);
 if(fault==='config')record.embedding_config_sha256='c'.repeat(64);
 if(fault!=='missing')f.env.KB_QUERY_EMBEDDING_EVIDENCE_JSON=JSON.stringify({version:1,records:fault==='duplicate'?[record,record]:[record]});
 if(fault==='revoked')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;
 const unchanged=f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION,r=await x.send('knowledge');
 if(fault==='none'){assert.equal(r.status,200,JSON.stringify(r));assert(r.data.results.length);assert.equal(f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION,unchanged);}
 else {assert(r.status>=400,JSON.stringify(r));assert.equal(x.posts(),0);}
});
test('same opaque Inbox operation concurrent duplicate has at most one dispatch; unknown stays consumed in this isolate',async()=>{
 const x=await setupInbox();const token=await authenticatedInboxAuthority(f.db,f.user.id,x.c.company_id,x.c.id,'knowledge');const meta={...x.meta,legacyAuthority:token};
 const run=()=>accountedModelFetch(f.db,meta,x.endpoint,{method:'POST',body:x.request},x.upstream,undefined,x.prepare);
 const r=await Promise.allSettled([run(),run()]);assert.equal(r.filter(r=>r.status==='fulfilled').length,1);assert.equal(r.filter(r=>r.status==='rejected'&&r.reason.code==='INBOX_REPLAY_DENIED').length,1);assert.equal(x.posts(),1);await assert.rejects(run(),e=>e.code==='INBOX_REPLAY_DENIED');assert.equal(x.posts(),1);
});
test('Policy conversation and draft checks pass their distinct submitted input to the governed model',async()=>{
 const x=await setupInbox();for(const text of ['CONVERSATION INPUT: Please check these statements.','DRAFT INPUT: Please check this reply.']){const r=await x.send('policy',text);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.result.status,'warning');assert(x.prompts.some(p=>p.includes(text)));}
 assert.equal(x.posts(),2);assert.equal(f.rows.messages.filter(m=>m.role==='assistant').length,1,'no Inbox result sent to visitor');
});
test('omitting conversation cannot turn a manual Inbox request into legacy paid dispatch',async()=>{
 const x=await setupInbox();const r=await knowledgeHandler(new Request('https://isolated.invalid',{method:'POST',headers:{Authorization:'Bearer isolated',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},body:JSON.stringify({query:'published subscription policy'})}));
 assert.equal(r.status,403,await r.clone().text());assert.equal((await r.json()).failure.code,'INBOX_CONVERSATION_REQUIRED');assert.equal(x.posts(),0);
});
test('Preview B-O and policy grant cannot fund a different authenticated staff tool',async()=>{
 const x=await setupInbox();const r=await policyHandler(new Request('https://isolated.invalid',{method:'POST',headers:{Authorization:'Bearer isolated',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},body:JSON.stringify({tool_type:'grammar',conversation_id:x.c.id,content:'Please check this text.'})}));
 assert.equal(r.status,502);assert.equal(x.posts(),0);assert.equal(x.model(),0);
});
test('unknown Inbox network outcome cannot be replayed with the same opaque operation',async()=>{
 const x=await setupInbox();const token=await authenticatedInboxAuthority(f.db,f.user.id,x.c.company_id,x.c.id,'knowledge');const meta={...x.meta,legacyAuthority:token};let calls=0;
 const run=()=>accountedModelFetch(f.db,meta,x.endpoint,{method:'POST',body:x.request},async()=>{calls++;throw new TypeError('isolated unknown delivery');},undefined,x.prepare);
 await assert.rejects(run(),/isolated unknown delivery/);await assert.rejects(run(),e=>e.code==='INBOX_REPLAY_DENIED');assert.equal(calls,1);
});
test('assigned independent Agent can obtain only its own policy context; original owner markers are preserved',async()=>{
 const x=await setupInbox();const staff=crypto.randomUUID(),profile=crypto.randomUUID();f.rows.company_membership.push({user_id:staff,company_id:x.c.company_id,role:'agent',is_active:true});f.rows.agent_profile.push({id:profile,user_id:staff,status:'active',role:'agent'});x.c.assigned_agent_id=profile;x.c.status='pending';
 const token=await authenticatedInboxAuthority(f.db,staff,x.c.company_id,x.c.id,'policy');assert.equal(await trustedDispatchScope(f.db,x.c.company_id,x.c.id,token),'authenticated_inbox');assert.equal(x.c.metadata_source.owner_user_id,f.user.id);assert.equal(x.c.status,'pending');
 x.c.assigned_agent_id=crypto.randomUUID();await assert.rejects(trustedDispatchScope(f.db,x.c.company_id,x.c.id,token),e=>e.code==='INBOX_AUTHORITY_DENIED');assert.equal(x.posts(),0);
});

test('server jurisdiction unspecified cannot invent a specification topic; real specs still require grounded evidence',()=>{
 for(const text of ['Please check this policy.\nJurisdiction: unspecified','請檢查這份政策。\nJurisdiction: unspecified','请检查这份政策。\nJurisdiction: unspecified'])assert(!deriveCurrentGroundingTarget(text).topic_ids.includes('specification'));
 for(const text of ['What are the specs?','Show the specification.','請提供規格','请提供规格'])assert(deriveCurrentGroundingTarget(text).topic_ids.includes('specification'));
});

test('Policy profile revocation denies an already minted context without requiring a global role row',async()=>{
 const x=await setupInbox();f.rows.user_roles=[];const token=await authenticatedInboxAuthority(f.db,f.user.id,x.c.company_id,x.c.id,'policy');assert.equal(await trustedDispatchScope(f.db,x.c.company_id,x.c.id,token),'authenticated_inbox');f.rows.agent_profile[0].status='inactive';await assert.rejects(trustedDispatchScope(f.db,x.c.company_id,x.c.id,token),e=>e.code==='INBOX_AUTHORITY_DENIED');assert.equal(x.posts(),0);
});

test('evidence expiring during the final asynchronous role recheck denies before Inbox paid I/O',async()=>{
 const x=await setupInbox();const token=await authenticatedInboxAuthority(f.db,f.user.id,x.c.company_id,x.c.id,'knowledge');const meta={...x.meta,legacyAuthority:token};const originalNow=Date.now,from=f.db.from;let prepared=false;
 f.db.from=function(table){if(prepared&&table==='channel_config')Date.now=()=>originalNow()+600000;return from.call(this,table);};
 try{await assert.rejects(accountedModelFetch(f.db,meta,x.endpoint,{method:'POST',body:x.request},x.upstream,undefined,async(mode,permit)=>{const h=await x.prepare(mode,permit);prepared=true;return h;}),e=>e.code==='UAT_REMOTE_BOUND_UNVERIFIED');assert.equal(x.posts(),0);}finally{Date.now=originalNow;}
});

// Revised contract proposal: actual handler + dynamic authenticated Singapore
// metadata adapters. Isolated only; zero live model/KB calls and no Hosted PASS.
async function liveMetadataFixture(fault='none') {
 const x=await embeddingFixture();let sequence=1,posts=0,gets=0,docReads=0;
 const mode='query_embedding_live_metadata_v1',reference_id='frankie-live-metadata';
 const original=JSON.parse(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION).bindings[0];
 const binding=Object.fromEntries(['actor_id','company_id','channel_id','tenant_id','endpoint','provider','purpose'].map(k=>[k,original[k]]));
 Object.assign(binding,{remote_mode:mode,allow_remote_embedding:true,evidence_reference:reference_id});
 f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify({version:fault==='old-grant'?2:3,bindings:[binding]});
 f.env.KB_QUERY_EMBEDDING_EVIDENCE_JSON=JSON.stringify({version:2,records:[{reference_id,remote_mode:mode,metadata_tenant_id:'fixture-remote-tenant',metadata_api_contract:'singapore_entities_bearer_v1',accepted_remote_risk:fault==='no-risk-approval'?'not-approved':'unattested_runtime_cost_and_publication_race_v1',max_query_bytes:2048}]});
 f.env.KB_RAG_TENANT_TOKENS_JSON=JSON.stringify({'34':fault==='reuse-api-key'?x.secret:'isolated-existing-metadata-bearer'});
 if(fault==='no-bearer')delete f.env.KB_RAG_TENANT_TOKENS_JSON;
 if(fault==='human-control')x.c.status='pending';
 if(fault==='synthetic'){x.c.metadata_source.source='c3_uat_widget';x.c.metadata_source.synthetic=true;}
 if(fault==='cross-company')x.meta.companyId=ORIGINAL_PREVIEW_ACCOUNTS[1].company;
 if(fault==='foreign-actor'){const g=JSON.parse(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION);g.bindings[0].actor_id=crypto.randomUUID();f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify(g);}
 const doc=()=>({id:'dynamic-doc-'+sequence,company_id:34,tenant_id:'fixture-remote-tenant',name:'Current service policy',source_type:'policy',status:'published',available_to_live_console:true,production_vector_status:'indexed',active_version_id:'dynamic-version-'+sequence,content_hash:null});
 const content='Current subscription pause and service policy '+sequence;
 const hash=await fixtureDigest(content);
 const row=()=>({...doc(),content_hash:hash});
 const up=async(url,init)=>{
  const headers=new Headers(init.headers);assert.equal(init.redirect,'error');
  if(init.method==='POST'){
   posts++;assert.equal(String(url),x.endpoint);assert.equal(headers.get('x-api-key'),x.secret);assert.equal(headers.has('authorization'),false);
   if(fault==='revoke-after-dispatch')delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;
   if(fault==='no-match')return Response.json({success:true,context_found:false,selected_documents:[]});
   const hit={document_id:row().id,title:row().name,source_type:'policy',document_score:0.99,evidence:[{chunk_id:'dynamic-chunk-'+sequence,chunk_type:'full_content',content,score:0.99}]};
   if(fault==='payload-version')hit.version_id='other-version';
   if(fault==='wrong-content')hit.evidence[0].content='Unverified policy';
   if(fault==='duplicate-chunk')hit.evidence.push({...hit.evidence[0]});
   return Response.json({success:true,context_found:true,selected_documents:[hit],llm_context:{combined_text:'NEVER TRUST THIS'}});
  }
  gets++;assert.equal(init.method,'GET');assert.equal(headers.get('authorization'),'Bearer isolated-existing-metadata-bearer');assert.equal(headers.has('x-api-key'),false);assert.equal(headers.has('x-service-role-secret'),false);
  const u=new URL(url);assert.equal(u.origin,'https://py.ebixmall.com');assert(u.pathname.startsWith('/py-knowledge-base/api/entities/'));
  if(fault==='metadata-unauthorized')return Response.json({}, {status:403});
  if(fault==='revoke-preflight')delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;
  if(fault==='rotate-rag-key')f.env.KB_SINGAPORE_TENANT_API_KEYS_JSON=JSON.stringify({'34':'rotated'});
  if(fault==='rotate-bearer')f.env.KB_RAG_TENANT_TOKENS_JSON=JSON.stringify({'34':'rotated'});
  if(fault==='rotate-evidence')f.env.KB_QUERY_EMBEDDING_EVIDENCE_JSON='null';
  if(u.search&&!u.searchParams.has('q')){const d=row();if(fault==='preflight-foreign')d.company_id=35;return Response.json([d]);}
  let value;
  if(u.pathname.endsWith('/KBDocument')){
   docReads++;value=row();if(fault==='unpublished')value.status='draft';if(fault==='publication-race'&&docReads>1)value.active_version_id='changed-version';
  }else if(u.pathname.endsWith('/KBDocumentVersion')){
   value={id:row().active_version_id,document_id:row().id,company_id:34,tenant_id:'fixture-remote-tenant',content_hash:hash,raw_content_snapshot:content,review_status:'approved',vector_status:'generated'};
   if(fault==='unknown-version')delete value.id;
   if(fault==='python-published-shape'){value.review_status='pending';value.vector_status='not_generated';value.raw_content_snapshot=' \n'+content+'\u0085';}
   if(fault==='rejected-version')value.review_status='rejected';
   if(fault==='stale-hash')value.raw_content_snapshot='Stale source';
  }else{
   value={id:'dynamic-chunk-'+sequence,document_id:row().id,version_id:row().active_version_id,company_id:34,tenant_id:'fixture-remote-tenant',chunk_type:'full_content',chunk_text:content,environment:'production',status:'active',embedding_status:'generated',embedding_dimensions:768,embedding_vector:{values:Array(768).fill(0.1)}};
   if(fault==='stale-chunk-version')value.version_id='old';if(fault==='foreign-chunk')value.company_id=35;
   if(fault==='python-published-shape')value.chunk_text='\u0085'+content+' \n';
   if(fault==='bad-vector-shape')value.embedding_vector={values:[1]};
   if(fault==='wrong-metadata-tenant')value.tenant_id='foreign';if(fault==='staging-chunk')value.environment='staging';
  }
  return Response.json([value]);
 };
 return {...x,binding,up,posts:()=>posts,gets:()=>gets,next:()=>{sequence++;docReads=0;},prepare:async(mode,permit)=>await prepareRemoteRetrieval(x.c.company_id,'34',x.secret,x.endpoint,up,undefined,'kb',x.request,mode,permit)};
}
for(const fault of ['none','no-match','old-grant','no-risk-approval','reuse-api-key','metadata-unauthorized','preflight-foreign','revoke-preflight','rotate-rag-key','rotate-bearer','rotate-evidence','revoke-after-dispatch','payload-version','wrong-content','duplicate-chunk','unpublished','publication-race','unknown-version','stale-hash','stale-chunk-version','foreign-chunk','wrong-metadata-tenant','staging-chunk','no-bearer','human-control','synthetic','cross-company','foreign-actor','python-published-shape','rejected-version','bad-vector-shape'])test('dynamic Singapore metadata/full admission contract: '+fault,async()=>{
 const x=await liveMetadataFixture(fault);
 const action=()=>accountedModelFetch(f.db,x.meta,x.endpoint,{method:'POST',body:x.request,headers:{'x-api-key':x.secret}},x.up,undefined,x.prepare);
 if(['none','no-match','python-published-shape'].includes(fault)){
  const r=await action(),v=await r.json();assert.equal(v.context_found,fault!=='no-match');assert.equal(x.posts(),1);if(fault!=='no-match'){assert.equal(v.selected_documents[0].authority.version_id,'dynamic-version-1');assert.equal(v.llm_context,undefined);assert(x.gets()>=5);}
 }else{await assert.rejects(action,e=>e.code && e.code!=='KB_NO_MATCH');if(['old-grant','no-risk-approval','reuse-api-key','metadata-unauthorized','preflight-foreign','revoke-preflight','rotate-rag-key','rotate-bearer','rotate-evidence','no-bearer','human-control','synthetic','cross-company','foreign-actor'].includes(fault))assert.equal(x.posts(),0);}
});
test('dynamic metadata supports newly published documents beyond a fixed ten-document snapshot',async()=>{
 const x=await liveMetadataFixture();
 for(let n=1;n<=12;n++){const r=await accountedModelFetch(f.db,{...x.meta,operationId:'dynamic:'+crypto.randomUUID()},x.endpoint,{method:'POST',body:x.request,headers:{'x-api-key':x.secret}},x.up,undefined,x.prepare);const v=await r.json();assert.equal(v.selected_documents[0].authority.version_id,'dynamic-version-'+n);x.next();}
 assert.equal(x.posts(),12);
});
test('dynamic metadata canonical fetchKBRag preserves grounded version/source and safe failure classification',async()=>{
 const x=await liveMetadataFixture();globalThis.__c3KbClient=()=>f.db;globalThis.fetch=x.up;
 try{const scope=await resolveTenantScope(x.c.id,undefined,x.c.company_id);const r=await fetchKBRag({query:'Please explain the current subscription policy',top_k:3},scope.scope,resolveKBEndpoint(),{uatContext:{conversationId:x.c.id,operationId:'dynamic-parser:'+crypto.randomUUID()}});assert.equal(r.success,true,JSON.stringify(r));assert.equal(r.documents[0].authority.version,'dynamic-version-1');assert.equal(r.documents[0].chunks[0].content.includes('subscription'),true);}finally{globalThis.fetch=realFetch;}
});
async function dynamicInboxFixture(fault='none'){
 const x=await liveMetadataFixture(fault);f.env.SUPABASE_SERVICE_ROLE_KEY=f.env.SUPABASE_SECRET_KEY;f.env.LLM_MODEL_ASSIST='gemini-2.5-flash';f.env.GOOGLE_SERVICE_ACCOUNT_JSON='{}';
 f.rows.user_roles=[{user_id:f.user.id,role:'admin'}];f.rows.agent_profile=[{id:crypto.randomUUID(),user_id:f.user.id,role:'admin',status:'active',display_name:'Isolated actor'}];f.rows.upstream_call_log=[];
 f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify({version:2,bindings:[{...x.binding,operations:['knowledge','policy'],allow_assist:true}]});
 if(fault==='inbox-revoked')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;
 if(fault==='agent-revoked')f.rows.agent_profile[0].status='inactive';
 const from=f.db.from;f.db.from=function(table){const q=from.call(this,table);q.in=()=>q;q.not=()=>q;return q;};f.db.auth={getUser:async()=>({data:{user:f.user},error:null})};globalThis.__c3InboxClient=()=>f.db;
 let models=0;const prompts=[];
 globalThis.fetch=async(url,init)=>{
  if(String(url)!==f.url)return await x.up(url,init);
  models++;const b=JSON.parse(init.body);const prompt=b.contents.flatMap(c=>c.parts.map(p=>p.text??'')).join('');prompts.push(prompt);
  const answer=prompt.includes('proposed_claims')?{grounded:!f.rejectAssistClaims,unsupported_claims:f.rejectAssistClaims?['unsupported fixture claim']:[],evidence_ids:['E1'],resolution:f.rejectAssistClaims?'unsupported':'supported'}:prompt.includes('Customer message:')?{suggestions:[{content:directorOriginalRag.selected_documents[0].evidence[0].content,tone_label:'Informative'}]}:prompt.includes('Text to check:')?{status:'warning',summary:'Isolated grounded assessment',issues:[{excerpt:'subscription',policy_label:'Evidence 1',severity:'warning'}]}:{queries:[]};
  return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(answer)}]}}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:20}});
 };
 const send=async(kind)=>{
  const body=kind==='knowledge'?{query:'current service policy',top_k:3,conversation_id:x.c.id}:{tool_type:'check_policy',conversation_id:x.c.id,content:kind==='draft'?'DRAFT UNIQUE: Please pause my subscription.':'CONVERSATION UNIQUE: Please pause my subscription.',context_mode:kind==='draft'?'draft':'conversation'};
  const response=await(kind==='knowledge'?knowledgeHandler:policyHandler)(new Request('https://isolated.invalid',{method:'POST',headers:{Authorization:'Bearer isolated',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},body:JSON.stringify(body)}));return {status:response.status,data:await response.json()};
 };
 return {...x,send,models:()=>models,prompts};
}
for(const kind of ['knowledge','conversation','draft'])for(const fault of ['none','no-match','metadata-unauthorized','wrong-content','inbox-revoked','agent-revoked'])test('actual dynamic metadata Inbox '+kind+': '+fault,async()=>{
 const x=await dynamicInboxFixture(fault);try{
  const r=await x.send(kind);
  if(fault==='none'){assert.equal(r.status,200,JSON.stringify(r));if(kind==='knowledge'){assert.equal(r.data.results?.[0]?.document_id,'dynamic-doc-1',JSON.stringify(r));assert.equal(r.data.results?.[0]?.content.includes('subscription'),true);}else{assert.equal(r.data.result.status,'warning');assert(x.prompts.some(p=>p.includes(kind==='draft'?'DRAFT UNIQUE':'CONVERSATION UNIQUE')));}}
  else if(fault==='no-match'){assert.equal(r.status,200,JSON.stringify(r));if(kind!=='knowledge'){assert.equal(r.data.result.status,'insufficient_evidence');assert.equal(x.models(),0);}}
  else if(fault==='agent-revoked'&&kind==='knowledge'){assert.equal(r.status,200,JSON.stringify(r));}
  else{assert(r.status>=400,JSON.stringify(r));assert.notEqual(r.data.result?.status,'compliant');assert.notEqual(r.data.failure?.code,'KB_NO_MATCH');}
 }finally{globalThis.fetch=realFetch;}
});
test('renewable signed evidence remains compatible inside revised mixed evidence settings',async()=>{
 const x=await embeddingFixture();const g=JSON.parse(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION),b=g.bindings[0];
 const keys=['remote_mode','remote_runtime_sha256','deployment_evidence_sha256','embedding_config_sha256','lineage_evidence_sha256','attestation_payload','attestation_signature'];
 const record=Object.fromEntries(keys.map(k=>[k,b[k]]));record.reference_id='existing-attestation';
 for(const k of ['deployment_evidence_sha256','lineage_evidence_sha256','attestation_payload','attestation_signature'])delete b[k];b.evidence_reference='existing-attestation';
 f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify(g);f.env.KB_QUERY_EMBEDDING_EVIDENCE_JSON=JSON.stringify({version:2,records:[record,{reference_id:'unrelated-preserved-record'}]});
 const r=await accountedModelFetch(f.db,x.meta,x.endpoint,{method:'POST',body:x.request},x.upstream,undefined,x.prepare);assert.equal(r.status,200);assert.equal(x.posts(),1);
});
test('dynamic permission does not consume, drop or rewrite unrelated standing bindings',async()=>{
 const x=await liveMetadataFixture();const g=JSON.parse(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION),other={...x.binding,actor_id:crypto.randomUUID(),company_id:crypto.randomUUID()};g.bindings.push(other);f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify(g);const before=f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;
 const r=await accountedModelFetch(f.db,x.meta,x.endpoint,{method:'POST',body:x.request,headers:{'x-api-key':x.secret}},x.up,undefined,x.prepare);assert.equal(r.status,200);assert.equal(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION,before);assert.deepEqual(JSON.parse(before).bindings[1],other);
});

async function ragApiFixture(fault='none'){
 const x=await embeddingFixture(),base=JSON.parse(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION).bindings[0];
 const binding=Object.fromEntries(['actor_id','company_id','channel_id','tenant_id','endpoint','provider','purpose'].map(k=>[k,base[k]]));
 Object.assign(binding,{remote_mode:'query_embedding_rag_authority_v1',allow_remote_embedding:true,rag_api_contract:'singapore_rag_published_v1',accepted_remote_risk:'authenticated_rag_authority_no_independent_metadata_v1'});
 f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify({version:fault==='old-grant'?3:4,bindings:[binding]});
 delete f.env.KB_RAG_TENANT_TOKENS_JSON;delete f.env.KB_QUERY_EMBEDDING_EVIDENCE_JSON;
 if(fault==='grant-absent')delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;
 if(fault==='risk-not-approved'){const g=JSON.parse(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION);g.bindings[0].accepted_remote_risk='not-approved';f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify(g);}
 if(fault==='human-control')x.c.status='pending';
 if(fault==='foreign-actor')x.c.metadata_source.owner_user_id=crypto.randomUUID();
 if(fault==='synthetic'){x.c.metadata_source.source='c3_uat_widget';x.c.metadata_source.synthetic=true;}
 let posts=0;const requests=[];
 const up=async(url,init)=>{
  requests.push({url:String(url),method:init.method,query:JSON.parse(init.body).query});assert.equal(String(url),x.endpoint);assert.equal(init.method,'POST');assert.equal(init.redirect,'error');
  const h=new Headers(init.headers);assert.equal(h.get('x-api-key'),x.secret);assert(!h.has('authorization'));assert(!h.has('x-service-role-secret'));posts++;
  if(fault==='http-denied')return Response.json({success:false},{status:403});
  if(fault==='tool-failure')return Response.json({success:false},{status:502});
  if(fault==='invalid-json')return new Response('not JSON');
  if(fault==='revoked')delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;
  if(fault==='rotate-key')f.env.KB_SINGAPORE_TENANT_API_KEYS_JSON=JSON.stringify({'34':'rotated'});
  if(fault==='remap')f.env.KB_SINGAPORE_TENANT_MAP_JSON=JSON.stringify({[x.c.company_id]:'35'});
  const content='Published service subscription: you may request a pause; eligibility requires review.';
  const part={document_id:'api-doc-'+posts,chunk_id:'api-chunk-'+posts,version_id:'api-version-'+posts,chunk_type:'full_content',content,score:0.99,content_sha256:await fixtureDigest(content)};
  const doc={document_id:part.document_id,title:'Current service policy',source_type:'policy',document_score:0.99,evidence:[part],authority:{tenant_id:'34',version_id:part.version_id,content_sha256:await fixtureDigest('Full current policy source'),publication_state:'published',currentness:'current'}};
  const data={success:true,company_id:34,authority_contract:'singapore_rag_published_v1',context_found:true,selected_documents:[doc],llm_context:{combined_text:'UNTRUSTED answer; never use as customer input'}};
  if(fault==='no-match'){data.context_found=false;data.selected_documents=[];}
  if(fault==='original-unversioned-response'){delete data.authority_contract;delete data.company_id;delete doc.authority;delete part.document_id;delete part.version_id;delete part.content_sha256;}
  if(fault==='missing-version')delete doc.authority.version_id;
  if(fault==='missing-currentness')delete doc.authority.currentness;
  if(fault==='draft')doc.authority.publication_state='draft';
  if(fault==='superseded')doc.authority.currentness='superseded';
  if(fault==='foreign-response')data.company_id=35;
  if(fault==='foreign-document')doc.authority.tenant_id='35';
  if(fault==='foreign-chunk')part.document_id='other-document';
  if(fault==='stale-chunk')part.version_id='old-version';
  if(fault==='tampered-content')part.content='Unsupported refund promise';
  if(fault==='duplicate-chunk')doc.evidence.push({...part});
  if(fault==='metadata-conflict')doc.metadata={currentness:'historical'};
  return Response.json(data);
 };
 return {...x,binding,up,posts:()=>posts,requests,prepare:async(mode,permit)=>prepareRemoteRetrieval(x.c.company_id,'34',x.secret,x.endpoint,up,undefined,'kb',x.request,mode,permit)};
}
test('server retrieval labels cannot become cross-line commerce entity identifiers',()=>{
 for(const input of ['pause subscription\nCanonical customer context: business','請暫停訂閱\nCanonical customer context: business','pause subscription\r\nJurisdiction: unspecified']){
  const t=deriveCurrentGroundingTarget(input);assert(!t.entity_ids.some(id=>/canonical|jurisdiction/i.test(id)),JSON.stringify(t));
 }
 for(const input of ['subscription ID SUB-123','order # ORD-456','訂閱編號 SUB-123'])assert(deriveCurrentGroundingTarget(input).entity_ids.some(id=>/123|456/.test(id)),input);
});
for(const fault of ['none','no-match','old-grant','grant-absent','risk-not-approved','human-control','foreign-actor','synthetic','http-denied','tool-failure','invalid-json','revoked','rotate-key','remap','original-unversioned-response','missing-version','missing-currentness','draft','superseded','foreign-response','foreign-document','foreign-chunk','stale-chunk','tampered-content','duplicate-chunk','metadata-conflict'])test('original RAG API authority / complete paid boundary: '+fault,async()=>{
 const x=await ragApiFixture(fault);const action=()=>accountedModelFetch(f.db,x.meta,x.endpoint,{method:'POST',body:x.request,headers:{'x-api-key':x.secret}},x.up,undefined,x.prepare);
 if(['none','no-match','http-denied','tool-failure'].includes(fault)){
  const r=await action();assert.equal(r.status,fault==='http-denied'?403:fault==='tool-failure'?502:200);if(r.ok){const v=await r.json();assert.equal(v.context_found,fault!=='no-match');assert.equal(v.llm_context,undefined);if(fault==='none')assert.equal(v.selected_documents[0].authority.version_id,'api-version-1');}assert.equal(x.posts(),1);
 }else{
  await assert.rejects(action,e=>e.code && e.code!=='KB_NO_MATCH');
  if(['old-grant','grant-absent','risk-not-approved','human-control','foreign-actor','synthetic'].includes(fault))assert.equal(x.posts(),0);
 }
 assert(x.requests.every(r=>r.method==='POST'&&r.url===x.endpoint),'no metadata GET or accounting endpoint');assert.equal(f.rpc.length,0,'no new accounting backend');
});
test('native RAG adapter retains exact lineage and distinguishes no-match from missing authority',async()=>{
 for(const fault of ['none','no-match','original-unversioned-response','http-denied']){
  const x=await ragApiFixture(fault),scope=await resolveTenantScope(x.c.id,undefined,x.c.company_id);globalThis.fetch=x.up;
  try{const result=await fetchKBRag({query:'A new service subscription policy',top_k:3},scope.scope,resolveKBEndpoint(),{uatContext:{conversationId:x.c.id,operationId:crypto.randomUUID()}});
   if(fault==='none'){assert(result.success,JSON.stringify(result));assert.equal(result.documents[0].authority.version,'api-version-1');assert.equal(result.documents[0].authority.currentness,'current');}
   else if(fault==='no-match'){assert(result.success);assert.equal(result.failure.code,'KB_NO_MATCH');}
   else{assert(!result.success);assert.equal(result.failure.code,'KB_TOOL_FAILURE');}
  }finally{globalThis.fetch=realFetch;}
 }
});
async function ragApiInboxFixture(fault='none'){
 const x=await ragApiFixture(fault);f.env.SUPABASE_SERVICE_ROLE_KEY=f.env.SUPABASE_SECRET_KEY;f.env.LLM_MODEL_ASSIST='gemini-2.5-flash';f.env.GOOGLE_SERVICE_ACCOUNT_JSON='{}';
 f.rows.user_roles=[{user_id:f.user.id,role:'admin'}];f.rows.agent_profile=[{id:crypto.randomUUID(),user_id:f.user.id,role:'admin',status:'active'}];f.rows.upstream_call_log=[];
 f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify({version:3,bindings:[{...x.binding,operations:['knowledge','policy'],allow_assist:true}]});
 if(fault==='inbox-grant-absent')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;
 if(fault==='role-revoked')f.rows.agent_profile[0].status='inactive';
 const from=f.db.from;f.db.from=function(table){const q=from.call(this,table);q.in=()=>q;q.not=()=>q;return q;};f.db.auth={getUser:async()=>({data:{user:f.user},error:null})};globalThis.__c3InboxClient=()=>f.db;
 let models=0;const prompts=[];globalThis.fetch=async(url,init)=>{if(String(url)!==f.url)return x.up(url,init);models++;const prompt=JSON.parse(init.body).contents.flatMap(c=>c.parts.map(p=>p.text??'')).join('');prompts.push(prompt);return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(prompt.includes('proposed_claims')?{grounded:!f.rejectAssistClaims,unsupported_claims:f.rejectAssistClaims?['unsupported fixture claim']:[],evidence_ids:['E1'],resolution:f.rejectAssistClaims?'unsupported':'supported'}:prompt.includes('Customer message:')?{suggestions:[{content:directorOriginalRag.selected_documents[0].evidence[0].content,tone_label:'Informative'}]}:prompt.includes('Text to check:')?{status:'warning',summary:'Source-backed policy review',issues:[{excerpt:'subscription',policy_label:'Evidence 1',severity:'warning'}]}:{queries:[]})}]}}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:20}});};
 // Historical isolated expanded-mode fixture: opt in explicitly, never loosen the Production default.
 const send=async(kind)=>{const body=kind==='knowledge'?{query:'published service policy',top_k:3,conversation_id:x.c.id,bounded_single_pass:false,extended_search_confirmed:true}:{tool_type:'check_policy',conversation_id:x.c.id,content:kind==='draft'?'DRAFT: pause subscription':'CONVERSATION: pause subscription',context_mode:kind==='draft'?'draft':'conversation'};const r=await(kind==='knowledge'?knowledgeHandler:policyHandler)(new Request('https://isolated.invalid',{method:'POST',headers:{Authorization:'Bearer isolated',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},body:JSON.stringify(body)}));return {status:r.status,data:await r.json()};};return {...x,send,models:()=>models,prompts};
}
test('Mac UA legacy false mode is bounded in complete authenticated Inbox handler',async()=>{
 const x=await ragApiInboxFixture(),before=x.models();
 try {
  const response=await knowledgeHandler(new Request('https://isolated.invalid',{method:'POST',headers:{Authorization:'Bearer isolated',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},body:JSON.stringify({query:'published service policy',top_k:3,conversation_id:x.c.id,bounded_single_pass:false})}));
  const data=await response.json();
  assert.equal(response.status,200,JSON.stringify(data));
  assert.equal(data.meta.bounded_single_pass,true);
  assert.equal(data.meta.expanded_retrieval_used,false);
  assert.equal(data.meta.retrieval_query_count,1);
  assert.equal(x.posts(),1);
  assert.equal(x.models(),before,'legacy client cannot trigger query expansion or LLM rerank');
 }finally{globalThis.fetch=realFetch;}
});
// Full original Inbox handler with only external Auth/DB/RAG/Vertex isolated.
// These are deterministic transport fixtures, not paid or Hosted observations.
async function policyOutputFixture({status='warning',assessment,verifier,rawAssessment,finish='STOP'}={}){
 const x=await ragApiInboxFixture(),up=globalThis.fetch,requests=[];
 globalThis.fetch=async(url,init)=>{
  if(String(url)!==f.url)return up(url,init);
  const request=JSON.parse(init.body);requests.push(request);const prompt=request.contents.flatMap(c=>c.parts.map(p=>p.text??'')).join('');
  const verifying=prompt.includes('proposed_claims'),policy=prompt.includes('Text to check:');
  const value=verifying?(verifier??{grounded:true,unsupported_claims:[],evidence_ids:['E1'],resolution:'supported'}):policy?(assessment??{status,summary:'Pause eligibility requires review under the supplied policy.',issues:['warning','violation'].includes(status)?[{excerpt:'pause subscription',policy_label:'Evidence 1',severity:status}]:[]}):prompt.includes('Customer message:')?{suggestions:[{content:'You may request a pause; eligibility requires review.',tone_label:'Informative'}]}:{queries:[]};
  return Response.json({candidates:[{finishReason:policy?finish:'STOP',content:{parts:[{text:policy&&finish==='MAX_TOKENS'?'{"status":"warning","summary":"incomplete':policy&&rawAssessment!==undefined?rawAssessment:JSON.stringify(value)}]}}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:policy&&finish==='MAX_TOKENS'?785:120}});
 };
 const send=async(tool='check_policy')=>{
  const response=await policyHandler(new Request('https://isolated.invalid',{method:'POST',headers:{Authorization:'Bearer isolated',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},body:JSON.stringify({tool_type:tool,conversation_id:x.c.id,content:'pause subscription',context_mode:'manual'})}));
  return {status:response.status,data:await response.json()};
 };
 return {...x,send,requests};
}
for(const status of ['compliant','warning','violation','insufficient_evidence'])test('Policy structured output complete handler: '+status,async()=>{
 const x=await policyOutputFixture({status});try{
  const r=await x.send();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.result.status,status);assert(r.data.citation_lineage.evidence_chunk_ids.length);assert(r.data.reference_authority);
  const assessment=x.requests.find(r=>r.generationConfig.responseSchema?.properties?.status);assert(assessment);const cfg=assessment.generationConfig;
  assert.equal(cfg.maxOutputTokens,3072);assert.equal(cfg.thinkingConfig.thinkingBudget,0);assert.deepEqual(cfg.responseSchema.required,['status','summary','issues']);assert.equal(cfg.responseSchema.properties.issues.maxItems,'3');
  assert(JSON.stringify(assessment.contents).includes('Published service subscription: you may request a pause; eligibility requires review.'),'full policy content preserved');
  const verifier=x.requests.find(r=>r.generationConfig.responseSchema?.properties?.grounded);
  if(status==='insufficient_evidence'){assert(!verifier);assert.equal(r.data.knowledge_grounded,false);}else{assert(verifier);assert.equal(verifier.generationConfig.maxOutputTokens,1536);assert.equal(verifier.generationConfig.thinkingConfig.thinkingBudget,0);assert(JSON.stringify(verifier.contents).includes('full_content'));}
 }finally{globalThis.fetch=realFetch;}
});
test('Policy MAX_TOKENS remains a distinct failed attempt with no repair/retry or compliant fallback',async()=>{
 const x=await policyOutputFixture({finish:'MAX_TOKENS'});try{const r=await x.send();assert.equal(r.status,502);assert.equal(r.data.success,false);assert.equal(x.requests.length,1);assert(!r.data.result);assert(r.data.failure);}finally{globalThis.fetch=realFetch;}
});
for(const [label,assessment] of [
 ['oversize-summary',{status:'compliant',summary:'x'.repeat(161),issues:[]}],
 ['extra-field',{status:'compliant',summary:'Supported',issues:[],authority:true}],
 ['coerced-severity',{status:'warning',summary:'Requires review',issues:[{excerpt:'pause',policy_label:'E1',severity:['warning']}]}],
 ['dropped-issue',{status:'compliant',summary:'Supported',issues:[null]}],
 ['wrong-severity',{status:'violation',summary:'Requires review',issues:[{excerpt:'pause',policy_label:'E1',severity:'warning'}]}],
])test('Policy malformed assessment cannot be truncated into compliant: '+label,async()=>{
 const x=await policyOutputFixture({assessment});try{const r=await x.send();assert.equal(r.status,502);assert.equal(r.data.error,'policy_parse_failed');assert.equal(x.requests.length,1);}finally{globalThis.fetch=realFetch;}
});
for(const verifier of [
 {grounded:false,unsupported_claims:['Unsupported unconditional pause'],evidence_ids:['E1'],resolution:'unsupported'},
 {grounded:true,unsupported_claims:[],evidence_ids:['E99'],resolution:'supported'},
 {grounded:true,unsupported_claims:[],evidence_ids:['E1'],resolution:'partial'},
])test('Policy independent verifier rejects unsupported compliant result: '+JSON.stringify(verifier),async()=>{
 const x=await policyOutputFixture({status:'compliant',verifier});try{const r=await x.send();assert.equal(r.status,502);assert.equal(r.data.failure.code,'LLM_GROUNDING_REJECTED');assert.equal(x.requests.length,2);}finally{globalThis.fetch=realFetch;}
});
for(const tool of ['knowledge_helper','suggest_reply'])test('Policy output configuration leaves '+tool+' under original evidence/human-control contract',async()=>{
 const x=await policyOutputFixture();try{const r=await x.send(tool);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.tool_type,tool);assert.equal(f.rows.messages.filter(m=>m.role==='agent').length,0);for(const request of x.requests){assert.equal(request.generationConfig.maxOutputTokens,800);assert(!request.generationConfig.responseSchema?.properties?.status);assert(!request.generationConfig.thinkingConfig);}}finally{globalThis.fetch=realFetch;}
});
test('KB diagnostics redact untrusted labels and never consume bodies or alter failures',async()=>{
 const saved=console.log,events=[];
 try{
  console.log=value=>events.push(JSON.parse(value));
  const d=createKBStageDiagnostics('PRIVATE-QUERY-AND-SECRET');
  const response=new Response('PRIVATE-BODY');assert.equal(await d.run('response_decode',async()=>response),response);assert.equal(await response.text(),'PRIVATE-BODY');
  d.event('auth','complete',{code:'PRIVATE-ERROR',url:'PRIVATE-URL',http_status:200});
  assert(!JSON.stringify(events).includes('PRIVATE-'));assert(events.every(e=>e.http_status===undefined || e.http_status===200));
  console.log=()=>{throw Error('logger unavailable');};
  const marker={same:true};assert.equal(await d.run('auth',async()=>marker),marker);
  const error=new Error('original failure');await assert.rejects(()=>d.run('auth',async()=>{throw error;}),e=>e===error);
  const hostile={get code(){throw Error('unsafe diagnostic property');}};await assert.rejects(()=>d.run('auth',async()=>{throw hostile;}),e=>e===hostile);
 }finally{console.log=saved;}
});
// Reproduce ambiguous 504s through the complete original handler, without a
// Visitor sourceMessageId, a live provider or a shortened production deadline.
for(const fault of ['none','admission-denied','transport-timeout','binding-timeout','invalid-json','preparation-timeout'])test('C4 504 stage evidence without source message: '+fault,async()=>{
 const x=await (fault==='preparation-timeout'?dynamicInboxFixture():ragApiInboxFixture());
 const upstream=globalThis.fetch,originalLog=console.log,events=[];let actualRagPosts=0,preparationCalls=0;
 console.log=(...args)=>{for(const a of args){try{const row=JSON.parse(a);if(row.endpoint==='kb-stage')events.push(row);}catch{}}};
 const pending=signal=>new Promise((resolve,reject)=>{const abort=()=>reject(new DOMException('PRIVATE-PROVIDER-SECRET','AbortError'));if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});});
 globalThis.fetch=async(url,init)=>{
  if(String(url)===x.endpoint){actualRagPosts++;
   if(fault==='transport-timeout')return await pending(init.signal);
   if(fault==='binding-timeout')return new Response(new ReadableStream({start(c){init.signal.addEventListener('abort',()=>c.error(new DOMException('PRIVATE-PROVIDER-SECRET','AbortError')),{once:true});}}),{status:200});
   if(fault==='invalid-json')return new Response('{PRIVATE-PROVIDER-SECRET',{status:200});
  }else if(fault==='preparation-timeout' && init.method==='GET'){preparationCalls++;return await pending(init.signal);}
  return upstream(url,init);
 };
 if(fault==='admission-denied')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;
 try{
  const result=await x.send('knowledge');
  for(const stage of ['auth','membership','tenant_scope','inbox_admission','credential','accounting_admission'])assert(events.some(e=>e.stage===stage),stage);
  if(fault==='none'){assert.equal(result.status,200);assert(result.data.results.length);for(const stage of ['remote_preparation','rag_transport','response_binding','response_decode','authority_validation','expansion','rerank'])assert(events.some(e=>e.stage===stage&&e.outcome==='complete'),stage);}
  if(fault.endsWith('timeout')){assert.equal(result.status,504,JSON.stringify(result));assert.equal(result.data.error,'kb_api_timeout');const stage=fault==='preparation-timeout'?'remote_preparation':fault==='binding-timeout'?'response_binding':'rag_transport';assert(events.some(e=>e.stage===stage&&e.outcome==='abort'),JSON.stringify(events));assert.equal(x.models(),0,'no expansion/rerank after timeout');assert.equal(actualRagPosts,fault==='preparation-timeout'?0:1);if(fault==='preparation-timeout')assert.equal(preparationCalls,1);}
  if(fault==='admission-denied'){assert.equal(result.status,403);assert.equal(actualRagPosts,0);assert(!events.some(e=>e.stage==='rag_transport'));}
  if(fault==='invalid-json'){assert.equal(result.status,502);assert.notEqual(result.data.failure?.code,'KB_NO_MATCH');assert(events.some(e=>e.stage==='response_decode'&&e.outcome==='error'));}
  for(const secret of [x.secret,'PRIVATE-PROVIDER-SECRET','published service policy','current service policy','Bearer isolated'])assert(!JSON.stringify(events).includes(secret),'trace leaked '+secret);
  assert(events.every(e=>Object.keys(e).every(k=>['endpoint','request_id','stage','outcome','elapsed_ms','duration_ms','http_status','call','timeout_ms','code'].includes(k))));
 }finally{console.log=originalLog;globalThis.fetch=realFetch;}
});
for(const kind of ['knowledge','conversation','draft'])for(const fault of ['none','no-match','original-unversioned-response','http-denied','tampered-content','inbox-grant-absent'])test('complete Inbox native RAG '+kind+': '+fault,async()=>{
 const x=await ragApiInboxFixture(fault);try{const r=await x.send(kind);
  if(fault==='none'){assert.equal(r.status,200,JSON.stringify(r));if(kind==='knowledge')assert.equal(r.data.results?.[0]?.document_id,'api-doc-1');else{assert.equal(r.data.result.status,'warning',JSON.stringify({r,requests:x.requests,targets:x.requests.map(r=>deriveCurrentGroundingTarget(r.query))}));assert(x.prompts.some(p=>p.includes(kind==='draft'?'DRAFT:':'CONVERSATION:')));}}
  else if(fault==='no-match'){assert.equal(r.status,200,JSON.stringify(r));if(kind!=='knowledge'){assert.equal(r.data.result.status,'insufficient_evidence');assert.equal(x.models(),0);}}
  else{assert(r.status>=400,JSON.stringify(r));assert.notEqual(r.data.result?.status,'compliant');assert.notEqual(r.data.failure?.code,'KB_NO_MATCH');}
 }finally{globalThis.fetch=realFetch;}
});
test('native RAG same-ticket supplementary clues perform a new request with new returned document authority',async()=>{
 const x=await ragApiFixture(),scope=await resolveTenantScope(x.c.id,undefined,x.c.company_id);globalThis.fetch=x.up;
 try{for(const query of ['service pause','service pause after renewal clarification']){const r=await fetchKBRag({query,top_k:3},scope.scope,resolveKBEndpoint(),{uatContext:{conversationId:x.c.id,operationId:crypto.randomUUID()}});assert(r.success,JSON.stringify(r));assert.equal(r.documents[0].authority.version,'api-version-'+x.posts());}assert.equal(x.posts(),2);assert(x.requests.every(r=>r.method==='POST'));}finally{globalThis.fetch=realFetch;}
});
test('native API paid permit is one-use under concurrent consumption; preparation cannot replace the bound credential',async()=>{
 const x=await ragApiFixture(),permit=await authorizeOriginalPreviewKB(f.db,x.meta,x.endpoint,{method:'POST',body:x.request,headers:{'x-api-key':x.secret}});assert(permit);
 await x.prepare('authenticated_preview',permit);assert.equal(x.posts(),0);
 const outcomes=await Promise.all([Promise.resolve().then(()=>consumeOriginalPreviewKBPermit(permit)),Promise.resolve().then(()=>consumeOriginalPreviewKBPermit(permit))]);assert.equal(outcomes.filter(Boolean).length,1);assert(!consumeOriginalPreviewKBPermit(permit));
 await assert.rejects(()=>accountedModelFetch(f.db,{...x.meta,operationId:crypto.randomUUID()},x.endpoint,{method:'POST',body:x.request,headers:{'x-api-key':x.secret}},x.up,undefined,async(mode,p)=>{await x.prepare(mode,p);return {'x-api-key':'other-company-key'};}),e=>e.code==='UAT_REMOTE_BOUND_UNVERIFIED');assert.equal(x.posts(),0);
});

const directorOriginalRag=JSON.parse(readFileSync(new URL('./fixtures/director-original-rag-response.json',import.meta.url),'utf8'));
test('original Widget readiness reflects the same server grant/mapping/endpoint/key configuration as dispatch, without remote I/O or a KB success claim',async()=>{
 const x=await ragApiFixture();
 const baseline={provider:f.provider,transport:f.transport.length,writes:f.writes};
 const r=await request({action:'readiness'});assert.equal(r.status,200);assert.equal(r.data.execution_ready,true);assert.equal(r.data.remote_ready,true);
 assert.equal(r.data.remote_admission,'configuration_ready');assert.equal(r.data.remote_readiness_basis,'server_configuration_only');assert.equal(r.data.kb_retrieval_verified,false);
 assert.equal(x.posts(),0);assert.equal(f.provider,baseline.provider);assert.equal(f.transport.length,baseline.transport);assert.equal(f.writes,baseline.writes);
 const text=JSON.stringify(r);assert(!text.includes(x.secret));assert(!text.includes(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION));
});
for(const [fault,expected,mutate] of [
 ['missing-grant','authorization_absent',()=>delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION],
 ['invalid-grant','authorization_invalid',()=>f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION='{broken'],
 ['duplicate-binding','scope_denied',()=>{const g=JSON.parse(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION);g.bindings.push(g.bindings[0]);f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify(g);}],
 ['remapped-tenant','tenant_mapping_unverified',()=>f.env.KB_SINGAPORE_TENANT_MAP_JSON=JSON.stringify({[f.account.company]:'35'})],
 ['coerced-tenant','tenant_mapping_unverified',()=>f.env.KB_SINGAPORE_TENANT_MAP_JSON=JSON.stringify({[f.account.company]:[34]})],
 ['invalid-map-row','tenant_mapping_unverified',()=>f.env.KB_SINGAPORE_TENANT_MAP_JSON=JSON.stringify({[f.account.company]:'34',other:34})],
 ['missing-key','credential_unavailable',()=>delete f.env.KB_SINGAPORE_TENANT_API_KEYS_JSON],
 ['invalid-key-row','credential_unavailable',()=>f.env.KB_SINGAPORE_TENANT_API_KEYS_JSON=JSON.stringify({'34':'isolated-scope-key',other:34})],
 ['changed-endpoint','endpoint_unverified',()=>f.env.KB_RAG_ENDPOINT='https://not-authorized.invalid/api/v1/rag/context-search'],
 ['wrong-header','endpoint_unverified',()=>f.env.KB_SINGAPORE_API_KEY_HEADER='authorization'],
])test('readiness immediately reflects '+fault+' without granting paid dispatch',async()=>{
 const x=await ragApiFixture();const ready=await request({action:'readiness'});assert.equal(ready.data.remote_ready,true);
 mutate();const denied=await request({action:'readiness'});assert.equal(denied.data.execution_ready,true,'KB config must not revoke independently valid original Vertex authority');
 assert.equal(denied.data.remote_ready,false);assert.equal(denied.data.remote_admission,expected);assert.equal(denied.data.kb_retrieval_verified,false);assert.equal(x.posts(),0);
 await assert.rejects(()=>accountedModelFetch(f.db,x.meta,x.endpoint,{method:'POST',body:x.request,headers:{'x-api-key':x.secret}},x.up,undefined,x.prepare));assert.equal(x.posts(),0);
});
test('configuration readiness cannot mint authority for a cross-actor or human-controlled ticket',async()=>{
 for(const fault of ['foreign-actor','human-control','synthetic']){
  const x=await ragApiFixture(fault);const r=await request({action:'readiness'});assert.equal(r.data.remote_ready,true,'this is only configuration scope, not ticket permission');
  await assert.rejects(()=>accountedModelFetch(f.db,x.meta,x.endpoint,{method:'POST',body:x.request,headers:{'x-api-key':x.secret}},x.up,undefined,x.prepare));assert.equal(x.posts(),0);
 }
});
async function originalAggregationFixture(fault='none',inbox=false,responseFixture=directorOriginalRag){
 const x=inbox?await ragApiInboxFixture():await ragApiFixture();
 const binding={...x.binding,rag_api_contract:'singapore_rag_aggregation_v1',accepted_remote_risk:'authenticated_tenant_rag_filter_unversioned_v1'};
 f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify({version:4,bindings:[binding]});
 if(inbox)f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify({version:3,bindings:[{...binding,operations:['knowledge','policy'],allow_assist:true}]});
 if(fault==='grant-absent')delete f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION;
 if(fault==='inbox-absent')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;
 if(fault==='old-risk'){binding.accepted_remote_risk='authenticated_rag_authority_no_independent_metadata_v1';f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION=JSON.stringify({version:4,bindings:[binding]});}
 if(fault==='human-control')x.c.status='pending';
 if(fault==='foreign-actor')x.c.metadata_source.owner_user_id=crypto.randomUUID();
 let posts=0;const queries=[],vertex=inbox?globalThis.fetch:null;
 const up=async(url,init)=>{
  if(String(url)===f.url && vertex){
   const request=JSON.parse(init.body);
   if(request.systemInstruction?.parts?.some(p=>p.text?.includes('multilingual relevance judge'))){assert(request.contents.some(c=>c.parts.some(p=>p.text?.includes('四電一腦'))));if(fault==='rerank-provider-error')return Response.json({error:{message:'isolated provider failure'}},{status:400});return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({relevant:true,confidence:0.96})}]}}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:20}});}
   return vertex(url,init);
  }
  assert.equal(String(url),x.endpoint);assert.equal(init.method,'POST');assert.equal(new Headers(init.headers).get('x-api-key'),x.secret);assert(!new Headers(init.headers).has('authorization'));
  posts++;queries.push(JSON.parse(init.body).query);
  if(fault==='401'||fault==='403')return Response.json({success:false},{status:Number(fault)});
  if(fault==='timeout')throw new DOMException('isolated','AbortError');
  if(fault==='invalid-json')return new Response('{broken');
  if(fault==='oversized')return new Response(' '.repeat(2_000_001));
  if(fault==='empty-body')return new Response(null);
  if(fault==='revoke')delete f.env[inbox?'AUTHENTICATED_INBOX_KB_AUTHORIZATION':'ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION'];
  const data=structuredClone(responseFixture),doc=data.selected_documents[0],chunk=doc.evidence[0];
  if(fault==='no-match')return Response.json({success:true,context_found:false,selected_documents:[],citations:[]});
  if(fault==='foreign-response')data.company_id=35;
  if(fault==='foreign-document')doc.authority={tenant_id:'35'};
  if(fault==='foreign-chunk')chunk.tenant_id=35;
  if(fault==='draft')doc.authority={publication_state:'draft'};
  if(fault==='active-document')doc.status='active';
  if(fault==='staging-chunk')chunk.environment='staging';
  if(fault==='foreign-meta')data.meta.company_id=35;
  if(fault==='superseded')doc.authority={currentness:'superseded'};
  if(fault==='version-conflict'){doc.authority={version_id:'current-version'};chunk.version_id='old-version';}
  if(fault==='content-hash-conflict')chunk.content_sha256='a'.repeat(64);
  if(fault==='citation-conflict')data.citations[0].document_id='foreign-doc';
  if(fault==='chunk-conflict')chunk.document_id='foreign-doc';
  return Response.json(data);
 };
 if(inbox)globalThis.fetch=up;
 const search=async(query='什麼是四電一腦？')=>{
  globalThis.fetch=up;const scope=await resolveTenantScope(x.c.id,undefined,x.c.company_id);
  return fetchKBRag({query,top_k:3},scope.scope,resolveKBEndpoint(),{uatContext:{conversationId:x.c.id,operationId:crypto.randomUUID()}});
 };
 const send=async(kind,query='什麼是四電一腦？')=>{
  const body=kind==='knowledge'?{query,top_k:3,conversation_id:x.c.id,bounded_single_pass:false,extended_search_confirmed:true}:['helper','manual-policy','manual-suggest'].includes(kind)?{tool_type:kind==='helper'?'knowledge_helper':kind==='manual-suggest'?'suggest_reply':'check_policy',conversation_id:x.c.id,content:query,context_mode:'manual'}:{tool_type:'check_policy',conversation_id:x.c.id,content:kind==='draft'?'DRAFT: 四電一腦免費除舊服務須知':'CONVERSATION: 四電一腦免費除舊服務須知',context_mode:kind==='draft'?'draft':'conversation'};
  const r=await(kind==='knowledge'?knowledgeHandler:policyHandler)(new Request('https://isolated.invalid',{method:'POST',headers:{Authorization:'Bearer isolated',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},body:JSON.stringify(body)}));return {status:r.status,data:await r.json()};
 };
 return {...x,binding,up,search,send,posts:()=>posts,queries};
}
for(const optIn of [false,true])test('Inbox semantic context opt-in preserves the existing authenticated RAG grant: '+optIn,async()=>{
 const x=await originalAggregationFixture('none',true);
 const grant=JSON.parse(f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION);grant.bindings[0].allow_semantic_context=optIn;
 f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify(grant);
 try{
  const result=await x.send('knowledge');assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.data.success,true);
  assert.equal(result.data.selected_document_id,directorOriginalRag.selected_documents[0].document_id);
  assert.equal(x.posts(),1);assert(result.data.results.length>0);assert.equal(f.rpc.length,0);
 }finally{globalThis.fetch=realFetch;}
});
test('Director original sample is retained unchanged including missing fields and low relevance',()=>{
 assert.equal(directorOriginalRag.selected_documents[0].document_id,'c8db6f2c410a4be0af56e955117320ff');
 assert.equal(directorOriginalRag.citations[0].relevance,'low');
 for(const k of ['authority_contract','company_id'])assert(!Object.hasOwn(directorOriginalRag,k));
 assert(!Object.hasOwn(directorOriginalRag.selected_documents[0],'authority'));
});

for(const [question,label] of [
 ['香港四電一腦回收計劃係點運作？','policy.hong kong waste electrical and electronic equipment recycling programme.how it works'],
 ['四電一腦係咩？','regulated equipment definition'],
 ['四電一腦包括邊幾類電器？','equipment categories'],
])test('v244 free English facet is not a Chinese evidence taxonomy: '+question,async()=>{
 const x=await originalAggregationFixture();try{
  const r=await x.search(question);assert(r.success);
  const options={requestText:question,currentTurnText:question,semanticFactDescriptions:[label],expectedTenantId:'34',expectedRegion:'hong_kong',minScore:0.45};
  const g=selectCanonicalGrounding(r.documents,options);
  assert.equal(g.document?.document_id,directorOriginalRag.selected_documents[0].document_id,JSON.stringify(g));
  assert.equal(g.authority_decision.provenance.currentness,'unknown');
  assert.equal(selectCanonicalGrounding(r.documents,{...options,expectedTopicIds:['unrelated_canonical_topic']}).document,null,'free descriptions never override a canonical topic requirement');
  r.documents[0].authority.regions=['HK'];assert(selectCanonicalGrounding(r.documents,options).document);
  r.documents[0].authority.regions=['Singapore'];assert.equal(selectCanonicalGrounding(r.documents,options).document,null);
  r.documents[0].authority.regions=[];
  const d=r.documents[0];d.llm_context.full_content_evidence.forEach(e=>e.content='香港軟件月租服務，與本次查詢沒有同一主題。');
  assert.equal(selectCanonicalGrounding(r.documents,options).document,null,'title and summary cannot establish the subject');
 }finally{globalThis.fetch=realFetch;}
});

for(const [subject,question] of [
 ['循環器材','循環器材係點運作？'],['醫療運送','醫療運送包括邊啲？'],['cloud tenancy','How does cloud tenancy work?'],
])test('generic subject binding across free semantic facets: '+subject,async()=>{
 const sample=JSON.parse(JSON.stringify(directorOriginalRag).replaceAll('四電一腦',subject));
 const x=await originalAggregationFixture('none',false,sample);try{
  const r=await x.search(question);const opts={requestText:question,semanticFactDescriptions:['abstract English operation label'],expectedTenantId:'34'};
  assert(selectCanonicalGrounding(r.documents,opts).document);
  assert.equal(selectCanonicalGrounding(r.documents,{...opts,expectedTenantId:'35'}).document,null);
  assert.equal(selectCanonicalGrounding(r.documents,{...opts,expectedRegion:'singapore'}).document,null);
  // Canonical IDs supplied by a server contract retain exact authority checks.
  assert.equal(selectCanonicalGrounding(r.documents,{...opts,requestText:'Unrelated named subject?',semanticFactDescriptions:[],expectedTopicIds:['unrelated_canonical_topic']}).document,null);
 }finally{globalThis.fetch=realFetch;}
});

test('subject in a discarded chunk cannot authorize the unrelated surviving generation evidence',async()=>{
 const x=await originalAggregationFixture();try{
  const r=await x.search(),d=r.documents[0],e=d.llm_context.full_content_evidence[0],c=d.chunks.find(c=>c.chunk_type==='full_content');
  e.score=c.score=0.001;
  const other={...e,chunk_id:'separate-unrelated-chunk',content:'香港軟件月租收費資料。',score:0.99};
  d.llm_context.full_content_evidence.push(other);d.chunks.push({...c,...other,chunk_type:'full_content',status:'unknown'});
  const g=selectCanonicalGrounding(r.documents,{requestText:'香港四電一腦回收計劃係點運作？',semanticFactDescriptions:['how it works'],expectedTenantId:'34',minScore:0.45});
  assert.equal(g.document,null,JSON.stringify(g));
 }finally{globalThis.fetch=realFetch;}
});

test('source quote is not an alias for an unsupported subject qualifier',async()=>{
 const sample=JSON.parse(JSON.stringify(directorOriginalRag).replaceAll('四電一腦','Harbor Care'));sample.selected_documents[0].evidence[0].content='"Harbor Care" provides inspection and collection.';
 const x=await originalAggregationFixture('none',false,sample);try{const r=await x.search();assert.equal(selectCanonicalGrounding(r.documents,{requestText:'How does Harbor Care Premium work?',semanticFactDescriptions:['how it works'],expectedTenantId:'34'}).document,null);assert(selectCanonicalGrounding(r.documents,{requestText:'How does Harbor Care work?',semanticFactDescriptions:['how it works'],expectedTenantId:'34'}).document);}finally{globalThis.fetch=realFetch;}
});

test('unknown metadata without authenticated service proof cannot be promoted to current',async()=>{
 const x=await originalAggregationFixture();try{const r=await x.search(),forged=structuredClone(r.documents);forged[0].authority.publication_state='published';forged[0].authority.currentness='unknown';for(const c of forged[0].chunks)c.status='published';
  const selected=selectCanonicalGrounding(forged,{requestText:'什麼是四電一腦？',expectedTenantId:'34'});assert.equal(selected.document,null,JSON.stringify(selected));
  const genuine=selectCanonicalGrounding(r.documents,{requestText:'什麼是四電一腦？',expectedTenantId:'34'});assert(genuine.document);assert.equal(genuine.authority_decision.provenance.currentness,'unknown');
 }finally{globalThis.fetch=realFetch;}
});
for(const fault of ['none','no-match','401','403','timeout','invalid-json','foreign-response','foreign-document','foreign-chunk','draft','active-document','staging-chunk','foreign-meta','superseded','version-conflict','content-hash-conflict','citation-conflict','chunk-conflict','revoke','grant-absent','old-risk','human-control','foreign-actor'])test('original unmodified aggregation complete adapter: '+fault,async()=>{
 const x=await originalAggregationFixture(fault);try{
  const r=await x.search();
  if(fault==='none'){assert(r.success,JSON.stringify(r));const d=r.documents[0];assert.equal(d.authority.version,null);assert.equal(d.authority.currentness,'unknown');assert.equal(d.authority.publication_state,null);assert.equal(d.chunks[0].status,'unknown');assert.equal(d.citations[0].retrieval_relevance,'low');assert.equal(d.llm_context.full_content_evidence[0].content,directorOriginalRag.selected_documents[0].evidence[0].content);}
  else if(fault==='no-match'){assert(r.success);assert.equal(r.failure.code,'KB_NO_MATCH');}
  else{assert(!r.success,JSON.stringify(r));assert.notEqual(r.failure?.code,'KB_NO_MATCH');}
  assert.equal(x.posts(),['grant-absent','old-risk','human-control','foreign-actor'].includes(fault)?0:1);
 }finally{globalThis.fetch=realFetch;}
});
for(const kind of ['knowledge','conversation','draft'])for(const fault of ['none','no-match','foreign-response','draft','superseded','403','inbox-absent','revoke'])test('Director original JSON through actual Inbox '+kind+': '+fault,async()=>{
 const x=await originalAggregationFixture(fault,true);try{
  const r=await x.send(kind);
  if(fault==='none'){assert.equal(r.status,200,JSON.stringify(r));if(kind==='knowledge')assert.equal(r.data.results?.[0]?.document_id,directorOriginalRag.selected_documents[0].document_id,JSON.stringify(r));else{assert.equal(r.data.result.status,'warning',JSON.stringify(r));assert(x.prompts.some(p=>p.includes(kind==='draft'?'DRAFT:':'CONVERSATION:')));}}
  else if(fault==='no-match'){assert.equal(r.status,200,JSON.stringify(r));if(kind!=='knowledge'){assert.equal(r.data.result.status,'insufficient_evidence');assert.equal(x.models(),0);}}
  else{assert(r.status>=400,JSON.stringify(r));assert.notEqual(r.data.result?.status,'compliant');assert.notEqual(r.data.failure?.code,'KB_NO_MATCH');}
 }finally{globalThis.fetch=realFetch;}
});
test('same-ticket original aggregation actually requeries supplementary, correction and cancellation clues',async()=>{
 const x=await originalAggregationFixture();try{for(const query of ['四電一腦：洗衣機','更正，是雪櫃，不是洗衣機','取消雪櫃；暫緩訂閱服務，請查取消政策']){const r=await x.search(query);assert(r.success,JSON.stringify(r));}assert.equal(x.posts(),3);assert.deepEqual(x.queries,['四電一腦：洗衣機','更正，是雪櫃，不是洗衣機','取消雪櫃；暫緩訂閱服務，請查取消政策']);}finally{globalThis.fetch=realFetch;}
});
test('original low result needs actual contextual support and cannot spoof source eligibility after serialization',async()=>{
 const x=await originalAggregationFixture();try{
  const r=await x.search();assert(r.success);
  const supported=selectCanonicalGrounding(r.documents,{requestText:'什麼是四電一腦？',expectedTenantId:'34',requiresCurrentKb:true});assert(supported.ok);assert.equal(supported.document.document_id,directorOriginalRag.selected_documents[0].document_id);assert.equal(supported.authority_decision.provenance.currentness,'unknown');assert.equal(supported.authority_decision.provenance.version,null);
  const unrelated=selectCanonicalGrounding(r.documents,{requestText:'What is the monthly rental price for software subscription?',expectedTenantId:'34'});assert.equal(unrelated.document,null);
  const forged=JSON.parse(JSON.stringify(r.documents));forged[0].source_assurance={contract:'singapore_rag_aggregation_v1',tenant:'34'};const untrusted=selectCanonicalGrounding(forged,{requestText:'什麼是四電一腦？',expectedTenantId:'34'});assert.equal(untrusted.document,null);
 }finally{globalThis.fetch=realFetch;}
});

for(const label of ['definition of 四電一腦','meaning of 四電一腦','四電一腦 definition','四電一腦的定義'])test('actual v240 wrong_topic regression: request-bound descriptive fact label '+label,async()=>{
 const x=await originalAggregationFixture();try{
  const r=await x.search();assert(r.success);
  const selected=selectCanonicalGrounding(r.documents,{requestText:'什麼是四電一腦？',currentTurnText:'什麼是四電一腦？',expectedTopicIds:[label],expectedTenantId:'34',minScore:0.45});
  assert.equal(selected.document?.document_id,directorOriginalRag.selected_documents[0].document_id,JSON.stringify(selected.authority_decision));
  assert.equal(selected.authority_decision.provenance.currentness,'unknown');assert.equal(selected.authority_decision.provenance.version,null);
  assert(selected.evidence.some(e=>e.chunk_id==='2ff14f99973c4f2eb1caa5454310f8ee'));
  for(const wrong of ['definition of software rental','definition of 電腦','definition of current information']){
   const rejected=selectCanonicalGrounding(r.documents,{requestText:'什麼是四電一腦？',expectedTopicIds:[wrong],expectedTenantId:'34',minScore:0.45});
   assert.equal(rejected.document,null,wrong);
  }
  assert.equal(selectCanonicalGrounding(r.documents,{requestText:'什麼是四電一腦？',expectedTopicIds:[label],expectedTenantId:'35'}).document,null);
 }finally{globalThis.fetch=realFetch;}
});

for(const [subject,question,label] of [
 ['circular economy','What is circular economy?','definition of circular economy'],
 ['cloud tenancy','Please explain cloud tenancy.','meaning of cloud tenancy'],
 ['循環經濟','何謂循環經濟？','循環經濟的定義'],
])test('descriptive fact binding is generic and needs actual full evidence: '+subject,async()=>{
 const sample=JSON.parse(JSON.stringify(directorOriginalRag).replaceAll('四電一腦',subject));
 const x=await originalAggregationFixture('none',false,sample);try{
  const r=await x.search(question);assert(r.success);
  const options={requestText:question,currentTurnText:question,expectedTopicIds:[label],expectedTenantId:'34',minScore:0.45};
  const selected=selectCanonicalGrounding(r.documents,options);assert(selected.document,JSON.stringify(selected.authority_decision));
  // A title/summary match cannot substitute for a subject absent in the body.
  const doc=r.documents[0];doc.llm_context.full_content_evidence.forEach(e=>e.content='Unrelated published body without that subject.');
  assert.equal(selectCanonicalGrounding(r.documents,options).document,null);
 }finally{globalThis.fetch=realFetch;}
});

for(const [fault,family,stage] of [['invalid-json','validation_failure','decode'],['foreign-response','validation_failure','canonical_validation'],['draft','validation_failure','canonical_validation'],['403','denied','provider_http'],['timeout','service_failure','timeout'],['inbox-absent','denied','admission']])test('actual Inbox failure envelope preserves closed family instead of collapsing to unavailable: '+fault,async()=>{
 const x=await originalAggregationFixture(fault,true);try{
  const r=await x.send('knowledge');assert(r.status>=400,JSON.stringify(r));assert.equal(r.data.knowledge_state,family,JSON.stringify(r));
  if(['invalid-json','foreign-response','draft'].includes(fault))assert.equal(r.data.failure.stage,stage);
  const context=Response.json(r.data,{status:r.status});assert.equal(await knowledgeFailureState(null,{context}),family);assert.equal(context.bodyUsed,false);
  assert(!JSON.stringify(r.data).includes(x.secret));assert(!Object.hasOwn(r.data,'results'));
 }finally{globalThis.fetch=realFetch;}
});
test('Knowledge UI response parser separates success/no-match from service, access, setup and evidence faults without raw error reflection',async()=>{
 for(const body of [{success:true,results:[]},{success:true,results:[{document_id:'doc',chunk_id:'chunk'}]}])assert.equal(await knowledgeFailureState(body,null),null);
 for(const [body,status,expected] of [[{error:'forbidden_tenant_role'},403,'denied'],[{error:'kb_tenant_unresolved'},503,'not_configured'],[{error:'kb_api_error',failure:{code:'UAT_REMOTE_BOUND_UNVERIFIED',stage:'admission'}},503,'not_configured'],[{error:'kb_api_error',failure:{code:'KB_TOOL_FAILURE',stage:'decode'}},502,'validation_failure'],[{error:'kb_api_error',detail:'KB_HTTP_503',failure:{stage:'provider_http'}},502,'service_failure']]){
  assert.equal(await knowledgeFailureState(null,{context:Response.json(body,{status})}),expected);
 }
 assert.equal(await knowledgeFailureState(null,{context:new Response('private provider payload and credentials',{status:502})}),'service_failure');
 assert.equal(kbErrorFamily({error:'<script>secret</script>'},502),'service_failure');
});

// Producer contract: vector_store.py selects summary chunks independently of
// content chunks (0..max_full_content_chunks). This is a derived fixture,
// never the uncaptured body of the v243 Hosted failure.
function withSummaryOnlyCandidate(sample=directorOriginalRag) {
 const data=structuredClone(sample),d=structuredClone(data.selected_documents[0]);
 d.document_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';d.summary.chunk_id='bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';d.evidence=[];
 data.selected_documents.unshift(d);data.citations.unshift({...data.citations[0],document_id:d.document_id});return data;
}
test('authenticated legacy response with summary-only candidate preserves other full-content evidence',async()=>{
 const data=withSummaryOnlyCandidate(),x=await originalAggregationFixture('none',false,data);try{const r=await x.search();assert(r.success,JSON.stringify(r));assert.equal(r.documents.length,2);assert.equal(r.documents[0].llm_context.full_content_evidence.length,0);const g=selectCanonicalGrounding(r.documents,{requestText:'什麼是四電一腦？',expectedTenantId:'34',requiresCurrentKb:true});assert.equal(g.document?.document_id,directorOriginalRag.selected_documents[0].document_id);assert.equal(g.authority_decision.provenance.currentness,'unknown');assert.equal(x.posts(),1);}finally{globalThis.fetch=realFetch;}
});

test('complete Inbox search never displays a summary-only candidate as answer evidence',async()=>{
 const sample=structuredClone(directorOriginalRag);sample.selected_documents[0].evidence=[];
 const x=await originalAggregationFixture('none',true,sample);try{const r=await x.send('knowledge');assert.equal(r.status,200);assert.equal(r.data.results.length,0);assert.equal(r.data.selected_document_id,null);}finally{globalThis.fetch=realFetch;}
});
test('complete Inbox mixed candidates retain only full-content document/chunk lineage',async()=>{
 const x=await originalAggregationFixture('none',true,withSummaryOnlyCandidate());try{
  const r=await x.send('knowledge');assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.selected_document_id,directorOriginalRag.selected_documents[0].document_id);
  assert(r.data.results.length);for(const c of r.data.results){assert.equal(c.chunk_type,'full_content');assert.equal(c.chunk_id,'2ff14f99973c4f2eb1caa5454310f8ee');assert.equal(c.document_id,r.data.selected_document_id);assert(c.score>=0.75);}
 }finally{globalThis.fetch=realFetch;}
});
test('complete Inbox rerank technical failure remains a real failure through the frontend decoder',async()=>{
 const x=await originalAggregationFixture('rerank-provider-error',true);try{
  const r=await x.send('knowledge','How can I arrange a removal service?');assert.equal(r.status,502,JSON.stringify(r));assert.equal(r.data.failure.code,'LLM_NON_2XX');assert.equal(r.data.diagnostic_code,'rerank_llm_non_2xx');
  assert.equal(await knowledgeFailureState(null,{context:Response.json(r.data,{status:r.status})}),'service_failure');assert(!r.data.results);
 }finally{globalThis.fetch=realFetch;}
});
test('actual Agent Assist policy handler resolves manual pronoun using source-bound message IDs and fresh KB',async()=>{
 const x=await originalAggregationFixture('none',true);try{
  const id=crypto.randomUUID();f.rows.messages=[{id:crypto.randomUUID(),conversation_id:x.c.id,role:'assistant',content:'「四電一腦」包括受管制電器。',metadata:{source_message_id:id,citations:[{document_id:directorOriginalRag.selected_documents[0].document_id,label:'「四電一腦」生產者責任計劃'}],citation_lineage:{selected_document_id:directorOriginalRag.selected_documents[0].document_id,evidence_chunk_ids:['2ff14f99973c4f2eb1caa5454310f8ee']}}},{id,conversation_id:x.c.id,role:'visitor',content:'四電一腦係咩？'}];
  for(const row of f.rows.messages)row.is_recalled=false;
  const r=await x.send('manual-policy','咁佢包括邊幾類電器？');assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.selected_document_id,directorOriginalRag.selected_documents[0].document_id,JSON.stringify(r));assert(x.queries.some(q=>q.includes('四電一腦')));
 }finally{globalThis.fetch=realFetch;}
});

for(const [name,mutate,valid] of [
 ['summary-only response',d=>{d.selected_documents=d.selected_documents.slice(0,1);d.citations=d.citations.slice(0,1);d.selected_documents[0].evidence=[];},true],
 ['empty optional display metadata',d=>{d.selected_documents[0].title='';d.selected_documents[0].source_type='';},true],
 ['nullable optional authority metadata',d=>{d.selected_documents[0].authority=null;d.selected_documents[0].metadata=null;},true],
 ['empty evidence without summary',d=>{d.selected_documents[0].summary=null;d.selected_documents[0].evidence=[];},false],
 ['non-array evidence',d=>{d.selected_documents[0].evidence={};},false],
 ['malformed summary',d=>{d.selected_documents[0].summary=false;},false],
 ['malformed authority',d=>{d.selected_documents[0].authority=42;},false],
 ['malformed descriptive type',d=>{d.selected_documents[0].source_type=42;},false],
 ['foreign summary candidate',d=>{d.selected_documents[0].evidence=[];d.selected_documents[0].tenant_id=35;},false],
 ['conflicting summary authority',d=>{d.selected_documents[0].evidence=[];d.selected_documents[0].authority={version_id:'v1'};d.selected_documents[0].summary.version_id='v2';},false],
 ['duplicate document',d=>{d.selected_documents.push(structuredClone(d.selected_documents[0]));},false],
 ['invalid envelope',d=>{d.context_found='true';},false],
])test('legacy binding and canonical parser: '+name,async()=>{
 const data=structuredClone(directorOriginalRag);mutate(data);const x=await originalAggregationFixture('none',false,data);try{const r=await x.search();assert.equal(r.success,valid,JSON.stringify(r));assert.equal(x.posts(),1);if(valid){assert.equal(r.documents[0].authority.currentness,'unknown');assert.equal(r.documents[0].authority.version,null);if(!data.selected_documents[0].evidence.length){const g=selectCanonicalGrounding(r.documents,{requestText:'四電一腦',expectedTenantId:'34'});assert.equal(g.document,null,'orientation never becomes full-content authority');}}else{assert.equal(r.failure.code,'KB_TOOL_FAILURE');assert.notEqual(r.failure.code,'KB_NO_MATCH');}}finally{globalThis.fetch=realFetch;}
});
for(const [fault,code] of [['oversized','KB_RESPONSE_TOO_LARGE'],['empty-body','KB_RESPONSE_EMPTY']])test('authenticated binding retains bounded decode failure: '+fault,async()=>{const x=await originalAggregationFixture(fault);try{const r=await x.search();assert.equal(r.success,false);assert.equal(r.diagnostic_code,code);assert.equal(r.failure.stage,'decode');assert.equal(x.posts(),1);}finally{globalThis.fetch=realFetch;}});

test('actual repository Python aggregation producer interoperates with authenticated binding and canonical grounding',async()=>{
 const data=JSON.parse(execFileSync('python3',['tests/edge/singapore-aggregation-producer-contract.py'],{encoding:'utf8'}));
 const x=await originalAggregationFixture('none',false,data);try{const r=await x.search('What is Harbor Care?');assert(r.success,JSON.stringify(r));const g=selectCanonicalGrounding(r.documents,{requestText:'What is Harbor Care?',expectedTenantId:'34'});assert.equal(g.document?.document_id,'2'.repeat(32));assert.equal(g.authority_decision.provenance.currentness,'unknown');assert.equal(g.authority_decision.provenance.version,null);assert.equal(x.posts(),1);}finally{globalThis.fetch=realFetch;}
});

test('Task1B Policy cannot mark unsupported model claims as grounded compliant',async()=>{
 const x=await setupInbox('unsupported-policy');const r=await x.send('policy','DRAFT DISTINCT: Please check this text.');
 assert.notEqual(r.data.result?.status,'compliant',JSON.stringify(r));assert.notEqual(r.data.knowledge_grounded,true);
});

for(const query of ['What is 四電一腦?','Could you explain 四電一腦?','I would like to know what 四電一腦 includes.','四電一腦 有啲咩服務？'])test('Task1B actual Knowledge natural query preserves usable full evidence: '+query,async()=>{
 const x=await originalAggregationFixture('none',true);try{const r=await x.send('knowledge',query);assert.equal(r.status,200,JSON.stringify(r));assert(r.data.results.length>0,JSON.stringify(r));}finally{globalThis.fetch=realFetch;}
});

for(const rejected of [false,true])test('Task1B Suggest Reply full handler verifies claims and remains an unsent draft: '+rejected,async()=>{
 const x=await originalAggregationFixture('none',true);f.rejectAssistClaims=rejected;try{const before=f.rows.messages.length,r=await x.send('manual-suggest','什麼是四電一腦？');if(rejected){assert(r.status>=400,JSON.stringify(r));assert.notEqual(r.data.knowledge_grounded,true);}else{assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.draft_only,true);assert.equal(r.data.knowledge_grounded,true);assert(r.data.citation_lineage.evidence_chunk_ids.length);assert(r.data.result.suggestions.length);}assert.equal(f.rows.messages.length,before);}finally{delete f.rejectAssistClaims;globalThis.fetch=realFetch;}
});

for(const denied of [false,true])test('Task1B Knowledge Helper uses existing knowledge grant without borrowing policy scope: '+denied,async()=>{
 const x=await originalAggregationFixture('none',true);try{if(denied){const g=JSON.parse(f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION);g.bindings[0].operations=['policy'];f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify(g);}const r=await x.send('helper','什麼是四電一腦？');if(denied){assert(r.status>=400,JSON.stringify(r));assert.equal(x.posts(),0);}else{assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.result.status,'available');assert(r.data.result.evidence.every(e=>e.document_id===r.data.selected_document_id && e.chunk_id));assert.equal(r.data.reference_authority.provenance.currentness,'unknown');}}finally{globalThis.fetch=realFetch;}
});

test('Task1C complete Inbox bounded slow DB admission still returns useful full evidence with unchanged RAG allowance',async()=>{
 const x=await ragApiInboxFixture(),from=f.db.from,fetcher=globalThis.fetch;let reads=0,rag=0,aborted=false;const started=Date.now();
 f.db.from=function(table){const q=from.call(this,table),then=q.then;q.then=function(resolve,reject){reads++;return new Promise(done=>setTimeout(done,250)).then(()=>({then:then.bind(q)})).then(resolve,reject);};return q;};
 globalThis.fetch=async(url,init)=>{if(String(url)===x.endpoint){rag++;aborted=init.signal.aborted;}return fetcher(url,init);};
 try{const r=await x.send('knowledge');assert.equal(r.status,200,JSON.stringify(r));assert(r.data.results.length>0);assert.equal(aborted,false);assert.equal(rag,1);assert(Date.now()-started<12000,'useful full handler should fit former shared deadline after read de-duplication');assert(reads>0);}finally{globalThis.fetch=realFetch;}
});
test('Task1C expired accounting admission fails before dispatch even when its DB read later resolves',async()=>{
 const x=await ragApiInboxFixture(),from=f.db.from,savedLog=console.log;let admission=false,delayed=false,rag=0;const events=[];
 console.log=value=>{try{const e=JSON.parse(value);events.push(e);if(e.endpoint==='kb-stage'&&e.stage==='accounting_admission'&&e.outcome==='start')admission=true;}catch{}};
 f.db.from=function(table){const q=from.call(this,table),then=q.then;q.then=function(resolve,reject){return (async()=>{if(admission&&!delayed){delayed=true;await new Promise(r=>setTimeout(r,12500));}return await {then:then.bind(q)};})().then(resolve,reject);};return q;};
 globalThis.fetch=async()=>{rag++;throw Error('No provider dispatch after expired admission');};
 try{const r=await x.send('knowledge');assert.equal(r.status,504);assert.equal(r.data.error,'kb_api_timeout');await new Promise(r=>setTimeout(r,600));assert.equal(rag,0);assert.equal(x.models(),0);assert(events.some(e=>e.stage==='accounting_admission'&&e.outcome==='abort'));}finally{console.log=savedLog;globalThis.fetch=realFetch;}
});
for(const revoked of ['membership','grant','channel'])test('Task1C final permission recheck survives de-duplication after remote preparation: '+revoked,async()=>{
 const x=await ragApiInboxFixture(),savedLog=console.log,up=globalThis.fetch;let rag=0,changed=false;
 console.log=(...args)=>{for(const a of args){try{const e=JSON.parse(a);if(!changed&&e.endpoint==='kb-stage'&&e.stage==='remote_preparation'&&e.outcome==='complete'){changed=true;if(revoked==='membership')f.rows.company_membership[0].is_active=false;if(revoked==='grant')delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;if(revoked==='channel')f.rows.channel_config[0].is_active=false;}}catch{}}};
 globalThis.fetch=async(url,init)=>{if(String(url)===x.endpoint)rag++;return up(url,init);};
 try{const r=await x.send('knowledge');assert(changed);assert.equal(r.status,403,JSON.stringify(r));assert.equal(rag,0);assert.equal(x.models(),0);}finally{console.log=savedLog;globalThis.fetch=realFetch;}
});

test('Task1C full handler admission and RAG have independent bounds and produce useful evidence beyond old shared deadline',async()=>{
 const x=await ragApiInboxFixture(),from=f.db.from,up=globalThis.fetch,log=console.log;let inAdmission=false,delayed=false,posts=0;const started=Date.now();
 console.log=value=>{try{const e=JSON.parse(value);if(e.endpoint==='kb-stage'&&e.stage==='accounting_admission'&&e.outcome==='start')inAdmission=true;}catch{}};
 f.db.from=function(table){const q=from.call(this,table),then=q.then;q.then=function(resolve,reject){return (async()=>{if(inAdmission&&!delayed){delayed=true;await new Promise(r=>setTimeout(r,9000));}return await {then:then.bind(q)};})().then(resolve,reject);};return q;};
 globalThis.fetch=async(url,init)=>{if(String(url)===x.endpoint){posts++;assert.equal(init.signal.aborted,false);await new Promise((resolve,reject)=>{const done=()=>{init.signal.removeEventListener('abort',abort);resolve();};const timer=setTimeout(done,4000);const abort=()=>{clearTimeout(timer);reject(new DOMException('fixture cancelled','AbortError'));};init.signal.addEventListener('abort',abort,{once:true});});}return up(url,init);};
 try{const r=await x.send('knowledge');assert.equal(r.status,200,JSON.stringify(r));assert(r.data.results.length>0);assert.equal(posts,1);assert(Date.now()-started>=13000);assert(Date.now()-started<36000);}finally{console.log=log;globalThis.fetch=realFetch;}
});

// Exact full-handler post-generation branches; no claim about the unavailable
// historical Vertex JSON. External provider fixtures remain isolated.
for(const [label,options,stage,attempts] of [
 ['json',{rawAssessment:'{"status":'},'policy_json',1],
 ['schema',{assessment:{status:'compliant',summary:42,issues:[]}},'policy_schema',1],
 ['severity',{assessment:{status:'warning',summary:'Requires review',issues:[{excerpt:'pause',policy_label:'E1',severity:'violation'}]}},'policy_severity_consistency',1],
 ['mixed-severity',{assessment:{status:'warning',summary:'Requires review',issues:[{excerpt:'pause',policy_label:'E1',severity:'warning'},{excerpt:'pause',policy_label:'E1',severity:'violation'}]}},'policy_severity_consistency',1],
 ['local-grounding',{assessment:{status:'compliant',summary:'The fee is HK$500.',issues:[]}},'local_grounding',1],
 ['verifier-rejection',{status:'compliant',verifier:{grounded:false,unsupported_claims:['unsupported'],evidence_ids:['E1'],resolution:'unsupported'}},'independent_verifier',2],
 ['verifier-schema',{status:'compliant',verifier:{grounded:true,unsupported_claims:[],evidence_ids:['E1'],resolution:'supported',extra:true}},'verifier_schema',2],
])test('Director full Policy rejection classification: '+label,async()=>{
 const x=await policyOutputFixture(options);try{const r=await x.send();assert.equal(r.status,502,JSON.stringify(r));assert.equal(r.data.rejection_stage,stage,JSON.stringify(r));assert.equal(x.requests.length,attempts);assert(!r.data.result);assert(!JSON.stringify(r.data).includes('HK$500'));}finally{globalThis.fetch=realFetch;}
});
for(const fault of ['foreign-ticket','foreign-response','inactive-membership','no-match'])test('Director Policy authority boundary: '+fault,async()=>{
 const x=await setupInbox(fault);try{const r=await x.send('policy');if(fault==='no-match'){assert.equal(r.status,200);assert.equal(r.data.result.status,'insufficient_evidence');assert.equal(x.model(),0);}else{assert(r.status>=400);assert.notEqual(r.data.result?.status,'compliant');}}finally{globalThis.fetch=realFetch;}
});

function task3BoundedDocuments(count) {
 return Array.from({length:count},(_,i)=>{
  const document_id='task3-document-'+i,version_id='task3-version-'+i;
  const chunk=(n,chunk_type)=>({document_id,version_id,chunk_id:document_id+'-chunk-'+n,
    chunk_type,content:'Isolated subscription option '+i+' evidence '+n,score:.9});
  return {document_id,version_id,title:'Isolated subscription option '+i,source_type:'Product',
    document_score:.9,summary:chunk(0,'rag_summary'),evidence:[1,2,3].map(n=>chunk(n,'full_content'))};
 });
}

for(const count of [5,6,10,11])test('Task3 exact '+count+' returned documents through attested and original RAG API binders and parser',async()=>{
 const documents=task3BoundedDocuments(count);
 const assertCanonical=async search=>{
  const r=await search();
  assert.equal(r.success,count<=10,JSON.stringify(r.failure??r.error_code));
  if(count<=10){
   assert.equal(r.documents.length,count);
   assert.deepEqual(r.documents.flatMap(d=>d.chunks.map(c=>c.chunk_id)),
    documents.flatMap(d=>[d.summary,...d.evidence].map(c=>c.chunk_id)));
  }else assert.equal(r.chunks?.length??0,0);
 };
 const attested=await embeddingFixture('none',{documents});
 globalThis.fetch=attested.upstream;
 try{
  const scoped=await resolveTenantScope(attested.c.id,undefined,attested.c.company_id);
  await assertCanonical(()=>fetchKBRag({query:'subscription options',top_k:3},scoped.scope,resolveKBEndpoint(),
    {uatContext:{conversationId:attested.c.id,operationId:crypto.randomUUID()}}));
  assert.equal(attested.posts(),1);
 }finally{globalThis.fetch=realFetch;}
 const original=await originalAggregationFixture('none',false,{success:true,context_found:true,selected_documents:documents,citations:[]});
 try{await assertCanonical(()=>original.search('subscription options'));assert.equal(original.posts(),1);}
 finally{globalThis.fetch=realFetch;}
});

for(const [count,fault] of [[5,'none'],[6,'none'],[10,'none'],[11,'overflow'],
 [10,'missing'],[10,'duplicate'],[10,'cross-batch-duplicate'],[10,'foreign'],[10,'version'],
 [10,'owner'],[10,'content'],[10,'timeout'],[10,'revoked'],[10,'http']])test('Task3 live metadata '+count+' documents / '+fault,async()=>{
 const x=await liveMetadataFixture(),docs=task3BoundedDocuments(count),all=new Map(),versions=new Map(),chunks=new Map();
 const tenant={company_id:34,tenant_id:'fixture-remote-tenant'};
 const chunkBatches=[],docBatches=[];let posts=0;
 for(const d of docs){
  const snapshot=[d.summary,...d.evidence].map(chunk=>chunk.content).join(' ');
  const hash=await fixtureDigest(snapshot);
  all.set(d.document_id,{...tenant,id:d.document_id,name:d.title,source_type:d.source_type,status:'published',
    available_to_live_console:true,production_vector_status:'indexed',active_version_id:d.version_id,content_hash:hash});
  versions.set(d.version_id,{...tenant,id:d.version_id,document_id:d.document_id,review_status:'approved',
    vector_status:'generated',content_hash:hash,raw_content_snapshot:snapshot});
  for(const c of [d.summary,...d.evidence])chunks.set(c.chunk_id,{...tenant,id:c.chunk_id,document_id:d.document_id,
    version_id:d.version_id,chunk_type:c.chunk_type,chunk_text:c.content,environment:'production',status:'active',
    embedding_status:'generated',embedding_dimensions:1,embedding_vector:[.1]});
 }
 const transport=async(url,init)=>{
  if(init.method==='POST'){
   posts++;assert.equal(String(url),x.endpoint);
   return Response.json({success:true,context_found:true,selected_documents:docs,citations:[]});
  }
  assert.equal(init.method,'GET');
  assert.equal(new Headers(init.headers).get('authorization'),'Bearer isolated-existing-metadata-bearer');
  const u=new URL(url),entity=u.pathname.split('/').at(-1);
  if(!u.searchParams.has('q'))return Response.json([[...all.values()][0]]);
  const query=JSON.parse(u.searchParams.get('q')),ids=query.id.$in;
  assert.equal(query.company_id,34);assert(ids.length<=20);assert.equal(+u.searchParams.get('_limit'),ids.length);
  if(entity==='KBDocument'){docBatches.push(ids.length);return Response.json(ids.map(id=>all.get(id)));}
  if(entity==='KBDocumentVersion')return Response.json(ids.map(id=>versions.get(id)));
  assert.equal(entity,'KBVectorChunk');
  chunkBatches.push(ids.length);
  const rows=ids.map(id=>({...chunks.get(id)}));
  if(chunkBatches.length===2){
   if(fault==='missing')rows.pop();
   if(fault==='duplicate')rows[1]=rows[0];
   if(fault==='cross-batch-duplicate')rows[0]=[...chunks.values()][0];
   if(fault==='foreign')rows[0].tenant_id='foreign';
   if(fault==='version')rows[0].version_id='other-version';
   if(fault==='owner')rows[0].document_id='foreign-document';
   if(fault==='content')rows[0].chunk_text='Changed source';
   if(fault==='revoked')delete f.env.KB_RAG_TENANT_TOKENS_JSON;
   if(fault==='timeout')throw new DOMException('isolated second-batch timeout','TimeoutError');
   if(fault==='http')return Response.json({}, {status:403});
  }
  return Response.json(rows);
 };
 globalThis.fetch=transport;
 try{
  const scoped=await resolveTenantScope(x.c.id,undefined,x.c.company_id);
  const r=await fetchKBRag({query:'subscription options',top_k:3},scoped.scope,resolveKBEndpoint(),
    {uatContext:{conversationId:x.c.id,operationId:crypto.randomUUID()}});
  assert.equal(r.success,fault==='none',JSON.stringify(r.failure??r.error_code));assert.equal(posts,1);
  if(fault==='none'){
   assert.equal(r.documents.length,count);assert.equal(r.documents.flatMap(d=>d.chunks).length,count*4);
   assert.deepEqual(docBatches,[count,count]);
  }else{assert.equal(r.documents?.length??0,0);assert.equal(r.chunks?.length??0,0);}
  assert.deepEqual(chunkBatches,count===11?[]:count===5?[20]:[20,count*4-20]);
 }finally{globalThis.fetch=realFetch;}
});


// The first managed Company remains isolated from the original two accounts
// and from the C3 synthetic registration. All transport/DB/provider are mocks.
test("managed Preview: authenticated own Company/Channel binding, signed send and real readback",async()=>{
 const account={email:"managed-admin@example.test",
  company:"bdb07806-be44-499c-bfcb-b08afac2d213",
  channel:"99b7e832-0da8-4a44-8738-2e5fe9cb9685"};
 setup(account);
 f.rows.company_kb_tenant_binding=[{company_id:account.company,kb_tenant_id:"50",
   is_active:true,revision:2,api_key_secret_ref:crypto.randomUUID()}];
 const ready=await request({action:"readiness"});
 assert.equal(ready.status,200,JSON.stringify(ready));
 assert.equal(ready.data.execution_class,MANAGED_PREVIEW_CLASS);
 assert.equal(ready.data.company_id,account.company);
 assert.equal(ready.data.channel_id,account.channel);
 assert.equal(ready.data.execution_ready,true);
 assert.equal(ready.data.kb_retrieval_verified,false);
 assert.equal(f.rpc.length,0,"must not borrow the C3 synthetic registration");
 const empty=await request({action:"history"});
 assert.equal(empty.status,200);
 assert.deepEqual(empty.data.history,[]);
 const messageId=crypto.randomUUID(),content="Please compare options for my business.";
 const sent=await request({action:"original_preview_send",client_message_id:messageId,query:content});
 assert.equal(sent.status,200,JSON.stringify(sent));
 const c=f.rows.conversations[0];
 assert.equal(c.company_id,account.company);
 assert.equal(c.channel_config_id,account.channel);
 assert.equal(c.metadata_source.execution_class,MANAGED_PREVIEW_CLASS);
 assert.equal(c.metadata_source.exclude_training,true);
 assert.notEqual(c.metadata_source.synthetic,true);
 assert.equal(await verifyManagedPreview(f.db,c),true);
 assert.equal(await trustedDispatchScope(f.db,account.company,c.id),"legacy");
 assert.equal(f.provider,1);
 const loaded=await request({action:"load",test_conversation_id:c.id});
 assert.equal(loaded.status,200,JSON.stringify(loaded));
 assert.equal(loaded.data.read_only,false);
 assert.equal(loaded.data.messages.find(m=>m.role==="assistant").content,"Isolated provider reply");
 const replay=await request({action:"original_preview_send",
  test_conversation_id:c.id,client_message_id:messageId,query:content});
 assert.equal(replay.status,200,JSON.stringify(replay));
 assert.equal(replay.data.idempotent,true);
 assert.equal(f.provider,1);
 // Original served Console sends action="send" for newly managed Companies.
 // Reconcile the exact same Visitor idempotently under the signed authority.
 const legacy=await request({action:"send",test_conversation_id:c.id,client_message_id:messageId,query:content});
 assert.equal(legacy.status,200,JSON.stringify(legacy));
 assert.equal(legacy.data.idempotent,true);
 assert.equal(legacy.data.delivery_receipt.client_message_id,messageId);
 assert.equal(f.provider,1);
 assert.equal(f.rows.conversations.length,1);
 f.rows.user_roles=[{user_id:f.user.id,role:'admin'}];
 const admit=()=>authenticatedInboxAuthority(f.db,f.user.id,account.company,c.id,'knowledge');
 const token=await admit();
 assert.equal(await trustedDispatchScope(f.db,account.company,c.id,token),'authenticated_inbox');
 await assert.rejects(()=>authenticatedInboxAuthority(f.db,f.user.id,account.company,c.id,'policy'));
 const base=structuredClone(c);
 const restore=()=>{
  Object.assign(c,structuredClone(base));
  f.rows.company_kb_tenant_binding[0].revision=2;
  f.rows.company_kb_tenant_binding[0].is_active=true;
  f.rows.company_membership[0].role="admin";
  f.rows.channel_config[0].is_active=true;
  f.rows.visitor_session[0].visitor_metadata.owner_user_id=f.user.id;
 };
 for(const mutate of [
   ()=>{c.metadata_source.managed_preview_authority.signature="0".repeat(64)},
   ()=>{c.metadata_source.owner_user_id=crypto.randomUUID()},
   ()=>{c.channel_config_id=crypto.randomUUID()},
   ()=>{c.metadata_source.managed_preview_authority.revision=999},
   ()=>{f.rows.company_kb_tenant_binding[0].revision=3},
   ()=>{f.rows.company_kb_tenant_binding[0].is_active=false},
   ()=>{f.rows.company_membership[0].role="agent"},
   ()=>{f.rows.channel_config[0].is_active=false},
   ()=>{f.rows.visitor_session[0].visitor_metadata.owner_user_id=crypto.randomUUID()}
 ]){restore();mutate();await assert.rejects(()=>trustedDispatchScope(f.db,account.company,c.id));
    await assert.rejects(admit);
    await assert.rejects(()=>trustedDispatchScope(f.db,account.company,c.id,token));
 }
 restore();
 c.metadata_source.original_preview_authority={};
 await assert.rejects(admit);
 restore();
 delete c.metadata_source.managed_preview_authority;
 await assert.rejects(admit);
 restore();
 c.metadata_source={};
 await assert.rejects(()=>trustedDispatchScope(f.db,account.company,c.id,token));
 restore();
});
test("managed Preview: missing/revoked binding and tenant spoof never authorize",async()=>{
 const account={email:"managed-admin@example.test",
  company:"bdb07806-be44-499c-bfcb-b08afac2d213",
  channel:"99b7e832-0da8-4a44-8738-2e5fe9cb9685"};
 setup(account);
 const missing=await request({action:"readiness"});
 assert.notEqual(missing.status,200);
 assert.equal(f.rows.conversations.length,0);
 f.rows.company_kb_tenant_binding=[{company_id:account.company,kb_tenant_id:"50",
  is_active:false,revision:2,api_key_secret_ref:crypto.randomUUID()}];
 assert.notEqual((await request({action:"readiness"})).status,200);
 assert.equal((await request({action:"history",company_id:account.company})).status,400);
 f.rows.company_kb_tenant_binding[0].is_active=true;
 f.rows.company_kb_tenant_binding[0].api_key_secret_ref=null;
 assert.notEqual((await request({action:"readiness"})).status,200);
 assert.equal(f.provider,0);
 assert.equal(f.rows.conversations.length,0);
});

test("managed Preview first Visitor on original served send action: creates signed own Ticket exactly once",async()=>{
  const account={email:"managed-admin@example.test",
    company:"bdb07806-be44-499c-bfcb-b08afac2d213",
    channel:"99b7e832-0da8-4a44-8738-2e5fe9cb9685"};
  setup(account);
  f.rows.company_kb_tenant_binding=[{company_id:account.company,kb_tenant_id:"50",
    is_active:true,revision:2,api_key_secret_ref:crypto.randomUUID()}];
  const id=crypto.randomUUID(),query="Please compare options for my business.";
  const first=await request({action:"send",client_message_id:id,query});
  assert.equal(first.status,200,JSON.stringify(first));
  assert.equal(f.rows.visitor_session.length,1);
  assert.equal(f.rows.conversations.length,1);
  const c=f.rows.conversations[0];
  assert.equal(c.company_id,account.company);
  assert.equal(c.channel_config_id,account.channel);
  assert.equal(c.metadata_source.execution_class,MANAGED_PREVIEW_CLASS);
  assert.equal(c.metadata_source.exclude_training,true);
  assert.equal(await verifyManagedPreview(f.db,c),true);
  assert.equal(first.data.delivery_receipt.persisted,true);
  assert.equal(first.data.delivery_receipt.client_message_id,id);
  assert.equal(first.data.delivery_receipt.conversation_id,c.id);
  assert.equal(f.rows.messages.filter(m=>m.role==="visitor").length,1);
  assert.equal(f.provider,1);
  const repeat=await request({action:"send",test_conversation_id:c.id,client_message_id:id,query});
  assert.equal(repeat.status,200,JSON.stringify(repeat));
  assert.equal(repeat.data.idempotent,true);
  assert.equal(repeat.data.delivery_receipt.visitor_message_id,first.data.delivery_receipt.visitor_message_id);
  assert.equal(f.rows.visitor_session.length,1);
  assert.equal(f.rows.conversations.length,1);
  assert.equal(f.rows.messages.filter(m=>m.role==="visitor").length,1);
  assert.equal(f.provider,1);
  assert.equal(f.rpc.length,0,"never borrowed the synthetic C3 account");
});
for(const mode of ['legacy','scoped','body-false','legacy-verdict','schema-partial'])test('V285 actual Assist coverage contract '+mode,async()=>{
 const question='How do I configure LINE login?';
 const semantic=providerWireV8({language:'en',intent:'merchant_facts',requested_facts:[],demands:[{question,source_quote:question,subject_refs:[],source_type:'policy',requested_facts:[],constraints:{},customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}]});
 const text='Open LINE Developers, create a Provider and a LINE Login channel. '+ 'Source details. '.repeat(108);
 const docs=[{document_id:'line-guide',version_id:'line-v1',title:'LINE Login',source_type:'Other',document_score:.99,evidence:[0,2,1].map(i=>({chunk_id:'line-'+i,chunk_index:i,chunk_type:'full_content',score:.99-i*.01,content:text}))}];
 const verifier={grounded:true,unsupported_claims:[],evidence_ids:['E1','E2'],resolution:'supported',demand_resolutions:[{demand_id:'demand-1',status:'supported',evidence_ids:['E1','E2']}],...(['scoped','schema-partial'].includes(mode)?{body_scope_valid:true}:mode==='body-false'?{body_scope_valid:false}:{})};
 if(mode==='schema-partial'){verifier.resolution='partial';verifier.demand_resolutions[0].status='partial';}
 const x=await setupInbox('none',{documents:docs},semantic,{scopeAnswer:mode!=='legacy',suggestions:[{content:mode==='legacy'?'Create the channel and setup is complete.':'The verified initial steps are to open LINE Developers, create a Provider and a LINE Login channel. Remaining settings are not verified.',tone_label:'Informative'}],verifier});
 f.rows.rag_trace=[];
 f.rows.messages=[{id:'10000000-0000-4000-8000-000000000001',conversation_id:x.c.id,role:'visitor',content:question,created_at:'2026-11-14T00:00:00Z',metadata:{},is_recalled:false}];
 try{const before=JSON.stringify(f.rows.messages),r=await x.send('suggest_reply',question,'conversation');
 if(['scoped','schema-partial'].includes(mode)){assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.grounding_verification.question_resolution,'partial');assert.equal(r.data.grounding_verification.coverage_scope.cap_reason,mode==='scoped'?'status_capped_by_server':null);assert(!r.data.result.suggestions[0].content.includes('setup or activation'));const schema=x.modelRequests.find(r=>r.generationConfig?.responseSchema?.properties?.grounded).generationConfig.responseSchema;assert.deepEqual(schema.properties.resolution.enum,['partial','unsupported']);assert.match(r.data.result.suggestions[0].content,/This covers only/);}
 else assert(r.status>=400,JSON.stringify(r));
 if(mode==='body-false'){const trace=f.rows.rag_trace??[];assert(trace.some(row=>row.retrieved_chunks?.stage==='assist_grounding_reviewer_specifics'&&row.retrieved_chunks.payload.body?.includes('answer_body_scope_unverified')));assert(trace.some(row=>row.retrieved_chunks?.stage==='assist_grounding_verdict'&&row.retrieved_chunks.payload.body?.includes('grounding_rejection')),
 JSON.stringify(trace.map(row=>({stage:row.retrieved_chunks?.stage,
  capture_state:row.retrieved_chunks?.payload?.capture_state,
  fired_condition:row.retrieved_chunks?.decision_receipt?.fired_condition}))));}

 assert.equal(JSON.stringify(f.rows.messages),before);assert.equal(x.posts(),1);assert(x.model()<=3);
 }finally{globalThis.fetch=realFetch;}
});

const v286AssistCapture=JSON.parse(readFileSync(new URL('./fixtures/v286-line-captured.json',import.meta.url),'utf8'));
for(const mode of ['accept','reject','empty','length'])test('V286 actual Assist final rendering '+mode,async()=>{
 const question='如何使用LINE快速登入？';
 const semantic=providerWireV8({language:'zh-TW',intent:'merchant_facts',requested_facts:[],demands:[{question,source_quote:question,subject_refs:[],source_type:'policy',requested_facts:[],constraints:{},customer_correction:false,explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}]});
 const verifier={grounded:mode!=='reject',unsupported_claims:mode==='reject'?['並將其填入您的ebixPRO後台即可。']:[],evidence_ids:['E1'],resolution:mode==='reject'?'unsupported':'partial',body_scope_valid:mode!=='reject',demand_resolutions:[{demand_id:'demand-1',status:'partial',evidence_ids:['E1']}]};
 const body=mode==='empty'?'   ':mode==='length'?'資料'.repeat(600):v286AssistCapture.candidate;
 const x=await setupInbox('none',{documents:structuredClone(v286AssistCapture.raw.selected_documents).map(d=>({...d,version_id:'isolated-attestation-version'}))},semantic,{suggestions:[{content:body,tone_label:'Informative'}],verifier});
 f.rows.rag_trace=[];f.rows.upstream_call_log=[];f.rows.messages=[{id:crypto.randomUUID(),conversation_id:x.c.id,role:'visitor',content:question,created_at:'2026-11-14T00:00:00Z',metadata:{},is_recalled:false}];
 try{const before=JSON.stringify(f.rows.messages),r=await x.send('suggest_reply',question,'conversation');
 const reviewers=x.modelRequests.filter(r=>r.generationConfig?.responseSchema?.properties?.grounded);
 if(mode==='accept'){
  assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.draft_only,true);const delivered=r.data.result.suggestions;
  const payload=JSON.parse(reviewers[0].contents[0].parts[0].text);assert.deepEqual(JSON.parse(payload.proposed_claims).suggestions,delivered);
  assert(delivered[0].content.endsWith(v286AssistCapture.candidate));assert.match(delivered[0].content,/以下只涵蓋/);
  assert(reviewers[0].systemInstruction.parts[0].text.includes(readFileSync(new URL('./fixtures/v286-reviewer-instruction.txt',import.meta.url),'utf8').trimEnd()));
 }else{
  assert(r.status>=400,JSON.stringify(r));if(mode==='empty'||mode==='length'){assert.equal(reviewers.length,0);assert.equal(r.data.grounding_rejection_receipt.reason,mode==='empty'?'empty_output':'answer_rendered_length_exceeded');}
 }
 assert.equal(JSON.stringify(f.rows.messages),before);assert.equal(x.posts(),1);assert(x.model()<=3);
 const usage=f.rows.upstream_call_log.filter(row=>row.request_payload?.request_id?.startsWith('agent-assist:suggest_reply:'));assert.equal(usage.length,1);
 }finally{globalThis.fetch=realFetch;}
});

// R3: real Agent Assist handler, reusing the isolated generate-reply run's
// readback (job 139650770306; original SaaS correction). Only conversation
// identity is rebound to the existing authenticated test ticket; the source
// messages, values, revisions and lifecycle states are not invented.
// No external provider/KB, production data, or Hosted acceptance.
const p1PartitionAssistReadback = {"job":139650770306,"case_id":"SYNTHETIC-saas-correction","manifest":"b1b820e5bc8fcda0365d5738d4b973c1193c3c49953c70de93daf24ca158e3ba","turns":[{"id":"00000000-0000-4000-8000-000000900420","content":"We need three licenses for this team."},{"id":"00000000-0000-4000-8000-000000900421","content":"Correction: keep two licenses; postpone the third."},{"id":"00000000-0000-4000-8000-000000900422","content":"How many licenses are currently retained, and what was postponed?"}],"state":{"version":"commerce-state-1.0.0","language":"en","current_intent":null,"current_topic":null,"current_industry":null,"latest_corrections":[],"unresolved_items":[],"customer_constraints":{},"entities":[{"entity_id":"generic:licenses","category":"subscription","brand":null,"model":null,"quantity":2,"status":"tentative","attributes":{"semantic_frame_version":"commerce-semantic-1.0.0","semantic_operation":"ADD_ITEM","product_name":"licenses","customer_subject_aliases":["licenses"],"commerce_kind":"subscription","unit":"licenses","sku":null,"semantic_confidence":0.98,"semantic_transaction_state":"unknown","semantic_payment_state":"unknown","semantic_booking_state":"unknown","semantic_fulfillment_state":"unknown","semantic_attributes":{},"capabilities":{"requires_delivery":false,"supports_pickup":false,"requires_installation":false,"requires_booking":false,"requires_quote":false,"requires_site_check":false,"digital_fulfilment":false,"recurring_billing":false,"rental_return":false,"customization":false},"quantity_basis":"customer_explicit"},"constraints":{"customer_inactive_unit_count":1,"customer_inactive_unit_status":"deferred"},"provenance":{"source_type":"customer","source_message_id":"00000000-0000-4000-8000-000000900421","recorded_at":"2026-10-14T01:00:01.001Z"}},{"entity_id":"generic:licenses:unit-status:00000000-0000-4000-8000-000000900421","category":"subscription","brand":null,"model":null,"quantity":1,"status":"deferred","attributes":{"semantic_frame_version":"commerce-semantic-1.0.0","semantic_operation":"ADD_ITEM","product_name":"licenses","customer_subject_aliases":["licenses"],"commerce_kind":"subscription","unit":"licenses","sku":null,"semantic_confidence":0.98,"semantic_transaction_state":"unknown","semantic_payment_state":"unknown","semantic_booking_state":"unknown","semantic_fulfillment_state":"unknown","semantic_attributes":{},"capabilities":{"requires_delivery":false,"supports_pickup":false,"requires_installation":false,"requires_booking":false,"requires_quote":false,"requires_site_check":false,"digital_fulfilment":false,"recurring_billing":false,"rental_return":false,"customization":false},"quantity_basis":"customer_explicit","customer_part_of_entity_id":"generic:licenses","customer_unit_partition":"source_bound_status"},"constraints":{"source_bound_partial_unit":true},"provenance":{"source_type":"customer","source_message_id":"00000000-0000-4000-8000-000000900421","recorded_at":"2026-10-14T01:00:01.001Z"}}],"quotes":[],"delivery":{"confirmed":false},"installation":{"items":[],"site_conditions":{},"pending_checks":[]},"conversion":{"funnel_stage":"discovery","quotation_status":"none","order_status":"none","payment_status":"none","confirmed_entity_ids":[],"tentative_entity_ids":["generic:licenses"],"cancelled_entity_ids":[],"next_best_action":null},"metadata":{}},"memory":{"version":"conversation-memory-1.0.0","memory_revision":5,"conversation_id":"00000000-0000-4000-8000-000000000002","company_id":"3d6e17b5-ec79-4f75-aa7f-eaa824ff8493","source_message_id":"00000000-0000-4000-8000-000000900422","commerce_state_revision":2,"current_goal":"licenses: 2 licenses; licenses: 1 licenses (deferred)","current_goal_source_message_id":null,"question_lifecycle":[{"source_message_id":"00000000-0000-4000-8000-000000900420","text":"I've noted licenses at 3 licenses.","status":"pending","entity_id":"generic:licenses","resolution_source_message_id":"00000000-0000-4000-8000-000000901420","resolution":"customer information required"},{"source_message_id":"00000000-0000-4000-8000-000000900422","text":"How many licenses are currently retained, and what was postponed?","status":"resolved","entity_id":null,"resolution_source_message_id":"00000000-0000-4000-8000-000000901422","resolution":"canonical_memory_recall"}],"active_entities":[{"entity_id":"generic:licenses","type":"subscription","brand":null,"model":null,"quantity":2,"requested_quantity":2,"status":"active","region":null,"current_requirements":{"semantic_frame_version":"commerce-semantic-1.0.0","semantic_operation":"ADD_ITEM","product_name":"licenses","customer_subject_aliases":["licenses"],"commerce_kind":"subscription","unit":"licenses","sku":null,"semantic_confidence":0.98,"semantic_transaction_state":"unknown","semantic_payment_state":"unknown","semantic_booking_state":"unknown","semantic_fulfillment_state":"unknown","semantic_attributes":{},"capabilities":{"requires_delivery":false,"supports_pickup":false,"requires_installation":false,"requires_booking":false,"requires_quote":false,"requires_site_check":false,"digital_fulfilment":false,"recurring_billing":false,"rental_return":false,"customization":false},"quantity_basis":"customer_explicit","customer_inactive_unit_count":1,"customer_inactive_unit_status":"deferred"},"transaction_state":{"confirmed":false,"tentative":true}}],"latest_corrections":["Correction: keep two licenses; postpone the third."],"current_customer_facts":[{"key":"entity:generic:licenses:quantity","value":2,"authority":"canonical_commerce","source_message_id":"00000000-0000-4000-8000-000000900421","entity_id":"generic:licenses","region":null}],"customer_preferences":[],"active_constraints":[],"current_regions":[],"transaction_summary":{"quotation":"none","order":"none","payment":"none","delivery":"not_confirmed","installation":"unknown"},"historical_facts":[],"cancelled_or_superseded":[{"key":"entity:generic:licenses:unit-status:00000000-0000-4000-8000-000000900421","value":"deferred","authority":"canonical_commerce","source_message_id":"00000000-0000-4000-8000-000000900421","entity_id":"generic:licenses:unit-status:00000000-0000-4000-8000-000000900421","region":null}],"open_questions":["I've noted licenses at 3 licenses."],"pending_actions":[],"prior_topics":["We need three licenses for this team","Correction: keep two licenses; postpone the third"],"current_topic":"How many licenses are currently retained  and what was postponed","current_topic_source_message_id":null,"grounded_reference_lineage":[],"handoff_relevant_state":{"current_goal":"licenses: 2 licenses; licenses: 1 licenses (deferred)","active_entity_ids":["generic:licenses"],"open_questions":["I've noted licenses at 3 licenses."],"pending_actions":[]},"updated_from_turn":3,"updated_at":"2026-10-14T01:00:02.002Z"},"commerce_revision":2,"commerce_source_message_id":"00000000-0000-4000-8000-000000900421","expected":"Recorded your requirements for licenses: retained 2 licenses; deferred requirement: 1 licenses."};
for(const mode of ['verified','invalid-memory-hash','changed-source-quantity'])test('P1 R3 actual Agent Assist partition draft '+mode,async()=>{
 const base=structuredClone(p1PartitionAssistReadback);
 const question=base.turns[2].content;
 const semantic=providerWireV8({language:'en',intent:'customer_fact_recall',
  requested_facts:['quantity','entity_status'],
  referents:[{ref:'licenses',source:'prior_turn',confidence:.98}],
  demands:[{question,source_quote:question,subject_refs:['licenses'],source_type:'general',
   requested_facts:['quantity','entity_status'],constraints:{},customer_correction:false,
   explicit_negations:[],ambiguity:{is_ambiguous:false,reasons:[],clarification_question:null}}]});
 const x=await setupInbox('none',{},semantic);
 try {
  assert.equal(x.c.company_id,base.memory.company_id);
  const conv=x.c.id;
  // Keep the fixture chronology consistent with the captured source receipt.
  f.rows.messages=base.turns.map((v,i)=>({id:v.id,conversation_id:conv,role:'visitor',
    content:mode==='changed-source-quantity'&&i===1?'Correction: keep nine licenses; postpone the third.':v.content,
    created_at:['2026-10-14T01:00:00.000Z','2026-10-14T01:00:01.001Z','2026-10-14T01:00:02.002Z'][i],
    is_recalled:false,metadata:{}})).reverse();
  const memory={...base.memory,conversation_id:conv};
  f.rows.conversation_memory_state=[{conversation_id:conv,company_id:x.c.company_id,
    revision:memory.memory_revision,source_message_id:memory.source_message_id,
    commerce_state_revision:memory.commerce_state_revision,memory,
    memory_hash:mode==='invalid-memory-hash'?'invalid':await fixtureDigest(JSON.stringify(memory))}];
  f.rows.conversation_commerce_state=[{conversation_id:conv,company_id:x.c.company_id,
    revision:base.commerce_revision,source_message_id:base.commerce_source_message_id,state:base.state}];
  f.rows.rag_trace=[];
  const snapshot=JSON.stringify([f.rows.messages,f.rows.conversation_commerce_state,f.rows.conversation_memory_state,x.c]);
  const result=await x.send('suggest_reply',question,'conversation');
  if(mode==='verified'){
    assert.equal(result.status,200,JSON.stringify(result));
    assert.equal(result.data.success,true);
    assert.equal(result.data.draft_only,true);
    assert.equal(result.data.knowledge_grounded,false);
    assert.equal(result.data.recall_authority,'CANONICAL_COMMERCE_STATE');
    assert.equal(result.data.result.suggestions[0].content,base.expected);
  } else {
    assert.equal(result.status,409,JSON.stringify(result));
    assert.equal(result.data.success,false);
    assert.equal(result.data.error,mode==='invalid-memory-hash'?'assist_partition_readback_unverified':'assist_partition_source_unverified');
  }
  assert.equal(x.posts(),0,'partition draft cannot dispatch KB');
  assert.deepEqual(x.modelKinds(),{semantic:1,answer:0});
  assert.equal(f.rpc.length,0,'no customer commit or state mutation');
  assert.equal(JSON.stringify([f.rows.messages,f.rows.conversation_commerce_state,f.rows.conversation_memory_state,x.c]),snapshot);
  console.log('P1_R3_ASSIST_PARTITION|'+JSON.stringify({mode,status:result.status,semantic:x.modelKinds().semantic,answer:x.modelKinds().answer,kb:x.posts(),rpc:f.rpc.length}));
 }finally{globalThis.fetch=realFetch;}
});

test('KB49 transport window only applies to managed Preview and preserves explicit callers',()=>{
 const managed={managedPreview:true,managedBinding:true};
 assert.equal(kbTransportWindow(managed),24000);
 for(const scope of [{},{managedBinding:true},{managedPreview:true}])assert.equal(kbTransportWindow(scope),12000);
 assert.equal(kbTransportWindow(managed,500),500);
});

test('managed Inbox signed grant without legacy env map, denied on wrong scope, missing grant or changed revision',async()=>{
 const x=await embeddingFixture();
 const b=JSON.parse(f.env.ORIGINAL_WIDGET_PREVIEW_KB_AUTHORIZATION).bindings[0];
 const account={email:'admin@example.test',company:crypto.randomUUID(),channel:crypto.randomUUID()};
 setup(account);
 f.rows.company_kb_tenant_binding=[{company_id:account.company,kb_tenant_id:'49',is_active:true,revision:1,api_key_secret_ref:crypto.randomUUID()}];
 f.rows.user_roles=[{user_id:f.user.id,role:'admin'}];
 const sent=await request({action:'original_preview_send',client_message_id:crypto.randomUUID(),query:'How long is this skirt?'});
 assert.equal(sent.status,200);
 const c=f.rows.conversations[0];
 const auth=await authenticatedInboxAuthority(f.db,f.user.id,account.company,c.id,'knowledge');
 const body=JSON.stringify({...JSON.parse(x.request),company_id:49});
 const grant=async (tenant='49',actor=f.user.id)=>{
  const payload=JSON.stringify({...JSON.parse(b.attestation_payload),actor,company:account.company,channel:account.channel,tenant});
  const binding={...b,actor_id:f.user.id,company_id:account.company,channel_id:account.channel,tenant_id:tenant,
    operations:['knowledge'],allow_assist:false,attestation_payload:payload,attestation_signature:await signRemote(payload,x.secret)};
  f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION=JSON.stringify({version:1,bindings:[binding]});
 };
 delete f.env.KB_SINGAPORE_TENANT_MAP_JSON;
 delete f.env.AUTHENTICATED_INBOX_KB_AUTHORIZATION;
 const call=(revoke=false)=>accountedModelFetch(f.db,{...x.meta,companyId:account.company,conversationId:c.id,
  operationId:'kb:'+crypto.randomUUID(),request:body,legacyAuthority:auth},x.endpoint,{method:'POST',body},x.upstream,undefined,
  async(mode,permit)=>{
   const h=await prepareRemoteRetrieval(account.company,'49',x.secret,x.endpoint,x.upstream,undefined,'kb',body,mode,permit);
   if(revoke)f.rows.company_kb_tenant_binding[0].revision++;
   return h;
  });
 await assert.rejects(call);
 await grant('34');await assert.rejects(call);
 await grant('49',crypto.randomUUID());await assert.rejects(call);
 await grant();await assert.rejects(()=>call(true));
 assert.equal(x.posts(),0);
 f.rows.company_kb_tenant_binding[0].revision=1;
 assert.equal((await call()).status,200);
 assert.equal(x.posts(),1);
});

test('managed transport: delayed response, cancellation and hard stop without retry',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:100000});
 const windowMs=kbTransportWindow({managedBinding:true,managedPreview:true});
 for(const [delay,parentAbort] of [[16000,false],[25000,false],[16000,true]]){
  const parent=new AbortController(), budget=createKBRequestBudget(12000,parent.signal);
  let posts=0;
  try {
   const operation=budget.run(async()=>{
    budget.reset(windowMs);posts++;
    return await new Promise(resolve=>setTimeout(()=>resolve('response'),delay));
   });
   await Promise.resolve();
   t.mock.timers.tick(15001);
   assert.equal(budget.signal.aborted,false);
   if(parentAbort)parent.abort();
   t.mock.timers.tick(delay-15001);
   if(parentAbort || delay>windowMs)await assert.rejects(operation);
   else assert.equal(await operation,'response');
   assert.equal(posts,1);
  }finally{budget.dispose();}
 }
});

test('standalone without legacy env mapping requires a ticket before lookup',async()=>{
 const x=await setupInbox();
 delete f.env.KB_SINGAPORE_TENANT_MAP_JSON;
 const missing=await knowledgeHandler(new Request('https://isolated.invalid',{method:'POST',
  headers:{Authorization:'Bearer isolated',Origin:'https://console-chat-hub.lovable.app','Content-Type':'application/json'},
  body:JSON.stringify({query:'How long is this skirt?'})}));
 assert.equal(missing.status,403);
 assert.equal((await missing.json()).failure.code,'INBOX_CONVERSATION_REQUIRED');
 assert.equal(x.posts(),0);
});
