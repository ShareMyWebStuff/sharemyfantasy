import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MemberPage } from "@/components/member/member-page";
import { BlockMemberForm } from "@/components/messages/safety-forms";
import { requireEligibleMember } from "@/lib/members";
import { createMessageRepository } from "@/lib/messages/repository";

export const metadata: Metadata = { title: "Block member | ShareMyFantasy", robots: { index: false, follow: false } };

async function BlockContent({ params }: { params: Promise<{ id: string }> }) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const thread = await createMessageRepository().getConversation(member.id, id);
  if (!thread) notFound();
  return <>
    <Link href={`/messages/${thread.id}`} prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Back to conversation</Link>
    <h1 className="text-2xl font-semibold tracking-tight">Block member</h1>
    <p className="mt-4 break-words text-sm leading-7">Block {thread.other.username}?</p>
    <p className="mt-3 text-sm leading-7 text-muted-foreground">Blocking stops messages in both directions, including from an already-open tab. Accepting another invitation will not create a way around the block.</p>
    <p className="mt-3 text-sm leading-7 text-muted-foreground">Existing history stays readable while you are eligible, so you can report a received message. Blocking does not submit a report.</p>
    <BlockMemberForm conversationId={thread.id} />
  </>;
}

export default function BlockMemberPage({ params }: { params: Promise<{ id: string }> }) {
  return <MemberPage loadingLabel="Loading conversation…"><BlockContent params={params} /></MemberPage>;
}
