import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { validateProfile, type ProfileFields, type HereFor, type HowToStart } from "./validation";

export type OwnProfile = Readonly<ProfileFields>;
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

export function createProfileRepository(prisma?: PrismaClient) {
  const database = () => prisma ?? getPrisma();

  // memberId is the actor returned by requireEligibleMember in this request.
  // Routes/actions never accept a target profile/member ID from the browser.
  async function getOwnProfile(memberId: string): Promise<OwnProfile | null> {
    if (!validMemberId(memberId)) return null;
    const row = await database().memberProfile.findUnique({ where: { id: memberId }, select: ownProfileSelect });
    return row ? profileDTO(row) : null;
  }
  async function updateOwnProfile(memberId: string, input: ProfileFields): Promise<OwnProfile | null> {
    if (!validMemberId(memberId)) return null;
    const checked = validateProfile(input);
    if (!checked.ok) return null;
    const fields = checked.value;
    try {
      const row = await database().memberProfile.update({
        where: { id: memberId },
        // Explicit fields prevent an unexpected payload from changing public
        // identity, ownership, login details or any related private records.
        data: { aboutMe: fields.aboutMe, generalArea: fields.generalArea, pronouns: fields.pronouns, hereFor: fields.hereFor, howToStart: fields.howToStart },
        select: ownProfileSelect,
      });
      return profileDTO(row);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "P2025") return null;
      throw error;
    }
  }
  return { getOwnProfile, updateOwnProfile };
}
