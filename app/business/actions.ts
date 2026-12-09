"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireBusinessMember, requireBusinessUser } from "@/lib/business/serverguards";
import { addBusinessStaff, removeBusinessStaff, submitBusinessApplication } from "@/lib/business/service";

export type BusinessActionState = {
  errors?: { businessName?: string; businessType?: string; staffUserId?: string; form?: string };
  message?: string;
};

export async function applyForBusiness(_previous: BusinessActionState, formData: FormData): Promise<BusinessActionState> {
  const { userId } = await requireBusinessUser();
  let result;
  try {
    result = await submitBusinessApplication(userId, { businessName: formData.get("businessName"), businessType: formData.get("businessType") });
  } catch {
    return { errors: { form: "We couldn't save your application. Please try again." } };
  }
  if (!result.ok) return { errors: result.errors };
  revalidatePath("/business");
  return { message: result.application.status === "APPROVED" ? "This business is already approved." : result.application.status === "DECLINED" ? "This application was declined. Its status is shown above." : "Application received. Its review status is shown above." };
}

export async function checkBusinessStatus(): Promise<void> {
  await requireBusinessUser();
  revalidatePath("/business");
}

export async function addStaff(organizationId: string, _previous: BusinessActionState, formData: FormData): Promise<BusinessActionState> {
  const { userId, business } = await requireBusinessMember(organizationId);
  if (business.role !== "owner") notFound();
  const staffUserId = formData.get("staffUserId");
  if (typeof staffUserId !== "string" || !staffUserId.trim() || staffUserId.length > 128 || staffUserId.includes("\0")) {
    return { errors: { staffUserId: "Enter the person's business contact ID." } };
  }
  let added;
  try {
    added = await addBusinessStaff(userId, organizationId, staffUserId.trim());
  } catch {
    return { errors: { form: "We couldn't add this staff member. Please try again." } };
  }
  if (!added) return { errors: { form: "We couldn't add this contact. Check their ID and that they have a verified account." } };
  revalidatePath(`/business/${organizationId}/staff`);
  return { message: "Staff access added." };
}

export async function removeStaff(organizationId: string, membershipId: string): Promise<BusinessActionState> {
  const { userId, business } = await requireBusinessMember(organizationId);
  if (business.role !== "owner") notFound();
  let removed;
  try {
    removed = await removeBusinessStaff(userId, organizationId, membershipId);
  } catch {
    return { errors: { form: "We couldn't remove this staff member. Please try again." } };
  }
  if (!removed) return { errors: { form: "This staff access is unavailable or cannot be removed here." } };
  revalidatePath(`/business/${organizationId}/staff`);
  redirect(`/business/${encodeURIComponent(organizationId)}/staff?removed=1`);
}
