import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findNearestProjectRoot } from "../src/runtime/findProjectRoot";

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectoryPath = path.dirname(currentFilePath);
const repoRoot = path.resolve(currentDirectoryPath, "..");

describe("findNearestProjectRoot", () => {
  it("finds the repository root from a nested directory", () => {
    const nestedDirectory = path.join(repoRoot, "docs", "examples");
    const result = findNearestProjectRoot(nestedDirectory);

    expect(result).toBe(repoRoot);
  });

  it("returns undefined when no project marker exists", () => {
    const rootDirectory = path.parse(repoRoot).root;
    const result = findNearestProjectRoot(rootDirectory, () => false);

    expect(result).toBeUndefined();
  });
});