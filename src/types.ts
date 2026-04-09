export interface KeyValueEntry {
  label: string;
  value: string;
}

export interface ReadableIdentityHint {
  explicitId?: string;
  anchor: string;
  stableFingerprint: string;
}

export interface ReadableReferenceHint {
  label: string;
  references: string[];
}

export interface ReadableSemanticHints {
  fieldLabels: string[];
  references: ReadableReferenceHint[];
}

export interface TextBlock {
  kind: "text";
  label: string;
  text: string;
}

export interface ListBlock {
  kind: "list";
  label: string;
  items: string[];
}

export type ContentBlock = TextBlock | ListBlock;

export interface ReadableItem {
  heading: string;
  title: string;
  metadata: KeyValueEntry[];
  paragraphs: string[];
  blocks: ContentBlock[];
  identity: ReadableIdentityHint;
  semanticHints: ReadableSemanticHints;
}

export interface ReadableSection {
  heading: string;
  title: string;
  metadata: KeyValueEntry[];
  paragraphs: string[];
  blocks: ContentBlock[];
  items: ReadableItem[];
  identity: ReadableIdentityHint;
  semanticHints: ReadableSemanticHints;
}

export interface ReadableDocument {
  sourcePath?: string;
  title: string;
  documentInfo: KeyValueEntry[];
  sections: ReadableSection[];
  identity: ReadableIdentityHint;
}
