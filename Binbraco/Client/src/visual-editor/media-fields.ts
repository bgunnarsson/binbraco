import type { DocumentValue } from "./block-values.js";

const FIELD_ATTRIBUTE = "data-binbraco-field";
const BLOCK_ATTRIBUTE = "data-binbraco-block";
const PSEUDO_ELEMENTS = [null, "::before", "::after"];

export const MEDIA_ATTRIBUTE = "data-binbraco-media";

export type MediaReference = { blockKey?: string; alias: string; mediaKey: string };
export type MediaField = { blockKey?: string; alias: string; path: string };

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

/** Everywhere an element can name an image: its attributes, the image it chose, and its applied backgrounds. */
function imageSources(element: Element) {
  const view = element.ownerDocument.defaultView!;
  const backgrounds = PSEUDO_ELEMENTS.map((pseudo) => view.getComputedStyle(element, pseudo).backgroundImage);
  const attributes = [...element.attributes].map((attribute) => attribute.value);

  return [...attributes, (element as HTMLImageElement).currentSrc ?? "", ...backgrounds].join(" ");
}

/** A template's own marker wins, unless it is the field holding the blocks or sits outside this block. */
function isMarked(element: Element, block: Element | null) {
  const field = element.closest(`[${FIELD_ATTRIBUTE}]`);
  return !!field && !field.querySelector(`[${BLOCK_ATTRIBUTE}]`) && (!block || block.contains(field));
}

export function clearMedia(page: Document) {
  for (const element of page.querySelectorAll(`[${MEDIA_ATTRIBUTE}]`)) {
    element.removeAttribute(MEDIA_ATTRIBUTE);
  }
}

/**
 * Finds elements showing a picked image no template marked, such as a background set in a
 * stylesheet. An image used twice in a scope goes to the first field listing it.
 */
export function markMedia(page: Document, fields: ReadonlyArray<MediaField>) {
  clearMedia(page);
  if (fields.length === 0) {
    return;
  }

  for (const element of [page.body, ...page.body.querySelectorAll("*")]) {
    const block = element.closest(`[${BLOCK_ATTRIBUTE}]`);
    if (isMarked(element, block)) {
      continue;
    }

    const blockKey = block?.getAttribute(BLOCK_ATTRIBUTE) ?? undefined;
    const sources = imageSources(element);
    const inScope = (field: MediaField) => field.blockKey === blockKey && sources.includes(field.path);
    const documentField = (field: MediaField) => !field.blockKey && sources.includes(field.path);
    const match = fields.find(inScope) ?? fields.find(documentField);
    if (match) {
      element.setAttribute(MEDIA_ATTRIBUTE, match.alias);
    }
  }
}
