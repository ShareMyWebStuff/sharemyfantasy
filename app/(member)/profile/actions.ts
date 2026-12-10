"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireEligibleMember } from "@/lib/members";
import { createProfileRepository } from "@/lib/profiles/repository";
import { readProfileDetailsForm, type ProfileDetailsErrors } from "@/lib/profiles/details-validation";

export type ProfileActionState = { errors?: ProfileDetailsErrors; message?: string };

export async function updateProfile(
  _previous: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  // Recheck eligibility on every save, including an editor opened before a
  // pass expired. Ownership comes only from the authenticated member.
  const { member } = await requireEligibleMember();
  const checked = readProfileDetailsForm(formData);
  if (!checked.ok) return { errors: checked.errors };

  let saved;
  try {
    saved = await createProfileRepository().updateOwnProfileDetails(member.id, checked.value);
  } catch {
    // Never return or log database errors containing private profile text.
    return { errors: { form: "We couldn't save your profile details. Please try again." } };
  }
  if (!saved) return { errors: { form: "We couldn't save your profile details. Refresh the page and try again." } };

  revalidatePath("/profile");
  revalidatePath("/profile/edit");
  revalidatePath("/profile/preview");
  revalidatePath(`/members/${member.id}`);
  revalidatePath("/browse/invitations");
  revalidatePath("/discover");
  redirect("/profile?saved=1");
}
