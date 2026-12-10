import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { validateProfile, type ProfileFields, type HereFor, type HowToStart } from "./validation";
import { validateProfileDetails, type ProfileDetailsFields } from "./details-validation";
import { hasDetailValue, type AdditionalDetails, type DetailValue, type NewDetailKey, type ProfileDetailKey, type ProfileInterest, type SharedProfileInterest } from "./catalog";

export type OwnProfile = Readonly<ProfileFields>;
export type OwnProfileDetails = Readonly<ProfileDetailsFields>;
export type ViewerProfile = {
  id: string; username: string; details: Partial<Record<ProfileDetailKey, DetailValue>>; interests: SharedProfileInterest[];
};
const activeUser = { emailVerified: true, banned: false } as const;
const ownProfileSelect = {
  aboutMe: true, generalArea: true, pronouns: true, hereFor: true, howToStart: true,
} as const;

function validMemberId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 128 && !/[\u0000-\u001f\u007f]/u.test(value);
}
function profileDTO(row: { aboutMe: string; generalArea: string; pronouns: string; hereFor: string[]; howToStart: string[] }): OwnProfile {
  return {
    aboutMe: row.aboutMe, generalArea: row.generalArea, pronouns: row.pronouns,
    hereFor: row.hereFor as HereFor[], howToStart: row.howToStart as HowToStart[],
  };
}
const ownDetailsSelect = {
  ...ownProfileSelect, sharedFields: true, discoverable: true, discoveryFields: true, detailValues: { select: { field: true, value: true } },
  profileInterests: { orderBy: { interestId: "asc" }, select: { interestId: true, role: true, experience: true, guide: true, shared: true, discovery: true } },
} satisfies Prisma.MemberProfileSelect;
type Database = PrismaClient | Prisma.TransactionClient;

function viewerGate(viewerId: string, ownerId: string): Prisma.Sql {
  return Prisma.sql`
    FROM "member_profile" p JOIN "user" owner_user ON owner_user."id" = p."userId"
    JOIN "member_profile" viewer ON viewer."id" = ${viewerId}
    JOIN "user" viewer_user ON viewer_user."id" = viewer."userId"
    WHERE p."id" = ${ownerId} AND owner_user."emailVerified" = true AND owner_user."banned" = false
      AND viewer_user."emailVerified" = true AND viewer_user."banned" = false
      AND NOT EXISTS (SELECT 1 FROM "member_block" b WHERE
        (b."blockerMemberId" = p."id" AND b."blockedMemberId" = viewer."id")
        OR (b."blockerMemberId" = viewer."id" AND b."blockedMemberId" = p."id"))`;
}

export function createProfileRepository(prisma?: PrismaClient) {
  const database = () => prisma ?? getPrisma();

  // memberId is the actor returned by requireEligibleMember in this request.
  // Routes/actions never accept a target profile/member ID from the browser.
  async function getOwnProfile(memberId: string): Promise<OwnProfile | null> {
    if (!validMemberId(memberId)) return null;
    const row = await database().memberProfile.findUnique({ where: { id: memberId, user: activeUser }, select: ownProfileSelect });
    return row ? profileDTO(row) : null;
  }
  async function updateOwnProfile(memberId: string, input: ProfileFields): Promise<OwnProfile | null> {
    if (!validMemberId(memberId)) return null;
    const checked = validateProfile(input);
    if (!checked.ok) return null;
    const fields = checked.value;
    try {
      const row = await database().$transaction(async (tx) => {
        const saved = await tx.memberProfile.update({
          where: { id: memberId, user: activeUser },
          // Legacy callers retain their narrow API and cannot replace consent.
          data: { aboutMe: fields.aboutMe, generalArea: fields.generalArea, pronouns: fields.pronouns, hereFor: fields.hereFor, howToStart: fields.howToStart },
          select: ownProfileSelect,
        });
        // Clearing one of the legacy searchable values is still revocation;
        // filling it again later must not resurrect its old search permission.
        if (!fields.hereFor.length) await tx.$executeRaw`UPDATE "member_profile" SET "discoveryFields" = array_remove("discoveryFields", 'hereFor') WHERE "id" = ${memberId}`;
        if (!fields.howToStart.length) await tx.$executeRaw`UPDATE "member_profile" SET "discoveryFields" = array_remove("discoveryFields", 'howToStart') WHERE "id" = ${memberId}`;
        return saved;
      });
      return profileDTO(row);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "P2025") return null;
      throw error;
    }
  }
  async function details(db: Database, memberId: string): Promise<OwnProfileDetails | null> {
    const row = await db.memberProfile.findUnique({ where: { id: memberId, user: activeUser }, select: ownDetailsSelect });
    if (!row) return null;
    const additional: AdditionalDetails = {};
    for (const detail of row.detailValues) Object.assign(additional, { [detail.field as NewDetailKey]: detail.value });
    return { ...profileDTO(row), details: additional, sharedFields: row.sharedFields as ProfileDetailKey[], discoverable: row.discoverable, discoveryFields: row.discoveryFields as ProfileDetailKey[],
      interests: row.profileInterests.map((interest) => ({ interestId: interest.interestId as ProfileInterest["interestId"], role: interest.role as ProfileInterest["role"],
        experience: interest.experience as ProfileInterest["experience"], guide: interest.guide, shared: interest.shared, discovery: interest.discovery })) };
  }
  async function getOwnProfileDetails(memberId: string): Promise<OwnProfileDetails | null> {
    if (!validMemberId(memberId)) return null;
    // Nested relation reads must share a snapshot, so an editor cannot load
    // one committed form's values with another committed form's visibility.
    return database().$transaction((tx) => details(tx, memberId), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
  async function updateOwnProfileDetails(memberId: string, input: ProfileDetailsFields): Promise<OwnProfileDetails | null> {
    if (!validMemberId(memberId)) return null;
    const checked = validateProfileDetails(input);
    if (!checked.ok) return null;
    const fields = checked.value;
    try {
      return await database().$transaction(async (tx) => {
        const owner = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT p."id" FROM "member_profile" p JOIN "user" u ON u."id" = p."userId"
          WHERE p."id" = ${memberId} AND u."emailVerified" = true AND u."banned" = false FOR UPDATE OF p`;
        if (!owner.length) return null;
        await tx.memberProfile.update({ where: { id: memberId, user: activeUser }, data: {
          aboutMe: fields.aboutMe, generalArea: fields.generalArea, pronouns: fields.pronouns, hereFor: fields.hereFor, howToStart: fields.howToStart,
          sharedFields: fields.sharedFields, discoverable: fields.discoverable, discoveryFields: fields.discoveryFields,
        } });
        await tx.profileDetail.deleteMany({ where: { memberId } });
        const values = Object.entries(fields.details).filter((entry) => hasDetailValue(entry[1])).map(([field, value]) => ({ memberId, field, value: value as Prisma.InputJsonValue }));
        if (values.length) await tx.profileDetail.createMany({ data: values });
        await tx.profileInterest.deleteMany({ where: { memberId } });
        if (fields.interests.length) await tx.profileInterest.createMany({ data: fields.interests.map((interest) => ({
          memberId, interestId: interest.interestId, role: interest.role, experience: interest.experience,
          guide: interest.guide, shared: interest.shared, discovery: interest.discovery,
        })) });
        return details(tx, memberId);
      });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "P2025") return null;
      throw error;
    }
  }
  async function canViewProfile(viewerId: string, ownerId: string): Promise<boolean> {
    if (!validMemberId(viewerId) || !validMemberId(ownerId)) return false;
    const rows = await database().$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT p."id" ${viewerGate(viewerId, ownerId)}`);
    return rows.length === 1;
  }
  async function getViewerProfile(viewerId: string, ownerId: string): Promise<ViewerProfile | null> {
    if (!validMemberId(viewerId) || !validMemberId(ownerId)) return null;
    // Privacy filtering occurs INSIDE SQL, not after selecting a full profile.
    // Only shared/nonempty values leave PostgreSQL, including for self-preview.
    const rows = await database().$queryRaw<ViewerProfile[]>(Prisma.sql`
      SELECT p."id", p."username",
        jsonb_strip_nulls(jsonb_build_object(
          'aboutMe', CASE WHEN 'aboutMe' = ANY(p."sharedFields") AND p."aboutMe" ~ '[^[:space:]]' THEN to_jsonb(p."aboutMe") END,
          'generalArea', CASE WHEN 'generalArea' = ANY(p."sharedFields") AND p."generalArea" ~ '[^[:space:]]' THEN to_jsonb(p."generalArea") END,
          'pronouns', CASE WHEN 'pronouns' = ANY(p."sharedFields") AND p."pronouns" ~ '[^[:space:]]' THEN to_jsonb(p."pronouns") END,
          'hereFor', CASE WHEN 'hereFor' = ANY(p."sharedFields") AND cardinality(p."hereFor") > 0 THEN to_jsonb(p."hereFor") END,
          'howToStart', CASE WHEN 'howToStart' = ANY(p."sharedFields") AND cardinality(p."howToStart") > 0 THEN to_jsonb(p."howToStart") END
        )) || COALESCE((SELECT jsonb_object_agg(d."field", d."value") FROM "profile_detail" d
          WHERE d."memberId" = p."id" AND d."field" = ANY(p."sharedFields") AND CASE jsonb_typeof(d."value")
            WHEN 'string' THEN (d."value"#>>'{}') ~ '[^[:space:]]'
            WHEN 'object' THEN jsonb_array_length(d."value"->'choices') > 0 OR (d."value"->>'selfDescription') ~ '[^[:space:]]'
            ELSE false END), '{}'::JSONB) AS "details",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('interestId', i."interestId", 'role', i."role", 'experience', i."experience", 'guide', i."guide") ORDER BY i."interestId")
          FROM "profile_interest" i WHERE i."memberId" = p."id" AND i."shared" = true), '[]'::JSONB) AS "interests"
      ${viewerGate(viewerId, ownerId)}`);
    return rows[0] ?? null;
  }
  return { getOwnProfile, updateOwnProfile, getOwnProfileDetails, updateOwnProfileDetails, canViewProfile, getViewerProfile };
}
