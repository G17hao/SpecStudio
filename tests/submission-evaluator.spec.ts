import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadDecisionRecord } from "../src/artifacts/loadDecisionRecord";
import { loadFeedbackReport } from "../src/artifacts/loadFeedbackReport";
import { loadIntentIrDocument } from "../src/ir/loadIntentIr";
import { parseReadableDocument } from "../src/readable/parseReadable";
import { evaluateSubmission } from "../src/runtime/submissionEvaluator";

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectoryPath = path.dirname(currentFilePath);
const repoRoot = path.resolve(currentDirectoryPath, "..");
const cliPath = path.join(repoRoot, "dist", "cli.js");
const readablePath = path.join(repoRoot, "docs", "examples", "intent-ir-project-readable.sample.md");
const structuredPath = path.join(repoRoot, "schemas", "examples", "intent-ir-project.sample.yaml");
const feedbackPath = path.join(repoRoot, "schemas", "examples", "specstudio-implementation-feedback.sample.yaml");
const decisionPath = path.join(repoRoot, "schemas", "examples", "specstudio-decision-record.sample.yaml");

function runCli(args: string[]): string {
  return execFileSync(process.execPath, [cliPath, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

describe("submission evaluator", () => {
  it("produces a review-mode assessment with blockers from feedback and decisions", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const feedbackReport = loadFeedbackReport(feedbackPath);
    const decisionRecord = loadDecisionRecord(decisionPath);
    const result = evaluateSubmission(readable, current, {
      stage: "draft",
      feedbackReport,
      decisionRecord,
    });

    expect(result.mode).toBe("review");
    expect(result.evaluationStatus).toBe("blocked");
    expect(result.summary.totalPendingEdits).toBeGreaterThan(0);
    expect(result.summary.backendBlockerCount).toBeGreaterThan(0);
    expect(result.summary.unresolvedDecisionCount).toBeGreaterThan(0);
    expect(result.summary.canSubmit).toBe(false);
    expect(result.clarificationQuestions.some((question) => question.source === "feedback-report-item")).toBe(true);
    expect(result.blockingReasons.some((reason) => reason.source === "feedback-report-item")).toBe(true);
    expect(result.blockingReasons.some((reason) => reason.title.includes("Missing dedicated feedback artifact model"))).toBe(false);
    expect(result.blockingReasons.some((reason) => reason.title.includes("Missing dedicated workbench UI"))).toBe(false);
  });

  it("ignores resolved feedback blockers when counting backend blockers", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const feedbackReport = loadFeedbackReport(feedbackPath);
    const resolvedFeedbackReport = {
      ...feedbackReport,
      blockingItems: feedbackReport.blockingItems.map((item) => ({
        ...item,
        status: "resolved",
      })),
    };

    const result = evaluateSubmission(readable, current, {
      stage: "draft",
      feedbackReport: resolvedFeedbackReport,
    });

    expect(result.summary.backendBlockerCount).toBe(0);
    expect(result.clarificationQuestions.some((question) => question.source === "feedback-report-item")).toBe(false);
    expect(result.blockingReasons.some((reason) => reason.source === "feedback-report-item")).toBe(false);
  });

  it("CLI evaluate-submission command returns JSON and non-zero status when submission is not ready", () => {
    let output = "";
    let failed = false;

    try {
      output = runCli([
        "evaluate-submission",
        readablePath,
        structuredPath,
        "--stage",
        "draft",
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
    expect(result.mode).toBe("review");
    expect(result.evaluationStatus).toBe("blocked");
    expect(Array.isArray(result.pendingEdits)).toBe(true);
    expect(Array.isArray(result.suggestedNextSteps)).toBe(true);
  });
});