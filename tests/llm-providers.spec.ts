import { describe, expect, it } from "vitest";
import {
  DEFAULT_LLM_PROVIDER_ID,
  getLlmProviderConfigKey,
  getLlmProviderDefinition,
  getLlmProviderSecretKey,
  getLlmProviderSettingKey,
  isLlmProviderId,
  LLM_PROVIDER_DEFINITIONS,
} from "../src/llmProviders";

describe("llm provider definitions", () => {
  it("recognizes supported provider ids", () => {
    expect(isLlmProviderId(DEFAULT_LLM_PROVIDER_ID)).toBe(true);
    expect(isLlmProviderId("openai")).toBe(true);
    expect(isLlmProviderId("unknown-provider")).toBe(false);
  });

  it("builds stable settings and secret keys", () => {
    expect(getLlmProviderSettingKey("openai", "model")).toBe("providers.openai.model");
    expect(getLlmProviderConfigKey("openai")).toBe("providers.openai");
    expect(getLlmProviderSecretKey("anthropic")).toBe("specstudio.llm.apiKey.anthropic");
  });

  it("exposes provider definitions with grouped advanced fields", () => {
    expect(LLM_PROVIDER_DEFINITIONS.length).toBeGreaterThanOrEqual(6);
    expect(getLlmProviderDefinition("openai").fields.some((field) => field.key === "responseFormat" && field.inputType === "select")).toBe(true);
    expect(getLlmProviderDefinition("azureOpenAI").fields.some((field) => field.key === "dataSourcesJson" && field.inputType === "textarea")).toBe(true);
    expect(getLlmProviderDefinition("gemini").fields.some((field) => field.key === "thinkingBudget" && field.inputType === "number")).toBe(true);
    expect(getLlmProviderDefinition("openrouter").fields.some((field) => field.key === "providerPreferencesJson" && field.inputType === "textarea")).toBe(true);
    expect(getLlmProviderDefinition("ollama").fields.some((field) => field.key === "keepAlive")).toBe(true);
    expect(getLlmProviderDefinition("customOpenAI").fields.some((field) => field.key === "extraHeadersJson")).toBe(true);
  });

  it("records typed field metadata for validation and rendering", () => {
    const openaiProvider = getLlmProviderDefinition("openai");
    const temperatureField = openaiProvider.fields.find((field) => field.key === "temperature");
    const stopSequencesField = openaiProvider.fields.find((field) => field.key === "stopSequences");

    expect(temperatureField?.section).toBe("sampling");
    expect(temperatureField?.valueType).toBe("number");
    expect(stopSequencesField?.valueType).toBe("stringList");
    expect(stopSequencesField?.rows).toBeGreaterThanOrEqual(4);
  });
});