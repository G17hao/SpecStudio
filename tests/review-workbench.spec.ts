import { describe, expect, it } from "vitest";
import { FeedbackBlockingItem, PendingDecisionRecord } from "../src/artifacts/model";
import { IntentIrItemDiff } from "../src/ir/model";
import {
  filterAndSortDecisionItems,
  filterAndSortDiffItems,
  filterAndSortFeedbackItems,
  summarizeReviewHistory,
} from "../src/runtime/reviewWorkbench";
import { ReviewHistoryEntry } from "../src/runtime/reviewHistory";

describe("review workbench helpers", () => {
  const history: ReviewHistoryEntry[] = [
    {
      entryId: "history.1",
      timestamp: "2026-04-12T10:00:00.000Z",
      entityKind: "diff",
      entityId: "goals.goal-1.update",
      action: "applied",
      summary: "Applied diff",
    },
    {
      entryId: "history.2",
      timestamp: "2026-04-12T11:00:00.000Z",
      entityKind: "decision",
      entityId: "decision.1",
      action: "confirmed",
      summary: "Confirmed decision",
    },
    {
      entryId: "history.3",
      timestamp: "2026-04-12T12:00:00.000Z",
      entityKind: "feedback",
      entityId: "feedback.1",
      action: "resolved",
      summary: "Resolved feedback",
    },
  ];

  it("filters and sorts diff items by risk and history", () => {
    const items: IntentIrItemDiff[] = [
      { section: "constraints", itemId: "constraint.1", action: "update", risk: "low", requiresConfirmation: false, changes: [] },
      { section: "goals", itemId: "goal-1", action: "update", risk: "high", requiresConfirmation: true, changes: [] },
    ];

    const result = filterAndSortDiffItems(items, "all", "risk-desc", (item) =>
      summarizeReviewHistory(history, "diff", `${String(item.section)}.${item.itemId}.${item.action}`)
    );

    expect(result[0]?.itemId).toBe("goal-1");
  });

  it("filters decision items by recommendation", () => {
    const items: PendingDecisionRecord[] = [
      { id: "decision.1", title: "Recommended", status: "draft", context: "A", recommendedOptionId: "opt.1", options: [{ optionId: "opt.1", label: "A", recommended: true }] },
      { id: "decision.2", title: "Manual", status: "draft", context: "B", options: [{ optionId: "opt.2", label: "B" }] },
    ];

    const result = filterAndSortDecisionItems(items, "recommended", "recommended-first", (item) =>
      summarizeReviewHistory(history, "decision", item.id)
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe("decision.1");
  });

  it("filters feedback items by active status and sorts active items first", () => {
    const items: FeedbackBlockingItem[] = [
      { id: "feedback.1", title: "Resolved", status: "resolved", reason: "done", impactScope: [] },
      { id: "feedback.2", title: "Active", status: "active", reason: "todo", impactScope: [] },
    ];

    const result = filterAndSortFeedbackItems(items, "active", "status", (item) =>
      summarizeReviewHistory(history, "feedback", item.id)
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe("feedback.2");
  });
});