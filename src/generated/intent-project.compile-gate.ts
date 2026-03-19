export const intentProjectCompileGate = 
{
  "status": "compilable",
  "requiredChecks": [
    "build",
    "test"
  ],
  "draftBlockingSections": [
    "domainObjects",
    "behaviors",
    "interfaces",
    "acceptance",
    "constraints",
    "decisions"
  ],
  "allowedDraftItemIds": [
    "object.intent-intake-agent",
    "object.proposal-agent",
    "object.codegen-agent"
  ],
  "requiredConfirmations": [
    "goals",
    "domainObjects",
    "interfaces",
    "acceptance"
  ],
  "rejectionOutput": [
    "missing-information-list",
    "blocking-items",
    "suggested-next-step"
  ]
} as const;

export function assertIntentProjectCompilable(): void {
  if (intentProjectCompileGate.status !== "compilable") {
    throw new Error(`Intent project is not compilable: ${intentProjectCompileGate.status}`);
  }
}
