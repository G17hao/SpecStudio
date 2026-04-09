import {
  AgentPromptStrategy,
  ConversationTurn,
  DRAFT_STAGE_INFO,
  DRAFT_STAGE_ORDER,
  DraftSession,
  DraftStage,
  PendingQuestion,
  QuestionPriority,
  SectionCoverage,
  SectionStatus,
  StageTransitionCheck,
} from "../ir/draftModel";
import { IntentIrDocument } from "../ir/model";
import { EvaluatedItem, ExecutionPlan } from "../ir/confidenceModel";
import { validateIntentIr } from "../ir/validateIntentIr";
import { evaluateConfidence } from "./confidenceEvaluator";

type SectionKey = Exclude<keyof IntentIrDocument, "meta">;

const SECTION_KEYS: SectionKey[] = [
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

const SECTION_LABELS: Record<SectionKey, string> = {
  goals: "项目目标",
  domainObjects: "系统分层",
  invariants: "关键不变量",
  behaviors: "关键行为",
  constraints: "工程约束",
  interfaces: "外部接口",
  acceptance: "验收标准",
  decisions: "关键决策",
  openIssues: "待确认问题",
};

const REQUIRED_SECTIONS_PER_STAGE: Record<DraftStage, SectionKey[]> = {
  sketch: ["goals"],
  outline: ["goals", "domainObjects"],
  draft: ["goals", "domainObjects", "behaviors", "interfaces", "acceptance"],
  review: SECTION_KEYS as unknown as SectionKey[],
  final: SECTION_KEYS as unknown as SectionKey[],
};

// ─── Session Management ──────────────────────────────────────

export function createDraftSession(projectId: string): DraftSession {
  const now = new Date().toISOString();
  return {
    sessionId: `session-${Date.now()}`,
    projectId,
    currentStage: "sketch",
    turnCount: 0,
    turns: [],
    sectionStatuses: SECTION_KEYS.map((key) => ({
      sectionKey: key,
      sectionTitle: SECTION_LABELS[key],
      coverage: "empty" as SectionCoverage,
      itemCount: 0,
      confirmedCount: 0,
      ambiguousCount: 0,
      missingFields: [],
    })),
    pendingQuestions: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function addTurn(
  session: DraftSession,
  role: "user" | "agent",
  content: string,
  extractedIntents?: string[],
  resolvedItems?: string[],
): DraftSession {
  const turn: ConversationTurn = {
    turnId: session.turnCount + 1,
    role,
    content,
    extractedIntents,
    resolvedItems,
    timestamp: new Date().toISOString(),
  };

  return {
    ...session,
    turnCount: session.turnCount + 1,
    turns: [...session.turns, turn],
    updatedAt: turn.timestamp,
  };
}

// ─── Section Coverage Analysis ──────────────────────────────

export function analyzeSectionCoverage(document: IntentIrDocument): SectionStatus[] {
  return SECTION_KEYS.map((key) => {
    const items = document[key];
    const itemCount = items.length;
    const confirmedCount = items.filter(
      (item) => item.confirmation === "user-confirmed" || item.maturity === "confirmed",
    ).length;
    const ambiguousCount = items.filter(
      (item) =>
        (item.alternatives && item.alternatives.length > 1) ||
        (item.confidence !== undefined && item.confidence < 0.7),
    ).length;

    const missingFields: string[] = [];
    for (const item of items) {
      if (!item.description) missingFields.push(`${item.id}.description`);
      if (!item.title && !item.name) missingFields.push(`${item.id}.title`);
    }

    let coverage: SectionCoverage;
    if (itemCount === 0) {
      coverage = "empty";
    } else if (confirmedCount === itemCount && ambiguousCount === 0) {
      coverage = "confirmed";
    } else if (missingFields.length === 0 && ambiguousCount === 0) {
      coverage = "complete";
    } else {
      coverage = "partial";
    }

    return {
      sectionKey: key,
      sectionTitle: SECTION_LABELS[key],
      coverage,
      itemCount,
      confirmedCount,
      ambiguousCount,
      missingFields,
    };
  });
}

// ─── Stage Transition ────────────────────────────────────────

export function checkStageTransition(
  session: DraftSession,
  document: IntentIrDocument,
): StageTransitionCheck {
  const currentIndex = DRAFT_STAGE_ORDER.indexOf(session.currentStage);
  const nextStage = currentIndex < DRAFT_STAGE_ORDER.length - 1
    ? DRAFT_STAGE_ORDER[currentIndex + 1]
    : null;

  if (!nextStage) {
    return {
      canAdvance: false,
      currentStage: session.currentStage,
      nextStage: null,
      blockingReasons: ["已处于最终阶段"],
      recommendations: [],
    };
  }

  const sectionStatuses = analyzeSectionCoverage(document);
  const requiredSections = REQUIRED_SECTIONS_PER_STAGE[session.currentStage];
  const blockingReasons: string[] = [];
  const recommendations: string[] = [];

  for (const sectionKey of requiredSections) {
    const status = sectionStatuses.find((s) => s.sectionKey === sectionKey);
    if (!status || status.coverage === "empty") {
      blockingReasons.push(`${SECTION_LABELS[sectionKey]} 区块为空，需要至少有一个条目`);
    }
  }

  if (session.currentStage === "draft") {
    const plan = evaluateConfidence(document);
    if (plan.blockedItems.length > 0) {
      blockingReasons.push(
        `${plan.blockedItems.length} 个条目置信度过低，需要先解决再进入审查`,
      );
    }
    if (plan.warnItems.length > 0) {
      recommendations.push(
        `${plan.warnItems.length} 个条目有警告，建议在审查前确认`,
      );
    }
  }

  if (session.currentStage === "review") {
    const unanswered = session.pendingQuestions.filter((q) => !q.answered && q.priority === "blocking");
    if (unanswered.length > 0) {
      blockingReasons.push(`${unanswered.length} 个阻塞性问题尚未解答`);
    }

    const validation = validateIntentIr(document);
    const validationErrors = validation.issues.filter((issue) => issue.severity === "error");
    const validationWarnings = validation.issues.filter((issue) => issue.severity === "warning");

    if (validationErrors.length > 0) {
      blockingReasons.push(`${validationErrors.length} 个结构校验错误尚未解决`);
    }
    if (validationWarnings.length > 0) {
      blockingReasons.push(`${validationWarnings.length} 个跨区块校验警告尚未处理`);
    }
  }

  return {
    canAdvance: blockingReasons.length === 0,
    currentStage: session.currentStage,
    nextStage,
    blockingReasons,
    recommendations,
  };
}

export function advanceStage(session: DraftSession, document: IntentIrDocument): DraftSession {
  const check = checkStageTransition(session, document);
  if (!check.canAdvance || !check.nextStage) {
    return session;
  }

  return {
    ...session,
    currentStage: check.nextStage,
    sectionStatuses: analyzeSectionCoverage(document),
    updatedAt: new Date().toISOString(),
  };
}

// ─── Pending Questions Generation ────────────────────────────

export function generatePendingQuestions(
  document: IntentIrDocument,
  plan: ExecutionPlan,
  stage: DraftStage,
): PendingQuestion[] {
  const questions: PendingQuestion[] = [];
  let qIndex = 0;

  for (const item of plan.blockedItems) {
    questions.push(makeQuestion(++qIndex, item, "blocking", stage));
  }

  for (const item of plan.warnItems) {
    if (item.alternatives.length > 1) {
      questions.push(makeQuestion(++qIndex, item, "important", stage));
    } else {
      questions.push(makeQuestion(++qIndex, item, "optional", stage));
    }
  }

  const sectionStatuses = analyzeSectionCoverage(document);
  const requiredSections = REQUIRED_SECTIONS_PER_STAGE[stage];
  for (const sectionKey of requiredSections) {
    const status = sectionStatuses.find((s) => s.sectionKey === sectionKey);
    if (status && status.coverage === "empty") {
      questions.push({
        questionId: `q-${++qIndex}`,
        targetSection: sectionKey,
        question: `${status.sectionTitle} 目前为空，请描述这方面的需求`,
        reason: "必填区块缺失",
        priority: "blocking",
        answered: false,
      });
    }
  }

  return questions;
}

function makeQuestion(
  index: number,
  item: EvaluatedItem,
  priority: QuestionPriority,
  _stage: DraftStage,
): PendingQuestion {
  const hasAlternatives = item.alternatives.length > 0;

  return {
    questionId: `q-${index}`,
    targetSection: item.section,
    targetItemId: item.itemId,
    question: hasAlternatives
      ? `"${item.title}"有 ${item.alternatives.length} 个备选方案，请选择或补充说明`
      : `"${item.title}"的置信度较低（${(item.confidence * 100).toFixed(0)}%），请确认或提供更多信息`,
    reason: item.reason,
    priority,
    suggestedAnswer: hasAlternatives ? item.alternatives[0]?.label : undefined,
    suggestedConfidence: item.confidence,
    answered: false,
  };
}

// ─── Agent Prompt Strategy ───────────────────────────────────

export function getAgentPromptStrategy(
  stage: DraftStage,
  session: DraftSession,
  document?: IntentIrDocument,
): AgentPromptStrategy {
  const stageInfo = DRAFT_STAGE_INFO[stage];
  const sectionStatuses = document ? analyzeSectionCoverage(document) : session.sectionStatuses;
  const emptySections = sectionStatuses.filter((s) => s.coverage === "empty");
  const partialSections = sectionStatuses.filter((s) => s.coverage === "partial");

  return {
    stage,
    systemPrompt: buildSystemPrompt(stage, stageInfo, emptySections, partialSections),
    behaviorRules: buildBehaviorRules(stage),
    outputFormat: buildOutputFormat(stage),
    confidenceGuidance: buildConfidenceGuidance(stage),
  };
}

function buildSystemPrompt(
  stage: DraftStage,
  stageInfo: typeof DRAFT_STAGE_INFO[DraftStage],
  emptySections: SectionStatus[],
  partialSections: SectionStatus[],
): string {
  const lines: string[] = [
    `你是 Intent IR 项目的意图建模助手。当前处于「${stageInfo.label}」阶段。`,
    "",
    `## 阶段目标`,
    stageInfo.agentGoal,
    "",
    `## 期望输出`,
    stageInfo.outputExpectation,
  ];

  if (emptySections.length > 0) {
    lines.push(
      "",
      `## 待填充区块`,
      ...emptySections.map((s) => `- ${s.sectionTitle}（${s.sectionKey}）：尚无内容`),
    );
  }

  if (partialSections.length > 0) {
    lines.push(
      "",
      `## 需完善区块`,
      ...partialSections.map((s) =>
        `- ${s.sectionTitle}：${s.itemCount} 个条目，${s.ambiguousCount} 个模糊项` +
        (s.missingFields.length > 0 ? `，缺失字段: ${s.missingFields.slice(0, 3).join(", ")}` : ""),
      ),
    );
  }

  return lines.join("\n");
}

function buildBehaviorRules(stage: DraftStage): string[] {
  const common = [
    "对用户明确表达的内容，直接记录，标记 origin: user",
    "对你推断补全的内容，标记 origin: llm-inferred，并给出 confidence",
    "不要编造用户没有表达过的需求",
  ];

  switch (stage) {
    case "sketch":
      return [
        ...common,
        "用户可能只说了一两句话，不要追问太多细节",
        "提取关键意图要素：想做什么、给谁用、核心约束",
        "输出一份简短的要素清单，不需要完整文档结构",
        "对不确定的部分，列出你的假设，但不要在这个阶段要求确认",
      ];
    case "outline":
      return [
        ...common,
        "根据已知要素生成 IR 区块大纲",
        "高置信度区块直接填入内容，低置信度区块标注占位符",
        "对每个区块标注完成度：complete / partial / empty",
        "主动补全你认为显然需要的条目（如基本约束），但标记为推断",
      ];
    case "draft":
      return [
        ...common,
        "逐区块填充详细内容",
        "对置信度 ≥ 0.7 的内容直接写入，用户可以后续修改",
        "对置信度在 0.4-0.7 之间的内容，写入但标记为 ⚠️ 待确认",
        "对置信度 < 0.4 的内容，列出备选方案让用户选择，不要自作主张",
        "如果某个区块存在多种合理方案，用 alternatives 列出，标注各自置信度",
      ];
    case "review":
      return [
        ...common,
        "不要新增内容，专注于校验现有内容",
        "检查区块间引用是否一致（如 acceptance 引用的 goal 是否存在）",
        "检查是否有矛盾的约束或重叠的行为定义",
        "汇总所有置信度 < 0.7 的条目，生成待确认清单",
        "对每个待确认项，给出你的建议和理由",
      ];
    case "final":
      return [
        ...common,
        "应用用户在上轮对话中的确认结果",
        "清除所有模糊标记和占位符",
        "确保每个条目都有 confidence ≥ 0.7 或 confirmation: user-confirmed",
        "输出完整的可读文档，格式应符合 Intent IR 可读文档规范",
      ];
  }
}

function buildOutputFormat(stage: DraftStage): string {
  switch (stage) {
    case "sketch":
      return [
        "输出格式：要素清单",
        "",
        "## 提取的关键要素",
        "- **想做什么**：...",
        "- **目标用户**：...",
        "- **核心约束**：...",
        "- **模糊点**：...",
        "",
        "## 假设（需要后续确认）",
        "- ...",
      ].join("\n");
    case "outline":
      return [
        "输出格式：带标注的区块大纲",
        "",
        "对每个 IR 区块输出：",
        "### [区块名] [complete|partial|empty]",
        "- 条目1 (confidence: 0.9, origin: user)",
        "- 条目2 (confidence: 0.6, origin: llm-inferred) ⚠️",
        "- [缺失：需要用户补充的内容]",
      ].join("\n");
    case "draft":
      return [
        "输出格式：接近完整的可读文档",
        "",
        "按 Intent IR 可读文档格式输出，但在模糊项后附加标记：",
        "- ⚠️ 表示置信度中等，已填入但建议确认",
        "- ❓ 表示置信度低，列出备选方案",
        "- 每个模糊项后附带 alternatives 列表",
      ].join("\n");
    case "review":
      return [
        "输出格式：审查报告",
        "",
        "## 一致性检查结果",
        "- [通过/不通过] 引用完整性",
        "- [通过/不通过] 约束无矛盾",
        "",
        "## 待确认清单",
        "| 条目 | 置信度 | 建议 | 原因 |",
        "|------|--------|------|------|",
      ].join("\n");
    case "final":
      return [
        "输出格式：完整的 Intent IR 可读文档",
        "",
        "不含任何 ⚠️ 或 ❓ 标记",
        "所有条目均有完整元数据",
        "格式严格遵循 Intent IR 可读文档规范",
      ].join("\n");
  }
}

function buildConfidenceGuidance(stage: DraftStage): string {
  switch (stage) {
    case "sketch":
      return "在 sketch 阶段不需要精确标注置信度，只需大致区分「用户明确说了」和「你推测的」。";
    case "outline":
      return [
        "标注规则：",
        "- 用户明确说的 → confidence: 0.9-1.0",
        "- 你从上下文推断的 → confidence: 0.6-0.8",
        "- 你基于领域常识补全的 → confidence: 0.5-0.7",
        "- 纯猜测 → confidence: 0.3-0.5",
      ].join("\n");
    case "draft":
      return [
        "置信度行为规则：",
        "- ≥ 0.7：直接填入，不需要标记",
        "- 0.4-0.7：填入但加 ⚠️ 标记，附带一句解释",
        "- < 0.4：不要填入具体值，而是列出备选方案",
        "",
        "对于存在多种合理方案的条目，无论置信度高低，都应列出 alternatives。",
      ].join("\n");
    case "review":
      return "审查阶段不调整置信度，只汇总和报告。";
    case "final":
      return "最终阶段所有条目必须 confidence ≥ 0.7 或 confirmation: user-confirmed。不满足条件的条目不应出现在最终文档中。";
  }
}
