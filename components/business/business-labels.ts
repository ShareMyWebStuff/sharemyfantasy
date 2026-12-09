export const businessTypeOptions = [
  { value: "HOTEL_VENUE", label: "Hotel / venue" },
  { value: "HOLIDAY_PROVIDER", label: "Holiday provider" },
  { value: "EVENT_ORGANISER", label: "Commercial event organiser" },
] as const;

export function businessTypeLabel(value: string): string {
  return businessTypeOptions.find((option) => option.value === value)?.label ?? "Business";
}

export function applicationStatusLabel(value: string): string {
  if (value === "APPROVED") return "Approved";
  if (value === "DECLINED") return "Declined";
  return "Awaiting review";
}

export function businessRoleLabel(value: string): string {
  return value === "owner" ? "Owner" : "Staff member";
}
