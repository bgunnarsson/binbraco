import { Idiomorph } from "idiomorph";

const FIELD_ATTRIBUTE = "data-binbraco-field";
const BLOCK_ATTRIBUTE = "data-binbraco-block";

export type FrameTarget = { blockKey?: string; alias?: string };

const FRAME_STYLES = `
  [${FIELD_ATTRIBUTE}], [${BLOCK_ATTRIBUTE}] { cursor: pointer; }
  [${BLOCK_ATTRIBUTE}]:hover { outline: 2px dashed #3544b1; outline-offset: -2px; }
  [${BLOCK_ATTRIBUTE}] [${FIELD_ATTRIBUTE}]:hover,
  :not([${BLOCK_ATTRIBUTE}]) > [${FIELD_ATTRIBUTE}]:not(:has([${BLOCK_ATTRIBUTE}])):hover {
    outline: 2px solid #3544b1;
    outline-offset: 2px;
  }
`;

/** Prepares a freshly loaded document: field hints, and clicks that select instead of navigate. */
export function connectFrame(frame: HTMLIFrameElement, onTargetClick: (target: FrameTarget) => void) {
  const frameDocument = frame.contentDocument;
  if (!frameDocument) {
    return;
  }

  const style = frameDocument.createElement("style");
  style.textContent = FRAME_STYLES;
  frameDocument.head.append(style);

  frameDocument.addEventListener(
    "click",
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      onTargetClick(findTarget(event.target as Element));
    },
    { capture: true },
  );
}

/** A field inside a block belongs to that block; the property holding the blocks does not. */
function findTarget(element: Element): FrameTarget {
  const block = element.closest(`[${BLOCK_ATTRIBUTE}]`);
  const field = element.closest(`[${FIELD_ATTRIBUTE}]`);

  return {
    blockKey: block?.getAttribute(BLOCK_ATTRIBUTE) ?? undefined,
    alias: (block ? block.contains(field) : true) ? field?.getAttribute(FIELD_ATTRIBUTE) ?? undefined : undefined,
  };
}

/** Morphs the rendered page into the frame, which keeps scroll position and avoids a reload flash. */
export async function refreshFrame(frame: HTMLIFrameElement, url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Preview request failed with ${response.status}`);
  }

  const html = await response.text();
  const body = frame.contentDocument?.body;
  if (body) {
    const rendered = new DOMParser().parseFromString(html, "text/html");
    Idiomorph.morph(body, rendered.body, { morphStyle: "innerHTML" });
  }
}
