import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadDecisionRecord } from "../src/artifacts/loadDecisionRecord";
import { loadFeedbackReport } from "../src/artifacts/loadFeedbackReport";
import { loadIntentIrDocument } from "../src/ir/loadIntentIr";
import { parseReadableDocument } from "../src/readable/parseReadable";
import { runLocalDeliveryPipeline } from "../src/runtime/delivery";

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectoryPath = path.dirname(currentFilePath);
const repoRoot = path.resolve(currentDirectoryPath, "..");
const cliPath = path.join(repoRoot, "dist", "cli.js");
const readablePath = path.join(repoRoot, "docs", "examples", "intent-ir-project-readable.sample.md");
const structuredPath = path.join(repoRoot, "schemas", "examples", "intent-ir-project.sample.yaml");

function runCli(args: string[]): string {
  return execFileSync(process.execPath, [cliPath, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

describe("local delivery pipeline", () => {
  it("builds structured candidate and updated artifacts from the current readable sample", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const result = runLocalDeliveryPipeline(readable, current, {
      stage: "draft",
      readablePath,
      structuredPath,
      locale: "en",
    });

    expect(result.pipelineStatus).toBe("proposal-required");
    expect(result.structuredCandidate.validationOk).toBe(true);
    expect(result.feedbackReport.evidence.length).toBeGreaterThan(0);
    expect(result.feedbackReport.suggestedRoutes.length).toBeGreaterThan(0);
    expect(result.decisionRecord.pendingDecisions.length).toBeGreaterThan(0);
    const acceptanceDecision = result.decisionRecord.pendingDecisions.find((item) => item.linkedItems?.includes("acceptance.agent-prompt-per-stage"));
    expect(acceptanceDecision).toBeDefined();
    expect(acceptanceDecision?.title.startsWith("Confirm structured change")).toBe(true);
    expect(acceptanceDecision?.title.includes("acceptance.acceptance")).toBe(false);
    expect(result.handoff.nextRoute).toBe("decision-panel");
    expect(result.handoff.pendingHumanActions.length).toBeGreaterThan(0);
    expect(result.stages.some((stage) => stage.name === "update-artifacts")).toBe(true);
  });

  it("CLI submit command writes structured candidate and artifact outputs even when blocked", () => {
    const outputRoot = mkdtempSync(path.join(os.tmpdir(), "specstudio-submit-"));
    const structuredOut = path.join(outputRoot, "submitted.yaml");
    const readableOut = path.join(outputRoot, "submitted.md");
    const feedbackOut = path.join(outputRoot, "feedback.yaml");
    const decisionOut = path.join(outputRoot, "decision.yaml");
    const handoffOut = path.join(outputRoot, "handoff.json");
    let output = "";
    let failed = false;

    try {
      output = runCli([
        "submit",
        readablePath,
        structuredPath,
        "--out-structured",
        structuredOut,
        "--out-readable",
        readableOut,
        "--out-feedback",
        feedbackOut,
        "--out-decision",
        decisionOut,
        "--out-handoff",
        handoffOut,
      ]);
    } catch (error) {
      failed = true;
      output = (error as { stdout?: string }).stdout ?? "";
    }

    const result = JSON.parse(output);

    expect(failed).toBe(true);
    expect(result.pipelineStatus).toBe("proposal-required");
    expect(existsSync(structuredOut)).toBe(true);
    expect(existsSync(readableOut)).toBe(true);
    expect(existsSync(handoffOut)).toBe(true);
    expect(result.handoffOutputPath).toBeTruthy();
    expect(loadFeedbackReport(feedbackOut).evidence.length).toBeGreaterThan(0);
    expect(loadDecisionRecord(decisionOut).pendingDecisions.length).toBeGreaterThan(0);
  });
});