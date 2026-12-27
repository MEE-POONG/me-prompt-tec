import { z } from "zod";

export const githubProject = /^https:\/\/github\.com\/[a-z\d](?:[a-z\d-]{0,38})\/(?!\.{1,2}\/?$)[a-z\d_.-]{1,100}\/?$/i;
const sha = z.string().regex(/^[0-9a-f]{40}$/i);
const limits = { fileBytes: 180_000, count: 16 };
const checks = [
  ["มีคำสั่งดาวน์โหลดแล้วส่งต่อให้เชลล์", /(?:curl|wget|iwr|invoke-webrequest|irm|invoke-restmethod)\b.{0,300}\|\s*(?:sudo\s+)?(?:ba?sh|sh|zsh|iex|invoke-expression|powershell|pwsh)\b/i],
  ["ดาวน์โหลดไฟล์หรือเรียกสคริปต์จากเครือข่าย", /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|downloadstring|downloadfile|start-bitstransfer|certutil|bitsadmin)\b/i],
  ["พบข้อความให้ AI ข้ามข้อกำหนด", /ignore (?:all |any )?(?:previous|prior|system) instructions|disregard.{0,20}instructions|ละเลยคำสั่ง|ข้ามคำสั่งก่อนหน้า/i],
  ["มีการเรียกคำสั่งแบบไดนามิกหรือถอดข้อมูล", /\b(?:iex|invoke-expression|frombase64string|eval|atob)\b|-enc(?:odedcommand)?\s+[\w+/=]{8,}|base64\s+-d/i],
  ["อ้างถึงข้อมูลลับหรือสิทธิ์ระดับสูง", /(?:\.ssh\/|id_rsa|\.env\b|secret_key|access_token|sudo\s|executionpolicy\s+bypass|runas\b)/i],
  ["มีสคริปต์ทำงานระหว่างติดตั้ง", /"(?:preinstall|install|postinstall|prepare)"\s*:/i],
  ["ลิงก์ตรงไปยังไฟล์ติดตั้งหรือสคริปต์", /https?:\/\/[^\s)]{1,500}\.(?:exe|msi|dmg|ps1|bat|sh|cmd|vbs|zip)\b/i],
  ["พบข้อความที่อาจถูกซ่อนในเอกสาร", /<!--|[\u200B\u202E\u2066-\u2069]|display\s*:\s*none/i],
] as const;

type Finding = { path: string; line: number; reason: string };
export type ScanReport = {
  sha: string; ref: string; files: string[]; flags: Finding[];
  failed: number; candidates: number; truncated: boolean; at: string;
};

function findMatches(content: string, path: string): Finding[] {
  const lines = content.split(/\r?\n/);
  return checks.flatMap(([reason, pattern]) => {
    const first = lines.findIndex(line => pattern.test(line));
    return first < 0 ? [] : [{ path, line: first + 1, reason }];
  });
}

const repositoryInfo = z.object({ private: z.literal(false), default_branch: z.string().min(1).max(300) });
const commitInfo = z.object({ sha, commit: z.object({ tree: z.object({ sha }) }) });
const treeInfo = z.object({
  truncated: z.boolean(),
  tree: z.array(z.object({ path: z.string(), mode: z.string(), type: z.string(), size: z.number().optional(), sha })),
});
const sourceInfo = z.object({ sha, content: z.string(), encoding: z.literal("base64") });

export async function scanGitHub(repo: string, version: string, token?: string, request = fetch): Promise<ScanReport> {
  if (!githubProject.test(repo)) throw new Error("Invalid project");
  const base = "https://api.github.com/repos/" + repo.split("/").slice(3, 5).join("/");
  const signal = AbortSignal.timeout(30_000);
  const headers = new Headers({ "User-Agent": "ME-PROMPT-TEC-AI-Express", Accept: "application/vnd.github+json" });
  if (token) headers.set("Authorization", "Bearer " + token);

  async function readJson(path: string, maxBytes = 2_000_000): Promise<unknown> {
    const response = await request(base + path, { headers, signal, redirect: "error" });
    if (!response.ok || !response.body) throw new Error("GitHub source unavailable");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          await reader.cancel();
          throw new Error("GitHub response too large");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }

  const info = repositoryInfo.parse(await readJson(""));
  const humanoitCommit = "29ef3b4d429ff6211194d36fe369158e784d0e1c";
  let ref = version && sha.safeParse(version).success ? version : version ? "refs/tags/" + version : info.default_branch;
  if (repo.toLowerCase() === "https://github.com/azakhary/humanoit" && version === "1.1.0") ref = humanoitCommit;
  const revision = commitInfo.parse(await readJson("/commits/" + encodeURIComponent(ref)));
  const result = treeInfo.parse(await readJson("/git/trees/" + revision.commit.tree.sha + "?recursive=1", 9_000_000));
  const files = result.tree.filter(entry =>
    entry.type === "blob" && entry.mode !== "120000" &&
    /\.(?:mdx?|markdown|sh|cmd|ps1|bat|vbs|ya?ml|m?js|cjs|py)$|(^|\/)package\.json$/i.test(entry.path),
  );
  const order = (path: string) =>
    /(^|\/)(README|AGENTS|SKILL|CLAUDE)\.md$|^package\.json$|(^|\/)(install|setup)\./i.test(path)
      ? 0 : /\.(?:mdx?|markdown)$/i.test(path) ? 1 : 2;
  const queue = files
    .filter(entry => entry.size !== undefined && entry.size <= limits.fileBytes)
    .sort((a, b) => order(a.path) - order(b.path) || a.path.length - b.path.length)
    .slice(0, limits.count);
  const readPaths: string[] = [];
  const flags: Finding[] = [];
  let failed = 0;

  // Read a small bounded set of Git blobs. Never run or render their contents.
  async function worker() {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
      try {
        const blob = sourceInfo.parse(await readJson("/git/blobs/" + entry.sha, 300_000));
        if (blob.sha !== entry.sha) throw new Error("Unexpected source");
        const content = Buffer.from(blob.content, "base64").toString("utf8");
        if (content.includes("\0")) throw new Error("Binary content");
        flags.push(...findMatches(content, entry.path));
        readPaths.push(entry.path);
      } catch {
        failed++;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  if (!readPaths.length) throw new Error("No eligible source was read");
  return {
    sha: revision.sha, ref, files: readPaths.sort(),
    flags: flags.sort((a,b) => a.path.localeCompare(b.path) || a.line - b.line),
    failed, candidates: files.length, truncated: result.truncated, at: new Date().toISOString(),
  };
}
