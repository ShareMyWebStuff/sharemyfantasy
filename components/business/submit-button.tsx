"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

export function BusinessSubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" variant="outline" disabled={pending} className="h-10">{pending ? pendingLabel : label}</Button>;
}
