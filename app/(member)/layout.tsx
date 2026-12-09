import { Suspense, type ReactNode } from "react";
import { MemberHeader } from "@/components/member/member-header";

export default function MemberLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={<div aria-hidden="true" className="h-29 shrink-0 border-b border-border md:h-24" />}>
        <MemberHeader />
      </Suspense>
      {children}
    </>
  );
}
