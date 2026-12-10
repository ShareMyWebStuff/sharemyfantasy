import Link from "next/link";
import type { MyInvitationResponse, OwnPublication } from "@/lib/invitations/publications";
import { InterestDecisionForms } from "./publication-controls";
import { OpenConversationForm } from "@/components/messages/open-conversation-form";

export function InvitationDate({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" })}</time>;
}

export function interestStatusLabel(status: string): string {
  return status === "ACCEPTED" ? "Accepted" : status === "DECLINED" ? "Declined" : "Pending";
}

export function SharedInvitationText({ title, description, headingLevel = 2 }: { title: string; description: string; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return <div className="space-y-3">
    <Heading className="break-words text-xl font-semibold">{title}</Heading>
    <p className="whitespace-pre-wrap break-words text-sm leading-7">{description}</p>
  </div>;
}

export function OwnerPublicationCard({ publication }: { publication: OwnPublication }) {
  const withdrawn = publication.withdrawnAt !== null;
  return <article id={`publication-${publication.id}`} aria-labelledby={`publication-heading-${publication.id}`} className="rounded-xl border border-border p-5 sm:p-6">
    <h3 id={`publication-heading-${publication.id}`} className="break-words text-lg font-semibold">{withdrawn ? "Invitation withdrawn" : publication.title}</h3>
    <p className="mt-2 text-xs leading-6 text-muted-foreground">Shared <InvitationDate date={publication.publishedAt} />{publication.withdrawnAt ? <> · Withdrawn <InvitationDate date={publication.withdrawnAt} /></> : null}</p>
    {!withdrawn ? <div className="mt-3 flex flex-wrap gap-x-5 gap-y-3 text-sm">
      <Link href={`/browse/invitations/${publication.id}`} prefetch={false} className="underline underline-offset-4">View shared invitation</Link>
      {publication.draftId ? <Link href={`/invitations/${publication.draftId}/withdraw`} prefetch={false} className="underline underline-offset-4">Withdraw invitation</Link> : null}
    </div> : <p className="mt-3 text-sm leading-6 text-muted-foreground">This version is closed. New responses and decisions are unavailable.</p>}
    <section aria-label="Responses to this invitation" className="mt-5 border-t border-border pt-5">
      <h4 className="text-sm font-semibold">Responses</h4>
      {publication.interests.length ? <ul className="mt-3 divide-y divide-border">{publication.interests.map((interest) => <li key={interest.id} id={`interest-${interest.id}`} className="py-4 first:pt-0 last:pb-0">
        <p className="break-words text-sm font-medium">{interest.responder.username}</p>
        <p className="mt-1 text-xs leading-6 text-muted-foreground">Interest sent <InvitationDate date={interest.createdAt} /></p>
        <p className="mt-1 text-sm">{withdrawn && interest.status === "PENDING" ? "Invitation withdrawn" : interestStatusLabel(interest.status)}</p>
        {interest.decidedAt ? <p className="mt-1 text-xs leading-6 text-muted-foreground">Decided <InvitationDate date={interest.decidedAt} /></p> : null}
        {!withdrawn && interest.status === "PENDING" ? <InterestDecisionForms publicationId={publication.id} interestId={interest.id} username={interest.responder.username} /> : null}
        {interest.status === "ACCEPTED" ? <OpenConversationForm interestId={interest.id} username={interest.responder.username} /> : null}
      </li>)}</ul> : <p className="mt-3 text-sm leading-6 text-muted-foreground">No responses to this version.</p>}
    </section>
  </article>;
}

export function MyResponseCard({ response }: { response: MyInvitationResponse }) {
  const publication = response.publication;
  return <li id={`response-${response.id}`} className="rounded-xl border border-border p-5 sm:p-6">
    {publication ? <>
      <h3 className="break-words font-semibold"><Link href={`/browse/invitations/${publication.id}`} prefetch={false} className="underline underline-offset-4">{publication.title}</Link></h3>
      <p className="mt-2 break-words text-sm leading-6 text-muted-foreground">Shared by {publication.author.username}</p>
    </> : <h3 className="font-semibold">{response.withdrawn ? "Invitation withdrawn" : "Invitation unavailable"}</h3>}
    <p className="mt-2 text-sm">{response.withdrawn && response.status === "PENDING" ? "Invitation withdrawn" : interestStatusLabel(response.status)}</p>
    <p className="mt-2 text-xs leading-6 text-muted-foreground">Interest sent <InvitationDate date={response.createdAt} /></p>
    {response.decidedAt ? <p className="mt-1 text-xs leading-6 text-muted-foreground">Decided <InvitationDate date={response.decidedAt} /></p> : null}
    {!publication ? <p className="mt-3 text-sm leading-6 text-muted-foreground">Its invitation content is no longer available.</p> : null}
    {response.status === "ACCEPTED" ? <OpenConversationForm interestId={response.id} username={publication?.author.username} /> : null}
  </li>;
}
