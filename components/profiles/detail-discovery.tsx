"use client";

import { DISCOVERY_FIELD_KEYS, hasDetailValue, type DetailValue, type ProfileDetailKey } from "@/lib/profiles/catalog";
import styles from "./profile.module.css";

export function DetailDiscovery({ fieldKey, label, value, shared, discoverable, discoveryFields, disabled, onChange }: {
  fieldKey: ProfileDetailKey; label: string; value: DetailValue | undefined; shared: boolean; discoverable: boolean;
  discoveryFields: ProfileDetailKey[]; disabled?: boolean; onChange: (fields: ProfileDetailKey[]) => void;
}) {
  if (!discoverable || !shared || !hasDetailValue(value) || !DISCOVERY_FIELD_KEYS.some((key) => key === fieldKey)) return null;
  return <div className={styles.discoveryConsent}>
    <label className={styles.checkboxLabel}>
      <input id={`discovery-${fieldKey}`} type="checkbox" checked={discoveryFields.includes(fieldKey)} disabled={disabled} aria-label={`Let members find me by this: ${label}`} onChange={(event) => onChange(event.target.checked ? [...discoveryFields.filter((key) => key !== fieldKey), fieldKey] : discoveryFields.filter((key) => key !== fieldKey))} />
      <span>Let members find me by this</span>
    </label>
    <p className={styles.help}>Allow this shared detail to be used in Discover filters and ranking.</p>
  </div>;
}
