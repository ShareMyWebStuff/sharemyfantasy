import { randomUUID } from "node:crypto";
import { Client } from "pg";

const disposableName = /^sharemyfantasy_test_[a-f0-9]{32}$/;

function parseLocalDatabaseUrl(value) {
  let url;
  try { url = new URL(value ?? ""); } catch {
    throw new Error("A local PostgreSQL DATABASE_URL is required for disposable database checks.");
  }
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.hash ||
    [...url.searchParams].some(([key, parameter]) => key !== "schema" || parameter !== "public") ||
    url.searchParams.getAll("schema").length > 1
  ) {
    throw new Error("Disposable database checks require loopback PostgreSQL and only the optional schema=public URL parameter.");
  }
  return url;
}

export function assertDisposableDatabaseUrl(value) {
  const url = parseLocalDatabaseUrl(value);
  if (!disposableName.test(url.pathname.slice(1))) {
    throw new Error("Integration tests require a fresh sharemyfantasy_test_ database created by the disposable test runner.");
  }
  return url;
}

export function assertLocalDatabaseSource(value, environment = process.env) {
  if (environment.NODE_ENV === "production" || environment.RAILWAY_ENVIRONMENT_ID) {
    throw new Error("Disposable database checks are available only against local PostgreSQL.");
  }
  const url = parseLocalDatabaseUrl(value);
  if (url.pathname !== "/sharemyfantasy" && !disposableName.test(url.pathname.slice(1))) {
    throw new Error("Use the local sharemyfantasy database connection as the source for disposable database checks.");
  }
  return url;
}

/**
 * Create a separate database on local PostgreSQL. This never resets, migrates,
 * truncates or drops the developer database named in the source connection.
 * Keep the returned URL in memory and pass it only to child-process env vars.
 */
export async function createDisposableDatabase(sourceDatabaseUrl = process.env.DATABASE_URL) {
  const source = assertLocalDatabaseSource(sourceDatabaseUrl);
  const name = `sharemyfantasy_test_${randomUUID().replaceAll("-", "")}`;
  const testUrl = new URL(source);
  testUrl.pathname = `/${name}`;
  assertDisposableDatabaseUrl(testUrl.toString());

  const maintenanceUrl = new URL(source);
  maintenanceUrl.pathname = "/postgres";
  maintenanceUrl.search = "";
  const client = new Client({
    connectionString: maintenanceUrl.toString(),
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
  });
  let created = false;
  try {
    await client.connect();
    // Identifiers cannot be query parameters. The value is generated here,
    // restricted to this exact namespace, and never accepted from user input.
    await client.query(`CREATE DATABASE "${name}"`);
    created = true;
  } catch {
    throw new Error("Could not create a disposable local database. Start PostgreSQL with npm run db:up and use a local role with CREATE DATABASE permission.");
  } finally {
    await client.end().catch(() => {});
  }

  return {
    name,
    url: testUrl.toString(),
    async dispose() {
      // The closure records successful creation. A colliding/pre-existing DB
      // is never returned, adopted or dropped. Repeated disposal is harmless.
      if (!created) return;
      assertDisposableDatabaseUrl(testUrl.toString());
      if (testUrl.pathname !== `/${name}` || !disposableName.test(name)) {
        throw new Error("Refusing to remove an unowned database.");
      }
      const cleanup = new Client({
        connectionString: maintenanceUrl.toString(),
        connectionTimeoutMillis: 5_000,
        statement_timeout: 15_000,
      });
      try {
        await cleanup.connect();
        await cleanup.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        created = false;
      } catch {
        throw new Error("Could not remove this run's disposable database. The developer database was not changed.");
      } finally {
        await cleanup.end().catch(() => {});
      }
    },
  };
}
