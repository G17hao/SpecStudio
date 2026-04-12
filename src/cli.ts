#!/usr/bin/env node

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadDecisionRecord } from "./artifacts/loadDecisionRecord";
import { loadFeedbackReport } from "./artifacts/loadFeedbackReport";
import { createI18n } from "./i18n";
import { summarizeDecisionRecord } from "./artifacts/summarizeDecisionRecord";
import { summarizeFeedbackReport } from "./artifacts/summarizeFeedbackReport";
import { validateDecisionRecord } from "./artifacts/validateDecisionRecord";
import { validateFeedbackReport } from "./artifacts/validateFeedbackReport";
import { DEFAULT_CONFIDENCE_THRESHOLDS } from "./ir/confidenceModel";
import { DraftStage, DRAFT_STAGE_ORDER } from "./ir/draftModel";
import { loadCompilationSpec } from "./ir/loadCompilationSpec";
import { loadIntentIrDocument } from "./ir/loadIntentIr";
import { DeliveryRequest, OrchestrationRequest } from "./ir/model";
import { summarizeIntentIr } from "./ir/summarizeIntentIr";
import { validateIntentIr } from "./ir/validateIntentIr";
import { parseReadableDocument } from "./readable/parseReadable";
import { buildInteractiveView, evaluateConfidence } from "./runtime/confidenceEvaluator";
import { planGitDrivenDelivery, runLocalDeliveryPipeline } from "./runtime/delivery";
import {
  advanceStage,
  analyzeSectionCoverage,
  checkStageTransition,
  createDraftSession,
  generatePendingQuestions,
  getAgentPromptStrategy,
} from "./runtime/draftManager";
import { generateIntentProject } from "./runtime/generator";
import { orchestrateIntent } from "./runtime/orchestrator";
import { evaluateSubmission, SubmissionMode } from "./runtime/submissionEvaluator";
import { buildProposalReportFromReadable, diffIntentIrDocuments, dumpIntentIrDocument, exportReadableIntent, materializeReadableIntent, syncReadableIntent } from "./runtime/synchronizer";
import { buildWorkbenchView } from "./runtime/workbench";

process.stdout.on("error", handleBrokenPipe);
process.stderr.on("error", handleBrokenPipe);

const CLI_I18N = createI18n();
const CLI_LOCALE = CLI_I18N.locale;

function main(): void {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === "help" || command === "--help") {
    printHelp();
    return;
  }

  switch (command) {
    case "parse":
      runParse(args.slice(1));
      return;
    case "validate-ir":
      runValidateIr(args.slice(1));
      return;
    case "inspect-ir":
      runInspectIr(args.slice(1));
      return;
    case "validate-feedback":
      runValidateFeedback(args.slice(1));
      return;
    case "inspect-feedback":
      runInspectFeedback(args.slice(1));
      return;
    case "validate-decision":
      runValidateDecision(args.slice(1));
      return;
    case "inspect-decision":
      runInspectDecision(args.slice(1));
      return;
    case "orchestrate":
      runOrchestrate(args.slice(1));
      return;
    case "plan-delivery":
      runPlanDelivery(args.slice(1));
      return;
    case "submit":
      runSubmit(args.slice(1));
      return;
    case "propose":
      runPropose(args.slice(1));
      return;
    case "diff":
      runDiff(args.slice(1));
      return;
    case "materialize":
      runMaterialize(args.slice(1));
      return;
    case "sync":
      runSync(args.slice(1));
      return;
    case "export-readable":
      runExportReadable(args.slice(1));
      return;
    case "generate":
      runGenerate(args.slice(1));
      return;
    case "evaluate":
      runEvaluate(args.slice(1));
      return;
    case "evaluate-submission":
      runEvaluateSubmission(args.slice(1));
      return;
    case "draft":
      runDraft(args.slice(1));
      return;
    case "workbench":
      runWorkbench(args.slice(1));
      return;
    default:
      console.error(CLI_I18N.text({
        en: `Unsupported command: ${command}`,
        zh: `不支持的命令：${command}`,
      }));
      printHelp();
      process.exitCode = 1;
      return;
  }
}

function runParse(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  const outIndex = args.indexOf("--out");
  const outPath = outIndex >= 0 ? args[outIndex + 1] : undefined;

  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing readable markdown path.", zh: "缺少需求 Markdown 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const absolutePath = path.resolve(process.cwd(), targetPath);
  const markdown = readFileSync(absolutePath, "utf8");
  const parsed = parseReadableDocument(markdown, absolutePath);
  const output = JSON.stringify(parsed, null, 2);

  if (outPath) {
    const absoluteOutPath = path.resolve(process.cwd(), outPath);
    writeFileSync(absoluteOutPath, `${output}\n`, "utf8");
    console.error(CLI_I18N.text({
      en: `Wrote parsed output to ${absoluteOutPath}`,
      zh: `已将解析结果写入 ${absoluteOutPath}`,
    }));
    return;
  }

  process.stdout.write(`${output}\n`);
}

function runValidateIr(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing YAML IR path.", zh: "缺少 YAML IR 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const report = validateIntentIr(document);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.ok) {
    process.exitCode = 1;
  }
}

function runInspectIr(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing YAML IR path.", zh: "缺少 YAML IR 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const summary = summarizeIntentIr(document);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

function runValidateFeedback(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing feedback YAML path.", zh: "缺少 feedback YAML 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadFeedbackReport(targetPath);
  const report = validateFeedbackReport(document);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.ok) {
    process.exitCode = 1;
  }
}

function runInspectFeedback(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing feedback YAML path.", zh: "缺少 feedback YAML 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadFeedbackReport(targetPath);
  const summary = summarizeFeedbackReport(document);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

function runValidateDecision(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing decision YAML path.", zh: "缺少 decision YAML 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadDecisionRecord(targetPath);
  const report = validateDecisionRecord(document);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.ok) {
    process.exitCode = 1;
  }
}

function runInspectDecision(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing decision YAML path.", zh: "缺少 decision YAML 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadDecisionRecord(targetPath);
  const summary = summarizeDecisionRecord(document);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

function runOrchestrate(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  const workflowStage = readOption(args, "--stage") ?? "modeling";
  const actionType = readOption(args, "--action") ?? "manual-update";
  const highRisk = args.includes("--high-risk");

  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing YAML IR path.", zh: "缺少 YAML IR 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const request: OrchestrationRequest = {
    workflowStage,
    userAction: {
      type: actionType,
      highRisk,
    },
    pendingDiffs: [],
    currentIntentState: { intentId: document.meta.id },
  };

  const result = orchestrateIntent(document, request);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

function runPlanDelivery(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  const intentCommitRef = readOption(args, "--intent-commit") ?? "HEAD";
  const codebaseTargetRef = readOption(args, "--code-target") ?? "main";
  const changedDoc = readOption(args, "--doc") ?? "docs/examples/intent-ir-project-readable.sample.md";

  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing YAML IR path.", zh: "缺少 YAML IR 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const request: DeliveryRequest = {
    intentCommitRef,
    changedReadableDocs: [changedDoc],
    codebaseTargetRef,
    previousStructuredStateRef: `${intentCommitRef}^`,
  };

  const plan = planGitDrivenDelivery(document, request, { locale: CLI_LOCALE });
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
}

function runSubmit(args: string[]): void {
  const readablePath = args[0];
  const structuredPath = args[1];
  const stageArg = readOption(args, "--stage") as DraftStage | undefined;
  const autoThreshold = readOption(args, "--auto-threshold");
  const warnThreshold = readOption(args, "--warn-threshold");
  const feedbackPath = readOption(args, "--feedback");
  const decisionPath = readOption(args, "--decision");
  const structuredOutputPath = readOption(args, "--out-structured");
  const readableOutputPath = readOption(args, "--out-readable");
  const feedbackOutputPath = readOption(args, "--out-feedback");
  const decisionOutputPath = readOption(args, "--out-decision");
  const handoffOutputPath = readOption(args, "--out-handoff");
  const compilationPath = readOption(args, "--compilation");
  const generationOutRoot = readOption(args, "--out-root");
  const applyHighRisk = args.includes("--apply-high-risk");
  const executeGenerate = args.includes("--execute-generate");

  if (!readablePath || !structuredPath) {
    console.error(CLI_I18N.text({
      en: "Missing readable markdown path or YAML IR path.",
      zh: "缺少需求 Markdown 路径或 YAML IR 路径。",
    }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const thresholds = {
    autoExecute: autoThreshold ? parseFloat(autoThreshold) : DEFAULT_CONFIDENCE_THRESHOLDS.autoExecute,
    warnExecute: warnThreshold ? parseFloat(warnThreshold) : DEFAULT_CONFIDENCE_THRESHOLDS.warnExecute,
  };
  const stage = stageArg && DRAFT_STAGE_ORDER.includes(stageArg) ? stageArg : "draft";
  const readable = loadReadableDocument(readablePath);
  const current = loadIntentIrDocument(structuredPath);
  const feedbackReport = feedbackPath ? loadFeedbackReport(feedbackPath) : undefined;
  const decisionRecord = decisionPath ? loadDecisionRecord(decisionPath) : undefined;
  const compilationSpec = compilationPath ? loadCompilationSpec(compilationPath) : undefined;
  const result = runLocalDeliveryPipeline(readable, current, {
    stage,
    thresholds,
    applyHighRisk,
    feedbackReport,
    decisionRecord,
    readablePath: path.resolve(process.cwd(), readablePath),
    structuredPath: path.resolve(process.cwd(), structuredPath),
    structuredOutputPath,
    readableOutputPath,
    feedbackOutputPath,
    decisionOutputPath,
    handoffOutputPath,
    compilationSpec,
    generationOutRoot,
    executeGenerate,
    locale: CLI_LOCALE,
  });

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

  if (result.pipelineStatus !== "success") {
    process.exitCode = 1;
  }
}

function runPropose(args: string[]): void {
  const readablePath = args[0];
  const structuredPath = args[1];

  if (!readablePath || !structuredPath) {
    console.error(CLI_I18N.text({
      en: "Missing readable markdown path or YAML IR path.",
      zh: "缺少需求 Markdown 路径或 YAML IR 路径。",
    }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const readable = loadReadableDocument(readablePath);
  const current = loadIntentIrDocument(structuredPath);
  const proposalReport = buildProposalReportFromReadable(readable, current);
  process.stdout.write(`${JSON.stringify(proposalReport, null, 2)}\n`);
}

function runDiff(args: string[]): void {
  const readablePath = args[0];
  const structuredPath = args[1];

  if (!readablePath || !structuredPath) {
    console.error(CLI_I18N.text({
      en: "Missing readable markdown path or YAML IR path.",
      zh: "缺少需求 Markdown 路径或 YAML IR 路径。",
    }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const readable = loadReadableDocument(readablePath);
  const current = loadIntentIrDocument(structuredPath);
  const proposalReport = buildProposalReportFromReadable(readable, current);
  const diffReport = diffIntentIrDocuments(current, proposalReport.proposedDocument);
  process.stdout.write(`${JSON.stringify(diffReport, null, 2)}\n`);
}

function runMaterialize(args: string[]): void {
  const readablePath = args[0];
  const structuredPath = args[1];
  const outputPath = readOption(args, "--out");
  const applyHighRisk = args.includes("--apply-high-risk");
  const printYaml = args.includes("--print-yaml");

  if (!readablePath || !structuredPath) {
    console.error(CLI_I18N.text({
      en: "Missing readable markdown path or YAML IR path.",
      zh: "缺少需求 Markdown 路径或 YAML IR 路径。",
    }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const readable = loadReadableDocument(readablePath);
  const current = loadIntentIrDocument(structuredPath);
  const result = materializeReadableIntent(readable, current, { outputPath, applyHighRisk });

  if (printYaml && !outputPath) {
    process.stdout.write(`${dumpIntentIrDocument(result.outputDocument)}\n`);
    return;
  }

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!result.validation.ok) {
    process.exitCode = 1;
  }
}

function runSync(args: string[]): void {
  const readablePath = args[0];
  const structuredPath = args[1];
  const outputPath = readOption(args, "--out");
  const applyHighRisk = args.includes("--apply-high-risk");

  if (!readablePath || !structuredPath) {
    console.error(CLI_I18N.text({
      en: "Missing readable markdown path or YAML IR path.",
      zh: "缺少需求 Markdown 路径或 YAML IR 路径。",
    }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const readable = loadReadableDocument(readablePath);
  const current = loadIntentIrDocument(structuredPath);
  const result = syncReadableIntent(readable, current, { outputPath, applyHighRisk });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

  if (result.status === "invalid") {
    process.exitCode = 1;
  }
}

function runExportReadable(args: string[]): void {
  const targetPath = args[0];
  const outputPath = readOption(args, "--out");
  const title = readOption(args, "--title");

  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing YAML IR path.", zh: "缺少 YAML IR 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const result = exportReadableIntent(document, { outputPath, title });

  if (outputPath) {
    process.stdout.write(`${JSON.stringify({ outputPath: result.outputPath }, null, 2)}\n`);
    return;
  }

  process.stdout.write(`${result.markdown}\n`);
}

function runGenerate(args: string[]): void {
  const targetPath = args[0];
  const compilationPath = args[1];
  const outRoot = readOption(args, "--out-root");
  const feedbackPath = readOption(args, "--feedback");
  const decisionPath = readOption(args, "--decision");

  if (!targetPath || !compilationPath) {
    console.error(CLI_I18N.text({
      en: "Missing YAML IR path or compilation spec path.",
      zh: "缺少 YAML IR 路径或 compilation spec 路径。",
    }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const compilationSpec = loadCompilationSpec(compilationPath);
  const feedbackReport = feedbackPath ? loadFeedbackReport(feedbackPath) : undefined;
  const decisionRecord = decisionPath ? loadDecisionRecord(decisionPath) : undefined;
  const result = generateIntentProject(document, compilationSpec, { outRoot, feedbackReport, decisionRecord });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

  if (!result.readiness.ok) {
    process.exitCode = 1;
  }
}

function runEvaluate(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  const autoThreshold = readOption(args, "--auto-threshold");
  const warnThreshold = readOption(args, "--warn-threshold");
  const interactive = args.includes("--interactive");

  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing YAML IR path.", zh: "缺少 YAML IR 路径。" }));
    printHelp();
    process.exitCode = 1;
    return;
  }

  const thresholds = {
    autoExecute: autoThreshold ? parseFloat(autoThreshold) : DEFAULT_CONFIDENCE_THRESHOLDS.autoExecute,
    warnExecute: warnThreshold ? parseFloat(warnThreshold) : DEFAULT_CONFIDENCE_THRESHOLDS.warnExecute,
  };

  const document = loadIntentIrDocument(targetPath);
  const plan = evaluateConfidence(document, thresholds);

  if (interactive) {
    const view = buildInteractiveView(plan);
    process.stdout.write(`${JSON.stringify(view, null, 2)}\n`);
  } else {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  }

  if (!plan.summary.canProceed) {
    process.exitCode = 1;
  }
}

function runEvaluateSubmission(args: string[]): void {
  const readablePath = args[0];
  const structuredPath = args[1];
  const stageArg = readOption(args, "--stage") as DraftStage | undefined;
  const autoThreshold = readOption(args, "--auto-threshold");
  const warnThreshold = readOption(args, "--warn-threshold");
  const feedbackPath = readOption(args, "--feedback");
  const decisionPath = readOption(args, "--decision");
  const modeArg = readOption(args, "--mode") as SubmissionMode | undefined;

  if (!readablePath || !structuredPath) {
    console.error(CLI_I18N.text({
      en: "Missing readable markdown path or YAML IR path.",
      zh: "缺少需求 Markdown 路径或 YAML IR 路径。",
    }));
    process.exitCode = 1;
    return;
  }

  const thresholds = {
    autoExecute: autoThreshold ? parseFloat(autoThreshold) : DEFAULT_CONFIDENCE_THRESHOLDS.autoExecute,
    warnExecute: warnThreshold ? parseFloat(warnThreshold) : DEFAULT_CONFIDENCE_THRESHOLDS.warnExecute,
  };
  const stage = stageArg && DRAFT_STAGE_ORDER.includes(stageArg) ? stageArg : "draft";
  const readable = loadReadableDocument(readablePath);
  const current = loadIntentIrDocument(structuredPath);
  const feedbackReport = feedbackPath ? loadFeedbackReport(feedbackPath) : undefined;
  const decisionRecord = decisionPath ? loadDecisionRecord(decisionPath) : undefined;
  const result = evaluateSubmission(readable, current, {
    stage,
    thresholds,
    mode: modeArg,
    feedbackReport,
    decisionRecord,
    locale: CLI_LOCALE,
  });

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

  if (!result.summary.canSubmit) {
    process.exitCode = 1;
  }
}

function runDraft(args: string[]): void {
  const subcommand = args[0];
  if (!subcommand) {
    console.error(CLI_I18N.text({
      en: "Missing draft subcommand. Use: init, status, prompt, advance",
      zh: "缺少 draft 子命令。可用值：init、status、prompt、advance",
    }));
    process.exitCode = 1;
    return;
  }

  switch (subcommand) {
    case "init":
      runDraftInit(args.slice(1));
      return;
    case "status":
      runDraftStatus(args.slice(1));
      return;
    case "prompt":
      runDraftPrompt(args.slice(1));
      return;
    case "advance":
      runDraftAdvance(args.slice(1));
      return;
    default:
      console.error(CLI_I18N.text({
        en: `Unknown draft subcommand: ${subcommand}`,
        zh: `未知的 draft 子命令：${subcommand}`,
      }));
      process.exitCode = 1;
  }
}

function runDraftInit(args: string[]): void {
  const projectId = args[0] ?? "unnamed-project";
  const session = createDraftSession(projectId);
  process.stdout.write(`${JSON.stringify(session, null, 2)}\n`);
}

function runDraftStatus(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  const stageArg = readOption(args, "--stage") as DraftStage | undefined;

  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing YAML IR path.", zh: "缺少 YAML IR 路径。" }));
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const plan = evaluateConfidence(document);
  const stage = stageArg && DRAFT_STAGE_ORDER.includes(stageArg) ? stageArg : "draft";
  const questions = generatePendingQuestions(document, plan, stage);
  const sectionStatuses = analyzeSectionCoverage(document);

  const result = {
    stage,
    sectionStatuses,
    pendingQuestions: questions,
    confidenceSummary: plan.summary,
  };

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

function runDraftPrompt(args: string[]): void {
  const stageArg = readOption(args, "--stage") as DraftStage | undefined;
  const targetPath = findPositionalArg(args);

  const stage = stageArg && DRAFT_STAGE_ORDER.includes(stageArg) ? stageArg : "sketch";
  const session = createDraftSession("prompt-query");
  session.currentStage = stage;

  const document = targetPath ? loadIntentIrDocument(targetPath) : undefined;
  const strategy = getAgentPromptStrategy(stage, session, document);

  process.stdout.write(`${JSON.stringify(strategy, null, 2)}\n`);
}

function runDraftAdvance(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  const stageArg = readOption(args, "--stage") as DraftStage | undefined;

  if (!targetPath) {
    console.error(CLI_I18N.text({ en: "Missing YAML IR path.", zh: "缺少 YAML IR 路径。" }));
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const session = createDraftSession(document.meta.id);
  session.currentStage = stageArg && DRAFT_STAGE_ORDER.includes(stageArg) ? stageArg : "sketch";

  const check = checkStageTransition(session, document);
  process.stdout.write(`${JSON.stringify(check, null, 2)}\n`);

  if (!check.canAdvance) {
    process.exitCode = 1;
  }
}

function runWorkbench(args: string[]): void {
  const readablePath = args[0];
  const structuredPath = args[1];
  const stageArg = readOption(args, "--stage") as DraftStage | undefined;
  const autoThreshold = readOption(args, "--auto-threshold");
  const warnThreshold = readOption(args, "--warn-threshold");
  const feedbackPath = readOption(args, "--feedback");
  const decisionPath = readOption(args, "--decision");
  const handoffPath = readOption(args, "--handoff");

  if (!readablePath || !structuredPath) {
    console.error(CLI_I18N.text({
      en: "Missing readable markdown path or YAML IR path.",
      zh: "缺少需求 Markdown 路径或 YAML IR 路径。",
    }));
    process.exitCode = 1;
    return;
  }

  const thresholds = {
    autoExecute: autoThreshold ? parseFloat(autoThreshold) : DEFAULT_CONFIDENCE_THRESHOLDS.autoExecute,
    warnExecute: warnThreshold ? parseFloat(warnThreshold) : DEFAULT_CONFIDENCE_THRESHOLDS.warnExecute,
  };
  const stage = stageArg && DRAFT_STAGE_ORDER.includes(stageArg) ? stageArg : "draft";
  const readable = loadReadableDocument(readablePath);
  const current = loadIntentIrDocument(structuredPath);
  const feedbackReport = feedbackPath ? loadFeedbackReport(feedbackPath) : undefined;
  const decisionRecord = decisionPath ? loadDecisionRecord(decisionPath) : undefined;
  const availableHandoffPath = handoffPath && existsSync(handoffPath)
    ? path.resolve(process.cwd(), handoffPath)
    : undefined;
  const result = buildWorkbenchView(readable, current, {
    stage,
    thresholds,
    readablePath: path.resolve(process.cwd(), readablePath),
    structuredPath: path.resolve(process.cwd(), structuredPath),
    feedbackPath: feedbackPath ? path.resolve(process.cwd(), feedbackPath) : undefined,
    decisionPath: decisionPath ? path.resolve(process.cwd(), decisionPath) : undefined,
    handoffPath: availableHandoffPath,
    feedbackReport,
    decisionRecord,
    locale: CLI_LOCALE,
  });

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

function loadReadableDocument(targetPath: string) {
  const absolutePath = path.resolve(process.cwd(), targetPath);
  const markdown = readFileSync(absolutePath, "utf8");
  return parseReadableDocument(markdown, absolutePath);
}

function readOption(args: string[], optionName: string): string | undefined {
  const index = args.indexOf(optionName);
  if (index < 0) {
    return undefined;
  }

  return args[index + 1];
}

function findPositionalArg(args: string[]): string | undefined {
  const optionValues = new Set<number>();
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--") && i + 1 < args.length && !args[i + 1].startsWith("--")) {
      optionValues.add(i + 1);
    }
  }
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith("--") && !optionValues.has(i)) {
      return args[i];
    }
  }
  return undefined;
}

function printHelp(): void {
  const lines = [
    CLI_I18N.text({ en: "SpecStudio CLI prototype", zh: "SpecStudio CLI 原型" }),
    CLI_I18N.text({ en: "Primary command: specstudio (legacy alias: intent)", zh: "主命令：specstudio（兼容旧别名：intent）" }),
    "",
    CLI_I18N.text({ en: "Usage:", zh: "用法：" }),
    "  specstudio parse <readable-markdown-path> [--out <json-path>]",
    "  specstudio validate-ir <yaml-path>",
    "  specstudio inspect-ir <yaml-path>",
    "  specstudio validate-feedback <feedback-yaml-path>",
    "  specstudio inspect-feedback <feedback-yaml-path>",
    "  specstudio validate-decision <decision-yaml-path>",
    "  specstudio inspect-decision <decision-yaml-path>",
    "  specstudio orchestrate <yaml-path> [--stage <stage>] [--action <action>] [--high-risk]",
    "  specstudio plan-delivery <yaml-path> [--intent-commit <ref>] [--code-target <ref>] [--doc <path>]",
    "  specstudio submit <readable-markdown-path> <yaml-path> [--stage <sketch|outline|draft|review|final>] [--feedback <feedback-yaml-path>] [--decision <decision-yaml-path>] [--out-structured <yaml-path>] [--out-readable <markdown-path>] [--out-feedback <yaml-path>] [--out-decision <yaml-path>] [--out-handoff <json-path>] [--compilation <yaml-path>] [--out-root <directory>] [--apply-high-risk] [--execute-generate] [--auto-threshold <0-1>] [--warn-threshold <0-1>]",
    "  specstudio propose <readable-markdown-path> <yaml-path>",
    "  specstudio diff <readable-markdown-path> <yaml-path>",
    "  specstudio materialize <readable-markdown-path> <yaml-path> [--out <yaml-path>] [--apply-high-risk] [--print-yaml]",
    "  specstudio sync <readable-markdown-path> <yaml-path> [--out <yaml-path>] [--apply-high-risk]",
    "  specstudio export-readable <yaml-path> [--out <markdown-path>] [--title <document-title>]",
    "  specstudio generate <yaml-path> <compilation-path> [--out-root <directory>] [--feedback <feedback-yaml-path>] [--decision <decision-yaml-path>]",
    "  specstudio evaluate <yaml-path> [--auto-threshold <0-1>] [--warn-threshold <0-1>] [--interactive]",
    "  specstudio evaluate-submission <readable-markdown-path> <yaml-path> [--stage <sketch|outline|draft|review|final>] [--mode <generate|review>] [--feedback <feedback-yaml-path>] [--decision <decision-yaml-path>] [--auto-threshold <0-1>] [--warn-threshold <0-1>]",
    "  specstudio workbench <readable-markdown-path> <yaml-path> [--stage <sketch|outline|draft|review|final>] [--feedback <feedback-yaml-path>] [--decision <decision-yaml-path>] [--handoff <json-path>] [--auto-threshold <0-1>] [--warn-threshold <0-1>]",
    "  specstudio draft init [project-id]",
    "  specstudio draft status <yaml-path> [--stage <sketch|outline|draft|review|final>]",
    "  specstudio draft prompt [yaml-path] [--stage <sketch|outline|draft|review|final>]",
    "  specstudio draft advance <yaml-path> [--stage <current-stage>]",
    "",
    CLI_I18N.text({ en: "Examples:", zh: "示例：" }),
    "  npm run parse -- docs/examples/intent-ir-project-readable.sample.md",
    "  npm run parse -- docs/examples/intent-ir-project-readable.sample.md --out build/parsed.json",
    "  npm run validate:ir -- schemas/examples/intent-ir-project.sample.yaml",
    "  npm run inspect:ir -- schemas/examples/intent-ir-project.sample.yaml",
    "  npm run validate-feedback -- schemas/examples/specstudio-implementation-feedback.sample.yaml",
    "  npm run inspect-feedback -- schemas/examples/specstudio-implementation-feedback.sample.yaml",
    "  npm run validate-decision -- schemas/examples/specstudio-decision-record.sample.yaml",
    "  npm run inspect-decision -- schemas/examples/specstudio-decision-record.sample.yaml",
    "  npm run orchestrate:ir -- schemas/examples/intent-ir-project.sample.yaml --stage sync --action readable-doc-updated",
    "  npm run plan:delivery -- schemas/examples/intent-ir-project.sample.yaml --intent-commit abc123 --code-target main",
    "  node dist/cli.js submit docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out-structured build/submitted.yaml --out-feedback build/submitted-feedback.yaml --out-decision build/submitted-decision.yaml --out-handoff build/delivery-handoff.json",
    "  npm run propose -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml",
    "  npm run diff:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml",
    "  npm run materialize -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/materialized.yaml",
    "  npm run sync:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/synced.yaml",
    "  node dist/cli.js export-readable schemas/examples/intent-ir-project.sample.yaml --out build/exported-readable.md",
    "  npm run generate:code -- schemas/examples/intent-ir-project.sample.yaml schemas/examples/intent-ir-project.compilation-template.yaml",
    "  node dist/cli.js generate schemas/examples/intent-ir-project.sample.yaml schemas/examples/intent-ir-project.compilation-template.yaml --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml",
    "  npm run evaluate:ir -- schemas/examples/intent-ir-project.sample.yaml",
    "  npm run evaluate:ir -- schemas/examples/intent-ir-project.sample.yaml --interactive",
    "  npm run evaluate:submission -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml",
    "  npm run workbench -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml --handoff build/delivery-handoff.json",
    "  npm run draft -- init my-project",
    "  npm run draft -- status schemas/examples/intent-ir-project.sample.yaml --stage draft",
    "  npm run draft -- prompt --stage sketch",
    "  npm run draft -- prompt schemas/examples/intent-ir-project.sample.yaml --stage draft",
    "  npm run draft -- advance schemas/examples/intent-ir-project.sample.yaml --stage outline",
  ];

  process.stdout.write(`${lines.join("\n")}\n`);
}

function handleBrokenPipe(error: NodeJS.ErrnoException): void {
  if (error.code === "EPIPE") {
    process.exit(0);
  }

  throw error;
}

main();
