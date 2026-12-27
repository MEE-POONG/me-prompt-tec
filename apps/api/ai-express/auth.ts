import { randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { oneTimeCode, tokenDigest } from "../passwords.ts";

const minutes = 60_000;
const idle = 30 * minutes;
const maxAge = 12 * 60 * minutes;
const otpLimit = { config: { rateLimit: { max: 12, timeWindow: "10 minutes" } } };
const emailInput = z.string().trim().toLowerCase().pipe(z.email().max(254));

type Challenge = { hash: Buffer; expires: number; attempts: number };
type Session = { hash: Buffer; seen: number; deadline: number };

export function aiExpressAuth(
  app: FastifyInstance,
  { secure, clock, ownerEmail, sendOtp }: {
    secure: boolean;
    clock: () => number;
    ownerEmail?: string;
    sendOtp?: (email: string, code: string) => Promise<void>;
  },
) {
  let challenge: Challenge | undefined;
  let lastSent = -Infinity;
  let sending = false;
  let session: Session | undefined;
  const secret = randomBytes(32).toString("hex");
  const otpHash = (code: string) => Buffer.from(tokenDigest(secret + code), "hex");
  const sessionHash = (token: string) => Buffer.from(tokenDigest(token), "hex");
  const cookie = secure ? "__Host-me-aix" : "me-aix";
  const cookieOptions = { path: "/", sameSite: "strict" as const, httpOnly: true, secure };

  function current(request: FastifyRequest) {
    const token = request.cookies[cookie];
    if (!session || !token || !timingSafeEqual(session.hash, sessionHash(token))) return undefined;
    const now = clock();
    if (now >= session.deadline || now >= session.seen + idle) {
      session = undefined;
      return undefined;
    }
    return session;
  }

  app.post("/login", otpLimit, async (request, reply) => {
    const { email } = z.strictObject({ email: emailInput }).parse(request.body);
    if (!ownerEmail || !sendOtp) return reply.code(503).send({ error: "ยังไม่ได้ตั้งค่าอีเมลสำหรับส่ง OTP" });
    if (email !== ownerEmail) return { ok: true };
    if (sending || clock() < lastSent + minutes) {
      return reply.code(429).send({ error: "โปรดรอ 60 วินาทีก่อนขอรหัสใหม่" });
    }
    const code = oneTimeCode();
    sending = true;
    try {
      await sendOtp(ownerEmail, code);
      lastSent = clock();
      challenge = { hash: otpHash(code), expires: lastSent + 5 * minutes, attempts: 5 };
    } catch {
      return reply.code(503).send({ error: "ส่งอีเมลไม่สำเร็จ โปรดลองอีกครั้งภายหลัง" });
    } finally {
      sending = false;
    }
    return { ok: true };
  });

  app.post("/verify", otpLimit, async (request, reply) => {
    const parsed = z.strictObject({ email: emailInput, code: z.string().regex(/^\d{6}$/) }).safeParse(request.body);
    const error = { error: "รหัสไม่ถูกต้องหรือหมดอายุ กรุณาขอรหัสใหม่" };
    if (!parsed.success || parsed.data.email !== ownerEmail ||
        !challenge || clock() >= challenge.expires || challenge.attempts <= 0) {
      return reply.code(401).send(error);
    }
    challenge.attempts--;
    if (!timingSafeEqual(challenge.hash, otpHash(parsed.data.code))) return reply.code(401).send(error);
    challenge = undefined;
    const key = randomBytes(32).toString("hex");
    const now = clock();
    session = { hash: sessionHash(key), seen: now, deadline: now + maxAge };
    return reply.setCookie(cookie, key, cookieOptions).send({ ok: true });
  });

  function remaining(active: Session) {
    return Math.max(0, Math.min(active.deadline, active.seen + idle) - clock());
  }
  app.get("/session", async request => {
    const active = current(request);
    return active ? { active: true, idle, remaining: remaining(active) } : { active: false };
  });

  return function secureAdmin(admin: FastifyInstance) {
    admin.addHook("preHandler", async (request, reply) => {
      const active = current(request);
      if (!active) return reply.code(401).send({ error: "เซสชันหมดอายุ กรุณายืนยัน OTP อีกครั้ง" });
      if (request.method === "POST") active.seen = clock();
    });
    admin.post("/activity", async (request, reply) => {
      const active = current(request);
      return active ? { idle, remaining: remaining(active) } : reply.code(401).send({ error: "เซสชันหมดอายุ" });
    });
    admin.post("/logout", async (_request, reply) => {
      session = undefined;
      return reply.clearCookie(cookie, cookieOptions).send({ ok: true });
    });
  };
}
