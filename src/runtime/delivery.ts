import { DeliveryPlan, DeliveryRequest, IntentIrDocument } from "../ir/model";

export function planGitDrivenDelivery(document: IntentIrDocument, request: DeliveryRequest): DeliveryPlan {
  const structuredRef = `${document.meta.id}@structured:${request.intentCommitRef}`;
  const codePatchRef = `${document.meta.id}@code:${request.intentCommitRef}`;

  return {
    structuredCommitRef: structuredRef,
    codePatchRef,
    pipelineStatus: "proposal-required",
    stages: [
      {
        name: "parse-readable-document",
        description: "读取并解析本次提交中变更的可读文档层。",
        stopsOnFailure: true,
      },
      {
        name: "materialize-structured-state",
        description: "将确认后的语义写入结构清单层候选状态。",
        dependsOn: "parse-readable-document",
        stopsOnFailure: true,
      },
      {
        name: "review-structured-diff",
        description: "对高风险字段和冲突输出提案，等待确认。",
        dependsOn: "materialize-structured-state",
        stopsOnFailure: true,
      },
      {
        name: "apply-code-patch",
        description: "基于结构层差异修改已有代码或生成增量骨架。",
        dependsOn: "review-structured-diff",
        stopsOnFailure: true,
      },
      {
        name: "run-verification",
        description: "执行测试、构建或其他项目级校验。",
        dependsOn: "apply-code-patch",
        stopsOnFailure: true,
      },
    ],
    failureReport: {
      possibleFailurePoints: [
        "markdown-parse-failed",
        "yaml-validation-failed",
        "proposal-confirmation-required",
        "code-patch-conflict",
        "verification-failed",
      ],
      retryStrategy: [
        "保留意图提交引用和结构候选补丁，供人工审查。",
        "仅在确认后的结构差异上重试代码生成步骤。",
        "任何失败都不得覆盖上一版已确认的结构层状态。",
      ],
    },
  };
}
