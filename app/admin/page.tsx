import type { Metadata } from "next";
import Link from "next/link";
import { ApplicationReviewForm } from "@/components/business/application-review-form";
import { applicationStatusLabel, businessTypeLabel } from "@/components/business/business-labels";
import { BusinessPage, BusinessPanel } from "@/components/business/business-panel";
import { requirePlatformAdmin } from "@/lib/business/serverguards";
import { listAdminApplications } from "@/lib/business/service";

export const metadata: Metadata = { title: "Business application review | ShareMyFantasy", robots: { index: false, follow: false } };

async function AdminContent() {
  const { userId } = await requirePlatformAdmin();
  const applications = await listAdminApplications(userId);
  return (
    <BusinessPanel>
      <p className="mb-2 text-sm font-medium text-muted-foreground">Admin</p>
      <h1 className="text-2xl font-semibold tracking-tight">Business applications</h1>
      <Link href="/admin/message-reports" prefetch={false} className="mt-4 inline-block rounded text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">Message reports</Link>
      <p className="mb-7 mt-3 text-sm leading-6 text-muted-foreground">Review requests for business access. Approval creates the business and gives its applicant owner access. Personal member content stays separate.</p>
      {applications.length ? (
        <ul className="space-y-5">
          {applications.map((application) => (
            <li key={application.id} className="space-y-3 rounded-lg border border-border p-5">
              <h2 className="break-words text-lg font-semibold">{application.businessName}</h2>
              <p className="text-sm text-muted-foreground">{businessTypeLabel(application.businessType)}</p>
              <p className="text-sm font-semibold">{applicationStatusLabel(application.status)}</p>
              <p className="text-xs text-muted-foreground">Submitted <time dateTime={application.createdAt.toISOString()}>{application.createdAt.toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "Europe/London" })}</time></p>
              {application.status === "PENDING" ? <ApplicationReviewForm applicationId={application.id} /> : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">There are no business applications to review.</p>}
      <nav aria-label="Other account areas" className="mt-8 flex flex-wrap gap-5 border-t border-border pt-6 text-sm">
        <Link href="/business" prefetch={false} className="underline underline-offset-4">Your business area</Link>
        <Link href="/dashboard" prefetch={false} className="underline underline-offset-4">Personal member area</Link>
      </nav>
    </BusinessPanel>
  );
}

export default function AdminPage() {
  return <BusinessPage loadingLabel="Loading application review…"><AdminContent /></BusinessPage>;
}
