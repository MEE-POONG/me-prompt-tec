import { resolve } from "node:path";
import { buildApp } from "./app.ts";
import { settings, loginOptions, openStore } from "./config.ts";
import { resourceImages } from "./resource-images.ts";

const production = settings.NODE_ENV === "production";
const origin = (settings.ADMIN_ORIGIN ?? "http://127.0.0.1:4318").replace(/\/$/, "");
const expressOrigin = settings.AI_EXPRESS_ORIGIN ?? (production ? undefined : "http://127.0.0.1:20011");
if (production && !settings.DATABASE_URL)
  throw new Error("Production requires DATABASE_URL");
if (production && !origin.startsWith("https://"))
  throw new Error("Production requires an HTTPS admin origin");
if (production && expressOrigin && !expressOrigin.startsWith("https://"))
  throw new Error("Production requires an HTTPS AI Express origin");
const auth = loginOptions(origin);
const db = await openStore(
  settings.DATABASE_URL,
  resolve(settings.COMPANY_DATA_DIR ?? ".data/company"),
);
try {
  const app = await buildApp({
    store: db.store,
    ...auth,
    origin,
    noticeVersion: settings.APPLICATION_NOTICE_VERSION,
    logger: true,
    trustProxy: settings.TRUSTED_PROXY || false,
    resource: resourceImages(settings),
    aiExpress: expressOrigin ? {
      origin: expressOrigin,
      file: resolve(settings.AI_EXPRESS_DATA_FILE ?? ".data/ai-express.sqlite"),
      mongo: db.mongo,
      mongoUrl: settings.AI_EXPRESS_MONGODB_URL,
      ownerEmail: settings.AI_EXPRESS_ADMIN_EMAIL,
      githubToken: settings.AI_EXPRESS_GITHUB_TOKEN,
    } : undefined,
  });
  app.addHook("onClose", db.close);
  await app.listen({
    host: settings.HOST ?? "127.0.0.1",
    port: Number(settings.PORT ?? 4319),
  });
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => void app.close());
  if (process.argv.includes("--admin-dev")) {
    if (process.connected) {
      process.once("disconnect", () => void app.close());
      process.send?.("ready");
    } else {
      await app.close();
    }
  }
} catch (error) {
  await db.close();
  throw error;
}
