// @vitest-environment happy-dom
import type { ContentListener, Preview } from "@bgunnarsson/binbraco-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, type App } from "vue";
import { bbField, BinbracoPreview, useBinbracoContent } from "./index.js";

type Page = { name: string; binbraco?: true };

/** Stands in for the page client's connection, so a test can hand the app drafts. */
const client = vi.hoisted(() => ({ preview: undefined as (Preview<unknown> & { listeners: Array<ContentListener<unknown>> }) | undefined }));

vi.mock("@bgunnarsson/binbraco-client", async (original) => ({
  ...(await original<object>()),
  connect: () => client.preview,
  isPreview: () => client.preview !== undefined,
}));

const Page = defineComponent({
  props: { load: { type: Function, required: true } },
  setup(props) {
    const page = useBinbracoContent(props.load as () => Promise<Page>);

    return () => {
      const { content, error } = page.value;
      return error ? h("p", "Failed") : h("h1", bbField("name", content), content?.name);
    };
  },
});

let app: App | undefined;

const settled = () => new Promise((resolve) => setTimeout(resolve));

async function render(load: () => Promise<Page>) {
  const container = document.createElement("div");
  document.body.append(container);
  app = createApp(() => h(BinbracoPreview, { cms: "https://cms.test" }, () => h(Page, { load })));
  app.mount(container);
  await settled();
  return container;
}

afterEach(() => {
  app?.unmount();
  app = undefined;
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

    let seen: string | undefined;
    await (listeners[0]({ name: "Draft", binbraco: true }) as Promise<void>).then(() => (seen = container.innerHTML));

    expect(seen).toBe('<h1 data-binbraco-field="name">Draft</h1>');
    expect(load).not.toHaveBeenCalled();
  });

  it("reports a ticket that could not be spent", async () => {
    client.preview = { listeners: [], ready: Promise.reject(new Error("401")), onContentUpdated: () => () => {} };
    const container = await render(async () => ({ name: "Published" }));

    expect(container.innerHTML).toBe("<p>Failed</p>");
  });

  it("stops listening for drafts when unmounted", async () => {
    const listeners: Array<ContentListener<unknown>> = [];
    client.preview = {
      listeners,
      ready: Promise.resolve(),
      onContentUpdated: (listener) => {
        listeners.push(listener);
        return () => listeners.splice(listeners.indexOf(listener), 1);
      },
    };
    await render(async () => ({ name: "Published" }));
    app!.unmount();
    app = undefined;

    expect(listeners).toHaveLength(0);
  });
});
