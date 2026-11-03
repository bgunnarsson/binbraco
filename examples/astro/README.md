# Astro example

This repo's `CMS` site, rendered on the server by Astro through the Delivery API, and editable in
the Visual tab. It mirrors `examples/vite-react`: the same pages and blocks, marked with `bbField`
and `bbBlock` on the same elements. The project list's projects are a React island with a sector
filter.

It uses `@bgunnarsson/binbraco-client` directly; Astro needs no adapter package.

| File | What it does |
| --- | --- |
| `src/middleware.ts` | Serves the CMS's stylesheet and media from the site's origin. Spends a frame URL's ticket with `enterPreview` and redirects to the clean URL with the grant in a partitioned cookie. After that, `readPreview` finds the grant, the page is the draft from `fetchDraft` whatever the path, and the response gets `previewHeaders`. Without a grant the page is published content from the Delivery API |
| `src/components/Preview.astro` | Rendered only in preview. Its script calls `connectRendered` with no `render`, so the page reloads on every draft change and keeps its scroll position |
| `src/pages/[...path].astro` | The one route. Any path renders, because a page never published is framed at `/preview-<key>/` |

## Run it

1. Configure the CMS to send its site to this frontend, for example with environment variables, so
   nothing is committed:

   ```sh
   Binbraco__Frontends__0__RootKey=591beac8-97f7-4be4-893b-3e6615fce2e6 \
   Binbraco__Frontends__0__Url=https://localhost:5176 \
   dotnet run --project CMS
   ```

   The content index must be built for the Delivery API's query endpoints, which the navigation and
   project lists use.

2. Point the example at the CMS in `.env` (`CMS_URL`, `https://localhost:44354` by default), or
   override it in the environment.

3. Run `pnpm install` at the repo root, then `pnpm dev` here. Astro 7's dev server runs in the
   background; stop it with `pnpm astro dev stop`. It serves `https://localhost:5176`.

The root `pnpm test` and `pnpm build` skip examples. `pnpm build` here type-checks and builds the
Node server into `dist`, and `pnpm start` runs it on HTTP port 4321 (set `PORT` and `HOST` to
change it). The backoffice can frame it only over HTTPS, so put a TLS proxy in front.

## Dev only

- **HTTPS.** The backoffice is HTTPS and cannot frame an HTTP page, so the dev server uses
  `@vitejs/plugin-basic-ssl`'s self-signed certificate. Accept it once in the browser by opening
  `https://localhost:5176` directly.
- **The CMS's certificate.** The server calls the CMS, whose ASP.NET Core development certificate
  Node does not trust by default. `pnpm dev` and `pnpm start` run Node with `--use-system-ca`, so it trusts the
  certificate once `dotnet dev-certs https --trust` has put it in the system store. Nothing turns TLS
  checks off. On Windows, set `NODE_OPTIONS=--use-system-ca` yourself and run `astro dev`.

## In the Visual tab

- The frame loads `https://localhost:5176/<path>?binbraco-preview=<ticket>`; the middleware answers
  with a redirect to `/<path>`. A copied frame URL gets a 401 once its ticket is spent, and the clean
  URL outside the frame has no cookie, so it shows published content.
- Plain text is edited in place and typing in the form is patched in place at once. The reload that
  follows shows the server's render of the draft.
- Rich text and dictionary items open the form; Changes is not offered (phase 6).
- The preview script waits for islands that hydrate on load before connecting, because Page Check
  and found images add attributes React would report as a hydration mismatch. An island that
  hydrates later, such as with `client:visible`, can still log that warning in development.
- Safari may refuse the partitioned cookie when the CMS and the frontend are on different sites;
  see the risks in `docs/headless-frontends-plan.md`.
