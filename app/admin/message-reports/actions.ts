"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/business/serverguards";
import { createMessageRepository } from "@/lib/messages/repository";

export type ReportReviewState = { error?: string; message?: string };

export async function reviewMessageReport(reportId: string): Promise<ReportReviewState> {
  const { userId } = await requirePlatformAdmin();
  let reviewed;
  try { reviewed = await createMessageRepository().markMessageReportReviewed(userId, reportId); }
  catch { return { error: "We couldn't mark this report reviewed. Please try again." }; }
  if (!reviewed) notFound();
  revalidatePath("/admin/message-reports");
  return { message: "Report marked reviewed." };
}
