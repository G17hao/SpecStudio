import { AppLocale } from "../i18n";
import { DraftStage } from "../ir/draftModel";
import { LlmProviderId } from "../llmProviders";

export type BackendOperationKind =
  | "load-workbench"
  | "sync-intent"
  | "submit-review"
  | "run-clarification"
  | "generate-code"
  | "plan-delivery";

export type BackendExecutionLayer = "state-store" | "runtime-core" | "agent-executor";

export type BackendExecutionMode = "sync" | "async";

export type BackendArtifactId =
  | "readable-source"
  | "structured-source"
  | "feedback-report"
  | "decision-record"
  | "compilation-spec"
  | "structured-candidate"
  | "readable-projection"
  | "submission-evaluation"
  | "clarification-template"
  | "generated-output"
  | "handoff-package"
  | "workbench-view";

export interface BackendWorkspaceBinding {
  workspaceRoot: string;
  readablePath?: string;
  structuredPath?: string;
  feedbackPath?: string;
  decisionPath?: string;
  compilationPath?: string;
}

export interface BackendOperationRequest {
  kind: BackendOperationKind;
  workspace: BackendWorkspaceBinding;
  locale?: AppLocale;
  stage?: DraftStage;
  activeProvider?: LlmProviderId;
  requestedBy: "cli" | "vscode" | "api";
}

export interface BackendExecutionStep {
  id: string;
  title: string;
  layer: BackendExecutionLayer;
  mode: BackendExecutionMode;
  runtimeFunctions: readonly string[];
  consumes: readonly BackendArtifactId[];
  produces: readonly BackendArtifactId[];
  requiresLlm: boolean;
}

export interface BackendApiEndpoint {
  operation: BackendOperationKind;
  method: "GET" | "POST";
  path: string;
  summary: string;
  async: boolean;
}

export interface BackendExecutionPlan {
  operation: BackendOperationKind;
  endpoint: BackendApiEndpoint;
  steps: readonly BackendExecutionStep[];
  requiresLlmExecution: boolean;
  providerId?: LlmProviderId;
}

const BACKEND_API_CONTRACT: readonly BackendApiEndpoint[] = [
  {
    operation: "load-workbench",
    method: "GET",
    path: "/api/workbench",
    summary: "Load the aggregated workbench view from readable, structured, feedback, and decision artifacts.",
    async: false,
  },
  {
    operation: "sync-intent",
    method: "POST",
    path: "/api/intent/sync",
    summary: "Materialize low-risk readable changes into a structured candidate and readable projection.",
    async: false,
  },
  {
    operation: "submit-review",
    method: "POST",
    path: "/api/submissions",
    summary: "Run submission evaluation and persist feedback, decision, and handoff artifacts.",
    async: false,
  },
  {
    operation: "run-clarification",
    method: "POST",
    path: "/api/clarifications",
    summary: "Dispatch a clarification job that gathers missing detail before submission or generation.",
    async: true,
  },
  {
    operation: "generate-code",
    method: "POST",
    path: "/api/generation-jobs",
    summary: "Run compile-gated generation and stream execution logs for code patches or scaffolds.",
    async: true,
  },
  {
    operation: "plan-delivery",
    method: "POST",
    path: "/api/delivery/plan",
    summary: "Assemble the Git or PR delivery plan from the current structured state.",
    async: false,
  },
] as const;

export function getBackendApiContract(): readonly BackendApiEndpoint[] {
  return BACKEND_API_CONTRACT;
}

export function buildBackendExecutionPlan(request: BackendOperationRequest): BackendExecutionPlan {
  const endpoint = BACKEND_API_CONTRACT.find((item) => item.operation === request.kind);

  if (!endpoint) {
    throw new Error(`Unknown backend operation: ${request.kind}`);
  }

  const steps = buildOperationSteps(request.kind);
  const requiresLlmExecution = steps.some((step) => step.requiresLlm);

  return {
    operation: request.kind,
    endpoint,
    steps,
    requiresLlmExecution,
    providerId: requiresLlmExecution ? request.activeProvider : undefined,
  };
}

function buildOperationSteps(kind: BackendOperationKind): readonly BackendExecutionStep[] {
  switch (kind) {
    case "load-workbench":
      return [
        {
          id: "read-workspace-artifacts",
          title: "Read readable, structured, feedback, and decision artifacts",
          layer: "state-store",
          mode: "sync",
          runtimeFunctions: ["loadIntentIrDocument", "loadFeedbackReport", "loadDecisionRecord"],
          consumes: ["readable-source", "structured-source", "feedback-report", "decision-record"],
          produces: [],
          requiresLlm: false,
        },
        {
          id: "aggregate-workbench-view",
          title: "Aggregate the requirements workbench view",
          layer: "runtime-core",
          mode: "sync",
          runtimeFunctions: ["buildWorkbenchView"],
          consumes: ["readable-source", "structured-source", "feedback-report", "decision-record"],
          produces: ["workbench-view"],
          requiresLlm: false,
        },
      ];
    case "sync-intent":
      return [
        {
          id: "load-readable-and-structured-state",
          title: "Load the readable source and current structured state",
          layer: "state-store",
          mode: "sync",
          runtimeFunctions: ["parseReadableDocument", "loadIntentIrDocument"],
          consumes: ["readable-source", "structured-source"],
          produces: [],
          requiresLlm: false,
        },
        {
          id: "materialize-structured-candidate",
          title: "Materialize a structured candidate from low-risk readable diffs",
          layer: "runtime-core",
          mode: "sync",
          runtimeFunctions: ["materializeReadableIntent", "exportReadableIntent"],
          consumes: ["readable-source", "structured-source"],
          produces: ["structured-candidate", "readable-projection"],
          requiresLlm: false,
        },
      ];
    case "submit-review":
      return [
        {
          id: "load-submission-context",
          title: "Load readable, structured, feedback, and decision context",
          layer: "state-store",
          mode: "sync",
          runtimeFunctions: ["parseReadableDocument", "loadIntentIrDocument", "loadFeedbackReport", "loadDecisionRecord"],
          consumes: ["readable-source", "structured-source", "feedback-report", "decision-record"],
          produces: [],
          requiresLlm: false,
        },
        {
          id: "evaluate-and-package-submission",
          title: "Evaluate submission state and build delivery artifacts",
          layer: "runtime-core",
          mode: "sync",
          runtimeFunctions: ["evaluateSubmission", "runLocalDeliveryPipeline"],
          consumes: ["readable-source", "structured-source", "feedback-report", "decision-record"],
          produces: ["submission-evaluation", "structured-candidate", "readable-projection", "handoff-package"],
          requiresLlm: false,
        },
      ];
    case "run-clarification":
      return [
        {
          id: "load-clarification-context",
          title: "Load the current workbench state for clarification",
          layer: "state-store",
          mode: "sync",
          runtimeFunctions: ["buildWorkbenchView"],
          consumes: ["readable-source", "structured-source", "feedback-report", "decision-record"],
          produces: ["workbench-view"],
          requiresLlm: false,
        },
        {
          id: "assemble-clarification-template",
          title: "Assemble the clarification packet for the executor",
          layer: "runtime-core",
          mode: "sync",
          runtimeFunctions: ["buildClarificationTemplate"],
          consumes: ["workbench-view"],
          produces: ["clarification-template"],
          requiresLlm: false,
        },
        {
          id: "dispatch-clarification-agent",
          title: "Run the LLM-backed clarification job",
          layer: "agent-executor",
          mode: "async",
          runtimeFunctions: ["OpencodeAdapter.execute"],
          consumes: ["clarification-template", "workbench-view"],
          produces: ["readable-projection"],
          requiresLlm: true,
        },
      ];
    case "generate-code":
      return [
        {
          id: "load-generation-context",
          title: "Load structured state, compile spec, feedback, and decisions",
          layer: "state-store",
          mode: "sync",
          runtimeFunctions: ["loadIntentIrDocument", "loadCompilationSpec", "loadFeedbackReport", "loadDecisionRecord"],
          consumes: ["structured-source", "compilation-spec", "feedback-report", "decision-record"],
          produces: [],
          requiresLlm: false,
        },
        {
          id: "run-compile-gate",
          title: "Run deterministic compile readiness checks before invoking generation",
          layer: "runtime-core",
          mode: "sync",
          runtimeFunctions: ["generateIntentProject"],
          consumes: ["structured-source", "compilation-spec", "feedback-report", "decision-record"],
          produces: ["submission-evaluation"],
          requiresLlm: false,
        },
        {
          id: "dispatch-codegen-agent",
          title: "Run the LLM-backed code generation or patch job",
          layer: "agent-executor",
          mode: "async",
          runtimeFunctions: ["OpencodeAdapter.execute"],
          consumes: ["structured-source", "compilation-spec"],
          produces: ["generated-output"],
          requiresLlm: true,
        },
      ];
    case "plan-delivery":
      return [
        {
          id: "load-delivery-context",
          title: "Load the structured state and related review artifacts",
          layer: "state-store",
          mode: "sync",
          runtimeFunctions: ["loadIntentIrDocument", "loadFeedbackReport", "loadDecisionRecord"],
          consumes: ["structured-source", "feedback-report", "decision-record"],
          produces: [],
          requiresLlm: false,
        },
        {
          id: "assemble-delivery-plan",
          title: "Assemble the deterministic Git or PR delivery plan",
          layer: "runtime-core",
          mode: "sync",
          runtimeFunctions: ["planGitDrivenDelivery"],
          consumes: ["structured-source", "feedback-report", "decision-record"],
          produces: ["handoff-package"],
          requiresLlm: false,
        },
      ];
  }
}