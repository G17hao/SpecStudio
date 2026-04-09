import {
  Acceptance,
  Behavior,
  Constraint,
  Decision,
  DomainObject,
  Goal,
  IntentIrDocument,
  InterfaceDefinition,
  Invariant,
  OpenIssue,
  ValidationIssue,
  ValidationReport,
} from "./model";

type SectionItem = Goal | DomainObject | Invariant | Behavior | Constraint | InterfaceDefinition | Acceptance | Decision | OpenIssue;

export function validateIntentIr(document: IntentIrDocument): ValidationReport {
  const issues: ValidationIssue[] = [];
  const allItems = collectItems(document);
  const idMap = new Map<string, string>();

  validateMeta(document, issues);

  allItems.forEach(({ item, path }) => {
    if (!item.id) {
      issues.push({ severity: "error", message: "Missing item id", path });
      return;
    }

    if (idMap.has(item.id)) {
      issues.push({
        severity: "error",
        message: `Duplicate id ${item.id}`,
        path,
      });
    } else {
      idMap.set(item.id, path);
    }

    if (!item.status) {
      issues.push({ severity: "error", message: "Missing status", path });
    }

    if (!item.type) {
      issues.push({ severity: "error", message: "Missing type", path });
    }
  });

  const unresolvedReferences = validateReferences(document, idMap, issues);
  validateCrossSectionClosure(document, idMap, issues);

  return {
    ok: issues.every((issue) => issue.severity !== "error"),
    issues,
    stats: {
      totalItems: allItems.length,
      uniqueIds: idMap.size,
      unresolvedReferences,
    },
  };
}

function validateCrossSectionClosure(
  document: IntentIrDocument,
  idMap: Map<string, string>,
  issues: ValidationIssue[],
): void {
  const acceptanceCoverage = new Map<string, string[]>();

  document.acceptance.forEach((item, index) => {
    const path = `acceptance[${index}]`;
    if (!item.method) {
      issues.push({ severity: "warning", message: "Acceptance item should declare method", path: `${path}.method` });
    }
    if (!item.expectedResult) {
      issues.push({ severity: "warning", message: "Acceptance item should declare expectedResult", path: `${path}.expectedResult` });
    }
    if (!item.linkedItems || item.linkedItems.length === 0) {
      issues.push({ severity: "warning", message: "Acceptance item should link back to at least one requirement item", path: `${path}.linkedItems` });
      return;
    }

    for (const linkedItem of item.linkedItems) {
      if (!idMap.has(linkedItem)) {
        continue;
      }
      const coveredBy = acceptanceCoverage.get(linkedItem) ?? [];
      coveredBy.push(item.id);
      acceptanceCoverage.set(linkedItem, coveredBy);
    }
  });

  document.goals.forEach((item, index) => {
    if (!item.verification || item.verification.length === 0) {
      issues.push({ severity: "warning", message: "Goal should declare verification coverage", path: `goals[${index}].verification` });
    }
  });

  document.invariants.forEach((item, index) => {
    if (!item.verification || item.verification.length === 0) {
      issues.push({ severity: "warning", message: "Invariant should declare verification coverage", path: `invariants[${index}].verification` });
    }
  });

  document.constraints.forEach((item, index) => {
    if (!item.verification || item.verification.length === 0) {
      issues.push({ severity: "warning", message: "Constraint should declare verification coverage", path: `constraints[${index}].verification` });
    }
  });

  document.behaviors.forEach((item, index) => {
    if ((item.status === "active" || item.status === "draft") && !acceptanceCoverage.has(item.id)) {
      issues.push({ severity: "warning", message: "Behavior should be covered by acceptance linkedItems", path: `behaviors[${index}].id` });
    }
  });

  document.interfaces.forEach((item, index) => {
    if ((item.status === "active" || item.status === "draft") && !acceptanceCoverage.has(item.id)) {
      issues.push({ severity: "warning", message: "Interface should be covered by acceptance linkedItems", path: `interfaces[${index}].id` });
    }
    if (!item.contract) {
      issues.push({ severity: "warning", message: "Interface should declare contract", path: `interfaces[${index}].contract` });
    }
  });
}

function validateMeta(document: IntentIrDocument, issues: ValidationIssue[]): void {
  if (!document.meta?.id) {
    issues.push({ severity: "error", message: "Missing meta.id", path: "meta.id" });
  }

  if (!document.meta?.name) {
    issues.push({ severity: "error", message: "Missing meta.name", path: "meta.name" });
  }
}

function collectItems(document: IntentIrDocument): Array<{ item: SectionItem; path: string }> {
  return [
    ...document.goals.map((item, index) => ({ item, path: `goals[${index}]` })),
    ...document.domainObjects.map((item, index) => ({ item, path: `domainObjects[${index}]` })),
    ...document.invariants.map((item, index) => ({ item, path: `invariants[${index}]` })),
    ...document.behaviors.map((item, index) => ({ item, path: `behaviors[${index}]` })),
    ...document.constraints.map((item, index) => ({ item, path: `constraints[${index}]` })),
    ...document.interfaces.map((item, index) => ({ item, path: `interfaces[${index}]` })),
    ...document.acceptance.map((item, index) => ({ item, path: `acceptance[${index}]` })),
    ...document.decisions.map((item, index) => ({ item, path: `decisions[${index}]` })),
    ...document.openIssues.map((item, index) => ({ item, path: `openIssues[${index}]` })),
  ];
}

function validateReferences(
  document: IntentIrDocument,
  idMap: Map<string, string>,
  issues: ValidationIssue[],
): number {
  let unresolvedReferences = 0;

  const referenceGroups: Array<{ refs?: string[]; path: string }> = [
    ...document.goals.map((goal, index) => ({ refs: goal.verification, path: `goals[${index}].verification` })),
    ...document.invariants.map((invariant, index) => ({ refs: invariant.verification, path: `invariants[${index}].verification` })),
    ...document.constraints.map((constraint, index) => ({ refs: constraint.verification, path: `constraints[${index}].verification` })),
    ...document.acceptance.map((item, index) => ({ refs: item.linkedItems, path: `acceptance[${index}].linkedItems` })),
  ];

  for (const group of referenceGroups) {
    for (const reference of group.refs ?? []) {
      if (!idMap.has(reference)) {
        unresolvedReferences += 1;
        issues.push({
          severity: "warning",
          message: `Unresolved reference ${reference}`,
          path: group.path,
        });
      }
    }
  }

  return unresolvedReferences;
}
