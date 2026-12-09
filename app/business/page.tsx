import type { Metadata } from "next";
import Link from "next/link";
import { checkBusinessStatus } from "@/app/business/actions";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { BusinessApplicationForm } from "@/components/business/application-form";
import { applicationStatusLabel, businessRoleLabel, businessTypeLabel } from "@/components/business/business-labels";
import { BusinessPage, BusinessPanel } from "@/components/business/business-panel";
import { BusinessSubmitButton } from "@/components/business/submit-button";
import { Input } from "@/components/ui/input";
import { requireBusinessUser } from "@/lib/business/serverguards";
import { isPlatformAdmin, listBusinesses, listOwnApplications } from "@/lib/business/service";

export const metadata: Metadata = { title: "Your business area | ShareMyFantasy", robots: { index: false, follow: false } };

async function BusinessContent() {
  const { userId } = await requireBusinessUser();
  const [businesses, applications, admin] = await Promise.all([listBusinesses(userId), listOwnApplications(userId), isPlatformAdmin(userId)]);

  return (
    <BusinessPanel>
      <div className="mb-8 space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Your business area</h1>
        <p className="text-sm leading-6 text-muted-foreground">Apply to represent a business or open a business you already work with. This area is separate from your personal member area.</p>
      </div>
      {businesses.length ? (
        <section aria-labelledby="your-businesses" className="mb-8 space-y-4">
          <h2 id="your-businesses" className="text-lg font-semibold">Your businesses</h2>
          <ul className="space-y-3">
            {businesses.map((business) => (
              <li key={business.id} className="rounded-lg border border-border p-4">
                <Link href={`/business/${encodeURIComponent(business.id)}`} prefetch={false} className="break-words font-medium underline underline-offset-4">{business.name}</Link>
                <p className="mt-1 text-sm text-muted-foreground">Venue Partner · {businessRoleLabel(business.role)}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {applications.length ? (
        <section aria-labelledby="your-applications" className="mb-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="your-applications" className="text-lg font-semibold">Your applications</h2>
            <form action={checkBusinessStatus}><BusinessSubmitButton label="Check application status" pendingLabel="Checking…" /></form>
          </div>
          <ul className="space-y-3">
            {applications.map((application) => (
              <li key={application.id} className="rounded-lg border border-border p-4">
                <h3 className="break-words font-medium">{application.businessName}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{businessTypeLabel(application.businessType)}</p>
                <p className="mt-2 text-sm font-semibold">{applicationStatusLabel(application.status)}</p>
                {application.status === "PENDING" ? <p className="mt-1 text-sm leading-6 text-muted-foreground">We&apos;ll review your request. You can check its status here.</p> : null}
                {application.status === "APPROVED" ? <p className="mt-1 text-sm leading-6 text-muted-foreground">Your request was approved. Current business access is shown above.</p> : null}
                {application.status === "DECLINED" ? <p className="mt-1 text-sm leading-6 text-muted-foreground">This application was not approved.</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby="apply-heading" className="space-y-4 border-t border-border pt-7">
        <h2 id="apply-heading" className="text-xl font-semibold">Apply to list your business</h2>
        <p className="text-sm leading-6 text-muted-foreground">Applications are reviewed before business access is granted. Listings, bookings, payments and advertising are not available in this release.</p>
        <BusinessApplicationForm />
      </section>
      <section aria-labelledby="contact-id-heading" className="mt-8 space-y-3 border-t border-border pt-7">
        <h2 id="contact-id-heading" className="text-lg font-semibold">Your business contact ID</h2>
        <label htmlFor="business-contact-id" className="block text-sm text-muted-foreground">Share this ID with a business owner if they need to add you as staff.</label>
        <Input id="business-contact-id" readOnly value={userId} className="font-mono text-sm" aria-describedby="contact-id-privacy" />
        <p id="contact-id-privacy" className="text-xs leading-5 text-muted-foreground">This is a private account reference. Your email and personal member username are not displayed as the business identity.</p>
      </section>
      <nav aria-label="Other account areas" className="mt-8 flex flex-wrap gap-x-5 gap-y-3 border-t border-border pt-6 text-sm">
        <Link href="/dashboard" prefetch={false} className="underline underline-offset-4">Personal member area</Link>
        {admin ? <Link href="/admin" prefetch={false} className="underline underline-offset-4">Admin application review</Link> : null}
      </nav>
      <p className="mb-5 mt-3 text-xs leading-5 text-muted-foreground">The personal member area has its own public username and 18+ access requirements.</p>
      <SignOutButton />
    </BusinessPanel>
  );
}

export default function BusinessHomePage() {
  return <BusinessPage><BusinessContent /></BusinessPage>;
}
