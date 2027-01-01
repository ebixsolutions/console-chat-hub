import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { z } from "zod";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { resolveAuthoritativeSupabaseBinding } from "@/integrations/supabase/runtime-authority.mjs";

const searchSchema = z.object({ token: z.string().optional() });

export const Route = createFileRoute("/feedback")({
  validateSearch: (search) => searchSchema.parse(search),
  component: FeedbackPage,
});

const EF_URL = `${resolveAuthoritativeSupabaseBinding({ functionsUrl: import.meta.env.VITE_SUPABASE_FUNCTIONS_URL }).functionsUrl}/submit-feedback-response`;
const CSAT_EN = ["Very Dissatisfied", "Dissatisfied", "Neutral", "Satisfied", "Very Satisfied"];
const CSAT_ZH = ["非常不滿意", "不滿意", "一般", "滿意", "非常滿意"];
type Question = { id: number; text: string; type: "yes_no" | "text" | "rating" };
type Form = { rating_type: string; body: string; lang: string; questions: Question[] };
async function request(body: Record<string, unknown>, signal?: AbortSignal) {
  const res = await fetch(EF_URL, {
    method: "POST",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || !data.success) throw Error(data.error || "request_failed");
  return data;
}
function FeedbackPage() {
  const { token } = useSearch({ from: "/feedback" });
  return <FeedbackForm key={token} token={token} />;
}
function FeedbackForm({ token }: { token?: string }) {
  const [form, setForm] = useState<Form | null>(null),
    [rating, setRating] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({}),
    [note, setNote] = useState("");
  const [done, setDone] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const zh = form
    ? form.lang === "zh"
    : typeof navigator !== "undefined" && /^(zh|yue)/i.test(navigator.language);
  useEffect(() => {
    const c = new AbortController();
    request({ token, action: "describe" }, c.signal)
      .then((x) => {
        if (!c.signal.aborted) setForm(x.form);
      })
      .catch(() => {
        if (!c.signal.aborted) setError("link");
      });
    return () => c.abort();
  }, [token]);
  const kind = form?.rating_type;
  const values =
    kind === "thumbs"
      ? [0, 1]
      : Array.from({ length: kind === "nps" ? 11 : kind === "ces" ? 7 : 5 }, (_, i) =>
          kind === "nps" ? i : i + 1,
        );
  const label = (v: number) =>
    kind === "thumbs"
      ? v
        ? "👍"
        : "👎"
      : kind === "stars_1_5"
        ? v + " ★"
        : kind === "csat"
          ? v + " " + (zh ? CSAT_ZH : CSAT_EN)[v - 1]
          : String(v);
  const questions = form?.questions || [];
  async function submit() {
    if (busy || rating === null) return;
    setBusy(true);
    setError("");
    try {
      const data = await request({
        token,
        rating,
        feedback_text: note.trim(),
        answers: kind === "survey" ? { ...answers, 1: String(rating) } : {},
      });
      setDone(data.message);
    } catch (e) {
      setError(e instanceof Error && e.message === "invalid_or_expired_token" ? "link" : "submit");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen bg-slate-50 p-4 pt-12">
      <Card className="mx-auto max-w-lg">
        <CardContent className="space-y-5 pt-6">
          {done ? (
            <p role="status" className="whitespace-pre-wrap">
              {done}
            </p>
          ) : error === "link" ? (
            <p role="alert">
              {zh
                ? "無法載入評分連結，可能已提交或過期。"
                : "This link is unavailable, expired or already used."}
            </p>
          ) : !form ? (
            <p>{zh ? "載入中…" : "Loading…"}</p>
          ) : (
            <>
              <h1 className="text-xl font-semibold">{form.body}</h1>
              {questions[0] && <p>{questions[0].text}</p>}
              <div
                role="group"
                aria-label={zh ? "評分" : "Rating"}
                className="flex flex-wrap gap-2"
              >
                {values.map((v) => (
                  <button
                    type="button"
                    key={v}
                    aria-pressed={v === rating}
                    onClick={() => setRating(v)}
                    className="min-h-11 min-w-11 rounded-lg border px-2 aria-pressed:bg-slate-900 aria-pressed:text-white"
                  >
                    {label(v)}
                  </button>
                ))}
              </div>
              {questions.slice(1).map((q) => (
                <label className="block" key={q.id}>
                  {q.text}
                  {q.type === "text" ? (
                    <textarea
                      className="mt-1 w-full rounded border p-2"
                      maxLength={500}
                      value={answers[q.id] || ""}
                      onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                    />
                  ) : (
                    <select
                      className="mt-1 w-full rounded border p-2"
                      value={answers[q.id] || ""}
                      onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                    >
                      <option value="">{zh ? "請選擇" : "Select"}</option>
                      {(q.type === "yes_no" ? ["yes", "no"] : ["1", "2", "3", "4", "5"]).map(
                        (x) => (
                          <option key={x} value={x}>
                            {x === "yes"
                              ? zh
                                ? "是"
                                : "Yes"
                              : x === "no"
                                ? zh
                                  ? "否"
                                  : "No"
                                : x}
                          </option>
                        ),
                      )}
                    </select>
                  )}
                </label>
              ))}
              <label className="block">
                {zh ? "補充意見（選填）" : "Additional comments (optional)"}
                <textarea
                  maxLength={2000}
                  className="mt-1 w-full rounded border p-2"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              {error && (
                <p role="alert">
                  {zh ? "未能提交，請檢查答案。" : "Could not submit. Check your answers."}
                </p>
              )}
              <Button
                onClick={submit}
                disabled={
                  busy ||
                  rating === null ||
                  questions.slice(1).some((q) => q.type !== "text" && !answers[q.id])
                }
              >
                {zh ? "提交評分" : "Submit feedback"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
