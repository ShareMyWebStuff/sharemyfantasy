import { servePhoto } from "@/lib/photos/http";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return servePhoto(request, (await params).id);
}
