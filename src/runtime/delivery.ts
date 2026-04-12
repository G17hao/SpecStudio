import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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
import { createI18n } from "../i18n";
import { ConfidenceThresholds } from "../ir/confidenceModel";
import { CompilationSpecDocument, GenerationResult } from "../ir/compilationModel";
import { DraftStage } from "../ir/draftModel";
import { DeliveryPlan, DeliveryRequest, IntentIrDiffReport, IntentIrDocument } from "../ir/model";
import { ReadableDocument } from "../types";
import { generateIntentProject } from "./generator";
import { buildIntentItemReference, resolveIntentItemDisplayName } from "./itemReference";
import { evaluateSubmission, SubmissionEvaluation } from "./submissionEvaluator";
import { buildProposalReportFromReadable, dumpIntentIrDocument, exportReadableIntent, materializeReadableIntent } from "./synchronizer";
import { writeDecisionRecord, writeFeedbackReport } from "../artifacts/io";

export interface LocalDeliveryStageResult {
  name: string;
  status: "success" | "blocked" | "failed" | "skipped";
  message: string;
}

export type DeliveryPipelineStatus = "success" | "proposal-required" | "blocked" | "failed";

export interface LocalDeliveryHandoffArtifact {
  artifactId:
    | "readable-source"
    | "structured-source"
    | "structured-candidate"
    | "readable-projection"
    | "feedback-report"
    | "decision-record"
    | "handoff-package"
    | "generated-output";
  label: string;
  path?: string;
  required: boolean;
  available: boolean;
}

export interface LocalDeliveryHandoff {
  intentId: string;
  pipelineStatus: DeliveryPipelineStatus;
  nextRoute: "requirements-workbench" | "decision-panel" | "implementation" | "git-ops";
  readyForGitOps: boolean;
  summary: string;
  pendingHumanActions: string[];
  artifactRefs: LocalDeliveryHandoffArtifact[];
  suggestedGitActions: string[];
}

export interface LocalDeliveryPipelineResult {
  pipelineStatus: DeliveryPipelineStatus;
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
  handoff: LocalDeliveryHandoff;
  handoffOutputPath?: string;
  generation?: GenerationResult;
}

export function planGitDrivenDelivery(
  document: IntentIrDocument,
  request: DeliveryRequest,
  options?: { locale?: string },
): DeliveryPlan {
  const i18n = createI18n(options?.locale);
  const structuredRef = `${document.meta.id}@structured:${request.intentCommitRef}`;
  const codePatchRef = `${document.meta.id}@code:${request.intentCommitRef}`;

  return {
    structuredCommitRef: structuredRef,
    codePatchRef,
    pipelineStatus: "proposal-required",
    stages: [
      {
        name: "parse-readable-document",
        description: i18n.text({
          en: "Read and parse the changed readable documentation layer.",
          zh: "读取并解析本次提交中变更的可读文档层。",
        }),
        stopsOnFailure: true,
      },
      {
        name: "materialize-structured-state",
        description: i18n.text({
          en: "Materialize confirmed semantics into the structured candidate state.",
          zh: "将确认后的语义写入结构清单层候选状态。",
        }),
        dependsOn: "parse-readable-document",
        stopsOnFailure: true,
      },
      {
        name: "review-structured-diff",
        description: i18n.text({
          en: "Surface high-risk fields and conflicts as proposals for review.",
          zh: "对高风险字段和冲突输出提案，等待确认。",
        }),
        dependsOn: "materialize-structured-state",
        stopsOnFailure: true,
      },
      {
        name: "apply-code-patch",
        description: i18n.text({
          en: "Apply code changes or generate an incremental scaffold from the structured diff.",
          zh: "基于结构层差异修改已有代码或生成增量骨架。",
        }),
        dependsOn: "review-structured-diff",
        stopsOnFailure: true,
      },
      {
        name: "run-verification",
        description: i18n.text({
          en: "Run tests, builds, or other project-level verification steps.",
          zh: "执行测试、构建或其他项目级校验。",
        }),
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
        i18n.text({
          en: "Preserve the intent commit reference and structured candidate patch for manual review.",
          zh: "保留意图提交引用和结构候选补丁，供人工审查。",
        }),
        i18n.text({
          en: "Retry code generation only after the structured diff is explicitly confirmed.",
          zh: "仅在确认后的结构差异上重试代码生成步骤。",
        }),
        i18n.text({
          en: "Never overwrite the previously confirmed structured state when a step fails.",
          zh: "任何失败都不得覆盖上一版已确认的结构层状态。",
        }),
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
    handoffOutputPath?: string;
    compilationSpec?: CompilationSpecDocument;
    generationOutRoot?: string;
    executeGenerate?: boolean;
    locale?: string;
  },
): LocalDeliveryPipelineResult {
  const i18n = createI18n(options?.locale);
  const proposalReport = buildProposalReportFromReadable(readable, current);
  const evaluation = evaluateSubmission(readable, current, {
    stage: options?.stage,
    thresholds: options?.thresholds,
    feedbackReport: options?.feedbackReport,
    decisionRecord: options?.decisionRecord,
    proposalReport,
    locale: options?.locale,
  });
  const stages: LocalDeliveryStageResult[] = [
    {
      name: "evaluate-submission",
      status: "success",
      message: i18n.text({
        en: `Submission evaluator status: ${i18n.submissionStatus(evaluation.evaluationStatus)}`,
        zh: `提交评估器状态为 ${i18n.submissionStatus(evaluation.evaluationStatus)}`,
      }),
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
      ? i18n.text({
        en: `Generated a structured candidate with ${materialized.skippedDiff.summary.confirmationRequired} item(s) still requiring confirmation.`,
        zh: `生成结构候选，仍有 ${materialized.skippedDiff.summary.confirmationRequired} 项待确认。`,
      })
      : i18n.text({
        en: "Structured candidate validation failed.",
        zh: "结构候选校验失败。",
      }),
  });

  const readableProjection = exportReadableIntent(materialized.outputDocument, {
    outputPath: options?.readableOutputPath,
    title: readable.title,
  });
  stages.push({
    name: "project-readable-projection",
    status: "success",
    message: i18n.text({
      en: "Generated the readable projection for the structured candidate.",
      zh: "生成结构层对应的可读投影。",
    }),
  });

  const feedbackReport = buildFeedbackReport(
    materialized.outputDocument,
    evaluation,
    options?.feedbackReport,
    options?.readablePath,
    options?.structuredPath,
    options?.locale,
  );
  const decisionRecord = buildDecisionRecord(
    materialized.outputDocument,
    evaluation,
    options?.decisionRecord,
    options?.readablePath,
    options?.structuredPath,
    options?.locale,
  );
  const feedbackOutputPath = options?.feedbackOutputPath ? writeFeedbackReport(feedbackReport, options.feedbackOutputPath) : undefined;
  const decisionOutputPath = options?.decisionOutputPath ? writeDecisionRecord(decisionRecord, options.decisionOutputPath) : undefined;
  stages.push({
    name: "update-artifacts",
    status: "success",
    message: i18n.text({
      en: `Updated feedback and decision artifacts with ${decisionRecord.pendingDecisions.length} pending decision(s).`,
      zh: `更新 feedback / decision artifacts，待决策 ${decisionRecord.pendingDecisions.length} 项。`,
    }),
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
      message: generation.readiness.ok
        ? i18n.text({ en: "Generated the controlled scaffold.", zh: "已生成受控骨架。" })
        : i18n.text({
            en: `Compile gate blocked ${generation.readiness.blockingItems.length} item(s).`,
            zh: `compile gate 阻塞 ${generation.readiness.blockingItems.length} 项。`,
          }),
    });
  } else {
    stages.push({
      name: "generate-skeleton",
      status: "skipped",
      message: i18n.text({
        en: "Skipped because this run is dry-run or no compilation spec was provided.",
        zh: "当前为 dry-run 或未提供 compilation spec。",
      }),
    });
  }

  const pipelineStatus = resolveDeliveryPipelineStatus({
    evaluation,
    validationOk: materialized.validation.ok,
    generation,
  });
  const handoff = buildLocalDeliveryHandoff({
    intentId: materialized.outputDocument.meta.id,
    pipelineStatus,
    evaluation,
    readablePath: options?.readablePath,
    structuredPath: options?.structuredPath,
    structuredCandidatePath: materialized.outputPath,
    readableProjectionPath: readableProjection.outputPath,
    feedbackOutputPath,
    decisionOutputPath,
    handoffPath: options?.handoffOutputPath,
    generationOutRoot: options?.generationOutRoot,
    generationAvailable: Boolean(generation?.readiness.ok),
    locale: options?.locale,
  });
  const handoffOutputPath = options?.handoffOutputPath
    ? writeLocalDeliveryHandoff(handoff, options.handoffOutputPath)
    : undefined;

  return {
    pipelineStatus,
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
    handoff,
    handoffOutputPath,
    generation,
  };
}

export function resolveDeliveryPipelineStatus(input: {
  evaluation: SubmissionEvaluation;
  validationOk?: boolean;
  generation?: GenerationResult;
}): DeliveryPipelineStatus {
  if (input.validationOk === false || input.evaluation.evaluationStatus === "blocked") {
    return "blocked";
  }
  if (input.generation && !input.generation.readiness.ok) {
    return "blocked";
  }
  if (!input.evaluation.summary.canSubmit) {
    return "proposal-required";
  }
  return "success";
}

export function buildLocalDeliveryHandoff(input: {
  intentId: string;
  pipelineStatus: DeliveryPipelineStatus;
  evaluation: SubmissionEvaluation;
  readablePath?: string;
  structuredPath?: string;
  structuredCandidatePath?: string;
  readableProjectionPath?: string;
  feedbackOutputPath?: string;
  decisionOutputPath?: string;
  handoffPath?: string;
  generationOutRoot?: string;
  generationAvailable?: boolean;
  locale?: string;
}): LocalDeliveryHandoff {
  const i18n = createI18n(input.locale);
  const nextRoute = resolveNextRoute(input.pipelineStatus, input.evaluation);
  const pendingHumanActions = buildPendingHumanActions(input.evaluation, nextRoute, input.pipelineStatus, input.locale);
  const readyForGitOps = input.pipelineStatus === "success" && input.evaluation.summary.canSubmit;

  return {
    intentId: input.intentId,
    pipelineStatus: input.pipelineStatus,
    nextRoute,
    readyForGitOps,
    summary: buildHandoffSummary(input.pipelineStatus, nextRoute, input.locale),
    pendingHumanActions,
    artifactRefs: [
      buildArtifactRef(
        "readable-source",
        i18n.text({ en: "Readable markdown", zh: "需求 Markdown" }),
        input.readablePath,
        true,
      ),
      buildArtifactRef(
        "structured-source",
        i18n.text({ en: "Structured baseline", zh: "当前结构状态" }),
        input.structuredPath,
        true,
      ),
      buildArtifactRef(
        "structured-candidate",
        i18n.text({ en: "Structured candidate", zh: "结构候选输出" }),
        input.structuredCandidatePath,
        true,
      ),
      buildArtifactRef(
        "readable-projection",
        i18n.text({ en: "Readable projection", zh: "结构层可读投影" }),
        input.readableProjectionPath,
        false,
      ),
      buildArtifactRef(
        "feedback-report",
        i18n.text({ en: "Implementation feedback", zh: "实现反馈报告" }),
        input.feedbackOutputPath,
        false,
      ),
      buildArtifactRef(
        "decision-record",
        i18n.text({ en: "Decision record", zh: "决策记录" }),
        input.decisionOutputPath,
        false,
      ),
      buildArtifactRef(
        "handoff-package",
        i18n.text({ en: "Delivery handoff", zh: "交付交接包" }),
        input.handoffPath,
        false,
      ),
      buildArtifactRef(
        "generated-output",
        i18n.text({ en: "Generated output directory", zh: "生成产物目录" }),
        input.generationAvailable ? input.generationOutRoot : undefined,
        false,
      ),
    ],
    suggestedGitActions: buildSuggestedGitActions(readyForGitOps, nextRoute, input.locale),
  };
}

export function writeLocalDeliveryHandoff(handoff: LocalDeliveryHandoff, filePath: string): string {
  const absolutePath = path.resolve(process.cwd(), filePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${JSON.stringify(handoff, null, 2)}\n`, "utf8");
  return absolutePath;
}

function buildFeedbackReport(
  document: IntentIrDocument,
  evaluation: SubmissionEvaluation,
  current: ImplementationFeedbackReport | undefined,
  readablePath?: string,
  structuredPath?: string,
  locale?: string,
): ImplementationFeedbackReport {
  const i18n = createI18n(locale);
  const summary = evaluation.summary.canSubmit
    ? i18n.text({
        en: "This local submit pipeline passed pre-submit evaluation and is ready for delivery or code generation.",
        zh: "本轮本地提交链路已通过提交前评估，待执行后续交付或代码生成。",
      })
    : i18n.text({
        en: `This local submit pipeline found ${evaluation.blockingReasons.length} blocker(s) and ${evaluation.summary.confirmationRequired} change(s) still requiring confirmation.`,
        zh: `本轮本地提交链路发现 ${evaluation.blockingReasons.length} 个阻塞项与 ${evaluation.summary.confirmationRequired} 个待确认变更。`,
      });

  return {
    meta: buildArtifactMeta(current?.meta, {
      id: current?.meta.id ?? `feedback.${document.meta.id}.local`,
      name: current?.meta.name ?? i18n.text({
        en: `${document.meta.name} local delivery feedback`,
        zh: `${document.meta.name} 本地交付反馈`,
      }),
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
        i18n.text({
          en: "Translate readable edits into a structured patch candidate.",
          zh: "把可读层编辑转成结构化补丁候选。",
        }),
        i18n.text({
          en: "Update feedback and decision artifacts for the workbench loop.",
          zh: "为工作台闭环更新 feedback 和 decision artifacts。",
        }),
      ],
      outcomes: [
        i18n.text({
          en: `Submission status: ${i18n.submissionStatus(evaluation.evaluationStatus)}`,
          zh: `提交状态：${i18n.submissionStatus(evaluation.evaluationStatus)}`,
        }),
        i18n.text({
          en: `Confirmation required: ${evaluation.summary.confirmationRequired}`,
          zh: `待确认项：${evaluation.summary.confirmationRequired}`,
        }),
        i18n.text({
          en: `Blocking reasons: ${evaluation.blockingReasons.length}`,
          zh: `阻塞原因：${evaluation.blockingReasons.length}`,
        }),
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
        suggestedAlternatives: suggestBlockingAlternatives(reason.source, locale),
        linkedItems: reason.linkedItemId ? [reason.linkedItemId] : undefined,
        suggestedRoute: reason.source === "feedback-report-item" ? "route.decision-panel" : "route.requirements-workbench",
      }) satisfies FeedbackBlockingItem),
    ]),
    evidence: mergeById([
      ...(current?.evidence ?? []),
      {
        id: `evidence.submit.${document.meta.id}`,
        title: i18n.text({
          en: "Local submit pipeline evaluated the current diff",
          zh: "本地提交流水线已评估当前 diff",
        }),
        status: "active",
        summary: i18n.text({
          en: `Evaluation status ${i18n.submissionStatus(evaluation.evaluationStatus)} with ${evaluation.summary.totalPendingEdits} pending edit(s).`,
          zh: `评估状态 ${i18n.submissionStatus(evaluation.evaluationStatus)}，待评估编辑 ${evaluation.summary.totalPendingEdits} 项。`,
        }),
        command: "specstudio submit <readable> <yaml>",
        artifactPaths: compactPaths([readablePath, structuredPath]),
      } satisfies FeedbackEvidenceItem,
    ]),
    suggestedRoutes: mergeById([
      ...(current?.suggestedRoutes ?? []),
      {
        id: "route.requirements-workbench",
        title: i18n.text({
          en: "Route back to the requirements workbench",
          zh: "回到需求工作台",
        }),
        target: "requirements-workbench",
        status: "active",
        suggestedAction: i18n.text({
          en: "Continue handling pending questions, low-risk patches, and structured diffs in the workbench.",
          zh: "在工作台里继续处理待确认问题、低风险补丁和结构化 diff。",
        }),
        linkedItems: evaluation.pendingEdits.map((item) => item.itemId).slice(0, 5),
      } satisfies FeedbackRoute,
      {
        id: "route.decision-panel",
        title: i18n.text({
          en: "Route into the decision panel",
          zh: "进入决策面板",
        }),
        target: "decision-panel",
        status: "active",
        suggestedAction: i18n.text({
          en: "Turn high-risk proposals and unresolved paths into explicit decision options, then request confirmation.",
          zh: "把高风险提案与未决方案转化为显式 decision option，再请求用户确认。",
        }),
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
  locale?: string,
): DecisionRecordDocument {
  const i18n = createI18n(locale);
  const generatedPendingDecisions = evaluation.proposals.map((proposal, index) => {
    const proposalSection = proposal.section as Exclude<keyof IntentIrDocument, "meta">;
    const itemReference = buildIntentItemReference(proposalSection, proposal.itemId);
    const itemLabel = resolveIntentItemDisplayName(document, proposalSection, proposal.itemId);
    return {
      id: `decision.proposal.${proposal.proposalId}`,
      title: i18n.text({
        en: itemLabel === itemReference
          ? `Confirm structured change ${itemReference}`
          : `Confirm structured change: ${itemLabel}`,
        zh: itemLabel === itemReference
          ? `确认结构化变更 ${itemReference}`
          : `确认结构化变更：${itemLabel}`,
      }),
      status: "draft",
      context: proposal.rationale,
      options: buildProposalDecisionOptions(itemReference, locale),
      recommendedOptionId: proposal.risk === "medium" ? "option.apply-proposal" : undefined,
      linkedItems: [itemReference],
    } satisfies PendingDecisionRecord;
  });

  return {
    meta: buildArtifactMeta(current?.meta, {
      id: current?.meta.id ?? `decision-record.${document.meta.id}.local`,
      name: current?.meta.name ?? i18n.text({
        en: `${document.meta.name} local delivery decisions`,
        zh: `${document.meta.name} 本地交付决策`,
      }),
      status: current?.meta.status ?? "active",
      source: "local-delivery-pipeline",
      linkedReadableDoc: readablePath,
      linkedStructuredState: structuredPath,
    }),
    summary: evaluation.summary.canSubmit
      ? i18n.text({
          en: "No new high-risk proposals require decisions. The delivery flow can continue.",
          zh: "当前没有新的高风险提案需要决策，可直接推进交付链路。",
        })
      : i18n.text({
          en: `This submission produced ${generatedPendingDecisions.length} high-risk proposal(s) and ${evaluation.summary.unresolvedDecisionCount} unresolved decision item(s).`,
          zh: `当前提交产生 ${generatedPendingDecisions.length} 个高风险提案与 ${evaluation.summary.unresolvedDecisionCount} 个待决策事项。`,
        }),
    pendingDecisions: mergeById([
      ...(current?.pendingDecisions ?? []),
      ...generatedPendingDecisions,
    ]),
    confirmedDecisions: current?.confirmedDecisions ?? [],
    confirmations: current?.confirmations ?? buildDefaultConfirmations(generatedPendingDecisions, locale),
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

function buildProposalDecisionOptions(itemId: string, locale?: string): DecisionOption[] {
  const i18n = createI18n(locale);
  return [
    {
      optionId: "option.apply-proposal",
      label: i18n.text({ en: "Apply this proposal", zh: "接受当前提案" }),
      description: i18n.text({
        en: "Write the structured proposal into the next confirmed structured state.",
        zh: "将本轮结构化提案写入下一版已确认的结构层状态。",
      }),
      impactScope: [itemId],
      recommended: true,
    },
    {
      optionId: "option.keep-current",
      label: i18n.text({ en: "Keep the current state", zh: "保持当前状态" }),
      description: i18n.text({
        en: "Do not apply this high-risk change yet and gather more context first.",
        zh: "先不应用该高风险变更，继续补充上下文。",
      }),
      impactScope: [itemId],
    },
  ];
}

function buildDefaultConfirmations(items: PendingDecisionRecord[], locale?: string): DecisionConfirmation[] {
  const i18n = createI18n(locale);
  if (items.length === 0) {
    return [];
  }

  return [
    {
      id: `confirmation.${items[0].id}`,
      title: i18n.text({
        en: "Pending confirmation for the current high-risk proposal set",
        zh: "待用户确认本轮高风险提案",
      }),
      status: "draft",
      confirmedBy: "user",
      linkedDecisions: items.map((item) => item.id),
      notes: i18n.text({
        en: "The local submit pipeline collected pending decision items and is waiting for workbench confirmation.",
        zh: "本地 submit pipeline 已整理出待决策项，等待工作台确认。",
      }),
    },
  ];
}

function suggestBlockingAlternatives(source: string, locale?: string): string[] {
  const i18n = createI18n(locale);
  switch (source) {
    case "validation-error":
      return i18n.text({
        en: [
          "Fix missing structured fields or broken references first.",
          "Re-export the readable projection and inspect the diff again.",
        ],
        zh: ["先修复结构化字段缺失或引用错误。", "重新导出 readable projection 并复查 diff。"],
      });
    case "blocking-open-issue":
      return i18n.text({
        en: ["Provide the missing input.", "Promote the blocker into an explicit decision item."],
        zh: ["补齐所需输入。", "把问题升级为显式决策项。"],
      });
    default:
      return i18n.text({
        en: ["Adjust the requirement or structured design.", "Choose an alternative implementation path for this blocker."],
        zh: ["调整需求或结构层设计。", "为该阻塞项选择替代实现路径。"],
      });
  }
}

function compactPaths(paths: Array<string | undefined>): string[] {
  return paths.filter((entry): entry is string => Boolean(entry)).map((entry) => path.resolve(process.cwd(), entry));
}

function buildArtifactRef(
  artifactId: LocalDeliveryHandoffArtifact["artifactId"],
  label: string,
  targetPath: string | undefined,
  required: boolean,
): LocalDeliveryHandoffArtifact {
  const absolutePath = targetPath ? path.resolve(process.cwd(), targetPath) : undefined;
  return {
    artifactId,
    label,
    path: absolutePath,
    required,
    available: Boolean(absolutePath && existsSync(absolutePath)),
  };
}

function resolveNextRoute(
  pipelineStatus: DeliveryPipelineStatus,
  evaluation: SubmissionEvaluation,
): LocalDeliveryHandoff["nextRoute"] {
  if (pipelineStatus === "success") {
    return "git-ops";
  }
  if (evaluation.summary.unresolvedDecisionCount > 0) {
    return "decision-panel";
  }
  if (evaluation.summary.backendBlockerCount > 0) {
    return "implementation";
  }
  return "requirements-workbench";
}

function buildPendingHumanActions(
  evaluation: SubmissionEvaluation,
  nextRoute: LocalDeliveryHandoff["nextRoute"],
  pipelineStatus: DeliveryPipelineStatus,
  locale?: string,
): string[] {
  const i18n = createI18n(locale);
  const actions: string[] = [];

  if (evaluation.summary.confirmationRequired > 0) {
    actions.push(i18n.text({
      en: `Confirm ${evaluation.summary.confirmationRequired} high-risk or delete-type structured change(s).`,
      zh: `确认 ${evaluation.summary.confirmationRequired} 项高风险或删除类结构变更。`,
    }));
  }
  if (evaluation.summary.blockingQuestionCount > 0) {
    actions.push(i18n.text({
      en: `Answer ${evaluation.summary.blockingQuestionCount} blocking clarification question(s).`,
      zh: `回答 ${evaluation.summary.blockingQuestionCount} 个阻塞性澄清问题。`,
    }));
  }
  if (evaluation.summary.importantQuestionCount > 0) {
    actions.push(i18n.text({
      en: `Resolve ${evaluation.summary.importantQuestionCount} important clarification question(s) that are not yet blocking.`,
      zh: `处理 ${evaluation.summary.importantQuestionCount} 个重要但未阻塞的澄清问题。`,
    }));
  }
  if (evaluation.summary.unresolvedDecisionCount > 0) {
    actions.push(i18n.text({
      en: `Review ${evaluation.summary.unresolvedDecisionCount} unresolved decision item(s) in the decision panel.`,
      zh: `在决策面板里清理 ${evaluation.summary.unresolvedDecisionCount} 个待决策事项。`,
    }));
  }
  if (evaluation.summary.backendBlockerCount > 0) {
    actions.push(i18n.text({
      en: `Handle ${evaluation.summary.backendBlockerCount} implementation or feedback blocker(s).`,
      zh: `处理 ${evaluation.summary.backendBlockerCount} 个实现或反馈阻塞项。`,
    }));
  }
  if (evaluation.summary.validationErrorCount > 0) {
    actions.push(i18n.text({
      en: `Fix ${evaluation.summary.validationErrorCount} structured validation error(s).`,
      zh: `修复 ${evaluation.summary.validationErrorCount} 个结构校验错误。`,
    }));
  }
  if (evaluation.summary.unsupportedBlockCount > 0) {
    actions.push(i18n.text({
      en: `Resolve ${evaluation.summary.unsupportedBlockCount} readable block(s) that are still unmapped to the structured layer.`,
      zh: `补齐 ${evaluation.summary.unsupportedBlockCount} 个尚未映射的可读块。`,
    }));
  }
  if (actions.length === 0) {
    actions.push(
      pipelineStatus === "success"
        ? i18n.text({
            en: "The current spec is ready for delivery and can move into the Git/PR flow.",
            zh: "当前规格已满足交付条件，可以进入 Git/PR 提交流水线。",
          })
        : i18n.text({
            en: `No extra manual action is required right now. Continue in ${i18n.deliveryRoute(nextRoute)}.`,
            zh: `当前无额外人工动作，下一步进入 ${i18n.deliveryRoute(nextRoute)}。`,
          }),
    );
  }

  return actions;
}

function buildHandoffSummary(
  pipelineStatus: DeliveryPipelineStatus,
  nextRoute: LocalDeliveryHandoff["nextRoute"],
  locale?: string,
): string {
  const i18n = createI18n(locale);
  switch (pipelineStatus) {
    case "success":
      return i18n.text({
        en: "The current spec has converged to a deliverable state. Hand the structured candidate and related artifacts to the Git/PR flow.",
        zh: "当前规格已收敛到可交付状态，可以将结构候选与相关 artifact 交给 Git/PR 链路。",
      });
    case "blocked":
      return i18n.text({
        en: `The current delivery flow is blocked. Resolve feedback, validation errors, or design conflicts in ${i18n.deliveryRoute(nextRoute)} first.`,
        zh: `当前交付链路被阻塞，需先在 ${i18n.deliveryRoute(nextRoute)} 处理反馈、校验错误或设计冲突。`,
      });
    case "failed":
      return i18n.text({
        en: "The current delivery flow failed and requires manual inspection of the pipeline steps and outputs.",
        zh: "当前交付链路执行失败，需要人工检查流水线步骤与输出。",
      });
    default:
      return i18n.text({
        en: `The current delivery flow still needs manual confirmation. Return to ${i18n.deliveryRoute(nextRoute)} to complete review.`,
        zh: `当前交付链路仍需人工确认，下一步建议回到 ${i18n.deliveryRoute(nextRoute)} 完成审查。`,
      });
  }
}

function buildSuggestedGitActions(
  readyForGitOps: boolean,
  nextRoute: LocalDeliveryHandoff["nextRoute"],
  locale?: string,
): string[] {
  const i18n = createI18n(locale);
  if (!readyForGitOps) {
    return [
      i18n.text({
        en: `Complete manual confirmation in ${i18n.deliveryRoute(nextRoute)} before exporting a new handoff package.`,
        zh: `先在 ${i18n.deliveryRoute(nextRoute)} 完成人工确认，再导出新的 handoff package。`,
      }),
      i18n.text({
        en: "Confirm the structured candidate, feedback report, and decision record before moving into Git commits or PR review.",
        zh: "确认结构候选、反馈报告和决策记录后，再进入 Git 提交或 PR 审查。",
      }),
    ];
  }

  return [
    i18n.text({
      en: "Commit the structured candidate and related artifacts to the intent repository branch.",
      zh: "提交结构候选与相关 artifact 到意图仓库分支。",
    }),
    i18n.text({
      en: "Create the downstream implementation branch or PR from the handoff package.",
      zh: "基于 handoff package 创建下游实现分支或 PR。",
    }),
    i18n.text({
      en: "Have the implementation agent change code from the structured diff and artifacts instead of rewriting the whole target repository.",
      zh: "让实现 agent 仅基于结构 diff 和 artifact 修改代码，而不是重写整个目标仓库。",
    }),
  ];
}

function mergeById<T extends { id: string }>(items: T[]): T[] {
  const merged = new Map<string, T>();
  for (const item of items) {
    merged.set(item.id, item);
  }
  return Array.from(merged.values());
}
