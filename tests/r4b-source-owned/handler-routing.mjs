/** Runs the unchanged original Handler fixture with additional R4(b) assertions.
 * External transports remain isolated; this is not Hosted or real-model proof.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const original = path.join(root, "tests/emergency-p0/chain.test.mjs");
const temporary = path.join(path.dirname(original), `.r4b-routing-${process.pid}.test.mjs`);
const extra = `
for (const [text,context] of [
 ['What information do you still need from me?','I need help with my subscription login.'],
 ['你還需要我提供哪些資料？','我想跟進絲巾退換問題。'],
 ['还需要我提供什么信息？','我想查询课程预约。'],
]) test('R4B-HANDLER source-owned requirements: '+text,async()=>{
 const source=uuid(850001);
 const f=fixture(text,{source,originalPreview:true,fullChain:true,history:[{id:uuid(850000),conversation_id:ticket,role:'visitor',content:context,is_recalled:false,created_at:'2026-10-14T00:59:00.000Z',metadata:{}}],
  semantic:providerWire({intent:'customer_context_update',requested_facts:[]},'NO_STATE_CHANGE')});
 const result=await f.run();
 assert.equal(result.status,200,JSON.stringify(result));
 assert.equal(result.body.response_route,'customer_context_update',JSON.stringify(result));
 assert(!result.body.degraded,'degraded fallback cannot prove the requirements route');
 assert.equal(f.commits.length,1,'requirements reply must commit exactly once');
 const reply=f.commits[0].content??f.commits[0].p_content??result.body.reply;
 assert.equal(typeof reply,'string');
 assert(!/appliance|家用電器|家用电器|roughly when you bought|大約購買時間|大约购买时间/i.test(reply),'industry requirements leaked: '+reply);
 assert(!f.requests.some(r=>r.url.includes('explicit_handoff_tx')),'requirements request performed handoff');
 const before=f.commits.length;await f.run();assert.equal(f.commits.length,before,'duplicate requirements reply committed');
 console.log('R4B_HANDLER_ASSERTION|'+JSON.stringify({case:text,status:'PASS',route:result.body.response_route,exactly_once:true,scope:'ISOLATED_REAL_HANDLER_NOT_HOSTED'}));
});
`;
try {
  fs.writeFileSync(temporary, fs.readFileSync(original, "utf8") + extra, { flag: "wx", mode: 0o600 });
  const result = spawnSync(process.execPath, ["--test", "--test-reporter=spec", "--test-name-pattern=^R4B-HANDLER", temporary],
    { cwd: root, env: process.env, encoding: "utf8", timeout: 180000, maxBuffer: 32 * 1024 * 1024 });
  process.stdout.write(result.stdout ?? "");
  process.stderr.write(result.stderr ?? "");
  if (result.error) process.stderr.write(String(result.error));
  process.exitCode = result.status ?? 1;
} finally {
  fs.rmSync(temporary, { force: true });
}
