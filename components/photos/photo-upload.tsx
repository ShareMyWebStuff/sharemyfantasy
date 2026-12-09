"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { PHOTO_LIMIT, PHOTO_MAX_BYTES } from "@/lib/photos/validation";
import styles from "./photos.module.css";

export function PhotoUpload({ count }: { count: number }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const full = count >= PHOTO_LIMIT;

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || full) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || !file.size) {
      setError("Choose a JPEG, PNG or WebP photo to upload.");
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setError("Choose a photo that is 10 MB or smaller.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/profile/photos", { method: "POST", body: data });
      const result = await response.json();
      if (!response.ok || result.ok !== true) {
        setError(typeof result.error === "string" ? result.error : "We couldn't upload this photo. Please try again.");
        return;
      }
      form.reset();
      router.push("/profile/photos?notice=uploaded");
      router.refresh();
    } catch {
      setError("We couldn't upload this photo. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="upload-photo-heading" className={styles.panel}>
      <h2 id="upload-photo-heading" className={styles.sectionHeading}>Add a photo</h2>
      <p id="photo-file-help" className={`${styles.help} mt-3`}>JPEG, PNG or WebP. Up to 10 MB per file, with up to six photos in total. Animated images are not supported.</p>
      <p className={styles.help}>Every new photo starts as Only me. Your first photo becomes your main photo; you choose any replacement yourself.</p>
      {full ? <p role="status" className={styles.feedback}>You have six photos. Delete one before adding another.</p> : null}
      <form onSubmit={upload} className={styles.upload} aria-busy={pending}>
        <label htmlFor="photo-file" className={styles.label}>Choose a photo</label>
        <input id="photo-file" name="file" type="file" accept="image/jpeg,image/png,image/webp" required disabled={pending || full} className={styles.file} aria-describedby={`photo-file-help${error ? " photo-upload-error" : ""}`} aria-invalid={Boolean(error)} onChange={() => setError("")} />
        <div aria-live="polite">
          {error ? <p id="photo-upload-error" role="alert" className={`${styles.feedback} ${styles.error}`}>{error}</p> : null}
          {pending ? <p role="status" className={styles.feedback}>Uploading and preparing your photo…</p> : null}
        </div>
        <Button type="submit" disabled={pending || full} className="h-11 w-fit px-5">{pending ? "Uploading…" : "Upload photo"}</Button>
      </form>
    </section>
  );
}
