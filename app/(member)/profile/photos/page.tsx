/* Private photo bytes use protected no-store routes and must bypass Next.js image optimisation. */
/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { MemberPage } from "@/components/member/member-page";
import { PhotoControls } from "@/components/photos/photo-controls";
import { PhotoUpload } from "@/components/photos/photo-upload";
import styles from "@/components/photos/photos.module.css";
import { requireEligibleMember } from "@/lib/members";
import { cleanupOwnPhotos, listOwnPhotos, listSharedPhotos } from "@/lib/photos/service";
import { protectedPhotoUrl } from "@/lib/photos/urls";
import { PHOTO_AUDIENCE_OPTIONS } from "@/lib/photos/validation";

export const metadata: Metadata = { title: "Manage photos | ShareMyFantasy", robots: { index: false, follow: false } };

const notices: Record<string, string> = {
  uploaded: "Photo uploaded. Its audience is Only me.",
  audience: "Photo audience saved.",
  main: "Main photo updated. Its audience is unchanged.",
  deleted: "Photo deleted. Future access to it has been removed.",
};

async function PhotosContent({ searchParams }: { searchParams: Promise<{ notice?: string | string[] }> }) {
  const { member } = await requireEligibleMember();
  await cleanupOwnPhotos(member.id);
  const [photos, shared, query] = await Promise.all([listOwnPhotos(member.id), listSharedPhotos(member.id), searchParams]);
  const notice = typeof query.notice === "string" && Object.hasOwn(notices, query.notice) ? notices[query.notice] : undefined;

  return <>
    <Link href="/profile" prefetch={false} className={styles.link}>Back to My profile</Link>
    <h1 className={`${styles.heading} mt-5`}>Manage photos</h1>
    <p className={styles.intro}>Choose who can see each photo. Your main photo keeps the audience you set for it.</p>
    {notice ? <p role="status" className={styles.feedback}>{notice}</p> : null}
    <PhotoUpload count={photos.length} />

    <section aria-labelledby="your-photos-heading" className="mt-10">
      <h2 id="your-photos-heading" className={styles.sectionHeading}>Your photos <span className="font-sans text-sm text-muted-foreground">({photos.length} of 6)</span></h2>
      <p className={`${styles.help} mt-3`}>All verified members means members who currently meet the eligibility checks for the member area. It does not mean the photo or the person pictured has been verified.</p>
      <p className={styles.help}>Changing an audience or deleting a photo removes future access. Someone who could see it may already have saved a copy.</p>
      {photos.length ? <div className={styles.grid}>{photos.map((photo, index) => {
        const label = `photo ${index + 1}`;
        return <section key={photo.id} aria-labelledby={`photo-heading-${photo.id}`} className={styles.card}>
          <img src={protectedPhotoUrl(photo.id, "thumbnail")} alt={`Your ${label}`} width={photo.width} height={photo.height} className={styles.thumbnail} />
          <div className={styles.cardBody}>
            <div className={styles.cardHeader}>
              <h3 id={`photo-heading-${photo.id}`} className={styles.photoHeading}>Photo {index + 1}</h3>
              {photo.isMain ? <span className={styles.mainLabel}>Main photo</span> : null}
            </div>
            <p className={styles.audienceLabel}>Audience: {PHOTO_AUDIENCE_OPTIONS.find((option) => option.value === photo.audience)?.label}</p>
            <PhotoControls key={JSON.stringify([photo.audience, photo.isMain, photo.grants])} id={photo.id} audience={photo.audience} isMain={photo.isMain} usernames={photo.grants.map((grant) => grant.username)} label={label} />
          </div>
        </section>;
      })}</div> : <p className={styles.empty}>You haven’t added any photos yet. You can keep your initials or add a photo whenever you like.</p>}
    </section>

    <section id="shared-with-me" aria-labelledby="shared-photos-heading" className={styles.shared}>
      <h2 id="shared-photos-heading" className={styles.sectionHeading}>Shared with me</h2>
      <p className={`${styles.help} mt-3`}>Photos that members have shared with you individually. Permission is checked each time you open a photo.</p>
      {shared.length ? <div className={styles.grid}>{shared.map((photo) => <article key={photo.id} className={styles.card}>
        <Link href={`/photos/${photo.id}`} prefetch={false} aria-label={`Open photo shared by ${photo.owner.username}`}>
          <img src={protectedPhotoUrl(photo.id, "thumbnail")} alt={`Photo shared by ${photo.owner.username}`} width={photo.width} height={photo.height} className={styles.thumbnail} loading="lazy" />
          <div className={styles.cardBody}><p className={styles.owner}>Shared by <span className="font-medium">{photo.owner.username}</span></p><p className={`${styles.link} mt-2`}>Open photo</p></div>
        </Link>
      </article>)}</div> : <p className={styles.empty}>No photos have been shared with you individually.</p>}
    </section>
  </>;
}

export default function PhotosPage({ searchParams }: { searchParams: Promise<{ notice?: string | string[] }> }) {
  return <MemberPage loadingLabel="Loading your photos…"><PhotosContent searchParams={searchParams} /></MemberPage>;
}
