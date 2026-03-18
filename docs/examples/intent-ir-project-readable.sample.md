# Intent IR 项目可读文档层示例

## 文档信息

- 文档标识：project.intent.intent-ir
- 文档名称：Intent IR 项目意图定义
- 意图版本：0.1.0
- 协议版本：0.1.0
- 当前状态：草稿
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
- 当前状态：草稿
- 来源：模型推断
- 置信度：0.91
- 成熟度：提案态
- 确认状态：尚未确认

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
- 当前状态：草稿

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

## 8. 外部接口

### Intent CLI

- 标识：interface.intent-cli
- 类型：cli
- 当前状态：草稿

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

## 11. 待确认问题

### 最小同步器是否直接进入 TypeScript CLI 原型

- 标识：issue.build-cli-next
- 类型：execution
- 阻塞性：否
- 当前状态：草稿
- 负责人：founder

当前已完成文档层闭环设计，下一步是否直接进入 CLI 原型实现仍待确认。

还需要的输入：

1. 当前阶段是否优先代码验证而不是继续扩规范

### 扩展包机制的第一版是否要尽早实现

- 标识：issue.extension-pack-timing
- 类型：scope
- 阻塞性：否
- 当前状态：草稿
- 负责人：tech-lead

Core 已形成基础骨架，但 Domain Extension 的实际加载和注册机制尚未实现。

还需要的输入：

1. 是否在同步器 MVP 后立即进入扩展系统实现

## 12. 说明

这份文档是“Intent IR 项目自己”的可读文档层模拟实例。

它的作用有两个：

1. 验证当前项目是否真的可以被 Intent IR 自描述
2. 作为后续生成结构清单层、同步 diff 和 CLI 原型的真实输入样本
