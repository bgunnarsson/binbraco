import { BLOCK_ATTRIBUTE, FIELD_ATTRIBUTE } from "./attributes.js";

/**
 * Whether the preview content endpoint stamped this. It stamps `binbraco: true` on the document and
 * on each block's content and settings, so only the draft the editor can open is ever marked, and
 * published data never is.
 */
function isStamped(value: object | null | undefined) {
  return (value as { binbraco?: unknown } | null | undefined)?.binbraco === true;
}

/** Marks an element showing the property `alias` of `owner`, the document or a block's content. */
export function bbField(alias: string, owner: object | null | undefined): { [FIELD_ATTRIBUTE]?: string } {
  return isStamped(owner) ? { [FIELD_ATTRIBUTE]: alias } : {};
}

/** Marks the root element of a block, given the block's `content`. */
export function bbBlock(content: { id: string } | null | undefined): { [BLOCK_ATTRIBUTE]?: string } {
  return content && isStamped(content) ? { [BLOCK_ATTRIBUTE]: content.id } : {};
}
