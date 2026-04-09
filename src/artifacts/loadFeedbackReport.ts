import { readFileSync } from "node:fs";
import path from "node:path";
import { JSON_SCHEMA, load } from "js-yaml";
import { ImplementationFeedbackReport } from "./model";

export function loadFeedbackReport(filePath: string): ImplementationFeedbackReport {
  const absolutePath = path.resolve(process.cwd(), filePath);
  const raw = readFileSync(absolutePath, "utf8");
  const parsed = load(raw, { schema: JSON_SCHEMA });

  if (!parsed || typeof parsed !== "object" || !("meta" in parsed)) {
    throw new Error(`Failed to parse feedback report: ${absolutePath}`);
  }

  return parsed as ImplementationFeedbackReport;
}