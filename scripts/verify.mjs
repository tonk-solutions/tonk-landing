#!/usr/bin/env node
/**
 * Deterministic runtime verification for herdr-flow (repos.tonk-landing "verify").
 *
 * Builds and starts the landing through Playwright's webServer, runs the e2e suite
 * (desktop + mobile) with the system Chromium configured in playwright.config.ts,
 * and writes logs, the JSON/HTML report, screenshots and traces under
 * .herdr/verify (or HERDR_VERIFY_ARTIFACTS_DIR). Exit 0 only if Playwright passes.
 *
 * Run: npm run verify
 */
import { spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function artifactsDir() {
  const raw = process.env.HERDR_VERIFY_ARTIFACTS_DIR?.trim();
  if (!raw) return resolve(ROOT, ".herdr", "verify");
  return isAbsolute(raw) ? raw : resolve(ROOT, raw);
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((err) => (err ? reject(err) : resolvePort(port)));
    });
    server.on("error", reject);
  });
}

function run(command, args, env, log) {
  return new Promise((resolveRun) => {
    const child = spawn(command, args, {
      cwd: ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", (chunk) => {
      process.stdout.write(chunk);
      log.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      process.stderr.write(chunk);
      log.write(chunk);
    });
    child.on("error", (err) => {
      const message = "verify: failed to start " + command + ": " + err.message + "\n";
      process.stderr.write(message);
      log.write(message);
      resolveRun(1);
    });
    child.on("close", (code, signal) => {
      if (signal) {
        const message = "verify: " + command + " terminated by " + signal + "\n";
        process.stderr.write(message);
        log.write(message);
        resolveRun(1);
        return;
      }
      resolveRun(code ?? 1);
    });
  });
}

async function main() {
  const artifacts = artifactsDir();
  rmSync(artifacts, { recursive: true, force: true });
  mkdirSync(artifacts, { recursive: true });

  const port = String(await freePort());
  const logPath = resolve(artifacts, "verify.log");
  const log = createWriteStream(logPath);
  const started = new Date().toISOString();
  log.write("verify: start " + started + "\n");
  log.write("verify: artifacts " + (relative(ROOT, artifacts) || ".") + "\n");
  log.write("verify: port " + port + "\n");

  const env = { ...process.env };
  delete env.PLAYWRIGHT_BASE_URL;
  env.PLAYWRIGHT_PORT = port;
  env.HERDR_VERIFY_ARTIFACTS_DIR = artifacts;
  env.PLAYWRIGHT_JSON_OUTPUT_NAME = resolve(artifacts, "playwright-report.json");
  env.PLAYWRIGHT_HTML_OUTPUT_DIR = resolve(artifacts, "html-report");
  env.PLAYWRIGHT_HTML_OPEN = "never";

  const playwrightBin = resolve(ROOT, "node_modules", ".bin", "playwright");
  const hasBin = existsSync(playwrightBin);
  const command = hasBin ? playwrightBin : "npx";
  const args = [
    ...(hasBin ? [] : ["playwright"]),
    "test",
    "-c",
    "playwright.verify.config.ts",
    "--reporter=list,json,html",
    "--trace=on",
    "--output",
    resolve(artifacts, "test-results"),
  ];

  const code = await run(command, args, env, log);
  const ok = code === 0;
  const summary = {
    ok,
    exit_code: code,
    started_at: started,
    finished_at: new Date().toISOString(),
    command: "npm run verify",
    port: Number(port),
    artifacts_dir: relative(ROOT, artifacts) || ".",
  };
  writeFileSync(resolve(artifacts, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  log.write("verify: " + (ok ? "passed" : "failed") + " (exit " + code + ")\n");
  await new Promise((done) => log.end(done));
  if (!ok) {
    console.error("verify: Playwright e2e failed (exit " + code + ")");
    process.exit(code === 0 ? 1 : code);
  }
  console.log("verify: Playwright e2e passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(
    "verify: unexpected error: " + (err instanceof Error ? err.message.slice(0, 300) : "unknown"),
  );
  process.exit(1);
});
