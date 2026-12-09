"use client";

import { createAuthClient } from "better-auth/react";
import { adminClient, emailOTPClient, organizationClient } from "better-auth/client/plugins";
import { businessAccess, businessRoles, platformAccess, platformRoles } from "./auth-access";

export const authClient = createAuthClient({ plugins: [
  emailOTPClient(),
  adminClient({ ac: platformAccess, roles: platformRoles }),
  organizationClient({ ac: businessAccess, roles: businessRoles }),
] });
