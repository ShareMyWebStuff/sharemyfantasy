import "server-only";
import { createAppAuth } from "./auth-options";
import { readAuthEnvironment } from "./auth-environment";
import { sendSignInCode } from "./auth-mail";
import { getPrisma } from "./prisma";

let auth: ReturnType<typeof createAppAuth> | undefined;

export function getAuth() {
  // Lazy construction lets a clean production build run without DB access or
  // production credentials. Runtime requests still validate required settings.
  return auth ??= createAppAuth({
    prisma: getPrisma(),
    environment: readAuthEnvironment(process.env),
    sendCode: sendSignInCode,
  });
}
