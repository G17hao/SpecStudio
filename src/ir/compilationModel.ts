import { IntentIrDocument } from "./model";

export type IntentIrSectionKey = Exclude<keyof IntentIrDocument, "meta">;

export interface CompilationArtifact {
  id: string;
  kind: string;
  path: string;
  ownerSection: IntentIrSectionKey;
  ownerItems: string[];
  generationMode: string;
  required: boolean;
}

export interface CompilationMappings {
  domainObjectMappings?: Record<string, { codeEntity: string }>;
  behaviorMappings?: Record<string, { codeEntity: string }>;
  interfaceMappings?: Record<string, { codeEntity: string }>;
  acceptanceMappings?: Record<string, { validationKind: string }>;
}

export interface CompilationSpec {
  target: {
    projectType: string;
    generationMode: string;
    entryArtifacts: string[];
    runtimeGoal: string;
  };
  stack: {
    language: string;
    runtime: string;
    runtimeVersion: string;
    moduleSystem: string;
    packageManager: string;
    buildTool: string;
    testFramework?: string;
    lintTool?: string;
    formatTool?: string;
    externalDependencies?: string[];
  };
  workspace: {
    rootStrategy: string;
    repoTopology?: Record<string, string>;
    sourceRoot: string;
    testRoot: string;
    buildOutputRoot: string;
    generatedRoot: string;
    manualRoot: string;
    configFiles: string[];
  };
  artifacts: CompilationArtifact[];
  mappings: CompilationMappings;
  generationPolicy: {
    allowOverwrite: boolean;
    allowPatchExisting: boolean;
    allowTodoPlaceholders: boolean;
    overwriteScope?: string;
    protectedPaths?: string[];
    generatedFileHeader: boolean;
    idempotencyRequirement: boolean;
  };
  validationPolicy: {
    requiredChecks: string[];
    buildCommand?: string;
    testCommand?: string;
    lintCommand?: string;
    successCriteria?: string[];
    failureHandling?: string;
  };
  gating: {
    blockOnDraftItems: string | boolean;
    draftBlockingSections?: IntentIrSectionKey[];
    allowedDraftItemIds?: string[];
    blockOnUnconfirmedItems: boolean;
    blockOnOpenIssues: boolean;
    allowedOpenIssueKinds?: string[];
    requiredConfirmations?: IntentIrSectionKey[];
    rejectionOutput?: string[];
  };
}

export interface CompilationSpecDocument {
  compilation: CompilationSpec;
}

export interface CompilationReadinessReport {
  ok: boolean;
  blockingItems: string[];
  summary: {
    status: string;
    blockingItemCount: number;
    requiredChecks: string[];
    generatedRoot: string;
  };
}

export interface GeneratedFileRecord {
  path: string;
  description: string;
}

export interface GenerationResult {
  outRoot: string;
  generatedFiles: GeneratedFileRecord[];
  readiness: CompilationReadinessReport;
}