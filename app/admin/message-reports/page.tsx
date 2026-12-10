import type { Metadata } from "next";
import Link from "next/link";
import { BusinessPage, BusinessPanel } from "@/components/business/business-panel";
import { ReportReviewForm } from "@/components/messages/report-review-form";
import { requirePlatformAdmin } from "@/lib/business/serverguards";
import { createMessageRepository } from "@/lib/messages/repository";
import { REPORT_REASONS } from "@/lib/messages/validation";

export const metadata: Metadata = { title: "Message reports | ShareMyFantasy", robots: { index: false, follow: false } };

function ReportDate({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" })}</time>;
}

async function MessageReportsContent() {
  const { userId } = await requirePlatformAdmin();
  const reports = await createMessageRepository().listMessageReports(userId);
  return <BusinessPanel>
    <Link href="/admin" prefetch={false} className="mb-6 inline-block rounded text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">Back to Admin</Link>
    <p className="text-sm text-muted-foreground">Admin</p>
    <h1 className="mt-2 text-2xl font-semibold tracking-tight">Message reports</h1>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">Review only the message submitted as evidence and the reporter&apos;s explanation. Other messages and the private conversation remain unavailable.</p>
    {reports.length ? <ul className="mt-7 space-y-5">{reports.map((report) => <li key={report.id} id={`report-${report.id}`} className="rounded-xl border border-border p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{REPORT_REASONS.find(({ value }) => value === report.reason)?.label ?? "Message report"}</h2>
      <p className="mt-3 text-sm font-medium">{report.status === "REVIEWED" ? "Reviewed" : "Pending review"}</p>
      <dl className="mt-4 space-y-2 text-sm leading-6">
        <div><dt className="font-medium">Reported by</dt><dd className="break-words">{report.reporter.username}</dd></div>
        <div><dt className="font-medium">Message from</dt><dd className="break-words">{report.sender.username}</dd></div>
        <div><dt className="font-medium">Reported</dt><dd><ReportDate date={report.createdAt} /></dd></div>
      </dl>
      <section aria-label="Reported message" className="mt-5 rounded-lg border border-border bg-background p-4">
        <h3 className="text-sm font-semibold">Reported message</h3>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{report.message.body}</p>
        <p className="mt-3 text-xs text-muted-foreground">Sent <ReportDate date={report.message.createdAt} /></p>
      </section>
      {report.explanation ? <section className="mt-5"><h3 className="text-sm font-semibold">Reporter&apos;s explanation</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7">{report.explanation}</p></section> : null}
      {report.reviewedAt ? <p className="mt-4 text-xs text-muted-foreground">Reviewed <ReportDate date={report.reviewedAt} /></p> : <ReportReviewForm reportId={report.id} />}
    </li>)}</ul> : <p className="mt-7 text-sm text-muted-foreground">There are no message reports to review.</p>}
  </BusinessPanel>;
}

export default function MessageReportsPage() {
  return <BusinessPage loadingLabel="Loading message reports…"><MessageReportsContent /></BusinessPage>;
}
