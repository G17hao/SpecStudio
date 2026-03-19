export interface IntentIrMeta {
  id: string;
  name: string;
  version: string;
  protocolVersion: string;
  status: string;
  owners: string[];
  createdAt?: string;
  updatedAt?: string;
  sources?: string[];
  extensions?: string[];
}

export interface IntentIrAttribute {
  name: string;
  valueType?: string;
  required?: boolean;
  type?: string;
  description?: string;
}

export interface IntentIrAlternative {
  optionId: string;
  label: string;
  description?: string;
  confidence?: number;
}

export interface IntentIrCommonItem {
  id: string;
  type: string;
  title?: string;
  name?: string;
  description?: string;
  status: string;
  origin?: string;
  confidence?: number;
  maturity?: string;
  confirmation?: string;
  alternatives?: IntentIrAlternative[];
  assumptions?: string[];
}

export interface Goal extends IntentIrCommonItem {
  priority?: string;
  successCriteria?: string[];
  verification?: string[];
}

export interface DomainObject extends IntentIrCommonItem {
  kind: string;
  attributes?: IntentIrAttribute[];
  lifecycle?: string[];
}

export interface Invariant extends IntentIrCommonItem {
  severity?: string;
  verification?: string[];
}

export interface Behavior extends IntentIrCommonItem {
  trigger?: string;
  flow?: string[];
  failureMode?: string[];
  rollback?: string[];
}

export interface Constraint extends IntentIrCommonItem {
  metric?: string;
  threshold?: string;
  priority?: string;
  verification?: string[];
}

export interface InterfaceDefinition extends IntentIrCommonItem {
  kind: string;
  contract?: string;
  inputs?: IntentIrAttribute[];
  outputs?: IntentIrAttribute[];
  versioning?: string;
  compatibility?: string;
}

export interface Acceptance extends IntentIrCommonItem {
  method?: string;
  expectedResult?: string;
  linkedItems?: string[];
}

export interface Decision extends IntentIrCommonItem {
  context?: string;
  decision?: string;
  tradeoffs?: string[];
}

export interface OpenIssue extends IntentIrCommonItem {
  kind?: string;
  blocking?: boolean;
  neededInput?: string[];
  owner?: string;
  recommendation?: string[];
}

export interface IntentIrDocument {
  meta: IntentIrMeta;
  goals: Goal[];
  domainObjects: DomainObject[];
  invariants: Invariant[];
  behaviors: Behavior[];
  constraints: Constraint[];
  interfaces: InterfaceDefinition[];
  acceptance: Acceptance[];
  decisions: Decision[];
  openIssues: OpenIssue[];
}

export interface ValidationIssue {
  severity: "error" | "warning";
  message: string;
  path: string;
}

export interface ValidationReport {
  ok: boolean;
  issues: ValidationIssue[];
  stats: {
    totalItems: number;
    uniqueIds: number;
    unresolvedReferences: number;
  };
}

export interface IntentIrSummary {
  meta: IntentIrMeta;
  counts: Record<string, number>;
  agentIds: string[];
  activeGoals: string[];
  draftItems: string[];
}

export interface UserAction {
  type: string;
  payload?: Record<string, unknown>;
  highRisk?: boolean;
}

export interface OrchestrationRequest {
  currentIntentState?: Record<string, unknown>;
  userAction: UserAction;
  workflowStage: string;
  pendingDiffs?: Array<Record<string, unknown>>;
}

export interface OrchestrationResult {
  nextAgent: string;
  executionContext: Record<string, unknown>;
  reviewRequired: boolean;
  proposedStatePatch?: Record<string, unknown>;
  blockingIssues?: string[];
}

export interface DeliveryRequest {
  intentCommitRef: string;
  changedReadableDocs: string[];
  previousStructuredStateRef?: string;
  codebaseTargetRef: string;
}

export interface DeliveryStage {
  name: string;
  description: string;
  dependsOn?: string;
  stopsOnFailure: boolean;
}

export interface DeliveryPlan {
  structuredCommitRef: string;
  codePatchRef: string;
  pipelineStatus: "success" | "proposal-required" | "failed";
  stages: DeliveryStage[];
  failureReport: {
    possibleFailurePoints: string[];
    retryStrategy: string[];
  };
}

export type DiffRiskLevel = "low" | "medium" | "high";

export interface IntentIrFieldChange {
  path: string;
  currentValue?: unknown;
  proposedValue?: unknown;
  risk: DiffRiskLevel;
  reason: string;
  requiresConfirmation: boolean;
}

export interface IntentIrItemDiff {
  section: keyof IntentIrDocument;
  itemId: string;
  action: "create" | "update" | "delete";
  risk: DiffRiskLevel;
  requiresConfirmation: boolean;
  changes: IntentIrFieldChange[];
}

export interface IntentIrDiffReport {
  summary: {
    created: number;
    updated: number;
    deleted: number;
    highRisk: number;
    confirmationRequired: number;
  };
  items: IntentIrItemDiff[];
}

export interface UnsupportedReadableBlock {
  itemId: string;
  label: string;
  itemCount?: number;
  textPreview?: string;
}

export interface IntentIrProposal {
  proposalId: string;
  itemId: string;
  section: keyof IntentIrDocument;
  rationale: string;
  risk: DiffRiskLevel;
  requiresConfirmation: boolean;
}

export interface IntentIrProposalReport {
  proposedDocument: IntentIrDocument;
  diffReport: IntentIrDiffReport;
  proposals: IntentIrProposal[];
  unsupportedReadableBlocks: UnsupportedReadableBlock[];
}

export interface MaterializeResult {
  outputDocument: IntentIrDocument;
  appliedDiff: IntentIrDiffReport;
  skippedDiff: IntentIrDiffReport;
  outputPath?: string;
  validation: ValidationReport;
}

export interface SyncResult {
  status: "synced" | "proposal-required" | "invalid";
  proposalReport: IntentIrProposalReport;
  materializeResult: MaterializeResult;
}
