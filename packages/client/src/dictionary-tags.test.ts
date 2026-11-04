// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { markDictionaryTags } from "./dictionary-tags.js";

const DIGITS = ["\u200B", "\u200C", "\u200D", "\u2060"];

/** As `DictionaryTag.Tag` in C# writes it. */
function tag(value: string, key: string) {
  const digits = [...new TextEncoder().encode(key)].flatMap((byte) => [6, 4, 2, 0].map((shift) => DIGITS[(byte >> shift) & 3]));
  return `${value}\u2063${digits.join("")}\u2064`;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("markDictionaryTags", () => {
  it("reads the tag C# writes", () => {
    // DictionaryTagTests's value for the key "Ö".
    expect(tag("Leita", "Ö")).toBe("Leita\u2063\u2060\u200B\u200B\u2060\u200D\u200C\u200C\u200D\u2064");
  });

  it("marks the element showing a tagged value and takes the tag out", () => {
    document.body.innerHTML = `<div class="wrap"><button type="submit"><span>${tag("Leita", "General.genSearch")}</span></button></div>`;

    markDictionaryTags(document);

    expect(document.body.innerHTML).toBe('<div class="wrap"><button type="submit"><span data-binbraco-dictionary="General.genSearch">Leita</span></button></div>');
  });

  it("tells apart keys that hold the same value", () => {
    document.body.innerHTML = `<p>${tag("Leita", "Search.button")}</p><p>${tag("Leita", "Filter.submit")}</p>`;

    markDictionaryTags(document);

    expect([...document.querySelectorAll("p")].map((p) => p.dataset.binbracoDictionary)).toEqual(["Search.button", "Filter.submit"]);
  });

  it("marks an element from an attribute, unless its text is a dictionary item's", () => {
    document.body.innerHTML = `<input placeholder="${tag("Leit", "Search.placeholder")}"><a title="${tag("Meira", "More.title")}">${tag("Lesa", "More.label")}</a>`;

    markDictionaryTags(document);

    expect(document.querySelector("input")!.outerHTML).toBe('<input placeholder="Leit" data-binbraco-dictionary="Search.placeholder" data-binbraco-dictionary-attribute="">');
    expect(document.querySelector("a")!.outerHTML).toBe('<a title="Meira" data-binbraco-dictionary="More.label">Lesa</a>');
  });

  it("leaves a template's own marker alone but strips its tag, and marks text in a field", () => {
    document.body.innerHTML = [
      `<p data-binbraco-dictionary="Explicit">${tag("Leita", "General.genSearch")}</p>`,
      `<h2 data-binbraco-field="title">${tag("Fallback", "Title.fallback")}</h2>`,
      `<div data-binbraco-field="blocks"><section data-binbraco-block="b1"><em>${tag("Nýtt", "Badge.new")}</em></section></div>`,
    ].join("");

    markDictionaryTags(document);

    expect(document.body.innerHTML).toBe([
      '<p data-binbraco-dictionary="Explicit">Leita</p>',
      '<h2 data-binbraco-field="title" data-binbraco-dictionary="Title.fallback">Fallback</h2>',
      '<div data-binbraco-field="blocks"><section data-binbraco-block="b1"><em data-binbraco-dictionary="Badge.new">Nýtt</em></section></div>',
    ].join(""));
  });

  it("strips the title without marking it", () => {
    document.title = tag("Leit", "Search.title");

    markDictionaryTags(document);

    expect(document.title).toBe("Leit");
    expect(document.querySelector("title")!.hasAttribute("data-binbraco-dictionary")).toBe(false);
  });

  it("reads a node added later on its own", () => {
    const item = document.createElement("li");
    item.textContent = tag("Engar ferðir", "Schedule.empty");

    markDictionaryTags(item);

    expect(item.outerHTML).toBe('<li data-binbraco-dictionary="Schedule.empty">Engar ferðir</li>');
  });
});
