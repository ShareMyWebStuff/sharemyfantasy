"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createInvitation, updateInvitation, type InvitationActionState } from "@/app/(member)/invitations/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { INVITATION_DESCRIPTION_LIMIT, INVITATION_TITLE_LIMIT } from "@/lib/invitations/validation";

type EditableDraft = { id: string; title: string; description: string };

export function InvitationForm({ draft, saved = false }: { draft?: EditableDraft; saved?: boolean }) {
  const [title, setTitle] = useState(draft?.title ?? "");
  const [description, setDescription] = useState(draft?.description ?? "");
  const [feedbackVisible, setFeedbackVisible] = useState(true);
  const save = draft ? updateInvitation.bind(null, draft.id) : createInvitation;
  const [state, action, pending] = useActionState(
    async (previous: InvitationActionState, formData: FormData) => {
      const result = await save(previous, formData);
      setFeedbackVisible(true);
      return result;
    },
    saved ? { message: "Draft saved." } : {},
  );
  const errors = feedbackVisible ? state.errors : undefined;

  return (
    <form action={action} className="space-y-6">
      <div className="space-y-2">
        <label htmlFor="invitation-title" className="text-sm font-medium">Title <span className="font-normal text-muted-foreground">(optional)</span></label>
        <Input
          id="invitation-title" name="title" value={title} maxLength={INVITATION_TITLE_LIMIT}
          onChange={(event) => { setTitle(event.target.value); setFeedbackVisible(false); }}
          disabled={pending} aria-invalid={Boolean(errors?.title)}
          aria-describedby="invitation-title-limit invitation-title-error"
        />
        <p id="invitation-title-limit" className="text-xs text-muted-foreground">Up to {INVITATION_TITLE_LIMIT} characters.</p>
        {errors?.title ? <p id="invitation-title-error" className="text-sm text-destructive">{errors.title}</p> : null}
      </div>
      <div className="space-y-2">
        <label htmlFor="invitation-description" className="text-sm font-medium">Description <span className="font-normal text-muted-foreground">(optional)</span></label>
        <textarea
          id="invitation-description" name="description" value={description} maxLength={INVITATION_DESCRIPTION_LIMIT}
          rows={9} onChange={(event) => { setDescription(event.target.value); setFeedbackVisible(false); }}
          disabled={pending} aria-invalid={Boolean(errors?.description)}
          aria-describedby="invitation-description-limit invitation-description-error"
          className="block w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-base text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
        />
        <p id="invitation-description-limit" className="text-xs text-muted-foreground">Up to {INVITATION_DESCRIPTION_LIMIT.toLocaleString("en-GB")} characters. Plain text only.</p>
        {errors?.description ? <p id="invitation-description-error" className="text-sm text-destructive">{errors.description}</p> : null}
      </div>
      <p className="text-sm text-muted-foreground">You can leave either field empty. Add a title or description to save.</p>
      <div aria-live="polite" aria-atomic="true">
        {errors?.form ? <p role="alert" className="text-sm text-destructive">{errors.form}</p> : null}
        {feedbackVisible && state.message ? <p role="status" className="text-sm font-medium">{state.message}</p> : null}
        {errors?.title || errors?.description ? <p role="alert" className="text-sm text-destructive">Check the highlighted fields.</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} className="h-11 px-5">{pending ? "Saving…" : "Save draft"}</Button>
        {draft ? (
          <Link href={`/invitations/${draft.id}/delete`} prefetch={false} className="rounded-lg px-3 py-2 text-sm text-destructive underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
            Delete draft
          </Link>
        ) : null}
      </div>
    </form>
  );
}
