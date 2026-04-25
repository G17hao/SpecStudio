import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadDecisionRecord } from "../src/artifacts/loadDecisionRecord";
import { loadFeedbackReport } from "../src/artifacts/loadFeedbackReport";
import { loadIntentIrDocument } from "../src/ir/loadIntentIr";
import { parseReadableDocument } from "../src/readable/parseReadable";
import { buildWorkbenchView } from "../src/runtime/workbench";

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

describe("workbench aggregation", () => {
  it("builds a unified workbench view from readable and structured state", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const feedbackReport = loadFeedbackReport(feedbackPath);
    const decisionRecord = loadDecisionRecord(decisionPath);
    const view = buildWorkbenchView(readable, current, {
      stage: "draft",
      readablePath,
      structuredPath,
      feedbackReport,
      decisionRecord,
      locale: "en",
    });

    expect(view.metadata.stage).toBe("draft");
    expect(view.readable.sectionCount).toBeGreaterThan(0);
    expect(view.panels.submissionEvaluator.mode).toBe("review");
    expect(view.panels.submissionEvaluator.evaluationStatus).toBe("blocked");
    expect(view.panels.submissionEvaluator.proposalRequiredEdits.length).toBeGreaterThanOrEqual(0);
    expect(view.panels.requirementWorkbench.sectionStatuses.length).toBe(9);
    expect(Array.isArray(view.panels.requirementWorkbench.pendingQuestions)).toBe(true);
    expect(view.panels.structuredDiffPreview.summary).toBeDefined();
    expect(Array.isArray(view.panels.decisionPanel.pendingEntries)).toBe(true);
    expect(view.panels.feedbackInbox.feedbackReport?.blockingItems.length).toBeGreaterThan(0);
    expect(view.panels.feedbackInbox.feedbackReport?.blockingItems.some((item) => item.title.includes("Missing dedicated feedback artifact model"))).toBe(false);
    expect(view.panels.feedbackInbox.feedbackReport?.blockingItems.some((item) => item.title.includes("Missing dedicated workbench UI"))).toBe(false);
    expect(view.panels.decisionPanel.decisionRecord?.pendingDecisions.length).toBeGreaterThan(0);
    const acceptanceProposal = view.panels.decisionPanel.pendingEntries.find((entry) => entry.linkedItemId === "acceptance.agent-prompt-per-stage");
    expect(acceptanceProposal).toBeDefined();
    expect(acceptanceProposal?.title.includes("acceptance.")).toBe(false);
    expect(acceptanceProposal?.summary.includes("结构层正式状态")).toBe(true);
    expect(view.panels.deliveryHandoff.pipelineStatus).toBe("blocked");
    expect(view.panels.deliveryHandoff.pendingHumanActions.length).toBeGreaterThan(0);
    expect(Array.isArray(view.nextActions)).toBe(true);
  });

  it("drops resolved feedback blockers from inbox and pending entries", () => {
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

    const view = buildWorkbenchView(readable, current, {
      stage: "draft",
      feedbackReport: resolvedFeedbackReport,
      locale: "en",
    });

    expect(view.panels.feedbackInbox.totalOpenIssues).toBe(0);
    expect(view.panels.feedbackInbox.feedbackReport?.blockingItems).toHaveLength(0);
    expect(view.panels.decisionPanel.pendingEntries.some((entry) => entry.source === "feedback-report-item")).toBe(false);
  });

  it("CLI workbench command returns aggregated JSON", () => {
    const output = JSON.parse(
      runCli([
        "workbench",
        readablePath,
        structuredPath,
        "--stage",
        "draft",
        "--feedback",
        feedbackPath,
        "--decision",
        decisionPath,
      ]),
    );

    expect(output.metadata.intentId).toBeTruthy();
    expect(output.panels.submissionEvaluator.evaluationStatus).toBeTruthy();
    expect(output.panels.requirementWorkbench.stage).toBe("draft");
    expect(typeof output.panels.structuredDiffPreview.summary.updated).toBe("number");
    expect(Array.isArray(output.panels.feedbackInbox.allOpenIssues)).toBe(true);
    expect(Array.isArray(output.panels.feedbackInbox.feedbackReport.blockingItems)).toBe(true);
    expect(output.panels.deliveryHandoff.nextRoute).toBeTruthy();
    expect(Array.isArray(output.nextActions)).toBe(true);
  });
});