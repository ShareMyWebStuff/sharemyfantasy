import "server-only";
import { notFound, redirect } from "next/navigation";
import { getSignedInUser } from "@/lib/members";
import { createBusinessAccess } from "./access-policy";
import { getBusiness, isPlatformAdmin } from "./service";

const access = createBusinessAccess({ readIdentity: getSignedInUser, getBusiness, isPlatformAdmin, redirect, notFound });
export const { requireBusinessUser, requirePlatformAdmin, requireBusinessMember } = access;
