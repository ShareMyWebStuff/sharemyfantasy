import Link from "next/link";
import { MemberPage } from "@/components/member/member-page";
import { requireEligibleMember } from "@/lib/members";

async function UnavailableContent() {
  await requireEligibleMember();
  return <>
    <h1 className="text-2xl font-semibold tracking-tight">Conversation unavailable</h1>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">This conversation or message cannot be opened.</p>
    <Link href="/messages" prefetch={false} className="mt-6 inline-block text-sm underline underline-offset-4">Back to Messages</Link>
  </>;
}

export default function MessageNotFound() {
  return <MemberPage><UnavailableContent /></MemberPage>;
}
