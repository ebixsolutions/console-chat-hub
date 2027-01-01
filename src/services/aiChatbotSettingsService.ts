import {
  type ChannelType,
  type FeedbackAutomationConfig,
  type RatingType,
} from "@/config/aiChatbotProductConfig";
import {
  configService,
  type LiveChannelConfigRow,
  type LiveFeedbackConfigRow,
} from "@/lib/api/config.service";
import { feedbackService } from "@/lib/api/feedback.service";

export interface LoadResult<T> {
  data: T | null;
  source: "live" | "unconfigured" | "error";
  error?: string;
}

export interface ChannelConfig {
  id: string;
  company_id: string | null;
  channel_type: ChannelType;
  channel_name: string;
  status: "live" | "coming_soon";
  is_active: boolean;
  phase: string;
  recall_supported: boolean;
  recall_time_limit_minutes: number;
  notes: string;
  allowed_origins: string[];
}

export interface FeedbackRequest {
  id: string;
  conversation_id: string;
  channel_sent: string;
  request_status: string;
  delivery_status: string;
  scheduled_at: string | null;
}

function deriveChannel(row: LiveChannelConfigRow): ChannelConfig {
  const rawType = row.channel_type;
  const type: ChannelType =
    rawType === "web_widget" || rawType === "website_widget"
      ? "website_widget"
      : (rawType as ChannelType);

  if (type === "website_widget") {
    return {
      id: row.id,
      company_id: row.company_id,
      channel_type: "website_widget",
      channel_name: row.name || "Website Live Chat",
      status: "live",
      is_active: !!row.is_active,
      phase: "Production",
      recall_supported: true,
      recall_time_limit_minutes: 10,
      notes: "Website widget channel",
      allowed_origins: Array.isArray(row.allowed_origins) ? row.allowed_origins : [],
    };
  }

  const names: Record<string, string> = {
    whatsapp: "WhatsApp Business",
    email: "Email Support",
    line: "LINE Official",
  };
  return {
    id: row.id,
    company_id: row.company_id,
    channel_type: type,
    channel_name: row.name || names[type] || rawType,
    status: "coming_soon",
    is_active: !!row.is_active,
    phase: "Coming Soon",
    recall_supported: false,
    recall_time_limit_minutes: 0,
    notes:
      type === "email"
        ? "Email provider contract is not configured"
        : `${row.name || rawType} production capability is not enabled`,
    allowed_origins: Array.isArray(row.allowed_origins) ? row.allowed_origins : [],
  };
}

function daysFromMinutes(m: number | null | undefined): 0 | 1 | 3 | 7 {
  if (m === 0) return 0;
  const d = Math.round((m ?? 1440) / 1440);
  if (d <= 1) return 1;
  if (d <= 3) return 3;
  return 7;
}

function mapFeedbackRow(row: LiveFeedbackConfigRow): FeedbackAutomationConfig {
  const cfg = (row.config ?? {}) as Record<string, unknown>;
  return {
    is_enabled: !!row.is_active,
    send_after_days: daysFromMinutes(row.delay_minutes),
    channels_enabled: Array.isArray(cfg.channels_enabled)
      ? (cfg.channels_enabled as string[])
      : ["website_widget"],
    rating_type:
      (cfg.rating_type as RatingType | undefined) ?? "stars_1_5",
    message_template_zh:
      (cfg.message_template_zh as string | undefined) ?? "",
    message_template_en:
      (cfg.message_template_en as string | undefined) ?? "",
    skip_if_negative_sentiment:
      (cfg.skip_if_negative_sentiment as boolean | undefined) ?? false,
    updated_by: (cfg.updated_by as string | undefined) ?? "System",
    updated_at: (cfg.updated_at as string | undefined) ?? "",
    revision: Number(cfg.revision ?? 0),
    survey_questions: cfg.survey_questions as FeedbackAutomationConfig["survey_questions"],
    message_templates:
      (cfg.message_templates as FeedbackAutomationConfig["message_templates"]) ??
      undefined,
  };
}

const UNCONFIGURED_FEEDBACK_DEFAULTS: FeedbackAutomationConfig = {
  is_enabled: false,
  send_after_days: 1,
  channels_enabled: ["website_widget"],
  rating_type: "stars_1_5",
  message_template_zh: "",
  message_template_en: "",
  skip_if_negative_sentiment: false,
  updated_by: "",
  updated_at: "",
};

export const aiChatbotSettingsService = {
  async getChannelConfigs(): Promise<ChannelConfig[]> {
    const result = await this.loadChannelConfigs();
    return result.data ?? [];
  },

  async loadChannelConfigs(): Promise<LoadResult<ChannelConfig[]>> {
    try {
      const res = await configService.listChannelConfigs();
      if (!res.ok || !res.data) {
        return {
          data: null,
          source: "error",
          error: res.error ?? "channel_load_failed",
        };
      }
      return { data: res.data.map(deriveChannel), source: "live" };
    } catch (e) {
      return { data: null, source: "error", error: (e as Error).message };
    }
  },

  async updateChannelConfig(params: {
    channel_id: string;
    name?: string;
    is_active?: boolean;
    allowed_origins?: string[];
  }): Promise<{ ok: true; data: ChannelConfig } | { ok: false; error: string }> {
    try {
      const res = await configService.updateChannelConfig(params);
      if (!res.ok || !res.data) return { ok: false, error: res.error ?? "Channel update failed" };
      return { ok: true, data: deriveChannel(res.data) };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },

  async bindChannelToCurrentCompany(
    channelId: string,
  ): Promise<
    { ok: true; company_id: string } | { ok: false; error: string }
  > {
    try {
      const res = await configService.bindChannelToCurrentCompany(channelId);
      if (!res.ok || !res.data?.company_id) {
        return {
          ok: false,
          error: res.error ?? "Channel company binding failed",
        };
      }
      return { ok: true, company_id: String(res.data.company_id) };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },

  async getFeedbackAutomationConfig(): Promise<FeedbackAutomationConfig> {
    const result = await this.loadFeedbackAutomationConfig();
    return result.data ?? { ...UNCONFIGURED_FEEDBACK_DEFAULTS };
  },

  async loadFeedbackAutomationConfig(): Promise<
    LoadResult<FeedbackAutomationConfig>
  > {
    try {
      const res = await configService.getFeedbackConfig();
      if (!res.ok) {
        return {
          data: null,
          source: "error",
          error: res.error ?? "feedback_config_load_failed",
        };
      }
      if (!res.data) {
        return {
          data: { ...UNCONFIGURED_FEEDBACK_DEFAULTS },
          source: "unconfigured",
        };
      }
      return { data: mapFeedbackRow(res.data), source: "live" };
    } catch (e) {
      return { data: null, source: "error", error: (e as Error).message };
    }
  },

  async loadFeedbackRequests(): Promise<LoadResult<FeedbackRequest[]>> {
    try {
      const res = await feedbackService.listFeedbackResponses({
        page: 0,
        page_size: 20,
      });
      if (!res.ok) {
        return {
          data: null,
          source: "error",
          error: res.error ?? "feedback_request_load_failed",
        };
      }
      return {
        data: res.data.rows.map((row) => ({
          id: row.id,
          conversation_id: row.conversation_id,
          channel_sent: row.channel ?? "unknown",
          request_status: row.status ?? "unknown",
          delivery_status: row.delivery_status ?? "pending",
          scheduled_at: row.scheduled_at,
        })),
        source: "live",
      };
    } catch (e) {
      return { data: null, source: "error", error: (e as Error).message };
    }
  },

  async getFeedbackRequests(): Promise<FeedbackRequest[]> {
    const result = await this.loadFeedbackRequests();
    return result.data ?? [];
  },

  async saveFeedbackAutomationConfig(
    config: FeedbackAutomationConfig,
  ): Promise<
    | { ok: true; data: FeedbackAutomationConfig }
    | { ok: false; error: string }
  > {
    const cfgJson: Record<string, unknown> = {
      channels_enabled: config.channels_enabled,
      rating_type: config.rating_type,
      message_template_zh: config.message_template_zh,
      message_template_en: config.message_template_en,
      skip_if_negative_sentiment: config.skip_if_negative_sentiment,
      updated_by: config.updated_by,
      updated_at: new Date().toISOString(),
      revision: config.revision,
      survey_questions: config.survey_questions,
      message_templates: config.message_templates ?? undefined,
    };

    try {
      const res = await configService.updateFeedbackConfig({
        is_active: config.is_enabled,
        delay_minutes: config.send_after_days * 1440,
        config: cfgJson,
      });
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error ?? "Save failed" };
      }
      return { ok: true, data: mapFeedbackRow(res.data) };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
};

export type { FeedbackAutomationConfig } from "@/config/aiChatbotProductConfig";
