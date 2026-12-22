import { describe, expect, it } from "vitest";
import { parseProcessArgs, UsageError } from "../scripts/process-args";

describe("parseProcessArgs", () => {
  it("takes an output folder and one or more recordings", () => {
    const args = parseProcessArgs(["--out", "bundles", "a.mp4", "b.mp4"]);
    expect(args.outDir).toBe("bundles");
    expect(args.recordings).toEqual(["a.mp4", "b.mp4"]);
  });

  it("defaults to the most accurate model, headless, with the app's own frame settings", () => {
    const args = parseProcessArgs(["--out", "bundles", "a.mp4"]);
    expect(args.model).toBe("small.en");
    expect(args.headed).toBe(false);
    expect(args.intervalSec).toBeUndefined();
    expect(args.frameCap).toBeUndefined();
  });

  it("accepts a model, frame settings and --headed in any position", () => {
    const args = parseProcessArgs(["a.mp4", "--headed", "--model", "tiny.en", "--interval", "1.5", "--cap", "200", "--out", "o"]);
    expect(args).toEqual({
      outDir: "o",
      recordings: ["a.mp4"],
      model: "tiny.en",
      headed: true,
      intervalSec: 1.5,
      frameCap: 200,
    });
  });

  it("refuses a run with no output folder", () => {
    expect(() => parseProcessArgs(["a.mp4"])).toThrow(UsageError);
  });

  it("refuses a run with no recordings", () => {
    expect(() => parseProcessArgs(["--out", "o"])).toThrow(UsageError);
  });

  it("refuses a model the app does not offer, naming the ones it does", () => {
    expect(() => parseProcessArgs(["--out", "o", "--model", "large", "a.mp4"])).toThrow(/tiny\.en, base\.en, small\.en/);
  });

  it("refuses an unknown flag rather than treating it as a recording", () => {
    expect(() => parseProcessArgs(["--out", "o", "--fast", "a.mp4"])).toThrow(/--fast/);
  });

  it("refuses a flag with its value missing", () => {
    expect(() => parseProcessArgs(["a.mp4", "--out"])).toThrow(/--out/);
  });

  it("refuses frame settings that are not usable numbers", () => {
    expect(() => parseProcessArgs(["--out", "o", "--interval", "soon", "a.mp4"])).toThrow(/--interval/);
    expect(() => parseProcessArgs(["--out", "o", "--cap", "1", "a.mp4"])).toThrow(/--cap/);
  });
});
