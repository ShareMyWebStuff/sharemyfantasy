import type { ReactNode } from "react";

export function AuthPanel({ children }: { children: ReactNode }) {
  return (
    <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
      {children}
    </section>
  );
}

export function AuthLoading() {
  return (
    <AuthPanel>
      <p role="status" className="text-sm text-muted-foreground">
        Loading your account…
      </p>
    </AuthPanel>
  );
}
