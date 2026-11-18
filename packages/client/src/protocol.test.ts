// @vitest-environment happy-dom
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MEDIA_ATTRIBUTE } from "./attributes.js";
import { changedTexts, connectPage, type PageOptions } from "./page-client.js";
import { patchText } from "./page-frame.js";
import { envelope, PROTOCOL_VERSION, receive, type BackofficeMessage, type EditorState, type PageMessage } from "./protocol.js";
import { connectRazorPage } from "./razor.js";

const BACKOFFICE = "https://cms.test";
const EMPTY: EditorState = { texts: [], markup: [], blocks: [], media: [] };
const windows: Array<Window> = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(windows.splice(0).map((window) => window.happyDOM.close()));
});

/** A page in its own window, connected to a stand-in backoffice that records what it is sent. */
function open(body: string, options: Partial<PageOptions> = {}) {
  const window = new Window({ url: "https://site.test/" });
  windows.push(window);
  const page = window.document as unknown as Document;
  page.body.innerHTML = body;
  const backoffice = { postMessage: vi.fn() };
  connectPage(page, { backoffice: { window: backoffice, origin: BACKOFFICE }, capabilities: [], render: vi.fn(async () => {}), ...options });

  const sent = () => backoffice.postMessage.mock.calls.map(([message]) => message as PageMessage);
  const deliver = (message: BackofficeMessage, from: { source?: unknown; origin?: string } = {}) =>
    window.dispatchEvent(new window.MessageEvent("message", {
      data: envelope(message),
      origin: from.origin ?? BACKOFFICE,
      source: (from.source ?? backoffice) as never,
    }));
  const click = (selector: string) =>
    page.querySelector(selector)!.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event);

  return { window, page, backoffice, sent, deliver, click };
}

const state = (texts: EditorState["texts"], rest: Partial<EditorState> = {}): EditorState => ({ ...EMPTY, texts, ...rest });

describe("receiving a message", () => {
  const event = (data: unknown, origin = BACKOFFICE, source: unknown = window) =>
    new MessageEvent("message", { data, origin, source: source as MessageEventSource });

  it("accepts a versioned message from the expected window and origin", () => {
    expect(receive(event(envelope({ type: "undo" })), window, BACKOFFICE)).toEqual({ type: "undo", binbraco: PROTOCOL_VERSION });
  });

  it("refuses another origin, another window, and data that is not a message", () => {
    expect(receive(event(envelope({ type: "undo" }), "https://evil.test"), window, BACKOFFICE)).toBeUndefined();
    expect(receive(event(envelope({ type: "undo" }), BACKOFFICE, {}), window, BACKOFFICE)).toBeUndefined();
    expect(receive(event({ type: "undo" }), window, BACKOFFICE)).toBeUndefined();
    expect(receive(event("undo"), window, BACKOFFICE)).toBeUndefined();
  });
});

describe("the page client", () => {
  it("announces its version and capabilities to the backoffice's origin only", () => {
    const { backoffice } = open("", { capabilities: ["dictionary"] });

    expect(backoffice.postMessage).toHaveBeenCalledWith({ type: "hello", capabilities: ["dictionary"], binbraco: PROTOCOL_VERSION }, BACKOFFICE);
  });

  it("edits in place from pushed state, and ignores state from anyone else", () => {
    const { page, deliver, click, sent } = open('<h1 data-binbraco-field="title">Home</h1>');

    deliver({ type: "connected", state: state([{ alias: "title", value: "Home" }]) }, { origin: "https://evil.test" });
    click("h1");
    expect(page.querySelector("h1")!.hasAttribute("contenteditable")).toBe(false);
    expect(sent()).toContainEqual(expect.objectContaining({ type: "select", target: { blockKey: undefined, alias: "title" } }));

    deliver({ type: "connected", state: state([{ alias: "title", value: "Home" }]) }, { source: {} });
    click("h1");
    expect(page.querySelector("h1")!.hasAttribute("contenteditable")).toBe(false);

    deliver({ type: "connected", state: state([{ alias: "title", value: "Home" }]) });
    click("h1");
    expect(page.querySelector("h1")!.getAttribute("contenteditable")).toBe("plaintext-only");
  });

  it("ignores a message written for another protocol version", () => {
    const { page, window, backoffice, click } = open('<h1 data-binbraco-field="title">Home</h1>');
    window.dispatchEvent(new window.MessageEvent("message", {
      data: { type: "connected", state: state([{ alias: "title", value: "Home" }]), binbraco: PROTOCOL_VERSION + 1 },
      origin: BACKOFFICE,
      source: backoffice as never,
    }));

    click("h1");
    expect(page.querySelector("h1")!.hasAttribute("contenteditable")).toBe(false);
  });

  it("shows block tools only for blocks the backoffice says it can edit", () => {
    const { page, window, deliver } = open('<div data-binbraco-block="a"></div><div data-binbraco-block="b"></div>');
    deliver({ type: "connected", state: state([], { blocks: ["a"] }) });
    const outline = page.querySelector<HTMLElement>("[data-binbraco-outline]")!;
    const hover = (selector: string) =>
      page.querySelector(selector)!.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }) as unknown as Event);

    hover('[data-binbraco-block="b"]');
    expect(outline.style.display).toBe("none");
    hover('[data-binbraco-block="a"]');
    expect(outline.style.display).toBe("block");
  });

  it("moves a block dragged by its handle beside the block it is dropped on, but never into itself", () => {
    const { page, window, deliver, sent } = open('<div data-binbraco-block="a"><div data-binbraco-block="inner"></div></div><div data-binbraco-block="b"></div>');
    deliver({ type: "connected", state: state([], { blocks: ["a", "inner", "b"] }) });
    const block = (key: string) => page.querySelector(`[data-binbraco-block="${key}"]`)!;
    block("b").getBoundingClientRect = () => ({ top: 100, bottom: 200, left: 0, right: 100, width: 100, height: 100 }) as DOMRect;
    const pointer = (type: string, y: number) =>
      handle.dispatchEvent(new window.PointerEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: y, pointerId: 1 }) as unknown as Event);
    const handle = page.querySelector<HTMLElement>("[data-binbraco-drag]")!;
    handle.setPointerCapture = () => {};
    let under = "inner";
    page.elementFromPoint = () => block(under);

    block("a").dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }) as unknown as Event);
    pointer("pointerdown", 0);
    pointer("pointermove", 0);
    expect(page.querySelector<HTMLElement>("[data-binbraco-drop]")!.style.display).toBe("none");
    under = "b";
    pointer("pointermove", 180);
    expect(page.querySelector<HTMLElement>("[data-binbraco-drop]")!.style.top).toBe("200px");
    pointer("pointerup", 180);

    expect(sent()).toContainEqual(expect.objectContaining({ type: "block-move", blockKey: "a", targetKey: "b", position: "after" }));
  });

  it("outlines what validation has messages for, and only in the scope it names", () => {
    const { page, deliver } = open(
      '<h1 data-binbraco-field="title">Home</h1><div data-binbraco-block="a"><h2 data-binbraco-field="title">A</h2></div><div data-binbraco-block="b"></div>',
    );
    const invalid = () => [...page.querySelectorAll("[data-binbraco-invalid]")].map((element) => element.textContent || element.getAttribute("data-binbraco-block"));

    deliver({ type: "invalid", targets: [{ blockKey: "a", alias: "title" }, { blockKey: "b" }] });
    expect(invalid()).toEqual(["A", "b"]);

    deliver({ type: "invalid", targets: [{ alias: "title" }] });
    expect(invalid()).toEqual(["Home"]);
  });

  it("patches pushed text changes into the page without replacing its nodes", () => {
    const { page, deliver } = open('<h1 data-binbraco-field="title">Home</h1>');
    const node = page.querySelector("h1")!.firstChild;
    deliver({ type: "connected", state: state([{ alias: "title", value: "Home" }]) });

    deliver({ type: "state", state: state([{ alias: "title", value: "Homes" }]) });

    expect(page.querySelector("h1")!.firstChild).toBe(node);
    expect(node!.nodeValue).toBe("Homes");
  });

  it("reports only the latest render, and aborts the one it replaces", async () => {
    const finish: Array<() => void> = [];
    const signals: Array<AbortSignal> = [];
    const render = vi.fn((_url: string, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<void>((resolve) => finish.push(resolve));
    });
    const { deliver, sent } = open("", { render });

    deliver({ type: "render", seq: 1, url: "/?one" });
    deliver({ type: "render", seq: 2, url: "/?two" });
    finish[1]();
    finish[0]();
    await vi.waitFor(() => expect(sent().filter((message) => message.type === "rendered")).toHaveLength(1));
    await Promise.resolve();

    expect(render).toHaveBeenCalledWith("/?two", expect.anything());
    expect(signals[0].aborted).toBe(true);
    expect(sent().filter((message) => message.type === "rendered")).toEqual([{ type: "rendered", seq: 2, ok: true, binbraco: PROTOCOL_VERSION }]);
  });

  it("says when a render failed", async () => {
    const { deliver, sent } = open("", { render: async () => Promise.reject(new Error("500")) });

    deliver({ type: "render", seq: 7, url: "/" });

    await vi.waitFor(() => expect(sent()).toContainEqual(expect.objectContaining({ type: "rendered", seq: 7, ok: false })));
  });

  it("checks and compares itself, and says when the published page could not be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url === "/published"
      ? new Response('<html><body><h1 data-binbraco-field="title">Old</h1></body></html>')
      : new Response("", { status: 500 })));
    const { page, deliver, sent } = open('<h1 data-binbraco-field="title">New</h1>');
    const inspected = () => sent().filter((message) => message.type === "inspected");

    deliver({ type: "inspect", publishedUrl: "/published" });
    await vi.waitFor(() => expect(inspected()).toHaveLength(1));
    const [first] = inspected() as Array<Extract<PageMessage, { type: "inspected" }>>;
    expect(first.changes).toEqual([expect.objectContaining({ kind: "changed", label: "New" })]);
    expect(page.querySelector("h1")!.getAttribute("data-binbraco-change")).toBe("changed");
    expect(first.issues.length).toBeGreaterThan(0);

    deliver({ type: "inspect", publishedUrl: "/gone" });
    await vi.waitFor(() => expect(inspected()).toHaveLength(2));
    expect((inspected()[1] as Extract<PageMessage, { type: "inspected" }>).changes).toBeNull();

    deliver({ type: "inspect", publishedUrl: null });
    await vi.waitFor(() => expect(inspected()).toHaveLength(3));
    expect(page.querySelector("[data-binbraco-change]")).toBeNull();
  });

  it("lets a page submit a form itself, but stops a link or a submit that would leave the page", () => {
    const { page, window } = open('<a href="/elsewhere">Away</a><form method="post"><button>Send</button></form>');
    const submit = () => {
      const event = new window.Event("submit", { bubbles: true, cancelable: true }) as unknown as Event;
      page.querySelector("form")!.dispatchEvent(event);
      return event;
    };
    const clicked = (selector: string) => {
      const event = new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event;
      page.querySelector(selector)!.dispatchEvent(event);
      return event;
    };

    expect(clicked("a").defaultPrevented).toBe(true);
    expect(clicked("button").defaultPrevented).toBe(false);
    expect(submit().defaultPrevented).toBe(true);

    let handled = false;
    page.querySelector("form")!.addEventListener("submit", (event) => {
      event.preventDefault();
      handled = true;
    });
    expect(submit().defaultPrevented).toBe(true);
    expect(handled).toBe(true);
  });

  it("asks for this page again with a GET form's query, keeping the preview, but goes nowhere else", () => {
    const { page, window } = open(`
      <form id="step"><input name="type" value="LCLLCL"><button>Next</button></form>
      <form id="other" action="/elsewhere"><button>Go</button></form>
    `);
    window.happyDOM.setURL("https://site.test/rate-request/?binbraco-preview=session");
    page.querySelector<HTMLFormElement>("#step")!.action = "/rate-request/";
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const submit = (id: string) => {
      const event = new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event;
      page.getElementById(id)!.dispatchEvent(event);
      return event;
    };

    expect(submit("step").defaultPrevented).toBe(true);
    expect(assign).toHaveBeenCalledWith("https://site.test/rate-request/?type=LCLLCL&binbraco-preview=session");
    expect(submit("other").defaultPrevented).toBe(true);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("follows a link asking for this page again, such as a form's Back, keeping the preview, but goes nowhere else", () => {
    const { page, window } = open(`
      <a id="back" href="/rate-request/"><span data-binbraco-dictionary="back">Back</span></a>
      <a id="plain" href="/rate-request/?step=2">Step 2</a>
      <a id="hash" href="#">Menu</a>
      <a id="other" href="/elsewhere">Elsewhere</a>
    `);
    window.happyDOM.setURL("https://site.test/rate-request/?step=1&binbraco-preview=session");
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const click = (element: Element) =>
      element.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event);

    click(page.querySelector("#back span")!);
    const items = [...page.querySelectorAll<HTMLElement>("[data-binbraco-menu] button")];
    expect(items.map((item) => item.textContent)).toEqual(["Translation: back", "Follow the link: Back"]);
    items[1].click();
    expect(assign).toHaveBeenLastCalledWith("https://site.test/rate-request/?binbraco-preview=session");

    click(page.querySelector("#plain")!);
    expect(assign).toHaveBeenLastCalledWith("https://site.test/rate-request/?step=2&binbraco-preview=session");

    click(page.querySelector("#hash")!);
    click(page.querySelector("#other")!);
    expect(assign).toHaveBeenCalledTimes(2);
  });

  it("finds a picked image that appears after the page has loaded", async () => {
    const { page, deliver } = open("<main></main>");
    deliver({ type: "connected", state: EMPTY });
    deliver({ type: "state", state: state([], { media: [{ alias: "photo", path: "/media/a/one.jpg" }] }) });

    const image = page.createElement("img");
    image.setAttribute("src", "/media/a/one.jpg?width=400");
    page.querySelector("main")!.append(image);

    await vi.waitFor(() => expect(image.getAttribute(MEDIA_ATTRIBUTE)).toBe("photo"));

    image.setAttribute("src", "/media/b/two.jpg");
    await vi.waitFor(() => expect(image.hasAttribute(MEDIA_ATTRIBUTE)).toBe(false));
  });
});

describe("text owned by a framework", () => {
  it("opens the form instead of editing an element that holds more than one Text node", () => {
    const { page, deliver, click, sent } = open('<h1 data-binbraco-field="title">Home<span class="badge"></span></h1><h2 data-binbraco-field="intro"></h2>');
    page.querySelector("h2")!.append(page.createTextNode("Hello"), page.createTextNode(""));
    deliver({ type: "connected", state: state([{ alias: "title", value: "Home" }, { alias: "intro", value: "Hello" }]) });

    click("h1");
    click("h2");

    expect(page.querySelector("[contenteditable]")).toBeNull();
    expect(sent().filter((message) => message.type === "select")).toHaveLength(2);
  });

  it("leaves an element alone when patching if it holds more than one node", () => {
    const { page } = open('<h1 data-binbraco-field="title">Home<span class="badge"></span></h1>');

    patchText(page, [{ alias: "title", before: "Home", after: "Away" }]);

    expect(page.querySelector("h1")!.innerHTML).toBe('Home<span class="badge"></span>');
  });

  it("puts the original Text node back on Escape and on blur, whatever typing did to it", () => {
    const { window, page, deliver, click, sent } = open('<h1 data-binbraco-field="title">Home</h1>');
    const heading = page.querySelector("h1")!;
    const node = heading.firstChild;
    deliver({ type: "connected", state: state([{ alias: "title", value: "Home" }]) });
    const key = (name: string) => heading.dispatchEvent(new window.KeyboardEvent("keydown", { key: name, bubbles: true }) as unknown as Event);

    click("h1");
    heading.replaceChildren(page.createTextNode("Typed"));
    key("Escape");
    expect(heading.firstChild).toBe(node);
    expect(node!.nodeValue).toBe("Home");
    expect(sent()).toContainEqual(expect.objectContaining({ type: "text-input", text: "Home" }));

    click("h1");
    heading.replaceChildren(page.createTextNode("Typed"));
    heading.dispatchEvent(new window.FocusEvent("blur") as unknown as Event);
    deliver({ type: "state", state: state([{ alias: "title", value: "Typed" }]) });
    click("h1");
    key("Escape");
    expect(node!.nodeValue).toBe("Typed");

    click("h1");
    heading.replaceChildren(page.createTextNode("Typed"));
    heading.dispatchEvent(new window.FocusEvent("blur") as unknown as Event);
    expect(heading.firstChild).toBe(node);
    expect(node!.nodeValue).toBe("Typed");
    expect(heading.hasAttribute("contenteditable")).toBe(false);
  });

  it("writes back what was rendered when the stored value returns to it", () => {
    const { page, deliver, click } = open('<h1 data-binbraco-field="title">\n  Home\n</h1>');
    const heading = page.querySelector("h1")!;
    const node = heading.firstChild!;
    deliver({ type: "connected", state: state([{ alias: "title", value: "Home" }]) });

    click("h1");
    node.nodeValue = "Homes";
    heading.dispatchEvent(new Event("blur"));
    deliver({ type: "state", state: state([{ alias: "title", value: "Homes" }]) });
    deliver({ type: "state", state: state([{ alias: "title", value: "Home" }]) });

    expect(heading.firstChild).toBe(node);
    expect(node.nodeValue).toBe("\n  Home\n");
  });

  it("forgets what was rendered once the page renders that node again", () => {
    const { page, deliver } = open('<h1 data-binbraco-field="title">Home</h1>');
    const node = page.querySelector("h1")!.firstChild!;
    deliver({ type: "connected", state: state([{ alias: "title", value: "Home" }]) });

    deliver({ type: "state", state: state([{ alias: "title", value: "Homes" }]) });
    node.nodeValue = "Rendered";
    deliver({ type: "state", state: state([{ alias: "title", value: "Home" }]) });

    expect(node.nodeValue).toBe("Rendered");
  });
});

describe("changed texts", () => {
  it("finds text changes on the document and in blocks", () => {
    const previous = [{ alias: "title", value: "Old" }, { blockKey: "b", alias: "heading", value: "Two" }, { alias: "same", value: "x" }];
    const current = [{ alias: "title", value: "New" }, { blockKey: "b", alias: "heading", value: "Three" }, { alias: "same", value: "x" }];

    expect(changedTexts(previous, current)).toEqual([
      { alias: "title", before: "Old", after: "New" },
      { blockKey: "b", alias: "heading", before: "Two", after: "Three" },
    ]);
  });

  it("does not mistake a block's field for the document's", () => {
    expect(changedTexts([{ alias: "heading", value: "Page" }], [{ blockKey: "b", alias: "heading", value: "Block" }])).toEqual([]);
  });
});

describe("a Razor page", () => {
  /** Each fetch answers with the next of `served`, and the last one again once they run out. */
  const razorPage = (body: string, served = ["<html><head><title>Fresh</title></head><body><h1>Rendered</h1></body></html>"]) => {
    const responses = [...served];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(responses.length > 1 ? responses.shift() : responses[0])));
    const window = new Window({ url: "https://cms.test/?binbraco-preview=x" });
    windows.push(window);
    // The page client parses in the page's own realm, as it does when it runs in the frame.
    vi.stubGlobal("DOMParser", window.DOMParser);
    const page = window.document as unknown as Document;
    page.body.innerHTML = body;
    const events: Array<string> = [];
    page.addEventListener("binbraco:before-render", () => events.push("before-render"));
    page.addEventListener("binbraco:rendered", () => events.push("rendered"));
    const posted = vi.spyOn(window, "postMessage");
    connectRazorPage(page);
    const render = () => window.dispatchEvent(new window.MessageEvent("message", {
      data: envelope({ type: "render", seq: 1, url: "/?binbraco-preview=x" }),
      origin: "https://cms.test",
      source: window as never,
    }));

    const rendered = (seq: number) =>
      vi.waitFor(() => expect(posted).toHaveBeenCalledWith(expect.objectContaining({ type: "rendered", seq }), "https://cms.test"));
    const renderAgain = (seq: number) => window.dispatchEvent(new window.MessageEvent("message", {
      data: envelope({ type: "render", seq, url: "/?binbraco-preview=x" }),
      origin: "https://cms.test",
      source: window as never,
    }));

    return { page, events, posted, render, rendered, renderAgain };
  };

  it("talks to its parent on its own origin, and fetches and morphs itself in", async () => {
    const { page, events, posted, render } = razorPage("<h1>Old</h1>");
    expect(posted).toHaveBeenCalledWith(expect.objectContaining({ type: "hello", capabilities: ["rich-text", "dictionary", "changes"] }), "https://cms.test");

    render();

    await vi.waitFor(() => expect(posted).toHaveBeenCalledWith(expect.objectContaining({ type: "rendered", seq: 1, ok: true }), "https://cms.test"));
    expect(page.body.innerHTML).toBe("<h1>Rendered</h1>");
    expect(page.title).toBe("Fresh");
    expect(events).toEqual(["before-render", "rendered"]);
  });

  it("does not morph while something is being edited", async () => {
    const { page, events, posted, render } = razorPage('<h1 contenteditable="plaintext-only">Old</h1>');

    render();

    await vi.waitFor(() => expect(posted).toHaveBeenCalledWith(expect.objectContaining({ type: "rendered", seq: 1 }), "https://cms.test"));
    expect(page.querySelector("h1")!.textContent).toBe("Old");
    expect(events).toEqual([]);
  });

  it("leaves alone what the server rendered as before, so what a script built on it stays", async () => {
    const { page, rendered, renderAgain } = razorPage('<div id="chart"></div><h1>Old</h1>', [
      '<html><body><div id="chart"></div><h1>Old</h1></body></html>',
      '<html><body><div id="chart"></div><h1>New</h1></body></html>',
      '<html><body><div id="chart"></div><h1>Newer</h1></body></html>',
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    page.querySelector("#chart")!.innerHTML = "<svg></svg>";

    renderAgain(1);
    await rendered(1);
    expect(page.body.innerHTML).toBe('<div id="chart"><svg></svg></div><h1>New</h1>');

    renderAgain(2);
    await rendered(2);
    expect(page.body.innerHTML).toBe('<div id="chart"><svg></svg></div><h1>Newer</h1>');
  });

  it("morphs an edited element back to what the server renders, though the server rendered it as before", async () => {
    const { page, rendered, renderAgain } = razorPage("<p>Short...</p>", [
      "<html><body><p>Short...</p></body></html>",
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const text = page.querySelector("p")!;
    text.setAttribute("contenteditable", "true");
    text.innerHTML = "<strong>Short</strong> and the rest";
    await Promise.resolve();
    text.removeAttribute("contenteditable");

    renderAgain(1);
    await rendered(1);
    expect(page.body.innerHTML).toBe("<p>Short...</p>");
  });

  it("morphs what the server renders differently, and keeps <noscript> content as text", async () => {
    const { page, rendered, renderAgain } = razorPage('<div id="list">Loading</div>', [
      '<html><body><div id="list">Loading</div></body></html>',
      '<html><body><div id="list">Empty</div><noscript><iframe src="/tag"></iframe></noscript></body></html>',
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));

    renderAgain(1);
    await rendered(1);
    expect(page.querySelector("#list")!.textContent).toBe("Empty");
    expect(page.querySelector("noscript")!.children).toHaveLength(0);
    expect(page.querySelector("iframe")).toBeNull();
  });
});
