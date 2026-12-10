import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MemberPage } from "@/components/member/member-page";
import { ProfilePhotoAvatar } from "@/components/photos/profile-photo-avatar";
import { SharedProfileDetails } from "@/components/profiles/shared-profile-details";
import styles from "@/components/profiles/profile.module.css";
import { requireEligibleMember } from "@/lib/members";
import { createProfileRepository } from "@/lib/profiles/repository";

export const metadata: Metadata = { title: "Preview shared details | ShareMyFantasy", robots: { index: false, follow: false } };

async function PreviewContent() {
  const { member } = await requireEligibleMember();
  // The same projection is used even for the owner: preview never adds an
  // owner bypass that would accidentally render Only me text or interests.
  const profile = await createProfileRepository().getViewerProfile(member.id, member.id);
  if (!profile) notFound();
  const populated = Object.keys(profile.details).length > 0 || profile.interests.length > 0;
  return <>
    <Link href="/profile" prefetch={false} className={styles.quietLink}>Back to My profile</Link>
    <h1 className={`${styles.pageHeading} mt-5`}>Preview shared details</h1>
    <p className="mt-4 text-sm leading-7 text-muted-foreground">Only the saved text and interests you marked Show on my member profile appear below. Eligible members who can reach your profile can see these details.</p>
    <p className="mt-3 text-sm leading-7 text-muted-foreground">Photos can differ by viewer. You can see your own main photo here; another member may see it or your initials, depending on its separate audience.</p>
    <section aria-label="Preview of shared profile details" className={styles.paper}>
      <div className={styles.identity}><ProfilePhotoAvatar username={profile.username} ownerMemberId={profile.id} size="large" /><h2 className={styles.username}>{profile.username}</h2></div>
      {populated ? <SharedProfileDetails details={profile.details} interests={profile.interests} /> : <p className={styles.intro}>You haven&apos;t chosen to share any optional details or interests.</p>}
    </section>
    <div className="mt-5"><Link href="/profile/edit" prefetch={false} className={styles.quietLink}>Edit profile and visibility</Link></div>
  </>;
}

export default function PreviewSharedDetailsPage() {
  return <MemberPage loadingLabel="Loading shared preview…"><PreviewContent /></MemberPage>;
}
