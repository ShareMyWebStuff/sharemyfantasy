"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { blockMember, reportMessage } from "@/app/(member)/messages/actions";
import { Button } from "@/components/ui/button";
import { REPORT_EXPLANATION_LIMIT, REPORT_REASONS } from "@/lib/messages/validation";

export function BlockMemberForm({ conversationId }: { conversationId: string }) {
  const [state, action, pending] = useActionState<{ error?: string }, FormData>(blockMember.bind(null, conversationId), {});
  return <form action={action} aria-busy={pending} className="mt-6 space-y-5">
    <label className="flex items-start gap-3 text-sm leading-6"><input type="checkbox" name="confirm" value="yes" required disabled={pending} className="mt-1 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring" /><span>I confirm I want to block this member.</span></label>
    <div aria-live="polite">{state.error ? <p role="alert" className="text-sm leading-6 text-destructive">{state.error}</p> : null}</div>
    <div className="flex flex-wrap gap-4"><Button type="submit" variant="destructive" disabled={pending} className="h-11 px-5">{pending ? "Blocking…" : "Confirm block"}</Button><Link href={`/messages/${conversationId}`} prefetch={false} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Cancel</Link></div>
  </form>;
}

export function ReportMessageForm({ conversationId, messageId }: { conversationId: string; messageId: string }) {
  const [state, action, pending] = useActionState<{ error?: string }, FormData>(reportMessage.bind(null, conversationId, messageId), {});
  const [reason, setReason] = useState("");
  const [explanation, setExplanation] = useState("");
  return <form action={action} aria-busy={pending} className="mt-6 space-y-5">
    <div><label htmlFor="report-reason" className="mb-2 block text-sm font-medium">Reason</label><select id="report-reason" name="reason" value={reason} onChange={(event) => setReason(event.target.value)} required disabled={pending} className="min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring"><option value="">Choose a reason</option>{REPORT_REASONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
    <div><label htmlFor="report-explanation" className="mb-2 block text-sm font-medium">Explanation <span className="font-normal text-muted-foreground">(optional)</span></label><textarea id="report-explanation" name="explanation" value={explanation} onChange={(event) => setExplanation(event.target.value)} rows={4} maxLength={REPORT_EXPLANATION_LIMIT} disabled={pending} aria-describedby="report-explanation-help" className="block w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring" /><p id="report-explanation-help" className="mt-2 text-xs leading-6 text-muted-foreground">Up to {REPORT_EXPLANATION_LIMIT} characters. Include only the information needed to review this message.</p></div>
    <div aria-live="polite">{state.error ? <p role="alert" className="text-sm leading-6 text-destructive">{state.error}</p> : null}</div>
    <div className="flex flex-wrap gap-4"><Button type="submit" disabled={pending} className="h-11 px-5">{pending ? "Submitting…" : "Submit report"}</Button><Link href={`/messages/${conversationId}`} prefetch={false} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Cancel</Link></div>
  </form>;
}
