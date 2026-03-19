export const intentProjectArtifacts = 
[
  {
    "id": "artifact.intent-cli-entry",
    "kind": "source-file",
    "path": "src/cli.ts",
    "generationMode": "patch",
    "required": true,
    "ownerSection": "interfaces",
    "ownerItems": [
      "interface.intent-cli"
    ],
    "ownerCodeEntities": [
      "command-router"
    ]
  },
  {
    "id": "artifact.intent-synchronizer-runtime",
    "kind": "source-file",
    "path": "src/runtime/synchronizer.ts",
    "generationMode": "patch",
    "required": true,
    "ownerSection": "domainObjects",
    "ownerItems": [
      "object.intent-synchronizer",
      "object.sync-agent"
    ],
    "ownerCodeEntities": [
      "service-module",
      "runtime-module"
    ]
  },
  {
    "id": "artifact.intent-ir-model",
    "kind": "source-file",
    "path": "src/ir/model.ts",
    "generationMode": "patch",
    "required": true,
    "ownerSection": "domainObjects",
    "ownerItems": [
      "object.structured-intent-manifest"
    ],
    "ownerCodeEntities": [
      "typed-model-or-adapter"
    ]
  },
  {
    "id": "artifact.compile-readiness-tests",
    "kind": "test-file",
    "path": "tests/compile-readiness.spec.ts",
    "generationMode": "create",
    "required": true,
    "ownerSection": "acceptance",
    "ownerItems": [
      "acceptance.project-can-be-modeled",
      "acceptance.dual-layer-syncable"
    ],
    "ownerCodeEntities": [
      "snapshot-test",
      "integration-test"
    ]
  }
] as const;

export type IntentProjectArtifact = (typeof intentProjectArtifacts)[number];
