import { BLOCK_ATTRIBUTE, FIELD_ATTRIBUTE, ID_ATTRIBUTE } from "./attributes.js";
import { identify } from "./element-ids.js";
import type { MediaField } from "./media-fields.js";

const SNIPPET_LENGTH = 60;
const ID_PATTERN = new RegExp(` ${ID_ATTRIBUTE}="[^"]*"`, "g");

export type PageChange = { kind: "added" | "changed" | "moved" | "removed"; label: string; elementId?: string };

/** Ids are left out because only the draft has them, from an earlier check or comparison. */
function normalise(html: string) {
  return html.replace(ID_PATTERN, "").replace(/\s+/g, " ").trim();
}

function snippet(element: Element) {
  const text = normalise(element.textContent ?? "");
  return text.length > SNIPPET_LENGTH ? `${text.slice(0, SNIPPET_LENGTH)}…` : text || "An element with no text";
}

/** A block's markup with the blocks inside it left empty, because each of those is compared on its own. */
function ownMarkup(block: Element) {
  const copy = block.cloneNode(true) as Element;
  for (const inner of copy.querySelectorAll(`[${BLOCK_ATTRIBUTE}]`)) {
    inner.replaceChildren();
  }

  return normalise(copy.outerHTML);
}

function blocksByKey(page: Document) {
  return new Map([...page.querySelectorAll(`[${BLOCK_ATTRIBUTE}]`)].map((block) => [block.getAttribute(BLOCK_ATTRIBUTE)!, block]));
}

/** Fields directly in a scope: a field inside a block belongs to the block, and a field holding blocks is not compared. */
function ownFields(scope: Element, block: Element | null) {
  return [...scope.querySelectorAll(`[${FIELD_ATTRIBUTE}]`)].filter(
    (field) => field.parentElement?.closest(`[${BLOCK_ATTRIBUTE}]`) === block && !field.querySelector(`[${BLOCK_ATTRIBUTE}]`),
  );
}

function compareFields(draftScope: Element, publishedScope: Element, block: Element | null): Array<PageChange> {
  const changes: Array<PageChange> = [];
  const unmatched = ownFields(publishedScope, block === draftScope ? publishedScope : null);

  for (const field of ownFields(draftScope, block)) {
    const alias = field.getAttribute(FIELD_ATTRIBUTE);
    const index = unmatched.findIndex((candidate) => candidate.getAttribute(FIELD_ATTRIBUTE) === alias);
    const counterpart = index === -1 ? undefined : unmatched.splice(index, 1)[0];

    if (!counterpart || normalise(counterpart.outerHTML) !== normalise(field.outerHTML)) {
      changes.push({ kind: "changed", label: snippet(field), elementId: identify(field) });
    }
  }

  return changes;
}

function compareMetadata(draft: Document, published: Document): Array<PageChange> {
  const description = (page: Document) => page.querySelector('meta[name="description"]')?.getAttribute("content") ?? "";
  const changes: Array<PageChange> = [];

  if (draft.title !== published.title) {
    changes.push({ kind: "changed", label: `Page title: ${draft.title}` });
  }
  if (description(draft) !== description(published)) {
    changes.push({ kind: "changed", label: `Meta description: ${description(draft) || "removed"}` });
  }

  return changes;
}

function compareBlocks(draft: Document, published: Document): Array<PageChange> {
  const changes: Array<PageChange> = [];
  const draftBlocks = blocksByKey(draft);
  const publishedBlocks = blocksByKey(published);
  const sharedOrder = (blocks: Map<string, Element>, other: Map<string, Element>) => [...blocks.keys()].filter((key) => other.has(key));
  const publishedOrder = sharedOrder(publishedBlocks, draftBlocks);
  const draftOrder = sharedOrder(draftBlocks, publishedBlocks);

  for (const [key, block] of draftBlocks) {
    const counterpart = publishedBlocks.get(key);
    if (!counterpart) {
      changes.push({ kind: "added", label: snippet(block), elementId: identify(block) });
      continue;
    }

    if (ownMarkup(counterpart) !== ownMarkup(block)) {
      const fields = compareFields(block, counterpart, block);
      changes.push(...(fields.length ? fields : [{ kind: "changed" as const, label: snippet(block), elementId: identify(block) }]));
    }
    if (draftOrder.indexOf(key) !== publishedOrder.indexOf(key)) {
      changes.push({ kind: "moved", label: snippet(block), elementId: identify(block) });
    }
  }

  for (const [key, block] of publishedBlocks) {
    if (!draftBlocks.has(key)) {
      changes.push({ kind: "removed", label: snippet(block) });
    }
  }

  return changes;
}

/** Compares two rendered pages by their markers, so a change is named per block and field. */
export function comparePages(draft: Document, published: Document): Array<PageChange> {
  return [
    ...compareMetadata(draft, published),
    ...compareFields(draft.body, published.body, null),
    ...compareBlocks(draft, published),
  ];
}

/**
 * Images found on the page whose file the published page never names, such as a background swapped
 * in a stylesheet outside any field. One inside an element already listed as changed adds nothing.
 */
export function compareMedia(media: ReadonlyMap<Element, MediaField>, published: Document, changes: ReadonlyArray<PageChange>) {
  const html = published.documentElement.outerHTML;
  const listed = new Set(changes.flatMap(({ elementId }) => (elementId ? [elementId] : [])));
  const added: Array<PageChange> = [];

  for (const [element, field] of media) {
    const inListed = (node: Element | null): boolean =>
      !!node && ((node.hasAttribute(ID_ATTRIBUTE) && listed.has(node.getAttribute(ID_ATTRIBUTE)!)) || inListed(node.parentElement));
    if (html.includes(field.path) || html.includes(encodeURI(field.path)) || inListed(element)) {
      continue;
    }

    const elementId = identify(element);
    listed.add(elementId);
    added.push({ kind: "changed", label: `Image: ${field.alias}`, elementId });
  }

  return added;
}
