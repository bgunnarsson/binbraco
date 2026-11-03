// @vitest-environment happy-dom
import type { UmbPropertyElement } from "@umbraco-cms/backoffice/property";
import { describe, expect, it, vi } from "vitest";
import { blockField, blockProperty, changedTexts, duplicateBlock, editableMarkup, findBlock, moveBlock, removeBlock, setBlockField, type BlockListValue } from "./block-values.js";
import { editDictionaryItem, type DictionaryEditSteps } from "./dictionary-edit.js";
import { EditHistory } from "./edit-history.js";
import { addBlockAfter, addBlockBefore, revealField, showBlock, tabMark } from "./form-navigation.js";
import { MEDIA_ATTRIBUTE, clearMedia, markMedia, mediaReferences } from "./media-fields.js";
import { comparePages } from "./page-changes.js";
import { checkPage } from "./page-check.js";
import { connectFrame, placeToolbar, type FrameHandlers } from "./preview-frame.js";

vi.mock("@umbraco-cms/backoffice/id", () => {
  let id = 0;
  return { UmbId: { new: () => `new-${++id}` } };
});

const page = (body: string, head = "<title>Home</title>") =>
  new DOMParser().parseFromString(`<html><head>${head}</head><body>${body}</body></html>`, "text/html");

const blocks = (): BlockListValue => ({
  layout: { "Umbraco.BlockList": [{ contentKey: "a", settingsKey: "s" }, { contentKey: "b" }] },
  contentData: [
    { key: "a", values: [{ alias: "heading", value: "One" }] },
    { key: "b", values: [{ alias: "heading", value: "Two" }] },
  ],
  settingsData: [{ key: "s", values: [] }],
  expose: [{ contentKey: "a" }, { contentKey: "b" }],
});

const order = (value: BlockListValue) => value.layout["Umbraco.BlockList"]!.map((entry) => entry.contentKey);

describe("block values", () => {
  it("finds the property holding a block", () => {
    const found = findBlock([{ alias: "title", value: "x" }, { alias: "blocks", value: blocks() }], "b");
    expect(found).toMatchObject({ alias: "blocks", index: 1 });
  });

  it("moves within the list and stops at its ends", () => {
    expect(order(moveBlock(blocks(), "b", -1))).toEqual(["b", "a"]);
    expect(order(moveBlock(blocks(), "a", -1))).toEqual(["a", "b"]);
  });

  it("removes a block with its settings and exposure", () => {
    const value = removeBlock(blocks(), "a");
    expect(order(value)).toEqual(["b"]);
    expect(value.contentData.map((data) => data.key)).toEqual(["b"]);
    expect(value.settingsData).toEqual([]);
    expect(value.expose).toEqual([{ contentKey: "b" }]);
  });

  it("duplicates under new keys and exposes the copy", () => {
    const value = duplicateBlock(blocks(), "a");
    const copy = value.layout["Umbraco.BlockList"]![1];
    expect(copy.contentKey).not.toBe("a");
    expect(copy.settingsKey).not.toBe("s");
    expect(blockField(value, copy.contentKey, "heading")).toBe("One");
    expect(value.expose).toContainEqual({ contentKey: copy.contentKey });
    expect(value.settingsData).toHaveLength(2);
  });

  it("sets one field without touching the original", () => {
    const original = blocks();
    const value = setBlockField(original, "b", "heading", "Changed");
    expect(blockField(value, "b", "heading")).toBe("Changed");
    expect(blockField(original, "b", "heading")).toBe("Two");
  });
});

describe("changed texts", () => {
  it("finds text changes on the document and in blocks", () => {
    const previous = [{ alias: "title", value: "Old" }, { alias: "blocks", value: blocks() }];
    const current = [{ alias: "title", value: "New" }, { alias: "blocks", value: setBlockField(blocks(), "b", "heading", "Three") }];
    expect(changedTexts(previous, current)).toEqual([
      { alias: "title", before: "Old", after: "New" },
      { blockKey: "b", alias: "heading", before: "Two", after: "Three" },
    ]);
  });

  it("ignores values that are not text", () => {
    expect(changedTexts([{ alias: "count", value: 1 }], [{ alias: "count", value: 2 }])).toEqual([]);
  });
});

describe("media fields", () => {
  const picked = (mediaKey: string) => [{ key: "x", mediaKey }];
  const marked = (alias: string) => document.querySelectorAll(`[${MEDIA_ATTRIBUTE}="${alias}"]`);

  const render = (body: string) => {
    document.body.innerHTML = body;
    return document;
  };

  it("lists media on the document and in blocks", () => {
    const list = { contentData: [{ key: "a", values: [{ alias: "photo", value: picked("m2") }, { alias: "title", value: "x" }] }] };
    expect(mediaReferences([{ alias: "image", value: picked("m1") }, { alias: "blocks", value: list }])).toEqual([
      { alias: "image", mediaKey: "m1" },
      { blockKey: "a", alias: "photo", mediaKey: "m2" },
    ]);
  });

  it("finds an unmarked image in a background and in an attribute", () => {
    markMedia(render(`
      <section id="hero" style="background-image: url('/media/a/one.jpg')"></section>
      <div id="lazy" data-src="/media/b/two.jpg?width=400"></div>
    `), [{ alias: "hero", path: "/media/a/one.jpg" }, { alias: "lazy", path: "/media/b/two.jpg" }]);
    expect(document.querySelector("#hero")?.getAttribute(MEDIA_ATTRIBUTE)).toBe("hero");
    expect(document.querySelector("#lazy")?.getAttribute(MEDIA_ATTRIBUTE)).toBe("lazy");
  });

  it("leaves a template's marker alone but looks inside the field holding the blocks", () => {
    markMedia(render(`
      <img data-binbraco-field="image" src="/media/a/one.jpg">
      <div data-binbraco-field="blocks"><div data-binbraco-block="a"><img src="/media/a/one.jpg"></div></div>
    `), [{ alias: "image", path: "/media/a/one.jpg" }, { blockKey: "a", alias: "photo", path: "/media/a/one.jpg" }]);
    expect(marked("image")).toHaveLength(0);
    expect(marked("photo")).toHaveLength(1);
  });

  it("keeps a block's image to that block, and clears on request", () => {
    const fields = [{ blockKey: "a", alias: "first", path: "/media/a/one.jpg" }, { blockKey: "b", alias: "second", path: "/media/a/one.jpg" }];
    markMedia(render('<div data-binbraco-block="b"><img src="/media/a/one.jpg"></div>'), fields);
    expect(marked("first")).toHaveLength(0);
    expect(marked("second")).toHaveLength(1);
    clearMedia(document);
    expect(marked("second")).toHaveLength(0);
  });
});

describe("edit history", () => {
  it("undoes and redoes, and a new edit drops the redo stack", () => {
    const history = new EditHistory<Array<number>>();
    history.record([1]);
    history.record([2]);
    history.record([2]);
    history.record([3]);
    expect(history.undo()).toEqual([2]);
    expect(history.undo()).toEqual([1]);
    expect(history.undo()).toBeUndefined();
    expect(history.redo()).toEqual([2]);
    history.record([4]);
    expect(history.canRedo).toBe(false);
  });
});

describe("page check", () => {
  const messages = (body: string, head?: string) => checkPage(page(body, head)).map((issue) => issue.message);

  it("passes a sound page", () => {
    const head = '<title>Home</title><meta name="description" content="About us">';
    expect(checkPage(page('<h1>Hi</h1><h2>There</h2><img alt="A house"><a href="/x">Our projects</a>', head))).toEqual([]);
  });

  it("flags headings, alt text and links", () => {
    const found = messages('<h2>A</h2><h4>B</h4><div data-binbraco-field="image"><img alt=""></div><img><a href="#">Read more</a><a href="/y"></a>');
    expect(found).toEqual(expect.arrayContaining([
      "The page has no main heading (h1).",
      '"B" skips from h2 to h4.',
      "An image has no alt text.",
      "An image editors choose has empty alt text, so screen readers skip it.",
      '"Read more" does not say where the link goes.',
      'The link "Read more" goes nowhere.',
      "A link has no text.",
      "The page has no meta description.",
    ]));
  });

  it("treats empty alt outside a field as decorative", () => {
    expect(messages('<h1>A</h1><img alt="">', '<title>x</title><meta name="description" content="y">')).toEqual([]);
  });
});

describe("page changes", () => {
  const block = (key: string, heading: string) =>
    `<div data-binbraco-block="${key}"><h2 data-binbraco-field="heading">${heading}</h2></div>`;
  const kinds = (draft: string, published: string) =>
    comparePages(page(draft), page(published)).map(({ kind, label }) => `${kind}: ${label}`);

  it("reports nothing for identical pages", () => {
    expect(kinds(block("a", "One"), block("a", "One"))).toEqual([]);
  });

  it("names the changed field inside a block", () => {
    const changes = comparePages(page(block("a", "New")), page(block("a", "Old")));
    expect(changes).toHaveLength(1);
    expect(changes[0].element?.localName).toBe("h2");
  });

  it("finds added, removed and moved blocks", () => {
    expect(kinds(block("b", "Two") + block("a", "One") + block("c", "New"), block("a", "One") + block("b", "Two") + block("d", "Gone")))
      .toEqual(["moved: Two", "moved: One", "added: New", "removed: Gone"]);
  });

  it("compares fields outside blocks and the page title", () => {
    const draft = page('<p data-binbraco-field="intro">New</p>', "<title>New</title>");
    const published = page('<p data-binbraco-field="intro">Old</p>', "<title>Old</title>");
    expect(comparePages(draft, published).map((change) => change.label)).toEqual(["Page title: New", "New"]);
  });
});

describe("rich text on the page", () => {
  const open = (markup: string | undefined) => {
    const frame = page('<div data-binbraco-field="text"><p><a href="/real-url">Link</a></p></div><p id="outside"></p>');
    const handlers = {
      onSelect: vi.fn(),
      onRichText: vi.fn(),
      onOutsideClick: vi.fn(),
      storedText: () => undefined,
      storedMarkup: () => markup,
    } as unknown as FrameHandlers;
    connectFrame({ contentDocument: frame } as HTMLIFrameElement, handlers);
    frame.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    return { frame, handlers };
  };

  it("hands the stored markup to the editor, not the rendered page", () => {
    const { frame, handlers } = open("<p>Stored</p>");

    expect(handlers.onRichText).toHaveBeenCalledWith(
      { blockKey: undefined, alias: "text" },
      frame.querySelector("[data-binbraco-field]"),
      "<p>Stored</p>",
    );
    expect(handlers.onSelect).not.toHaveBeenCalled();
  });

  it("opens the form when the text cannot be edited here", () => {
    const { handlers } = open(undefined);

    expect(handlers.onRichText).not.toHaveBeenCalled();
    expect(handlers.onSelect).toHaveBeenCalled();
  });

  it("does not count a click inside the editor as a click outside it", () => {
    const frame = page('<div contenteditable="true"><p>Text</p></div>');
    const handlers = { onOutsideClick: vi.fn() } as unknown as FrameHandlers;
    connectFrame({ contentDocument: frame } as HTMLIFrameElement, handlers);

    frame.addEventListener("click", (event) => event.stopPropagation());
    frame.querySelector("p")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    expect(handlers.onOutsideClick).not.toHaveBeenCalled();
  });

  it("keeps text with an embedded block in the form", () => {
    expect(editableMarkup({ markup: "<p>Text</p>" })).toBe("<p>Text</p>");
    expect(editableMarkup({ markup: '<umb-rte-block data-content-key="a"></umb-rte-block>' })).toBeUndefined();
    expect(editableMarkup("<p>Text</p>")).toBeUndefined();
  });
});

describe("rich text toolbar position", () => {
  const frame = { top: 100, bottom: 700, left: 20, right: 820 };
  const toolbar = { width: 300, height: 50 };
  const target = (top: number, bottom: number, left = 40, right = 400) => ({ top, bottom, left, right });

  it("sits directly above the text, in the frame's place on the page", () => {
    expect(placeToolbar(target(200, 300), frame, toolbar)).toEqual({ top: 242, left: 60 });
  });

  it("goes below the text when there is no room above", () => {
    expect(placeToolbar(target(10, 120), frame, toolbar).top).toBe(228);
  });

  it("stays in the frame when the text is taller than the frame", () => {
    expect(placeToolbar(target(-400, 1200), frame, toolbar).top).toBe(642);
  });

  it("does not run off the frame's right edge", () => {
    expect(placeToolbar(target(200, 300, 700, 800), frame, toolbar).left).toBe(512);
  });
});

describe("block outline", () => {
  const hover = (element: Element) => element.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));

  it("stays while the pointer is on the block's tools, and leaves with it", () => {
    document.body.innerHTML = '<div data-binbraco-block="a"></div><p></p>';
    const handlers = { canEditBlock: () => true } as unknown as FrameHandlers;
    connectFrame({ contentDocument: document } as HTMLIFrameElement, handlers);
    const outline = document.querySelector<HTMLElement>("[data-binbraco-outline]")!;

    hover(document.querySelector("[data-binbraco-block]")!);
    expect(outline.style.display).toBe("block");

    hover(document.querySelector("[data-binbraco-toolbar] button")!);
    expect(outline.style.display).toBe("block");

    hover(document.querySelector("p")!);
    expect(outline.style.display).toBe("none");
  });

  it("offers a + on the block's top and bottom borders that keeps the outline and reports its side", () => {
    document.documentElement.querySelectorAll("[data-binbraco-outline], [data-binbraco-add], [data-binbraco-toolbar]").forEach((old) => old.remove());
    document.body.innerHTML = '<div data-binbraco-block="a"></div>';
    const handlers = { canEditBlock: () => true, onBlockAction: vi.fn() } as unknown as FrameHandlers;
    connectFrame({ contentDocument: document } as HTMLIFrameElement, handlers);
    const outline = document.querySelector<HTMLElement>("[data-binbraco-outline]")!;
    const block = document.querySelector("[data-binbraco-block]")!;
    vi.spyOn(block, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 300, 100, 50));
    const [above, below] = document.querySelectorAll<HTMLElement>("[data-binbraco-add]");
    const stop = (event: Event) => event.stopPropagation();
    above!.addEventListener("click", stop);
    below!.addEventListener("click", stop);

    hover(block);
    expect([above!.style.left, above!.style.top]).toEqual(["60px", "300px"]);
    expect([below!.style.left, below!.style.top]).toEqual(["60px", "350px"]);

    hover(above!);
    expect(outline.style.display).toBe("block");

    above!.click();
    expect(handlers.onBlockAction).toHaveBeenLastCalledWith("add-above", "a");

    hover(block);
    below!.click();
    expect(handlers.onBlockAction).toHaveBeenLastCalledWith("add-below", "a");
  });

  it("follows the block when something inside the page scrolls", () => {
    document.documentElement.querySelectorAll("[data-binbraco-outline], [data-binbraco-add], [data-binbraco-toolbar]").forEach((old) => old.remove());
    document.body.innerHTML = '<main><div data-binbraco-block="a"></div></main>';
    const handlers = { canEditBlock: () => true } as unknown as FrameHandlers;
    connectFrame({ contentDocument: document } as HTMLIFrameElement, handlers);
    const outline = document.querySelector<HTMLElement>("[data-binbraco-outline]")!;
    const block = document.querySelector("[data-binbraco-block]")!;
    const bounds = vi.spyOn(block, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 300, 100, 50));

    hover(block);
    expect(outline.style.top).toBe("300px");

    bounds.mockReturnValue(new DOMRect(10, 120, 100, 50));
    document.querySelector("main")!.dispatchEvent(new Event("scroll"));
    expect(outline.style.top).toBe("120px");
  });
});

describe("adding a block from the page", () => {
  const form = () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <uui-button-inline-create id="before-a"><button></button></uui-button-inline-create>
      <umb-block-list-entry id="a"></umb-block-list-entry>
      <uui-button-inline-create id="before-b"><button></button></uui-button-inline-create>
      <umb-block-list-entry id="b"></umb-block-list-entry>`;
    for (const key of ["a", "b"]) {
      (root.querySelector(`#${key}`) as HTMLElement & { contentKey: string }).contentKey = key;
    }
    return root;
  };

  const clicked = (root: HTMLElement) => {
    const ids: Array<string> = [];
    root.addEventListener("click", (event) => ids.push((event.target as Element).parentElement!.id));
    return ids;
  };

  it("uses the inline button on the chosen side of the block", () => {
    const root = form();
    const ids = clicked(root);

    addBlockBefore(root, "b");
    addBlockAfter(root, "a");
    addBlockBefore(root, "a");

    expect(ids).toEqual(["before-b", "before-b", "before-a"]);
  });
});

describe("clicks on the page outside anything editable", () => {
  const click = (element: Element) => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    element.dispatchEvent(event);
    return event;
  };

  it("reach the page's own menus, while links still cannot leave the page", () => {
    const frame = page('<nav><button id="menu"></button><a id="link" href="/services"></a></nav><div data-binbraco-field="title"></div>');
    const handlers = { onSelect: vi.fn(), onOutsideClick: vi.fn(), storedText: () => undefined, storedMarkup: () => undefined } as unknown as FrameHandlers;
    connectFrame({ contentDocument: frame } as HTMLIFrameElement, handlers);
    frame.documentElement.addEventListener("click", (event) => event.stopPropagation());
    const opened = vi.fn();
    frame.querySelector("#menu")!.addEventListener("click", opened);
    const followed = vi.fn();
    frame.querySelector("#link")!.addEventListener("click", followed);

    expect(click(frame.querySelector("#menu")!).defaultPrevented).toBe(false);
    expect(opened).toHaveBeenCalled();
    expect(click(frame.querySelector("#link")!).defaultPrevented).toBe(true);
    expect(followed).toHaveBeenCalled();
    expect(handlers.onSelect).not.toHaveBeenCalled();

    click(frame.querySelector("[data-binbraco-field]")!);
    expect(handlers.onSelect).toHaveBeenCalled();
  });
});

describe("dictionary edits", () => {
  const steps = (overrides: Partial<DictionaryEditSteps> = {}): DictionaryEditSteps => ({
    find: vi.fn(async () => "id"),
    warn: vi.fn(async () => true),
    open: vi.fn(async () => true),
    ...overrides,
  });

  it("warns before it opens the dialog", async () => {
    const calls: Array<string> = [];
    const result = await editDictionaryItem("key", steps({
      warn: async () => (calls.push("warn"), true),
      open: async () => (calls.push("open"), true),
    }));

    expect(calls).toEqual(["warn", "open"]);
    expect(result).toBe("saved");
  });

  it("never opens the dialog when the warning is declined", async () => {
    const declined = steps({ warn: async () => false });

    expect(await editDictionaryItem("key", declined)).toBe("cancelled");
    expect(declined.open).not.toHaveBeenCalled();
  });

  it("goes straight to the dialog once the warning is dismissed", async () => {
    localStorage.setItem("binbraco.visualEditor.dictionaryWarningDismissed", "true");
    const dismissed = steps();

    expect(await editDictionaryItem("key", dismissed)).toBe("saved");
    expect(dismissed.warn).not.toHaveBeenCalled();
    expect(dismissed.open).toHaveBeenCalledWith("id");

    localStorage.removeItem("binbraco.visualEditor.dictionaryWarningDismissed");
  });

  it("does not warn about an item the editor cannot reach", async () => {
    const missing = steps({ find: async () => undefined });

    expect(await editDictionaryItem("key", missing)).toBe("unavailable");
    expect(missing.warn).not.toHaveBeenCalled();
  });

  it("sends a click on marked text to the dictionary, not to the block around it", () => {
    const frame = page('<div data-binbraco-block="a"><span data-binbraco-dictionary="label"><b>Text</b></span></div>');
    const handlers = { onDictionary: vi.fn(), onSelect: vi.fn(), onOutsideClick: vi.fn(), storedText: () => undefined } as unknown as FrameHandlers;
    connectFrame({ contentDocument: frame } as HTMLIFrameElement, handlers);

    frame.querySelector("b")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    expect(handlers.onDictionary).toHaveBeenCalledWith("label");
    expect(handlers.onSelect).not.toHaveBeenCalled();
  });
});

describe("form tabs", () => {
  const containers = [
    { id: "content", name: "Content", type: "Tab", parent: null },
    { id: "banner", name: "Page Banner", type: "Tab", parent: null },
    { id: "text", name: "Text", type: "Group", parent: { id: "banner" } },
    { id: "loose", name: "Loose", type: "Group", parent: null },
  ];

  it("finds the tab of a property in a tab or in one of its groups", () => {
    expect(tabMark(containers, "content")).toBe("content-tab:tab/content");
    expect(tabMark(containers, "text")).toBe("content-tab:tab/page-banner");
  });

  it("treats a root group and a property without a container as the root tab", () => {
    expect(tabMark(containers, "loose")).toBe("content-tab:root");
    expect(tabMark(containers, undefined)).toBe("content-tab:root");
  });

  it("finds the property of a block of any editor", () => {
    const values = [
      { alias: "title", value: "Home" },
      { alias: "empty", value: null },
      { alias: "grid", value: { layout: { "Umbraco.BlockGrid": [{ contentKey: "g" }] }, contentData: [{ key: "g" }] } },
    ];

    expect(blockProperty(values, "g")).toBe("grid");
    expect(blockProperty(values, "missing")).toBeUndefined();
  });

  it("switches to the tab holding a block and waits for it to render", async () => {
    const form = document.createElement("div");
    const tab = document.createElement("uui-tab");
    tab.setAttribute("data-mark", "content-tab:tab/content");
    const link = document.createElement("a");
    tab.append(link);
    form.append(tab);

    const entry = document.createElement("div") as HTMLElement & { contentKey?: string };
    entry.contentKey = "a";
    link.addEventListener("click", () => {
      requestAnimationFrame(() => form.append(entry));
    });
    const click = vi.spyOn(link, "click");

    const structure = {
      getPropertyStructureByAlias: async () => ({ container: { id: "content" } }),
      getContentTypes: () => [{ containers }],
    } as unknown as Parameters<typeof showBlock>[1];

    await showBlock(form, structure, "a", "blocks");
    expect(click).toHaveBeenCalledOnce();
    expect(form.contains(entry)).toBe(true);

    await showBlock(form, structure, "a", "blocks");
    expect(click).toHaveBeenCalledOnce();
  });

  it("puts the cursor in a field whose input renders after the property", async () => {
    const form = document.createElement("div");
    document.body.append(form);
    const property = document.createElement("umb-property") as UmbPropertyElement;
    property.alias = "bannerTitle";
    form.append(property);

    const input = document.createElement("input");
    requestAnimationFrame(() => (property.shadowRoot ?? property).append(input));

    await revealField(form, "bannerTitle");
    expect((property.shadowRoot ?? document).activeElement).toBe(input);
    form.remove();
  });
});
