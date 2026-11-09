import { connectPage } from "./page-client.js";
import { PREVIEW_PARAMETER } from "./protocol.js";

export { PREVIEW_PARAMETER };

export type PreviewGrant = { credential: string; backofficeOrigin: string };

/** The Delivery API's `expand` and `fields`, for example `{ expand: "properties[$all]" }`. */
export type ContentQuery = Record<string, string>;

/** Shows a draft. The backoffice hears the page has rendered only once the returned promise settles. */
export type ContentListener<T> = (content: T) => void | Promise<void>;

export type PreviewOptions = {
  /** Where the CMS is served, such as `https://cms.example.is`. The preview endpoints are there. */
  cms: string;
  query?: ContentQuery;
};

export type Preview<T> = {
  /**
   * Hands `listener` each draft: the latest at once if there is one, then every draft the backoffice
   * asks for. Returns a function that stops it.
   */
  onContentUpdated(listener: ContentListener<T>): () => void;
  /** Settles once the first draft is shown and the page has greeted the backoffice; rejects when the ticket or the draft could not be read. */
  ready: Promise<void>;
};

/** A preview endpoint's refusal, with its status: 401 when a ticket is spent or a credential has lapsed. */
export class PreviewError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "PreviewError";
  }
}

async function ok(response: Response, what: string) {
  if (!response.ok) {
    throw new PreviewError(`${what} failed with ${response.status}`, response.status);
  }

  return response.json();
}

/** Spends a frame URL's ticket. Next and Astro call this on their server, Vite in the browser. */
export async function exchangeTicket(cms: string, ticket: string, signal?: AbortSignal): Promise<PreviewGrant> {
  const response = await fetch(new URL("/umbraco/binbraco/preview/exchange", cms), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket }),
    signal,
  });

  return ok(response, "Exchanging the preview ticket");
}

/** The editor's draft of the session's document, in the Delivery API's item shape, whatever path is being shown. */
export async function fetchDraft<T>(cms: string, credential: string, query: ContentQuery = {}, signal?: AbortSignal): Promise<T> {
  const url = new URL("/umbraco/binbraco/preview/content", cms);
  for (const [name, value] of Object.entries(query)) {
    url.searchParams.set(name, value);
  }

  return ok(await fetch(url, { headers: { Authorization: `Bearer ${credential}` }, signal }), "Reading the draft");
}

let ticket: string | null | undefined;
let preview: Preview<unknown> | undefined;

/** Read once, because connecting takes it out of the address bar, and a page that had one stays a preview. */
function previewTicket() {
  ticket ??= new URL(location.href).searchParams.get(PREVIEW_PARAMETER);
  return ticket ?? undefined;
}

/** Whether the page was loaded in the Visual tab's frame with a ticket, so it shows the draft rather than published content. */
export function isPreview() {
  return previewTicket() !== undefined;
}

/**
 * Starts the visual editor on a headless page loaded with a ticket, and returns undefined on any
 * other page. The credential is kept in memory only. Every call returns the same preview, since a
 * ticket can be spent once, so the options of the first call are the ones used.
 */
export function connect<T>(options: PreviewOptions): Preview<T> | undefined {
  const found = previewTicket();
  if (!found) {
    return undefined;
  }

  preview ??= start(document, found, options);
  return preview as Preview<T>;
}

export type RenderedOptions = {
  /** From the grant the server read with `readPreview`, passed down to the page. */
  backofficeOrigin: string;
  /**
   * Renders the page again from the server, such as `router.refresh()`, settling once the new draft
   * shows. Without it the page reloads and keeps its scroll position, for a site with no client-side
   * refresh, such as Astro's.
   */
  render?(signal: AbortSignal): Promise<void>;
};

/** Where a reloading page leaves its scroll position. Session storage is the frame's own. */
const SCROLL_KEY = "binbraco-scroll";

/** Never settles: the document that would report back is gone, and the reloaded one says hello instead. */
function reload(view: Window) {
  view.sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ path: view.location.pathname, x: view.scrollX, y: view.scrollY }));
  view.location.reload();
  return new Promise<void>(() => {});
}

function restoreScroll(view: Window) {
  const saved = view.sessionStorage.getItem(SCROLL_KEY);
  view.sessionStorage.removeItem(SCROLL_KEY);
  const { path, x, y } = saved ? JSON.parse(saved) : {};
  if (path === view.location.pathname) {
    view.scrollTo(x, y);
  }
}

let rendered = false;

/**
 * Starts the visual editor on a page its server rendered from the draft, as Next and Astro do. The
 * server holds the credential, so a draft change is the server's to render. Connects once per page,
 * since a framework may run the caller's effect twice.
 */
export function connectRendered({ backofficeOrigin, render }: RenderedOptions) {
  if (rendered) {
    return;
  }

  rendered = true;
  const view = document.defaultView!;
  if (!render) {
    restoreScroll(view);
  }

  connectPage(document, {
    backoffice: { window: view.parent, origin: backofficeOrigin },
    capabilities: render ? [] : ["reload"],
    render: async (_url, signal) => {
      // Rendering replaces elements, so it waits while text is being edited; the edit's end asks again.
      if (document.querySelector("[contenteditable]")) {
        return;
      }

      // A reloaded page starts its scripts afresh, so only the page that stays hears it has rendered.
      document.dispatchEvent(new view.CustomEvent("binbraco:before-render"));
      if (!render) {
        return reload(view);
      }

      await render(signal);
      document.dispatchEvent(new view.CustomEvent("binbraco:rendered"));
    },
  });
}

function start<T>(page: Document, found: string, { cms, query }: PreviewOptions): Preview<T> {
  const view = page.defaultView!;
  const listeners = new Set<ContentListener<T>>();
  let latest: { content: T } | undefined;

  // A reload must not find a spent ticket, and the address bar is no place for one.
  const url = new URL(view.location.href);
  url.searchParams.delete(PREVIEW_PARAMETER);
  view.history.replaceState(view.history.state, "", url);

  const show = async (content: T) => {
    latest = { content };
    page.dispatchEvent(new view.CustomEvent("binbraco:before-render"));
    await Promise.all([...listeners].map((listener) => listener(content)));
    page.dispatchEvent(new view.CustomEvent("binbraco:rendered"));
  };

  const ready = (async () => {
    const { credential, backofficeOrigin } = await exchangeTicket(cms, found);
    await show(await fetchDraft<T>(cms, credential, query));

    // The backoffice's `render` means the draft changed. Its URL is for Razor; a headless page reads
    // the draft again. Re-rendering replaces elements, so it waits while text is being edited, and
    // the edit's end asks for another render.
    connectPage(page, {
      backoffice: { window: view.parent, origin: backofficeOrigin },
      capabilities: [],
      render: async (_url, signal) => {
        const draft = await fetchDraft<T>(cms, credential, query, signal);
        if (!page.querySelector("[contenteditable]")) {
          await show(draft);
        }
      },
    });
  })();

  return {
    ready,
    onContentUpdated(listener) {
      listeners.add(listener);
      if (latest) {
        listener(latest.content);
      }
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
