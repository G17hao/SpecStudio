/**
 * 草案生命周期与渐进式文档构建模型
 *
 * 核心理念：用户意图不可能一轮表达完整。
 * 系统需要支持多轮对话中逐步收敛——从模糊草图到可编译的正式文档。
 *
 * 五个阶段：
 *   sketch   — 用户用自然语言描述想法，agent 提取关键要素
 *   outline  — agent 生成结构大纲，标记已知/待定/假设
 *   draft    — 按区块填充内容，运行置信度评估，标记模糊选项
 *   review   — 所有区块就绪，整体一致性校验
 *   final    — 人类确认，可进入结构化 IR 同步
 */

// ─── Draft Stage ─────────────────────────────────────────────

export type DraftStage = "sketch" | "outline" | "draft" | "review" | "final";

export const DRAFT_STAGE_ORDER: DraftStage[] = [
  "sketch",
  "outline",
  "draft",
  "review",
  "final",
];

export interface DraftStageInfo {
  stage: DraftStage;
  label: string;
  description: string;
  agentGoal: string;
  outputExpectation: string;
}

export const DRAFT_STAGE_INFO: Record<DraftStage, DraftStageInfo> = {
  sketch: {
    stage: "sketch",
    label: "草图",
    description: "用户用自然语言自由描述想法，没有格式要求",
    agentGoal: "从用户输入中提取关键意图要素，不要求完整",
    outputExpectation: "一段带标记的要素清单，标注哪些是明确的、哪些是推测的",
  },
  outline: {
    stage: "outline",
    label: "大纲",
    description: "agent 根据已有要素生成结构化大纲",
    agentGoal: "将提取的要素映射到 IR 区块结构，填充高置信度部分，标记空缺",
    outputExpectation: "一份带区块标题的大纲文档，每个区块标注完成度和缺失项",
  },
  draft: {
    stage: "draft",
    label: "草稿",
    description: "逐区块填充详细内容，运行置信度评估",
    agentGoal: "对每个区块生成详细内容，高置信度直接填写，低置信度标记为选项",
    outputExpectation: "接近完整的可读文档，模糊项附带备选方案和置信度标签",
  },
  review: {
    stage: "review",
    label: "审查",
    description: "所有区块已填充，检查整体一致性",
    agentGoal: "交叉校验区块间引用、发现矛盾和遗漏，汇总待确认项",
    outputExpectation: "审查报告 + 需要用户确认的决策清单",
  },
  final: {
    stage: "final",
    label: "定稿",
    description: "用户确认所有待决项，文档可进入 IR 同步",
    agentGoal: "应用用户确认，清除所有模糊标记，输出最终可读文档",
    outputExpectation: "干净的可读文档，所有条目 confidence ≥ autoExecute 阈值",
  },
};

// ─── Section Coverage ────────────────────────────────────────

export type SectionCoverage = "empty" | "partial" | "complete" | "confirmed";

export interface SectionStatus {
  sectionKey: string;
  sectionTitle: string;
  coverage: SectionCoverage;
  itemCount: number;
  confirmedCount: number;
  ambiguousCount: number;
  missingFields: string[];
}

// ─── Conversation Session ────────────────────────────────────

export interface ConversationTurn {
  turnId: number;
  role: "user" | "agent";
  content: string;
  extractedIntents?: string[];
  resolvedItems?: string[];
  timestamp: string;
}

export interface DraftSession {
  sessionId: string;
  projectId: string;
  currentStage: DraftStage;
  turnCount: number;
  turns: ConversationTurn[];
  sectionStatuses: SectionStatus[];
  pendingQuestions: PendingQuestion[];
  createdAt: string;
  updatedAt: string;
}

// ─── Pending Questions ───────────────────────────────────────

export type QuestionPriority = "blocking" | "important" | "optional";

export interface PendingQuestion {
  questionId: string;
  targetSection: string;
  targetItemId?: string;
  question: string;
  reason: string;
  priority: QuestionPriority;
  suggestedAnswer?: string;
  suggestedConfidence?: number;
  answered: boolean;
  answer?: string;
}

// ─── Stage Transition ────────────────────────────────────────

export interface StageTransitionCheck {
  canAdvance: boolean;
  currentStage: DraftStage;
  nextStage: DraftStage | null;
  blockingReasons: string[];
  recommendations: string[];
}

// ─── Agent Prompt Strategy ───────────────────────────────────

export interface AgentPromptStrategy {
  stage: DraftStage;
  systemPrompt: string;
  behaviorRules: string[];
  outputFormat: string;
  confidenceGuidance: string;
}
