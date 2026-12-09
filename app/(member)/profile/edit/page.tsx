import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MemberPage } from "@/components/member/member-page";
import { ProfileEditor } from "@/components/profiles/profile-editor";
import { requireEligibleMember } from "@/lib/members";
import { createProfileRepository } from "@/lib/profiles/repository";
import styles from "@/components/profiles/profile.module.css";

export const metadata: Metadata = { title: "Edit profile | ShareMyFantasy", robots: { index: false, follow: false } };

async function EditProfileContent() {
  const { member } = await requireEligibleMember();
  const details = await createProfileRepository().getOwnProfile(member.id);
  if (!details) notFound();
  return (
    <>
      <h1 className={styles.pageHeading}>Edit profile</h1>
      <section aria-label="Your profile editor" className={styles.paper}>
        <ProfileEditor key={JSON.stringify(details)} username={member.username} initialDetails={details} />
      </section>
    </>
  );
}

export default function EditProfilePage() {
  return <MemberPage><EditProfileContent /></MemberPage>;
}
