import { INTEREST_CATALOG, INTEREST_EXPERIENCES, PROFILE_DETAILS, hasDetailValue, type DetailValue, type ProfileDetailKey, type SharedProfileInterest } from "@/lib/profiles/catalog";
import type { ProfileEditorDetails } from "./profile-optional-sections";
import styles from "./profile.module.css";

type SharedDetailsProps = { details: Partial<Record<ProfileDetailKey, DetailValue>>; interests: SharedProfileInterest[] };

function detailText(field: typeof PROFILE_DETAILS[number], value: DetailValue): string[] {
  if (typeof value === "string") return [value];
  if (field.kind === "text") return [];
  const choices = Array.isArray(value) ? value : value.choices;
  const labels = choices.flatMap((choice) => {
    const option = field.options.find((item) => item.value === choice);
    return option ? [option.label] : [];
  });
  return !Array.isArray(value) && value.selfDescription ? [...labels, value.selfDescription] : labels;
}

function DetailsContent({ details, interests, sharedFields, headingLevel = 2 }: SharedDetailsProps & { sharedFields?: ProfileDetailKey[]; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return <>
    {(["basics", "identity", "intimate"] as const).map((section) => {
      const fields = PROFILE_DETAILS.filter((field) => field.section === section && hasDetailValue(details[field.key]));
      if (!fields.length) return null;
      return <section key={section} className={styles.choiceSection} aria-label={section === "basics" ? "Introduction and details" : section === "identity" ? "Identity and appearance" : "Intimate details"}>
        {section !== "basics" ? <Heading className={styles.sectionHeading}>{section === "identity" ? "Identity and appearance" : "Intimate details"}</Heading> : null}
        {fields.map((field) => <div key={field.key} className={styles.savedField}>
          <p className={styles.savedFieldTitle}>{field.label}</p>
          {detailText(field, details[field.key]!).map((text, index) => <p key={index} className={field.key === "aboutMe" ? styles.intro : styles.savedFieldValue}>{text}</p>)}
          {sharedFields ? <p className={styles.visibilityBadge}>{sharedFields.includes(field.key) ? "Shown on member profile" : "Only me"}</p> : null}
        </div>)}
      </section>;
    })}
    {interests.length ? <section aria-label="Interests and roles" className={styles.choiceSection}>
      <Heading className={styles.sectionHeading}>Interests and roles</Heading>
      {interests.map((interest) => {
        const item = INTEREST_CATALOG.find((entry) => entry.id === interest.interestId);
        if (!item) return null;
        const role = item.roles.find((entry) => entry.value === interest.role)?.label;
        const experience = INTEREST_EXPERIENCES.find((entry) => entry.value === interest.experience)?.label;
        return <div key={interest.interestId} className={styles.savedInterest}>
          <p className={styles.savedFieldTitle}>{item.label}</p>
          {role ? <p className={styles.savedFieldValue}>Role: {role}</p> : null}
          {experience ? <p className={styles.savedFieldValue}>{experience}</p> : null}
          {interest.guide ? <p className={styles.savedFieldValue}>Happy to guide someone new</p> : null}
          {sharedFields ? <p className={styles.visibilityBadge}>{"shared" in interest && interest.shared ? "Shown on member profile" : "Only me"}</p> : null}
        </div>;
      })}
    </section> : null}
  </>;
}

/** Receives only the sparse DTO filtered on the server for this viewer. */
export function SharedProfileDetails({ details, interests }: SharedDetailsProps) {
  return <DetailsContent details={details} interests={interests} />;
}

export function OwnerProfileDetails({ profile }: { profile: ProfileEditorDetails }) {
  const details = { aboutMe: profile.aboutMe, generalArea: profile.generalArea, pronouns: profile.pronouns, hereFor: profile.hereFor, howToStart: profile.howToStart, ...profile.details };
  return <DetailsContent details={details} interests={profile.interests} sharedFields={profile.sharedFields} headingLevel={3} />;
}
