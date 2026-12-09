"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireEligibleMember } from "@/lib/members";
import { createInvitationRepository } from "@/lib/invitations/repository";
import { validateInvitationDraft } from "@/lib/invitations/validation";

export type InvitationActionState = {
  errors?: { title?: string; description?: string; form?: string };
  message?: string;
};

export async function createInvitation(
  _previousState: InvitationActionState,
  formData: FormData,
): Promise<InvitationActionState> {
  const { member } = await requireEligibleMember();
  const result = validateInvitationDraft({ title: formData.get("title"), description: formData.get("description") });
  if (!result.ok) return { errors: result.errors };

  let draft;
  try {
    draft = await createInvitationRepository().createDraft(member.id, result.value);
  } catch {
    return { errors: { form: "We couldn't save your draft. Please try again." } };
  }
  revalidatePath("/invitations");
  revalidatePath("/dashboard");
  redirect(`/invitations/${draft.id}?saved=1`);
}

export async function updateInvitation(
  id: string,
  _previousState: InvitationActionState,
  formData: FormData,
): Promise<InvitationActionState> {
  const { member } = await requireEligibleMember();
  const repository = createInvitationRepository();
  if (!await repository.getDraft(member.id, id)) notFound();
  const result = validateInvitationDraft({ title: formData.get("title"), description: formData.get("description") });
  if (!result.ok) return { errors: result.errors };

  let draft;
  try {
    draft = await repository.updateDraft(member.id, id, result.value);
  } catch {
    return { errors: { form: "We couldn't save your changes. Please try again." } };
  }
  if (!draft) notFound();
  revalidatePath("/invitations");
  revalidatePath("/dashboard");
  revalidatePath(`/invitations/${id}`);
  return { message: "Draft saved." };
}

export async function deleteInvitation(
  id: string,
): Promise<InvitationActionState> {
  const { member } = await requireEligibleMember();
  let deleted;
  try {
    deleted = await createInvitationRepository().deleteDraft(member.id, id);
  } catch {
    return { errors: { form: "We couldn't delete your draft. Please try again." } };
  }
  if (!deleted) notFound();
  revalidatePath("/invitations");
  revalidatePath("/dashboard");
  redirect("/invitations?deleted=1");
}
