import { describe, expect, it } from "vitest";
import { DecisionRecordDocument, ImplementationFeedbackReport } from "../src/artifacts/model";
import {
  applyRecommendedDecisions,
  buildClarificationTemplate,
  confirmPendingDecision,
  resolveFeedbackBlockingItems,
  updateFeedbackBlockingItemStatus,
} from "../src/runtime/writeback";
import { WorkbenchView } from "../src/runtime/workbench";

describe("workbench writeback helpers", () => {
  it("promotes recommended decisions into confirmed decisions", () => {
    const record: DecisionRecordDocument = {
      meta: { id: "decision.test", name: "test", status: "active", source: "test" },
      summary: "pending",
      pendingDecisions: [
        {
          id: "decision.pending-1",
          title: "Choose path",
          status: "draft",
          context: "Need a choice",
          recommendedOptionId: "option.a",
          options: [
            { optionId: "option.a", label: "A", description: "Prefer A", recommended: true },
            { optionId: "option.b", label: "B" },
          ],
          linkedItems: ["behavior.x"],
        },
      ],
      confirmedDecisions: [],
      confirmations: [],
    };

    const next = applyRecommendedDecisions(record, { confirmedBy: "user" });

    expect(next.pendingDecisions.length).toBe(0);
    expect(next.confirmedDecisions.length).toBe(1);
    expect(next.confirmedDecisions[0]?.decision).toBe("A");
    expect(next.confirmations.length).toBe(1);
  });

  it("marks blocking feedback items as resolved and appends evidence", () => {
    const report: ImplementationFeedbackReport = {
      meta: { id: "feedback.test", name: "test", status: "blocked", source: "test" },
      summary: "blocked",
      implementationAttempt: { id: "attempt.1", status: "blocked", goals: ["x"], outcomes: ["y"] },
      blockingItems: [
        { id: "blocking.1", title: "Need data", status: "active", reason: "Missing", impactScope: ["goal.x"] },
      ],
      evidence: [],
      suggestedRoutes: [],
    };

    const next = resolveFeedbackBlockingItems(report);

    expect(next.blockingItems[0]?.status).toBe("resolved");
    expect(next.evidence.length).toBe(1);
    expect(next.meta.status).toBe("resolved");
  });

  it("confirms a single pending decision with an explicit option", () => {
    const record: DecisionRecordDocument = {
      meta: { id: "decision.test", name: "test", status: "active", source: "test" },
      summary: "pending",
      pendingDecisions: [
        {
          id: "decision.pending-2",
          title: "Choose rollout path",
          status: "draft",
          context: "Need to select a rollout path",
          recommendedOptionId: "option.safe",
          options: [
            { optionId: "option.safe", label: "Safe rollout", description: "Prefer safe rollout", recommended: true },
            { optionId: "option.fast", label: "Fast rollout", description: "Ship directly" },
          ],
          linkedItems: ["behavior.rollout"],
        },
      ],
      confirmedDecisions: [],
      confirmations: [],
    };

    const next = confirmPendingDecision(record, "decision.pending-2", {
      optionId: "option.fast",
      confirmedBy: "user",
    });

    expect(next.pendingDecisions).toHaveLength(0);
    expect(next.confirmedDecisions[0]?.decision).toBe("Fast rollout");
    expect(next.confirmations).toHaveLength(1);
  });

  it("updates a single feedback blocking item status without touching others", () => {
    const report: ImplementationFeedbackReport = {
      meta: { id: "feedback.test", name: "test", status: "blocked", source: "test" },
      summary: "blocked",
      implementationAttempt: { id: "attempt.1", status: "blocked", goals: ["x"], outcomes: ["y"] },
      blockingItems: [
        { id: "blocking.1", title: "Need data", status: "active", reason: "Missing", impactScope: ["goal.x"] },
        { id: "blocking.2", title: "Need approval", status: "active", reason: "Pending", impactScope: ["goal.y"] },
      ],
      evidence: [],
      suggestedRoutes: [],
    };

    const resolved = updateFeedbackBlockingItemStatus(report, "blocking.1", "resolved");
    const reopened = updateFeedbackBlockingItemStatus(resolved, "blocking.1", "active");

    expect(resolved.blockingItems.find((item) => item.id === "blocking.1")?.status).toBe("resolved");
    expect(resolved.blockingItems.find((item) => item.id === "blocking.2")?.status).toBe("active");
    expect(reopened.blockingItems.find((item) => item.id === "blocking.1")?.status).toBe("active");
  });

  it("builds a clarification template from the workbench view", () => {
    const view = {
      metadata: {
        readableTitle: "Spec",
        intentId: "intent.test",
        stage: "draft",
        generatedAt: new Date().toISOString(),
      },
      readable: { title: "Spec", sectionCount: 1, itemCount: 1 },
      panels: {
        submissionEvaluator: {
          mode: "review",
          evaluationStatus: "clarifying",
          summary: {
            totalPendingEdits: 1,
            confirmationRequired: 1,
            clarificationCount: 1,
            blockingQuestionCount: 1,
            importantQuestionCount: 0,
            backendBlockerCount: 0,
            validationErrorCount: 0,
            unresolvedDecisionCount: 0,
            unsupportedBlockCount: 0,
            canSubmit: false,
            requiresHumanReview: true,
          },
          diffSummary: { created: 0, updated: 1, deleted: 0, highRisk: 1, confirmationRequired: 1 },
          pendingEdits: [],
          autoApplicableEdits: [],
          proposalRequiredEdits: [],
          clarificationQuestions: [
            {
              questionId: "q-1",
              source: "draft-question",
              priority: "blocking",
              question: "Need more detail",
              reason: "Missing detail",
            },
          ],
          blockingReasons: [],
          proposals: [],
          unsupportedReadableBlocks: [],
          suggestedNextSteps: ["Answer the blocking question."],
        },
        requirementWorkbench: {
          stage: "draft",
          sectionStatuses: [],
          pendingQuestions: [],
          confidenceSummary: { total: 0, autoCount: 0, warnCount: 0, blockedCount: 0, canProceed: true },
          executionView: { readyToExecute: [], warnings: [], blocked: [], overallStatus: "proceed", message: "ok" },
          transitionCheck: { canAdvance: false, currentStage: "draft", nextStage: "review", blockingReasons: [], recommendations: [] },
        },
        structuredDiffPreview: { summary: { created: 0, updated: 1, deleted: 0, highRisk: 1, confirmationRequired: 1 }, items: [], proposals: [], unsupportedReadableBlocks: [] },
        feedbackInbox: { totalOpenIssues: 0, blockingOpenIssues: [], allOpenIssues: [] },
        decisionPanel: { pendingEntries: [], unresolvedDecisions: [] },
        deliveryHandoff: {
          intentId: "intent.test",
          pipelineStatus: "proposal-required",
          nextRoute: "requirements-workbench",
          readyForGitOps: false,
          summary: "Need review before handoff.",
          pendingHumanActions: ["Confirm the current proposal."],
          artifactRefs: [],
          suggestedGitActions: [],
        },
      },
      nextActions: ["Answer the blocking question."],
    } satisfies WorkbenchView;

    const template = buildClarificationTemplate(view, { locale: "en" });

    expect(template).toContain("Pending Clarifications");
    expect(template).toContain("Need more detail");
    expect(template).toContain("Next Actions");
  });
});