export type AppLocale = "en" | "zh-CN";

export interface I18nRuntime {
  locale: AppLocale;
  htmlLang: AppLocale;
  text<T>(choices: { en: T; zh: T }): T;
  yesNo(value: boolean): string;
  listJoin(values: string[]): string;
  draftStage(stage: string): string;
  submissionMode(mode: string): string;
  submissionStatus(status: string): string;
  deliveryStatus(status: string): string;
  deliveryRoute(route: string): string;
  diffAction(action: string): string;
  priority(priority: string): string;
  risk(risk: string): string;
  recordStatus(status: string): string;
  routeHint(route: string | undefined): string | undefined;
  unknown: string;
  notAvailable: string;
}

export function createI18n(preferredLocale?: string): I18nRuntime {
  const locale = resolvePreferredLocale(preferredLocale);
  const isChinese = locale === "zh-CN";
  const text = <T>(choices: { en: T; zh: T }): T => (isChinese ? choices.zh : choices.en);

  return {
    locale,
    htmlLang: locale,
    text,
    yesNo(value: boolean): string {
      return value ? text({ en: "Yes", zh: "是" }) : text({ en: "No", zh: "否" });
    },
    listJoin(values: string[]): string {
      return values.join(text({ en: "; ", zh: "；" }));
    },
    draftStage(stage: string): string {
      switch (stage) {
        case "sketch":
          return text({ en: "Sketch", zh: "草图" });
        case "outline":
          return text({ en: "Outline", zh: "提纲" });
        case "draft":
          return text({ en: "Draft", zh: "草稿" });
        case "review":
          return text({ en: "Review", zh: "评审" });
        case "final":
          return text({ en: "Final", zh: "定稿" });
        default:
          return stage;
      }
    },
    submissionMode(mode: string): string {
      switch (mode) {
        case "generate":
          return text({ en: "Generate", zh: "生成模式" });
        case "review":
          return text({ en: "Review", zh: "审查模式" });
        default:
          return mode;
      }
    },
    submissionStatus(status: string): string {
      switch (status) {
        case "ready":
          return text({ en: "Ready", zh: "可提交" });
        case "clarifying":
          return text({ en: "Clarifying", zh: "待澄清" });
        case "blocked":
          return text({ en: "Blocked", zh: "已阻塞" });
        case "generating":
          return text({ en: "Generating", zh: "生成中" });
        case "evaluating":
          return text({ en: "Evaluating", zh: "评估中" });
        default:
          return status;
      }
    },
    deliveryStatus(status: string): string {
      switch (status) {
        case "success":
          return text({ en: "Ready for delivery", zh: "可交付" });
        case "proposal-required":
          return text({ en: "Review required", zh: "待确认" });
        case "blocked":
          return text({ en: "Blocked", zh: "已阻塞" });
        case "failed":
          return text({ en: "Failed", zh: "执行失败" });
        default:
          return status;
      }
    },
    deliveryRoute(route: string): string {
      switch (route) {
        case "requirements-workbench":
          return text({ en: "Requirements Workbench", zh: "需求工作台" });
        case "decision-panel":
          return text({ en: "Decision Panel", zh: "决策面板" });
        case "implementation":
          return text({ en: "Implementation Feedback Loop", zh: "实现反馈链路" });
        case "git-ops":
          return text({ en: "Git / PR Delivery", zh: "Git / PR 交付链路" });
        default:
          return route;
      }
    },
    diffAction(action: string): string {
      switch (action) {
        case "create":
          return text({ en: "Create", zh: "新增" });
        case "update":
          return text({ en: "Update", zh: "更新" });
        case "delete":
          return text({ en: "Delete", zh: "删除" });
        default:
          return action;
      }
    },
    priority(priority: string): string {
      switch (priority) {
        case "blocking":
          return text({ en: "Blocking", zh: "阻塞" });
        case "important":
          return text({ en: "Important", zh: "重要" });
        case "optional":
          return text({ en: "Optional", zh: "可选" });
        default:
          return priority;
      }
    },
    risk(risk: string): string {
      switch (risk) {
        case "high":
          return text({ en: "High", zh: "高风险" });
        case "medium":
          return text({ en: "Medium", zh: "中风险" });
        case "low":
          return text({ en: "Low", zh: "低风险" });
        default:
          return risk;
      }
    },
    recordStatus(status: string): string {
      switch (status) {
        case "draft":
          return text({ en: "Draft", zh: "草稿" });
        case "active":
          return text({ en: "Active", zh: "处理中" });
        case "resolved":
          return text({ en: "Resolved", zh: "已处理" });
        case "blocked":
          return text({ en: "Blocked", zh: "已阻塞" });
        case "success":
          return text({ en: "Success", zh: "成功" });
        default:
          return status;
      }
    },
    routeHint(route: string | undefined): string | undefined {
      if (!route) {
        return undefined;
      }

      switch (route) {
        case "route.requirements-workbench":
          return this.deliveryRoute("requirements-workbench");
        case "route.decision-panel":
          return this.deliveryRoute("decision-panel");
        case "route.implementation":
          return this.deliveryRoute("implementation");
        case "route.git-ops":
          return this.deliveryRoute("git-ops");
        default:
          return route;
      }
    },
    unknown: text({ en: "unknown", zh: "未知" }),
    notAvailable: text({ en: "n/a", zh: "不可用" }),
  };
}

export function resolvePreferredLocale(preferredLocale?: string): AppLocale {
  const normalized = normalizeLocale(preferredLocale ?? detectProcessLocale() ?? "en");
  return normalized.startsWith("zh") ? "zh-CN" : "en";
}

function detectProcessLocale(): string | undefined {
  const vscodeLanguage = readVsCodeLocale();
  if (vscodeLanguage) {
    return vscodeLanguage;
  }

  return process.env.LC_ALL
    ?? process.env.LC_MESSAGES
    ?? process.env.LANG
    ?? safeResolvedIntlLocale();
}

function readVsCodeLocale(): string | undefined {
  const raw = process.env.VSCODE_NLS_CONFIG;
  if (!raw) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(raw) as { locale?: string };
    return parsed.locale;
  } catch {
    return undefined;
  }
}

function safeResolvedIntlLocale(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return undefined;
  }
}

function normalizeLocale(candidate: string): string {
  return candidate
    .trim()
    .replaceAll("_", "-")
    .split(".")[0]
    .split("@")[0]
    .toLowerCase();
}