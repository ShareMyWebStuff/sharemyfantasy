export function isPublicationRevision(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export function isInterestDecision(value: unknown): value is "accept" | "decline" {
  return value === "accept" || value === "decline";
}

export function validateShareConfirmation(input: { revision: unknown; confirm: unknown }):
  { ok: true; revision: string } | { ok: false; error: string } {
  if (input.confirm !== "yes") return { ok: false, error: "Confirm that you want to share this preview with eligible members of ShareMyFantasy." };
  if (!isPublicationRevision(input.revision)) return { ok: false, error: "Reload the preview and review it before sharing." };
  return { ok: true, revision: input.revision };
}
