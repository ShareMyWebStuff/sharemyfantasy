"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireEligibleMember } from "@/lib/members";
import { createPhotoRepository } from "@/lib/photos/repository";
import { createPhotoService } from "@/lib/photos/service";
import { isPhotoAudience } from "@/lib/photos/validation";

export type PhotoActionState = { errors?: Partial<Record<"form" | "file" | "audience" | "usernames", string>>; message?: string };

function saved(notice: "audience" | "main" | "deleted"): never {
  revalidatePath("/profile");
  revalidatePath("/profile/photos");
  revalidatePath("/", "layout");
  redirect(`/profile/photos?notice=${notice}`);
}

export async function savePhotoAudience(id: string, _previous: PhotoActionState, formData: FormData): Promise<PhotoActionState> {
  const { member } = await requireEligibleMember();
  const audience = formData.get("audience");
  if (!isPhotoAudience(audience)) return { errors: { audience: "Choose who can see this photo." } };
  const usernames = formData.getAll("usernames");
  if (usernames.some((value) => typeof value !== "string") || usernames.length > 100) return { errors: { usernames: "Check the selected usernames and try again." } };
  try {
    const repository = createPhotoRepository();
    const eligibility = await repository.getOwnerEligibilityContext(member.id);
    if (!eligibility) return { errors: { form: "Complete member verification before changing photo access." } };
    const result = await repository.savePhotoAudience(member.id, id, audience, usernames as string[], eligibility);
    if (!result.ok) return { errors: result.reason === "invalid_recipients" ? { usernames: "We couldn't share with those members. Check each exact username and that they can access the member area." } : { form: "This photo is unavailable. Refresh the page and try again." } };
  } catch { return { errors: { form: "We couldn't save the photo audience. Please try again." } }; }
  saved("audience");
}

export async function makeMainPhoto(id: string): Promise<PhotoActionState> {
  const { member } = await requireEligibleMember();
  try {
    if (!await createPhotoRepository().setMainPhoto(member.id, id)) return { errors: { form: "This photo is unavailable. Refresh the page and try again." } };
  } catch { return { errors: { form: "We couldn't change your main photo. Please try again." } }; }
  saved("main");
}

export async function deletePhoto(id: string): Promise<PhotoActionState> {
  const { member } = await requireEligibleMember();
  try {
    if (!await createPhotoService().deleteOwnPhoto(member.id, id)) return { errors: { form: "This photo is unavailable. Refresh the page and try again." } };
  } catch { return { errors: { form: "We couldn't delete this photo. Please try again." } }; }
  saved("deleted");
}
