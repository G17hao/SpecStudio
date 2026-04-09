import { DecisionRecordDocument, DecisionRecordSummary } from "./model";

export function summarizeDecisionRecord(document: DecisionRecordDocument): DecisionRecordSummary {
  return {
    meta: document.meta,
    pendingDecisionCount: document.pendingDecisions.length,
    confirmedDecisionCount: document.confirmedDecisions.length,
    confirmationCount: document.confirmations.length,
  };
}