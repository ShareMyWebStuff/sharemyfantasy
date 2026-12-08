import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getPrisma } from "../../lib/prisma";
import { publicMemberSelect, usernameKey } from "../../lib/member-policy";

test("PostgreSQL enforces case-insensitive username uniqueness under concurrency and projects only public fields", async () => {
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(
    ["localhost", "127.0.0.1"].includes(databaseUrl.hostname) && databaseUrl.pathname === "/sharemyfantasy",
    "Integration tests only run against the local sharemyfantasy database.",
  );
  const prisma = getPrisma();
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const userIds = ["member-test-a-" + suffix, "member-test-b-" + suffix];
  const username = "River_" + suffix;

  try {
    await prisma.user.createMany({
      data: userIds.map((id) => ({ id, name: "Private Test Name", email: `${id}@example.test`, emailVerified: true, image: "https://example.test/private-photo.png" })),
    });

    const attempts = await Promise.allSettled(userIds.map((userId, index) => {
      const displayName = index === 0 ? username : username.toLowerCase();
      return prisma.memberProfile.create({ data: { userId, username: displayName, usernameKey: usernameKey(displayName) } });
    }));

    assert.equal(attempts.filter((result) => result.status === "fulfilled").length, 1);
    const rejected = attempts.find((result) => result.status === "rejected");
    assert.ok(rejected && rejected.status === "rejected");
    assert.equal(rejected.reason.code, "P2002");

    const publicProfile = await prisma.memberProfile.findUnique({ where: { usernameKey: usernameKey(username) }, select: publicMemberSelect });
    assert.ok(publicProfile);
    assert.deepEqual(Object.keys(publicProfile).sort(), ["id", "username"]);
    const winner = attempts.find((result) => result.status === "fulfilled");
    assert.ok(winner && winner.status === "fulfilled");
    assert.equal(publicProfile.username, winner.value.username);

    const losingUser = userIds.find((id) => id !== winner.value.userId)!;
    await assert.rejects(prisma.memberProfile.create({ data: { userId: losingUser, username: "Bad-" + suffix, usernameKey: "bad-" + suffix } }));
    await assert.rejects(prisma.memberProfile.create({ data: { userId: losingUser, username: "Valid_" + suffix, usernameKey: "wrong_" + suffix } }));
    // An unsuccessful collision does not prevent choosing a different name.
    const retry = await prisma.memberProfile.create({ data: { userId: losingUser, username: "Other_" + suffix, usernameKey: "other_" + suffix }, select: publicMemberSelect });
    assert.equal(retry.username, "Other_" + suffix);
  } finally {
    // Delete only the test's own rows; foreign keys cascade to its profiles.
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
