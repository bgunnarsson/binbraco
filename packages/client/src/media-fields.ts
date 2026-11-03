import { BLOCK_ATTRIBUTE, FIELD_ATTRIBUTE, MEDIA_ATTRIBUTE, MEDIA_BLOCK_ATTRIBUTE } from "./attributes.js";

const PSEUDO_ELEMENTS = [null, "::before", "::after"];

export type MediaField = { blockKey?: string; alias: string; path: string };

/**
 * A URL as written and decoded, because an image optimiser's URL carries the media path encoded, as
 * in `/_next/image?url=%2Fmedia%2F…`, while a path with a space in it is matched encoded.
 */
function bothForms(url: string) {
  try {
    return [url, decodeURIComponent(url)];
  } catch {
    return [url];
  }
}

/** Everywhere an element can name an image: its attributes, the image it chose, and its applied backgrounds. */
function imageSources(element: Element) {
  const view = element.ownerDocument.defaultView!;
  const backgrounds = PSEUDO_ELEMENTS.map((pseudo) => view.getComputedStyle(element, pseudo).backgroundImage);
  const attributes = [...element.attributes].flatMap((attribute) => bothForms(attribute.value));
  const chosen = bothForms((element as HTMLImageElement).currentSrc ?? "");

  return [...attributes, ...chosen, ...backgrounds].join(" ");
}

/** A template's own marker wins, unless it is the field holding the blocks or sits outside this block. */
function isMarked(element: Element, block: Element | null) {
  const field = element.closest(`[${FIELD_ATTRIBUTE}]`);
  return !!field && !field.querySelector(`[${BLOCK_ATTRIBUTE}]`) && (!block || block.contains(field));
}

export function clearMedia(page: Document) {
  for (const element of page.querySelectorAll(`[${MEDIA_ATTRIBUTE}]`)) {
    element.removeAttribute(MEDIA_ATTRIBUTE);
    element.removeAttribute(MEDIA_BLOCK_ATTRIBUTE);
  }
}

const fieldId = (field: MediaField) => `${field.blockKey ?? ""}/${field.alias}`;

/**
 * The fields an element may be showing: those of its own block, then the document's. An element no
 * block marker holds may show a block's image, when only one block has it.
 */
function candidates(fields: ReadonlyArray<MediaField>, blockKey: string | undefined, shows: (field: MediaField) => boolean) {
  const own = fields.filter((field) => field.blockKey === blockKey && shows(field));
  const onDocument = fields.filter((field) => !field.blockKey && shows(field));
  const inBlocks = fields.filter((field) => field.blockKey && shows(field));
  if (own.length > 0) {
    return own;
  }
  if (onDocument.length > 0) {
    return onDocument;
  }

  return new Set(inBlocks.map((field) => field.blockKey)).size === 1 ? inBlocks : [];
}

/**
 * Finds elements showing a picked image no template marked, such as a background set in a
 * stylesheet. Where two fields in a scope hold one image, the places it shows go to them in page
 * order, and an element inside one already found for that image, such as a lightbox link's image,
 * is the same place. Returns each element found with the field it shows.
 */
export function markMedia(page: Document, fields: ReadonlyArray<MediaField>) {
  clearMedia(page);
  const placed = new Map<Element, MediaField>();
  if (fields.length === 0) {
    return placed;
  }

  const shown = new Map<string, number>();

  for (const element of [page.body, ...page.body.querySelectorAll("*")]) {
    const block = element.closest(`[${BLOCK_ATTRIBUTE}]`);
    if (element.localName === "source" || isMarked(element, block)) {
      continue;
    }

    const blockKey = block?.getAttribute(BLOCK_ATTRIBUTE) ?? undefined;
    const sources = imageSources(element);
    const shows = (field: MediaField) => sources.includes(field.path);

    let match: MediaField | undefined;
    for (let ancestor = element.parentElement; ancestor && !match; ancestor = ancestor.parentElement) {
      const outer = placed.get(ancestor);
      match = outer && shows(outer) ? outer : undefined;
    }

    if (!match) {
      const pool = candidates(fields, blockKey, shows);
      const key = pool.map(fieldId).join(" ");
      const index = shown.get(key) ?? 0;
      shown.set(key, index + 1);
      match = pool[Math.min(index, pool.length - 1)];
    }

    if (match) {
      placed.set(element, match);
      element.setAttribute(MEDIA_ATTRIBUTE, match.alias);
      if (match.blockKey && match.blockKey !== blockKey) {
        element.setAttribute(MEDIA_BLOCK_ATTRIBUTE, match.blockKey);
      }
    }
  }

  return placed;
}
