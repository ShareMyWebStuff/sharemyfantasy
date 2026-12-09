"use client";

import Link from "next/link";
import { useActionState } from "react";
import { deleteInvitation } from "@/app/(member)/invitations/actions";
import { Button } from "@/components/ui/button";

export function DeleteInvitationForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(deleteInvitation.bind(null, id), {});

  return (
    <form action={action} className="space-y-5">
      <div aria-live="polite">
        {state.errors?.form ? <p role="alert" className="text-sm text-destructive">{state.errors.form}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="destructive" disabled={pending} className="h-11 px-5">
          {pending ? "Deleting…" : "Delete draft"}
        </Button>
        <Link href={`/invitations/${id}`} prefetch={false} className="rounded-lg px-3 py-2 text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
          Cancel
        </Link>
      </div>
    </form>
  );
}
