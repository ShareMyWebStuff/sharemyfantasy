"use client";

import { useActionState } from "react";
import { openConversation } from "@/app/(member)/messages/actions";
import { Button } from "@/components/ui/button";

export function OpenConversationForm({ interestId, username }: { interestId: string; username?: string }) {
  const [state, action, pending] = useActionState<{ error?: string }, FormData>(openConversation.bind(null, interestId), {});
  return <form action={action} aria-busy={pending} className="mt-3">
    <Button type="submit" variant="outline" disabled={pending} aria-label={username ? `Open conversation with ${username}` : "Open conversation"} className="h-11 px-4">{pending ? "Opening…" : "Open conversation"}</Button>
    <div aria-live="polite">{state.error ? <p role="alert" className="mt-3 text-sm leading-6 text-destructive">{state.error}</p> : null}</div>
  </form>;
}
