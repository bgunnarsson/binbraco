import type { DocumentValue } from "./block-values.js";

export type MediaReference = { blockKey?: string; alias: string; mediaKey: string };

type BlockFields = { contentData?: Array<{ key: string; values?: Array<DocumentValue> }> };

function mediaKeys(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item: { mediaKey?: unknown } | null) => (typeof item?.mediaKey === "string" ? [item.mediaKey] : []));
}

/** The media picked on the document and in its top-level blocks, whichever block editor holds them. */
export function mediaReferences(values: ReadonlyArray<DocumentValue>) {
  const references: Array<MediaReference> = [];

  for (const { alias, value } of values) {
    references.push(...mediaKeys(value).map((mediaKey) => ({ alias, mediaKey })));

    for (const block of (value as BlockFields | undefined)?.contentData ?? []) {
      for (const field of block.values ?? []) {
        references.push(...mediaKeys(field.value).map((mediaKey) => ({ blockKey: block.key, alias: field.alias, mediaKey })));
      }
    }
  }

  return references;
}
