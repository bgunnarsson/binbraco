// @vitest-environment happy-dom
import type { ContentListener, Preview } from "@bgunnarsson/binbraco-client";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bbField, BinbracoPreview, useBinbracoContent } from "./index.js";

type Page = { name: string; binbraco?: true };

/** Stands in for the page client's connection, so a test can hand the app drafts. */
const client = vi.hoisted(() => ({ preview: undefined as (Preview<unknown> & { listeners: Array<ContentListener<unknown>> }) | undefined }));

vi.mock("@bgunnarsson/binbraco-client", async (original) => ({
  ...(await original<object>()),
  connect: () => client.preview,
  isPreview: () => client.preview !== undefined,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function App({ load }: { load: () => Promise<Page> }) {
  const { content, error } = useBinbracoContent(load, []);
  if (error) {
    return <p>Failed</p>;
  }

  return <h1 {...bbField("name", content)}>{content?.name}</h1>;
}

let root: Root | undefined;

async function render(load: () => Promise<Page>) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(<BinbracoPreview cms="https://cms.test"><App load={load} /></BinbracoPreview>));
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  client.preview = undefined;
  document.body.innerHTML = "";
});

describe("useBinbracoContent", () => {
  it("loads published content outside the Visual tab, with no markers", async () => {
    const container = await render(async () => ({ name: "Published" }));

    expect(container.innerHTML).toBe("<h1>Published</h1>");
  });

  it("shows the draft in the Visual tab without loading published content", async () => {
    const listeners: Array<ContentListener<unknown>> = [];
    client.preview = {
      listeners,
      ready: Promise.resolve(),
      onContentUpdated: (listener) => {
        listeners.push(listener);
        return () => listeners.splice(listeners.indexOf(listener), 1);
      },
    };
    const load = vi.fn(async () => ({ name: "Published" }));
    const container = await render(load);
    expect(listeners).toHaveLength(1);

    let rendered: unknown;
    await act(async () => {
      rendered = listeners[0]({ name: "Draft", binbraco: true });
    });
    let seen: string | undefined;
    await (rendered as Promise<void>).then(() => (seen = container.innerHTML));

    expect(seen).toBe('<h1 data-binbraco-field="name">Draft</h1>');
    expect(load).not.toHaveBeenCalled();
  });

  it("reports a ticket that could not be spent", async () => {
    client.preview = { listeners: [], ready: Promise.reject(new Error("401")), onContentUpdated: () => () => {} };
    const container = await render(async () => ({ name: "Published" }));

    expect(container.innerHTML).toBe("<p>Failed</p>");
  });
});
