/**
 * Arguments for `npm run process`. Kept apart from the driver so the unit
 * tests can reach every refusal without starting a browser.
 */

export const MODEL_NAMES = ["tiny.en", "base.en", "small.en"] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

export interface ProcessArgs {
  outDir: string;
  recordings: string[];
  model: ModelName;
  headed: boolean;
  /** Absent means the app's own default. */
  intervalSec: number | undefined;
  frameCap: number | undefined;
}

export const USAGE =
  "usage: npm run process -- --out <dir> [--model tiny.en|base.en|small.en] " +
  "[--interval <sec>] [--cap <n>] [--headed] <recording>...";

export class UsageError extends Error {
  constructor(problem: string) {
    super(`${problem}\n${USAGE}`);
    this.name = "UsageError";
  }
}

const VALUE_FLAGS = new Set(["--out", "--model", "--interval", "--cap"]);

function isModelName(value: string): value is ModelName {
  return (MODEL_NAMES as readonly string[]).includes(value);
}

export function parseProcessArgs(argv: readonly string[]): ProcessArgs {
  const values = new Map<string, string>();
  const recordings: string[] = [];
  let headed = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--headed") {
      headed = true;
    } else if (VALUE_FLAGS.has(arg)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) throw new UsageError(`${arg} needs a value`);
      values.set(arg, value);
      i += 1;
    } else if (arg.startsWith("--")) {
      throw new UsageError(`unknown option ${arg}`);
    } else {
      recordings.push(arg);
    }
  }

  const outDir = values.get("--out");
  if (outDir === undefined) throw new UsageError("--out is required");
  if (recordings.length === 0) throw new UsageError("no recordings given");

  const model = values.get("--model") ?? "small.en";
  if (!isModelName(model)) {
    throw new UsageError(`--model ${model} is not offered; choose one of ${MODEL_NAMES.join(", ")}`);
  }

  const interval = values.get("--interval");
  const intervalSec = interval === undefined ? undefined : Number(interval);
  if (intervalSec !== undefined && !(Number.isFinite(intervalSec) && intervalSec >= 0)) {
    throw new UsageError(`--interval ${interval} is not a number of seconds`);
  }

  const cap = values.get("--cap");
  const frameCap = cap === undefined ? undefined : Number(cap);
  if (frameCap !== undefined && !(Number.isInteger(frameCap) && frameCap >= 2)) {
    throw new UsageError(`--cap ${cap} is not a whole number of at least 2`);
  }

  return { outDir, recordings, model, headed, intervalSec, frameCap };
}
