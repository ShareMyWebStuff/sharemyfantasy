"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { updateProfile, type ProfileActionState } from "@/app/(member)/profile/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ABOUT_ME_LIMIT, GENERAL_AREA_LIMIT, PRONOUNS_LIMIT, HERE_FOR_LIMIT, HOW_TO_START_LIMIT, HERE_FOR_OPTIONS, HOW_TO_START_OPTIONS, type ProfileFields } from "@/lib/profiles/validation";
import styles from "./profile.module.css";

export function ProfileEditor({ username, initialDetails }: { username: string; initialDetails: ProfileFields }) {
  const [details, setDetails] = useState(initialDetails);
  const [feedbackVisible, setFeedbackVisible] = useState(true);
  const [state, action, pending] = useActionState(async (previous: ProfileActionState, data: FormData) => {
    const result = await updateProfile(previous, data);
    setFeedbackVisible(true);
    return result;
  }, {});
  const errors = feedbackVisible ? state.errors : undefined;
  const textChange = (field: "aboutMe" | "generalArea" | "pronouns", value: string) => {
    setDetails((current) => ({ ...current, [field]: value }));
    setFeedbackVisible(false);
  };
  const toggleHereFor = (value: ProfileFields["hereFor"][number]) => {
    setDetails((current) => ({ ...current, hereFor: current.hereFor.includes(value) ? current.hereFor.filter((item) => item !== value) : [...current.hereFor, value] }));
    setFeedbackVisible(false);
  };
  const toggleHowToStart = (value: ProfileFields["howToStart"][number]) => {
    setDetails((current) => ({ ...current, howToStart: current.howToStart.includes(value) ? current.howToStart.filter((item) => item !== value) : [...current.howToStart, value] }));
    setFeedbackVisible(false);
  };

  return (
    <form action={action} className={styles.form}>
      <div className={styles.field}>
        <label htmlFor="profile-username" className={styles.fieldLabel}>Public username</label>
        <p id="username-readonly-help" className={styles.help}>The username you chose when you joined.</p>
        <Input id="profile-username" value={username} readOnly aria-describedby="username-readonly-help" />
      </div>
      <div className="border-t border-border pt-6">
        <h2 className={styles.detailsLabel}>Profile details</h2>
        <p className={styles.privacy}>Only you can see these profile details for now.</p>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Every detail is optional. Share as much or as little as you like.</p>
      </div>
      <div className={styles.field}>
        <label htmlFor="profile-about-me" className={styles.fieldLabel}>About me <span className={styles.optional}>Optional</span></label>
        <p id="about-me-help" className={styles.help}>What would you like someone to know before they say hello?</p>
        <p id="about-me-limit" className={styles.help}>Up to {ABOUT_ME_LIMIT} characters.</p>
        <textarea id="profile-about-me" name="aboutMe" value={details.aboutMe} onChange={(event) => textChange("aboutMe", event.target.value)} maxLength={ABOUT_ME_LIMIT} disabled={pending} rows={6} className={styles.textarea} aria-invalid={Boolean(errors?.aboutMe)} aria-describedby="about-me-help about-me-limit about-me-error" />
        <p id="about-me-error" className={styles.error}>{errors?.aboutMe}</p>
      </div>
      <div className={styles.field}>
        <label htmlFor="profile-general-area" className={styles.fieldLabel}>General area <span className={styles.optional}>Optional</span></label>
        <p id="general-area-help" className={styles.help}>A town or region is enough, for example Surrey.</p>
        <p id="general-area-limit" className={styles.help}>Up to {GENERAL_AREA_LIMIT} characters.</p>
        <Input id="profile-general-area" name="generalArea" value={details.generalArea} onChange={(event) => textChange("generalArea", event.target.value)} maxLength={GENERAL_AREA_LIMIT} disabled={pending} autoComplete="off" aria-invalid={Boolean(errors?.generalArea)} aria-describedby="general-area-help general-area-limit general-area-error" />
        <p id="general-area-error" className={styles.error}>{errors?.generalArea}</p>
      </div>
      <div className={styles.field}>
        <label htmlFor="profile-pronouns" className={styles.fieldLabel}>Pronouns <span className={styles.optional}>Optional</span></label>
        <p id="pronouns-limit" className={styles.help}>Up to {PRONOUNS_LIMIT} characters.</p>
        <Input id="profile-pronouns" name="pronouns" value={details.pronouns} onChange={(event) => textChange("pronouns", event.target.value)} maxLength={PRONOUNS_LIMIT} disabled={pending} autoComplete="off" aria-invalid={Boolean(errors?.pronouns)} aria-describedby="pronouns-limit pronouns-error" />
        <p id="pronouns-error" className={styles.error}>{errors?.pronouns}</p>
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
      </fieldset>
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
