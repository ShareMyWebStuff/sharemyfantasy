import { ABOUT_ME_LIMIT, GENERAL_AREA_LIMIT, PRONOUNS_LIMIT, HERE_FOR_OPTIONS, HOW_TO_START_OPTIONS } from "./validation";

export const GENDER_OPTIONS = [
  { value: "woman", label: "Woman" }, { value: "man", label: "Man" }, { value: "non_binary", label: "Non-binary" },
  { value: "agender", label: "Agender" }, { value: "genderfluid", label: "Genderfluid" }, { value: "questioning", label: "Questioning" },
] as const;
export const IDENTITY_OPTIONS = [
  { value: "trans", label: "Trans" }, { value: "cis", label: "Cis" }, { value: "intersex", label: "Intersex" }, { value: "questioning", label: "Questioning" },
] as const;
export const ORIENTATION_OPTIONS = [
  { value: "straight", label: "Straight" }, { value: "gay", label: "Gay" }, { value: "lesbian", label: "Lesbian" },
  { value: "bisexual", label: "Bisexual" }, { value: "pansexual", label: "Pansexual" }, { value: "asexual", label: "Asexual" },
  { value: "queer", label: "Queer" }, { value: "questioning", label: "Questioning" },
] as const;
export const SELF_DESCRIPTION_LIMIT = 80;

export const PROFILE_DETAILS = [
  { key: "aboutMe", label: "About me", section: "basics", kind: "text", limit: ABOUT_ME_LIMIT },
  { key: "generalArea", label: "General area", section: "basics", kind: "text", limit: GENERAL_AREA_LIMIT },
  { key: "pronouns", label: "Pronouns", section: "basics", kind: "text", limit: PRONOUNS_LIMIT },
  { key: "hereFor", label: "What I'm here for", section: "basics", kind: "choices", options: HERE_FOR_OPTIONS },
  { key: "howToStart", label: "How I like to start", section: "basics", kind: "choices", options: HOW_TO_START_OPTIONS },
  { key: "gender", label: "Gender", section: "identity", kind: "self_choices", options: GENDER_OPTIONS },
  { key: "identityDescriptors", label: "Identity descriptors", section: "identity", kind: "self_choices", options: IDENTITY_OPTIONS },
  { key: "sexualOrientation", label: "Sexual orientation", section: "identity", kind: "self_choices", options: ORIENTATION_OPTIONS },
  { key: "ethnicity", label: "Ethnicity", section: "identity", kind: "text", limit: 80 },
  { key: "eyeColour", label: "Eye colour", section: "identity", kind: "text", limit: 40 },
  { key: "height", label: "Height", section: "identity", kind: "text", limit: 40 },
  { key: "anatomy", label: "Anatomy", section: "intimate", kind: "text", limit: 300 },
  { key: "intimateCharacteristics", label: "Physical characteristics", section: "intimate", kind: "text", limit: 200 },
  { key: "penisGirth", label: "Penis-girth descriptor", section: "intimate", kind: "text", limit: 80 },
] as const;
export type ProfileDetailKey = typeof PROFILE_DETAILS[number]["key"];
export type NewDetailKey = Exclude<ProfileDetailKey, "aboutMe" | "generalArea" | "pronouns" | "hereFor" | "howToStart">;
export const DISCOVERY_FIELD_KEYS = ["gender", "identityDescriptors", "sexualOrientation", "ethnicity", "eyeColour", "penisGirth", "hereFor", "howToStart"] as const;
export type DiscoveryFieldKey = typeof DISCOVERY_FIELD_KEYS[number];
export type SelfChoiceValue = { choices: string[]; selfDescription: string };
export type DetailValue = string | string[] | SelfChoiceValue;
export type AdditionalDetails = Partial<{
  gender: SelfChoiceValue; identityDescriptors: SelfChoiceValue; sexualOrientation: SelfChoiceValue;
  ethnicity: string; eyeColour: string; height: string; anatomy: string; intimateCharacteristics: string; penisGirth: string;
}>;

export const INTEREST_CATALOG = [
  { id: "social_meetups", label: "Social meetups", aliases: ["social meetups"], roles: [] },
  { id: "role_play", label: "Role play", aliases: ["roleplay"], roles: [] },
  { id: "bdsm", label: "BDSM", aliases: ["bdsm"], roles: [{ value: "dominant", label: "Dominant" }, { value: "submissive", label: "Submissive" }, { value: "switch", label: "Switch" }] },
  { id: "watersports", label: "Watersports", aliases: ["pee play", "golden showers"], roles: [{ value: "giving", label: "Giving" }, { value: "receiving", label: "Receiving" }, { value: "both", label: "Both" }] },
] as const;
export const INTEREST_EXPERIENCES = [
  { value: "curious", label: "Curious about it" }, { value: "enjoy", label: "Enjoy it" },
] as const;
export type InterestId = typeof INTEREST_CATALOG[number]["id"];
export type InterestRole = "dominant" | "submissive" | "switch" | "giving" | "receiving" | "both";
export type InterestExperience = typeof INTEREST_EXPERIENCES[number]["value"];
export type ProfileInterest = {
  interestId: InterestId; role: InterestRole | null; experience: InterestExperience | null; guide: boolean; shared: boolean; discovery: boolean;
};
export type SharedProfileInterest = Omit<ProfileInterest, "shared" | "discovery">;

export function hasDetailValue(value: DetailValue | null | undefined): value is DetailValue {
  return typeof value === "string" ? Boolean(value.trim()) : Array.isArray(value) ? value.length > 0 : Boolean(value && (value.choices.length || value.selfDescription.trim()));
}
