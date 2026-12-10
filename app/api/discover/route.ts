import { discoveryRequest, privateDiscoveryHeaders } from "@/lib/discovery/http";
import { createDiscoveryRepository } from "@/lib/discovery/repository";
import { requireEligibleMember } from "@/lib/members";
import { getAccessibleMainPhoto } from "@/lib/photos/service";
import { memberAvatarUrl } from "@/lib/photos/urls";

export async function POST(request: Request) {
  return discoveryRequest(request, {
    canonicalUrl: process.env.BETTER_AUTH_URL,
    requireMemberId: async () => (await requireEligibleMember()).member.id,
    search: (memberId, input) => createDiscoveryRepository().searchMembers(memberId, input),
    avatar: async (viewerId, ownerId) => {
      const photo = await getAccessibleMainPhoto(viewerId, ownerId);
      return photo ? memberAvatarUrl(ownerId, photo.id) : null;
    },
  });
}

export function GET() {
  const headers = privateDiscoveryHeaders();
  headers.set("Allow", "POST");
  return Response.json({ error: "Use the Discover search form." }, { status: 405, headers });
}
