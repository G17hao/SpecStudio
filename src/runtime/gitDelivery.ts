import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createI18n } from "../i18n";
import { DeliveryRequest, IntentIrDocument } from "../ir/model";
import { LocalDeliveryHandoff, planGitDrivenDelivery } from "./delivery";

export interface GitDeliveryContext {
  currentBranch?: string;
  intentCommitRef?: string;
  repoDirty: boolean;
  codeTargetRef: string;
}

export interface GitPullRequestDraft {
  title: string;
  body: string;
}

export interface GitDeliverySnapshot {
  currentBranch?: string;
  intentCommitRef?: string;
  repoDirty: boolean;
  codeTargetRef: string;
  suggestedIntentBranch: string;
  suggestedCodeBranch: string;
  request: DeliveryRequest;
  deliveryPlan: ReturnType<typeof planGitDrivenDelivery>;
  pullRequestDraft: GitPullRequestDraft;
  gitCommands: string[];
}

export function collectGitDeliveryContext(rootPath: string, fallbackTargetRef = "main"): GitDeliveryContext {
  return {
    currentBranch: tryGit(rootPath, ["branch", "--show-current"]),
    intentCommitRef: tryGit(rootPath, ["rev-parse", "--short", "HEAD"]),
    repoDirty: Boolean(tryGit(rootPath, ["status", "--porcelain"])),
    codeTargetRef: detectCodeTargetRef(rootPath) ?? fallbackTargetRef,
  };
}

export function buildGitDeliverySnapshot(
  document: IntentIrDocument,
  handoff: LocalDeliveryHandoff,
  options: {
    rootPath: string;
    readablePath?: string;
    structuredPath?: string;
    feedbackPath?: string;
    decisionPath?: string;
    handoffPath?: string;
    currentBranch?: string;
    intentCommitRef?: string;
    repoDirty?: boolean;
    codeTargetRef?: string;
    locale?: string;
  },
): GitDeliverySnapshot {
  const i18n = createI18n(options.locale);
  const intentCommitRef = options.intentCommitRef ?? "workspace-state";
  const codeTargetRef = options.codeTargetRef ?? "main";
  const branchSuffix = slugify(`${document.meta.id || document.meta.name || "intent"}-${intentCommitRef}`).slice(0, 48);
  const readableDoc = options.readablePath ? toRelativePath(options.rootPath, options.readablePath) : "docs/intent.md";
  const request: DeliveryRequest = {
    intentCommitRef,
    changedReadableDocs: [readableDoc],
    previousStructuredStateRef: intentCommitRef === "workspace-state" ? undefined : `${intentCommitRef}^`,
    codebaseTargetRef: codeTargetRef,
  };
  const deliveryPlan = planGitDrivenDelivery(document, request, { locale: options.locale });
  const suggestedIntentBranch = `intent/${branchSuffix}`;
  const suggestedCodeBranch = `delivery/${branchSuffix}`;
  const pullRequestDraft = buildPullRequestDraft(document, handoff, {
    currentBranch: options.currentBranch,
    suggestedIntentBranch,
    suggestedCodeBranch,
    intentCommitRef,
    codeTargetRef,
    readablePath: options.readablePath,
    structuredPath: options.structuredPath,
    feedbackPath: options.feedbackPath,
    decisionPath: options.decisionPath,
    handoffPath: options.handoffPath,
    locale: options.locale,
  });

  return {
    currentBranch: options.currentBranch,
    intentCommitRef,
    repoDirty: options.repoDirty ?? false,
    codeTargetRef,
    suggestedIntentBranch,
    suggestedCodeBranch,
    request,
    deliveryPlan,
    pullRequestDraft,
    gitCommands: [
      `git checkout -b ${suggestedIntentBranch}`,
      `git add ${readableDoc}`,
      `git commit -m \"${i18n.text({
        en: `chore(intent): prepare ${document.meta.id} delivery handoff`,
        zh: `chore(intent): 准备 ${document.meta.id} 交付交接`,
      })}\"`,
      `git push origin ${suggestedIntentBranch}`,
      `git checkout ${codeTargetRef}`,
      `git checkout -b ${suggestedCodeBranch}`,
    ],
  };
}

export function writeGitDeliverySnapshot(
  snapshot: GitDeliverySnapshot,
  options: { planPath: string; pullRequestDraftPath: string },
): { planOutputPath: string; pullRequestDraftOutputPath: string } {
  const planOutputPath = path.resolve(process.cwd(), options.planPath);
  const pullRequestDraftOutputPath = path.resolve(process.cwd(), options.pullRequestDraftPath);
  mkdirSync(path.dirname(planOutputPath), { recursive: true });
  mkdirSync(path.dirname(pullRequestDraftOutputPath), { recursive: true });
  writeFileSync(planOutputPath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  writeFileSync(pullRequestDraftOutputPath, `${snapshot.pullRequestDraft.body}\n`, "utf8");
  return { planOutputPath, pullRequestDraftOutputPath };
}

function buildPullRequestDraft(
  document: IntentIrDocument,
  handoff: LocalDeliveryHandoff,
  input: {
    currentBranch?: string;
    suggestedIntentBranch: string;
    suggestedCodeBranch: string;
    intentCommitRef: string;
    codeTargetRef: string;
    readablePath?: string;
    structuredPath?: string;
    feedbackPath?: string;
    decisionPath?: string;
    handoffPath?: string;
    locale?: string;
  },
): GitPullRequestDraft {
  const i18n = createI18n(input.locale);
  const title = i18n.text({
    en: `SpecStudio delivery: ${document.meta.name || document.meta.id}`,
    zh: `SpecStudio 交付: ${document.meta.name || document.meta.id}`,
  });
  const body = [
    `# ${title}`,
    "",
    `## ${i18n.text({ en: "Delivery Context", zh: "交付上下文" })}`,
    "",
    `- intentId: ${document.meta.id}`,
    `- currentBranch: ${input.currentBranch ?? i18n.unknown}`,
    `- intentCommitRef: ${input.intentCommitRef}`,
    `- codeTargetRef: ${input.codeTargetRef}`,
    `- suggestedIntentBranch: ${input.suggestedIntentBranch}`,
    `- suggestedCodeBranch: ${input.suggestedCodeBranch}`,
    `- handoffStatus: ${handoff.pipelineStatus}`,
    "",
    `## ${i18n.text({ en: "Summary", zh: "摘要" })}`,
    "",
    handoff.summary,
    "",
    `## ${i18n.text({ en: "Pending Human Actions", zh: "待处理人工动作" })}`,
    "",
    ...(handoff.pendingHumanActions.length > 0
      ? handoff.pendingHumanActions.map((action, index) => `${index + 1}. ${action}`)
      : [i18n.text({ en: "1. No pending human actions.", zh: "1. 当前没有待处理人工动作。" })]),
    "",
    `## ${i18n.text({ en: "Artifact References", zh: "Artifact 引用" })}`,
    "",
    ...[
      ["readable", input.readablePath],
      ["structured", input.structuredPath],
      ["feedback", input.feedbackPath],
      ["decision", input.decisionPath],
      ["handoff", input.handoffPath],
    ].map(([label, value]) => `- ${label}: ${value ?? i18n.notAvailable}`),
    "",
    `## ${i18n.text({ en: "Suggested Git Steps", zh: "建议的 Git 步骤" })}`,
    "",
    ...handoff.suggestedGitActions.map((action, index) => `${index + 1}. ${action}`),
  ].join("\n");

  return { title, body };
}

function detectCodeTargetRef(rootPath: string): string | undefined {
  const remoteHead = tryGit(rootPath, ["symbolic-ref", "refs/remotes/origin/HEAD"]);
  if (remoteHead) {
    return remoteHead.split("/").pop();
  }
  return undefined;
}

function tryGit(rootPath: string, args: string[]): string | undefined {
  try {
    const output = execFileSync("git", ["-C", rootPath, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return output || undefined;
  } catch {
    return undefined;
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "intent";
}

function toRelativePath(rootPath: string, targetPath: string): string {
  const relative = path.relative(rootPath, targetPath);
  return relative && !relative.startsWith("..") ? relative : targetPath;
}