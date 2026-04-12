import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "js-yaml";
import { describe, expect, it } from "vitest";
import { IntentIrDocument } from "../src/ir/model";
import { validateIntentIr } from "../src/ir/validateIntentIr";
import { loadIntentIrDocument } from "../src/ir/loadIntentIr";
import { parseReadableDocument } from "../src/readable/parseReadable";
import {
  buildIntentDiffSelectionKey,
  buildProposalReportFromReadable,
  dumpIntentIrDocument,
  exportReadableIntent,
  materializeReadableIntent,
  materializeSelectedIntentDiffs,
  syncReadableIntent,
} from "../src/runtime/synchronizer";
import { buildWorkbenchView } from "../src/runtime/workbench";
import { loadFeedbackReport } from "../src/artifacts/loadFeedbackReport";
import { loadDecisionRecord } from "../src/artifacts/loadDecisionRecord";

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectoryPath = path.dirname(currentFilePath);
const repoRoot = path.resolve(currentDirectoryPath, "..");
const readablePath = path.join(repoRoot, "docs", "examples", "intent-ir-project-readable.sample.md");
const structuredPath = path.join(repoRoot, "schemas", "examples", "intent-ir-project.sample.yaml");
const feedbackPath = path.join(repoRoot, "schemas", "examples", "specstudio-implementation-feedback.sample.yaml");
const decisionPath = path.join(repoRoot, "schemas", "examples", "specstudio-decision-record.sample.yaml");

describe("sync and feedback loop", () => {
  it("keeps generated ids stable when readable items omit explicit ids", () => {
    const markdown = [
      "# 稳定 ID 样例",
      "",
      "## 文档信息",
      "",
      "- 文档标识: doc.stable-id-sample",
      "- 文档名称: 稳定 ID 样例",
      "- 当前状态: draft",
      "",
      "## 项目目标",
      "",
      "### 支持稳定同步",
      "",
      "- 当前状态: active",
      "",
      "让没有显式标识的条目也能稳定 materialize。",
      "",
      "成功标准:",
      "",
      "1. 第二次同步不应产生新的 created/deleted",
    ].join("\n");
    const readable = parseReadableDocument(markdown);
    const firstMaterialized = materializeReadableIntent(readable, undefined, { applyHighRisk: true });
    const secondProposal = buildProposalReportFromReadable(readable, firstMaterialized.outputDocument);

    expect(firstMaterialized.outputDocument.goals[0]?.id.startsWith("auto.")).toBe(true);
    expect(secondProposal.diffReport.summary.created).toBe(0);
    expect(secondProposal.diffReport.summary.deleted).toBe(0);
  });

  it("materialize output survives YAML serialization round-trip", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const result = materializeReadableIntent(readable, current, { applyHighRisk: true });
    const dumped = dumpIntentIrDocument(result.outputDocument);
    const reloaded = load(dumped) as IntentIrDocument;

    expect(result.validation.ok).toBe(true);
    expect(validateIntentIr(reloaded).ok).toBe(true);
  });

  it("exports structured state to readable markdown without semantic drift", () => {
    const current = loadIntentIrDocument(structuredPath);
    const exported = exportReadableIntent(current);
    const reproposal = buildProposalReportFromReadable(exported.readable, current);

    expect(reproposal.diffReport.summary.created).toBe(0);
    expect(reproposal.diffReport.summary.updated).toBe(0);
    expect(reproposal.diffReport.summary.deleted).toBe(0);
  });

  it("keeps readable to yaml to readable round-trip semantically stable", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const materialized = materializeReadableIntent(readable, current, { applyHighRisk: true });
    const exported = exportReadableIntent(materialized.outputDocument);
    const reproposal = buildProposalReportFromReadable(exported.readable, materialized.outputDocument);

    expect(reproposal.diffReport.summary.created).toBe(0);
    expect(reproposal.diffReport.summary.updated).toBe(0);
    expect(reproposal.diffReport.summary.deleted).toBe(0);
  });

  it("workbench merges feedback and decision artifacts into the loop view", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const feedbackReport = loadFeedbackReport(feedbackPath);
    const decisionRecord = loadDecisionRecord(decisionPath);
    const syncResult = syncReadableIntent(readable, current);
    const view = buildWorkbenchView(readable, current, {
      stage: "draft",
      feedbackReport,
      decisionRecord,
      locale: "en",
    });

    expect(["synced", "proposal-required"].includes(syncResult.status)).toBe(true);
    expect(view.panels.feedbackInbox.feedbackReport?.blockingItems.length).toBeGreaterThan(0);
    expect(view.panels.decisionPanel.decisionRecord?.pendingDecisions.length).toBeGreaterThan(0);
    expect(view.nextActions.some((action) => action.toLowerCase().includes("decision"))).toBe(true);
  });

  it("can materialize a single reviewed diff item without applying the full proposal set", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const proposalReport = buildProposalReportFromReadable(readable, current);
    const selected = proposalReport.diffReport.items[0];

    expect(selected).toBeDefined();

    const result = materializeSelectedIntentDiffs(readable, current, {
      selectedDiffs: [
        {
          section: selected!.section,
          itemId: selected!.itemId,
          action: selected!.action,
        },
      ],
    });

    expect(result.appliedDiff.items).toHaveLength(1);
    expect(buildIntentDiffSelectionKey(result.appliedDiff.items[0]!)).toBe(buildIntentDiffSelectionKey(selected!));
    expect(result.skippedDiff.items.length).toBe(proposalReport.diffReport.items.length - 1);
  });

  it("avoids duplicated section prefixes in diff paths and summaries", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const proposalReport = buildProposalReportFromReadable(readable, current);
    const acceptanceDiff = proposalReport.diffReport.items.find((item) => item.itemId === "acceptance.agent-prompt-per-stage");

    expect(acceptanceDiff).toBeDefined();
    expect(acceptanceDiff?.changes.some((change) => change.path.startsWith("acceptance.acceptance."))).toBe(false);
    expect(acceptanceDiff?.changes.some((change) => change.path === "acceptance.agent-prompt-per-stage.title")).toBe(true);
    expect(acceptanceDiff?.changes.some((change) => change.reason === "标题发生变化")).toBe(true);
  });
});