import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { businessRoleLabel } from "@/components/business/business-labels";
import { BusinessPage, BusinessPanel } from "@/components/business/business-panel";
import { AddStaffForm, RemoveStaffForm } from "@/components/business/staff-forms";
import { requireBusinessMember } from "@/lib/business/serverguards";
import { listBusinessStaff } from "@/lib/business/service";

export const metadata: Metadata = { title: "Business staff | ShareMyFantasy", robots: { index: false, follow: false } };

type StaffPageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ removed?: string }> };

async function StaffContent({ params, searchParams }: StaffPageProps) {
  const { id } = await params;
  const { userId, business } = await requireBusinessMember(id);
  if (business.role !== "owner") notFound();
  const staff = await listBusinessStaff(userId, id);
  if (!staff) notFound();
  const { removed } = await searchParams;

  return (
    <BusinessPanel>
      <Link href={`/business/${encodeURIComponent(business.id)}`} prefetch={false} className="mb-6 inline-block text-sm underline underline-offset-4">Back to this business</Link>
      <h1 className="text-2xl font-semibold tracking-tight">Manage staff</h1>
      <p className="mt-2 break-words font-medium">{business.name}</p>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Staff access applies to this business only. It does not grant an Admin role or access to anyone&apos;s personal member area.</p>
      {removed === "1" ? <p role="status" className="mt-4 text-sm font-medium">Staff access removed.</p> : null}
      <ul className="my-7 divide-y divide-border">
        {staff.map((person) => (
          <li key={person.id} className="space-y-3 py-4">
            <div>
              <h2 className="text-sm font-semibold">{businessRoleLabel(person.role)}{person.userId === userId ? " (you)" : ""}</h2>
              <p className="mt-1 break-all font-mono text-xs text-muted-foreground">Contact ID: {person.userId}</p>
            </div>
            {person.role === "member" ? <RemoveStaffForm organizationId={business.id} membershipId={person.id} /> : null}
          </li>
        ))}
      </ul>
      <section aria-labelledby="add-staff-heading" className="space-y-4 border-t border-border pt-6">
        <h2 id="add-staff-heading" className="text-lg font-semibold">Add a staff member</h2>
        <AddStaffForm organizationId={business.id} />
      </section>
    </BusinessPanel>
  );
}

export default function BusinessStaffPage(props: StaffPageProps) {
  return <BusinessPage><StaffContent {...props} /></BusinessPage>;
}
