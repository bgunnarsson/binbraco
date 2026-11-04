import {
  ADD_ATTRIBUTE,
  BLOCK_ATTRIBUTE,
  CHANGE_ATTRIBUTE,
  DICTIONARY_ATTRIBUTE,
  DICTIONARY_FROM_ATTRIBUTE,
  DRAG_ATTRIBUTE,
  DROP_ATTRIBUTE,
  FIELD_ATTRIBUTE,
  INVALID_ATTRIBUTE,
  MEDIA_ATTRIBUTE,
  MEDIA_BLOCK_ATTRIBUTE,
  MENU_ATTRIBUTE,
  NODE_ATTRIBUTE,
  OUTLINE_ATTRIBUTE,
  TOOLBAR_ATTRIBUTE,
} from "./attributes.js";
import { findIdentified } from "./element-ids.js";
import type { PageChange } from "./page-changes.js";
import { PREVIEW_PARAMETER, type BlockAction, type DropPosition, type FrameTarget } from "./protocol.js";

const BLOCK_TOOLS = `[${TOOLBAR_ATTRIBUTE}], [${ADD_ATTRIBUTE}]`;
const TEXT_NODE = 3;
/** Elements small enough that a translated attribute on one is about what is clicked. */
const CONTROLS = "a[href], button, summary, label, select, input, textarea, [role=button]";
/**
 * The page's own controls that show or hide something, such as a dropdown's button, which an editor
 * may need to open to reach what is inside, and a form's own, so a multi-step form can be gone
 * through. A link that asks for this page again, such as a form's Back, is one too. Any other button
 * is only offered for editing.
 */
const PAGE_CONTROLS = "summary, select, [aria-expanded], [aria-haspopup], [aria-controls], form :is(button, input, label, textarea)";

/** One thing a click may open, when the clicked item shows more than one. */
type Choice =
  | { kind: "dictionary"; key: string }
  | { kind: "document"; documentKey: string; alias: string }
  | { kind: "field"; target: FrameTarget }
  /** The page's own control, such as a button opening a dropdown, clicked as if the editor were not there. */
  | { kind: "page"; control: HTMLElement };

export type TextChange = { blockKey?: string; alias: string; before: string; after: string };

export type FrameHandlers = {
  onSelect(target: FrameTarget): void;
  onDictionary(key: string): void;
  /** A field on another document, such as a settings node. */
  onDocument(documentKey: string, alias: string): void;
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
  onBlockMove(blockKey: string, targetKey: string, position: DropPosition): void;
  onUndo(): void;
  onRedo(): void;
};

const BLOCK_BUTTONS: Array<{ action: BlockAction; label: string; icon: string }> = [
  { action: "list", label: "Show in block list", icon: "☰" },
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
  [${DICTIONARY_ATTRIBUTE}]:not([${DICTIONARY_FROM_ATTRIBUTE}]):hover,
  :is(${CONTROLS})[${DICTIONARY_FROM_ATTRIBUTE}]:hover { outline: 2px dashed #c98a00; outline-offset: 2px; }
  .tiptap { white-space: pre-wrap; }
  [contenteditable] { cursor: text; outline: 2px solid #3544b1 !important; outline-offset: 2px; }
  [${INVALID_ATTRIBUTE}] { outline: 2px solid #d42054 !important; outline-offset: 2px; }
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
  [${MENU_ATTRIBUTE}] {
    position: fixed;
    z-index: 2147483647;
    display: none;
    flex-direction: column;
    min-width: 180px;
    padding: 4px;
    background: #fff;
    border-radius: 4px;
    box-shadow: 0 2px 10px rgb(0 0 0 / 30%);
  }
  [${MENU_ATTRIBUTE}] button {
    padding: 8px 10px;
    color: #1b264f;
    font: 14px/1.3 system-ui, sans-serif;
    text-align: left;
    background: none;
    border: 0;
    border-radius: 3px;
    cursor: pointer;
  }
  [${MENU_ATTRIBUTE}] button:hover, [${MENU_ATTRIBUTE}] button:focus-visible { color: #fff; background: #3544b1; outline: none; }
  [${TOOLBAR_ATTRIBUTE}] [${DRAG_ATTRIBUTE}] { cursor: grab; touch-action: none; }
  [${DROP_ATTRIBUTE}] {
    position: fixed;
    z-index: 2147483646;
    display: none;
    height: 4px;
    background: #3544b1;
    border-radius: 2px;
    transform: translateY(-50%);
    pointer-events: none;
  }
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

  const drop = page.createElement("div");
  drop.setAttribute(DROP_ATTRIBUTE, "");
  const handle = page.createElement("button");
  handle.type = "button";
  handle.textContent = "⠿";
  handle.dataset.tooltip = "Drag to move";
  handle.setAttribute("aria-label", "Drag to move");
  handle.setAttribute(DRAG_ATTRIBUTE, "");
  let dragged: { blockKey: string; block: Element } | undefined;
  let target: { targetKey: string; position: DropPosition } | undefined;

  /** The block under the pointer it would go beside: never the dragged block or one inside it. */
  const dropTarget = (x: number, y: number) => {
    const under = page.elementFromPoint(x, y);
    const block = under && !under.closest(BLOCK_TOOLS) ? under.closest(`[${BLOCK_ATTRIBUTE}]`) : null;
    const targetKey = block?.getAttribute(BLOCK_ATTRIBUTE);
    if (!block || !targetKey || !dragged || dragged.block.contains(block) || !handlers.canEditBlock(targetKey)) {
      return undefined;
    }

    const bounds = block.getBoundingClientRect();
    const position: DropPosition = y < bounds.top + bounds.height / 2 ? "before" : "after";
    return { targetKey, position, bounds };
  };

  const endDrag = () => {
    dragged = undefined;
    target = undefined;
    drop.style.display = "none";
  };

  handle.addEventListener("pointerdown", (event) => {
    if (!block || !blockKey) {
      return;
    }

    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    dragged = { blockKey, block };
  });

  handle.addEventListener("pointermove", (event) => {
    if (!dragged) {
      return;
    }

    const found = dropTarget(event.clientX, event.clientY);
    target = found && { targetKey: found.targetKey, position: found.position };
    if (!found) {
      drop.style.display = "none";
      return;
    }

    drop.style.left = `${found.bounds.left}px`;
    drop.style.width = `${found.bounds.width}px`;
    drop.style.top = `${found.position === "before" ? found.bounds.top : found.bounds.bottom}px`;
    drop.style.display = "block";
  });

  handle.addEventListener("pointerup", () => {
    if (dragged && target) {
      handlers.onBlockMove(dragged.blockKey, target.targetKey, target.position);
      hide();
    }
    endDrag();
  });
  handle.addEventListener("pointercancel", endDrag);

  toolbar.append(handle);
  for (const { action, label, icon } of BLOCK_BUTTONS) {
    toolbar.append(createButton(action, label, icon));
  }
  page.documentElement.append(outline, drop, addAbove, addBelow, toolbar);

  page.addEventListener("mouseover", (event) => {
    const element = event.target as Element;
    if (dragged || element.closest(BLOCK_TOOLS)) {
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

/**
 * Asks which of an item's markers a click means, at the pointer. Lives beside the body, like the
 * toolbar, so a refresh does not take it away, and goes as soon as anything else happens.
 */
function createMenu(page: Document) {
  const view = page.defaultView!;
  const menu = page.createElement("div");
  menu.setAttribute(MENU_ATTRIBUTE, "");
  menu.setAttribute("role", "menu");
  page.documentElement.append(menu);

  const hide = () => {
    menu.style.display = "none";
    menu.replaceChildren();
  };

  page.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      hide();
    }
  });
  page.addEventListener("scroll", hide, { capture: true, passive: true });
  view.addEventListener("resize", hide);

  return {
    hide,
    show(items: Array<{ label: string; open(): void }>, x: number, y: number) {
      menu.replaceChildren(
        ...items.map(({ label, open }) => {
          const button = page.createElement("button");
          button.type = "button";
          button.setAttribute("role", "menuitem");
          button.textContent = label;
          button.addEventListener("click", () => {
            hide();
            open();
          });
          return button;
        }),
      );
      menu.style.display = "flex";
      menu.style.left = `${Math.max(0, Math.min(x, view.innerWidth - menu.offsetWidth - 8))}px`;
      menu.style.top = `${Math.max(0, Math.min(y, view.innerHeight - menu.offsetHeight - 8))}px`;
      menu.querySelector("button")?.focus();
    },
  };
}

function label(choice: Choice) {
  switch (choice.kind) {
    case "dictionary":
      return `Translation: ${choice.key}`;
    case "document":
      return `Field: ${choice.alias} (opens its document)`;
    case "field":
      return `Field: ${choice.target.alias}`;
    case "page": {
      const name = (choice.control.textContent ?? "").replace(/\s+/g, " ").trim()
        || choice.control.getAttribute("aria-label")
        || choice.control.getAttribute("title")
        || "";
      const action = choice.control.matches("a[href]")
        ? "Follow the link"
        : choice.control.matches("label, input[type=radio], input[type=checkbox]") ? "Select" : "Click the button";
      return name ? `${action}: ${name.length > 40 ? `${name.slice(0, 40)}…` : name}` : action;
    }
  }
}

/**
 * The element's text, when it is all one Text node. Anything more may be a framework's own nodes,
 * which it keeps and would stop updating, or throw on, if they were replaced. `nodeType` rather than
 * `instanceof`, because this may run in another window's realm.
 */
function onlyText(element: Element) {
  const [node, ...rest] = element.childNodes;
  return node?.nodeType === TEXT_NODE && rest.length === 0 ? (node as Text) : undefined;
}

type Written = { rendered: string; stored: string; written: string };

/**
 * What the page had rendered into each Text node changed here. A framework skips a render whose
 * value has not changed, so when the stored value returns to the one it rendered, the rendered text
 * has to be written back by hand. A node the page has rendered over since is remembered afresh.
 */
const written = new WeakMap<Text, Written>();

function remember(node: Text, stored: string) {
  const known = written.get(node);
  if (known && known.written === node.nodeValue) {
    return known;
  }

  const fresh = { rendered: node.nodeValue ?? "", stored, written: node.nodeValue ?? "" };
  written.set(node, fresh);
  return fresh;
}

function write(node: Text, entry: Written, value: string) {
  entry.written = value;
  node.nodeValue = value;
}

function editInPlace(element: HTMLElement, node: Text, stored: string, target: FrameTarget, handlers: FrameHandlers) {
  const shown = node.nodeValue ?? "";
  const entry = remember(node, stored);
  if (node.nodeValue !== stored) {
    write(node, entry, stored);
  }

  const onInput = () => handlers.onTextInput(target, element.textContent ?? "");
  const onKeydown = (event: KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === "Escape") {
      write(node, entry, shown);
      element.replaceChildren(node);
      handlers.onTextInput(target, stored);
      element.blur();
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      element.blur();
    }
  };

  // Typing may replace the node, as select-all and Delete does, so the original goes back holding the result.
  element.addEventListener("input", onInput);
  element.addEventListener("keydown", onKeydown);
  element.addEventListener(
    "blur",
    () => {
      write(node, entry, element.textContent ?? "");
      element.replaceChildren(node);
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
export function connectFrame(page: Document, handlers: FrameHandlers) {
  const style = page.createElement("style");
  style.textContent = FRAME_STYLES;
  page.head.append(style);
  createToolbar(page, handlers);
  const menu = createMenu(page);
  let passing = false;

  const open = (choice: Choice, element: Element) => {
    if (choice.kind === "page") {
      const url = samePageLink(page, choice.control);
      if (url) {
        page.defaultView!.location.assign(url);
        return;
      }

      passing = true;
      try {
        choice.control.click();
      } finally {
        passing = false;
      }
      return;
    }

    if (choice.kind === "dictionary") {
      handlers.onDictionary(choice.key);
      return;
    }

    if (choice.kind === "document") {
      handlers.onDocument(choice.documentKey, choice.alias);
      return;
    }

    const { target } = choice;
    const stored = handlers.storedText(target);
    const markup = handlers.storedMarkup(target);
    const field = element.closest<HTMLElement>(`[${FIELD_ATTRIBUTE}]`);
    const node = field ? onlyText(field) : undefined;
    if (stored !== undefined && field && node?.nodeValue?.trim() === stored.trim()) {
      editInPlace(field, node, stored, target, handlers);
    } else if (markup !== undefined && field) {
      handlers.onRichText(target, field, markup);
    } else {
      handlers.onSelect(target);
    }
  };

  page.addEventListener(
    "click",
    (event) => {
      const element = event.target as HTMLElement;
      if (passing || element.closest(`${BLOCK_TOOLS}, [${MENU_ATTRIBUTE}], [contenteditable]`)) {
        return;
      }

      const choices = choicesAt(element);
      const link = element.closest<HTMLElement>("a[href]");
      const control = element.closest<HTMLElement>(PAGE_CONTROLS) ?? (link && samePageLink(page, link) ? link : null);
      if (choices.length > 0 && control) {
        choices.push({ kind: "page", control });
      }
      menu.hide();
      handlers.onOutsideClick();

      // Nothing here to edit, so the page's own menus, dropdowns and forms get the click. Only leaving the page is stopped.
      if (choices.length === 0) {
        if (link) {
          event.preventDefault();
          const url = samePageLink(page, link);
          if (url) {
            page.defaultView!.location.assign(url);
          }
        }
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      if (choices.length === 1) {
        open(choices[0], element);
      } else {
        menu.show(choices.map((choice) => ({ label: label(choice), open: () => open(choice, element) })), event.clientX, event.clientY);
      }
    },
    { capture: true },
  );

  // A form the page submits itself, with fetch, prevents the submit by the time it reaches the window.
  // Any other would leave the page, unless it only asks for this page again with another query.
  page.defaultView!.addEventListener("submit", (event) => {
    if (event.defaultPrevented) {
      return;
    }

    event.preventDefault();
    const url = sameDocumentQuery(page, event);
    if (url) {
      page.defaultView!.location.assign(url);
    }
  });

  page.addEventListener("keydown", (event) => {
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

/**
 * A field inside a block belongs to that block; the property holding the blocks does not. A found
 * image may name its block itself, when the template marks no block around it.
 */
/**
 * Where a GET form asking for this page again goes, such as the first step of a multi-step form, with
 * the preview kept. A form for any other page, or one that posts, has nowhere to go here.
 */
function sameDocumentQuery(page: Document, event: SubmitEvent) {
  const form = event.target as HTMLFormElement;
  const submitter = event.submitter as HTMLButtonElement | HTMLInputElement | null;
  const method = (submitter?.getAttribute("formmethod") ?? form.method).toLowerCase();
  const current = new URL(page.defaultView!.location.href);
  const action = new URL(submitter?.getAttribute("formaction") ? submitter.formAction : form.action, current);
  if (method !== "get" || action.origin !== current.origin || action.pathname !== current.pathname) {
    return undefined;
  }

  const fields = [...new FormData(form, submitter)].flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : []));
  action.search = new URLSearchParams(fields).toString();
  return withPreview(current, action);
}

/** Where a link asking for this page again goes, such as a multi-step form's Back, with the preview kept. */
function samePageLink(page: Document, link: HTMLElement) {
  if (!link.matches("a[href]")) {
    return undefined;
  }

  const current = new URL(page.defaultView!.location.href);
  const url = new URL(link.getAttribute("href")!, current);
  if (url.origin !== current.origin || url.pathname !== current.pathname) {
    return undefined;
  }

  // Only a hash, as a script's `href="#"` button has, asks for nothing new.
  const href = withPreview(current, url);
  url.hash = current.hash = "";
  return url.href === current.href ? undefined : href;
}

function withPreview(current: URL, url: URL) {
  const preview = current.searchParams.get(PREVIEW_PARAMETER);
  if (preview) {
    url.searchParams.set(PREVIEW_PARAMETER, preview);
  }

  return url.href;
}

/**
 * The dictionary item a click is on. A translated attribute, such as a navigation's `aria-label`,
 * marks a container, which is not what a click inside it means unless the container is a control.
 */
function dictionaryAt(element: Element) {
  for (let marked = element.closest(`[${DICTIONARY_ATTRIBUTE}]`); marked; marked = marked.parentElement?.closest(`[${DICTIONARY_ATTRIBUTE}]`) ?? null) {
    if (marked === element || !marked.hasAttribute(DICTIONARY_FROM_ATTRIBUTE) || marked.matches(CONTROLS)) {
      return marked;
    }
  }

  return null;
}

/**
 * Whether a field is the item a dictionary text belongs to, such as a button's link around its label:
 * a field that holds no blocks, around the text or on the element right around the text's own.
 */
function pertains(field: Element, dictionary: Element) {
  return !field.querySelector(`[${BLOCK_ATTRIBUTE}]`) && (field.contains(dictionary) || field.parentElement === dictionary);
}

/**
 * What a click on the element may open: its dictionary item and the field it shows, either of them
 * alone, or the block around it. A field on another document opens that document. Dictionary text
 * in a field holding blocks, or around a field further in, is the dictionary item's alone.
 */
function choicesAt(element: Element): Array<Choice> {
  const dictionary = dictionaryAt(element);
  const key = dictionary?.getAttribute(DICTIONARY_ATTRIBUTE);
  const field = element.closest(`[${FIELD_ATTRIBUTE}], [${MEDIA_ATTRIBUTE}]`);
  const choices: Array<Choice> = key ? [{ kind: "dictionary", key }] : [];
  if (dictionary && (!field || !pertains(field, dictionary))) {
    return choices;
  }

  const documentKey = field?.getAttribute(NODE_ATTRIBUTE);
  const alias = field?.getAttribute(FIELD_ATTRIBUTE);
  const target = findTarget(element);
  if (documentKey && alias) {
    choices.push({ kind: "document", documentKey, alias });
  } else if (target.alias || (!key && target.blockKey)) {
    choices.push({ kind: "field", target });
  }

  return choices;
}

function findTarget(element: Element): FrameTarget {
  const block = element.closest(`[${BLOCK_ATTRIBUTE}]`);
  const field = element.closest(`[${FIELD_ATTRIBUTE}], [${MEDIA_ATTRIBUTE}]`);
  const alias = field?.getAttribute(FIELD_ATTRIBUTE) ?? field?.getAttribute(MEDIA_ATTRIBUTE) ?? undefined;
  const mediaBlock = field?.getAttribute(MEDIA_BLOCK_ATTRIBUTE);
  if (mediaBlock && alias) {
    return { blockKey: mediaBlock, alias };
  }

  return {
    blockKey: block?.getAttribute(BLOCK_ATTRIBUTE) ?? undefined,
    alias: (block ? block.contains(field) : true) ? alias : undefined,
  };
}

/**
 * Shows a typed value straight away, where the page shows it as stored, ahead of the next render.
 * Only the Text node's value changes, so a framework still owns the node it rendered.
 */
export function patchText(page: Document, changes: Array<TextChange>) {
  for (const { blockKey, alias, before, after } of changes) {
    const scope = blockKey ? `[${BLOCK_ATTRIBUTE}="${blockKey}"] ` : "";
    for (const element of page.querySelectorAll(`${scope}[${FIELD_ATTRIBUTE}="${alias}"]:not([${NODE_ATTRIBUTE}])`)) {
      const inScope = blockKey || !element.closest(`[${BLOCK_ATTRIBUTE}]`);
      const node = onlyText(element);
      if (!inScope || !node || element.hasAttribute("contenteditable")) {
        continue;
      }

      const known = written.get(node);
      if (known?.written === node.nodeValue && known.stored === after) {
        write(node, known, known.rendered);
      } else if (node.nodeValue?.trim() === before.trim()) {
        write(node, remember(node, before), after);
      }
    }
  }
}

/** Outlines what validation has messages for: a field, in its block or on the document, or a whole block. */
export function markInvalid(page: Document, targets: ReadonlyArray<FrameTarget>) {
  for (const element of page.querySelectorAll(`[${INVALID_ATTRIBUTE}]`)) {
    element.removeAttribute(INVALID_ATTRIBUTE);
  }

  for (const { blockKey, alias } of targets) {
    const scope = blockKey ? `[${BLOCK_ATTRIBUTE}="${blockKey}"]` : "";
    const selector = alias ? `${scope} [${FIELD_ATTRIBUTE}="${alias}"]:not([${NODE_ATTRIBUTE}]), ${scope} [${MEDIA_ATTRIBUTE}="${alias}"]` : scope;
    const block = blockKey ? page.querySelector(scope) : null;
    for (const element of page.querySelectorAll(selector)) {
      if (!alias || element.closest(`[${BLOCK_ATTRIBUTE}]`) === block) {
        element.setAttribute(INVALID_ATTRIBUTE, "");
      }
    }
  }
}

export function markChanges(page: Document, changes: Array<PageChange>) {
  clearChanges(page);
  for (const { kind, elementId } of changes) {
    if (elementId) {
      findIdentified(page, elementId)?.setAttribute(CHANGE_ATTRIBUTE, kind);
    }
  }
}

export function clearChanges(page: Document) {
  for (const element of page.querySelectorAll(`[${CHANGE_ATTRIBUTE}]`)) {
    element.removeAttribute(CHANGE_ATTRIBUTE);
  }
}

export function showElement(page: Document, elementId: string) {
  const element = findIdentified(page, elementId);
  if (!element) {
    return;
  }

  element.scrollIntoView({ behavior: "smooth", block: "center" });
  element.animate(
    [{ outline: "4px solid #3544b1", outlineOffset: "2px" }, { outline: "4px solid transparent", outlineOffset: "2px" }],
    { duration: 1200, easing: "ease-out" },
  );
}
