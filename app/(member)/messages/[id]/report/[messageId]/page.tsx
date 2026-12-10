import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MemberPage } from "@/components/member/member-page";
import { ReportMessageForm } from "@/components/messages/safety-forms";
import { requireEligibleMember } from "@/lib/members";
import { createMessageRepository } from "@/lib/messages/repository";

export const metadata: Metadata = { title: "Report message | ShareMyFantasy", robots: { index: false, follow: false } };

async function ReportContent({ params }: { params: Promise<{ id: string; messageId: string }> }) {
  const { member } = await requireEligibleMember();
  const { id, messageId } = await params;
  const message = await createMessageRepository().getReportableMessage(member.id, id, messageId);
  if (!message) notFound();
  return <>
    <Link href={`/messages/${id}`} prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Back to conversation</Link>
    <h1 className="text-2xl font-semibold tracking-tight">Report message</h1>
    <p className="mt-3 text-sm leading-7 text-muted-foreground">An authorised reviewer can see this message, its sender and timestamp, and the reason and explanation you submit. Your other messages remain private.</p>
    <section aria-labelledby="reported-message-heading" className="mt-6 rounded-xl border border-border bg-card p-5 sm:p-6">
      <h2 id="reported-message-heading" className="break-words text-sm font-semibold">Message from {message.sender.username}</h2>
      <time dateTime={message.createdAt.toISOString()} className="mt-2 block text-xs leading-6 text-muted-foreground">{message.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" })}</time>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{message.body}</p>
    </section>
    <ReportMessageForm conversationId={id} messageId={message.id} />
  </>;
}

export default function ReportMessagePage({ params }: { params: Promise<{ id: string; messageId: string }> }) {
  return <MemberPage loadingLabel="Loading message…"><ReportContent params={params} /></MemberPage>;
}
