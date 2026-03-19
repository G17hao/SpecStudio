import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectoryPath = path.dirname(currentFilePath);
const repoRoot = path.resolve(currentDirectoryPath, "..");
const cliPath = path.join(repoRoot, "dist", "cli.js");
const structuredPath = path.join(repoRoot, "schemas", "examples", "intent-ir-project.sample.yaml");
const compilationPath = path.join(repoRoot, "schemas", "examples", "intent-ir-project.compilation-template.yaml");
const outputRoot = path.join(repoRoot, "build", ".copilot", "generated-fixture");

function runCli(args: string[]): string {
  return execFileSync(process.execPath, [cliPath, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

describe("code generation", () => {
  it("generates compile-gated source artifacts", () => {
    rmSync(outputRoot, { recursive: true, force: true });

    const result = JSON.parse(
      runCli(["generate", structuredPath, compilationPath, "--out-root", outputRoot]),
    );

    expect(result.readiness.ok).toBe(true);
    expect(result.generatedFiles.length).toBe(4);

    const snapshotPath = path.join(outputRoot, "intent-project.snapshot.ts");
    const gatePath = path.join(outputRoot, "intent-project.compile-gate.ts");

    expect(existsSync(snapshotPath)).toBe(true);
    expect(existsSync(gatePath)).toBe(true);
    expect(readFileSync(snapshotPath, "utf8")).toContain("intentProjectSnapshot");
    expect(readFileSync(gatePath, "utf8")).toContain("assertIntentProjectCompilable");
  });
});