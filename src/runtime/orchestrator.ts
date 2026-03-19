import { DomainObject, IntentIrDocument, OrchestrationRequest, OrchestrationResult } from "../ir/model";

const stageAgentPreferences: Record<string, string[]> = {
  intake: ["object.intent-intake-agent", "object.readable-modeling-agent"],
  modeling: ["object.readable-modeling-agent"],
  normalize: ["object.structured-normalization-agent"],
  sync: ["object.sync-agent"],
  review: ["object.review-agent"],
  propose: ["object.proposal-agent", "object.review-agent"],
  compile: ["object.codegen-agent"],
};

export function orchestrateIntent(document: IntentIrDocument, request: OrchestrationRequest): OrchestrationResult {
  const availableAgents = new Set(document.domainObjects.filter(isAgent).map((item) => item.id));
  const preferredAgents = stageAgentPreferences[request.workflowStage] ?? ["object.readable-modeling-agent"];
  const nextAgent = preferredAgents.find((agentId) => availableAgents.has(agentId)) ?? preferredAgents[0];
  const reviewRequired = request.userAction.highRisk === true || request.workflowStage === "propose";
  const blockingIssues = collectBlockingIssues(document, request.workflowStage);

  return {
    nextAgent,
    executionContext: {
      intentId: document.meta.id,
      workflowStage: request.workflowStage,
      userActionType: request.userAction.type,
      pendingDiffCount: request.pendingDiffs?.length ?? 0,
      availableAgents: [...availableAgents],
    },
    reviewRequired,
    proposedStatePatch: {
      workflowStage: request.workflowStage,
      touchedAt: new Date().toISOString(),
      requestedBy: request.userAction.type,
    },
    blockingIssues,
  };
}

function isAgent(item: DomainObject): boolean {
  return item.kind === "agent";
}

function collectBlockingIssues(document: IntentIrDocument, workflowStage: string): string[] {
  const draftCriticalInvariants = document.invariants
    .filter((item) => item.severity === "critical" && item.status === "draft")
    .map((item) => item.id);

  const draftOpenIssues = workflowStage === "compile"
    ? document.openIssues.filter((item) => item.blocking).map((item) => item.id)
    : [];

  return [...draftCriticalInvariants, ...draftOpenIssues];
}
