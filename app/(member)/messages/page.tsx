import type { Metadata } from "next";
import Link from "next/link";
import { MemberPage } from "@/components/member/member-page";
import { requireEligibleMember } from "@/lib/members";
import { createMessageRepository } from "@/lib/messages/repository";

export const metadata: Metadata = { title: "Messages | ShareMyFantasy", robots: { index: false, follow: false } };

async function MessagesContent() {
  const { member } = await requireEligibleMember();
  const conversations = await createMessageRepository().listConversations(member.id);
  return <>
    <h1 className="text-2xl font-semibold tracking-tight">Messages</h1>
    {conversations.length ? <ul className="mt-6 divide-y divide-border rounded-xl border border-border bg-card px-5">{conversations.map((conversation) => <li key={conversation.id}>
      <Link href={`/messages/${conversation.id}`} prefetch={false} className="block rounded-lg py-5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"><h2 className="break-words font-semibold">{conversation.other.username}</h2><p className="mt-2 text-xs leading-6 text-muted-foreground">Latest activity <time dateTime={conversation.lastActivityAt.toISOString()}>{conversation.lastActivityAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" })}</time></p></Link>
    </li>)}</ul> : <div className="mt-6 rounded-xl border border-border bg-card p-6"><p className="text-sm leading-6 text-muted-foreground">Your conversations will appear here once an invitation response is accepted.</p><Link href="/browse/invitations" prefetch={false} className="mt-4 inline-block text-sm underline underline-offset-4">Browse invitations</Link></div>}
  </>;
}

export default function MessagesPage() {
  return <MemberPage><MessagesContent /></MemberPage>;
}
