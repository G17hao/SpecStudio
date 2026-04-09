import path from "node:path";
import {
  ArtifactDocumentMeta,
  DecisionConfirmation,
  DecisionOption,
  DecisionRecordDocument,
  FeedbackBlockingItem,
  FeedbackEvidenceItem,
  FeedbackRoute,
  ImplementationFeedbackReport,
  PendingDecisionRecord,
} from "../artifacts/model";
import { ConfidenceThresholds } from "../ir/confidenceModel";
import { CompilationSpecDocument, GenerationResult } from "../ir/compilationModel";
import { DraftStage } from "../ir/draftModel";
import { DeliveryPlan, DeliveryRequest, IntentIrDiffReport, IntentIrDocument } from "../ir/model";
import { ReadableDocument } from "../types";
import { generateIntentProject } from "./generator";
import { evaluateSubmission, SubmissionEvaluation } from "./submissionEvaluator";
import { buildProposalReportFromReadable, dumpIntentIrDocument, exportReadableIntent, materializeReadableIntent } from "./synchronizer";
import { writeDecisionRecord, writeFeedbackReport } from "../artifacts/io";

export interface LocalDeliveryStageResult {
  name: string;
  status: "success" | "blocked" | "failed" | "skipped";
  message: string;
}

export interface LocalDeliveryPipelineResult {
  pipelineStatus: "success" | "proposal-required" | "blocked" | "failed";
  evaluation: SubmissionEvaluation;
  diffSummary: IntentIrDiffReport["summary"];
  stages: LocalDeliveryStageResult[];
  structuredCandidate: {
    document: IntentIrDocument;
    yaml: string;
    validationOk: boolean;
    outputPath?: string;
  };
  readableProjection?: {
    markdown: string;
    outputPath?: string;
  };
  feedbackReport: ImplementationFeedbackReport;
  feedbackOutputPath?: string;
  decisionRecord: DecisionRecordDocument;
  decisionOutputPath?: string;
  generation?: GenerationResult;
}

export function planGitDrivenDelivery(document: IntentIrDocument, request: DeliveryRequest): DeliveryPlan {
  const structuredRef = `${document.meta.id}@structured:${request.intentCommitRef}`;
  const codePatchRef = `${document.meta.id}@code:${request.intentCommitRef}`;

  return {
    structuredCommitRef: structuredRef,
    codePatchRef,
    pipelineStatus: "proposal-required",
    stages: [
      {
        name: "parse-readable-document",
        description: "读取并解析本次提交中变更的可读文档层。",
        stopsOnFailure: true,
      },
      {
        name: "materialize-structured-state",
        description: "将确认后的语义写入结构清单层候选状态。",
        dependsOn: "parse-readable-document",
        stopsOnFailure: true,
      },
      {
        name: "review-structured-diff",
        description: "对高风险字段和冲突输出提案，等待确认。",
        dependsOn: "materialize-structured-state",
        stopsOnFailure: true,
      },
      {
        name: "apply-code-patch",
        description: "基于结构层差异修改已有代码或生成增量骨架。",
        dependsOn: "review-structured-diff",
        stopsOnFailure: true,
      },
      {
        name: "run-verification",
        description: "执行测试、构建或其他项目级校验。",
        dependsOn: "apply-code-patch",
        stopsOnFailure: true,
      },
    ],
    failureReport: {
      possibleFailurePoints: [
        "markdown-parse-failed",
        "yaml-validation-failed",
        "proposal-confirmation-required",
        "code-patch-conflict",
        "verification-failed",
      ],
      retryStrategy: [
        "保留意图提交引用和结构候选补丁，供人工审查。",
        "仅在确认后的结构差异上重试代码生成步骤。",
        "任何失败都不得覆盖上一版已确认的结构层状态。",
      ],
    },
  };
}

export function runLocalDeliveryPipeline(
  readable: ReadableDocument,
  current: IntentIrDocument | undefined,
  options?: {
    stage?: DraftStage;
    thresholds?: ConfidenceThresholds;
    applyHighRisk?: boolean;
    feedbackReport?: ImplementationFeedbackReport;
    decisionRecord?: DecisionRecordDocument;
    readablePath?: string;
    structuredPath?: string;
    structuredOutputPath?: string;
    readableOutputPath?: string;
    feedbackOutputPath?: string;
    decisionOutputPath?: string;
    compilationSpec?: CompilationSpecDocument;
    generationOutRoot?: string;
    executeGenerate?: boolean;
  },
): LocalDeliveryPipelineResult {
  const proposalReport = buildProposalReportFromReadable(readable, current);
  const evaluation = evaluateSubmission(readable, current, {
    stage: options?.stage,
    thresholds: options?.thresholds,
    feedbackReport: options?.feedbackReport,
    decisionRecord: options?.decisionRecord,
    proposalReport,
  });
  const stages: LocalDeliveryStageResult[] = [
    {
      name: "evaluate-submission",
      status: "success",
      message: `submission evaluator 状态为 ${evaluation.evaluationStatus}`,
    },
  ];

  const materialized = materializeReadableIntent(readable, current, {
    outputPath: options?.structuredOutputPath,
    applyHighRisk: options?.applyHighRisk,
  });
  stages.push({
    name: "materialize-structured-state",
    status: materialized.validation.ok ? "success" : "blocked",
    message: materialized.validation.ok
      ? `生成结构候选，确认需求 ${materialized.skippedDiff.summary.confirmationRequired} 项`
      : "结构候选校验失败",
  });

  const readableProjection = exportReadableIntent(materialized.outputDocument, {
    outputPath: options?.readableOutputPath,
    title: readable.title,
  });
  stages.push({
    name: "project-readable-projection",
    status: "success",
    message: "生成结构层对应的可读投影",
  });

  const feedbackReport = buildFeedbackReport(
    materialized.outputDocument,
    evaluation,
    options?.feedbackReport,
    options?.readablePath,
    options?.structuredPath,
  );
  const decisionRecord = buildDecisionRecord(
    materialized.outputDocument,
    evaluation,
    options?.decisionRecord,
    options?.readablePath,
    options?.structuredPath,
  );
  const feedbackOutputPath = options?.feedbackOutputPath ? writeFeedbackReport(feedbackReport, options.feedbackOutputPath) : undefined;
  const decisionOutputPath = options?.decisionOutputPath ? writeDecisionRecord(decisionRecord, options.decisionOutputPath) : undefined;
  stages.push({
    name: "update-artifacts",
    status: "success",
    message: `更新 feedback / decision artifacts，待决策 ${decisionRecord.pendingDecisions.length} 项`,
  });

  let generation: GenerationResult | undefined;
  if (options?.executeGenerate && options.compilationSpec) {
    generation = generateIntentProject(materialized.outputDocument, options.compilationSpec, {
      outRoot: options.generationOutRoot,
      feedbackReport,
      decisionRecord,
    });
    stages.push({
      name: "generate-skeleton",
      status: generation.readiness.ok ? "success" : "blocked",
      message: generation.readiness.ok ? "已生成受控骨架" : `compile gate 阻塞 ${generation.readiness.blockingItems.length} 项`,
    });
  } else {
    stages.push({
      name: "generate-skeleton",
      status: "skipped",
      message: "当前为 dry-run 或未提供 compilation spec",
    });
  }

  return {
    pipelineStatus: resolvePipelineStatus(evaluation, materialized.validation.ok, generation),
    evaluation,
    diffSummary: proposalReport.diffReport.summary,
    stages,
    structuredCandidate: {
      document: materialized.outputDocument,
      yaml: dumpIntentIrDocument(materialized.outputDocument),
      validationOk: materialized.validation.ok,
      outputPath: materialized.outputPath,
    },
    readableProjection: {
      markdown: readableProjection.markdown,
      outputPath: readableProjection.outputPath,
    },
    feedbackReport,
    feedbackOutputPath,
    decisionRecord,
    decisionOutputPath,
    generation,
  };
}

function resolvePipelineStatus(
  evaluation: SubmissionEvaluation,
  validationOk: boolean,
  generation?: GenerationResult,
): LocalDeliveryPipelineResult["pipelineStatus"] {
  if (!validationOk || evaluation.evaluationStatus === "blocked") {
    return "blocked";
  }
  if (evaluation.summary.confirmationRequired > 0 || evaluation.summary.unresolvedDecisionCount > 0) {
    return "proposal-required";
  }
  if (generation && !generation.readiness.ok) {
    return "blocked";
  }
  return "success";
}

function buildFeedbackReport(
  document: IntentIrDocument,
  evaluation: SubmissionEvaluation,
  current: ImplementationFeedbackReport | undefined,
  readablePath?: string,
  structuredPath?: string,
): ImplementationFeedbackReport {
  const summary = evaluation.summary.canSubmit
    ? `本轮本地提交链路已通过提交前评估，待执行后续交付或代码生成。`
    : `本轮本地提交链路发现 ${evaluation.blockingReasons.length} 个阻塞项与 ${evaluation.summary.confirmationRequired} 个待确认变更。`;

  return {
    meta: buildArtifactMeta(current?.meta, {
      id: current?.meta.id ?? `feedback.${document.meta.id}.local`,
      name: current?.meta.name ?? `${document.meta.name} local delivery feedback`,
      status: evaluation.summary.canSubmit ? "active" : "blocked",
      source: "local-delivery-pipeline",
      linkedReadableDoc: readablePath,
      linkedStructuredState: structuredPath,
    }),
    summary,
    implementationAttempt: {
      id: `attempt.${new Date().toISOString()}`,
      status: evaluation.summary.canSubmit ? "resolved" : "blocked",
      goals: [
        "Translate readable edits into a structured patch candidate.",
        "Update feedback and decision artifacts for the workbench loop.",
      ],
      outcomes: [
        `Submission status: ${evaluation.evaluationStatus}`,
        `Confirmation required: ${evaluation.summary.confirmationRequired}`,
        `Blocking reasons: ${evaluation.blockingReasons.length}`,
      ],
    },
    blockingItems: mergeById([
      ...(current?.blockingItems ?? []),
      ...evaluation.blockingReasons.map((reason) => ({
        id: reason.entryId,
        title: reason.title,
        status: "active",
        reason: reason.reason,
        impactScope: [reason.linkedItemId ?? "submission-evaluator"],
        suggestedAlternatives: suggestBlockingAlternatives(reason.source),
        linkedItems: reason.linkedItemId ? [reason.linkedItemId] : undefined,
        suggestedRoute: reason.source === "feedback-report-item" ? "route.decision-panel" : "route.requirements-workbench",
      }) satisfies FeedbackBlockingItem),
    ]),
    evidence: mergeById([
      ...(current?.evidence ?? []),
      {
        id: `evidence.submit.${document.meta.id}`,
        title: "Local submit pipeline evaluated the current diff",
        status: "active",
        summary: `评估状态 ${evaluation.evaluationStatus}，待评估编辑 ${evaluation.summary.totalPendingEdits} 项。`,
        command: "specstudio submit <readable> <yaml>",
        artifactPaths: compactPaths([readablePath, structuredPath]),
      } satisfies FeedbackEvidenceItem,
    ]),
    suggestedRoutes: mergeById([
      ...(current?.suggestedRoutes ?? []),
      {
        id: "route.requirements-workbench",
        title: "Route back to requirements workbench",
        target: "requirements-workbench",
        status: "active",
        suggestedAction: "在工作台里继续处理待确认问题、低风险补丁和结构化 diff。",
        linkedItems: evaluation.pendingEdits.map((item) => item.itemId).slice(0, 5),
      } satisfies FeedbackRoute,
      {
        id: "route.decision-panel",
        title: "Route into decision panel",
        target: "decision-panel",
        status: "active",
        suggestedAction: "把高风险提案与未决方案转化为显式 decision option，再请求用户确认。",
        linkedItems: evaluation.proposals.map((proposal) => proposal.itemId).slice(0, 5),
      } satisfies FeedbackRoute,
    ]),
  };
}

function buildDecisionRecord(
  document: IntentIrDocument,
  evaluation: SubmissionEvaluation,
  current: DecisionRecordDocument | undefined,
  readablePath?: string,
  structuredPath?: string,
): DecisionRecordDocument {
  const generatedPendingDecisions = evaluation.proposals.map((proposal, index) => ({
    id: `decision.proposal.${proposal.proposalId}`,
    title: `确认结构化变更 ${proposal.section}.${proposal.itemId}`,
    status: "draft",
    context: proposal.rationale,
    options: buildProposalDecisionOptions(proposal.itemId),
    recommendedOptionId: proposal.risk === "medium" ? "option.apply-proposal" : undefined,
    linkedItems: [proposal.itemId],
  }) satisfies PendingDecisionRecord);

  return {
    meta: buildArtifactMeta(current?.meta, {
      id: current?.meta.id ?? `decision-record.${document.meta.id}.local`,
      name: current?.meta.name ?? `${document.meta.name} local delivery decisions`,
      status: current?.meta.status ?? "active",
      source: "local-delivery-pipeline",
      linkedReadableDoc: readablePath,
      linkedStructuredState: structuredPath,
    }),
    summary: evaluation.summary.canSubmit
      ? "当前没有新的高风险提案需要决策，可直接推进交付链路。"
      : `当前提交产生 ${generatedPendingDecisions.length} 个高风险提案与 ${evaluation.summary.unresolvedDecisionCount} 个待决策事项。`,
    pendingDecisions: mergeById([
      ...(current?.pendingDecisions ?? []),
      ...generatedPendingDecisions,
    ]),
    confirmedDecisions: current?.confirmedDecisions ?? [],
    confirmations: current?.confirmations ?? buildDefaultConfirmations(generatedPendingDecisions),
  };
}

function buildArtifactMeta(
  current: ArtifactDocumentMeta | undefined,
  next: ArtifactDocumentMeta,
): ArtifactDocumentMeta {
  return {
    ...(current ?? {}),
    ...next,
    updatedAt: new Date().toISOString(),
  };
}

function buildProposalDecisionOptions(itemId: string): DecisionOption[] {
  return [
    {
      optionId: "option.apply-proposal",
      label: "接受当前提案",
      description: "将本轮结构化提案作为下一步写入候选。",
      impactScope: [itemId],
      recommended: true,
    },
    {
      optionId: "option.keep-current",
      label: "保持当前状态",
      description: "先不应用该高风险变更，继续补充上下文。",
      impactScope: [itemId],
    },
  ];
}

function buildDefaultConfirmations(items: PendingDecisionRecord[]): DecisionConfirmation[] {
  if (items.length === 0) {
    return [];
  }

  return [
    {
      id: `confirmation.${items[0].id}`,
      title: "待用户确认本轮高风险提案",
      status: "draft",
      confirmedBy: "user",
      linkedDecisions: items.map((item) => item.id),
      notes: "本地 submit pipeline 已整理出待决策项，等待工作台确认。",
    },
  ];
}

function suggestBlockingAlternatives(source: string): string[] {
  switch (source) {
    case "validation-error":
      return ["先修复结构化字段缺失或引用错误。", "重新导出 readable projection 并复查 diff。"]; 
    case "blocking-open-issue":
      return ["补齐所需输入。", "把问题升级为显式决策项。"]; 
    default:
      return ["调整需求或结构层设计。", "为该阻塞项选择替代实现路径。"]; 
  }
}

function compactPaths(paths: Array<string | undefined>): string[] {
  return paths.filter((entry): entry is string => Boolean(entry)).map((entry) => path.resolve(process.cwd(), entry));
}

function mergeById<T extends { id: string }>(items: T[]): T[] {
  const merged = new Map<string, T>();
  for (const item of items) {
    merged.set(item.id, item);
  }
  return Array.from(merged.values());
}
