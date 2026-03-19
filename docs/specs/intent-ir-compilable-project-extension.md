# Intent IR 可编译工程扩展草案

## 1. 目标

本扩展不解决“如何讨论设计意图”，而是解决另一件更硬的事：

如何让一份 Intent IR 从“设计意图定义”进一步收敛为“可直接产出完整代码的工程规格”。

Core 协议适合表达目标、对象、行为、约束、接口、验收和决策，但它本身并不足以保证 agent 在无中间沟通的前提下稳定生成完整工程。

因此，在进入代码生成前，必须额外补齐一层可编译工程扩展。

## 2. 适用前提

只有当以下前提同时成立时，才允许启用本扩展：

1. Core 层已具备稳定 `id`
2. 高层目标、关键对象和关键行为已基本收敛
3. 当前项目已经决定进入“代码生成”而不只是“意图建模”阶段

## 3. 设计原则

### 3.1 显式优于默认

凡是会影响代码结构、文件边界、运行时依赖、测试方式的内容，都必须显式写入 IR，而不是依赖 agent 默认猜测。

### 3.2 生成边界必须可审计

必须明确哪些文件允许生成、覆盖、补丁修改，哪些文件属于人工维护区域。

### 3.3 验收必须落到验证机制

每条 acceptance 至少要能映射到一种验证方式：build、lint、unit test、integration test、snapshot test 或 manual review。

### 3.4 阻塞条件必须前置表达

只要存在阻塞生成的开放问题、未确认项或风险项，就必须在扩展层明确写出阻塞策略，而不是让 agent 在执行阶段临时判断。

## 4. 顶层扩展结构

建议新增顶层区块：`compilation`。

示例：

```yaml
compilation:
  target:
  stack:
  workspace:
  artifacts:
  mappings:
  generationPolicy:
  validationPolicy:
  gating:
```

## 5. compilation.target

用于定义最终要生成什么。

建议字段：

1. `projectType`: `cli`、`library`、`service`、`webapp`、`workspace` 之一
2. `generationMode`: `full-scaffold` 或 `incremental-patch`
3. `entryArtifacts`: 生成结果中最核心的一组产物标识
4. `runtimeGoal`: 生成结果最终要能执行什么命令或行为

说明：

没有 `projectType` 和 `generationMode`，agent 不得开始完整代码生成。

## 6. compilation.stack

用于定义技术栈闭合信息。

建议字段：

1. `language`: 例如 `typescript`
2. `runtime`: 例如 `node`
3. `runtimeVersion`: 例如 `>=20`
4. `moduleSystem`: `commonjs` 或 `esm`
5. `packageManager`: `npm`、`pnpm`、`yarn`
6. `buildTool`: 例如 `tsc`、`vite`
7. `testFramework`: 例如 `vitest`、`jest`
8. `lintTool`: 例如 `eslint`
9. `formatTool`: 例如 `prettier`
10. `externalDependencies`: 允许自动引入的依赖清单

说明：

如果 stack 不闭合，agent 不得自行决定依赖体系。

## 7. compilation.workspace

用于定义工程布局。

建议字段：

1. `rootStrategy`: `single-package`、`multi-package`、`mono-repo`、`dual-repo`
2. `repoTopology`: 当采用 `dual-repo` 时，明确意图仓库与代码仓库边界
3. `sourceRoot`: 源码目录
4. `testRoot`: 测试目录
5. `buildOutputRoot`: 构建输出目录
6. `generatedRoot`: 生成文件根目录
7. `manualRoot`: 手写维护目录
8. `configFiles`: 必须生成或维护的配置文件清单

说明：

如果 workspace 不闭合，agent 不得自行发明文件树。

## 8. compilation.artifacts

用于明确“要生成哪些具体产物”。

每个 artifact 建议包含：

1. `id`
2. `kind`: `source-file`、`test-file`、`config-file`、`schema-file`、`doc-file`
3. `path`
4. `ownerSection`: 来自哪个 IR section
5. `ownerItems`: 关联哪些 item id
6. `generationMode`: `create`、`patch`、`preserve`
7. `required`: 是否为必需产物

说明：

如果 artifact 图不存在，agent 不得声称可以“产出完整代码”。

## 9. compilation.mappings

用于定义 Core section 到代码实体的确定性映射。

建议分为以下子区块：

### 9.1 domainObjectMappings

示例问题：

1. domain object 是映射为 type、class、service，还是 config object
2. agent 类型对象是映射为 runtime module、interface，还是 orchestration node

### 9.2 behaviorMappings

示例问题：

1. behavior 是映射为函数、状态机、命令 handler，还是 pipeline stage
2. flow 中每一步如何映射为代码结构

### 9.3 interfaceMappings

示例问题：

1. interface 是映射为 CLI 命令、HTTP API、内部 service contract，还是 typed adapter
2. inputs 和 outputs 映射为哪些类型定义

### 9.4 acceptanceMappings

示例问题：

1. acceptance 对应 unit test、integration test、snapshot test 还是 manual gate
2. linkedItems 如何映射到测试覆盖责任

说明：

如果 mappings 不闭合，agent 只能停留在建议级输出，不得生成完整工程。

## 10. compilation.generationPolicy

用于定义代码生成边界。

建议字段：

1. `allowOverwrite`: 是否允许覆盖已有文件
2. `allowPatchExisting`: 是否允许修改已有文件
3. `allowTodoPlaceholders`: 是否允许保留 TODO 占位
4. `protectedPaths`: 不允许自动改写的路径清单
5. `generatedFileHeader`: 是否需要标记生成文件
6. `idempotencyRequirement`: 是否要求多次生成结果稳定一致

## 11. compilation.validationPolicy

用于定义生成结果如何被验证。

建议字段：

1. `requiredChecks`: 例如 `build`、`test`、`lint`
2. `buildCommand`
3. `testCommand`
4. `lintCommand`
5. `successCriteria`
6. `failureHandling`: 失败时是回滚、拒绝提交还是保留 patch

说明：

如果 validation policy 不存在，agent 不得声称“完整代码已生成完成”。

## 12. compilation.gating

用于定义阻塞生成的条件。

建议字段：

1. `blockOnDraftItems`: 是否因 draft 条目阻塞
2. `blockOnUnconfirmedItems`: 是否因 unconfirmed 条目阻塞
3. `blockOnOpenIssues`: 是否因 open issue 阻塞
4. `allowedOpenIssueKinds`: 哪些 open issue 可被忽略
5. `requiredConfirmations`: 哪些 section 必须 user-confirmed 才能编译
6. `allowedDraftItemIds`: 明确允许保持 draft 但不阻塞当前 compile gate 的 item id 列表

说明：

这是 agent 是否允许继续生成的硬门槛，而不是参考建议。

补充说明：

1. `allowedDraftItemIds` 只应用于已经被明确划出当前编译边界之外的保留对象。
2. 如果某个 draft 条目仍属于当前 compile target 的必需闭环，则不得通过该字段规避阻塞。

## 13. 最小通过判定

一份 IR 若要被视为“可直接产出完整代码”，至少必须满足：

1. `compilation.target` 完整
2. `compilation.stack` 完整
3. `compilation.workspace` 完整
4. `compilation.artifacts` 非空且路径闭合
5. `compilation.mappings` 至少覆盖 `domainObjects`、`behaviors`、`interfaces`、`acceptance`
6. `compilation.validationPolicy` 完整
7. `compilation.gating` 明确且允许当前状态通过

任何一项未满足，agent 都必须拒绝产出完整代码。

## 14. 与当前项目的关系

对于当前项目样例 [schemas/examples/intent-ir-project.sample.yaml](schemas/examples/intent-ir-project.sample.yaml)，本扩展目前尚未补齐。

因此：

1. 当前项目样例仍属于“可建模、可同步、可校验”状态
2. 尚不属于“可直接编译完整工程”状态
3. 下一步应先补齐 `compilation` 扩展，而不是继续假设代码生成边界

## 15. 结论

Core 解决的是“设计意图如何稳定表达”，本扩展解决的是“这份表达如何进入完整代码生成”。

没有这层扩展，agent 最多只能生成原型、建议或局部骨架；不能在无中间沟通的前提下声称自己能稳定产出完整代码。
