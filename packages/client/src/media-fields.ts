import { BLOCK_ATTRIBUTE, FIELD_ATTRIBUTE, MEDIA_ATTRIBUTE } from "./attributes.js";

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
