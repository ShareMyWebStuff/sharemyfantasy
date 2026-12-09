/* Private photo bytes must bypass Next.js image optimisation. */
/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MemberAvatar } from "@/components/member/member-avatar";
import { MemberPage } from "@/components/member/member-page";
import styles from "@/components/photos/photos.module.css";
import { requireEligibleMember } from "@/lib/members";
import { getAccessiblePhoto } from "@/lib/photos/service";
import { protectedPhotoUrl } from "@/lib/photos/urls";

export const metadata: Metadata = { title: "Shared photo | ShareMyFantasy", robots: { index: false, follow: false } };

async function PhotoContent({ params }: { params: Promise<{ id: string }> }) {
  const { member } = await requireEligibleMember();
  const { id } = await params;
  const photo = await getAccessiblePhoto(member.id, id);
  if (!photo) notFound();
  return <>
    <Link href="/profile/photos#shared-with-me" prefetch={false} className={styles.link}>Back to photos</Link>
    <h1 className={`${styles.heading} mt-5`}>Photo</h1>
    <div className="mt-5 flex min-w-0 items-center gap-3"><MemberAvatar username={photo.owner.username} /><p className={styles.owner}>Shared by <span className="font-medium">{photo.owner.username}</span></p></div>
    <img src={protectedPhotoUrl(photo.id, "image")} alt={`Photo shared by ${photo.owner.username}`} width={photo.width} height={photo.height} className={styles.viewer} />
  </>;
}

export default function PhotoPage({ params }: { params: Promise<{ id: string }> }) {
  return <MemberPage loadingLabel="Loading photo…"><PhotoContent params={params} /></MemberPage>;
}
