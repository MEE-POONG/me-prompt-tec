import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { adminRoutes } from "./routes.ts";
import {
  emailField,
  failure,
  memberForm,
  roleForm,
  pages,
  publicMember,
  type Member,
  type DepartmentRole,
  type Grants,
  type Action,
} from "./access.ts";
import type { GoogleProvider } from "./google.ts";
import {
  hashPassword,
  newPassword,
  oneTimeCode,
  passwordRoutes,
  temporaryPassword,
  tokenDigest,
  type AccountMailer,
} from "./passwords.ts";
import type { Store } from "./store.ts";
import type { ResourceImages } from "./resource-images.ts";
import { companyAiExpressRoutes, type AiExpress } from "./ai-express/routes.ts";

declare module "fastify" {
  interface FastifyRequest {
    account: Member | null;
    grants: Grants | null;
    departmentRole: DepartmentRole | null;
    sessionHash: string | null;
  }
}
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const random = () => randomBytes(32).toString("base64url");
type Options = {
  store: Store;
  google: GoogleProvider;
  mailer?: AccountMailer;
  owner: string;
  ownerSubject?: string;
  origin: string;
  noticeVersion?: string;
  resource?: ResourceImages;
  express?: AiExpress;
};
const verbs: Record<string, Action> = {
  GET: "view",
  HEAD: "view",
  POST: "create",
  PUT: "edit",
  PATCH: "edit",
  DELETE: "delete",
};
export async function adminSession(
  app: FastifyInstance,
  {
    store,
    google,
    mailer,
    owner,
    ownerSubject,
    origin,
    noticeVersion,
    resource,
    express,
  }: Options,
) {
  const db = store.access;
  const secure = origin.startsWith("https:");
  const prefix = secure ? "__Host-company_" : "company_";
  const cookie = {
    path: "/",
    httpOnly: true,
    secure,
    sameSite: "strict" as const,
  };
  const flowCookie = { ...cookie, sameSite: "lax" as const };
  const flow = prefix + "google_flow",
    session = prefix + "session";

  app.addHook("onRequest", async (req, reply) => {
    reply
      .header("Cache-Control", "no-store")
      .header("Referrer-Policy", "no-referrer");
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.headers.origin !== origin
    )
      return reply.code(403).send({ error: "Origin not allowed" });
  });
  const issue = async (
    reply: import("fastify").FastifyReply,
    id: string,
    expected?: string,
  ) => {
    const token = random();
    await db.issue(
      digest(token),
      id,
      new Date(Date.now() + 8 * 3600000),
      expected,
    );
    reply.setCookie(session, token, { ...cookie, maxAge: 8 * 3600 });
  };
  await app.register(passwordRoutes, {
    access: db,
    origin,
    owner,
    mailer,
    issue,
  });
  app.get(
    "/auth/google",
    { config: { rateLimit: { max: 50, timeWindow: "10 minutes" } } },
    async (_req, reply) => {
      const state = random(),
        nonce = random(),
        verifier = random();
      return reply
        .setCookie(flow, [state, nonce, verifier].join("."), {
          ...flowCookie,
          maxAge: 600,
        })
        .redirect(google.start(state, nonce, verifier));
    },
  );
  app.get("/auth/google/callback", async (req, reply) => {
    const [state, nonce, verifier] = (req.cookies[flow] ?? "").split(".");
    reply.clearCookie(flow, flowCookie);
    const query = z
      .object({
        state: z.string().length(43),
        code: z.string().min(1).max(4096),
      })
      .safeParse(req.query);
    if (!query.success || !nonce || !verifier || query.data.state !== state)
      return reply.redirect(origin + "/?login=retry");
    try {
      const identity = await google.exchange(query.data.code, nonce, verifier);
      if (identity.email === owner && ownerSubject) {
        if (identity.subject !== ownerSubject)
          return reply.redirect(origin + "/?login=retry");
        identity.authoritative = true;
      }
      const member = await db.identify(identity, owner);
      await issue(reply, member.id);
      return reply.redirect(origin + "/");
    } catch (error) {
      req.log.warn(
        { kind: error instanceof Error ? error.name : "Error" },
        "Google sign-in failed",
      );
      return reply.redirect(origin + "/?login=retry");
    }
  });
  await app.register(async (secured) => {
    secured.decorateRequest("account", null);
    secured.decorateRequest("sessionHash", null);
    secured.decorateRequest("grants", null);
    secured.decorateRequest("departmentRole", null);
    secured.addHook("preHandler", async (req, reply) => {
      const token = req.cookies[session];
      const hash = token?.length === 43 ? digest(token) : null;
      const record = hash ? await db.lookup(hash) : null;
      if (!record) {
        if (
          req.method === "GET" &&
          req.routeOptions.url === "/api/admin/session" &&
          (req.query as { optional?: string }).optional === "1"
        )
          return;
        return reply.code(401).send({ error: "Sign in required" });
      }
      req.account = record.member;
      if (record.member.root || record.member.status === "approved") {
        req.grants = record.grants;
        req.departmentRole = record.role;
      }
      req.sessionHash = hash;
      const [, section, sub] = req.routeOptions
        .url!.replace(/^\/api\/admin/, "")
        .split("/");
      if (section === "session") return;
      if (record.member.root) return;
      if (section === "members" && record.member.status === "approved") {
        if (sub === "directory" && ["GET", "HEAD"].includes(req.method)) return;
        if (sub === ":id" && req.method === "PUT" && record.role && record.role.rank <= 2) return;
      }
      const page = section === "network-edges" ? "network-nodes" : section;
      const permitted = pages.find((p) => p === page);
      const allowed = permitted ? (record.grants[permitted] ?? []) : [];
      const action = verbs[req.method];
      if (
        record.member.status === "approved" &&
        allowed.includes("view") &&
        (sub === "people-options"
          ? allowed.includes("create") || allowed.includes("edit")
          : allowed.includes(action))
      )
        return;
      return reply.code(403).send({ error: "Permission denied" });
    });
    secured.get("/session", async (req) =>
      req.account
        ? { member: publicMember(req.account), grants: req.grants ?? {}, role: req.departmentRole, rank: req.departmentRole?.rank ?? null }
        : null,
    );
    secured.delete("/session", async (req, reply) => {
      await db.revoke(req.sessionHash!);
      return reply.clearCookie(session, cookie).code(204).send();
    });
    secured.patch("/session/profile", async (req, reply) => {
      const { name } = z.strictObject({ name: z.string().trim().min(1).max(160) }).parse(req.body);
      if (!(await db.editProfile(req.account!.id, name))) return reply.code(403).send({ error: "Inactive membership" });
      return reply.code(204).send();
    });
    secured.post(
      "/session/password-otp",
      { config: { rateLimit: { max: 4, timeWindow: "15 minutes" } } },
      async (req, reply) => {
        const account = req.account!;
        if (!account.root && account.status !== "approved")
          throw failure(403, "Inactive membership");
        if (!mailer) throw failure(503, "Email service unavailable");
        const code = oneTimeCode();
        const tokenHash = tokenDigest(code);
        const accepted = await db.challenge({
          email: account.email,
          tokenHash,
          memberId: account.id,
          purpose: "profile-reset",
          expiresAt: new Date(Date.now() + 10 * 60000),
        });
        if (accepted) {
          try {
            await mailer.sendOtp(account.email, code);
          } catch {
            req.log.error("Profile OTP email delivery failed");
            try {
              await db.cancelChallenge(tokenHash);
            } catch {
              req.log.error("Failed to invalidate undelivered profile OTP");
            }
            throw failure(503, "Email service unavailable");
          }
        }
        return reply.code(202).send({ received: true });
      },
    );
    secured.post(
      "/session/password-confirm",
      { config: { rateLimit: { max: 8, timeWindow: "15 minutes" } } },
      async (req, reply) => {
        const account = req.account!;
        if (!account.root && account.status !== "approved")
          throw failure(403, "Inactive membership");
        const { otp, password } = z
          .strictObject({
            otp: z.string().regex(/^\d{6}$/),
            password: newPassword,
          })
          .parse(req.body);
        if (
          !(await db.consumeChallenge(
            tokenDigest(otp),
            await hashPassword(password),
            owner,
            account.id,
          ))
        )
          throw failure(400, "Invalid or expired OTP");
        return reply.code(204).send();
      },
    );
    secured.get("/members", async req => (await db.directory(req.account!.id)).members);
    secured.get("/members/directory", async req => db.directory(req.account!.id));
    secured.post(
      "/members",
      { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } },
      async (req, reply) => {
        const { email } = z.strictObject({ email: emailField }).parse(req.body);
        if (email === owner)
          return reply.code(409).send({ error: "Owner account is reserved" });
        const password = mailer ? temporaryPassword() : null;
        const passwordHash = password ? await hashPassword(password) : null;
        const id = await db.invite(email, passwordHash);
        if (!mailer || !password || !passwordHash)
          return reply.code(201).send({ created: true, emailAccepted: false });
        try {
          await mailer.sendTemporaryPassword(email, password, "", "invite");
        } catch (error) {
          req.log.warn({ responseCode: (error as { responseCode?: number })?.responseCode }, "Admin invite email was not confirmed");
          try {
            await db.restorePassword(id, null, passwordHash);
          } catch {
            req.log.error("Failed to clear the undelivered initial password");
          }
          return reply.code(201).send({ created: true, emailAccepted: false });
        }
        return reply.code(201).send({ created: true, emailAccepted: true });
      },
    );
    const param = z.object({ id: z.uuid() });
    secured.post(
      "/members/:id/reset-password",
      { config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } },
      async (req, reply) => {
        if (!req.account!.root) throw failure(403, "Only the root admin can reset another member's password");
        if (!mailer) throw failure(503, "Email service unavailable");
        const { id } = param.parse(req.params);
        const password = temporaryPassword();
        const passwordHash = await hashPassword(password);
        const target = await db.resetPassword(id, passwordHash);
        if (!target) throw failure(404, "Member not found");
        try {
          await mailer.sendTemporaryPassword(target.email, password, target.name);
        } catch {
          req.log.error("Temporary password email delivery failed");
          try {
            await db.restorePassword(target.id, target.previousPasswordHash, passwordHash);
          } catch {
            req.log.error("Failed to restore password after undelivered email");
          }
          return reply.code(503).send({ error: "Email service unavailable" });
        }
        return reply.code(202).send({ sent: true });
      },
    );
    secured.put("/members/:id", async (req, reply) => {
      const ok = await db.editMember(
        req.account!.id,
        param.parse(req.params).id,
        memberForm.parse(req.body),
      );
      return ok
        ? reply.code(204).send()
        : reply.code(404).send({ error: "Member not found" });
    });
    secured.delete("/members/:id", async (req, reply) => {
      const ok = await db.deleteMember(param.parse(req.params).id);
      return ok
        ? reply.code(204).send()
        : reply.code(404).send({ error: "Member not found" });
    });
    secured.get("/roles", async () => db.roles());
    secured.post("/roles", async (req, reply) => {
      await db.saveRole(null, roleForm.parse(req.body));
      return reply.code(201).send({ created: true });
    });
    secured.put("/roles/:id", async (req, reply) =>
      (await db.saveRole(param.parse(req.params).id, roleForm.parse(req.body)))
        ? reply.code(204).send()
        : reply.code(404).send({ error: "Role not found" }),
    );
    secured.delete("/roles/:id", async (req, reply) =>
      (await db.deleteRole(param.parse(req.params).id))
        ? reply.code(204).send()
        : reply.code(404).send({ error: "Role not found" }),
    );
    await secured.register(adminRoutes, { store, noticeVersion, resource });
    if (express) await secured.register(companyAiExpressRoutes, { prefix: "/company/ai-express", express });
  });
}
