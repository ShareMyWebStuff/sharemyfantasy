import Link from "next/link";
import { getAccountAreaAccess } from "@/lib/account-areas";
import { getSignedInUser } from "@/lib/members";

export async function AccountAreaNavigation({ showRoleLabel = true }: { showRoleLabel?: boolean }) {
  const identity = await getSignedInUser();
  if (!identity) return null;
  const areas = await getAccountAreaAccess(identity.userId);

  return (
    <div className="space-y-2">
      {showRoleLabel ? <p className="text-xs font-medium text-muted-foreground">
        {areas.isAdmin ? "Admin" : "Member"}{areas.isVenuePartner ? " · Venue Partner" : ""}
      </p> : null}
      <nav aria-label="Switch account area" className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
        <Link href="/business" prefetch={false} className="underline underline-offset-4">
          {areas.isVenuePartner ? "Business area" : "Business applications"}
        </Link>
        {areas.isAdmin ? (
          <Link href="/admin" prefetch={false} className="underline underline-offset-4">Admin area</Link>
        ) : null}
      </nav>
    </div>
  );
}
