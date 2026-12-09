"use client";

import Link from "next/link";
import { useActionState } from "react";
import { deletePhoto } from "@/app/(member)/profile/photos/actions";
import { Button } from "@/components/ui/button";
import styles from "./photos.module.css";

export function DeletePhotoForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(deletePhoto.bind(null, id), {});
  return <form action={action} aria-busy={pending}>
    {state.errors?.form ? <p role="alert" className={`${styles.feedback} ${styles.error}`}>{state.errors.form}</p> : null}
    <div className={styles.actions}>
      <Button type="submit" variant="destructive" className="h-11 px-5" disabled={pending}>{pending ? "Deleting…" : "Delete photo"}</Button>
      <Link href="/profile/photos" prefetch={false} className={styles.link}>Cancel</Link>
    </div>
  </form>;
}
