"use client";

/* Private avatar bytes must bypass Next.js image optimisation. */
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { MemberAvatar } from "@/components/member/member-avatar";

export function ProtectedPhotoAvatar({ username, src, size = "small" }: {
  username: string;
  src: string;
  size?: "small" | "large";
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <MemberAvatar username={username} size={size} />;

  return <span aria-hidden="true" className={`inline-flex shrink-0 overflow-hidden rounded-full border border-border bg-secondary ${size === "large" ? "size-14" : "size-8"}`}>
    <img src={src} alt="" width={size === "large" ? 56 : 32} height={size === "large" ? 56 : 32} className="h-full w-full object-cover" onError={() => setFailed(true)} />
  </span>;
}
