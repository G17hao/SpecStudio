import { describe, expect, it } from "vitest";
import { buildJobRequest } from "../src/backend/opencodeAdapter";
import { normalizeLlmProviderProfile } from "../src/backend/providerProfile";

describe("opencode adapter", () => {
  it("normalizes typed provider config into a backend profile", () => {
    const profile = normalizeLlmProviderProfile("openai", {
      model: "gpt-5.4-mini",
      timeoutMs: "90000",
      parallelToolCalls: "false",
      stopSequences: "DONE\nSTOP",
      metadataJson: '{"workspace":"specstudio"}',
    });

    expect(profile.model).toBe("gpt-5.4-mini");
    expect(profile.endpoint).toBe("https://api.openai.com/v1");
    expect(profile.timeoutMs).toBe(90000);
    expect(profile.credentials.apiKeyEnvVar).toBe("OPENAI_API_KEY");
    expect(profile.credentials.apiKeySecretKey).toBe("specstudio.llm.apiKey.openai");
    expect(profile.sections.tools.parallelToolCalls).toBe(false);
    expect(profile.requestDefaults.stopSequences).toEqual(["DONE", "STOP"]);
    expect(profile.sections.advanced.metadataJson).toEqual({ workspace: "specstudio" });
  });

  it("rejects invalid JSON config fields early", () => {
    expect(() => normalizeLlmProviderProfile("openai", { metadataJson: "{bad json" })).toThrow(
      "metadataJson",
    );
  });

  it("builds a read-only clarification job for opencode", () => {
    const profile = normalizeLlmProviderProfile("anthropic", { model: "claude-sonnet-4-6" });
    const job = buildJobRequest(profile, {
      kind: "clarification",
      intentId: "intent.specstudio",
      locale: "zh-CN",
      prompt: "补齐当前 blocker 缺失的约束条件。",
      stage: "draft",
      artifacts: [
        { artifactId: "workbench-view", label: "Workbench view", required: true },
        { artifactId: "clarification-template", label: "Clarification template", required: true },
      ],
    });

    expect(job.provider.id).toBe("anthropic");
    expect(job.toolPolicy.mode).toBe("read-only");
    expect(job.toolPolicy.tools).toEqual([{ name: "readArtifact", access: "read" }]);
    expect(job.response.format).toBe("text");
    expect(job.task.systemPrompt).toContain("locale zh-CN");
  });

  it("builds a schema-constrained codegen job with verification tools", () => {
    const profile = normalizeLlmProviderProfile("openrouter", {
      model: "openai/gpt-5.4",
      parallelToolCalls: true,
    });
    const schema = {
      type: "object",
      properties: {
        files: {
          type: "array",
          items: { type: "string" },
        },
      },
      required: ["files"],
    };
    const job = buildJobRequest(profile, {
      kind: "codegen",
      intentId: "intent.specstudio",
      locale: "en",
      prompt: "Generate a minimal patch set that satisfies the compile spec.",
      stage: "review",
      expectedSchema: schema,
      artifacts: [
        { artifactId: "structured-source", label: "Structured intent", required: true },
        { artifactId: "compilation-spec", label: "Compilation spec", required: true },
      ],
    });

    expect(job.provider.id).toBe("openrouter");
    expect(job.provider.model).toBe("openai/gpt-5.4");
    expect(job.provider.defaults.parallelToolCalls).toBe(true);
    expect(job.toolPolicy.mode).toBe("workspace-write-and-verify");
    expect(job.toolPolicy.tools.map((tool) => tool.name)).toEqual([
      "readArtifact",
      "writeArtifact",
      "applyPatch",
      "runVerification",
    ]);
    expect(job.response).toEqual({ format: "json_schema", schema });
    expect(job.metadata.artifactIds).toEqual(["structured-source", "compilation-spec"]);
  });
});