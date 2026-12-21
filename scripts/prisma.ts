import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const cli = fileURLToPath(
  new URL("../node_modules/prisma/build/index.js", import.meta.url),
);
function urlFrom(relative: string) {
  try {
    return parseEnv(readFileSync(new URL(relative, import.meta.url), "utf8"))
      .DATABASE_URL;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}
const command = process.argv[2];
if (command !== "validate" && command !== "push")
  throw new Error("Choose validate or push");
const url =
  process.env.DATABASE_URL ||
  urlFrom("../.env") ||
  urlFrom("../../me-prompt-tec-b/.env") ||
  (command === "validate" ? "mongodb://127.0.0.1:27017/validation" : "");
if (!/^mongodb(?:\+srv)?:\/\//.test(url))
  throw new Error(
    "Configure a MongoDB DATABASE_URL before running this command",
  );
const args = command === "push" ? ["db", "push"] : ["validate"];
const result = spawnSync(
  process.execPath,
  [cli, ...args, "--schema", "prisma/mongodb.prisma"],
  { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
