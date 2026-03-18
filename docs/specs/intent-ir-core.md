# Intent IR Core 协议草案

## 1. 目标

Intent IR Core 是一套面向所有软件项目的通用设计意图中间表示协议。它的目标不是取代代码，也不是直接生成所有实现，而是作为人类设计意图与工程产物之间的稳定中间层。

它需要同时满足四个要求：

1. 人类可读，适合讨论、审阅和修改
2. Agent 可编辑，支持多轮澄清、补全和重构
3. 机器可校验，能够发现缺项、冲突和不一致
4. 下游可编译，能够生成代码、配置、测试和验证骨架

## 2. 设计原则

### 2.1 通用而非全知

Core 只定义大多数软件项目都成立的工程语义骨架，不直接承载所有领域细节。

### 2.2 结构化优先

每一条工程意图都应当落成结构化条目，而不是只停留在自由文本里。

### 2.3 可引用、可追踪

所有关键条目都必须具备稳定标识，并支持显式关系引用。

### 2.4 可校验、可演进

协议不仅要能表达内容，还要能支持分层校验、版本升级和迁移。

### 2.5 人机协作友好

协议必须既适合人直接编辑，也适合 Agent 通过变更提案进行修改。

### 2.6 机器键稳定，展示层可本地化

协议中的核心字段名应区分“机器稳定键”和“用户展示名”。

这意味着：

1. 底层结构使用稳定的 canonical key，便于 Agent、校验器、生成器和 diff 工具统一处理
2. 上层编辑器和文档视图可以根据用户语言偏好显示本地化名称
3. 本地化不应改变字段语义和引用关系，只改变展示方式
4. 同一份 Intent IR 应能够在中文、英文或其他语言界面下保持语义一致

### 2.7 面向强 LLM 的动态收敛

Intent IR Core 不应假设用户会一次性提供完整、稳定、无歧义的设计定义。协议需要把强 LLM 视为主动建模者，而不是被动填表器。

这意味着：

1. 协议应支持从模糊输入逐步收敛到精确定义
2. 条目允许先以草图态、推断态存在，再逐步提升成熟度
3. 系统应允许 LLM 基于上下文主动补全、重构、归纳和提出待确认项
4. 协议需要显式记录“用户确认内容”和“模型推断内容”的区别
5. 结构化表示不仅承载最终结果，也承载收敛过程中的不确定性与争议

## 3. 适用范围

Intent IR Core 适用于：

1. Web 应用
2. 后端服务
3. 桌面软件
4. 移动应用
5. 游戏工具链
6. 数据平台
7. AI 应用
8. 基础设施工具
9. 编译器或语言工具

它不试图直接描述领域专有对象，而是提供统一的工程表达框架。

## 4. 顶层结构

Intent IR Core 建议固定为 10 个顶层区块。

### 4.1 Meta

用于描述这份意图定义本身。

字段建议：

1. `id`: 全局唯一标识
2. `name`: 项目或意图定义名称
3. `version`: 当前意图版本
4. `protocolVersion`: Core 协议版本
5. `status`: draft、active、deprecated、archived
6. `owners`: 负责人或维护者
7. `createdAt`: 创建时间
8. `updatedAt`: 最近更新时间
9. `sources`: 输入来源列表
10. `extensions`: 已启用的领域扩展列表

### 4.2 Goals

用于定义项目目标与非目标。

每个目标条目建议包含：

1. `id`
2. `title`
3. `description`
4. `priority`
5. `successCriteria`
6. `nonGoals`
7. `status`

### 4.3 Domain Objects

用于定义系统中的核心对象及其关系。

每个对象条目建议包含：

1. `id`
2. `name`
3. `kind`
4. `description`
5. `attributes`
6. `relations`
7. `lifecycle`
8. `status`

Core 不规定对象具体类型，只规定对象表达结构。

### 4.4 Invariants

用于定义不能被破坏的规则。

每条不变量建议包含：

1. `id`
2. `title`
3. `description`
4. `scope`
5. `severity`
6. `rationale`
7. `verification`
8. `status`

### 4.5 Behaviors

用于定义系统在事件发生时的响应方式。

每条行为建议包含：

1. `id`
2. `trigger`
3. `preconditions`
4. `flow`
5. `postconditions`
6. `sideEffects`
7. `failureMode`
8. `rollback`
9. `status`

### 4.6 Constraints

用于定义工程边界。

约束类型可以包括：

1. 性能约束
2. 成本约束
3. 时间约束
4. 安全约束
5. 平台约束
6. 范围约束
7. 兼容性约束

每条约束建议包含：

1. `id`
2. `type`
3. `description`
4. `metric`
5. `threshold`
6. `priority`
7. `verification`

### 4.7 Interfaces

用于定义输入、输出、交互契约和外部边界。

每条接口建议包含：

1. `id`
2. `name`
3. `kind`
4. `inputs`
5. `outputs`
6. `contract`
7. `versioning`
8. `compatibility`

说明：以上字段名是协议层的 canonical key。在用户界面或可读文档层中，可以按语言偏好显示为本地化标签，例如：

1. `id` -> 标识
2. `name` -> 名称
3. `kind` -> 类型
4. `inputs` -> 输入
5. `outputs` -> 输出
6. `contract` -> 契约
7. `versioning` -> 版本策略
8. `compatibility` -> 兼容性

### 4.8 Acceptance

用于定义验收条件。

每条验收项建议包含：

1. `id`
2. `title`
3. `description`
4. `method`
5. `coverage`
6. `expectedResult`
7. `linkedItems`
8. `status`

### 4.9 Decisions

用于记录关键设计决策。

每条决策建议包含：

1. `id`
2. `title`
3. `context`
4. `decision`
5. `alternatives`
6. `tradeoffs`
7. `risk`
8. `status`

### 4.10 Open Issues

用于显式记录尚未收敛的问题。

每条问题建议包含：

1. `id`
2. `title`
3. `description`
4. `kind`
5. `blocking`
6. `neededInput`
7. `owner`
8. `status`

## 5. 统一条目模型

无论属于哪个顶层区块，建议所有条目共享一套通用元字段。

### 5.1 通用字段

1. `id`: 稳定唯一标识
2. `type`: 条目类型
3. `title`: 短标题
4. `description`: 详细说明
5. `status`: draft、active、blocked、deprecated
6. `priority`: p0、p1、p2、p3
7. `rationale`: 存在原因
8. `source`: 来自用户、Agent、模板或迁移
9. `links`: 与其他条目的关系
10. `verification`: 验证方式

建议在面向强 LLM 的实现中，进一步增加以下可选字段：

11. `origin`: 条目来源，例如 user、llm-inferred、code-extracted、template-derived
12. `confidence`: 当前条目的语义置信度
13. `maturity`: 当前条目的成熟度阶段
14. `assumptions`: 当前条目依赖的假设
15. `alternatives`: 仍在竞争中的备选表达
16. `confirmation`: 用户确认状态

### 5.2 设计要求

1. 标题可以变化，但 `id` 不应随意变化
2. 自由文本允许存在，但必须挂在结构化字段之下
3. 任何重要规则都应当有 `verification`
4. 任何会影响其他条目的条目都应建立 `links`

此外建议：

5. 协议允许存在不完整条目，但必须显式标记其 `maturity` 和 `confirmation`
6. 任何由模型推断出的关键条目，应尽量保留 `origin`、`confidence` 和 `assumptions`
7. 高风险条目在进入可编译阶段前，原则上需要达到较高成熟度并获得人工确认

### 5.3 多语言表示规则

Intent IR Core 建议采用“底层字段稳定、上层标签本地化”的双表示策略。

#### 5.3.1 字段键

字段键建议保持统一，不随界面语言变化。例如：

1. `id`
2. `type`
3. `description`
4. `metric`
5. `threshold`
6. `priority`
7. `verification`

以及：

1. `id`
2. `name`
3. `kind`
4. `inputs`
5. `outputs`
6. `contract`
7. `versioning`
8. `compatibility`

这些字段应当视为协议层稳定键，不建议直接翻译后写入结构清单层。

#### 5.3.2 展示标签

展示层可以为上述字段提供多语言标签。例如在中文界面中：

1. `type` 显示为“类型”
2. `description` 显示为“说明”
3. `metric` 显示为“指标”
4. `threshold` 显示为“阈值”
5. `priority` 显示为“优先级”
6. `verification` 显示为“验证方式”

#### 5.3.3 内容字段本地化

对于面向人类阅读的内容字段，如 `title`、`description`、`rationale`，协议可以支持多语言内容表示。

但从工程落地角度看，多语言内容不应被视为 Core 的默认要求，而应被视为可选能力。

更务实的建议是：

1. 默认采用单一 canonical 内容语言，降低编辑、审查和 diff 成本
2. 由大模型在界面层或协作层按需完成高质量翻译
3. 只有在跨语言团队协作、对外规范发布或术语需要严格双语对照时，再启用多语言内容字段
4. 因此，协议应优先保证单语场景足够自然，而不是默认要求每条内容都维护双语版本

建议形式示例：

```yaml
title:
  zh-CN: 导出结果必须兼容旧版本运行时
  en-US: Export output must remain compatible with older runtime versions

description:
  zh-CN: 所有导出包都必须包含向后兼容字段。
  en-US: All export bundles must preserve backward compatible fields.
```

如果项目当前只维护一种语言，也可以先使用单字符串，后续再升级为多语言映射。

对于大多数项目，推荐优先使用单字符串形式，把多语言支持留给展示层或后处理流程。

#### 5.3.4 枚举值本地化

对于 `status`、`priority` 等枚举值，建议底层仍保留稳定值，例如 `draft`、`active`、`p0`、`p1`，但界面显示时允许本地化，例如：

1. `draft` -> 草稿
2. `active` -> 生效中
3. `blocked` -> 阻塞
4. `deprecated` -> 已废弃

#### 5.3.5 关系类型本地化

关系类型如 `refines`、`constrains`、`verified_by` 也应遵循相同原则：底层保持稳定键，展示层按语言翻译。

#### 5.3.6 协议建议

因此，Core 最好明确区分两层：

1. 结构清单层：使用统一 canonical key 和 canonical enum
2. 文档与界面层：使用本地化标签和可选的多语言内容

### 5.4 成熟度模型

为了适配强 LLM 驱动的渐进式收敛流程，建议为条目引入统一成熟度模型。

建议阶段如下：

1. `sketch`: 草图态，通常来自用户粗略描述或初步推断
2. `proposed`: 提案态，已形成结构化表达，但仍有待确认项
3. `reviewed`: 已审查，主要语义已稳定
4. `confirmed`: 已确认，可作为正式工程依据
5. `compilable`: 已达到下游生成和自动化处理门槛

成熟度不是状态替代品，而是对条目语义稳定性的补充描述。

### 5.5 确认模型

建议对关键条目区分确认来源，以避免模型推断与用户决策混淆。

示例值可以包括：

1. `unconfirmed`: 尚未确认
2. `user-confirmed`: 用户明确确认
3. `team-confirmed`: 团队或评审确认
4. `system-derived`: 从系统规则或现有资产稳定推导

## 5.6 推断与争议表示

强 LLM 不应只生成单一结果，协议应允许表达收敛中的竞争状态。

建议支持：

1. `assumptions`: 当前推断依赖的前提
2. `alternatives`: 备选定义或竞争方案
3. `openQuestions`: 与当前条目直接相关的待澄清问题
4. `conflictNotes`: 条目内部或跨条目的冲突说明

这使 Intent IR 不仅能记录结论，也能记录高价值的推理分歧。

## 6. 关系模型

Intent IR Core 需要提供一套显式关系语义。

建议内置以下关系类型：

1. `refines`: 对某项进行细化
2. `constrains`: 对某项施加约束
3. `verified_by`: 由某条验收项验证
4. `impacts`: 会影响某项
5. `derived_from`: 来源于某项
6. `conflicts_with`: 与某项冲突
7. `realized_by`: 由下游实现承载
8. `supersedes`: 取代旧条目
9. `depends_on`: 依赖某项成立
10. `documents`: 为某项提供说明

通过关系模型，系统可以建立完整的工程语义图，而不是仅有树形章节结构。

## 7. 校验模型

协议必须内置分层校验机制。

### 7.1 结构校验

检查：

1. 字段是否齐全
2. 类型是否正确
3. 引用是否存在
4. 状态值是否合法

### 7.2 语义校验

检查：

1. 目标是否有对应验收项
2. 不变量是否有验证方式
3. 行为是否定义失败路径
4. 约束是否存在可测指标
5. 接口是否包含版本兼容说明

### 7.3 完整性校验

检查：

1. 是否存在未定义对象却被引用的情况
2. 是否存在高优先级目标无实现路径
3. 是否存在关键约束无责任归属
4. 是否存在关键开放问题未标记阻塞级别

### 7.4 可编译性校验

检查：

1. 是否足以生成 schema
2. 是否足以生成测试骨架
3. 是否足以生成运行时契约
4. 是否足以生成验证规则

## 8. 编辑模型

协议需要支持三种协作编辑方式。

### 8.1 自然语言编辑

用户通过自然语言提出变更，系统将其转为结构化补丁提案。

在强 LLM 场景下，这一步还应包含：

1. 自动抽取候选条目
2. 自动标记推断来源和置信度
3. 自动识别潜在缺项与冲突
4. 自动生成需要用户裁决的问题

### 8.2 结构化直改

用户或 Agent 直接修改条目字段，适合高级用户和自动化流程。

### 8.3 混合编辑

用户修改可读文档，系统自动归一化回 Intent IR 结构。

### 8.4 渐进收敛编辑

系统应支持“先建模、后确认、再编译”的渐进式流转，而不是要求所有条目一开始就完整。

推荐流程：

1. 用户提供粗粒度意图
2. LLM 生成初步结构化条目
3. 系统标记成熟度、来源、假设和待确认项
4. 用户或团队审查关键条目
5. 条目逐步提升至 `confirmed` 或 `compilable`

## 9. 版本机制

### 9.1 协议版本

用于标识 Core 协议本身的格式版本。

### 9.2 意图版本

用于标识具体项目意图定义的迭代版本。

### 9.3 迁移要求

协议需要支持：

1. 旧字段迁移
2. 废弃字段兼容
3. 关系重写
4. 自动迁移提示
5. 无法自动迁移时的人工确认点

## 10. 双层存储建议

建议将 Core 落成两层主表示。

### 10.1 可读文档层

适合人类阅读、协作、审查和讨论。

### 10.2 结构清单层

适合校验器、生成器、Agent 和自动化工具消费。

两层之间应当支持双向同步，而不是单向导出。

在内容语言策略上，建议进一步区分：

1. 结构清单层：保持 canonical key 稳定
2. canonical 内容层：默认使用单一主语言
3. 展示与协作层：由模型按需翻译、解释和重写

这能避免在协议层过早引入不必要的多语言维护成本。

## 11. 最小可用范围

如果先做 MVP，建议优先实现以下能力：

1. 顶层 10 区块结构
2. 通用条目字段
3. 标准关系模型
4. 基础结构校验
5. 语义漏项检查
6. 变更 diff 与追踪
7. 条目来源与置信度标记
8. 成熟度与确认状态管理

### 11.1 新手可用性原则

从协议完整性看，Intent IR Core 确实包含较强的工程建模色彩。如果把全部字段、全部区块和全部元信息一次性暴露给新人，学习成本会偏高，容易产生明显劝退效应。

因此，正确的产品和编辑器设计不应是“让新人直接面对完整协议”，而应是“协议完整保留，但按成熟度逐步暴露复杂度”。

建议遵循以下原则：

1. 新人默认只编辑最少必填区块
2. 高级字段由系统按需要自动补出或逐步展开
3. 由 LLM 优先承担结构抽取、关系建立和缺项提示
4. 用户先确认关键目标、对象、规则和验收，再逐步进入更细的约束和元信息

### 11.2 分级使用模型

建议把 Intent IR 的实际使用分成三层，而不是只提供一个“完整协议视图”。

#### Level 1: Starter

适合新人和早期探索。

建议只要求填写：

1. `meta.id`
2. `meta.name`
3. `goals`
4. `domainObjects`
5. `invariants`
6. `acceptance`

这层的重点是让用户先把“做什么、对象是什么、底线是什么、怎么验收”说清楚。

#### Level 2: Structured

适合已经进入方案阶段的项目。

在 Starter 基础上增加：

1. `behaviors`
2. `constraints`
3. `interfaces`
4. `decisions`

这层的重点是补足行为、边界和关键设计取舍。

#### Level 3: Compilable

适合准备进入自动生成、自动验证和多 Agent 协作的项目。

在 Structured 基础上进一步强调：

1. 完整 links
2. verification 覆盖
3. origin、confidence、maturity、confirmation
4. openIssues 清理

这层的重点是把意图定义提升到稳定可编译状态。

### 11.3 设计结论

因此，问题不在于协议本身是否应当足够专业，而在于是否把完整专业复杂度直接压给所有用户。

更合适的方向是：

1. 协议层保持完整
2. 编辑层提供分级视图
3. LLM 负责隐藏大部分早期复杂度
4. 用户随着项目成熟度逐步接触高级字段

## 12. 示例片段

下面是一个简化示例，展示条目结构而非完整格式。

```yaml
meta:
  id: project.intent.sample
  name: 示例项目意图定义
  version: 0.1.0
  protocolVersion: 0.1.0
  status: draft

goals:
  - id: goal.reduce-manual-work
    type: goal
    title: 降低重复性手工实现成本
    description: 在项目生命周期内尽量减少重复的手写工作。
    status: active
    priority: p0
    verification:
      - acceptance.manual-effort-benchmark

invariants:
  - id: invariant.ids-unique
    type: invariant
    title: 标识必须保持全局唯一
    description: 所有持久化实体都需要稳定且唯一的标识。
    status: active
    verification:
      - acceptance.unique-id-check
```

## 13. 成功标准

可以用以下标准判断 Intent IR Core 是否设计成功：

1. 不同类型软件项目都能用同一骨架建模
2. Agent 能稳定地将自然语言映射为结构化条目
3. 用户能看懂、修改并审查结构化结果
4. 校验器能识别明显缺项和冲突
5. 下游工具能基于 Core 生成基础工程产物
6. 系统能支持从模糊输入逐步收敛为可编译表示
7. 用户能够区分哪些内容来自明确确认，哪些来自模型推断

## 14. 结论

Intent IR Core 不是万能领域模型，而是一套通用工程语义骨架。它的价值在于为所有软件项目提供统一的上游表示层，让设计意图具备结构化、可校验、可演进和可编译的能力。

需要强调的是，Core 协议本身不是某一份 sample 文件，而是由规范文档、结构 schema、关系语义、校验规则和实例样本共同组成的协议系统。sample 的作用是展示如何实例化协议，而不是替代协议定义本身。