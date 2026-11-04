// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { MEDIA_ATTRIBUTE, MEDIA_BLOCK_ATTRIBUTE } from "./attributes.js";
import { findIdentified, identify } from "./element-ids.js";
import { clearMedia, markMedia } from "./media-fields.js";
import { compareMedia, comparePages } from "./page-changes.js";
import { checkPage } from "./page-check.js";
import { connectFrame, type FrameHandlers } from "./page-frame.js";

const page = (body: string, head = "<title>Home</title>") =>
  new DOMParser().parseFromString(`<html><head>${head}</head><body>${body}</body></html>`, "text/html");

describe("media fields", () => {
  const marked = (alias: string) => document.querySelectorAll(`[${MEDIA_ATTRIBUTE}="${alias}"]`);

  const render = (body: string) => {
    document.body.innerHTML = body;
    return document;
  };

  it("finds an unmarked image in a background and in an attribute", () => {
    markMedia(render(`
      <section id="hero" style="background-image: url('/media/a/one.jpg')"></section>
      <div id="lazy" data-src="/media/b/two.jpg?width=400"></div>
    `), [{ alias: "hero", path: "/media/a/one.jpg" }, { alias: "lazy", path: "/media/b/two.jpg" }]);
    expect(document.querySelector("#hero")?.getAttribute(MEDIA_ATTRIBUTE)).toBe("hero");
    expect(document.querySelector("#lazy")?.getAttribute(MEDIA_ATTRIBUTE)).toBe("lazy");
  });

  it("finds an image behind an optimiser's encoded URL", () => {
    markMedia(render('<img id="optimised" src="/_next/image?url=%2Fmedia%2Fa%2Fone.jpg&w=640">'), [{ alias: "hero", path: "/media/a/one.jpg" }]);
    expect(document.querySelector("#optimised")?.getAttribute(MEDIA_ATTRIBUTE)).toBe("hero");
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

  it("gives an image two fields hold to each in page order, and an image inside a found link to the link's field", () => {
    markMedia(render(`
      <a id="lightbox" href="/media/a/one.jpg"><img id="thumb" src="/media/a/one.jpg?width=200"></a>
      <div id="banner" style="background-image: url('/media/a/one.jpg')"></div>
      <img id="third" src="/media/a/one.jpg">
    `), [{ alias: "gallery", path: "/media/a/one.jpg" }, { alias: "banner", path: "/media/a/one.jpg" }]);
    expect(["lightbox", "thumb", "banner", "third"].map((id) => document.getElementById(id)?.getAttribute(MEDIA_ATTRIBUTE)))
      .toEqual(["gallery", "gallery", "banner", "banner"]);
  });

  it("finds a block's image no block marker holds when only that block has it", () => {
    markMedia(render('<div id="hero" style="background-image: url(/media/a/one.jpg)"></div><img id="shared" src="/media/b/two.jpg">'), [
      { blockKey: "a", alias: "background", path: "/media/a/one.jpg" },
      { blockKey: "a", alias: "photo", path: "/media/b/two.jpg" },
      { blockKey: "b", alias: "photo", path: "/media/b/two.jpg" },
    ]);
    expect(document.querySelector("#hero")?.getAttribute(MEDIA_ATTRIBUTE)).toBe("background");
    expect(document.querySelector("#hero")?.getAttribute(MEDIA_BLOCK_ATTRIBUTE)).toBe("a");
    expect(document.querySelector("#shared")?.hasAttribute(MEDIA_ATTRIBUTE)).toBe(false);
    clearMedia(document);
    expect(document.querySelector("#hero")?.hasAttribute(MEDIA_BLOCK_ATTRIBUTE)).toBe(false);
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

  it("names the element an issue is about, so the panel can find it again", () => {
    const checked = page('<h1>A</h1><img id="photo">');
    const [issue] = checkPage(checked).filter((found) => found.elementId);
    expect(findIdentified(checked, issue.elementId!)?.id).toBe("photo");
    expect(identify(checked.querySelector("img")!)).toBe(issue.elementId);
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
    const draft = page(block("a", "New"));
    const changes = comparePages(draft, page(block("a", "Old")));
    expect(changes).toHaveLength(1);
    expect(findIdentified(draft, changes[0].elementId!)?.localName).toBe("h2");
  });

  it("does not count the ids it gives elements as changes", () => {
    const draft = page(block("a", "One"));
    identify(draft.querySelector("h2")!);
    identify(draft.querySelector("[data-binbraco-block]")!);
    expect(kinds(draft.body.innerHTML, block("a", "One"))).toEqual([]);
  });

  it("finds added, removed and moved blocks", () => {
    expect(kinds(block("b", "Two") + block("a", "One") + block("c", "New"), block("a", "One") + block("b", "Two") + block("d", "Gone")))
      .toEqual(["moved: Two", "moved: One", "added: New", "removed: Gone"]);
  });

  it("names only the block that changed when it sits inside another", () => {
    const holder = (inner: string) => `<section data-binbraco-block="row"><h2 data-binbraco-field="title">Row</h2>${inner}</section>`;
    expect(kinds(holder(block("a", "New")), holder(block("a", "Old")))).toEqual(["changed: New"]);
  });

  it("compares fields outside blocks and the page title", () => {
    const draft = page('<p data-binbraco-field="intro">New</p>', "<title>New</title>");
    const published = page('<p data-binbraco-field="intro">Old</p>', "<title>Old</title>");
    expect(comparePages(draft, published).map((change) => change.label)).toEqual(["Page title: New", "New"]);
  });

  it("lists an image swapped in a stylesheet, but not one inside an element already listed", () => {
    const style = (path: string) => `<style>.hero { background-image: url(${path}) }</style>`;
    document.head.innerHTML = style("/media/a/new.jpg");
    document.body.innerHTML = '<div class="hero"></div><p data-binbraco-field="intro"><img src="/media/b/new.jpg"></p>';
    const published = page('<div class="hero"></div><p data-binbraco-field="intro"><img src="/media/b/old.jpg"></p>', style("/media/a/old.jpg"));

    const changes = comparePages(document, published);
    const media = markMedia(document, [{ alias: "hero", path: "/media/a/new.jpg" }, { alias: "inline", path: "/media/b/new.jpg" }]);
    const found = compareMedia(media, published, changes);
    expect(found.map((change) => change.label)).toEqual(["Image: hero"]);
    expect(findIdentified(document, found[0].elementId!)?.className).toBe("hero");
    document.head.innerHTML = "";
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
    connectFrame(frame, handlers);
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
    connectFrame(frame, handlers);

    frame.addEventListener("click", (event) => event.stopPropagation());
    frame.querySelector("p")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    expect(handlers.onOutsideClick).not.toHaveBeenCalled();
  });
});

describe("block outline", () => {
  const hover = (element: Element) => element.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));

  it("stays while the pointer is on the block's tools, and leaves with it", () => {
    document.body.innerHTML = '<div data-binbraco-block="a"></div><p></p>';
    const handlers = { canEditBlock: () => true } as unknown as FrameHandlers;
    connectFrame(document, handlers);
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
    connectFrame(document, handlers);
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

  it("offers to show the block in its block list", () => {
    document.documentElement.querySelectorAll("[data-binbraco-outline], [data-binbraco-add], [data-binbraco-toolbar]").forEach((old) => old.remove());
    document.body.innerHTML = '<div data-binbraco-block="a"></div>';
    const handlers = { canEditBlock: () => true, onBlockAction: vi.fn() } as unknown as FrameHandlers;
    connectFrame(document, handlers);
    const list = document.querySelector<HTMLElement>('[data-binbraco-toolbar] [aria-label="Show in block list"]')!;
    list.addEventListener("click", (event) => event.stopPropagation());

    hover(document.querySelector("[data-binbraco-block]")!);
    list.click();
    expect(handlers.onBlockAction).toHaveBeenLastCalledWith("list", "a");
  });

  it("follows the block when something inside the page scrolls", () => {
    document.documentElement.querySelectorAll("[data-binbraco-outline], [data-binbraco-add], [data-binbraco-toolbar]").forEach((old) => old.remove());
    document.body.innerHTML = '<main><div data-binbraco-block="a"></div></main>';
    const handlers = { canEditBlock: () => true } as unknown as FrameHandlers;
    connectFrame(document, handlers);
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

describe("clicks on the page outside anything editable", () => {
  const click = (element: Element) => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    element.dispatchEvent(event);
    return event;
  };

  it("reach the page's own menus, while links still cannot leave the page", () => {
    const frame = page('<nav><button id="menu"></button><a id="link" href="/services"></a></nav><div data-binbraco-field="title"></div>');
    const handlers = { onSelect: vi.fn(), onOutsideClick: vi.fn(), storedText: () => undefined, storedMarkup: () => undefined } as unknown as FrameHandlers;
    connectFrame(frame, handlers);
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

describe("dictionary text on the page", () => {
  it("sends a click on marked text to the dictionary, not to the block around it", () => {
    const frame = page('<div data-binbraco-block="a"><span data-binbraco-dictionary="label"><b>Text</b></span></div>');
    const handlers = { onDictionary: vi.fn(), onSelect: vi.fn(), onOutsideClick: vi.fn(), storedText: () => undefined } as unknown as FrameHandlers;
    connectFrame(frame, handlers);

    frame.querySelector("b")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    expect(handlers.onDictionary).toHaveBeenCalledWith("label");
    expect(handlers.onSelect).not.toHaveBeenCalled();
  });

  const connect = (body: string) => {
    const frame = page(body);
    const handlers = {
      onDictionary: vi.fn(),
      onDocument: vi.fn(),
      onSelect: vi.fn(),
      onOutsideClick: vi.fn(),
      storedText: () => undefined,
      storedMarkup: () => undefined,
    } as unknown as FrameHandlers;
    connectFrame(frame, handlers);
    return { frame, handlers };
  };

  const click = (element: Element) =>
    element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));

  const menuItems = (frame: Document) => [...frame.querySelectorAll("[data-binbraco-menu] button")];

  it("asks which one a click means when a button's label is a translation and its link a field", () => {
    const { frame, handlers } = connect('<a data-binbraco-field="ctaLink" href="/x"><span data-binbraco-dictionary="readMore">Read more</span></a>');

    click(frame.querySelector("span")!);

    expect(menuItems(frame).map((item) => item.textContent)).toEqual(["Translation: readMore", "Field: ctaLink"]);
    expect(handlers.onDictionary).not.toHaveBeenCalled();

    (menuItems(frame)[1] as HTMLElement).click();
    expect(handlers.onSelect).toHaveBeenCalledWith({ blockKey: undefined, alias: "ctaLink" });
    expect(menuItems(frame)).toHaveLength(0);
  });

  it("asks when the field is one up from the translation", () => {
    const { frame } = connect('<div data-binbraco-dictionary="label"><a data-binbraco-field="link" href="/x"><b>Go</b></a></div>');

    click(frame.querySelector("b")!);

    expect(menuItems(frame)).toHaveLength(2);
  });

  it("opens the translation alone when the field around it holds blocks", () => {
    const { frame, handlers } = connect(
      '<div data-binbraco-field="blocks"><section data-binbraco-block="a"><span data-binbraco-dictionary="label">Text</span></section></div>',
    );

    click(frame.querySelector("span")!);

    expect(menuItems(frame)).toHaveLength(0);
    expect(handlers.onDictionary).toHaveBeenCalledWith("label");
  });

  it("opens a field on another document there, and offers it beside a translation", () => {
    const { frame, handlers } = connect([
      '<section data-binbraco-block="a"><a id="alone" data-binbraco-field="ctaLink" data-binbraco-node="k1" href="/x">Go</a></section>',
      '<a data-binbraco-field="ctaLink" data-binbraco-node="k1" href="/x"><span data-binbraco-dictionary="readMore">Read more</span></a>',
    ].join(""));

    click(frame.querySelector("#alone")!);
    expect(handlers.onDocument).toHaveBeenCalledWith("k1", "ctaLink");
    expect(handlers.onSelect).not.toHaveBeenCalled();

    click(frame.querySelector("span")!);
    expect(menuItems(frame).map((item) => item.textContent)).toEqual(["Translation: readMore", "Field: ctaLink (opens its document)"]);
    (menuItems(frame)[0] as HTMLElement).click();
    expect(handlers.onDictionary).toHaveBeenCalledWith("readMore");
  });

  it("lets a click inside a container with a translated attribute through, but not on a control", () => {
    const { frame, handlers } = connect([
      '<nav data-binbraco-dictionary="mainNav" data-binbraco-dictionary-attribute><a id="item" href="/x">Services</a>',
      '<a id="link" href="/y" data-binbraco-dictionary="open" data-binbraco-dictionary-attribute><b>Open</b></a></nav>',
    ].join(""));

    click(frame.querySelector("#item")!);
    expect(handlers.onDictionary).not.toHaveBeenCalled();

    click(frame.querySelector("b")!);
    expect(handlers.onDictionary).toHaveBeenCalledWith("open");
  });

  it("offers a dropdown's own button beside its translation, and clicks it for the page", () => {
    const { frame, handlers } = connect(
      '<button aria-haspopup="menu" data-binbraco-dictionary="offices" data-binbraco-dictionary-attribute><span>Offices</span></button>',
    );
    const opened = vi.fn();
    frame.querySelector("button")!.addEventListener("click", opened);

    click(frame.querySelector("span")!);
    expect(menuItems(frame).map((item) => item.textContent)).toEqual(["Translation: offices", "Click the button: Offices"]);
    expect(opened).not.toHaveBeenCalled();

    (menuItems(frame)[1] as HTMLElement).click();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(handlers.onDictionary).not.toHaveBeenCalled();
  });

  it("offers a form's own label and button beside their translations, so a multi-step form can be gone through", () => {
    const { frame, handlers } = connect([
      '<form><label><input id="lcl" type="radio" name="type" value="LCL"><span data-binbraco-dictionary="lcl">LCL/LCL</span></label>',
      '<button id="next"><span data-binbraco-dictionary="next">Next</span></button></form>',
    ].join(""));
    const submitted = vi.fn((event: Event) => event.preventDefault());
    frame.querySelector("form")!.addEventListener("submit", submitted);

    click(frame.querySelector('[data-binbraco-dictionary="lcl"]')!);
    expect(menuItems(frame).map((item) => item.textContent)).toEqual(["Translation: lcl", "Select: LCL/LCL"]);
    (menuItems(frame)[1] as HTMLElement).click();
    expect(frame.querySelector<HTMLInputElement>("#lcl")!.checked).toBe(true);

    click(frame.querySelector('[data-binbraco-dictionary="next"]')!);
    expect(menuItems(frame).map((item) => item.textContent)).toEqual(["Translation: next", "Click the button: Next"]);
    (menuItems(frame)[1] as HTMLElement).click();
    expect(submitted).toHaveBeenCalledTimes(1);
    expect(handlers.onDictionary).not.toHaveBeenCalled();
  });
});
