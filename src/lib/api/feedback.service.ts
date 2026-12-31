import {hkBoundary} from "@/lib/console/hk-day";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export type ScheduleFeedbackSuccess = {
  ok: true;
  data: {
    created: string[];
    deduped?: string[];
    skipped_reason?: "not_active" | "no_channels";
  };
};
export type ScheduleFeedbackFailure = {
  ok: false;
  error_type:
    | "config_read_failed"
    | "invalid_feedback_config"
    | "partial_or_full_scheduling_failure";
  message: string;
  data?: {
    created: string[];
    deduped: string[];
    failed: Array<{ channel: string; error_type: string; message?: string }>;
  };
};
export type ScheduleFeedbackResult =
  | ScheduleFeedbackSuccess
  | ScheduleFeedbackFailure;

// Scheduling belongs to the locked resolution transaction. Read its outcome without a second insert.
export const scheduleFeedbackRequestFn = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({conversation_id:z.string().uuid()}))
  .handler(async({context,data}):Promise<ScheduleFeedbackResult>=>{
    const {data:state,error}=await (context.supabase as any).rpc("r5_feedback_state",{p_ticket:data.conversation_id});
    if(error||state==="failed") return {ok:false,error_type:"config_read_failed",message:"delivery_failed"};
    return {ok:true,data:{created:[],deduped:state==="scheduled"?["website_widget"]:[]}};
  });

export type FeedbackResponseRow = {
  id: string;
  conversation_id: string;
  channel: string | null;
  status: string | null;
  rating: number | null;
  feedback_text: string | null;
  responded_at: string | null;
  delivery_status: string | null;
  scheduled_at: string | null;
  rating_type: string | null;
  created_at: string;
};

export type FeedbackResponsePage = {
  rows: FeedbackResponseRow[];
  total: number;
};

const listInput = z.object({
  status: z.enum(["pending", "responded"]).optional(),
  delivery_status: z.enum(["pending", "sent", "delivery_failed"]).optional(),
  channel: z.enum(["email", "website_widget"]).optional(),
  rating: z.union([z.number().int().min(0).max(10), z.literal("none")]).optional(),
  conversation_id: z.string().uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.number().int().min(0).default(0),
  page_size: z.number().int().min(1).max(50).default(20),
});

function nextDayUtc(date: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}

export const listFeedbackResponsesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(listInput)
  .handler(async ({ data, context }): Promise<
    | { ok: true; data: FeedbackResponsePage }
    | { ok: false; error: string }
  > => {
    const userId = String(context.userId);

    const { data: memberships, error: membershipError } =
      await context.supabase
        .from("company_membership")
        .select("company_id, role")
        .eq("user_id", userId)
        .eq("is_active", true);

    if (membershipError) {
      return { ok: false, error: "company_membership_lookup_failed" };
    }

    const companyIds = [
      ...new Set((memberships ?? []).map((m) => String(m.company_id))),
    ];
    if (companyIds.length === 0) {
      return { ok: false, error: "company_membership_unresolved" };
    }
    if (companyIds.length !== 1) {
      return { ok: false, error: "company_membership_ambiguous" };
    }

    const roles = new Set((memberships ?? []).map((m) => String(m.role)));
    if (
      !["admin", "supervisor", "agent"].some((role) => roles.has(role))
    ) {
      return { ok: false, error: "forbidden" };
    }

    const companyId = companyIds[0];
    const { data: company, error: companyError } =
      await context.supabase
        .from("company")
        .select("id, is_active")
        .eq("id", companyId)
        .maybeSingle();

    if (companyError) return { ok: false, error: "company_lookup_failed" };
    if (!company || company.is_active !== true) {
      return { ok: false, error: "company_inactive" };
    }

    if (data.from && data.to && data.from > data.to) {
      return { ok: false, error: "invalid_date_range" };
    }

    let query = context.supabase
      .from("feedback_request")
      .select(
        "id, conversation_id, channel, status, rating, survey_result, feedback_text, responded_at, delivery_status, scheduled_at, rating_type, created_at, conversations!inner(company_id)",
        { count: "exact" },
      )
      .eq("conversations.company_id", companyId);

    if (data.status) query = query.eq("status", data.status);
    if (data.delivery_status) {
      query = query.eq("delivery_status", data.delivery_status);
    }
    if (data.channel) query = query.eq("channel", data.channel);
    if (data.rating === "none") query = query.is("rating", null);
    if (typeof data.rating === "number") query = query.eq("rating", data.rating);
    if (data.conversation_id) {
      query = query.eq("conversation_id", data.conversation_id);
    }
    if (data.from) {
      query = query.gte("created_at", hkBoundary(data.from));
    }
    if (data.to) query = query.lt("created_at", hkBoundary(nextDayUtc(data.to).slice(0,10)));

    const offset = data.page * data.page_size;
    const { data: rows, error, count } = await (query as any)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + data.page_size - 1);

    if (error) return { ok: false, error: "feedback_response_load_failed" };

    const normalized: FeedbackResponseRow[] = (rows ?? []).map((row: any) => ({
      id: String(row.id),
      conversation_id: String(row.conversation_id),
      channel: row.channel ? String(row.channel) : null,
      status: row.status ? String(row.status) : null,
      rating: typeof row.rating === "number" ? row.rating : null,
      feedback_text:
        [row.feedback_text,...(Array.isArray(row.survey_result)?row.survey_result.map((a:any)=>String(a.question)+" — "+String(a.answer)):[])].filter(Boolean).join("\n") || null,
      responded_at: row.responded_at ? String(row.responded_at) : null,
      delivery_status: row.delivery_status
        ? String(row.delivery_status)
        : null,
      scheduled_at: row.scheduled_at ? String(row.scheduled_at) : null,
      rating_type: row.rating_type ? String(row.rating_type) : null,
      created_at: String(row.created_at),
    }));

    return {
      ok: true,
      data: { rows: normalized, total: count ?? 0 },
    };
  });

export const feedbackService = {
  scheduleFeedbackRequest: (conversation_id: string) =>
    scheduleFeedbackRequestFn({ data: { conversation_id } }),
  listFeedbackResponses: (params: z.infer<typeof listInput>) =>
    listFeedbackResponsesFn({ data: params }),
};
