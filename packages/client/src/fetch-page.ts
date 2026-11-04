import { markDictionaryTags } from "./dictionary-tags.js";

/**
 * The page as the server renders it. It is parsed with scripting off, which makes a `<noscript>`
 * element's children real elements, so they go back to the text a page with scripting on holds.
 * Dictionary tags are read here, so a render and Changes see the page as the frame shows it.
 */
export async function fetchPage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Preview request failed with ${response.status}`);
  }

  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  for (const element of page.querySelectorAll("noscript")) {
    element.textContent = element.innerHTML;
  }
  markDictionaryTags(page);

  return page;
}
