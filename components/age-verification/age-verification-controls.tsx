"use client";

import { useActionState, useEffect, useState } from "react";
import { ageVerificationAction } from "@/app/onboarding/age-verification/actions";
import { Button } from "@/components/ui/button";
import { setupIssueMessage } from "@/lib/age-verification/setup-issues";
import type { AgeVerificationView } from "@/lib/age-verification/service";

const statusCopy: Record<AgeVerificationView["status"], { title: string; description: string }> = {
  unverified: {
    title: "Age check needed",
    description: "Start the hosted Didit check when you are ready. No verification session is created just by viewing this page.",
  },
  policy_changed: {
    title: "A new age check is needed",
    description: "The age-check policy has changed since your previous attempt. Access stays locked until you start and pass a new check under the current policy.",
  },
  pending: {
    title: "Your check is pending",
    description: "Your check is not complete yet. Continue the same check, or request its latest result. Rechecking does not start another session.",
  },
  in_review: {
    title: "Your check is in review",
    description: "Didit is reviewing the check. Access stays locked until an adult pass is confirmed.",
  },
  declined: {
    title: "This check did not pass",
    description: "This check did not confirm that the UK 18+ policy was met. The member area stays locked.",
  },
  inconclusive: {
    title: "The age estimate was inconclusive",
    description: "An inconclusive estimate is not a confirmed under-18 result. If the Didit workflow offers document-based 18+ verification, continue there to use that alternative.",
  },
  abandoned: {
    title: "Your check was not completed",
    description: "The check was left unfinished. You can try again when a new check is available.",
  },
  expired: {
    title: "Your check has expired",
    description: "The previous check is no longer usable. Start a new check when you are ready.",
  },
  verified: {
    title: "Age check passed",
    description: "Your private test pass has been confirmed for this UK sandbox policy. Sandbox results are simulated.",
  },
  unsupported: {
    title: "This pilot is currently available in the UK",
    description: "The current connection country is outside the enabled UK pilot. No age-check session will be started. You can sign out below.",
  },
  unknown: {
    title: "We could not confirm the connection country",
    description: "This pilot is currently available in the UK. We cannot unlock the member area without a trusted country result, and no age-check session will be started. You can sign out below.",
  },
  configuration_error: {
    title: "The age-check sandbox is not ready",
    description: "The server could not confirm a usable sandbox configuration. Check the setup guide, update the settings and reload this page. Access stays locked.",
  },
  provider_unavailable: {
    title: "The age-check service is unavailable",
    description: "We could not retrieve a trusted result from Didit. Access stays locked. Please try checking the result again shortly.",
  },
};

export function AgeVerificationControls({ initialState }: { initialState: AgeVerificationView }) {
  const [secondsRemaining, setSecondsRemaining] = useState(initialState.retryAfterSeconds ?? 0);
  const [state, action, pending] = useActionState(
    async (previous: AgeVerificationView, formData: FormData) => {
      const next = await ageVerificationAction(previous, formData);
      setSecondsRemaining(next.retryAfterSeconds ?? 0);
      return next;
    },
    initialState,
  );
  const countingDown = secondsRemaining > 0;

  useEffect(() => {
    if (!countingDown) return;
    const timer = window.setInterval(() => {
      setSecondsRemaining((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countingDown]);

  const copy = statusCopy[state.status];
  const resuming = ["pending", "in_review", "inconclusive"].includes(state.status);
  const setupProblem = ["configuration_error", "provider_unavailable"].includes(state.status)
    ? setupIssueMessage(state.setupIssue)
    : undefined;

  return (
    <form action={action} className="space-y-4">
      <div className="rounded-lg border border-border bg-muted p-4" aria-live="polite" aria-atomic="true">
        <h2 className="text-sm font-semibold">{copy.title}</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{copy.description}</p>
        {setupProblem ? (
          <p className="mt-3 text-sm leading-6 text-foreground">
            <span className="font-semibold">Setup issue: </span>{setupProblem}
          </p>
        ) : null}
        {state.status === "configuration_error" ? (
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Once setup passes, choose <strong>Start age check</strong> to open Didit.
          </p>
        ) : null}
        {!state.sandbox ? (
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Sandbox checks are disabled on this server. You can sign out below.
          </p>
        ) : null}
      </div>

      {state.sandbox && (state.canStart || state.canRecheck) ? (
        <p className="text-xs leading-5 text-muted-foreground">
          Use Didit sample data only. Do not upload real identity documents or other personal data in this test.
        </p>
      ) : null}

      {state.canStart ? (
        <Button type="submit" name="intent" value="start" disabled={pending || countingDown} className="h-11 w-full">
          {pending ? "Please wait…" : countingDown ? `Try again in ${secondsRemaining}s` : state.status === "policy_changed" ? "Start a new age check" : resuming ? "Continue age check" : "Start age check"}
        </Button>
      ) : null}

      {state.canRecheck ? (
        <Button
          type="submit"
          name="intent"
          value="check"
          variant="outline"
          disabled={pending || countingDown}
          className="h-11 w-full"
        >
          {pending ? "Checking…" : countingDown ? `Check again in ${secondsRemaining}s` : "Check result"}
        </Button>
      ) : null}

      {!state.canStart && !state.canRecheck && ["configuration_error", "provider_unavailable"].includes(state.status) ? (
        <Button type="submit" name="intent" value="status" variant="outline" disabled={pending} className="h-11 w-full">
          {pending ? "Checking setup…" : "Check setup again"}
        </Button>
      ) : null}

      {state.canRecheck ? (
        <p className="text-xs leading-5 text-muted-foreground">
          Results can be delayed. Each click requests the existing check once; requests are limited by the server.
        </p>
      ) : null}
    </form>
  );
}
