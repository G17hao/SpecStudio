# SpecStudio 从 Intent IR 导向重构为 Spec-first 导向的方案

## 1. 结论

这个项目当前采用的重构方向，不是继续扩写 Intent IR，而是把产品主语从“Intent IR 系统”切换为“需求收敛与规格生成系统”。

更准确地说：

1. 用户要的主产物应该是一份精确、可审阅、可实现、可验收的需求文档
2. Intent IR 不应再作为用户主工作面，而应降级为内部结构化辅助层
3. 当前仓库里已有的大部分 runtime、workbench、delivery、feedback、decision 能力都可以保留，只需要重新定义它们服务的对象

一句话版的新产品口径应该是：

SpecStudio 的目标，是把用户输入的模糊需求，逐步收敛为一份精确、可落地、可交付给实现团队的规格文档，并在实现反馈回来后继续维护这份文档的正确性。

## 2. 为什么要从 IR-first 改成 Spec-first

当前仓库的问题，不是实现底座完全错误，而是产品主叙事与用户真实价值点错位。

### 2.1 当前 IR-first 口径的主要问题

从重构前的 README 和产品文档看，旧叙事仍然以 Intent IR 为中心。这会带来四类问题：

1. 用户会被暗示需要理解并维护结构化 IR
2. 产品目标容易从“收敛需求”滑向“维护一套中间表示”
3. 许多实现逻辑只能硬塞进 YAML 结构层，导致人类读写成本过高
4. 工作台、feedback、decision、handoff 这些真正有产品价值的能力，会被误解为 IR 的附属品，而不是主流程本身

### 2.2 用户真正需要的不是 IR

用户真正需要的是：

1. 输入一个模糊、零散、可能自相矛盾的需求
2. 让系统帮他补齐缺项、发现冲突、生成澄清问题
3. 记录关键决策与实现反馈
4. 最终得到一份实现团队可以直接开工的规格文档

用户并不天然需要：

1. 直接编辑结构化 YAML
2. 理解一套通用 IR section
3. 自己维护 `status`、`confirmation`、`origin` 之类的结构化字段

### 2.3 当前仓库其实已经具备 Spec-first 的基础

仓库里很多模块已经天然更接近 Spec-first，而不是 IR-first：

1. readable Markdown 已经是主输入层
2. workbench 已经在聚合“用户下一步该做什么”
3. submission evaluator 已经在做规格提交前判断
4. feedback / decision artifact 已经在做实现回流治理
5. compile gate 已经在做“是否允许进入生成或交付”判断

也就是说，真正需要改的是产品口径、层次边界和文件组织，而不是推倒现有 runtime。

## 3. 新的产品定义

Spec-first 模式下，产品主产物、辅助产物和内部状态应严格区分。

### 3.1 主产物

主产物应是“精确需求文档”，而不是 Intent IR。

这份文档至少要稳定包含：

1. 背景与目标
2. 非目标
3. 用户场景或运行场景
4. 功能需求
5. 约束与边界
6. 关键决策
7. 待确认问题
8. 验收标准
9. 实现交接说明

### 3.2 辅助产物

围绕主文档，系统再维护一组辅助 artifact：

1. clarification template
2. decision record
3. implementation feedback report
4. delivery handoff package
5. compile readiness report

这些对象用于支撑审查、回流与交付，但它们不应取代主规格文档。

### 3.3 内部状态层

Intent IR 如果保留，应该退居幕后，作为内部结构化 shadow model。

它的职责应被重新定义为：

1. 结构化校验
2. 语义 diff
3. 提案与同步
4. 决策与反馈挂接
5. compile gate 输入
6. 生成和执行器的稳定上下文

也就是说，它不再是用户主编辑对象，而是系统内部 canonical state 或 reconciliation state。

## 4. 重构后的分层模型

系统应分成四层，而不是继续把“文档、IR、工作台、生成”混在同一叙事里。

### 4.1 规格文档层

这是用户主工作面。

职责：

1. 承接模糊输入
2. 逐步收敛需求
3. 形成最终可交付规格

表现形态：

1. Markdown 文档
2. 将来的 Web 编辑器文档视图
3. VS Code 中的主编辑区

### 4.2 治理 artifact 层

这是审查、回流和交付层。

职责：

1. 记录待决策事项
2. 记录实现反馈
3. 记录 handoff 与 compile gate 结果
4. 支撑用户与 PM/实现 agent 的交互

### 4.3 内部结构状态层

这层是当前 Intent IR 最适合留下的位置。

职责：

1. 将规格文档投影成稳定结构状态
2. 进行 diff、risk、confirmation、validation
3. 为 workbench、submit pipeline、generate 提供机器可消费状态

推荐对外命名：

1. 不再对外称为 Intent IR 主体
2. 对内可改称 `SpecState`、`SpecGraph` 或 `StructuredSpecState`

### 4.4 执行与交付层

职责：

1. 承接 submit review
2. 承接生成与代码执行器
3. 承接 OpenCode 或其他 agent runtime
4. 回写 feedback、decision、handoff

这层仍可复用现有 delivery、generator、backend adapter 思路。

## 5. 当前仓库哪些东西保留，哪些要降级

这次重构不应该是重写，而应该是“重命名产品中心、保留技术底座”。

### 5.1 应保留的能力

这些模块不但不该删，反而应成为 Spec-first 的底座：

1. `src/readable/parseReadable.ts`
2. `src/runtime/synchronizer.ts`
3. `src/runtime/workbench.ts`
4. `src/runtime/submissionEvaluator.ts`
5. `src/runtime/delivery.ts`
6. `src/runtime/generator.ts`
7. `src/backend/` 下新增的服务契约和 adapter 骨架

理由很简单：这些模块已经在做规格收敛、审查、交付和执行准备，只是名字和产品口径仍然绑在 Intent IR 上。

### 5.2 应降级的对象

以下内容不应再是对用户的主叙事：

1. `Intent IR` 作为产品名词
2. `YAML IR` 作为主工作面
3. “让用户维护结构清单层”作为主要交互方式
4. “结构层完整性”作为对外核心价值表达

这些东西应转为：

1. 内部技术底座
2. 高级调试或审查视图
3. 执行器与校验器消费的中间状态

## 6. 建议的仓库重构方向

### 6.1 文档层重构

文档口径调整要求：

1. 用 `SpecStudio` 取代 `Intent IR` 作为产品主名词
2. 把 `intent-ir-product-definition.md` 重写为当前产品定义，而不是继续作为旧口径文档
3. 用 README 和 `docs/product/` 统一承载 Spec-first 产品口径
4. 把 Intent IR 相关文档重新解释为“内部结构底座”或“历史设计底稿”分类

目录分工应为：

1. `docs/product/` 下放产品口径与重构方案
2. `docs/specs/` 下保留 IR/State schema 与内部协议
3. `docs/architecture/` 下说明 Spec 文档、shadow state、workbench、delivery 的关系

### 6.2 文件与命名层重构

接下来应逐步把“IR 暴露名”改成“Spec 暴露名”，但内部兼容一段时间。

推荐映射如下：

1. `Intent IR` -> `Structured Spec State`
2. `readable` -> `spec document`
3. `structuredPath` -> `statePath` 或 `specStatePath`
4. `validate-ir` -> `validate-state`
5. `inspect-ir` -> `inspect-state`
6. `diff:intent` -> `review-spec-diff`
7. `sync:intent` -> `reconcile-spec`

这里的重点不是立刻删旧名，而是：

1. 新名成为主显示名
2. 旧命令先保留 alias
3. 一到两个阶段后再考虑彻底废弃旧命令

### 6.3 运行时模块重构

更合适的做法是对现有代码做“职责重命名”，而不是立即大改逻辑。

建议的新职责视图：

1. `parseReadable` 变成“规格文档解析器”
2. `synchronizer` 变成“规格文档与结构状态的收敛器”
3. `workbench` 变成“规格审查与交付工作台聚合器”
4. `submissionEvaluator` 变成“规格提交评估器”
5. `delivery` 变成“规格交付与实现回流管线”
6. `generator` 变成“基于规格状态的受控生成器”

这能保留现有测试和大部分逻辑，同时把产品解释拉回正确方向。

## 7. 用户工作流应该怎么变

Spec-first 模式下，用户主流程应改成下面这样：

1. 用户编辑规格文档，而不是编辑 IR
2. 系统从规格文档生成结构化 shadow state
3. workbench 只展示需要澄清、确认、决策和处理的内容
4. submit 作用于“规格是否可交付”，而不是“IR 是否完整”
5. 实现反馈回来的对象是 blocker、decision、evidence，而不是要求用户回头直接改 YAML

这意味着产品的主界面也应重新排序：

1. 主面板是规格文档
2. 次面板是 workbench
3. 再之后才是结构状态 diff 或高级审查视图

## 8. CLI 与工作台的迁移建议

### 8.1 CLI 迁移策略

CLI 迁移应分两步。

第一步：保留旧命令，同时新增 Spec-first 别名。

可新增别名：

1. `intent parse` -> `spec parse`
2. `intent validate-ir` -> `spec validate-state`
3. `intent inspect-ir` -> `spec inspect-state`
4. `intent diff` -> `spec review-diff`
5. `intent sync` -> `spec reconcile`
6. `intent workbench` -> `spec workbench`
7. `intent submit` -> `spec submit`
8. `intent generate` -> `spec generate`

第二步：帮助信息、README、脚本和工作台文案全部默认使用新名，旧名只作为兼容入口。

### 8.2 VS Code 工作台迁移策略

工作台文案建议优先改这些：

1. `structured IR` -> `structured spec state`
2. `intent diff` -> `spec diff`
3. `submission evaluator` -> `spec submission review`
4. `decision panel` 和 `feedback inbox` 维持不变

工作台布局建议优先改这些：

1. 规格文档成为默认主视图
2. diff / proposal / decision / feedback 作为侧边审查面板
3. 结构状态 YAML 只在高级模式或调试模式下显示

## 9. 分阶段执行计划

### 阶段 0：冻结旧口径，新增新口径

目标：先停止继续扩散 IR-first 表述。

动作：

1. 完成 Spec-first 产品定义与重构方案文档
2. README 把 SpecStudio 明确描述为需求收敛与规格生成系统
3. 旧的 Intent IR 文档继续保留，但标注为内部底座或历史定义

### 阶段 1：先改文案和文档，再改命名

目标：先让团队统一认知。

动作：

1. VS Code 界面文案切换到 Spec-first
2. README 与 CLI 帮助切换到 Spec-first
3. 新命令名和旧命令名并存

### 阶段 2：把结构状态退到后台

目标：让用户默认不再接触 YAML IR。

动作：

1. 用户主工作面只展示规格文档和 workbench
2. 结构状态改成隐藏文件、内部状态文件或高级模式面板
3. workbench 所有写回动作都围绕规格文档和治理 artifact，而不是直接暴露状态层字段

### 阶段 3：重新定义提交与交付

目标：把“提交 IR”改成“提交规格”。

动作：

1. `submit-review` 改为围绕规格可交付性展开
2. handoff package 明确以规格版本为中心
3. compile gate 明确消费结构状态，但对用户展示为“规格进入实现的门槛”

### 阶段 4：接上执行器与 WebUI

目标：让 WebUI 和 OpenCode 直接服务于规格收敛与交付。

动作：

1. WebUI 以规格文档和工作台为中心，而不是 YAML 编辑器
2. OpenCode 只负责澄清、提案、实现和验证执行
3. 所有执行结果统一回写到规格文档相关 artifact

## 10. 重构时必须坚持的边界

为了避免“名词改了，内部仍然围着 IR 打转”，建议坚持以下边界：

1. 不把 YAML state 当成用户主产物
2. 不把“结构层齐全”误当作“规格已经可落地”
3. 不让执行器直接成为系统真相源
4. 不为了迁移而推倒现有 runtime 和测试
5. 不把文档重构做成一次性大爆炸迁移

## 11. 迁移成功的判断标准

如果重构成功，仓库应该出现这些变化：

1. README 第一屏讲的是需求收敛与规格交付，而不是 Intent IR 协议
2. 用户主要操作 Markdown 规格文档和 workbench，而不是 YAML
3. workbench 的核心问题变成“这份规格还能缺什么、冲突什么、要确认什么”
4. delivery、feedback、decision 直接围绕规格版本工作
5. Intent IR 或其继任结构状态只在内部协议和高级调试视图中出现

## 12. 最后的建议

这次重构最关键的一点，不是删掉 Intent IR，而是把它放回正确的位置。

正确的位置是：

1. 对用户隐藏或弱化
2. 对系统保持稳定和可校验
3. 对 workbench、delivery、generate 继续提供结构支撑

因此最稳妥的路径不是“反 IR”，而是“去 IR 中心化”。

SpecStudio 应该成为一个 Spec-first 产品；Intent IR 只需要成为它的内部结构引擎，而不再是它的产品定义本身。