"use client";

import { useActionState } from "react";
import { saveUsername } from "@/app/onboarding/username/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function UsernameForm() {
  const [state, action, pending] = useActionState(saveUsername, {});

  return (
    <form action={action} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="username" className="text-sm font-medium">
          Public username
        </label>
        <Input
          id="username"
          name="username"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={3}
          maxLength={24}
          pattern="[A-Za-z0-9_]{3,24}"
          disabled={pending}
          aria-invalid={Boolean(state.error)}
          aria-describedby="username-rules username-error"
        />
        <p id="username-rules" className="text-sm leading-6 text-muted-foreground">
          Use 3–24 letters (A–Z), digits or underscores. Capitalisation is kept for display,
          but names are unique regardless of case.
        </p>
        <p className="text-xs leading-5 text-muted-foreground">
          Choose a name that keeps your identity private. It won&apos;t be taken from your login details.
        </p>
      </div>
      <div id="username-error" aria-live="polite">
        {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
      </div>
      <Button type="submit" disabled={pending} className="h-11 w-full">
        {pending ? "Saving username…" : "Save username"}
      </Button>
    </form>
  );
}
