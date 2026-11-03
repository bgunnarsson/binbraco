// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { envelope, type BackofficeMessage, type PageMessage } from "./protocol.js";

const CMS = "https://cms.test";
const BACKOFFICE = "https://backoffice.test";

type Draft = { name: string; binbraco: true };

const windows: Array<Window> = [];

/**
 * A page in its own window, at `path`. The module keeps the ticket it was loaded with, so each page
 * loads it afresh. A page's own window stands in for the backoffice, since it is its own parent.
 */
async function open(path: string) {
  const window = new Window({ url: `https://site.test${path}` });
  windows.push(window);
  vi.stubGlobal("document", window.document);
  vi.stubGlobal("location", window.location);
  vi.resetModules();
  const post = vi.spyOn(window, "postMessage").mockImplementation(() => {});
  const sent = () => post.mock.calls.map(([message]) => message as PageMessage);
  const deliver = (message: BackofficeMessage) =>
    window.dispatchEvent(new window.MessageEvent("message", { data: envelope(message), origin: BACKOFFICE, source: window as never }));

  return { window, sent, deliver, ...(await import("./headless.js")) };
}

/** A stand-in CMS: the exchange spends `ticket` once, and the content endpoint returns `drafts` in turn. */
function serve(ticket: string, drafts: Array<string>) {
  let spent = false;
  const fetch = vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.pathname === "/umbraco/binbraco/preview/exchange") {
      const valid = !spent && JSON.parse(String(init?.body)).ticket === ticket;
      spent = true;
      return valid ? Response.json({ credential: "C", backofficeOrigin: BACKOFFICE }) : new Response(null, { status: 401 });
    }

    const authorized = new Headers(init?.headers).get("Authorization") === "Bearer C";
    return authorized ? Response.json({ name: drafts.shift(), binbraco: true }) : new Response(null, { status: 401 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("a headless page in the Visual tab", () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
  });

  it("spends its ticket, takes it out of the address bar and shows the draft before greeting the backoffice", async () => {
    const fetch = serve("T", ["First"]);
    const { window, sent, connect, isPreview } = await open("/about/?binbraco-preview=T&tab=2");
    const shown: Array<string> = [];

    const preview = connect<Draft>({ cms: CMS, query: { expand: "properties[$all]" } })!;
    preview.onContentUpdated((draft) => {
      shown.push(draft.name);
      expect(sent()).toEqual([]);
    });
    await preview.ready;

    expect(window.location.pathname + window.location.search).toBe("/about/?tab=2");
    expect(isPreview()).toBe(true);
    expect(connect({ cms: CMS })).toBe(preview);
    expect(shown).toEqual(["First"]);
    expect(String(fetch.mock.calls[1][0])).toBe(`${CMS}/umbraco/binbraco/preview/content?expand=properties%5B%24all%5D`);
    expect(sent()).toEqual([{ type: "hello", capabilities: [], binbraco: 1 }]);
  });

  it("reads the draft again on render, and reports it rendered once the app has shown it", async () => {
    serve("T", ["First", "Second"]);
    const { sent, deliver, connect } = await open("/?binbraco-preview=T");
    let shown: () => void = () => {};
    const preview = connect<Draft>({ cms: CMS })!;
    const listener = vi.fn((draft: Draft) => draft.name === "First" ? undefined : new Promise<void>((resolve) => (shown = resolve)));
    preview.onContentUpdated(listener);
    await preview.ready;

    deliver({ type: "render", seq: 1, url: "https://site.test/" });
    await vi.waitFor(() => expect(listener).toHaveBeenLastCalledWith({ name: "Second", binbraco: true }));
    expect(sent().map((message) => message.type)).toEqual(["hello"]);

    shown();
    await vi.waitFor(() => expect(sent()).toContainEqual({ type: "rendered", seq: 1, ok: true, binbraco: 1 }));
  });

  it("hands a late listener the draft it missed", async () => {
    serve("T", ["First"]);
    const { connect } = await open("/?binbraco-preview=T");
    const preview = connect<Draft>({ cms: CMS })!;
    await preview.ready;

    const listener = vi.fn();
    preview.onContentUpdated(listener);
    expect(listener).toHaveBeenCalledWith({ name: "First", binbraco: true });
  });

  it("leaves the page alone while text is edited in place", async () => {
    serve("T", ["First", "Second"]);
    const { window, sent, deliver, connect } = await open("/?binbraco-preview=T");
    const preview = connect<Draft>({ cms: CMS })!;
    const listener = vi.fn();
    preview.onContentUpdated(listener);
    await preview.ready;
    window.document.body.innerHTML = '<h1 contenteditable="plaintext-only">Typing</h1>';

    deliver({ type: "render", seq: 1, url: "https://site.test/" });
    await vi.waitFor(() => expect(sent()).toContainEqual({ type: "rendered", seq: 1, ok: true, binbraco: 1 }));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("shows nothing and greets no one when the ticket is already spent", async () => {
    serve("T", ["First"]);
    const { sent, connect } = await open("/?binbraco-preview=used");
    const listener = vi.fn();
    const preview = connect<Draft>({ cms: CMS })!;
    preview.onContentUpdated(listener);

    await expect(preview.ready).rejects.toThrow("401");
    expect(listener).not.toHaveBeenCalled();
    expect(sent()).toEqual([]);
  });

  it("is not a preview without a ticket", async () => {
    const fetch = serve("T", []);
    const { connect, isPreview } = await open("/about/");

    expect(connect({ cms: CMS })).toBeUndefined();
    expect(isPreview()).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("a server-rendered page in the Visual tab", () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
  });

  it("renders through the app, and reports it rendered once the new draft shows", async () => {
    const { window, sent, deliver, connectRendered } = await open("/");
    let shown: () => void = () => {};
    const render = vi.fn(() => new Promise<void>((resolve) => (shown = resolve)));
    connectRendered({ backofficeOrigin: BACKOFFICE, render });
    expect(sent()).toEqual([{ type: "hello", capabilities: [], binbraco: 1 }]);

    const events: Array<string> = [];
    window.document.addEventListener("binbraco:before-render", () => events.push("before-render"));
    window.document.addEventListener("binbraco:rendered", () => events.push("rendered"));

    deliver({ type: "render", seq: 1, url: "https://site.test/" });
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce());
    expect(events).toEqual(["before-render"]);
    shown();
    await vi.waitFor(() => expect(sent()).toContainEqual({ type: "rendered", seq: 1, ok: true, binbraco: 1 }));
    expect(events).toEqual(["before-render", "rendered"]);
  });

  it("without a render, reloads and comes back where it was scrolled to, greeting the backoffice again instead", async () => {
    const { window, sent, deliver, connectRendered } = await open("/about/");
    const reload = vi.spyOn(window.location, "reload").mockImplementation(() => {});
    connectRendered({ backofficeOrigin: BACKOFFICE });
    expect(sent()).toEqual([{ type: "hello", capabilities: ["reload"], binbraco: 1 }]);
    window.scrollTo(0, 640);

    deliver({ type: "render", seq: 1, url: "https://site.test/about/" });
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(sent().map((message) => message.type)).toEqual(["hello"]);

    window.scrollTo(0, 0);
    vi.resetModules();
    const reloaded = await import("./headless.js");
    reloaded.connectRendered({ backofficeOrigin: BACKOFFICE });
    expect(window.scrollY).toBe(640);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("does not reload while text is edited in place", async () => {
    const { window, sent, deliver, connectRendered } = await open("/");
    const reload = vi.spyOn(window.location, "reload").mockImplementation(() => {});
    connectRendered({ backofficeOrigin: BACKOFFICE });
    window.document.body.innerHTML = '<h1 contenteditable="plaintext-only">Typing</h1>';

    deliver({ type: "render", seq: 1, url: "https://site.test/" });
    await vi.waitFor(() => expect(sent()).toContainEqual({ type: "rendered", seq: 1, ok: true, binbraco: 1 }));
    expect(reload).not.toHaveBeenCalled();
  });
});
