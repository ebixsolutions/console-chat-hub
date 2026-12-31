type State = {
  state: string;
  last_error_code?: string | null;
  last_success_at?: string | null;
  revision?: number;
};
type Result = { ok: true; data: Record<string, unknown> } | { ok: false; code: string };
export function evaluationFailure(code: string, zh: boolean) {
  if (code === "timeout")
    return zh
      ? "評估等候逾時，請先查看結果再重試。"
      : "Evaluation timed out. Check the result before retrying.";
  if (code === "GROUNDING_UNREACHABLE" || code === "grounding:GROUNDING_UNREACHABLE")
    return zh
      ? "評估失敗，未能連接知識庫，請重試。"
      : "Evaluation failed. Knowledge base unavailable. Retry.";
  return zh ? "評估失敗，請重試。" : "Evaluation failed. Retry.";
}
export async function waitForEvaluation(
  submit: () => Promise<Result>,
  read: () => Promise<State | null>,
  current: () => boolean,
  previous?: State,
): Promise<Result> {
  const deadline = Date.now() + 90000;
  let reply: Result | undefined;
  void submit().then(
    (r) => {
      reply = r;
    },
    () => {
      reply = { ok: false, code: "transport_unknown" };
    },
  );
  let started = false;
  while (current() && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500));
    if (!current()) break;
    if (reply && !reply.ok && !["transport_unknown", "parse_unknown"].includes(reply.code))
      return reply;
    let row: State | null;
    try {
      row = await read();
    } catch {
      continue;
    }
    if (!row) continue;
    if (["evaluating", "queued"].includes(row.state)) started = true;
    const terminal = reply?.ok && ["completed", "up_to_date"].includes(String(reply.data.status));
    const changed =
      previous &&
      (row.revision !== previous.revision ||
        row.last_success_at !== previous.last_success_at ||
        row.last_error_code !== previous.last_error_code);
    if (row.state === "up_to_date" && (terminal || started || changed))
      return { ok: true, data: { status: row.state } };
    if (
      (row.state === "failed" || (row.state === "dirty" && row.last_error_code)) &&
      (started || changed || reply?.ok)
    )
      return { ok: false, code: row.last_error_code || "failed" };
  }
  return { ok: false, code: "timeout" };
}
