import os from "node:os";
import path from "node:path";
import { mkdtempSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IntentIrDocument } from "../src/ir/model";
import { buildGitDeliverySnapshot, writeGitDeliverySnapshot } from "../src/runtime/gitDelivery";

describe("git delivery snapshot", () => {
  it("builds a PR-ready delivery snapshot from the current handoff", () => {
    const document: IntentIrDocument = {
      meta: {
        id: "intent.specstudio",
        name: "SpecStudio",
        version: "0.1.0",
        protocolVersion: "0.1.0",
        status: "draft",
        owners: ["founder"],
      },
      goals: [],
      domainObjects: [],
      invariants: [],
      behaviors: [],
      constraints: [],
      interfaces: [],
      acceptance: [],
      decisions: [],
      openIssues: [],
    };
    const snapshot = buildGitDeliverySnapshot(document, {
      intentId: "intent.specstudio",
      pipelineStatus: "success",
      nextRoute: "git-ops",
      readyForGitOps: true,
      summary: "Ready for Git handoff.",
      pendingHumanActions: [],
      artifactRefs: [],
      suggestedGitActions: ["Create a PR."],
    }, {
      rootPath: "/tmp/specstudio",
      readablePath: "/tmp/specstudio/docs/spec.md",
      structuredPath: "/tmp/specstudio/schemas/spec.yaml",
      intentCommitRef: "abc1234",
      codeTargetRef: "main",
      currentBranch: "feature/specstudio",
      repoDirty: false,
      locale: "en",
    });

    expect(snapshot.suggestedIntentBranch).toContain("intent/");
    expect(snapshot.suggestedCodeBranch).toContain("delivery/");
    expect(snapshot.pullRequestDraft.title).toContain("SpecStudio");
    expect(snapshot.pullRequestDraft.body).toContain("abc1234");
    expect(snapshot.gitCommands.length).toBeGreaterThan(0);
  });

  it("writes delivery snapshot JSON and PR draft markdown", () => {
    const outputRoot = mkdtempSync(path.join(os.tmpdir(), "specstudio-git-delivery-"));
    const snapshot = buildGitDeliverySnapshot({
      meta: { id: "intent.specstudio", name: "SpecStudio", version: "0.1.0", protocolVersion: "0.1.0", status: "draft", owners: [] },
      goals: [],
      domainObjects: [],
      invariants: [],
      behaviors: [],
      constraints: [],
      interfaces: [],
      acceptance: [],
      decisions: [],
      openIssues: [],
    }, {
      intentId: "intent.specstudio",
      pipelineStatus: "proposal-required",
      nextRoute: "requirements-workbench",
      readyForGitOps: false,
      summary: "Needs review.",
      pendingHumanActions: ["Confirm decision."],
      artifactRefs: [],
      suggestedGitActions: ["Wait for review."],
    }, {
      rootPath: outputRoot,
      intentCommitRef: "workspace-state",
      codeTargetRef: "main",
      repoDirty: true,
      locale: "en",
    });

    const outputs = writeGitDeliverySnapshot(snapshot, {
      planPath: path.join(outputRoot, "git-delivery-plan.json"),
      pullRequestDraftPath: path.join(outputRoot, "git-pr-draft.md"),
    });

    expect(outputs.planOutputPath.endsWith("git-delivery-plan.json")).toBe(true);
    expect(outputs.pullRequestDraftOutputPath.endsWith("git-pr-draft.md")).toBe(true);
  });
});