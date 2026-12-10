"use client";

import { useActionState } from "react";
import { reviewMessageReport } from "@/app/admin/message-reports/actions";
import { Button } from "@/components/ui/button";

export function ReportReviewForm({ reportId }: { reportId: string }) {
  const [state, action, pending] = useActionState(reviewMessageReport.bind(null, reportId), {});
  return <form action={action} aria-busy={pending} className="mt-5">
    <Button type="submit" disabled={pending} className="h-11 px-4">{pending ? "Saving…" : "Mark reviewed"}</Button>
    <div aria-live="polite">
      {state.error ? <p role="alert" className="mt-3 text-sm text-destructive">{state.error}</p> : null}
      {state.message ? <p role="status" className="mt-3 text-sm">{state.message}</p> : null}
    </div>
  </form>;
}
