export type CountryPolicy = "GB" | "unsupported" | "unknown";

export function countryPolicy(value: string | null | undefined): CountryPolicy {
  if (!value) return "unknown";
  const country = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country) || ["XX", "ZZ"].includes(country)) return "unknown";
  if (country === "GB") return "GB";
  try {
    const regions = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
    return regions.of(country) ? "unsupported" : "unknown";
  } catch {
    return "unknown";
  }
}
