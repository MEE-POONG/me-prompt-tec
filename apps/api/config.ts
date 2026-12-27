import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { z } from "zod";
import { accountMailer } from "./mailer.ts";
import { googleProvider } from "./google.ts";
import { PrismaClient } from "@prisma/client";
import { mongoStore } from "./mongo-store.ts";
import { connectDatabase } from "./database.ts";
import { sqlStore } from "./store.ts";

function readEnv(url: URL) {
  try {
    return parseEnv(readFileSync(url, "utf8"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
}
// These files are read only by the API process, before constructing server-side clients.
export const settings = {
  ...readEnv(new URL("../../../me-prompt-tec-b/.env", import.meta.url)),
  ...readEnv(new URL("../../.env", import.meta.url)),
  ...process.env,
};
export function loginOptions(origin: string) {
  const { AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, ADMIN_EMAIL, ADMIN_GOOGLE_SUB } =
    settings;
  if (
    !AUTH_GOOGLE_ID ||
    !AUTH_GOOGLE_SECRET ||
    !z.email().safeParse(ADMIN_EMAIL).success
  )
    throw new Error(
      "Set AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET and ADMIN_EMAIL for Google sign-in",
    );
  return {
    mailer: accountMailer(settings),
    owner: ADMIN_EMAIL!.trim().toLowerCase(),
    ownerSubject: ADMIN_GOOGLE_SUB,
    google: googleProvider(AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, origin),
  };
}
export async function openStore(url: string | undefined, localPath: string) {
  if (url && /^mongodb(?:\+srv)?:\/\//.test(url)) {
    const client = new PrismaClient({ datasourceUrl: url });
    await client.$connect();
    return { store: mongoStore(client), mongo: client, close: () => client.$disconnect() };
  }
  if (url && !/^postgres(?:ql)?:\/\//.test(url))
    throw new Error("Unsupported DATABASE_URL scheme");
  const db = await connectDatabase({ connectionString: url, localPath });
  return { store: sqlStore(db), mongo: undefined, close: () => db.close() };
}
