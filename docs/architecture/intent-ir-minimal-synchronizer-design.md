# Intent IR 最小同步器设计

## 1. 目标

这份文档定义一个最小可运行的 Intent IR 同步器，用于在以下两层表示之间建立稳定同步：

1. 可读文档层
2. 结构清单层

它的目标不是一次性解决所有复杂同步问题，而是先跑通最小闭环：

1. 读取两层输入
2. 基于稳定锚点识别条目
3. 生成字段级差异
4. 自动处理低风险同步
5. 对高风险差异生成确认提案
6. 输出更新后的结构层或文档层

## 2. 最小闭环范围

MVP 只处理以下内容：

1. `meta`
2. `goals`
3. `domainObjects`
4. `invariants`
5. `acceptance`

第一阶段暂不自动处理：

1. 复杂 `links`
2. `alternatives`
3. `conflictNotes`
4. 多文档拆分场景
5. 跨扩展包的复杂语义推断

原因很简单：先把最常见、最稳定、最有价值的同步路径跑通。

## 3. 最小同步器的输入输出

## 3.1 输入

同步器需要三类输入：

1. 可读文档层文件
2. 结构清单层文件
3. 映射与同步规则

对应当前仓库中的文件可以是：

1. `docs/examples/intent-ir-readable.sample.md`
2. `schemas/examples/intent-ir-core.sample.yaml`
3. `docs/specs/intent-ir-readable-to-structured-mapping.md`
4. `docs/architecture/intent-ir-bidirectional-sync-rules.md`

## 3.2 输出

同步器输出应包含：

1. 规范化后的中间状态
2. 字段级差异列表
3. 自动应用结果
4. 待确认提案列表
5. 更新后的目标文件内容

## 4. 核心设计原则

### 4.1 锚点优先

同步器必须优先依赖稳定锚点，而不是纯自然语言匹配。

第一优先级锚点：

1. `id`
2. 顶层区块
3. 标准标题层级

### 4.2 结构层是 canonical state

在进入稳定工程阶段后，结构清单层应视为最终可计算状态。

文档层可以重写表述，但不应绕过结构层直接成为系统事实来源。

### 4.3 文档层是主要协作面

尽管结构层是 canonical state，但大多数用户修改行为会首先发生在文档层。

同步器必须优先优化：

1. 从文档抽取结构变更
2. 把结构变化回写成自然语言

### 4.4 高风险变更中止自动提交

同步器不是“无脑覆盖器”。当变化涉及关键语义时，应停止自动应用并生成确认提案。

## 5. 模块划分

建议把最小同步器拆成 6 个模块。

## 5.1 Loader

负责读取文件并加载基础配置。

输入：

1. Markdown 文件路径
2. YAML 文件路径

输出：

1. 原始 Markdown 文本
2. 原始 YAML 对象

## 5.2 Parser

负责把两层输入解析成统一的中间表示。

Markdown 侧需要抽取：

1. 文档信息区
2. 区块标题
3. 条目标题
4. 条目标识
5. 列表内容

YAML 侧需要抽取：

1. section
2. item
3. field
4. link

输出：

1. `ReadableIR`
2. `StructuredIR`

## 5.3 Normalizer

负责把两种表示归一化成相同的比较模型。

统一后的条目建议结构：

1. `section`
2. `id`
3. `label`
4. `fields`
5. `meta`
6. `sourceLayer`

目的不是保留所有原始格式，而是让后续 diff 和 merge 稳定工作。

## 5.4 Matcher

负责在两层之间建立条目对应关系。

匹配顺序建议为：

1. 精确 `id` 匹配
2. 同区块内标题近似匹配
3. LLM 辅助语义匹配

只有前两种失败时，才使用语义匹配。

## 5.5 Differ

负责生成字段级差异。

差异类型建议包括：

1. `added`
2. `removed`
3. `changed`
4. `moved`
5. `conflicted`

差异输出至少应包含：

1. 条目 `id`
2. 所属区块
3. 字段名
4. 文档层值
5. 结构层值
6. 风险等级
7. 是否可自动应用

## 5.6 Merger

负责应用自动同步规则并生成结果。

Merger 需要支持：

1. 自动更新结构层
2. 自动回写文档层
3. 跳过高风险字段
4. 输出确认提案

## 6. 中间数据模型

最小同步器建议使用两个中间对象和一个差异对象。

## 6.1 ReadableIR

示例结构：

```yaml
document:
  meta:
    id: project.intent.sample.todo-app
  sections:
    - name: goals
      items:
        - id: goal.fast-task-capture
          label: 快速记录待办事项
          fields:
            description: 用户应能够在最少交互下创建新的待办事项。
            priority: P0
```

## 6.2 StructuredIR

示例结构：

```yaml
sections:
  goals:
    - id: goal.fast-task-capture
      type: goal
      title: 快速记录待办事项
      description: 用户应能够在最少交互下创建新的待办事项。
      priority: p0
```

## 6.3 SyncDiff

示例结构：

```yaml
- section: goals
  id: goal.fast-task-capture
  field: description
  readableValue: 用户应能够在最少交互下创建新的待办事项。
  structuredValue: 用户应能够快速创建新的待办事项。
  risk: low
  autoApplicable: true
```

## 7. 数据流

最小同步器的数据流建议如下：

1. Loader 读取 Markdown 与 YAML
2. Parser 解析成 ReadableIR 与 StructuredIR
3. Normalizer 归一化字段和枚举
4. Matcher 建立条目对应关系
5. Differ 产出字段级差异
6. Rule Engine 判定自动或需确认
7. Merger 生成更新结果
8. Writer 写回目标文件

可以简化表示为：

`Input -> Parse -> Normalize -> Match -> Diff -> Decide -> Merge -> Write`

## 8. 规则引擎

最小版本不需要复杂规则系统，但至少要有一套显式决策表。

建议按三类处理：

### 8.1 自动应用

适合：

1. 描述文本更新
2. `status` 更新
3. `priority` 更新
4. `expectedResult` 更新

### 8.2 自动应用并提示

适合：

1. `origin` 更新
2. `confidence` 更新
3. `maturity` 更新

### 8.3 阻断并生成提案

适合：

1. `id` 变化
2. 接口契约变化
3. 不变量变化
4. acceptance 解除绑定
5. blocking issue 被删除

## 9. 最小实现顺序

建议按下面顺序实现，而不是同时做全量功能。

### 第一步：单向抽取

先实现：

1. Markdown -> ReadableIR
2. YAML -> StructuredIR

### 第二步：同 id diff

先只支持已有 `id` 的条目比较，不处理新增匹配。

### 第三步：低风险自动合并

只自动同步低风险字段，例如描述、状态、优先级。

### 第四步：提案机制

对高风险变化只输出提案，不直接修改。

### 第五步：回写器

最后再做稳定的 Markdown 重写和 YAML 更新。

## 10. 最小技术选型建议

如果做一个原型，建议技术实现尽量简单。

### 10.1 推荐语言

1. TypeScript
2. Node.js

原因：

1. 处理 Markdown 和 YAML 生态成熟
2. 适合后续接编辑器前端
3. 便于快速做 CLI 和服务层

### 10.2 推荐依赖方向

1. Markdown AST 解析器
2. YAML 解析器
3. 差异比较库
4. Schema 校验器

### 10.3 原型形式

建议先做 CLI，而不是一开始就做图形编辑器。

例如：

1. `sync parse`
2. `sync diff`
3. `sync apply`
4. `sync propose`

## 11. MVP 成功标准

最小同步器如果做到以下几点，就已经有明显价值：

1. 能稳定解析当前 sample 文档和 YAML
2. 能识别条目级和字段级差异
3. 能自动同步低风险字段
4. 能阻断高风险字段并生成提案
5. 写回后的文档层仍保持可读

## 12. 后续扩展方向

在最小同步器跑通后，可以逐步扩展：

1. 支持 `behaviors`、`constraints`、`interfaces` 全量回写
2. 支持 `links` 关系可视化
3. 支持多文档拆分
4. 支持扩展包字段
5. 支持多人协作冲突合并
6. 支持 Agent 驱动的同步提案

## 13. 结论

最小同步器的关键，不是做一个完美的双向转换器，而是先建立一个稳定的语义同步闭环。只要条目锚点、差异模型、规则引擎和回写路径能跑通，后续就可以逐步把它扩展成真正的 Intent IR 协作底座。