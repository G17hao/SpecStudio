import { IntentIrDocument, IntentIrSummary } from "./model";

export function summarizeIntentIr(document: IntentIrDocument): IntentIrSummary {
  const counts = {
    goals: document.goals.length,
    domainObjects: document.domainObjects.length,
    invariants: document.invariants.length,
    behaviors: document.behaviors.length,
    constraints: document.constraints.length,
    interfaces: document.interfaces.length,
    acceptance: document.acceptance.length,
    decisions: document.decisions.length,
    openIssues: document.openIssues.length,
  };

  return {
    meta: document.meta,
    counts,
    agentIds: document.domainObjects.filter((item) => item.kind === "agent").map((item) => item.id),
    activeGoals: document.goals.filter((item) => item.status === "active").map((item) => item.id),
    draftItems: [
      ...document.domainObjects.filter((item) => item.status === "draft").map((item) => item.id),
      ...document.invariants.filter((item) => item.status === "draft").map((item) => item.id),
      ...document.behaviors.filter((item) => item.status === "draft").map((item) => item.id),
      ...document.interfaces.filter((item) => item.status === "draft").map((item) => item.id),
      ...document.acceptance.filter((item) => item.status === "draft").map((item) => item.id),
      ...document.decisions.filter((item) => item.status === "draft").map((item) => item.id),
      ...document.openIssues.filter((item) => item.status === "draft").map((item) => item.id),
    ],
  };
}
