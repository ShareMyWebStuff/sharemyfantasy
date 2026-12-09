import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, emailOTP, organization } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import type { PrismaClient } from "@/generated/prisma/client";
import type { AuthEnvironment } from "./auth-environment";
import { businessAccess, businessRoles, platformAccess, platformRoles } from "./auth-access";

type AuthDependencies = {
  prisma: PrismaClient;
  environment: AuthEnvironment;
  sendCode: (email: string, code: string) => Promise<void>;
};

const deliveryFailureHeader = "x-sharemyfantasy-delivery-failed";

export function createAppAuth({ prisma, environment, sendCode }: AuthDependencies) {
  return betterAuth({
    appName: "ShareMyFantasy",
    baseURL: environment.baseURL,
    basePath: "/api/auth",
    secret: environment.secret,
    trustedOrigins: [environment.baseURL],
    database: prismaAdapter(prisma, { provider: "postgresql", transaction: true }),
    emailAndPassword: { enabled: false },
    socialProviders: environment.googleClientId && environment.googleClientSecret ? {
      google: {
        clientId: environment.googleClientId,
        clientSecret: environment.googleClientSecret,
        disableDefaultScope: true,
        scope: ["openid", "email"],
        includeGrantedScopes: false,
        // Authentication never supplies the public member identity.
        mapProfileToUser: () => ({ name: "", image: "" }),
      },
    } : {},
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        trustedProviders: [],
        allowDifferentEmails: false,
        updateUserInfoOnLink: false,
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/email-otp/send-verification-otp": { window: 60, max: 1 },
      },
    },
    advanced: {
      ipAddress: {
        // Railway's edge sets X-Real-IP. Direct local requests share a bucket;
        // arbitrary X-Forwarded-For values cannot bypass it.
        ipAddressHeaders: environment.railway ? ["x-real-ip"] : [],
      },
    },
    databaseHooks: {
      user: {
        create: { before: async (user) => ({ data: { ...user, name: "", image: null, role: "user", banned: false, banReason: null, banExpires: null } }) },
        update: { before: async (user) => ({ data: { ...user, name: "", image: null } }) },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Business approval and scoped staff management use application server
        // actions. Generic plugin routes must not become alternate creation,
        // role-management, impersonation or private staff-directory APIs.
        if (ctx.path?.startsWith("/admin/") || ctx.path?.startsWith("/organization/")) {
          throw new APIError("FORBIDDEN", { message: "Use the application's approved business workflow." });
        }
        if (ctx.body && ["role", "banned", "banReason", "banExpires", "impersonatedBy", "activeOrganizationId"].some((field) => Object.hasOwn(ctx.body, field))) {
          throw new APIError("BAD_REQUEST", { message: "Account privileges cannot be supplied by a public form." });
        }
        if (ctx.path === "/email-otp/send-verification-otp" && ctx.body?.type !== "sign-in") {
          throw new APIError("BAD_REQUEST", { message: "Only sign-in codes are supported." });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        // Better Auth deliberately catches email callback errors. A marker on
        // this response (never shared state or an incoming header) lets its
        // supported after-hook give the form an honest delivery error.
        if (ctx.context.responseHeaders?.get(deliveryFailureHeader) === "1") {
          ctx.context.responseHeaders.delete(deliveryFailureHeader);
          throw new APIError("SERVICE_UNAVAILABLE", {
            code: "EMAIL_DELIVERY_FAILED",
            message: "Unable to send a code right now. Please try again later.",
          });
        }
      }),
    },
    // Suppress library error payloads that could include login identifiers.
    logger: { disabled: true },
    plugins: [
      admin({ defaultRole: "user", adminRoles: ["admin"], ac: platformAccess, roles: platformRoles }),
      organization({
        allowUserToCreateOrganization: false,
        creatorRole: "owner",
        ac: businessAccess,
        roles: businessRoles,
        organizationHooks: {
          // Also close the plugin's server-only userId creation path. Approved
          // organisations and their initial owner are one application DB txn.
          beforeCreateOrganization: async () => {
            throw new APIError("FORBIDDEN", { message: "Business approval is required." });
          },
          beforeAddMember: async () => {
            throw new APIError("FORBIDDEN", { message: "Use the owner staff-management workflow." });
          },
        },
      }),
      emailOTP({
        otpLength: 6,
        expiresIn: 300,
        allowedAttempts: 3,
        storeOTP: "hashed",
        resendStrategy: "rotate",
        disableSignUp: false,
        sendVerificationOnSignUp: false,
        rateLimit: { window: 60, max: 10 },
        async sendVerificationOTP({ email, otp, type }, ctx) {
          if (type !== "sign-in") throw new APIError("BAD_REQUEST", { message: "Only sign-in codes are supported." });
          try {
            await sendCode(email, otp);
          } catch {
            ctx?.setHeader(deliveryFailureHeader, "1");
          }
        },
      }),
      nextCookies(),
    ],
  });
}
