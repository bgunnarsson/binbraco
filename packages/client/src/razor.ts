import { Idiomorph } from "idiomorph";
import { fetchPage } from "./fetch-page.js";
import { connectPage } from "./page-client.js";

/**
 * Morphs the rendered page in, which keeps scroll position and avoids a reload flash. It waits while
 * text is being edited, because a morph takes focus from it.
 */
async function morph(page: Document, url: string, signal: AbortSignal) {
  const html = await fetchPage(url, signal);
  if (page.querySelector("[contenteditable]")) {
    return;
  }

  page.dispatchEvent(new CustomEvent("binbraco:before-render"));
  // The children, not the body: given a node, an innerHTML morph makes that node the only child.
  Idiomorph.morph(page.body, [...html.body.childNodes], { morphStyle: "innerHTML" });
  page.title = html.title;
  page.dispatchEvent(new CustomEvent("binbraco:rendered"));
}

/**
 * A Razor page is served by the CMS, so it shares the backoffice's origin, and re-renders by fetching
 * itself. The Visual tab injects this, so templates need nothing added.
 */
export function connectRazorPage(page: Document) {
  const view = page.defaultView!;
  connectPage(page, {
    backoffice: { window: view.parent, origin: view.location.origin },
    capabilities: ["rich-text", "dictionary", "changes"],
    render: (url, signal) => morph(page, url, signal),
  });
}
