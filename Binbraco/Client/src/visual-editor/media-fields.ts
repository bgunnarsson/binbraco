import type { DocumentValue } from "./block-values.js";

/** A picked media item, found by its key, or an image cropper's or upload field's file, by its path. */
export type MediaReference = { blockKey?: string; alias: string } & ({ mediaKey: string } | { path: string });

type BlockFields = { contentData?: Array<{ key: string; values?: Array<DocumentValue> }> };

/**
 * What a value shows: picked media keys, or the file of an image cropper or upload field. A file
 * not yet saved is still a temporary file the page can't show, so it is not looked for.
 */
function mediaOf(value: unknown): Array<{ mediaKey: string } | { path: string }> {
  if (Array.isArray(value)) {
    return value.flatMap((item: { mediaKey?: unknown } | null) => (typeof item?.mediaKey === "string" ? [{ mediaKey: item.mediaKey }] : []));
  }

  const file = value as { src?: unknown; temporaryFileId?: unknown } | null | undefined;
  return typeof file?.src === "string" && file.src && !file.temporaryFileId ? [{ path: file.src }] : [];
}

/** The media picked in a value's blocks, and in the blocks those hold, at any depth. */
function blockMedia(value: unknown): Array<MediaReference> {
  return ((value as BlockFields | null | undefined)?.contentData ?? []).flatMap((block) =>
    (block.values ?? []).flatMap((field) => [
      ...mediaOf(field.value).map((media) => ({ blockKey: block.key, alias: field.alias, ...media })),
      ...blockMedia(field.value),
    ]),
  );
}

/** The media picked on the document and in its blocks, whichever block editor holds them. */
export function mediaReferences(values: ReadonlyArray<DocumentValue>) {
  return values.flatMap(({ alias, value }): Array<MediaReference> => [
    ...mediaOf(value).map((media) => ({ alias, ...media })),
    ...blockMedia(value),
  ]);
}
