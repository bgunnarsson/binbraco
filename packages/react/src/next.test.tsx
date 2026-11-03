import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { binbracoProxy, BinbracoPreview, getDraft } from "./next.js";
import { BinbracoRefresh } from "./next-refresh.js";

const CMS = "https://cms.test";
const GRANT = { credential: "C", backofficeOrigin: "https://backoffice.test" };
const COOKIE = `binbraco-preview=${encodeURIComponent(JSON.stringify(GRANT))}`;

/** The headers a server component sees, which `next/headers` reads from the request being rendered. */
const incoming = vi.hoisted(() => ({ headers: new Headers() }));

vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

afterEach(() => {
  incoming.headers = new Headers();
  vi.unstubAllGlobals();
});

describe("binbracoProxy", () => {
  it("spends a ticket and redirects to the clean URL with the grant in a cookie", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(GRANT)));

    const response = await binbracoProxy(new NextRequest("https://site.test/about?binbraco-preview=T"), CMS);

    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("https://site.test/about");
    expect(response.headers.get("Set-Cookie")).toContain("Partitioned");
  });

  it("lets the backoffice frame a request carrying the grant", async () => {
    const response = await binbracoProxy(new NextRequest("https://site.test/about", { headers: { Cookie: COOKIE } }), CMS);

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("Content-Security-Policy")).toBe("frame-ancestors https://backoffice.test");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("leaves every other request alone", async () => {
    const response = await binbracoProxy(new NextRequest("https://site.test/about"), CMS);

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
  });
});

describe("getDraft", () => {
  it("reads nothing outside the Visual tab", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    expect(await getDraft(CMS)).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads the draft with the cookie's credential", async () => {
    const fetch = vi.fn(async () => Response.json({ name: "Draft", binbraco: true }));
    vi.stubGlobal("fetch", fetch);
    incoming.headers = new Headers({ Cookie: COOKIE });

    const draft = await getDraft(CMS, { expand: "properties[$all]" });

    expect(draft).toEqual({ name: "Draft", binbraco: true });
    const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://cms.test/umbraco/binbraco/preview/content?expand=properties%5B%24all%5D");
    expect(init.headers).toEqual({ Authorization: "Bearer C" });
  });
});

describe("BinbracoPreview", () => {
  it("renders nothing outside the Visual tab", async () => {
    expect(await BinbracoPreview()).toBeNull();
  });

  it("connects in the Visual tab's frame with a new stamp on every render", async () => {
    incoming.headers = new Headers({ Cookie: COOKIE });

    const first = (await BinbracoPreview())!;
    const second = (await BinbracoPreview())!;

    expect(first.type).toBe(BinbracoRefresh);
    expect(first.props.backofficeOrigin).toBe("https://backoffice.test");
    expect(second.props.stamp).not.toBe(first.props.stamp);
  });
});
