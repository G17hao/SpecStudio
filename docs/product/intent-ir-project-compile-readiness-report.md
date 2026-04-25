# SpecStudio 当前项目规格的正式准入报告

审查日期：2026-03-19

审查对象：

1. [docs/examples/intent-ir-project-readable.sample.md](docs/examples/intent-ir-project-readable.sample.md)
2. [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml)
3. [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml)

审查目的：

判断当前项目样例规格包在引入 compilation 扩展后，是否已经满足“agent 可在无中间沟通前提下直接产出完整代码”的准入条件。

补充说明：

1. 用户主工作面应理解为规格文档
2. `intent-ir-project.sample.yaml` 在当前原型中承担内部结构状态角色
3. 本报告回答的是“当前样例规格包是否已通过 gate”，而不是“Intent IR 是否仍是产品主语”

## 结论

- 审查结果：通过
- 生成结论：允许在既定 compile gate 下进入完整代码生成阶段
- 当前状态：顶层状态、确认状态、验证闭环和交付边界均已满足当前准入条件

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
3. draft、unconfirmed、open issue 与当前轮 blocker 均不再触发 compile gate 的拒绝条件
4. 规格文档、内部结构状态与 compilation policy 的角色边界已经闭合

## 详细判定

### P0. 规格包边界已经闭合

发现：

- 当前样例同时提供规格文档、内部结构状态与 compilation 模板，已经不再只有“概念表达”，而是具备了可执行的规格包形态。

影响：

- 这说明当前输入已从“仅供讨论的规格草稿”提升为“可进入 compile gate 审查的正式规格包”。

### P0. 项目级状态已进入 compilable

发现：

- meta.status 已进入 `compilable`，见 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml#L6)

影响：

- 这说明项目已正式声明进入可编译阶段，允许在现有 compile gate 与验证策略约束下执行完整代码生成。

处理建议：

1. 后续若扩大 compile target，应重新审查 gate 与验证条件
2. 保持 `compilable` 仅对当前已验证边界生效

### P1. draft 与 unconfirmed 阻塞已解除

发现：

- compilation 扩展仍保留 `blockOnUnconfirmedItems: true`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L146)
- 当前核心实现对象、五个 MVP 核心 agent，以及三个非核心保留 agent 已按当前轮规则收敛为允许状态

影响：

- gate 没有被放松，而是当前样例已经满足了 gate；这意味着生成仍然是受控的，而不是无条件放行。

### P1. open issue 与 blocker 阻塞已解除

发现：

- compilation 扩展仍规定 `blockOnOpenIssues: true`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L147)
- 当前关键 open issue 已进入 `resolved` 状态，不再构成这一轮的主要阻塞来源

影响：

- 规格包已经从“仍有边界悬而未决”转为“在当前目标范围内可以执行”。

### P1. validation policy 已在仓库中闭合

发现：

- validation policy 要求 `npm run build` 与 `npm run test`，见 [schemas/examples/intent-ir-project.compilation-template.yaml](schemas/examples/intent-ir-project.compilation-template.yaml#L126)
- 当前仓库已提供对应脚本与测试文件，并且这两项检查已经通过

影响：

- `requiredChecks` 已具备可证通过的事实基础，不再构成当前轮的主要阻塞来源。

### P1. 交付治理链路已经就位

发现：

- 当前仓库不仅有结构状态和 compile gate，还已经具备 feedback、decision、handoff 这类治理 artifact 的原型能力

影响：

- 这意味着当前样例进入生成后，失败与新增决策可以继续回流，而不是把 compile gate 当作一次性开关。

## 机器门槛判定

按当前规则，以下门槛已通过：

1. 顶层项目状态已进入 `compilable`
2. `requiredChecks` 已可证通过
3. compile gate 已收敛到当前目标边界
4. 规格文档、结构状态与治理 artifact 的职责边界已闭合

因此当前输出为：

- `允许生成`

## 最小解除顺序

当前轮阻塞已解除，无需额外的解除顺序。

## 推荐的下一步

当前最合适的下一步已经从“解阻塞”转为“在既定边界内执行生成，并继续提高生成执行质量”。

建议优先处理这一组：

1. 在当前 compile gate 下执行下一轮代码生成
2. 对生成结果继续补充更细粒度测试
3. 将实现阶段的新问题继续回写到 feedback / decision artifact
4. 如需纳入二阶段 agent，再重新审查 compile gate

## 最终结论

当前项目样例规格包在补入 compilation 扩展后，已经完成从“可被正式审查”到“正式通过准入”的状态切换。

这说明当前系统已经不只是能指出为什么不能生成，而是已经具备在明确边界内进入完整代码生成的资格。后续工作重点应转为生成执行质量与回流治理，而不再是 compile-readiness 解阻塞。
