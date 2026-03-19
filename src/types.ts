export interface KeyValueEntry {
  label: string;
  value: string;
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
}

export interface ReadableSection {
  heading: string;
  title: string;
  metadata: KeyValueEntry[];
  paragraphs: string[];
  blocks: ContentBlock[];
  items: ReadableItem[];
}

export interface ReadableDocument {
  sourcePath?: string;
  title: string;
  documentInfo: KeyValueEntry[];
  sections: ReadableSection[];
}
