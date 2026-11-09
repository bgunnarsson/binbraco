import type { MiddlewareFunction } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { binbracoMiddleware, binbracoPreview, getDraft } from "./react-router.js";

const CMS = "https://cms.test";
const GRANT = { credential: "C", backofficeOrigin: "https://backoffice.test" };
const COOKIE = `binbraco-preview=${encodeURIComponent(JSON.stringify(GRANT))}`;

afterEach(() => vi.unstubAllGlobals());

/** Runs the middleware for `request` in front of a route that answers "page". */
async function run(request: Request) {
  const next = vi.fn(async () => new Response("page"));
  const middleware = binbracoMiddleware(CMS);
  const response = await middleware({ request } as Parameters<MiddlewareFunction<Response>>[0], next);
  return { response: response as Response, next };
}

describe("binbracoMiddleware", () => {
  it("spends a ticket and redirects to the clean URL with the grant in a cookie", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(GRANT)));

    const { response, next } = await run(new Request("https://site.test/about?binbraco-preview=T"));

    expect(next).not.toHaveBeenCalled();
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/about");
    expect(response.headers.get("Set-Cookie")).toContain("Partitioned");
  });

  it("lets the backoffice frame a response to the frame", async () => {
    const { response } = await run(new Request("https://site.test/about", { headers: { Cookie: COOKIE } }));

    expect(await response.text()).toBe("page");
    expect(response.headers.get("Content-Security-Policy")).toBe("frame-ancestors https://backoffice.test");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("leaves every other request alone", async () => {
    const { response } = await run(new Request("https://site.test/about"));

    expect(response.headers.get("Content-Security-Policy")).toBeNull();
  });
});

describe("getDraft", () => {
  it("reads nothing outside the Visual tab", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    expect(await getDraft(new Request("https://site.test/"), CMS)).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads the draft with the cookie's credential", async () => {
    const fetch = vi.fn(async () => Response.json({ name: "Draft", binbraco: true }));
    vi.stubGlobal("fetch", fetch);

    const draft = await getDraft(new Request("https://site.test/", { headers: { Cookie: COOKIE } }), CMS, { expand: "properties[$all]" });

    expect(draft).toEqual({ name: "Draft", binbraco: true });
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://cms.test/umbraco/binbraco/preview/content?expand=properties%5B%24all%5D");
    expect(init.headers).toEqual({ Authorization: "Bearer C" });
  });

  it("throws a 401 for the error boundary when the credential has lapsed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 401 })));

    const thrown = await getDraft(new Request("https://site.test/", { headers: { Cookie: COOKIE } }), CMS).catch((error: unknown) => error);

    expect((thrown as { init: ResponseInit }).init.status).toBe(401);
  });

  it("lets any other failure through", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));

    await expect(getDraft(new Request("https://site.test/", { headers: { Cookie: COOKIE } }), CMS)).rejects.toThrow("failed with 500");
  });
});

describe("binbracoPreview", () => {
  it("is null outside the Visual tab", () => {
    expect(binbracoPreview(new Request("https://site.test/"))).toBeNull();
  });

  it("gives the backoffice's origin and a new stamp on every run", () => {
    const request = new Request("https://site.test/", { headers: { Cookie: COOKIE } });

    const first = binbracoPreview(request)!;
    const second = binbracoPreview(request)!;

    expect(first.backofficeOrigin).toBe("https://backoffice.test");
    expect(second.stamp).not.toBe(first.stamp);
  });
});
