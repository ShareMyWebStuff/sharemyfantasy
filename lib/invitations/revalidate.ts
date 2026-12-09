import "server-only";
import { revalidatePath } from "next/cache";

export function revalidateInvitationPaths({ draftId, publicationId }: { draftId?: string; publicationId?: string } = {}) {
  revalidatePath("/dashboard");
  revalidatePath("/invitations");
  revalidatePath("/browse/invitations");
  // All member detail/status reads remain uncached. Also invalidate visited
  // client routes so returning after a mutation cannot retain a stale snapshot.
  revalidatePath("/browse/invitations/[id]", "page");
  if (draftId) {
    revalidatePath(`/invitations/${draftId}`);
    revalidatePath(`/invitations/${draftId}/share`);
    revalidatePath(`/invitations/${draftId}/withdraw`);
    revalidatePath(`/invitations/${draftId}/delete`);
  }
  if (publicationId) revalidatePath(`/browse/invitations/${publicationId}`);
}
