# Intent IR Notes

这个仓库用于沉淀 Intent IR 的通用协议、扩展架构、LLM 协作工作流，以及后续可执行 schema 草案。

## 目录

- `docs/specs/`: 协议规范文档
- `docs/architecture/`: 架构与工作流设计
- `docs/articles/`: 讨论性文章
- `schemas/`: 结构化 schema 与示例
- `src/`: 第一版 TypeScript CLI 原型

## 当前文档

- `docs/specs/intent-ir-core.md`: 通用 Intent IR Core 协议草案
- `docs/specs/intent-ir-compilable-project-extension.md`: 从设计意图进入完整代码生成所需的可编译工程扩展
- `docs/specs/intent-ir-readable-to-structured-mapping.md`: 可读文档层与结构层字段映射
- `docs/product/intent-ir-product-definition.md`: 项目定义与产品口径
- `docs/product/intent-ir-mvp-plan.md`: 第一阶段 MVP 功能清单
- `docs/product/intent-ir-compile-readiness-review.md`: 直接代码生成前的可编译性审查与当前样例结论
- `docs/architecture/intent-ir-core-and-extension-architecture.md`: Core + Domain Extension 架构设计
- `docs/architecture/intent-ir-bidirectional-sync-rules.md`: 可读文档层与结构层的双向同步规则
- `docs/architecture/intent-ir-minimal-synchronizer-design.md`: 最小同步器的数据流与模块结构设计
- `docs/architecture/llm-roles-and-workflow-in-intent-ir.md`: LLM 在 Intent IR 系统中的角色、权限和工作流
- `docs/articles/ai-native-development-suite.md`: 关于 AI 原生开发套件的讨论文章
- `docs/examples/intent-ir-readable.sample.md`: Intent IR 可读文档层示例
- `docs/examples/intent-ir-project-readable.sample.md`: Intent IR 项目自身的可读文档层示例
- `schemas/intent-ir-core.schema.yaml`: Intent IR Core 的 schema 初稿
- `schemas/examples/intent-ir-core.minimal.yaml`: 面向新手的最小可用 Intent IR 示例
- `schemas/examples/intent-ir-core.sample.yaml`: 与 schema 对应的示例实例
- `schemas/examples/intent-ir-project.sample.yaml`: Intent IR 项目自身的结构清单层示例
- `schemas/examples/intent-ir-project.compilation-template.yaml`: 进入完整代码生成前必须补齐的 compilation 扩展模板

## CLI 原型

当前仓库已加入一个最小 TypeScript CLI 原型，现已覆盖两类能力：

1. 可读 Markdown 文档解析为规范化 JSON
2. YAML IR 的加载、校验、概要检查、编排与交付计划
3. 可读文档层到结构清单层的提案、差异、materialize 与 sync
4. 在 compile gate 通过后，将结构化 IR 生成到 `src/generated/` 下的受控代码产物

安装依赖：

```bash
npm install
```

运行样例解析：

```bash
npm run parse -- docs/examples/intent-ir-project-readable.sample.md
```

输出到文件：

```bash
npm run parse -- docs/examples/intent-ir-project-readable.sample.md --out build/parsed.json
```

校验 IR：

```bash
npm run validate:ir -- schemas/examples/intent-ir-project.sample.yaml
```

查看 IR 摘要：

```bash
npm run inspect:ir -- schemas/examples/intent-ir-project.sample.yaml
```

运行编排决策：

```bash
npm run orchestrate:ir -- schemas/examples/intent-ir-project.sample.yaml --stage sync --action readable-doc-updated
```

生成 Git 驱动交付计划：

```bash
npm run plan:delivery -- schemas/examples/intent-ir-project.sample.yaml --intent-commit abc123 --code-target main
```

生成高风险提案：

```bash
npm run propose -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml
```

查看可读文档层与结构层差异：

```bash
npm run diff:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml
```

将低风险变更 materialize 为 YAML：

```bash
npm run materialize -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/materialized.yaml
```

执行完整 sync：

```bash
npm run sync:intent -- docs/examples/intent-ir-project-readable.sample.md schemas/examples/intent-ir-project.sample.yaml --out build/.copilot/synced.yaml
```

执行受控代码生成：

```bash
npm run generate:code -- schemas/examples/intent-ir-project.sample.yaml schemas/examples/intent-ir-project.compilation-template.yaml
```
