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
import { HERE_FOR_OPTIONS, HOW_TO_START_OPTIONS } from "@/lib/profiles/validation";
import { listOwnPhotos } from "@/lib/photos/service";
import { protectedPhotoUrl } from "@/lib/photos/urls";
import styles from "@/components/profiles/profile.module.css";
import photoStyles from "@/components/photos/photos.module.css";

export const metadata: Metadata = { title: "My profile | ShareMyFantasy", robots: { index: false, follow: false } };

async function ProfileContent({ searchParams }: { searchParams: Promise<{ saved?: string | string[] }> }) {
  const { member } = await requireEligibleMember();
  const [details, photos] = await Promise.all([createProfileRepository().getOwnProfile(member.id), listOwnPhotos(member.id)]);
  if (!details) notFound();
  const { saved } = await searchParams;
  const hasDetails = Boolean(details.aboutMe || details.generalArea || details.pronouns || details.hereFor.length || details.howToStart.length);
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
          <p className={styles.privacy}>Only you can see these profile details for now.</p>
          {details.aboutMe ? <p className={styles.intro}>{details.aboutMe}</p> : !hasDetails ? <p className={styles.intro}>Tell people a little about yourself and how you like to get to know someone.</p> : null}
          {details.generalArea || details.pronouns ? (
            <dl className={styles.facts}>
              {details.generalArea ? <div><dt>General area</dt><dd>{details.generalArea}</dd></div> : null}
              {details.pronouns ? <div><dt>Pronouns</dt><dd>{details.pronouns}</dd></div> : null}
            </dl>
          ) : null}
          {details.hereFor.length ? (
            <section aria-labelledby="profile-here-for" className={styles.choiceSection}>
              <h3 id="profile-here-for" className={styles.sectionHeading}>What I’m here for</h3>
              <ul role="list" className={styles.choiceList}>{details.hereFor.map((value) => <li key={value}>{HERE_FOR_OPTIONS.find((option) => option.value === value)?.label}</li>)}</ul>
            </section>
          ) : null}
          {details.howToStart.length ? (
            <section aria-labelledby="profile-how-to-start" className={styles.choiceSection}>
              <h3 id="profile-how-to-start" className={styles.sectionHeading}>How I like to start</h3>
              <ul role="list" className={styles.choiceList}>{details.howToStart.map((value) => <li key={value}>{HOW_TO_START_OPTIONS.find((option) => option.value === value)?.label}</li>)}</ul>
            </section>
          ) : null}
          <div className={styles.actions}>
            <Button asChild className="h-11 px-5"><Link href="/profile/edit" prefetch={false}>{hasDetails ? "Edit profile" : "Add profile details"}</Link></Button>
            {!hasDetails ? <Link href="/profile/edit" prefetch={false} className={styles.quietLink}>Edit profile</Link> : null}
          </div>
        </section>
        <section aria-labelledby="profile-photos-heading" className={photoStyles.summary}>
          <h2 id="profile-photos-heading" className={styles.sectionHeading}>Photos</h2>
          <p className={`${photoStyles.help} mt-3`}>Choose the audience for each photo separately. New photos start as Only me.</p>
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
