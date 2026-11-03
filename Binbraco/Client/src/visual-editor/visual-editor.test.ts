// @vitest-environment happy-dom
import type { UmbPropertyElement } from "@umbraco-cms/backoffice/property";
import { describe, expect, it, vi } from "vitest";
import { blockChain, blockData, blockField, blockKeys, blockProperty, duplicateBlock, editableMarkup, fieldValues, findBlock, moveBlock, moveBlockTo, plainText, removeBlock, setBlockField, type BlockValue } from "./block-values.js";
import { editDictionaryItem, findDictionaryItem, type DictionaryEditSteps } from "./dictionary-edit.js";
import { EditHistory } from "./edit-history.js";
import { addBlockAfter, addBlockBefore, revealField, showBlock, tabMark } from "./form-navigation.js";
import { mediaReferences } from "./media-fields.js";
import { placeToolbar } from "./preview-frame.js";
import { RenderQueue } from "./render-queue.js";
import { validationTargets } from "./validation-targets.js";

vi.mock("@umbraco-cms/backoffice/id", () => {
  let id = 0;
  return { UmbId: { new: () => `new-${++id}` } };
});

const blocks = (): BlockValue => ({
  layout: { "Umbraco.BlockList": [{ contentKey: "a", settingsKey: "s" }, { contentKey: "b" }] },
  contentData: [
    { key: "a", values: [{ alias: "heading", value: "One" }] },
    { key: "b", values: [{ alias: "heading", value: "Two" }] },
  ],
  settingsData: [{ key: "s", values: [] }],
  expose: [{ contentKey: "a" }, { contentKey: "b" }],
});

const order = (value: BlockValue) => value.layout["Umbraco.BlockList"]!.map((entry) => entry.contentKey);

describe("block values", () => {
  it("finds the property holding a block", () => {
    const found = findBlock([{ alias: "title", value: "x" }, { alias: "blocks", value: blocks() }], "b");
    expect(found).toMatchObject({ alias: "blocks" });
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

describe("block values in other block editors", () => {
  /** A grid row holding a column in an area, beside a block with a Block List in its field. */
  const grid = (): BlockValue => ({
    layout: {
      "Umbraco.BlockGrid": [
        { contentKey: "row", areas: [{ key: "area", items: [{ contentKey: "col", settingsKey: "cs" }, { contentKey: "col2" }] }] },
        { contentKey: "holder" },
      ],
    },
    contentData: [
      { key: "row", values: [] },
      { key: "col", values: [{ alias: "heading", value: "Column" }] },
      { key: "col2", values: [] },
      { key: "holder", contentTypeKey: "holder-type", values: [{ alias: "items", value: blocks() }] },
    ],
    settingsData: [{ key: "cs", values: [] }],
    expose: [{ contentKey: "row" }, { contentKey: "col" }, { contentKey: "col2" }, { contentKey: "holder" }],
  });
  const areaOrder = (value: BlockValue) => value.layout["Umbraco.BlockGrid"]![0].areas![0].items.map((entry) => entry.contentKey);
  const nested = (value: BlockValue) => blockField(value, "holder", "items") as BlockValue;

  it("finds, reads and sets blocks in a grid's areas and in another block's field", () => {
    const values = [{ alias: "grid", value: grid() }];
    expect(findBlock(values, "col")?.alias).toBe("grid");
    expect(findBlock(values, "b")?.alias).toBe("grid");
    expect(blockProperty(values, "b")).toBe("grid");
    expect(blockField(grid(), "b", "heading")).toBe("Two");
    expect(blockField(setBlockField(grid(), "b", "heading", "Deep"), "b", "heading")).toBe("Deep");
    expect(blockData(grid(), "holder")?.contentTypeKey).toBe("holder-type");
  });

  it("lists texts and toolbar blocks at every depth, but no toolbar for a Single Block", () => {
    const single = { layout: { "Umbraco.SingleBlock": [{ contentKey: "one" }] }, contentData: [{ key: "one", values: [{ alias: "title", value: "Single" }] }] };
    const values = [{ alias: "grid", value: grid() }, { alias: "single", value: single }];

    expect(fieldValues(values, plainText)).toEqual([
      { blockKey: "col", alias: "heading", value: "Column" },
      { blockKey: "a", alias: "heading", value: "One" },
      { blockKey: "b", alias: "heading", value: "Two" },
      { blockKey: "one", alias: "title", value: "Single" },
    ]);
    expect(blockKeys(values)).toEqual(["row", "col", "col2", "holder", "a", "b"]);
  });

  it("moves a dropped block beside its target only within the same list", () => {
    expect(areaOrder(moveBlockTo(grid(), "col", "col2", "after"))).toEqual(["col2", "col"]);
    expect(areaOrder(moveBlockTo(grid(), "col2", "col", "before"))).toEqual(["col2", "col"]);
    expect(order(nested(moveBlockTo(grid(), "a", "b", "after")))).toEqual(["b", "a"]);
    expect(moveBlockTo(grid(), "col", "holder", "after")).toEqual(grid());
  });

  it("moves within a grid area and within a nested list", () => {
    expect(areaOrder(moveBlock(grid(), "col2", -1))).toEqual(["col2", "col"]);
    expect(order(nested(moveBlock(grid(), "b", -1)))).toEqual(["b", "a"]);
  });

  it("removes a grid block with the blocks in its areas", () => {
    const value = removeBlock(grid(), "row");
    expect(value.layout["Umbraco.BlockGrid"]!.map((entry) => entry.contentKey)).toEqual(["holder"]);
    expect(value.contentData.map((data) => data.key)).toEqual(["holder"]);
    expect(value.settingsData).toEqual([]);
    expect(value.expose).toEqual([{ contentKey: "holder" }]);
  });

  it("duplicates a block under new keys, all the way down", () => {
    const value = duplicateBlock(grid(), "holder");
    const copy = value.layout["Umbraco.BlockGrid"]![2];
    const copiedList = blockField(value, copy.contentKey, "items") as BlockValue;
    const keys = (list: BlockValue) => list.contentData.map((data) => data.key);

    expect(copy.contentKey).not.toBe("holder");
    expect(keys(copiedList)).toHaveLength(2);
    expect(keys(copiedList)).not.toContain("a");
    expect(order(copiedList)).toEqual(keys(copiedList));
    expect(copiedList.expose!.map((item) => item.contentKey).sort()).toEqual([...keys(copiedList)].sort());

    const row = duplicateBlock(grid(), "row").layout["Umbraco.BlockGrid"]![1];
    expect(row.areas![0].items.map((entry) => entry.contentKey)).not.toContain("col");
    expect(row.areas![0].items[0].settingsKey).not.toBe("cs");
  });

  it("gives the blocks to open, outermost first, to reach a nested block", () => {
    expect(blockChain(grid(), "col")).toEqual([{ blockKey: "col" }]);
    expect(blockChain(grid(), "b")).toEqual([{ blockKey: "holder", field: "items" }, { blockKey: "b" }]);
    expect(blockChain(grid(), "missing")).toBeUndefined();
  });
});

describe("texts pushed to the page", () => {
  it("lists texts on the document and in blocks", () => {
    const values = [{ alias: "title", value: "Home" }, { alias: "blocks", value: setBlockField(blocks(), "b", "heading", "Three") }];
    expect(fieldValues(values, plainText)).toEqual([
      { alias: "title", value: "Home" },
      { blockKey: "a", alias: "heading", value: "One" },
      { blockKey: "b", alias: "heading", value: "Three" },
    ]);
  });

  it("ignores values that are not text", () => {
    expect(fieldValues([{ alias: "count", value: 1 }], plainText)).toEqual([]);
  });

  it("lists rich text that is safe to edit on the page, and every block the toolbar can act on", () => {
    const values = [{ alias: "body", value: { markup: "<p>Text</p>" } }, { alias: "blocks", value: blocks() }];
    expect(fieldValues(values, editableMarkup)).toEqual([{ alias: "body", value: "<p>Text</p>" }]);
    expect(blockKeys(values)).toEqual(["a", "b"]);
  });
});

describe("media fields", () => {
  const picked = (mediaKey: string) => [{ key: "x", mediaKey }];

  it("lists media on the document and in blocks", () => {
    const list = { contentData: [{ key: "a", values: [{ alias: "photo", value: picked("m2") }, { alias: "title", value: "x" }] }] };
    expect(mediaReferences([{ alias: "image", value: picked("m1") }, { alias: "blocks", value: list }])).toEqual([
      { alias: "image", mediaKey: "m1" },
      { blockKey: "a", alias: "photo", mediaKey: "m2" },
    ]);
  });

  it("lists the saved file of an image cropper or upload field, but not a temporary one", () => {
    const values = [
      { alias: "crop", value: { src: "/media/c/hero.jpg", crops: [] } },
      { alias: "upload", value: { src: "/media/u/file.pdf" } },
      { alias: "pending", value: { src: "", temporaryFileId: "t" } },
    ];
    expect(mediaReferences(values)).toEqual([
      { alias: "crop", path: "/media/c/hero.jpg" },
      { alias: "upload", path: "/media/u/file.pdf" },
    ]);
  });

  it("lists media in nested blocks", () => {
    const inner = { contentData: [{ key: "b", values: [{ alias: "photo", value: picked("m3") }] }] };
    const outer = { contentData: [{ key: "a", values: [{ alias: "items", value: inner }] }] };
    expect(mediaReferences([{ alias: "blocks", value: outer }])).toEqual([{ blockKey: "b", alias: "photo", mediaKey: "m3" }]);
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

describe("renders sent to the page", () => {
  it("waits for the page's hello, then sends the latest render asked for", () => {
    const renders = new RenderQueue();
    expect(renders.request("/a")).toBeUndefined();
    expect(renders.request("/b")).toBeUndefined();
    expect(renders.connect(false)).toBe(false);
    expect(renders.next()).toEqual({ seq: 1, url: "/b" });
    expect(renders.next()).toBeUndefined();
  });

  it("sends a page that renders in place every render, and counts only the latest", () => {
    const renders = new RenderQueue();
    renders.connect(false);
    expect(renders.request("/")).toEqual({ seq: 1, url: "/" });
    expect(renders.request("/")).toEqual({ seq: 2, url: "/" });
    expect(renders.rendered(1)).toBe(false);
    expect(renders.rendered(2)).toBe(true);
  });

  it("sends a page that reloads one render at a time, completed by its next hello", () => {
    const renders = new RenderQueue();
    expect(renders.connect(true)).toBe(false);
    expect(renders.request("/")).toEqual({ seq: 1, url: "/" });
    expect(renders.request("/")).toBeUndefined();
    expect(renders.request("/")).toBeUndefined();

    expect(renders.connect(true)).toBe(true);
    expect(renders.next()).toEqual({ seq: 2, url: "/" });
    expect(renders.connect(true)).toBe(true);
    expect(renders.next()).toBeUndefined();
    expect(renders.connect(true)).toBe(false);
  });

  it("knows when a reloading page owes it a hello", () => {
    const renders = new RenderQueue();
    expect(renders.reloading).toBe(false);
    renders.connect(true);
    expect(renders.reloading).toBe(false);
    renders.request("/");
    expect(renders.reloading).toBe(true);
    renders.connect(true);
    expect(renders.reloading).toBe(false);

    const inPlace = new RenderQueue();
    inPlace.connect(false);
    inPlace.request("/");
    expect(inPlace.reloading).toBe(false);
  });

  it("goes on to the next render when a reloading page answers without reloading", () => {
    const renders = new RenderQueue();
    renders.connect(true);
    renders.request("/");
    expect(renders.request("/")).toBeUndefined();
    expect(renders.rendered(1)).toBe(true);
    expect(renders.next()).toEqual({ seq: 2, url: "/" });
  });
});

describe("rich text on the page", () => {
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

  it("uses the inline button on the chosen side of the block", async () => {
    const root = form();
    const ids = clicked(root);

    await addBlockBefore(root, [{ blockKey: "b" }]);
    await addBlockAfter(root, [{ blockKey: "a" }]);
    await addBlockBefore(root, [{ blockKey: "a" }]);

    expect(ids).toEqual(["before-b", "before-b", "before-a"]);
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

  it("finds a key written in another case, but prefers the exact one", () => {
    const items = [{ id: "upper", name: "Footer.Copyright" }, { id: "exact", name: "footer.copyright" }];

    expect(findDictionaryItem(items, "FOOTER.copyright")?.id).toBe("upper");
    expect(findDictionaryItem(items, "footer.copyright")?.id).toBe("exact");
    expect(findDictionaryItem(items, "footer")).toBeUndefined();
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

describe("validation on the page", () => {
  it("places each message on the innermost block and its field, or on the document's field", () => {
    const paths = [
      "$.values[?(@.alias == 'title' && @.culture == null && @.segment == null)].value",
      "$.values[?(@.alias == 'blocks' && @.culture == null && @.segment == null)].value.contentData[?(@.key == 'a')].values[?(@.alias == 'heading')].value",
      "$.values[?(@.alias == 'blocks')].value.contentData[?(@.key == 'a')].values[?(@.alias == 'items')].value.contentData[?(@.key == 'b')]",
      "$.values[?(@.alias == 'title' && @.culture == 'is' && @.segment == null)].value",
      "$.values[?(@.alias == 'title' && @.culture == null && @.segment == null)].value",
    ];

    expect(validationTargets(paths, "en-US")).toEqual([
      { alias: "title", blockKey: undefined },
      { blockKey: "a", alias: "heading" },
      { blockKey: "b", alias: undefined },
    ]);
    expect(validationTargets([paths[3]], "is")).toEqual([{ alias: "title", blockKey: undefined }]);
  });
});
