import { UmbId } from "@umbraco-cms/backoffice/id";

const LAYOUT_ALIAS = "Umbraco.BlockList";

type BlockData = { key: string; contentTypeKey?: string; values?: Array<{ alias: string; value?: unknown }> };
type LayoutEntry = { contentKey: string; settingsKey?: string | null };

export type BlockListValue = {
  layout: Record<string, Array<LayoutEntry> | undefined>;
  contentData: Array<BlockData>;
  settingsData?: Array<BlockData>;
  expose?: Array<{ contentKey: string }>;
};

export type DocumentValue = { alias: string; value?: unknown };

export type TextChange = { blockKey?: string; alias: string; before: string; after: string };

export type RichTextValue = { markup: string; blocks?: unknown };

export function isRichText(value: unknown): value is RichTextValue {
  return typeof (value as RichTextValue | null | undefined)?.markup === "string";
}

/**
 * The markup to edit on the page, if that is safe. An embedded block is an empty tag here, so it
 * would show as nothing and could be deleted unseen; those fields stay in the form.
 */
export function editableMarkup(value: unknown) {
  return isRichText(value) && !value.markup.includes("<umb-rte-block") ? value.markup : undefined;
}

function isBlockList(value: unknown): value is BlockListValue {
  return Array.isArray((value as BlockListValue | undefined)?.layout?.[LAYOUT_ALIAS]);
}

function layoutOf(value: BlockListValue) {
  return value.layout[LAYOUT_ALIAS]!;
}

function withLayout(value: BlockListValue, layout: Array<LayoutEntry>): BlockListValue {
  return { ...value, layout: { ...value.layout, [LAYOUT_ALIAS]: layout } };
}

/** Finds the document property a top-level block of any block editor belongs to. */
export function blockProperty(values: ReadonlyArray<DocumentValue>, blockKey: string) {
  return values.find(({ value }) => (value as Partial<BlockListValue> | null | undefined)?.contentData?.some((data) => data.key === blockKey))?.alias;
}

/** Finds the top-level Block List that holds a block. Nested blocks are not reachable from here. */
export function findBlock(values: ReadonlyArray<DocumentValue>, blockKey: string) {
  for (const { alias, value } of values) {
    if (isBlockList(value)) {
      const index = layoutOf(value).findIndex((entry) => entry.contentKey === blockKey);
      if (index !== -1) {
        return { alias, value, index };
      }
    }
  }

  return undefined;
}

export function moveBlock(value: BlockListValue, blockKey: string, offset: number): BlockListValue {
  const layout = [...layoutOf(value)];
  const from = layout.findIndex((entry) => entry.contentKey === blockKey);
  const to = from + offset;
  if (from === -1 || to < 0 || to >= layout.length) {
    return value;
  }

  layout.splice(to, 0, ...layout.splice(from, 1));
  return withLayout(value, layout);
}

export function removeBlock(value: BlockListValue, blockKey: string): BlockListValue {
  const entry = layoutOf(value).find((item) => item.contentKey === blockKey);
  if (!entry) {
    return value;
  }

  return {
    ...withLayout(value, layoutOf(value).filter((item) => item !== entry)),
    contentData: value.contentData.filter((data) => data.key !== blockKey),
    settingsData: value.settingsData?.filter((data) => data.key !== entry.settingsKey),
    expose: value.expose?.filter((item) => item.contentKey !== blockKey),
  };
}

/** Copies a block and its settings under new keys, directly after the original. */
export function duplicateBlock(value: BlockListValue, blockKey: string): BlockListValue {
  const layout = [...layoutOf(value)];
  const index = layout.findIndex((entry) => entry.contentKey === blockKey);
  const content = value.contentData.find((data) => data.key === blockKey);
  if (index === -1 || !content) {
    return value;
  }

  const entry = layout[index];
  const contentKey = UmbId.new();
  const settings = value.settingsData?.find((data) => data.key === entry.settingsKey);
  const settingsKey = settings ? UmbId.new() : entry.settingsKey;
  layout.splice(index + 1, 0, { ...entry, contentKey, settingsKey });

  return {
    ...withLayout(value, layout),
    contentData: [...value.contentData, { ...content, key: contentKey }],
    settingsData: settings ? [...value.settingsData!, { ...settings, key: settingsKey! }] : value.settingsData,
    expose: value.expose
      ?.filter((item) => item.contentKey === blockKey)
      .map((item) => ({ ...item, contentKey }))
      .concat(value.expose),
  };
}

export function blockField(value: BlockListValue, blockKey: string, alias: string) {
  return value.contentData
    .find((data) => data.key === blockKey)
    ?.values?.find((item) => item.alias === alias)?.value;
}

export function setBlockField(value: BlockListValue, blockKey: string, alias: string, fieldValue: unknown): BlockListValue {
  return {
    ...value,
    contentData: value.contentData.map((data) =>
      data.key === blockKey
        ? { ...data, values: data.values?.map((item) => (item.alias === alias ? { ...item, value: fieldValue } : item)) }
        : data,
    ),
  };
}

/** The plain text values that differ between two snapshots, in blocks as well as on the document. */
export function changedTexts(previous: ReadonlyArray<DocumentValue>, current: ReadonlyArray<DocumentValue>) {
  const changes: Array<TextChange> = [];

  for (const { alias, value } of current) {
    const before = previous.find((item) => item.alias === alias)?.value;
    if (typeof value === "string" && typeof before === "string" && value !== before) {
      changes.push({ alias, before, after: value });
    } else if (isBlockList(value) && isBlockList(before)) {
      for (const block of value.contentData) {
        for (const field of block.values ?? []) {
          const fieldBefore = blockField(before, block.key, field.alias);
          if (typeof field.value === "string" && typeof fieldBefore === "string" && field.value !== fieldBefore) {
            changes.push({ blockKey: block.key, alias: field.alias, before: fieldBefore, after: field.value });
          }
        }
      }
    }
  }

  return changes;
}
