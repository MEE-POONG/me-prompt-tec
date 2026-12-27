import { spawn, type ChildProcess } from "node:child_process";
import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { buildApp } from "../apps/api/app.ts";
import { resourceImages } from "../apps/api/resource-images.ts";
import { settings, openStore, loginOptions } from "../apps/api/config.ts";
import { sqlStore } from "../apps/api/store.ts";
import { connectDatabase } from "../apps/api/database.ts";
import { seedDemo, seedDemoServices } from "./demo-data.ts";
import { upgradeDemoContent } from "./demo-english.ts";

const host = "127.0.0.1";
const expressPreview = process.argv.includes("--ai-express");
const demo = expressPreview || !process.argv.includes("--configured");
const demoSitePort = expressPreview ? 4347 : 4317;
const sitePort = demo ? demoSitePort : 20011;
const apiPort = expressPreview ? 4349 : 4319;
const siteOrigin = `http://${host}:${sitePort}`;
const defaultAdminOrigin = `http://${host}:4318`;
const adminOrigin = (expressPreview ? defaultAdminOrigin : settings.ADMIN_ORIGIN ?? defaultAdminOrigin).replace(/\/$/, "");
const adminDirectory = resolve("../me-prompt-tec-b");
const adminEntrypoint = resolve(adminDirectory, "node_modules/vite/bin/vite.js");
const auth = loginOptions(adminOrigin);
if (!expressPreview) {
  try {
    await access(adminEntrypoint);
  } catch (error) {
    throw new Error(`ติดตั้งแอปหลังบ้านก่อนด้วย npm ci ใน ${adminDirectory}`, { cause: error });
  }
}
const demoPath = expressPreview ? ".data/ai-express-preview/company" : ".data/demo";
const demoDb = demo ? await connectDatabase({localPath:resolve(demoPath)}) : null;
const db = demoDb ? {store:sqlStore(demoDb),mongo:undefined,close:()=>demoDb.close()} : await openStore(settings.DATABASE_URL,resolve(settings.COMPANY_DATA_DIR??".data/company"));
const children: ChildProcess[] = [];
let app: Awaited<ReturnType<typeof buildApp>> | undefined;
let closing = false;

async function shutdown(code: number) {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill();
  await app?.close();
  await db.close();
  process.exitCode = code;
}

try {
  if(demoDb){await seedDemo(demoDb,siteOrigin);await upgradeDemoContent(demoDb,siteOrigin);await seedDemoServices(demoDb);}
  app = await buildApp({
    store: db.store, ...auth, origin: adminOrigin,
    noticeVersion: demo ? "demo-v1" : settings.APPLICATION_NOTICE_VERSION,
    resource: demo ? undefined : resourceImages(settings),
    aiExpress: {
      origin: siteOrigin,
      file: resolve(expressPreview ? ".data/ai-express-preview/library.sqlite" :
        demo ? ".data/ai-express-demo.sqlite" : settings.AI_EXPRESS_DATA_FILE ?? ".data/ai-express.sqlite"),
      mongo: db.mongo,
      mongoUrl: demo ? undefined : settings.AI_EXPRESS_MONGODB_URL,
      ownerEmail: settings.AI_EXPRESS_ADMIN_EMAIL,
      githubToken: settings.AI_EXPRESS_GITHUB_TOKEN,
    },
  });
  const api = await app.listen({ host, port: apiPort });
  const env = { ...process.env, COMPANY_API_ORIGIN: api };
  const nextCommand = process.argv.includes("--built") ? "start" : "dev";
  const viteCommand = process.argv.includes("--built") ? ["preview"] : [];
  const launch = (path: string, args: string[], folder: string) => {
    const child = spawn(process.execPath, [resolve(path), ...args], {
      cwd: resolve(folder), env, stdio: "inherit", windowsHide: true,
    });
    children.push(child);
    child.on("error", (error) => { console.error(error); void shutdown(1); });
    child.on("exit", (code) => { if (!closing) void shutdown(code || 1); });
  };
  launch("node_modules/next/dist/bin/next", [nextCommand, "--hostname", host, "--port", String(sitePort)], "apps/site");
  if (expressPreview) {
    console.log(`AI Express ${siteOrigin}/ai-express`);
  } else {
    launch(adminEntrypoint, viteCommand, adminDirectory);
    console.log(`หน้าบ้าน ${siteOrigin} | หลังบ้าน ${adminOrigin}`);
  }
  process.once("SIGTERM", () => void shutdown(0));
  process.once("SIGINT", () => void shutdown(0));
} catch (error) {
  await shutdown(1);
  throw error;
}
