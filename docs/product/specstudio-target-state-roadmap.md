# SpecStudio 从当前状态到目标态的路线图

## 1. 目的

这份路线图把后续工作拆成两条并行主线：

1. 把当前 VS Code workbench 升级成可日用的需求编辑工作面
2. 把当前本地 submit pipeline 升级成真实 Git / PR / 双仓库 / 实现回流链路

原则是先把交付边界做实，再把 UI 做深；先把回流和审查闭环做出来，再谈更完整的产品外形。

## 2. 当前基线

当前仓库已经具备：

1. Markdown 可读层与 YAML 结构层双表示
2. parse / diff / materialize / sync / round-trip 稳定链路
3. submission evaluator、feedback artifact、decision artifact
4. 本地 submit pipeline 与 compile gate
5. VS Code 侧边 workbench 与基础 writeback 动作

当前主要缺口仍是：

1. 工作台还不是完整需求编辑器
2. submit 仍是本地 dry-run 优先，而不是真实 Git 驱动交付
3. 后端实现反馈仍以本地 artifact 为主，没有接到真实代码仓库执行器
4. 用户和 PM 的审查体验还没有产品化到日常可用程度

## 3. 里程碑一：可日用的 VS Code 需求工作台

目标：把当前“聚合面板”升级为日常可操作的需求工作面。

### 3.1 Workbench 主线

必须完成：

1. 把提交流程、结构 diff、反馈收件箱、决策面板和交付交接包放到同一工作台上下文
2. 增加更明确的阶段推进、阻塞解释和下一步路径
3. 支持从工作台直接打开关键 artifact 与交接包
4. 把 writeback 动作补成一组清晰的、低风险优先的操作

完成标志：

1. 用户主要只编辑 Markdown
2. 用户不需要自己推断“现在应该去改需求、去做决策，还是可以进入交付”
3. 每轮 submit review 都会生成一份可读的 handoff package

### 3.2 交付主线

必须完成：

1. submit 输出显式 handoff package
2. handoff package 清楚列出 artifact、待处理动作和下一跳
3. workbench 能消费同一份 handoff 结构

完成标志：

1. 本地 submit 结果不再只是原始 JSON，而是交接对象
2. 交付与审查的边界清晰、可回放、可追踪

## 4. 里程碑二：Git / PR 驱动的双仓库交付

目标：把本地 handoff package 升级为真实的仓库间交付协议。

### 4.1 Workbench 主线

必须完成：

1. 工作台能显示当前 intent 仓库分支、最近 handoff、下游代码仓库状态
2. 工作台能创建或更新交付分支与 PR 说明草稿
3. 工作台能接收实现回流并把它挂到 feedback inbox

### 4.2 交付主线

必须完成：

1. 记录 intent commit ref、structured candidate ref、artifact refs
2. 生成 PR-ready 的结构变更包
3. 在代码仓库里基于 YAML diff 做增量实现，而不是全量重写
4. 测试、构建、失败证据和建议路由回写到 feedback report

完成标志：

1. 用户可以在意图仓库提交需求变更
2. 系统能显式地产生结构 PR / 代码 PR 边界
3. 实现失败会以 artifact 和路由回流，而不是散在终端输出里

## 5. 里程碑三：产品化的多面板需求编辑器

目标：从 VS Code-first 工具演进到更完整的 SpecStudio 产品面。

### 5.1 Workbench 主线

必须完成：

1. 专用需求编辑区与对话区并列
2. 结构规格、反馈收件箱、决策面板形成稳定多面板布局
3. 用户、PM LLM、实现 agent 的写入域与权限边界更加清晰
4. 关键操作具备更好的历史、回滚和审计体验

### 5.2 交付主线

必须完成：

1. 接入真实实现执行器
2. 让 feedback / decision / compile gate 对真实项目持续生效
3. 让多次 resubmit 与回流形成稳定状态机，而不是一次性命令调用

完成标志：

1. 用户把 SpecStudio 视为需求编辑入口，而不是一组 CLI 工具
2. 工作台真正承接“编辑 -> 审查 -> 提交 -> 实现 -> 回流 -> 再决策”的日常循环

## 6. 推荐执行顺序

最值得先做的是：

1. 完善 handoff package，并让 workbench 全程可见
2. 把 submit review 的输出变成 PR-ready 的仓库交接对象
3. 再把 Git / PR 自动化接上
4. 最后再评估独立 Web 编辑器

原因很简单：如果交付边界和回流协议还不稳，先做更大的 UI 只会把不稳定的流程包装得更漂亮。