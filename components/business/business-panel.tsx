import { Suspense, type ReactNode } from "react";

export function BusinessPanel({ children }: { children: ReactNode }) {
  return <section className="w-full max-w-3xl rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">{children}</section>;
}

export function BusinessPage({ children, loadingLabel = "Loading business area…" }: { children: ReactNode; loadingLabel?: string }) {
  return (
    <main className="flex flex-1 items-start justify-center px-6 py-12 sm:py-20">
      <Suspense fallback={<BusinessPanel><p role="status" className="text-sm text-muted-foreground">{loadingLabel}</p></BusinessPanel>}>
        {children}
      </Suspense>
    </main>
  );
}
