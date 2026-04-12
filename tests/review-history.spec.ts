import os from "node:os";
import path from "node:path";
import { mkdtempSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  appendReviewHistoryEntry,
  getLatestReviewTimestamp,
  getReviewHistoryForEntity,
  loadReviewHistory,
} from "../src/runtime/reviewHistory";

describe("review history", () => {
  it("appends and reloads persisted review history entries", () => {
    const outputRoot = mkdtempSync(path.join(os.tmpdir(), "specstudio-history-"));
    const historyPath = path.join(outputRoot, "review-history.json");

    appendReviewHistoryEntry(historyPath, {
      entityKind: "diff",
      entityId: "goals.goal-1.update",
      action: "applied",
      summary: "Applied a reviewed diff item.",
    });

    const history = loadReviewHistory(historyPath);

    expect(history.entries).toHaveLength(1);
    expect(history.entries[0]?.entityKind).toBe("diff");
  });

  it("queries recent history for a specific entity", () => {
    const outputRoot = mkdtempSync(path.join(os.tmpdir(), "specstudio-history-"));
    const historyPath = path.join(outputRoot, "review-history.json");

    appendReviewHistoryEntry(historyPath, {
      entityKind: "decision",
      entityId: "decision-1",
      action: "confirmed",
      summary: "Confirmed the recommended option.",
    });
    appendReviewHistoryEntry(historyPath, {
      entityKind: "decision",
      entityId: "decision-1",
      action: "revisited",
      summary: "Reviewed the decision again.",
    });

    const entries = loadReviewHistory(historyPath).entries;
    const recent = getReviewHistoryForEntity(entries, "decision", "decision-1", 1);

    expect(recent).toHaveLength(1);
    expect(recent[0]?.action).toBe("revisited");
    expect(getLatestReviewTimestamp(entries, "decision", "decision-1")).toBeTruthy();
  });
});