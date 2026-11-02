import { UmbId } from "@umbraco-cms/backoffice/id";

const LAYOUT_ALIAS = "Umbraco.BlockList";

type BlockData = { key: string; values?: Array<{ alias: string; value?: unknown }> };
type LayoutEntry = { contentKey: string; settingsKey?: string | null };

export type BlockListValue = {
  layout: Record<string, Array<LayoutEntry> | undefined>;
  contentData: Array<BlockData>;
  settingsData?: Array<BlockData>;
  expose?: Array<{ contentKey: string }>;
};

export type DocumentValue = { alias: string; value?: unknown };

function isBlockList(value: unknown): value is BlockListValue {
  return Array.isArray((value as BlockListValue | undefined)?.layout?.[LAYOUT_ALIAS]);
}

function layoutOf(value: BlockListValue) {
  return value.layout[LAYOUT_ALIAS]!;
}

function withLayout(value: BlockListValue, layout: Array<LayoutEntry>): BlockListValue {
  return { ...value, layout: { ...value.layout, [LAYOUT_ALIAS]: layout } };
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
