// Run from the repo root with node scripts/check-console-rpcs.cjs. No live connection.
const ts=require('typescript'),fs=require('node:fs'),cp=require('node:child_process')
const defs=require('./console-rpc-snapshot.json')
const rows=[],errors=[]
const names=cp.execFileSync('git',['ls-files','-z','src','supabase/functions'],{encoding:'utf8'}).split('\0').filter(f=>/\.tsx?$/.test(f)&&!/(\/generated\/|\.test\.|\.spec\.|\/__tests__\/)/.test(f))
for(const file of names) {
 const code=fs.readFileSync(file,'utf8')
 if(!/\brpc\b/.test(code))continue
 const bindings=new Map()
 const tree=ts.createSourceFile(file,code,ts.ScriptTarget.Latest,true)
 function visit(n){
 if(ts.isVariableDeclaration(n)&&n.initializer&&ts.isObjectLiteralExpression(n.initializer))bindings.set(n.name.getText(tree),n.initializer)
 if(ts.isCallExpression(n)&&(n.expression.name?.text==='rpc'||n.expression.text==='rpc')){
 const args=n.arguments.slice(n.expression.text==='rpc'?1:0)
 const line=tree.getLineAndCharacterOfPosition(n.pos).line+1
 let name=args[0]?.text
 if(name==='COMMERCE_STATE_RPC')name=code.match(/const COMMERCE_STATE_RPC = "([^"]+)"/)?.[1]
 if(name==='name'&&file.endsWith('/uat-execution-contract.ts')||name==='fn'&&file.endsWith('/generate-reply/index.ts'))return
 const params=bindings.get(args[1]?.text)||args[1]
 const keys=params&&ts.isObjectLiteralExpression(params)?params.properties.map(p=>p.name?.text||p.getText(tree)):params?[params.getText(tree)]:[]
 const match=defs.find(d=>d.name===name&&(!d.files||d.files.includes(file))&&keys.every(k=>d.args.includes(k))&&d.args.slice(0,d.required).every(k=>keys.includes(k)))
 const row={file,line,name,keys,status:match?.status||'FAIL'}
 rows.push(row)
 if(!match)errors.push(row)
 }
 ts.forEachChild(n,visit)
 }
 visit(tree)
}
console.log(JSON.stringify(rows,null,2))
console.error('calls',rows.length,'names',new Set(rows.map(x=>x.name)).size,'unmatched',errors.length)
if(errors.length||!rows.length)process.exitCode=1
