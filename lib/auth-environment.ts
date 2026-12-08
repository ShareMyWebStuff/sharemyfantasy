export type AuthEnvironment = {
  baseURL: string;
  secret: string;
  googleClientId?: string;
  googleClientSecret?: string;
  railway: boolean;
};

export function readAuthEnvironment(env: Readonly<Record<string, string | undefined>>): AuthEnvironment {
  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    throw new Error("Set BETTER_AUTH_SECRET to a random secret of at least 32 characters.");
  }
  if (!env.BETTER_AUTH_URL) throw new Error("BETTER_AUTH_URL is required.");
  const url = new URL(env.BETTER_AUTH_URL);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.username || url.password || url.search || url.hash ||
    url.pathname !== "/" ||
    (url.protocol !== "https:" && !(local && url.protocol === "http:"))
  ) {
    throw new Error("BETTER_AUTH_URL must be an HTTPS origin (HTTP is allowed on localhost).");
  }
  return {
    baseURL: url.origin,
    secret: env.BETTER_AUTH_SECRET,
    googleClientId: env.GOOGLE_CLIENT_ID || undefined,
    googleClientSecret: env.GOOGLE_CLIENT_SECRET || undefined,
    railway: Boolean(env.RAILWAY_ENVIRONMENT_ID),
  };
}
