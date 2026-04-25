# SpecStudio 后端服务化与 Opencode 适配设计

## 1. 目标

这份设计回答两个问题：

1. SpecStudio 的后端应该如何从当前 CLI 原型演进为可服务化执行层
2. 现有 opencode 是否可以复用，以及应该放在什么位置

结论是：

1. 当前仓库已经有后端内核，但它还是本地 runtime + CLI，不是服务化后端
2. opencode 可以复用，但只能放在执行器层，不能替代 Intent IR 领域逻辑

## 2. 当前事实

当前仓库里，真正控制业务语义的是这些模块：

1. `src/runtime/workbench.ts`：聚合工作台视图
2. `src/runtime/submissionEvaluator.ts`：决定是否可提交、是否阻塞、需要哪些澄清
3. `src/runtime/synchronizer.ts`：负责 readable 和 structured IR 的 proposal、materialize、sync
4. `src/runtime/delivery.ts`：负责 submit pipeline、feedback、decision、handoff
5. `src/runtime/generator.ts`：负责 compile gate 和受控代码生成

UI 入口 `src/extension.ts` 只是把这些能力渲染到 VS Code webview。CLI 入口 `src/cli.ts` 只是把这些能力暴露为命令。

因此，当前系统缺的不是“业务后端逻辑”，而是：

1. 服务层 API
2. 作业模型和异步执行层
3. provider 配置到真实执行器的接线
4. agent 执行结果回写到 artifact 的适配层

## 3. 分层架构

SpecStudio 的生产后端应拆成五层。

### 3.1 状态层

状态层负责读取和写回系统真相源：

1. readable markdown
2. structured Intent IR
3. feedback report
4. decision record
5. compilation spec
6. delivery handoff package

当前阶段可以继续使用 Git + 文件系统。后续如果需要多人协作或审计，可替换为对象存储或数据库，但状态模型不应改变。

### 3.2 领域运行时层

这一层必须保持确定性，继续由现有 runtime 模块承担。它负责：

1. workbench 聚合
2. proposal / diff / materialize / sync
3. submission evaluation
4. compile gate
5. delivery plan
6. artifact 语义约束

这一层不应该依赖某个具体 LLM 平台。

### 3.3 服务层

服务层把 runtime 能力暴露成稳定 API，并区分同步请求和异步作业。

建议接口见 `src/backend/serviceContract.ts`，当前定义了六个操作：

1. `load-workbench`
2. `sync-intent`
3. `submit-review`
4. `run-clarification`
5. `generate-code`
6. `plan-delivery`

其中前四类以 artifact 为输入输出，后两类需要进入作业系统。

### 3.4 执行器层

执行器层专门负责 LLM 或 agent 执行，不持有领域真相源。

它负责：

1. 接收服务层分派的任务
2. 读取必要 artifact
3. 调用模型、工具和验证命令
4. 返回结构化执行结果
5. 把结果交回服务层，由服务层统一落盘

这里正是 opencode 最适合接入的位置。

### 3.5 UI / CLI 层

VS Code extension、CLI、未来的 Web 前端都属于这一层。它们只负责：

1. 触发后端操作
2. 展示执行状态
3. 编辑配置
4. 呈现 artifacts 和审查结果

它们不应直接承载业务规则。

## 4. 服务 API 设计

建议服务 API 如下。

### 4.1 `GET /api/workbench`

用途：加载工作台聚合视图。

流程：

1. 读取 readable、structured、feedback、decision
2. 调用 `buildWorkbenchView`
3. 返回单一 workbench JSON

这是同步接口，不需要 LLM。

### 4.2 `POST /api/intent/sync`

用途：将低风险 readable 变更 materialize 为结构候选和可读投影。

流程：

1. 读取 readable 和 structured
2. 调用 `materializeReadableIntent`
3. 调用 `exportReadableIntent`
4. 返回结构候选和投影 artifact

这是同步接口，不需要 LLM。

### 4.3 `POST /api/submissions`

用途：执行本地 submit pipeline 的服务化版本。

流程：

1. 读取 readable、structured、feedback、decision
2. 调用 `evaluateSubmission`
3. 调用 `runLocalDeliveryPipeline`
4. 写回 feedback、decision、handoff

这仍然是同步接口，系统真相仍然来自 artifact，而不是执行器返回的自由文本。

### 4.4 `POST /api/clarifications`

用途：创建澄清作业。

流程：

1. 从 workbench 聚合当前 blocker 和待确认项
2. 调用 `buildClarificationTemplate`
3. 将模板和上下文交给执行器
4. 返回 job id，并在完成后写回 proposal / clarification artifact

这是异步接口，需要 LLM。

### 4.5 `POST /api/generation-jobs`

用途：创建 compile-gated code generation 作业。

流程：

1. 读取 structured、compilation spec、feedback、decision
2. 先执行 compile gate
3. gate 通过后把上下文交给执行器
4. 返回 job id，并在完成后写回 generated output 或 patch plan

这是异步接口，需要 LLM。

### 4.6 `POST /api/delivery/plan`

用途：组装 Git / PR 交付计划。

流程：

1. 读取 structured、feedback、decision
2. 调用 `planGitDrivenDelivery`
3. 返回 delivery plan / handoff package

这是同步接口，不需要 LLM。

## 5. 为什么 opencode 只能放在执行器层

opencode 适合解决的是：

1. provider 路由
2. 模型调用
3. 工具调用
4. 流式日志
5. patch 生成
6. 验证命令编排

但 SpecStudio 的核心价值不在这些通用执行能力，而在：

1. Intent IR 的状态机
2. readable 和 structured 的双向同步规则
3. feedback / decision artifact 的语义
4. compile gate
5. delivery handoff 规则

这些都属于项目自己的领域层，不能外包给 agent runtime。

因此正确关系应该是：

1. SpecStudio 决定做什么
2. opencode 负责怎么执行
3. 最终系统真相仍然回到 SpecStudio artifact

## 6. OpencodeAdapter 设计

当前仓库已新增一版最小 adapter 骨架：

1. `src/backend/providerProfile.ts`
2. `src/backend/opencodeAdapter.ts`
3. `src/backend/serviceContract.ts`

### 6.1 provider profile

`providerProfile.ts` 负责把当前 UI 配置转成后端可消费的规范 profile。

它做的事包括：

1. 根据 `src/llmProviders.ts` 中的字段定义进行类型归一化
2. 把 number、integer、boolean、stringList、json 配置转换成稳定结构
3. 解析默认值
4. 生成 endpoint、model、timeout、credentials 等统一字段

这样后续无论是 VS Code 配置、服务端数据库配置还是环境变量，都可以先映射为同一份 profile，再交给执行器。

### 6.2 opencode job request

`opencodeAdapter.ts` 把 SpecStudio 任务映射为 opencode 作业请求。

当前定义了三类任务：

1. `clarification`
2. `proposal-review`
3. `codegen`

它们会映射出：

1. provider 选择与默认参数
2. system prompt
3. artifact 上下文
4. tool policy
5. response format
6. metadata

其中 tool policy 的边界是关键：

1. clarification 只能读 artifact
2. proposal-review 允许写 proposal artifact，但不直接改代码
3. codegen 才允许 patch 和 verification

## 7. 当前已实现与未实现

当前仓库已经补上的内容：

1. 服务层操作与 API 合约类型
2. 后端执行计划模型
3. provider profile 归一化
4. opencode job request 映射
5. 对上述能力的单元测试

当前仍未完成的内容：

1. 真正的 HTTP 服务进程
2. 真实的队列 / job store
3. 对 opencode SDK 或 API 的实际调用
4. 执行完成后的 artifact 回写闭环
5. 从 `src/extension.ts` 或未来 Web 前端发起真实远程调用

## 8. 推荐落地顺序

建议按下面顺序推进，而不是一口气做完整平台：

1. 先把 `GET /api/workbench`、`POST /api/submissions`、`POST /api/delivery/plan` 服务化
2. 再把 `specstudio.llm.activeProvider` 和 `specstudio.llm.providers.*` 映射为 `NormalizedLlmProviderProfile`
3. 接着实现 `POST /api/clarifications`，让 opencode 先只做读 artifact + 写 proposal
4. 最后再实现 `POST /api/generation-jobs`，把 patch 与 verification 放入异步执行链

这样可以先让后端服务化，不会因为 codegen 作业最复杂而卡住全部演进。