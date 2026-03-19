import { IntentIrCommonItem, IntentIrDocument } from "../ir/model";
import {
  AmbiguityOption,
  ConfidenceThresholds,
  ConfidenceTier,
  DEFAULT_CONFIDENCE_THRESHOLDS,
  EvaluatedItem,
  ExecutionPlan,
  InteractiveExecutionView,
  InteractiveOption,
} from "../ir/confidenceModel";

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

// ─── Public API ──────────────────────────────────────────────

export function evaluateConfidence(
  document: IntentIrDocument,
  thresholds: ConfidenceThresholds = DEFAULT_CONFIDENCE_THRESHOLDS,
): ExecutionPlan {
  const evaluated: EvaluatedItem[] = [];

  for (const section of SECTION_KEYS) {
    for (const item of document[section]) {
      evaluated.push(evaluateItem(section, item, thresholds));
    }
  }

  const autoItems = evaluated.filter((i) => i.tier === "auto");
  const warnItems = evaluated.filter((i) => i.tier === "warn");
  const blockedItems = evaluated.filter((i) => i.tier === "blocked");

  return {
    thresholds,
    autoItems,
    warnItems,
    blockedItems,
    summary: {
      total: evaluated.length,
      autoCount: autoItems.length,
      warnCount: warnItems.length,
      blockedCount: blockedItems.length,
      canProceed: blockedItems.length === 0,
    },
  };
}

export function buildInteractiveView(plan: ExecutionPlan): InteractiveExecutionView {
  const readyToExecute = plan.autoItems.map((i) => i.itemId);

  const warnings = plan.warnItems.map((item) => toInteractiveOption(item));
  const blocked = plan.blockedItems.map((item) => toInteractiveOption(item));

  const overallStatus: InteractiveExecutionView["overallStatus"] =
    blocked.length > 0
      ? "blocked"
      : warnings.length > 0
        ? "needs-attention"
        : "proceed";

  const message = buildStatusMessage(plan, overallStatus);

  return {
    readyToExecute,
    warnings,
    blocked,
    overallStatus,
    message,
  };
}

// ─── Evaluation Logic ────────────────────────────────────────

function evaluateItem(
  section: string,
  item: IntentIrCommonItem,
  thresholds: ConfidenceThresholds,
): EvaluatedItem {
  const rawConfidence = resolveRawConfidence(item);
  const boosted = applyBoosts(rawConfidence, item);
  const clamped = Math.max(0, Math.min(1, boosted));
  const tier = classifyTier(clamped, thresholds);
  const reason = buildReason(item, clamped, tier);
  const alternatives = extractAlternatives(item);

  return {
    itemId: item.id,
    section,
    title: item.title ?? item.name ?? item.id,
    description: item.description,
    confidence: Math.round(clamped * 100) / 100,
    tier,
    reason,
    alternatives,
  };
}

function resolveRawConfidence(item: IntentIrCommonItem): number {
  if (item.confidence !== undefined && item.confidence !== null) {
    return item.confidence;
  }

  switch (item.origin) {
    case "user":
      return 0.95;
    case "imported":
      return 0.75;
    case "llm-inferred":
      return 0.6;
    default:
      return 0.6;
  }
}

function applyBoosts(base: number, item: IntentIrCommonItem): number {
  let score = base;

  if (item.confirmation === "user-confirmed") {
    score = Math.max(score, 0.95);
  }

  if (item.maturity === "confirmed" || item.maturity === "reviewed") {
    score = Math.max(score, 0.85);
  }

  if (item.status === "draft" && item.origin !== "user") {
    score *= 0.9;
  }

  if (item.alternatives && item.alternatives.length > 1) {
    const maxAltConf = Math.max(...item.alternatives.map((a) => a.confidence ?? 0));
    if (maxAltConf > 0 && maxAltConf < score) {
      score *= 0.85;
    }
  }

  return score;
}

function classifyTier(confidence: number, thresholds: ConfidenceThresholds): ConfidenceTier {
  if (confidence >= thresholds.autoExecute) {
    return "auto";
  }
  if (confidence >= thresholds.warnExecute) {
    return "warn";
  }
  return "blocked";
}

function buildReason(item: IntentIrCommonItem, confidence: number, tier: ConfidenceTier): string {
  const parts: string[] = [];

  if (tier === "blocked") {
    parts.push(`置信度 ${(confidence * 100).toFixed(0)}% 低于执行阈值`);
  } else if (tier === "warn") {
    parts.push(`置信度 ${(confidence * 100).toFixed(0)}%，可执行但建议确认`);
  } else {
    parts.push(`置信度 ${(confidence * 100).toFixed(0)}%`);
  }

  if (item.origin === "llm-inferred") {
    parts.push("来源为模型推断");
  }

  if (item.confirmation === "unconfirmed") {
    parts.push("尚未确认");
  }

  if (item.alternatives && item.alternatives.length > 1) {
    parts.push(`存在 ${item.alternatives.length} 个备选方案`);
  }

  if (item.assumptions && item.assumptions.length > 0) {
    parts.push(`基于 ${item.assumptions.length} 条假设`);
  }

  return parts.join("；");
}

function extractAlternatives(item: IntentIrCommonItem): AmbiguityOption[] {
  if (!item.alternatives || item.alternatives.length === 0) {
    return [];
  }

  return item.alternatives.map((alt, index) => ({
    optionId: alt.optionId ?? `${item.id}.alt-${index}`,
    label: alt.label,
    description: alt.description ?? "",
    confidence: alt.confidence ?? 0,
    isDefault: index === 0,
  }));
}

// ─── Interactive View Helpers ────────────────────────────────

function toInteractiveOption(item: EvaluatedItem): InteractiveOption {
  return {
    itemId: item.itemId,
    section: item.section,
    title: item.title,
    confidence: item.confidence,
    tier: item.tier,
    reason: item.reason,
    alternatives: item.alternatives,
    actions: {
      explain: {
        label: "查看说明",
        command: `intent explain ${item.itemId}`,
      },
      select: {
        label: item.alternatives.length > 0 ? "选择方案" : "确认执行",
        command: item.alternatives.length > 0
          ? `intent select ${item.itemId} --option <optionId>`
          : `intent confirm ${item.itemId}`,
      },
    },
  };
}

function buildStatusMessage(
  plan: ExecutionPlan,
  overallStatus: InteractiveExecutionView["overallStatus"],
): string {
  const { autoCount, warnCount, blockedCount, total } = plan.summary;

  switch (overallStatus) {
    case "proceed":
      return `全部 ${total} 项置信度充足，可以直接执行。`;
    case "needs-attention":
      return `${autoCount} 项可直接执行，${warnCount} 项需要注意（已标记警告）。` +
        `可选择直接执行或逐项审查。`;
    case "blocked":
      return `${blockedCount} 项置信度过低，无法自动执行。` +
        `请先在下方列表中完成选择或确认，再继续执行。` +
        (warnCount > 0 ? ` 另有 ${warnCount} 项标记为警告。` : "");
  }
}
