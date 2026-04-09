# SpecStudio 决策记录示例

## 文档信息

- 文档标识: decision-record.specstudio.sample-001
- 文档名称: SpecStudio 决策记录示例
- 当前状态: 生效中
- 来源: 产品经理 LLM + 用户确认
- 关联反馈报告: docs/examples/specstudio-implementation-feedback.sample.md

## 1. 决策摘要

本记录用于演示，当实现阶段出现阻塞或设计分歧时，产品经理 LLM 如何将问题整理成待决策项，并在用户确认后形成稳定记录。

## 2. 待决策项

### 是否先做 VS Code 工作台而不是 Web 前端

- 标识: decision.workbench-surface-priority
- 当前状态: 草稿

背景：

当前仓库已有 CLI、draft、sync、diff 和工作台聚合后端视图，但尚无真正界面。若直接进入 Web 前端，会在协议、工作流和交互尚未稳定时提前固化 UI。

候选方案：

1. 先做 VS Code 工作台，直接复用 Markdown 编辑能力和开发环境
2. 直接做独立 Web 编辑器，面向更强的产品化体验

推荐方案：

优先方案 1。理由是当前项目离真实用户可用最近的路径就是 VS Code 形态的工作台，把待确认问题面板和 diff 预览接到现有 CLI 输出即可。

影响范围：

1. object.intent-editing-workbench
2. object.submission-evaluator
3. decision.adopt-existing-markdown-editor-first

### 是否将实现反馈报告独立成稳定对象

- 标识: decision.feedback-report-as-first-class-artifact
- 当前状态: 草稿

背景：

目前阻塞信息主要以 openIssues 或叙述性文档出现。若没有稳定对象模型，反馈收件箱、决策面板和提交评估器之间将缺乏统一语义。

候选方案：

1. 保持只有 openIssues，不新增文档类型
2. 增加独立反馈报告文档，后续再补 schema

推荐方案：

优先方案 2。openIssues 适合承载“问题存在”，但不适合承载完整的阻塞原因、证据、替代方案和回流入口。

影响范围：

1. 实现反馈收件箱
2. 产品经理 LLM 决策面板
3. 提交评估器阻塞沟通流程

## 3. 已确认决策

### 当前可运行目标以 CLI 为主

- 标识: decision.cli-first-runnable-surface
- 当前状态: 生效中

背景：

项目已具备 CLI 能力和测试链路，但尚无图形化工作台。

决策：

在真正的 UI 落地前，以 CLI 作为第一可运行载体，并为未来工作台提供稳定的聚合输出。

权衡：

1. 上手快、工程改动小
2. 用户体验仍偏开发者工具，不适合最终形态

## 4. 用户确认记录

### 用户确认优先做工作台与文档对象模型

- 标识: confirmation.user-prioritizes-workbench-and-artifacts
- 当前状态: 生效中

确认内容：

1. 同时推进工作台后端聚合与文档对象模型
2. 先完成最小可运行闭环，再考虑完整前端产品化

关联条目：

1. decision.workbench-surface-priority
2. decision.feedback-report-as-first-class-artifact
3. decision.cli-first-runnable-surface