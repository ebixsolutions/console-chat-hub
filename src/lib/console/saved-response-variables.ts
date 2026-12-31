/** Unknown/missing fields are visible errors, never invented customer facts. */
export function expandSavedResponse(
  content: string,
  values: Record<string, string | null | undefined>,
): string {
  const expanded = content.replace(/\{\{([^{}]+)\}\}/g, (_token, field: string) => {
    const key = field.trim();
    if (!["customer_name", "agent_name", "channel_name"].includes(key) || !values[key]?.trim())
      throw new Error(`saved_response_variable_unavailable:${key}`);
    return values[key]!;
  });
  if (expanded.length > 4000) throw new Error("saved_response_expanded_content_limit");
  return expanded;
}

export function responseValues(
  conv?: {
    visitor_session?: { visitor_metadata?: unknown; id?: string } | null;
    channel_config?: { name: string } | null;
  } | null,
  agent?: string | null,
) {
  const meta = conv?.visitor_session?.visitor_metadata;
  const name =
    meta && typeof meta === "object" && "name" in meta && typeof meta.name === "string"
      ? meta.name
      : null;
  return { customer_name: name, agent_name: agent, channel_name: conv?.channel_config?.name };
}
export function insertionError(err: unknown, zh: boolean) {
  const msg = err instanceof Error ? err.message : "";
  if (msg === "saved_response_expanded_content_limit")
    return zh ? "回覆過長，請縮短後再插入。" : "Shorten the response before inserting it.";
  const key = msg.split(":")[1];
  const names: Record<string, string> = zh
    ? { customer_name: "客人姓名", agent_name: "客服姓名", channel_name: "頻道名稱" }
    : { customer_name: "customer name", agent_name: "agent name", channel_name: "channel name" };
  if (msg.startsWith("saved_response_variable_unavailable:") && Object.hasOwn(names, key))
    return zh
      ? "缺少" + names[key] + "，請補充資料或移除該變數。草稿已保留。"
      : "Missing " + names[key] + ". Add it or remove this variable. Your draft is unchanged.";
  return zh
    ? "無法插入，請檢查範本變數。草稿已保留。"
    : "Check for unsupported variables. Your draft is unchanged.";
}
