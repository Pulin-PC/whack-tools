import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isValidHeader, stripPrefix } from "../lib/categories.js";
import { classifyRules } from "../lib/classify-rules.js";
import { splitReadme, covered, headingsOf, generateReadme } from "../lib/readme/readme.js";
import { detectProfile } from "../lib/readme/profiles.js";
import { scanRepo } from "../lib/readme/scan.js";

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "whack.js");
const env = { ...process.env, WHACK_PROVIDER: "rules", WHACK_NONINTERACTIVE: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };

function tmpRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whack-"));
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: dir });
  for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), c); }
  return dir;
}
const sh = (dir, ...a) => execFileSync("git", a, { cwd: dir, env, encoding: "utf8" });

test("commit header format", () => {
  assert.ok(isValidHeader("whack: add google login"));
  assert.ok(isValidHeader("unbreak(api): resolve API timeout issue"));
  assert.ok(isValidHeader("Merge branch 'x'"));
  assert.ok(!isValidHeader("fix: thing"));
  assert.ok(!isValidHeader("whack:no space"));
  assert.equal(stripPrefix("feat(ui): add button"), "add button");
});

const f = (p, status, added, removed) => ({ path: p, status, added, removed });

test("rules: docs only -> scribble", () => {
  const r = classifyRules([f("docs/install.md", "M", 10, 2), f("README.md", "M", 3, 1)]);
  assert.equal(r.type, "scribble");
});

test("rules: tests only -> checkpoint", () => {
  assert.equal(classifyRules([f("test/login.test.js", "A", 40, 0)]).type, "checkpoint");
});

test("rules: new source file with a function -> whack", () => {
  const diff = "diff --git a/src/auth.js b/src/auth.js\n+++ b/src/auth.js\n+export async function googleLogin(req) {\n+  return 1\n+}\n";
  const r = classifyRules([f("src/auth.js", "A", 30, 0)], diff);
  assert.equal(r.type, "whack");
  assert.match(r.description, /googleLogin/);
});

test("rules: small guarded edit -> unbreak", () => {
  const diff = "diff --git a/server/api.js b/server/api.js\n+++ b/server/api.js\n-  const t = res.data.items\n+  const t = res?.data?.items ?? [] // fix crash on timeout\n";
  assert.equal(classifyRules([f("server/api.js", "M", 1, 1)], diff).type, "unbreak");
});

test("rules: model training code -> brainwave", () => {
  const diff = "diff --git a/ml/train.py b/ml/train.py\n+++ b/ml/train.py\n+import torch\n+model.fit(x, y)\n";
  assert.equal(classifyRules([f("ml/train.py", "A", 50, 0)], diff).type, "brainwave");
});

test("rules: rename -> blueprint", () => {
  assert.equal(classifyRules([{ path: "src/core/user.js", oldPath: "src/user.js", status: "R", added: 0, removed: 0 }]).type, "blueprint");
});

test("rules: mixed feature + tests is flagged as ambiguous with a split", () => {
  const diff = "diff --git a/src/pay.js b/src/pay.js\n+++ b/src/pay.js\n+export function refund() {}\n";
  const r = classifyRules([f("src/pay.js", "A", 60, 0), f("test/pay.test.js", "A", 60, 0)], diff);
  assert.equal(r.type, "whack");
  assert.ok(r.secondary.includes("checkpoint"));
  assert.ok(r.split && r.split.length === 2);
});

test("readme: block split keeps human text", () => {
  const md = "# App\n\nHuman intro.\n\n---\n\n<!-- whack:readme:start hash=abc profile=web-app -->\n## Setup\nx\n<!-- whack:readme:end -->\n";
  const s = splitReadme(md);
  assert.equal(s.human, "# App\n\nHuman intro.");
  assert.equal(s.hash, "abc");
});

test("readme: covered() treats synonyms as the same section", () => {
  const h = headingsOf("# X\n## 🚀 Getting started\n## How it works\n");
  assert.ok(covered("Setup", h));
  assert.ok(covered("Architecture", h));
  assert.ok(!covered("Evaluation & Metrics", h));
});

test("profiles: ML, fintech, dev tool and agent repos are told apart", () => {
  const base = { description: "", problem: "", readme: "", deps: [], files: [], tech: [], manifests: {}, has: {} };
  assert.equal(detectProfile({ ...base, tech: ["PyTorch"], has: { notebooks: true }, files: ["train.py", "eval.ipynb"] }).profile, "ai-ml");
  assert.equal(detectProfile({ ...base, tech: ["Razorpay", "Express"], problem: "UPI payment and transaction ledger with fraud alerts" }).profile, "fintech");
  assert.equal(detectProfile({ ...base, manifests: { "package.json": { bin: "cli.js" } }, problem: "a git hook cli" }).profile, "dev-tool");
  assert.equal(detectProfile({ ...base, tech: ["MCP", "Claude API", "Cloudflare Workers"], problem: "voice assistant agent with MCP tools" }).profile, "ai-agent");
});

test("readme offline: preserves the human README, adds only missing sections, and is idempotent", async () => {
  const dir = tmpRepo({
    "README.md": "# Pay\n\nOur notes.\n\n## Getting started\nrun it\n",
    "package.json": JSON.stringify({ name: "upi-pay", description: "UPI split payments", dependencies: { razorpay: "1", express: "4" }, scripts: { start: "node server.js" } }),
    "server.js": "app.post('/pay', ()=>{})\n",
    "PROBLEM_STATEMENT.md": "Build a UPI payment splitter that tracks every transaction.\n",
  });
  sh(dir, "add", "-A");
  const r = await generateReadme(dir, { offline: true });
  assert.equal(r.profile, "fintech");
  assert.ok(r.readme.startsWith("# Pay\n\nOur notes.\n\n## Getting started\nrun it"));
  assert.ok(!r.sections.includes("Setup"), "Setup is already covered by Getting started");
  fs.writeFileSync(path.join(dir, "README.md"), r.readme);
  const again = await generateReadme(dir, { offline: true });
  assert.equal(again.changed, false);
});

test("hook: -m message without a prefix gets one (non-interactive)", () => {
  const dir = tmpRepo({ "a.txt": "x" });
  sh(dir, "add", "-A"); sh(dir, "commit", "-qm", "init");
  execFileSync("node", [BIN, "install", dir, "--no-npm", "--no-action"], { env, encoding: "utf8" });
  sh(dir, "add", "-A"); sh(dir, "commit", "-qm", "set up tooling");
  assert.equal(sh(dir, "log", "-1", "--format=%s").trim(), "blueprint: set up tooling");
  fs.mkdirSync(path.join(dir, "docs")); fs.writeFileSync(path.join(dir, "docs/guide.md"), "# Guide\n");
  sh(dir, "add", "-A");
  sh(dir, "commit", "-qm", "write the guide");
  assert.equal(sh(dir, "log", "-1", "--format=%s").trim(), "scribble: write the guide");
  // an already-valid message is left exactly as typed
  fs.writeFileSync(path.join(dir, "docs/guide.md"), "# Guide\nmore\n");
  sh(dir, "add", "-A");
  sh(dir, "commit", "-qm", "polish: my own words");
  assert.equal(sh(dir, "log", "-1", "--format=%s").trim(), "polish: my own words");
});

test("scan: ignores .whack and finds languages", () => {
  const dir = tmpRepo({ "main.py": "print(1)", ".whack/bin/whack.js": "x", "requirements.txt": "torch==2\npandas\n" });
  const facts = scanRepo(dir);
  assert.ok(!facts.files.some(x => x.startsWith(".whack")));
  assert.ok(facts.tech.includes("PyTorch"));
});
