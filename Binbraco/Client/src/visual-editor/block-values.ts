import type { FieldValue } from "@bgunnarsson/binbraco-client";
import { UmbId } from "@umbraco-cms/backoffice/id";

/** A Single Block holds one block, so the page's toolbar has nothing to move, copy or add beside it. */
const SINGLE_LAYOUT_ALIAS = "Umbraco.SingleBlock";

type BlockData = { key: string; contentTypeKey?: string; values?: Array<{ alias: string; value?: unknown }> };
type LayoutArea = { key: string; items: Array<LayoutEntry> };
type LayoutEntry = { contentKey: string; settingsKey?: string | null; areas?: Array<LayoutArea> };

/** The value of a Block List, Block Grid or Single Block: a grid's blocks in areas are in its layout entries' areas. */
export type BlockValue = {
  layout: Record<string, Array<LayoutEntry> | undefined>;
  contentData: Array<BlockData>;
  settingsData?: Array<BlockData>;
  expose?: Array<{ contentKey: string }>;
};

export type DocumentValue = { alias: string; value?: unknown };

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

/** A rich text's blocks have no layout entries the page can act on, so only the block editors count. */
function isBlockValue(value: unknown): value is BlockValue {
  const candidate = value as Partial<BlockValue> | null | undefined;
  return Array.isArray(candidate?.contentData) && typeof candidate?.layout === "object" && candidate.layout !== null
    && Object.values(candidate.layout).some(Array.isArray);
}

function replaceAt<T>(items: ReadonlyArray<T>, index: number, item: T) {
  return items.map((existing, at) => (at === index ? item : existing));
}

/** Changes the entry list holding a block, wherever it sits in the layout, or gives undefined if none does. */
function changeEntries(
  entries: Array<LayoutEntry>,
  blockKey: string,
  change: (entries: Array<LayoutEntry>, index: number) => Array<LayoutEntry>,
): Array<LayoutEntry> | undefined {
  const index = entries.findIndex((entry) => entry.contentKey === blockKey);
  if (index !== -1) {
    return change(entries, index);
  }

  for (const [entryIndex, entry] of entries.entries()) {
    for (const [areaIndex, area] of (entry.areas ?? []).entries()) {
      const items = changeEntries(area.items, blockKey, change);
      if (items) {
        const areas = replaceAt(entry.areas!, areaIndex, { ...area, items });
        return replaceAt(entries, entryIndex, { ...entry, areas });
      }
    }
  }

  return undefined;
}

function changeLayout(value: BlockValue, blockKey: string, change: (entries: Array<LayoutEntry>, index: number) => Array<LayoutEntry>) {
  for (const [alias, entries] of Object.entries(value.layout)) {
    const changed = entries && changeEntries(entries, blockKey, change);
    if (changed) {
      return { ...value, layout: { ...value.layout, [alias]: changed } };
    }
  }

  return undefined;
}

function findEntry(value: BlockValue, blockKey: string) {
  let found: LayoutEntry | undefined;
  changeLayout(value, blockKey, (entries, index) => {
    found = entries[index];
    return entries;
  });
  return found;
}

/** Every block key in an entry and the areas under it. */
function entryKeys(entry: LayoutEntry): Array<string> {
  return [entry.contentKey, ...(entry.areas ?? []).flatMap((area) => area.items.flatMap(entryKeys))];
}

function entrySettingsKeys(entry: LayoutEntry): Array<string> {
  return [
    ...(entry.settingsKey ? [entry.settingsKey] : []),
    ...(entry.areas ?? []).flatMap((area) => area.items.flatMap(entrySettingsKeys)),
  ];
}

/**
 * Changes the block value that holds a block, which may be the document's property or one in a
 * field of another block, and gives back the property's value with the change in place.
 */
function changeOwner(value: BlockValue, blockKey: string, change: (owner: BlockValue) => BlockValue): BlockValue | undefined {
  if (value.contentData.some((data) => data.key === blockKey)) {
    return change(value);
  }

  for (const [dataIndex, data] of value.contentData.entries()) {
    for (const [fieldIndex, field] of (data.values ?? []).entries()) {
      const changed = isBlockValue(field.value) ? changeOwner(field.value, blockKey, change) : undefined;
      if (changed) {
        const values = replaceAt(data.values!, fieldIndex, { ...field, value: changed });
        return { ...value, contentData: replaceAt(value.contentData, dataIndex, { ...data, values }) };
      }
    }
  }

  return undefined;
}

function ownerOf(value: BlockValue, blockKey: string) {
  let owner: BlockValue | undefined;
  changeOwner(value, blockKey, (found) => (owner = found));
  return owner;
}

/** Finds the document property holding a block, at any depth. */
export function findBlock(values: ReadonlyArray<DocumentValue>, blockKey: string) {
  for (const { alias, value } of values) {
    if (isBlockValue(value) && ownerOf(value, blockKey)) {
      return { alias, value };
    }
  }

  return undefined;
}

export function blockProperty(values: ReadonlyArray<DocumentValue>, blockKey: string) {
  return findBlock(values, blockKey)?.alias;
}

/** A block's content data, at any depth. */
export function blockData(value: BlockValue, blockKey: string) {
  return ownerOf(value, blockKey)?.contentData.find((data) => data.key === blockKey);
}

/**
 * The blocks to open, outermost first, to reach a block in the form: each one's editor holds the
 * next in one of its fields. A grid's blocks in areas show in the form with their parent, so they
 * are not in the chain.
 */
export function blockChain(value: BlockValue, blockKey: string): Array<{ blockKey: string; field?: string }> | undefined {
  if (value.contentData.some((data) => data.key === blockKey)) {
    return [{ blockKey }];
  }

  for (const data of value.contentData) {
    for (const field of data.values ?? []) {
      const inner = isBlockValue(field.value) ? blockChain(field.value, blockKey) : undefined;
      if (inner) {
        return [{ blockKey: data.key, field: field.alias }, ...inner];
      }
    }
  }

  return undefined;
}

export function moveBlock(value: BlockValue, blockKey: string, offset: number): BlockValue {
  return changeOwner(value, blockKey, (owner) => changeLayout(owner, blockKey, (entries, from) => {
    const to = from + offset;
    if (to < 0 || to >= entries.length) {
      return entries;
    }

    const moved = [...entries];
    moved.splice(to, 0, ...moved.splice(from, 1));
    return moved;
  }) ?? owner) ?? value;
}

/** Moves a block beside another in the same list. A target anywhere else leaves the value as it was. */
export function moveBlockTo(value: BlockValue, blockKey: string, targetKey: string, position: "before" | "after"): BlockValue {
  return changeOwner(value, blockKey, (owner) => changeLayout(owner, blockKey, (entries, from) => {
    const rest = entries.filter((_, index) => index !== from);
    const target = rest.findIndex((entry) => entry.contentKey === targetKey);
    if (target === -1) {
      return entries;
    }

    const to = position === "before" ? target : target + 1;
    return [...rest.slice(0, to), entries[from], ...rest.slice(to)];
  }) ?? owner) ?? value;
}

/** Removes a block with its settings and exposure, and with the blocks in its areas. */
export function removeBlock(value: BlockValue, blockKey: string): BlockValue {
  return changeOwner(value, blockKey, (owner) => {
    const entry = findEntry(owner, blockKey);
    if (!entry) {
      return owner;
    }

    const keys = new Set(entryKeys(entry));
    const settingsKeys = new Set(entrySettingsKeys(entry));
    return {
      ...changeLayout(owner, blockKey, (entries) => entries.filter((item) => item !== entry))!,
      contentData: owner.contentData.filter((data) => !keys.has(data.key)),
      settingsData: owner.settingsData?.filter((data) => !settingsKeys.has(data.key)),
      expose: owner.expose?.filter((item) => !keys.has(item.contentKey)),
    };
  }) ?? value;
}

/**
 * Copies entries and everything they hold under new keys: the blocks in their areas, their
 * settings and exposure, and the blocks in their fields, so no key appears twice in the document.
 */
function copyEntries(value: BlockValue, entries: Array<LayoutEntry>) {
  const keys = new Map<string, string>();
  const renew = (key: string) => {
    const fresh = UmbId.new();
    keys.set(key, fresh);
    return fresh;
  };
  const copyEntry = (entry: LayoutEntry): LayoutEntry => ({
    ...entry,
    contentKey: renew(entry.contentKey),
    ...(entry.settingsKey ? { settingsKey: renew(entry.settingsKey) } : {}),
    ...(entry.areas ? { areas: entry.areas.map((area) => ({ ...area, items: area.items.map(copyEntry) })) } : {}),
  });
  const copyData = (data: BlockData): BlockData => ({
    ...data,
    key: keys.get(data.key)!,
    ...(data.values ? { values: data.values.map((field) => (isBlockValue(field.value) ? { ...field, value: renewKeys(field.value) } : field)) } : {}),
  });

  const copied = entries.map(copyEntry);
  return {
    entries: copied,
    contentData: value.contentData.filter((data) => keys.has(data.key)).map(copyData),
    settingsData: value.settingsData?.filter((data) => keys.has(data.key)).map(copyData),
    expose: value.expose?.filter((item) => keys.has(item.contentKey)).map((item) => ({ ...item, contentKey: keys.get(item.contentKey)! })),
  };
}

function renewKeys(value: BlockValue): BlockValue {
  const layout: BlockValue["layout"] = {};
  let copied: BlockValue = { ...value, contentData: [], settingsData: value.settingsData && [], expose: value.expose && [] };
  for (const [alias, entries] of Object.entries(value.layout)) {
    const copy = entries && copyEntries(value, entries);
    layout[alias] = copy?.entries;
    if (copy) {
      copied = {
        ...copied,
        contentData: [...copied.contentData, ...copy.contentData],
        settingsData: copied.settingsData && [...copied.settingsData, ...(copy.settingsData ?? [])],
        expose: copied.expose && [...copied.expose, ...(copy.expose ?? [])],
      };
    }
  }

  return { ...copied, layout };
}

/** Copies a block, and whatever it holds, under new keys, directly after the original. */
export function duplicateBlock(value: BlockValue, blockKey: string): BlockValue {
  return changeOwner(value, blockKey, (owner) => {
    const entry = findEntry(owner, blockKey);
    if (!entry) {
      return owner;
    }

    const copy = copyEntries(owner, [entry]);
    return {
      ...changeLayout(owner, blockKey, (entries, index) => [...entries.slice(0, index + 1), ...copy.entries, ...entries.slice(index + 1)])!,
      contentData: [...owner.contentData, ...copy.contentData],
      settingsData: owner.settingsData && [...owner.settingsData, ...(copy.settingsData ?? [])],
      expose: owner.expose && [...copy.expose!, ...owner.expose],
    };
  }) ?? value;
}

export function blockField(value: BlockValue, blockKey: string, alias: string) {
  return blockData(value, blockKey)?.values?.find((item) => item.alias === alias)?.value;
}

export function setBlockField(value: BlockValue, blockKey: string, alias: string, fieldValue: unknown): BlockValue {
  return changeOwner(value, blockKey, (owner) => ({
    ...owner,
    contentData: owner.contentData.map((data) =>
      data.key === blockKey
        ? { ...data, values: data.values?.map((item) => (item.alias === alias ? { ...item, value: fieldValue } : item)) }
        : data,
    ),
  })) ?? value;
}

function blockFieldValues(value: BlockValue, pick: (value: unknown) => string | undefined): Array<FieldValue> {
  return value.contentData.flatMap((block) => (block.values ?? []).flatMap((field) => {
    const picked = pick(field.value);
    if (picked !== undefined) {
      return [{ blockKey: block.key, alias: field.alias, value: picked }];
    }

    return isBlockValue(field.value) ? blockFieldValues(field.value, pick) : [];
  }));
}

/** The values a pick accepts, on the document and in its blocks at any depth. */
export function fieldValues(values: ReadonlyArray<DocumentValue>, pick: (value: unknown) => string | undefined) {
  return values.flatMap(({ alias, value }): Array<FieldValue> => {
    const picked = pick(value);
    if (picked !== undefined) {
      return [{ alias, value: picked }];
    }

    return isBlockValue(value) ? blockFieldValues(value, pick) : [];
  });
}

export function plainText(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function movableKeys(value: BlockValue): Array<string> {
  const listed = Object.entries(value.layout).flatMap(([alias, entries]) =>
    alias === SINGLE_LAYOUT_ALIAS ? [] : (entries ?? []).flatMap(entryKeys),
  );
  const nested = value.contentData.flatMap((data) => (data.values ?? []).flatMap((field) => (isBlockValue(field.value) ? movableKeys(field.value) : [])));
  return [...listed, ...nested];
}

/** The blocks the page's toolbar can act on, at any depth. */
export function blockKeys(values: ReadonlyArray<DocumentValue>) {
  return values.flatMap(({ value }) => (isBlockValue(value) ? movableKeys(value) : []));
}
