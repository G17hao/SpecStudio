import { createHash } from "node:crypto";
import {
  ReadableDocument,
  ReadableIdentityHint,
  ReadableItem,
  ReadableReferenceHint,
  ReadableSection,
  KeyValueEntry,
  ContentBlock,
  ReadableSemanticHints,
} from "../types";

interface HeadingRange {
  heading: string;
  title: string;
  start: number;
  end: number;
}

export function parseReadableDocument(markdown: string, sourcePath?: string): ReadableDocument {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const title = findDocumentTitle(lines);
  const sectionRanges = collectHeadingRanges(lines, /^##\s+/, 2);

  const documentInfoSection = sectionRanges.find((section) => section.title === "文档信息");
  const documentInfo = documentInfoSection
    ? parseMetadataLines(lines.slice(documentInfoSection.start + 1, documentInfoSection.end))
    : [];

  const sections = sectionRanges
    .filter((section) => section.title !== "文档信息")
    .map((section) => parseSection(section, lines));

  return {
    sourcePath,
    title,
    documentInfo,
    sections,
    identity: buildIdentityHint([title, documentInfo.map((entry) => `${entry.label}:${entry.value}`).join("|")], readMetadataValue(documentInfo, "文档标识"), title),
  };
}

function findDocumentTitle(lines: string[]): string {
  const line = lines.find((entry) => entry.trim().startsWith("# "));
  return line ? line.trim().replace(/^#\s+/, "") : "Untitled";
}

function collectHeadingRanges(lines: string[], pattern: RegExp, level: number): HeadingRange[] {
  const matches: Array<{ index: number; raw: string; title: string }> = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!pattern.test(line)) {
      continue;
    }

    const heading = line.replace(new RegExp(`^#{${level}}\\s+`), "");
    matches.push({
      index,
      raw: heading,
      title: stripOrderedPrefix(heading),
    });
  }

  return matches.map((match, index) => ({
    heading: match.raw,
    title: match.title,
    start: match.index,
    end: index + 1 < matches.length ? matches[index + 1].index : lines.length,
  }));
}

function parseSection(section: HeadingRange, lines: string[]): ReadableSection {
  const content = lines.slice(section.start + 1, section.end);
  const itemRanges = collectHeadingRanges(content, /^###\s+/, 3);
  const sectionLead = itemRanges.length > 0 ? content.slice(0, itemRanges[0].start) : content;
  const parsedLead = parseContentBlock(sectionLead);

  const items = itemRanges.map((range) => {
    const itemContent = content.slice(range.start + 1, range.end);
    const parsed = parseContentBlock(itemContent);

    return {
      heading: range.heading,
      title: range.title,
      metadata: parsed.metadata,
      paragraphs: parsed.paragraphs,
      blocks: parsed.blocks,
      identity: buildIdentityHint(
        [section.title, range.title, parsed.metadata.map((entry) => `${entry.label}:${entry.value}`).join("|"), parsed.blocks.map((block) => block.label).join("|")],
        readMetadataValue(parsed.metadata, "标识"),
        `${section.title}-${range.title}`,
      ),
      semanticHints: buildSemanticHints(parsed.metadata, parsed.paragraphs, parsed.blocks),
    } satisfies ReadableItem;
  });

  return {
    heading: section.heading,
    title: section.title,
    metadata: parsedLead.metadata,
    paragraphs: parsedLead.paragraphs,
    blocks: parsedLead.blocks,
    items,
    identity: buildIdentityHint(
      [section.title, parsedLead.metadata.map((entry) => `${entry.label}:${entry.value}`).join("|"), parsedLead.blocks.map((block) => block.label).join("|")],
      readMetadataValue(parsedLead.metadata, "标识"),
      section.title,
    ),
    semanticHints: buildSemanticHints(parsedLead.metadata, parsedLead.paragraphs, parsedLead.blocks),
  };
}

function parseContentBlock(lines: string[]): { metadata: KeyValueEntry[]; paragraphs: string[]; blocks: ContentBlock[] } {
  const metadata: KeyValueEntry[] = [];
  const paragraphs: string[] = [];
  const blocks: ContentBlock[] = [];

  let metadataOpen = true;
  let pendingLabel: string | null = null;
  let paragraphBuffer: string[] = [];
  let currentTextLabel: string | null = null;
  let currentTextParts: string[] = [];
  let currentListLabel: string | null = null;
  let currentListItems: string[] = [];
  let lastListLabel: string | null = null;

  const flushParagraphBuffer = () => {
    if (paragraphBuffer.length === 0) {
      return;
    }

    paragraphs.push(paragraphBuffer.join(" "));
    paragraphBuffer = [];
  };

  const flushTextBlock = () => {
    if (!currentTextLabel || currentTextParts.length === 0) {
      currentTextLabel = null;
      currentTextParts = [];
      return;
    }

    blocks.push({
      kind: "text",
      label: currentTextLabel,
      text: currentTextParts.join(" "),
    });
    currentTextLabel = null;
    currentTextParts = [];
  };

  const flushListBlock = () => {
    if (!currentListLabel || currentListItems.length === 0) {
      currentListLabel = null;
      currentListItems = [];
      return;
    }

    blocks.push({
      kind: "list",
      label: currentListLabel,
      items: [...currentListItems],
    });
    lastListLabel = currentListLabel;
    currentListLabel = null;
    currentListItems = [];
  };

  const flushAll = () => {
    flushParagraphBuffer();
    flushTextBlock();
    flushListBlock();
    pendingLabel = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (line.length === 0) {
      if (pendingLabel && paragraphBuffer.length === 0 && !currentTextLabel && !currentListLabel) {
        continue;
      }

      flushAll();
      lastListLabel = null;
      continue;
    }

    const metadataMatch = line.match(/^-\s*([^：:]+)[：:]\s*(.+)$/);
    if (metadataOpen && metadataMatch) {
      metadata.push({
        label: metadataMatch[1].trim(),
        value: metadataMatch[2].trim(),
      });
      continue;
    }

    metadataOpen = false;

    const inlineLabeledTextMatch = line.match(/^([^0-9#\-][^：:]*?)[：:]\s*(.+)$/);
    if (inlineLabeledTextMatch) {
      flushParagraphBuffer();
      flushTextBlock();
      flushListBlock();
      blocks.push({
        kind: "text",
        label: inlineLabeledTextMatch[1].trim(),
        text: inlineLabeledTextMatch[2].trim(),
      });
      pendingLabel = null;
      continue;
    }

    const labelMatch = line.match(/^([^0-9#\-][^：:]*?)[：:]$/);
    if (labelMatch) {
      flushParagraphBuffer();
      flushTextBlock();
      flushListBlock();
      pendingLabel = labelMatch[1].trim();
      continue;
    }

    const listMatch = line.match(/^\d+\.\s+(.+)$/);
    if (listMatch) {
      flushParagraphBuffer();
      flushTextBlock();
      const listLabel: string = pendingLabel ?? currentListLabel ?? lastListLabel ?? "list";
      if (currentListLabel && currentListLabel !== listLabel) {
        flushListBlock();
      }
      currentListLabel = listLabel;
      currentListItems.push(listMatch[1].trim());
      pendingLabel = null;
      continue;
    }

    if (pendingLabel) {
      flushParagraphBuffer();
      flushListBlock();
      currentTextLabel = pendingLabel;
      currentTextParts.push(line);
      pendingLabel = null;
      continue;
    }

    if (currentTextLabel) {
      currentTextParts.push(line);
      continue;
    }

    paragraphBuffer.push(line);
  }

  flushAll();

  return { metadata, paragraphs, blocks };
}

function parseMetadataLines(lines: string[]): KeyValueEntry[] {
  const entries: KeyValueEntry[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const match = line.match(/^-\s*([^：:]+)[：:]\s*(.+)$/);
    if (!match) {
      continue;
    }

    entries.push({
      label: match[1].trim(),
      value: match[2].trim(),
    });
  }

  return entries;
}

function stripOrderedPrefix(value: string): string {
  return value.replace(/^\d+\.\s*/, "").trim();
}

function buildIdentityHint(parts: string[], explicitId: string | undefined, fallbackAnchorSource: string): ReadableIdentityHint {
  const normalizedParts = parts.map((part) => normalizeWhitespace(part)).filter(Boolean);
  return {
    explicitId,
    anchor: toAnchor(explicitId ?? fallbackAnchorSource),
    stableFingerprint: createHash("sha1").update(normalizedParts.join("|"), "utf8").digest("hex").slice(0, 12),
  };
}

function buildSemanticHints(
  metadata: KeyValueEntry[],
  paragraphs: string[],
  blocks: ContentBlock[],
): ReadableSemanticHints {
  const fieldLabels = Array.from(new Set([
    ...metadata.map((entry) => entry.label),
    ...blocks.map((block) => block.label),
  ])).filter(Boolean);

  const references = blocks
    .map((block) => {
      const sourceValues = block.kind === "list" ? block.items : [block.text];
      const extracted = extractReferenceIds(sourceValues.join("\n"));
      if (extracted.length === 0) {
        return undefined;
      }
      return {
        label: block.label,
        references: extracted,
      } satisfies ReadableReferenceHint;
    })
    .filter((entry): entry is ReadableReferenceHint => Boolean(entry));

  if (references.length === 0) {
    const fallback = extractReferenceIds([
      ...paragraphs,
      ...metadata.map((entry) => entry.value),
    ].join("\n"));
    if (fallback.length > 0) {
      references.push({
        label: "inline",
        references: fallback,
      });
    }
  }

  return {
    fieldLabels,
    references,
  };
}

function readMetadataValue(entries: KeyValueEntry[], label: string): string | undefined {
  return entries.find((entry) => entry.label === label)?.value;
}

function extractReferenceIds(value: string): string[] {
  const matches = value.match(/\b[a-z]+(?:\.[a-z0-9-]+)+\b/gi) ?? [];
  return Array.from(new Set(matches.map((entry) => entry.trim())));
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function toAnchor(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{Letter}\p{Number}\-_.]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "item";
}
