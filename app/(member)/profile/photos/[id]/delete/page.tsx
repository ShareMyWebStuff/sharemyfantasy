/* Private photo bytes must bypass Next.js image optimisation. */
/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MemberPage } from "@/components/member/member-page";
import { DeletePhotoForm } from "@/components/photos/delete-photo-form";
import styles from "@/components/photos/photos.module.css";
import { requireEligibleMember } from "@/lib/members";
import { getOwnPhoto } from "@/lib/photos/service";
import { protectedPhotoUrl } from "@/lib/photos/urls";

export const metadata: Metadata = { title: "Delete photo | ShareMyFantasy", robots: { index: false, follow: false } };

async function DeletePhotoContent({ params }: { params: Promise<{ id: string }> }) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const photo = await getOwnPhoto(member.id, id);
  if (!photo) notFound();
  return <section className={styles.panel}>
    <h1 className={styles.heading}>Delete this photo?</h1>
    <img src={protectedPhotoUrl(photo.id, "thumbnail")} alt="Your photo to delete" width={photo.width} height={photo.height} className={styles.preview} />
    <p className={styles.intro}>This permanently removes the photo and its sharing permissions. A recipient may already have saved a copy. Choose Cancel to keep it.</p>
    {photo.isMain ? <p className={`${styles.help} mt-4`}>This is your main photo. Your profile will show initials until you choose another main photo.</p> : null}
    <DeletePhotoForm id={photo.id} />
  </section>;
}

export default function DeletePhotoPage({ params }: { params: Promise<{ id: string }> }) {
  return <MemberPage><DeletePhotoContent params={params} /></MemberPage>;
}
