"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MemberAvatar } from "@/components/member/member-avatar";
import { ProtectedPhotoAvatar } from "@/components/photos/protected-photo-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DISCOVERY_FIELD_KEYS, INTEREST_CATALOG, INTEREST_EXPERIENCES, PROFILE_DETAILS, type DiscoveryFieldKey } from "@/lib/profiles/catalog";
import { discoveryCriterionLabel, suggestDiscoveryInterests, type DiscoveryCriterion, type DiscoveryPriority, type DiscoveryResults, type DiscoverySearch as SearchInput } from "@/lib/discovery/validation";
import profileStyles from "@/components/profiles/profile.module.css";
import styles from "./discovery.module.css";

type InterestCriterion = Extract<DiscoveryCriterion, { kind: "interest" }>;
const priorityLabels = { required: "Must match", preferred: "Nice to have" } as const;
async function fetchPage(input: SearchInput, signal: AbortSignal) {
  const response = await fetch("/api/discover", {
    method: "POST", credentials: "same-origin", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  return { ok: response.ok, status: response.status, data: await response.json() };
}

function Priority({ id, label, value, disabled, onChange }: { id: string; label: string; value: DiscoveryPriority; disabled: boolean; onChange: (value: DiscoveryPriority) => void }) {
  return <div className={styles.priority}>
    <label htmlFor={`${id}-priority`}>How important?</label>
    <select id={`${id}-priority`} aria-label={`How important is ${label}?`} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as DiscoveryPriority)} className={profileStyles.select}>
      <option value="required">Must match</option><option value="preferred">Nice to have</option>
    </select>
  </div>;
}

export function DiscoverySearch() {
  const [criteria, setCriteria] = useState<DiscoveryCriterion[]>([]);
  const [searched, setSearched] = useState<DiscoveryCriterion[]>([]);
  const [results, setResults] = useState<DiscoveryResults | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [interestTerm, setInterestTerm] = useState("");
  const request = useRef<AbortController | null>(null);
  const intimateSection = useRef<HTMLDetailsElement>(null);

  const receive = useCallback((response: Awaited<ReturnType<typeof fetchPage>>, controller: AbortController) => {
    if (controller.signal.aborted) return;
    if (!response.ok) {
      setAccessDenied(response.status === 401);
      setError(response.data.error ?? "We couldn't load Discover. Please try again.");
    } else setResults(response.data as DiscoveryResults);
    setPending(false);
  }, []);
  const failed = useCallback((controller: AbortController) => {
    if (!controller.signal.aborted) {
      setError("We couldn't load Discover. Check your connection and try again.");
      setPending(false);
    }
  }, []);

  function search(input: SearchInput) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError(null);
    setAccessDenied(false);
    setResults(null);
    setSearched(input.criteria);
    void fetchPage(input, controller.signal).then((response) => receive(response, controller)).catch(() => failed(controller));
  }

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    void fetchPage({ criteria: [], page: 1 }, controller.signal).then((response) => receive(response, controller)).catch(() => failed(controller));
    return () => { controller.abort(); request.current?.abort(); };
  }, [receive, failed]);

  function changeField(field: DiscoveryFieldKey, value: string) {
    setCriteria((current) => {
      const previous = current.find((entry) => entry.kind === "field" && entry.field === field);
      const others = current.filter((entry) => entry.kind !== "field" || entry.field !== field);
      return value ? [...others, { kind: "field", field, value, priority: previous?.priority ?? "required" }] : others;
    });
  }
  function changePriority(criterion: DiscoveryCriterion, priority: DiscoveryPriority) {
    setCriteria((current) => current.map((entry) => entry === criterion ? { ...entry, priority } : entry));
  }
  function addInterest(interestId: InterestCriterion["interestId"]) {
    setCriteria((current) => current.some((entry) => entry.kind === "interest" && entry.interestId === interestId) ? current :
      [...current, { kind: "interest", interestId, role: null, experience: null, guide: null, priority: "required" }]);
    if ((interestId === "watersports" || interestId === "bdsm") && intimateSection.current) intimateSection.current.open = true;
  }
  function changeInterest(criterion: InterestCriterion, update: Partial<InterestCriterion>) {
    setCriteria((current) => current.map((entry) => entry === criterion ? { ...criterion, ...update } : entry));
  }
  function fieldControl(key: DiscoveryFieldKey) {
    const field = PROFILE_DETAILS.find((entry) => entry.key === key)!;
    const criterion = criteria.find((entry): entry is Extract<DiscoveryCriterion, { kind: "field" }> => entry.kind === "field" && entry.field === key);
    const id = `discover-${key}`;
    return <div key={key} className={styles.filter}>
      <div className={profileStyles.field}>
        <label htmlFor={id} className={profileStyles.fieldLabel}>{field.label}{field.kind === "text" ? " (exact wording)" : ""}</label>
        {field.kind === "text" ? <Input id={id} value={criterion?.value ?? ""} maxLength={field.limit} autoComplete="off" onChange={(event) => changeField(key, event.target.value)} aria-describedby="exact-wording-help" /> :
          <select id={id} value={criterion?.value ?? ""} onChange={(event) => changeField(key, event.target.value)} className={profileStyles.select}>
            <option value="">Any</option>{field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>}
      </div>
      <Priority id={id} label={field.label} value={criterion?.priority ?? "required"} disabled={!criterion} onChange={(priority) => criterion && changePriority(criterion, priority)} />
    </div>;
  }
  function interestControl(interest: typeof INTEREST_CATALOG[number]) {
    const criterion = criteria.find((entry): entry is InterestCriterion => entry.kind === "interest" && entry.interestId === interest.id);
    const id = `discover-interest-${interest.id}`;
    return <div key={interest.id} className={styles.interest}>
      <label className={profileStyles.checkboxLabel}><input id={id} type="checkbox" checked={Boolean(criterion)} onChange={(event) => event.target.checked ? addInterest(interest.id) : setCriteria((current) => current.filter((entry) => entry !== criterion))} /><span className={profileStyles.fieldLabel}>{interest.label}</span></label>
      {criterion ? <>
        <div className={styles.interestFields}>
          {interest.roles.length ? <div><label htmlFor={`${id}-role`} className={profileStyles.fieldLabel}>Other member&apos;s role in {interest.label}</label><select id={`${id}-role`} value={criterion.role ?? ""} onChange={(event) => changeInterest(criterion, { role: (event.target.value || null) as InterestCriterion["role"] })} className={profileStyles.select}><option value="">Any role</option>{interest.roles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}</select></div> : null}
          <div><label htmlFor={`${id}-experience`} className={profileStyles.fieldLabel}>Their experience with {interest.label}</label><select id={`${id}-experience`} value={criterion.experience ?? ""} onChange={(event) => changeInterest(criterion, { experience: (event.target.value || null) as InterestCriterion["experience"] })} className={profileStyles.select}><option value="">Any experience</option>{INTEREST_EXPERIENCES.map((experience) => <option key={experience.value} value={experience.value}>{experience.label}</option>)}</select></div>
          <div><label htmlFor={`${id}-guide`} className={profileStyles.fieldLabel}>Guidance for {interest.label}</label><select id={`${id}-guide`} value={criterion.guide === null ? "" : String(criterion.guide)} onChange={(event) => changeInterest(criterion, { guide: event.target.value === "" ? null : event.target.value === "true" })} className={profileStyles.select}><option value="">Any</option><option value="true">Happy to guide someone new</option><option value="false">Not volunteering to guide</option></select></div>
          <Priority id={id} label={interest.label} value={criterion.priority} disabled={false} onChange={(priority) => changePriority(criterion, priority)} />
        </div>
        {interest.id === "watersports" ? <p className={`${profileStyles.help} mt-3`}>Giving includes Giving or Both; Receiving includes Receiving or Both. All choices must match this same interest.</p> : null}
      </> : null}
    </div>;
  }

  const dirty = JSON.stringify(criteria) !== JSON.stringify(searched);
  const suggestions = suggestDiscoveryInterests(interestTerm);
  return <>
    <h1 className={profileStyles.pageHeading}>Discover</h1>
    <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground">Find people through the details and interests they choose to be found by. You can browse without appearing here yourself.</p>
    <p className="mt-2 text-sm leading-7"><Link href="/profile/edit" prefetch={false} className={profileStyles.quietLink}>Manage your Discover choices</Link><span className="mx-2 text-muted-foreground" aria-hidden="true">·</span><Link href="/browse/invitations" prefetch={false} className={profileStyles.quietLink}>Browse invitations</Link></p>
    <section aria-labelledby="discover-filters-heading" className={`${profileStyles.paper} ${styles.searchPaper}`}>
      <h2 id="discover-filters-heading" className={profileStyles.sectionHeading}>Who would you like to meet?</h2>
      <p className={`${profileStyles.help} mt-3`}>Must match narrows your results. Nice to have puts matching people first. Only details someone has allowed for Discover can match. Your search isn&apos;t saved.</p>
      <p id="exact-wording-help" className={`${profileStyles.help} mt-2`}>Text filters match exact wording, ignoring surrounding spaces and letter case. They do not search introductions or self-descriptions.</p>
      <form method="post" action="/api/discover" autoComplete="off" onSubmit={(event) => { event.preventDefault(); void search({ criteria, page: 1 }); }} className={styles.form}>
        <fieldset className={styles.fieldset}><legend className={profileStyles.legend}>Getting to know someone</legend>
          <div className={styles.filters}>{fieldControl("hereFor")}{fieldControl("howToStart")}</div>
          <div className="mt-5 space-y-4">{INTEREST_CATALOG.filter((interest) => interest.id === "social_meetups" || interest.id === "role_play").map(interestControl)}</div>
        </fieldset>
        <details className={profileStyles.disclosure}><summary>Identity and appearance filters</summary><div className={styles.filters}>{DISCOVERY_FIELD_KEYS.filter((key) => !["hereFor", "howToStart", "penisGirth"].includes(key)).map(fieldControl)}</div></details>
        <div className={profileStyles.field}>
          <label htmlFor="discover-interest-alias" className={profileStyles.fieldLabel}>Find an interest</label>
          <Input id="discover-interest-alias" value={interestTerm} onChange={(event) => setInterestTerm(event.target.value)} maxLength={80} autoComplete="off" aria-describedby="interest-alias-help" />
          <p id="interest-alias-help" className={profileStyles.help}>Suggestions come from our interest catalogue, including alternative names.</p>
          {interestTerm.trim() ? <div aria-live="polite">{suggestions.length ? <ul className="flex flex-wrap gap-2" aria-label="Interest suggestions">{suggestions.map((interest) => <li key={interest.id}><Button type="button" variant="outline" onClick={() => { addInterest(interest.id); setInterestTerm(""); }}>Add {interest.label}</Button></li>)}</ul> : <p className={profileStyles.help}>No catalogue suggestions. You can choose an interest from the sections above and below.</p>}</div> : null}
        </div>
        <details ref={intimateSection} className={profileStyles.disclosure}><summary>Intimate filters</summary><div className={profileStyles.disclosureContent}>
          <p className={profileStyles.help}>Optional. These choices describe the other member. Only their explicitly searchable details can match.</p>
          {fieldControl("penisGirth")}{INTEREST_CATALOG.filter((interest) => interest.id === "bdsm" || interest.id === "watersports").map(interestControl)}
        </div></details>
        <div className={styles.actions}><Button type="submit" disabled={pending}>Search people</Button><Button type="button" variant="outline" disabled={pending} onClick={() => { setCriteria([]); setInterestTerm(""); void search({ criteria: [], page: 1 }); }}>Clear filters</Button></div>
        {dirty ? <p className={profileStyles.help}>Filters changed. Search people to update your results.</p> : null}
      </form>
      <noscript><p className="mt-4">Enable JavaScript to search privately using this form.</p></noscript>
    </section>
    <section className={styles.results} aria-labelledby="discover-results-heading" aria-busy={pending}>
      <div className={styles.resultHeading}><h2 id="discover-results-heading" className={profileStyles.sectionHeading}>People</h2><Button type="button" variant="outline" disabled={pending} onClick={() => void search({ criteria: searched, page: results?.page ?? 1 })}>Refresh results</Button></div>
      {searched.length ? <ul className={styles.activeFilters} aria-label="Active search filters">{searched.map((criterion, index) => <li key={index}>
        <span>{discoveryCriterionLabel(criterion)} <strong>{priorityLabels[criterion.priority]}</strong></span>
        <button type="button" disabled={pending} aria-label={`Remove ${discoveryCriterionLabel(criterion)}`} onClick={() => { const next = searched.filter((_, position) => position !== index); setCriteria(next); void search({ criteria: next, page: 1 }); }}>Remove</button>
      </li>)}</ul> : null}
      <div aria-live="polite" aria-atomic="true">{pending ? <p role="status" className="mt-6 text-sm text-muted-foreground">Finding people…</p> : error ? <p role="alert" className={`${profileStyles.error} mt-6`}>{error}</p> : results && !results.members.length ? <p className={styles.empty}>{searched.length ? "No people match these filters right now. Remove a filter or change what must match to try again." : "No one is listed in Discover right now. Try again later."}</p> : null}</div>
      {accessDenied ? <Link href="/dashboard" prefetch={false} className={`${profileStyles.quietLink} mt-4 inline-block`}>Return to dashboard</Link> : null}
      {results?.members.length ? <ul className={styles.cards} aria-label="Discover results">{results.members.map((member) => <li key={member.id} className={styles.card}>
        <div className={styles.identity}>{member.avatarUrl ? <ProtectedPhotoAvatar key={member.avatarUrl} username={member.username} src={member.avatarUrl} size="large" /> : <MemberAvatar username={member.username} size="large" />}<h3 className={styles.username}>{member.username}</h3></div>
        <Link href={`/members/${member.id}`} prefetch={false} className={profileStyles.quietLink} aria-label={`View profile of ${member.username}`}>View profile</Link>
      </li>)}</ul> : null}
      {results && (results.page > 1 || results.hasMore) ? <nav aria-label="Discover result pages" className={styles.actions}>
        <Button type="button" variant="outline" disabled={pending || results.page === 1} onClick={() => void search({ criteria: searched, page: results.page - 1 })}>Previous page</Button>
        <span className="text-sm">Page {results.page}</span>
        <Button type="button" variant="outline" disabled={pending || !results.hasMore} onClick={() => void search({ criteria: searched, page: results.page + 1 })}>Next page</Button>
      </nav> : null}
    </section>
  </>;
}
