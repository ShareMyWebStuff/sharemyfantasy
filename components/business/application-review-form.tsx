"use client";

import { useActionState } from "react";
import { reviewApplication } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";

export function ApplicationReviewForm({ applicationId }: { applicationId: string }) {
  const [state, action, pending] = useActionState(reviewApplication.bind(null, applicationId), {});
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <Button type="submit" name="decision" value="approve" disabled={pending} className="h-10">{pending ? "Reviewing…" : "Approve application"}</Button>
        <Button type="submit" name="decision" value="decline" variant="outline" disabled={pending} className="h-10">Decline application</Button>
      </div>
      <div aria-live="polite" aria-atomic="true">
        {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
        {state.message ? <p role="status" className="text-sm font-medium">{state.message}</p> : null}
      </div>
    </form>
  );
}
