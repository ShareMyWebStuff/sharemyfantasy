import {
  DISCOVERY_FIELD_KEYS, INTEREST_CATALOG, INTEREST_EXPERIENCES, PROFILE_DETAILS,
  type DiscoveryFieldKey, type InterestId, type InterestRole, type InterestExperience,
} from "@/lib/profiles/catalog";

export const DISCOVERY_PAGE_SIZE = 12;
export type DiscoveryPriority = "required" | "preferred";
export type DiscoveryCriterion =
  | { kind: "field"; field: DiscoveryFieldKey; value: string; priority: DiscoveryPriority }
  | { kind: "interest"; interestId: InterestId; role: InterestRole | null; experience: InterestExperience | null; guide: boolean | null; priority: DiscoveryPriority };
export type DiscoverySearch = { criteria: DiscoveryCriterion[]; page: number };
export type DiscoveryMember = { id: string; username: string; avatarUrl: string | null };
export type DiscoveryResults = { members: DiscoveryMember[]; page: number; hasMore: boolean };

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null));
}
const error = { ok: false, error: "Check the filters and try again. Every selected filter must be valid before searching." } as const;

/** No unknown criterion is ignored or weakened into a broader search. */
export function validateDiscoverySearch(input: unknown): { ok: true; value: DiscoverySearch } | typeof error {
  if (!record(input) || Object.keys(input).some((key) => key !== "criteria" && key !== "page")) return error;
  const page = input.page === undefined ? 1 : input.page;
  const raw = input.criteria === undefined ? [] : input.criteria;
  if (!Number.isSafeInteger(page) || (page as number) < 1 || (page as number) > 10_000 || !Array.isArray(raw) || raw.length > 32) return error;
  const criteria: DiscoveryCriterion[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!record(item) || (item.priority !== "required" && item.priority !== "preferred")) return error;
    let key: string;
    if (item.kind === "field") {
      if (Object.keys(item).some((name) => !["kind", "field", "value", "priority"].includes(name)) ||
        !DISCOVERY_FIELD_KEYS.some((field) => field === item.field) || typeof item.value !== "string") return error;
      const definition = PROFILE_DETAILS.find((field) => field.key === item.field)!;
      const value = item.value.trim();
      if (!value || value.includes("\0")) return error;
      if (definition.kind === "text") {
        if (value.length > definition.limit) return error;
      } else if (!definition.options.some((option) => option.value === value)) return error;
      key = `field:${item.field}:${value.toLowerCase()}`;
      criteria.push({ kind: "field", field: item.field as DiscoveryFieldKey, value, priority: item.priority });
    } else if (item.kind === "interest") {
      if (Object.keys(item).some((name) => !["kind", "interestId", "role", "experience", "guide", "priority"].includes(name))) return error;
      const interest = INTEREST_CATALOG.find((entry) => entry.id === item.interestId);
      if (!interest) return error;
      const role = item.role ?? null;
      const experience = item.experience ?? null;
      const guide = item.guide ?? null;
      if ((role !== null && !interest.roles.some((entry) => entry.value === role)) ||
        (experience !== null && !INTEREST_EXPERIENCES.some((entry) => entry.value === experience)) ||
        (guide !== null && typeof guide !== "boolean")) return error;
      key = `interest:${interest.id}`;
      criteria.push({ kind: "interest", interestId: interest.id, role: role as InterestRole | null,
        experience: experience as InterestExperience | null, guide: guide as boolean | null, priority: item.priority });
    } else return error;
    if (seen.has(key)) return error;
    seen.add(key);
  }
  return { ok: true, value: { criteria, page: page as number } };
}

/** Suggestions use this fixed catalogue, never member-written content. */
export function suggestDiscoveryInterests(input: string) {
  const term = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!term || term.length > 80) return [];
  return INTEREST_CATALOG.filter((interest) => [interest.label, ...interest.aliases].some((label) => label.toLowerCase().includes(term)));
}

export function discoveryCriterionLabel(criterion: DiscoveryCriterion): string {
  if (criterion.kind === "field") {
    const field = PROFILE_DETAILS.find((entry) => entry.key === criterion.field)!;
    const label = field.kind === "text" ? criterion.value : field.options.find((entry) => entry.value === criterion.value)?.label;
    return `${field.label}: ${label}`;
  }
  const interest = INTEREST_CATALOG.find((entry) => entry.id === criterion.interestId)!;
  const parts: string[] = [interest.label];
  if (criterion.role) parts.push(interest.roles.find((entry) => entry.value === criterion.role)!.label);
  if (criterion.experience) parts.push(INTEREST_EXPERIENCES.find((entry) => entry.value === criterion.experience)!.label);
  if (criterion.guide !== null) parts.push(criterion.guide ? "Happy to guide someone new" : "Not volunteering to guide");
  return parts.join(" · ");
}
