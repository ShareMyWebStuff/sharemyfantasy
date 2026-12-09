"use client";

import type { ReactNode } from "react";
import { useSelectedLayoutSegment } from "next/navigation";

// Presentation only: member pages and actions enforce eligibility themselves.
// The route group keeps public/business/onboarding headers out of member UI.
export function SiteHeaderVisibility({ children }: { children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  return segment === "(member)" ? null : children;
}
