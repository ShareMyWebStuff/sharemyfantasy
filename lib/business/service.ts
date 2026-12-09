import "server-only";
import { createBusinessRepository } from "./repository";
import { validateBusinessApplication, type BusinessApplicationErrors } from "./validation";
import type { BusinessApplication } from "./repository";
export type { Business, BusinessApplication, BusinessStaff, ReviewResult } from "./repository";
export type { BusinessType } from "./validation";

export function createBusinessService(repository = createBusinessRepository()) {
  async function submitBusinessApplication(userId: string, input: { businessName: unknown; businessType: unknown }): Promise<
    { ok: true; application: BusinessApplication } | { ok: false; errors: BusinessApplicationErrors }
  > {
    const checked = validateBusinessApplication(input);
    if (!checked.ok) return checked;
    const application = await repository.submitBusinessApplication(userId, checked.value);
    return application ? { ok: true, application } : { ok: false, errors: { form: "Sign in with a verified account to apply." } };
  }
  return { ...repository, submitBusinessApplication };
}

const service = createBusinessService();
export const {
  isPlatformAdmin, submitBusinessApplication, listOwnApplications, listAdminApplications, reviewBusinessApplication,
  listBusinesses, getBusiness, listBusinessStaff, addBusinessStaff, removeBusinessStaff,
} = service;
