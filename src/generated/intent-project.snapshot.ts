export const intentProjectSnapshot = 
{
  "meta": {
    "id": "project.intent.intent-ir",
    "name": "Intent IR 项目意图定义",
    "version": "0.1.0",
    "protocolVersion": "0.1.0",
    "status": "compilable",
    "owners": [
      "founder",
      "tech-lead"
    ],
    "createdAt": "2026-03-19T00:00:00.000Z",
    "updatedAt": "2026-03-19T00:00:00.000Z",
    "sources": [
      "discussion-history",
      "repo-docs",
      "llm-modeling-session"
    ],
    "extensions": [
      "product-design",
      "developer-tooling"
    ]
  },
  "target": {
    "projectType": "cli",
    "generationMode": "full-scaffold",
    "entryArtifacts": [
      "artifact.intent-cli-entry"
    ],
    "runtimeGoal": "生成一个可运行的 TypeScript CLI 工程，支持 parse、validate-ir、inspect-ir、orchestrate、plan-delivery、propose、diff、materialize、sync。"
  },
  "counts": {
    "goals": 3,
    "domainObjects": 13,
    "invariants": 4,
    "behaviors": 4,
    "constraints": 3,
    "interfaces": 3,
    "acceptance": 12,
    "decisions": 8,
    "openIssues": 4
  },
  "activeGoals": [
    "goal.establish-intent-layer",
    "goal.dual-layer-representation",
    "goal.validate-intent-driven-dev"
  ],
  "activeBehaviors": [
    "behavior.bootstrap-project-intent",
    "behavior.sync-two-layers",
    "behavior.orchestrate-agent-pipeline",
    "behavior.git-driven-intent-delivery"
  ],
  "activeInterfaces": [
    "interface.intent-cli",
    "interface.agent-orchestration",
    "interface.git-driven-delivery"
  ]
} as const;

export type IntentProjectSnapshot = typeof intentProjectSnapshot;
