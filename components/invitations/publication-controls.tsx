"use client";

import { useActionState } from "react";
import { decideInterest, expressInterest, shareInvitation, withdrawInvitation } from "@/app/(member)/invitations/sharing-actions";
import { Button } from "@/components/ui/button";

type ActionState = { error?: string };

function ActionError({ state }: { state: ActionState }) {
  return <div aria-live="polite">{state.error ? <p role="alert" className="mt-3 text-sm leading-6 text-destructive">{state.error}</p> : null}</div>;
}

export function ShareInvitationForm({ draftId, revision }: { draftId: string; revision: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(shareInvitation.bind(null, draftId), {});
  return <form action={action} aria-busy={pending} className="mt-6 space-y-5">
    <input type="hidden" name="revision" value={revision} />
    <label className="flex items-start gap-3 text-sm leading-6">
      <input type="checkbox" name="confirm" value="yes" required disabled={pending} className="mt-1 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring" />
      <span>I confirm I want to share this invitation with eligible members of ShareMyFantasy.</span>
    </label>
    <Button type="submit" disabled={pending} className="h-11 px-5">{pending ? "Sharing…" : "Confirm share invitation"}</Button>
    <ActionError state={state} />
  </form>;
}

export function WithdrawInvitationForm({ draftId, publicationId }: { draftId: string; publicationId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(withdrawInvitation.bind(null, draftId, publicationId), {});
  return <form action={action} aria-busy={pending} className="mt-6 space-y-5">
    <label className="flex items-start gap-3 text-sm leading-6">
      <input type="checkbox" name="confirm" value="yes" required disabled={pending} className="mt-1 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring" />
      <span>I confirm I want to withdraw this invitation.</span>
    </label>
    <Button type="submit" variant="destructive" disabled={pending} className="h-11 px-5">{pending ? "Withdrawing…" : "Confirm withdrawal"}</Button>
    <ActionError state={state} />
  </form>;
}

export function ExpressInterestForm({ publicationId }: { publicationId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(expressInterest.bind(null, publicationId), {});
  return <form action={action} aria-busy={pending} className="mt-5">
    <Button type="submit" disabled={pending} className="h-11 px-5">{pending ? "Sending interest…" : "I’m interested"}</Button>
    <ActionError state={state} />
  </form>;
}

export function InterestDecisionForms({ publicationId, interestId, username }: { publicationId: string; interestId: string; username: string }) {
  const [acceptState, acceptAction, accepting] = useActionState<ActionState, FormData>(decideInterest.bind(null, publicationId, interestId, "accept"), {});
  const [declineState, declineAction, declining] = useActionState<ActionState, FormData>(decideInterest.bind(null, publicationId, interestId, "decline"), {});
  const pending = accepting || declining;
  return <div className="mt-3" aria-busy={pending}>
    <div className="flex flex-wrap gap-3">
      <form action={acceptAction}>
        <Button type="submit" disabled={pending} aria-label={`Accept interest from ${username}`} className="h-11 px-4">{accepting ? "Accepting…" : "Accept"}</Button>
      </form>
      <form action={declineAction}>
        <Button type="submit" variant="outline" disabled={pending} aria-label={`Decline interest from ${username}`} className="h-11 px-4">{declining ? "Declining…" : "Decline"}</Button>
      </form>
    </div>
    <ActionError state={acceptState.error ? acceptState : declineState} />
  </div>;
}
