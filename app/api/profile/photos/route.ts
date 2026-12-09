import { revalidatePath } from "next/cache";
import { uploadPhotoRequest } from "@/lib/photos/http";

export async function POST(request: Request) {
  const response = await uploadPhotoRequest(request);
  if (response.ok) {
    revalidatePath("/profile");
    revalidatePath("/profile/photos");
    revalidatePath("/", "layout");
  }
  return response;
}
