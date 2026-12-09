"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import styles from "./photos.module.css";

export function PhotoLink({ id, label }: { id: string; label: string }) {
  const [message, setMessage] = useState("");
  const path = `/photos/${id}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setMessage("Photo link copied.");
    } catch {
      setMessage("Open the photo, then copy the address from your browser.");
    }
  }

  return (
    <div className={styles.copyLink}>
      <p className={styles.help}>The link opens only for members who currently have permission to see this photo.</p>
      <div className={styles.actions}>
        <Button type="button" variant="outline" className="h-11 px-4" aria-label={`Copy link to ${label}`} onClick={copy}>Copy photo link</Button>
        <Link href={path} prefetch={false} className={styles.link} aria-label={`Open ${label}`}>Open photo</Link>
      </div>
      <p role="status" className={styles.feedback}>{message}</p>
    </div>
  );
}
