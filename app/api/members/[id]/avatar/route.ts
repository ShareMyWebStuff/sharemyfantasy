import { photoNotFound, servePhoto } from "@/lib/photos/http";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const photoId = new URL(request.url).searchParams.get("photo");
  if (!photoId) return photoNotFound();
  return servePhoto(request, photoId, (await params).id);
}
