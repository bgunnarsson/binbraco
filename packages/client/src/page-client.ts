import { markDictionaryTags } from "./dictionary-tags.js";
import { identify } from "./element-ids.js";
import { fetchPage } from "./fetch-page.js";
import { clearMedia, markMedia } from "./media-fields.js";
import { compareMedia, comparePages, type PageChange } from "./page-changes.js";
import { checkPage } from "./page-check.js";
import { clearChanges, connectFrame, markChanges, markInvalid, patchText, showElement, type TextChange } from "./page-frame.js";
import {
  envelope,
  PROTOCOL_VERSION,
  receive,
  type BackofficeMessage,
  type Capability,
  type EditorState,
  type FieldValue,
  type FrameTarget,
  type PageMessage,
} from "./protocol.js";

const MEDIA_DELAY = 150;

export type PageOptions = {
  /** Who may talk to the page: the parent and the page's own origin for Razor, the exchanged origin for headless. */
  backoffice: { window: Pick<Window, "postMessage">; origin: string };
  capabilities: Array<Capability>;
  /** Re-renders the page as `url` shows it, and must leave alone anything contenteditable. */
  render(url: string, signal: AbortSignal): Promise<void>;
};

function valueOf(values: ReadonlyArray<FieldValue>, { blockKey, alias }: FrameTarget) {
  return alias ? values.find((value) => value.alias === alias && value.blockKey === blockKey)?.value : undefined;
}

/** The texts that differ between two pushed states, in blocks as well as on the document. */
export function changedTexts(previous: ReadonlyArray<FieldValue>, current: ReadonlyArray<FieldValue>) {
  const changes: Array<TextChange> = [];

  for (const { blockKey, alias, value } of current) {
    const before = valueOf(previous, { blockKey, alias });
    if (before !== undefined && before !== value) {
      changes.push({ blockKey, alias, before, after: value });
    }
  }

  return changes;
}

/**
 * Runs the editor on a page in the Visual tab's frame. Everything goes through `postMessage`, so
 * the page may be on another origin; the backoffice pushes what can be edited, and the page answers
 * hovers and clicks from that without asking.
 */
export function connectPage(page: Document, { backoffice, capabilities, render }: PageOptions) {
  const view = page.defaultView!;
  let state: EditorState = { texts: [], markup: [], blocks: [], media: [] };
  let invalid: Array<FrameTarget> = [];
  let latestRender = 0;
  let rendering: AbortController | undefined;
  let inspecting: AbortController | undefined;
  let mediaTimer: number | undefined;

  const send = (message: PageMessage) => backoffice.window.postMessage(envelope(message), backoffice.origin);

  /** Not while text is being edited: a rich text editor watches its own DOM, and the markers are not its to add. */
  const markMediaSoon = () => {
    view.clearTimeout(mediaTimer);
    mediaTimer = view.setTimeout(() => {
      if (!page.querySelector("[contenteditable]")) {
        markMedia(page, state.media);
      }
    }, MEDIA_DELAY);
  };

  const update = (next: EditorState) => {
    const mediaChanged = JSON.stringify(next.media) !== JSON.stringify(state.media);
    patchText(page, changedTexts(state.texts, next.texts));
    state = next;
    if (mediaChanged) {
      markMediaSoon();
    }
  };

  /** Only the latest render reports back: an older one is aborted, and dropped if it finishes anyway. */
  const rerender = async (seq: number, url: string) => {
    latestRender = seq;
    rendering?.abort();
    const abort = (rendering = new AbortController());
    let ok = true;
    try {
      await render(url, abort.signal);
    } catch {
      ok = false;
    }

    if (seq === latestRender) {
      // A render puts back the server's attributes, so the outlines go on again.
      markInvalid(page, invalid);
      send({ type: "rendered", seq, ok });
    }
  };

  /** Compares without media markers and outlines, because only the draft has them and they would read as changes. */
  const inspect = async (publishedUrl: string | null) => {
    inspecting?.abort();
    const abort = (inspecting = new AbortController());
    let published: Document | undefined;
    let failed = false;
    if (publishedUrl) {
      try {
        published = await fetchPage(publishedUrl, abort.signal);
      } catch {
        failed = true;
      }
    }

    if (abort.signal.aborted) {
      return;
    }

    const issues = checkPage(page);
    clearMedia(page);
    clearChanges(page);
    markInvalid(page, []);
    let changes: Array<PageChange> | null = failed ? null : [];
    if (published) {
      changes = comparePages(page, published);
    }
    const media = markMedia(page, state.media);
    if (published && changes) {
      changes.push(...compareMedia(media, published, changes));
      markChanges(page, changes);
    }
    markInvalid(page, invalid);
    send({ type: "inspected", issues, changes });
  };

  connectFrame(page, {
    onSelect: (target) => send({ type: "select", target }),
    onDictionary: (key) => send({ type: "dictionary", key }),
    onDocument: (documentKey, alias) => send({ type: "document", documentKey, alias }),
    storedText: (target) => valueOf(state.texts, target),
    storedMarkup: (target) => (capabilities.includes("rich-text") ? valueOf(state.markup, target) : undefined),
    // The attribute goes on before the message, so no render replaces the element while the editor opens.
    onRichText: (target, element) => {
      element.setAttribute("contenteditable", "true");
      send({ type: "rich-text", target, elementId: identify(element) });
    },
    onOutsideClick: () => send({ type: "outside-click" }),
    onTextInput: (target, text) => send({ type: "text-input", target, text }),
    onTextEditEnd: () => send({ type: "text-edit-end" }),
    canEditBlock: (blockKey) => state.blocks.includes(blockKey),
    onBlockAction: (action, blockKey) => send({ type: "block-action", action, blockKey }),
    onBlockMove: (blockKey, targetKey, position) => send({ type: "block-move", blockKey, targetKey, position }),
    onUndo: () => send({ type: "undo" }),
    onRedo: () => send({ type: "redo" }),
  });

  view.addEventListener("message", (event) => {
    const message = receive<BackofficeMessage>(event, backoffice.window, backoffice.origin);
    if (message?.binbraco !== PROTOCOL_VERSION) {
      return;
    }

    switch (message.type) {
      case "connected":
        state = message.state;
        break;
      case "state":
        update(message.state);
        break;
      case "render":
        rerender(message.seq, message.url);
        break;
      case "inspect":
        inspect(message.publishedUrl);
        break;
      case "show":
        showElement(page, message.elementId);
        break;
      case "invalid":
        invalid = message.targets;
        markInvalid(page, invalid);
        break;
    }
  });

  // Markers can appear after data loads, and frameworks swap images in place. Markup a script loads
  // from the server, such as a filtered list, brings its own dictionary tags.
  markDictionaryTags(page);
  new MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach(markDictionaryTags);
    }
    markMediaSoon();
  }).observe(page.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "srcset"],
  });
  view.addEventListener("resize", markMediaSoon);

  send({ type: "hello", capabilities });
}
