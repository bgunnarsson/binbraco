import type { DocumentValue } from "./block-values.js";

export type MediaReference = { blockKey?: string; alias: string; mediaKey: string };

type BlockFields = { contentData?: Array<{ key: string; values?: Array<DocumentValue> }> };

function mediaKeys(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item: { mediaKey?: unknown } | null) => (typeof item?.mediaKey === "string" ? [item.mediaKey] : []));
}

/** The media picked in a value's blocks, and in the blocks those hold, at any depth. */
function blockMedia(value: unknown): Array<MediaReference> {
  return ((value as BlockFields | null | undefined)?.contentData ?? []).flatMap((block) =>
    (block.values ?? []).flatMap((field) => [
      ...mediaKeys(field.value).map((mediaKey) => ({ blockKey: block.key, alias: field.alias, mediaKey })),
      ...blockMedia(field.value),
    ]),
  );
}

/** The media picked on the document and in its blocks, whichever block editor holds them. */
export function mediaReferences(values: ReadonlyArray<DocumentValue>) {
  return values.flatMap(({ alias, value }): Array<MediaReference> => [
    ...mediaKeys(value).map((mediaKey) => ({ alias, mediaKey })),
    ...blockMedia(value),
  ]);
}
