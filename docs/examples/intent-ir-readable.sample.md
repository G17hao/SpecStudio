# Intent IR 可读文档层示例

## 文档信息

- 文档标识：project.intent.sample.todo-app
- 文档名称：示例待办应用意图定义
- 意图版本：0.1.0
- 协议版本：0.1.0
- 当前状态：草稿
- 负责人：product-owner、tech-lead
- 输入来源：user-request、llm-modeling-session
- 已启用扩展：web-app-core

## 1. 项目目标

### 核心目标

#### 快速记录待办事项

- 标识：goal.fast-task-capture
- 优先级：P0
- 当前状态：生效中
- 来源：用户明确输入
- 成熟度：已确认
- 确认状态：用户已确认

用户应能够在最少交互下创建新的待办事项。

成功标准：

1. 新建操作在一个主界面内完成

对应验证：

1. acceptance.create-task-flow

## 2. 核心对象

### 待办事项

- 标识：object.task
- 类型：entity
- 当前状态：生效中
- 来源：模型推断
- 置信度：0.92
- 成熟度：已审查
- 确认状态：用户已确认

表示用户需要跟踪的一项工作。

关键属性：

1. id: string，必填
2. title: string，必填
3. completed: boolean，必填

生命周期：

1. created
2. active
3. completed

## 3. 关键不变量

### 待办事项标识必须唯一

- 标识：invariant.task-id-unique
- 严重级别：high
- 当前状态：生效中

每个待办事项都必须有稳定且唯一的标识。

对应验证：

1. acceptance.unique-id-check

## 4. 关键行为

### 创建待办事项

- 标识：behavior.create-task
- 当前状态：生效中

触发条件：

用户提交新待办表单。

主流程：

1. 校验输入
2. 生成任务标识
3. 保存任务并更新列表

失败语义：

1. 当标题为空时拒绝创建

回滚要求：

1. 保存失败时不得产生半完成任务

## 5. 工程约束

### 创建待办事项的响应时间约束

- 标识：constraint.create-task-latency
- 类型：performance-constraint
- 优先级：P1
- 当前状态：生效中

创建待办事项的响应时间应保持在可接受范围内。

指标：

- task_create_latency_ms

阈值：

- p95 < 200ms

对应验证：

1. acceptance.create-task-performance

## 6. 外部接口

### 任务服务接口

- 标识：interface.task-service
- 类型：api
- 当前状态：生效中

该接口提供创建、查询和完成待办事项的能力。

输入：

1. createTaskRequest: object
说明：创建待办事项的请求体

输出：

1. task: object
说明：创建后的待办事项对象

版本策略：

采用语义化版本管理。

兼容性要求：

次版本升级不得破坏现有客户端。

## 7. 验收标准

### 用户可以成功创建待办事项

- 标识：acceptance.create-task-flow
- 方法：端到端测试
- 当前状态：生效中

期望结果：

提交合法标题后，任务出现在列表顶部。

关联条目：

1. goal.fast-task-capture
2. behavior.create-task

### 系统生成的任务标识保持唯一

- 标识：acceptance.unique-id-check
- 方法：单元测试与属性测试
- 当前状态：生效中

期望结果：

不会生成重复标识。

关联条目：

1. invariant.task-id-unique

## 8. 关键决策

### 使用服务端生成任务标识

- 标识：decision.use-server-generated-id
- 当前状态：生效中

背景：

需要避免客户端离线生成标识时的冲突问题。

决策：

任务标识由服务端统一生成。

权衡：

1. 增加一次服务端依赖，但简化唯一性约束

## 9. 待确认问题

### 是否需要离线创建能力

- 标识：issue.offline-support
- 类型：scope
- 阻塞性：否
- 当前状态：草稿
- 负责人：product-owner

当前方案未覆盖离线场景，需确认是否纳入首版。

还需要的输入：

1. 产品优先级确认

## 10. 说明

这份文档是 Intent IR 的“可读文档层”示例，适合人类审阅、讨论和协作修改。

与之对应的结构清单层实例见：

1. schemas/examples/intent-ir-core.sample.yaml

两者表达的是同一份工程意图：

1. 结构清单层强调字段稳定、关系明确、便于机器处理
2. 可读文档层强调按语义组织、便于讨论和审查
3. 两层之间应支持双向同步，而不是各自独立维护