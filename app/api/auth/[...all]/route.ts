import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";

export async function GET(request: Request) {
  const response = await toNextJsHandler(getAuth()).GET(request);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function POST(request: Request) {
  const response = await toNextJsHandler(getAuth()).POST(request);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
