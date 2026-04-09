# SpecStudio 实现反馈报告示例

## 文档信息

- 文档标识: feedback.specstudio.sample-001
- 文档名称: SpecStudio 实现反馈报告示例
- 当前状态: 生效中
- 来源: 后端实现 agent
- 关联需求文档: docs/examples/intent-ir-project-readable.sample.md
- 关联结构状态: schemas/examples/intent-ir-project.sample.yaml

## 1. 反馈摘要

本报告用于演示后端实现链路在发现阻塞点、测试失败或设计不闭合时，如何把结果结构化地回流给前端工作台，而不是仅通过聊天描述。

### 本轮实现尝试

- 标识: feedback.attempt-001
- 当前状态: 生效中

实现目标：

1. 为提交评估器补齐前端工作台聚合视图
2. 在后端实现阶段保留结构化阻塞回流能力

结果摘要：

1. CLI 聚合视图可实现
2. 完整 VS Code 侧边面板尚未实现
3. 后端反馈文档格式需要固定下来

## 2. 阻塞项

### 缺少独立反馈对象模型

- 标识: blocking.feedback-model-missing
- 当前状态: 生效中

阻塞原因：

后端虽然已经有 openIssues 和阻塞反馈概念，但尚未形成独立、稳定的实现反馈报告对象模型，导致反馈目前只能部分寄存在 openIssues 或叙述性文档中。

影响范围：

1. 实现反馈收件箱
2. 提交评估器的阻塞沟通
3. 产品经理 LLM 的决策整理

建议替代方案：

1. 先以 Markdown 示例文档固定报文语义
2. 第二步再补 YAML 或 JSON schema
3. 在工作台聚合层先从 openIssues 派生最小 inbox 视图

关联条目：

1. object.submission-evaluator
2. behavior.backend-blocking-feedback
3. invariant.frontend-backend-write-isolation

### 缺少真正的侧边面板 UI

- 标识: blocking.workbench-ui-missing
- 当前状态: 生效中

阻塞原因：

当前仓库只有 CLI 和协议底座，尚无 VS Code 扩展或 Web UI，因此用户还不能在图形界面中直接查看待确认问题、结构化 diff 和反馈收件箱。

影响范围：

1. 需求工作台可用性
2. 决策面板可视化
3. 用户对回流信息的理解成本

建议替代方案：

1. 先用 `workbench` 命令输出统一 JSON
2. 再将 JSON 接到 VS Code 侧边面板
3. 最后再考虑独立 Web 工作台

关联条目：

1. object.intent-editing-workbench
2. decision.review-as-workbench-capability
3. decision.workbench-as-ir-projection

## 3. 测试与证据

### 工作台聚合视图可运行

- 标识: evidence.workbench-cli-runs
- 当前状态: 生效中

证据说明：

1. `npm run workbench -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft`
2. 输出中包含草案状态、diff 预览、反馈收件箱和下一步建议

### CLI 与测试链路可用

- 标识: evidence.cli-tests-pass
- 当前状态: 生效中

证据说明：

1. `npm test`
2. 通过说明当前 CLI 原型链路可继续承载工作台后端聚合实现

## 4. 建议回流

### 建议回流到需求工作台

- 标识: feedback-route.requirements-workbench
- 当前状态: 生效中

建议动作：

1. 将当前阻塞展示为“缺少反馈对象模型”和“缺少图形工作台”两类问题
2. 让用户先确认是否优先做 VS Code 工作台，而不是直接做独立 Web 前端

### 建议回流到决策面板

- 标识: feedback-route.decision-panel
- 当前状态: 生效中

建议动作：

1. 确认实现反馈报告是否独立成文档类型
2. 确认产品经理 LLM 是否可以直接写决策草案