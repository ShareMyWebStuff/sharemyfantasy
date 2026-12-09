export const ABOUT_ME_LIMIT = 500;
export const GENERAL_AREA_LIMIT = 80;
export const PRONOUNS_LIMIT = 40;
export const HERE_FOR_LIMIT = 3;
export const HOW_TO_START_LIMIT = 2;

export const HERE_FOR_OPTIONS = [
  { value: "conversation", label: "Conversation" },
  { value: "friendship", label: "Friendship" },
  { value: "dating", label: "Dating" },
  { value: "exploring_interest", label: "Exploring an interest" },
  { value: "attend_events", label: "Finding people to attend events with" },
] as const;
export const HOW_TO_START_OPTIONS = [
  { value: "chat_first", label: "Chat here first" },
  { value: "coffee_or_drink", label: "Meet for a coffee or drink" },
  { value: "social_event", label: "Meet at a social event" },
  { value: "decide_together", label: "Decide together" },
] as const;
export type HereFor = typeof HERE_FOR_OPTIONS[number]["value"];
export type HowToStart = typeof HOW_TO_START_OPTIONS[number]["value"];
export type ProfileFields = {
  aboutMe: string; generalArea: string; pronouns: string;
  hereFor: HereFor[]; howToStart: HowToStart[];
};
export type ProfileErrors = Partial<Record<keyof ProfileFields | "form", string>>;
export type ProfileInput = { [Field in keyof ProfileFields]: unknown };
export type ProfileValidation = { ok: true; value: ProfileFields } | { ok: false; errors: ProfileErrors };

// A save replaces the five optional details. Missing text and unchecked groups
// mean empty values so users can clear every field after an earlier save.
export function validateProfile(input: ProfileInput): ProfileValidation {
  const errors: ProfileErrors = {};
  const value: ProfileFields = { aboutMe: "", generalArea: "", pronouns: "", hereFor: [], howToStart: [] };
  for (const [field, label, limit] of [
    ["aboutMe", "about me", ABOUT_ME_LIMIT],
    ["generalArea", "general area", GENERAL_AREA_LIMIT],
    ["pronouns", "pronouns", PRONOUNS_LIMIT],
  ] as const) {
    const raw = input[field];
    if (raw !== null && raw !== undefined && typeof raw !== "string") {
      errors[field] = `Enter ${label} as plain text.`;
      continue;
    }
    const text = typeof raw === "string" ? raw.trim() : "";
    if (text.length > limit) errors[field] = `Keep ${label} to ${limit} characters or fewer.`;
    else if (text.includes("\0")) errors[field] = `Remove unsupported null characters from ${label}.`;
    value[field] = text;
  }
  function choices<Value extends string>(field: "hereFor" | "howToStart", options: readonly { value: Value }[], limit: number): Value[] {
    const raw = input[field];
    if (raw === null || raw === undefined) return [];
    if (!Array.isArray(raw) || raw.some((item) => typeof item !== "string" || !options.some((option) => option.value === item))) {
      errors[field] = "Choose from the available options.";
      return [];
    }
    const selected = [...new Set(raw)] as Value[];
    if (selected.length > limit) errors[field] = `Choose up to ${limit} options.`;
    return selected;
  }
  value.hereFor = choices("hereFor", HERE_FOR_OPTIONS, HERE_FOR_LIMIT);
  value.howToStart = choices("howToStart", HOW_TO_START_OPTIONS, HOW_TO_START_LIMIT);
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}
