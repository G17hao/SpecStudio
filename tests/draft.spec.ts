import { execSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createDraftSession,
  addTurn,
  analyzeSectionCoverage,
  checkStageTransition,
  advanceStage,
  generatePendingQuestions,
  getAgentPromptStrategy,
} from "../src/runtime/draftManager";
import { evaluateConfidence } from "../src/runtime/confidenceEvaluator";
import { IntentIrDocument } from "../src/ir/model";

const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "dist", "cli.js");
const SAMPLE_YAML = path.join(ROOT, "schemas/examples/intent-ir-project.sample.yaml");

describe("draft lifecycle", () => {
  it("creates a new session in sketch stage", () => {
    const session = createDraftSession("test-project");
    expect(session.currentStage).toBe("sketch");
    expect(session.turnCount).toBe(0);
    expect(session.sectionStatuses.length).toBe(9);
  });

  it("adds conversation turns", () => {
    let session = createDraftSession("test-project");
    session = addTurn(session, "user", "我想做一个游戏UI编辑器", ["game-ui-editor"]);
    session = addTurn(session, "agent", "好的，我提取到以下要素...", undefined, ["goal.game-ui"]);

    expect(session.turnCount).toBe(2);
    expect(session.turns[0].role).toBe("user");
    expect(session.turns[0].extractedIntents).toEqual(["game-ui-editor"]);
    expect(session.turns[1].resolvedItems).toEqual(["goal.game-ui"]);
  });

  it("analyzes section coverage for a populated document", () => {
    const doc = makePopulatedDocument();
    const statuses = analyzeSectionCoverage(doc);

    const goalsStatus = statuses.find((s) => s.sectionKey === "goals");
    expect(goalsStatus).toBeDefined();
    expect(goalsStatus!.coverage).not.toBe("empty");
    expect(goalsStatus!.itemCount).toBe(1);
  });

  it("blocks stage advance when required sections are empty", () => {
    const session = createDraftSession("test-project");
    const doc = makeEmptyDocument();
    const check = checkStageTransition(session, doc);

    expect(check.canAdvance).toBe(false);
    expect(check.blockingReasons.length).toBeGreaterThan(0);
  });

  it("allows stage advance when required sections are filled", () => {
    const session = createDraftSession("test-project");
    const doc = makePopulatedDocument();
    const check = checkStageTransition(session, doc);

    expect(check.canAdvance).toBe(true);
    expect(check.nextStage).toBe("outline");
  });

  it("advances to next stage", () => {
    const session = createDraftSession("test-project");
    const doc = makePopulatedDocument();
    const advanced = advanceStage(session, doc);

    expect(advanced.currentStage).toBe("outline");
  });

  it("generates pending questions from evaluation results", () => {
    const doc = makeDocumentWithAmbiguity();
    const plan = evaluateConfidence(doc);
    const questions = generatePendingQuestions(doc, plan, "draft");

    expect(questions.length).toBeGreaterThan(0);
    const blockingQ = questions.find((q) => q.priority === "blocking");
    expect(blockingQ).toBeDefined();
  });

  it("generates stage-appropriate prompt strategy", () => {
    const session = createDraftSession("test-project");
    const strategy = getAgentPromptStrategy("sketch", session);

    expect(strategy.stage).toBe("sketch");
    expect(strategy.systemPrompt).toContain("草图");
    expect(strategy.behaviorRules.length).toBeGreaterThan(0);
    expect(strategy.outputFormat).toContain("要素清单");
    expect(strategy.confidenceGuidance).toBeTruthy();
  });

  it("draft prompt strategy includes section context when document provided", () => {
    const session = createDraftSession("test-project");
    const doc = makePopulatedDocument();
    const strategy = getAgentPromptStrategy("draft", session, doc);

    expect(strategy.stage).toBe("draft");
    expect(strategy.systemPrompt).toContain("草稿");
    expect(strategy.behaviorRules.some((r) => r.includes("0.7"))).toBe(true);
  });
});

describe("draft CLI commands", () => {
  it("draft init creates a session", () => {
    const output = execSync(`node ${CLI} draft init my-test-project`, { encoding: "utf8" });
    const session = JSON.parse(output);
    expect(session.projectId).toBe("my-test-project");
    expect(session.currentStage).toBe("sketch");
  });

  it("draft status reports coverage and questions", () => {
    const output = execSync(`node ${CLI} draft status ${SAMPLE_YAML} --stage draft`, { encoding: "utf8" });
    const result = JSON.parse(output);
    expect(result.stage).toBe("draft");
    expect(Array.isArray(result.sectionStatuses)).toBe(true);
    expect(Array.isArray(result.pendingQuestions)).toBe(true);
    expect(result.confidenceSummary).toBeDefined();
  });

  it("draft prompt returns strategy for a stage", () => {
    const output = execSync(`node ${CLI} draft prompt --stage sketch`, { encoding: "utf8" });
    const strategy = JSON.parse(output);
    expect(strategy.stage).toBe("sketch");
    expect(strategy.systemPrompt).toBeTruthy();
    expect(strategy.behaviorRules.length).toBeGreaterThan(0);
  });

  it("draft prompt with document includes section context", () => {
    const output = execSync(`node ${CLI} draft prompt ${SAMPLE_YAML} --stage draft`, { encoding: "utf8" });
    const strategy = JSON.parse(output);
    expect(strategy.stage).toBe("draft");
    expect(strategy.systemPrompt).toContain("草稿");
  });

  it("draft advance checks transition readiness", () => {
    const output = execSync(`node ${CLI} draft advance ${SAMPLE_YAML} --stage sketch`, { encoding: "utf8" });
    const check = JSON.parse(output);
    expect(check.currentStage).toBe("sketch");
    expect(typeof check.canAdvance).toBe("boolean");
  });
});

function makeEmptyDocument(): IntentIrDocument {
  return {
    meta: { id: "test", name: "test", version: "0.1.0", protocolVersion: "0.1.0", status: "draft", owners: [] },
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
}

function makePopulatedDocument(): IntentIrDocument {
  return {
    meta: { id: "test", name: "test", version: "0.1.0", protocolVersion: "0.1.0", status: "draft", owners: [] },
    goals: [
      { id: "g.1", type: "goal", title: "核心目标", description: "做一个编辑器", status: "active", origin: "user", confidence: 0.95, confirmation: "user-confirmed" },
    ],
    domainObjects: [],
    invariants: [],
    behaviors: [],
    constraints: [],
    interfaces: [],
    acceptance: [],
    decisions: [],
    openIssues: [],
  };
}

function makeDocumentWithAmbiguity(): IntentIrDocument {
  return {
    meta: { id: "test", name: "test", version: "0.1.0", protocolVersion: "0.1.0", status: "draft", owners: [] },
    goals: [
      { id: "g.1", type: "goal", title: "核心目标", status: "active", origin: "user", confidence: 0.95 },
    ],
    domainObjects: [
      {
        id: "obj.1", type: "entity", kind: "service", title: "渲染引擎", status: "draft",
        origin: "llm-inferred", confidence: 0.3,
        alternatives: [
          { optionId: "obj.1.a", label: "Canvas 渲染", confidence: 0.3 },
          { optionId: "obj.1.b", label: "WebGL 渲染", confidence: 0.25 },
        ],
      },
    ],
    invariants: [],
    behaviors: [],
    constraints: [],
    interfaces: [],
    acceptance: [],
    decisions: [],
    openIssues: [],
  };
}
