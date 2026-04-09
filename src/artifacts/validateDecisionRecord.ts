import {
  ArtifactValidationIssue,
  ArtifactValidationReport,
  ConfirmedDecisionRecord,
  DecisionConfirmation,
  DecisionRecordDocument,
  PendingDecisionRecord,
} from "./model";
import { resolveArtifactSchemaPath, validateDocumentAgainstSchema } from "./schemaValidation";

export function validateDecisionRecord(document: DecisionRecordDocument): ArtifactValidationReport {
  const issues: ArtifactValidationIssue[] = [
    ...validateDocumentAgainstSchema(document, resolveArtifactSchemaPath("specstudio-decision-record.schema.yaml")),
  ];
  const idMap = new Map<string, string>();
  const decisionIds = new Set<string>();

  validateMeta(document.meta, issues);

  if (!document.summary) {
    issues.push({ severity: "error", path: "summary", message: "Missing summary" });
  }

  validatePendingDecisions(document.pendingDecisions ?? [], idMap, decisionIds, issues);
  validateConfirmedDecisions(document.confirmedDecisions ?? [], idMap, decisionIds, issues);
  validateConfirmations(document.confirmations ?? [], idMap, decisionIds, issues);

  return {
    ok: issues.every((issue) => issue.severity !== "error"),
    issues,
    stats: {
      totalEntries: (document.pendingDecisions?.length ?? 0) + (document.confirmedDecisions?.length ?? 0) + (document.confirmations?.length ?? 0),
      uniqueIds: idMap.size,
      warnings: issues.filter((issue) => issue.severity === "warning").length,
    },
  };
}

function validateMeta(meta: DecisionRecordDocument["meta"], issues: ArtifactValidationIssue[]): void {
  if (!meta?.id) {
    issues.push({ severity: "error", path: "meta.id", message: "Missing meta.id" });
  }
  if (!meta?.name) {
    issues.push({ severity: "error", path: "meta.name", message: "Missing meta.name" });
  }
  if (!meta?.status) {
    issues.push({ severity: "error", path: "meta.status", message: "Missing meta.status" });
  }
  if (!meta?.source) {
    issues.push({ severity: "error", path: "meta.source", message: "Missing meta.source" });
  }
}

function validatePendingDecisions(
  items: PendingDecisionRecord[],
  idMap: Map<string, string>,
  decisionIds: Set<string>,
  issues: ArtifactValidationIssue[],
): void {
  items.forEach((item, index) => {
    const path = `pendingDecisions[${index}]`;
    trackId(item.id, path, idMap, issues);
    decisionIds.add(item.id);

    if (!item.title) {
      issues.push({ severity: "error", path: `${path}.title`, message: "Missing pending decision title" });
    }
    if (!item.context) {
      issues.push({ severity: "error", path: `${path}.context`, message: "Missing pending decision context" });
    }
    if (!item.options || item.options.length === 0) {
      issues.push({ severity: "error", path: `${path}.options`, message: "Pending decision must include options" });
      return;
    }

    const optionIds = new Set(item.options.map((option) => option.optionId));
    if (item.recommendedOptionId && !optionIds.has(item.recommendedOptionId)) {
      issues.push({
        severity: "error",
        path: `${path}.recommendedOptionId`,
        message: `recommendedOptionId ${item.recommendedOptionId} does not exist in options`,
      });
    }
  });
}

function validateConfirmedDecisions(
  items: ConfirmedDecisionRecord[],
  idMap: Map<string, string>,
  decisionIds: Set<string>,
  issues: ArtifactValidationIssue[],
): void {
  items.forEach((item, index) => {
    const path = `confirmedDecisions[${index}]`;
    trackId(item.id, path, idMap, issues);
    decisionIds.add(item.id);

    if (!item.title) {
      issues.push({ severity: "error", path: `${path}.title`, message: "Missing confirmed decision title" });
    }
    if (!item.decision) {
      issues.push({ severity: "error", path: `${path}.decision`, message: "Missing confirmed decision text" });
    }
    if (!item.rationale) {
      issues.push({ severity: "warning", path: `${path}.rationale`, message: "Confirmed decision should include rationale" });
    }
  });
}

function validateConfirmations(
  items: DecisionConfirmation[],
  idMap: Map<string, string>,
  decisionIds: Set<string>,
  issues: ArtifactValidationIssue[],
): void {
  items.forEach((item, index) => {
    const path = `confirmations[${index}]`;
    trackId(item.id, path, idMap, issues);

    if (!item.title) {
      issues.push({ severity: "error", path: `${path}.title`, message: "Missing confirmation title" });
    }
    if (!item.confirmedBy) {
      issues.push({ severity: "warning", path: `${path}.confirmedBy`, message: "Confirmation should identify confirmedBy" });
    }
    for (const linkedDecision of item.linkedDecisions ?? []) {
      if (!decisionIds.has(linkedDecision)) {
        issues.push({
          severity: "warning",
          path: `${path}.linkedDecisions`,
          message: `Linked decision ${linkedDecision} is not declared in this record`,
        });
      }
    }
  });
}

function trackId(id: string | undefined, path: string, idMap: Map<string, string>, issues: ArtifactValidationIssue[]): void {
  if (!id) {
    issues.push({ severity: "error", path, message: "Missing id" });
    return;
  }

  if (idMap.has(id)) {
    issues.push({ severity: "error", path, message: `Duplicate id ${id}` });
    return;
  }

  idMap.set(id, path);
}