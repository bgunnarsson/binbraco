import { describe, expect, it } from "vitest";
import { bbBlock, bbField } from "./markers.js";

describe("markers", () => {
  const draft = { id: "4bd02156-0000-0000-0000-000000000000", properties: { title: "Draft" }, binbraco: true };
  const published = { id: "4bd02156-0000-0000-0000-000000000000", properties: { title: "Live" } };

  it("mark what the preview content endpoint stamped", () => {
    expect(bbField("title", draft)).toEqual({ "data-binbraco-field": "title" });
    expect(bbBlock(draft)).toEqual({ "data-binbraco-block": draft.id });
  });

  it("leave published data and missing values unmarked", () => {
    expect(bbField("title", published)).toEqual({});
    expect(bbBlock(published)).toEqual({});
    expect(bbField("title", null)).toEqual({});
    expect(bbBlock(undefined)).toEqual({});
  });
});
