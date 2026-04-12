import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type ReviewHistoryEntityKind = "diff" | "decision" | "feedback" | "delivery";

export interface ReviewHistoryEntry {
  entryId: string;
  timestamp: string;
  entityKind: ReviewHistoryEntityKind;
  entityId: string;
  action: string;
  summary: string;
  metadata?: Record<string, string>;
}

export interface ReviewHistoryDocument {
  version: "0.1.0";
  entries: ReviewHistoryEntry[];
}

export function loadReviewHistory(filePath: string): ReviewHistoryDocument {
  const absolutePath = path.resolve(process.cwd(), filePath);
  if (!existsSync(absolutePath)) {
    return { version: "0.1.0", entries: [] };
  }

  const parsed = JSON.parse(readFileSync(absolutePath, "utf8")) as Partial<ReviewHistoryDocument>;
  return {
    version: "0.1.0",
    entries: Array.isArray(parsed.entries) ? parsed.entries : [],
  };
}

export function writeReviewHistory(document: ReviewHistoryDocument, filePath: string): string {
  const absolutePath = path.resolve(process.cwd(), filePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  return absolutePath;
}

export function appendReviewHistoryEntry(
  filePath: string,
  input: Omit<ReviewHistoryEntry, "entryId" | "timestamp">,
): ReviewHistoryEntry {
  const document = loadReviewHistory(filePath);
  const entry: ReviewHistoryEntry = {
    entryId: `history.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    ...input,
  };

  const nextDocument: ReviewHistoryDocument = {
    version: "0.1.0",
    entries: [entry, ...document.entries].slice(0, 200),
  };
  writeReviewHistory(nextDocument, filePath);
  return entry;
}

export function getReviewHistoryForEntity(
  entries: ReviewHistoryEntry[],
  entityKind: ReviewHistoryEntityKind,
  entityId: string,
  limit = 5,
): ReviewHistoryEntry[] {
  return entries
    .filter((entry) => entry.entityKind === entityKind && entry.entityId === entityId)
    .sort((left, right) => right.timestamp.localeCompare(left.timestamp))
    .slice(0, limit);
}

export function getLatestReviewTimestamp(
  entries: ReviewHistoryEntry[],
  entityKind: ReviewHistoryEntityKind,
  entityId: string,
): string | undefined {
  return getReviewHistoryForEntity(entries, entityKind, entityId, 1)[0]?.timestamp;
}