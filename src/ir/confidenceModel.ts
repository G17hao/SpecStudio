/**
 * 置信度分层执行模型
 *
 * 三级分层：
 *   auto    — 置信度 ≥ autoExecute 阈值，直接执行，不打断用户
 *   warn    — 置信度在 [warnExecute, autoExecute) 之间，执行但标记为可选项
 *   blocked — 置信度 < warnExecute，拒绝执行，必须由用户抉择
 */

// ─── Thresholds ──────────────────────────────────────────────

export interface ConfidenceThresholds {
  /** ≥ 此值直接执行 (默认 0.7) */
  autoExecute: number;
  /** ≥ 此值允许带警告执行 (默认 0.4) */
  warnExecute: number;
}

export const DEFAULT_CONFIDENCE_THRESHOLDS: ConfidenceThresholds = {
  autoExecute: 0.7,
  warnExecute: 0.4,
};

export type ConfidenceTier = "auto" | "warn" | "blocked";

// ─── Alternatives / Ambiguity ────────────────────────────────

export interface AmbiguityOption {
  /** 选项唯一标识 */
  optionId: string;
  /** 人类可读标签 */
  label: string;
  /** 选项说明 */
  description: string;
  /** 该选项的置信度 */
  confidence: number;
  /** 是否为当前默认选项 */
  isDefault: boolean;
}

// ─── Evaluated Item ──────────────────────────────────────────

export interface EvaluatedItem {
  itemId: string;
  section: string;
  title: string;
  description?: string;
  confidence: number;
  tier: ConfidenceTier;
  reason: string;
  alternatives: AmbiguityOption[];
}

// ─── Execution Plan ──────────────────────────────────────────

export interface ExecutionPlan {
  thresholds: ConfidenceThresholds;
  autoItems: EvaluatedItem[];
  warnItems: EvaluatedItem[];
  blockedItems: EvaluatedItem[];
  summary: {
    total: number;
    autoCount: number;
    warnCount: number;
    blockedCount: number;
    canProceed: boolean;
  };
}

// ─── Interactive View (for UI rendering) ─────────────────────

export interface InteractiveAction {
  label: string;
  /** CLI 命令或回调标识 */
  command: string;
}

export interface InteractiveOption {
  itemId: string;
  section: string;
  title: string;
  confidence: number;
  tier: ConfidenceTier;
  reason: string;
  alternatives: AmbiguityOption[];
  actions: {
    explain: InteractiveAction;
    select: InteractiveAction;
  };
}

export interface InteractiveExecutionView {
  /** 可直接执行的条目 id 列表 */
  readyToExecute: string[];
  /** 需要注意但允许执行的条目（带选项） */
  warnings: InteractiveOption[];
  /** 被拒绝执行的条目（必须用户选择） */
  blocked: InteractiveOption[];
  overallStatus: "proceed" | "needs-attention" | "blocked";
  message: string;
}
