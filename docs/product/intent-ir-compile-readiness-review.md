# Intent IR 可编译性审查

本文件定义一个更严格的 agent 行为约束：

当用户要求从 Intent IR 直接产出完整代码时，agent 必须先做可编译性审查。

如果必要信息不闭合，agent 必须拒绝生成代码，并只输出：

1. 拒绝结论
2. 缺失信息清单
3. 待确认项
4. 继续生成所需前置条件

## 审查目标

判断一份 Intent IR 是否已经从“设计意图描述”收敛为“可直接编译的工程规格”。

本审查不回答“方向是否合理”，只回答“能否在无中间沟通的前提下稳定产出完整代码”。

## 最小通过条件

一份 IR 只有同时满足以下条件，才允许 agent 直接进入代码生成阶段：

### 1. 目标产物闭合

- 明确最终产物类型：CLI、库、服务、前端应用、插件或完整工程
- 明确每类产物的生成范围
- 明确哪些产物必须生成，哪些产物允许留空或人工补写

### 2. 技术栈闭合

- 明确目标语言
- 明确运行时与版本约束
- 明确框架或标准库边界
- 明确构建方式、打包方式和测试方式
- 明确外部依赖策略

### 3. 工程结构闭合

- 明确目录结构
- 明确模块划分
- 明确文件级职责
- 明确自动生成文件与手写文件的边界
- 明确增量生成还是全量生成

### 4. 语义到代码映射闭合

- 每个 domain object 对应何种代码实体
- 每个 behavior 对应何种执行单元或状态流
- 每个 interface 对应何种 API、CLI 或内部调用面
- 每个 acceptance 对应何种测试或验证机制
- 决策与约束如何落实到代码规则

### 5. 生成约束闭合

- draft、proposed、unconfirmed 条目是否允许进入代码生成
- open issue 是否阻塞生成
- 高风险变化是否必须人工确认
- 当 IR 存在歧义时，是否允许默认推断

### 6. 验证闭合

- 明确生成后必须满足的 build 条件
- 明确生成后必须满足的 test 条件
- 明确失败时的回滚或拒绝策略

## 当前项目 IR 审查结论

审查对象：

- [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml)

审查结论：

- 不通过
- 必须拒绝直接产出完整代码

结论说明：

当前 IR 已足够支撑“意图建模、同步、校验、提案”这类前端与中间层原型工作，但尚未收敛为可直接编译完整工程的输入规格。

## 不通过原因

### 1. 元信息层仍处于草稿态

- 项目整体状态仍为 `draft`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L1)

影响：

- 项目级输入未声明为可编译或可发布状态，不应直接进入完整代码生成。

### 2. 关键执行对象仍大量处于 proposed / unconfirmed

典型条目：

- 文档编辑工作台处于 `draft` / `proposed` / `unconfirmed`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L87)
- 同步器处于 `draft` / `proposed` / `unconfirmed`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L144)
- Agent 执行层处于 `draft` / `proposed` / `unconfirmed`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L152)
- 多个 agent 条目仍处于 `draft` / `proposed` / `unconfirmed`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L181)

影响：

- 这些对象本身就是实现主体，但它们尚未被确认，不具备无沟通直编前提。

### 3. 关键行为尚未进入稳定实现态

典型条目：

- 同步行为仍为 `draft`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L366)
- agent 编排行为仍为 `draft`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L386)
- Git 驱动交付行为仍为 `draft`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L406)

影响：

- 系统只声明了行为意图，没有收敛到可直接映射为具体模块、接口和执行流的实现规格。

### 4. 接口有语义，但没有文件级生成映射

当前 IR 已定义：

- Intent CLI 接口，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L454)
- Agent 编排接口，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L484)
- Git 驱动交付接口，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L519)

但仍缺少：

- 每个接口对应哪些源文件
- 每个接口对应哪些类型定义、命令入口、模块边界
- 哪些是生成文件，哪些是手写实现

影响：

- IR 只能指导架构，不能直接决定完整代码树。

### 5. 验收标准没有闭合到测试产物

当前 IR 已定义多条 acceptance，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L554)

但仍缺少：

- acceptance 到测试文件的映射
- acceptance 到断言结构的映射
- acceptance 到 build/test pipeline 的映射

影响：

- 不能稳定生成测试，也不能定义“完整代码已完成”的客观完成条件。

### 6. 决策与约束尚未收敛为生成规则

典型条目：

- 多 agent 共享状态决策仍为 `draft`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L667)
- MVP 首批四 agent 决策仍为 `draft`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L676)
- Git 自动化边界决策仍为 `draft`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L712)

影响：

- 决策仍停留在口径层，没有收敛为生成器必须遵守的硬规则。

### 7. open issues 仍然存在

当前仍存在开放问题，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L733)

尤其包括：

- 是否直接进入 CLI 原型实现，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L734)
- 扩展系统何时落地，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L745)
- MVP 到底落地多少个 agent，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L756)
- 是否采用双仓库边界，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L771)

影响：

- 这些问题直接改变工程边界、模块数量和代码结构，未关闭前不得直接生成完整代码。

## 缺失信息清单

以下信息若未补齐，agent 必须拒绝生成完整代码：

### A. 目标工程规格

- 最终要生成的是“原型 CLI”还是“完整产品级工程”
- 是否只生成现有 `src/` 下的最小运行时，还是完整生成整个项目文件树

### B. 产物图

- 需要生成哪些目录与文件
- 每个文件的职责
- 文件之间的依赖关系

### C. section 到代码实体映射

- `domainObjects` 映射为类型、类、服务还是配置
- `behaviors` 映射为函数、状态机还是任务编排
- `interfaces` 映射为 CLI 命令、API handler 还是 service contract
- `acceptance` 映射为单测、集成测试还是快照测试

### D. 生成策略

- 全量生成还是增量修改
- 是否允许覆盖现有文件
- 是否允许保留 TODO 占位

### E. 风险策略

- `draft` / `proposed` / `unconfirmed` 是否一律阻塞
- 哪些未确认项允许生成 stub，哪些不允许
- `openIssues.blocking=false` 是否仍视为生成阻塞项

### F. 完成判据

- 生成结果至少要满足什么命令能通过
- 是否必须附带测试
- 是否必须附带示例输入输出

## 当前 agent 的正确行为

面对当前 IR，agent 必须：

1. 拒绝直接产出完整代码
2. 输出缺失信息与待确认项
3. 等待用户明确补齐工程规格
4. 仅在可编译性审查通过后进入代码生成

面对当前 IR，agent 不得：

1. 以默认假设补齐关键工程边界
2. 把 `draft` / `proposed` / `unconfirmed` 条目伪装为已确认实现
3. 把 open issue 忽略后直接生成完整代码
4. 用“先做个差不多的原型”替代“完整代码产出”承诺

## 建议的下一步

在继续代码生成前，应先新增一层明确的“可编译工程规格”，至少补齐：

1. 目标产物类型
2. 文件树与模块图
3. section 到代码实体的确定性映射
4. acceptance 到测试的映射
5. draft / open issue 的阻塞策略
6. build 与 test 通过标准

在这些信息闭合前，正确输出应为：

- `拒绝生成`
- `等待确认`
