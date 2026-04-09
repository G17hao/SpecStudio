import { ArtifactValidationIssue, ArtifactValidationReport, FeedbackBlockingItem, FeedbackEvidenceItem, FeedbackRoute, ImplementationFeedbackReport } from "./model";
import { resolveArtifactSchemaPath, validateDocumentAgainstSchema } from "./schemaValidation";

export function validateFeedbackReport(document: ImplementationFeedbackReport): ArtifactValidationReport {
  const issues: ArtifactValidationIssue[] = [
    ...validateDocumentAgainstSchema(document, resolveArtifactSchemaPath("specstudio-implementation-feedback.schema.yaml")),
  ];
  const idMap = new Map<string, string>();

  validateMeta(document.meta, issues);

  if (!document.summary) {
    issues.push({ severity: "error", path: "summary", message: "Missing summary" });
  }

  if (!document.implementationAttempt?.id) {
    issues.push({ severity: "error", path: "implementationAttempt.id", message: "Missing implementationAttempt.id" });
  }
  if (!document.implementationAttempt?.status) {
    issues.push({ severity: "error", path: "implementationAttempt.status", message: "Missing implementationAttempt.status" });
  }

  trackId(document.implementationAttempt?.id, "implementationAttempt", idMap, issues);
  validateBlockingItems(document.blockingItems ?? [], idMap, issues);
  validateEvidenceItems(document.evidence ?? [], idMap, issues);
  validateRoutes(document.suggestedRoutes ?? [], idMap, issues);

  return {
    ok: issues.every((issue) => issue.severity !== "error"),
    issues,
    stats: {
      totalEntries: 1 + (document.blockingItems?.length ?? 0) + (document.evidence?.length ?? 0) + (document.suggestedRoutes?.length ?? 0),
      uniqueIds: idMap.size,
      warnings: issues.filter((issue) => issue.severity === "warning").length,
    },
  };
}

function validateMeta(meta: ImplementationFeedbackReport["meta"], issues: ArtifactValidationIssue[]): void {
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

function validateBlockingItems(items: FeedbackBlockingItem[], idMap: Map<string, string>, issues: ArtifactValidationIssue[]): void {
  items.forEach((item, index) => {
    const path = `blockingItems[${index}]`;
    trackId(item.id, path, idMap, issues);
    if (!item.title) {
      issues.push({ severity: "error", path: `${path}.title`, message: "Missing blocking item title" });
    }
    if (!item.status) {
      issues.push({ severity: "error", path: `${path}.status`, message: "Missing blocking item status" });
    }
    if (!item.reason) {
      issues.push({ severity: "error", path: `${path}.reason`, message: "Missing blocking item reason" });
    }
    if (!item.impactScope || item.impactScope.length === 0) {
      issues.push({ severity: "warning", path: `${path}.impactScope`, message: "Blocking item should declare impact scope" });
    }
  });
}

function validateEvidenceItems(items: FeedbackEvidenceItem[], idMap: Map<string, string>, issues: ArtifactValidationIssue[]): void {
  items.forEach((item, index) => {
    const path = `evidence[${index}]`;
    trackId(item.id, path, idMap, issues);
    if (!item.title) {
      issues.push({ severity: "error", path: `${path}.title`, message: "Missing evidence title" });
    }
    if (!item.status) {
      issues.push({ severity: "error", path: `${path}.status`, message: "Missing evidence status" });
    }
    if (!item.summary) {
      issues.push({ severity: "error", path: `${path}.summary`, message: "Missing evidence summary" });
    }
  });
}

function validateRoutes(items: FeedbackRoute[], idMap: Map<string, string>, issues: ArtifactValidationIssue[]): void {
  items.forEach((item, index) => {
    const path = `suggestedRoutes[${index}]`;
    trackId(item.id, path, idMap, issues);
    if (!item.title) {
      issues.push({ severity: "error", path: `${path}.title`, message: "Missing route title" });
    }
    if (!item.target) {
      issues.push({ severity: "error", path: `${path}.target`, message: "Missing route target" });
    }
    if (!item.suggestedAction) {
      issues.push({ severity: "error", path: `${path}.suggestedAction`, message: "Missing route suggestedAction" });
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