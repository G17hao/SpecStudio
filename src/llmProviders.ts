export type LocalizedText = {
  en: string;
  zh: string;
};

export type LlmProviderId =
  | "openai"
  | "anthropic"
  | "azureOpenAI"
  | "gemini"
  | "openrouter"
  | "ollama"
  | "customOpenAI";

export type LlmProviderFieldInputType = "text" | "url" | "number" | "textarea" | "select" | "checkbox";

export type LlmProviderFieldValueType = "string" | "number" | "integer" | "boolean" | "stringList" | "json";

export type LlmProviderFieldSection = "connection" | "sampling" | "output" | "tools" | "provider" | "advanced";

export type LlmProviderFieldDefaultValue = string | number | boolean | readonly string[] | Record<string, unknown>;

export interface LlmProviderFieldOptionDefinition {
  value: string;
  label: LocalizedText;
}

export interface LlmProviderFieldDefinition {
  key: string;
  section: LlmProviderFieldSection;
  inputType: LlmProviderFieldInputType;
  valueType: LlmProviderFieldValueType;
  label: LocalizedText;
  placeholder?: LocalizedText;
  description?: LocalizedText;
  options?: readonly LlmProviderFieldOptionDefinition[];
  defaultValue?: LlmProviderFieldDefaultValue;
  minimum?: number;
  maximum?: number;
  step?: number;
  rows?: number;
}

export interface LlmProviderDefinition {
  id: LlmProviderId;
  label: LocalizedText;
  description: LocalizedText;
  fields: readonly LlmProviderFieldDefinition[];
  supportsApiKey: boolean;
  apiKeyLabel?: LocalizedText;
  apiKeyPlaceholder?: LocalizedText;
}

type FieldOptions = {
  placeholder?: LocalizedText;
  description?: LocalizedText;
  defaultValue?: LlmProviderFieldDefaultValue;
  minimum?: number;
  maximum?: number;
  step?: number;
  rows?: number;
};

const text = (en: string, zh: string): LocalizedText => ({ en, zh });

const RESPONSE_FORMAT_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Provider default", "提供商默认") },
  { value: "json_object", label: text("JSON object", "JSON 对象") },
  { value: "json_schema", label: text("JSON schema", "JSON Schema") },
];

const TOOL_CHOICE_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Provider default", "提供商默认") },
  { value: "auto", label: text("Auto", "自动") },
  { value: "none", label: text("None", "禁用") },
  { value: "required", label: text("Required", "必须调用") },
];

const ANTHROPIC_TOOL_CHOICE_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Provider default", "提供商默认") },
  { value: "auto", label: text("Auto", "自动") },
  { value: "any", label: text("Any available tool", "任意可用工具") },
  { value: "none", label: text("None", "禁用") },
];

const REASONING_EFFORT_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Model default", "模型默认") },
  { value: "none", label: text("None", "不推理") },
  { value: "minimal", label: text("Minimal", "极低") },
  { value: "low", label: text("Low", "低") },
  { value: "medium", label: text("Medium", "中") },
  { value: "high", label: text("High", "高") },
  { value: "xhigh", label: text("Extra high", "极高") },
];

const VERBOSITY_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Provider default", "提供商默认") },
  { value: "low", label: text("Low", "低") },
  { value: "medium", label: text("Medium", "中") },
  { value: "high", label: text("High", "高") },
  { value: "max", label: text("Max", "最大") },
];

const ANTHROPIC_THINKING_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "adaptive", label: text("Adaptive", "自适应") },
  { value: "disabled", label: text("Disabled", "关闭") },
  { value: "enabled", label: text("Enabled", "显式开启") },
];

const ANTHROPIC_RESPONSE_FORMAT_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Plain text", "纯文本") },
  { value: "json_schema", label: text("JSON schema", "JSON Schema") },
];

const ANTHROPIC_SERVICE_TIER_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Provider default", "提供商默认") },
  { value: "auto", label: text("Auto", "自动") },
  { value: "standard_only", label: text("Standard only", "仅标准容量") },
];

const ANTHROPIC_SPEED_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Provider default", "提供商默认") },
  { value: "standard", label: text("Standard", "标准") },
  { value: "fast", label: text("Fast", "快速") },
];

const GEMINI_RESPONSE_MIME_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Provider default", "提供商默认") },
  { value: "text/plain", label: text("Plain text", "纯文本") },
  { value: "application/json", label: text("JSON", "JSON") },
];

const OPENROUTER_ROUTE_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Provider default", "提供商默认") },
  { value: "fallback", label: text("Fallback route", "回退路由") },
];

const OLLAMA_FORMAT_OPTIONS: readonly LlmProviderFieldOptionDefinition[] = [
  { value: "", label: text("Normal text", "普通文本") },
  { value: "json", label: text("JSON mode", "JSON 模式") },
];

export const DEFAULT_LLM_PROVIDER_ID: LlmProviderId = "openai";

export const LLM_PROVIDER_SECTION_ORDER: readonly LlmProviderFieldSection[] = [
  "connection",
  "sampling",
  "output",
  "tools",
  "provider",
  "advanced",
];

function textField(section: LlmProviderFieldSection, key: string, label: LocalizedText, options: FieldOptions = {}): LlmProviderFieldDefinition {
  return { key, section, inputType: "text", valueType: "string", label, ...options };
}

function urlField(section: LlmProviderFieldSection, key: string, label: LocalizedText, options: FieldOptions = {}): LlmProviderFieldDefinition {
  return { key, section, inputType: "url", valueType: "string", label, ...options };
}

function numberField(section: LlmProviderFieldSection, key: string, label: LocalizedText, options: FieldOptions = {}): LlmProviderFieldDefinition {
  return { key, section, inputType: "number", valueType: "number", label, step: options.step ?? 0.1, ...options };
}

function integerField(section: LlmProviderFieldSection, key: string, label: LocalizedText, options: FieldOptions = {}): LlmProviderFieldDefinition {
  return { key, section, inputType: "number", valueType: "integer", label, step: 1, ...options };
}

function textareaField(section: LlmProviderFieldSection, key: string, label: LocalizedText, options: FieldOptions = {}): LlmProviderFieldDefinition {
  return { key, section, inputType: "textarea", valueType: "string", label, rows: options.rows ?? 4, ...options };
}

function stringListField(section: LlmProviderFieldSection, key: string, label: LocalizedText, options: FieldOptions = {}): LlmProviderFieldDefinition {
  return { key, section, inputType: "textarea", valueType: "stringList", label, rows: options.rows ?? 4, ...options };
}

function jsonField(section: LlmProviderFieldSection, key: string, label: LocalizedText, options: FieldOptions = {}): LlmProviderFieldDefinition {
  return { key, section, inputType: "textarea", valueType: "json", label, rows: options.rows ?? 8, ...options };
}

function selectField(
  section: LlmProviderFieldSection,
  key: string,
  label: LocalizedText,
  options: readonly LlmProviderFieldOptionDefinition[],
  fieldOptions: FieldOptions = {},
): LlmProviderFieldDefinition {
  return { key, section, inputType: "select", valueType: "string", label, options, ...fieldOptions };
}

function checkboxField(section: LlmProviderFieldSection, key: string, label: LocalizedText, options: FieldOptions = {}): LlmProviderFieldDefinition {
  return { key, section, inputType: "checkbox", valueType: "boolean", label, ...options };
}

export const LLM_PROVIDER_DEFINITIONS: readonly LlmProviderDefinition[] = [
  {
    id: "openai",
    label: text("OpenAI", "OpenAI"),
    description: text("Direct OpenAI API access with request-level tuning for GPT models.", "直连 OpenAI API，并提供 GPT 模型的请求级微调参数。"),
    supportsApiKey: true,
    apiKeyLabel: text("API Key", "API Key"),
    apiKeyPlaceholder: text("Paste a new OpenAI API key", "粘贴新的 OpenAI API Key"),
    fields: [
      textField("connection", "model", text("Model", "模型"), { placeholder: text("gpt-5.4", "gpt-5.4"), defaultValue: "gpt-5.4" }),
      urlField("connection", "baseUrl", text("Base URL", "基础地址"), { placeholder: text("https://api.openai.com/v1", "https://api.openai.com/v1"), defaultValue: "https://api.openai.com/v1" }),
      textField("connection", "apiKeyEnvVar", text("API Key Env Var", "API Key 环境变量"), { placeholder: text("OPENAI_API_KEY", "OPENAI_API_KEY"), defaultValue: "OPENAI_API_KEY" }),
      textField("connection", "organization", text("Organization", "组织 ID"), { placeholder: text("org_...", "org_...") }),
      textField("connection", "project", text("Project", "项目 ID"), { placeholder: text("proj_...", "proj_...") }),
      integerField("connection", "timeoutMs", text("Timeout (ms)", "超时（毫秒）"), { defaultValue: 120000, minimum: 1000, description: text("HTTP timeout used by the provider client.", "提供商客户端使用的 HTTP 超时时间。") }),
      numberField("sampling", "temperature", text("Temperature", "温度"), { defaultValue: 0.2, minimum: 0, maximum: 2, description: text("Randomness control. Prefer adjusting this or top_p, not both.", "控制随机性。通常建议与 top_p 二选一调整。") }),
      numberField("sampling", "topP", text("Top P", "Top P"), { defaultValue: 1, minimum: 0, maximum: 1, step: 0.05 }),
      integerField("sampling", "maxCompletionTokens", text("Max completion tokens", "最大 completion tokens"), { minimum: 1 }),
      integerField("sampling", "seed", text("Seed", "随机种子")),
      selectField("sampling", "reasoningEffort", text("Reasoning effort", "推理强度"), REASONING_EFFORT_OPTIONS, { description: text("Supported by reasoning-capable OpenAI models.", "适用于支持推理的 OpenAI 模型。") }),
      numberField("sampling", "presencePenalty", text("Presence penalty", "存在惩罚"), { minimum: -2, maximum: 2 }),
      numberField("sampling", "frequencyPenalty", text("Frequency penalty", "频率惩罚"), { minimum: -2, maximum: 2 }),
      selectField("output", "responseFormat", text("Response format", "响应格式"), RESPONSE_FORMAT_OPTIONS),
      jsonField("output", "responseSchemaJson", text("Response schema JSON", "响应 Schema JSON"), { placeholder: text('{"name":"artifact","schema":{"type":"object"}}', '{"name":"artifact","schema":{"type":"object"}}') }),
      selectField("output", "verbosity", text("Verbosity", "输出详略"), VERBOSITY_OPTIONS, { description: text("Useful for newer Responses-style APIs and compatible gateways.", "适用于较新的 Responses 风格 API 或兼容网关。") }),
      selectField("tools", "toolChoice", text("Tool choice", "工具选择"), TOOL_CHOICE_OPTIONS),
      checkboxField("tools", "parallelToolCalls", text("Allow parallel tool calls", "允许并行工具调用"), { defaultValue: true }),
      stringListField("advanced", "stopSequences", text("Stop sequences", "停止序列"), { placeholder: text("One sequence per line", "每行一个停止序列") }),
      textField("advanced", "user", text("User identifier", "用户标识")),
      jsonField("advanced", "metadataJson", text("Metadata JSON", "Metadata JSON"), { placeholder: text('{"workspace":"specstudio"}', '{"workspace":"specstudio"}') }),
      jsonField("advanced", "extraHeadersJson", text("Extra headers JSON", "额外请求头 JSON"), { placeholder: text('{"OpenAI-Beta":"responses=v1"}', '{"OpenAI-Beta":"responses=v1"}') }),
      jsonField("advanced", "extraBodyJson", text("Extra body JSON", "额外请求体 JSON"), { description: text("Escape hatch for provider-specific request fields not modeled explicitly here.", "用于补充此处未显式建模的提供商专有请求字段。") }),
    ],
  },
  {
    id: "anthropic",
    label: text("Anthropic", "Anthropic"),
    description: text("Claude models with explicit thinking, tool-use, and service tier controls.", "Claude 模型配置，支持 thinking、tool use 与服务层级控制。"),
    supportsApiKey: true,
    apiKeyLabel: text("API Key", "API Key"),
    apiKeyPlaceholder: text("Paste a new Anthropic API key", "粘贴新的 Anthropic API Key"),
    fields: [
      textField("connection", "model", text("Model", "模型"), { placeholder: text("claude-sonnet-4-6", "claude-sonnet-4-6"), defaultValue: "claude-sonnet-4-6" }),
      urlField("connection", "baseUrl", text("Base URL", "基础地址"), { placeholder: text("https://api.anthropic.com", "https://api.anthropic.com"), defaultValue: "https://api.anthropic.com" }),
      textField("connection", "apiKeyEnvVar", text("API Key Env Var", "API Key 环境变量"), { placeholder: text("ANTHROPIC_API_KEY", "ANTHROPIC_API_KEY"), defaultValue: "ANTHROPIC_API_KEY" }),
      textField("connection", "anthropicVersion", text("Anthropic version", "Anthropic 版本头"), { placeholder: text("2023-06-01", "2023-06-01"), defaultValue: "2023-06-01" }),
      stringListField("connection", "betaHeaders", text("Beta headers", "Beta 头"), { placeholder: text("structured-outputs-2025-12-15", "structured-outputs-2025-12-15"), description: text("Optional anthropic-beta values, one per line.", "可选 anthropic-beta 值，每行一个。") }),
      integerField("connection", "timeoutMs", text("Timeout (ms)", "超时（毫秒）"), { defaultValue: 600000, minimum: 1000 }),
      integerField("sampling", "maxTokens", text("Max tokens", "最大 tokens"), { defaultValue: 4096, minimum: 1 }),
      numberField("sampling", "temperature", text("Temperature", "温度"), { defaultValue: 1, minimum: 0, maximum: 1, description: text("Recent Claude models generally expect the default 1.0; use non-default values only when the target model accepts them.", "较新的 Claude 模型通常要求使用默认 1.0，只有目标模型明确支持时才建议改动。") }),
      selectField("sampling", "thinkingMode", text("Thinking mode", "Thinking 模式"), ANTHROPIC_THINKING_OPTIONS, { defaultValue: "adaptive" }),
      integerField("sampling", "thinkingBudgetTokens", text("Thinking budget tokens", "Thinking 预算 tokens"), { minimum: 0, description: text("Extended thinking usually requires at least 1024 tokens on supported models.", "支持的模型上，extended thinking 通常至少需要 1024 tokens。") }),
      selectField("output", "responseFormat", text("Response format", "响应格式"), ANTHROPIC_RESPONSE_FORMAT_OPTIONS),
      jsonField("output", "responseSchemaJson", text("Response schema JSON", "响应 Schema JSON")),
      selectField("tools", "toolChoice", text("Tool choice", "工具选择"), ANTHROPIC_TOOL_CHOICE_OPTIONS),
      checkboxField("tools", "disableParallelToolUse", text("Disable parallel tool use", "禁用并行工具调用")),
      selectField("provider", "serviceTier", text("Service tier", "服务层级"), ANTHROPIC_SERVICE_TIER_OPTIONS),
      selectField("provider", "speed", text("Speed mode", "推理速度模式"), ANTHROPIC_SPEED_OPTIONS),
      stringListField("advanced", "stopSequences", text("Stop sequences", "停止序列")),
      jsonField("advanced", "metadataJson", text("Metadata JSON", "Metadata JSON")),
      jsonField("advanced", "extraHeadersJson", text("Extra headers JSON", "额外请求头 JSON")),
      jsonField("advanced", "extraBodyJson", text("Extra body JSON", "额外请求体 JSON")),
    ],
  },
  {
    id: "azureOpenAI",
    label: text("Azure OpenAI", "Azure OpenAI"),
    description: text("Azure-hosted OpenAI deployments with deployment routing, Entra fallback, and On Your Data settings.", "Azure 托管的 OpenAI 部署，支持 deployment 路由、Entra 回退与 On Your Data 参数。"),
    supportsApiKey: true,
    apiKeyLabel: text("API Key", "API Key"),
    apiKeyPlaceholder: text("Paste a new Azure OpenAI API key", "粘贴新的 Azure OpenAI API Key"),
    fields: [
      urlField("connection", "endpoint", text("Endpoint", "Endpoint"), { placeholder: text("https://your-resource.openai.azure.com", "https://your-resource.openai.azure.com") }),
      textField("connection", "deployment", text("Deployment", "Deployment"), { placeholder: text("gpt-5-4-prod", "gpt-5-4-prod") }),
      textField("connection", "apiVersion", text("API version", "API 版本"), { placeholder: text("2024-10-21", "2024-10-21"), defaultValue: "2024-10-21" }),
      textField("connection", "apiKeyEnvVar", text("API Key Env Var", "API Key 环境变量"), { placeholder: text("AZURE_OPENAI_API_KEY", "AZURE_OPENAI_API_KEY"), defaultValue: "AZURE_OPENAI_API_KEY" }),
      textField("connection", "entraIdTokenEnvVar", text("Entra token Env Var", "Entra Token 环境变量"), { placeholder: text("AZURE_OPENAI_ENTRA_TOKEN", "AZURE_OPENAI_ENTRA_TOKEN"), description: text("Optional bearer token environment variable for Microsoft Entra ID auth.", "可选的 Microsoft Entra ID Bearer Token 环境变量。") }),
      integerField("connection", "timeoutMs", text("Timeout (ms)", "超时（毫秒）"), { defaultValue: 120000, minimum: 1000 }),
      numberField("sampling", "temperature", text("Temperature", "温度"), { minimum: 0, maximum: 2 }),
      numberField("sampling", "topP", text("Top P", "Top P"), { minimum: 0, maximum: 1, step: 0.05 }),
      integerField("sampling", "maxTokens", text("Max tokens", "最大 tokens"), { minimum: 1 }),
      integerField("sampling", "maxCompletionTokens", text("Max completion tokens", "最大 completion tokens"), { minimum: 1 }),
      integerField("sampling", "seed", text("Seed", "随机种子")),
      numberField("sampling", "presencePenalty", text("Presence penalty", "存在惩罚"), { minimum: -2, maximum: 2 }),
      numberField("sampling", "frequencyPenalty", text("Frequency penalty", "频率惩罚"), { minimum: -2, maximum: 2 }),
      selectField("output", "responseFormat", text("Response format", "响应格式"), RESPONSE_FORMAT_OPTIONS),
      jsonField("output", "responseSchemaJson", text("Response schema JSON", "响应 Schema JSON")),
      selectField("tools", "toolChoice", text("Tool choice", "工具选择"), TOOL_CHOICE_OPTIONS),
      checkboxField("tools", "parallelToolCalls", text("Allow parallel tool calls", "允许并行工具调用"), { defaultValue: true }),
      textField("provider", "user", text("User identifier", "用户标识")),
      jsonField("provider", "dataSourcesJson", text("On Your Data sources JSON", "On Your Data 数据源 JSON"), { description: text("Array payload for Azure Search / Azure Cosmos DB data_sources.", "用于 Azure Search / Azure Cosmos DB data_sources 的数组负载。") }),
      stringListField("advanced", "stopSequences", text("Stop sequences", "停止序列")),
      jsonField("advanced", "logitBiasJson", text("Logit bias JSON", "Logit bias JSON")),
      jsonField("advanced", "extraHeadersJson", text("Extra headers JSON", "额外请求头 JSON")),
      jsonField("advanced", "extraBodyJson", text("Extra body JSON", "额外请求体 JSON")),
    ],
  },
  {
    id: "gemini",
    label: text("Google Gemini", "Google Gemini"),
    description: text("Gemini generation config with response schema, safety, and thinking controls.", "Gemini generation config，支持响应 schema、安全设置与 thinking 参数。"),
    supportsApiKey: true,
    apiKeyLabel: text("API Key", "API Key"),
    apiKeyPlaceholder: text("Paste a new Gemini API key", "粘贴新的 Gemini API Key"),
    fields: [
      textField("connection", "model", text("Model", "模型"), { placeholder: text("gemini-2.5-pro", "gemini-2.5-pro"), defaultValue: "gemini-2.5-pro" }),
      urlField("connection", "baseUrl", text("Base URL", "基础地址"), { placeholder: text("https://generativelanguage.googleapis.com", "https://generativelanguage.googleapis.com"), defaultValue: "https://generativelanguage.googleapis.com" }),
      textField("connection", "apiVersion", text("API version", "API 版本"), { placeholder: text("v1beta", "v1beta"), defaultValue: "v1beta" }),
      textField("connection", "apiKeyEnvVar", text("API Key Env Var", "API Key 环境变量"), { placeholder: text("GEMINI_API_KEY", "GEMINI_API_KEY"), defaultValue: "GEMINI_API_KEY" }),
      integerField("connection", "timeoutMs", text("Timeout (ms)", "超时（毫秒）"), { defaultValue: 120000, minimum: 1000 }),
      numberField("sampling", "temperature", text("Temperature", "温度"), { minimum: 0, maximum: 2 }),
      numberField("sampling", "topP", text("Top P", "Top P"), { minimum: 0, maximum: 1, step: 0.05 }),
      integerField("sampling", "topK", text("Top K", "Top K"), { minimum: 1 }),
      integerField("sampling", "candidateCount", text("Candidate count", "候选数量"), { defaultValue: 1, minimum: 1 }),
      integerField("sampling", "maxOutputTokens", text("Max output tokens", "最大输出 tokens"), { minimum: 1 }),
      numberField("sampling", "frequencyPenalty", text("Frequency penalty", "频率惩罚")),
      numberField("sampling", "presencePenalty", text("Presence penalty", "存在惩罚")),
      integerField("sampling", "seed", text("Seed", "随机种子")),
      checkboxField("sampling", "responseLogprobs", text("Return response logprobs", "返回 response logprobs")),
      integerField("sampling", "logprobs", text("Top logprobs", "返回的 top logprobs 数量"), { minimum: 1 }),
      selectField("output", "responseMimeType", text("Response MIME type", "响应 MIME 类型"), GEMINI_RESPONSE_MIME_OPTIONS),
      jsonField("output", "responseSchemaJson", text("Response schema JSON", "响应 Schema JSON")),
      stringListField("output", "responseModalities", text("Response modalities", "响应模态"), { placeholder: text("text\naudio", "text\naudio") }),
      jsonField("tools", "toolConfigJson", text("Tool config JSON", "工具配置 JSON")),
      jsonField("provider", "safetySettingsJson", text("Safety settings JSON", "安全设置 JSON")),
      jsonField("provider", "labelsJson", text("Labels JSON", "标签 JSON")),
      integerField("provider", "thinkingBudget", text("Thinking budget", "Thinking 预算"), { description: text("Gemini thinkingConfig.thinkingBudget. 0 disables, -1 lets the model decide.", "对应 Gemini thinkingConfig.thinkingBudget。0 表示关闭，-1 表示自动。") }),
      stringListField("advanced", "stopSequences", text("Stop sequences", "停止序列")),
      jsonField("advanced", "routingConfigJson", text("Routing config JSON", "路由配置 JSON")),
      jsonField("advanced", "extraBodyJson", text("Extra body JSON", "额外请求体 JSON")),
    ],
  },
  {
    id: "openrouter",
    label: text("OpenRouter", "OpenRouter"),
    description: text("OpenRouter routing with fallback models, provider preferences, plugins, and extended sampling controls.", "OpenRouter 路由配置，支持 fallback 模型、provider 偏好、插件和扩展采样参数。"),
    supportsApiKey: true,
    apiKeyLabel: text("API Key", "API Key"),
    apiKeyPlaceholder: text("Paste a new OpenRouter API key", "粘贴新的 OpenRouter API Key"),
    fields: [
      textField("connection", "model", text("Primary model", "主模型"), { placeholder: text("openai/gpt-5.4", "openai/gpt-5.4"), defaultValue: "openai/gpt-5.4" }),
      stringListField("connection", "models", text("Fallback models", "回退模型列表"), { placeholder: text("openai/gpt-5.4\nanthropic/claude-sonnet-4-6", "openai/gpt-5.4\nanthropic/claude-sonnet-4-6") }),
      urlField("connection", "baseUrl", text("Base URL", "基础地址"), { placeholder: text("https://openrouter.ai/api/v1", "https://openrouter.ai/api/v1"), defaultValue: "https://openrouter.ai/api/v1" }),
      textField("connection", "apiKeyEnvVar", text("API Key Env Var", "API Key 环境变量"), { placeholder: text("OPENROUTER_API_KEY", "OPENROUTER_API_KEY"), defaultValue: "OPENROUTER_API_KEY" }),
      urlField("connection", "appUrl", text("App URL / Referer", "应用 URL / Referer"), { placeholder: text("https://your-app.example.com", "https://your-app.example.com") }),
      textField("connection", "appName", text("App name", "应用名称"), { placeholder: text("SpecStudio", "SpecStudio") }),
      integerField("connection", "timeoutMs", text("Timeout (ms)", "超时（毫秒）"), { defaultValue: 120000, minimum: 1000 }),
      numberField("sampling", "temperature", text("Temperature", "温度"), { defaultValue: 1, minimum: 0, maximum: 2 }),
      numberField("sampling", "topP", text("Top P", "Top P"), { defaultValue: 1, minimum: 0, maximum: 1, step: 0.05 }),
      integerField("sampling", "topK", text("Top K", "Top K"), { minimum: 0 }),
      numberField("sampling", "minP", text("Min P", "Min P"), { minimum: 0, maximum: 1, step: 0.01 }),
      numberField("sampling", "topA", text("Top A", "Top A"), { minimum: 0, maximum: 1, step: 0.01 }),
      integerField("sampling", "maxTokens", text("Max tokens", "最大 tokens"), { minimum: 1 }),
      integerField("sampling", "maxCompletionTokens", text("Max completion tokens", "最大 completion tokens"), { minimum: 1 }),
      numberField("sampling", "repetitionPenalty", text("Repetition penalty", "重复惩罚"), { minimum: 0, maximum: 2 }),
      numberField("sampling", "frequencyPenalty", text("Frequency penalty", "频率惩罚"), { minimum: -2, maximum: 2 }),
      numberField("sampling", "presencePenalty", text("Presence penalty", "存在惩罚"), { minimum: -2, maximum: 2 }),
      integerField("sampling", "seed", text("Seed", "随机种子")),
      selectField("output", "responseFormat", text("Response format", "响应格式"), RESPONSE_FORMAT_OPTIONS),
      jsonField("output", "responseSchemaJson", text("Response schema JSON", "响应 Schema JSON")),
      selectField("output", "verbosity", text("Verbosity", "输出详略"), VERBOSITY_OPTIONS),
      selectField("tools", "toolChoice", text("Tool choice", "工具选择"), TOOL_CHOICE_OPTIONS),
      checkboxField("tools", "parallelToolCalls", text("Allow parallel tool calls", "允许并行工具调用"), { defaultValue: true }),
      selectField("provider", "route", text("Route strategy", "路由策略"), OPENROUTER_ROUTE_OPTIONS),
      jsonField("provider", "providerPreferencesJson", text("Provider preferences JSON", "Provider 偏好 JSON")),
      jsonField("provider", "pluginsJson", text("Plugins JSON", "插件 JSON")),
      stringListField("provider", "transforms", text("Transforms", "转换器列表"), { placeholder: text("middle-out", "middle-out") }),
      stringListField("advanced", "stopSequences", text("Stop sequences", "停止序列")),
      jsonField("advanced", "predictionJson", text("Prediction JSON", "Prediction JSON")),
      jsonField("advanced", "extraBodyJson", text("Extra body JSON", "额外请求体 JSON")),
    ],
  },
  {
    id: "ollama",
    label: text("Ollama", "Ollama"),
    description: text("Local or self-hosted Ollama models with runtime options for sampling, context size, and local inference behavior.", "本地或自托管 Ollama 模型，支持采样、上下文长度和本地推理行为控制。"),
    supportsApiKey: false,
    fields: [
      textField("connection", "model", text("Model", "模型"), { placeholder: text("llama3.1", "llama3.1"), defaultValue: "llama3.1" }),
      urlField("connection", "baseUrl", text("Base URL", "基础地址"), { placeholder: text("http://localhost:11434", "http://localhost:11434"), defaultValue: "http://localhost:11434" }),
      integerField("connection", "timeoutMs", text("Timeout (ms)", "超时（毫秒）"), { defaultValue: 300000, minimum: 1000 }),
      textField("provider", "keepAlive", text("Keep alive", "Keep alive"), { placeholder: text("5m", "5m"), defaultValue: "5m", description: text("Ollama keep_alive duration, for example 30s, 5m, 1h, or 0 to unload immediately.", "Ollama keep_alive 时长，例如 30s、5m、1h，或填 0 表示立即卸载。") }),
      selectField("provider", "format", text("Output format", "输出格式"), OLLAMA_FORMAT_OPTIONS),
      checkboxField("provider", "rawPrompt", text("Use raw prompt mode", "使用 raw prompt 模式")),
      checkboxField("provider", "think", text("Expose think / reasoning output", "开启 think / reasoning 输出")),
      textareaField("provider", "systemPrompt", text("System prompt", "系统提示词"), { rows: 4 }),
      textareaField("provider", "template", text("Template", "模板"), { rows: 4 }),
      numberField("sampling", "temperature", text("Temperature", "温度"), { minimum: 0, maximum: 2 }),
      numberField("sampling", "topP", text("Top P", "Top P"), { minimum: 0, maximum: 1, step: 0.05 }),
      integerField("sampling", "topK", text("Top K", "Top K"), { minimum: 1 }),
      numberField("sampling", "minP", text("Min P", "Min P"), { minimum: 0, maximum: 1, step: 0.01 }),
      numberField("sampling", "typicalP", text("Typical P", "Typical P"), { minimum: 0, maximum: 1, step: 0.01 }),
      integerField("sampling", "numPredict", text("Num predict", "最大预测 tokens"), { minimum: -2, description: text("Ollama num_predict; use -1 for infinite and -2 for fill context.", "对应 Ollama num_predict；-1 表示无限制，-2 表示填满上下文。") }),
      integerField("sampling", "seed", text("Seed", "随机种子")),
      integerField("sampling", "repeatLastN", text("Repeat last N", "重复惩罚窗口")),
      numberField("sampling", "repeatPenalty", text("Repeat penalty", "重复惩罚"), { minimum: 0 }),
      numberField("sampling", "presencePenalty", text("Presence penalty", "存在惩罚")),
      numberField("sampling", "frequencyPenalty", text("Frequency penalty", "频率惩罚")),
      checkboxField("sampling", "penalizeNewline", text("Penalize newline", "惩罚换行")),
      stringListField("advanced", "stopSequences", text("Stop sequences", "停止序列")),
      integerField("advanced", "numCtx", text("Context window", "上下文窗口"), { minimum: 1 }),
      integerField("advanced", "numBatch", text("Batch size", "Batch 大小"), { minimum: 1 }),
      integerField("advanced", "numGpu", text("GPU count", "GPU 数量"), { minimum: 0 }),
      integerField("advanced", "mainGpu", text("Main GPU", "主 GPU 序号"), { minimum: 0 }),
      integerField("advanced", "numThread", text("Thread count", "线程数"), { minimum: 1 }),
      integerField("advanced", "numKeep", text("Num keep", "保留前缀 tokens"), { minimum: 0 }),
      checkboxField("advanced", "useMmap", text("Use mmap", "使用 mmap")),
      jsonField("advanced", "optionsJson", text("Options JSON", "Options JSON"), { description: text("Raw Ollama options object for parameters not surfaced explicitly above.", "用于补充上方未单独暴露参数的原始 Ollama options 对象。") }),
      jsonField("advanced", "extraBodyJson", text("Extra body JSON", "额外请求体 JSON")),
    ],
  },
  {
    id: "customOpenAI",
    label: text("Custom OpenAI-Compatible", "自定义 OpenAI 兼容提供商"),
    description: text("Any OpenAI-compatible gateway or internal proxy, with explicit request defaults and escape hatches.", "任意 OpenAI 兼容网关或内部代理，并支持显式请求默认值和扩展参数。"),
    supportsApiKey: true,
    apiKeyLabel: text("API Key", "API Key"),
    apiKeyPlaceholder: text("Paste a new provider API key", "粘贴新的提供商 API Key"),
    fields: [
      textField("connection", "model", text("Model", "模型"), { placeholder: text("your-model-name", "your-model-name") }),
      urlField("connection", "baseUrl", text("Base URL", "基础地址"), { placeholder: text("https://your-endpoint.example.com/v1", "https://your-endpoint.example.com/v1"), defaultValue: "https://example.com/v1" }),
      textField("connection", "apiKeyEnvVar", text("API Key Env Var", "API Key 环境变量"), { placeholder: text("CUSTOM_LLM_API_KEY", "CUSTOM_LLM_API_KEY"), defaultValue: "CUSTOM_LLM_API_KEY" }),
      textField("connection", "organization", text("Organization", "组织 / 租户"), { placeholder: text("tenant-or-org", "tenant-or-org") }),
      textField("connection", "project", text("Project", "项目 ID"), { placeholder: text("project-or-workspace", "project-or-workspace") }),
      integerField("connection", "timeoutMs", text("Timeout (ms)", "超时（毫秒）"), { defaultValue: 120000, minimum: 1000 }),
      numberField("sampling", "temperature", text("Temperature", "温度"), { minimum: 0, maximum: 2 }),
      numberField("sampling", "topP", text("Top P", "Top P"), { minimum: 0, maximum: 1, step: 0.05 }),
      integerField("sampling", "maxTokens", text("Max tokens", "最大 tokens"), { minimum: 1 }),
      integerField("sampling", "maxCompletionTokens", text("Max completion tokens", "最大 completion tokens"), { minimum: 1 }),
      integerField("sampling", "seed", text("Seed", "随机种子")),
      numberField("sampling", "presencePenalty", text("Presence penalty", "存在惩罚"), { minimum: -2, maximum: 2 }),
      numberField("sampling", "frequencyPenalty", text("Frequency penalty", "频率惩罚"), { minimum: -2, maximum: 2 }),
      selectField("output", "responseFormat", text("Response format", "响应格式"), RESPONSE_FORMAT_OPTIONS),
      jsonField("output", "responseSchemaJson", text("Response schema JSON", "响应 Schema JSON")),
      selectField("tools", "toolChoice", text("Tool choice", "工具选择"), TOOL_CHOICE_OPTIONS),
      checkboxField("tools", "parallelToolCalls", text("Allow parallel tool calls", "允许并行工具调用"), { defaultValue: true }),
      stringListField("advanced", "stopSequences", text("Stop sequences", "停止序列")),
      jsonField("advanced", "logitBiasJson", text("Logit bias JSON", "Logit bias JSON")),
      jsonField("advanced", "extraHeadersJson", text("Extra headers JSON", "额外请求头 JSON")),
      jsonField("advanced", "extraBodyJson", text("Extra body JSON", "额外请求体 JSON")),
    ],
  },
];

export function getLlmProviderSectionLabel(section: LlmProviderFieldSection): LocalizedText {
  switch (section) {
    case "connection":
      return text("Connection", "连接设置");
    case "sampling":
      return text("Sampling", "采样参数");
    case "output":
      return text("Output", "输出控制");
    case "tools":
      return text("Tools", "工具调用");
    case "provider":
      return text("Provider-specific", "提供商特有参数");
    case "advanced":
      return text("Advanced", "高级参数");
  }
}

export function isLlmProviderId(value: string | undefined): value is LlmProviderId {
  return LLM_PROVIDER_DEFINITIONS.some((provider) => provider.id === value);
}

export function getLlmProviderDefinition(providerId: LlmProviderId): LlmProviderDefinition {
  return LLM_PROVIDER_DEFINITIONS.find((provider) => provider.id === providerId) ?? LLM_PROVIDER_DEFINITIONS[0];
}

export function getLlmProviderSecretKey(providerId: LlmProviderId): string {
  return `specstudio.llm.apiKey.${providerId}`;
}

export function getLlmProviderConfigKey(providerId: LlmProviderId): string {
  return `providers.${providerId}`;
}

export function getLlmProviderSettingKey(providerId: LlmProviderId, fieldKey: string): string {
  return `providers.${providerId}.${fieldKey}`;
}