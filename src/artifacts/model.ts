export interface ArtifactDocumentMeta {
  id: string;
  name: string;
  status: string;
  source: string;
  linkedReadableDoc?: string;
  linkedStructuredState?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ImplementationAttempt {
  id: string;
  status: string;
  goals: string[];
  outcomes: string[];
}

export interface FeedbackBlockingItem {
  id: string;
  title: string;
  status: string;
  reason: string;
  impactScope: string[];
  suggestedAlternatives?: string[];
  linkedItems?: string[];
  suggestedRoute?: string;
}

export interface FeedbackEvidenceItem {
  id: string;
  title: string;
  status: string;
  summary: string;
  command?: string;
  artifactPaths?: string[];
}

export interface FeedbackRoute {
  id: string;
  title: string;
  target: string;
  status: string;
  suggestedAction: string;
  linkedItems?: string[];
}

export interface ImplementationFeedbackReport {
  meta: ArtifactDocumentMeta;
  summary: string;
  implementationAttempt: ImplementationAttempt;
  blockingItems: FeedbackBlockingItem[];
  evidence: FeedbackEvidenceItem[];
  suggestedRoutes: FeedbackRoute[];
}

export interface DecisionOption {
  optionId: string;
  label: string;
  description?: string;
  impactScope?: string[];
  recommended?: boolean;
}

export interface PendingDecisionRecord {
  id: string;
  title: string;
  status: string;
  context: string;
  options: DecisionOption[];
  recommendedOptionId?: string;
  linkedItems?: string[];
}

export interface ConfirmedDecisionRecord {
  id: string;
  title: string;
  status: string;
  context?: string;
  decision: string;
  rationale: string;
  linkedItems?: string[];
}

export interface DecisionConfirmation {
  id: string;
  title: string;
  status: string;
  confirmedBy: string;
  confirmedAt?: string;
  linkedDecisions: string[];
  notes?: string;
}

export interface DecisionRecordDocument {
  meta: ArtifactDocumentMeta;
  summary: string;
  pendingDecisions: PendingDecisionRecord[];
  confirmedDecisions: ConfirmedDecisionRecord[];
  confirmations: DecisionConfirmation[];
}

export interface ArtifactValidationIssue {
  severity: "error" | "warning";
  path: string;
  message: string;
}

export interface ArtifactValidationReport {
  ok: boolean;
  issues: ArtifactValidationIssue[];
  stats: {
    totalEntries: number;
    uniqueIds: number;
    warnings: number;
  };
}

export interface FeedbackReportSummary {
  meta: ArtifactDocumentMeta;
  blockingItemCount: number;
  evidenceCount: number;
  suggestedRouteCount: number;
}

export interface DecisionRecordSummary {
  meta: ArtifactDocumentMeta;
  pendingDecisionCount: number;
  confirmedDecisionCount: number;
  confirmationCount: number;
}