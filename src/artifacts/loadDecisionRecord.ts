import { readFileSync } from "node:fs";
import path from "node:path";
import { JSON_SCHEMA, load } from "js-yaml";
import { DecisionRecordDocument } from "./model";

export function loadDecisionRecord(filePath: string): DecisionRecordDocument {
  const absolutePath = path.resolve(process.cwd(), filePath);
  const raw = readFileSync(absolutePath, "utf8");
  const parsed = load(raw, { schema: JSON_SCHEMA });

  if (!parsed || typeof parsed !== "object" || !("meta" in parsed)) {
    throw new Error(`Failed to parse decision record: ${absolutePath}`);
  }

  return parsed as DecisionRecordDocument;
}