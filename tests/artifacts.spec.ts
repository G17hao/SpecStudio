import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadDecisionRecord } from "../src/artifacts/loadDecisionRecord";
import { loadFeedbackReport } from "../src/artifacts/loadFeedbackReport";
import { summarizeDecisionRecord } from "../src/artifacts/summarizeDecisionRecord";
import { summarizeFeedbackReport } from "../src/artifacts/summarizeFeedbackReport";
import { validateDecisionRecord } from "../src/artifacts/validateDecisionRecord";
import { validateFeedbackReport } from "../src/artifacts/validateFeedbackReport";

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectoryPath = path.dirname(currentFilePath);
const repoRoot = path.resolve(currentDirectoryPath, "..");
const cliPath = path.join(repoRoot, "dist", "cli.js");
const feedbackPath = path.join(repoRoot, "schemas", "examples", "specstudio-implementation-feedback.sample.yaml");
const decisionPath = path.join(repoRoot, "schemas", "examples", "specstudio-decision-record.sample.yaml");

function runCli(args: string[]): string {
  return execFileSync(process.execPath, [cliPath, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

describe("feedback and decision artifacts", () => {
  it("validates the sample feedback report", () => {
    const report = loadFeedbackReport(feedbackPath);
    const validation = validateFeedbackReport(report);
    const summary = summarizeFeedbackReport(report);

    expect(validation.ok).toBe(true);
    expect(summary.blockingItemCount).toBeGreaterThan(0);
  });

  it("validates the sample decision record", () => {
    const record = loadDecisionRecord(decisionPath);
    const validation = validateDecisionRecord(record);
    const summary = summarizeDecisionRecord(record);

    expect(validation.ok).toBe(true);
    expect(summary.pendingDecisionCount).toBeGreaterThan(0);
  });

  it("CLI validate and inspect commands return JSON for artifacts", () => {
    const feedbackValidation = JSON.parse(runCli(["validate-feedback", feedbackPath]));
    const decisionSummary = JSON.parse(runCli(["inspect-decision", decisionPath]));

    expect(feedbackValidation.ok).toBe(true);
    expect(typeof decisionSummary.pendingDecisionCount).toBe("number");
  });

  it("feedback schema validation catches missing implementationAttempt goals", () => {
    const report = loadFeedbackReport(feedbackPath) as any;
    delete report.implementationAttempt.goals;

    const validation = validateFeedbackReport(report);

    expect(validation.ok).toBe(false);
    expect(validation.issues.some((issue) => issue.path.includes("implementationAttempt.goals"))).toBe(true);
  });

  it("decision schema validation catches missing option labels", () => {
    const record = loadDecisionRecord(decisionPath) as any;
    delete record.pendingDecisions[0].options[0].label;

    const validation = validateDecisionRecord(record);

    expect(validation.ok).toBe(false);
    expect(validation.issues.some((issue) => issue.path.includes("pendingDecisions.0.options.0.label"))).toBe(true);
  });
});