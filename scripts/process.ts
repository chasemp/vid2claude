/**
 * Runs recordings through the real app from a terminal, one bundle per file.
 *
 *   npm run process -- --out <dir> [--model tiny.en|base.en|small.en]
 *                      [--interval <sec>] [--cap <n>] [--headed] <recording>...
 *
 * This is not a second implementation: it serves the app, opens it in a
 * browser, hands each recording to the file picker and saves what the Download
 * button would have saved. A bundle made here and a bundle made on a phone come
 * from the same code.
 *
 * Each recording gets its own folder under --out, named after the recording,
 * because the bundle's own name is the minute it was made and a batch finishes
 * several inside one minute.
 *
 * The browser is the installed Google Chrome, not Playwright's Chromium:
 * Chromium ships without the H.264 and AAC decoders that every phone recorder
 * uses, so it refuses the recordings this tool exists for.
 */

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { unzipSync } from "fflate";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";
import { validateBundle } from "./bundle-rules";
import { parseProcessArgs, UsageError, type ProcessArgs } from "./process-args";

const PORT = 5198;
const PER_FILE_TIMEOUT_MS = 45 * 60_000;

interface Outcome {
  recording: string;
  ok: boolean;
  detail: string;
}

async function configure(page: Page, args: ProcessArgs): Promise<void> {
  // The settings sit in a closed <details>; a control inside it cannot be operated until it is open.
  await page.locator("details", { has: page.locator("#model") }).evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await page.selectOption("#model", `onnx-community/whisper-${args.model}`);
  await page.locator("#include-log").setChecked(true);
  if (args.intervalSec !== undefined) {
    await page.fill("#interval", String(args.intervalSec));
    await page.dispatchEvent("#interval", "change");
  }
  if (args.frameCap !== undefined) {
    await page.fill("#cap", String(args.frameCap));
    await page.dispatchEvent("#cap", "change");
  }
}

async function processOne(page: Page, recording: string, args: ProcessArgs): Promise<Outcome> {
  const stem = basename(recording, extname(recording));
  const target = join(args.outDir, stem);
  if (existsSync(target)) {
    return { recording, ok: false, detail: `${target} already exists; not overwriting it` };
  }

  await page.reload();
  await page.waitForSelector("#choose");
  await configure(page, args);

  const chooser = page.waitForEvent("filechooser");
  await page.click("#choose");
  await (await chooser).setFiles(recording);
  await page.fill("#title", stem);
  await page.click("#start");

  // The run ends with a result, or with an error notice and no result.
  const finished = await page
    .waitForFunction(
      () => {
        const result = document.querySelector("#result");
        if (result && !result.classList.contains("hidden") && result.querySelector("#download")) return "ok";
        const progress = document.querySelector("#progress");
        const failed = document.querySelector("#notices .notice.error");
        if (failed && progress?.classList.contains("hidden")) return "failed";
        return false;
      },
      undefined,
      { timeout: PER_FILE_TIMEOUT_MS, polling: 1000 },
    )
    .then((handle) => handle.jsonValue());

  const notices = (await page.locator("#notices").innerText()).trim();
  if (finished !== "ok") {
    return { recording, ok: false, detail: notices || "the run ended without a bundle" };
  }

  const download = page.waitForEvent("download");
  await page.click("#download");
  const saved = await (await download).path();
  const entries = unzipSync(new Uint8Array(readFileSync(saved)));

  // The ZIP holds one top-level folder (the bundle's own name). Drop it: the
  // target folder is already this recording's.
  const files = new Map<string, Uint8Array>();
  for (const [name, bytes] of Object.entries(entries)) {
    if (name.endsWith("/")) continue;
    files.set(name, bytes);
    const inner = name.split("/").slice(1).join("/");
    const dest = join(target, inner);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }

  const report = validateBundle({ files });
  const summary = (await page.locator("#result p.muted").first().innerText()).replace(/\s+/g, " ").trim();
  const problems = report.errors.length > 0 ? ` INVALID: ${report.errors.join("; ")}` : "";
  const warned = notices ? ` warnings: ${notices.replace(/\s+/g, " ")}` : "";
  return { recording, ok: report.errors.length === 0, detail: `${target} — ${summary}${problems}${warned}` };
}

async function main(): Promise<void> {
  let args: ProcessArgs;
  try {
    args = parseProcessArgs(process.argv.slice(2));
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    console.error(err.message);
    process.exit(2);
  }

  const recordings = args.recordings.map((path) => resolve(path));
  for (const path of recordings) {
    if (!existsSync(path) || !statSync(path).isFile()) {
      console.error(`not a file: ${path}`);
      process.exit(2);
    }
  }
  mkdirSync(args.outDir, { recursive: true });

  let server: ViteDevServer | null = null;
  let browser: Browser | null = null;
  const outcomes: Outcome[] = [];
  try {
    server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: "warn" });
    await server.listen();
    browser = await chromium.launch({
      channel: "chrome",
      headless: !args.headed,
      args: ["--autoplay-policy=no-user-gesture-required", "--enable-unsafe-webgpu"],
    });
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    await page.goto(`http://localhost:${PORT}/`);

    for (const recording of recordings) {
      const started = Date.now();
      console.log(`... ${basename(recording)}`);
      let outcome: Outcome;
      try {
        outcome = await processOne(page, recording, args);
      } catch (err) {
        outcome = { recording, ok: false, detail: (err as Error).message.split("\n")[0] ?? "failed" };
      }
      const secs = ((Date.now() - started) / 1000).toFixed(0);
      console.log(`${outcome.ok ? "OK  " : "FAIL"} ${basename(recording)} (${secs}s) ${outcome.detail}`);
      outcomes.push(outcome);
    }
  } finally {
    await browser?.close();
    await server?.close();
  }

  const failed = outcomes.filter((o) => !o.ok).length;
  console.log(`${outcomes.length - failed} of ${outcomes.length} recordings produced a valid bundle`);
  process.exit(failed === 0 ? 0 : 1);
}

void main();
