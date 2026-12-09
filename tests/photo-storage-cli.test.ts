import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

function run(args: string[], changes: Record<string, string>) {
  return spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/check-photo-storage.ts", ...args], {
    cwd: process.cwd(), encoding: "utf8", timeout: 10_000,
    env: { ...process.env, ...changes },
  });
}

test("photo storage CLI starts under project module settings and explains its local-only scope", () => {
  const result = run(["--help"], {});
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /local development Garage only/);
  assert.match(result.stdout, /no database access/);
});

test("photo storage CLI refuses production and remote targets before object operations", () => {
  const targets: Record<string, string>[] = [
    { NODE_ENV: "production", AWS_ENDPOINT_URL_S3: "https://storage.example.invalid" },
    { NODE_ENV: "development", AWS_ENDPOINT_URL_S3: "https://storage.example.invalid" },
    { NODE_ENV: "development", AWS_ENDPOINT_URL_S3: "http://127.0.0.1:3900", RAILWAY_ENVIRONMENT_ID: "railway" },
  ];
  for (const changes of targets) {
    const result = run([], {
      AWS_REGION: "garage", BUCKET_NAME: "sharemyfantasy-photos", PHOTO_STORAGE_FORCE_PATH_STYLE: "true",
      AWS_ACCESS_KEY_ID: "synthetic-private-access", AWS_SECRET_ACCESS_KEY: "synthetic-private-secret", ...changes,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /refuses Railway, production, and remote storage/);
    assert.doesNotMatch(result.stderr + result.stdout, /synthetic-private-secret|synthetic-private-access|ENOTFOUND|TransformError/);
  }
});
