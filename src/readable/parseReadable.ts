import { ReadableDocument, ReadableItem, ReadableSection, KeyValueEntry, ContentBlock } from "../types";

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
    } satisfies ReadableItem;
  });

  return {
    heading: section.heading,
    title: section.title,
    metadata: parsedLead.metadata,
    paragraphs: parsedLead.paragraphs,
    blocks: parsedLead.blocks,
    items,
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
