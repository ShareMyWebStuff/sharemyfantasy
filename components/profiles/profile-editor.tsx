"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { updateProfile, type ProfileActionState } from "@/app/(member)/profile/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ABOUT_ME_LIMIT, GENERAL_AREA_LIMIT, PRONOUNS_LIMIT, HERE_FOR_LIMIT, HOW_TO_START_LIMIT, HERE_FOR_OPTIONS, HOW_TO_START_OPTIONS, type ProfileFields } from "@/lib/profiles/validation";
import { DetailVisibility, ProfileOptionalSections, type ProfileEditorDetails } from "./profile-optional-sections";
import type { ProfileDetailKey } from "@/lib/profiles/catalog";
import { DetailDiscovery } from "./detail-discovery";
import { pruneDiscoveryConsent } from "./discovery-consent";
import styles from "./profile.module.css";

export function ProfileEditor({ username, initialDetails }: { username: string; initialDetails: ProfileEditorDetails }) {
  const [details, setDetails] = useState(initialDetails);
  const [feedbackVisible, setFeedbackVisible] = useState(true);
  const [state, action, pending] = useActionState(async (_previous: ProfileActionState, data: FormData) => {
    const result = await updateProfile({}, data);
    setFeedbackVisible(true);
    return result;
  }, {});
  const errors: Record<string, string | undefined> | undefined = feedbackVisible ? state.errors : undefined;
  const sharedFieldsChange = (sharedFields: ProfileDetailKey[]) => {
    setDetails((current) => pruneDiscoveryConsent({ ...current, sharedFields }));
    setFeedbackVisible(false);
  };
  const discoveryFieldsChange = (discoveryFields: ProfileDetailKey[]) => {
    setDetails((current) => pruneDiscoveryConsent({ ...current, discoveryFields }));
    setFeedbackVisible(false);
  };
  const textChange = (field: "aboutMe" | "generalArea" | "pronouns", value: string) => {
    setDetails((current) => pruneDiscoveryConsent({ ...current, [field]: value }));
    setFeedbackVisible(false);
  };
  const toggleHereFor = (value: ProfileFields["hereFor"][number]) => {
    setDetails((current) => pruneDiscoveryConsent({ ...current, hereFor: current.hereFor.includes(value) ? current.hereFor.filter((item) => item !== value) : [...current.hereFor, value] }));
    setFeedbackVisible(false);
  };
  const toggleHowToStart = (value: ProfileFields["howToStart"][number]) => {
    setDetails((current) => pruneDiscoveryConsent({ ...current, howToStart: current.howToStart.includes(value) ? current.howToStart.filter((item) => item !== value) : [...current.howToStart, value] }));
    setFeedbackVisible(false);
  };

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="details" value={JSON.stringify(details.details)} />
      <input type="hidden" name="sharedFields" value={JSON.stringify(details.sharedFields)} />
      <input type="hidden" name="interests" value={JSON.stringify(details.interests)} />
      <input type="hidden" name="discoverable" value={JSON.stringify(details.discoverable)} />
      <input type="hidden" name="discoveryFields" value={JSON.stringify(details.discoveryFields)} />
      <div className={styles.field}>
        <label htmlFor="profile-username" className={styles.fieldLabel}>Public username</label>
        <p id="username-readonly-help" className={styles.help}>The username you chose when you joined.</p>
        <Input id="profile-username" value={username} readOnly aria-describedby="username-readonly-help" />
      </div>
      <div className="border-t border-border pt-6">
        <h2 className={styles.detailsLabel}>Profile details</h2>
        <p className={styles.privacy}>Every detail starts as Only me. Choose Show on my member profile beside a detail to share it with eligible members who can reach your profile.</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Every detail is optional and describes you. Profile visibility, Discover permissions and photo audiences are separate. None grants permission to message you.</p>
        {errors?.sharedFields ? <p role="alert" className={styles.error}>{errors.sharedFields}</p> : null}
      </div>
      <section aria-labelledby="discover-consent-heading" className={styles.discoverListing}>
        <h2 id="discover-consent-heading" className={styles.detailsLabel}>Discover</h2>
        <p id="discover-consent-help" className="mt-3 text-sm leading-7">Eligible members can find your username in Discover. You choose which profile details they can search by.</p>
        <label className={`${styles.checkboxLabel} mt-3`}><input id="profile-discoverable" type="checkbox" checked={details.discoverable} disabled={pending} aria-describedby="discover-consent-help discover-consent-note" onChange={(event) => { setDetails((current) => pruneDiscoveryConsent({ ...current, discoverable: event.target.checked })); setFeedbackVisible(false); }} /><span>Appear in Discover</span></label>
        <p id="discover-consent-note" className={styles.help}>You can use Discover without listing yourself. Turning this off clears every search permission; turning it on again does not restore them. Your profile visibility and photo audiences stay unchanged.</p>
        {details.discoverable ? <p className={`${styles.help} mt-3`}>Choose Let members find me by this beside each supported, nonempty shared detail or interest you want to allow. Unchecked details are excluded from filtering and ranking.</p> : null}
        {errors?.discoverable || errors?.discoveryFields ? <p role="alert" className={styles.error}>{errors.discoverable || errors.discoveryFields}</p> : null}
      </section>
      <div className={styles.field}>
        <label htmlFor="profile-about-me" className={styles.fieldLabel}>About me <span className={styles.optional}>Optional</span></label>
        <p id="about-me-help" className={styles.help}>What would you like someone to know before they say hello?</p>
        <p id="about-me-limit" className={styles.help}>Up to {ABOUT_ME_LIMIT} characters.</p>
        <textarea id="profile-about-me" name="aboutMe" value={details.aboutMe} onChange={(event) => textChange("aboutMe", event.target.value)} maxLength={ABOUT_ME_LIMIT} disabled={pending} rows={6} className={styles.textarea} aria-invalid={Boolean(errors?.aboutMe)} aria-describedby="about-me-help about-me-limit about-me-error" />
        <p id="about-me-error" className={styles.error}>{errors?.aboutMe}</p>
        <DetailVisibility fieldKey="aboutMe" label="About me" sharedFields={details.sharedFields} disabled={pending} onChange={sharedFieldsChange} />
      </div>
      <div className={styles.field}>
        <label htmlFor="profile-general-area" className={styles.fieldLabel}>General area <span className={styles.optional}>Optional</span></label>
        <p id="general-area-help" className={styles.help}>A town or region is enough, for example Surrey.</p>
        <p id="general-area-limit" className={styles.help}>Up to {GENERAL_AREA_LIMIT} characters.</p>
        <Input id="profile-general-area" name="generalArea" value={details.generalArea} onChange={(event) => textChange("generalArea", event.target.value)} maxLength={GENERAL_AREA_LIMIT} disabled={pending} autoComplete="off" aria-invalid={Boolean(errors?.generalArea)} aria-describedby="general-area-help general-area-limit general-area-error" />
        <p id="general-area-error" className={styles.error}>{errors?.generalArea}</p>
        <DetailVisibility fieldKey="generalArea" label="General area" sharedFields={details.sharedFields} disabled={pending} onChange={sharedFieldsChange} />
      </div>
      <div className={styles.field}>
        <label htmlFor="profile-pronouns" className={styles.fieldLabel}>Pronouns <span className={styles.optional}>Optional</span></label>
        <p id="pronouns-limit" className={styles.help}>Up to {PRONOUNS_LIMIT} characters.</p>
        <Input id="profile-pronouns" name="pronouns" value={details.pronouns} onChange={(event) => textChange("pronouns", event.target.value)} maxLength={PRONOUNS_LIMIT} disabled={pending} autoComplete="off" aria-invalid={Boolean(errors?.pronouns)} aria-describedby="pronouns-limit pronouns-error" />
        <p id="pronouns-error" className={styles.error}>{errors?.pronouns}</p>
        <DetailVisibility fieldKey="pronouns" label="Pronouns" sharedFields={details.sharedFields} disabled={pending} onChange={sharedFieldsChange} />
      </div>
      <fieldset className={styles.fieldset} disabled={pending} aria-invalid={Boolean(errors?.hereFor)} aria-describedby="here-for-help here-for-error">
        <legend className={styles.legend}>What I’m here for</legend>
        <p id="here-for-help" className={styles.help}>Optional. Choose up to {HERE_FOR_LIMIT}.</p>
        <div className={styles.options}>
          {HERE_FOR_OPTIONS.map((option) => <label key={option.value} htmlFor={`here-for-${option.value}`} className={styles.checkboxLabel}>
            <input id={`here-for-${option.value}`} type="checkbox" name="hereFor" value={option.value} checked={details.hereFor.includes(option.value)} onChange={() => toggleHereFor(option.value)} />
            <span>{option.label}</span>
          </label>)}
        </div>
        <p id="here-for-error" className={styles.error}>{errors?.hereFor}</p>
        <DetailVisibility fieldKey="hereFor" label="What I'm here for" sharedFields={details.sharedFields} disabled={pending} onChange={sharedFieldsChange} />
        <DetailDiscovery fieldKey="hereFor" label="What I'm here for" value={details.hereFor} shared={details.sharedFields.includes("hereFor")} discoverable={details.discoverable} discoveryFields={details.discoveryFields} disabled={pending} onChange={discoveryFieldsChange} />
      </fieldset>
      <fieldset className={styles.fieldset} disabled={pending} aria-invalid={Boolean(errors?.howToStart)} aria-describedby="how-to-start-help how-to-start-error">
        <legend className={styles.legend}>How I like to start</legend>
        <p id="how-to-start-help" className={styles.help}>Optional. Choose up to {HOW_TO_START_LIMIT}.</p>
        <div className={styles.options}>
          {HOW_TO_START_OPTIONS.map((option) => <label key={option.value} htmlFor={`how-to-start-${option.value}`} className={styles.checkboxLabel}>
            <input id={`how-to-start-${option.value}`} type="checkbox" name="howToStart" value={option.value} checked={details.howToStart.includes(option.value)} onChange={() => toggleHowToStart(option.value)} />
            <span>{option.label}</span>
          </label>)}
        </div>
        <p id="how-to-start-error" className={styles.error}>{errors?.howToStart}</p>
        <DetailVisibility fieldKey="howToStart" label="How I like to start" sharedFields={details.sharedFields} disabled={pending} onChange={sharedFieldsChange} />
        <DetailDiscovery fieldKey="howToStart" label="How I like to start" value={details.howToStart} shared={details.sharedFields.includes("howToStart")} discoverable={details.discoverable} discoveryFields={details.discoveryFields} disabled={pending} onChange={discoveryFieldsChange} />
      </fieldset>
      <ProfileOptionalSections value={details} disabled={pending} errors={errors} onChange={(value) => { setDetails(pruneDiscoveryConsent(value)); setFeedbackVisible(false); }} />
      <div aria-live="polite" aria-atomic="true">
        {errors?.form ? <p role="alert" className={styles.error}>{errors.form}</p> : errors && Object.values(errors).some(Boolean) ? <p role="alert" className={styles.error}>Check the highlighted profile details and try again.</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-5 border-t border-border pt-6">
        <Button type="submit" disabled={pending} className="h-11 px-5">{pending ? "Saving…" : "Save changes"}</Button>
        <Link href="/profile" prefetch={false} className={styles.quietLink} onNavigate={() => { setDetails(initialDetails); setFeedbackVisible(false); }}>Cancel</Link>
      </div>
    </form>
  );
}
