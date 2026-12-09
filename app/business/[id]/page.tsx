import type { Metadata } from "next";
import Link from "next/link";
import { businessRoleLabel } from "@/components/business/business-labels";
import { BusinessPage, BusinessPanel } from "@/components/business/business-panel";
import { Button } from "@/components/ui/button";
import { requireBusinessMember } from "@/lib/business/serverguards";

export const metadata: Metadata = { title: "Business area | ShareMyFantasy", robots: { index: false, follow: false } };

async function OrganizationContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { business } = await requireBusinessMember(id);

  return (
    <BusinessPanel>
      <Link href="/business" prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">All your businesses and applications</Link>
      <p className="mb-2 text-sm font-medium text-muted-foreground">Venue Partner</p>
      <h1 className="break-words text-2xl font-semibold tracking-tight">{business.name}</h1>
      <p className="mt-3 text-sm">Your business role: <strong>{businessRoleLabel(business.role)}</strong></p>
      <p className="mt-5 text-sm leading-6 text-muted-foreground">This is your business workspace. Public listings, bookings, payments and advertising are not available yet.</p>
      {business.role === "owner" ? (
        <Button asChild className="mt-6 h-11"><Link href={`/business/${encodeURIComponent(business.id)}/staff`} prefetch={false}>Manage staff</Link></Button>
      ) : <p className="mt-5 text-sm leading-6 text-muted-foreground">Only a business owner can manage staff access.</p>}
      <div className="mt-8 border-t border-border pt-6">
        <Link href="/dashboard" prefetch={false} className="text-sm underline underline-offset-4">Go to your personal member area</Link>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">Your personal username, invitation drafts and 18+ access requirements stay separate from this business.</p>
      </div>
    </BusinessPanel>
  );
}

export default function OrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  return <BusinessPage><OrganizationContent params={params} /></BusinessPage>;
}
