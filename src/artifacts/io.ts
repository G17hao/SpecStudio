import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dump } from "js-yaml";
import { DecisionRecordDocument, ImplementationFeedbackReport } from "./model";

export function dumpFeedbackReport(document: ImplementationFeedbackReport): string {
  return dump(document, {
    noRefs: true,
    lineWidth: 120,
    quotingType: '"',
  }).trimEnd();
}

export function dumpDecisionRecord(document: DecisionRecordDocument): string {
  return dump(document, {
    noRefs: true,
    lineWidth: 120,
    quotingType: '"',
  }).trimEnd();
}

export function writeFeedbackReport(document: ImplementationFeedbackReport, filePath: string): string {
  const absolutePath = path.resolve(process.cwd(), filePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${dumpFeedbackReport(document)}\n`, "utf8");
  return absolutePath;
}

export function writeDecisionRecord(document: DecisionRecordDocument, filePath: string): string {
  const absolutePath = path.resolve(process.cwd(), filePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${dumpDecisionRecord(document)}\n`, "utf8");
  return absolutePath;
}