// @vitest-environment happy-dom
import type { RenderedOptions } from "@bgunnarsson/binbraco-client";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { BinbracoRefresh } from "./next-refresh.js";

/** Stands in for the page client's connection and Next's router, so a test can ask for renders and answer them. */
const page = vi.hoisted(() => ({ options: undefined as RenderedOptions | undefined, refresh: vi.fn() }));

vi.mock("@bgunnarsson/binbraco-client", async (original) => ({
  ...(await original<object>()),
  connectRendered: (options: RenderedOptions) => (page.options = options),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: page.refresh }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const root = createRoot(document.createElement("div"));

/** What the server sends after a refresh: the same origin and a stamp of its own. */
const serve = (stamp: string) => act(async () => root.render(<BinbracoRefresh backofficeOrigin="https://backoffice.test" stamp={stamp} />));

/** Whether `promise` has settled once pending work has run. */
async function settled(promise: Promise<unknown>) {
  let done = false;
  promise.then(() => (done = true));
  await act(async () => {});
  return done;
}

const render = () => page.options!.render!(new AbortController().signal);

beforeAll(() => serve("first"));

describe("BinbracoRefresh", () => {
  it("connects with the backoffice's origin", () => {
    expect(page.options?.backofficeOrigin).toBe("https://backoffice.test");
  });

  it("settles a render only once the server's next output has committed", async () => {
    const rendered = render();
    await act(async () => {});
    expect(page.refresh).toHaveBeenCalledTimes(1);
    expect(await settled(rendered)).toBe(false);

    await serve("second");

    expect(await settled(rendered)).toBe(true);
  });

  it("settles when the refreshed output is identical but for the stamp", async () => {
    const rendered = render();
    await act(async () => {});

    await serve("third");

    expect(await settled(rendered)).toBe(true);
  });

  it("refreshes again only once the refresh in flight has committed", async () => {
    page.refresh.mockClear();
    const older = new AbortController();
    const first = page.options!.render!(older.signal);
    await act(async () => {});
    older.abort();
    const second = render();
    await act(async () => {});
    expect(page.refresh).toHaveBeenCalledTimes(1);

    await serve("fourth");
    expect(await settled(first)).toBe(true);
    expect(await settled(second)).toBe(false);
    expect(page.refresh).toHaveBeenCalledTimes(2);

    await serve("fifth");
    expect(await settled(second)).toBe(true);
  });

  it("skips the refresh of a render dropped while it waited", async () => {
    page.refresh.mockClear();
    const first = render();
    await act(async () => {});
    const dropped = new AbortController();
    const second = page.options!.render!(dropped.signal);
    dropped.abort();
    const third = render();

    await serve("sixth");
    expect(await settled(first)).toBe(true);
    expect(await settled(second)).toBe(true);
    expect(page.refresh).toHaveBeenCalledTimes(2);

    await serve("seventh");
    expect(await settled(third)).toBe(true);
  });
});
