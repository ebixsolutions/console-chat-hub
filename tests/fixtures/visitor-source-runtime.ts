import type {CommerceRuntimeInput,CommerceStateDbClient,CommerceRuntimeOutcome} from "../../supabase/functions/_shared/commerce-state-runtime-base.ts";
const sources=new WeakMap<object,Map<string,Record<string,unknown>>>();
/** The fixture models the submitted Visitor event separately from Reading.
 * Production still re-reads and checks the actual scoped DB rows. */
export async function runWithVisitorFixture(runtime:(db:CommerceStateDbClient,input:CommerceRuntimeInput)=>Promise<CommerceRuntimeOutcome|null>,db:CommerceStateDbClient,input:CommerceRuntimeInput,owner:{company_id:string;conversation_id:string}){
 let rows=sources.get(db);
 if(!rows){rows=new Map();sources.set(db,rows);const original=db.from.bind(db);
  db.from=((table:string)=>table==="conversations"?{select:()=>({eq:()=>({maybeSingle:async()=>({data:{id:owner.conversation_id,company_id:owner.company_id},error:null})})})}:
   table==="messages"?{select:()=>({eq:(_k:string,id:string)=>({maybeSingle:async()=>({data:rows!.get(id)??null,error:null})})})}:original(table)) as CommerceStateDbClient["from"];
 }
 rows.set(input.source_message_id,{id:input.source_message_id,conversation_id:owner.conversation_id,role:"visitor",content:input.text,is_recalled:false});
 return await runtime(db,input);
}
