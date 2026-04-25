import { AppLocale } from "../i18n";
import { DraftStage } from "../ir/draftModel";
import { LlmProviderId } from "../llmProviders";
import { NormalizedLlmProviderProfile } from "./providerProfile";
import { BackendArtifactId } from "./serviceContract";

export type SpecStudioExecutorTaskKind = "clarification" | "proposal-review" | "codegen";

export type OpencodeToolName = "readArtifact" | "writeArtifact" | "applyPatch" | "runVerification";

export type OpencodeToolAccess = "read" | "write" | "execute";

export interface SpecStudioExecutorArtifact {
  artifactId: BackendArtifactId;
  label: string;
  path?: string;
  required: boolean;
}

export interface SpecStudioExecutorTask {
  kind: SpecStudioExecutorTaskKind;
  intentId: string;
  locale: AppLocale;
  prompt: string;
  stage?: DraftStage;
  artifacts: readonly SpecStudioExecutorArtifact[];
  expectedSchema?: Record<string, unknown>;
}

export interface OpencodeToolSpec {
  name: OpencodeToolName;
  access: OpencodeToolAccess;
}

export interface OpencodeToolPolicy {
  mode: "read-only" | "workspace-write" | "workspace-write-and-verify";
  tools: readonly OpencodeToolSpec[];
}

export interface OpencodeJobRequest {
  runner: "opencode";
  provider: {
    id: LlmProviderId;
    model?: string;
    endpoint?: string;
    credentials: {
      apiKeyEnvVar?: string;
      apiKeySecretKey?: string;
      hasInlineApiKey: boolean;
    };
    defaults: Record<string, unknown>;
  };
  task: {
    kind: SpecStudioExecutorTaskKind;
    intentId: string;
    locale: AppLocale;
    prompt: string;
    systemPrompt: string;
    stage?: DraftStage;
  };
  context: {
    artifacts: readonly SpecStudioExecutorArtifact[];
  };
  toolPolicy: OpencodeToolPolicy;
  response: {
    format: "text" | "json_schema";
    schema?: Record<string, unknown>;
  };
  metadata: {
    adapter: "specstudio";
    artifactIds: BackendArtifactId[];
  };
}

export interface OpencodeAdapter {
  buildJobRequest(profile: NormalizedLlmProviderProfile, task: SpecStudioExecutorTask): OpencodeJobRequest;
}

export const opencodeAdapter: OpencodeAdapter = {
  buildJobRequest,
};

export function buildJobRequest(profile: NormalizedLlmProviderProfile, task: SpecStudioExecutorTask): OpencodeJobRequest {
  const toolPolicy = buildOpencodeToolPolicy(task.kind);

  return {
    runner: "opencode",
    provider: {
      id: profile.providerId,
      model: profile.model,
      endpoint: profile.endpoint,
      credentials: {
        apiKeyEnvVar: profile.credentials.apiKeyEnvVar,
        apiKeySecretKey: profile.credentials.apiKeySecretKey,
        hasInlineApiKey: Boolean(profile.credentials.apiKey),
      },
      defaults: profile.requestDefaults,
    },
    task: {
      kind: task.kind,
      intentId: task.intentId,
      locale: task.locale,
      prompt: task.prompt,
      systemPrompt: buildSystemPrompt(task.kind, task.locale),
      stage: task.stage,
    },
    context: {
      artifacts: task.artifacts,
    },
    toolPolicy,
    response: task.expectedSchema
      ? {
        format: "json_schema",
        schema: task.expectedSchema,
      }
      : {
        format: "text",
      },
    metadata: {
      adapter: "specstudio",
      artifactIds: task.artifacts.map((artifact) => artifact.artifactId),
    },
  };
}

function buildOpencodeToolPolicy(kind: SpecStudioExecutorTaskKind): OpencodeToolPolicy {
  switch (kind) {
    case "clarification":
      return {
        mode: "read-only",
        tools: [
          { name: "readArtifact", access: "read" },
        ],
      };
    case "proposal-review":
      return {
        mode: "workspace-write",
        tools: [
          { name: "readArtifact", access: "read" },
          { name: "writeArtifact", access: "write" },
        ],
      };
    case "codegen":
      return {
        mode: "workspace-write-and-verify",
        tools: [
          { name: "readArtifact", access: "read" },
          { name: "writeArtifact", access: "write" },
          { name: "applyPatch", access: "write" },
          { name: "runVerification", access: "execute" },
        ],
      };
  }
}

function buildSystemPrompt(kind: SpecStudioExecutorTaskKind, locale: AppLocale): string {
  const baseRules = [
    "You are executing a SpecStudio task through an opencode-compatible runner.",
    "Treat Intent IR, feedback, decisions, and compile gates as the source of truth.",
    "Do not invent missing requirements; surface them as explicit blockers or clarification items.",
    `Any human-facing artifact, summary, or approval note must be written in locale ${locale}.`,
  ];

  switch (kind) {
    case "clarification":
      return [
        ...baseRules,
        "Read the supplied artifacts, extract the missing facts, and produce concise clarification prompts.",
      ].join(" ");
    case "proposal-review":
      return [
        ...baseRules,
        "Write proposal artifacts only; do not patch code or mark unresolved blockers as resolved.",
      ].join(" ");
    case "codegen":
      return [
        ...baseRules,
        "Generate the smallest verifiable patch set possible and preserve confirmed structured intent.",
      ].join(" ");
  }
}