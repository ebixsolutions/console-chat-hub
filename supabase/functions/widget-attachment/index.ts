import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { getSupabaseAdminKey } from "../_shared/supabase-admin-key.ts";
import { corsHeaders, json } from "../_shared/cors.ts";
import { validateWidgetOrigin } from "../_shared/widget-origin.ts";

const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const TTL = 60_000;
const utf8 = new TextEncoder();
const bucket = "widget-attachments";
function client(key:string) {
  return createClient(Deno.env.get("SUPABASE_URL")!,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
function reject(status=403){
  return json({ok:false,error:status===503?"temporary":"unavailable"},status);
}
// The URL alone conveys no access. Both POST requests enforce current ownership,
// origin, recall and tenant checks. Tokens and object names never appear in the URL.
export async function handle(req:Request, db:ReturnType<typeof client>, secret:string, now=Date.now) {
  if (req.method==="OPTIONS") return new Response(null,{headers:corsHeaders});
  if (req.method!=="POST") return reject(405);
  try {
    if(Number(req.headers.get("content-length"))>4096) return reject(400);
    const {conversation_id:cid,session_token:token,message_id:mid}=await req.json().catch(()=>({}));
    if(typeof cid!=="string" || !UUID.test(cid) || typeof mid!=="string" || !UUID.test(mid) ||
       typeof token!=="string" || token.length<32 || token.length>256) return reject(400);
    const {data:session,error:se}=await db.from("visitor_session")
      .select("id,channel_config:channel_config_id(id,company_id,is_active,channel_type,allowed_origins)")
      .eq("session_token",token).maybeSingle();
    if(se)return reject(503);
    const ch=session?.channel_config as unknown as {id:string;company_id:string;is_active:boolean;channel_type:string;allowed_origins:unknown}|undefined;
    if(!session?.id || !ch?.company_id || !ch.id || ch.is_active!==true || ch.channel_type!=="web_widget")return reject();
    const origin=validateWidgetOrigin(req,ch.allowed_origins);
    if(!origin.ok)return reject();
    const {data:company,error:ce}=await db.from("company").select("id").eq("id",ch.company_id).eq("is_active",true).maybeSingle();
    if(ce)return reject(503);
    if(!company)return reject();
    const {data:ticket,error:te}=await db.from("conversations").select("id,metadata_source")
      .eq("id",cid).eq("visitor_session_id",session.id).eq("company_id",ch.company_id).eq("channel_config_id",ch.id).maybeSingle();
    if(te)return reject(503);
    if(!ticket || ticket.metadata_source?.source==="ordinary_widget_control_preview" ||
       /preview/i.test(String(ticket.metadata_source?.execution_class??"")))return reject();
    const {data:message,error:me}=await db.from("messages").select("id,role,content_type,metadata")
     .eq("conversation_id",cid).eq("id",mid).eq("is_recalled",false).maybeSingle();
    if(me)return reject(503);
    if(!message || !["visitor","agent"].includes(message.role) || !["file","image","video"].includes(message.content_type))return reject();
    const {data:loc,error:le}=await db.from("message_attachment_private")
       .select("storage_path,storage_bucket").eq("company_id",ch.company_id).eq("conversation_id",cid).eq("message_id",mid).maybeSingle();
    if(le)return reject(503);
    if(!loc || loc.storage_bucket!==bucket || typeof loc.storage_path!=="string" ||
        !loc.storage_path.startsWith((message.role==="agent"?"agent/":"")+cid+"/") || loc.storage_path.includes(".."))return reject();
    const key=await crypto.subtle.importKey("raw",utf8.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
    const data=(exp:number)=>utf8.encode(JSON.stringify(["widget-attachment:v1",origin.origin,ch.company_id,ch.id,session.id,cid,mid,loc.storage_path,exp]));
    const query=new URL(req.url).searchParams;
    if(!query.has("open")){
      if(query.has("until")||query.has("proof"))return reject();
      const exp=now()+TTL;
      const proof=await crypto.subtle.sign("HMAC",key,data(exp));
      const response=json({ok:true,until:exp,proof:btoa(String.fromCharCode(...new Uint8Array(proof)))});
      response.headers.set("cache-control","no-store");return response;
    }
    const exp=Number(query.get("until")),proof=query.get("proof")??"";
    if(!Number.isSafeInteger(exp)||exp<=now()||exp>now()+TTL||!/^[A-Za-z0-9+/]{43}=$/.test(proof)||
       !await crypto.subtle.verify("HMAC",key,Uint8Array.from(atob(proof),c=>c.charCodeAt(0)),data(exp)))return reject();
    const {data:file,error}=await db.storage.from(bucket).download(loc.storage_path);
    if(error||!file||file.size<=0||file.size>10*1024*1024)return reject(503);
    if(exp<=now())return reject();
    const mime=String(message.metadata?.mime_type??"");
    const image=message.content_type==="image" && /^image\/(?:jpeg|png|gif|webp)$/.test(mime);
    return new Response(file,{headers:{...corsHeaders,"Cache-Control":"private, no-store",
      "Content-Disposition":"attachment","X-Content-Type-Options":"nosniff",
      "Content-Type":image?mime:"application/octet-stream"}});
  }catch{return reject(503)}
}
Deno.serve(req=>{const secret=getSupabaseAdminKey();return handle(req,client(secret),secret)});
