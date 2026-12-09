"use client";

import { useActionState, useState } from "react";
import { applyForBusiness, type BusinessActionState } from "@/app/business/actions";
import { businessTypeOptions } from "@/components/business/business-labels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BUSINESS_NAME_LIMIT } from "@/lib/business/validation";

export function BusinessApplicationForm() {
  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [feedbackVisible, setFeedbackVisible] = useState(true);
  const [state, action, pending] = useActionState(async (previous: BusinessActionState, data: FormData) => {
    const next = await applyForBusiness(previous, data);
    setFeedbackVisible(true);
    if (next.message && !next.errors) setBusinessName("");
    return next;
  }, {});
  const errors = feedbackVisible ? state.errors : undefined;

  return (
    <form action={action} className="space-y-5">
      <div className="space-y-2">
        <label htmlFor="business-name" className="text-sm font-medium">Business name</label>
        <Input id="business-name" name="businessName" value={businessName} onChange={(event) => { setBusinessName(event.target.value); setFeedbackVisible(false); }} maxLength={BUSINESS_NAME_LIMIT} required disabled={pending} aria-invalid={Boolean(errors?.businessName)} aria-describedby="business-name-help business-name-error" />
        <p id="business-name-help" className="text-xs leading-5 text-muted-foreground">The name you use for the business, up to {BUSINESS_NAME_LIMIT} characters.</p>
        <p id="business-name-error" className="text-sm text-destructive">{errors?.businessName}</p>
      </div>
      <div className="space-y-2">
        <label htmlFor="business-type" className="text-sm font-medium">Business type</label>
        <select id="business-type" name="businessType" value={businessType} onChange={(event) => { setBusinessType(event.target.value); setFeedbackVisible(false); }} required disabled={pending} aria-invalid={Boolean(errors?.businessType)} aria-describedby="business-type-error" className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-50">
          <option value="">Choose a business type</option>
          {businessTypeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <p id="business-type-error" className="text-sm text-destructive">{errors?.businessType}</p>
      </div>
      <div aria-live="polite" aria-atomic="true">
        {errors?.form ? <p role="alert" className="text-sm text-destructive">{errors.form}</p> : null}
        {errors?.businessName || errors?.businessType ? <p role="alert" className="text-sm text-destructive">Check the highlighted fields.</p> : null}
        {feedbackVisible && state.message ? <p role="status" className="text-sm font-medium">{state.message}</p> : null}
      </div>
      <Button type="submit" disabled={pending} className="h-11 px-5">{pending ? "Submitting…" : "Submit application"}</Button>
    </form>
  );
}
