import { BLOCK_ATTRIBUTE, DICTIONARY_ATTRIBUTE, FIELD_ATTRIBUTE } from "./attributes.js";

const START = "\u2063";
const DIGITS = ["\u200B", "\u200C", "\u200D", "\u2060"];
const TAG = /\u2063([\u200B\u200C\u200D\u2060]*)\u2064/g;
const UNMARKED = new Set(["script", "style", "title", "head", "html"]);

/** A key from its base-4 digits, four to a byte of UTF-8, most significant first. */
function decode(digits: string) {
  const bytes = new Uint8Array(Math.floor(digits.length / 4));
  for (let index = 0; index < bytes.length; index++) {
    for (let digit = 0; digit < 4; digit++) {
      bytes[index] = bytes[index] * 4 + DIGITS.indexOf(digits[index * 4 + digit]);
    }
  }

  return new TextDecoder().decode(bytes);
}

/** The text without its tags, and the first key they carried. */
function untag(text: string) {
  let key: string | undefined;
  const clean = text.replace(TAG, (_, digits: string) => {
    key ??= decode(digits);
    return "";
  });

  return { clean, key };
}

/** A field's own text is content, so only text outside one, or in a field holding blocks, is a dictionary item's. */
function inField(element: Element) {
  const field = element.closest(`[${FIELD_ATTRIBUTE}]`);
  return !!field && !field.querySelector(`[${BLOCK_ATTRIBUTE}]`);
}

/** A template's own `bb-dictionary` wins. */
function mark(element: Element | null, key: string | undefined) {
  if (element && key && !UNMARKED.has(element.localName) && !element.hasAttribute(DICTIONARY_ATTRIBUTE) && !inField(element)) {
    element.setAttribute(DICTIONARY_ATTRIBUTE, key);
  }
}

/**
 * Finds the dictionary values the server tagged with their keys, takes the tags out, and marks the
 * element showing each, so a click opens that item whatever partial rendered it. Text marks its
 * element before an attribute does, such as a placeholder or an `aria-label`.
 */
export function markDictionaryTags(root: Node) {
  const page = root.ownerDocument ?? (root as Document);
  const attributed: Array<[Element, string | undefined]> = [];
  const walker = page.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);

  for (let node: Node | null = walker.currentNode; node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.nodeValue?.includes(START)) {
        const { clean, key } = untag(node.nodeValue);
        node.nodeValue = clean;
        mark(node.parentElement, key);
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      for (const attribute of (node as Element).attributes) {
        if (attribute.value.includes(START)) {
          const { clean, key } = untag(attribute.value);
          attribute.value = clean;
          attributed.push([node as Element, key]);
        }
      }
    }
  }

  for (const [element, key] of attributed) {
    mark(element, key);
  }
}
