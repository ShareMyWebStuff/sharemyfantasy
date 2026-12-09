import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Button } from "@/components/ui/button";
import { getSignedInUser } from "@/lib/members";
import { getAccountAreaAccess } from "@/lib/account-areas";

async function HeaderAccountAction() {
  const user = await getSignedInUser();

  if (user) {
    const areas = await getAccountAreaAccess(user.userId);
    return (
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-sm">
        {areas.isVenuePartner ? (
          <Link href="/business" prefetch={false} className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Business area</Link>
        ) : null}
        {areas.isAdmin ? (
          <Link href="/admin" prefetch={false} className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Admin</Link>
        ) : null}
        <SignOutButton variant="default" className="h-10 px-4" />
      </div>
    );
  }

  return (
    <Button asChild variant="link" className="h-10 px-2 underline-offset-4">
      <Link href="/sign-in" prefetch={false}>Sign in</Link>
    </Button>
  );
}

export function SiteHeader() {
  return (
    <header className="shrink-0 border-b border-border/70 bg-background">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-2 sm:px-8 lg:px-12">
        <Link
          href="/"
          aria-label="ShareMyFantasy home"
          className="inline-flex min-w-0 max-w-full rounded-md outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          <Image
            src="/branding/sharemyfantasy-logo.png"
            alt="ShareMyFantasy"
            width={2172}
            height={724}
            sizes="(min-width: 640px) 288px, 192px"
            loading="eager"
            className="h-auto w-48 max-w-full sm:w-72"
          />
        </Link>
        <nav aria-label="Account" className="ml-auto max-w-full">
          <Suspense fallback={<span aria-hidden="true" className="block h-10 w-24 rounded-lg bg-muted" />}>
            <HeaderAccountAction />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
