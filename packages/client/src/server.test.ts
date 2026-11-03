import { afterEach, describe, expect, it, vi } from "vitest";
import { enterPreview, PREVIEW_COOKIE, readPreview } from "./server.js";

const CMS = "https://cms.test";
const GRANT = { credential: "C", backofficeOrigin: "https://backoffice.test" };

/** A stand-in CMS whose exchange spends `ticket` once. */
function serve(ticket: string) {
  let spent = false;
  const fetch = vi.fn(async (_input: URL | string, init?: RequestInit) => {
    const valid = !spent && JSON.parse(String(init?.body)).ticket === ticket;
    spent = true;
    return valid ? Response.json(GRANT) : new Response(null, { status: 401 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function cookieOf(response: Response) {
  return response.headers.get("Set-Cookie")!.split(";")[0];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("enterPreview", () => {
  it("leaves a request without a ticket alone", async () => {
    const fetch = serve("T");

    expect(await enterPreview(new Request("https://site.test/about?page=2"), CMS)).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("spends the ticket and redirects to the same URL without it, with the grant in a partitioned cookie", async () => {
    serve("T");

    const response = (await enterPreview(new Request("https://site.test/preview-1/?page=2&binbraco-preview=T"), CMS))!;

    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/preview-1/?page=2");
    expect(response.headers.get("Set-Cookie")).toMatch(/; Path=\/; Secure; HttpOnly; SameSite=None; Partitioned$/);
    expect(response.headers.get("Content-Security-Policy")).toBe("frame-ancestors https://backoffice.test");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(readPreview(new Request("https://site.test/", { headers: { Cookie: cookieOf(response) } }))).toEqual(GRANT);
  });

  it("refuses a spent ticket", async () => {
    serve("T");
    await enterPreview(new Request("https://site.test/?binbraco-preview=T"), CMS);

    const response = (await enterPreview(new Request("https://site.test/?binbraco-preview=T"), CMS))!;

    expect(response.status).toBe(401);
    expect(response.headers.get("Set-Cookie")).toBeNull();
  });
});

describe("readPreview", () => {
  it("finds the grant among other cookies", async () => {
    const value = encodeURIComponent(JSON.stringify(GRANT));
    const request = new Request("https://site.test/", { headers: { Cookie: `theme=dark; ${PREVIEW_COOKIE}=${value}; a=b=c` } });

    expect(readPreview(request)).toEqual(GRANT);
  });

  it("finds it for the frame and the frame's own fetches, not for a page opened at the top level", () => {
    const cookie = `${PREVIEW_COOKIE}=${encodeURIComponent(JSON.stringify(GRANT))}`;
    const request = (dest: string) => new Request("https://site.test/", { headers: { Cookie: cookie, "Sec-Fetch-Dest": dest } });

    expect(readPreview(request("iframe"))).toEqual(GRANT);
    expect(readPreview(request("empty"))).toEqual(GRANT);
    expect(readPreview(request("document"))).toBeUndefined();
  });

  it("finds none for a request referred by anything but the backoffice, as a client-side navigation in a tab is", () => {
    const cookie = `${PREVIEW_COOKIE}=${encodeURIComponent(JSON.stringify(GRANT))}`;
    const request = (referrer: string) => new Request("https://site.test/about", { headers: { Cookie: cookie, Referer: referrer } });

    expect(readPreview(request("https://site.test/"))).toBeUndefined();
    expect(readPreview(request("https://elsewhere.test/"))).toBeUndefined();
    expect(readPreview(request("https://backoffice.test/umbraco/"))).toEqual(GRANT);
  });

  it("has nothing for a request without the cookie, or with one it cannot read", () => {
    expect(readPreview(new Request("https://site.test/"))).toBeUndefined();
    expect(readPreview(new Request("https://site.test/", { headers: { Cookie: `${PREVIEW_COOKIE}=%7Bbroken` } }))).toBeUndefined();
    expect(readPreview(new Request("https://site.test/", { headers: { Cookie: `${PREVIEW_COOKIE}=${encodeURIComponent("{}")}` } }))).toBeUndefined();
  });
});
