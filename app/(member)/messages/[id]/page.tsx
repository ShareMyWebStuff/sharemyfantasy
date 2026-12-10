import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MemberPage } from "@/components/member/member-page";
import { Conversation } from "@/components/messages/conversation";
import { requireEligibleMember } from "@/lib/members";
import { createMessageRepository } from "@/lib/messages/repository";

export const metadata: Metadata = { title: "Conversation | ShareMyFantasy", robots: { index: false, follow: false } };

type ConversationProps = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string | string[] }> };

async function ConversationContent({ params, searchParams }: ConversationProps) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const [thread, query] = await Promise.all([createMessageRepository().getConversation(member.id, id), searchParams]);
  if (!thread) notFound();
  return <>
    <Link href="/messages" prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Back to Messages</Link>
    <h1 className="break-words text-2xl font-semibold tracking-tight">Conversation with {thread.other.username}</h1>
    {query.notice === "blocked" ? <p role="status" className="mt-4 text-sm leading-6 font-medium">Member blocked. Neither of you can send messages to the other.</p> : null}
    {query.notice === "reported" ? <p role="status" className="mt-4 text-sm leading-6 font-medium">Message reported. An authorised reviewer can review that message and your report.</p> : null}
    <Conversation key={`${member.id}:${thread.id}`} thread={thread} initialClientToken={randomUUID()} />
    <div className="mt-8 border-t border-border pt-6"><Link href={`/messages/${thread.id}/block`} prefetch={false} className="inline-flex min-h-11 items-center text-sm text-destructive underline underline-offset-4">Block member</Link></div>
  </>;
}

export default function ConversationPage(props: ConversationProps) {
  return <MemberPage loadingLabel="Loading conversation…"><ConversationContent {...props} /></MemberPage>;
}
