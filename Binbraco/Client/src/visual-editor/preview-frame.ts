import { Idiomorph } from "idiomorph";

const FIELD_ATTRIBUTE = "data-binbraco-field";

const FRAME_STYLES = `
  [${FIELD_ATTRIBUTE}] { cursor: pointer; }
  [${FIELD_ATTRIBUTE}]:hover { outline: 2px solid #3544b1; outline-offset: 2px; }
`;

/** Prepares a freshly loaded document: field hints, and clicks that select instead of navigate. */
export function connectFrame(frame: HTMLIFrameElement, onFieldClick: (alias: string) => void) {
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
      const field = (event.target as Element).closest(`[${FIELD_ATTRIBUTE}]`);
      if (field) {
        onFieldClick(field.getAttribute(FIELD_ATTRIBUTE)!);
      }
    },
    { capture: true },
  );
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
