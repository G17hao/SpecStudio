import { existsSync } from "node:fs";
import path from "node:path";

export function findNearestProjectRoot(
  startDirectory: string,
  fileExists: (candidatePath: string) => boolean = existsSync,
): string | undefined {
  let currentDirectory = path.resolve(startDirectory);

  while (true) {
    if (fileExists(path.join(currentDirectory, "package.json")) || fileExists(path.join(currentDirectory, ".git"))) {
      return currentDirectory;
    }

    const parentDirectory = path.dirname(currentDirectory);
    if (parentDirectory === currentDirectory) {
      return undefined;
    }

    currentDirectory = parentDirectory;
  }
}