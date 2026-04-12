import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import * as vscode from "vscode";
import { loadDecisionRecord } from "./artifacts/loadDecisionRecord";
import { loadFeedbackReport } from "./artifacts/loadFeedbackReport";
import { loadCompilationSpec } from "./ir/loadCompilationSpec";
import { DraftStage } from "./ir/draftModel";
import { loadIntentIrDocument } from "./ir/loadIntentIr";
import { parseReadableDocument } from "./readable/parseReadable";
import { runLocalDeliveryPipeline } from "./runtime/delivery";
import { findNearestProjectRoot } from "./runtime/findProjectRoot";
import { materializeReadableIntent } from "./runtime/synchronizer";
import { buildWorkbenchView, WorkbenchView } from "./runtime/workbench";
import {
  applyRecommendedDecisions,
  buildClarificationTemplate,
  resolveFeedbackBlockingItems,
  writeClarificationTemplate,
  writeDecisionRecordDocument,
  writeFeedbackReportDocument,
} from "./runtime/writeback";

const VIEW_ID = "specstudio.workbenchView";

export function activate(context: vscode.ExtensionContext): void {
  const provider = new SpecStudioWorkbenchViewProvider(context.extensionUri);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VIEW_ID, provider, {
      webviewOptions: {
        retainContextWhenHidden: true,
      },
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("specstudio.workbench.refresh", () => provider.refresh()),
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("specstudio.workbench")) {
        void provider.refresh();
      }
    }),
  );
}

export function deactivate(): void {
  // No-op.
}

class SpecStudioWorkbenchViewProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private currentContext?: LoadedWorkbenchContext;
  private transientStageOverride?: DraftStage;

  constructor(private readonly extensionUri: vscode.Uri) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void | Thenable<void> {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    webviewView.webview.onDidReceiveMessage((message) => {
      void this.handleMessage(message);
    });

    return this.refresh();
  }

  async refresh(): Promise<void> {
    if (!this.view) {
      return;
    }

    try {
      const context = this.loadWorkbenchContext();
      this.currentContext = context;
      this.view.webview.html = renderWorkbenchHtml(this.view.webview, context.view);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.view.webview.html = renderErrorHtml(this.view.webview, message);
    }
  }

  private async handleMessage(message: unknown): Promise<void> {
    if (!message || typeof message !== "object") {
      return;
    }

    const command = (message as { command?: string }).command;
    switch (command) {
      case "refresh":
        await this.refresh();
        return;
      case "openReadable":
        await this.openDocument(this.currentContext?.readableAbsolutePath);
        return;
      case "openStructured":
        await this.openDocument(this.currentContext?.structuredAbsolutePath);
        return;
      case "openFeedback":
        await this.openDocument(this.currentContext?.feedbackAbsolutePath);
        return;
      case "openDecision":
        await this.openDocument(this.currentContext?.decisionAbsolutePath);
        return;
      case "openHandoff":
        await this.openDocument(this.currentContext?.handoffAbsolutePath);
        return;
      case "openDiff":
        await this.openJsonPreview("SpecStudio Structured Diff Preview", this.currentContext?.view.panels.structuredDiffPreview);
        return;
      case "openQuestions":
        await this.openMarkdownPreview("SpecStudio Pending Questions", formatQuestionsMarkdown(this.currentContext?.view));
        return;
      case "openSettings":
        await vscode.commands.executeCommand("workbench.action.openSettings", "specstudio.workbench");
        return;
      case "submitReview":
        await this.submitReview();
        return;
      case "applyLowRiskPatch":
        await this.applyLowRiskPatch();
        return;
      case "applyRecommendedDecisions":
        await this.applyRecommendedDecisions();
        return;
      case "resolveFeedback":
        await this.resolveFeedback();
        return;
      case "exportClarificationTemplate":
        await this.exportClarificationTemplate();
        return;
      case "setStage": {
        const stage = (message as { stage?: string }).stage;
        if (stage) {
          await this.updateStage(stage as DraftStage);
        }
        return;
      }
      case "advanceStage":
        await this.advanceStage();
        return;
      case "openFolder":
        await vscode.commands.executeCommand("vscode.openFolder");
        return;
      default:
        return;
    }
  }

  private loadWorkbenchContext(): LoadedWorkbenchContext {
    const workspaceRoot = this.resolveWorkspaceRoot();
    const configurationTarget = workspaceRoot.workspaceFolder?.uri;

    const configuration = vscode.workspace.getConfiguration("specstudio.workbench", configurationTarget);
    const readablePath = configuration.get<string>("readablePath") ?? "docs/examples/intent-ir-project-readable.sample.md";
    const structuredPath = configuration.get<string>("structuredPath") ?? "schemas/examples/intent-ir-project.sample.yaml";
    const feedbackPath = configuration.get<string>("feedbackPath") ?? "";
    const decisionPath = configuration.get<string>("decisionPath") ?? "";
    const compilationPath = "schemas/examples/intent-ir-project.compilation-template.yaml";
    const stage = this.transientStageOverride ?? ((configuration.get<string>("stage") ?? "draft") as DraftStage);

    const readableAbsolutePath = path.resolve(workspaceRoot.rootPath, readablePath);
    const structuredAbsolutePath = path.resolve(workspaceRoot.rootPath, structuredPath);

    if (!existsSync(readableAbsolutePath)) {
      throw new Error(`Readable document not found: ${readablePath} (root: ${workspaceRoot.rootPath})`);
    }
    if (!existsSync(structuredAbsolutePath)) {
      throw new Error(`Structured document not found: ${structuredPath} (root: ${workspaceRoot.rootPath})`);
    }

    const readable = parseReadableDocument(readFileSync(readableAbsolutePath, "utf8"), readableAbsolutePath);
    const current = loadIntentIrDocument(structuredAbsolutePath);
    const feedbackAbsolutePath = feedbackPath ? path.resolve(workspaceRoot.rootPath, feedbackPath) : undefined;
    const availableFeedbackPath = feedbackAbsolutePath && existsSync(feedbackAbsolutePath) ? feedbackAbsolutePath : undefined;
    const feedbackReport = availableFeedbackPath
      ? loadFeedbackReport(availableFeedbackPath)
      : undefined;
    const decisionAbsolutePath = decisionPath ? path.resolve(workspaceRoot.rootPath, decisionPath) : undefined;
    const availableDecisionPath = decisionAbsolutePath && existsSync(decisionAbsolutePath) ? decisionAbsolutePath : undefined;
    const decisionRecord = availableDecisionPath
      ? loadDecisionRecord(availableDecisionPath)
      : undefined;
    const handoffCandidatePath = path.resolve(workspaceRoot.rootPath, "build", "specstudio", "delivery-handoff.json");
    const handoffAbsolutePath = existsSync(handoffCandidatePath) ? handoffCandidatePath : undefined;

    return {
      view: buildWorkbenchView(readable, current, {
        stage,
        readablePath: readableAbsolutePath,
        structuredPath: structuredAbsolutePath,
        feedbackPath: availableFeedbackPath,
        decisionPath: availableDecisionPath,
        handoffPath: handoffAbsolutePath,
        feedbackReport,
        decisionRecord,
      }),
      workspaceFolder: workspaceRoot.workspaceFolder,
      rootPath: workspaceRoot.rootPath,
      rootSource: workspaceRoot.source,
      readableAbsolutePath,
      structuredAbsolutePath,
      compilationAbsolutePath: path.resolve(workspaceRoot.rootPath, compilationPath),
      feedbackAbsolutePath: availableFeedbackPath,
      decisionAbsolutePath: availableDecisionPath,
      handoffAbsolutePath,
    };
  }

  private resolveWorkspaceRoot(): WorkspaceRootContext {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (workspaceFolder) {
      return {
        workspaceFolder,
        rootPath: workspaceFolder.uri.fsPath,
        source: "workspace",
      };
    }

    const activeDocumentPath = vscode.window.activeTextEditor?.document.uri.scheme === "file"
      ? vscode.window.activeTextEditor.document.uri.fsPath
      : undefined;
    if (activeDocumentPath) {
      const projectRoot = findNearestProjectRoot(path.dirname(activeDocumentPath));
      if (projectRoot) {
        return {
          rootPath: projectRoot,
          source: "active-editor",
        };
      }
    }

    const extensionRoot = this.extensionUri.fsPath;
    const sampleReadablePath = path.resolve(extensionRoot, "docs/examples/intent-ir-project-readable.sample.md");
    const sampleStructuredPath = path.resolve(extensionRoot, "schemas/examples/intent-ir-project.sample.yaml");
    if (existsSync(sampleReadablePath) && existsSync(sampleStructuredPath)) {
      return {
        rootPath: extensionRoot,
        source: "extension-development",
      };
    }

    throw new Error("Open a workspace folder or use the Open Folder action to render the SpecStudio workbench.");
  }

  private async openDocument(filePath: string | undefined): Promise<void> {
    if (!filePath || !existsSync(filePath)) {
      void vscode.window.showWarningMessage("对应文件当前不可用。请先检查工作台配置路径。");
      return;
    }

    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(filePath));
    await vscode.window.showTextDocument(document, { preview: false });
  }

  private async openJsonPreview(title: string, data: unknown): Promise<void> {
    const content = JSON.stringify(data ?? {}, null, 2);
    const document = await vscode.workspace.openTextDocument({ content, language: "json" });
    await vscode.window.showTextDocument(document, { preview: false });
  }

  private async openMarkdownPreview(title: string, content: string): Promise<void> {
    const document = await vscode.workspace.openTextDocument({ content: `# ${title}\n\n${content}`, language: "markdown" });
    await vscode.window.showTextDocument(document, { preview: false });
  }

  private async updateStage(stage: DraftStage): Promise<void> {
    const workspaceFolder = this.currentContext?.workspaceFolder ?? vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) {
      this.transientStageOverride = stage;
      await this.refresh();
      return;
    }

    const configuration = vscode.workspace.getConfiguration("specstudio.workbench", workspaceFolder.uri);
    await configuration.update("stage", stage, vscode.ConfigurationTarget.WorkspaceFolder);
    this.transientStageOverride = undefined;
    await this.refresh();
  }

  private async advanceStage(): Promise<void> {
    const nextStage = this.currentContext?.view.panels.requirementWorkbench.transitionCheck.nextStage;
    if (!nextStage || !this.currentContext?.view.panels.requirementWorkbench.transitionCheck.canAdvance) {
      void vscode.window.showInformationMessage("当前阶段还不能推进。请先处理阻塞问题或待确认项。");
      return;
    }

    await this.updateStage(nextStage);
  }

  private async submitReview(): Promise<void> {
    if (!this.currentContext) {
      return;
    }

    const readable = parseReadableDocument(readFileSync(this.currentContext.readableAbsolutePath, "utf8"), this.currentContext.readableAbsolutePath);
    const current = loadIntentIrDocument(this.currentContext.structuredAbsolutePath);
    const feedbackReport = this.currentContext.feedbackAbsolutePath && existsSync(this.currentContext.feedbackAbsolutePath)
      ? loadFeedbackReport(this.currentContext.feedbackAbsolutePath)
      : undefined;
    const decisionRecord = this.currentContext.decisionAbsolutePath && existsSync(this.currentContext.decisionAbsolutePath)
      ? loadDecisionRecord(this.currentContext.decisionAbsolutePath)
      : undefined;
    const outputDirectory = path.join(this.currentContext.rootPath, "build", "specstudio");
    const compilationSpec = existsSync(this.currentContext.compilationAbsolutePath)
      ? loadCompilationSpec(this.currentContext.compilationAbsolutePath)
      : undefined;
    const result = runLocalDeliveryPipeline(readable, current, {
      stage: this.currentContext.view.metadata.stage,
      readablePath: this.currentContext.readableAbsolutePath,
      structuredPath: this.currentContext.structuredAbsolutePath,
      feedbackReport,
      decisionRecord,
      structuredOutputPath: path.join(outputDirectory, "submitted-structured.yaml"),
      readableOutputPath: path.join(outputDirectory, "submitted-readable.md"),
      feedbackOutputPath: this.currentContext.feedbackAbsolutePath,
      decisionOutputPath: this.currentContext.decisionAbsolutePath,
      handoffOutputPath: path.join(outputDirectory, "delivery-handoff.json"),
      compilationSpec,
      generationOutRoot: path.join(outputDirectory, "generated"),
      executeGenerate: false,
    });

    void vscode.window.showInformationMessage(`提交审查已完成，当前状态：${result.pipelineStatus}`);
    await this.refresh();
  }

  private async applyLowRiskPatch(): Promise<void> {
    if (!this.currentContext) {
      return;
    }

    const readable = parseReadableDocument(readFileSync(this.currentContext.readableAbsolutePath, "utf8"), this.currentContext.readableAbsolutePath);
    const current = loadIntentIrDocument(this.currentContext.structuredAbsolutePath);
    const result = materializeReadableIntent(readable, current, {
      outputPath: this.currentContext.structuredAbsolutePath,
      applyHighRisk: false,
    });

    void vscode.window.showInformationMessage(`已应用低风险结构变更，剩余待确认 ${result.skippedDiff.summary.confirmationRequired} 项。`);
    await this.refresh();
  }

  private async applyRecommendedDecisions(): Promise<void> {
    if (!this.currentContext?.decisionAbsolutePath || !existsSync(this.currentContext.decisionAbsolutePath)) {
      void vscode.window.showWarningMessage("当前没有可写入的决策记录。请先执行提交审查生成 decision artifact。");
      return;
    }

    const decisionRecord = loadDecisionRecord(this.currentContext.decisionAbsolutePath);
    const nextRecord = applyRecommendedDecisions(decisionRecord, {
      confirmedBy: "user",
      notes: "Applied from SpecStudio workbench.",
    });
    writeDecisionRecordDocument(nextRecord, this.currentContext.decisionAbsolutePath);

    void vscode.window.showInformationMessage("已应用推荐决策并写回 decision record。");
    await this.refresh();
  }

  private async resolveFeedback(): Promise<void> {
    if (!this.currentContext?.feedbackAbsolutePath || !existsSync(this.currentContext.feedbackAbsolutePath)) {
      void vscode.window.showWarningMessage("当前没有可写入的反馈报告。请先执行提交审查生成 feedback artifact。");
      return;
    }

    const feedbackReport = loadFeedbackReport(this.currentContext.feedbackAbsolutePath);
    const nextReport = resolveFeedbackBlockingItems(feedbackReport, {
      note: "Resolved from the SpecStudio workbench after review.",
    });
    writeFeedbackReportDocument(nextReport, this.currentContext.feedbackAbsolutePath);

    void vscode.window.showInformationMessage("已将当前反馈阻塞项标记为已处理。");
    await this.refresh();
  }

  private async exportClarificationTemplate(): Promise<void> {
    if (!this.currentContext) {
      return;
    }

    const outputPath = path.join(this.currentContext.rootPath, "build", "specstudio", "clarification-template.md");
    const template = buildClarificationTemplate(this.currentContext.view);
    const absolutePath = writeClarificationTemplate(template, outputPath);
    await this.openDocument(absolutePath);
  }
}

interface LoadedWorkbenchContext {
  view: WorkbenchView;
  workspaceFolder?: vscode.WorkspaceFolder;
  rootPath: string;
  rootSource: WorkspaceRootSource;
  readableAbsolutePath: string;
  structuredAbsolutePath: string;
  compilationAbsolutePath: string;
  feedbackAbsolutePath?: string;
  decisionAbsolutePath?: string;
  handoffAbsolutePath?: string;
}

type WorkspaceRootSource = "workspace" | "active-editor" | "extension-development";

interface WorkspaceRootContext {
  workspaceFolder?: vscode.WorkspaceFolder;
  rootPath: string;
  source: WorkspaceRootSource;
}

function formatQuestionsMarkdown(view: WorkbenchView | undefined): string {
  if (!view || view.panels.requirementWorkbench.pendingQuestions.length === 0) {
    return "当前没有待确认问题。";
  }

  return view.panels.requirementWorkbench.pendingQuestions
    .map((question, index) => `${index + 1}. [${question.priority}] ${question.question}\n   理由：${question.reason}`)
    .join("\n\n");
}

function renderWorkbenchHtml(webview: vscode.Webview, view: WorkbenchView): string {
  const nonce = createNonce();
  const submission = view.panels.submissionEvaluator;
  const delivery = view.panels.deliveryHandoff;
  const submissionItems = [
    `<li><strong>模式</strong> ${escapeHtml(formatSubmissionMode(submission.mode))}</li>`,
    `<li><strong>状态</strong> <span class="risk risk-${escapeHtml(statusToRisk(submission.evaluationStatus))}">${escapeHtml(formatSubmissionStatus(submission.evaluationStatus))}</span></li>`,
    `<li><strong>待评估编辑</strong> ${submission.summary.totalPendingEdits} 项，其中 ${submission.summary.confirmationRequired} 项需确认</li>`,
    `<li><strong>可自动应用</strong> ${submission.autoApplicableEdits.length} 项，<strong>仅提案</strong> ${submission.proposalRequiredEdits.length} 项</li>`,
    `<li><strong>待澄清</strong> ${submission.summary.clarificationCount} 项，待决策 ${submission.summary.unresolvedDecisionCount} 项</li>`,
    `<li><strong>可提交</strong> ${submission.summary.canSubmit ? "是" : "否"}</li>`,
    ...submission.blockingReasons.slice(0, 3).map((item) => `<li><strong>阻塞</strong> ${escapeHtml(item.title)}: ${escapeHtml(item.reason)}</li>`),
    ...(!submission.blockingReasons.length
      ? submission.pendingEdits.slice(0, 3).map((item) =>
        `<li><strong>${escapeHtml(item.action)}</strong> ${escapeHtml(item.title)} <span class="risk risk-${escapeHtml(item.risk)}">${escapeHtml(item.risk)}</span></li>`
      )
      : []),
  ].join("");
  const questionItems = view.panels.requirementWorkbench.pendingQuestions
    .slice(0, 6)
    .map((question) => `<li><strong>${escapeHtml(question.priority)}</strong> ${escapeHtml(question.question)}</li>`)
    .join("");
  const nextActions = view.nextActions
    .map((action) => `<li>${escapeHtml(action)}</li>`)
    .join("");
  const diffItems = view.panels.structuredDiffPreview.items
    .slice(0, 8)
    .map((item) => `<li><strong>${escapeHtml(item.action)}</strong> ${escapeHtml(item.section)}.${escapeHtml(item.itemId)} <span class="risk risk-${escapeHtml(item.risk)}">${escapeHtml(item.risk)}</span></li>`)
    .join("");
  const blockingItems = [
    ...view.panels.feedbackInbox.blockingOpenIssues.map((item) => `<li>${escapeHtml(item.title ?? item.id)}</li>`),
    ...(view.panels.feedbackInbox.feedbackReport?.blockingItems ?? []).map((item) => `<li>${escapeHtml(item.title)}</li>`),
  ].join("");
  const decisionItems = [
    ...view.panels.decisionPanel.unresolvedDecisions.map((item) => `<li>${escapeHtml(item.title ?? item.id)}</li>`),
    ...(view.panels.decisionPanel.decisionRecord?.pendingDecisions ?? []).map((item) => `<li>${escapeHtml(item.title)}</li>`),
  ].join("");
  const deliveryItems = [
    `<li><strong>交付状态</strong> <span class="risk risk-${escapeHtml(statusToRisk(delivery.pipelineStatus))}">${escapeHtml(formatDeliveryStatus(delivery.pipelineStatus))}</span></li>`,
    `<li><strong>下一跳</strong> ${escapeHtml(formatDeliveryRoute(delivery.nextRoute))}</li>`,
    `<li><strong>可进入 Git/PR</strong> ${delivery.readyForGitOps ? "是" : "否"}</li>`,
    `<li><strong>概要</strong> ${escapeHtml(delivery.summary)}</li>`,
    ...delivery.pendingHumanActions.slice(0, 4).map((action) => `<li><strong>待处理</strong> ${escapeHtml(action)}</li>`),
    ...delivery.artifactRefs.filter((artifact) => artifact.available).slice(0, 4).map((artifact) =>
      `<li><strong>Artifact</strong> ${escapeHtml(artifact.label)}${artifact.path ? `: <span class="muted">${escapeHtml(artifact.path)}</span>` : ""}</li>`
    ),
  ].join("");
  const stageChips = (["sketch", "outline", "draft", "review", "final"] as const)
    .map((stage) => `<button class="chip ${view.metadata.stage === stage ? "chip-active" : ""}" data-command="setStage" data-stage="${stage}">${stage}</button>`)
    .join("");
  const canAdvance = view.panels.requirementWorkbench.transitionCheck.canAdvance && view.panels.requirementWorkbench.transitionCheck.nextStage;
  const fileActions = [
    `<button data-command="openReadable">打开需求文档</button>`,
    `<button data-command="openStructured">打开结构规格</button>`,
    view.panels.feedbackInbox.feedbackReport ? `<button data-command="openFeedback">打开反馈报告</button>` : "",
    view.panels.decisionPanel.decisionRecord ? `<button data-command="openDecision">打开决策记录</button>` : "",
    delivery.artifactRefs.some((artifact) => artifact.artifactId === "handoff-package" && artifact.available)
      ? `<button data-command="openHandoff">打开交付交接包</button>`
      : "",
  ].join("");

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SpecStudio Workbench</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f5efe4;
      --panel: #fffaf2;
      --panel-strong: #f1e4cf;
      --border: #d4b483;
      --text: #1d1a17;
      --muted: #6d6256;
      --accent: #0e7a6d;
      --accent-2: #c2643d;
      --danger: #8f2d1f;
      --shadow: 0 14px 28px rgba(79, 53, 20, 0.12);
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      background: radial-gradient(circle at top left, #fff8ef, var(--bg) 60%);
      color: var(--text);
      font: 13px/1.5 Georgia, "Iowan Old Style", "Palatino Linotype", serif;
    }

    .shell {
      display: grid;
      gap: 12px;
    }

    .hero, .panel {
      background: linear-gradient(180deg, rgba(255,255,255,0.85), rgba(255,250,242,0.98));
      border: 1px solid var(--border);
      border-radius: 18px;
      box-shadow: var(--shadow);
    }

    .hero {
      padding: 16px;
      position: relative;
      overflow: hidden;
    }

    .hero::after {
      content: "";
      position: absolute;
      inset: auto -20px -20px auto;
      width: 120px;
      height: 120px;
      background: radial-gradient(circle, rgba(194, 100, 61, 0.18), transparent 70%);
    }

    h1 {
      margin: 0 0 6px;
      font-size: 22px;
      line-height: 1.1;
    }

    .subtitle {
      color: var(--muted);
      margin-bottom: 12px;
    }

    .meta-grid, .stats-grid {
      display: grid;
      gap: 8px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .stat {
      padding: 10px 12px;
      background: var(--panel-strong);
      border-radius: 14px;
      border: 1px solid rgba(212, 180, 131, 0.7);
    }

    .stat strong {
      display: block;
      font-size: 17px;
    }

    .panel {
      padding: 14px;
    }

    h2 {
      margin: 0 0 8px;
      font-size: 16px;
    }

    ul {
      margin: 0;
      padding-left: 18px;
    }

    li + li {
      margin-top: 6px;
    }

    .risk {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      background: #ece2d0;
    }

    .risk-high {
      background: rgba(143, 45, 31, 0.14);
      color: var(--danger);
    }

    .risk-medium {
      background: rgba(194, 100, 61, 0.14);
      color: var(--accent-2);
    }

    .risk-low {
      background: rgba(14, 122, 109, 0.14);
      color: var(--accent);
    }

    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }

    button {
      border: 0;
      border-radius: 999px;
      padding: 8px 12px;
      background: linear-gradient(135deg, var(--accent), #1f9385);
      color: white;
      font: inherit;
      cursor: pointer;
    }

    .secondary {
      background: linear-gradient(135deg, #c2643d, #d68755);
    }

    .button-row, .chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 12px;
    }

    .chip {
      background: #efe1cb;
      color: var(--text);
      border: 1px solid rgba(184, 137, 78, 0.65);
    }

    .chip-active {
      background: linear-gradient(135deg, var(--accent-2), #d98752);
      color: #fff;
    }

    .muted {
      color: var(--muted);
    }
  </style>
</head>
<body>
  <div class="shell">
    <section class="hero">
      <div class="toolbar">
        <div>
          <h1>${escapeHtml(view.metadata.readableTitle)}</h1>
          <div class="subtitle">${escapeHtml(view.metadata.intentId)} · ${escapeHtml(view.metadata.stage)}</div>
        </div>
        <button id="refresh">刷新</button>
      </div>
      <div class="stats-grid">
        <div class="stat"><span class="muted">提交状态</span><strong>${escapeHtml(formatSubmissionStatus(submission.evaluationStatus))}</strong></div>
        <div class="stat"><span class="muted">待评估编辑</span><strong>${submission.summary.totalPendingEdits}</strong></div>
        <div class="stat"><span class="muted">待确认问题</span><strong>${view.panels.requirementWorkbench.pendingQuestions.length}</strong></div>
        <div class="stat"><span class="muted">结构变更</span><strong>${view.panels.structuredDiffPreview.summary.updated + view.panels.structuredDiffPreview.summary.created + view.panels.structuredDiffPreview.summary.deleted}</strong></div>
        <div class="stat"><span class="muted">反馈阻塞</span><strong>${view.panels.feedbackInbox.blockingOpenIssues.length + (view.panels.feedbackInbox.feedbackReport?.blockingItems.length ?? 0)}</strong></div>
        <div class="stat"><span class="muted">待决策项</span><strong>${view.panels.decisionPanel.pendingEntries.length}</strong></div>
      </div>
      <div class="chip-row">${stageChips}</div>
      <div class="button-row">
        ${fileActions}
        <button data-command="submitReview">提交审查</button>
        <button data-command="applyLowRiskPatch">应用低风险变更</button>
        <button data-command="applyRecommendedDecisions">应用推荐决策</button>
        <button data-command="resolveFeedback">标记反馈已处理</button>
        <button class="secondary" data-command="exportClarificationTemplate">导出澄清模板</button>
        <button class="secondary" data-command="openDiff">查看 Diff JSON</button>
        <button class="secondary" data-command="openQuestions">导出待确认问题</button>
        <button class="secondary" data-command="openSettings">打开工作台设置</button>
        ${canAdvance ? `<button data-command="advanceStage">推进到 ${escapeHtml(view.panels.requirementWorkbench.transitionCheck.nextStage ?? "下一阶段")}</button>` : ""}
      </div>
    </section>
    <section class="panel">
      <h2>提交评估器</h2>
      <ul>${submissionItems || "<li>当前没有待评估编辑。</li>"}</ul>
    </section>
    <section class="panel">
      <h2>交付交接</h2>
      <ul>${deliveryItems || "<li>当前没有交付交接信息。</li>"}</ul>
    </section>
    <section class="panel">
      <h2>下一步</h2>
      <ul>${nextActions || "<li>当前没有建议动作。</li>"}</ul>
    </section>
    <section class="panel">
      <h2>待确认问题</h2>
      <ul>${questionItems || "<li>当前没有待确认问题。</li>"}</ul>
    </section>
    <section class="panel">
      <h2>结构化 Diff</h2>
      <ul>${diffItems || "<li>当前没有差异。</li>"}</ul>
    </section>
    <section class="panel">
      <h2>反馈收件箱</h2>
      <ul>${blockingItems || "<li>当前没有阻塞反馈。</li>"}</ul>
    </section>
    <section class="panel">
      <h2>决策面板</h2>
      <ul>${decisionItems || "<li>当前没有待决策事项。</li>"}</ul>
    </section>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.querySelectorAll('[data-command]').forEach((element) => {
      element.addEventListener('click', () => {
        const command = element.getAttribute('data-command');
        const stage = element.getAttribute('data-stage');
        vscode.postMessage({ command, stage });
      });
    });
    document.getElementById('refresh')?.addEventListener('click', () => vscode.postMessage({ command: 'refresh' }));
  </script>
</body>
</html>`;
}

function renderErrorHtml(webview: vscode.Webview, message: string): string {
  const nonce = createNonce();
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <style>
    body { margin: 0; padding: 20px; font: 13px/1.6 Georgia, serif; background: #f6eee7; color: #271d17; }
    .card { border: 1px solid #d1b48b; border-radius: 16px; padding: 16px; background: #fff9f2; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
    button { border: 0; border-radius: 999px; padding: 8px 12px; background: #8f2d1f; color: #fff; cursor: pointer; }
    .secondary { background: #0e7a6d; }
  </style>
</head>
<body>
  <div class="card">
    <h2>SpecStudio Workbench 无法渲染</h2>
    <p>${escapeHtml(message)}</p>
    <div class="row">
      <button id="refresh">重试</button>
      <button id="open-folder" class="secondary">打开文件夹</button>
    </div>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.getElementById('refresh')?.addEventListener('click', () => {
      vscode.postMessage({ command: 'refresh' });
    });
    document.getElementById('open-folder')?.addEventListener('click', () => {
      vscode.postMessage({ command: 'openFolder' });
    });
  </script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function createNonce(): string {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

function formatSubmissionMode(mode: string): string {
  return mode === "generate" ? "生成模式" : "审查模式";
}

function formatSubmissionStatus(status: string): string {
  switch (status) {
    case "ready":
      return "可提交";
    case "clarifying":
      return "待澄清";
    case "blocked":
      return "已阻塞";
    case "generating":
      return "生成中";
    default:
      return "评估中";
  }
}

function formatDeliveryStatus(status: string): string {
  switch (status) {
    case "success":
      return "可交付";
    case "proposal-required":
      return "待确认";
    case "blocked":
      return "已阻塞";
    case "failed":
      return "执行失败";
    default:
      return status;
  }
}

function formatDeliveryRoute(route: string): string {
  switch (route) {
    case "requirements-workbench":
      return "需求工作台";
    case "decision-panel":
      return "决策面板";
    case "implementation":
      return "实现反馈链路";
    case "git-ops":
      return "Git / PR 交付链路";
    default:
      return route;
  }
}

function statusToRisk(status: string): "low" | "medium" | "high" {
  switch (status) {
    case "ready":
    case "success":
      return "low";
    case "clarifying":
    case "proposal-required":
      return "medium";
    default:
      return "high";
  }
}