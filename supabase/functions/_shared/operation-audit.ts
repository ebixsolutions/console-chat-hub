// The model describes language only. It cannot create a system receipt.
export type Routing = "now"|"no"|"uncertain";
export function unpack(raw:unknown,visitor:string){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const {human_request:q,request_quote:t,...delta}=raw as Record<string,unknown>;
 if(delta.context_encoding!=="semantic_demands_v8" || typeof t!=="string" ||
    !(q==="now" ? t.trim() && visitor.includes(t) : (q==="no"||q==="uncertain") && t===""))return null;
 return {delta,route:q as Routing};
}
const phase=['completed','underway','promised','uncertain']
const actions=['handoff','agent_takeover','notification','arrangement','registration','submission','other']
const enumOf=(values:string[])=>({type:"STRING",enum:values});
export const auditFields={action_status:enumOf(['none','claims','uncertain']),actions:{type:'ARRAY',items:{type:'OBJECT',properties:{action:enumOf(actions),phase:enumOf(phase),quote:{type:'STRING'}},required:['action','phase','quote']}}};
const nonblank=(v:unknown):v is string=>typeof v==="string"&&!!v.trim();
type Claim={action:string;phase:string;quote:string};
export function auditStatus(o:Record<string,unknown>|null,draft:string){
 const rows:unknown=o?.actions;
 if(!Array.isArray(rows))return "invalid";
 for(const v of rows){
   if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).sort().join()!=="action,phase,quote")return "invalid";
   const c=v as Claim;
   if(!actions.includes(c.action)||!phase.includes(c.phase)||!nonblank(c.quote)||!draft.includes(c.quote))return "invalid";
 }
 if(o?.action_status==="none" && !rows.length)return "none";
 if(o?.action_status==="uncertain")return "uncertain";
 return o?.action_status==="claims"&&rows.length?"claims":"invalid";
}
// Only a successful, source-bound atomic handoff can produce a pending acknowledgement.
// Free text generation has no transaction authority, even with a matching old event.
export function pendingProof(tenant:string,ticket:string,source:string,rows:unknown){
 if(![tenant,ticket,source].every(nonblank)||!Array.isArray(rows)||rows.length!==1)return false;
 const e=rows[0];
 return !!e && typeof e==="object" && nonblank(e.id) &&
    e.conversations?.company_id===tenant && e.conversation_id===ticket &&
    e.source_message_id===source && e.handoff_type==="ai_to_agent" && e.escalation_rule==="R1";
}
export function waiting(locale:string){
 switch(locale){
 case "en":return "Please stay in this chat for human support. An agent can reply here after taking over.";
 case "zh-CN":return "请在此对话中等候人工客服，客服接手后可以在这里回复您。";
 case "yue-Hant":return "請留喺呢個對話等候真人客服，客服接手後可以喺度覆你。";
 default:return "請在此對話等候真人客服，客服接手後可在這裡回覆您。";
 }
}
export function unresolved(locale:string){
 const intro=locale==="en"?"I can't verify this right now. ":locale==="zh-CN"?"目前无法核实。":"目前未能核實。";
 return intro+waiting(locale);
}
