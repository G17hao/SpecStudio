import { FeedbackReportSummary, ImplementationFeedbackReport } from "./model";

export function summarizeFeedbackReport(document: ImplementationFeedbackReport): FeedbackReportSummary {
  return {
    meta: document.meta,
    blockingItemCount: document.blockingItems.length,
    evidenceCount: document.evidence.length,
    suggestedRouteCount: document.suggestedRoutes.length,
  };
}