import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildBackendExecutionPlan, getBackendApiContract } from "../src/backend/serviceContract";

const workspaceRoot = path.resolve(__dirname, "..");

describe("backend service contract", () => {
  it("exposes a stable API surface for the service layer", () => {
    const contract = getBackendApiContract();

    expect(contract.map((item) => item.operation)).toEqual([
      "load-workbench",
      "sync-intent",
      "submit-review",
      "run-clarification",
      "generate-code",
      "plan-delivery",
    ]);
    expect(contract.find((item) => item.operation === "generate-code")?.path).toBe("/api/generation-jobs");
  });

  it("keeps workbench aggregation deterministic and provider-agnostic", () => {
    const plan = buildBackendExecutionPlan({
      kind: "load-workbench",
      workspace: { workspaceRoot },
      requestedBy: "api",
      activeProvider: "openai",
    });

    expect(plan.requiresLlmExecution).toBe(false);
    expect(plan.providerId).toBeUndefined();
    expect(plan.steps.every((step) => step.layer !== "agent-executor")).toBe(true);
    expect(plan.steps[1].runtimeFunctions).toContain("buildWorkbenchView");
  });

  it("marks clarification and code generation as agent-backed jobs", () => {
    const clarificationPlan = buildBackendExecutionPlan({
      kind: "run-clarification",
      workspace: { workspaceRoot },
      requestedBy: "vscode",
      activeProvider: "anthropic",
    });
    const generationPlan = buildBackendExecutionPlan({
      kind: "generate-code",
      workspace: { workspaceRoot },
      requestedBy: "cli",
      activeProvider: "openrouter",
    });

    expect(clarificationPlan.requiresLlmExecution).toBe(true);
    expect(clarificationPlan.providerId).toBe("anthropic");
    expect(clarificationPlan.steps.some((step) => step.layer === "agent-executor" && step.mode === "async")).toBe(true);

    expect(generationPlan.requiresLlmExecution).toBe(true);
    expect(generationPlan.providerId).toBe("openrouter");
    expect(generationPlan.steps.at(-1)?.runtimeFunctions).toContain("OpencodeAdapter.execute");
  });
});