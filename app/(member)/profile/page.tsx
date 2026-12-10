/* Private photo bytes use protected no-store routes and must bypass Next.js image optimisation. */
/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountAreaNavigation } from "@/components/account-area-navigation";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { MemberPage } from "@/components/member/member-page";
import { ProfilePhotoAvatar } from "@/components/photos/profile-photo-avatar";
import { requireEligibleMember } from "@/lib/members";
import { Button } from "@/components/ui/button";
import { createProfileRepository } from "@/lib/profiles/repository";
import { PROFILE_DETAILS, hasDetailValue } from "@/lib/profiles/catalog";
import { OwnerProfileDetails } from "@/components/profiles/shared-profile-details";
import { listOwnPhotos } from "@/lib/photos/service";
import { protectedPhotoUrl } from "@/lib/photos/urls";
import styles from "@/components/profiles/profile.module.css";
import photoStyles from "@/components/photos/photos.module.css";

export const metadata: Metadata = { title: "My profile | ShareMyFantasy", robots: { index: false, follow: false } };

async function ProfileContent({ searchParams }: { searchParams: Promise<{ saved?: string | string[] }> }) {
  const { member } = await requireEligibleMember();
  const [details, photos] = await Promise.all([createProfileRepository().getOwnProfileDetails(member.id), listOwnPhotos(member.id)]);
  if (!details) notFound();
  const { saved } = await searchParams;
  const values = { aboutMe: details.aboutMe, generalArea: details.generalArea, pronouns: details.pronouns, hereFor: details.hereFor, howToStart: details.howToStart, ...details.details };
  const hasDetails = PROFILE_DETAILS.some((field) => hasDetailValue(values[field.key])) || details.interests.length > 0;
  const hasSharedDetails = details.sharedFields.some((key) => hasDetailValue(values[key])) || details.interests.some((interest) => interest.shared);
  return (
    <>
      <h1 className={styles.pageHeading}>My profile</h1>
      {saved === "1" ? <p role="status" className="mt-4 text-sm font-medium">Profile details saved.</p> : null}
      <section aria-label="Your profile" className={styles.paper}>
        <div className={styles.identity}>
          <ProfilePhotoAvatar username={member.username} ownerMemberId={member.id} size="large" />
          <div className={styles.identityCopy}>
            <p className={styles.label}>Public username</p>
            <h2 className={styles.username}>{member.username}</h2>
          </div>
        </div>
        <section aria-labelledby="profile-details-heading" className={styles.details}>
          <h2 id="profile-details-heading" className={styles.detailsLabel}>Profile details</h2>
          <p className={styles.privacy}>{hasSharedDetails ? "Details marked Shown on member profile can be seen by eligible members who can reach your profile. Everything marked Only me stays private." : "All your profile details are currently Only me."} Photo audiences are separate.</p>
          <p className={styles.privacy}>{details.discoverable ? "You appear in Discover. Only the details and interests you explicitly allow can be used in filters or ranking." : "You do not appear in Discover. You can still use Discover without listing yourself."}</p>
          {!hasDetails ? <p className={styles.intro}>Tell people a little about yourself and how you like to get to know someone. Every detail is optional.</p> : null}
          <OwnerProfileDetails profile={details} />
          <div className={styles.actions}>
            <Button asChild className="h-11 px-5"><Link href="/profile/edit" prefetch={false}>{hasDetails ? "Edit profile" : "Add profile details"}</Link></Button>
            {!hasDetails ? <Link href="/profile/edit" prefetch={false} className={styles.quietLink}>Edit profile</Link> : null}
            <Link href="/profile/preview" prefetch={false} className={styles.quietLink}>Preview shared details</Link>
          </div>
        </section>
        <section aria-labelledby="profile-photos-heading" className={photoStyles.summary}>
          <h2 id="profile-photos-heading" className={styles.sectionHeading}>Photos</h2>
          <p className={`${photoStyles.help} mt-3`}>Photo audiences are separate from text visibility. New photos start as Only me.</p>
          {photos.length ? <div className={photoStyles.summaryGrid}>{photos.slice(0, 3).map((photo, index) => <img key={photo.id} src={protectedPhotoUrl(photo.id, "thumbnail")} alt={`Your photo ${index + 1}${photo.isMain ? ", main photo" : ""}`} width={photo.width} height={photo.height} className={photoStyles.summaryImage} />)}</div> : null}
          <div className="mt-4"><Link href="/profile/photos" prefetch={false} className={styles.quietLink}>Manage photos</Link></div>
        </section>
        <div className="mt-8 border-t border-border pt-6"><SignOutButton /></div>
      </section>
      <div className={styles.secondary}><AccountAreaNavigation showRoleLabel={false} /></div>
    </>
  );
}

export default function ProfilePage({ searchParams }: { searchParams: Promise<{ saved?: string | string[] }> }) {
  return <MemberPage><ProfileContent searchParams={searchParams} /></MemberPage>;
}
