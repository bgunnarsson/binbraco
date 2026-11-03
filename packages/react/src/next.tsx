import { fetchDraft, type ContentQuery } from "@bgunnarsson/binbraco-client";
import { enterPreview, previewHeaders, readPreview } from "@bgunnarsson/binbraco-client/server";
import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { BinbracoRefresh } from "./next-refresh.js";

export { bbBlock, bbField } from "@bgunnarsson/binbraco-client";

/**
 * For the app's `proxy.ts`. Spends a frame URL's ticket and redirects to the clean URL with the
 * grant in a cookie; on every later request from the frame, lets the backoffice frame the response.
 */
export async function binbracoProxy(request: NextRequest, cms: string): Promise<Response> {
  const entered = await enterPreview(request, cms);
  if (entered) {
    // Next reads a proxy's redirect as an absolute URL, and fails on a path.
    const location = entered.headers.get("Location");
    if (location) {
      entered.headers.set("Location", new URL(location, request.url).href);
    }
    return entered;
  }

  const grant = readPreview(request);
  return NextResponse.next(grant && { headers: previewHeaders(grant) });
}

/** A server component has no `Request`, only its headers, which carry the cookie. */
async function currentPreview() {
  return readPreview(new Request("https://localhost/", { headers: await headers() }));
}

/**
 * The editor's draft when the request comes from the Visual tab's frame, in the Delivery API's item
 * shape, whatever path is being rendered. Undefined otherwise, so the page loads published content.
 */
export async function getDraft<T>(cms: string, query?: ContentQuery): Promise<T | undefined> {
  const grant = await currentPreview();
  return grant && fetchDraft<T>(cms, grant.credential, query);
}

/** For the root layout: in the Visual tab's frame, connects the page and re-renders it on each draft. Renders nothing elsewhere. */
export async function BinbracoPreview() {
  const grant = await currentPreview();
  return grant ? <BinbracoRefresh backofficeOrigin={grant.backofficeOrigin} stamp={crypto.randomUUID()} /> : null;
}
