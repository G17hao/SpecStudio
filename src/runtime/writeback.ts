import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DecisionConfirmation, DecisionRecordDocument, FeedbackEvidenceItem, ImplementationFeedbackReport } from "../artifacts/model";
import { dumpDecisionRecord, dumpFeedbackReport } from "../artifacts/io";
import { WorkbenchView } from "./workbench";

export function applyRecommendedDecisions(
  record: DecisionRecordDocument,
  options?: { confirmedBy?: string; notes?: string },
): DecisionRecordDocument {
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
          decision: selectedOption?.label ?? "accepted",
          rationale: selectedOption?.description ?? "Applied the recommended option from the workbench.",
          linkedItems: item.linkedItems,
        };
      }),
  ];

  const confirmations = [
    ...record.confirmations,
    buildDecisionConfirmation(promoted.map((item) => item.id), options?.confirmedBy, options?.notes),
  ];

  return {
    ...record,
    summary: promoted.length > 0
      ? `Applied ${promoted.length} recommended decision option(s) from the workbench.`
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

export function resolveFeedbackBlockingItems(
  report: ImplementationFeedbackReport,
  options?: { note?: string },
): ImplementationFeedbackReport {
  const resolvedBlockingItems = report.blockingItems.map((item) => ({
    ...item,
    status: item.status === "resolved" ? item.status : "resolved",
  }));
  const note = options?.note ?? "Marked as handled from the SpecStudio workbench.";
  const evidenceItem: FeedbackEvidenceItem = {
    id: `evidence.resolve.${Date.now()}`,
    title: "Workbench marked current blocking items as handled",
    status: "active",
    summary: note,
  };

  return {
    ...report,
    summary: "Current blocking items were acknowledged from the workbench and need follow-up verification.",
    blockingItems: resolvedBlockingItems,
    evidence: [...report.evidence, evidenceItem],
    meta: {
      ...report.meta,
      status: resolvedBlockingItems.some((item) => item.status !== "resolved") ? report.meta.status : "resolved",
      updatedAt: new Date().toISOString(),
    },
  };
}

export function buildClarificationTemplate(view: WorkbenchView): string {
  const lines = [
    `# Clarification Template: ${view.metadata.readableTitle}`,
    "",
    `- intentId: ${view.metadata.intentId}`,
    `- stage: ${view.metadata.stage}`,
    `- evaluationStatus: ${view.panels.submissionEvaluator.evaluationStatus}`,
    "",
    "## Pending Clarifications",
    "",
  ];

  if (view.panels.submissionEvaluator.clarificationQuestions.length === 0) {
    lines.push("当前没有待澄清问题。", "");
  } else {
    for (const question of view.panels.submissionEvaluator.clarificationQuestions) {
      lines.push(
        `### ${question.questionId}`,
        "",
        `- source: ${question.source}`,
        `- priority: ${question.priority}`,
        `- question: ${question.question}`,
        `- reason: ${question.reason}`,
        `- suggestedAnswer: ${question.suggestedAnswer ?? ""}`,
        "",
        "回答：",
        "",
        "1. ",
        "",
      );
    }
  }

  lines.push("## Next Actions", "", ...view.nextActions.map((action, index) => `${index + 1}. ${action}`));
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
): DecisionConfirmation {
  return {
    id: `confirmation.${Date.now()}`,
    title: "Workbench applied recommended decisions",
    status: "active",
    confirmedBy: confirmedBy ?? "user",
    confirmedAt: new Date().toISOString(),
    linkedDecisions,
    notes,
  };
}