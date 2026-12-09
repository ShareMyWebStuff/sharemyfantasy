import Link from "next/link";
import { InvitationPage, InvitationPanel } from "@/components/invitations/invitation-panel";

export default function InvitationNotFound() {
  return (
    <InvitationPage>
      <InvitationPanel>
        <h1 className="text-2xl font-semibold tracking-tight">Invitation not found</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">This draft is unavailable.</p>
        <Link href="/invitations" prefetch={false} className="mt-6 inline-block text-sm underline underline-offset-4">Back to my invitations</Link>
      </InvitationPanel>
    </InvitationPage>
  );
}
