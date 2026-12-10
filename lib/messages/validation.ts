export const MESSAGE_LIMIT = 2_000;
export const REPORT_EXPLANATION_LIMIT = 500;
export const REPORT_REASONS = [
  { value: "harassment", label: "Harassment or threats" },
  { value: "unwanted_content", label: "Unwanted content" },
  { value: "spam", label: "Spam or scam" },
  { value: "other", label: "Something else" },
] as const;
export type ReportReason = typeof REPORT_REASONS[number]["value"];

export function validMessageId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 128 && !/[\u0000-\u001f\u007f]/u.test(value);
}
export function validClientToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
}

// HTML multipart submission canonicalises textarea newlines to CRLF. Store
// LF consistently so character limits, retry comparisons and composer clearing
// agree with the browser's textarea value while retaining all line breaks.
export function normalizeMessageText(value: string): string {
  return value.replace(/\r\n?/g, "\n").trim();
}

export function validateMessage(input: { body: unknown; clientToken: unknown }):
  { ok: true; value: { body: string; clientToken: string } } | { ok: false; error: string } {
  if (typeof input.body !== "string" || !input.body.trim()) return { ok: false, error: "Write a message before sending." };
  const body = normalizeMessageText(input.body);
  if (body.length > MESSAGE_LIMIT) return { ok: false, error: "Keep your message to 2,000 characters or fewer." };
  if (body.includes("\0")) return { ok: false, error: "Remove unsupported null characters from your message." };
  if (!validClientToken(input.clientToken)) return { ok: false, error: "Reload this conversation before sending. Keep a copy of your draft first." };
  return { ok: true, value: { body, clientToken: input.clientToken.toLowerCase() } };
}

export function validateMessageReport(input: { reason: unknown; explanation: unknown }):
  { ok: true; value: { reason: ReportReason; explanation: string } } | { ok: false; error: string } {
  if (!REPORT_REASONS.some(({ value }) => value === input.reason)) return { ok: false, error: "Choose a reason for reporting this message." };
  if (input.explanation !== null && input.explanation !== undefined && typeof input.explanation !== "string") return { ok: false, error: "Enter your explanation as plain text." };
  const explanation = typeof input.explanation === "string" ? normalizeMessageText(input.explanation) : "";
  if (explanation.length > REPORT_EXPLANATION_LIMIT) return { ok: false, error: "Keep your explanation to 500 characters or fewer." };
  if (explanation.includes("\0")) return { ok: false, error: "Remove unsupported null characters from your explanation." };
  return { ok: true, value: { reason: input.reason as ReportReason, explanation } };
}
