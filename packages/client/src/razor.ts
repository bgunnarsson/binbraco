import { Idiomorph } from "idiomorph";
import { fetchPage } from "./fetch-page.js";
import { connectPage } from "./page-client.js";

/** Pairs each node under one root with the node at the same place under an identical copy of it. */
function pairCopies(original: Node, copy: Node, pairs = new Map<Node, Node>()) {
  pairs.set(copy, original);
  for (let a = original.firstChild, b = copy.firstChild; a && b; a = a.nextSibling, b = b.nextSibling) {
    pairCopies(a, b, pairs);
  }

  return pairs;
}

/**
 * The nodes of the fresh page that the server rendered just as it did last time. Morphing a copy of
 * the last page into a copy of the fresh one pairs their nodes, and an equal pair is one to keep.
 */
function unchangedSince(last: Document, fresh: Document) {
  const lastCopy = last.body.cloneNode(true);
  const freshCopy = fresh.body.cloneNode(true);
  const originals = pairCopies(fresh.body, freshCopy);
  const unchanged = new Set<Node>();

  Idiomorph.morph(lastCopy, [...freshCopy.childNodes], {
    morphStyle: "innerHTML",
    callbacks: {
      beforeNodeMorphed(previous: Node, next: Node) {
        if (!previous.isEqualNode(next)) {
          return true;
        }

        unchanged.add(originals.get(next)!);
        return false;
      },
    },
  });

  return unchanged;
}

/**
 * Morphs the rendered page in, which keeps scroll position and avoids a reload flash. It waits while
 * text is being edited, because a morph takes focus from it. What the server rendered as it did last
 * time is left as it is, because a script may have built on it: a chart mounted in a placeholder, or a
 * list loaded into an empty one, would otherwise go back to the server's markup and stay that way.
 * An edited element is not left: the editor showed the stored value, which the server may render
 * differently, shortened to a summary for one.
 */
async function morph(page: Document, url: string, signal: AbortSignal, last: Document | undefined, edited: Set<Node>) {
  const html = await fetchPage(url, signal);
  if (page.querySelector("[contenteditable]")) {
    return undefined;
  }

  const unchanged = last ? unchangedSince(last, html) : new Set<Node>();
  // A copy goes in, because the morph moves nodes out of what it is given, and this page is the next one's last.
  const copy = html.body.cloneNode(true);
  const originals = pairCopies(html.body, copy);
  page.dispatchEvent(new CustomEvent("binbraco:before-render"));
  // The children, not the body: given a node, an innerHTML morph makes that node the only child.
  Idiomorph.morph(page.body, [...copy.childNodes], {
    morphStyle: "innerHTML",
    callbacks: {
      beforeNodeMorphed: (live: Node, next: Node) => !unchanged.has(originals.get(next)!) || [...edited].some((element) => element.contains(live)),
    },
  });
  page.title = html.title;
  page.dispatchEvent(new CustomEvent("binbraco:rendered"));
  return html;
}

/**
 * A Razor page is served by the CMS, so it shares the backoffice's origin, and re-renders by fetching
 * itself. The Visual tab injects this, so templates need nothing added.
 */
export function connectRazorPage(page: Document) {
  const view = page.defaultView!;
  // What the server rendered for the page as loaded. Until it is known, a render morphs everything.
  let last: Document | undefined;
  let rendered = false;
  // What has been edited in place since the last morph. The backoffice takes the attribute off when an edit ends.
  const edited = new Set<Node>();
  new MutationObserver((mutations) => mutations.forEach(({ target }) => edited.add(target)))
    .observe(page.body, { subtree: true, attributeFilter: ["contenteditable"] });
  fetchPage(view.location.href, new AbortController().signal).then(
    (html) => {
      if (!rendered) {
        last = html;
      }
    },
    () => {},
  );

  connectPage(page, {
    backoffice: { window: view.parent, origin: view.location.origin },
    capabilities: ["rich-text", "dictionary", "changes"],
    render: async (url, signal) => {
      rendered = true;
      const html = await morph(page, url, signal, last, edited);
      if (html) {
        last = html;
        edited.clear();
      }
    },
  });
}
