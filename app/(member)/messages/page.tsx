import type { Metadata } from "next";
import { MemberPage } from "@/components/member/member-page";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = { title: "Messages | ShareMyFantasy", robots: { index: false, follow: false } };

async function MessagesContent() {
  await requireEligibleMember();
  return <h1 className="text-2xl font-semibold tracking-tight">Messages</h1>;
}

export default function MessagesPage() {
  return <MemberPage><MessagesContent /></MemberPage>;
}
