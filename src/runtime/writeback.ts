import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DecisionConfirmation, DecisionRecordDocument, FeedbackEvidenceItem, ImplementationFeedbackReport } from "../artifacts/model";
import { createI18n } from "../i18n";
import { dumpDecisionRecord, dumpFeedbackReport } from "../artifacts/io";
import { WorkbenchView } from "./workbench";

export function applyRecommendedDecisions(
  record: DecisionRecordDocument,
  options?: { confirmedBy?: string; notes?: string; locale?: string },
): DecisionRecordDocument {
  const i18n = createI18n(options?.locale);
  const promoted = record.pendingDecisions.filter((item) => item.recommendedOptionId);
  if (promoted.length === 0) {
    return record;
  }

  const promotedIds = new Set(promoted.map((item) => item.id));
  const confirmedDecisions = [
    ...record.confirmedDecisions,
    ...promoted
      .filter((item) => !record.confirmedDecisions.some((entry) => entry.id === item.id))
      .map((item) => {
        const selectedOption = item.options.find((option) => option.optionId === item.recommendedOptionId) ?? item.options[0];
        return {
          id: item.id,
          title: item.title,
          status: "active",
          context: item.context,
          decision: selectedOption?.label ?? i18n.text({ en: "accepted", zh: "已接受" }),
          rationale: selectedOption?.description ?? i18n.text({
            en: "Applied the recommended option from the workbench.",
            zh: "已从工作台应用推荐选项。",
          }),
          linkedItems: item.linkedItems,
        };
      }),
  ];

  const confirmations = [
    ...record.confirmations,
    buildDecisionConfirmation(promoted.map((item) => item.id), options?.confirmedBy, options?.notes, options?.locale),
  ];

  return {
    ...record,
    summary: promoted.length > 0
      ? i18n.text({
          en: `Applied ${promoted.length} recommended decision option(s) from the workbench.`,
          zh: `已从工作台应用 ${promoted.length} 个推荐决策选项。`,
        })
      : record.summary,
    pendingDecisions: record.pendingDecisions.filter((item) => !promotedIds.has(item.id)),
    confirmedDecisions,
    confirmations,
    meta: {
      ...record.meta,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function confirmPendingDecision(
  record: DecisionRecordDocument,
  decisionId: string,
  options?: { optionId?: string; confirmedBy?: string; notes?: string; locale?: string },
): DecisionRecordDocument {
  const i18n = createI18n(options?.locale);
  const pendingDecision = record.pendingDecisions.find((item) => item.id === decisionId);
  if (!pendingDecision) {
    return record;
  }

  const selectedOption = pendingDecision.options.find((option) => option.optionId === options?.optionId)
    ?? pendingDecision.options.find((option) => option.optionId === pendingDecision.recommendedOptionId)
    ?? pendingDecision.options[0];
  if (!selectedOption) {
    return record;
  }

  return {
    ...record,
    summary: i18n.text({
      en: `Confirmed decision ${pendingDecision.title} from the SpecStudio workbench.`,
      zh: `已在 SpecStudio 工作台确认决策 ${pendingDecision.title}。`,
    }),
    pendingDecisions: record.pendingDecisions.filter((item) => item.id !== decisionId),
    confirmedDecisions: [
      ...record.confirmedDecisions.filter((item) => item.id !== decisionId),
      {
        id: pendingDecision.id,
        title: pendingDecision.title,
        status: "active",
        context: pendingDecision.context,
        decision: selectedOption.label,
        rationale: selectedOption.description ?? options?.notes ?? i18n.text({
          en: "Confirmed from the SpecStudio workbench.",
          zh: "已在 SpecStudio 工作台确认。",
        }),
        linkedItems: pendingDecision.linkedItems,
      },
    ],
    confirmations: [
      ...record.confirmations,
      buildDecisionConfirmation(
        [decisionId],
        options?.confirmedBy,
        options?.notes ?? i18n.text({
          en: `Selected ${selectedOption.label}.`,
          zh: `已选择 ${selectedOption.label}。`,
        }),
        options?.locale,
      ),
    ],
    meta: {
      ...record.meta,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function resolveFeedbackBlockingItems(
  report: ImplementationFeedbackReport,
  options?: { note?: string; locale?: string },
): ImplementationFeedbackReport {
  const i18n = createI18n(options?.locale);
  const resolvedBlockingItems = report.blockingItems.map((item) => ({
    ...item,
    status: item.status === "resolved" ? item.status : "resolved",
  }));
  const note = options?.note ?? i18n.text({
    en: "Marked as handled from the SpecStudio workbench.",
    zh: "已在 SpecStudio 工作台标记为已处理。",
  });
  const evidenceItem: FeedbackEvidenceItem = {
    id: `evidence.resolve.${Date.now()}`,
    title: i18n.text({
      en: "Workbench marked the current blocking items as handled",
      zh: "工作台已将当前阻塞项标记为已处理",
    }),
    status: "active",
    summary: note,
  };

  return {
    ...report,
    summary: i18n.text({
      en: "Current blocking items were acknowledged from the workbench and still need follow-up verification.",
      zh: "当前阻塞项已在工作台确认处理，仍需后续验证。",
    }),
    blockingItems: resolvedBlockingItems,
    evidence: [...report.evidence, evidenceItem],
    meta: {
      ...report.meta,
      status: resolvedBlockingItems.some((item) => item.status !== "resolved") ? report.meta.status : "resolved",
      updatedAt: new Date().toISOString(),
    },
  };
}

export function updateFeedbackBlockingItemStatus(
  report: ImplementationFeedbackReport,
  blockingItemId: string,
  status: "active" | "resolved",
  options?: { note?: string; locale?: string },
): ImplementationFeedbackReport {
  const i18n = createI18n(options?.locale);
  const target = report.blockingItems.find((item) => item.id === blockingItemId);
  if (!target) {
    return report;
  }

  const nextBlockingItems = report.blockingItems.map((item) =>
    item.id === blockingItemId ? { ...item, status } : item,
  );
  const note = options?.note ?? i18n.text({
    en: `Marked ${target.title} as ${status} from the SpecStudio workbench.`,
    zh: `已在 SpecStudio 工作台将 ${target.title} 标记为${status === "resolved" ? "已处理" : "处理中"}。`,
  });
  const evidenceItem: FeedbackEvidenceItem = {
    id: `evidence.blocking.${blockingItemId}.${Date.now()}`,
    title: i18n.text({
      en: `Workbench updated blocking item ${target.title}`,
      zh: `工作台已更新阻塞项 ${target.title}`,
    }),
    status: "active",
    summary: note,
  };

  return {
    ...report,
    summary: status === "resolved"
      ? i18n.text({
          en: `Blocking item ${target.title} was acknowledged from the workbench and needs follow-up verification.`,
          zh: `阻塞项 ${target.title} 已在工作台确认处理，仍需后续验证。`,
        })
      : i18n.text({
          en: `Blocking item ${target.title} was re-opened from the workbench for continued review.`,
          zh: `阻塞项 ${target.title} 已在工作台重新打开，等待继续审查。`,
        }),
    blockingItems: nextBlockingItems,
    evidence: [...report.evidence, evidenceItem],
    meta: {
      ...report.meta,
      status: nextBlockingItems.some((item) => item.status !== "resolved") ? "blocked" : "resolved",
      updatedAt: new Date().toISOString(),
    },
  };
}

export function buildClarificationTemplate(view: WorkbenchView, options?: { locale?: string }): string {
  const i18n = createI18n(options?.locale);
  const lines = [
    `# ${i18n.text({ en: "Clarification Template", zh: "澄清模板" })}: ${view.metadata.readableTitle}`,
    "",
    `- intentId: ${view.metadata.intentId}`,
    `- ${i18n.text({ en: "stage", zh: "阶段" })}: ${i18n.draftStage(view.metadata.stage)}`,
    `- ${i18n.text({ en: "evaluationStatus", zh: "评估状态" })}: ${i18n.submissionStatus(view.panels.submissionEvaluator.evaluationStatus)}`,
    "",
    `## ${i18n.text({ en: "Pending Clarifications", zh: "待澄清问题" })}`,
    "",
  ];

  if (view.panels.submissionEvaluator.clarificationQuestions.length === 0) {
    lines.push(i18n.text({ en: "There are no pending clarification questions.", zh: "当前没有待澄清问题。" }), "");
  } else {
    for (const question of view.panels.submissionEvaluator.clarificationQuestions) {
      lines.push(
        `### ${question.questionId}`,
        "",
        `- ${i18n.text({ en: "source", zh: "来源" })}: ${question.source}`,
        `- ${i18n.text({ en: "priority", zh: "优先级" })}: ${i18n.priority(question.priority)}`,
        `- ${i18n.text({ en: "question", zh: "问题" })}: ${question.question}`,
        `- ${i18n.text({ en: "reason", zh: "原因" })}: ${question.reason}`,
        `- ${i18n.text({ en: "suggestedAnswer", zh: "建议回答" })}: ${question.suggestedAnswer ?? ""}`,
        "",
        `${i18n.text({ en: "Answer", zh: "回答" })}:`,
        "",
        "1. ",
        "",
      );
    }
  }

  lines.push(`## ${i18n.text({ en: "Next Actions", zh: "下一步" })}`, "", ...view.nextActions.map((action, index) => `${index + 1}. ${action}`));
  return lines.join("\n").trimEnd();
}

export function writeClarificationTemplate(content: string, filePath: string): string {
  const absolutePath = path.resolve(process.cwd(), filePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${content}\n`, "utf8");
  return absolutePath;
}

export function writeDecisionRecordDocument(record: DecisionRecordDocument, filePath: string): string {
  const absolutePath = path.resolve(process.cwd(), filePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${dumpDecisionRecord(record)}\n`, "utf8");
  return absolutePath;
}

export function writeFeedbackReportDocument(report: ImplementationFeedbackReport, filePath: string): string {
  const absolutePath = path.resolve(process.cwd(), filePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${dumpFeedbackReport(report)}\n`, "utf8");
  return absolutePath;
}

function buildDecisionConfirmation(
  linkedDecisions: string[],
  confirmedBy: string | undefined,
  notes: string | undefined,
  locale?: string,
): DecisionConfirmation {
  const i18n = createI18n(locale);
  return {
    id: `confirmation.${Date.now()}`,
    title: i18n.text({
      en: "Workbench applied recommended decisions",
      zh: "工作台已应用推荐决策",
    }),
    status: "active",
    confirmedBy: confirmedBy ?? "user",
    confirmedAt: new Date().toISOString(),
    linkedDecisions,
    notes,
  };
}