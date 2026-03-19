import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectoryPath = path.dirname(currentFilePath);
const repoRoot = path.resolve(currentDirectoryPath, "..");
const cliPath = path.join(repoRoot, "dist", "cli.js");
const readablePath = path.join(repoRoot, "docs", "examples", "intent-ir-project-readable.sample.md");
const structuredPath = path.join(repoRoot, "schemas", "examples", "intent-ir-project.sample.yaml");

function runCli(args: string[]): string {
  if (!existsSync(cliPath)) {
    throw new Error("Missing dist/cli.js. Run npm run build before npm run test.");
  }

  return execFileSync(process.execPath, [cliPath, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

describe("compile readiness", () => {
  it("keeps the built CLI entry available", () => {
    expect(existsSync(cliPath)).toBe(true);
  });

  it("parses the readable sample", () => {
    const parsed = JSON.parse(runCli(["parse", readablePath]));

    expect(parsed.title).toBe("Intent IR 项目可读文档层示例");
    expect(parsed.sections.length).toBeGreaterThan(0);
  });

  it("validates the structured sample", () => {
    const report = JSON.parse(runCli(["validate-ir", structuredPath]));

    expect(report.ok).toBe(true);
    expect(report.stats.unresolvedReferences).toBe(0);
  });

  it("surfaces cross-layer deltas as a reviewable diff", () => {
    const diff = JSON.parse(runCli(["diff", readablePath, structuredPath]));

    expect(diff.summary.created).toBe(0);
    expect(diff.summary.deleted).toBe(0);
    expect(typeof diff.summary.updated).toBe("number");
    expect(typeof diff.summary.confirmationRequired).toBe("number");
  });
});