export const BUSINESS_NAME_LIMIT = 120;
export const BUSINESS_TYPES = ["HOTEL_VENUE", "HOLIDAY_PROVIDER", "EVENT_ORGANISER"] as const;
export type BusinessType = typeof BUSINESS_TYPES[number];
export type BusinessApplicationFields = { businessName: string; businessType: BusinessType };
export type BusinessApplicationErrors = { businessName?: string; businessType?: string; form?: string };
export type BusinessApplicationValidation =
  | { ok: true; value: BusinessApplicationFields }
  | { ok: false; errors: BusinessApplicationErrors };

export function validateBusinessApplication(input: { businessName: unknown; businessType: unknown }): BusinessApplicationValidation {
  const errors: BusinessApplicationErrors = {};
  const name = typeof input.businessName === "string" ? input.businessName.normalize("NFKC").trim().replace(/\s+/gu, " ") : "";
  if (!name) errors.businessName = "Enter your business name.";
  else if (name.length > BUSINESS_NAME_LIMIT) errors.businessName = `Keep the business name to ${BUSINESS_NAME_LIMIT} characters or fewer.`;
  else if (/[\u0000-\u001f\u007f]/u.test(name)) errors.businessName = "Remove unsupported characters from the business name.";
  const type = input.businessType;
  if (typeof type !== "string" || !BUSINESS_TYPES.includes(type as BusinessType)) errors.businessType = "Choose a business type.";
  return Object.keys(errors).length ? { ok: false, errors } : {
    ok: true, value: { businessName: name, businessType: type as BusinessType },
  };
}

export function businessNameKey(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

// IDs received by Server Actions are runtime values, not trusted Prisma filters.
export function validBusinessId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 128 && !/[\u0000-\u001f\u007f]/u.test(value);
}

export function isPlatformAdminRole(value: unknown): boolean {
  return value === "admin";
}
