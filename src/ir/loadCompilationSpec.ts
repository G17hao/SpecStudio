import { readFileSync } from "node:fs";
import path from "node:path";
import { load } from "js-yaml";
import { CompilationSpecDocument } from "./compilationModel";

export function loadCompilationSpec(filePath: string): CompilationSpecDocument {
  const absolutePath = path.resolve(process.cwd(), filePath);
  const raw = readFileSync(absolutePath, "utf8");
  const parsed = load(raw);

  if (!parsed || typeof parsed !== "object" || !("compilation" in parsed)) {
    throw new Error(`Failed to parse compilation spec: ${absolutePath}`);
  }

  return parsed as CompilationSpecDocument;
}