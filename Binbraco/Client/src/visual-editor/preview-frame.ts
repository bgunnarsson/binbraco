import { Idiomorph } from "idiomorph";
import type { TextChange } from "./block-values.js";
import { MEDIA_ATTRIBUTE } from "./media-fields.js";
import type { PageChange } from "./page-changes.js";

const FIELD_ATTRIBUTE = "data-binbraco-field";
const BLOCK_ATTRIBUTE = "data-binbraco-block";
const DICTIONARY_ATTRIBUTE = "data-binbraco-dictionary";
const CHANGE_ATTRIBUTE = "data-binbraco-change";
const TOOLBAR_ATTRIBUTE = "data-binbraco-toolbar";
const OUTLINE_ATTRIBUTE = "data-binbraco-outline";
const ADD_ATTRIBUTE = "data-binbraco-add";
const BLOCK_TOOLS = `[${TOOLBAR_ATTRIBUTE}], [${ADD_ATTRIBUTE}]`;
const TOOLBAR_GAP = 8;

export type FrameTarget = { blockKey?: string; alias?: string };
export type BlockAction = "up" | "down" | "duplicate" | "add-above" | "add-below" | "remove";

export type FrameHandlers = {
  onSelect(target: FrameTarget): void;
  onDictionary(key: string): void;
  /** The stored text of a target, if it can be edited on the page. */
  storedText(target: FrameTarget): string | undefined;
  /** The stored markup of a rich text target, if it can be edited on the page. */
  storedMarkup(target: FrameTarget): string | undefined;
  onRichText(target: FrameTarget, element: HTMLElement, markup: string): void;
  /** A click on the page outside whatever is being edited. */
  onOutsideClick(): void;
  onTextInput(target: FrameTarget, text: string): void;
  onTextEditEnd(): void;
  canEditBlock(blockKey: string): boolean;
  onBlockAction(action: BlockAction, blockKey: string): void;
  onUndo(): void;
  onRedo(): void;
  onResize(): void;
};

const BLOCK_BUTTONS: Array<{ action: BlockAction; label: string; icon: string }> = [
  { action: "up", label: "Move up", icon: "↑" },
  { action: "down", label: "Move down", icon: "↓" },
  { action: "duplicate", label: "Duplicate", icon: "⧉" },
  { action: "remove", label: "Delete", icon: "×" },
];

const FRAME_STYLES = `
  [${FIELD_ATTRIBUTE}], [${BLOCK_ATTRIBUTE}], [${MEDIA_ATTRIBUTE}], [${DICTIONARY_ATTRIBUTE}] { cursor: pointer; }
  [${BLOCK_ATTRIBUTE}]:hover { outline: 2px dashed #3544b1; outline-offset: -2px; }
  [${BLOCK_ATTRIBUTE}] [${FIELD_ATTRIBUTE}]:hover,
  :not([${BLOCK_ATTRIBUTE}]) > [${FIELD_ATTRIBUTE}]:not(:has([${BLOCK_ATTRIBUTE}])):hover {
    outline: 2px solid #3544b1;
    outline-offset: 2px;
  }
  [${MEDIA_ATTRIBUTE}]:hover { outline: 2px solid #3544b1; outline-offset: -2px; }
  [${DICTIONARY_ATTRIBUTE}]:hover { outline: 2px dashed #c98a00; outline-offset: 2px; }
  .tiptap { white-space: pre-wrap; }
  [contenteditable] { cursor: text; outline: 2px solid #3544b1 !important; outline-offset: 2px; }
  [${CHANGE_ATTRIBUTE}] { outline-offset: 2px; }
  [${CHANGE_ATTRIBUTE}="added"] { outline: 2px solid #1b8a4b; }
  [${CHANGE_ATTRIBUTE}="changed"] { outline: 2px solid #c98a00; }
  [${CHANGE_ATTRIBUTE}="moved"] { outline: 2px dashed #7a3fb5; }
  [${OUTLINE_ATTRIBUTE}] {
    position: fixed;
    z-index: 2147483646;
    display: none;
    box-sizing: border-box;
    border: 2px dashed #3544b1;
    pointer-events: none;
  }
  [${TOOLBAR_ATTRIBUTE}] {
    position: fixed;
    z-index: 2147483647;
    display: none;
    flex-direction: column;
    transform: translateX(-100%);
    background: #3544b1;
    border-radius: 4px;
    box-shadow: 0 1px 4px rgb(0 0 0 / 30%);
  }
  [${TOOLBAR_ATTRIBUTE}] button {
    position: relative;
    width: 30px;
    height: 30px;
    padding: 0;
    color: #fff;
    font: 16px/1 system-ui, sans-serif;
    background: none;
    border: 0;
    cursor: pointer;
  }
  [${ADD_ATTRIBUTE}] {
    position: fixed;
    z-index: 2147483647;
    display: none;
    width: 26px;
    height: 26px;
    padding: 0;
    color: #fff;
    font: 18px/1 system-ui, sans-serif;
    background: #3544b1;
    border: 0;
    border-radius: 50%;
    box-shadow: 0 1px 4px rgb(0 0 0 / 30%);
    transform: translate(-50%, -50%);
    cursor: pointer;
  }
  [${ADD_ATTRIBUTE}]:hover, [${ADD_ATTRIBUTE}]:focus-visible { background: #1b264f; }
  [${TOOLBAR_ATTRIBUTE}] button:hover, [${TOOLBAR_ATTRIBUTE}] button:focus-visible { background: rgb(255 255 255 / 25%); }
  [${ADD_ATTRIBUTE}]:hover::after, [${ADD_ATTRIBUTE}]:focus-visible::after,
  [${TOOLBAR_ATTRIBUTE}] button:hover::after, [${TOOLBAR_ATTRIBUTE}] button:focus-visible::after {
    content: attr(data-tooltip);
    position: absolute;
    top: 50%;
    right: calc(100% + 6px);
    padding: 4px 8px;
    color: #fff;
    font: 13px/1.3 system-ui, sans-serif;
    white-space: nowrap;
    background: #1b264f;
    border-radius: 4px;
    transform: translateY(-50%);
    pointer-events: none;
  }
`;

/**
 * Lives beside the body, because each refresh morphs the body to match the server's page. The outline
 * is its own element for the same reason, and because the toolbar being outside the block ends the
 * block's own hover. Both are fixed and follow the block on every scroll, because a page may scroll
 * inside an element rather than the window.
 */
function createToolbar(page: Document, handlers: FrameHandlers) {
  const toolbar = page.createElement("div");
  toolbar.setAttribute(TOOLBAR_ATTRIBUTE, "");
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Block");
  const outline = page.createElement("div");
  outline.setAttribute(OUTLINE_ATTRIBUTE, "");
  let block: Element | undefined;
  let blockKey: string | undefined;

  const createButton = (action: BlockAction, label: string, icon: string) => {
    const button = page.createElement("button");
    button.type = "button";
    button.textContent = icon;
    button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => {
      if (blockKey) {
        handlers.onBlockAction(action, blockKey);
      }
      hide();
    });
    return button;
  };

  const addAbove = createButton("add-above", "Add a block above", "+");
  const addBelow = createButton("add-below", "Add a block below", "+");
  addAbove.setAttribute(ADD_ATTRIBUTE, "");
  addBelow.setAttribute(ADD_ATTRIBUTE, "");

  const hide = () => {
    block = undefined;
    toolbar.style.display = "none";
    outline.style.display = "none";
    addAbove.style.display = "none";
    addBelow.style.display = "none";
  };

  const place = () => {
    if (!block) {
      return;
    }

    if (!block.isConnected) {
      hide();
      return;
    }

    const bounds = block.getBoundingClientRect();
    outline.style.left = `${bounds.left}px`;
    outline.style.top = `${bounds.top}px`;
    outline.style.width = `${bounds.width}px`;
    outline.style.height = `${bounds.height}px`;
    outline.style.display = "block";
    toolbar.style.left = `${bounds.right - 8}px`;
    toolbar.style.top = `${Math.max(bounds.top, 0) + 8}px`;
    // A column whatever room the block leaves: a fixed box shrinks to the space right of its left edge.
    toolbar.style.display = "flex";

    const center = bounds.left + bounds.width / 2;
    addAbove.style.left = `${center}px`;
    addAbove.style.top = `${bounds.top}px`;
    addAbove.style.display = "block";
    addBelow.style.left = `${center}px`;
    addBelow.style.top = `${bounds.bottom}px`;
    addBelow.style.display = "block";
  };

  for (const { action, label, icon } of BLOCK_BUTTONS) {
    toolbar.append(createButton(action, label, icon));
  }
  page.documentElement.append(outline, addAbove, addBelow, toolbar);

  page.addEventListener("mouseover", (event) => {
    const element = event.target as Element;
    if (element.closest(BLOCK_TOOLS)) {
      return;
    }

    const hovered = element.closest(`[${BLOCK_ATTRIBUTE}]`);
    blockKey = hovered?.getAttribute(BLOCK_ATTRIBUTE) ?? undefined;
    if (!hovered || !blockKey || !handlers.canEditBlock(blockKey)) {
      hide();
      return;
    }

    block = hovered;
    place();
  });

  page.addEventListener("scroll", place, { capture: true, passive: true });
  page.defaultView!.addEventListener("resize", place);
}

function editInPlace(element: HTMLElement, stored: string, target: FrameTarget, handlers: FrameHandlers) {
  const original = element.textContent ?? "";
  if (original !== stored) {
    element.textContent = stored;
  }

  const onInput = () => handlers.onTextInput(target, element.textContent ?? "");
  const onKeydown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      element.textContent = stored;
      onInput();
      element.blur();
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      element.blur();
    }
  };

  element.addEventListener("input", onInput);
  element.addEventListener("keydown", onKeydown);
  element.addEventListener(
    "blur",
    () => {
      element.removeAttribute("contenteditable");
      element.removeEventListener("input", onInput);
      element.removeEventListener("keydown", onKeydown);
      handlers.onTextEditEnd();
    },
    { once: true },
  );

  element.setAttribute("contenteditable", "plaintext-only");
  element.focus();
}

/** Prepares a freshly loaded document: field hints, block controls, and clicks that select instead of navigate. */
export function connectFrame(frame: HTMLIFrameElement, handlers: FrameHandlers) {
  const frameDocument = frame.contentDocument;
  if (!frameDocument) {
    return;
  }

  const style = frameDocument.createElement("style");
  style.textContent = FRAME_STYLES;
  frameDocument.head.append(style);
  createToolbar(frameDocument, handlers);

  frameDocument.addEventListener(
    "click",
    (event) => {
      const element = event.target as HTMLElement;
      if (element.closest(`${BLOCK_TOOLS}, [contenteditable]`)) {
        return;
      }

      const dictionaryKey = element.closest(`[${DICTIONARY_ATTRIBUTE}]`)?.getAttribute(DICTIONARY_ATTRIBUTE);
      const target = findTarget(element);
      handlers.onOutsideClick();

      // Nothing here to edit, so the page's own menus and dropdowns get the click. Only leaving the page is stopped.
      if (!dictionaryKey && !target.blockKey && !target.alias) {
        if (element.closest("a[href], form button, input[type=submit], input[type=image]")) {
          event.preventDefault();
        }
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      if (dictionaryKey) {
        handlers.onDictionary(dictionaryKey);
        return;
      }

      const stored = handlers.storedText(target);
      const markup = handlers.storedMarkup(target);
      const field = element.closest<HTMLElement>(`[${FIELD_ATTRIBUTE}]`);
      if (stored !== undefined && field?.textContent?.trim() === stored.trim()) {
        editInPlace(field, stored, target, handlers);
      } else if (markup !== undefined && field) {
        handlers.onRichText(target, field, markup);
      } else {
        handlers.onSelect(target);
      }
    },
    { capture: true },
  );

  frameDocument.defaultView?.addEventListener("resize", () => handlers.onResize());

  frameDocument.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) {
        handlers.onRedo();
      } else {
        handlers.onUndo();
      }
    }
  });
}

/** A field inside a block belongs to that block; the property holding the blocks does not. */
function findTarget(element: Element): FrameTarget {
  const block = element.closest(`[${BLOCK_ATTRIBUTE}]`);
  const field = element.closest(`[${FIELD_ATTRIBUTE}], [${MEDIA_ATTRIBUTE}]`);
  const alias = field?.getAttribute(FIELD_ATTRIBUTE) ?? field?.getAttribute(MEDIA_ATTRIBUTE) ?? undefined;

  return {
    blockKey: block?.getAttribute(BLOCK_ATTRIBUTE) ?? undefined,
    alias: (block ? block.contains(field) : true) ? alias : undefined,
  };
}

/**
 * Morphs the rendered page into the frame, which keeps scroll position and avoids a reload flash.
 * It waits while text is being edited, because a morph takes focus from it.
 */
export async function refreshFrame(frame: HTMLIFrameElement, url: string, signal: AbortSignal) {
  const html = await fetchPage(url, signal);
  const page = frame.contentDocument;
  if (page?.body && !page.querySelector("[contenteditable]")) {
    page.dispatchEvent(new CustomEvent("binbraco:before-render"));
    Idiomorph.morph(page.body, html.body, { morphStyle: "innerHTML" });
    page.title = html.title;
    page.dispatchEvent(new CustomEvent("binbraco:rendered"));
  }
}

/** Shows a typed value straight away, where the page shows it as stored, ahead of the next render. */
export function patchText(page: Document, changes: Array<TextChange>) {
  for (const { blockKey, alias, before, after } of changes) {
    const scope = blockKey ? `[${BLOCK_ATTRIBUTE}="${blockKey}"] ` : "";
    for (const element of page.querySelectorAll(`${scope}[${FIELD_ATTRIBUTE}="${alias}"]`)) {
      const inScope = blockKey || !element.closest(`[${BLOCK_ATTRIBUTE}]`);
      if (inScope && !element.children.length && !element.hasAttribute("contenteditable") && element.textContent?.trim() === before.trim()) {
        element.textContent = after;
      }
    }
  }
}

export async function fetchPage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Preview request failed with ${response.status}`);
  }

  return new DOMParser().parseFromString(await response.text(), "text/html");
}

export function markChanges(page: Document, changes: Array<PageChange>) {
  clearChanges(page);
  for (const { kind, element } of changes) {
    element?.setAttribute(CHANGE_ATTRIBUTE, kind);
  }
}

export function clearChanges(page: Document) {
  for (const element of page.querySelectorAll(`[${CHANGE_ATTRIBUTE}]`)) {
    element.removeAttribute(CHANGE_ATTRIBUTE);
  }
}

type Box = { top: number; bottom: number; left: number; right: number };

/**
 * Where a toolbar outside the frame goes to sit above something in it, or below when there is no room
 * above. `target` is relative to the frame, as an element in it reports; the result shares `frame`'s origin.
 */
export function placeToolbar(target: Box, frame: Box, toolbar: { width: number; height: number }) {
  const above = frame.top + target.top - toolbar.height - TOOLBAR_GAP;
  const below = frame.top + target.bottom + TOOLBAR_GAP;
  const lowest = frame.bottom - toolbar.height - TOOLBAR_GAP;
  const top = above >= frame.top + TOOLBAR_GAP ? above : Math.min(below, lowest);
  const left = Math.min(frame.left + target.left, frame.right - toolbar.width - TOOLBAR_GAP);

  return { top: Math.max(top, frame.top + TOOLBAR_GAP), left: Math.max(left, frame.left + TOOLBAR_GAP) };
}

export function showElement(element: Element) {
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  element.animate(
    [{ outline: "4px solid #3544b1", outlineOffset: "2px" }, { outline: "4px solid transparent", outlineOffset: "2px" }],
    { duration: 1200, easing: "ease-out" },
  );
}
