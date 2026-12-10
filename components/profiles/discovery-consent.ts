import { DISCOVERY_FIELD_KEYS, hasDetailValue } from "@/lib/profiles/catalog";
import type { ProfileEditorDetails } from "./profile-optional-sections";

/** Revocation is immediate in the editor; later edits never restore consent. */
export function pruneDiscoveryConsent(profile: ProfileEditorDetails): ProfileEditorDetails {
  const values = { aboutMe: profile.aboutMe, generalArea: profile.generalArea, pronouns: profile.pronouns, hereFor: profile.hereFor, howToStart: profile.howToStart, ...profile.details };
  return {
    ...profile,
    discoveryFields: profile.discoverable ? profile.discoveryFields.filter((key) =>
      DISCOVERY_FIELD_KEYS.some((supported) => supported === key) && profile.sharedFields.includes(key) && hasDetailValue(values[key])) : [],
    interests: profile.interests.map((interest) => ({ ...interest, discovery: Boolean(profile.discoverable && interest.shared && interest.discovery) })),
  };
}
