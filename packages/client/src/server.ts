import { exchangeTicket, PREVIEW_PARAMETER, type PreviewGrant } from "./headless.js";

/** Holds a server-rendered preview's grant, in the frame's partition only. */
export const PREVIEW_COOKIE = "binbraco-preview";

/**
 * What a preview response needs: the backoffice may frame it, and nothing may keep or index it.
 * A site that sets its own `frame-ancestors` must leave it off preview responses, because a browser
 * applies every policy it is sent.
 */
export function previewHeaders({ backofficeOrigin }: PreviewGrant): Record<string, string> {
  return {
    "Content-Security-Policy": `frame-ancestors ${backofficeOrigin}`,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex",
  };
}

/**
 * Spends a frame URL's ticket on the server, for Next and Astro middleware, and answers with a
 * redirect to the same URL without it. The grant goes in a partitioned cookie, so only this frame
 * inside the backoffice sends it, and a copied URL shows nothing. Undefined when the request has no
 * ticket; a spent or expired ticket gets a 401.
 */
export async function enterPreview(request: Request, cms: string): Promise<Response | undefined> {
  const url = new URL(request.url);
  const ticket = url.searchParams.get(PREVIEW_PARAMETER);
  if (!ticket) {
    return undefined;
  }

  let grant: PreviewGrant;
  try {
    grant = await exchangeTicket(cms, ticket, request.signal);
  } catch {
    return new Response("This preview has expired. Open the Visual tab again.", {
      status: 401,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  url.searchParams.delete(PREVIEW_PARAMETER);
  const cookie = `${PREVIEW_COOKIE}=${encodeURIComponent(JSON.stringify(grant))}; Path=/; Secure; HttpOnly; SameSite=None; Partitioned`;

  return new Response(null, {
    status: 303,
    headers: { ...previewHeaders(grant), Location: `${url.pathname}${url.search}`, "Set-Cookie": cookie },
  });
}

/**
 * The grant a preview request carries, or undefined for every other request. When the CMS and the
 * site share a site, such as `cms.example.is` and `www.example.is`, the frame's partition is the
 * site's own, so the editor's browser sends the cookie when it opens the site itself too. A request
 * for a top-level document is therefore never a preview, and neither is one referred by anything
 * but the backoffice, such as a client-side navigation in a tab: preview pages send no referrer.
 */
export function readPreview(request: Request): PreviewGrant | undefined {
  if (request.headers.get("Sec-Fetch-Dest") === "document") {
    return undefined;
  }

  for (const pair of request.headers.get("Cookie")?.split(";") ?? []) {
    const [name, ...value] = pair.trim().split("=");
    if (name === PREVIEW_COOKIE) {
      try {
        const grant = JSON.parse(decodeURIComponent(value.join("="))) as Partial<PreviewGrant>;
        if (typeof grant.credential === "string" && typeof grant.backofficeOrigin === "string" && referredBy(request, grant.backofficeOrigin)) {
          return { credential: grant.credential, backofficeOrigin: grant.backofficeOrigin };
        }
      } catch {
        return undefined;
      }
    }
  }

  return undefined;
}

function referredBy(request: Request, backofficeOrigin: string) {
  const referrer = request.headers.get("Referer");
  return referrer === null || (URL.canParse(referrer) && new URL(referrer).origin === backofficeOrigin);
}
