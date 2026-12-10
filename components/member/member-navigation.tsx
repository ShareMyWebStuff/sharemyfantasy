"use client";

import Image from "next/image";
import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";
import { MemberAvatar } from "./member-avatar";

const links = [
  { href: "/dashboard", label: "Dashboard", segment: "dashboard" },
  { href: "/discover", label: "Discover", segment: "discover" },
  { href: "/messages", label: "Messages", segment: "messages" },
  { href: "/chat-rooms", label: "Chat rooms", segment: "chat-rooms" },
] as const;

export function MemberNavigation({ username, avatar }: { username: string; avatar?: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const section = segment === "invitations" || segment === "browse" ? "dashboard" : segment;
  const profileActive = segment === "profile" || segment === "photos";

  return (
    <header className="shrink-0 border-b border-border bg-background">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 sm:px-6 md:grid-cols-[auto_1fr_auto] md:gap-x-6 lg:px-8">
        <Link
          href="/dashboard"
          prefetch={false}
          aria-label="ShareMyFantasy dashboard"
          className="inline-flex min-w-0 w-fit max-w-full rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <Image
            src="/branding/sharemyfantasy-logo.png"
            alt="ShareMyFantasy"
            width={2172}
            height={724}
            sizes="(min-width: 1024px) 208px, (min-width: 640px) 176px, 144px"
            loading="eager"
            className="h-auto w-36 max-w-full sm:w-44 lg:w-52"
          />
        </Link>
        <nav aria-label="Member navigation" className="col-span-2 row-start-2 -mb-3 mt-2 flex min-w-0 items-center gap-1 md:col-span-1 md:col-start-2 md:row-start-1 md:mb-0 md:mt-0 md:justify-center">
          {links.map((link) => {
            const active = section === link.segment;
            return (
              <Link
                key={link.href}
                href={link.href}
                prefetch={false}
                aria-current={active ? (segment === "invitations" || segment === "browse" ? "location" : "page") : undefined}
                className={`inline-flex min-h-11 min-w-0 flex-1 items-center justify-center border-b-2 px-1 text-xs font-medium whitespace-nowrap focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-2 sm:text-[0.8125rem] md:flex-none md:px-3 md:text-sm ${active ? "border-primary bg-secondary/50 text-primary" : "border-transparent text-muted-foreground hover:bg-secondary/50 hover:text-foreground"}`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <Link
          href="/profile"
          prefetch={false}
          aria-current={profileActive ? (segment === "photos" ? "location" : "page") : undefined}
          className={`col-start-2 row-start-1 inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-[0.8125rem] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring md:col-start-3 md:text-sm ${profileActive ? "bg-secondary/50 underline underline-offset-4" : "hover:bg-secondary/50"}`}
        >
          {avatar ?? <MemberAvatar username={username} />}
          <span>My profile</span>
        </Link>
      </div>
    </header>
  );
}
