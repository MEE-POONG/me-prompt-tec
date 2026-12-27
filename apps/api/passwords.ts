import {
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  emailField,
  failure,
  type AccessStore,
  type Purpose,
} from "./access.ts";

export interface AccountMailer {
  send(email: string, purpose: Purpose, url: string): Promise<void>;
  sendOtp(email: string, code: string, purpose?: "password" | "ai-express"): Promise<void>;
  sendTemporaryPassword(
    email: string,
    password: string,
    name: string,
    purpose?: "invite" | "reset",
  ): Promise<void>;
}
export const newPassword = z.string().min(12).max(256);
export const tokenDigest = (v: string) => createHash("sha256").update(v).digest("hex");
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
  });
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt)).toString("hex");
}
export function oneTimeCode() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}
export function temporaryPassword() {
  return randomBytes(24).toString("base64url");
}
async function matches(password: string, saved: string | null) {
  const [salt, hex] = saved?.split(":") ?? [
    "00000000000000000000000000000000",
    "0".repeat(128),
  ];
  const expected = Buffer.from(hex, "hex"),
    actual = await derive(password, salt);
  return (
    actual.length === expected.length &&
    timingSafeEqual(actual, expected) &&
    Boolean(saved)
  );
}
type Options = {
  access: AccessStore;
  origin: string;
  owner: string;
  mailer?: AccountMailer;
  issue: (reply: FastifyReply, id: string, expected?: string) => Promise<void>;
};
export async function passwordRoutes(
  app: FastifyInstance,
  { access, origin, owner, mailer, issue }: Options,
) {
  const limit = { config: { rateLimit: { max: 8, timeWindow: "15 minutes" } } };
  app.post("/auth/password", limit, async (req, reply) => {
    const { email, password } = z
      .strictObject({ email: emailField, password: z.string().min(1).max(256) })
      .parse(req.body);
    const member = await access.credential(email);
    if (
      !(await matches(password, member?.passwordHash ?? null)) ||
      !member?.passwordHash
    )
      throw failure(401, "Invalid credentials");
    await issue(reply, member.id, member.passwordHash);
    return reply.code(204).send();
  });
  for (const purpose of ["register", "reset"] as const) {
    app.post("/auth/" + purpose, limit, async (req, reply) => {
      if (!mailer) throw failure(503, "Email service unavailable");
      const { email } = z.strictObject({ email: emailField }).parse(req.body);
      const member = await access.credential(email);
      if (
        (purpose === "reset" && (member || email === owner)) ||
        (purpose === "register" && !member?.passwordHash)
      ) {
        const token = randomBytes(32).toString("base64url"),
          tokenHash = tokenDigest(token);
        const c = {
          email,
          memberId: member?.id ?? null,
          purpose: member ? ("reset" as const) : ("register" as const),
          tokenHash,
          expiresAt: new Date(Date.now() + 30 * 60000),
        };
        if (await access.challenge(c)) {
          const link = new URL(origin);
          link.hash = new URLSearchParams({ account_token: token }).toString();
          // The token stays in the URL fragment until the browser posts a new password.
          void mailer.send(email, purpose, link.href).catch(async () => {
            req.log.error("Account email delivery failed");
            try {
              await access.cancelChallenge(tokenHash);
            } catch {
              req.log.error("Failed to invalidate undelivered email link");
            }
          });
        }
      }
      return reply.code(202).send({ received: true });
    });
  }
  app.post("/auth/confirm", limit, async (req, reply) => {
    const { token, password } = z
      .strictObject({
        token: z.string().regex(/^[\w-]{43}$/),
        password: newPassword,
      })
      .parse(req.body);
    if (
      !(await access.consumeChallenge(
        tokenDigest(token),
        await hashPassword(password),
        owner,
      ))
    )
      throw failure(400, "Invalid or expired link");
    return reply.code(204).send();
  });

}
