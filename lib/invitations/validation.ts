export const INVITATION_TITLE_LIMIT = 120;
export const INVITATION_DESCRIPTION_LIMIT = 3_000;

export type InvitationDraftFields = { title: string; description: string };
export type InvitationDraftErrors = { title?: string; description?: string; form?: string };
export type InvitationDraftValidation =
  | { ok: true; value: InvitationDraftFields }
  | { ok: false; errors: InvitationDraftErrors };

// Missing fields are incomplete drafts. Files and other non-text values are
// rejected; content is kept as plain text and escaped by React when displayed.
export function validateInvitationDraft(input: {
  title: unknown;
  description: unknown;
}): InvitationDraftValidation {
  const errors: InvitationDraftErrors = {};
  const value: InvitationDraftFields = { title: "", description: "" };
  for (const field of ["title", "description"] as const) {
    const submitted = input[field];
    if (submitted !== null && submitted !== undefined && typeof submitted !== "string") {
      errors[field] = `Enter the ${field} as plain text.`;
      continue;
    }
    const text = typeof submitted === "string" ? submitted.trim() : "";
    const limit = field === "title" ? INVITATION_TITLE_LIMIT : INVITATION_DESCRIPTION_LIMIT;
    if (text.length > limit) errors[field] = `Keep the ${field} to ${limit.toLocaleString("en-GB")} characters or fewer.`;
    else if (text.includes("\0")) errors[field] = `Remove unsupported null characters from the ${field}.`;
    value[field] = text;
  }
  if (!errors.title && !errors.description && !value.title && !value.description) {
    errors.form = "Add a title or description before saving your draft.";
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}
