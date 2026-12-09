import { createAccessControl } from "better-auth/plugins/access";

// Platform admins review business applications only. Do not inherit Better
// Auth's broad default admin permissions (user CRUD, sessions, impersonation).
export const platformAccess = createAccessControl({ businessApplication: ["read", "review"] } as const);
export const platformRoles = {
  user: platformAccess.newRole({ businessApplication: [] }),
  admin: platformAccess.newRole({ businessApplication: ["read", "review"] }),
};

// Organisation ownership never implies a platform role. The application has
// narrower owner-only staff actions; generic plugin HTTP endpoints stay closed.
export const businessAccess = createAccessControl({ member: ["create", "delete"] } as const);
export const businessRoles = {
  owner: businessAccess.newRole({ member: ["create", "delete"] }),
  member: businessAccess.newRole({ member: [] }),
};
