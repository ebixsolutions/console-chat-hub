// Independent synthetic handler regressions; no exposed dataset or replay.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const root=path.resolve(new URL('..',import.meta.url).pathname);
assert(!process.env.P2C_DATA && !process.env.P2C_SHA,'exposed input is forbidden');
const dir=path.join(root,'tests/emergency-p0');
const chain=fs.readFileSync(path.join(dir,'chain.test.mjs'),'utf8');
assert.equal(createHash('sha256').update(chain).digest('hex'),'c46469b293648d735e8d8dd9384552c2b6b8cc4626d9f9b3b075e6b34cf76759');
const anchor="import test from 'node:test';";
assert.equal(chain.split(anchor).length,2);
const source=chain.replace(anchor,"import nodeTest from 'node:test';\nimport * as repairWire from './p2c-repair-wire.mjs';\nconst test=(name,...rest)=>String(name).startsWith('P2c ownership ')?nodeTest(name,...rest):undefined;")+
  '\n'+fs.readFileSync(path.join(dir,'p2c-repair.cases.mjs'),'utf8')+
  '\n'+fs.readFileSync(path.join(dir,'p2c-source-owned.cases.mjs'),'utf8');
const generated=path.join(dir,`.p2c-source-owned-${process.pid}.test.mjs`);
try {
  fs.writeFileSync(generated,source,{flag:'wx'});
  const result=spawnSync(process.execPath,['--test','--test-reporter=tap',generated],{cwd:root,env:process.env,stdio:'inherit'});
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
} finally {fs.rmSync(generated,{force:true});}
