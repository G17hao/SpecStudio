import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "js-yaml";
import { describe, expect, it } from "vitest";
import { IntentIrDocument } from "../src/ir/model";
import { validateIntentIr } from "../src/ir/validateIntentIr";
import { loadIntentIrDocument } from "../src/ir/loadIntentIr";
import { parseReadableDocument } from "../src/readable/parseReadable";
import { dumpIntentIrDocument, materializeReadableIntent, syncReadableIntent } from "../src/runtime/synchronizer";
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
  it("materialize output survives YAML serialization round-trip", () => {
    const readable = parseReadableDocument(readFileSync(readablePath, "utf8"), readablePath);
    const current = loadIntentIrDocument(structuredPath);
    const result = materializeReadableIntent(readable, current, { applyHighRisk: true });
    const dumped = dumpIntentIrDocument(result.outputDocument);
    const reloaded = load(dumped) as IntentIrDocument;

    expect(result.validation.ok).toBe(true);
    expect(validateIntentIr(reloaded).ok).toBe(true);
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
    });

    expect(["synced", "proposal-required"].includes(syncResult.status)).toBe(true);
    expect(view.panels.feedbackInbox.feedbackReport?.blockingItems.length).toBeGreaterThan(0);
    expect(view.panels.decisionPanel.decisionRecord?.pendingDecisions.length).toBeGreaterThan(0);
    expect(view.nextActions.some((action) => action.includes("决策"))).toBe(true);
  });
});