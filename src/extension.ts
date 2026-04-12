import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import * as vscode from "vscode";
import { FeedbackBlockingItem, PendingDecisionRecord } from "./artifacts/model";
import { createI18n } from "./i18n";
import { loadDecisionRecord } from "./artifacts/loadDecisionRecord";
import { loadFeedbackReport } from "./artifacts/loadFeedbackReport";
import { loadCompilationSpec } from "./ir/loadCompilationSpec";
import { DraftStage } from "./ir/draftModel";
import { loadIntentIrDocument } from "./ir/loadIntentIr";
import { IntentIrDocument, IntentIrFieldChange, IntentIrItemDiff } from "./ir/model";
import { parseReadableDocument } from "./readable/parseReadable";
import { runLocalDeliveryPipeline } from "./runtime/delivery";
import { findNearestProjectRoot } from "./runtime/findProjectRoot";
import {
  buildGitDeliverySnapshot,
  collectGitDeliveryContext,
  GitDeliverySnapshot,
  writeGitDeliverySnapshot,
} from "./runtime/gitDelivery";
import { buildIntentItemReference } from "./runtime/itemReference";
import {
  appendReviewHistoryEntry,
  ReviewHistoryEntry,
  loadReviewHistory,
} from "./runtime/reviewHistory";
import {
  DecisionReviewFilter,
  DecisionReviewSort,
  DiffReviewFilter,
  DiffReviewSort,
  FeedbackReviewFilter,
  FeedbackReviewSort,
  filterAndSortDecisionItems,
  filterAndSortDiffItems,
  filterAndSortFeedbackItems,
  ReviewHistorySnapshot,
  summarizeReviewHistory,
} from "./runtime/reviewWorkbench";
import { SubmissionPendingEdit } from "./runtime/submissionEvaluator";
import { buildIntentDiffSelectionKey, materializeReadableIntent, materializeSelectedIntentDiffs } from "./runtime/synchronizer";
import { buildWorkbenchView, WorkbenchView } from "./runtime/workbench";
import {
  applyRecommendedDecisions,
  buildClarificationTemplate,
  confirmPendingDecision,
  resolveFeedbackBlockingItems,
  updateFeedbackBlockingItemStatus,
  writeClarificationTemplate,
  writeDecisionRecordDocument,
  writeFeedbackReportDocument,
} from "./runtime/writeback";

const VIEW_ID = "specstudio.workbenchView";

type IntentDiffSection = Exclude<keyof IntentIrDocument, "meta">;
type ReviewPreferenceKey = keyof ReviewPreferences;

interface ReviewPreferences {
  diffFilter: DiffReviewFilter;
  diffSort: DiffReviewSort;
  decisionFilter: DecisionReviewFilter;
  decisionSort: DecisionReviewSort;
  feedbackFilter: FeedbackReviewFilter;
  feedbackSort: FeedbackReviewSort;
}

interface ReviewSelectOption<T extends string> {
  value: T;
  label: string;
}

interface ReviewedDiffItem {
  item: IntentIrItemDiff;
  history: ReviewHistorySnapshot;
  selectionKey: string;
  pendingEdit?: SubmissionPendingEdit;
}

interface ReviewedDecisionItem {
  item: PendingDecisionRecord;
  history: ReviewHistorySnapshot;
}

interface ReviewedFeedbackItem {
  item: FeedbackBlockingItem;
  history: ReviewHistorySnapshot;
}

interface WorkbenchRenderModel {
  diffItems: ReviewedDiffItem[];
  decisionItems: ReviewedDecisionItem[];
  feedbackItems: ReviewedFeedbackItem[];
  recentReviewEntries: ReviewHistoryEntry[];
  submitReviewHistory: ReviewHistorySnapshot;
  gitDeliveryHistory: ReviewHistorySnapshot;
}

const DEFAULT_REVIEW_PREFERENCES: ReviewPreferences = {
  diffFilter: "all",
  diffSort: "risk-desc",
  decisionFilter: "all",
  decisionSort: "recommended-first",
  feedbackFilter: "active",
  feedbackSort: "status",
};

const INTENT_DIFF_SECTIONS: readonly IntentDiffSection[] = [
  "goals",
  "domainObjects",
  "invariants",
  "behaviors",
  "constraints",
  "interfaces",
  "acceptance",
  "decisions",
  "openIssues",
];

const DIFF_ACTIONS: readonly IntentIrItemDiff["action"][] = ["create", "update", "delete"];

const DIFF_FILTER_OPTIONS: ReadonlyArray<ReviewSelectOption<DiffReviewFilter>> = [
  { value: "all", label: "全部" },
  { value: "requires-confirmation", label: "需确认" },
  { value: "high-risk", label: "高风险" },
  { value: "low-risk", label: "低风险" },
];

const DIFF_SORT_OPTIONS: ReadonlyArray<ReviewSelectOption<DiffReviewSort>> = [
  { value: "risk-desc", label: "按风险" },
  { value: "section", label: "按分区" },
  { value: "recent", label: "按最近审查" },
];

const DECISION_FILTER_OPTIONS: ReadonlyArray<ReviewSelectOption<DecisionReviewFilter>> = [
  { value: "all", label: "全部" },
  { value: "recommended", label: "有推荐" },
  { value: "has-history", label: "有历史" },
];

const DECISION_SORT_OPTIONS: ReadonlyArray<ReviewSelectOption<DecisionReviewSort>> = [
  { value: "recommended-first", label: "推荐优先" },
  { value: "title", label: "按标题" },
  { value: "recent", label: "按最近审查" },
];

const FEEDBACK_FILTER_OPTIONS: ReadonlyArray<ReviewSelectOption<FeedbackReviewFilter>> = [
  { value: "all", label: "全部" },
  { value: "active", label: "未解决" },
  { value: "resolved", label: "已解决" },
  { value: "has-history", label: "有历史" },
];

const FEEDBACK_SORT_OPTIONS: ReadonlyArray<ReviewSelectOption<FeedbackReviewSort>> = [
  { value: "status", label: "状态优先" },
  { value: "title", label: "按标题" },
  { value: "recent", label: "按最近审查" },
];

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
  private reviewPreferences: ReviewPreferences = { ...DEFAULT_REVIEW_PREFERENCES };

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
      this.view.webview.html = renderWorkbenchHtml(this.view.webview, context, this.reviewPreferences);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.view.webview.html = renderErrorHtml(this.view.webview, message, vscode.env.language);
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
      case "openGitPlan":
        await this.openDocument(this.currentContext?.gitDeliveryPlanAbsolutePath);
        return;
      case "openPrDraft":
        await this.openDocument(this.currentContext?.gitPrDraftAbsolutePath);
        return;
      case "openDiff":
        await this.openJsonPreview(
          createI18n(this.currentContext?.locale ?? vscode.env.language).text({
            en: "SpecStudio Structured Diff Preview",
            zh: "SpecStudio 结构化 Diff 预览",
          }),
          this.currentContext?.view.panels.structuredDiffPreview,
        );
        return;
      case "openQuestions":
        await this.openMarkdownPreview(
          createI18n(this.currentContext?.locale ?? vscode.env.language).text({
            en: "SpecStudio Pending Questions",
            zh: "SpecStudio 待确认问题",
          }),
          formatQuestionsMarkdown(this.currentContext?.view, this.currentContext?.locale),
        );
        return;
      case "openSettings":
        await vscode.commands.executeCommand("workbench.action.openSettings", "specstudio.workbench");
        return;
      case "setReviewPreference":
        await this.updateReviewPreference(message as { preferenceKey?: string; value?: string });
        return;
      case "submitReview":
        await this.submitReview();
        return;
      case "prepareGitDelivery":
        await this.prepareGitDelivery();
        return;
      case "applyLowRiskPatch":
        await this.applyLowRiskPatch();
        return;
      case "applyRecommendedDecisions":
        await this.applyRecommendedDecisions();
        return;
      case "applyDiffItem":
        await this.applyDiffItem(message as { section?: string; itemId?: string; action?: string });
        return;
      case "confirmDecision":
        await this.confirmDecision(message as { decisionId?: string; optionId?: string });
        return;
      case "resolveFeedback":
        await this.resolveFeedback();
        return;
      case "resolveFeedbackItem":
        await this.resolveFeedbackItem(message as { itemId?: string });
        return;
      case "reopenFeedbackItem":
        await this.reopenFeedbackItem(message as { itemId?: string });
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
    const locale = vscode.env.language;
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
      throw new Error(createI18n(locale).text({
        en: `Readable document not found: ${readablePath} (root: ${workspaceRoot.rootPath})`,
        zh: `未找到需求文档：${readablePath}（根目录：${workspaceRoot.rootPath}）`,
      }));
    }
    if (!existsSync(structuredAbsolutePath)) {
      throw new Error(createI18n(locale).text({
        en: `Structured document not found: ${structuredPath} (root: ${workspaceRoot.rootPath})`,
        zh: `未找到结构化文档：${structuredPath}（根目录：${workspaceRoot.rootPath}）`,
      }));
    }

    const readable = parseReadableDocument(readFileSync(readableAbsolutePath, "utf8"), readableAbsolutePath);
    const current = loadIntentIrDocument(structuredAbsolutePath);
    const outputDirectory = path.join(workspaceRoot.rootPath, "build", "specstudio");
    const feedbackAbsolutePath = feedbackPath
      ? path.resolve(workspaceRoot.rootPath, feedbackPath)
      : path.join(outputDirectory, "feedback-report.yaml");
    const feedbackReport = existsSync(feedbackAbsolutePath)
      ? loadFeedbackReport(feedbackAbsolutePath)
      : undefined;
    const decisionAbsolutePath = decisionPath
      ? path.resolve(workspaceRoot.rootPath, decisionPath)
      : path.join(outputDirectory, "decision-record.yaml");
    const decisionRecord = existsSync(decisionAbsolutePath)
      ? loadDecisionRecord(decisionAbsolutePath)
      : undefined;
    const handoffAbsolutePath = path.join(outputDirectory, "delivery-handoff.json");
    const reviewHistoryAbsolutePath = path.join(outputDirectory, "review-history.json");
    const reviewHistoryEntries = loadReviewHistory(reviewHistoryAbsolutePath).entries;

    const view = buildWorkbenchView(readable, current, {
      stage,
      readablePath: readableAbsolutePath,
      structuredPath: structuredAbsolutePath,
      feedbackPath: feedbackAbsolutePath,
      decisionPath: decisionAbsolutePath,
      handoffPath: handoffAbsolutePath,
      feedbackReport,
      decisionRecord,
      locale,
    });
    const gitDeliveryPlanAbsolutePath = path.join(outputDirectory, "git-delivery-plan.json");
    const gitPrDraftAbsolutePath = path.join(outputDirectory, "git-pr-draft.md");
    const gitContext = collectGitDeliveryContext(workspaceRoot.rootPath);
    const gitDeliverySnapshot = buildGitDeliverySnapshot(current, view.panels.deliveryHandoff, {
      rootPath: workspaceRoot.rootPath,
      readablePath: readableAbsolutePath,
      structuredPath: structuredAbsolutePath,
      feedbackPath: feedbackAbsolutePath,
      decisionPath: decisionAbsolutePath,
      handoffPath: handoffAbsolutePath,
      currentBranch: gitContext.currentBranch,
      intentCommitRef: gitContext.intentCommitRef,
      repoDirty: gitContext.repoDirty,
      codeTargetRef: gitContext.codeTargetRef,
      locale,
    });

    return {
      locale,
      view,
      workspaceFolder: workspaceRoot.workspaceFolder,
      rootPath: workspaceRoot.rootPath,
      rootSource: workspaceRoot.source,
      readableAbsolutePath,
      structuredAbsolutePath,
      compilationAbsolutePath: path.resolve(workspaceRoot.rootPath, compilationPath),
      feedbackAbsolutePath,
      decisionAbsolutePath,
      handoffAbsolutePath,
      reviewHistoryAbsolutePath,
      reviewHistoryEntries,
      gitDeliveryPlanAbsolutePath,
      gitPrDraftAbsolutePath,
      gitDeliverySnapshot,
    };
  }

  private resolveWorkspaceRoot(): WorkspaceRootContext {
    const i18n = createI18n(vscode.env.language);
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

    throw new Error(i18n.text({
      en: "Open a workspace folder or use the Open Folder action to render the SpecStudio workbench.",
      zh: "请先打开工作区文件夹，或使用 Open Folder 操作来渲染 SpecStudio 工作台。",
    }));
  }

  private async openDocument(filePath: string | undefined): Promise<void> {
    const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
    if (!filePath || !existsSync(filePath)) {
      void vscode.window.showWarningMessage(i18n.text({
        en: "The requested file is not available right now. Check the workbench path configuration first.",
        zh: "对应文件当前不可用。请先检查工作台配置路径。",
      }));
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
    const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
    const nextStage = this.currentContext?.view.panels.requirementWorkbench.transitionCheck.nextStage;
    if (!nextStage || !this.currentContext?.view.panels.requirementWorkbench.transitionCheck.canAdvance) {
      void vscode.window.showInformationMessage(i18n.text({
        en: "The current stage cannot advance yet. Resolve blockers or pending confirmations first.",
        zh: "当前阶段还不能推进。请先处理阻塞问题或待确认项。",
      }));
      return;
    }

    await this.updateStage(nextStage);
  }

  private async updateReviewPreference(message: { preferenceKey?: string; value?: string }): Promise<void> {
    if (!message.preferenceKey || !message.value) {
      return;
    }

    const nextPreferences = setReviewPreference(this.reviewPreferences, message.preferenceKey, message.value);
    if (!nextPreferences) {
      return;
    }

    this.reviewPreferences = nextPreferences;
    await this.refresh();
  }

  private async submitReview(): Promise<void> {
    if (!this.currentContext) {
      return;
    }

    const i18n = createI18n(this.currentContext.locale);
  const locale = this.currentContext.locale;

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
      locale: this.currentContext.locale,
    });

    void vscode.window.showInformationMessage(i18n.text({
      en: `Submit review completed. Current status: ${i18n.deliveryStatus(result.pipelineStatus)}`,
      zh: `提交审查已完成，当前状态：${i18n.deliveryStatus(result.pipelineStatus)}`,
    }));
    this.recordReviewHistory({
      entityKind: "delivery",
      entityId: "submit-review",
      action: "submit-review",
      summary: i18n.text({
        en: `Completed submit review with status ${i18n.deliveryStatus(result.pipelineStatus)}.`,
        zh: `已完成提交审查，状态为 ${i18n.deliveryStatus(result.pipelineStatus)}。`,
      }),
    });
    await this.refresh();
  }

  private async prepareGitDelivery(): Promise<void> {
    if (!this.currentContext) {
      return;
    }

    const i18n = createI18n(this.currentContext.locale);

    writeGitDeliverySnapshot(this.currentContext.gitDeliverySnapshot, {
      planPath: this.currentContext.gitDeliveryPlanAbsolutePath,
      pullRequestDraftPath: this.currentContext.gitPrDraftAbsolutePath,
    });
    this.recordReviewHistory({
      entityKind: "delivery",
      entityId: "git-delivery",
      action: "prepare-git-delivery",
      summary: i18n.text({
        en: `Prepared the Git delivery plan for ${this.currentContext.gitDeliverySnapshot.intentCommitRef ?? "workspace-state"}.`,
        zh: `已为 ${this.currentContext.gitDeliverySnapshot.intentCommitRef ?? "workspace-state"} 生成 Git 交付计划。`,
      }),
      metadata: {
        target: this.currentContext.gitDeliverySnapshot.codeTargetRef,
        branch: this.currentContext.gitDeliverySnapshot.suggestedIntentBranch,
      },
    });

    void vscode.window.showInformationMessage(i18n.text({
      en: "Generated the Git handoff plan and PR draft. You can open them directly from the workbench.",
      zh: "已生成 Git 交接计划与 PR 草稿。可直接在工作台中打开。",
    }));
    await this.refresh();
  }

  private async applyLowRiskPatch(): Promise<void> {
    if (!this.currentContext) {
      return;
    }

    const i18n = createI18n(this.currentContext.locale);

    const readable = parseReadableDocument(readFileSync(this.currentContext.readableAbsolutePath, "utf8"), this.currentContext.readableAbsolutePath);
    const current = loadIntentIrDocument(this.currentContext.structuredAbsolutePath);
    const result = materializeReadableIntent(readable, current, {
      outputPath: this.currentContext.structuredAbsolutePath,
      applyHighRisk: false,
    });

    void vscode.window.showInformationMessage(i18n.text({
      en: `Applied low-risk structured changes. ${result.skippedDiff.summary.confirmationRequired} item(s) still require confirmation.`,
      zh: `已应用低风险结构变更，剩余待确认 ${result.skippedDiff.summary.confirmationRequired} 项。`,
    }));
    await this.refresh();
  }

  private async applyDiffItem(message: { section?: string; itemId?: string; action?: string }): Promise<void> {
    if (!this.currentContext || !message.section || !message.itemId || !message.action) {
      return;
    }

    const i18n = createI18n(this.currentContext.locale);
    const locale = this.currentContext.locale;

    if (!isIntentDiffSection(message.section) || !isDiffAction(message.action)) {
      return;
    }

    const section = message.section;
    const itemId = message.itemId;
    const action = message.action;

    const readable = parseReadableDocument(readFileSync(this.currentContext.readableAbsolutePath, "utf8"), this.currentContext.readableAbsolutePath);
    const current = loadIntentIrDocument(this.currentContext.structuredAbsolutePath);
    const result = materializeSelectedIntentDiffs(readable, current, {
      selectedDiffs: [{ section, itemId, action }],
      outputPath: this.currentContext.structuredAbsolutePath,
      writeIfInvalid: false,
    });

    if (!result.validation.ok) {
      void vscode.window.showWarningMessage(i18n.text({
        en: `Cannot apply ${section}.${itemId} directly because the current selection would produce an invalid structured state.`,
        zh: `无法直接应用 ${section}.${itemId}，当前选择会产生无效结构状态。`,
      }));
      return;
    }

    if (this.currentContext.decisionAbsolutePath && existsSync(this.currentContext.decisionAbsolutePath)) {
      const decisionRecord = loadDecisionRecord(this.currentContext.decisionAbsolutePath);
      const linkedDecisions = decisionRecord.pendingDecisions.filter((item) => item.linkedItems?.includes(itemId));
      const nextDecisionRecord = linkedDecisions.reduce(
        (record, item) => confirmPendingDecision(record, item.id, {
          optionId: item.recommendedOptionId,
          confirmedBy: "user",
          notes: i18n.text({
            en: `Confirmed from diff review for ${section}.${itemId}.`,
            zh: `已在 ${section}.${itemId} 的 diff 审查中确认。`,
          }),
          locale,
        }),
        decisionRecord,
      );
      writeDecisionRecordDocument(nextDecisionRecord, this.currentContext.decisionAbsolutePath);
    }

    void vscode.window.showInformationMessage(i18n.text({
      en: `Confirmed and applied structured change ${section}.${itemId}.`,
      zh: `已确认并应用结构变更 ${section}.${itemId}。`,
    }));
    this.recordReviewHistory({
      entityKind: "diff",
      entityId: buildIntentDiffSelectionKey({ section, itemId, action }),
      action: "applied",
      summary: i18n.text({
        en: `Applied reviewed diff ${section}.${itemId}.`,
        zh: `已应用审查后的 diff ${section}.${itemId}。`,
      }),
      metadata: { section, itemId, action },
    });
    await this.refresh();
  }

  private async applyRecommendedDecisions(): Promise<void> {
    if (!this.currentContext?.decisionAbsolutePath || !existsSync(this.currentContext.decisionAbsolutePath)) {
      const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
      void vscode.window.showWarningMessage(i18n.text({
        en: "There is no writable decision record yet. Run submit review first to generate the decision artifact.",
        zh: "当前没有可写入的决策记录。请先执行提交审查生成 decision artifact。",
      }));
      return;
    }

    const i18n = createI18n(this.currentContext.locale);
    const decisionRecord = loadDecisionRecord(this.currentContext.decisionAbsolutePath);
    const promoted = decisionRecord.pendingDecisions.filter((item) => item.recommendedOptionId);
    const nextRecord = applyRecommendedDecisions(decisionRecord, {
      confirmedBy: "user",
      notes: i18n.text({ en: "Applied from the SpecStudio workbench.", zh: "已从 SpecStudio 工作台应用。" }),
      locale: this.currentContext.locale,
    });
    writeDecisionRecordDocument(nextRecord, this.currentContext.decisionAbsolutePath);

    void vscode.window.showInformationMessage(i18n.text({
      en: "Applied the recommended decisions and wrote the result back to the decision record.",
      zh: "已应用推荐决策并写回 decision record。",
    }));
    for (const item of promoted) {
      this.recordReviewHistory({
        entityKind: "decision",
        entityId: item.id,
        action: "applied-recommended",
        summary: i18n.text({
          en: `Applied the recommended option for ${item.title}.`,
          zh: `已为 ${item.title} 应用推荐选项。`,
        }),
      });
    }
    await this.refresh();
  }

  private async confirmDecision(message: { decisionId?: string; optionId?: string }): Promise<void> {
    if (!this.currentContext?.decisionAbsolutePath || !message.decisionId || !existsSync(this.currentContext.decisionAbsolutePath)) {
      const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
      void vscode.window.showWarningMessage(i18n.text({
        en: "There is no confirmable decision record yet. Run submit review first to generate the decision artifact.",
        zh: "当前没有可确认的决策记录。请先执行提交审查生成 decision artifact。",
      }));
      return;
    }

    const i18n = createI18n(this.currentContext.locale);
    const decisionRecord = loadDecisionRecord(this.currentContext.decisionAbsolutePath);
    const nextRecord = confirmPendingDecision(decisionRecord, message.decisionId, {
      optionId: message.optionId,
      confirmedBy: "user",
      notes: i18n.text({
        en: "Confirmed from the SpecStudio workbench decision panel.",
        zh: "已在 SpecStudio 工作台决策面板确认。",
      }),
      locale: this.currentContext.locale,
    });
    writeDecisionRecordDocument(nextRecord, this.currentContext.decisionAbsolutePath);

    void vscode.window.showInformationMessage(i18n.text({
      en: "Confirmed the current decision and wrote it back to the decision record.",
      zh: "已确认当前决策项并写回 decision record。",
    }));
    this.recordReviewHistory({
      entityKind: "decision",
      entityId: message.decisionId,
      action: "confirmed",
      summary: i18n.text({
        en: `Confirmed decision ${message.decisionId}.`,
        zh: `已确认决策 ${message.decisionId}。`,
      }),
      metadata: message.optionId ? { optionId: message.optionId } : undefined,
    });
    await this.refresh();
  }

  private async resolveFeedback(): Promise<void> {
    if (!this.currentContext?.feedbackAbsolutePath || !existsSync(this.currentContext.feedbackAbsolutePath)) {
      const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
      void vscode.window.showWarningMessage(i18n.text({
        en: "There is no writable feedback report yet. Run submit review first to generate the feedback artifact.",
        zh: "当前没有可写入的反馈报告。请先执行提交审查生成 feedback artifact。",
      }));
      return;
    }

    const i18n = createI18n(this.currentContext.locale);
    const feedbackReport = loadFeedbackReport(this.currentContext.feedbackAbsolutePath);
    const affectedItems = feedbackReport.blockingItems.map((item) => item.id);
    const nextReport = resolveFeedbackBlockingItems(feedbackReport, {
      note: i18n.text({
        en: "Resolved from the SpecStudio workbench after review.",
        zh: "已在 SpecStudio 工作台审查后标记为已处理。",
      }),
      locale: this.currentContext.locale,
    });
    writeFeedbackReportDocument(nextReport, this.currentContext.feedbackAbsolutePath);

    void vscode.window.showInformationMessage(i18n.text({
      en: "Marked the current feedback blockers as handled.",
      zh: "已将当前反馈阻塞项标记为已处理。",
    }));
    for (const itemId of affectedItems) {
      this.recordReviewHistory({
        entityKind: "feedback",
        entityId: itemId,
        action: "resolved-bulk",
        summary: i18n.text({
          en: `Marked feedback blocker ${itemId} as resolved from the bulk action.`,
          zh: `已在批量操作中将反馈阻塞项 ${itemId} 标记为已处理。`,
        }),
      });
    }
    await this.refresh();
  }

  private async resolveFeedbackItem(message: { itemId?: string }): Promise<void> {
    if (!this.currentContext?.feedbackAbsolutePath || !message.itemId || !existsSync(this.currentContext.feedbackAbsolutePath)) {
      const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
      void vscode.window.showWarningMessage(i18n.text({
        en: "There is no writable feedback report yet. Run submit review first to generate the feedback artifact.",
        zh: "当前没有可写入的反馈报告。请先执行提交审查生成 feedback artifact。",
      }));
      return;
    }

    const i18n = createI18n(this.currentContext.locale);
    const feedbackReport = loadFeedbackReport(this.currentContext.feedbackAbsolutePath);
    const nextReport = updateFeedbackBlockingItemStatus(feedbackReport, message.itemId, "resolved", {
      note: i18n.text({
        en: `Resolved blocking item ${message.itemId} from the SpecStudio workbench.`,
        zh: `已在 SpecStudio 工作台将阻塞项 ${message.itemId} 标记为已处理。`,
      }),
      locale: this.currentContext.locale,
    });
    writeFeedbackReportDocument(nextReport, this.currentContext.feedbackAbsolutePath);

    void vscode.window.showInformationMessage(i18n.text({
      en: `Marked feedback item ${message.itemId} as handled.`,
      zh: `已将反馈项 ${message.itemId} 标记为已处理。`,
    }));
    this.recordReviewHistory({
      entityKind: "feedback",
      entityId: message.itemId,
      action: "resolved",
      summary: i18n.text({
        en: `Resolved feedback blocker ${message.itemId}.`,
        zh: `已处理反馈阻塞项 ${message.itemId}。`,
      }),
    });
    await this.refresh();
  }

  private async reopenFeedbackItem(message: { itemId?: string }): Promise<void> {
    if (!this.currentContext?.feedbackAbsolutePath || !message.itemId || !existsSync(this.currentContext.feedbackAbsolutePath)) {
      const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
      void vscode.window.showWarningMessage(i18n.text({
        en: "There is no writable feedback report yet. Run submit review first to generate the feedback artifact.",
        zh: "当前没有可写入的反馈报告。请先执行提交审查生成 feedback artifact。",
      }));
      return;
    }

    const i18n = createI18n(this.currentContext.locale);
    const feedbackReport = loadFeedbackReport(this.currentContext.feedbackAbsolutePath);
    const nextReport = updateFeedbackBlockingItemStatus(feedbackReport, message.itemId, "active", {
      note: i18n.text({
        en: `Re-opened blocking item ${message.itemId} from the SpecStudio workbench.`,
        zh: `已在 SpecStudio 工作台重新打开阻塞项 ${message.itemId}。`,
      }),
      locale: this.currentContext.locale,
    });
    writeFeedbackReportDocument(nextReport, this.currentContext.feedbackAbsolutePath);

    void vscode.window.showInformationMessage(i18n.text({
      en: `Re-opened feedback item ${message.itemId}.`,
      zh: `已重新打开反馈项 ${message.itemId}。`,
    }));
    this.recordReviewHistory({
      entityKind: "feedback",
      entityId: message.itemId,
      action: "reopened",
      summary: i18n.text({
        en: `Re-opened feedback blocker ${message.itemId}.`,
        zh: `已重新打开反馈阻塞项 ${message.itemId}。`,
      }),
    });
    await this.refresh();
  }

  private async exportClarificationTemplate(): Promise<void> {
    if (!this.currentContext) {
      return;
    }

    const outputPath = path.join(this.currentContext.rootPath, "build", "specstudio", "clarification-template.md");
    const template = buildClarificationTemplate(this.currentContext.view, { locale: this.currentContext.locale });
    const absolutePath = writeClarificationTemplate(template, outputPath);
    await this.openDocument(absolutePath);
  }

  private recordReviewHistory(input: Omit<ReviewHistoryEntry, "entryId" | "timestamp">): void {
    if (!this.currentContext?.reviewHistoryAbsolutePath) {
      return;
    }

    appendReviewHistoryEntry(this.currentContext.reviewHistoryAbsolutePath, input);
  }
}

interface LoadedWorkbenchContext {
  locale: string;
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
  reviewHistoryAbsolutePath: string;
  reviewHistoryEntries: ReviewHistoryEntry[];
  gitDeliveryPlanAbsolutePath: string;
  gitPrDraftAbsolutePath: string;
  gitDeliverySnapshot: GitDeliverySnapshot;
}

type WorkspaceRootSource = "workspace" | "active-editor" | "extension-development";

interface WorkspaceRootContext {
  workspaceFolder?: vscode.WorkspaceFolder;
  rootPath: string;
  source: WorkspaceRootSource;
}

function formatQuestionsMarkdown(view: WorkbenchView | undefined, locale?: string): string {
  const i18n = createI18n(locale);
  if (!view || view.panels.requirementWorkbench.pendingQuestions.length === 0) {
    return i18n.text({ en: "There are no pending questions.", zh: "当前没有待确认问题。" });
  }

  return view.panels.requirementWorkbench.pendingQuestions
    .map((question, index) => `${index + 1}. [${i18n.priority(question.priority)}] ${question.question}\n   ${i18n.text({ en: "Reason", zh: "理由" })}: ${question.reason}`)
    .join("\n\n");
}

function buildWorkbenchRenderModel(
  context: LoadedWorkbenchContext,
  reviewPreferences: ReviewPreferences,
): WorkbenchRenderModel {
  const reviewHistoryEntries = [...context.reviewHistoryEntries].sort((left, right) => right.timestamp.localeCompare(left.timestamp));
  const pendingEditMap = new Map(
    context.view.panels.submissionEvaluator.pendingEdits.map((item) => [item.editId, item]),
  );
  const diffHistoryCache = new Map<string, ReviewHistorySnapshot>();
  const decisionHistoryCache = new Map<string, ReviewHistorySnapshot>();
  const feedbackHistoryCache = new Map<string, ReviewHistorySnapshot>();

  const getDiffHistory = (item: IntentIrItemDiff): ReviewHistorySnapshot => {
    const selectionKey = buildIntentDiffSelectionKey(item);
    const cached = diffHistoryCache.get(selectionKey);
    if (cached) {
      return cached;
    }

    const snapshot = summarizeReviewHistory(reviewHistoryEntries, "diff", selectionKey);
    diffHistoryCache.set(selectionKey, snapshot);
    return snapshot;
  };

  const getDecisionHistory = (item: PendingDecisionRecord): ReviewHistorySnapshot => {
    const cached = decisionHistoryCache.get(item.id);
    if (cached) {
      return cached;
    }

    const snapshot = summarizeReviewHistory(reviewHistoryEntries, "decision", item.id);
    decisionHistoryCache.set(item.id, snapshot);
    return snapshot;
  };

  const getFeedbackHistory = (item: FeedbackBlockingItem): ReviewHistorySnapshot => {
    const cached = feedbackHistoryCache.get(item.id);
    if (cached) {
      return cached;
    }

    const snapshot = summarizeReviewHistory(reviewHistoryEntries, "feedback", item.id);
    feedbackHistoryCache.set(item.id, snapshot);
    return snapshot;
  };

  const diffItems = filterAndSortDiffItems(
    context.view.panels.structuredDiffPreview.items,
    reviewPreferences.diffFilter,
    reviewPreferences.diffSort,
    getDiffHistory,
  ).map((item) => ({
    item,
    history: getDiffHistory(item),
    selectionKey: buildIntentDiffSelectionKey(item),
    pendingEdit: pendingEditMap.get(buildIntentDiffSelectionKey(item)),
  }));

  const decisionItems = filterAndSortDecisionItems(
    context.view.panels.decisionPanel.decisionRecord?.pendingDecisions ?? [],
    reviewPreferences.decisionFilter,
    reviewPreferences.decisionSort,
    getDecisionHistory,
  ).map((item) => ({
    item,
    history: getDecisionHistory(item),
  }));

  const feedbackItems = filterAndSortFeedbackItems(
    context.view.panels.feedbackInbox.feedbackReport?.blockingItems ?? [],
    reviewPreferences.feedbackFilter,
    reviewPreferences.feedbackSort,
    getFeedbackHistory,
  ).map((item) => ({
    item,
    history: getFeedbackHistory(item),
  }));

  return {
    diffItems,
    decisionItems,
    feedbackItems,
    recentReviewEntries: reviewHistoryEntries.slice(0, 12),
    submitReviewHistory: summarizeReviewHistory(reviewHistoryEntries, "delivery", "submit-review"),
    gitDeliveryHistory: summarizeReviewHistory(reviewHistoryEntries, "delivery", "git-delivery"),
  };
}

function renderWorkbenchHtml(
  webview: vscode.Webview,
  context: LoadedWorkbenchContext,
  reviewPreferences: ReviewPreferences,
): string {
  const i18n = createI18n(context.locale);
  const nonce = createNonce();
  const view = context.view;
  const renderModel = buildWorkbenchRenderModel(context, reviewPreferences);
  const submission = view.panels.submissionEvaluator;
  const delivery = view.panels.deliveryHandoff;
  const hasGitPlan = existsSync(context.gitDeliveryPlanAbsolutePath);
  const hasPrDraft = existsSync(context.gitPrDraftAbsolutePath);
  const feedbackBlockingCount = (view.panels.feedbackInbox.feedbackReport?.blockingItems ?? []).filter((item) => item.status !== "resolved").length;
  const submissionItems = [
    `<li><strong>${escapeHtml(i18n.text({ en: "Mode", zh: "模式" }))}</strong> ${escapeHtml(formatSubmissionMode(submission.mode, context.locale))}</li>`,
    `<li><strong>${escapeHtml(i18n.text({ en: "Status", zh: "状态" }))}</strong> <span class="risk risk-${escapeHtml(statusToRisk(submission.evaluationStatus))}">${escapeHtml(formatSubmissionStatus(submission.evaluationStatus, context.locale))}</span></li>`,
    `<li><strong>${escapeHtml(i18n.text({ en: "Pending edits", zh: "待评估编辑" }))}</strong> ${submission.summary.totalPendingEdits} ${escapeHtml(i18n.text({ en: `item(s), ${submission.summary.confirmationRequired} requiring confirmation`, zh: `项，其中 ${submission.summary.confirmationRequired} 项需确认` }))}</li>`,
    `<li><strong>${escapeHtml(i18n.text({ en: "Auto-applicable", zh: "可自动应用" }))}</strong> ${submission.autoApplicableEdits.length} ${escapeHtml(i18n.text({ en: "item(s)", zh: "项" }))}，<strong>${escapeHtml(i18n.text({ en: "Proposal only", zh: "仅提案" }))}</strong> ${submission.proposalRequiredEdits.length} ${escapeHtml(i18n.text({ en: "item(s)", zh: "项" }))}</li>`,
    `<li><strong>${escapeHtml(i18n.text({ en: "Clarifications", zh: "待澄清" }))}</strong> ${submission.summary.clarificationCount} ${escapeHtml(i18n.text({ en: `item(s), ${submission.summary.unresolvedDecisionCount} decision(s) pending`, zh: `项，待决策 ${submission.summary.unresolvedDecisionCount} 项` }))}</li>`,
    `<li><strong>${escapeHtml(i18n.text({ en: "Can submit", zh: "可提交" }))}</strong> ${submission.summary.canSubmit ? i18n.yesNo(true) : i18n.yesNo(false)}</li>`,
    ...submission.blockingReasons.slice(0, 3).map((item) => `<li><strong>${escapeHtml(i18n.text({ en: "Blocker", zh: "阻塞" }))}</strong> ${escapeHtml(item.title)}: ${escapeHtml(item.reason)}</li>`),
    ...(!submission.blockingReasons.length
      ? submission.pendingEdits.slice(0, 3).map((item) =>
        `<li><strong>${escapeHtml(i18n.diffAction(item.action))}</strong> ${escapeHtml(item.title)} <span class="risk risk-${escapeHtml(item.risk)}">${escapeHtml(i18n.risk(item.risk))}</span></li>`
      )
      : []),
  ].join("");
  const questionItems = view.panels.requirementWorkbench.pendingQuestions
    .slice(0, 6)
    .map((question) => `<li><strong>${escapeHtml(i18n.priority(question.priority))}</strong> ${escapeHtml(question.question)}</li>`)
    .join("");
  const nextActions = view.nextActions
    .map((action) => `<li>${escapeHtml(action)}</li>`)
    .join("");
  const diffReviewCards = renderModel.diffItems
    .slice(0, 12)
    .map((item) => renderDiffReviewCard(item, context.locale))
    .join("");
  const feedbackReviewCards = renderModel.feedbackItems
    .slice(0, 12)
    .map((item) => renderFeedbackReviewCard(item, context.locale))
    .join("");
  const openIssueList = view.panels.feedbackInbox.blockingOpenIssues
    .slice(0, 6)
    .map((item) => `<li>${escapeHtml(item.title ?? item.id)}${item.description ? `: ${escapeHtml(item.description)}` : ""}</li>`)
    .join("");
  const decisionReviewCards = renderModel.decisionItems
    .slice(0, 12)
    .map((item) => renderDecisionReviewCard(item, context.locale))
    .join("");
  const unresolvedDecisionList = view.panels.decisionPanel.unresolvedDecisions
    .slice(0, 6)
    .map((item) => `<li>${escapeHtml(item.title ?? item.id)}</li>`)
    .join("");
  const deliveryItems = [
    `<li><strong>${escapeHtml(i18n.text({ en: "Delivery status", zh: "交付状态" }))}</strong> <span class="risk risk-${escapeHtml(statusToRisk(delivery.pipelineStatus))}">${escapeHtml(formatDeliveryStatus(delivery.pipelineStatus, context.locale))}</span></li>`,
    `<li><strong>${escapeHtml(i18n.text({ en: "Next route", zh: "下一跳" }))}</strong> ${escapeHtml(formatDeliveryRoute(delivery.nextRoute, context.locale))}</li>`,
    `<li><strong>${escapeHtml(i18n.text({ en: "Ready for Git/PR", zh: "可进入 Git/PR" }))}</strong> ${delivery.readyForGitOps ? i18n.yesNo(true) : i18n.yesNo(false)}</li>`,
    `<li><strong>${escapeHtml(i18n.text({ en: "Summary", zh: "概要" }))}</strong> ${escapeHtml(delivery.summary)}</li>`,
    ...delivery.pendingHumanActions.slice(0, 4).map((action) => `<li><strong>${escapeHtml(i18n.text({ en: "Pending", zh: "待处理" }))}</strong> ${escapeHtml(action)}</li>`),
    ...delivery.artifactRefs.filter((artifact) => artifact.available).slice(0, 4).map((artifact) =>
      `<li><strong>${escapeHtml(i18n.text({ en: "Artifact", zh: "Artifact" }))}</strong> ${escapeHtml(artifact.label)}${artifact.path ? `: <span class="muted">${escapeHtml(artifact.path)}</span>` : ""}</li>`
    ),
  ].join("");
  const recentHistoryItems = renderModel.recentReviewEntries
    .map((entry) => renderReviewHistoryEntry(entry, context.locale))
    .join("");
  const diffControls = renderReviewControls(
    renderPreferenceSelect(i18n.text({ en: "Filter", zh: "筛选" }), "diffFilter", reviewPreferences.diffFilter, DIFF_FILTER_OPTIONS, context.locale),
    renderPreferenceSelect(i18n.text({ en: "Sort", zh: "排序" }), "diffSort", reviewPreferences.diffSort, DIFF_SORT_OPTIONS, context.locale),
  );
  const decisionControls = renderReviewControls(
    renderPreferenceSelect(i18n.text({ en: "Filter", zh: "筛选" }), "decisionFilter", reviewPreferences.decisionFilter, DECISION_FILTER_OPTIONS, context.locale),
    renderPreferenceSelect(i18n.text({ en: "Sort", zh: "排序" }), "decisionSort", reviewPreferences.decisionSort, DECISION_SORT_OPTIONS, context.locale),
  );
  const feedbackControls = renderReviewControls(
    renderPreferenceSelect(i18n.text({ en: "Filter", zh: "筛选" }), "feedbackFilter", reviewPreferences.feedbackFilter, FEEDBACK_FILTER_OPTIONS, context.locale),
    renderPreferenceSelect(i18n.text({ en: "Sort", zh: "排序" }), "feedbackSort", reviewPreferences.feedbackSort, FEEDBACK_SORT_OPTIONS, context.locale),
  );
  const stageChips = (["sketch", "outline", "draft", "review", "final"] as const)
    .map((stage) => `<button class="chip ${view.metadata.stage === stage ? "chip-active" : ""}" data-command="setStage" data-stage="${stage}">${escapeHtml(i18n.draftStage(stage))}</button>`)
    .join("");
  const canAdvance = view.panels.requirementWorkbench.transitionCheck.canAdvance && view.panels.requirementWorkbench.transitionCheck.nextStage;
  const fileActions = [
    `<button data-command="openReadable">${escapeHtml(i18n.text({ en: "Open readable spec", zh: "打开需求文档" }))}</button>`,
    `<button data-command="openStructured">${escapeHtml(i18n.text({ en: "Open structured spec", zh: "打开结构规格" }))}</button>`,
    view.panels.feedbackInbox.feedbackReport ? `<button data-command="openFeedback">${escapeHtml(i18n.text({ en: "Open feedback report", zh: "打开反馈报告" }))}</button>` : "",
    view.panels.decisionPanel.decisionRecord ? `<button data-command="openDecision">${escapeHtml(i18n.text({ en: "Open decision record", zh: "打开决策记录" }))}</button>` : "",
    delivery.artifactRefs.some((artifact) => artifact.artifactId === "handoff-package" && artifact.available)
      ? `<button data-command="openHandoff">${escapeHtml(i18n.text({ en: "Open delivery handoff", zh: "打开交付交接包" }))}</button>`
      : "",
  ].join("");

  return `<!DOCTYPE html>
<html lang="${i18n.htmlLang}">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(i18n.text({ en: "SpecStudio Workbench", zh: "SpecStudio 工作台" }))}</title>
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

    .section-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }

    .control-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: end;
    }

    .control {
      display: grid;
      gap: 4px;
      color: var(--muted);
      font-size: 12px;
    }

    .control select {
      border: 1px solid rgba(184, 137, 78, 0.65);
      border-radius: 10px;
      padding: 6px 8px;
      background: #fffdf9;
      color: var(--text);
      font: inherit;
    }

    h2 {
      margin: 0 0 8px;
      font-size: 16px;
    }

    h3 {
      margin: 14px 0 8px;
      font-size: 14px;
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

    .review-grid {
      display: grid;
      gap: 10px;
    }

    .review-card {
      border: 1px solid rgba(212, 180, 131, 0.75);
      border-radius: 16px;
      padding: 12px;
      background: rgba(255, 248, 238, 0.82);
    }

    .review-card h3 {
      margin: 0 0 6px;
      font-size: 14px;
    }

    .review-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 8px;
    }

    .review-body {
      color: var(--muted);
      margin-bottom: 8px;
    }

    .detail-list {
      margin: 0;
      padding-left: 18px;
    }

    .detail-list li {
      margin-top: 4px;
    }

    .button-row.compact {
      margin-top: 10px;
    }

    .button-row.compact button {
      padding: 6px 10px;
      font-size: 12px;
    }

    .history-panel {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px dashed rgba(184, 137, 78, 0.55);
    }

    .history-list {
      display: grid;
      gap: 8px;
    }

    .kicker {
      margin-bottom: 6px;
      color: var(--muted);
      font-size: 11px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .mono {
      font-family: "SF Mono", "Menlo", "Monaco", monospace;
      font-size: 12px;
    }

    .subgrid {
      display: grid;
      gap: 12px;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      margin-top: 10px;
    }

    .subpanel {
      padding: 10px 12px;
      border-radius: 14px;
      border: 1px solid rgba(212, 180, 131, 0.7);
      background: rgba(255, 249, 240, 0.8);
    }

    .empty-state {
      color: var(--muted);
      padding: 6px 0;
    }

    .ghost {
      background: linear-gradient(135deg, #8e7754, #b08f61);
    }
  </style>
</head>
<body>
  <div class="shell">
    <section class="hero">
      <div class="toolbar">
        <div>
          <h1>${escapeHtml(view.metadata.readableTitle)}</h1>
          <div class="subtitle">${escapeHtml(view.metadata.intentId)} · ${escapeHtml(i18n.draftStage(view.metadata.stage))} · ${escapeHtml(formatRootSource(context.rootSource, context.locale))}</div>
        </div>
        <button id="refresh">${escapeHtml(i18n.text({ en: "Refresh", zh: "刷新" }))}</button>
      </div>
      <div class="stats-grid">
        <div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Submission status", zh: "提交状态" }))}</span><strong>${escapeHtml(formatSubmissionStatus(submission.evaluationStatus, context.locale))}</strong></div>
        <div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Pending edits", zh: "待评估编辑" }))}</span><strong>${submission.summary.totalPendingEdits}</strong></div>
        <div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Pending questions", zh: "待确认问题" }))}</span><strong>${view.panels.requirementWorkbench.pendingQuestions.length}</strong></div>
        <div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Structured changes", zh: "结构变更" }))}</span><strong>${view.panels.structuredDiffPreview.summary.updated + view.panels.structuredDiffPreview.summary.created + view.panels.structuredDiffPreview.summary.deleted}</strong></div>
        <div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Feedback blockers", zh: "反馈阻塞" }))}</span><strong>${view.panels.feedbackInbox.blockingOpenIssues.length + feedbackBlockingCount}</strong></div>
        <div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Pending decisions", zh: "待决策项" }))}</span><strong>${view.panels.decisionPanel.pendingEntries.length}</strong></div>
      </div>
      <div class="chip-row">${stageChips}</div>
      <div class="button-row">
        ${fileActions}
        <button data-command="submitReview">${escapeHtml(i18n.text({ en: "Submit review", zh: "提交审查" }))}</button>
        <button data-command="prepareGitDelivery">${escapeHtml(i18n.text({ en: "Prepare Git delivery", zh: "准备 Git 交付" }))}</button>
        <button data-command="applyLowRiskPatch">${escapeHtml(i18n.text({ en: "Apply low-risk changes", zh: "应用低风险变更" }))}</button>
        <button data-command="applyRecommendedDecisions">${escapeHtml(i18n.text({ en: "Apply recommended decisions", zh: "应用推荐决策" }))}</button>
        <button data-command="resolveFeedback">${escapeHtml(i18n.text({ en: "Mark feedback handled", zh: "标记反馈已处理" }))}</button>
        <button class="secondary" data-command="exportClarificationTemplate">${escapeHtml(i18n.text({ en: "Export clarification template", zh: "导出澄清模板" }))}</button>
        <button class="secondary" data-command="openDiff">${escapeHtml(i18n.text({ en: "Open diff JSON", zh: "查看 Diff JSON" }))}</button>
        <button class="secondary" data-command="openQuestions">${escapeHtml(i18n.text({ en: "Export pending questions", zh: "导出待确认问题" }))}</button>
        <button class="secondary" data-command="openSettings">${escapeHtml(i18n.text({ en: "Open workbench settings", zh: "打开工作台设置" }))}</button>
        ${canAdvance ? `<button data-command="advanceStage">${escapeHtml(i18n.text({ en: `Advance to ${i18n.draftStage(view.panels.requirementWorkbench.transitionCheck.nextStage ?? "review")}`, zh: `推进到 ${i18n.draftStage(view.panels.requirementWorkbench.transitionCheck.nextStage ?? "review")}` }))}</button>` : ""}
      </div>
    </section>
    <section class="panel">
      <h2>${escapeHtml(i18n.text({ en: "Submission Evaluator", zh: "提交评估器" }))}</h2>
      <ul>${submissionItems || `<li>${escapeHtml(i18n.text({ en: "There are no pending edits to evaluate.", zh: "当前没有待评估编辑。" }))}</li>`}</ul>
    </section>
    <section class="panel">
      <h2>${escapeHtml(i18n.text({ en: "Delivery Handoff", zh: "交付交接" }))}</h2>
      <ul>${deliveryItems || `<li>${escapeHtml(i18n.text({ en: "There is no delivery handoff information yet.", zh: "当前没有交付交接信息。" }))}</li>`}</ul>
      ${renderReviewHistoryTrail(renderModel.submitReviewHistory, context.locale)}
    </section>
    <section class="panel">
      ${renderGitDeliveryPanel(context, renderModel, hasGitPlan, hasPrDraft, context.locale)}
    </section>
    <section class="panel">
      <h2>${escapeHtml(i18n.text({ en: "Next Actions", zh: "下一步" }))}</h2>
      <ul>${nextActions || `<li>${escapeHtml(i18n.text({ en: "There are no suggested actions right now.", zh: "当前没有建议动作。" }))}</li>`}</ul>
    </section>
    <section class="panel">
      <h2>${escapeHtml(i18n.text({ en: "Pending Questions", zh: "待确认问题" }))}</h2>
      <ul>${questionItems || `<li>${escapeHtml(i18n.text({ en: "There are no pending questions.", zh: "当前没有待确认问题。" }))}</li>`}</ul>
    </section>
    <section class="panel">
      <div class="section-head">
        <div>
          <h2>${escapeHtml(i18n.text({ en: "Structured Diff", zh: "结构化 Diff" }))}</h2>
          <div class="muted">${escapeHtml(i18n.text({ en: `Showing ${renderModel.diffItems.length} / ${view.panels.structuredDiffPreview.items.length} item(s)`, zh: `显示 ${renderModel.diffItems.length} / ${view.panels.structuredDiffPreview.items.length} 项` }))}</div>
        </div>
        ${diffControls}
      </div>
      ${diffReviewCards ? `<div class="review-grid">${diffReviewCards}</div>` : `<ul><li>${escapeHtml(i18n.text({ en: "There are no diffs right now.", zh: "当前没有差异。" }))}</li></ul>`}
    </section>
    <section class="panel">
      <div class="section-head">
        <div>
          <h2>${escapeHtml(i18n.text({ en: "Feedback Inbox", zh: "反馈收件箱" }))}</h2>
          <div class="muted">${escapeHtml(i18n.text({ en: `Showing ${renderModel.feedbackItems.length} / ${(view.panels.feedbackInbox.feedbackReport?.blockingItems ?? []).length} item(s)`, zh: `显示 ${renderModel.feedbackItems.length} / ${(view.panels.feedbackInbox.feedbackReport?.blockingItems ?? []).length} 项` }))}</div>
        </div>
        ${feedbackControls}
      </div>
      ${feedbackReviewCards ? `<div class="review-grid">${feedbackReviewCards}</div>` : `<ul><li>${escapeHtml(i18n.text({ en: "There are no blockers in the feedback artifact right now.", zh: "当前没有 feedback artifact 阻塞项。" }))}</li></ul>`}
      <h3>${escapeHtml(i18n.text({ en: "Structured Layer Blockers", zh: "结构层阻塞问题" }))}</h3>
      <ul>${openIssueList || `<li>${escapeHtml(i18n.text({ en: "There are no structured-layer blockers right now.", zh: "当前没有结构层阻塞项。" }))}</li>`}</ul>
    </section>
    <section class="panel">
      <div class="section-head">
        <div>
          <h2>${escapeHtml(i18n.text({ en: "Decision Panel", zh: "决策面板" }))}</h2>
          <div class="muted">${escapeHtml(i18n.text({ en: `Showing ${renderModel.decisionItems.length} / ${(view.panels.decisionPanel.decisionRecord?.pendingDecisions ?? []).length} item(s)`, zh: `显示 ${renderModel.decisionItems.length} / ${(view.panels.decisionPanel.decisionRecord?.pendingDecisions ?? []).length} 项` }))}</div>
        </div>
        ${decisionControls}
      </div>
      ${decisionReviewCards ? `<div class="review-grid">${decisionReviewCards}</div>` : `<ul><li>${escapeHtml(i18n.text({ en: "There are no pending decisions in the decision artifact right now.", zh: "当前没有 decision artifact 待决策项。" }))}</li></ul>`}
      <h3>${escapeHtml(i18n.text({ en: "Unresolved Structured Decisions", zh: "结构层未决决策" }))}</h3>
      <ul>${unresolvedDecisionList || `<li>${escapeHtml(i18n.text({ en: "There are no unresolved structured decisions right now.", zh: "当前没有结构层未决决策。" }))}</li>`}</ul>
    </section>
    <section class="panel">
      <div class="section-head">
        <div>
          <h2>${escapeHtml(i18n.text({ en: "Review History", zh: "审查历史" }))}</h2>
          <div class="muted">${escapeHtml(i18n.text({ en: `${renderModel.recentReviewEntries.length} recent action(s)`, zh: `最近 ${renderModel.recentReviewEntries.length} 条动作` }))}</div>
        </div>
      </div>
      <ul>${recentHistoryItems || `<li>${escapeHtml(i18n.text({ en: "There is no review history yet.", zh: "当前还没有审查历史。" }))}</li>`}</ul>
    </section>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.querySelectorAll('[data-command]').forEach((element) => {
      const eventName = element.tagName === 'SELECT' ? 'change' : 'click';
      element.addEventListener(eventName, () => {
        const payload = { ...element.dataset };
        if (element instanceof HTMLSelectElement) {
          payload.value = element.value;
        }
        if (payload.command) {
          vscode.postMessage(payload);
        }
      });
    });
    document.getElementById('refresh')?.addEventListener('click', () => vscode.postMessage({ command: 'refresh' }));
  </script>
</body>
</html>`;
}

function renderReviewControls(filterControl: string, sortControl: string): string {
  return `<div class="control-row">${filterControl}${sortControl}</div>`;
}

function renderPreferenceSelect<T extends string>(
  label: string,
  preferenceKey: ReviewPreferenceKey,
  currentValue: T,
  options: ReadonlyArray<ReviewSelectOption<T>>,
  locale?: string,
): string {
  const i18n = createI18n(locale);
  const items = options
    .map((option) => `<option value="${escapeHtml(option.value)}" ${option.value === currentValue ? "selected" : ""}>${escapeHtml(localizeReviewOptionLabel(preferenceKey, option.value, option.label, i18n.locale))}</option>`)
    .join("");

  return [
    '<label class="control">',
    `<span>${escapeHtml(label)}</span>`,
    `<select data-command="setReviewPreference" data-preference-key="${escapeHtml(preferenceKey)}">${items}</select>`,
    "</label>",
  ].join("");
}

function localizeReviewOptionLabel(
  preferenceKey: ReviewPreferenceKey,
  value: string,
  fallback: string,
  locale?: string,
): string {
  const i18n = createI18n(locale);
  switch (preferenceKey) {
    case "diffFilter":
      switch (value) {
        case "all":
          return i18n.text({ en: "All", zh: "全部" });
        case "requires-confirmation":
          return i18n.text({ en: "Needs confirmation", zh: "需确认" });
        case "high-risk":
          return i18n.text({ en: "High risk", zh: "高风险" });
        case "low-risk":
          return i18n.text({ en: "Low risk", zh: "低风险" });
        default:
          return fallback;
      }
    case "diffSort":
      switch (value) {
        case "risk-desc":
          return i18n.text({ en: "By risk", zh: "按风险" });
        case "section":
          return i18n.text({ en: "By section", zh: "按分区" });
        case "recent":
          return i18n.text({ en: "By recent review", zh: "按最近审查" });
        default:
          return fallback;
      }
    case "decisionFilter":
      switch (value) {
        case "all":
          return i18n.text({ en: "All", zh: "全部" });
        case "recommended":
          return i18n.text({ en: "Recommended", zh: "有推荐" });
        case "has-history":
          return i18n.text({ en: "Has history", zh: "有历史" });
        default:
          return fallback;
      }
    case "decisionSort":
      switch (value) {
        case "recommended-first":
          return i18n.text({ en: "Recommended first", zh: "推荐优先" });
        case "title":
          return i18n.text({ en: "By title", zh: "按标题" });
        case "recent":
          return i18n.text({ en: "By recent review", zh: "按最近审查" });
        default:
          return fallback;
      }
    case "feedbackFilter":
      switch (value) {
        case "all":
          return i18n.text({ en: "All", zh: "全部" });
        case "active":
          return i18n.text({ en: "Active", zh: "未解决" });
        case "resolved":
          return i18n.text({ en: "Resolved", zh: "已解决" });
        case "has-history":
          return i18n.text({ en: "Has history", zh: "有历史" });
        default:
          return fallback;
      }
    case "feedbackSort":
      switch (value) {
        case "status":
          return i18n.text({ en: "Status first", zh: "状态优先" });
        case "title":
          return i18n.text({ en: "By title", zh: "按标题" });
        case "recent":
          return i18n.text({ en: "By recent review", zh: "按最近审查" });
        default:
          return fallback;
      }
    default:
      return fallback;
  }
}

function renderGitDeliveryPanel(
  context: LoadedWorkbenchContext,
  renderModel: WorkbenchRenderModel,
  hasGitPlan: boolean,
  hasPrDraft: boolean,
  locale?: string,
): string {
  const i18n = createI18n(locale);
  const snapshot = context.gitDeliverySnapshot;
  const gitButtons = [
    renderActionButton(i18n.text({ en: "Generate Git plan", zh: "生成 Git 计划" }), "prepareGitDelivery", {}, "secondary"),
    hasGitPlan ? renderActionButton(i18n.text({ en: "Open Git plan", zh: "打开 Git 计划" }), "openGitPlan", {}, "ghost") : "",
    hasPrDraft ? renderActionButton(i18n.text({ en: "Open PR draft", zh: "打开 PR 草稿" }), "openPrDraft", {}, "ghost") : "",
  ].join("");
  const stageItems = snapshot.deliveryPlan.stages
    .slice(0, 5)
    .map((stage) => `<li><strong>${escapeHtml(stage.name)}</strong>: ${escapeHtml(stage.description)}</li>`)
    .join("");
  const commandItems = snapshot.gitCommands
    .slice(0, 6)
    .map((command) => `<li class="mono">${escapeHtml(command)}</li>`)
    .join("");
  const failureItems = snapshot.deliveryPlan.failureReport.possibleFailurePoints
    .slice(0, 4)
    .map((point) => `<li>${escapeHtml(point)}</li>`)
    .join("");

  return [
    '<div class="section-head">',
    '<div>',
    `<h2>${escapeHtml(i18n.text({ en: "Git / PR Next Route", zh: "Git / PR 下一跳" }))}</h2>`,
    `<div class="muted">${escapeHtml(i18n.text({
      en: `Current branch ${snapshot.currentBranch ?? i18n.unknown} · target ${snapshot.codeTargetRef} · ${snapshot.repoDirty ? "workspace has uncommitted changes" : "workspace clean"}`,
      zh: `当前分支 ${snapshot.currentBranch ?? i18n.unknown} · 目标 ${snapshot.codeTargetRef} · ${snapshot.repoDirty ? "工作区有未提交变更" : "工作区干净"}`,
    }))}</div>`,
    '</div>',
    `<div class="button-row compact">${gitButtons}</div>`,
    '</div>',
    '<div class="subgrid">',
    `<div class="subpanel"><div class="kicker">${escapeHtml(i18n.text({ en: "Suggested Branches", zh: "建议分支" }))}</div><ul><li><strong>Intent</strong> <span class="mono">${escapeHtml(snapshot.suggestedIntentBranch)}</span></li><li><strong>Code</strong> <span class="mono">${escapeHtml(snapshot.suggestedCodeBranch)}</span></li><li><strong>${escapeHtml(i18n.text({ en: "PR Title", zh: "PR 标题" }))}</strong> ${escapeHtml(snapshot.pullRequestDraft.title)}</li></ul></div>`,
    `<div class="subpanel"><div class="kicker">${escapeHtml(i18n.text({ en: "Delivery Plan", zh: "交付计划" }))}</div><ul>${stageItems || `<li>${escapeHtml(i18n.text({ en: "There are no delivery stages right now.", zh: "当前没有交付阶段。" }))}</li>`}</ul></div>`,
    `<div class="subpanel"><div class="kicker">${escapeHtml(i18n.text({ en: "Suggested Commands", zh: "建议命令" }))}</div><ul>${commandItems || `<li>${escapeHtml(i18n.text({ en: "There are no suggested commands right now.", zh: "当前没有建议命令。" }))}</li>`}</ul></div>`,
    `<div class="subpanel"><div class="kicker">${escapeHtml(i18n.text({ en: "Failure Watchpoints", zh: "失败关注点" }))}</div><ul>${failureItems || `<li>${escapeHtml(i18n.text({ en: "There are no failure watchpoints right now.", zh: "当前没有失败关注点。" }))}</li>`}</ul></div>`,
    '</div>',
    renderReviewHistoryTrail(renderModel.gitDeliveryHistory, locale),
  ].join("");
}

function renderDiffReviewCard(entry: ReviewedDiffItem, locale?: string): string {
  const i18n = createI18n(locale);
  const { item, history, pendingEdit } = entry;
  const itemReference = buildIntentItemReference(item.section as IntentDiffSection, item.itemId);
  const heading = pendingEdit?.title && pendingEdit.title !== item.itemId ? pendingEdit.title : itemReference;
  const changeList = item.changes.slice(0, 4).map((change) => `<li>${escapeHtml(formatDiffChangeText(change, item, locale))}</li>`).join("");
  const applyLabel = item.requiresConfirmation
    ? i18n.text({ en: "Confirm and apply", zh: "确认并应用" })
    : i18n.text({ en: "Apply directly", zh: "直接应用" });

  return [
    '<article class="review-card">',
    `<div class="kicker">${escapeHtml(formatDiffSectionLabel(item.section as IntentDiffSection, locale))}</div>`,
    `<h3>${escapeHtml(heading)}</h3>`,
    `${heading !== itemReference ? `<div class="muted mono">${escapeHtml(itemReference)}</div>` : ""}`,
    `<div class="review-meta"><span class="risk risk-${escapeHtml(item.risk)}">${escapeHtml(i18n.risk(item.risk))}</span><span class="muted">${escapeHtml(i18n.diffAction(item.action))}</span>${item.requiresConfirmation ? `<span class="muted">${escapeHtml(i18n.text({ en: "Needs confirmation", zh: "需要确认" }))}</span>` : `<span class="muted">${escapeHtml(i18n.text({ en: "Low risk", zh: "低风险" }))}</span>`}${renderReviewHistoryMeta(history, locale)}</div>`,
    `<div class="review-body">${escapeHtml(pendingEdit?.summary ?? formatDiffChangeText(item.changes[0], item, locale))}</div>`,
    `<ul class="detail-list">${changeList || `<li>${escapeHtml(i18n.text({ en: "There is no field-level change summary right now.", zh: "当前没有字段级变化摘要。" }))}</li>`}</ul>`,
    renderReviewHistoryTrail(history, locale),
    `<div class="button-row compact">${renderActionButton(applyLabel, "applyDiffItem", { section: String(item.section), itemId: item.itemId, action: item.action })}</div>`,
    '</article>',
  ].join("");
}

function renderDecisionReviewCard(entry: ReviewedDecisionItem, locale?: string): string {
  const i18n = createI18n(locale);
  const { item, history } = entry;
  const options = item.options.map((option) =>
    renderActionButton(option.label, "confirmDecision", { decisionId: item.id, optionId: option.optionId }, option.recommended ? "secondary" : "ghost")
  ).join("");
  const recommended = item.options.find((option) => option.optionId === item.recommendedOptionId || option.recommended);

  return [
    '<article class="review-card">',
    `<h3>${escapeHtml(item.title)}</h3>`,
    `<div class="review-meta"><span class="risk risk-medium">${escapeHtml(i18n.text({ en: "decision", zh: "决策" }))}</span><span class="muted">${escapeHtml(i18n.recordStatus(item.status))}</span>${recommended ? `<span class="muted">${escapeHtml(i18n.text({ en: `Recommended: ${recommended.label}`, zh: `推荐: ${recommended.label}` }))}</span>` : ""}${renderReviewHistoryMeta(history, locale)}</div>`,
    `<div class="review-body">${escapeHtml(item.context)}</div>`,
    item.options.length > 0
      ? `<ul class="detail-list">${item.options.map((option) => `<li><strong>${escapeHtml(option.label)}</strong>${option.description ? `: ${escapeHtml(option.description)}` : ""}</li>`).join("")}</ul>`
      : `<ul class="detail-list"><li>${escapeHtml(i18n.text({ en: "There are no candidate options right now.", zh: "当前没有候选方案。" }))}</li></ul>`,
    renderReviewHistoryTrail(history, locale),
    `<div class="button-row compact">${options}</div>`,
    '</article>',
  ].join("");
}

function renderFeedbackReviewCard(entry: ReviewedFeedbackItem, locale?: string): string {
  const i18n = createI18n(locale);
  const { item, history } = entry;

  return [
    '<article class="review-card">',
    `<h3>${escapeHtml(item.title)}</h3>`,
    `<div class="review-meta"><span class="risk risk-high">${escapeHtml(i18n.text({ en: "feedback", zh: "反馈" }))}</span><span class="muted">${escapeHtml(i18n.recordStatus(item.status))}</span>${item.suggestedRoute ? `<span class="muted">${escapeHtml(i18n.routeHint(item.suggestedRoute) ?? item.suggestedRoute)}</span>` : ""}${renderReviewHistoryMeta(history, locale)}</div>`,
    `<div class="review-body">${escapeHtml(item.reason)}</div>`,
    `<ul class="detail-list">${(item.suggestedAlternatives ?? []).slice(0, 3).map((alternative) => `<li>${escapeHtml(alternative)}</li>`).join("") || `<li>${escapeHtml(i18n.text({ en: "There are no suggested alternatives right now.", zh: "当前没有替代建议。" }))}</li>`}</ul>`,
    renderReviewHistoryTrail(history, locale),
    `<div class="button-row compact">${renderActionButton(i18n.text({ en: "Mark handled", zh: "标记已处理" }), "resolveFeedbackItem", { itemId: item.id })}${renderActionButton(i18n.text({ en: "Re-open", zh: "重新打开" }), "reopenFeedbackItem", { itemId: item.id }, "ghost")}</div>`,
    '</article>',
  ].join("");
}

function renderReviewHistoryMeta(history: ReviewHistorySnapshot, locale?: string): string {
  const i18n = createI18n(locale);
  return history.latestReviewedAt
    ? `<span class="muted">${escapeHtml(i18n.text({ en: `Last reviewed ${formatTimestamp(history.latestReviewedAt, locale)}`, zh: `最近审查 ${formatTimestamp(history.latestReviewedAt, locale)}` }))}</span>`
    : `<span class="muted">${escapeHtml(i18n.text({ en: "No review history yet", zh: "尚无审查历史" }))}</span>`;
}

function renderReviewHistoryTrail(history: ReviewHistorySnapshot, locale?: string): string {
  const i18n = createI18n(locale);
  if (history.recentHistory.length === 0) {
    return `<div class="history-panel empty-state">${escapeHtml(i18n.text({ en: "No review history yet.", zh: "尚无审查历史。" }))}</div>`;
  }

  return [
    '<div class="history-panel">',
    `<div class="kicker">${escapeHtml(i18n.text({ en: "Recent Actions", zh: "最近动作" }))}</div>`,
    `<ul class="detail-list">${history.recentHistory.map((entry) => renderReviewHistoryEntry(entry, locale)).join("")}</ul>`,
    '</div>',
  ].join("");
}

function renderReviewHistoryEntry(entry: ReviewHistoryEntry, locale?: string): string {
  return `<li><strong>${escapeHtml(formatHistoryEntity(entry, locale))}</strong> · ${escapeHtml(formatReviewAction(entry.action, locale))} · ${escapeHtml(entry.summary)} <span class="muted">${escapeHtml(formatTimestamp(entry.timestamp, locale))}</span></li>`;
}

function formatDiffSectionLabel(section: IntentDiffSection, locale?: string): string {
  const i18n = createI18n(locale);
  switch (section) {
    case "goals":
      return i18n.text({ en: "Goals", zh: "项目目标" });
    case "domainObjects":
      return i18n.text({ en: "Domain Objects", zh: "领域对象" });
    case "invariants":
      return i18n.text({ en: "Invariants", zh: "关键不变量" });
    case "behaviors":
      return i18n.text({ en: "Behaviors", zh: "关键行为" });
    case "constraints":
      return i18n.text({ en: "Constraints", zh: "工程约束" });
    case "interfaces":
      return i18n.text({ en: "Interfaces", zh: "外部接口" });
    case "acceptance":
      return i18n.text({ en: "Acceptance", zh: "验收标准" });
    case "decisions":
      return i18n.text({ en: "Decisions", zh: "关键决策" });
    case "openIssues":
      return i18n.text({ en: "Open Issues", zh: "待确认问题" });
    default:
      return section;
  }
}

function formatDiffChangeText(change: IntentIrFieldChange | undefined, item: IntentIrItemDiff, locale?: string): string {
  const i18n = createI18n(locale);
  if (!change) {
    return i18n.text({ en: "There is a diff between the readable document and the structured layer.", zh: "可读文档与结构层之间存在差异。" });
  }

  const fieldLabel = formatDiffFieldLabel(change.path, item, locale);
  const preview = formatDiffValueTransition(change.currentValue, change.proposedValue, locale);
  if (preview) {
    return `${fieldLabel}: ${preview}`;
  }

  if (change.currentValue === undefined) {
    return i18n.text({ en: `Added ${fieldLabel}`, zh: `新增${fieldLabel}` });
  }

  if (change.proposedValue === undefined) {
    return i18n.text({ en: `Removed ${fieldLabel}`, zh: `移除${fieldLabel}` });
  }

  return i18n.text({ en: `${fieldLabel} changed`, zh: `${fieldLabel}已更新` });
}

function formatDiffFieldLabel(path: string, item: IntentIrItemDiff, locale?: string): string {
  const i18n = createI18n(locale);
  const itemReference = buildIntentItemReference(item.section as IntentDiffSection, item.itemId);
  const normalizedPath = collapseRepeatedSectionPrefix(path);
  const fieldPath = normalizedPath.startsWith(`${itemReference}.`)
    ? normalizedPath.slice(itemReference.length + 1)
    : "";
  const topLevelField = fieldPath.split(".")[0];

  switch (topLevelField) {
    case "title":
      return i18n.text({ en: "Title", zh: "标题" });
    case "name":
      return i18n.text({ en: "Name", zh: "名称" });
    case "description":
      return i18n.text({ en: "Description", zh: "描述" });
    case "method":
      return i18n.text({ en: "Method", zh: "验证方法" });
    case "expectedResult":
      return i18n.text({ en: "Expected result", zh: "预期结果" });
    case "linkedItems":
      return i18n.text({ en: "Linked items", zh: "关联条目" });
    case "status":
      return i18n.text({ en: "Status", zh: "状态" });
    case "confirmation":
      return i18n.text({ en: "Confirmation", zh: "确认状态" });
    case "flow":
      return i18n.text({ en: "Flow", zh: "流程" });
    case "failureMode":
      return i18n.text({ en: "Failure mode", zh: "失败模式" });
    case "rollback":
      return i18n.text({ en: "Rollback", zh: "回滚策略" });
    case "inputs":
      return i18n.text({ en: "Inputs", zh: "输入" });
    case "outputs":
      return i18n.text({ en: "Outputs", zh: "输出" });
    case "decision":
      return i18n.text({ en: "Decision", zh: "决策结论" });
    case "context":
      return i18n.text({ en: "Context", zh: "上下文" });
    case "tradeoffs":
      return i18n.text({ en: "Tradeoffs", zh: "权衡项" });
    case "verification":
      return i18n.text({ en: "Verification", zh: "验证项" });
    case "priority":
      return i18n.text({ en: "Priority", zh: "优先级" });
    case "threshold":
      return i18n.text({ en: "Threshold", zh: "阈值" });
    case "metric":
      return i18n.text({ en: "Metric", zh: "指标" });
    case "attributes":
      return i18n.text({ en: "Attributes", zh: "属性" });
    case "lifecycle":
      return i18n.text({ en: "Lifecycle", zh: "生命周期" });
    case "successCriteria":
      return i18n.text({ en: "Success criteria", zh: "成功标准" });
    default:
      return fieldPath || i18n.text({ en: "Item content", zh: "条目内容" });
  }
}

function formatDiffValueTransition(currentValue: unknown, proposedValue: unknown, locale?: string): string | undefined {
  const i18n = createI18n(locale);
  const currentPreview = formatDiffValuePreview(currentValue, locale);
  const proposedPreview = formatDiffValuePreview(proposedValue, locale);

  if (currentPreview && proposedPreview) {
    return `${currentPreview} -> ${proposedPreview}`;
  }

  if (currentValue === undefined && proposedPreview) {
    return i18n.text({ en: `set to ${proposedPreview}`, zh: `设为 ${proposedPreview}` });
  }

  if (proposedValue === undefined && currentPreview) {
    return i18n.text({ en: `removed ${currentPreview}`, zh: `移除 ${currentPreview}` });
  }

  return undefined;
}

function formatDiffValuePreview(value: unknown, locale?: string): string | undefined {
  const i18n = createI18n(locale);
  if (typeof value === "string") {
    return truncateDiffPreview(JSON.stringify(value.trim().replace(/\s+/g, " ")));
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (Array.isArray(value) && value.length > 0 && value.every((entry) => typeof entry === "string")) {
    const preview = JSON.stringify(value);
    return preview.length <= 72 ? preview : `${value.length}${i18n.text({ en: " item(s)", zh: " 项" })}`;
  }

  return undefined;
}

function truncateDiffPreview(value: string, maxLength = 72): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength - 3)}...`;
}

function collapseRepeatedSectionPrefix(path: string): string {
  const segments = path.split(".");
  if (segments.length >= 2 && segments[0] === segments[1]) {
    return [segments[0], ...segments.slice(2)].join(".");
  }
  return path;
}

function formatHistoryEntity(entry: ReviewHistoryEntry, locale?: string): string {
  const i18n = createI18n(locale);
  switch (entry.entityKind) {
    case "diff":
      return i18n.text({ en: `diff:${entry.entityId}`, zh: `diff:${entry.entityId}` });
    case "decision":
      return i18n.text({ en: `decision:${entry.entityId}`, zh: `decision:${entry.entityId}` });
    case "feedback":
      return i18n.text({ en: `feedback:${entry.entityId}`, zh: `feedback:${entry.entityId}` });
    default:
      return i18n.text({ en: `delivery:${entry.entityId}`, zh: `delivery:${entry.entityId}` });
  }
}

function formatReviewAction(action: string, locale?: string): string {
  const i18n = createI18n(locale);
  switch (action) {
    case "submit-review":
      return i18n.text({ en: "submit review", zh: "提交审查" });
    case "prepare-git-delivery":
      return i18n.text({ en: "prepare Git delivery", zh: "准备 Git 交付" });
    case "applied":
      return i18n.text({ en: "applied", zh: "已应用" });
    case "applied-recommended":
      return i18n.text({ en: "applied recommended", zh: "已应用推荐项" });
    case "confirmed":
      return i18n.text({ en: "confirmed", zh: "已确认" });
    case "resolved":
      return i18n.text({ en: "resolved", zh: "已处理" });
    case "resolved-bulk":
      return i18n.text({ en: "bulk resolved", zh: "批量处理" });
    case "reopened":
      return i18n.text({ en: "re-opened", zh: "已重新打开" });
    default:
      return action;
  }
}

function setReviewPreference(
  preferences: ReviewPreferences,
  preferenceKey: string,
  value: string,
): ReviewPreferences | undefined {
  switch (preferenceKey) {
    case "diffFilter":
      return DIFF_FILTER_OPTIONS.some((option) => option.value === value)
        ? { ...preferences, diffFilter: value as DiffReviewFilter }
        : undefined;
    case "diffSort":
      return DIFF_SORT_OPTIONS.some((option) => option.value === value)
        ? { ...preferences, diffSort: value as DiffReviewSort }
        : undefined;
    case "decisionFilter":
      return DECISION_FILTER_OPTIONS.some((option) => option.value === value)
        ? { ...preferences, decisionFilter: value as DecisionReviewFilter }
        : undefined;
    case "decisionSort":
      return DECISION_SORT_OPTIONS.some((option) => option.value === value)
        ? { ...preferences, decisionSort: value as DecisionReviewSort }
        : undefined;
    case "feedbackFilter":
      return FEEDBACK_FILTER_OPTIONS.some((option) => option.value === value)
        ? { ...preferences, feedbackFilter: value as FeedbackReviewFilter }
        : undefined;
    case "feedbackSort":
      return FEEDBACK_SORT_OPTIONS.some((option) => option.value === value)
        ? { ...preferences, feedbackSort: value as FeedbackReviewSort }
        : undefined;
    default:
      return undefined;
  }
}

function isIntentDiffSection(value: string): value is IntentDiffSection {
  return INTENT_DIFF_SECTIONS.includes(value as IntentDiffSection);
}

function isDiffAction(value: string): value is IntentIrItemDiff["action"] {
  return DIFF_ACTIONS.includes(value as IntentIrItemDiff["action"]);
}

function formatRootSource(source: WorkspaceRootSource, locale?: string): string {
  const i18n = createI18n(locale);
  switch (source) {
    case "workspace":
      return i18n.text({ en: "Workspace", zh: "工作区" });
    case "active-editor":
      return i18n.text({ en: "Active editor inference", zh: "活动文件推断" });
    default:
      return i18n.text({ en: "Extension development root", zh: "扩展开发根目录" });
  }
}

function formatTimestamp(timestamp: string, locale?: string): string {
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) {
    return timestamp;
  }

  return parsed.toLocaleString(locale || undefined, { hour12: false });
}

function renderActionButton(
  label: string,
  command: string,
  data: Record<string, string>,
  className?: string,
): string {
  return `<button ${className ? `class="${escapeHtml(className)}"` : ""} ${Object.entries({ command, ...data })
    .map(([key, value]) => `data-${key.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`)}="${escapeHtml(value)}"`)
    .join(" ")}>${escapeHtml(label)}</button>`;
}

function renderErrorHtml(webview: vscode.Webview, message: string, locale?: string): string {
  const i18n = createI18n(locale);
  const nonce = createNonce();
  return `<!DOCTYPE html>
<html lang="${i18n.htmlLang}">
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
    <h2>${escapeHtml(i18n.text({ en: "SpecStudio Workbench could not render", zh: "SpecStudio Workbench 无法渲染" }))}</h2>
    <p>${escapeHtml(message)}</p>
    <div class="row">
      <button id="refresh">${escapeHtml(i18n.text({ en: "Retry", zh: "重试" }))}</button>
      <button id="open-folder" class="secondary">${escapeHtml(i18n.text({ en: "Open Folder", zh: "打开文件夹" }))}</button>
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

function formatSubmissionMode(mode: string, locale?: string): string {
  return createI18n(locale).submissionMode(mode);
}

function formatSubmissionStatus(status: string, locale?: string): string {
  return createI18n(locale).submissionStatus(status);
}

function formatDeliveryStatus(status: string, locale?: string): string {
  return createI18n(locale).deliveryStatus(status);
}

function formatDeliveryRoute(route: string, locale?: string): string {
  return createI18n(locale).deliveryRoute(route);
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