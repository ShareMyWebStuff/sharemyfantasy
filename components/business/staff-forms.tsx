"use client";

import { useActionState, useState } from "react";
import { addStaff, removeStaff, type BusinessActionState } from "@/app/business/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AddStaffForm({ organizationId }: { organizationId: string }) {
  const [contactId, setContactId] = useState("");
  const [state, action, pending] = useActionState(async (previous: BusinessActionState, data: FormData) => {
    const next = await addStaff(organizationId, previous, data);
    if (next.message) setContactId("");
    return next;
  }, {});

  return (
    <form action={action} className="space-y-4">
      <label htmlFor="staff-contact-id" className="block text-sm font-medium">Business contact ID</label>
      <Input id="staff-contact-id" name="staffUserId" value={contactId} onChange={(event) => setContactId(event.target.value)} required maxLength={128} disabled={pending} aria-invalid={Boolean(state.errors?.staffUserId)} aria-describedby="staff-id-help staff-id-error" autoComplete="off" spellCheck={false} />
      <p id="staff-id-help" className="text-sm leading-6 text-muted-foreground">Ask your colleague to sign in to the business area and share their business contact ID. They will receive staff access to this business.</p>
      <p id="staff-id-error" className="text-sm text-destructive">{state.errors?.staffUserId}</p>
      <div aria-live="polite" aria-atomic="true">
        {state.errors?.form ? <p role="alert" className="text-sm text-destructive">{state.errors.form}</p> : null}
        {state.message ? <p role="status" className="text-sm font-medium">{state.message}</p> : null}
      </div>
      <Button type="submit" disabled={pending} className="h-11">{pending ? "Adding…" : "Add staff member"}</Button>
    </form>
  );
}

export function RemoveStaffForm({ organizationId, membershipId }: { organizationId: string; membershipId: string }) {
  const [state, action, pending] = useActionState(removeStaff.bind(null, organizationId, membershipId), {});
  return (
    <form action={action} className="space-y-2">
      <Button type="submit" variant="outline" disabled={pending}>{pending ? "Removing…" : "Remove staff access"}</Button>
      <div aria-live="polite">
        {state.errors?.form ? <p role="alert" className="text-sm text-destructive">{state.errors.form}</p> : null}
        {state.message ? <p role="status" className="text-sm font-medium">{state.message}</p> : null}
      </div>
    </form>
  );
}
