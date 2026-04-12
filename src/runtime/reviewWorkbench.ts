import { FeedbackBlockingItem, PendingDecisionRecord } from "../artifacts/model";
import { IntentIrItemDiff } from "../ir/model";
import { ReviewHistoryEntry, getLatestReviewTimestamp, getReviewHistoryForEntity } from "./reviewHistory";

export type DiffReviewFilter = "all" | "requires-confirmation" | "low-risk" | "high-risk";
export type DiffReviewSort = "risk-desc" | "section" | "recent";

export type DecisionReviewFilter = "all" | "recommended" | "has-history";
export type DecisionReviewSort = "recommended-first" | "title" | "recent";

export type FeedbackReviewFilter = "all" | "active" | "resolved" | "has-history";
export type FeedbackReviewSort = "status" | "title" | "recent";

export interface ReviewHistorySnapshot {
  latestReviewedAt?: string;
  recentHistory: ReviewHistoryEntry[];
}

export function summarizeReviewHistory(
  entries: ReviewHistoryEntry[],
  entityKind: ReviewHistoryEntry["entityKind"],
  entityId: string,
  limit = 3,
): ReviewHistorySnapshot {
  return {
    latestReviewedAt: getLatestReviewTimestamp(entries, entityKind, entityId),
    recentHistory: getReviewHistoryForEntity(entries, entityKind, entityId, limit),
  };
}

export function filterAndSortDiffItems(
  items: IntentIrItemDiff[],
  filter: DiffReviewFilter,
  sort: DiffReviewSort,
  getHistory: (item: IntentIrItemDiff) => ReviewHistorySnapshot,
): IntentIrItemDiff[] {
  return items
    .filter((item) => matchesDiffFilter(item, filter))
    .sort((left, right) => compareDiffItems(left, right, sort, getHistory));
}

export function filterAndSortDecisionItems(
  items: PendingDecisionRecord[],
  filter: DecisionReviewFilter,
  sort: DecisionReviewSort,
  getHistory: (item: PendingDecisionRecord) => ReviewHistorySnapshot,
): PendingDecisionRecord[] {
  return items
    .filter((item) => matchesDecisionFilter(item, filter, getHistory(item)))
    .sort((left, right) => compareDecisionItems(left, right, sort, getHistory));
}

export function filterAndSortFeedbackItems(
  items: FeedbackBlockingItem[],
  filter: FeedbackReviewFilter,
  sort: FeedbackReviewSort,
  getHistory: (item: FeedbackBlockingItem) => ReviewHistorySnapshot,
): FeedbackBlockingItem[] {
  return items
    .filter((item) => matchesFeedbackFilter(item, filter, getHistory(item)))
    .sort((left, right) => compareFeedbackItems(left, right, sort, getHistory));
}

function matchesDiffFilter(item: IntentIrItemDiff, filter: DiffReviewFilter): boolean {
  switch (filter) {
    case "requires-confirmation":
      return item.requiresConfirmation;
    case "low-risk":
      return item.risk === "low";
    case "high-risk":
      return item.risk === "high";
    default:
      return true;
  }
}

function matchesDecisionFilter(
  item: PendingDecisionRecord,
  filter: DecisionReviewFilter,
  history: ReviewHistorySnapshot,
): boolean {
  switch (filter) {
    case "recommended":
      return Boolean(item.recommendedOptionId || item.options.some((option) => option.recommended));
    case "has-history":
      return history.recentHistory.length > 0;
    default:
      return true;
  }
}

function matchesFeedbackFilter(
  item: FeedbackBlockingItem,
  filter: FeedbackReviewFilter,
  history: ReviewHistorySnapshot,
): boolean {
  switch (filter) {
    case "active":
      return item.status !== "resolved";
    case "resolved":
      return item.status === "resolved";
    case "has-history":
      return history.recentHistory.length > 0;
    default:
      return true;
  }
}

function compareDiffItems(
  left: IntentIrItemDiff,
  right: IntentIrItemDiff,
  sort: DiffReviewSort,
  getHistory: (item: IntentIrItemDiff) => ReviewHistorySnapshot,
): number {
  switch (sort) {
    case "section":
      return `${left.section}.${left.itemId}`.localeCompare(`${right.section}.${right.itemId}`);
    case "recent":
      return compareTimestamps(getHistory(right).latestReviewedAt, getHistory(left).latestReviewedAt);
    default:
      return compareRisk(left.risk, right.risk) || `${left.section}.${left.itemId}`.localeCompare(`${right.section}.${right.itemId}`);
  }
}

function compareDecisionItems(
  left: PendingDecisionRecord,
  right: PendingDecisionRecord,
  sort: DecisionReviewSort,
  getHistory: (item: PendingDecisionRecord) => ReviewHistorySnapshot,
): number {
  switch (sort) {
    case "title":
      return left.title.localeCompare(right.title);
    case "recent":
      return compareTimestamps(getHistory(right).latestReviewedAt, getHistory(left).latestReviewedAt);
    default:
      return compareBoolean(hasRecommendation(right), hasRecommendation(left)) || left.title.localeCompare(right.title);
  }
}

function compareFeedbackItems(
  left: FeedbackBlockingItem,
  right: FeedbackBlockingItem,
  sort: FeedbackReviewSort,
  getHistory: (item: FeedbackBlockingItem) => ReviewHistorySnapshot,
): number {
  switch (sort) {
    case "title":
      return left.title.localeCompare(right.title);
    case "recent":
      return compareTimestamps(getHistory(right).latestReviewedAt, getHistory(left).latestReviewedAt);
    default:
      return compareBoolean(right.status !== "resolved", left.status !== "resolved") || left.title.localeCompare(right.title);
  }
}

function hasRecommendation(item: PendingDecisionRecord): boolean {
  return Boolean(item.recommendedOptionId || item.options.some((option) => option.recommended));
}

function compareRisk(left: IntentIrItemDiff["risk"], right: IntentIrItemDiff["risk"]): number {
  return riskWeight(right) - riskWeight(left);
}

function riskWeight(risk: IntentIrItemDiff["risk"]): number {
  switch (risk) {
    case "high":
      return 3;
    case "medium":
      return 2;
    default:
      return 1;
  }
}

function compareBoolean(left: boolean, right: boolean): number {
  return Number(left) - Number(right);
}

function compareTimestamps(left: string | undefined, right: string | undefined): number {
  return (left ?? "").localeCompare(right ?? "");
}