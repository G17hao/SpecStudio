import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DecisionRecordDocument, ImplementationFeedbackReport } from "../artifacts/model";
import {
  CompilationArtifact,
  CompilationReadinessReport,
  CompilationSpecDocument,
  GeneratedFileRecord,
  GenerationResult,
  IntentIrSectionKey,
} from "../ir/compilationModel";
import { DomainObject, IntentIrCommonItem, IntentIrDocument } from "../ir/model";
import { buildIntentItemReference } from "./itemReference";

const SECTION_ORDER: IntentIrSectionKey[] = [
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

export function generateIntentProject(
  document: IntentIrDocument,
  compilationSpecDocument: CompilationSpecDocument,
  options?: { outRoot?: string; feedbackReport?: ImplementationFeedbackReport; decisionRecord?: DecisionRecordDocument },
): GenerationResult {
  const readiness = evaluateCompilationReadiness(document, compilationSpecDocument, options);
  const outRoot = resolveOutRoot(compilationSpecDocument, options?.outRoot);

  if (!readiness.ok) {
    return {
      outRoot,
      generatedFiles: [],
      readiness,
    };
  }

  mkdirSync(outRoot, { recursive: true });

  const generatedFiles = writeGeneratedFiles(document, compilationSpecDocument, outRoot);

  return {
    outRoot,
    generatedFiles,
    readiness,
  };
}

function evaluateCompilationReadiness(
  document: IntentIrDocument,
  compilationSpecDocument: CompilationSpecDocument,
  options?: { feedbackReport?: ImplementationFeedbackReport; decisionRecord?: DecisionRecordDocument },
): CompilationReadinessReport {
  const compilation = compilationSpecDocument.compilation;
  const blockingItems: string[] = [];
  const allowedDraftItemIds = new Set(compilation.gating.allowedDraftItemIds ?? []);

  if (document.meta.status !== "compilable") {
    blockingItems.push(`meta.status:${document.meta.status}`);
  }

  if (compilation.gating.blockOnDraftItems) {
    for (const section of compilation.gating.draftBlockingSections ?? []) {
      for (const item of document[section]) {
        if (item.status === "draft" && !allowedDraftItemIds.has(item.id)) {
          blockingItems.push(`${buildIntentItemReference(section, item.id)}:draft`);
        }
      }
    }
  }

  if (compilation.gating.blockOnUnconfirmedItems) {
    for (const section of compilation.gating.requiredConfirmations ?? []) {
      for (const item of document[section]) {
        if (item.confirmation === "unconfirmed") {
          blockingItems.push(`${buildIntentItemReference(section, item.id)}:unconfirmed`);
        }
      }
    }
  }

  if (compilation.gating.blockOnOpenIssues) {
    const allowedKinds = new Set(compilation.gating.allowedOpenIssueKinds ?? []);
    for (const item of document.openIssues) {
      if (item.status !== "resolved" && !allowedKinds.has(item.kind ?? "")) {
        blockingItems.push(`${buildIntentItemReference("openIssues", item.id)}:${item.status}`);
      }
    }
  }

  const acceptanceMappings = compilation.mappings.acceptanceMappings ?? {};
  const verificationAcceptanceIds = new Set<string>([
    ...document.goals.flatMap((item) => item.verification ?? []),
    ...document.invariants.flatMap((item) => item.verification ?? []),
    ...document.constraints.flatMap((item) => item.verification ?? []),
  ]);

  for (const acceptanceId of verificationAcceptanceIds) {
    const acceptanceItem = document.acceptance.find((item) => item.id === acceptanceId);
    if (!acceptanceItem) {
      blockingItems.push(`${buildIntentItemReference("acceptance", acceptanceId)}:missing`);
      continue;
    }
    if (!acceptanceMappings[acceptanceId]) {
      blockingItems.push(`${buildIntentItemReference("acceptance", acceptanceId)}:missing-mapping`);
    }
    if (!acceptanceItem.method) {
      blockingItems.push(`${buildIntentItemReference("acceptance", acceptanceId)}:missing-method`);
    }
    if (!acceptanceItem.expectedResult) {
      blockingItems.push(`${buildIntentItemReference("acceptance", acceptanceId)}:missing-expected-result`);
    }
  }

  for (const decision of document.decisions) {
    if (decision.status === "draft" || decision.confirmation === "unconfirmed") {
      blockingItems.push(`${buildIntentItemReference("decisions", decision.id)}:unresolved`);
    }
  }

  for (const pendingDecision of options?.decisionRecord?.pendingDecisions ?? []) {
    blockingItems.push(`decisionRecord.${pendingDecision.id}:pending`);
  }

  for (const blockingItem of options?.feedbackReport?.blockingItems ?? []) {
    if (blockingItem.status !== "resolved") {
      blockingItems.push(`feedback.${blockingItem.id}:${blockingItem.status}`);
    }
  }

  return {
    ok: blockingItems.length === 0,
    blockingItems,
    summary: {
      status: document.meta.status,
      blockingItemCount: blockingItems.length,
      requiredChecks: compilation.validationPolicy.requiredChecks,
      generatedRoot: compilation.workspace.generatedRoot,
    },
  };
}

function resolveOutRoot(compilationSpecDocument: CompilationSpecDocument, outRoot?: string): string {
  const configuredRoot = outRoot ?? compilationSpecDocument.compilation.workspace.generatedRoot;
  return path.resolve(process.cwd(), configuredRoot);
}

function writeGeneratedFiles(
  document: IntentIrDocument,
  compilationSpecDocument: CompilationSpecDocument,
  outRoot: string,
): GeneratedFileRecord[] {
  const files: Array<{ relativePath: string; description: string; content: string }> = [
    {
      relativePath: "intent-project.snapshot.ts",
      description: "项目意图快照常量",
      content: renderSnapshotFile(document, compilationSpecDocument),
    },
    {
      relativePath: "intent-project.artifacts.ts",
      description: "编译产物与代码实体映射",
      content: renderArtifactsFile(document, compilationSpecDocument),
    },
    {
      relativePath: "intent-project.compile-gate.ts",
      description: "compile gate 断言与摘要",
      content: renderCompileGateFile(document, compilationSpecDocument),
    },
    {
      relativePath: "index.ts",
      description: "生成模块导出入口",
      content: renderIndexFile(),
    },
  ];

  return files.map((file) => {
    const absolutePath = path.join(outRoot, file.relativePath);
    mkdirSync(path.dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, file.content, "utf8");
    return {
      path: absolutePath,
      description: file.description,
    };
  });
}

function renderSnapshotFile(document: IntentIrDocument, compilationSpecDocument: CompilationSpecDocument): string {
  const snapshot = {
    meta: document.meta,
    target: compilationSpecDocument.compilation.target,
    counts: collectCounts(document),
    activeGoals: document.goals.filter((item) => item.status === "active").map((item) => item.id),
    activeBehaviors: document.behaviors.filter((item) => item.status === "active").map((item) => item.id),
    activeInterfaces: document.interfaces.filter((item) => item.status === "active").map((item) => item.id),
  };

  return [
    "export const intentProjectSnapshot = ",
    `${JSON.stringify(snapshot, null, 2)} as const;`,
    "",
    "export type IntentProjectSnapshot = typeof intentProjectSnapshot;",
    "",
  ].join("\n");
}

function renderArtifactsFile(document: IntentIrDocument, compilationSpecDocument: CompilationSpecDocument): string {
  const artifactView = compilationSpecDocument.compilation.artifacts.map((artifact) => ({
    id: artifact.id,
    kind: artifact.kind,
    path: artifact.path,
    generationMode: artifact.generationMode,
    required: artifact.required,
    ownerSection: artifact.ownerSection,
    ownerItems: artifact.ownerItems,
    ownerCodeEntities: artifact.ownerItems.map((itemId) => resolveCodeEntity(document, compilationSpecDocument, artifact, itemId)),
  }));

  return [
    "export const intentProjectArtifacts = ",
    `${JSON.stringify(artifactView, null, 2)} as const;`,
    "",
    "export type IntentProjectArtifact = (typeof intentProjectArtifacts)[number];",
    "",
  ].join("\n");
}

function renderCompileGateFile(document: IntentIrDocument, compilationSpecDocument: CompilationSpecDocument): string {
  const gate = compilationSpecDocument.compilation.gating;
  const gateView = {
    status: document.meta.status,
    requiredChecks: compilationSpecDocument.compilation.validationPolicy.requiredChecks,
    draftBlockingSections: gate.draftBlockingSections ?? [],
    allowedDraftItemIds: gate.allowedDraftItemIds ?? [],
    requiredConfirmations: gate.requiredConfirmations ?? [],
    rejectionOutput: gate.rejectionOutput ?? [],
  };

  return [
    "export const intentProjectCompileGate = ",
    `${JSON.stringify(gateView, null, 2)} as const;`,
    "",
    "export function assertIntentProjectCompilable(): void {",
    "  if (intentProjectCompileGate.status !== \"compilable\") {",
    "    throw new Error(`Intent project is not compilable: ${intentProjectCompileGate.status}`);",
    "  }",
    "}",
    "",
  ].join("\n");
}

function renderIndexFile(): string {
  return [
    'export * from "./intent-project.snapshot";',
    'export * from "./intent-project.artifacts";',
    'export * from "./intent-project.compile-gate";',
    "",
  ].join("\n");
}

function collectCounts(document: IntentIrDocument): Record<IntentIrSectionKey, number> {
  return SECTION_ORDER.reduce<Record<IntentIrSectionKey, number>>((counts, section) => {
    counts[section] = document[section].length;
    return counts;
  }, {} as Record<IntentIrSectionKey, number>);
}

function resolveCodeEntity(
  document: IntentIrDocument,
  compilationSpecDocument: CompilationSpecDocument,
  artifact: CompilationArtifact,
  itemId: string,
): string {
  const mappings = compilationSpecDocument.compilation.mappings;

  if (artifact.ownerSection === "domainObjects") {
    const ownerItem = findItemById(document, artifact.ownerSection, itemId) as DomainObject | undefined;
    const ownerKind = ownerItem?.kind ?? "unknown";
    return mappings.domainObjectMappings?.[ownerKind]?.codeEntity ?? "unknown";
  }

  if (artifact.ownerSection === "behaviors") {
    return mappings.behaviorMappings?.[itemId]?.codeEntity ?? "unknown";
  }

  if (artifact.ownerSection === "interfaces") {
    return mappings.interfaceMappings?.[itemId]?.codeEntity ?? "unknown";
  }

  if (artifact.ownerSection === "acceptance") {
    return mappings.acceptanceMappings?.[itemId]?.validationKind ?? "unknown";
  }

  return "unknown";
}

function findItemById(
  document: IntentIrDocument,
  section: IntentIrSectionKey,
  itemId: string,
): IntentIrCommonItem | undefined {
  return document[section].find((item) => item.id === itemId);
}