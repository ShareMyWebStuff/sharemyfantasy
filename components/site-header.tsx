import Image from "next/image";
import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="shrink-0 border-b border-border/70 bg-background">
      <div className="mx-auto flex w-full max-w-7xl items-center px-6 py-2 sm:px-8 lg:px-12">
        <Link
          href="/"
          aria-label="ShareMyFantasy home"
          className="inline-flex max-w-full rounded-md outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          <Image
            src="/branding/sharemyfantasy-logo.png"
            alt="ShareMyFantasy"
            width={2172}
            height={724}
            sizes="(min-width: 640px) 288px, 240px"
            loading="eager"
            className="h-auto w-60 max-w-full sm:w-72"
          />
        </Link>
      </div>
    </header>
  );
}
