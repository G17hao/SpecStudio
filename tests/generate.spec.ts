import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadCompilationSpec } from "../src/ir/loadCompilationSpec";
import { loadIntentIrDocument } from "../src/ir/loadIntentIr";
import { generateIntentProject } from "../src/runtime/generator";

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectoryPath = path.dirname(currentFilePath);
const repoRoot = path.resolve(currentDirectoryPath, "..");
const cliPath = path.join(repoRoot, "dist", "cli.js");
const structuredPath = path.join(repoRoot, "schemas", "examples", "intent-ir-project.sample.yaml");
const compilationPath = path.join(repoRoot, "schemas", "examples", "intent-ir-project.compilation-template.yaml");
const feedbackPath = path.join(repoRoot, "schemas", "examples", "specstudio-implementation-feedback.sample.yaml");
const decisionPath = path.join(repoRoot, "schemas", "examples", "specstudio-decision-record.sample.yaml");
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

  it("blocks generation when feedback or decision artifacts still contain unresolved items", () => {
    let output = "";
    let failed = false;

    try {
      output = runCli([
        "generate",
        structuredPath,
        compilationPath,
        "--feedback",
        feedbackPath,
        "--decision",
        decisionPath,
      ]);
    } catch (error) {
      failed = true;
      output = (error as { stdout?: string }).stdout ?? "";
    }

    const result = JSON.parse(output);

    expect(failed).toBe(true);
    expect(result.readiness.ok).toBe(false);
    expect(result.readiness.blockingItems.some((item: string) => item.startsWith("feedback."))).toBe(true);
    expect(result.readiness.blockingItems.some((item: string) => item.startsWith("decisionRecord."))).toBe(true);
  });

  it("blocks generation when a verification acceptance item lacks compile mapping", () => {
    const document = loadIntentIrDocument(structuredPath);
    const compilationSpec = loadCompilationSpec(compilationPath);
    document.goals[0].verification = ["acceptance.missing-mapping"];

    const result = generateIntentProject(document, compilationSpec, { outRoot: outputRoot });

    expect(result.readiness.ok).toBe(false);
    expect(result.readiness.blockingItems).toContain("acceptance.acceptance.missing-mapping:missing");
  });
});