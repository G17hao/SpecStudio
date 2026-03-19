import { readFileSync } from "node:fs";
import path from "node:path";
import { load } from "js-yaml";
import { IntentIrDocument } from "./model";

export function loadIntentIrDocument(filePath: string): IntentIrDocument {
  const absolutePath = path.resolve(process.cwd(), filePath);
  const raw = readFileSync(absolutePath, "utf8");
  const parsed = load(raw);

  if (!parsed || typeof parsed !== "object") {
    throw new Error(`Failed to parse YAML document: ${absolutePath}`);
  }

  return parsed as IntentIrDocument;
}
