# SpecStudio

SpecStudio 是一个 Spec-first 的需求收敛与交付工作台：用户与 LLM 一起把模糊需求整理为精确、可审阅、可实现、可验收的规格文档，系统再把这份规格投影为内部结构状态，用于校验、diff、审查、交付和受控生成。

当前仓库仍保留较多 Intent IR 命名的协议、schema 和 CLI 命令。这些对象现在应理解为 SpecStudio 的内部结构化底座，而不是用户主工作面。

## 目录

- `docs/specs/`: 协议规范文档
- `docs/architecture/`: 架构与工作流设计
- `docs/articles/`: 讨论性文章
- `schemas/`: 结构化 schema 与示例
- `src/`: 第一版 TypeScript CLI 原型

## 当前文档

- `docs/specs/intent-ir-core.md`: 通用 Intent IR Core 协议草案
- `docs/specs/intent-ir-compilable-project-extension.md`: 从设计意图进入完整代码生成所需的可编译工程扩展
- `docs/specs/intent-ir-readable-to-structured-mapping.md`: 可读文档层与结构层字段映射
- `docs/product/intent-ir-product-definition.md`: SpecStudio 的产品定义与 Spec-first 口径
- `docs/product/intent-ir-mvp-plan.md`: Spec-first MVP 范围、交互边界与能力清单
- `docs/product/intent-ir-compile-readiness-review.md`: 规格何时允许直接进入实现/生成链路的审查规则
- `docs/product/intent-ir-project-compile-readiness-report.md`: 当前项目样例在 compile gate 下的正式准入报告
- `docs/product/specstudio-spec-first-refactor.md`: 把当前仓库从 Intent IR 导向调整为 Spec-first 导向的重构方案
- `docs/product/specstudio-operation-flow.md`: SpecStudio 当前 CLI / Workbench / 交付 / 生成链路的详细操作说明
- `docs/product/specstudio-requirements-editor-mvp.md`: SpecStudio 需求编辑器 MVP 的界面、状态流与 agent 分工
- `docs/product/specstudio-target-state-roadmap.md`: 从当前底座推进到日常可用 Spec-first 工作台的路线图
- `docs/architecture/intent-ir-core-and-extension-architecture.md`: Core + Domain Extension 架构设计
- `docs/architecture/intent-ir-bidirectional-sync-rules.md`: 可读文档层与结构层的双向同步规则
- `docs/architecture/intent-ir-minimal-synchronizer-design.md`: 最小同步器的数据流与模块结构设计
- `docs/architecture/llm-roles-and-workflow-in-intent-ir.md`: LLM 在 Intent IR 系统中的角色、权限和工作流
- `docs/architecture/specstudio-backend-service-and-opencode-adapter.md`: SpecStudio 后端服务化分层、服务 API 与 opencode 适配设计
- `docs/articles/ai-native-development-suite.md`: 关于 AI 原生开发套件的讨论文章
- `docs/examples/intent-ir-readable.sample.md`: Intent IR 可读文档层示例
- `docs/examples/intent-ir-project-readable.sample.md`: Intent IR 项目自身的可读文档层示例
- `docs/examples/specstudio-implementation-feedback.sample.md`: SpecStudio 实现反馈报告示例
- `docs/examples/specstudio-decision-record.sample.md`: SpecStudio 决策记录示例
- `schemas/intent-ir-core.schema.yaml`: Intent IR Core 的 schema 初稿
- `schemas/specstudio-implementation-feedback.schema.yaml`: 实现反馈报告的正式 JSON Schema
- `schemas/specstudio-decision-record.schema.yaml`: 决策记录的正式 JSON Schema
- `schemas/examples/specstudio-implementation-feedback.sample.yaml`: 实现反馈报告的结构化样例
- `schemas/examples/specstudio-decision-record.sample.yaml`: 决策记录的结构化样例
- `schemas/examples/intent-ir-core.minimal.yaml`: 面向新手的最小可用 Intent IR 示例
- `schemas/examples/intent-ir-core.sample.yaml`: 与 schema 对应的示例实例
- `schemas/examples/intent-ir-project.sample.yaml`: Intent IR 项目自身的结构清单层示例
- `schemas/examples/intent-ir-project.compilation-template.yaml`: 进入完整代码生成前必须补齐的 compilation 扩展模板

## CLI 与运行时原型

当前仓库已加入一个最小 TypeScript CLI / runtime 原型，现阶段主要用于验证 SpecStudio 背后的“规格文档 + 内部结构状态 + 治理 artifact”闭环，已覆盖以下能力：

1. 可读 Markdown 规格文档解析为规范化 JSON
2. 内部结构状态 YAML 的加载、校验、概要检查、编排与交付计划
3. 规格文档到结构状态的提案、差异、materialize 与 sync
4. 在 compile gate 通过后，将结构化状态生成到 `src/generated/` 下的受控代码产物
5. 聚合出需求工作台后端视图，将待确认问题、结构化 diff、开放问题与决策入口汇总为单一 JSON
6. 校验与摘要化实现反馈报告、决策记录，并将其接入工作台聚合视图
7. 用正式 schema + 语义校验双层方式验证反馈报告和决策记录

当前可直接运行的是 CLI 与 VS Code workbench 原型，不是独立 Web 前端或最终形态的专用编辑器。

## 首次运行

前置条件：

- Node.js >= 18
- npm（随 Node 一起安装）

推荐顺序：

```bash
npm install
npm run smoke:first-run
npm test
```

其中：

- `npm run smoke:first-run` 用于确认解析链路和结构化校验链路可用
- `npm test` 会先构建再运行测试，适合新环境直接验证仓库状态
- `npm run workbench -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml` 用于查看最小工作台聚合视图

安装依赖：

```bash
npm install
```

运行样例解析：

```bash
npm run parse -- docs/examples/intent-ir-project-readable.sample.md
```

输出到文件：

```bash
npm run parse -- docs/examples/intent-ir-project-readable.sample.md --out build/parsed.json
```

校验内部结构状态：

```bash
npm run validate:ir -- schemas/examples/intent-ir-project.sample.yaml
```

查看内部结构状态摘要：

```bash
npm run inspect:ir -- schemas/examples/intent-ir-project.sample.yaml
```

校验实现反馈报告：

```bash
npm run validate-feedback -- schemas/examples/specstudio-implementation-feedback.sample.yaml
```

查看实现反馈报告摘要：

```bash
npm run inspect-feedback -- schemas/examples/specstudio-implementation-feedback.sample.yaml
```

校验决策记录：

```bash
npm run validate-decision -- schemas/examples/specstudio-decision-record.sample.yaml
```

查看决策记录摘要：

```bash
npm run inspect-decision -- schemas/examples/specstudio-decision-record.sample.yaml
```

运行编排决策：

```bash
npm run orchestrate:ir -- schemas/examples/intent-ir-project.sample.yaml --stage sync --action readable-doc-updated
```

生成 Git 驱动交付计划：

```bash
npm run plan:delivery -- schemas/examples/intent-ir-project.sample.yaml --intent-commit abc123 --code-target main
```

生成高风险提案：

```bash
npm run propose -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml
```

查看可读文档层与结构层差异：

```bash
npm run diff:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml
```

将低风险变更 materialize 为 YAML：

```bash
npm run materialize -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/materialized.yaml
```

执行完整 sync：

```bash
npm run sync:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/synced.yaml
```

从结构化 YAML 导出可读 Markdown：

```bash
node dist/cli.js export-readable schemas/examples/intent-ir-project.sample.yaml --out build/exported-readable.md
```

输出最小工作台聚合视图：

```bash
npm run workbench -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml
```

执行提交前评估：

```bash
npm run evaluate:submission -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml
```

执行本地提交/交付 dry-run：

```bash
npm run submit -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out-structured build/submitted.yaml --out-readable build/submitted-readable.md --out-feedback build/submitted-feedback.yaml --out-decision build/submitted-decision.yaml --out-handoff build/delivery-handoff.json
```

如果要将 JSON 输出重定向给其他程序，优先使用：

```bash
node dist/cli.js workbench docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft > build/workbench.json
```

或：

```bash
npm run --silent workbench -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft > build/workbench.json
```

执行受控代码生成：

```bash
npm run generate:code -- schemas/examples/intent-ir-project.sample.yaml schemas/examples/intent-ir-project.compilation-template.yaml
```

如果要把实现反馈和待决策项一起纳入 compile gate：

```bash
node dist/cli.js generate schemas/examples/intent-ir-project.sample.yaml schemas/examples/intent-ir-project.compilation-template.yaml --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml
```

## 产品实现文档

- `docs/product/specstudio-requirements-editor-mvp.md`: 面向 SpecStudio 需求编辑器的 MVP 用户面、文档分层、状态流和 agent 分工
- `docs/product/specstudio-target-state-roadmap.md`: 从当前最小工作台推进到可日用工作台与 Git / PR 交付闭环的分阶段路线图

## 当前最小工作台实现

当前新增的 `workbench` 命令并不是完整 UI，而是为后续 VS Code 工作台或 Web 工作台准备的后端聚合层。它会把以下信息整合到一个输出对象中：

1. 提交评估器输出，包括模式、状态、待评估编辑、澄清问题与可提交判断
2. 草案阶段、区块覆盖度与待确认问题
3. 可读文档相对结构层的 diff 与提案
4. openIssues 形成的实现反馈收件箱
5. 待确认决策与高风险变更入口
6. 建议的下一步操作
7. 本轮交付交接包预览，包括下一跳、artifact 清单和 Git / PR 准备度
8. 可选接入外部实现反馈报告与决策记录 YAML
9. 区分可自动 materialize 的低风险变更与必须走 proposal/confirmation 的高风险变更

## VS Code 侧边工作台

仓库现在包含一个最小 VS Code 扩展入口，会把 `workbench` 聚合逻辑渲染到侧边栏 webview 中。

当前形态：

1. 读取工作区中的需求 Markdown、结构化 IR、反馈报告和决策记录
2. 在侧边栏展示提交评估器、下一步、待确认问题、diff、反馈收件箱和决策面板
3. 可以直接打开需求文档、结构规格、反馈报告和决策记录
4. 可以执行提交审查、应用低风险结构变更、应用推荐决策、标记反馈已处理，并导出澄清模板
5. 可以查看交付交接状态，并在提交审查产出后直接打开 handoff package
6. 可以在侧边栏内逐项审查并确认结构 diff、待决策事项和 feedback blocker，而不必总是跳回外部 artifact
7. 可以切换草案阶段、导出待确认问题、打开 diff 预览并推进到下一阶段
8. 可以通过独立弹出面板配置不同的 LLM 提供商，并按 provider 微调连接字段、采样参数、输出格式、工具调用行为、JSON 扩展参数和 API Key Secret Storage
9. 通过 `SpecStudio: Refresh Workbench` 命令手动刷新

开发运行方式：

1. 在 VS Code 中打开该仓库
2. 执行 `npm install`
3. 按 `F5`，使用 `.vscode/launch.json` 启动 Extension Development Host
4. 在新窗口中打开 SpecStudio 侧边栏

配置项：

1. `specstudio.workbench.readablePath`
2. `specstudio.workbench.structuredPath`
3. `specstudio.workbench.feedbackPath`：留空时自动使用 `build/specstudio/feedback-report.yaml`
4. `specstudio.workbench.decisionPath`：留空时自动使用 `build/specstudio/decision-record.yaml`
5. `specstudio.workbench.stage`
6. `specstudio.llm.activeProvider`
7. `specstudio.llm.providers.*`：现在以 provider 级对象存储，弹出面板会对 OpenAI、Anthropic、Azure OpenAI、Gemini、OpenRouter、Ollama 和自定义 OpenAI 兼容提供商提供细粒度编辑

这仍然是最小工作台，不是完整编辑器，但已经把 CLI 聚合结果接到了真实的 VS Code 侧边面板形态上，并支持基础操作。

## 当前状态

当前仓库已经可以完成：

1. 运行 CLI smoke test
2. 运行完整测试
3. 验证需求文档到结构化规格的最小闭环
4. 运行本地 submit pipeline，并产出结构候选、反馈 artifact 和决策 artifact
5. 为每次本地 submit 产出可读的 delivery handoff package，明确下一跳、artifact 和 Git / PR 准备度
6. 将结构层导出回 Markdown，并验证双向 round-trip 的语义稳定性
7. 在生成阶段把 acceptance mapping、feedback blockers 和 pending decisions 纳入 compile gate

当前仓库还没有提供：

1. 可直接使用的 Web 前端
2. 专用需求编辑器界面
3. 真实 Git commit / PR 自动化
4. 完整生产级后端可行性执行器

这些能力仍处于产品设计和 CLI 底座阶段。

目前仓库已经补上一版服务化后端契约与 opencode 适配骨架，见 `src/backend/` 与 `docs/architecture/specstudio-backend-service-and-opencode-adapter.md`，但还没有接入真实 HTTP 服务、队列和执行器。
