import type { Metadata } from "next";
import { DiscoverySearch } from "@/components/discovery/discovery-search";
import { MemberPage } from "@/components/member/member-page";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = { title: "Discover | ShareMyFantasy", robots: { index: false, follow: false } };

async function DiscoverContent() {
  const { member } = await requireEligibleMember();
  return <DiscoverySearch key={member.id} />;
}

export default function DiscoverPage() {
  return <MemberPage loadingLabel="Loading Discover…"><DiscoverContent /></MemberPage>;
}
