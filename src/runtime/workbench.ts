import {
  ConfidenceThresholds,
  DEFAULT_CONFIDENCE_THRESHOLDS,
  ExecutionPlan,
  InteractiveExecutionView,
} from "../ir/confidenceModel";
import { createI18n } from "../i18n";
import {
  DecisionRecordDocument,
  FeedbackBlockingItem,
  FeedbackEvidenceItem,
  FeedbackRoute,
  ImplementationFeedbackReport,
  PendingDecisionRecord,
} from "../artifacts/model";
import { DraftStage, DRAFT_STAGE_ORDER, PendingQuestion, SectionStatus, StageTransitionCheck } from "../ir/draftModel";
import { Decision, DiffRiskLevel, IntentIrDocument, IntentIrItemDiff, IntentIrProposal, OpenIssue, UnsupportedReadableBlock } from "../ir/model";
import { ReadableDocument } from "../types";
import { buildInteractiveView, evaluateConfidence } from "./confidenceEvaluator";
import { buildLocalDeliveryHandoff, resolveDeliveryPipelineStatus } from "./delivery";
import { analyzeSectionCoverage, checkStageTransition, createDraftSession, generatePendingQuestions } from "./draftManager";
import { buildIntentItemReference, resolveIntentItemDisplayName } from "./itemReference";
import { evaluateSubmission, SubmissionEvaluation } from "./submissionEvaluator";
import { buildProposalReportFromReadable } from "./synchronizer";

export interface WorkbenchMetadata {
  readablePath?: string;
  structuredPath?: string;
  readableTitle: string;
  intentId: string;
  stage: DraftStage;
  generatedAt: string;
}

export interface ReadableWorkbenchSummary {
  title: string;
  sectionCount: number;
  itemCount: number;
}

export interface RequirementWorkbenchPanel {
  stage: DraftStage;
  sectionStatuses: SectionStatus[];
  pendingQuestions: PendingQuestion[];
  confidenceSummary: ExecutionPlan["summary"];
  executionView: InteractiveExecutionView;
  transitionCheck: StageTransitionCheck;
}

export interface StructuredDiffPreviewPanel {
  summary: {
    created: number;
    updated: number;
    deleted: number;
    highRisk: number;
    confirmationRequired: number;
  };
  items: IntentIrItemDiff[];
  proposals: IntentIrProposal[];
  unsupportedReadableBlocks: UnsupportedReadableBlock[];
}

export interface FeedbackInboxPanel {
  totalOpenIssues: number;
  blockingOpenIssues: OpenIssue[];
  allOpenIssues: OpenIssue[];
  feedbackReport?: {
    reportId: string;
    summary: string;
    blockingItems: FeedbackBlockingItem[];
    evidence: FeedbackEvidenceItem[];
    suggestedRoutes: FeedbackRoute[];
  };
}

export interface PendingDecisionEntry {
  entryId: string;
  source: "diff-proposal" | "decision-item" | "blocking-open-issue" | "feedback-report-item" | "decision-record-item";
  title: string;
  summary: string;
  risk: DiffRiskLevel;
  linkedItemId?: string;
}

export interface DecisionPanel {
  pendingEntries: PendingDecisionEntry[];
  unresolvedDecisions: Decision[];
  decisionRecord?: {
    recordId: string;
    summary: string;
    pendingDecisions: PendingDecisionRecord[];
    confirmedDecisionCount: number;
    confirmationCount: number;
  };
}

export type SubmissionEvaluatorPanel = SubmissionEvaluation;
export type DeliveryHandoffPanel = ReturnType<typeof buildLocalDeliveryHandoff>;

export interface WorkbenchView {
  metadata: WorkbenchMetadata;
  readable: ReadableWorkbenchSummary;
  panels: {
    submissionEvaluator: SubmissionEvaluatorPanel;
    requirementWorkbench: RequirementWorkbenchPanel;
    structuredDiffPreview: StructuredDiffPreviewPanel;
    feedbackInbox: FeedbackInboxPanel;
    decisionPanel: DecisionPanel;
    deliveryHandoff: DeliveryHandoffPanel;
  };
  nextActions: string[];
}

export function buildWorkbenchView(
  readable: ReadableDocument,
  current?: IntentIrDocument,
  options?: {
    stage?: DraftStage;
    thresholds?: ConfidenceThresholds;
    readablePath?: string;
    structuredPath?: string;
    feedbackPath?: string;
    decisionPath?: string;
    handoffPath?: string;
    feedbackReport?: ImplementationFeedbackReport;
    decisionRecord?: DecisionRecordDocument;
    locale?: string;
  },
): WorkbenchView {
  const i18n = createI18n(options?.locale);
  const stage = normalizeStage(options?.stage);
  const thresholds = options?.thresholds ?? DEFAULT_CONFIDENCE_THRESHOLDS;
  const proposalReport = buildProposalReportFromReadable(readable, current);
  const workingDocument = proposalReport.proposedDocument;
  const plan = evaluateConfidence(workingDocument, thresholds);
  const executionView = buildInteractiveView(plan);
  const sectionStatuses = analyzeSectionCoverage(workingDocument);
  const session = createDraftSession(workingDocument.meta.id || readable.title);
  session.currentStage = stage;
  session.sectionStatuses = sectionStatuses;

  const pendingQuestions = generatePendingQuestions(workingDocument, plan, stage);
  session.pendingQuestions = pendingQuestions;
  const transitionCheck = checkStageTransition(session, workingDocument);
  const unresolvedOpenIssues = workingDocument.openIssues.filter((item) => item.status !== "resolved");
  const blockingOpenIssues = workingDocument.openIssues.filter(
    (item) => item.blocking === true && item.status !== "resolved",
  );
  const feedbackBlockingItems = (options?.feedbackReport?.blockingItems ?? []).filter((item) => item.status !== "resolved");
  const pendingDecisionRecords = (options?.decisionRecord?.pendingDecisions ?? []).filter((item) => item.status !== "resolved");
  const unresolvedDecisions = workingDocument.decisions.filter(
    (item) => item.status === "draft" || item.confirmation === "unconfirmed",
  );
  const pendingEntries = buildPendingEntries(
    workingDocument,
    proposalReport.proposals,
    unresolvedDecisions,
    blockingOpenIssues,
    feedbackBlockingItems,
    pendingDecisionRecords,
    options?.locale,
  );
  const submissionEvaluator = evaluateSubmission(readable, current, {
    stage,
    thresholds,
    feedbackReport: options?.feedbackReport,
    decisionRecord: options?.decisionRecord,
    proposalReport,
    confidencePlan: plan,
    pendingQuestions,
    locale: options?.locale,
  });
  const deliveryPipelineStatus = resolveDeliveryPipelineStatus({
    evaluation: submissionEvaluator,
    validationOk: true,
  });
  const deliveryHandoff = buildLocalDeliveryHandoff({
    intentId: workingDocument.meta.id,
    pipelineStatus: deliveryPipelineStatus,
    evaluation: submissionEvaluator,
    readablePath: options?.readablePath,
    structuredPath: options?.structuredPath,
    feedbackOutputPath: options?.feedbackPath,
    decisionOutputPath: options?.decisionPath,
    handoffPath: options?.handoffPath,
    locale: options?.locale,
  });

  return {
    metadata: {
      readablePath: options?.readablePath,
      structuredPath: options?.structuredPath,
      readableTitle: readable.title,
      intentId: workingDocument.meta.id,
      stage,
      generatedAt: new Date().toISOString(),
    },
    readable: {
      title: readable.title,
      sectionCount: readable.sections.length,
      itemCount: countReadableItems(readable),
    },
    panels: {
      submissionEvaluator,
      requirementWorkbench: {
        stage,
        sectionStatuses,
        pendingQuestions,
        confidenceSummary: plan.summary,
        executionView,
        transitionCheck,
      },
      structuredDiffPreview: {
        summary: proposalReport.diffReport.summary,
        items: proposalReport.diffReport.items,
        proposals: proposalReport.proposals,
        unsupportedReadableBlocks: proposalReport.unsupportedReadableBlocks,
      },
      feedbackInbox: {
        totalOpenIssues: unresolvedOpenIssues.length,
        blockingOpenIssues,
        allOpenIssues: workingDocument.openIssues,
        feedbackReport: options?.feedbackReport
          ? {
              reportId: options.feedbackReport.meta.id,
              summary: options.feedbackReport.summary,
              blockingItems: feedbackBlockingItems,
              evidence: options.feedbackReport.evidence,
              suggestedRoutes: options.feedbackReport.suggestedRoutes,
            }
          : undefined,
      },
      decisionPanel: {
        pendingEntries,
        unresolvedDecisions,
        decisionRecord: options?.decisionRecord
          ? {
              recordId: options.decisionRecord.meta.id,
              summary: options.decisionRecord.summary,
              pendingDecisions: pendingDecisionRecords,
              confirmedDecisionCount: options.decisionRecord.confirmedDecisions.length,
              confirmationCount: options.decisionRecord.confirmations.length,
            }
          : undefined,
      },
      deliveryHandoff,
    },
    nextActions: mergeActions(
      submissionEvaluator.suggestedNextSteps,
      buildNextActions({
        pendingQuestions,
        confirmationRequiredCount: proposalReport.diffReport.summary.confirmationRequired,
        unsupportedReadableBlocks: proposalReport.unsupportedReadableBlocks,
        blockingOpenIssueCount: blockingOpenIssues.length,
        feedbackBlockingItemCount: feedbackBlockingItems.length,
        pendingDecisionRecordCount: pendingDecisionRecords.length,
        transitionCheck,
        locale: options?.locale,
      }),
    ),
  };
}

function normalizeStage(stage?: DraftStage): DraftStage {
  return stage && DRAFT_STAGE_ORDER.includes(stage) ? stage : "draft";
}

function countReadableItems(readable: ReadableDocument): number {
  return readable.sections.reduce((count, section) => count + section.items.length, 0);
}

function buildPendingEntries(
  document: IntentIrDocument,
  proposals: IntentIrProposal[],
  unresolvedDecisions: Decision[],
  blockingOpenIssues: OpenIssue[],
  feedbackBlockingItems: ImplementationFeedbackReport["blockingItems"],
  pendingDecisionRecords: DecisionRecordDocument["pendingDecisions"],
  locale?: string,
): PendingDecisionEntry[] {
  const i18n = createI18n(locale);
  return [
    ...proposals.map((proposal) => ({
      entryId: proposal.proposalId,
      source: "diff-proposal" as const,
      title: resolveIntentItemDisplayName(document, proposal.section as Exclude<keyof IntentIrDocument, "meta">, proposal.itemId),
      summary: proposal.rationale,
      risk: proposal.risk,
      linkedItemId: buildIntentItemReference(proposal.section as Exclude<keyof IntentIrDocument, "meta">, proposal.itemId),
    })),
    ...unresolvedDecisions.map((item) => ({
      entryId: item.id,
      source: "decision-item" as const,
      title: item.title ?? item.id,
      summary: item.decision ?? item.description ?? i18n.text({ en: "Decision pending confirmation", zh: "待确认决策" }),
      risk: "medium" as DiffRiskLevel,
      linkedItemId: item.id,
    })),
    ...blockingOpenIssues.map((item) => ({
      entryId: item.id,
      source: "blocking-open-issue" as const,
      title: item.title ?? item.id,
      summary: item.recommendation?.join(i18n.text({ en: "; ", zh: "；" }))
        ?? item.description
        ?? i18n.text({ en: "There is a blocking issue waiting for a decision", zh: "存在阻塞问题，等待决策" }),
      risk: "high" as DiffRiskLevel,
      linkedItemId: item.id,
    })),
    ...feedbackBlockingItems.map((item) => ({
      entryId: item.id,
      source: "feedback-report-item" as const,
      title: item.title,
      summary: item.reason,
      risk: "high" as DiffRiskLevel,
      linkedItemId: item.id,
    })),
    ...pendingDecisionRecords.map((item) => ({
      entryId: item.id,
      source: "decision-record-item" as const,
      title: item.title,
      summary: item.context,
      risk: "medium" as DiffRiskLevel,
      linkedItemId: item.id,
    })),
  ];
}

function buildNextActions(input: {
  pendingQuestions: PendingQuestion[];
  confirmationRequiredCount: number;
  unsupportedReadableBlocks: UnsupportedReadableBlock[];
  blockingOpenIssueCount: number;
  feedbackBlockingItemCount: number;
  pendingDecisionRecordCount: number;
  transitionCheck: StageTransitionCheck;
  locale?: string;
}): string[] {
  const i18n = createI18n(input.locale);
  const actions: string[] = [];
  const blockingQuestionCount = input.pendingQuestions.filter((question) => question.priority === "blocking").length;

  if (blockingQuestionCount > 0) {
    actions.push(i18n.text({
      en: `Answer ${blockingQuestionCount} blocking question(s) before moving the current draft stage forward.`,
      zh: `先回答 ${blockingQuestionCount} 个阻塞性问题，再继续推进当前草案阶段。`,
    }));
  }

  if (input.confirmationRequiredCount > 0) {
    actions.push(i18n.text({
      en: `Review ${input.confirmationRequiredCount} structured change(s) that require confirmation.`,
      zh: `审查 ${input.confirmationRequiredCount} 项需要确认的结构化变更。`,
    }));
  }

  if (input.unsupportedReadableBlocks.length > 0) {
    actions.push(i18n.text({
      en: `Handle ${input.unsupportedReadableBlocks.length} readable block(s) that are still unmapped to the structured layer.`,
      zh: `处理 ${input.unsupportedReadableBlocks.length} 个尚未映射到结构层的可读块。`,
    }));
  }

  if (input.blockingOpenIssueCount > 0) {
    actions.push(i18n.text({
      en: `Review ${input.blockingOpenIssueCount} blocker(s) in the feedback inbox and decide whether to change the requirement or implementation strategy.`,
      zh: `查看反馈收件箱中的 ${input.blockingOpenIssueCount} 个阻塞项，并决定是改需求还是改实现策略。`,
    }));
  }

  if (input.feedbackBlockingItemCount > 0) {
    actions.push(i18n.text({
      en: `Handle ${input.feedbackBlockingItemCount} backend blocker(s) listed in the feedback report.`,
      zh: `处理反馈报告中的 ${input.feedbackBlockingItemCount} 个后端阻塞项。`,
    }));
  }

  if (input.pendingDecisionRecordCount > 0) {
    actions.push(i18n.text({
      en: `Review ${input.pendingDecisionRecordCount} pending decision item(s) in the decision panel.`,
      zh: `在决策面板中审查 ${input.pendingDecisionRecordCount} 个待决策事项。`,
    }));
  }

  if (input.transitionCheck.canAdvance && input.transitionCheck.nextStage) {
    actions.push(i18n.text({
      en: `The current content meets the advance criteria and can move from ${i18n.draftStage(input.transitionCheck.currentStage)} to ${i18n.draftStage(input.transitionCheck.nextStage)}.`,
      zh: `当前内容已满足推进条件，可以从 ${i18n.draftStage(input.transitionCheck.currentStage)} 进入 ${i18n.draftStage(input.transitionCheck.nextStage)}。`,
    }));
  } else {
    actions.push(...input.transitionCheck.recommendations);
  }

  if (actions.length === 0) {
    actions.push(i18n.text({
      en: "There are no blockers right now. Continue editing, submit the review, or move to the next stage.",
      zh: "当前没有阻塞项，可以继续编辑、提交审查或进入下一阶段。",
    }));
  }

  return actions;
}

function mergeActions(...actionGroups: string[][]): string[] {
  const merged = new Set<string>();

  for (const group of actionGroups) {
    for (const action of group) {
      if (action.trim().length > 0) {
        merged.add(action);
      }
    }
  }

  return Array.from(merged);
}