import { fetchDraft, PreviewError, type ContentQuery } from "@bgunnarsson/binbraco-client";
import { enterPreview, previewHeaders, readPreview } from "@bgunnarsson/binbraco-client/server";
import { useEffect } from "react";
import { data, useRevalidator, type MiddlewareFunction } from "react-router";

export { bbBlock, bbField } from "@bgunnarsson/binbraco-client";

/**
 * For the root route's `middleware`. Spends a frame URL's ticket and redirects to the clean URL with
 * the grant in a cookie; on every later request from the frame, page or data, lets the backoffice
 * frame the response.
 */
export function binbracoMiddleware(cms: string): MiddlewareFunction<Response> {
  return async ({ request }, next) => {
    const entered = await enterPreview(request, cms);
    if (entered) {
      return entered;
    }

    const response = await next();
    const grant = readPreview(request);
    if (grant) {
      for (const [name, value] of Object.entries(previewHeaders(grant))) {
        response.headers.set(name, value);
      }
    }
    return response;
  };
}

/**
 * The editor's draft when the request comes from the Visual tab's frame, in the Delivery API's item
 * shape, whatever path is being rendered. Undefined otherwise, so the loader reads published content.
 * A credential lapses after 30 minutes unused, which throws a 401 for the route's error boundary to
 * ask the editor to open the Visual tab again.
 */
export async function getDraft<T>(request: Request, cms: string, query?: ContentQuery): Promise<T | undefined> {
  const grant = readPreview(request);
  if (!grant) {
    return undefined;
  }

  try {
    return await fetchDraft<T>(cms, grant.credential, query, request.signal);
  } catch (error) {
    if (error instanceof PreviewError && error.status === 401) {
      throw data(null, { status: 401, headers: { "Cache-Control": "no-store" } });
    }
    throw error;
  }
}

export type BinbracoFrame = { backofficeOrigin: string; stamp: string };

/**
 * For the root loader: in the Visual tab's frame, the backoffice to talk to and a stamp that is new on
 * every run, for `<BinbracoRefresh />`. Null elsewhere.
 */
export function binbracoPreview(request: Request): BinbracoFrame | null {
  const grant = readPreview(request);
  return grant ? { backofficeOrigin: grant.backofficeOrigin, stamp: crypto.randomUUID() } : null;
}

let shown: (() => void) | undefined;
let rendering = Promise.resolve();

/**
 * For the root route, given what `binbracoPreview` returned. Connects the frame to the Visual tab once
 * the page has hydrated, and renders the draft again by revalidating the loaders when it changes. The
 * page client is imported only here, so a page outside the frame never downloads it.
 */
export function BinbracoRefresh({ backofficeOrigin, stamp }: BinbracoFrame) {
  const { revalidate } = useRevalidator();

  useEffect(() => {
    // One revalidation at a time, so the stamp that settles a render comes from loaders run after it was asked for.
    import("@bgunnarsson/binbraco-client").then(({ connectRendered }) =>
      connectRendered({
        backofficeOrigin,
        render: (signal) => {
          const render = rendering.then(() => signal.aborted ? undefined : new Promise<void>((resolve) => {
            shown = resolve;
            revalidate();
          }));
          rendering = render;
          return render;
        },
      }),
    );
    // A page connects once, with the origin it first had.
  }, []);

  // Effects run once the whole tree has committed, so the backoffice hears of the render only when the page shows it.
  useEffect(() => {
    shown?.();
    shown = undefined;
  }, [stamp]);

  return null;
}
