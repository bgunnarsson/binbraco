# Next.js example

This repo's `CMS` site rendered by Next.js App Router with server components, and edited in the
Visual tab through `@bgunnarsson/binbraco-react/next`. It mirrors `examples/vite-react`: the same pages, blocks
and markers.

## Running it

1. Build the packages at the repo root with `pnpm install && pnpm build`. The example takes the
   packages' builds, as an installed package would, so build again after changing them.
2. Point the CMS at the frontend, for example in `CMS/appsettings.Local.json`, with the home page's
   key:

   ```json
   "Binbraco": {
     "Frontends": [ { "RootKey": "591beac8-97f7-4be4-893b-3e6615fce2e6", "Url": "https://localhost:5175" } ]
   }
   ```

3. Run the CMS, and set `CMS_URL` in `.env` to where it runs.
4. `pnpm dev` here serves the site at `https://localhost:5175` with a certificate from `mkcert`.
   Open a page under the home page in the backoffice and choose the Visual tab.

The dev server reads the CMS through Node's own `fetch`, which does not trust the CMS's development
certificate by default. `pnpm dev` runs Node with `--use-system-ca`, which trusts it once
`dotnet dev-certs https --trust` has been run. Where that is not possible, set
`NODE_TLS_REJECT_UNAUTHORIZED=0` instead, in development only.

`next start` serves HTTP only. A production build must be served over HTTPS, behind a proxy that
sets `X-Forwarded-Proto`, because the backoffice cannot frame an HTTP page.

## How it fits together

| File | What it does |
| --- | --- |
| `proxy.ts` | `binbracoProxy` spends the frame URL's ticket and redirects to the clean URL with the grant in a partitioned cookie, and lets the backoffice frame every response that carries it |
| `components/delivery.ts` | `getDraft` reads the draft with the cookie's grant; without one the page is read from the Delivery API. Any path renders the draft, since an unpublished page opens at `/preview-<key>/` |
| `app/layout.tsx` | `BinbracoPreview` connects the frame to the Visual tab and calls `router.refresh()` when the draft changes |
| `next.config.ts` | Serves the CMS's stylesheet and media from the site's origin |

The cookie is partitioned by the backoffice's site, so it keeps the preview inside the frame only
when the site is on another site than the backoffice. With both on `localhost`, as here, or on one
registrable domain, the editor's own browser also sends it to the site opened in a tab. A page
loaded in a tab is never a preview, because `readPreview` ignores top-level document requests, but
client-side navigations from that page fetch with the cookie and show the draft until the session
expires.

Markers come from `bbField` and `bbBlock`, which add attributes only to the draft's stamped
objects, so published pages have none. Navigation and project lists are always published content,
as on the Razor site.
