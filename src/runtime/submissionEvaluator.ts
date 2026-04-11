import { DecisionRecordDocument, ImplementationFeedbackReport } from "../artifacts/model";
import { ConfidenceThresholds, DEFAULT_CONFIDENCE_THRESHOLDS, ExecutionPlan } from "../ir/confidenceModel";
import { DraftStage, PendingQuestion, QuestionPriority } from "../ir/draftModel";
import {
  Decision,
  DiffRiskLevel,
  IntentIrDiffReport,
  IntentIrDocument,
  IntentIrItemDiff,
  IntentIrProposal,
  IntentIrProposalReport,
  OpenIssue,
  UnsupportedReadableBlock,
  ValidationIssue,
} from "../ir/model";
import { validateIntentIr } from "../ir/validateIntentIr";
import { ReadableDocument } from "../types";
import { evaluateConfidence } from "./confidenceEvaluator";
import { generatePendingQuestions } from "./draftManager";
import { buildProposalReportFromReadable } from "./synchronizer";

type SectionKey = Exclude<keyof IntentIrDocument, "meta">;

export type SubmissionMode = "generate" | "review";
export type SubmissionEvaluationStatus = "generating" | "evaluating" | "clarifying" | "ready" | "blocked";

export interface SubmissionPendingEdit {
  editId: string;
  section: SectionKey;
  itemId: string;
  action: IntentIrItemDiff["action"];
  title: string;
  summary: string;
  risk: DiffRiskLevel;
  requiresConfirmation: boolean;
  affectedPaths: string[];
}

export interface SubmissionClarificationQuestion {
  questionId: string;
  source:
    | "draft-question"
    | "decision-item"
    | "decision-record-item"
    | "feedback-report-item"
    | "blocking-open-issue"
    | "unsupported-readable-block";
  priority: QuestionPriority;
  question: string;
  reason: string;
  targetSection?: string;
  targetItemId?: string;
  linkedEntryId?: string;
  suggestedAnswer?: string;
  suggestedConfidence?: number;
}

export interface SubmissionBlockingReason {
  entryId: string;
  source: "feedback-report-item" | "blocking-open-issue" | "validation-error";
  title: string;
  reason: string;
  linkedItemId?: string;
}

export interface SubmissionEvaluationSummary {
  totalPendingEdits: number;
  confirmationRequired: number;
  clarificationCount: number;
  blockingQuestionCount: number;
  importantQuestionCount: number;
  backendBlockerCount: number;
  validationErrorCount: number;
  unresolvedDecisionCount: number;
  unsupportedBlockCount: number;
  canSubmit: boolean;
  requiresHumanReview: boolean;
}

export interface SubmissionEvaluation {
  mode: SubmissionMode;
  evaluationStatus: SubmissionEvaluationStatus;
  summary: SubmissionEvaluationSummary;
  diffSummary: IntentIrDiffReport["summary"];
  pendingEdits: SubmissionPendingEdit[];
  autoApplicableEdits: SubmissionPendingEdit[];
  proposalRequiredEdits: SubmissionPendingEdit[];
  clarificationQuestions: SubmissionClarificationQuestion[];
  blockingReasons: SubmissionBlockingReason[];
  proposals: IntentIrProposal[];
  unsupportedReadableBlocks: UnsupportedReadableBlock[];
  suggestedNextSteps: string[];
}

export function evaluateSubmission(
  readable: ReadableDocument,
  current?: IntentIrDocument,
  options?: {
    stage?: DraftStage;
    thresholds?: ConfidenceThresholds;
    mode?: SubmissionMode;
    feedbackReport?: ImplementationFeedbackReport;
    decisionRecord?: DecisionRecordDocument;
    proposalReport?: IntentIrProposalReport;
    confidencePlan?: ExecutionPlan;
    pendingQuestions?: PendingQuestion[];
  },
): SubmissionEvaluation {
  const thresholds = options?.thresholds ?? DEFAULT_CONFIDENCE_THRESHOLDS;
  const proposalReport = options?.proposalReport ?? buildProposalReportFromReadable(readable, current);
  const workingDocument = proposalReport.proposedDocument;
  const stage = options?.stage ?? "draft";
  const mode = options?.mode ?? inferSubmissionMode(current);
  const confidencePlan = options?.confidencePlan ?? evaluateConfidence(workingDocument, thresholds);
  const pendingQuestions = options?.pendingQuestions ?? generatePendingQuestions(workingDocument, confidencePlan, stage);
  const validationReport = validateIntentIr(workingDocument);
  const blockingOpenIssues = workingDocument.openIssues.filter(
    (item) => item.blocking === true && item.status !== "resolved",
  );
  const feedbackBlockingItems = filterActiveFeedbackBlockingItems(options?.feedbackReport);
  const pendingDecisionRecords = filterPendingDecisionRecords(options?.decisionRecord);
  const unresolvedDecisions = workingDocument.decisions.filter(
    (item) => item.status === "draft" || item.confirmation === "unconfirmed",
  );
  const pendingEdits = proposalReport.diffReport.items.map((item) =>
    buildPendingEdit(item, proposalReport.proposedDocument, current),
  );
  const autoApplicableEdits = pendingEdits.filter((item) => !item.requiresConfirmation);
  const proposalRequiredEdits = pendingEdits.filter((item) => item.requiresConfirmation);
  const clarificationQuestions = buildClarificationQuestions(
    pendingQuestions,
    unresolvedDecisions,
    blockingOpenIssues,
    proposalReport.unsupportedReadableBlocks,
    feedbackBlockingItems,
    pendingDecisionRecords,
  );
  const blockingReasons = buildBlockingReasons(
    validationReport.issues,
    blockingOpenIssues,
    feedbackBlockingItems,
  );

  const confirmationRequired = proposalReport.diffReport.summary.confirmationRequired;
  const blockingQuestionCount = clarificationQuestions.filter((question) => question.priority === "blocking").length;
  const importantQuestionCount = clarificationQuestions.filter((question) => question.priority === "important").length;
  const backendBlockerCount = blockingOpenIssues.length + feedbackBlockingItems.length;
  const validationErrorCount = validationReport.issues.filter((issue) => issue.severity === "error").length;
  const unresolvedDecisionCount = unresolvedDecisions.length + pendingDecisionRecords.length;
  const unsupportedBlockCount = proposalReport.unsupportedReadableBlocks.length;
  const canSubmit =
    validationErrorCount === 0 &&
    backendBlockerCount === 0 &&
    blockingQuestionCount === 0 &&
    confirmationRequired === 0 &&
    unresolvedDecisionCount === 0 &&
    unsupportedBlockCount === 0;
  const evaluationStatus = resolveEvaluationStatus({
    mode,
    validationErrorCount,
    backendBlockerCount,
    blockingQuestionCount,
    importantQuestionCount,
    confirmationRequired,
    unresolvedDecisionCount,
    unsupportedBlockCount,
    canSubmit,
  });

  return {
    mode,
    evaluationStatus,
    summary: {
      totalPendingEdits: pendingEdits.length,
      confirmationRequired,
      clarificationCount: clarificationQuestions.length,
      blockingQuestionCount,
      importantQuestionCount,
      backendBlockerCount,
      validationErrorCount,
      unresolvedDecisionCount,
      unsupportedBlockCount,
      canSubmit,
      requiresHumanReview:
        clarificationQuestions.length > 0 ||
        confirmationRequired > 0 ||
        unresolvedDecisionCount > 0 ||
        blockingReasons.length > 0,
    },
    diffSummary: proposalReport.diffReport.summary,
    pendingEdits,
    autoApplicableEdits,
    proposalRequiredEdits,
    clarificationQuestions,
    blockingReasons,
    proposals: proposalReport.proposals,
    unsupportedReadableBlocks: proposalReport.unsupportedReadableBlocks,
    suggestedNextSteps: buildSuggestedNextSteps({
      mode,
      evaluationStatus,
      pendingEditCount: pendingEdits.length,
      confirmationRequired,
      blockingQuestionCount,
      importantQuestionCount,
      backendBlockerCount,
      validationErrorCount,
      unresolvedDecisionCount,
      unsupportedBlockCount,
      feedbackRoutes: options?.feedbackReport?.suggestedRoutes.map((route) => route.suggestedAction) ?? [],
      canSubmit,
    }),
  };
}

function filterActiveFeedbackBlockingItems(
  feedbackReport?: ImplementationFeedbackReport,
): ImplementationFeedbackReport["blockingItems"] {
  return (feedbackReport?.blockingItems ?? []).filter((item) => item.status !== "resolved");
}

function filterPendingDecisionRecords(
  decisionRecord?: DecisionRecordDocument,
): DecisionRecordDocument["pendingDecisions"] {
  return (decisionRecord?.pendingDecisions ?? []).filter((item) => item.status !== "resolved");
}

function inferSubmissionMode(current?: IntentIrDocument): SubmissionMode {
  return current ? "review" : "generate";
}

function buildPendingEdit(
  item: IntentIrItemDiff,
  proposedDocument: IntentIrDocument,
  current?: IntentIrDocument,
): SubmissionPendingEdit {
  const section = item.section as SectionKey;
  const title = findItemTitle(section, item.itemId, item.action === "delete" ? current : proposedDocument);
  const summaries = Array.from(new Set(item.changes.map((change) => change.reason).filter(Boolean))).slice(0, 2);

  return {
    editId: `${section}.${item.itemId}.${item.action}`,
    section,
    itemId: item.itemId,
    action: item.action,
    title,
    summary: summaries.join("；") || `${item.action} ${section}.${item.itemId}`,
    risk: item.risk,
    requiresConfirmation: item.requiresConfirmation,
    affectedPaths: item.changes.map((change) => change.path),
  };
}

function findItemTitle(
  section: SectionKey,
  itemId: string,
  document: IntentIrDocument | undefined,
): string {
  const matched = document?.[section].find((item) => item.id === itemId);
  return matched?.title ?? matched?.name ?? itemId;
}

function buildClarificationQuestions(
  pendingQuestions: PendingQuestion[],
  unresolvedDecisions: Decision[],
  blockingOpenIssues: OpenIssue[],
  unsupportedReadableBlocks: UnsupportedReadableBlock[],
  feedbackBlockingItems: ImplementationFeedbackReport["blockingItems"],
  pendingDecisionRecords: DecisionRecordDocument["pendingDecisions"],
): SubmissionClarificationQuestion[] {
  return [
    ...pendingQuestions.map((question) => ({
      questionId: question.questionId,
      source: "draft-question" as const,
      priority: question.priority,
      question: question.question,
      reason: question.reason,
      targetSection: question.targetSection,
      targetItemId: question.targetItemId,
      suggestedAnswer: question.suggestedAnswer,
      suggestedConfidence: question.suggestedConfidence,
    })),
    ...unresolvedDecisions.map((decision) => ({
      questionId: `decision-${decision.id}`,
      source: "decision-item" as const,
      priority: "important" as QuestionPriority,
      question: `请确认决策“${decision.title ?? decision.id}”的最终结论。`,
      reason: decision.decision ?? decision.context ?? decision.description ?? "结构层存在未确认决策。",
      targetSection: "decisions",
      targetItemId: decision.id,
      linkedEntryId: decision.id,
    })),
    ...blockingOpenIssues.map((issue) => ({
      questionId: `open-issue-${issue.id}`,
      source: "blocking-open-issue" as const,
      priority: "blocking" as QuestionPriority,
      question: `阻塞问题“${issue.title ?? issue.id}”仍未关闭，请确认所需输入或处置方案。`,
      reason: issue.recommendation?.join("；") ?? issue.description ?? "存在待处理阻塞问题。",
      targetSection: "openIssues",
      targetItemId: issue.id,
      linkedEntryId: issue.id,
    })),
    ...feedbackBlockingItems.map((item) => ({
      questionId: `feedback-${item.id}`,
      source: "feedback-report-item" as const,
      priority: "blocking" as QuestionPriority,
      question: `后端反馈阻塞“${item.title}”，请决定是修改需求还是采用替代实现路径。`,
      reason: item.reason,
      linkedEntryId: item.id,
      targetItemId: item.linkedItems?.[0],
      suggestedAnswer: item.suggestedAlternatives?.[0],
    })),
    ...pendingDecisionRecords.map((item) => ({
      questionId: `decision-record-${item.id}`,
      source: "decision-record-item" as const,
      priority: "important" as QuestionPriority,
      question: `请在“${item.title}”的备选方案中做出选择。`,
      reason: item.context,
      linkedEntryId: item.id,
      targetItemId: item.linkedItems?.[0],
      suggestedAnswer: item.options.find((option) => option.optionId === item.recommendedOptionId)?.label,
    })),
    ...unsupportedReadableBlocks.map((block) => ({
      questionId: `unsupported-${block.itemId}`,
      source: "unsupported-readable-block" as const,
      priority: "blocking" as QuestionPriority,
      question: `可读文档块“${block.label}”尚未映射到结构层，请补充映射规则或改写内容。`,
      reason: block.textPreview ?? "当前同步器无法把该块翻译为 IR 变更。",
      linkedEntryId: block.itemId,
      targetItemId: block.itemId,
    })),
  ];
}

function buildBlockingReasons(
  issues: ValidationIssue[],
  blockingOpenIssues: OpenIssue[],
  feedbackBlockingItems: ImplementationFeedbackReport["blockingItems"],
): SubmissionBlockingReason[] {
  return [
    ...issues
      .filter((issue) => issue.severity === "error")
      .map((issue, index) => ({
        entryId: `validation-${index + 1}`,
        source: "validation-error" as const,
        title: "结构化 IR 校验失败",
        reason: `${issue.path}: ${issue.message}`,
      })),
    ...blockingOpenIssues.map((item) => ({
      entryId: item.id,
      source: "blocking-open-issue" as const,
      title: item.title ?? item.id,
      reason: item.description ?? item.recommendation?.join("；") ?? "存在未解决阻塞问题。",
      linkedItemId: item.id,
    })),
    ...feedbackBlockingItems.map((item) => ({
      entryId: item.id,
      source: "feedback-report-item" as const,
      title: item.title,
      reason: item.reason,
      linkedItemId: item.linkedItems?.[0],
    })),
  ];
}

function resolveEvaluationStatus(input: {
  mode: SubmissionMode;
  validationErrorCount: number;
  backendBlockerCount: number;
  blockingQuestionCount: number;
  importantQuestionCount: number;
  confirmationRequired: number;
  unresolvedDecisionCount: number;
  unsupportedBlockCount: number;
  canSubmit: boolean;
}): SubmissionEvaluationStatus {
  if (input.mode === "generate" && !input.canSubmit && input.confirmationRequired === 0 && input.blockingQuestionCount === 0) {
    return "evaluating";
  }

  if (input.validationErrorCount > 0 || input.backendBlockerCount > 0) {
    return "blocked";
  }

  if (
    input.blockingQuestionCount > 0 ||
    input.importantQuestionCount > 0 ||
    input.confirmationRequired > 0 ||
    input.unresolvedDecisionCount > 0 ||
    input.unsupportedBlockCount > 0
  ) {
    return "clarifying";
  }

  return input.canSubmit ? "ready" : "evaluating";
}

function buildSuggestedNextSteps(input: {
  mode: SubmissionMode;
  evaluationStatus: SubmissionEvaluationStatus;
  pendingEditCount: number;
  confirmationRequired: number;
  blockingQuestionCount: number;
  importantQuestionCount: number;
  backendBlockerCount: number;
  validationErrorCount: number;
  unresolvedDecisionCount: number;
  unsupportedBlockCount: number;
  feedbackRoutes: string[];
  canSubmit: boolean;
}): string[] {
  const steps: string[] = [];

  if (input.mode === "generate") {
    steps.push("先审查 agent 生成的完整文档变更，再决定是否提交到结构层。");
  } else if (input.pendingEditCount > 0) {
    steps.push(`先审查 ${input.pendingEditCount} 项待提交编辑，确认高风险和删除类变更。`);
  }

  if (input.validationErrorCount > 0) {
    steps.push(`修复 ${input.validationErrorCount} 个结构化 IR 校验错误，避免提交无效状态。`);
  }

  if (input.backendBlockerCount > 0) {
    steps.push(`处理 ${input.backendBlockerCount} 个阻塞项，并决定是调整需求还是改用替代实现路径。`);
  }

  if (input.blockingQuestionCount > 0) {
    steps.push(`回答 ${input.blockingQuestionCount} 个阻塞性澄清问题，补齐缺失语义后再提交。`);
  }

  if (input.importantQuestionCount > 0) {
    steps.push(`审查 ${input.importantQuestionCount} 个重要澄清问题，明确优先级、边界或方案选择。`);
  }

  if (input.confirmationRequired > 0) {
    steps.push(`确认 ${input.confirmationRequired} 项需要人工确认的结构变更。`);
  }

  if (input.unresolvedDecisionCount > 0) {
    steps.push(`完成 ${input.unresolvedDecisionCount} 个待决策事项，再进入 Git 提交。`);
  }

  if (input.unsupportedBlockCount > 0) {
    steps.push(`处理 ${input.unsupportedBlockCount} 个尚未映射到结构层的可读块。`);
  }

  for (const route of Array.from(new Set(input.feedbackRoutes)).slice(0, 2)) {
    steps.push(route);
  }

  if (input.canSubmit) {
    steps.push("可将确认后的 IR 变更提交到 Git，并触发后端可行性检查。");
  }

  if (steps.length === 0) {
    steps.push(
      input.evaluationStatus === "blocked"
        ? "当前提交仍被阻塞，请先处理错误或后端反馈。"
        : "当前没有额外阻塞项，可以继续编辑或发起提交。",
    );
  }

  return steps;
}