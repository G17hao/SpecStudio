# Intent IR 可读文档层与结构层字段映射

## 1. 目标

这份文档用于定义 Intent IR 的两种主要表示之间的映射关系：

1. 可读文档层
2. 结构清单层

它回答的问题是：

1. 可读文档中的一段语义在结构层对应哪些字段
2. 哪些信息适合优先出现在文档层
3. 哪些信息必须稳定落在结构层
4. 双方在同步时以什么为准

## 2. 两层的职责边界

### 2.1 可读文档层

可读文档层用于：

1. 人类阅读
2. 讨论和评审
3. 语义澄清
4. 面向业务和设计的协作

它强调：

1. 按语义分组
2. 按问题组织
3. 叙述自然
4. 可直接修改

### 2.2 结构清单层

结构清单层用于：

1. 机器校验
2. 关系追踪
3. 版本比较
4. 自动生成
5. Agent 协作

它强调：

1. 字段稳定
2. 引用明确
3. 关系可解析
4. 元信息完整

## 3. 映射原则

### 3.1 语义一致优先于文本一致

同步时应优先保证语义一致，而不是逐字一致。

### 3.2 标识和关系以结构层为准

一旦进入稳定工程阶段，`id`、`links`、`verification` 等结构化信息应以结构层为准。

### 3.3 可读表达可重写

文档层允许为了可读性进行重组、重写、合并表达，但不应改变底层语义。

### 3.4 文档层可省略低价值元字段

某些结构层字段对机器重要，但对阅读价值不高。可读文档层可以选择隐藏或折叠展示。

## 4. 顶层区块映射

### 4.1 Meta

结构层：

1. `meta.id`
2. `meta.name`
3. `meta.version`
4. `meta.protocolVersion`
5. `meta.status`
6. `meta.owners`
7. `meta.sources`
8. `meta.extensions`

文档层通常映射为：

1. 文档标识
2. 文档名称
3. 意图版本
4. 协议版本
5. 当前状态
6. 负责人
7. 输入来源
8. 已启用扩展

### 4.2 Goals

结构层：

1. `goals[].id`
2. `goals[].title`
3. `goals[].description`
4. `goals[].priority`
5. `goals[].status`
6. `goals[].successCriteria`
7. `goals[].verification`

文档层通常映射为：

1. 目标标题
2. 背景描述
3. 优先级
4. 当前状态
5. 成功标准
6. 对应验证

### 4.3 Domain Objects

结构层：

1. `domainObjects[].id`
2. `domainObjects[].name`
3. `domainObjects[].kind`
4. `domainObjects[].description`
5. `domainObjects[].attributes`
6. `domainObjects[].relations`
7. `domainObjects[].lifecycle`

文档层通常映射为：

1. 对象名称
2. 对象类型
3. 对象描述
4. 关键属性
5. 生命周期

### 4.4 Invariants

结构层：

1. `invariants[].id`
2. `invariants[].title`
3. `invariants[].description`
4. `invariants[].severity`
5. `invariants[].verification`

文档层通常映射为：

1. 不变量标题
2. 规则说明
3. 严重级别
4. 对应验证

### 4.5 Behaviors

结构层：

1. `behaviors[].trigger`
2. `behaviors[].flow`
3. `behaviors[].failureMode`
4. `behaviors[].rollback`

文档层通常映射为：

1. 触发条件
2. 主流程
3. 失败语义
4. 回滚要求

### 4.6 Constraints

结构层：

1. `constraints[].type`
2. `constraints[].description`
3. `constraints[].metric`
4. `constraints[].threshold`
5. `constraints[].verification`

文档层通常映射为：

1. 约束说明
2. 指标
3. 阈值
4. 对应验证

### 4.7 Interfaces

结构层：

1. `interfaces[].name`
2. `interfaces[].kind`
3. `interfaces[].inputs`
4. `interfaces[].outputs`
5. `interfaces[].contract`
6. `interfaces[].versioning`
7. `interfaces[].compatibility`

文档层通常映射为：

1. 接口名称
2. 接口类型
3. 输入
4. 输出
5. 契约说明
6. 版本策略
7. 兼容性要求

### 4.8 Acceptance

结构层：

1. `acceptance[].title`
2. `acceptance[].method`
3. `acceptance[].expectedResult`
4. `acceptance[].linkedItems`

文档层通常映射为：

1. 验收项标题
2. 验证方法
3. 期望结果
4. 关联条目

### 4.9 Decisions

结构层：

1. `decisions[].title`
2. `decisions[].context`
3. `decisions[].decision`
4. `decisions[].tradeoffs`

文档层通常映射为：

1. 决策标题
2. 背景
3. 决策内容
4. 权衡

### 4.10 Open Issues

结构层：

1. `openIssues[].title`
2. `openIssues[].description`
3. `openIssues[].kind`
4. `openIssues[].blocking`
5. `openIssues[].neededInput`
6. `openIssues[].owner`

文档层通常映射为：

1. 待确认问题标题
2. 问题说明
3. 问题类型
4. 是否阻塞
5. 所需输入
6. 负责人

## 5. 元字段映射策略

### 5.1 应优先展示的元字段

这些字段对人类判断价值较高，建议默认出现在可读文档层：

1. `id`
2. `status`
3. `priority`
4. `origin`
5. `confidence`
6. `maturity`
7. `confirmation`

### 5.2 可折叠展示的元字段

这些字段对机器价值大于对阅读价值，可在文档层折叠或仅在高级视图显示：

1. `links`
2. `source`
3. `assumptions`
4. `alternatives`
5. `conflictNotes`
6. `openQuestions`

## 6. 可读文档层推荐写法

建议采用以下组织顺序：

1. 文档信息
2. 项目目标
3. 核心对象
4. 关键不变量
5. 关键行为
6. 工程约束
7. 外部接口
8. 验收标准
9. 关键决策
10. 待确认问题

这种顺序更接近人类理解和评审路径，不必完全等同于结构层字段顺序。

## 7. 映射中的信息损失与补偿

### 7.1 从结构层到文档层

可能发生：

1. 多个字段被合并表述
2. 某些关系只以自然语言提及
3. 某些低价值元字段被隐藏

补偿策略：

1. 保留 `id`
2. 明确“对应验证”
3. 明确“关联条目”

### 7.2 从文档层到结构层

可能发生：

1. 一段话被拆成多个字段
2. 自然语言中的隐式关系需要显式化
3. 缺少元字段时需要由系统推断或补全

补偿策略：

1. LLM 辅助抽取字段
2. 系统生成待确认项
3. 对无法确定的内容标记低成熟度和未确认状态

## 8. 推荐实践

1. 把结构层视为 canonical state
2. 把文档层视为主要协作界面
3. 保持 `id` 在两层中稳定出现
4. 允许文档层自由重写语句，但不要随意改动标识和语义边界
5. 让 LLM 负责大部分字段提取、重组和回写

## 9. 结论

可读文档层与结构层不是互相替代的两套内容，而是同一份工程意图的两种视图。前者适合人类协作，后者适合系统处理。字段映射文档的作用，就是确保这两种视图能够长期稳定地对应同一份语义事实。