import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MemberPage } from "@/components/member/member-page";
import { ProfilePhotoAvatar } from "@/components/photos/profile-photo-avatar";
import { SharedProfileDetails } from "@/components/profiles/shared-profile-details";
import styles from "@/components/profiles/profile.module.css";
import { requireEligibleMember } from "@/lib/members";
import { createProfileRepository } from "@/lib/profiles/repository";

export const metadata: Metadata = { title: "Member profile | ShareMyFantasy", robots: { index: false, follow: false } };

async function MemberProfileContent({ params }: { params: Promise<{ id: string }> }) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  // Only this viewer-specific projection may reach the page. The owner editor
  // DTO and private optional values never enter its HTML or client props.
  const profile = await createProfileRepository().getViewerProfile(member.id, id);
  if (!profile) notFound();
  const populated = Object.keys(profile.details).length > 0 || profile.interests.length > 0;
  return <>
    <Link href="/browse/invitations" prefetch={false} className={styles.quietLink}>Back to Browse invitations</Link>
    <h1 className={`${styles.pageHeading} mt-5`}>Member profile</h1>
    <section aria-label="Shared member profile" className={styles.paper}>
      <div className={styles.identity}>
        <ProfilePhotoAvatar username={profile.username} ownerMemberId={profile.id} size="large" />
        <h2 className={styles.username}>{profile.username}</h2>
      </div>
      <p className={styles.privacy}>Details shared with eligible members of ShareMyFantasy. Photo access is set separately.</p>
      {populated ? <SharedProfileDetails details={profile.details} interests={profile.interests} /> : <p className={styles.intro}>This member hasn&apos;t shared optional profile details.</p>}
    </section>
  </>;
}

export default function MemberProfilePage({ params }: { params: Promise<{ id: string }> }) {
  return <MemberPage loadingLabel="Loading member profile…"><MemberProfileContent params={params} /></MemberPage>;
}
