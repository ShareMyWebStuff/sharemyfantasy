"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/business/serverguards";
import { reviewBusinessApplication } from "@/lib/business/service";

export type ApplicationReviewState = { error?: string; message?: string };

export async function reviewApplication(applicationId: string, _previous: ApplicationReviewState, formData: FormData): Promise<ApplicationReviewState> {
  const { userId } = await requirePlatformAdmin();
  const decision = formData.get("decision");
  if (decision !== "approve" && decision !== "decline") return { error: "Choose whether to approve or decline this application." };
  let result;
  try {
    result = await reviewBusinessApplication(userId, applicationId, decision);
  } catch {
    return { error: "We couldn't review this application. Please try again." };
  }
  if (!result.ok) return { error: "This application is unavailable or has already received a different decision. Refresh the page to check its status." };
  revalidatePath("/admin");
  revalidatePath("/business");
  return { message: result.application.status === "APPROVED" ? "Application approved." : "Application declined." };
}
