"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { makeMainPhoto, savePhotoAudience } from "@/app/(member)/profile/photos/actions";
import { Button } from "@/components/ui/button";
import { PHOTO_AUDIENCE_OPTIONS, type PhotoAudience } from "@/lib/photos/validation";
import { PhotoLink } from "./photo-link";
import styles from "./photos.module.css";

function AudienceEditor({ id, audience, usernames, label }: { id: string; audience: PhotoAudience; usernames: string[]; label: string }) {
  const [chosenAudience, setChosenAudience] = useState(audience);
  const [selected, setSelected] = useState(usernames);
  const [username, setUsername] = useState("");
  const [localError, setLocalError] = useState("");
  const [state, action, pending] = useActionState(savePhotoAudience.bind(null, id), {});

  function addMember() {
    const candidate = username.trim();
    if (!candidate) { setLocalError("Enter the member's exact username."); return; }
    if (selected.some((name) => name.toLowerCase() === candidate.toLowerCase())) {
      setLocalError("That username is already on your list.");
      return;
    }
    setSelected([...selected, candidate]);
    setUsername("");
    setLocalError("");
  }

  return (
    <form action={action} className={styles.audienceForm} aria-label={`Audience for ${label}`} aria-busy={pending}>
      <fieldset disabled={pending} className={styles.formGroup} aria-label={`Audience settings for ${label}`}>
        <label htmlFor={`audience-${id}`} className={styles.label}>Who can see this photo?</label>
        <select id={`audience-${id}`} name="audience" value={chosenAudience} className={styles.select} aria-describedby={`outcome-${id}`} onChange={(event) => {
          const value = event.target.value as PhotoAudience;
          setChosenAudience(value);
          if (value !== "selected_members") { setSelected([]); setUsername(""); setLocalError(""); }
        }}>
          {PHOTO_AUDIENCE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        {chosenAudience === "selected_members" ? (
          <div className={styles.grantEditor}>
            <p className={styles.help}>Add an exact username, then save to confirm access. No account details are shared.</p>
            {selected.length ? <ul aria-label="Selected members" className={styles.grantList}>{selected.map((name) => (
              <li key={name} className={styles.grantItem}>
                <span>{name}</span><input type="hidden" name="usernames" value={name} />
                <Button type="button" variant="ghost" className="h-11 px-2" aria-label={`Remove ${name} from ${label}`} onClick={() => setSelected(selected.filter((item) => item !== name))}>Remove</Button>
              </li>
            ))}</ul> : <p className={`${styles.help} mt-3`}>No members selected.</p>}
            <div className={styles.addMember}>
              <div className={styles.addMemberField}>
                <label htmlFor={`member-${id}`} className={styles.label}>Exact username</label>
                <input id={`member-${id}`} value={username} onChange={(event) => { setUsername(event.target.value); setLocalError(""); }} maxLength={24} autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} className={styles.usernameInput} aria-describedby={localError ? `member-error-${id}` : undefined} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addMember(); } }} />
              </div>
              <Button type="button" variant="outline" className="h-11 px-3" onClick={addMember}>Add member</Button>
            </div>
            {localError ? <p id={`member-error-${id}`} role="alert" className={`${styles.feedback} ${styles.error}`}>{localError}</p> : null}
          </div>
        ) : null}
        <p id={`outcome-${id}`} className={styles.outcome}>
          {chosenAudience === "only_me" ? "Only you can see this photo." : chosenAudience === "all_verified_members" ? "You and all members who currently pass the member-area eligibility checks can see this photo." : selected.length ? `You and the ${selected.length} member${selected.length === 1 ? "" : "s"} you selected can see this photo.` : "Only you can see this photo until you select a member."}
          {" "}Changes apply when you choose Save audience.
        </p>
        <div className={styles.actions}><Button type="submit" className="h-11 px-4" aria-label={`Save audience for ${label}`}>{pending ? "Saving…" : "Save audience"}</Button></div>
      </fieldset>
      <div aria-live="polite">
        {state.errors ? <p role="alert" className={`${styles.feedback} ${styles.error}`}>{state.errors.audience || state.errors.usernames || state.errors.form}</p> : null}
        {state.message ? <p role="status" className={styles.feedback}>{state.message}</p> : null}
      </div>
    </form>
  );
}

function MakeMainPhoto({ id, label }: { id: string; label: string }) {
  const [state, action, pending] = useActionState(makeMainPhoto.bind(null, id), {});
  return <form action={action} aria-busy={pending}>
    <Button type="submit" variant="outline" className="h-11 px-3" disabled={pending} aria-label={`Make ${label} your main photo`}>{pending ? "Saving…" : "Make main photo"}</Button>
    {state.errors?.form ? <p role="alert" className={`${styles.feedback} ${styles.error}`}>{state.errors.form}</p> : null}
  </form>;
}

export function PhotoControls({ id, audience, isMain, usernames, label }: { id: string; audience: PhotoAudience; isMain: boolean; usernames: string[]; label: string }) {
  return <>
    <AudienceEditor id={id} audience={audience} usernames={usernames} label={label} />
    <div className={styles.secondaryActions}>
      {!isMain ? <MakeMainPhoto id={id} label={label} /> : null}
      <Link href={`/profile/photos/${id}/delete`} prefetch={false} className={styles.link} aria-label={`Delete ${label}`}>Delete photo</Link>
    </div>
    {audience !== "only_me" ? <PhotoLink id={id} label={label} /> : null}
  </>;
}
