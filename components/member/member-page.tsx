import { Suspense, type ReactNode } from "react";

export function MemberPage({ children, loadingLabel = "Loading your member area…" }: {
  children: ReactNode;
  loadingLabel?: string;
}) {
  return (
    <main className="flex-1 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mx-auto w-full max-w-4xl">
        <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">{loadingLabel}</p>}>
          {children}
        </Suspense>
      </div>
    </main>
  );
}
