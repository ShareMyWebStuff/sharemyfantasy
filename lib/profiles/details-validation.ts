import { validateProfile, type ProfileFields, type ProfileErrors } from "./validation";
import {
  PROFILE_DETAILS, INTEREST_CATALOG, INTEREST_EXPERIENCES, SELF_DESCRIPTION_LIMIT, DISCOVERY_FIELD_KEYS, hasDetailValue,
  type AdditionalDetails, type ProfileDetailKey, type ProfileInterest, type InterestRole, type InterestExperience,
} from "./catalog";

export type ProfileDetailsFields = ProfileFields & {
  details: AdditionalDetails; sharedFields: ProfileDetailKey[]; interests: ProfileInterest[]; discoverable: boolean; discoveryFields: ProfileDetailKey[];
};
export type ProfileDetailsErrors = ProfileErrors & Partial<Record<ProfileDetailKey | "details" | "sharedFields" | "interests" | "discoverable" | "discoveryFields", string>>;
type Input = { [Key in keyof ProfileFields]: unknown } & { details?: unknown; sharedFields?: unknown; interests?: unknown; discoverable?: unknown; discoveryFields?: unknown };
type Result = { ok: true; value: ProfileDetailsFields } | { ok: false; errors: ProfileDetailsErrors };

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null));
}
export function normalizeProfileText(value: string): string { return value.replace(/\r\n?/g, "\n").trim(); }

export function validateProfileDetails(input: Input): Result {
  const basic = validateProfile({ ...input,
    aboutMe: typeof input.aboutMe === "string" ? normalizeProfileText(input.aboutMe) : input.aboutMe,
    generalArea: typeof input.generalArea === "string" ? normalizeProfileText(input.generalArea) : input.generalArea,
    pronouns: typeof input.pronouns === "string" ? normalizeProfileText(input.pronouns) : input.pronouns,
  });
  const errors: ProfileDetailsErrors = basic.ok ? {} : { ...basic.errors };
  const base: ProfileFields = basic.ok ? basic.value : { aboutMe: "", generalArea: "", pronouns: "", hereFor: [], howToStart: [] };
  const details: AdditionalDetails = {};
  const rawDetails = input.details ?? {};
  if (!record(rawDetails)) errors.details = "Check the additional profile details and try again.";
  else {
    const definitions = PROFILE_DETAILS.filter((detail) => detail.section !== "basics");
    if (Object.keys(rawDetails).some((key) => !definitions.some((detail) => detail.key === key))) errors.details = "Choose only the available profile details.";
    for (const detail of definitions) {
      const raw = rawDetails[detail.key];
      if (raw === null || raw === undefined) continue;
      if (detail.kind === "text") {
        if (typeof raw !== "string") { errors[detail.key] = `Enter ${detail.label.toLowerCase()} as plain text.`; continue; }
        const text = normalizeProfileText(raw);
        if (text.length > detail.limit || text.includes("\0")) errors[detail.key] = `Keep ${detail.label.toLowerCase()} to ${detail.limit} characters or fewer, without null characters.`;
        else if (text) details[detail.key] = text;
      } else if (detail.kind === "self_choices") {
        if (!record(raw) || Object.keys(raw).some((key) => key !== "choices" && key !== "selfDescription")) { errors[detail.key] = "Check the choices and self-description."; continue; }
        const choices = raw.choices ?? [];
        const selfDescription = raw.selfDescription ?? "";
        if (!Array.isArray(choices) || choices.some((choice) => typeof choice !== "string" || !detail.options.some(({ value }) => value === choice))) { errors[detail.key] = "Choose from the available options, or use the self-description."; continue; }
        if (typeof selfDescription !== "string") { errors[detail.key] = "Enter a self-description as plain text."; continue; }
        const text = normalizeProfileText(selfDescription);
        if (text.length > SELF_DESCRIPTION_LIMIT || text.includes("\0")) { errors[detail.key] = "Keep the self-description to 80 characters or fewer, without null characters."; continue; }
        const value = { choices: [...new Set(choices)] as string[], selfDescription: text };
        if (hasDetailValue(value)) details[detail.key] = value;
      }
    }
  }
  const rawShared = input.sharedFields ?? [];
  let sharedFields: ProfileDetailKey[] = [];
  if (!Array.isArray(rawShared) || rawShared.some((key) => typeof key !== "string" || !PROFILE_DETAILS.some((detail) => detail.key === key))) errors.sharedFields = "Choose visibility only for the available profile details.";
  else {
    // Clearing a saved value also clears its sharing permission. A later new
    // value starts as Only me rather than inheriting an empty disclosure.
    sharedFields = [...new Set(rawShared)] as ProfileDetailKey[];
    sharedFields = sharedFields.filter((key) => hasDetailValue(key in base ? base[key as keyof ProfileFields] : details[key as keyof AdditionalDetails]));
  }
  if (input.discoverable !== undefined && typeof input.discoverable !== "boolean") errors.discoverable = "Choose whether to appear in Discover.";
  const discoverable = input.discoverable === true;
  const rawDiscovery = input.discoveryFields ?? [];
  let discoveryFields: ProfileDetailKey[] = [];
  if (!Array.isArray(rawDiscovery) || rawDiscovery.some((key) => typeof key !== "string" || !DISCOVERY_FIELD_KEYS.some((field) => field === key))) errors.discoveryFields = "Choose search permission only for supported profile details.";
  else if (discoverable) discoveryFields = [...new Set(rawDiscovery)].filter((key) => sharedFields.includes(key as ProfileDetailKey)) as ProfileDetailKey[];
  const rawInterests = input.interests ?? [];
  const interests: ProfileInterest[] = [];
  if (!Array.isArray(rawInterests) || rawInterests.length > INTEREST_CATALOG.length) errors.interests = "Choose from the available interests.";
  else for (const raw of rawInterests) {
    if (!record(raw) || Object.keys(raw).some((key) => !["interestId", "role", "experience", "guide", "shared", "discovery"].includes(key))) { errors.interests = "Check each interest and its choices."; continue; }
    const interest = INTEREST_CATALOG.find(({ id }) => id === raw.interestId);
    if (!interest || interests.some(({ interestId }) => interestId === interest.id)) { errors.interests = "Choose each available interest once."; continue; }
    const role = raw.role === "" || raw.role === undefined ? null : raw.role;
    const experience = raw.experience === "" || raw.experience === undefined ? null : raw.experience;
    if (role !== null && !interest.roles.some(({ value }) => value === role)) { errors.interests = "Choose a role that belongs to its interest, or leave it blank."; continue; }
    if (experience !== null && !INTEREST_EXPERIENCES.some(({ value }) => value === experience)) { errors.interests = "Choose Curious about it, Enjoy it, or leave experience blank."; continue; }
    if ((raw.guide !== undefined && typeof raw.guide !== "boolean") || (raw.shared !== undefined && typeof raw.shared !== "boolean") || (raw.discovery !== undefined && typeof raw.discovery !== "boolean")) { errors.interests = "Check the guidance, visibility and search choices for each interest."; continue; }
    interests.push({ interestId: interest.id, role: role as InterestRole | null, experience: experience as InterestExperience | null, guide: raw.guide === true, shared: raw.shared === true,
      discovery: discoverable && raw.shared === true && raw.discovery === true });
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { ...base, details, sharedFields, interests, discoverable, discoveryFields } };
}

export function readProfileDetailsForm(formData: FormData): Result {
  function json(name: string): unknown {
    const raw = formData.get(name);
    if (typeof raw !== "string" || raw.length > 20_000) throw new Error("invalid");
    return JSON.parse(raw);
  }
  try {
    return validateProfileDetails({
      aboutMe: formData.get("aboutMe"), generalArea: formData.get("generalArea"), pronouns: formData.get("pronouns"),
      hereFor: formData.getAll("hereFor"), howToStart: formData.getAll("howToStart"),
      details: json("details"), sharedFields: json("sharedFields"), interests: json("interests"), discoverable: json("discoverable"), discoveryFields: json("discoveryFields"),
    });
  } catch { return { ok: false, errors: { form: "Reload the profile editor and check your details before saving." } }; }
}
