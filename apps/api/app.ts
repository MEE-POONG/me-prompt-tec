import type { FastifyError } from "fastify";
import type { Store } from "./store.ts";
import type { AccountMailer } from "./passwords.ts";
import type { GoogleProvider } from "./google.ts";
import Fastify, { LogController } from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { ZodError } from "zod";
import { publicRoutes } from "./routes.ts";
import { adminSession } from "./session.ts";
import { ResourceImageError, type ResourceImages } from "./resource-images.ts";
import { aiExpressRoutes, openAiExpress, type AiExpressOptions } from "./ai-express/routes.ts";

interface AppOptions {
  store: Store;
  google: GoogleProvider;
  owner: string;
  mailer?: AccountMailer;
  ownerSubject?: string;
  origin: string;
  noticeVersion?: string;
  logger?: boolean;
  trustProxy?: string | boolean;
  resource?: ResourceImages;
  aiExpress?: AiExpressOptions;
}

export async function buildApp({
  store,
  google,
  mailer,
  owner,
  ownerSubject,
  origin,
  noticeVersion,
  logger = false,
  trustProxy = false,
  resource,
  aiExpress,
}: AppOptions) {
  if (noticeVersion && noticeVersion.length > 80)
    throw new Error("Invalid privacy notice version");
  const url = new URL(origin);
  if (!["http:", "https:"].includes(url.protocol) || url.origin !== origin)
    throw new Error("Invalid admin origin");

  const app = Fastify({
    logger,
    logController: new LogController({ disableRequestLogging: true }),
    trustProxy,
    bodyLimit: 128 * 1024,
  });
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  app.setErrorHandler<FastifyError>((error, request, reply) => {
    if (error instanceof ResourceImageError) {
      if (error.statusCode >= 500) request.log.warn({ code: error.code, reference: error.reference }, "Resource image request failed");
      return reply.code(error.statusCode).send({ error: error.message, code: error.code, reference: error.reference });
    }
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: "Invalid request",
        fields: error.issues.map(({ path, code }) => ({ path, code })),
      });
    }
    if (error.code === "P2025")
      return reply.code(404).send({ error: "Record not found" });
    if (["P2023", "22P02"].includes(error.code))
      return reply.code(400).send({ error: "Invalid record id" });
    if (
      ["23001", "23505", "23503", "P2002", "P2003", "P2034", "P2014"].includes(
        error.code,
      )
    ) {
      return reply
        .code(409)
        .send({ error: "Duplicate value or missing related record" });
    }
    const status = error.statusCode;
    if (status !== undefined && status >= 400 && status < 500)
      return reply.code(status).send({ error: error.message });
    request.log.error({ code: error.code }, "Request failed");
    return reply.code(500).send({ error: "Internal server error" });
  });

  app.get("/health", async () => {
    await store.health();
    return { status: "ok" };
  });
  await app.register(publicRoutes, {
    prefix: "/api/public",
    store,
    noticeVersion,
    resource,
  });
  const express = aiExpress ? await openAiExpress(app, aiExpress) : undefined;
  await app.register(adminSession, {
    prefix: "/api/admin",
    store,
    google,
    mailer,
    owner,
    ownerSubject,
    origin,
    noticeVersion,
    resource,
    express,
  });
  if (express) {
    await app.register(aiExpressRoutes, { express, prefix: "/api/ai-express", mailer });
  }
  return app;
}
