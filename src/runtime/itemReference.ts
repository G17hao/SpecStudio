import { IntentIrDocument } from "../ir/model";

export type IntentItemSectionKey = Exclude<keyof IntentIrDocument, "meta">;

const SECTION_ID_PREFIXES: Record<IntentItemSectionKey, string[]> = {
  goals: ["goal."],
  domainObjects: ["object.", "domain-object."],
  invariants: ["invariant."],
  behaviors: ["behavior."],
  constraints: ["constraint."],
  interfaces: ["interface."],
  acceptance: ["acceptance."],
  decisions: ["decision."],
  openIssues: ["issue.", "open-issue."],
};

export function buildIntentItemReference(section: IntentItemSectionKey, itemId: string): string {
  const normalizedItemId = itemId.trim();
  if (normalizedItemId.length === 0) {
    return section;
  }

  if (
    normalizedItemId.startsWith(`${section}.`)
    || SECTION_ID_PREFIXES[section].some((prefix) => normalizedItemId.startsWith(prefix))
  ) {
    return normalizedItemId;
  }

  return `${section}.${normalizedItemId}`;
}

export function buildIntentFieldReference(
  section: IntentItemSectionKey,
  itemId: string,
  fieldName?: string,
): string {
  const itemReference = buildIntentItemReference(section, itemId);
  return fieldName ? `${itemReference}.${fieldName}` : itemReference;
}

export function resolveIntentItemDisplayName(
  document: IntentIrDocument | undefined,
  section: IntentItemSectionKey,
  itemId: string,
): string {
  const matched = document?.[section].find((item) => item.id === itemId);
  return matched?.title ?? matched?.name ?? buildIntentItemReference(section, itemId);
}