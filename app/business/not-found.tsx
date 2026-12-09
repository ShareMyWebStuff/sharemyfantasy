import Link from "next/link";
import { BusinessPage, BusinessPanel } from "@/components/business/business-panel";

export default function BusinessNotFound() {
  return (
    <BusinessPage><BusinessPanel>
      <h1 className="text-2xl font-semibold">Business area unavailable</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">This business area could not be found.</p>
      <Link href="/business" prefetch={false} className="mt-5 inline-block text-sm underline underline-offset-4">Return to your business area</Link>
    </BusinessPanel></BusinessPage>
  );
}
