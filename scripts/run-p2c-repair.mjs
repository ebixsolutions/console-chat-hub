// Engineering regressions only. No sealed dataset or formal runner is loaded.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const root=path.resolve(new URL('..',import.meta.url).pathname);
assert(!process.env.P2C_DATA && !process.env.P2C_SHA,'sealed input is forbidden in repair regressions');
const dir=path.join(root,'tests/emergency-p0');
const chain=fs.readFileSync(path.join(dir,'chain.test.mjs'),'utf8');
assert.equal(createHash('sha256').update(chain).digest('hex'),'cc2ed9fc82f5f311a4212c506e34cf5fb37acd9a53aed2a7e64af85b5b3ba600');
const anchor="import test from 'node:test';";
assert.equal(chain.split(anchor).length,2);
const source=chain.replace(anchor,"import nodeTest from 'node:test';\nimport * as repairWire from './p2c-repair-wire.mjs';\nconst test=(name,...rest)=>String(name).startsWith('P2c repair ')?nodeTest(name,...rest):undefined;")+
  '\n'+fs.readFileSync(path.join(dir,'p2c-repair.cases.mjs'),'utf8');
const generated=path.join(dir,`.p2c-repair-${process.pid}.test.mjs`);
try {
  fs.writeFileSync(generated,source,{flag:'wx'});
  const result=spawnSync(process.execPath,['--test','--test-reporter=tap',generated],{cwd:root,env:process.env,stdio:'inherit'});
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
} finally {fs.rmSync(generated,{force:true});}
