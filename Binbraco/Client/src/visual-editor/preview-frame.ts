import { Idiomorph } from "idiomorph";

const TOOLBAR_GAP = 8;

/**
 * Morphs the rendered page into the frame, which keeps scroll position and avoids a reload flash.
 * It waits while text is being edited, because a morph takes focus from it.
 */
export async function refreshFrame(frame: HTMLIFrameElement, url: string, signal: AbortSignal) {
  const html = await fetchPage(url, signal);
  const page = frame.contentDocument;
  if (page?.body && !page.querySelector("[contenteditable]")) {
    page.dispatchEvent(new CustomEvent("binbraco:before-render"));
    // The children, not the body: given a node, an innerHTML morph makes that node the only child.
    Idiomorph.morph(page.body, [...html.body.childNodes], { morphStyle: "innerHTML" });
    page.title = html.title;
    page.dispatchEvent(new CustomEvent("binbraco:rendered"));
  }
}

export async function fetchPage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Preview request failed with ${response.status}`);
  }

  return new DOMParser().parseFromString(await response.text(), "text/html");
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
