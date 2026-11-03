import { fetchDraft } from "@bgunnarsson/binbraco-client";
import { enterPreview, previewHeaders, readPreview } from "@bgunnarsson/binbraco-client/server";
import { defineMiddleware } from "astro:middleware";
import { CMS, fetchItem, type Item } from "./delivery";

/** The site's stylesheet and media live on the CMS. `fetch` has decoded the body, so its encoding goes. */
async function fromCms(url: URL) {
  const response = await fetch(new URL(`${url.pathname}${url.search}`, CMS));
  const headers = new Headers(response.headers);
  headers.delete("Content-Encoding");
  headers.delete("Content-Length");
  return new Response(response.body, { status: response.status, headers });
}

/**
 * In the Visual tab's frame the first request spends its ticket and is redirected without it. After
 * that the partitioned cookie holds the grant, and every path shows the editor's draft, because a
 * page never published is framed at `/preview-<key>/`. Anywhere else the page is published content.
 */
export const onRequest = defineMiddleware(async ({ request, url, locals }, next) => {
  if (/^\/(css|media)\//.test(url.pathname)) {
    return fromCms(url);
  }

  const entered = await enterPreview(request, CMS);
  if (entered) {
    return entered;
  }

  const grant = readPreview(request);
  locals.preview = grant;
  locals.page = await (grant ? fetchDraft<Item>(CMS, grant.credential) : fetchItem(url.pathname)).catch(() => undefined);

  const response = await next();
  if (grant) {
    for (const [name, value] of Object.entries(previewHeaders(grant))) {
      response.headers.set(name, value);
    }
  }
  return response;
});
