import "dotenv/config";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import test from "node:test";
import { createAppAuth } from "../../lib/auth-options";
import { getPrisma } from "../../lib/prisma";
import { assertDisposableDatabaseUrl } from "../../scripts/disposable-db.mjs";

const origin = "http://localhost:3000";
const googleClientId = "test-google-client";

type AuthBody = { code?: string; user?: { id: string } } | null;

test("Better Auth integration: email codes, private identities, sessions and verified Google linking", async (suite) => {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL);

  const prisma = getPrisma();
  const suffix = randomUUID().replaceAll("-", "");
  const emails = new Set<string>();
  const ips = new Set<string>();
  const codes = new Map<string, string>();
  const deliveryFailures = new Set<string>();
  const deliveries = new Map<string, number>();
  const rateKeys = new Set<string>();
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = `test-key-${suffix}`;
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  const originalFetch = globalThis.fetch;
  let jwksRequests = 0;

  // Only Google's public signing-key response is mocked. The built-in provider
  // still verifies JWT signatures/issuer/audience/expiry and links real DB rows.
  globalThis.fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === "https://www.googleapis.com/oauth2/v3/certs") {
      jwksRequests += 1;
      return Response.json({ keys: [jwk] });
    }
    throw new Error("Unexpected outbound network request in isolated auth integration tests.");
  };

  const auth = createAppAuth({
    prisma,
    environment: {
      baseURL: origin,
      secret: randomBytes(32).toString("base64url"),
      googleClientId,
      googleClientSecret: "test-google-secret",
      railway: true,
    },
    async sendCode(email, code) {
      if (deliveryFailures.has(email)) throw new Error("Injected delivery failure.");
      codes.set(email, code);
      deliveries.set(email, (deliveries.get(email) ?? 0) + 1);
    },
  });

  function address(label: string) {
    const email = `auth-test-${suffix}-${label}@example.test`;
    emails.add(email);
    return email;
  }

  function ip() {
    let value: string;
    do {
      const bytes = randomBytes(3);
      value = `198.${18 + bytes[0] % 2}.${bytes[1]}.${bytes[2]}`;
    } while (ips.has(value));
    ips.add(value);
    return value;
  }

  async function request(path: string, body?: object, requestIp = ip(), cookie?: string) {
    rateKeys.add(`${requestIp}|${path}`);
    const response = await auth.handler(new Request(`${origin}/api/auth${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        origin,
        "content-type": "application/json",
        "x-real-ip": requestIp,
        ...(cookie ? { cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }));
    const data = await response.json() as AuthBody;
    return { response, data };
  }

  async function issue(email: string, requestIp = ip()) {
    const result = await request("/email-otp/send-verification-otp", { email, type: "sign-in" }, requestIp);
    assert.equal(result.response.status, 200, "Issuing a test sign-in code should succeed.");
    assert.ok(/^\d{6}$/.test(codes.get(email) ?? ""), "Exactly six digits should be delivered in memory.");
    return requestIp;
  }

  async function emailSignIn(email: string, otp = codes.get(email), requestIp = ip()) {
    assert.ok(otp, "The test must issue a code before signing in.");
    return request("/sign-in/email-otp", { email, otp }, requestIp);
  }

  function googleToken(email: string, verified = true, subject = email) {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid })).toString("base64url");
    const claims = Buffer.from(JSON.stringify({
      iss: "https://accounts.google.com",
      aud: googleClientId,
      sub: `google-${subject}`,
      email,
      email_verified: verified,
      name: "Private Google Test Name",
      picture: "https://example.test/private-google-photo.png",
      iat: now,
      exp: now + 300,
    })).toString("base64url");
    const input = `${header}.${claims}`;
    return `${input}.${sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url")}`;
  }

  async function googleSignIn(email: string, verified = true) {
    return request("/sign-in/social", {
      provider: "google",
      idToken: { token: googleToken(email, verified) },
      callbackURL: "/dashboard",
    });
  }

  async function addProfile(userId: string, label: string) {
    const username = `${label}_${suffix.slice(0, 10)}`;
    return prisma.memberProfile.create({
      data: { userId, username, usernameKey: username.toLowerCase() },
      select: { id: true, username: true },
    });
  }

  try {
    await suite.test("email OTP is hashed, expires after five minutes, establishes a server session, and is one-time", async () => {
      const email = address("session");
      await issue(email);
      const code = codes.get(email)!;
      const stored = await prisma.verification.findFirst({ where: { identifier: `sign-in-otp-${email}` } });
      assert.ok(stored);
      assert.equal(stored.value.includes(code), false, "The database must not contain the plaintext code.");
      const lifetime = stored.expiresAt.getTime() - Date.now();
      assert.ok(lifetime > 290_000 && lifetime <= 300_000, "Code expiry should be five minutes.");

      const result = await emailSignIn(email);
      assert.equal(result.response.status, 200);
      assert.ok(result.data?.user?.id);
      const cookies = result.response.headers.getSetCookie();
      assert.ok(cookies.some((value) => value.includes("session_token=") && /httponly/i.test(value)));
      const cookie = cookies.map((value) => value.split(";")[0]).join("; ");
      const session = await request("/get-session", undefined, ip(), cookie);
      assert.equal(session.response.status, 200);
      assert.equal(session.data?.user?.id, result.data.user.id);

      const replay = await emailSignIn(email, code);
      assert.equal(replay.response.status, 400);
      assert.equal(replay.data?.code, "INVALID_OTP");

      const signedOut = await request("/sign-out", {}, ip(), cookie);
      assert.equal(signedOut.response.status, 200);
      const endedSession = await request("/get-session", undefined, ip(), cookie);
      assert.equal(endedSession.data, null);
    });

    await suite.test("invalid codes exhaust three attempts and the correct code cannot bypass the lockout", async () => {
      const email = address("attempts");
      await issue(email);
      const code = codes.get(email)!;
      const wrong = code === "000000" ? "111111" : "000000";
      const requestIp = ip();
      for (let attempt = 0; attempt < 3; attempt++) {
        const result = await emailSignIn(email, wrong, requestIp);
        assert.equal(result.response.status, 400);
        assert.equal(result.data?.code, "INVALID_OTP");
      }
      const exhausted = await emailSignIn(email, code, requestIp);
      assert.equal(exhausted.response.status, 403);
      assert.equal(exhausted.data?.code, "TOO_MANY_ATTEMPTS");
      assert.equal(await prisma.user.count({ where: { email } }), 0);
    });

    await suite.test("expired codes cannot sign in or create an account", async () => {
      const email = address("expired");
      await issue(email);
      await prisma.verification.updateMany({
        where: { identifier: `sign-in-otp-${email}` },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      const result = await emailSignIn(email);
      assert.equal(result.response.status, 400);
      assert.ok(["OTP_EXPIRED", "INVALID_OTP"].includes(result.data?.code ?? ""));
      assert.equal(await prisma.user.count({ where: { email } }), 0);
    });

    await suite.test("concurrent submissions can consume a code only once", async () => {
      const email = address("concurrent");
      await issue(email);
      const results = await Promise.all([emailSignIn(email), emailSignIn(email)]);
      assert.equal(results.filter(({ response }) => response.status === 200).length, 1);
      assert.equal(results.filter(({ response }) => response.status === 400).length, 1);
      assert.equal(await prisma.user.count({ where: { email } }), 1);
    });

    await suite.test("send/resend cooldown returns 429 and does not deliver another message", async () => {
      const email = address("cooldown");
      const requestIp = await issue(email);
      const duplicate = await request("/email-otp/send-verification-otp", { email, type: "sign-in" }, requestIp);
      assert.equal(duplicate.response.status, 429);
      assert.ok(Number(duplicate.response.headers.get("x-retry-after")) > 0);
      assert.equal(deliveries.get(email), 1);
    });

    await suite.test("delivery failures produce an error without creating an account", async () => {
      const email = address("delivery-failure");
      deliveryFailures.add(email);
      const result = await request("/email-otp/send-verification-otp", { email, type: "sign-in" });
      assert.equal(result.response.status, 503);
      assert.equal(result.data?.code, "EMAIL_DELIVERY_FAILED");
      assert.equal(codes.has(email), false);
      assert.equal(await prisma.user.count({ where: { email } }), 0);
    });

    await suite.test("verified email OTP then Google reaches the same user and chosen profile", async () => {
      const email = address("email-first");
      await issue(email);
      const first = await emailSignIn(email);
      assert.equal(first.response.status, 200);
      const firstId = first.data?.user?.id;
      assert.ok(firstId);
      const profile = await addProfile(firstId, "CodeFirst");

      const second = await googleSignIn(email);
      assert.equal(second.response.status, 200);
      assert.equal(second.data?.user?.id, firstId);
      assert.equal(await prisma.user.count({ where: { email } }), 1);
      assert.equal(await prisma.memberProfile.count({ where: { userId: firstId } }), 1);
      assert.equal((await prisma.memberProfile.findUnique({ where: { userId: firstId } }))?.id, profile.id);
      assert.equal(await prisma.account.count({ where: { userId: firstId, providerId: "google" } }), 1);
      const privateUser = await prisma.user.findUnique({ where: { id: firstId } });
      assert.equal(privateUser?.role, "user", "Email/Google linking must retain ordinary platform access.");
      assert.equal(privateUser?.name, "");
      assert.equal(privateUser?.image, null);
    });

    await suite.test("verified Google then email OTP reaches the same user and chosen profile", async () => {
      const email = address("google-first");
      const first = await googleSignIn(email);
      assert.equal(first.response.status, 200);
      const firstId = first.data?.user?.id;
      assert.ok(firstId);
      const profile = await addProfile(firstId, "GoogleFirst");
      await issue(email);
      const second = await emailSignIn(email);
      assert.equal(second.response.status, 200);
      assert.equal(second.data?.user?.id, firstId);
      assert.equal(await prisma.user.count({ where: { email } }), 1);
      assert.equal(await prisma.memberProfile.count({ where: { userId: firstId } }), 1);
      assert.equal((await prisma.memberProfile.findUnique({ where: { userId: firstId } }))?.id, profile.id);
      const privateUser = await prisma.user.findUnique({ where: { id: firstId } });
      assert.equal(privateUser?.role, "user", "A first Google registration must receive ordinary platform access.");
      assert.equal(privateUser?.name, "");
      assert.equal(privateUser?.image, null);
    });

    await suite.test("unverified Google email cannot link to an existing verified email account", async () => {
      const email = address("unverified-google");
      await issue(email);
      const first = await emailSignIn(email);
      assert.equal(first.response.status, 200);
      const userId = first.data?.user?.id;
      assert.ok(userId);
      const result = await googleSignIn(email, false);
      assert.equal(result.response.status, 401);
      assert.equal(await prisma.user.count({ where: { email } }), 1);
      assert.equal(await prisma.account.count({ where: { userId, providerId: "google" } }), 0);
    });

    await suite.test("verified Google cannot silently merge an existing unverified local email", async () => {
      const email = address("unverified-local");
      const userId = `unverified-test-${suffix}`;
      await prisma.user.create({ data: { id: userId, name: "", email, emailVerified: false } });
      const result = await googleSignIn(email, true);
      assert.equal(result.response.status, 401);
      assert.equal(await prisma.user.count({ where: { email } }), 1);
      assert.equal(await prisma.account.count({ where: { userId, providerId: "google" } }), 0);
      assert.equal((await prisma.user.findUnique({ where: { id: userId } }))?.emailVerified, false);
    });

    assert.ok(jwksRequests >= 4, "The built-in Google verifier must use the mocked signing keys.");
  } finally {
    globalThis.fetch = originalFetch;
    // Remove only this run's UUID fixture rows. User deletion cascades to its
    // accounts, sessions and profiles; other local member data is untouched.
    await prisma.user.deleteMany({ where: { email: { in: [...emails] } } });
    await prisma.verification.deleteMany({ where: { identifier: { contains: suffix } } });
    await prisma.rateLimit.deleteMany({ where: { key: { in: [...rateKeys] } } });
    codes.clear();
    await prisma.$disconnect();
  }
});
