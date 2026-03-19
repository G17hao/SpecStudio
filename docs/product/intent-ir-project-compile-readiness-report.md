# Intent IR 项目可编译性正式审查报告

审查日期：2026-03-19

审查对象：

1. [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml)
2. [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml)

审查目的：

判断当前项目 IR 在引入 compilation 扩展后，是否已经满足“agent 可在无中间沟通前提下直接产出完整代码”的准入条件。

## 结论

- 审查结果：通过
- 生成结论：允许在既定 compile gate 下进入完整代码生成阶段
- 当前状态：顶层状态已进入 `compilable`，规格层、确认状态与验证闭环均已满足当前准入条件

审查依据：

1. 生成模式为 `full-scaffold`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L4)
2. 最低验证要求为 `build` 与 `test`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L126)
3. draft gate 仍然启用，但已允许三个二阶段保留 agent 保持 draft 而不阻塞当前 compile gate，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L138)
4. 关键确认 section 至少包括 `goals`、`domainObjects`、`interfaces`、`acceptance`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L149)

## 阻塞摘要

当前核心阻塞：无

当前已满足的关键条件：

1. 顶层项目状态已进入 `compilable`
2. `requiredChecks` 已通过 `npm run build` 与 `npm run test` 验证
3. draft、unconfirmed 与 open issue 已不再触发当前 compile gate 的拒绝条件

## 详细阻塞项

### P0. 项目级状态已进入 compilable

发现：

- meta.status 已从 `active` 提升为 `compilable`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L6)

影响：

- 这说明项目已正式声明进入可编译阶段，允许在现有 compile gate 与验证策略约束下执行完整代码生成。

处理建议：

1. 后续若扩大 compile target，应重新审查 gate 与验证条件
2. 保持 `compilable` 仅对当前已验证边界生效

### P1. draft gate 已收缩到二阶段保留对象之外

#### domainObjects

发现：

- 关键实现对象中的编辑工作台、同步器、Agent 执行层和五个核心 agent 已提升为 active，不再构成当前轮主要阻塞来源。
- 三个非核心 agent 仍保持 draft，但已被明确登记为 `allowedDraftItemIds`，因此不再阻塞当前 compile gate，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L138)

影响：

- 当前 draft gate 已不再是首要阻塞来源；它只保留对当前 compile target 必需对象的约束。

#### 其他关键 section

发现：

- behaviors、interfaces、acceptance、constraints、decisions 的关键条目均已收敛到当前轮所需状态，不再构成主要阻塞来源。

影响：

- 当前编译就绪阻塞已从“规格是否闭合”转向“顶层状态是否允许准入”。

### P1. unconfirmed 阻塞已解除

发现：

- compilation 扩展规定 `blockOnUnconfirmedItems: true`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L146)
- 当前核心 domainObjects、五个 MVP 核心 agent，以及三个非核心保留 agent 均已转为 `confirmation: user-confirmed`，不再存在这一轮的主要 unconfirmed 阻塞。

影响：

- `blockOnUnconfirmedItems` 仍然有效，但当前主样例已不再被 unconfirmed 条目直接阻塞。

### P1. open issue 阻塞已解除

发现：

- compilation 扩展仍规定 `blockOnOpenIssues: true`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L147)
- 但当前 4 个 open issue 已全部进入 `resolved` 状态，不再构成这一轮的主要阻塞来源，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L734)

影响：

- open issue 这类阻塞条件已在当前轮解除。

### P1. validation policy 已在仓库中闭合

发现：

- validation policy 要求 `npm run build` 与 `npm run test`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L126)
- 当前 compilation artifact 声明需要测试文件 `tests/compile-readiness.spec.ts`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L68)
- 当前仓库已提供 `test` 脚本与测试文件，并且 `npm run build`、`npm run test` 已通过。

影响：

- `requiredChecks` 已具备可证通过的事实基础，不再构成当前轮的主要阻塞来源。

说明：

- 当前验证闭环已经建立完成，后续只需在顶层状态机上完成最终准入切换。

结论：

- 该项已完成，不再构成阻塞。

## 机器门槛判定

按当前规则，以下门槛已通过：

1. 顶层项目状态已进入 `compilable`
2. `requiredChecks` 已可证通过
3. compile gate 已收敛到当前目标边界

因此当前输出为：

- `允许生成`

## 最小解除顺序

当前轮阻塞已解除，无需额外的解除顺序。

## 推荐的下一步

当前最合适的下一步已经从“解阻塞”转为“在既定边界内执行生成或继续扩展编译目标”。

建议优先处理这一组：

1. 在当前 compile gate 下执行下一轮代码生成
2. 对生成结果继续补充更细粒度测试
3. 如需纳入二阶段 agent，再重新审查 compile gate

因为这三项分别影响：

1. 是否把已通过的准入状态转化为实际工程产出
2. 是否继续提升生成结果的可信度
3. 是否在扩边界时保持当前准入质量

## 最终结论

当前项目 IR 在补入 compilation 扩展后，已经完成从“可被正式审查”到“正式通过准入”的状态切换。

这说明当前系统已经不只是能指出为什么不能生成，而是已经具备在明确边界内进入完整代码生成的资格。

后续工作重点应转为生成执行质量，而不再是 compile-readiness 解阻塞。
