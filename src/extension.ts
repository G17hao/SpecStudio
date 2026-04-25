import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import * as vscode from "vscode";
import { FeedbackBlockingItem, PendingDecisionRecord } from "./artifacts/model";
import { createI18n } from "./i18n";
import {
  DEFAULT_LLM_PROVIDER_ID,
  getLlmProviderConfigKey,
  getLlmProviderDefinition,
  getLlmProviderSecretKey,
  getLlmProviderSectionLabel,
  getLlmProviderSettingKey,
  isLlmProviderId,
  LLM_PROVIDER_DEFINITIONS,
  LLM_PROVIDER_SECTION_ORDER,
  type LlmProviderDefinition,
  type LlmProviderFieldDefinition,
  type LlmProviderFieldInputType,
  type LlmProviderFieldSection,
  type LlmProviderFieldValueType,
  type LlmProviderId,
} from "./llmProviders";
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

interface LlmProviderFieldOptionState {
  value: string;
  label: string;
}

interface LlmProviderFieldState {
  key: string;
  section: LlmProviderFieldSection;
  sectionLabel: string;
  inputType: LlmProviderFieldInputType;
  valueType: LlmProviderFieldValueType;
  label: string;
  description?: string;
  placeholder?: string;
  options?: LlmProviderFieldOptionState[];
  value: string;
  checked: boolean;
  minimum?: number;
  maximum?: number;
  step?: number;
  rows?: number;
}

interface LlmProviderState {
  id: LlmProviderId;
  label: string;
  description: string;
  fields: LlmProviderFieldState[];
  supportsApiKey: boolean;
  apiKeyLabel: string;
  apiKeyPlaceholder: string;
  apiKeyConfigured: boolean;
  isActive: boolean;
}

interface LlmSettingsSnapshot {
  activeProvider: LlmProviderId;
  providers: LlmProviderState[];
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
  const provider = new SpecStudioWorkbenchViewProvider(context);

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
    vscode.commands.registerCommand("specstudio.llmSettings.open", () => provider.openLlmSettingsPanel()),
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("specstudio.workbench") || event.affectsConfiguration("specstudio.llm")) {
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
  private llmSettingsPanel?: vscode.WebviewPanel;
  private currentContext?: LoadedWorkbenchContext;
  private transientStageOverride?: DraftStage;
  private reviewPreferences: ReviewPreferences = { ...DEFAULT_REVIEW_PREFERENCES };

  constructor(private readonly extensionContext: vscode.ExtensionContext) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void | Thenable<void> {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionContext.extensionUri],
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
      const context = await this.loadWorkbenchContext();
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
      case "openLlmSettings":
        await vscode.commands.executeCommand("workbench.action.openSettings", "specstudio.llm");
        return;
      case "openLlmSettingsPanel":
        await this.openLlmSettingsPanel();
        return;
      case "setReviewPreference":
        await this.updateReviewPreference(message as { preferenceKey?: string; value?: string });
        return;
      case "setActiveLlmProvider":
        await this.updateActiveLlmProvider(message as { value?: string });
        return;
      case "saveLlmProviderConfig":
        await this.saveLlmProviderConfig(message as { providerId?: string; values?: Record<string, string> });
        return;
      case "saveLlmProviderSecret":
        await this.saveLlmProviderSecret(message as { providerId?: string; secret?: string });
        return;
      case "clearLlmProviderSecret":
        await this.clearLlmProviderSecret(message as { providerId?: string });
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

  private async loadWorkbenchContext(): Promise<LoadedWorkbenchContext> {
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

    const extensionRoot = this.extensionContext.extensionUri.fsPath;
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

  private async loadLlmSettingsSnapshot(
    workspaceFolder: vscode.WorkspaceFolder | undefined,
    locale?: string,
  ): Promise<LlmSettingsSnapshot> {
    const i18n = createI18n(locale);
    const configuration = vscode.workspace.getConfiguration("specstudio.llm", workspaceFolder?.uri);
    const activeProvider = isLlmProviderId(configuration.get<string>("activeProvider"))
      ? (configuration.get<string>("activeProvider") as LlmProviderId)
      : DEFAULT_LLM_PROVIDER_ID;

    const providers = await Promise.all(LLM_PROVIDER_DEFINITIONS.map(async (provider) => {
      const providerConfig = configuration.get<Record<string, unknown>>(getLlmProviderConfigKey(provider.id)) ?? {};
      return {
        id: provider.id,
        label: i18n.text(provider.label),
        description: i18n.text(provider.description),
        fields: provider.fields.map((field) => {
        const rawValue = resolveLlmProviderFieldValue(configuration, provider.id, field, providerConfig);
        const formattedValue = formatLlmProviderFieldValue(field, rawValue);
        return {
          key: field.key,
          section: field.section,
          sectionLabel: i18n.text(getLlmProviderSectionLabel(field.section)),
          inputType: field.inputType,
          valueType: field.valueType,
          label: i18n.text(field.label),
          description: field.description ? i18n.text(field.description) : undefined,
          placeholder: field.placeholder ? i18n.text(field.placeholder) : undefined,
          options: field.options?.map((option) => ({
            value: option.value,
            label: i18n.text(option.label),
          })),
          value: formattedValue.value,
          checked: formattedValue.checked,
          minimum: field.minimum,
          maximum: field.maximum,
          step: field.step,
          rows: field.rows,
        };
        }),
        supportsApiKey: provider.supportsApiKey,
        apiKeyLabel: i18n.text(provider.apiKeyLabel ?? { en: "API Key", zh: "API Key" }),
        apiKeyPlaceholder: i18n.text(provider.apiKeyPlaceholder ?? { en: "Paste a new API key", zh: "粘贴新的 API Key" }),
        apiKeyConfigured: Boolean(await this.extensionContext.secrets.get(getLlmProviderSecretKey(provider.id))),
        isActive: provider.id === activeProvider,
      };
    }));

    return {
      activeProvider,
      providers,
    };
  }

  private async updateActiveLlmProvider(message: { value?: string }): Promise<void> {
    if (!isLlmProviderId(message.value)) {
      return;
    }

    const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
    const scope = this.getLlmConfigurationScope();
    const configuration = vscode.workspace.getConfiguration("specstudio.llm", scope.uri);
    await configuration.update("activeProvider", message.value, scope.target);
    void vscode.window.showInformationMessage(i18n.text({
      en: `Active LLM provider set to ${getLlmProviderDefinition(message.value).label.en}.`,
      zh: `已将当前 LLM 提供商切换为 ${i18n.text(getLlmProviderDefinition(message.value).label)}。`,
    }));
    await this.refreshLlmSettingsPanel();
  }

  private async saveLlmProviderConfig(message: { providerId?: string; values?: Record<string, string | boolean> }): Promise<void> {
    if (!isLlmProviderId(message.providerId) || !message.values || typeof message.values !== "object") {
      return;
    }

    const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
    const provider = getLlmProviderDefinition(message.providerId);
    const scope = this.getLlmConfigurationScope();
    const configuration = vscode.workspace.getConfiguration("specstudio.llm", scope.uri);

    const existingConfig = configuration.get<Record<string, unknown>>(getLlmProviderConfigKey(provider.id)) ?? {};
    const nextConfig = preserveUnknownLlmProviderConfigKeys(provider, existingConfig);
    const errors: string[] = [];

    for (const field of provider.fields) {
      const parsed = parseLlmProviderFieldInput(field, message.values[field.key], i18n);
      if (parsed.error) {
        errors.push(`${i18n.text(field.label)}: ${parsed.error}`);
        continue;
      }

      if (parsed.value !== undefined) {
        nextConfig[field.key] = parsed.value;
      }
    }

    if (errors.length > 0) {
      void vscode.window.showWarningMessage(errors.slice(0, 3).join("\n"));
      return;
    }

    await configuration.update(
      getLlmProviderConfigKey(provider.id),
      Object.keys(nextConfig).length > 0 ? nextConfig : undefined,
      scope.target,
    );

    void vscode.window.showInformationMessage(i18n.text({
      en: `Saved ${i18n.text(provider.label)} provider settings.`,
      zh: `已保存 ${i18n.text(provider.label)} 提供商设置。`,
    }));
    await this.refreshLlmSettingsPanel();
  }

  private async saveLlmProviderSecret(message: { providerId?: string; secret?: string }): Promise<void> {
    if (!isLlmProviderId(message.providerId)) {
      return;
    }

    const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
    const secret = typeof message.secret === "string" ? message.secret.trim() : "";
    if (!secret) {
      void vscode.window.showWarningMessage(i18n.text({
        en: "Paste a non-empty API key before saving it.",
        zh: "请先粘贴非空 API Key，再执行保存。",
      }));
      return;
    }

    const provider = getLlmProviderDefinition(message.providerId);
    await this.extensionContext.secrets.store(getLlmProviderSecretKey(message.providerId), secret);
    void vscode.window.showInformationMessage(i18n.text({
      en: `Stored the ${i18n.text(provider.label)} API key in VS Code Secret Storage.`,
      zh: `已将 ${i18n.text(provider.label)} API Key 保存到 VS Code Secret Storage。`,
    }));
    await this.refreshLlmSettingsPanel();
  }

  private async clearLlmProviderSecret(message: { providerId?: string }): Promise<void> {
    if (!isLlmProviderId(message.providerId)) {
      return;
    }

    const i18n = createI18n(this.currentContext?.locale ?? vscode.env.language);
    const provider = getLlmProviderDefinition(message.providerId);
    await this.extensionContext.secrets.delete(getLlmProviderSecretKey(message.providerId));
    void vscode.window.showInformationMessage(i18n.text({
      en: `Cleared the stored ${i18n.text(provider.label)} API key.`,
      zh: `已清除已保存的 ${i18n.text(provider.label)} API Key。`,
    }));
    await this.refreshLlmSettingsPanel();
  }

  private getLlmConfigurationScope(): { uri?: vscode.Uri; target: vscode.ConfigurationTarget } {
    const workspaceFolder = this.currentContext?.workspaceFolder ?? vscode.workspace.workspaceFolders?.[0];
    return {
      uri: workspaceFolder?.uri,
      target: workspaceFolder ? vscode.ConfigurationTarget.WorkspaceFolder : vscode.ConfigurationTarget.Global,
    };
  }

  async openLlmSettingsPanel(): Promise<void> {
    const locale = this.currentContext?.locale ?? vscode.env.language;
    const i18n = createI18n(locale);
    const snapshot = await this.loadLlmSettingsSnapshot(this.currentContext?.workspaceFolder ?? vscode.workspace.workspaceFolders?.[0], locale);

    if (this.llmSettingsPanel) {
      this.llmSettingsPanel.title = i18n.text({ en: "SpecStudio LLM Providers", zh: "SpecStudio LLM 提供商设置" });
      this.llmSettingsPanel.reveal(vscode.ViewColumn.Beside, true);
      this.llmSettingsPanel.webview.html = renderLlmSettingsHtml(this.llmSettingsPanel.webview, snapshot, locale);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      "specstudio.llmSettings",
      i18n.text({ en: "SpecStudio LLM Providers", zh: "SpecStudio LLM 提供商设置" }),
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [this.extensionContext.extensionUri],
      },
    );

    panel.webview.onDidReceiveMessage((message) => {
      void this.handleMessage(message);
    });
    panel.onDidDispose(() => {
      if (this.llmSettingsPanel === panel) {
        this.llmSettingsPanel = undefined;
      }
    });

    this.llmSettingsPanel = panel;
    panel.webview.html = renderLlmSettingsHtml(panel.webview, snapshot, locale);
  }

  private async refreshLlmSettingsPanel(): Promise<void> {
    if (!this.llmSettingsPanel) {
      return;
    }

    const locale = this.currentContext?.locale ?? vscode.env.language;
    const i18n = createI18n(locale);
    const snapshot = await this.loadLlmSettingsSnapshot(this.currentContext?.workspaceFolder ?? vscode.workspace.workspaceFolders?.[0], locale);
    this.llmSettingsPanel.title = i18n.text({ en: "SpecStudio LLM Providers", zh: "SpecStudio LLM 提供商设置" });
    this.llmSettingsPanel.webview.html = renderLlmSettingsHtml(this.llmSettingsPanel.webview, snapshot, locale);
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

function resolveLlmProviderFieldValue(
  configuration: vscode.WorkspaceConfiguration,
  providerId: LlmProviderId,
  field: LlmProviderFieldDefinition,
  providerConfig: Record<string, unknown>,
): unknown {
  if (Object.prototype.hasOwnProperty.call(providerConfig, field.key)) {
    return providerConfig[field.key];
  }

  const legacyValue = configuration.get<unknown>(getLlmProviderSettingKey(providerId, field.key));
  if (legacyValue !== undefined) {
    return legacyValue;
  }

  return field.defaultValue;
}

function formatLlmProviderFieldValue(
  field: LlmProviderFieldDefinition,
  rawValue: unknown,
): { value: string; checked: boolean } {
  const value = rawValue ?? field.defaultValue;

  switch (field.valueType) {
    case "boolean": {
      const checked = typeof value === "boolean" ? value : value === "true";
      return {
        value: checked ? "true" : "false",
        checked,
      };
    }
    case "number":
    case "integer": {
      if (typeof value === "number") {
        return { value: String(value), checked: false };
      }
      if (typeof value === "string") {
        return { value, checked: false };
      }
      return { value: "", checked: false };
    }
    case "stringList": {
      if (Array.isArray(value)) {
        return {
          value: value.filter((item): item is string => typeof item === "string").join("\n"),
          checked: false,
        };
      }
      if (typeof value === "string") {
        return { value, checked: false };
      }
      return { value: "", checked: false };
    }
    case "json": {
      if (typeof value === "string") {
        return { value, checked: false };
      }
      if (value && typeof value === "object") {
        return { value: JSON.stringify(value, null, 2), checked: false };
      }
      return { value: "", checked: false };
    }
    case "string":
    default:
      return {
        value: typeof value === "string" ? value : "",
        checked: false,
      };
  }
}

function preserveUnknownLlmProviderConfigKeys(
  provider: LlmProviderDefinition,
  existingConfig: Record<string, unknown>,
): Record<string, unknown> {
  const knownKeys = new Set(provider.fields.map((field) => field.key));
  return Object.fromEntries(Object.entries(existingConfig).filter(([key]) => !knownKeys.has(key)));
}

function parseLlmProviderFieldInput(
  field: LlmProviderFieldDefinition,
  rawInput: string | boolean | undefined,
  i18n: ReturnType<typeof createI18n>,
): { value?: unknown; error?: string } {
  if (field.valueType === "boolean") {
    const checked = typeof rawInput === "boolean" ? rawInput : rawInput === "true";
    return { value: checked };
  }

  const normalizedValue = typeof rawInput === "string" ? rawInput.trim() : "";
  if (normalizedValue.length === 0) {
    return {};
  }

  switch (field.valueType) {
    case "string":
      return { value: normalizedValue };
    case "number":
      return parseNumericLlmProviderField(field, normalizedValue, false, i18n);
    case "integer":
      return parseNumericLlmProviderField(field, normalizedValue, true, i18n);
    case "stringList":
      return parseStringListLlmProviderField(normalizedValue, i18n);
    case "json":
      return parseJsonLlmProviderField(normalizedValue, i18n);
    default:
      return { value: normalizedValue };
  }
}

function parseNumericLlmProviderField(
  field: LlmProviderFieldDefinition,
  rawValue: string,
  integerOnly: boolean,
  i18n: ReturnType<typeof createI18n>,
): { value?: number; error?: string } {
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed)) {
    return {
      error: i18n.text({ en: "Enter a valid number.", zh: "请输入合法数字。" }),
    };
  }

  if (integerOnly && !Number.isInteger(parsed)) {
    return {
      error: i18n.text({ en: "Enter a whole number.", zh: "请输入整数。" }),
    };
  }

  if (field.minimum !== undefined && parsed < field.minimum) {
    return {
      error: i18n.text({ en: `Must be greater than or equal to ${field.minimum}.`, zh: `必须大于等于 ${field.minimum}。` }),
    };
  }

  if (field.maximum !== undefined && parsed > field.maximum) {
    return {
      error: i18n.text({ en: `Must be less than or equal to ${field.maximum}.`, zh: `必须小于等于 ${field.maximum}。` }),
    };
  }

  return { value: parsed };
}

function parseStringListLlmProviderField(
  rawValue: string,
  i18n: ReturnType<typeof createI18n>,
): { value?: string[]; error?: string } {
  if (rawValue.startsWith("[")) {
    try {
      const parsed = JSON.parse(rawValue) as unknown;
      if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
        return {
          error: i18n.text({ en: "Expected a JSON array of strings.", zh: "需要填写字符串数组形式的 JSON。" }),
        };
      }
      return { value: parsed };
    } catch {
      return {
        error: i18n.text({ en: "Invalid JSON array.", zh: "JSON 数组格式不合法。" }),
      };
    }
  }

  const lines = rawValue
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  return lines.length > 0 ? { value: lines } : {};
}

function parseJsonLlmProviderField(
  rawValue: string,
  i18n: ReturnType<typeof createI18n>,
): { value?: Record<string, unknown> | unknown[]; error?: string } {
  try {
    const parsed = JSON.parse(rawValue) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return {
        error: i18n.text({ en: "Expected a JSON object or array.", zh: "需要填写 JSON 对象或数组。" }),
      };
    }
    return {
      value: parsed as Record<string, unknown> | unknown[],
    };
  } catch {
    return {
      error: i18n.text({ en: "Invalid JSON.", zh: "JSON 格式不合法。" }),
    };
  }
}

function renderSharedWebviewStyles(): string {
  return `
    :root {
      --bg: var(--vscode-editor-background, #1e1e1e);
      --panel: var(--vscode-sideBar-background, var(--bg));
      --panel-strong: var(--vscode-editorWidget-background, var(--panel));
      --panel-soft: var(--vscode-sideBarSectionHeader-background, var(--panel-strong));
      --border: var(--vscode-panel-border, var(--vscode-widget-border, var(--vscode-contrastBorder, transparent)));
      --border-strong: var(--vscode-widget-border, var(--vscode-panel-border, var(--vscode-contrastBorder, transparent)));
      --text: var(--vscode-editor-foreground, #cccccc);
      --muted: var(--vscode-descriptionForeground, var(--text));
      --accent: var(--vscode-button-background, #0e639c);
      --accent-hover: var(--vscode-button-hoverBackground, var(--accent));
      --accent-fg: var(--vscode-button-foreground, #ffffff);
      --button-border: var(--vscode-button-border, var(--vscode-contrastBorder, transparent));
      --secondary: var(--vscode-button-secondaryBackground, var(--vscode-toolbar-hoverBackground, var(--panel-strong)));
      --secondary-hover: var(--vscode-button-secondaryHoverBackground, var(--vscode-toolbar-hoverBackground, var(--secondary)));
      --secondary-fg: var(--vscode-button-secondaryForeground, var(--text));
      --ghost-bg: transparent;
      --ghost-hover: var(--vscode-list-hoverBackground, var(--panel-soft));
      --ghost-fg: var(--vscode-editor-foreground, var(--text));
      --ghost-border: var(--vscode-toolbar-hoverBackground, var(--border));
      --active-bg: var(--vscode-list-activeSelectionBackground, var(--secondary));
      --active-fg: var(--vscode-list-activeSelectionForeground, var(--secondary-fg));
      --danger: var(--vscode-errorForeground, var(--vscode-editorError-foreground, #f14c4c));
      --warning: var(--vscode-warningForeground, var(--vscode-editorWarning-foreground, #cca700));
      --info: var(--vscode-editorInfo-foreground, #3794ff);
      --danger-bg: var(--vscode-inputValidation-errorBackground, var(--panel-strong));
      --warning-bg: var(--vscode-inputValidation-warningBackground, var(--panel-strong));
      --info-bg: var(--vscode-inputValidation-infoBackground, var(--panel-strong));
      --input-bg: var(--vscode-input-background, var(--panel-soft));
      --input-fg: var(--vscode-input-foreground, var(--text));
      --input-border: var(--vscode-input-border, var(--border-strong));
      --focus: var(--vscode-focusBorder, var(--accent));
      --link: var(--vscode-textLink-foreground, var(--accent));
      --font-family: var(--vscode-font-family, system-ui, sans-serif);
      --font-size: var(--vscode-font-size, 13px);
      --font-weight: var(--vscode-font-weight, 400);
      --mono-family: var(--vscode-editor-font-family, ui-monospace, monospace);
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      padding: 12px;
      background: var(--bg);
      color: var(--text);
      font-family: var(--font-family);
      font-size: var(--font-size);
      font-weight: var(--font-weight);
      line-height: 1.5;
    }

    a {
      color: var(--link);
    }

    .shell {
      display: grid;
      gap: 12px;
    }

    .hero, .panel, .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 6px;
    }

    .hero {
      padding: 0;
      overflow: hidden;
    }

    .hero-header {
      display: grid;
      gap: 12px;
      padding: 12px;
      border-bottom: 1px solid var(--border);
      background: var(--panel-soft);
    }

    .hero-title-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
    }

    .hero-title-group {
      display: grid;
      gap: 6px;
      min-width: 0;
    }

    .hero-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .hero-summary {
      display: grid;
      gap: 6px;
      grid-template-columns: repeat(auto-fit, minmax(132px, 1fr));
    }

    .hero-toolbar {
      display: grid;
      gap: 10px;
      padding: 12px;
    }

    .hero-toolbar .button-row,
    .hero-toolbar .chip-row {
      margin-top: 0;
      gap: 6px;
    }

    .panel, .card {
      padding: 12px;
    }

    h1 {
      margin: 0;
      font-size: 1.35em;
      line-height: 1.2;
      font-weight: 600;
    }

    h2 {
      margin: 0 0 8px;
      font-size: 1.05em;
      line-height: 1.25;
      font-weight: 600;
    }

    h3 {
      margin: 12px 0 6px;
      font-size: 0.98em;
      line-height: 1.25;
      font-weight: 600;
    }

    ul {
      margin: 0;
      padding-left: 18px;
    }

    li + li {
      margin-top: 6px;
    }

    .subtitle,
    .muted,
    .review-body,
    .empty-state,
    .field,
    .control,
    .kicker {
      color: var(--muted);
    }

    .subtitle {
      margin: 0;
    }

    .meta-grid,
    .stats-grid {
      display: grid;
      gap: 8px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .meta-badge {
      display: inline-flex;
      align-items: center;
      min-height: 22px;
      padding: 1px 8px;
      border-radius: 4px;
      border: 1px solid var(--border);
      background: var(--panel-strong);
      color: var(--text);
      font-size: 0.9em;
    }

    .stat,
    .subpanel,
    .review-card,
    .provider-card {
      background: var(--panel-strong);
      border: 1px solid var(--border-strong);
      border-radius: 6px;
    }

    .stat {
      padding: 8px 10px;
    }

    .stat strong {
      display: block;
      margin-top: 2px;
      font-size: 1.15em;
      line-height: 1.2;
    }

    .section-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 8px;
    }

    .panel-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 10px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }

    .panel-title-group {
      display: grid;
      gap: 4px;
      min-width: 0;
    }

    .panel-header-side {
      display: grid;
      justify-items: end;
      gap: 8px;
    }

    .panel-summary {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 6px;
    }

    .panel-badge {
      display: inline-flex;
      align-items: center;
      min-height: 20px;
      padding: 1px 6px;
      border-radius: 4px;
      border: 1px solid var(--border);
      background: var(--panel-strong);
      color: var(--muted);
      font-size: 0.84em;
      line-height: 1.2;
      white-space: nowrap;
    }

    .list-section {
      display: grid;
      gap: 8px;
    }

    .list-section + .list-section {
      margin-top: 14px;
    }

    .list-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--border);
    }

    .list-header-title {
      color: var(--text);
      font-size: 0.92em;
      font-weight: 600;
      line-height: 1.2;
    }

    .list-header-meta {
      color: var(--muted);
      font-size: 0.84em;
      white-space: nowrap;
    }

    .control-row,
    .button-row,
    .chip-row,
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .control-row {
      align-items: end;
    }

    .button-row,
    .chip-row {
      margin-top: 12px;
    }

    .button-row.compact button {
      min-height: 24px;
      padding: 3px 9px;
      font-size: 0.92em;
    }

    .control,
    .field {
      display: grid;
      gap: 4px;
      font-size: 0.92em;
    }

    .field small {
      color: var(--muted);
    }

    input,
    select,
    textarea {
      width: 100%;
      min-height: 28px;
      border: 1px solid var(--input-border);
      border-radius: 4px;
      padding: 5px 8px;
      background: var(--input-bg);
      color: var(--input-fg);
      font: inherit;
    }

    textarea {
      min-height: 76px;
      resize: vertical;
    }

    input[type="checkbox"] {
      width: 16px;
      min-width: 16px;
      min-height: 16px;
      height: 16px;
      margin: 2px 0 0;
      padding: 0;
      accent-color: var(--accent);
    }

    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 28px;
      border: 1px solid var(--button-border);
      border-radius: 4px;
      padding: 5px 11px;
      background: var(--accent);
      color: var(--accent-fg);
      font: inherit;
      line-height: 1.4;
      cursor: pointer;
    }

    button:hover {
      background: var(--accent-hover);
    }

    button.secondary {
      background: var(--secondary);
      color: var(--secondary-fg);
      border-color: var(--button-border);
    }

    button.secondary:hover {
      background: var(--secondary-hover);
    }

    button.ghost {
      background: var(--ghost-bg);
      color: var(--ghost-fg);
      border-color: var(--ghost-border);
    }

    button.ghost:hover {
      background: var(--ghost-hover);
    }

    button:focus-visible,
    input:focus-visible,
    select:focus-visible,
    textarea:focus-visible {
      outline: 1px solid var(--focus);
      outline-offset: 2px;
    }

    .chip {
      min-height: 24px;
      padding: 3px 8px;
      background: transparent;
      color: var(--muted);
      border-color: var(--ghost-border);
      font-size: 0.92em;
      font-weight: 500;
    }

    .chip:hover {
      background: var(--ghost-hover);
      color: var(--text);
    }

    .chip-active {
      background: var(--active-bg);
      color: var(--active-fg);
      border-color: var(--focus);
    }

    .chip-active:hover {
      background: var(--active-bg);
    }

    .review-grid,
    .history-list,
    .stack,
    .field-grid {
      display: grid;
      gap: 10px;
    }

    .review-card,
    .provider-card {
      padding: 10px 12px;
    }

    .review-card {
      display: grid;
      gap: 10px;
    }

    .review-card-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }

    .review-card-title {
      display: grid;
      gap: 4px;
      min-width: 0;
    }

    .review-card-badges {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 6px;
    }

    .review-card-section {
      display: grid;
      gap: 6px;
    }

    .review-card-footer {
      display: grid;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
    }

    .review-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 6px;
    }

    .provider-body {
      display: grid;
      gap: 12px;
      margin-top: 12px;
    }

    .field-section {
      display: grid;
      gap: 8px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }

    .field-section:first-of-type {
      padding-top: 0;
      border-top: none;
    }

    .field-section-title {
      margin: 0;
      font-size: 0.95em;
      font-weight: 600;
      color: var(--text);
    }

    .field-grid {
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    }

    .field-wide {
      grid-column: 1 / -1;
    }

    .checkbox-field {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      padding-top: 2px;
    }

    .checkbox-body {
      display: grid;
      gap: 4px;
      min-width: 0;
    }

    .checkbox-body > span {
      color: var(--text);
      font-weight: 500;
    }

    .secret-panel {
      display: grid;
      gap: 10px;
      padding: 10px;
      background: var(--panel-soft);
      border: 1px solid var(--border);
      border-radius: 6px;
    }

    .review-card h3 {
      margin: 0 0 6px;
    }

    .review-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 8px;
      align-items: center;
    }

    .detail-list {
      margin: 0;
      padding-left: 18px;
    }

    .detail-list li {
      margin-top: 4px;
    }

    .history-panel {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }

    .kicker {
      margin-bottom: 4px;
      font-size: 0.82em;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }

    .mono {
      font-family: var(--mono-family);
      font-size: 0.92em;
    }

    .subgrid,
    .settings-grid {
      display: grid;
      gap: 12px;
      margin-top: 10px;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    }

    .settings-grid {
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    }

    .subpanel {
      padding: 9px 10px;
    }

    .provider-card.active-provider {
      border-color: var(--focus);
      background: var(--panel);
    }

    .risk,
    .secret-status {
      display: inline-flex;
      align-items: center;
      min-height: 20px;
      padding: 1px 6px;
      border-radius: 4px;
      border: 1px solid var(--border-strong);
      font-size: 0.84em;
      font-weight: 500;
      line-height: 1.2;
    }

    .risk {
      background: var(--panel-strong);
      color: var(--text);
      text-transform: none;
      letter-spacing: 0;
    }

    .risk-high {
      background: var(--danger-bg);
      color: var(--danger);
      border-color: var(--danger);
    }

    .risk-medium {
      background: var(--warning-bg);
      color: var(--warning);
      border-color: var(--warning);
    }

    .risk-low {
      background: var(--info-bg);
      color: var(--info);
      border-color: var(--info);
    }

    .secret-status {
      background: var(--info-bg);
      color: var(--info);
      border-color: var(--info);
    }

    .secret-status.missing {
      background: var(--warning-bg);
      color: var(--warning);
      border-color: var(--warning);
    }

    .error-shell {
      min-height: calc(100vh - 24px);
      display: grid;
      align-items: center;
    }
  `;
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
    `<button class="ghost" data-command="openReadable">${escapeHtml(i18n.text({ en: "Open readable spec", zh: "打开需求文档" }))}</button>`,
    `<button class="ghost" data-command="openStructured">${escapeHtml(i18n.text({ en: "Open structured spec", zh: "打开结构规格" }))}</button>`,
    view.panels.feedbackInbox.feedbackReport ? `<button class="ghost" data-command="openFeedback">${escapeHtml(i18n.text({ en: "Open feedback report", zh: "打开反馈报告" }))}</button>` : "",
    view.panels.decisionPanel.decisionRecord ? `<button class="ghost" data-command="openDecision">${escapeHtml(i18n.text({ en: "Open decision record", zh: "打开决策记录" }))}</button>` : "",
    delivery.artifactRefs.some((artifact) => artifact.artifactId === "handoff-package" && artifact.available)
      ? `<button class="ghost" data-command="openHandoff">${escapeHtml(i18n.text({ en: "Open delivery handoff", zh: "打开交付交接包" }))}</button>`
      : "",
  ].join("");
  const workflowActions = [
    `<button data-command="submitReview">${escapeHtml(i18n.text({ en: "Submit review", zh: "提交审查" }))}</button>`,
    `<button class="secondary" data-command="prepareGitDelivery">${escapeHtml(i18n.text({ en: "Prepare Git delivery", zh: "准备 Git 交付" }))}</button>`,
    `<button data-command="applyLowRiskPatch">${escapeHtml(i18n.text({ en: "Apply low-risk changes", zh: "应用低风险变更" }))}</button>`,
    `<button data-command="applyRecommendedDecisions">${escapeHtml(i18n.text({ en: "Apply recommended decisions", zh: "应用推荐决策" }))}</button>`,
    `<button data-command="resolveFeedback">${escapeHtml(i18n.text({ en: "Mark feedback handled", zh: "标记反馈已处理" }))}</button>`,
    `<button class="secondary" data-command="openLlmSettingsPanel">${escapeHtml(i18n.text({ en: "Open LLM provider settings", zh: "打开 LLM 提供商设置" }))}</button>`,
    `<button class="ghost" data-command="exportClarificationTemplate">${escapeHtml(i18n.text({ en: "Export clarification template", zh: "导出澄清模板" }))}</button>`,
    `<button class="ghost" data-command="openDiff">${escapeHtml(i18n.text({ en: "Open diff JSON", zh: "查看 Diff JSON" }))}</button>`,
    `<button class="ghost" data-command="openQuestions">${escapeHtml(i18n.text({ en: "Export pending questions", zh: "导出待确认问题" }))}</button>`,
    `<button class="ghost" data-command="openSettings">${escapeHtml(i18n.text({ en: "Open workbench settings", zh: "打开工作台设置" }))}</button>`,
    canAdvance ? `<button data-command="advanceStage">${escapeHtml(i18n.text({ en: `Advance to ${i18n.draftStage(view.panels.requirementWorkbench.transitionCheck.nextStage ?? "review")}`, zh: `推进到 ${i18n.draftStage(view.panels.requirementWorkbench.transitionCheck.nextStage ?? "review")}` }))}</button>` : "",
  ].filter(Boolean).join("");
  const workbenchMetaBadges = [
    `<span class="meta-badge mono">${escapeHtml(view.metadata.intentId)}</span>`,
    `<span class="meta-badge">${escapeHtml(i18n.draftStage(view.metadata.stage))}</span>`,
    `<span class="meta-badge">${escapeHtml(formatRootSource(context.rootSource, context.locale))}</span>`,
  ].join("");
  const heroSummary = [
    `<div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Submission status", zh: "提交状态" }))}</span><strong>${escapeHtml(formatSubmissionStatus(submission.evaluationStatus, context.locale))}</strong></div>`,
    `<div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Pending edits", zh: "待评估编辑" }))}</span><strong>${submission.summary.totalPendingEdits}</strong></div>`,
    `<div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Pending questions", zh: "待确认问题" }))}</span><strong>${view.panels.requirementWorkbench.pendingQuestions.length}</strong></div>`,
    `<div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Structured changes", zh: "结构变更" }))}</span><strong>${view.panels.structuredDiffPreview.summary.updated + view.panels.structuredDiffPreview.summary.created + view.panels.structuredDiffPreview.summary.deleted}</strong></div>`,
    `<div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Feedback blockers", zh: "反馈阻塞" }))}</span><strong>${view.panels.feedbackInbox.blockingOpenIssues.length + feedbackBlockingCount}</strong></div>`,
    `<div class="stat"><span class="muted">${escapeHtml(i18n.text({ en: "Pending decisions", zh: "待决策项" }))}</span><strong>${view.panels.decisionPanel.pendingEntries.length}</strong></div>`,
  ].join("");
  const diffConfirmationCount = renderModel.diffItems.filter((entry) => entry.item.requiresConfirmation).length;
  const feedbackActiveCount = renderModel.feedbackItems.filter((entry) => entry.item.status !== "resolved").length;
  const recommendedDecisionCount = renderModel.decisionItems.filter((entry) =>
    entry.item.options.some((option) => option.recommended || option.optionId === entry.item.recommendedOptionId)
  ).length;

  return `<!DOCTYPE html>
<html lang="${i18n.htmlLang}">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(i18n.text({ en: "SpecStudio Workbench", zh: "SpecStudio 工作台" }))}</title>
  <style>${renderSharedWebviewStyles()}</style>
</head>
<body>
  <div class="shell">
    <section class="hero">
      <div class="hero-header">
        <div class="hero-title-row">
          <div class="hero-title-group">
            <h1>${escapeHtml(view.metadata.readableTitle)}</h1>
            <div class="hero-meta">${workbenchMetaBadges}</div>
          </div>
          <div class="button-row compact">
            <button id="refresh" class="ghost">${escapeHtml(i18n.text({ en: "Refresh", zh: "刷新" }))}</button>
          </div>
        </div>
        <div class="hero-summary">${heroSummary}</div>
      </div>
      <div class="hero-toolbar">
        <div class="chip-row">${stageChips}</div>
        <div class="button-row">${fileActions}</div>
        <div class="button-row">${workflowActions}</div>
      </div>
    </section>
    <section class="panel">
      ${renderPanelHeader(
        i18n.text({ en: "Submission Evaluator", zh: "提交评估器" }),
        i18n.text({
          en: `${submission.summary.totalPendingEdits} pending edit(s) · ${submission.summary.clarificationCount} clarification item(s)`,
          zh: `${submission.summary.totalPendingEdits} 个待评估编辑 · ${submission.summary.clarificationCount} 个待澄清事项`,
        }),
        {
          badges: [
            formatSubmissionStatus(submission.evaluationStatus, context.locale),
            submission.summary.canSubmit ? i18n.text({ en: "Can submit", zh: "可提交" }) : i18n.text({ en: "Needs follow-up", zh: "仍需处理" }),
          ],
        },
      )}
      <ul>${submissionItems || `<li>${escapeHtml(i18n.text({ en: "There are no pending edits to evaluate.", zh: "当前没有待评估编辑。" }))}</li>`}</ul>
    </section>
    <section class="panel">
      ${renderPanelHeader(
        i18n.text({ en: "Delivery Handoff", zh: "交付交接" }),
        delivery.summary,
        {
          badges: [
            formatDeliveryStatus(delivery.pipelineStatus, context.locale),
            formatDeliveryRoute(delivery.nextRoute, context.locale),
          ],
        },
      )}
      <ul>${deliveryItems || `<li>${escapeHtml(i18n.text({ en: "There is no delivery handoff information yet.", zh: "当前没有交付交接信息。" }))}</li>`}</ul>
      ${renderReviewHistoryTrail(renderModel.submitReviewHistory, context.locale)}
    </section>
    <section class="panel">
      ${renderGitDeliveryPanel(context, renderModel, hasGitPlan, hasPrDraft, context.locale)}
    </section>
    <section class="panel">
      ${renderPanelHeader(
        i18n.text({ en: "Next Actions", zh: "下一步" }),
        i18n.text({ en: `${view.nextActions.length} suggested action(s)`, zh: `${view.nextActions.length} 条建议动作` }),
      )}
      <ul>${nextActions || `<li>${escapeHtml(i18n.text({ en: "There are no suggested actions right now.", zh: "当前没有建议动作。" }))}</li>`}</ul>
    </section>
    <section class="panel">
      ${renderPanelHeader(
        i18n.text({ en: "Pending Questions", zh: "待确认问题" }),
        i18n.text({ en: `${view.panels.requirementWorkbench.pendingQuestions.length} open question(s)`, zh: `${view.panels.requirementWorkbench.pendingQuestions.length} 个待确认问题` }),
      )}
      <ul>${questionItems || `<li>${escapeHtml(i18n.text({ en: "There are no pending questions.", zh: "当前没有待确认问题。" }))}</li>`}</ul>
    </section>
    <section class="panel">
      ${renderPanelHeader(
        i18n.text({ en: "Structured Diff", zh: "结构化 Diff" }),
        i18n.text({ en: `Showing ${renderModel.diffItems.length} / ${view.panels.structuredDiffPreview.items.length} item(s)`, zh: `显示 ${renderModel.diffItems.length} / ${view.panels.structuredDiffPreview.items.length} 项` }),
        {
          controls: diffControls,
          badges: [i18n.text({ en: `${diffConfirmationCount} need confirmation`, zh: `${diffConfirmationCount} 项需确认` })],
        },
      )}
      ${diffReviewCards ? `<div class="list-section">${renderSubsectionHeader(i18n.text({ en: "Review queue", zh: "审查队列" }), i18n.text({ en: `${renderModel.diffItems.length} item(s)`, zh: `${renderModel.diffItems.length} 项` }))}<div class="review-grid">${diffReviewCards}</div></div>` : `<ul><li>${escapeHtml(i18n.text({ en: "There are no diffs right now.", zh: "当前没有差异。" }))}</li></ul>`}
    </section>
    <section class="panel">
      ${renderPanelHeader(
        i18n.text({ en: "Feedback Inbox", zh: "反馈收件箱" }),
        i18n.text({ en: `Showing ${renderModel.feedbackItems.length} / ${(view.panels.feedbackInbox.feedbackReport?.blockingItems ?? []).length} item(s)`, zh: `显示 ${renderModel.feedbackItems.length} / ${(view.panels.feedbackInbox.feedbackReport?.blockingItems ?? []).length} 项` }),
        {
          controls: feedbackControls,
          badges: [i18n.text({ en: `${feedbackActiveCount} active`, zh: `${feedbackActiveCount} 项未解决` })],
        },
      )}
      ${feedbackReviewCards ? `<div class="list-section">${renderSubsectionHeader(i18n.text({ en: "Feedback queue", zh: "反馈队列" }), i18n.text({ en: `${renderModel.feedbackItems.length} item(s)`, zh: `${renderModel.feedbackItems.length} 项` }))}<div class="review-grid">${feedbackReviewCards}</div></div>` : `<ul><li>${escapeHtml(i18n.text({ en: "There are no blockers in the feedback artifact right now.", zh: "当前没有 feedback artifact 阻塞项。" }))}</li></ul>`}
      <div class="list-section">
        ${renderSubsectionHeader(i18n.text({ en: "Structured Layer Blockers", zh: "结构层阻塞问题" }), i18n.text({ en: `${view.panels.feedbackInbox.blockingOpenIssues.length} open item(s)`, zh: `${view.panels.feedbackInbox.blockingOpenIssues.length} 个开放项` }))}
        <ul>${openIssueList || `<li>${escapeHtml(i18n.text({ en: "There are no structured-layer blockers right now.", zh: "当前没有结构层阻塞项。" }))}</li>`}</ul>
      </div>
    </section>
    <section class="panel">
      ${renderPanelHeader(
        i18n.text({ en: "Decision Panel", zh: "决策面板" }),
        i18n.text({ en: `Showing ${renderModel.decisionItems.length} / ${(view.panels.decisionPanel.decisionRecord?.pendingDecisions ?? []).length} item(s)`, zh: `显示 ${renderModel.decisionItems.length} / ${(view.panels.decisionPanel.decisionRecord?.pendingDecisions ?? []).length} 项` }),
        {
          controls: decisionControls,
          badges: [i18n.text({ en: `${recommendedDecisionCount} with recommendation`, zh: `${recommendedDecisionCount} 项有推荐` })],
        },
      )}
      ${decisionReviewCards ? `<div class="list-section">${renderSubsectionHeader(i18n.text({ en: "Pending decisions", zh: "待决策事项" }), i18n.text({ en: `${renderModel.decisionItems.length} item(s)`, zh: `${renderModel.decisionItems.length} 项` }))}<div class="review-grid">${decisionReviewCards}</div></div>` : `<ul><li>${escapeHtml(i18n.text({ en: "There are no pending decisions in the decision artifact right now.", zh: "当前没有 decision artifact 待决策项。" }))}</li></ul>`}
      <div class="list-section">
        ${renderSubsectionHeader(i18n.text({ en: "Unresolved Structured Decisions", zh: "结构层未决决策" }), i18n.text({ en: `${view.panels.decisionPanel.unresolvedDecisions.length} item(s)`, zh: `${view.panels.decisionPanel.unresolvedDecisions.length} 项` }))}
        <ul>${unresolvedDecisionList || `<li>${escapeHtml(i18n.text({ en: "There are no unresolved structured decisions right now.", zh: "当前没有结构层未决决策。" }))}</li>`}</ul>
      </div>
    </section>
    <section class="panel">
      ${renderPanelHeader(
        i18n.text({ en: "Review History", zh: "审查历史" }),
        i18n.text({ en: `${renderModel.recentReviewEntries.length} recent action(s)`, zh: `最近 ${renderModel.recentReviewEntries.length} 条动作` }),
      )}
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

function renderPanelHeader(
  title: string,
  subtitle?: string,
  options?: {
    controls?: string;
    badges?: string[];
  },
): string {
  const badgeMarkup = (options?.badges ?? [])
    .filter((badge) => badge.trim().length > 0)
    .map((badge) => `<span class="panel-badge">${escapeHtml(badge)}</span>`)
    .join("");
  const side = [
    badgeMarkup ? `<div class="panel-summary">${badgeMarkup}</div>` : "",
    options?.controls ?? "",
  ].filter(Boolean).join("");

  return [
    '<div class="panel-header">',
    '<div class="panel-title-group">',
    `<h2>${escapeHtml(title)}</h2>`,
    subtitle ? `<div class="muted">${escapeHtml(subtitle)}</div>` : "",
    '</div>',
    side ? `<div class="panel-header-side">${side}</div>` : "",
    '</div>',
  ].join("");
}

function renderSubsectionHeader(title: string, summary?: string): string {
  return [
    '<div class="list-header">',
    `<div class="list-header-title">${escapeHtml(title)}</div>`,
    summary ? `<div class="list-header-meta">${escapeHtml(summary)}</div>` : "",
    '</div>',
  ].join("");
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

function renderLlmSettingsHtml(webview: vscode.Webview, snapshot: LlmSettingsSnapshot, locale?: string): string {
  const i18n = createI18n(locale);
  const nonce = createNonce();
  const activeProviderLabel = snapshot.providers.find((provider) => provider.isActive)?.label ?? i18n.text({ en: "Not set", zh: "未设置" });
  const providerOptions = snapshot.providers
    .map((provider) => `<option value="${escapeHtml(provider.id)}" ${provider.isActive ? "selected" : ""}>${escapeHtml(provider.label)}</option>`)
    .join("");
  const providerCards = snapshot.providers
    .map((provider) => renderLlmProviderCard(provider, locale))
    .join("");

  return `<!DOCTYPE html>
<html lang="${i18n.htmlLang}">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(i18n.text({ en: "SpecStudio LLM Providers", zh: "SpecStudio LLM 提供商设置" }))}</title>
  <style>${renderSharedWebviewStyles()}</style>
</head>
<body>
  <div class="shell">
    <section class="hero">
      <div class="hero-header">
        <div class="hero-title-row">
          <div class="hero-title-group">
            <h1>${escapeHtml(i18n.text({ en: "LLM Providers", zh: "LLM 提供商设置" }))}</h1>
            <div class="subtitle">${escapeHtml(i18n.text({
            en: "Configure provider-specific connection fields, sampling knobs, output shape, tool behavior, and secure API key storage from a dedicated popup panel.",
            zh: "在独立弹出面板中配置提供商连接字段、采样参数、输出格式、工具行为，以及安全的 API Key 存储。",
            }))}</div>
            <div class="hero-meta"><span class="meta-badge">${escapeHtml(activeProviderLabel)}</span><span class="meta-badge">${escapeHtml(i18n.text({ en: `${snapshot.providers.length} provider(s)`, zh: `${snapshot.providers.length} 个提供商` }))}</span></div>
          </div>
          <div class="button-row compact">
            <button id="refresh-panel" class="ghost">${escapeHtml(i18n.text({ en: "Refresh", zh: "刷新" }))}</button>
            ${renderActionButton(i18n.text({ en: "Open native settings", zh: "打开原生设置" }), "openLlmSettings", {}, "ghost")}
          </div>
        </div>
      </div>
      <div class="hero-toolbar">
        <div class="control-row">
          <label class="control">
            <span>${escapeHtml(i18n.text({ en: "Active provider", zh: "当前提供商" }))}</span>
            <select data-command="setActiveLlmProvider">${providerOptions}</select>
          </label>
        </div>
      </div>
    </section>
    <section class="panel">
      <div class="subpanel">
        <div class="stack">
          <div class="muted">${escapeHtml(i18n.text({
            en: "Profile fields are stored in VS Code settings. JSON fields expect valid JSON objects or arrays, list fields accept one item per line, and API keys are stored separately in VS Code Secret Storage without ever being echoed back into the panel.",
            zh: "配置字段会保存到 VS Code settings。JSON 字段需要填写合法的 JSON 对象或数组，列表字段支持每行一个值；API Key 会单独保存到 VS Code Secret Storage，不会重新回显到面板里。",
          }))}</div>
        </div>
      </div>
      <div class="settings-grid">${providerCards}</div>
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
        if (payload.command === 'saveLlmProviderConfig') {
          const providerCard = element.closest('[data-provider-card]');
          const values = {};
          providerCard?.querySelectorAll('[data-llm-field]').forEach((input) => {
            const fieldKey = input.dataset.llmField;
            if (!fieldKey) {
              return;
            }
            if (input instanceof HTMLInputElement) {
              values[fieldKey] = input.type === 'checkbox' ? input.checked : input.value;
              return;
            }
            if (input instanceof HTMLTextAreaElement || input instanceof HTMLSelectElement) {
              values[fieldKey] = input.value;
            }
          });
          payload.values = values;
        }
        if (payload.command === 'saveLlmProviderSecret') {
          const providerCard = element.closest('[data-provider-card]');
          const secretInput = providerCard?.querySelector('[data-llm-secret-input]');
          payload.secret = secretInput instanceof HTMLInputElement ? secretInput.value : '';
        }
        if (payload.command) {
          vscode.postMessage(payload);
        }
      });
    });
    document.getElementById('refresh-panel')?.addEventListener('click', () => {
      vscode.postMessage({ command: 'openLlmSettingsPanel' });
    });
  </script>
</body>
</html>`;
}

function renderLlmProviderField(field: LlmProviderFieldState): string {
  if (field.inputType === "checkbox") {
    return [
      '<label class="checkbox-field field-wide">',
      `<input type="checkbox" ${field.checked ? "checked" : ""} data-llm-field="${escapeHtml(field.key)}" />`,
      '<span class="checkbox-body">',
      `<span>${escapeHtml(field.label)}</span>`,
      field.description ? `<small>${escapeHtml(field.description)}</small>` : "",
      '</span>',
      '</label>',
    ].join("");
  }

  const isWide = field.inputType === "textarea";
  const attributes = [
    `data-llm-field="${escapeHtml(field.key)}"`,
    field.placeholder ? `placeholder="${escapeHtml(field.placeholder)}"` : "",
    field.minimum !== undefined ? `min="${escapeHtml(String(field.minimum))}"` : "",
    field.maximum !== undefined ? `max="${escapeHtml(String(field.maximum))}"` : "",
    field.step !== undefined ? `step="${escapeHtml(String(field.step))}"` : "",
  ].filter(Boolean).join(" ");

  let control = "";
  if (field.inputType === "textarea") {
    control = `<textarea rows="${escapeHtml(String(field.rows ?? 4))}" ${attributes}>${escapeHtml(field.value)}</textarea>`;
  } else if (field.inputType === "select") {
    const options = (field.options ?? [])
      .map((option) => `<option value="${escapeHtml(option.value)}" ${option.value === field.value ? "selected" : ""}>${escapeHtml(option.label)}</option>`)
      .join("");
    control = `<select ${attributes}>${options}</select>`;
  } else {
    const htmlInputType = field.inputType === "number" ? "number" : field.inputType;
    control = `<input type="${escapeHtml(htmlInputType)}" value="${escapeHtml(field.value)}" ${attributes} />`;
  }

  return [
    `<label class="field ${isWide ? "field-wide" : ""}">`,
    `<span>${escapeHtml(field.label)}</span>`,
    control,
    field.description ? `<small>${escapeHtml(field.description)}</small>` : "",
    '</label>',
  ].join("");
}

function groupLlmProviderFields(fields: LlmProviderFieldState[]): Array<{ section: LlmProviderFieldSection; label: string; fields: LlmProviderFieldState[] }> {
  return LLM_PROVIDER_SECTION_ORDER
    .map((section) => {
      const sectionFields = fields.filter((field) => field.section === section);
      if (sectionFields.length === 0) {
        return undefined;
      }
      return {
        section,
        label: sectionFields[0].sectionLabel,
        fields: sectionFields,
      };
    })
    .filter((group): group is { section: LlmProviderFieldSection; label: string; fields: LlmProviderFieldState[] } => Boolean(group));
}

function renderLlmProviderCard(provider: LlmProviderState, locale?: string): string {
  const i18n = createI18n(locale);
  const fieldSections = groupLlmProviderFields(provider.fields)
    .map((section) => [
      '<section class="field-section">',
      `<h4 class="field-section-title">${escapeHtml(section.label)}</h4>`,
      `<div class="field-grid">${section.fields.map((field) => renderLlmProviderField(field)).join("")}</div>`,
      '</section>',
    ].join(""))
    .join("");

  const secretStatus = provider.supportsApiKey
    ? `<span class="secret-status ${provider.apiKeyConfigured ? "" : "missing"}">${escapeHtml(provider.apiKeyConfigured ? i18n.text({ en: "Secret stored", zh: "已存储 Secret" }) : i18n.text({ en: "No stored secret", zh: "尚未存储 Secret" }))}</span>`
    : `<span class="secret-status">${escapeHtml(i18n.text({ en: "No API key required", zh: "无需 API Key" }))}</span>`;
  const secretControls = provider.supportsApiKey
    ? [
        '<div class="secret-panel">',
        '<div class="field">',
        `<span>${escapeHtml(provider.apiKeyLabel)}</span>`,
        `<input type="password" value="" placeholder="${escapeHtml(provider.apiKeyPlaceholder)}" data-llm-secret-input autocomplete="off" />`,
        `<small>${escapeHtml(i18n.text({ en: "Leave the field empty unless you want to replace the stored key.", zh: "仅在需要替换已保存 Key 时填写这里。" }))}</small>`,
        '</div>',
        `<div class="button-row compact">${renderActionButton(i18n.text({ en: "Store API key", zh: "保存 API Key" }), "saveLlmProviderSecret", { providerId: provider.id })}${renderActionButton(i18n.text({ en: "Clear stored key", zh: "清除已存储 Key" }), "clearLlmProviderSecret", { providerId: provider.id }, "ghost")}</div>`,
      ].join("")
    : "";

  return [
    `<article class="provider-card ${provider.isActive ? "active-provider" : ""}" data-provider-card="${escapeHtml(provider.id)}">`,
    `<div class="section-head"><div><div class="kicker">${escapeHtml(provider.isActive ? i18n.text({ en: "Active", zh: "当前激活" }) : i18n.text({ en: "Provider", zh: "提供商" }))}</div><h3>${escapeHtml(provider.label)}</h3></div>${secretStatus}</div>`,
    `<div class="review-body">${escapeHtml(provider.description)}</div>`,
    `<div class="provider-body">${secretControls}${fieldSections}</div>`,
    `<div class="button-row compact">${renderActionButton(i18n.text({ en: "Save profile", zh: "保存配置" }), "saveLlmProviderConfig", { providerId: provider.id }, provider.isActive ? "secondary" : "ghost")}</div>`,
    '</article>',
  ].join("");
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
    renderPanelHeader(
      i18n.text({ en: "Git / PR Next Route", zh: "Git / PR 下一跳" }),
      i18n.text({
        en: `Current branch ${snapshot.currentBranch ?? i18n.unknown} · target ${snapshot.codeTargetRef} · ${snapshot.repoDirty ? "workspace has uncommitted changes" : "workspace clean"}`,
        zh: `当前分支 ${snapshot.currentBranch ?? i18n.unknown} · 目标 ${snapshot.codeTargetRef} · ${snapshot.repoDirty ? "工作区有未提交变更" : "工作区干净"}`,
      }),
      {
        controls: `<div class="button-row compact">${gitButtons}</div>`,
        badges: [snapshot.currentBranch ?? i18n.unknown, snapshot.repoDirty ? i18n.text({ en: "Dirty workspace", zh: "工作区有变更" }) : i18n.text({ en: "Workspace clean", zh: "工作区干净" })],
      },
    ),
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
    '<div class="review-card-header">',
    `<div class="review-card-title"><div class="kicker">${escapeHtml(formatDiffSectionLabel(item.section as IntentDiffSection, locale))}</div><h3>${escapeHtml(heading)}</h3>${heading !== itemReference ? `<div class="muted mono">${escapeHtml(itemReference)}</div>` : ""}</div>`,
    `<div class="review-card-badges"><span class="risk risk-${escapeHtml(item.risk)}">${escapeHtml(i18n.risk(item.risk))}</span></div>`,
    '</div>',
    `<div class="review-meta"><span class="panel-badge">${escapeHtml(i18n.diffAction(item.action))}</span>${item.requiresConfirmation ? `<span class="panel-badge">${escapeHtml(i18n.text({ en: "Needs confirmation", zh: "需要确认" }))}</span>` : `<span class="panel-badge">${escapeHtml(i18n.text({ en: "Low risk", zh: "低风险" }))}</span>`}${renderReviewHistoryMeta(history, locale)}</div>`,
    `<div class="review-card-section"><div class="review-body">${escapeHtml(pendingEdit?.summary ?? formatDiffChangeText(item.changes[0], item, locale))}</div><ul class="detail-list">${changeList || `<li>${escapeHtml(i18n.text({ en: "There is no field-level change summary right now.", zh: "当前没有字段级变化摘要。" }))}</li>`}</ul></div>`,
    `<div class="review-card-footer">${renderReviewHistoryTrail(history, locale)}<div class="review-actions">${renderActionButton(applyLabel, "applyDiffItem", { section: String(item.section), itemId: item.itemId, action: item.action })}</div></div>`,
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
    '<div class="review-card-header">',
    `<div class="review-card-title"><div class="kicker">${escapeHtml(i18n.text({ en: "Decision", zh: "决策" }))}</div><h3>${escapeHtml(item.title)}</h3></div>`,
    `<div class="review-card-badges"><span class="risk risk-medium">${escapeHtml(i18n.text({ en: "Decision", zh: "决策" }))}</span></div>`,
    '</div>',
    `<div class="review-meta"><span class="panel-badge">${escapeHtml(i18n.recordStatus(item.status))}</span>${recommended ? `<span class="panel-badge">${escapeHtml(i18n.text({ en: `Recommended: ${recommended.label}`, zh: `推荐: ${recommended.label}` }))}</span>` : ""}${renderReviewHistoryMeta(history, locale)}</div>`,
    `<div class="review-card-section"><div class="review-body">${escapeHtml(item.context)}</div>${item.options.length > 0
      ? `<ul class="detail-list">${item.options.map((option) => `<li><strong>${escapeHtml(option.label)}</strong>${option.description ? `: ${escapeHtml(option.description)}` : ""}</li>`).join("")}</ul>`
      : `<ul class="detail-list"><li>${escapeHtml(i18n.text({ en: "There are no candidate options right now.", zh: "当前没有候选方案。" }))}</li></ul>`}</div>`,
    `<div class="review-card-footer">${renderReviewHistoryTrail(history, locale)}<div class="review-actions">${options}</div></div>`,
    '</article>',
  ].join("");
}

function renderFeedbackReviewCard(entry: ReviewedFeedbackItem, locale?: string): string {
  const i18n = createI18n(locale);
  const { item, history } = entry;

  return [
    '<article class="review-card">',
    '<div class="review-card-header">',
    `<div class="review-card-title"><div class="kicker">${escapeHtml(i18n.text({ en: "Feedback", zh: "反馈" }))}</div><h3>${escapeHtml(item.title)}</h3></div>`,
    `<div class="review-card-badges"><span class="risk risk-high">${escapeHtml(i18n.text({ en: "Feedback", zh: "反馈" }))}</span></div>`,
    '</div>',
    `<div class="review-meta"><span class="panel-badge">${escapeHtml(i18n.recordStatus(item.status))}</span>${item.suggestedRoute ? `<span class="panel-badge">${escapeHtml(i18n.routeHint(item.suggestedRoute) ?? item.suggestedRoute)}</span>` : ""}${renderReviewHistoryMeta(history, locale)}</div>`,
    `<div class="review-card-section"><div class="review-body">${escapeHtml(item.reason)}</div><ul class="detail-list">${(item.suggestedAlternatives ?? []).slice(0, 3).map((alternative) => `<li>${escapeHtml(alternative)}</li>`).join("") || `<li>${escapeHtml(i18n.text({ en: "There are no suggested alternatives right now.", zh: "当前没有替代建议。" }))}</li>`}</ul></div>`,
    `<div class="review-card-footer">${renderReviewHistoryTrail(history, locale)}<div class="review-actions">${renderActionButton(i18n.text({ en: "Mark handled", zh: "标记已处理" }), "resolveFeedbackItem", { itemId: item.id })}${renderActionButton(i18n.text({ en: "Re-open", zh: "重新打开" }), "reopenFeedbackItem", { itemId: item.id }, "ghost")}</div></div>`,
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
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>${renderSharedWebviewStyles()}</style>
</head>
<body>
  <div class="error-shell">
    <div class="card">
      <h2>${escapeHtml(i18n.text({ en: "SpecStudio Workbench could not render", zh: "SpecStudio Workbench 无法渲染" }))}</h2>
      <p>${escapeHtml(message)}</p>
      <div class="row">
        <button id="refresh">${escapeHtml(i18n.text({ en: "Retry", zh: "重试" }))}</button>
        <button id="open-folder" class="secondary">${escapeHtml(i18n.text({ en: "Open Folder", zh: "打开文件夹" }))}</button>
      </div>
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