import { writeFileSync } from "node:fs";
import path from "node:path";
import { dump } from "js-yaml";
import { parseReadableDocument } from "../readable/parseReadable";
import { ContentBlock, KeyValueEntry, ReadableDocument, ReadableItem, ReadableSection } from "../types";
import {
  Acceptance,
  Behavior,
  Constraint,
  Decision,
  DiffRiskLevel,
  DomainObject,
  Goal,
  InterfaceDefinition,
  IntentIrCommonItem,
  IntentIrDiffReport,
  IntentIrDocument,
  IntentIrFieldChange,
  IntentIrItemDiff,
  IntentIrMeta,
  IntentIrProposal,
  IntentIrProposalReport,
  Invariant,
  MaterializeResult,
  OpenIssue,
  SyncResult,
  UnsupportedReadableBlock,
  ValidationReport,
} from "../ir/model";
import { validateIntentIr } from "../ir/validateIntentIr";
import { buildIntentFieldReference, buildIntentItemReference, resolveIntentItemDisplayName } from "./itemReference";

type SectionKey = Exclude<keyof IntentIrDocument, "meta">;

const SECTION_KEYS: SectionKey[] = [
  "goals",
  "domainObjects",
  "invariants",
  "behaviors",
  "constraints",
  "interfaces",
  "acceptance",
  "decisions",
  "openIssues",
];

const SECTION_TITLE_MAP: Partial<Record<SectionKey, string>> = {
  goals: "项目目标",
  domainObjects: "系统分层",
  invariants: "关键不变量",
  behaviors: "关键行为",
  constraints: "工程约束",
  interfaces: "外部接口",
  acceptance: "验收标准",
  decisions: "关键决策",
  openIssues: "待确认问题",
};

const FIELD_CHANGE_LABELS: Record<string, string> = {
  title: "标题",
  name: "名称",
  description: "描述",
  status: "状态",
  confirmation: "确认状态",
  method: "验证方法",
  expectedResult: "预期结果",
  linkedItems: "关联条目",
  priority: "优先级",
  metric: "指标",
  threshold: "阈值",
  verification: "验证项",
  successCriteria: "成功标准",
  assumptions: "前提假设",
  kind: "类型",
  attributes: "属性",
  lifecycle: "生命周期",
  trigger: "触发条件",
  flow: "流程",
  failureMode: "失败模式",
  rollback: "回滚策略",
  contract: "契约",
  inputs: "输入",
  outputs: "输出",
  versioning: "版本策略",
  compatibility: "兼容性",
  context: "上下文",
  decision: "决策结论",
  tradeoffs: "权衡项",
  owner: "负责人",
  neededInput: "所需输入",
  recommendation: "建议处理方式",
};

const AGENT_ID_MAP: Record<string, string> = {
  "意图编辑 agent": "object.intent-editing-agent",
  "意图输入 agent": "object.intent-intake-agent",
  "可读文档建模 agent": "object.readable-modeling-agent",
  "结构归一化 agent": "object.structured-normalization-agent",
  "映射与同步 agent": "object.sync-agent",
  "校验与审查 agent": "object.review-agent",
  "决策与提案 agent": "object.proposal-agent",
  "下游生成 agent": "object.codegen-agent",
  "编排 agent": "object.orchestration-agent",
};

const AGENT_DEFAULTS: Record<string, Partial<DomainObject>> = {
  "object.intent-editing-agent": { origin: "user", confidence: 0.95, maturity: "proposed", confirmation: "unconfirmed", status: "active" },
  "object.intent-intake-agent": { origin: "llm-inferred", confidence: 0.93, maturity: "proposed", confirmation: "unconfirmed", status: "draft" },
  "object.readable-modeling-agent": { origin: "llm-inferred", confidence: 0.93, maturity: "proposed", confirmation: "unconfirmed", status: "draft" },
  "object.structured-normalization-agent": { origin: "llm-inferred", confidence: 0.94, maturity: "proposed", confirmation: "unconfirmed", status: "draft" },
  "object.sync-agent": { origin: "llm-inferred", confidence: 0.94, maturity: "proposed", confirmation: "unconfirmed", status: "draft" },
  "object.review-agent": { origin: "llm-inferred", confidence: 0.95, maturity: "proposed", confirmation: "unconfirmed", status: "draft" },
  "object.proposal-agent": { origin: "llm-inferred", confidence: 0.92, maturity: "proposed", confirmation: "unconfirmed", status: "draft" },
  "object.codegen-agent": { origin: "llm-inferred", confidence: 0.9, maturity: "proposed", confirmation: "unconfirmed", status: "draft" },
  "object.orchestration-agent": { origin: "user", maturity: "proposed", confirmation: "unconfirmed", status: "draft" },
};

const META_STATUS_MAP: Record<string, string> = {
  草稿: "draft",
  生效中: "active",
  已归档: "archived",
  已阻塞: "blocked",
  已解决: "resolved",
};

const STATUS_MAP: Record<string, string> = {
  草稿: "draft",
  生效中: "active",
  已归档: "archived",
  已阻塞: "blocked",
  已解决: "resolved",
};

const ORIGIN_MAP: Record<string, string> = {
  用户明确输入: "user",
  模型推断: "llm-inferred",
  外部导入: "imported",
};

const MATURITY_MAP: Record<string, string> = {
  已确认: "confirmed",
  已审查: "reviewed",
  提案态: "proposed",
};

const CONFIRMATION_MAP: Record<string, string> = {
  用户已确认: "user-confirmed",
  尚未确认: "unconfirmed",
};

const BLOCKING_MAP: Record<string, boolean> = {
  是: true,
  否: false,
  true: true,
  false: false,
};

const HIGH_RISK_SECTIONS = new Set<SectionKey>(["goals", "invariants", "interfaces"]);
const MEDIUM_RISK_SECTIONS = new Set<SectionKey>(["behaviors", "decisions", "constraints"]);
const HIGH_RISK_PATH_HINTS = ["verification", "linkedItems", "inputs", "outputs", "contract", "compatibility", "decision", "context", "trigger", "flow", "rollback", "failureMode", "severity", "priority"];

export function buildProposalReportFromReadable(readable: ReadableDocument, current?: IntentIrDocument): IntentIrProposalReport {
  const { document: proposedDocument, unsupportedReadableBlocks } = normalizeReadableIntent(readable, current);
  const diffReport = diffIntentIrDocuments(current, proposedDocument);
  const proposals = diffReport.items
    .filter((item) => item.requiresConfirmation)
    .map((item, index) => buildProposal(item, index, proposedDocument));

  return {
    proposedDocument,
    diffReport,
    proposals,
    unsupportedReadableBlocks,
  };
}

export function materializeReadableIntent(
  readable: ReadableDocument,
  current?: IntentIrDocument,
  options?: { outputPath?: string; applyHighRisk?: boolean },
): MaterializeResult {
  const proposalReport = buildProposalReportFromReadable(readable, current);
  const outputDocument = options?.applyHighRisk
    ? proposalReport.proposedDocument
    : applySelectedChanges(current, proposalReport.proposedDocument, proposalReport.diffReport, (item) => !item.requiresConfirmation);
  const appliedDiff = filterDiffReport(proposalReport.diffReport, (item) => options?.applyHighRisk || !item.requiresConfirmation);
  const skippedDiff = filterDiffReport(proposalReport.diffReport, (item) => !options?.applyHighRisk && item.requiresConfirmation);
  const validation = validateIntentIr(outputDocument);

  if (options?.outputPath) {
    const absoluteOutputPath = path.resolve(process.cwd(), options.outputPath);
    writeFileSync(absoluteOutputPath, `${dumpIntentIrDocument(outputDocument)}\n`, "utf8");
  }

  return {
    outputDocument,
    appliedDiff,
    skippedDiff,
    outputPath: options?.outputPath ? path.resolve(process.cwd(), options.outputPath) : undefined,
    validation,
  };
}

export function buildIntentDiffSelectionKey(
  item: Pick<IntentIrItemDiff, "section" | "itemId" | "action">,
): string {
  return `${buildIntentItemReference(item.section as SectionKey, item.itemId)}.${item.action}`;
}

export function materializeSelectedIntentDiffs(
  readable: ReadableDocument,
  current: IntentIrDocument | undefined,
  options: {
    selectedDiffs: Array<Pick<IntentIrItemDiff, "section" | "itemId" | "action">>;
    outputPath?: string;
    writeIfInvalid?: boolean;
  },
): MaterializeResult {
  const proposalReport = buildProposalReportFromReadable(readable, current);
  const selectedKeys = new Set(options.selectedDiffs.map((item) => buildIntentDiffSelectionKey(item)));
  const outputDocument = applySelectedChanges(current, proposalReport.proposedDocument, proposalReport.diffReport, (item) =>
    selectedKeys.has(buildIntentDiffSelectionKey(item))
  );
  const appliedDiff = filterDiffReport(proposalReport.diffReport, (item) => selectedKeys.has(buildIntentDiffSelectionKey(item)));
  const skippedDiff = filterDiffReport(proposalReport.diffReport, (item) => !selectedKeys.has(buildIntentDiffSelectionKey(item)));
  const validation = validateIntentIr(outputDocument);
  const shouldWrite = Boolean(options.outputPath) && (options.writeIfInvalid === true || validation.ok);

  if (shouldWrite && options.outputPath) {
    const absoluteOutputPath = path.resolve(process.cwd(), options.outputPath);
    writeFileSync(absoluteOutputPath, `${dumpIntentIrDocument(outputDocument)}\n`, "utf8");
  }

  return {
    outputDocument,
    appliedDiff,
    skippedDiff,
    outputPath: shouldWrite && options.outputPath ? path.resolve(process.cwd(), options.outputPath) : undefined,
    validation,
  };
}

export function syncReadableIntent(
  readable: ReadableDocument,
  current?: IntentIrDocument,
  options?: { outputPath?: string; applyHighRisk?: boolean },
): SyncResult {
  const proposalReport = buildProposalReportFromReadable(readable, current);
  const materializeResult = materializeReadableIntent(readable, current, options);
  const status = !materializeResult.validation.ok
    ? "invalid"
    : materializeResult.skippedDiff.items.length > 0
      ? "proposal-required"
      : "synced";

  return {
    status,
    proposalReport,
    materializeResult,
  };
}

export function exportReadableIntent(
  document: IntentIrDocument,
  options?: { outputPath?: string; title?: string },
): { markdown: string; outputPath?: string; readable: ReadableDocument } {
  const markdown = renderReadableIntentDocument(document, options?.title);

  if (options?.outputPath) {
    const absoluteOutputPath = path.resolve(process.cwd(), options.outputPath);
    writeFileSync(absoluteOutputPath, `${markdown}\n`, "utf8");
  }

  return {
    markdown,
    outputPath: options?.outputPath ? path.resolve(process.cwd(), options.outputPath) : undefined,
    readable: parseReadableDocument(markdown, options?.outputPath),
  };
}

export function dumpIntentIrDocument(document: IntentIrDocument): string {
  return dump(serializeDocument(document), {
    noRefs: true,
    lineWidth: 120,
    quotingType: '"',
  }).trimEnd();
}

export function diffIntentIrDocuments(current: IntentIrDocument | undefined, proposed: IntentIrDocument): IntentIrDiffReport {
  if (!current) {
    const createdItems = SECTION_KEYS.flatMap((section) =>
      proposed[section].map((item) => makeCreateDiff(section, item)),
    );
    return buildDiffReport(createdItems);
  }

  const diffs: IntentIrItemDiff[] = [];

  for (const section of SECTION_KEYS) {
    const currentMap = new Map(current[section].map((item) => [item.id, item]));
    const proposedMap = new Map(proposed[section].map((item) => [item.id, item]));

    for (const [itemId, proposedItem] of proposedMap.entries()) {
      const currentItem = currentMap.get(itemId);
      if (!currentItem) {
        diffs.push(makeCreateDiff(section, proposedItem));
        continue;
      }

      const changes = diffItemFields(section, currentItem, proposedItem);
      if (changes.length === 0) {
        continue;
      }

      const { risk, requiresConfirmation } = summarizeRisk(section, "update", changes);
      diffs.push({
        section,
        itemId,
        action: "update",
        risk,
        requiresConfirmation,
        changes,
      });
    }

    for (const [itemId, currentItem] of currentMap.entries()) {
      if (proposedMap.has(itemId)) {
        continue;
      }

      const itemReference = buildIntentItemReference(section, itemId);
      const changes: IntentIrFieldChange[] = [
        {
          path: itemReference,
          currentValue: currentItem,
          proposedValue: undefined,
          risk: classifyRisk(section, "delete", itemReference),
          reason: "条目已从可读文档中移除",
          requiresConfirmation: true,
        },
      ];
      diffs.push({
        section,
        itemId,
        action: "delete",
        risk: changes[0].risk,
        requiresConfirmation: true,
        changes,
      });
    }
  }

  return buildDiffReport(diffs);
}

function normalizeReadableIntent(readable: ReadableDocument, current?: IntentIrDocument): { document: IntentIrDocument; unsupportedReadableBlocks: UnsupportedReadableBlock[] } {
  const unsupportedReadableBlocks: UnsupportedReadableBlock[] = [];
  const base = current ? cloneDocument(current) : createEmptyDocument();
  const sectionMap = new Map(readable.sections.map((section) => [section.title, section]));

  base.meta = mergeMeta(readable.documentInfo, current?.meta);
  base.goals = mapGoals(sectionMap.get(SECTION_TITLE_MAP.goals ?? ""), current?.goals ?? []);

  const interfaces = mapInterfaces(sectionMap.get(SECTION_TITLE_MAP.interfaces ?? ""), current?.interfaces ?? []);
  base.interfaces = interfaces.items;
  unsupportedReadableBlocks.push(...interfaces.unsupportedReadableBlocks);

  const domainObjects = mapDomainObjects(sectionMap.get(SECTION_TITLE_MAP.domainObjects ?? ""), current?.domainObjects ?? [], base.interfaces);
  base.domainObjects = domainObjects.items;
  unsupportedReadableBlocks.push(...domainObjects.unsupportedReadableBlocks);

  base.invariants = mapInvariants(sectionMap.get(SECTION_TITLE_MAP.invariants ?? ""), current?.invariants ?? []);
  base.behaviors = mapBehaviors(sectionMap.get(SECTION_TITLE_MAP.behaviors ?? ""), current?.behaviors ?? []);
  base.constraints = mapConstraints(sectionMap.get(SECTION_TITLE_MAP.constraints ?? ""), current?.constraints ?? []);
  base.acceptance = mapAcceptance(sectionMap.get(SECTION_TITLE_MAP.acceptance ?? ""), current?.acceptance ?? []);
  base.decisions = mapDecisions(sectionMap.get(SECTION_TITLE_MAP.decisions ?? ""), current?.decisions ?? []);
  base.openIssues = mapOpenIssues(sectionMap.get(SECTION_TITLE_MAP.openIssues ?? ""), current?.openIssues ?? []);

  return {
    document: base,
    unsupportedReadableBlocks,
  };
}

function createEmptyDocument(): IntentIrDocument {
  return {
    meta: {
      id: "",
      name: "",
      version: "0.1.0",
      protocolVersion: "0.1.0",
      status: "draft",
      owners: [],
      sources: [],
      extensions: [],
    },
    goals: [],
    domainObjects: [],
    invariants: [],
    behaviors: [],
    constraints: [],
    interfaces: [],
    acceptance: [],
    decisions: [],
    openIssues: [],
  };
}

function cloneDocument(document: IntentIrDocument): IntentIrDocument {
  return structuredClone(document);
}

function mergeMeta(entries: KeyValueEntry[], current?: IntentIrMeta): IntentIrMeta {
  const metadata = toMetadataMap(entries);
  return {
    id: metadata.get("文档标识") ?? current?.id ?? "",
    name: metadata.get("文档名称") ?? current?.name ?? "",
    version: metadata.get("意图版本") ?? current?.version ?? "0.1.0",
    protocolVersion: metadata.get("协议版本") ?? current?.protocolVersion ?? "0.1.0",
    status: normalizeMetaStatus(metadata.get("当前状态")) ?? current?.status ?? "draft",
    owners: splitList(metadata.get("负责人")) ?? current?.owners ?? [],
    createdAt: normalizeDateLike(current?.createdAt),
    updatedAt: normalizeDateLike(current?.updatedAt),
    sources: splitList(metadata.get("输入来源")) ?? current?.sources ?? [],
    extensions: splitList(metadata.get("已启用扩展")) ?? current?.extensions ?? [],
  };
}

function mapGoals(section: ReadableSection | undefined, current: Goal[]): Goal[] {
  if (!section) {
    return current;
  }

  return section.items.map((item) => {
    const base = findMatchingCurrentItem(current, item) as Goal | undefined;
    return mergeWithBase<Goal>(base, {
      ...mapCommonItem(item, "goal"),
      title: item.title,
      priority: normalizePriority(readMetadata(item, "优先级")) ?? base?.priority,
      successCriteria: readListByLabels(item, ["成功标准"], 0),
      verification: readListByLabels(item, ["对应验证"], 1),
    });
  });
}

function mapDomainObjects(
  section: ReadableSection | undefined,
  current: DomainObject[],
  interfaces: InterfaceDefinition[],
): { items: DomainObject[]; unsupportedReadableBlocks: UnsupportedReadableBlock[] } {
  if (!section) {
    return { items: current, unsupportedReadableBlocks: [] };
  }

  const unsupportedReadableBlocks: UnsupportedReadableBlock[] = [];
  const mappedItems = section.items.map((item) => {
    const id = readRequiredId(item);
    const base = findMatchingCurrentItem(current, item);
    const domainObject = mergeWithBase<DomainObject>(base, {
      ...mapCommonItem(item, "domain-object"),
      id,
      name: item.title,
      kind: readMetadata(item, "类型") ?? base?.kind ?? "artifact",
      attributes: parseAttributes(readListByLabels(item, ["关键属性"]), base?.attributes),
      lifecycle: readListByLabels(item, ["生命周期"]),
    });

    for (const block of item.blocks) {
      if (!["关键属性", "生命周期"].includes(block.label) && !(block.kind === "text" && block.label === "说明")) {
        unsupportedReadableBlocks.push(toUnsupportedBlock(id, block));
      }
    }

    return domainObject;
  });

  const agentExecutionItem = section.items.find((item) => readRequiredId(item) === "object.agent-execution-layer");
  if (agentExecutionItem) {
    const derivedAgents = deriveAgentObjects(agentExecutionItem, current, interfaces);
    const mappedIds = new Set(mappedItems.map((item) => item.id));
    for (const derivedAgent of derivedAgents) {
      if (!mappedIds.has(derivedAgent.id)) {
        mappedItems.push(derivedAgent);
      }
    }
  }

  return {
    items: mappedItems,
    unsupportedReadableBlocks,
  };
}

function mapInvariants(section: ReadableSection | undefined, current: Invariant[]): Invariant[] {
  if (!section) {
    return current;
  }

  return section.items.map((item) => {
    const base = findMatchingCurrentItem(current, item);
    return mergeWithBase<Invariant>(base, {
      ...mapCommonItem(item, "invariant"),
      title: item.title,
      severity: readMetadata(item, "严重级别") ?? base?.severity,
      verification: readListByLabels(item, ["对应验证"], 0),
    });
  });
}

function mapBehaviors(section: ReadableSection | undefined, current: Behavior[]): Behavior[] {
  if (!section) {
    return current;
  }

  return section.items.map((item) => {
    const base = findMatchingCurrentItem(current, item);
    return mergeWithBase<Behavior>(base, {
      ...mapCommonItem(item, "behavior"),
      title: item.title,
      trigger: readTextByLabels(item, ["触发条件"]) ?? base?.trigger,
      flow: readListByLabels(item, ["主流程"]),
      failureMode: readListByLabels(item, ["失败语义"]),
      rollback: readListByLabels(item, ["回滚要求"]),
    });
  });
}

function mapConstraints(section: ReadableSection | undefined, current: Constraint[]): Constraint[] {
  if (!section) {
    return current;
  }

  return section.items.map((item) => {
    const base = findMatchingCurrentItem(current, item);
    return mergeWithBase<Constraint>(base, {
      ...mapCommonItem(item, "scope-constraint"),
      description: readPrimaryDescription(item) ?? base?.description,
      priority: normalizePriority(readMetadata(item, "优先级")) ?? base?.priority,
      verification: readListByLabels(item, ["对应验证"]),
      metric: base?.metric,
      threshold: base?.threshold,
    });
  });
}

function mapInterfaces(
  section: ReadableSection | undefined,
  current: InterfaceDefinition[],
): { items: InterfaceDefinition[]; unsupportedReadableBlocks: UnsupportedReadableBlock[] } {
  if (!section) {
    return { items: current, unsupportedReadableBlocks: [] };
  }

  const unsupportedReadableBlocks: UnsupportedReadableBlock[] = [];

  const items = section.items.map((item) => {
    const id = readRequiredId(item);
    const base = findMatchingCurrentItem(current, item);
    const interfaceDefinition = mergeWithBase<InterfaceDefinition>(base, {
      ...mapCommonItem(item, "interface"),
      id,
      name: item.title,
      kind: readMetadata(item, "类型") ?? base?.kind ?? "cli",
      contract: readPrimaryDescription(item) ?? base?.contract,
      inputs: parseNamedEntries(item, "输入", base?.inputs),
      outputs: parseNamedEntries(item, "输出", base?.outputs),
      versioning: readTextByLabels(item, ["版本策略"]) ?? base?.versioning,
      compatibility: readTextByLabels(item, ["兼容性要求"]) ?? base?.compatibility,
    });

    for (const block of item.blocks) {
      if (!["输入", "输出", "版本策略", "兼容性要求", "说明", "输入最少要求", "输出最少要求"].includes(block.label)) {
        unsupportedReadableBlocks.push(toUnsupportedBlock(id, block));
      }
    }

    return interfaceDefinition;
  });

  return { items, unsupportedReadableBlocks };
}

function mapAcceptance(section: ReadableSection | undefined, current: Acceptance[]): Acceptance[] {
  if (!section) {
    return current;
  }

  return section.items.map((item) => {
    const base = findMatchingCurrentItem(current, item);
    return mergeWithBase<Acceptance>(base, {
      ...mapCommonItem(item, "acceptance"),
      title: item.title,
      method: readMetadata(item, "方法") ?? base?.method,
      expectedResult: readTextByLabels(item, ["期望结果"]) ?? base?.expectedResult,
      linkedItems: readListByLabels(item, ["关联条目"]),
    });
  });
}

function mapDecisions(section: ReadableSection | undefined, current: Decision[]): Decision[] {
  if (!section) {
    return current;
  }

  return section.items.map((item) => {
    const base = findMatchingCurrentItem(current, item);
    return mergeWithBase<Decision>(base, {
      ...mapCommonItem(item, "decision"),
      title: item.title,
      context: readTextByLabels(item, ["背景"]) ?? base?.context,
      decision: readTextByLabels(item, ["决策"]) ?? base?.decision,
      tradeoffs: readListByLabels(item, ["权衡"]),
    });
  });
}

function mapOpenIssues(section: ReadableSection | undefined, current: OpenIssue[]): OpenIssue[] {
  if (!section) {
    return current;
  }

  return section.items.map((item) => {
    const base = findMatchingCurrentItem(current, item);
    return mergeWithBase<OpenIssue>(base, {
      ...mapCommonItem(item, "open-issue"),
      title: item.title,
      kind: readMetadata(item, "类型") ?? base?.kind,
      blocking: normalizeBlocking(readMetadata(item, "阻塞性")) ?? base?.blocking,
      owner: readMetadata(item, "负责人") ?? base?.owner,
      neededInput: readListByLabels(item, ["还需要的输入"]),
      recommendation: readListByLabels(item, ["当前建议"]),
    });
  });
}

function deriveAgentObjects(item: ReadableItem, current: DomainObject[], interfaces: InterfaceDefinition[]): DomainObject[] {
  const derived: DomainObject[] = [];
  const roleDescriptions = item.blocks.filter((block): block is Extract<ContentBlock, { kind: "text" }> => block.kind === "text" && block.label === "作用");
  const agentNames = item.blocks
    .filter((block): block is Extract<ContentBlock, { kind: "list" }> => block.kind === "list")
    .flatMap((block) => block.items)
    .map((entry) => entry.replace(/（.*）$/, "").trim())
    .filter((entry) => entry.endsWith("agent"));

  for (let index = 0; index < Math.min(agentNames.length, roleDescriptions.length); index += 1) {
    const agentName = agentNames[index];
    const id = AGENT_ID_MAP[agentName];
    if (!id) {
      continue;
    }

    const base = current.find((entry) => entry.id === id);
    const defaults = AGENT_DEFAULTS[id] ?? {};
    const isOrchestrationAgent = id === "object.orchestration-agent";
    const orchestrationInterface = interfaces.find((entry) => entry.id === "interface.agent-orchestration");
    const attributes = isOrchestrationAgent ? buildOrchestrationAttributes(orchestrationInterface, base?.attributes) : base?.attributes;

    derived.push(
      mergeWithBase<DomainObject>(base, {
        id,
        type: "domain-object",
        name: agentName,
        kind: "agent",
        description: roleDescriptions[index].text,
        status: defaults.status ?? base?.status ?? "draft",
        origin: defaults.origin ?? base?.origin,
        confidence: defaults.confidence ?? base?.confidence,
        maturity: defaults.maturity ?? base?.maturity,
        confirmation: defaults.confirmation ?? base?.confirmation,
        attributes,
      }),
    );
  }

  return derived;
}

function buildOrchestrationAttributes(interfaceDefinition: InterfaceDefinition | undefined, current?: DomainObject["attributes"]): DomainObject["attributes"] {
  if (!interfaceDefinition) {
    return current;
  }

  const optionalNames = new Set(["pendingDiffs", "proposedStatePatch", "blockingIssues"]);
  const inputAttributes = (interfaceDefinition.inputs ?? []).map((entry) => ({
    name: entry.name,
    valueType: entry.type,
    required: !optionalNames.has(entry.name),
  }));
  const outputAttributes = (interfaceDefinition.outputs ?? []).map((entry) => ({
    name: entry.name,
    valueType: entry.type,
    required: !optionalNames.has(entry.name),
  }));

  const merged = [...inputAttributes, ...outputAttributes];
  if (merged.length > 0) {
    return merged;
  }

  return current;
}

function parseAttributes(items: string[] | undefined, current?: DomainObject["attributes"]): DomainObject["attributes"] {
  if (!items || items.length === 0) {
    return current;
  }

  return items.map((entry) => {
    const match = entry.match(/^([^:：]+)[:：]\s*([^，,]+)(?:[，,]\s*(必填|可选))?$/);
    if (!match) {
      return {
        name: entry,
        valueType: "string",
        required: false,
      };
    }

    return {
      name: match[1].trim(),
      valueType: match[2].trim(),
      required: match[3] === "必填",
    };
  });
}

function parseNamedEntries(item: ReadableItem, label: string, current?: InterfaceDefinition["inputs"]): InterfaceDefinition["inputs"] {
  const blockIndices = item.blocks.reduce<number[]>((indices, block, index) => {
    if (block.kind === "list" && block.label === label) {
      indices.push(index);
    }
    return indices;
  }, []);

  if (blockIndices.length === 0) {
    return current;
  }

  const results: NonNullable<InterfaceDefinition["inputs"]> = [];

  for (const blockIndex of blockIndices) {
    const block = item.blocks[blockIndex];
    if (block.kind !== "list") {
      continue;
    }

    for (const entry of block.items) {
      const descriptionBlock = item.blocks[blockIndex + 1];
      const description = descriptionBlock?.kind === "text" && descriptionBlock.label === "说明" ? descriptionBlock.text : undefined;
      const match = entry.match(/^([^:：]+)[:：]\s*([^|｜，,]+?)(?:\s*[|｜]\s*(.+)|[，,]\s*(.+))?$/);
      if (!match) {
        continue;
      }

      const inlineDescription = match[3]?.trim() || match[4]?.trim();

      results.push({
        name: match[1].trim(),
        type: match[2].trim(),
        description: inlineDescription ?? description,
      });
    }
  }

  return results.length > 0 ? results : current;
}

function mapCommonItem(item: ReadableItem, fallbackType: string): IntentIrCommonItem {
  return {
    id: readRequiredId(item),
    type: fallbackType,
    description: readPrimaryDescription(item),
    status: normalizeStatus(readMetadata(item, "当前状态")) ?? "draft",
    origin: normalizeOrigin(readMetadata(item, "来源")),
    confidence: normalizeConfidence(readMetadata(item, "置信度")),
    maturity: normalizeMaturity(readMetadata(item, "成熟度")),
    confirmation: normalizeConfirmation(readMetadata(item, "确认状态")),
  };
}

function readPrimaryDescription(item: ReadableItem): string | undefined {
  return item.paragraphs.find((paragraph) => !paragraph.includes("：")) ?? item.paragraphs[0];
}

function readMetadata(item: ReadableItem, label: string): string | undefined {
  return item.metadata.find((entry) => entry.label === label)?.value;
}

function readRequiredId(item: ReadableItem): string {
  return item.identity.explicitId ?? readMetadata(item, "标识") ?? `auto.${item.identity.stableFingerprint}`;
}

function findMatchingCurrentItem<T extends { id: string; title?: string; name?: string }>(current: T[], item: ReadableItem): T | undefined {
  const explicitId = item.identity.explicitId ?? readMetadata(item, "标识");
  if (explicitId) {
    return current.find((entry) => entry.id === explicitId);
  }

  const generatedId = readRequiredId(item);
  return current.find((entry) => entry.id === generatedId)
    ?? current.find((entry) => entry.id === item.title || entry.title === item.title || entry.name === item.title);
}

function readTextByLabels(item: ReadableItem, labels: string[]): string | undefined {
  for (const label of labels) {
    const block = item.blocks.find((entry) => entry.kind === "text" && entry.label === label);
    if (block && block.kind === "text") {
      return block.text;
    }
  }

  return undefined;
}

function readListByLabels(item: ReadableItem, labels: string[], fallbackIndex?: number): string[] | undefined {
  for (const label of labels) {
    const block = item.blocks.find((entry) => entry.kind === "list" && entry.label === label);
    if (block && block.kind === "list") {
      return block.items;
    }
  }

  if (fallbackIndex === undefined) {
    return undefined;
  }

  const listBlocks = item.blocks.filter((entry): entry is Extract<ContentBlock, { kind: "list" }> => entry.kind === "list");
  return listBlocks[fallbackIndex]?.items;
}

function toMetadataMap(entries: KeyValueEntry[]): Map<string, string> {
  return new Map(entries.map((entry) => [entry.label, entry.value]));
}

function splitList(value?: string): string[] | undefined {
  if (!value) {
    return undefined;
  }

  return value
    .split(/[、,，]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function normalizeMetaStatus(value?: string): string | undefined {
  return value ? META_STATUS_MAP[value] ?? value : undefined;
}

function normalizeStatus(value?: string): string | undefined {
  return value ? STATUS_MAP[value] ?? value : undefined;
}

function normalizeOrigin(value?: string): string | undefined {
  return value ? ORIGIN_MAP[value] ?? value : undefined;
}

function normalizeMaturity(value?: string): string | undefined {
  return value ? MATURITY_MAP[value] ?? value : undefined;
}

function normalizeConfirmation(value?: string): string | undefined {
  return value ? CONFIRMATION_MAP[value] ?? value : undefined;
}

function normalizePriority(value?: string): string | undefined {
  return value ? value.toLowerCase() : undefined;
}

function normalizeConfidence(value?: string): number | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeBlocking(value?: string): boolean | undefined {
  return value ? BLOCKING_MAP[value] : undefined;
}

function mergeWithBase<T extends { id: string }>(base: T | undefined, next: T): T {
  return {
    ...(base ?? {}),
    ...pruneUndefined(next),
  };
}

function pruneUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => pruneUndefined(entry)) as T;
  }

  if (value && typeof value === "object") {
    const next = Object.entries(value as Record<string, unknown>).reduce<Record<string, unknown>>((result, [key, entryValue]) => {
      if (entryValue === undefined) {
        return result;
      }

      result[key] = pruneUndefined(entryValue);
      return result;
    }, {});
    return next as T;
  }

  return value;
}

function normalizeDateLike(value: unknown): string | undefined {
  if (!value) {
    return undefined;
  }

  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  if (typeof value === "string") {
    return value.includes("T") ? value.slice(0, 10) : value;
  }

  return undefined;
}

function serializeDocument(document: IntentIrDocument): IntentIrDocument {
  const next = cloneDocument(document);
  next.meta.createdAt = normalizeDateLike(next.meta.createdAt);
  next.meta.updatedAt = normalizeDateLike(next.meta.updatedAt);
  return pruneUndefined(next);
}

function diffItemFields(section: SectionKey, current: IntentIrCommonItem, proposed: IntentIrCommonItem): IntentIrFieldChange[] {
  const currentRecord = current as unknown as Record<string, unknown>;
  const proposedRecord = proposed as unknown as Record<string, unknown>;
  const currentEntries = Object.entries(current) as Array<[string, unknown]>;
  const proposedKeys = new Set(Object.keys(proposed));
  const visited = new Set<string>();
  const changes: IntentIrFieldChange[] = [];

  for (const [key, currentValue] of currentEntries) {
    visited.add(key);
    const proposedValue = proposedRecord[key];
    if (areEqual(currentValue, proposedValue)) {
      continue;
    }

    changes.push(makeFieldChange(section, buildIntentFieldReference(section, current.id, key), currentValue, proposedValue));
  }

  for (const key of proposedKeys) {
    if (visited.has(key)) {
      continue;
    }

    changes.push(makeFieldChange(section, buildIntentFieldReference(section, proposed.id, key), undefined, proposedRecord[key]));
  }

  return changes;
}

function makeCreateDiff(section: SectionKey, item: IntentIrCommonItem): IntentIrItemDiff {
  const change = makeFieldChange(section, buildIntentItemReference(section, item.id), undefined, item, "新增条目");
  return {
    section,
    itemId: item.id,
    action: "create",
    risk: change.risk,
    requiresConfirmation: change.requiresConfirmation,
    changes: [change],
  };
}

function makeFieldChange(
  section: SectionKey,
  path: string,
  currentValue: unknown,
  proposedValue: unknown,
  explicitReason?: string,
): IntentIrFieldChange {
  const risk = classifyRisk(section, currentValue === undefined ? "create" : proposedValue === undefined ? "delete" : "update", path);
  return {
    path,
    currentValue,
    proposedValue,
    risk,
    reason: explicitReason ?? describeFieldChange(path),
    requiresConfirmation: risk !== "low",
  };
}

function describeFieldChange(path: string): string {
  const fieldName = path.split(".").pop();
  if (!fieldName) {
    return `字段 ${path} 发生变化`;
  }

  return FIELD_CHANGE_LABELS[fieldName]
    ? `${FIELD_CHANGE_LABELS[fieldName]}发生变化`
    : `字段 ${path} 发生变化`;
}

function classifyRisk(section: SectionKey, action: "create" | "update" | "delete", path: string): DiffRiskLevel {
  if (action !== "update") {
    return HIGH_RISK_SECTIONS.has(section) || section === "domainObjects" ? "high" : MEDIUM_RISK_SECTIONS.has(section) ? "medium" : "low";
  }

  if (HIGH_RISK_SECTIONS.has(section) || HIGH_RISK_PATH_HINTS.some((hint) => path.includes(hint))) {
    return "high";
  }

  if (MEDIUM_RISK_SECTIONS.has(section) || path.endsWith("status") || path.endsWith("description")) {
    return "medium";
  }

  return "low";
}

function summarizeRisk(section: SectionKey, action: IntentIrItemDiff["action"], changes: IntentIrFieldChange[]): { risk: DiffRiskLevel; requiresConfirmation: boolean } {
  const levels = changes.map((change) => change.risk);
  const risk = levels.includes("high") ? "high" : levels.includes("medium") ? "medium" : classifyRisk(section, action, section);
  return {
    risk,
    requiresConfirmation: risk !== "low",
  };
}

function areEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function buildDiffReport(items: IntentIrItemDiff[]): IntentIrDiffReport {
  return {
    summary: {
      created: items.filter((item) => item.action === "create").length,
      updated: items.filter((item) => item.action === "update").length,
      deleted: items.filter((item) => item.action === "delete").length,
      highRisk: items.filter((item) => item.risk === "high").length,
      confirmationRequired: items.filter((item) => item.requiresConfirmation).length,
    },
    items,
  };
}

function buildProposal(item: IntentIrItemDiff, index: number, document: IntentIrDocument): IntentIrProposal {
  const itemReference = buildIntentItemReference(item.section as SectionKey, item.itemId);
  const itemLabel = resolveIntentItemDisplayName(document, item.section as SectionKey, item.itemId);
  return {
    proposalId: `proposal.${index + 1}.${item.itemId}`,
    itemId: item.itemId,
    section: item.section,
    rationale: itemLabel === itemReference
      ? `${itemReference} 包含${formatRiskLabel(item.risk)}风险变更，需要人工确认后再写入结构层正式状态。`
      : `${itemLabel}（${itemReference}）包含${formatRiskLabel(item.risk)}风险变更，需要人工确认后再写入结构层正式状态。`,
    risk: item.risk,
    requiresConfirmation: item.requiresConfirmation,
  };
}

function formatRiskLabel(risk: DiffRiskLevel): string {
  switch (risk) {
    case "high":
      return "高";
    case "medium":
      return "中";
    default:
      return "低";
  }
}

function applySelectedChanges(
  current: IntentIrDocument | undefined,
  proposed: IntentIrDocument,
  diffReport: IntentIrDiffReport,
  predicate: (item: IntentIrItemDiff) => boolean,
): IntentIrDocument {
  const next = cloneDocument(current ?? createEmptyDocument());

  for (const section of SECTION_KEYS) {
    const proposedMap = new Map(proposed[section].map((item) => [item.id, item]));
    const currentItems = next[section];
    const selectedDiffs = diffReport.items.filter((item) => item.section === section && predicate(item));

    const updatedItems = currentItems
      .filter((item) => !selectedDiffs.some((diff) => diff.action === "delete" && diff.itemId === item.id))
      .map((item) => proposedMap.get(item.id) ?? item);

    const createdItems = selectedDiffs
      .filter((item) => item.action === "create")
      .map((item) => proposedMap.get(item.itemId))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const nextSection = next as unknown as Record<SectionKey, Array<{ id: string }>>;
    nextSection[section] = [...updatedItems, ...createdItems];
  }

  next.meta = proposed.meta;
  return next;
}

function filterDiffReport(diffReport: IntentIrDiffReport, predicate: (item: IntentIrItemDiff) => boolean): IntentIrDiffReport {
  return buildDiffReport(diffReport.items.filter(predicate));
}

function toUnsupportedBlock(itemId: string, block: ContentBlock): UnsupportedReadableBlock {
  return {
    itemId,
    label: block.label,
    itemCount: block.kind === "list" ? block.items.length : undefined,
    textPreview: block.kind === "text" ? block.text.slice(0, 120) : undefined,
  };
}

function renderReadableIntentDocument(document: IntentIrDocument, title?: string): string {
  const documentTitle = title ?? document.meta.name ?? document.meta.id ?? "Intent IR 可读导出";
  const lines: string[] = [
    `# ${documentTitle}`,
    "",
    "## 文档信息",
    "",
    `- 文档标识: ${document.meta.id}`,
    `- 文档名称: ${document.meta.name}`,
    `- 意图版本: ${document.meta.version}`,
    `- 协议版本: ${document.meta.protocolVersion}`,
    `- 当前状态: ${document.meta.status}`,
  ];

  if ((document.meta.owners ?? []).length > 0) {
    lines.push(`- 负责人: ${document.meta.owners.join("、")}`);
  }
  if ((document.meta.sources ?? []).length > 0) {
    lines.push(`- 输入来源: ${(document.meta.sources ?? []).join("、")}`);
  }
  if ((document.meta.extensions ?? []).length > 0) {
    lines.push(`- 已启用扩展: ${(document.meta.extensions ?? []).join("、")}`);
  }

  const sections: Array<{ title: string; items: IntentIrCommonItem[]; render: (item: IntentIrCommonItem) => string[] }> = [
    { title: SECTION_TITLE_MAP.goals ?? "项目目标", items: document.goals, render: (item) => renderGoal(item as Goal) },
    { title: SECTION_TITLE_MAP.domainObjects ?? "系统分层", items: document.domainObjects, render: (item) => renderDomainObject(item as DomainObject) },
    { title: SECTION_TITLE_MAP.invariants ?? "关键不变量", items: document.invariants, render: (item) => renderInvariant(item as Invariant) },
    { title: SECTION_TITLE_MAP.behaviors ?? "关键行为", items: document.behaviors, render: (item) => renderBehavior(item as Behavior) },
    { title: SECTION_TITLE_MAP.constraints ?? "工程约束", items: document.constraints, render: (item) => renderConstraint(item as Constraint) },
    { title: SECTION_TITLE_MAP.interfaces ?? "外部接口", items: document.interfaces, render: (item) => renderInterface(item as InterfaceDefinition) },
    { title: SECTION_TITLE_MAP.acceptance ?? "验收标准", items: document.acceptance, render: (item) => renderAcceptance(item as Acceptance) },
    { title: SECTION_TITLE_MAP.decisions ?? "关键决策", items: document.decisions, render: (item) => renderDecision(item as Decision) },
    { title: SECTION_TITLE_MAP.openIssues ?? "待确认问题", items: document.openIssues, render: (item) => renderOpenIssue(item as OpenIssue) },
  ];

  for (const section of sections) {
    lines.push("", `## ${section.title}`, "");
    for (const item of section.items) {
      lines.push(...section.render(item), "");
    }
  }

  return lines.join("\n").trimEnd();
}

function renderCommonItem(item: IntentIrCommonItem, title: string): string[] {
  const lines = [`### ${title}`, "", `- 标识: ${item.id}`, `- 当前状态: ${item.status}`];

  if (item.origin) {
    lines.push(`- 来源: ${item.origin}`);
  }
  if (item.confidence !== undefined) {
    lines.push(`- 置信度: ${item.confidence}`);
  }
  if (item.maturity) {
    lines.push(`- 成熟度: ${item.maturity}`);
  }
  if (item.confirmation) {
    lines.push(`- 确认状态: ${item.confirmation}`);
  }
  if (item.description) {
    lines.push("", item.description);
  }

  return lines;
}

function renderGoal(item: Goal): string[] {
  const lines = renderCommonItem(item, item.title ?? item.id);
  if (item.priority) {
    lines.splice(4, 0, `- 优先级: ${item.priority}`);
  }
  appendList(lines, "成功标准", item.successCriteria);
  appendList(lines, "对应验证", item.verification);
  return lines;
}

function renderDomainObject(item: DomainObject): string[] {
  const lines = renderCommonItem(item, item.name ?? item.id);
  lines.splice(4, 0, `- 类型: ${item.kind}`);
  appendNamedEntries(lines, "关键属性", item.attributes?.map((entry) => formatAttributeEntry(entry)));
  appendList(lines, "生命周期", item.lifecycle);
  return lines;
}

function renderInvariant(item: Invariant): string[] {
  const lines = renderCommonItem(item, item.title ?? item.id);
  if (item.severity) {
    lines.splice(4, 0, `- 严重级别: ${item.severity}`);
  }
  appendList(lines, "对应验证", item.verification);
  return lines;
}

function renderBehavior(item: Behavior): string[] {
  const lines = renderCommonItem(item, item.title ?? item.id);
  appendText(lines, "触发条件", item.trigger);
  appendList(lines, "主流程", item.flow);
  appendList(lines, "失败语义", item.failureMode);
  appendList(lines, "回滚要求", item.rollback);
  return lines;
}

function renderConstraint(item: Constraint): string[] {
  const lines = renderCommonItem(item, item.title ?? item.id);
  if (item.priority) {
    lines.splice(4, 0, `- 优先级: ${item.priority}`);
  }
  appendList(lines, "对应验证", item.verification);
  if (item.metric) {
    appendText(lines, "指标", item.metric);
  }
  if (item.threshold) {
    appendText(lines, "阈值", item.threshold);
  }
  return lines;
}

function renderInterface(item: InterfaceDefinition): string[] {
  const lines = renderCommonItem(item, item.name ?? item.id);
  lines.splice(4, 0, `- 类型: ${item.kind}`);
  appendNamedEntries(lines, "输入", item.inputs?.map((entry) => formatNamedEntry(entry.name, entry.type ?? entry.valueType ?? "string", entry.description)));
  appendNamedEntries(lines, "输出", item.outputs?.map((entry) => formatNamedEntry(entry.name, entry.type ?? entry.valueType ?? "string", entry.description)));
  appendText(lines, "版本策略", item.versioning);
  appendText(lines, "兼容性要求", item.compatibility);
  return lines;
}

function renderAcceptance(item: Acceptance): string[] {
  const lines = renderCommonItem(item, item.title ?? item.id);
  if (item.method) {
    lines.splice(4, 0, `- 方法: ${item.method}`);
  }
  appendText(lines, "期望结果", item.expectedResult);
  appendList(lines, "关联条目", item.linkedItems);
  return lines;
}

function renderDecision(item: Decision): string[] {
  const lines = renderCommonItem(item, item.title ?? item.id);
  appendText(lines, "背景", item.context);
  appendText(lines, "决策", item.decision);
  appendList(lines, "权衡", item.tradeoffs);
  return lines;
}

function renderOpenIssue(item: OpenIssue): string[] {
  const lines = renderCommonItem(item, item.title ?? item.id);
  if (item.kind) {
    lines.splice(4, 0, `- 类型: ${item.kind}`);
  }
  if (item.blocking !== undefined) {
    lines.splice(5, 0, `- 阻塞性: ${item.blocking}`);
  }
  if (item.owner) {
    lines.splice(6, 0, `- 负责人: ${item.owner}`);
  }
  appendList(lines, "还需要的输入", item.neededInput);
  appendList(lines, "当前建议", item.recommendation);
  return lines;
}

function appendText(lines: string[], label: string, value: string | undefined): void {
  if (!value) {
    return;
  }

  lines.push("", `${label}:`, "", value);
}

function appendList(lines: string[], label: string, values: string[] | undefined): void {
  if (!values || values.length === 0) {
    return;
  }

  lines.push("", `${label}:`, "", ...values.map((value, index) => `${index + 1}. ${value}`));
}

function appendNamedEntries(lines: string[], label: string, values: string[] | undefined): void {
  appendList(lines, label, values);
}

function formatNamedEntry(name: string, type: string, description?: string): string {
  return description ? `${name}: ${type} | ${description}` : `${name}: ${type}`;
}

function formatAttributeEntry(entry: NonNullable<DomainObject["attributes"]>[number]): string {
  if ((entry.valueType === undefined || entry.valueType === "string") && entry.required !== true) {
    return entry.name;
  }

  const valueType = entry.valueType ?? entry.type ?? "string";
  const required = entry.required ? "，必填" : "，可选";
  return `${entry.name}: ${valueType}${required}`;
}