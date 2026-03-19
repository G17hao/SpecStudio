import { execSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluateConfidence, buildInteractiveView } from "../src/runtime/confidenceEvaluator";
import { IntentIrDocument } from "../src/ir/model";
import { DEFAULT_CONFIDENCE_THRESHOLDS } from "../src/ir/confidenceModel";

const ROOT = path.resolve(__dirname, "..");
const CLI = path.join(ROOT, "dist", "cli.js");
const SAMPLE_YAML = path.join(ROOT, "schemas/examples/intent-ir-project.sample.yaml");

describe("confidence evaluation", () => {
  it("classifies high-confidence user-confirmed items as auto", () => {
    const doc = makeDocument([
      { id: "g.1", type: "goal", status: "active", origin: "user", confidence: 0.95, confirmation: "user-confirmed" },
    ]);
    const plan = evaluateConfidence(doc);

    expect(plan.autoItems.length).toBe(1);
    expect(plan.warnItems.length).toBe(0);
    expect(plan.blockedItems.length).toBe(0);
    expect(plan.summary.canProceed).toBe(true);
  });

  it("classifies medium-confidence items as warn", () => {
    const doc = makeDocument([
      { id: "g.1", type: "goal", status: "draft", origin: "llm-inferred", confidence: 0.55 },
    ]);
    const plan = evaluateConfidence(doc);

    expect(plan.warnItems.length).toBe(1);
    expect(plan.warnItems[0].tier).toBe("warn");
  });

  it("blocks items below warn threshold", () => {
    const doc = makeDocument([
      { id: "g.1", type: "goal", status: "draft", origin: "llm-inferred", confidence: 0.3 },
    ]);
    const plan = evaluateConfidence(doc);

    expect(plan.blockedItems.length).toBe(1);
    expect(plan.blockedItems[0].tier).toBe("blocked");
    expect(plan.summary.canProceed).toBe(false);
  });

  it("respects custom thresholds", () => {
    const doc = makeDocument([
      { id: "g.1", type: "goal", status: "active", origin: "llm-inferred", confidence: 0.6 },
    ]);
    const plan = evaluateConfidence(doc, { autoExecute: 0.5, warnExecute: 0.3 });

    expect(plan.autoItems.length).toBe(1);
    expect(plan.summary.canProceed).toBe(true);
  });

  it("extracts alternatives into evaluated items", () => {
    const doc = makeDocument([
      {
        id: "d.1",
        type: "decision",
        status: "draft",
        origin: "llm-inferred",
        confidence: 0.5,
        alternatives: [
          { optionId: "d.1.a", label: "方案 A", confidence: 0.5 },
          { optionId: "d.1.b", label: "方案 B", confidence: 0.3 },
        ],
      },
    ]);
    const plan = evaluateConfidence(doc);

    const item = [...plan.autoItems, ...plan.warnItems, ...plan.blockedItems].find((i) => i.itemId === "d.1");
    expect(item).toBeDefined();
    expect(item!.alternatives.length).toBe(2);
  });

  it("builds interactive view with actions", () => {
    const doc = makeDocument([
      { id: "g.1", type: "goal", status: "active", origin: "user", confidence: 0.95 },
      { id: "b.1", type: "behavior", status: "draft", origin: "llm-inferred", confidence: 0.55 },
      { id: "d.1", type: "decision", status: "draft", origin: "llm-inferred", confidence: 0.2 },
    ]);
    const plan = evaluateConfidence(doc);
    const view = buildInteractiveView(plan);

    expect(view.readyToExecute).toContain("g.1");
    expect(view.warnings.length).toBeGreaterThanOrEqual(1);
    expect(view.blocked.length).toBe(1);
    expect(view.overallStatus).toBe("blocked");
    expect(view.blocked[0].actions.explain.command).toContain("d.1");
    expect(view.blocked[0].actions.select.command).toContain("d.1");
  });

  it("CLI evaluate command runs against sample YAML", () => {
    const output = execSync(`node ${CLI} evaluate ${SAMPLE_YAML}`, { encoding: "utf8" });
    const plan = JSON.parse(output);

    expect(plan.summary).toBeDefined();
    expect(typeof plan.summary.total).toBe("number");
    expect(plan.thresholds.autoExecute).toBe(DEFAULT_CONFIDENCE_THRESHOLDS.autoExecute);
  });

  it("CLI evaluate --interactive returns view", () => {
    const output = execSync(`node ${CLI} evaluate ${SAMPLE_YAML} --interactive`, { encoding: "utf8" });
    const view = JSON.parse(output);

    expect(view.overallStatus).toBeDefined();
    expect(Array.isArray(view.readyToExecute)).toBe(true);
    expect(Array.isArray(view.warnings)).toBe(true);
    expect(Array.isArray(view.blocked)).toBe(true);
    expect(typeof view.message).toBe("string");
  });
});

function makeDocument(goals: any[]): IntentIrDocument {
  return {
    meta: { id: "test", name: "test", version: "0.1.0", protocolVersion: "0.1.0", status: "draft", owners: [] },
    goals,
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
