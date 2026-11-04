import { DICTIONARY_ATTRIBUTE, DICTIONARY_FROM_ATTRIBUTE } from "./attributes.js";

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

/**
 * A template's own `bb-dictionary` wins. Text in a field is marked too, such as a button's label in
 * its link, and a click there asks which of the two it means.
 */
function mark(element: Element | null, key: string | undefined, fromAttribute = false) {
  if (element && key && !UNMARKED.has(element.localName) && !element.hasAttribute(DICTIONARY_ATTRIBUTE)) {
    element.setAttribute(DICTIONARY_ATTRIBUTE, key);
    if (fromAttribute) {
      element.setAttribute(DICTIONARY_FROM_ATTRIBUTE, "");
    }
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
    mark(element, key, true);
  }
}
