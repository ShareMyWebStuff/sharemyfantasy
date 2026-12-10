"use client";

import { useEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { INTEREST_CATALOG, INTEREST_EXPERIENCES, PROFILE_DETAILS, SELF_DESCRIPTION_LIMIT, type AdditionalDetails, type DetailValue, type ProfileDetailKey, type ProfileInterest, type SelfChoiceValue } from "@/lib/profiles/catalog";
import type { ProfileFields } from "@/lib/profiles/validation";
import { DetailDiscovery } from "./detail-discovery";
import styles from "./profile.module.css";

export type ProfileEditorDetails = ProfileFields & { details: AdditionalDetails; sharedFields: ProfileDetailKey[]; discoverable: boolean; discoveryFields: ProfileDetailKey[]; interests: ProfileInterest[] };

export function DetailVisibility({ fieldKey, label, sharedFields, disabled, onChange }: {
  fieldKey: ProfileDetailKey; label: string; sharedFields: ProfileDetailKey[]; disabled?: boolean; onChange: (fields: ProfileDetailKey[]) => void;
}) {
  return <div className={styles.visibility}>
    <label htmlFor={`visibility-${fieldKey}`}>Visibility for {label}</label>
    <select id={`visibility-${fieldKey}`} value={sharedFields.includes(fieldKey) ? "member_profile" : "only_me"} disabled={disabled} className={styles.select} onChange={(event) => onChange(event.target.value === "member_profile" ? [...sharedFields.filter((key) => key !== fieldKey), fieldKey] : sharedFields.filter((key) => key !== fieldKey))}>
      <option value="only_me">Only me</option><option value="member_profile">Show on my member profile</option>
    </select>
  </div>;
}

export function ProfileOptionalSections({ value, disabled, onChange, errors }: {
  value: ProfileEditorDetails; disabled: boolean; onChange: (value: ProfileEditorDetails) => void; errors?: Record<string, string | undefined>;
}) {
  const identitySection = useRef<HTMLDetailsElement>(null);
  const intimateSection = useRef<HTMLDetailsElement>(null);
  const interestsSection = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // Native disclosure state belongs to the member. Reveal new errors without
    // closing an open section when the first corrective edit hides feedback.
    if (identitySection.current && PROFILE_DETAILS.some((field) => field.section === "identity" && errors?.[field.key])) identitySection.current.open = true;
    if (intimateSection.current && PROFILE_DETAILS.some((field) => field.section === "intimate" && errors?.[field.key])) intimateSection.current.open = true;
    if (interestsSection.current && errors?.interests) interestsSection.current.open = true;
  }, [errors]);

  function changeDetail(key: keyof AdditionalDetails, next: DetailValue) {
    onChange({ ...value, details: { ...value.details, [key]: next } });
  }
  function changeInterest(interestId: ProfileInterest["interestId"], update: Partial<ProfileInterest>) {
    onChange({ ...value, interests: value.interests.map((interest) => interest.interestId === interestId ? { ...interest, ...update } : interest) });
  }
  function optionalField(field: typeof PROFILE_DETAILS[number]) {
    if (field.section === "basics") return null;
    const current = value.details[field.key];
    return <div key={field.key} className={styles.field}>
      {field.kind === "self_choices" ? <fieldset className={styles.fieldset} disabled={disabled} aria-invalid={Boolean(errors?.[field.key])} aria-describedby={`profile-${field.key}-error`}>
        <legend className={styles.fieldLabel}>{field.label} <span className={styles.optional}>Optional</span></legend>
        <p className={styles.help}>Choose any that fit, describe yourself, or leave this blank.</p>
        <div className={styles.options}>{field.options.map((option) => <label key={option.value} className={styles.checkboxLabel}>
          <input id={`profile-${field.key}-${option.value}`} type="checkbox" aria-label={`${field.label}: ${option.label}`} checked={(current as SelfChoiceValue | undefined)?.choices.includes(option.value) ?? false} onChange={() => {
            const selected = current as SelfChoiceValue | undefined;
            const choices = selected?.choices ?? [];
            changeDetail(field.key, { choices: choices.includes(option.value) ? choices.filter((item) => item !== option.value) : [...choices, option.value], selfDescription: selected?.selfDescription ?? "" });
          }} /><span>{option.label}</span>
        </label>)}</div>
        <label htmlFor={`profile-${field.key}-self`} className={`${styles.fieldLabel} mt-3 block`}>{field.label}: self-description</label>
        <Input id={`profile-${field.key}-self`} value={(current as SelfChoiceValue | undefined)?.selfDescription ?? ""} onChange={(event) => changeDetail(field.key, { choices: (current as SelfChoiceValue | undefined)?.choices ?? [], selfDescription: event.target.value })} maxLength={SELF_DESCRIPTION_LIMIT} disabled={disabled} autoComplete="off" />
        <p className={`${styles.help} mt-2`}>Optional, up to {SELF_DESCRIPTION_LIMIT} characters. Your selections and self-description share one visibility setting.</p>
      </fieldset> : <>
        <label htmlFor={`profile-${field.key}`} className={styles.fieldLabel}>{field.label} <span className={styles.optional}>Optional</span></label>
        <p id={`${field.key}-help`} className={styles.help}>Describe this in your own words, up to {field.limit} characters.{field.key === "height" ? " Include a unit if useful." : ""}</p>
        {field.limit > 100 ? <textarea id={`profile-${field.key}`} value={typeof current === "string" ? current : ""} onChange={(event) => changeDetail(field.key, event.target.value)} maxLength={field.limit} disabled={disabled} rows={3} className={styles.textarea} aria-invalid={Boolean(errors?.[field.key])} aria-describedby={`${field.key}-help profile-${field.key}-error`} /> : <Input id={`profile-${field.key}`} value={typeof current === "string" ? current : ""} onChange={(event) => changeDetail(field.key, event.target.value)} maxLength={field.limit} disabled={disabled} autoComplete="off" aria-invalid={Boolean(errors?.[field.key])} aria-describedby={`${field.key}-help profile-${field.key}-error`} />}
      </>}
      <DetailVisibility fieldKey={field.key} label={field.label} sharedFields={value.sharedFields} disabled={disabled} onChange={(sharedFields) => onChange({ ...value, sharedFields })} />
      <DetailDiscovery fieldKey={field.key} label={field.label} value={current} shared={value.sharedFields.includes(field.key)} discoverable={value.discoverable} discoveryFields={value.discoveryFields} disabled={disabled} onChange={(discoveryFields) => onChange({ ...value, discoveryFields })} />
      <p id={`profile-${field.key}-error`} className={styles.error}>{errors?.[field.key]}</p>
    </div>;
  }

  return <>
    {errors?.details ? <p role="alert" className={styles.error}>{errors.details}</p> : null}
    <details ref={identitySection} className={styles.disclosure}>
      <summary>Identity and appearance</summary>
      <div className={styles.disclosureContent}><p className={styles.help}>These details describe you. They are never inferred from who you want to meet, your interests or your photos.</p>{PROFILE_DETAILS.filter((field) => field.section === "identity").map(optionalField)}</div>
    </details>
    <details ref={intimateSection} className={styles.disclosure}>
      <summary>Intimate details</summary>
      <div className={styles.disclosureContent}><p className={styles.help}>Entirely optional, for any gender. Leave anything blank and choose its visibility independently.</p>{PROFILE_DETAILS.filter((field) => field.section === "intimate").map(optionalField)}</div>
    </details>
    <details ref={interestsSection} className={styles.disclosure}>
      <summary>Interests and roles</summary>
      <div className={styles.disclosureContent}>
        <p className={styles.help}>Select interests that describe you. An interest, its role and experience choices are shown together when you share it. Enjoying an interest never signs you up to guide someone.</p>
        {INTEREST_CATALOG.map((catalogueInterest) => {
          const interest = value.interests.find((item) => item.interestId === catalogueInterest.id);
          return <div key={catalogueInterest.id} className={styles.interestCard}>
            <label className={styles.checkboxLabel}><input id={`interest-${catalogueInterest.id}`} type="checkbox" checked={Boolean(interest)} disabled={disabled} onChange={() => onChange({ ...value, interests: interest ? value.interests.filter((item) => item.interestId !== catalogueInterest.id) : [...value.interests, { interestId: catalogueInterest.id, role: null, experience: null, guide: false, shared: false, discovery: false }] })} /><span className={styles.interestHeading}>{catalogueInterest.label}</span></label>
            {interest ? <>
              <div className={styles.interestFields}>
                {catalogueInterest.roles.length ? <div><label htmlFor={`interest-${catalogueInterest.id}-role`} className={styles.fieldLabel}>Role for {catalogueInterest.label}</label><select id={`interest-${catalogueInterest.id}-role`} value={interest.role ?? ""} disabled={disabled} className={styles.select} onChange={(event) => changeInterest(interest.interestId, { role: event.target.value ? event.target.value as ProfileInterest["role"] : null })}><option value="">No role specified</option>{catalogueInterest.roles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}</select></div> : null}
                <div><label htmlFor={`interest-${catalogueInterest.id}-experience`} className={styles.fieldLabel}>Experience with {catalogueInterest.label}</label><select id={`interest-${catalogueInterest.id}-experience`} value={interest.experience ?? ""} disabled={disabled} className={styles.select} onChange={(event) => changeInterest(interest.interestId, { experience: event.target.value ? event.target.value as ProfileInterest["experience"] : null })}><option value="">No experience specified</option>{INTEREST_EXPERIENCES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
              </div>
              <label className={`${styles.checkboxLabel} mt-4`}><input id={`interest-${catalogueInterest.id}-guide`} type="checkbox" checked={interest.guide} disabled={disabled} onChange={(event) => changeInterest(interest.interestId, { guide: event.target.checked })} aria-label={`Happy to guide someone new: ${catalogueInterest.label}`} /><span>Happy to guide someone new</span></label>
              <div className={styles.visibility}><label htmlFor={`visibility-interest-${catalogueInterest.id}`}>Visibility for {catalogueInterest.label}</label><select id={`visibility-interest-${catalogueInterest.id}`} value={interest.shared ? "member_profile" : "only_me"} disabled={disabled} className={styles.select} onChange={(event) => changeInterest(interest.interestId, { shared: event.target.value === "member_profile" })}><option value="only_me">Only me</option><option value="member_profile">Show on my member profile</option></select></div>
              {value.discoverable && interest.shared ? <div className={styles.discoveryConsent}><label className={styles.checkboxLabel}><input id={`discovery-interest-${catalogueInterest.id}`} type="checkbox" checked={interest.discovery} disabled={disabled} aria-label={`Let members find me by this: ${catalogueInterest.label}`} onChange={(event) => changeInterest(interest.interestId, { discovery: event.target.checked })} /><span>Let members find me by this</span></label><p className={styles.help}>Allow this interest and its role, experience and guidance choices to be used together in Discover filters and ranking.</p></div> : null}
            </> : null}
          </div>;
        })}
        {errors?.interests ? <p role="alert" className={styles.error}>{errors.interests}</p> : null}
      </div>
    </details>
  </>;
}
