# SpecStudio 项目操作流程详解

## 1. 文档目标

这份文档面向两类读者：

1. 想快速上手当前仓库，跑通从可读需求到结构化规格、审查、交付与生成链路的人
2. 想理解 SpecStudio 当前实现边界，并据此继续扩展 WebUI、后端服务或 OpenCode 执行层的人

本文只描述当前仓库里已经存在的操作流程，不假设任何尚未落地的后端服务。

一句话概括当前实现：

用户先编辑可读需求 Markdown，系统再把它解析、映射到结构化 Intent IR，生成 diff 和 proposal，聚合进工作台做审查，随后产出 feedback、decision、handoff 等 artifact，最后在 compile gate 通过后执行受控代码生成。

## 2. 核心输入与输出

当前项目围绕一组固定 artifact 运转。理解这些文件，比理解某个单独命令更重要。

| Artifact | 常见路径 | 作用 | 主要生产者 |
| --- | --- | --- | --- |
| 可读需求文档 | `docs/examples/intent-ir-project-readable.sample.md` | 用户和 LLM 共编辑的自然语言需求层 | 用户、编辑器、LLM |
| 结构化 Intent IR | `schemas/examples/intent-ir-project.sample.yaml` | 机器可校验、可 diff、可生成的结构层真相源 | synchronizer、人工确认 |
| 实现反馈报告 | `schemas/examples/specstudio-implementation-feedback.sample.yaml` | 从实现阶段回写的 blocker、evidence、route 建议 | delivery pipeline、实现侧回写 |
| 决策记录 | `schemas/examples/specstudio-decision-record.sample.yaml` | 记录待确认决策、推荐选项、确认历史 | delivery pipeline、workbench 审查 |
| 交付交接包 | `build/specstudio/delivery-handoff.json` | 告诉下游当前状态、下一跳、Git 准备度 | delivery pipeline |
| 生成输出 | `src/generated/` 或 `build/specstudio/generated/` | compile gate 通过后的受控产物 | generator |

可以把这套系统理解成：

1. `Markdown` 是人类友好的输入层
2. `YAML IR` 是系统的结构化真相层
3. `feedback / decision / handoff` 是流程治理层
4. `generated output` 是交付层

## 3. 两条实际操作入口

### 3.1 CLI 入口

CLI 是当前仓库最完整、最稳定的操作入口。入口文件是 `src/cli.ts`，核心命令包括：

1. `parse`
2. `validate-ir`
3. `inspect-ir`
4. `propose`
5. `diff`
6. `materialize`
7. `sync`
8. `workbench`
9. `evaluate-submission`
10. `submit`
11. `generate`
12. `plan-delivery`

CLI 适合：

1. 本地调试流程
2. 编排脚本或 CI 验证
3. 明确查看每个阶段的 JSON/YAML 输出

### 3.2 VS Code Workbench 入口

VS Code 扩展入口在 `src/extension.ts`。它不是一套独立逻辑，而是把 runtime 聚合结果渲染成侧边栏工作台。

当前工作台可以做这些事：

1. 刷新并展示 workbench 聚合视图
2. 运行 submit review
3. 应用低风险结构变更
4. 单项确认 diff
5. 应用推荐决策
6. 批量或单项标记 feedback blocker 已处理
7. 导出 clarification 模板
8. 生成 Git handoff / PR draft
9. 打开独立的 LLM provider 设置弹窗

如果你是第一次读这个项目，优先把 CLI 跑通，再回头看 VS Code 面板会更容易理解。

## 4. 标准操作流程

下面这条链路就是当前项目最真实的运行方式。

### 4.1 初始化环境

先安装依赖并确认仓库处于可运行状态：

```bash
npm install
npm run smoke:first-run
npm test
```

这一步的意义不是“构建 UI”，而是确认三条底层链路都可用：

1. Markdown 解析链路
2. YAML 结构化校验链路
3. runtime / CLI / 测试链路

### 4.2 准备输入文件

当前最小闭环至少需要两份输入：

1. 一份可读需求文档
2. 一份结构化 Intent IR YAML

典型样例就是：

1. `docs/examples/intent-ir-project-readable.sample.md`
2. `schemas/examples/intent-ir-project.sample.yaml`

在真实项目里，推荐把它们理解为：

1. 可读文档负责表达意图、上下文、待确认问题、面向人阅读的结构
2. 结构层负责表达稳定字段、校验规则、生成映射和状态机

### 4.3 解析与基础校验

第一阶段先不要急着 sync 或 generate，而是先确认输入是否可被系统理解。

推荐按这个顺序运行：

```bash
npm run parse -- docs/examples/intent-ir-project-readable.sample.md
npm run validate:ir -- schemas/examples/intent-ir-project.sample.yaml
npm run inspect:ir -- schemas/examples/intent-ir-project.sample.yaml
```

这三步分别解决三个问题：

1. `parse`：Markdown 有没有被稳定解析成规范 JSON
2. `validate:ir`：当前 YAML 结构层是否合法
3. `inspect:ir`：当前结构层的大致摘要和状态是什么

如果这一步就失败，后面的 workbench、submit 和 generate 都不值得继续跑。

### 4.4 生成 proposal、diff 与 materialize 候选

这是 SpecStudio 的核心阶段之一。系统不会直接粗暴覆盖结构层，而是先从 readable 推导出 proposed document，再计算 diff 和 proposal。

相关命令：

```bash
npm run propose -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml
npm run diff:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml
npm run materialize -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/materialized.yaml
npm run sync:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/synced.yaml
```

这四个动作的职责并不相同：

1. `propose`：把高风险或需确认的变更整理成 proposal
2. `diff`：展示 readable 与 structured 的差异
3. `materialize`：只应用允许直接落盘的变更，保留高风险变更为待确认项
4. `sync`：执行完整同步流程，并给出最终状态

当前 synchronizer 的重要设计是：

1. 低风险变更可以直接 materialize
2. 高风险变更会被标记为 `requiresConfirmation`
3. 不支持的可读块会被显式记为 `unsupportedReadableBlocks`

这避免了 LLM 或人工编辑对结构层的“静默破坏”。

### 4.5 聚合工作台视图

当 diff、proposal、草案问题、feedback 和 decision 分散在多个 artifact 时，实际使用成本会迅速上升。所以项目提供了 `workbench` 聚合层。

命令：

```bash
npm run workbench -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml
```

`buildWorkbenchView` 会把这些内容合到一份 JSON：

1. submission evaluator 结果
2. 草案阶段与 section coverage
3. 待确认问题
4. structured diff preview
5. feedback inbox
6. decision panel
7. delivery handoff 预览
8. next actions

这一步很关键，因为它是当前 VS Code 工作台和未来 WebUI 的共同后端视图。

### 4.6 执行提交审查

如果你要模拟一次“从规格进入交付准备”的流程，就需要跑 submit pipeline。

命令：

```bash
npm run submit -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out-structured build/submitted.yaml --out-readable build/submitted-readable.md --out-feedback build/submitted-feedback.yaml --out-decision build/submitted-decision.yaml --out-handoff build/delivery-handoff.json
```

这一步内部会做的事情是：

1. 先执行 `evaluateSubmission`
2. 生成结构候选 `structured candidate`
3. 导出可读投影 `readable projection`
4. 更新 feedback report
5. 更新 decision record
6. 生成 delivery handoff
7. 如果提供 compilation spec 并显式开启，还可以继续进入 generate

当前 submit pipeline 是最接近“后端总流程”的实现。

### 4.7 在工作台中处理反馈与决策

如果你使用 VS Code 面板，当前真实可执行的操作主要有五类：

1. `Submit review`
2. `Apply low-risk patch`
3. `Apply diff item`
4. `Apply recommended decisions`
5. `Resolve feedback`

对应的效果分别是：

1. 运行本地交付流水线并写回 artifact
2. 将低风险结构变更直接写回 structured YAML
3. 对单个 diff 做显式确认后写回结构层，并联动 decision record
4. 将 decision record 中有推荐选项的决策批量确认
5. 将 feedback blocker 标记为已处理或重新打开

这说明当前工作台已经不是纯展示页面，而是一个最小可操作的 artifact 审查器。

### 4.8 导出 clarification 模板

当系统发现 blocker、未确认决策或重要澄清问题时，可以导出 clarification 模板。

当前 VS Code 工作台会写出：

1. `build/specstudio/clarification-template.md`

这一步很适合作为后续 OpenCode / WebUI / 工单系统的接入点，因为它已经把“还缺什么信息”结构化整理出来了。

### 4.9 生成 Git / PR 交付计划

当前仓库还没有真实的 Git 自动执行器，但已经有交付计划生成逻辑。

命令：

```bash
npm run plan:delivery -- schemas/examples/intent-ir-project.sample.yaml --intent-commit abc123 --code-target main
```

它会生成一份 Git 驱动交付计划，包括：

1. 结构层提交引用
2. 代码补丁引用
3. 阶段列表
4. 失败点
5. 重试策略

VS Code 工作台里对应的是 `prepareGitDelivery`，它会把 Git handoff plan 和 PR draft 写到 `build/specstudio/`。

### 4.10 compile gate 与受控代码生成

如果结构层已经足够完整，就可以带着 compilation spec 进入生成阶段。

命令：

```bash
npm run generate:code -- schemas/examples/intent-ir-project.sample.yaml schemas/examples/intent-ir-project.compilation-template.yaml
```

如果还希望把实现反馈和待决策项也纳入 gate：

```bash
node dist/cli.js generate schemas/examples/intent-ir-project.sample.yaml schemas/examples/intent-ir-project.compilation-template.yaml --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml
```

当前 generator 会先做 compile readiness 检查，再决定是否写出生成文件。典型阻塞项包括：

1. `meta.status` 不是 `compilable`
2. draft 条目未被允许跳过
3. required confirmations 未满足
4. open issues 未解决
5. acceptance mapping 缺失
6. feedback blockers 未解决
7. pending decisions 未解决

这说明 generate 不是“直接交给模型写代码”，而是“先过治理规则，再输出受控产物”。

## 5. 一条最短可执行路径

如果你只是想最快理解整个项目，推荐按下面顺序操作：

```bash
npm install
npm test
npm run workbench -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --stage draft --feedback schemas/examples/specstudio-implementation-feedback.sample.yaml --decision schemas/examples/specstudio-decision-record.sample.yaml
npm run submit -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out-structured build/submitted.yaml --out-readable build/submitted-readable.md --out-feedback build/submitted-feedback.yaml --out-decision build/submitted-decision.yaml --out-handoff build/delivery-handoff.json
npm run generate:code -- schemas/examples/intent-ir-project.sample.yaml schemas/examples/intent-ir-project.compilation-template.yaml
```

这条路径的意义是：

1. 先确认仓库健康
2. 再看工作台如何聚合状态
3. 再看 submit 如何产出 artifact
4. 最后看 generate 如何被 compile gate 管住

## 6. 模块接力关系

如果从代码结构理解整个流程，可以按下面的模块顺序看：

1. `src/readable/parseReadable.ts`
   负责把 Markdown 变成规范化可读文档结构
2. `src/runtime/synchronizer.ts`
   负责 readable 和 structured IR 之间的 proposal、diff、materialize、sync
3. `src/runtime/confidenceEvaluator.ts`
   负责按置信度决定 auto / warn / blocked
4. `src/runtime/submissionEvaluator.ts`
   负责决定当前是 ready、clarifying、blocked 还是 review/generate
5. `src/runtime/workbench.ts`
   负责把所有状态聚合成单一工作台视图
6. `src/runtime/delivery.ts`
   负责 submit pipeline、artifact 写回和 handoff
7. `src/runtime/generator.ts`
   负责 compile gate 和受控生成
8. `src/extension.ts`
   负责把 workbench 渲染成 VS Code 交互面板

换句话说，这个项目现在的本质不是前端应用，而是一套以 artifact 为中心的 runtime 工作流系统。

## 7. 当前实现边界

理解边界很重要，否则容易把“设计中的能力”误以为“已经落地的能力”。

当前已经落地：

1. 从 readable 到 structured 的最小闭环
2. proposal / diff / materialize / sync
3. workbench 聚合
4. submit review 与 artifact 输出
5. compile gate 与受控生成
6. VS Code 面板上的最小交互操作
7. provider 级 LLM 配置 UI

当前尚未落地：

1. 真实 WebUI
2. 真实 HTTP 后端服务
3. 真实队列与异步作业系统
4. provider 配置到运行时执行器的接线
5. 真正的 Git commit / PR 自动执行
6. 完整的 OpenCode 执行闭环

因此当前最佳理解方式是：

1. runtime 已经比较完整
2. UI 和执行器还处于接线阶段

## 8. 优化建议

下面的建议按优先级排序，优先做前四项收益最大。

### 8.1 P0：统一后端服务入口

当前 CLI、VS Code 扩展和未来 WebUI 都围绕同一批 runtime 模块工作，但还没有真正统一成一个服务层。

建议：

1. 先把 `load-workbench`、`submit-review`、`plan-delivery` 做成真实 HTTP API
2. CLI 和扩展都优先改成调用同一层 service contract，而不是各自直连 runtime

收益：

1. 降低逻辑分叉
2. 为 WebUI 和 OpenCode 输出接入打基础
3. 更容易加日志、鉴权和作业状态管理

### 8.2 P0：把 provider 配置真正接到执行器

当前 provider 配置已经能在 UI 中编辑，但仍未进入 generator、orchestrator 或 submission pipeline 的真实执行链。

建议：

1. 先把当前 provider 配置归一化成统一 profile
2. 再把 clarification 和 codegen 两类任务接到实际执行器
3. 保证执行结果只通过 artifact 回写，而不是直接覆盖结构层

收益：

1. UI 配置终于变成可执行能力
2. 可以真正验证 OpenCode / 多 provider 路由是否有效

### 8.3 P0：补齐作业事件流，支持 WebUI 与长任务

当前 submit 和 generate 都更像本地函数调用，不适合直接支撑 WebUI 的长时任务展示。

建议：

1. 为 `clarification`、`generation-jobs` 引入 job id
2. 用 SSE 或 WebSocket 推送阶段状态、日志、tool call、verification 结果
3. 把最终结果落回 workbench 可读的 artifact

收益：

1. WebUI 可以实时展示执行过程
2. OpenCode 输出能稳定转成前端可消费的事件流

### 8.4 P0：把 submit review 与 generate 解耦成两段明确流程

当前 submit pipeline 已经能带着 compilation spec 继续往 generate 走，但从治理角度看，这两段最好显式分开。

建议：

1. `submit-review` 只负责评估、补齐 artifact、生成 handoff
2. `generate-code` 单独作为 compile-gated 异步作业

收益：

1. 更容易排查阻塞点
2. 更适合接入队列和权限控制
3. 用户更容易理解“为什么现在还不能生成”

### 8.5 P1：为 workbench 引入增量刷新与缓存

当前每次刷新都重新读取文件、解析 readable、重建聚合视图。规模扩大后，这会变成明显瓶颈。

建议：

1. 按 artifact 文件时间戳做缓存
2. 只在某个 artifact 变化时重算相关 panel
3. 为 large workspace 预留异步刷新机制

收益：

1. VS Code 工作台会更顺滑
2. 后续 WebUI 首屏更快

### 8.6 P1：强化 artifact 生命周期和快照策略

当前 artifact 已经有状态字段，但还缺少统一的版本快照和幂等写回策略。

建议：

1. 所有写回都保留时间戳和来源
2. 引入 snapshot / revision id
3. 保证 feedback、decision、handoff 都能追溯到对应的 structured candidate

收益：

1. 审计更清晰
2. 更适合多轮 review 和后续多人协作

### 8.7 P1：真正打通 Git / PR 自动化

现在交付计划已经存在，但只停在“生成计划和草稿”。

建议：

1. 增加 branch 创建、patch 应用、commit、PR draft 生成的真实执行器
2. 让 handoff package 能与 Git 事件一一对应

收益：

1. 从“规划交付”走向“执行交付”
2. delivery panel 不再只是说明性 UI

### 8.8 P2：加强可观测性与历史聚合

当前已经有 review history，但还没有形成统一的流程观测面板。

建议：

1. 记录每次 submit、generate、decision、feedback 处理的耗时和结果
2. 聚合成 timeline 或 execution trace
3. 为 WebUI 和后台运维提供问题排查入口

收益：

1. 更容易定位阻塞和回归
2. 更容易分析哪些步骤最耗时、最不稳定

## 9. 结论

SpecStudio 当前最值得把握的，不是某个单独命令，而是这条治理链：

1. 用 Markdown 承接模糊需求
2. 用 Intent IR 维护结构真相
3. 用 workbench 聚合审查入口
4. 用 feedback / decision / handoff 管治理与交付
5. 用 compile gate 控制生成边界

如果按这个思路继续往前推进，这个仓库最自然的演化方向就是：

1. runtime 保持为确定性内核
2. 服务层统一对外 API
3. OpenCode 之类的执行器只负责 agent / tool / patch 执行
4. WebUI 只消费事件流和 artifact，不直接成为系统真相源