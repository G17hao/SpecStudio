#!/usr/bin/env node

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CONFIDENCE_THRESHOLDS } from "./ir/confidenceModel";
import { DraftStage, DRAFT_STAGE_ORDER } from "./ir/draftModel";
import { loadCompilationSpec } from "./ir/loadCompilationSpec";
import { loadIntentIrDocument } from "./ir/loadIntentIr";
import { DeliveryRequest, OrchestrationRequest } from "./ir/model";
import { summarizeIntentIr } from "./ir/summarizeIntentIr";
import { validateIntentIr } from "./ir/validateIntentIr";
import { parseReadableDocument } from "./readable/parseReadable";
import { buildInteractiveView, evaluateConfidence } from "./runtime/confidenceEvaluator";
import { planGitDrivenDelivery } from "./runtime/delivery";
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
import { buildProposalReportFromReadable, diffIntentIrDocuments, dumpIntentIrDocument, materializeReadableIntent, syncReadableIntent } from "./runtime/synchronizer";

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
    case "orchestrate":
      runOrchestrate(args.slice(1));
      return;
    case "plan-delivery":
      runPlanDelivery(args.slice(1));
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
    case "generate":
      runGenerate(args.slice(1));
      return;
    case "evaluate":
      runEvaluate(args.slice(1));
      return;
    case "draft":
      runDraft(args.slice(1));
      return;
    default:
      console.error(`Unsupported command: ${command}`);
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
    console.error("Missing readable markdown path.");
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
    console.error(`Wrote parsed output to ${absoluteOutPath}`);
    return;
  }

  process.stdout.write(`${output}\n`);
}

function runValidateIr(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  if (!targetPath) {
    console.error("Missing YAML IR path.");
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
    console.error("Missing YAML IR path.");
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const summary = summarizeIntentIr(document);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

function runOrchestrate(args: string[]): void {
  const targetPath = args.find((arg) => !arg.startsWith("--"));
  const workflowStage = readOption(args, "--stage") ?? "modeling";
  const actionType = readOption(args, "--action") ?? "manual-update";
  const highRisk = args.includes("--high-risk");

  if (!targetPath) {
    console.error("Missing YAML IR path.");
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
    console.error("Missing YAML IR path.");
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

  const plan = planGitDrivenDelivery(document, request);
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
}

function runPropose(args: string[]): void {
  const readablePath = args[0];
  const structuredPath = args[1];

  if (!readablePath || !structuredPath) {
    console.error("Missing readable markdown path or YAML IR path.");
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
    console.error("Missing readable markdown path or YAML IR path.");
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
    console.error("Missing readable markdown path or YAML IR path.");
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
    console.error("Missing readable markdown path or YAML IR path.");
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

function runGenerate(args: string[]): void {
  const targetPath = args[0];
  const compilationPath = args[1];
  const outRoot = readOption(args, "--out-root");

  if (!targetPath || !compilationPath) {
    console.error("Missing YAML IR path or compilation spec path.");
    printHelp();
    process.exitCode = 1;
    return;
  }

  const document = loadIntentIrDocument(targetPath);
  const compilationSpec = loadCompilationSpec(compilationPath);
  const result = generateIntentProject(document, compilationSpec, { outRoot });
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
    console.error("Missing YAML IR path.");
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

function runDraft(args: string[]): void {
  const subcommand = args[0];
  if (!subcommand) {
    console.error("Missing draft subcommand. Use: init, status, prompt, advance");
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
      console.error(`Unknown draft subcommand: ${subcommand}`);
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
    console.error("Missing YAML IR path.");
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
    console.error("Missing YAML IR path.");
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
    "Intent IR CLI prototype",
    "",
    "Usage:",
    "  intent parse <readable-markdown-path> [--out <json-path>]",
    "  intent validate-ir <yaml-path>",
    "  intent inspect-ir <yaml-path>",
    "  intent orchestrate <yaml-path> [--stage <stage>] [--action <action>] [--high-risk]",
    "  intent plan-delivery <yaml-path> [--intent-commit <ref>] [--code-target <ref>] [--doc <path>]",
    "  intent propose <readable-markdown-path> <yaml-path>",
    "  intent diff <readable-markdown-path> <yaml-path>",
    "  intent materialize <readable-markdown-path> <yaml-path> [--out <yaml-path>] [--apply-high-risk] [--print-yaml]",
    "  intent sync <readable-markdown-path> <yaml-path> [--out <yaml-path>] [--apply-high-risk]",
    "  intent generate <yaml-path> <compilation-path> [--out-root <directory>]",
    "  intent evaluate <yaml-path> [--auto-threshold <0-1>] [--warn-threshold <0-1>] [--interactive]",
    "  intent draft init [project-id]",
    "  intent draft status <yaml-path> [--stage <sketch|outline|draft|review|final>]",
    "  intent draft prompt [yaml-path] [--stage <sketch|outline|draft|review|final>]",
    "  intent draft advance <yaml-path> [--stage <current-stage>]",
    "",
    "Examples:",
    "  npm run parse -- docs/examples/intent-ir-project-readable.sample.md",
    "  npm run parse -- docs/examples/intent-ir-project-readable.sample.md --out build/parsed.json",
    "  npm run validate:ir -- schemas/examples/intent-ir-project.sample.yaml",
    "  npm run inspect:ir -- schemas/examples/intent-ir-project.sample.yaml",
    "  npm run orchestrate:ir -- schemas/examples/intent-ir-project.sample.yaml --stage sync --action readable-doc-updated",
    "  npm run plan:delivery -- schemas/examples/intent-ir-project.sample.yaml --intent-commit abc123 --code-target main",
    "  npm run propose -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml",
    "  npm run diff:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml",
    "  npm run materialize -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/materialized.yaml",
    "  npm run sync:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/synced.yaml",
    "  npm run generate:code -- schemas/examples/intent-ir-project.sample.yaml schemas/examples/intent-ir-project.compilation-template.yaml",
    "  npm run evaluate:ir -- schemas/examples/intent-ir-project.sample.yaml",
    "  npm run evaluate:ir -- schemas/examples/intent-ir-project.sample.yaml --interactive",
    "  npm run draft -- init my-project",
    "  npm run draft -- status schemas/examples/intent-ir-project.sample.yaml --stage draft",
    "  npm run draft -- prompt --stage sketch",
    "  npm run draft -- prompt schemas/examples/intent-ir-project.sample.yaml --stage draft",
    "  npm run draft -- advance schemas/examples/intent-ir-project.sample.yaml --stage outline",
  ];

  process.stdout.write(`${lines.join("\n")}\n`);
}

main();
