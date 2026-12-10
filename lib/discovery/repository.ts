import "server-only";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { DISCOVERY_PAGE_SIZE, validateDiscoverySearch, type DiscoveryCriterion, type DiscoverySearch } from "./validation";

export type DiscoveryIdentity = { id: string; username: string };
export type DiscoveryPage = { members: DiscoveryIdentity[]; hasMore: boolean; page: number };

function criterionPredicate(criterion: DiscoveryCriterion): Prisma.Sql {
  if (criterion.kind === "interest") {
    const role = criterion.role === null ? Prisma.sql`true` : criterion.interestId === "watersports" && (criterion.role === "giving" || criterion.role === "receiving")
      ? Prisma.sql`i."role" IN (${criterion.role}, 'both')` : Prisma.sql`i."role" = ${criterion.role}`;
    const experience = criterion.experience === null ? Prisma.sql`true` : Prisma.sql`i."experience" = ${criterion.experience}`;
    const guide = criterion.guide === null ? Prisma.sql`true` : Prisma.sql`i."guide" = ${criterion.guide}`;
    return Prisma.sql`EXISTS (SELECT 1 FROM "profile_interest" i
      WHERE i."memberId" = p."id" AND i."interestId" = ${criterion.interestId}
        AND i."shared" = true AND i."discovery" = true AND ${role} AND ${experience} AND ${guide})`;
  }
  const permission = Prisma.sql`${criterion.field} = ANY(p."sharedFields") AND ${criterion.field} = ANY(p."discoveryFields")`;
  if (criterion.field === "hereFor") return Prisma.sql`(${permission} AND ${criterion.value} = ANY(p."hereFor"))`;
  if (criterion.field === "howToStart") return Prisma.sql`(${permission} AND ${criterion.value} = ANY(p."howToStart"))`;
  const value = ["gender", "identityDescriptors", "sexualOrientation"].includes(criterion.field)
    ? Prisma.sql`jsonb_typeof(d."value"->'choices') = 'array' AND d."value"->'choices' @> jsonb_build_array(${criterion.value}::text)`
    : Prisma.sql`jsonb_typeof(d."value") = 'string' AND lower(btrim(d."value"#>>'{}')) = lower(${criterion.value}::text)`;
  return Prisma.sql`(${permission} AND EXISTS (SELECT 1 FROM "profile_detail" d
    WHERE d."memberId" = p."id" AND d."field" = ${criterion.field} AND ${value}))`;
}

export function createDiscoveryRepository(prisma?: PrismaClient) {
  const database = () => prisma ?? getPrisma();
  async function searchMembers(viewerId: string, input: DiscoverySearch): Promise<DiscoveryPage> {
    const checked = validateDiscoverySearch(input);
    if (!checked.ok) throw new Error("Invalid discovery search.");
    if (typeof viewerId !== "string" || !viewerId.trim() || viewerId.length > 128 || /[\u0000-\u001f\u007f]/u.test(viewerId)) return { members: [], page: checked.value.page, hasMore: false };
    const { criteria, page } = checked.value;
    const required = criteria.filter((criterion) => criterion.priority === "required").map(criterionPredicate);
    const preferred = criteria.filter((criterion) => criterion.priority === "preferred").map((criterion) => Prisma.sql`CASE WHEN ${criterionPredicate(criterion)} THEN 1 ELSE 0 END`);
    const requirements = required.length ? Prisma.join(required.map((predicate) => Prisma.sql`(${predicate})`), " AND ") : Prisma.sql`true`;
    const score = preferred.length ? Prisma.join(preferred, " + ") : Prisma.sql`0`;
    try {
      // Consent is part of each predicate BEFORE ranking and pagination. Neither
      // hidden values nor private proof fields leave PostgreSQL in this result.
      const rows = await database().$queryRaw<DiscoveryIdentity[]>(Prisma.sql`
        SELECT ranked."id", ranked."username" FROM (
          SELECT p."id", p."username", p."usernameKey", (${score}) AS preference_score
          FROM "member_profile" p JOIN "user" owner_user ON owner_user."id" = p."userId"
          JOIN "age_verification" owner_age ON owner_age."userId" = owner_user."id"
          JOIN "member_profile" viewer ON viewer."id" = ${viewerId}
          JOIN "user" viewer_user ON viewer_user."id" = viewer."userId"
          JOIN "age_verification" viewer_age ON viewer_age."userId" = viewer_user."id"
          WHERE p."discoverable" = true AND p."id" <> viewer."id"
            AND owner_user."emailVerified" = true AND owner_user."banned" = false
            AND viewer_user."emailVerified" = true AND viewer_user."banned" = false
            AND viewer_age."status" = 'APPROVED' AND viewer_age."expiresAt" > CURRENT_TIMESTAMP
            AND viewer_age."environment" = 'sandbox' AND viewer_age."country" = 'GB'
            AND owner_age."status" = 'APPROVED' AND owner_age."expiresAt" > CURRENT_TIMESTAMP
            AND owner_age."workflowId" = viewer_age."workflowId" AND owner_age."policyVersion" = viewer_age."policyVersion"
            AND owner_age."environment" = viewer_age."environment" AND owner_age."country" = viewer_age."country"
            AND NOT EXISTS (SELECT 1 FROM "member_block" b WHERE
              (b."blockerMemberId" = p."id" AND b."blockedMemberId" = viewer."id")
              OR (b."blockerMemberId" = viewer."id" AND b."blockedMemberId" = p."id"))
            AND ${requirements}
        ) ranked
        ORDER BY preference_score DESC, ranked."usernameKey" COLLATE "C" ASC, ranked."id" ASC
        LIMIT ${DISCOVERY_PAGE_SIZE + 1} OFFSET ${(page - 1) * DISCOVERY_PAGE_SIZE}`);
      return { members: rows.slice(0, DISCOVERY_PAGE_SIZE), hasMore: rows.length > DISCOVERY_PAGE_SIZE, page };
    } catch {
      // Database failures must not put sensitive search parameters into errors.
      throw new Error("Discover is temporarily unavailable.");
    }
  }
  return { searchMembers };
}
