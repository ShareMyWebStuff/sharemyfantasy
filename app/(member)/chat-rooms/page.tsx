import type { Metadata } from "next";
import { MemberPage } from "@/components/member/member-page";
import { requireEligibleMember } from "@/lib/members";

export const metadata: Metadata = { title: "Chat rooms | ShareMyFantasy", robots: { index: false, follow: false } };

async function ChatRoomsContent() {
  await requireEligibleMember();
  return <h1 className="text-2xl font-semibold tracking-tight">Chat rooms</h1>;
}

export default function ChatRoomsPage() {
  return <MemberPage><ChatRoomsContent /></MemberPage>;
}
