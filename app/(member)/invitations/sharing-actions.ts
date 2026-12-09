"use server";

import { notFound, redirect } from "next/navigation";
import { requireEligibleMember } from "@/lib/members";
import { createPublishedInvitationRepository } from "@/lib/invitations/publications";
import { revalidateInvitationPaths } from "@/lib/invitations/revalidate";
import { isInterestDecision, validateShareConfirmation } from "@/lib/invitations/sharing-validation";

export type SharingActionState = { error?: string };

export async function shareInvitation(draftId: string, _previous: SharingActionState, formData: FormData): Promise<SharingActionState> {
  const { member } = await requireEligibleMember();
  const confirmation = validateShareConfirmation({ revision: formData.get("revision"), confirm: formData.get("confirm") });
  if (!confirmation.ok) return { error: confirmation.error };
  let result;
  try {
    result = await createPublishedInvitationRepository().publishDraft(member.id, draftId, confirmation.revision);
  } catch { return { error: "We couldn't share your invitation. Please try again." }; }
  if (!result.ok) {
    if (result.reason === "unavailable") notFound();
    if (result.reason === "draft_changed") {
      revalidateInvitationPaths({ draftId });
      redirect(`/invitations/${draftId}/share?changed=1`);
    }
    return { error: "Save both a title and a description before sharing your invitation." };
  }
  revalidateInvitationPaths({ draftId, publicationId: result.publication.id });
  redirect("/invitations?notice=shared");
}

export async function withdrawInvitation(draftId: string, publicationId: string, _previous: SharingActionState, formData: FormData): Promise<SharingActionState> {
  const { member } = await requireEligibleMember();
  if (formData.get("confirm") !== "yes") return { error: "Confirm that you want to withdraw this shared invitation." };
  let result;
  try { result = await createPublishedInvitationRepository().withdrawPublication(member.id, draftId, publicationId); }
  catch { return { error: "We couldn't withdraw your invitation. Please try again." }; }
  if (!result.ok) notFound();
  revalidateInvitationPaths({ draftId, publicationId });
  redirect("/invitations?notice=withdrawn");
}

export async function expressInterest(publicationId: string): Promise<SharingActionState> {
  const { member } = await requireEligibleMember();
  let result;
  try { result = await createPublishedInvitationRepository().expressInterest(member.id, publicationId); }
  catch { return { error: "We couldn't send your interest. Please try again." }; }
  if (!result.ok) {
    if (result.reason === "self_response") return { error: "You cannot respond to your own invitation." };
    notFound();
  }
  revalidateInvitationPaths({ publicationId });
  redirect(`/browse/invitations/${publicationId}?notice=interested`);
}

export async function decideInterest(publicationId: string, interestId: string, decision: "accept" | "decline"): Promise<SharingActionState> {
  const { member } = await requireEligibleMember();
  if (!isInterestDecision(decision)) return { error: "Choose Accept or Decline for this response." };
  let result;
  try { result = await createPublishedInvitationRepository().decideInterest(member.id, publicationId, interestId, decision); }
  catch { return { error: "We couldn't save your decision. Please try again." }; }
  if (!result.ok) {
    if (result.reason === "unavailable") notFound();
    if (result.reason === "withdrawn") return { error: "This invitation has been withdrawn. Decisions are closed." };
    if (result.reason === "already_decided") return { error: "This response already has a decision. Refresh to see its current status." };
    return { error: "Choose Accept or Decline for this response." };
  }
  revalidateInvitationPaths({ publicationId });
  redirect(`/invitations?notice=${decision === "accept" ? "accepted" : "declined"}`);
}
