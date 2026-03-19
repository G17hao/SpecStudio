# Intent IR 项目可读文档层示例

## 文档信息

- 文档标识：project.intent.intent-ir
- 文档名称：Intent IR 项目意图定义
- 意图版本：0.1.0
- 协议版本：0.1.0
- 当前状态：可编译
- 负责人：founder、tech-lead
- 输入来源：discussion-history、repo-docs、llm-modeling-session
- 已启用扩展：product-design、developer-tooling

## 1. 项目定位

Intent IR 项目要做的，不是另一个代码补全工具，而是一套面向软件开发上游语义的设计意图底座。

它的核心目标是：

1. 让人类设计意图先被稳定表达出来
2. 让这份表达既适合人协作，也适合机器处理
3. 让 LLM、校验器、同步器和生成器围绕同一份 canonical state 工作

换句话说，Intent IR 项目更像一个面向设计意图的交互式语义编译系统。

## 2. 编译链视角

### 上游输入

系统要接住的输入包括：

1. 用户自然语言需求
2. 讨论记录与会议纪要
3. 产品定义与架构说明
4. 已有文档与仓库上下文

### 中间阶段

系统会将这些输入逐步整理为：

1. 可读文档层
2. 结构清单层

其中：

1. 可读文档层是面向人类的前端表示
2. 结构清单层是面向机器的 canonical IR

### 下游产物

当结构清单层足够稳定后，系统应能继续产出：

1. 差异报告
2. 同步提案
3. 校验结果
4. schema
5. 测试与实现骨架

## 3. 项目目标

### 建立设计意图的上游工程表示

- 标识：goal.establish-intent-layer
- 优先级：P0
- 当前状态：生效中
- 来源：用户明确输入
- 成熟度：已确认
- 确认状态：用户已确认

为软件项目建立一层位于自然语言与代码之间的稳定工程表示，使设计意图可以被人类、LLM 和工具链共同消费。

成功标准：

1. 项目能够用统一协议描述目标、对象、约束、行为、验收和决策
2. 这层表示可被文档层和结构层共同承载

对应验证：

1. acceptance.project-can-be-modeled

### 建立可读文档层与结构清单层双表示

- 标识：goal.dual-layer-representation
- 优先级：P0
- 当前状态：生效中
- 来源：用户明确输入
- 成熟度：已确认
- 确认状态：用户已确认

让同一份设计意图既能以人类友好的方式协作，也能以机器稳定的方式校验、同步和生成。

成功标准：

1. 同一份项目意图同时存在 Markdown 文档层与 YAML 结构层实例
2. 两层之间存在明确映射与同步规则

对应验证：

1. acceptance.dual-layer-syncable

### 验证 Intent IR 可作为开发流程底座

- 标识：goal.validate-intent-driven-dev
- 优先级：P0
- 当前状态：生效中
- 来源：用户明确输入
- 成熟度：已审查
- 确认状态：用户已确认

验证设计意图是否能成为软件开发流程中的稳定上游事实，而不只是讨论材料。

成功标准：

1. 至少形成一版协议、schema、映射规则、同步规则和 MVP 方案
2. 能继续演进为最小同步器 CLI 原型

对应验证：

1. acceptance.milestone-doc-set-complete
2. acceptance.sync-loop-design-complete

### 支持置信度驱动的渐进式文档构建

- 标识：goal.confidence-driven-progressive-authoring
- 优先级：P0
- 当前状态：生效中
- 来源：用户明确输入
- 成熟度：已确认
- 确认状态：用户已确认

用户不可能一轮就把意图表达完整。系统必须支持多轮对话中逐步收敛——从模糊草图到可编译的正式文档，并且置信度高的内容可以直接执行、置信度低的内容以选项方式呈现给用户。

成功标准：

1. 系统能自动将 IR 条目按置信度分为可直接执行、需确认和不可执行三个层级
2. 可读文档支持从 sketch 到 final 的五阶段渐进构建
3. 每个草案阶段有对应的 Agent 提示策略，控制 Agent 的输出行为

对应验证：

1. acceptance.confidence-tiers-work
2. acceptance.draft-stages-advance

## 4. 系统分层

### 可读文档层

- 标识：object.readable-intent-document
- 类型：artifact
- 当前状态：生效中
- 来源：用户明确输入
- 成熟度：已确认
- 确认状态：用户已确认

这是面向人类协作的主工作面，适合讨论、评审、修改和逐步收敛语义。

关键属性：

1. markdownPath: string，必填
2. sectionOrder: array，必填
3. semanticAnchors: array，必填

生命周期：

1. drafted
2. reviewed
3. synced

### 文档编辑工作台

- 标识：object.intent-editing-workbench
- 类型：tooling-surface
- 当前状态：生效中
- 来源：模型推断
- 置信度：0.95
- 成熟度：提案态
- 确认状态：用户已确认

第一阶段不自研专用编辑器，而是先复用成熟的开源 Markdown 编辑工作台，并在其上接入模板、校验和 agent 能力。

关键属性：

1. editorType: string，必填
2. templateSupport: boolean，必填
3. agentEntry: string，必填
4. gitIntegration: boolean，必填

推荐形态：

1. 先采用 VS Code 作为主工作台，直接编辑 Markdown 文档
2. 通过命令、扩展或侧边面板接入 Intent agent
3. 后续如需独立产品体验，再演进为专用 Web 编辑器

生命周期：

1. adopted
2. integrated
3. productized

### 结构清单层

- 标识：object.structured-intent-manifest
- 类型：artifact
- 当前状态：生效中
- 来源：模型推断
- 置信度：0.96
- 成熟度：已审查
- 确认状态：用户已确认

这是面向机器处理的 canonical state，承载字段、关系、验证和同步锚点。

关键属性：

1. schemaPath: string，必填
2. sections: array，必填
3. itemIds: array，必填
4. metadata: object，必填

生命周期：

1. drafted
2. normalized
3. synced
4. compilable

### 同步器

- 标识：object.intent-synchronizer
- 类型：service
- 当前状态：生效中
- 来源：模型推断
- 置信度：0.91
- 成熟度：提案态
- 确认状态：用户已确认

同步器负责在可读文档层与结构清单层之间建立双向同步、差异比较和提案输出。

关键属性：

1. parser: module，必填
2. matcher: module，必填
3. differ: module，必填
4. merger: module，必填

生命周期：

1. designed
2. prototyped
3. validated

### Agent 执行层

- 标识：object.agent-execution-layer
- 类型：service-layer
- 当前状态：生效中
- 来源：用户明确输入
- 成熟度：提案态
- 确认状态：用户已确认

Agent 执行层负责围绕同一份 Intent IR 状态完成抽取、建模、归一化、同步、审查、提案和下游生成。

设计原则：

1. agent 围绕共享状态工作，而不是互相自由聊天
2. agent 按职责拆分，而不是按提示词随意切分
3. 高风险改动必须进入确认流
4. 结构清单层始终作为机器 canonical state

核心 agent：

1. 意图编辑 agent（由原意图输入 agent 与可读文档建模 agent 合并而成）
作用：前端人机交互的统一入口，具有两种工作模式——对话模式下从用户自然语言指令中抽取意图并直接生成 IR 变更；建模模式下当用户直接编辑文档时切换为审查和建模角色
2. 结构归一化 agent
作用：把可读语义归一化为稳定的结构清单层条目
3. 映射与同步 agent
作用：维护文档层与结构层之间的一致性，生成 diff 和同步结果
4. 校验与审查 agent
作用：检查缺项、冲突、不可验证项和编译就绪度；同时作为工作台的内建审查能力，在每次关键操作时自动触发
5. 决策与提案 agent
作用：把高风险变化、冲突和多方案收敛成可供人工裁决的提案
6. 下游生成 agent
作用：从成熟 Intent IR 生成 schema、测试骨架、实现草案等产物
7. 编排 agent
作用：控制各 agent 的执行顺序、权限边界和状态流转

MVP 首批落地 agent：

1. 意图编辑 agent
原因：这是人类协作面的统一入口，对话模式和建模模式覆盖了用户的两种主要交互路径
2. 结构归一化 agent
原因：这是形成 canonical Intent IR 的核心步骤
3. 映射与同步 agent
原因：没有同步能力，双层表示会迅速分叉
4. 校验与审查 agent
原因：没有审查能力，系统无法稳定发现缺项、冲突和高风险变化

暂不作为第一批强制落地的 agent：

1. 决策与提案 agent
说明：第一阶段可以先由校验与审查 agent 输出简化提案
2. 下游生成 agent
说明：在同步闭环稳定后再进入
3. 编排 agent
说明：第一阶段先做最小编排逻辑，再逐步独立为完整 agent

### 置信度评估引擎

- 标识：object.confidence-evaluator
- 类型：service
- 当前状态：生效中
- 来源：用户明确输入
- 置信度：0.95
- 成熟度：已确认
- 确认状态：用户已确认

置信度评估引擎负责对 IR 中的每个条目计算有效置信度，并按三级阈值分层——置信度 ≥ 0.7 的条目可直接执行（auto），0.4 ≤ 置信度 < 0.7 标记为警告可选项（warn），置信度 < 0.4 的条目拒绝自动执行、必须由用户抉择（blocked）。

核心能力：

1. 根据条目的 origin、confidence、maturity、confirmation 和 alternatives 计算有效置信度
2. 用户确认（user-confirmed）或成熟度为已审查（reviewed）时，自动提升置信度
3. 存在多个备选方案时，降低置信度以提示歧义
4. 输出结构化的执行计划（ExecutionPlan），按 auto / warn / blocked 分组
5. 输出面向 UI 的交互视图（InteractiveExecutionView），每个条目附带"查看说明"和"选择/确认"两个操作按钮

关键属性：

1. autoExecuteThreshold: number，必填，默认 0.7
2. warnExecuteThreshold: number，必填，默认 0.4

生命周期：

1. designed
2. implemented
3. validated

### 草案会话管理器

- 标识：object.draft-session-manager
- 类型：service
- 当前状态：生效中
- 来源：用户明确输入
- 置信度：0.93
- 成熟度：已确认
- 确认状态：用户已确认

草案会话管理器负责管理从 sketch 到 final 的五阶段渐进式文档构建过程。它跟踪对话轮次、维护区块覆盖度分析、生成待回答问题清单，并在每个阶段为 Agent 提供专门的提示策略。

五个阶段：

1. sketch — 用户自由描述想法，Agent 提取关键要素，不追问细节
2. outline — Agent 生成结构大纲，标注已知/待定/假设，高置信度直接填入
3. draft — 逐区块填充详细内容，≥0.7 直接写入，0.4-0.7 标记警告，<0.4 列出备选方案
4. review — 所有区块就绪，交叉校验一致性，汇总待确认清单
5. final — 用户确认所有待决项，清除模糊标记，输出正式可读文档

核心能力：

1. 对话轮次管理：记录 user/agent 交互，标注每轮提取的意图和解决的条目
2. 区块覆盖度分析：对 IR 的 9 个区块标注 empty / partial / complete / confirmed
3. 阶段推进门控：每个阶段有必须满足的前置条件，不满足则阻塞推进
4. 待回答问题生成：结合置信度评估的 blocked/warn 结果，自动生成 blocking / important / optional 三级问题
5. Agent 提示策略：每个阶段生成独立的 systemPrompt、behaviorRules、outputFormat 和 confidenceGuidance

关键属性：

1. currentStage: DraftStage，必填
2. sectionStatuses: array，必填
3. pendingQuestions: array，必填

生命周期：

1. designed
2. implemented
3. validated

### 提交评估器

- 标识：object.submission-evaluator
- 类型：service
- 当前状态：生效中
- 来源：用户明确输入
- 置信度：0.90
- 成熟度：已确认
- 确认状态：用户已确认

提交评估器是前端侧的核心 agent 组件。它的主模式是“agent 主写、用户操控”——用户给出方向性指令，提交评估器直接生成完整的文档变更，用户审查和微调后提交。当用户也可以直接编辑文档，此时提交评估器切换为审查模式评估 diff。无论哪种模式，最终都经过确认后翻译为 IR 并提交到 Git。

核心能力：

1. 生成模式：根据用户自然语言指令，直接生成完整的文档变更（含 behavior、acceptance、关联对象等），展示给用户确认或微调
2. 审查模式：当用户直接编辑文档时，解析 diff 并评估语义完整性和一致性
3. 与用户进行多轮沟通以完善修改意图——澄清歧义、补充缺项、确认优先级
4. 将确认后的修改翻译为 IR 结构层变更
5. 将 IR 变更提交到 Git，触发后端评估流程
6. 接收后端反馈的阻塞信息，转化为用户可理解的问题并与用户沟通
7. 每轮完成后主动建议下一步操作（见 behavior.agent-proactive-suggestion）

关键属性：

1. pendingEdits: array，待评估的编辑列表
2. clarificationQuestions: array，待用户回答的问题
3. evaluationStatus: string，当前评估状态（generating / evaluating / clarifying / ready / blocked）
4. mode: string，当前模式（generate / review）
5. suggestedNextSteps: array，建议的下一步操作列表

生命周期：

1. designed
2. prototyped
3. validated

### 后端可行性检查器

- 标识：object.backend-feasibility-checker
- 类型：service
- 当前状态：生效中
- 来源：用户明确输入
- 置信度：0.88
- 成熟度：已确认
- 确认状态：用户已确认

后端可行性检查器在 IR 变更提交到 Git 后被触发，负责评估变更在目标项目中的可实现性。它检查技术约束、依赖关系、接口兼容性和资源可用性，如果变更可行则直接落地到项目，如果发现阻塞点则将详细的阻塞报告反馈到前端。

核心能力：

1. 接收 Git 提交中的 IR 变更，解析影响范围
2. 评估变更的技术可行性——是否与现有架构冲突、依赖是否满足、接口是否兼容
3. 可行时直接执行变更落地：生成代码、更新配置、运行验证
4. 不可行时生成结构化阻塞报告，包含阻塞原因、影响范围和建议的替代方案
5. 将阻塞报告通过反馈通道传回前端提交评估器

关键属性：

1. feasibilityStatus: string，可行性状态（checking / feasible / blocked）
2. blockingReasons: array，阻塞原因列表
3. suggestedAlternatives: array，建议的替代方案

生命周期：

1. designed
2. prototyped
3. validated

### 失败策略引擎

- 标识：object.failure-strategy-engine
- 类型：service
- 当前状态：生效中
- 来源：用户明确输入
- 置信度：0.92
- 成熟度：已确认
- 确认状态：用户已确认

失败策略引擎负责管理系统中所有行为的失败分类和默认处理策略。它将失败分为四个层级（基础设施、依赖服务、数据、用户交互），每个层级有全局默认策略，单个 behavior 可以覆盖特定层级的策略。代码生成时，LLM 根据策略声明自动注入错误处理代码，而不是自由发挥。

失败分类四层级：

1. infrastructure（基础设施）—— 网络、存储、计算资源，如网络断开、磁盘满、内存不足
2. dependency（依赖服务）—— 上下游服务，如 Git 不可达、后端 API 超时、LLM 服务报错
3. data（数据）—— 数据完整性，如并发冲突、schema 版本不匹配、脏数据
4. interaction（用户交互）—— 用户行为，如用户关闭浏览器、长时间不操作、重复提交

全局默认策略：

1. infrastructure 默认：retry-then-surface——重试 2 次（指数退避），仍失败则暴露给用户，失败前状态必须可恢复
2. dependency 默认：circuit-breaker——超时 30s，熔断后降级处理，向用户显示警告
3. data 默认：fail-loud——直接报错中断流程，要求人工介入
4. interaction 默认：auto-save-and-resume——空闲 30 分钟超时，重复提交幂等处理，中断操作自动保存草稿

关键属性：

1. failureCategories: array，失败分类枚举（infrastructure / dependency / data / interaction）
2. defaultStrategies: object，每个分类的全局默认策略
3. overrideRegistry: object，各 behavior 的策略覆盖注册表

生命周期：

1. designed
2. prototyped
3. validated

## 5. 关键不变量

### 条目标识在两层之间必须稳定

- 标识：invariant.ids-stable-across-layers
- 严重级别：critical
- 当前状态：生效中

同一语义条目在可读文档层与结构清单层之间同步时，必须保持稳定标识。

对应验证：

1. acceptance.ids-remain-stable

### 结构清单层是机器 canonical state

- 标识：invariant.structured-layer-canonical
- 严重级别：high
- 当前状态：生效中

进入稳定工程阶段后，结构清单层应作为机器处理、校验、生成和 diff 的 canonical state。

对应验证：

1. acceptance.structured-layer-used-for-sync

### 高风险变更必须进入确认流

- 标识：invariant.high-risk-changes-reviewed
- 严重级别：high
- 当前状态：生效中

涉及不变量、接口契约、兼容性要求和关键目标的变更，不得静默自动同步。

对应验证：

1. acceptance.high-risk-change-proposal

### Agent 必须围绕共享 canonical state 协作

- 标识：invariant.agents-share-canonical-state
- 严重级别：critical
- 当前状态：草稿

各类 agent 必须围绕同一份 Intent IR 结构状态工作，不应依赖彼此的自由聊天上下文作为最终事实来源。

对应验证：

1. acceptance.agents-operate-on-shared-state

### 行为的失败处理必须结构化声明

- 标识：invariant.failure-coverage-required
- 严重级别：high
- 当前状态：生效中

每个涉及外部交互（网络调用、文件操作、用户输入、依赖服务）的 behavior，其 failureMode 必须覆盖四个失败层级（infrastructure / dependency / data / interaction）。允许继承全局默认策略，但不允许完全缺失。缺少声明的 behavior 不得进入 compilable 状态。仅声明叙事性文本（如“当 XX 失败时”）而没有分类和策略的，视为不完整。

对应验证：

1. acceptance.failure-coverage-validated

### 前端与后端的写入域必须物理隔离

- 标识：invariant.frontend-backend-write-isolation
- 严重级别：critical
- 当前状态：生效中

前端 agent 只写意图内容（goals、objects、behaviors、decisions 等语义字段），后端 agent 只写评估结果（delivery status、blocking reports、feasibility 标记、test results）。两者的写入域在物理文件或命名空间层面隔离，消除 Git 文本级冲突的可能性。违反分区的写入操作必须被拒绝。

对应验证：

1. acceptance.write-isolation-enforced

## 6. 关键行为

### 从讨论材料生成项目意图初稿

- 标识：behavior.bootstrap-project-intent
- 当前状态：生效中

触发条件：

用户给出方向性讨论、产品定义和协议草案。

主流程：

1. 抽取目标、对象、规则和验收
2. 形成可读文档层初稿
3. 形成结构清单层初稿
4. 记录来源、成熟度和确认状态

失败语义：

1. 当语义无法唯一确定时，不直接伪造结构结论

回滚要求：

1. 不稳定条目必须退回提案态，而不是伪装为已确认

### 同步文档层与结构层

- 标识：behavior.sync-two-layers
- 当前状态：生效中

触发条件：

用户或 Agent 修改任一层表示。

主流程：

1. 解析输入
2. 匹配条目
3. 生成 diff
4. 自动应用低风险变更
5. 输出高风险提案

失败语义：

1. 当标识冲突或语义冲突无法自动裁决时，进入冲突状态

回滚要求：

1. 不得在未确认的情况下覆盖 canonical state

### 编排 agent 调度执行链

- 标识：behavior.orchestrate-agent-pipeline
- 当前状态：生效中

触发条件：

用户新增意图、修改现有定义，或系统进入同步、校验和生成阶段。

主流程：

1. 编排 agent 判断当前输入属于新增、修改、确认还是冲突修复
2. 调用意图编辑 agent 处理前端语义（对话模式或建模模式）
3. 调用结构归一化 agent 更新结构清单层
4. 调用校验与审查 agent 输出缺项和风险
5. 必要时调用决策与提案 agent 形成待确认提案
6. 当达到 compilable 门槛时调用下游生成 agent

失败语义：

1. 当 agent 之间对同一变更给出不一致结论时，流程进入待审查状态

回滚要求：

1. 未确认的高风险变更不得进入下游生成阶段

### 通过 Git 提交驱动意图收敛与代码变更

- 标识：behavior.git-driven-intent-delivery
- 当前状态：生效中

触发条件：

用户提交可读文档层变更，或结构清单层生成结果进入仓库。

主流程：

1. 用户在 Markdown 工作台中编辑可读文档层
2. 用户将文档提交到意图仓库
3. 监视器或 CI 识别提交并触发 Intent CLI
4. 生成或更新结构清单层 YAML
5. 将 YAML 变更作为独立提交或 PR 写回意图仓库，或同步到下游仓库
6. 代码生成 agent 基于 YAML diff 修改已有代码或生成增量骨架
7. 将代码变更提交到代码仓库，并附带来源提交与变更说明

补充约束：

1. 当项目尚未达到 compile-readiness 门槛时，交付流必须停在拒绝生成并输出阻塞项，不得伪造代码已生成

失败语义：

1. 当 Markdown 无法解析时，流水线停止在结构层生成之前
2. 当 YAML 校验失败时，代码生成 agent 不得继续执行
3. 当代码修改失败、测试失败或补丁冲突时，生成失败报告和待处理提案

回滚要求：

1. 任一阶段失败都不得伪造“已同步”状态
2. 失败阶段必须保留输入提交、diff 和错误上下文，供人工审查或重试

### 按置信度分层执行

- 标识：behavior.confidence-tiered-execution
- 当前状态：生效中

触发条件：

用户要求执行一批 IR 条目的操作（如同步、生成、确认）。

主流程：

1. 对所有涉及条目运行置信度评估
2. 置信度 ≥ 0.7（auto）的条目直接执行，不打断用户
3. 置信度在 0.4-0.7（warn）的条目直接执行最优解并显著标注，用户可随时回退
4. 置信度 < 0.4（blocked）的条目拒绝自动执行，在交互界面中显示为必须决策的列表
5. 对 blocked 条目，如果存在 alternatives，在列表中展示各备选方案的说明和选中按钮
6. 输出面向 UI 的交互视图，包含 readyToExecute、warnings、blocked 三组及整体状态消息

失败语义：

1. 当所有条目都是 blocked 时，整体状态为"blocked"，不执行任何操作
2. 当存在 warn 但无 blocked 时，整体状态为"needs-attention"，可继续执行

回滚要求：

1. warn 条目必须支持用户随时回退，回退操作应与原操作一样简单
2. blocked 条目的选项选择在用户确认前不得写入 IR

### 渐进式草案构建

- 标识：behavior.progressive-draft-authoring
- 当前状态：生效中

触发条件：

用户开启新项目或在对话中逐步描述需求。

主流程：

1. 系统创建 draft session，初始阶段为 sketch
2. Agent 根据对话内容自动判断当前应处于哪个阶段，并相应调整输出策略——用户无需感知阶段切换
3. sketch 阶段：提取关键要素（想做什么、给谁用、核心约束），输出要素清单和假设列表
4. outline 阶段：将要素映射到 IR 区块大纲，高置信度直接填入、低置信度占位
5. draft 阶段：逐区块填充详细内容，模糊项标记 ⚠️ 或 ❓，附带 alternatives
6. review 阶段：不新增内容，交叉校验区块间一致性，生成待确认清单
7. final 阶段：应用用户确认，清除模糊标记，输出正式可读文档
8. 阶段推进自动进行——当覆盖率和已确认比例达到阶段阈值时，agent 自动切换内部策略而非弹确认框

失败语义：

1. 当门控条件不满足时，保持当前阶段策略不变，不阻断用户工作流
2. Agent 在 sketch 阶段不应追问过多细节，避免将用户拒之门外

回滚要求：

1. 任何阶段的草案都可以回退到上一阶段重新填充

### 编辑-评估-交付流水线

- 标识：behavior.edit-evaluate-deliver
- 当前状态：生效中

触发条件：

用户在可读文档层完成编辑并点击提交。

主流程：

1. 用户在 Markdown 工作台中编辑可读文档层
2. 用户点击提交，系统将 diff 发送给提交评估器
3. 提交评估器分析修改内容，评估语义完整性和置信度
4. 如果修改有歧义或缺项，提交评估器与用户进行多轮沟通，直到意图清晰
5. 用户确认后，提交评估器将修改翻译为 IR 结构层变更
6. 将 IR 变更提交到 Git 仓库
7. 后端可行性检查器被触发，评估变更在项目中的可实现性
8. 可行时，后端直接将变更落地到项目——生成代码、更新配置、运行测试
9. 落地成功后，更新 IR 状态为已交付

失败语义：

1. 当提交评估器无法理解修改意图时，进入澄清模式而非拒绝提交
2. 当后端评估发现阻塞点时，触发阻塞反馈流程（见 behavior.backend-blocking-feedback）
3. 当落地过程中测试失败时，回滚代码变更并生成失败报告

回滚要求：

1. 前端评估阶段的澄清和沟通不修改 IR，只有用户确认后才写入
2. 后端落地失败时必须回滚到提交前状态，不得留下部分落地的残留

### 后端阻塞反馈

- 标识：behavior.backend-blocking-feedback
- 当前状态：生效中

触发条件：

后端可行性检查器评估 IR 变更后发现无法实现的阻塞点。

主流程：

1. 后端检查器生成结构化阻塞报告，包含每个阻塞原因、影响范围和建议替代方案
2. 阻塞报告通过反馈通道传回前端提交评估器
3. 提交评估器将技术阻塞信息翻译为用户可理解的说明
4. 提交评估器与用户沟通阻塞详情，提供替代方案选择
5. 用户选择替代方案或修改意图后，重新进入编辑-评估-交付流水线
6. 如果用户决定暂不解决，将阻塞点记录为 open issue

失败语义：

1. 当反馈通道不可用时，阻塞信息必须持久化到 IR 的 openIssues 中，不得丢失
2. 当用户选择的替代方案仍然不可行时，循环进入下一轮阻塞反馈

回滚要求：

1. 阻塞反馈期间不修改已提交的 IR，替代方案只有在用户确认后才作为新的提交进入流水线

### Agent 主动建议下一步

- 标识：behavior.agent-proactive-suggestion
- 当前状态：生效中

触发条件：

任何前端 agent 完成一轮任务后。

主流程：

1. Agent 完成当前任务后，简要总结本轮完成的内容
2. 分析当前 IR 状态（覆盖度、待确认项、未解决问题）
3. 生成 1-3 个建议的下一步操作，按优先级排序
4. 展示给用户，用户可以选择一个、给出新方向、或忽略建议

建议生成规则：

1. 如果存在 blocked 条目，优先建议解决阻塞
2. 如果存在未覆盖的 IR 区块，建议填充内容
3. 如果当前阶段可以推进，建议推进到下一阶段
4. 如果所有区块已覆盖且无阻塞，建议提交

失败语义：

1. 如果无法生成有意义的建议，输出当前 IR 状态摘要即可，不强制建议

回滚要求：

1. 建议本身不修改 IR，只有用户选择后才触发实际操作

### 失败感知的代码生成

- 标识：behavior.failure-aware-code-generation
- 当前状态：生效中

触发条件：

代码生成 agent 基于 IR behavior 生成实现代码。

主流程：

1. 读取目标 behavior 的 flow 步骤
2. 对每个涉及外部交互的步骤，识别它可能触发哪些失败层级
3. 查找该 behavior 的失败策略声明：有显式 override 则用 override，否则用全局默认
4. 根据策略生成对应的错误处理代码：
   - retry-then-surface → 生成重试逻辑 + 用户可见错误 + 状态恢复
   - circuit-breaker → 生成超时、熔断、降级逻辑
   - fail-loud → 生成中断流程的代码，绝不静默 catch
   - auto-save-and-resume → 生成自动保存、幂等提交、会话恢复逻辑
5. 对于缺少失败声明的步骤，拒绝生成并报告缺失，而不是自由发挥

失败语义：

1. 当某个步骤的失败策略缺失时，不生成代码，而是输出失败覆盖缺失报告
2. 不得生成空的 catch 块或仅包含 console.log 的 catch 块

回滚要求：

1. 生成的错误处理代码必须确保失败时系统状态可回滚到操作前

### 语义冲突提案

- 标识：behavior.semantic-conflict-proposal
- 当前状态：生效中

触发条件：

后端 agent 检测到其正在评估或已评估的 IR 条目被前端删除、移动或语义重定义。

主流程：

1. 后端检测到目标条目的状态与评估启动时不一致（条目被删除、字段语义变化、或版本过时）
2. 后端不是报错或静默丢弃评估结果，而是生成结构化冲突提案
3. 冲突提案包含：冲突类型（delete-vs-update / stale-version / semantic-drift）、双方操作摘要、建议的解决方案
4. 提案通过 judgment card 呈现给用户：用户选择采纳前端变更（丢弃后端评估）、采纳后端评估（恢复条目）、或给出新方向
5. 用户裁决后，裁决结果作为新提交写入 IR

失败语义：

1. 当冲突提案无法自动分类时，回退为通用的"需要用户决策"提案，附带双方完整 diff
2. 基于过时版本的评估结果被自动标记为 stale，不作为有效评估展示

回滚要求：

1. 冲突提案本身不修改 IR，只有用户裁决后才写入
2. 如果用户选择恢复被删除的条目，必须恢复到删除前的完整状态

## 7. 工程约束

### 第一阶段必须以文档和 CLI 为主

- 标识：constraint.cli-first-mvp
- 类型：scope-constraint
- 优先级：P0
- 当前状态：生效中

第一阶段以协议、示例、同步规则和 CLI 原型为主，不优先做图形化编辑器。

对应验证：

1. acceptance.mvp-scope-controlled

### 第一阶段只覆盖最小闭环

- 标识：constraint.minimal-sync-scope
- 类型：scope-constraint
- 优先级：P0
- 当前状态：生效中

第一阶段只覆盖可读层、结构层、diff、同步提案和基础校验，不追求全领域和全自动生成。

对应验证：

1. acceptance.sync-loop-design-complete

### 第一阶段优先复用现有 Markdown 编辑器

- 标识：constraint.editor-adoption-first
- 类型：scope-constraint
- 优先级：P0
- 当前状态：生效中

第一阶段优先复用成熟 Markdown 编辑器和 Git 工作流，不在 MVP 内自研专用编辑器壳层。

对应验证：

1. acceptance.editing-surface-works

## 8. 外部接口

### Intent CLI

- 标识：interface.intent-cli
- 类型：cli
- 当前状态：生效中

该接口提供最小命令面，用于解析、比较、同步、校验和提案输出。

输入：

1. readableDocumentPath: string
说明：可读文档层文件路径
2. structuredManifestPath: string
说明：结构清单层文件路径
3. command: string
说明：parse、diff、sync、validate、propose 之一

输出：

1. normalizedState: object
说明：归一化后的内部状态
2. diffReport: object
说明：条目级与字段级差异
3. proposals: array
说明：待确认的高风险变更提案

版本策略：

优先保持命令语义稳定，再逐步扩展参数面。

兼容性要求：

小版本升级不得破坏已有 sample 和同步流程。

### Git 驱动交付接口

- 标识：interface.git-driven-delivery
- 类型：pipeline
- 当前状态：生效中

该接口定义从文档提交到 YAML 收敛，再到代码修改的仓库边界与事件流。

输入：

1. intentCommitRef: string
说明：意图仓库中的提交标识
2. changedReadableDocs: array
说明：本次提交中发生变化的可读文档路径
3. previousStructuredStateRef: string
说明：上一版结构清单层引用
4. codebaseTargetRef: string
说明：代码仓库目标分支或提交引用

输出：

1. structuredCommitRef: string
说明：生成后的结构清单层提交或 PR 引用
2. codePatchRef: string
说明：代码修改提交或 PR 引用
3. pipelineStatus: string
说明：success、proposal-required、failed 之一
4. failureReport: object
说明：失败阶段、原因、建议处理动作和重试上下文

版本策略：

优先保持提交流和状态枚举稳定，再逐步扩展多仓库、多环境能力。

兼容性要求：

失败信息必须可回溯到具体提交，不得出现不可定位的隐式修改。

### Agent 编排接口

- 标识：interface.agent-orchestration
- 类型：internal-service
- 当前状态：生效中

该接口负责在各 agent 之间传递规范化状态、差异结果、风险分级和提案。

输入：

1. currentIntentState: object
说明：当前结构清单层状态
2. userAction: object
说明：用户输入或系统事件
3. workflowStage: string
说明：当前执行阶段，例如 modeling、sync、review、propose、compile

输出：

1. nextAgent: string
说明：下一步应被调度的 agent
2. executionContext: object
说明：传给下一 agent 的上下文
3. reviewRequired: boolean
说明：是否需要进入人工确认流

MVP 版输入输出收敛：

输入最少要求：

1. currentIntentState
说明：当前结构清单层的规范化状态
2. userAction
说明：用户输入、文档改动或系统事件
3. workflowStage
说明：当前阶段，例如 modeling、sync、review
4. pendingDiffs
说明：当前尚未处理的差异集合

输出最少要求：

1. nextAgent
说明：下一步调用的 agent，取值范围先限制在五个 MVP 核心 agent 内
2. executionContext
说明：传递给下一 agent 的最小上下文对象
3. reviewRequired
说明：是否必须进入人工确认流
4. proposedStatePatch
说明：当前阶段建议写入结构层的变更补丁
5. blockingIssues
说明：阻塞继续执行的关键问题列表

### 置信度评估接口

- 标识：interface.confidence-evaluation
- 类型：cli
- 当前状态：生效中

该接口对 IR 中的所有条目进行置信度评估，输出分层执行计划或面向 UI 的交互视图。

输入：

1. structuredManifestPath: string
说明：结构清单层 YAML 文件路径
2. autoThreshold: number
说明：可选，auto 层阈值，默认 0.7
3. warnThreshold: number
说明：可选，warn 层阈值，默认 0.4
4. interactive: boolean
说明：是否输出面向 UI 的交互视图

输出：

1. executionPlan: object
说明：含 autoItems、warnItems、blockedItems 和 summary 的分层执行计划
2. interactiveView: object
说明：含 readyToExecute 列表、warnings 列表（附 explain/select 按钮）、blocked 列表和整体状态消息

版本策略：

优先保持三级分层语义和阈值接口稳定。

兼容性要求：

新增的置信度字段不影响已有的 IR 加载和校验流程。

### 草案管理接口

- 标识：interface.draft-management
- 类型：cli
- 当前状态：生效中

该接口提供草案生命周期管理的命令面，包括创建会话、查看状态、获取提示策略和检查阶段推进条件。

输入：

1. subcommand: string
说明：init、status、prompt、advance 之一
2. structuredManifestPath: string
说明：可选，用于分析区块覆盖度和生成提示策略上下文
3. stage: string
说明：可选，指定当前阶段（sketch、outline、draft、review、final）

输出：

1. session: object
说明：init 时返回新创建的 draft session
2. draftStatus: object
说明：status 时返回区块覆盖度、待回答问题和置信度摘要
3. promptStrategy: object
说明：prompt 时返回当前阶段的 systemPrompt、behaviorRules、outputFormat 和 confidenceGuidance
4. transitionCheck: object
说明：advance 时返回是否可推进、阻塞原因和建议

版本策略：

优先保持五阶段语义和提示策略接口稳定。

兼容性要求：

各阶段的提示策略可以独立演进，不应互相耦合。

### 编辑提交流水线接口

- 标识：interface.edit-submission-pipeline
- 类型：api
- 当前状态：生效中

编辑提交流水线接口定义了从用户编辑到项目落地的完整 API 边界，覆盖前端评估、IR 翻译、Git 提交、后端评估和阻塞反馈五个阶段。

契约：

接收用户对可读文档层的编辑 diff，经过前端评估和后端可行性检查后，输出落地结果或阻塞反馈。

输入：

1. editDiff: object — 用户对可读文档层的修改 diff
2. documentId: string — 目标文档标识
3. userContext: object — 用户会话上下文，用于多轮沟通

输出：

1. evaluationResult: object — 前端评估结果，包含置信度、完整性和待澄清问题
2. irChanges: object — 翻译后的 IR 结构层变更
3. deliveryStatus: string — 交付状态（delivered / blocked / pending-clarification）
4. blockingReport: object — 阻塞报告（仅在 blocked 状态时存在），包含原因和替代方案
5. gitCommitRef: string — 变更的 Git 提交引用

版本策略：

优先保持评估和反馈的报文结构稳定，交付状态枚举可扩展但不得删除已有值。

兼容性要求：

前端评估和后端评估的报文格式独立演进，但阻塞报告的结构在两端必须一致。

### Agent 建议卡片接口

- 标识：interface.agent-suggestion-card
- 类型：ui-component
- 当前状态：生效中

该接口定义 Agent 主动建议下一步时输出的卡片格式。每轮任务完成后，Agent 以判断卡片（而非选择菜单）的形式呈现 1-3 个建议。

卡片结构：

1. actionTitle: string
说明：建议的操作标题，动作导向（如"补充验收标准"、"推进到 draft 阶段"）
2. reason: string
说明：为什么建议这个操作，基于当前 IR 状态的分析
3. impactEstimate: string
说明：执行后预期的影响（如"覆盖率从 60% 提升到 75%"）
4. executeAction: object
说明：点击执行按钮后触发的操作描述

展示规则：

1. 每轮最多展示 3 张卡片，第一张是最高优先级
2. 卡片是判断而非选择——Agent 已评估过最优方案，用户只需决定是否执行
3. 卡片是临时性的——过期或被新建议替代后自动消失，不进入 IR
4. 用户可以忽略所有卡片并给出自己的方向

版本策略：

卡片字段可以扩展但核心四字段（actionTitle、reason、impactEstimate、executeAction）必须保持稳定。

兼容性要求：

卡片格式与 behavior.agent-proactive-suggestion 的输出规格一致。

## 9. 验收标准

### 项目可以被 Intent IR 自描述

- 标识：acceptance.project-can-be-modeled
- 方法：文档审查与示例验证
- 当前状态：生效中

期望结果：

当前项目本身可以用可读文档层和结构清单层完整表达。

关联条目：

1. goal.establish-intent-layer

### 双层表示可被规则化映射与同步

- 标识：acceptance.dual-layer-syncable
- 方法：映射文档审查与同步规则审查
- 当前状态：生效中

期望结果：

两层之间存在明确的字段映射和同步规则，且不会互相漂移为独立事实源。

关联条目：

1. goal.dual-layer-representation
2. behavior.sync-two-layers

### 文档里程碑集已完成

- 标识：acceptance.milestone-doc-set-complete
- 方法：仓库文档检查
- 当前状态：生效中

期望结果：

仓库中已包含协议、架构、映射、同步、产品定义和 MVP 文档。

关联条目：

1. goal.validate-intent-driven-dev

### 最小同步闭环设计已完成

- 标识：acceptance.sync-loop-design-complete
- 方法：架构文档检查
- 当前状态：生效中

期望结果：

仓库中已存在最小同步器设计，并明确输入、输出、模块和数据流。

关联条目：

1. goal.validate-intent-driven-dev
2. constraint.minimal-sync-scope

### 编辑工作面可在现有 Markdown 工具中运行

- 标识：acceptance.editing-surface-works
- 方法：工作流审查与样例验证
- 当前状态：生效中

期望结果：

用户可以直接在现有 Markdown 编辑器中完成意图文档编写、修改、提交，并触发后续收敛流程。

关联条目：

1. object.intent-editing-workbench
2. constraint.editor-adoption-first

### 高风险变更会进入提案流

- 标识：acceptance.high-risk-change-proposal
- 方法：同步规则审查
- 当前状态：生效中

期望结果：

关键不变量、接口契约和兼容性要求不会被静默自动覆盖。

关联条目：

1. invariant.high-risk-changes-reviewed

### 同步时保持标识稳定

- 标识：acceptance.ids-remain-stable
- 方法：同步策略检查
- 当前状态：生效中

期望结果：

同步时以稳定 `id` 作为主锚点，不因为文案重写而改变语义身份。

关联条目：

1. invariant.ids-stable-across-layers

### 结构层被视为 canonical state

- 标识：acceptance.structured-layer-used-for-sync
- 方法：同步规则检查
- 当前状态：生效中

期望结果：

同步流程明确将结构层作为机器 canonical state，而不是让文档层和结构层各自独立演化。

关联条目：

1. invariant.structured-layer-canonical

### MVP 范围受控

- 标识：acceptance.mvp-scope-controlled
- 方法：MVP 文档检查
- 当前状态：生效中

期望结果：

第一阶段优先做最小闭环，不提前扩展到图形编辑器、多云协作和完整代码生成。

关联条目：

1. constraint.cli-first-mvp

### Agent 围绕共享状态协作

- 标识：acceptance.agents-operate-on-shared-state
- 方法：架构文档审查
- 当前状态：生效中

期望结果：

所有 agent 只能通过结构清单层、差异模型和提案对象交换最终事实，而不是依赖隐式会话上下文传递最终事实。

关联条目：

1. invariant.agents-share-canonical-state
2. behavior.orchestrate-agent-pipeline

### MVP 首批五个 agent 可以跑通最小闭环

- 标识：acceptance.mvp-five-agents-sufficient
- 方法：MVP 方案审查
- 当前状态：生效中

期望结果：

仅依赖意图编辑、结构归一化、映射与同步、校验与审查、编排五个 agent，即可完成从文档输入到结构收敛、差异比较和风险提示的最小闭环。

关联条目：

1. behavior.orchestrate-agent-pipeline
2. constraint.minimal-sync-scope

### Git 驱动流水线可以稳定暴露失败点

- 标识：acceptance.git-driven-failure-visible
- 方法：流水线演练与失败样例检查
- 当前状态：生效中

期望结果：

从可读文档提交到 YAML 生成再到代码修改的流程中，任一失败都能定位到具体仓库、提交、阶段、命令和错误摘要。

关联条目：

1. behavior.git-driven-intent-delivery
2. interface.git-driven-delivery

### 置信度分层执行有效

- 标识：acceptance.confidence-tiers-work
- 方法：单元测试与集成验证
- 当前状态：生效中

期望结果：

对给定 IR 运行置信度评估后，高置信度条目（≥0.7）归入 auto、中置信度（0.4-0.7）归入 warn、低置信度（<0.4）归入 blocked，且交互视图中每个 warn/blocked 条目都附带操作按钮。

关联条目：

1. goal.confidence-driven-progressive-authoring
2. object.confidence-evaluator
3. behavior.confidence-tiered-execution

### 草案阶段可推进

- 标识：acceptance.draft-stages-advance
- 方法：单元测试与集成验证
- 当前状态：生效中

期望结果：

当必填区块有内容且无阻塞性问题时，draft session 可以从当前阶段推进到下一阶段；阶段推进被阻塞时，输出明确的阻塞原因。

关联条目：

1. goal.confidence-driven-progressive-authoring
2. object.draft-session-manager
3. behavior.progressive-draft-authoring

### Agent 提示策略按阶段差异化

- 标识：acceptance.agent-prompt-per-stage
- 方法：输出审查与行为规则检查
- 当前状态：生效中

期望结果：

sketch 阶段的 Agent 只提取要素不追问细节，draft 阶段的 Agent 按置信度标记模糊项，review 阶段的 Agent 不新增内容只做校验，各阶段行为清晰分离。

关联条目：

1. object.draft-session-manager
2. behavior.progressive-draft-authoring

### 编辑到交付流水线端到端可用

- 标识：acceptance.edit-to-delivery-works
- 当前状态：生效中

验证方式：

端到端流程演练与功能测试。

预期结果：

用户编辑可读文档后点击提交，系统完成前端评估 → IR 翻译 → Git 提交 → 后端评估 → 项目落地的全链路，且在后端发现阻塞时能将反馈传回前端与用户沟通。

关联条目：

1. behavior.edit-evaluate-deliver
2. behavior.backend-blocking-feedback
3. object.submission-evaluator
4. object.backend-feasibility-checker

### 失败处理覆盖度经过校验

- 标识：acceptance.failure-coverage-validated
- 当前状态：生效中

验证方式：

校验 Agent 自动检查，在 validate-ir 和 compile-readiness 流程中执行。

预期结果：

每个涉及外部交互的 behavior 的 failureMode，必须对 infrastructure、dependency、data、interaction 四个层级服有声明（显式 override 或继承全局默认）。完全缺失某个层级的 behavior 不得进入 compilable 状态。

关联条目：

1. invariant.failure-coverage-required
2. object.failure-strategy-engine
3. behavior.failure-aware-code-generation

### 前后端写入域隔离得到保障

- 标识：acceptance.write-isolation-enforced
- 当前状态：生效中

验证方式：

校验 Agent 自动检查，在 validate-ir 流程中验证字段归属。

预期结果：

前端提交不包含评估字段的修改，后端提交不包含意图语义字段的修改。违反时阻塞提交并报告冲突。

关联条目：

1. invariant.frontend-backend-write-isolation
2. behavior.semantic-conflict-proposal

## 10. 关键决策

### 采用双层表示，而不是只保留单一文档形态

- 标识：decision.dual-layer-model
- 当前状态：生效中

背景：

纯文档更适合人协作，纯结构更适合机器处理，单层方案难以同时满足两者。

决策：

同时维护可读文档层和结构清单层，并通过同步器保持一致。

权衡：

1. 增加同步复杂度，但换来协作体验与机器稳定性兼得

### 第一阶段优先做协议与同步底座

- 标识：decision.protocol-before-editor
- 当前状态：生效中

背景：

如果协议、映射和同步规则不稳定，先做编辑器只会把错误固化进界面层。

决策：

先完成协议、示例、映射规则、同步规则和最小同步器设计，再进入 CLI 原型和编辑器阶段。

权衡：

1. 前期看起来偏文档和规范驱动，但能降低后期返工风险

### 默认单语内容，双语作为可选能力

- 标识：decision.single-language-default
- 当前状态：生效中

背景：

强模型的翻译和改写能力足以支撑展示层多语言，不应把多语言维护成本默认压到协议层。

决策：

默认维护单一 canonical 内容语言，需要时再扩展多语言内容字段。

权衡：

1. 降低维护成本，但要求展示层具备较好的语言适配能力

### 采用多 agent 协作，但以共享状态而非自由对话为中心

- 标识：decision.state-centered-agent-system
- 当前状态：草稿

背景：

如果多个 agent 直接围绕聊天上下文自由协作，长期会导致事实漂移、权限混乱和结果不可审计。

决策：

采用多 agent 分工，但所有 agent 必须围绕共享 Intent IR 状态、差异模型和提案流协作。

权衡：

1. 系统设计更复杂，但能换来更稳定的审计性、可追踪性和自动化能力

### MVP 第一阶段强制落地五个核心 agent

- 标识：decision.mandatory-five-agents-for-mvp
- 当前状态：生效中

背景：

如果第一阶段就要求完整 agent 链全部实现，会明显扩大原型范围并稀释同步闭环验证目标，但如果完全缺少编排 agent，又会让最小闭环缺少稳定的调度边界。

决策：

MVP 第一阶段强制落地意图编辑、结构归一化、映射与同步、校验与审查、编排五个 agent，其余 agent 可先以规则或简化逻辑代替。

权衡：

1. 首版复杂度高于四 agent 方案，但能更早验证稳定的调度边界

### 第一阶段先复用现有 Markdown 编辑器，再决定是否自研编辑器

- 标识：decision.adopt-existing-markdown-editor-first
- 当前状态：生效中

背景：

如果在协议、同步和失败处理都未稳定前就自研编辑器，团队会过早投入 UI 与交互壳层，而不是先验证意图收敛闭环。

决策：

第一阶段先采用现成 Markdown 编辑器作为主工作面，并通过模板、命令和 agent 接口增强；专用编辑器推迟到第二阶段之后。

权衡：

1. 牺牲一部分专用交互体验，但能更快验证核心链路

### 以 Git 提交作为跨阶段自动化的边界

- 标识：decision.git-as-automation-boundary
- 当前状态：生效中

背景：

如果文档建模、结构生成和代码修改都在一次会话里隐式完成，系统将很难审计、回滚和定位失败；而在第一阶段直接采用双仓库，可以更早验证结构层与代码层的真实边界。

决策：

使用 Git 提交或 PR 作为阶段边界，并在第一阶段直接采用双仓库：意图与结构清单层位于意图仓库，代码变更进入独立代码仓库。

权衡：

1. 增加仓库间同步与流水线管理成本，但更贴近长期交付形态并显著提高可追踪性、可回滚性和失败可定位性

### 扩展包机制在同步器 MVP 完成后进入第二阶段实现

- 标识：decision.extension-pack-second-phase
- 当前状态：生效中

背景：

Core 与同步器主线仍处于第一阶段收敛期，如果立即并行实现扩展包机制，会分散当前 CLI 实现和双仓库交付链的验证注意力。

决策：

扩展包机制不阻塞当前 CLI 实现阶段，但会作为第二阶段入口项，在同步器 MVP 完成后进入实现。

权衡：

1. 可以保持当前主线聚焦，但会推迟扩展能力的工程验证

### 置信度高的内容直接执行、低的以选项呈现，而不是全部阻塞

- 标识：decision.confidence-tiered-execution-over-full-blocking
- 当前状态：生效中

背景：

GPT 等模型倾向于把所有细节都丢给用户决策，但用户对大部分细枝末节并不关心。全阻塞会导致用户疲于确认，全放行又会导致错误不可控。

决策：

采用三级阈值策略：高置信度（≥0.7）直接执行、中置信度（0.4-0.7）执行但标记为可选项、低置信度（<0.4）拒绝执行并要求用户选择。阈值可由用户自定义。

权衡：

1. 比全阻塞更友好、比全放行更安全，但需要置信度评估足够准确

### 采用五阶段渐进式草案构建，而不是一轮生成完整文档

- 标识：decision.progressive-draft-over-single-pass
- 当前状态：生效中

背景：

如果系统试图在一轮对话中就输出完整可读文档，Agent 只能大量猜测和编造细节。用户实际上需要多轮交互才能收敛意图。

决策：

将可读文档的构建分为 sketch → outline → draft → review → final 五个阶段，每个阶段有独立的 Agent 提示策略控制输出粒度和行为边界。

权衡：

1. 多阶段增加了交互轮次，但每一轮的输出都更可控、更可验证

### 草案是可读文档的成熟度阶段，而不是独立的文件格式

- 标识：decision.draft-as-maturity-not-format
- 当前状态：生效中

背景：

如果草案是一种独立文件格式，就需要额外的格式转换步骤和工具链。如果草案只是可读文档的不同成熟度状态，现有的解析、同步和校验流程可以完全复用。

决策：

草案不是新格式。草稿阶段的可读文档里带 ⚠️ 和 ❓ 标记标注模糊项，final 阶段的文档干干净净。区别仅在于 session 管理的 stage 状态和条目元数据。

权衡：

1. 避免了格式增殖，但要求 Agent 和 parser 能正确处理带标记的文档

### 采用前端评估+后端验证的双阶段流水线，而非单次评估

- 标识：decision.two-phase-evaluation-over-single-pass
- 当前状态：生效中

背景：

如果所有评估都在一个阶段完成，要么用户等待时间过长（因为要等后端技术检查），要么技术可行性检查被跳过。而且前端评估关注的是语义完整性和用户意图，后端评估关注的是技术可行性和项目约束，两者的关注点和所需上下文完全不同。

决策：

将评估拆分为两个独立阶段：前端评估器在用户提交时立即响应，负责语义层面的完整性检查和用户沟通；后端检查器在 IR 提交到 Git 后异步评估技术可行性。两个阶段通过阻塞反馈通道闭环。

权衡：

1. 增加了系统复杂度（两个评估器 + 反馈通道），但前端可以极快响应用户，后端评估可以异步深入
2. 前端评估可能放行后端无法实现的变更，但通过阻塞反馈机制可以及时回退

### 建议以判断卡片呈现，而非选择菜单

- 标识：decision.suggestion-as-judgment-not-choice
- 当前状态：生效中

背景：

传统的 AI 助手倾向于列出多个等权重的选项让用户选择，这本质上是把决策推给用户。但如果 agent 对当前状态有足够的分析能力，它应该给出判断而非罗列选项。

决策：

Agent 的建议以判断卡片（judgment card）形式呈现，每张卡片包含动作标题、理由、影响估计和执行按钮。最多 3 张卡片，第一张是最高优先级推荐。卡片是临时性的，不进入 IR。用户选择执行或忽略。

权衡：

1. agent 的判断可能不准确，但用户审查一个判断比在五个等权重选项中选择更快
2. 卡片上限为 3 避免选择疲劳，但可能遗漏用户真正想要的方向——此时用户可以直接给出新指令

### 审查是工作台内建能力，而非独立 agent

- 标识：decision.review-as-workbench-capability
- 当前状态：生效中

背景：

最初设计中校验与审查被视为独立 agent。但在实际交互模式下，审查更像是工作台的一种持续能力——每次提交、每次同步都需要审查，它不是一个被"调度"的独立角色，而是融入工作流的基础设施。

决策：

审查不作为独立 agent 存在，而是作为校验与审查 agent 的内建能力嵌入文档编辑工作台。工作台在每次关键操作（提交、同步、阶段推进）时自动触发审查检查，用户无需显式调用。

权衡：

1. 减少了 agent 调度的复杂度，但审查逻辑与工作台耦合更紧
2. 审查覆盖面更广（自动触发 vs 显式调度），但可能增加工作台的职责范围

### Agent 主写用户操控，而非用户主写 Agent 审

- 标识：decision.agent-generates-user-steers
- 当前状态：生效中

背景：

在实际的人机协作中，用户很少从零写出一段完整的结构化需求。更自然的模式是用户给出方向性指令（一句话、一个修改意图），agent 生成完整的结构化内容，用户审查和微调。如果默认模式是“用户写、agent 审”，用户会被迫按模板填写，体验很差。

决策：

前端 agent 的默认交互模式是“agent 主写、用户操控”——agent 根据用户指令直接生成完整变更，用户确认或微调后提交。“用户直接编辑文档”保留为备选路径，此时 agent 切换为审查模式。

权衡：

1. agent 生成的内容可能不完全符合用户意图，但用户修正已生成的内容比从零写更快
2. 减少了用户的认知负担——用户不需要学习 IR 的格式和模板，只需要会说“我想要什么”

### 采用结构化失败声明，而非叙事性文本

- 标识：decision.structured-failure-over-narrative
- 当前状态：生效中

背景：

人类讨论需求时习惯性只关注主线流程，错误处理、网络异常、超时、并发冲突等分支场景很少被主动提及。如果 IR 的 failureMode 是自由文本，LLM 生成代码时会跳过错误处理、静默吞掉异常、或按自己训练数据自由发挥——产出的不是生产级软件。

决策：

将 failureMode 从自由文本升级为结构化声明。每个 behavior 必须按四个失败层级（infrastructure / dependency / data / interaction）声明处理策略，允许继承全局默认但不允许完全缺失。校验 Agent 强制检查覆盖完整性，代码生成 agent 根据策略声明自动注入错误处理代码。

权衡：

1. 增加了 behavior 声明的复杂度，但全局默认策略让大部分 behavior 只需声明与默认不同的部分
2. LLM 不再“猜”错误处理逻辑，而是有明确的策略指导——产出的代码品质显著提升

### 工作台是 IR 状态的投影，而非独立应用

- 标识：decision.workbench-as-ir-projection
- 当前状态：生效中

背景：

传统前端应用有自己的私有状态（Redux store、组件状态、缓存层），需要和后端进行状态同步。但在 IR 驱动的系统中，所有可视元素的数据源都是 IR 本身——编辑区显示可读层，建议卡片来自 agent 的 proactive suggestion，阻塞面板来自 backend-blocking-feedback，状态栏来自 IR 元数据。

决策：

工作台不维护独立于 IR 之外的私有状态。所有 UI 元素都是 IR 当前状态的投影。工作台不需要独立的撤销机制（Git 历史就是操作历史），不需要独立的状态管理层（IR 文件就是唯一事实源），不需要独立的离线同步策略（IR 是本地文件，天然离线可用）。

权衡：

1. UI 响应速度受限于文件系统 IO，但本地文件操作延迟足够低
2. 放弃了细粒度的组件级状态管理灵活性，但避免了状态同步 bug 这整类问题

### 以 Git 提交序列作为前后端通信协议，而非独立网络协议

- 标识：decision.git-as-communication-protocol
- 当前状态：生效中

背景：

传统 Web 应用需要 WebSocket、SSE 或 HTTP 轮询来实现前后端通信。但在 IR 系统中，前端和后端都是同一个 Git 仓库上的 IR 写者——前端写意图内容，后端写评估结果。通信本质上是"双方交替向同一个仓库提交"。

决策：

前后端通过 Git 提交序列隐式通信。后端评估完成后将结果写入 IR 并提交，前端通过 file watch 或 Git hook 检测到变更后更新 UI。不使用独立的 RPC、消息队列或网络协议。前端写意图字段，后端写评估字段，通过字段分区（invariant.frontend-backend-write-isolation）避免写冲突。

权衡：

1. 通信延迟取决于文件系统事件传播速度（通常 < 100ms），满足交互需求
2. 放弃了细粒度的请求-响应式通信，但减少了大量协议设计和错误处理的复杂度
3. 要求前端和后端在同一台机器或共享文件系统上运行——远程协作需要通过 Git 推拉实现

### 单文件 IR 直到规模迫使拆分

- 标识：decision.single-file-ir-until-scale-requires-split
- 当前状态：生效中

背景：

随着讨论轮次增加，YAML 结构层从初始的几百行增长到约 1400 行 / 58KB，可读层约 1800 行 / 62KB。是否应该拆分为多个文件？拆分的收益是减小单文件体积，代价是所有 CLI 命令（validate-ir、inspect-ir、diff、sync）都要从单文件输入改为多文件输入，同步器映射逻辑要适配分片，测试用例全部需要修改。

决策：

当前阶段维持单文件 IR。拆分阈值为 YAML 超过 5000 行 / 200KB，或出现多个独立子系统各自有独立的 goal → behavior → acceptance 链，或多人频繁并发编辑同一文件导致 Git 冲突率显著上升。届时按自然边界拆分为索引文件 + 领域分片（core / flows / surface / decisions），每个分片通过 partOf 字段关联回主文件，CLI 命令接受目录或 glob 作为输入。

权衡：

1. 单文件在当前规模下 LLM 上下文窗口完全容纳（58KB ≈ 20K token），Git diff 表现良好
2. 延迟拆分避免了对所有 CLI 命令和同步器的大规模改动，维持开发节奏
3. 明确的拆分阈值和拆分方案意味着不会在需要时措手不及

## 11. 待确认问题

### 最小同步器是否直接进入 TypeScript CLI 原型

- 标识：issue.build-cli-next
- 类型：execution
- 阻塞性：否
- 当前状态：已解决
- 负责人：founder

已确认当前阶段直接进入 TypeScript CLI 实现阶段，不再继续以扩文档规范为先。

还需要的输入：

1. 无

### 扩展包机制的第一版是否要尽早实现

- 标识：issue.extension-pack-timing
- 类型：scope
- 阻塞性：否
- 当前状态：已解决
- 负责人：tech-lead

已确认扩展包机制不阻塞当前 CLI 实现阶段，并将在同步器 MVP 完成后作为第二阶段入口项进入实现。

还需要的输入：

1. 无

### 第一版需要落地多少个 agent

- 标识：issue.agent-scope-for-mvp
- 类型：scope
- 阻塞性：否
- 当前状态：已解决
- 负责人：tech-lead

已确认 MVP 第一阶段落地五个核心 agent：意图编辑、结构归一化、映射与同步、校验与审查、编排。

还需要的输入：

1. 无

当前建议：

1. 先落地五个核心 agent
2. 编排 agent 作为第一阶段正式实现对象进入最小闭环

### YAML 与代码生成阶段是否拆分为独立仓库

- 标识：issue.multi-repo-delivery-boundary
- 类型：architecture
- 阻塞性：否
- 当前状态：已解决
- 负责人：tech-lead

已确认第一阶段直接采用双仓库边界：意图文档与结构清单层位于一个仓库，代码生成结果进入独立代码仓库。

还需要的输入：

1. 无

## 12. 说明

这份文档是“Intent IR 项目自己”的可读文档层模拟实例。

它的作用有两个：

1. 验证当前项目是否真的可以被 Intent IR 自描述
2. 作为后续生成结构清单层、同步 diff 和 CLI 原型的真实输入样本
