// Browser-only adapter. All identity checks and storage operations run in agent-attachment.
import { supabase } from "@/integrations/supabase/client";
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ALLOWED_ATTACHMENT_MIME = [
  "image/jpeg", "image/png", "image/gif", "image/webp",
  "video/mp4", "video/webm", "video/quicktime",
  "application/pdf", "text/plain", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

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


export function attachmentError(code: string, zh: boolean) {
 const label=(en:string,cn:string)=>zh?cn:en;
 switch(code){
 case "file_too_large":return label("File too large (max 10 MB)","檔案超過 10 MB");
 case "empty_file":return label("This file is empty","檔案內容為空");
 case "unsupported_file_type":return label("Unsupported file type","不支援此檔案類型");
 case "conversation_resolved":return label("This conversation has ended","對話已結束");
 case "conversation_owned_by_another_agent":return label("Another agent is handling this conversation","其他客服正在處理此對話");
 case "takeover_required":case "human_control_required":return label("Take over this conversation first","請先接管對話");
 case "transport_unknown":return label("Check the conversation before retrying","傳送結果未確認，請先查看對話");
 case "attachment_not_found":case "agent_not_found":case "unauthorized":case "agent_inactive":case "company_inactive":case "company_scope_ambiguous":case "company_scope_unresolved":case "forbidden":case "conversation_not_found":return label("You do not have access to this attachment","你沒有權限存取此附件");
 default:return label("Temporary file service error. Please try again.","附件服務暫時無法使用，請稍後再試。");
 }
}
async function invoke<T>(body:FormData|{message_id:string},zh:boolean): Promise<T>{
 const {data,error}=await supabase.functions.invoke("agent-attachment",{body});
 if (!error && data?.ok===true) return data as T;
 const status = error?.context?.status;
 const code = status===401||status===403?"unauthorized":status===413?"file_too_large":data?.error_type??"temporary";
 return {ok:false,error_type:code,error:attachmentError(code,zh)} as T;
}
export const sendAgentAttachment=(data:FormData,zh:boolean)=>invoke<AgentAttachmentSendResult>(data,zh);
export const getAgentAttachmentUrl=(message_id:string,zh:boolean)=>invoke<AgentAttachmentUrlResult>({message_id},zh);
