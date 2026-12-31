import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { getSupabaseAdminKey } from "../_shared/supabase-admin-key.ts";
import { corsHeaders, json } from "../_shared/cors.ts";
/** Edge-only attachment operations. No TanStack endpoints, environment access or browser imports.
 * The authenticated Edge entrypoint supplies the verified client and user.
 */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ALLOWED_ATTACHMENT_MIME = [
  "image/jpeg", "image/png", "image/gif", "image/webp",
  "video/mp4", "video/webm", "video/quicktime",
  "application/pdf", "text/plain", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

const ATTACHMENT_BUCKET = "widget-attachments";
const SIGNED_URL_TTL_SECONDS = 60;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AttachmentContentType = "image" | "video" | "file";

export function attachmentTypeForMime(mime: string): AttachmentContentType {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  return "file";
}

export type AgentAttachmentSendResult =
  | { ok: true; message_id: string | null; content_type: AttachmentContentType }
  | { ok: false; error_type: string; error: string };

export type AgentAttachmentUrlResult =
  | {
      ok: true;
      url: string;
      expires_in: number;
      content_type: AttachmentContentType;
      original_name: string;
      mime_type: string;
      size_bytes: number | null;
    }
  | { ok: false; error_type: string; error: string };

function fail(error_type: string, error: string): { ok: false; error_type: string; error: string } {
  return { ok: false, error_type, error };
}

/** Resolve the caller's active agent profile and single active company boundary. */
async function resolveAgentScope(
  admin: { from: (relation: string) => any },
  userId: string,
): Promise<
  | { ok: true; agentId: string; agentName: string | null; companyId: string }
  | { ok: false; error_type: string; error: string }
> {
  const { data: agent, error: agentError } = await admin
    .from("agent_profile")
    .select("id, user_id, status, display_name")
    .eq("user_id", userId)
    .maybeSingle();

  if (agentError) return fail("agent_lookup_failed", "Agent lookup failed");
  if (!agent) return fail("agent_not_found", "Agent profile not found");
  if (agent.status !== "active") return fail("agent_inactive", "Agent account is inactive");

  const { data: memberships, error: membershipError } = await admin
    .from("company_membership")
    .select("company_id,role")
    .eq("user_id", userId)
    .eq("is_active", true);

  if (membershipError) return fail("company_scope_lookup_failed", "Company scope lookup failed");

  const companyIds = [...new Set((memberships ?? []).map((row: { company_id: string }) => String(row.company_id)))];
  if (companyIds.length === 0) return fail("company_scope_unresolved", "Company scope is not configured");
  if (companyIds.length !== 1) return fail("company_scope_ambiguous", "Company scope is ambiguous");

  if (!memberships.every((m: {role:string}) => ["admin","supervisor","agent"].includes(m.role))) return fail("forbidden","Not permitted");
  const { data: company, error: companyError } = await admin
    .from("company")
    .select("id, is_active")
    .eq("id", companyIds[0])
    .maybeSingle();

  if (companyError) return fail("company_scope_lookup_failed", "Company scope lookup failed");
  if (!company || company.is_active !== true) return fail("company_inactive", "Company is inactive");

  return {
    ok: true,
    agentId: String(agent.id),
    agentName: typeof agent.display_name === "string" ? agent.display_name : null,
    companyId: String(companyIds[0]),
  };
}

function rpcFailure(result: string): { ok: false; error_type: string; error: string } {
  switch (result) {
    case "resolved":
      return fail("conversation_resolved", "Conversation is resolved");
    case "takeover_required":
      return fail("takeover_required", "Take over this conversation before sending");
    case "owned_by_another_agent":
      return fail("conversation_owned_by_another_agent", "This conversation is assigned to another agent");
    case "human_control_required":
      return fail("human_control_required", "Conversation is not under human control");
    case "tenant_unresolved":
      return fail("company_scope_unresolved", "Conversation company scope is not configured");
    case "agent_not_found":
      return fail("agent_not_found", "Agent profile not found");
    case "agent_inactive":
      return fail("agent_inactive", "Agent is inactive");
    case "not_found":
      return fail("conversation_not_found", "Conversation not found");
    case "invalid_content_type":
    case "invalid_size":
    case "invalid_storage_path":
    case "invalid_mime_type":
      return fail(result, "Invalid attachment");
    default:
      return fail("attachment_transaction_failed", "Attachment could not be sent");
  }
}


// A structural boundary for both the Deno SDK and isolated contract tests.
type Admin = {
  auth: {getUser(token: string): Promise<{data: {user: {id:string}|null};error:{status?: number}|null}>};
  from(name:string): any;
  storage: {from(name:string): any};
  rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>;
};
export async function send(data: FormData, context: {userId:string}, supabaseAdmin: Admin): Promise<AgentAttachmentSendResult> {
    const conversationId = String(data.get("conversation_id") ?? "");
    const candidate = data.get("file");
    const file = candidate instanceof File ? candidate : null;

    if (!UUID_RE.test(conversationId)) return fail("invalid_request", "conversation_id required");
    if (!file) return fail("invalid_attachment", "file required");
    if (file.size === 0) return fail("empty_file","Empty file");
    if (file.size > MAX_ATTACHMENT_BYTES) {
      return fail("file_too_large", "File too large (max 10 MB)");
    }
    if (!(ALLOWED_ATTACHMENT_MIME as readonly string[]).includes(file.type)) {
      return fail("unsupported_file_type", "Unsupported file type");
    }


    const scope = await resolveAgentScope(supabaseAdmin , context.userId);
    if (!scope.ok) return scope;

    // Fail before any storage write when control state is not currently sendable.
    // The transactional RPC repeats these checks under FOR UPDATE after upload.
    const { data: conversation, error: conversationError } = await supabaseAdmin
      .from("conversations")
      .select("id, status, assigned_agent_id")
      .eq("id", conversationId)
      .eq("company_id", scope.companyId)
      .maybeSingle();

    if (conversationError) return fail("conversation_lookup_failed", "Conversation lookup failed");
    if (!conversation) return fail("conversation_not_found", "Conversation not found");
    if (conversation.status === "resolved" || conversation.status === "closed") {
      return fail("conversation_resolved", "Conversation is resolved");
    }
    if (!conversation.assigned_agent_id) {
      return fail("takeover_required", "Take over this conversation before sending");
    }
    if (String(conversation.assigned_agent_id) !== scope.agentId) {
      return fail("conversation_owned_by_another_agent", "This conversation is assigned to another agent");
    }
    if (conversation.status !== "pending") {
      return fail("human_control_required", "Conversation is not under human control");
    }

    const ext = (file.name.split(".").pop() || "bin").replace(/[^a-zA-Z0-9]/g, "").slice(0, 10) || "bin";
    const storagePath = `agent/${conversationId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from(ATTACHMENT_BUCKET)
      .upload(storagePath, file, { contentType: file.type, upsert: false, cacheControl: "3600" });

    if (uploadError) return fail("attachment_upload_failed", "Attachment upload failed");

    const contentType = attachmentTypeForMime(file.type);
    // On an uncertain transport result, first check whether the transaction committed.
    async function compensate(uncertain: boolean) {
      if (uncertain) {
        const probe = await supabaseAdmin.from("message_attachment_private").select("message_id")
          .eq("storage_bucket", ATTACHMENT_BUCKET).eq("storage_path", storagePath).maybeSingle();
        if (probe.error || probe.data) return;
      }
      const removed = await supabaseAdmin.storage.from(ATTACHMENT_BUCKET).remove([storagePath]);
      if (removed.error) throw new Error("private object cleanup failed");
    }
    let tx;
    try {
    tx = await supabaseAdmin.rpc("agent_send_attachment_tx" , {
      p_conversation_id: conversationId,
      p_agent_id: scope.agentId,
      p_content_type: contentType,
      p_storage_path: storagePath,
      p_original_name: displayName(data.get("original_name"), file.name),
      p_mime_type: file.type,
      p_size_bytes: file.size,
      p_agent_name: scope.agentName,
    } );

    } catch { await compensate(true); return fail("transport_unknown","Check the conversation before retrying"); }
    const {data:rpcData,error:rpcError}=tx;
    const payload = (rpcData ?? {}) as { result?: string; message_id?: string };
    const result = String(payload.result ?? (rpcError ? "rpc_error" : "unknown"));

    if (rpcError || result !== "success") {
      // Compensating cleanup: a failed commit must never leave an orphan object.
      await compensate(Boolean(rpcError));
      return rpcFailure(result);
    }

    return {
      ok: true,
      message_id: typeof payload.message_id === "string" ? payload.message_id : null,
      content_type: contentType,
    };

}
export async function getUrl(data:{message_id:string}, userId:string, supabaseAdmin: Admin):Promise<AgentAttachmentUrlResult>{
    if(typeof data?.message_id!=="string" || !UUID_RE.test(data.message_id)) return fail("invalid_request","Invalid message");
    const scope = await resolveAgentScope(supabaseAdmin,userId);
    if (!scope.ok) return scope;
    // Browser-safe message metadata is used for display only. Private storage
    // location is resolved independently from the service-role-only table.
    const { data: message, error: messageError } = await supabaseAdmin
      .from("messages")
      .select("id, role, content_type, metadata, conversation_id, conversations!inner(id, company_id)")
      .eq("id", data.message_id).eq("is_recalled", false)
      .eq("conversations.company_id", scope.companyId)
      .maybeSingle();

    if (messageError) return fail("attachment_lookup_failed", "Attachment lookup failed");
    if (!message || !["agent","visitor"].includes(message.role) || !["image","video","file"].includes(message.content_type)) return fail("attachment_not_found", "Attachment not found");

    const { data: locatorRow, error: locatorError } = await supabaseAdmin
      .from("message_attachment_private" )
      .select("storage_bucket, storage_path")
      .eq("message_id", data.message_id)
      .eq("conversation_id", message.conversation_id)
      .eq("company_id", scope.companyId)
      .maybeSingle();

    const locator = locatorRow as { storage_bucket?: unknown; storage_path?: unknown } | null;

    if (locatorError) return fail("attachment_lookup_failed", "Attachment lookup failed");
    if (!locator || locator.storage_bucket !== ATTACHMENT_BUCKET || typeof locator.storage_path !== "string") {
      return fail("attachment_not_found", "Attachment not found");
    }

    const storagePath: string = locator.storage_path;

    if (!storagePath.startsWith((message.role === "agent" ? "agent/" : "") + message.conversation_id + "/") || storagePath.includes("..")) return fail("attachment_not_found","Attachment not found");
    const { data: signed, error: signError } = await supabaseAdmin.storage
      .from(ATTACHMENT_BUCKET)
      .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

    if (signError || !signed?.signedUrl) return fail("attachment_unavailable", "Attachment unavailable");

    const metadata = (message.metadata ?? {}) as Record<string, unknown>;
    const rawContentType = String(message.content_type ?? "file");
    return {
      ok: true,
      url: signed.signedUrl,
      expires_in: SIGNED_URL_TTL_SECONDS,
      content_type:
        rawContentType === "image" || rawContentType === "video" ? rawContentType : "file",
      original_name: typeof metadata["original_name"] === "string" ? metadata["original_name"] : "",
      mime_type: typeof metadata["mime_type"] === "string" ? metadata["mime_type"] : "",
      size_bytes: typeof metadata["size_bytes"] === "number" ? metadata["size_bytes"] : null,
    };

}
export async function requireSupabaseAuth(req:Request, admin: Admin) {
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return null;
  const {data,error}=await admin.auth.getUser(token);
  if(error && (error.status??0)>=500) throw error;
  return error ? null : data.user?.id;
}

type EdgeAdmin=ReturnType<typeof makeClient>;
function makeClient(){return createClient(Deno.env.get("SUPABASE_URL")!,getSupabaseAdminKey(),{auth:{persistSession:false,autoRefreshToken:false}})}
export async function handle(req:Request, admin:EdgeAdmin) {
  if(req.method==="OPTIONS")return new Response(null,{headers:corsHeaders});
  if(req.method!=="POST")return json({ok:false,error_type:"method"},405);
  try {
    const userId=await requireSupabaseAuth(req,admin);
    if(!userId) return json({ok:false,error_type:"unauthorized"},401);
    const kind=req.headers.get("content-type")||"";
    if(Number(req.headers.get("content-length"))>MAX_ATTACHMENT_BYTES+65536) return json({ok:false,error_type:"file_too_large"});
    const reply=kind.startsWith("multipart/form-data") ? await send(await req.formData(),{userId},admin)
      : await getUrl(await req.json(),userId,admin);
    const response=json(reply.ok ? reply : {ok:false,error_type:reply.error_type});
    response.headers.set("cache-control","private, no-store");
    return response;
  }catch{return json({ok:false,error_type:"temporary"},503)}
}
Deno.serve(req=>handle(req,makeClient()));

// Display metadata only. Never use this value for storage keys or type validation.
function displayName(field: unknown, fallback: string): string {
  const clean = (s: string) => Array.from(s.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, "")
    .split(/[\\/]/).pop()?.trim() ?? "").slice(0, 255).join("");
  const valid = (s: string) => s && s !== "." && s !== ".." ? s : "";
  return valid(typeof field === "string" ? clean(field) : "") || valid(clean(fallback)) || "file";
}
