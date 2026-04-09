import { readFileSync } from "node:fs";
import path from "node:path";
import type { ErrorObject, ValidateFunction } from "ajv";
import Ajv2020 from "ajv/dist/2020";
import { load } from "js-yaml";
import { ArtifactValidationIssue } from "./model";

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validatorCache = new Map<string, ValidateFunction>();

export function resolveArtifactSchemaPath(schemaFileName: string): string {
  return path.resolve(__dirname, "../../schemas", schemaFileName);
}

export function validateDocumentAgainstSchema(document: unknown, schemaAbsolutePath: string): ArtifactValidationIssue[] {
  const validator = getOrCreateValidator(schemaAbsolutePath);
  const valid = validator(document);

  if (valid) {
    return [];
  }

  return (validator.errors ?? []).map(mapSchemaErrorToIssue);
}

function getOrCreateValidator(schemaAbsolutePath: string): ValidateFunction {
  const cached = validatorCache.get(schemaAbsolutePath);
  if (cached) {
    return cached;
  }

  const raw = readFileSync(schemaAbsolutePath, "utf8");
  const parsed = load(raw);

  if (!parsed || typeof parsed !== "object") {
    throw new Error(`Failed to parse artifact schema: ${schemaAbsolutePath}`);
  }

  const validator = ajv.compile(parsed as object);
  validatorCache.set(schemaAbsolutePath, validator);
  return validator;
}

function mapSchemaErrorToIssue(error: ErrorObject): ArtifactValidationIssue {
  let issuePath = error.instancePath.replace(/^\//, "").replace(/\//g, ".");
  if (error.keyword === "required") {
    const missingProperty = String((error.params as { missingProperty?: string }).missingProperty ?? "");
    issuePath = issuePath ? `${issuePath}.${missingProperty}` : missingProperty;
  }
  if (!issuePath) {
    issuePath = "$";
  }

  return {
    severity: "error",
    path: issuePath,
    message: `Schema violation: ${error.message ?? error.keyword}`,
  };
}