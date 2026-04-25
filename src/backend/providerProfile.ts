import {
  getLlmProviderDefinition,
  getLlmProviderSecretKey,
  type LlmProviderFieldDefinition,
  type LlmProviderFieldSection,
  type LlmProviderId,
  type LocalizedText,
} from "../llmProviders";

export type RawLlmProviderConfig = Record<string, unknown>;

export interface LlmProviderCredentials {
  apiKey?: string;
  apiKeyEnvVar?: string;
  apiKeySecretKey?: string;
}

export type NormalizedProviderSectionMap = Record<LlmProviderFieldSection, Record<string, unknown>>;

export interface NormalizedLlmProviderProfile {
  providerId: LlmProviderId;
  label: LocalizedText;
  description: LocalizedText;
  supportsApiKey: boolean;
  endpoint?: string;
  model?: string;
  timeoutMs?: number;
  credentials: LlmProviderCredentials;
  requestDefaults: Record<string, unknown>;
  sections: NormalizedProviderSectionMap;
}

export function normalizeLlmProviderProfile(
  providerId: LlmProviderId,
  rawConfig: RawLlmProviderConfig = {},
  options?: { apiKey?: string },
): NormalizedLlmProviderProfile {
  const definition = getLlmProviderDefinition(providerId);
  const sections = createEmptySections();
  const requestDefaults: Record<string, unknown> = {};

  for (const field of definition.fields) {
    const normalizedValue = coerceProviderFieldValue(field, rawConfig[field.key]);

    if (normalizedValue === undefined) {
      continue;
    }

    sections[field.section][field.key] = normalizedValue;
    requestDefaults[field.key] = normalizedValue;
  }

  const apiKeyEnvVar = typeof requestDefaults.apiKeyEnvVar === "string" ? requestDefaults.apiKeyEnvVar : undefined;

  return {
    providerId,
    label: definition.label,
    description: definition.description,
    supportsApiKey: definition.supportsApiKey,
    endpoint: resolveProviderEndpoint(requestDefaults),
    model: resolveProviderModel(requestDefaults),
    timeoutMs: typeof requestDefaults.timeoutMs === "number" ? requestDefaults.timeoutMs : undefined,
    credentials: {
      apiKey: options?.apiKey,
      apiKeyEnvVar,
      apiKeySecretKey: definition.supportsApiKey ? getLlmProviderSecretKey(providerId) : undefined,
    },
    requestDefaults,
    sections,
  };
}

function createEmptySections(): NormalizedProviderSectionMap {
  return {
    connection: {},
    sampling: {},
    output: {},
    tools: {},
    provider: {},
    advanced: {},
  };
}

function coerceProviderFieldValue(field: LlmProviderFieldDefinition, rawValue: unknown): unknown {
  const value = rawValue ?? field.defaultValue;

  if (value === undefined || value === null) {
    return undefined;
  }

  switch (field.valueType) {
    case "string":
      return coerceStringValue(value);
    case "number":
      return coerceNumberValue(value);
    case "integer":
      return coerceIntegerValue(value);
    case "boolean":
      return coerceBooleanValue(value);
    case "stringList":
      return coerceStringListValue(value);
    case "json":
      return coerceJsonValue(field.key, value);
  }
}

function coerceStringValue(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return undefined;
}

function coerceNumberValue(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return undefined;
    }

    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}

function coerceIntegerValue(value: unknown): number | undefined {
  const parsed = coerceNumberValue(value);
  return parsed === undefined ? undefined : Math.trunc(parsed);
}

function coerceBooleanValue(value: unknown): boolean | undefined {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return value !== 0;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) {
      return true;
    }
    if (["false", "0", "no", "off"].includes(normalized)) {
      return false;
    }
  }

  return undefined;
}

function coerceStringListValue(value: unknown): string[] | undefined {
  const items = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : typeof value === "string"
      ? value.split(/\r?\n/g)
      : [];

  const normalized = items.map((item) => item.trim()).filter((item) => item.length > 0);
  return normalized.length > 0 ? normalized : undefined;
}

function coerceJsonValue(fieldKey: string, value: unknown): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return undefined;
    }

    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      throw new Error(`Invalid JSON value for provider field \"${fieldKey}\".`);
    }
  }

  if (Array.isArray(value)) {
    return value.map((item) => cloneJsonValue(item));
  }

  if (isPlainObject(value)) {
    return cloneJsonValue(value);
  }

  return value;
}

function resolveProviderEndpoint(requestDefaults: Record<string, unknown>): string | undefined {
  if (typeof requestDefaults.baseUrl === "string") {
    return requestDefaults.baseUrl;
  }

  if (typeof requestDefaults.endpoint === "string") {
    return requestDefaults.endpoint;
  }

  return undefined;
}

function resolveProviderModel(requestDefaults: Record<string, unknown>): string | undefined {
  if (typeof requestDefaults.model === "string") {
    return requestDefaults.model;
  }

  if (typeof requestDefaults.deployment === "string") {
    return requestDefaults.deployment;
  }

  return undefined;
}

function cloneJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => cloneJsonValue(item));
  }

  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => [key, cloneJsonValue(entryValue)]),
    );
  }

  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}