# Vite + Vue example

This repo's `CMS` site, rendered in the browser by Vue through the Delivery API, and editable in
the Visual tab. It mirrors `examples/vite-react`: the same pages and blocks, marked with `bbField`
and `bbBlock` on the same elements.

| File | What it does |
| --- | --- |
| `src/main.ts` | Wraps the router in `<BinbracoPreview>`, which spends a frame URL's ticket in the browser and holds the draft |
| `src/Site.vue` | The one route. `useBinbracoContent` gives the draft in the Visual tab whatever the path, because a page never published is framed at `/preview-<key>/`, and published content otherwise |
| `src/delivery.ts` | Delivery API calls, through the dev server's proxy, and `usePublished` for what the editor never overlays, such as navigation |

## Run it

1. Configure the CMS to send its site to this frontend, for example with environment variables, so
   nothing is committed:

   ```sh
   Binbraco__Frontends__0__RootKey=591beac8-97f7-4be4-893b-3e6615fce2e6 \
   Binbraco__Frontends__0__Url=https://localhost:5177 \
   dotnet run --project CMS
   ```

   The content index must be built for the Delivery API's query endpoints, which the navigation and
   project lists use.

2. Point the example at the CMS in `.env` (`VITE_CMS_URL`, `https://localhost:44354` by default),
   or override it in the environment.

3. Run `pnpm install` at the repo root, then `pnpm dev` here. It serves `https://localhost:5177`
   with a self-signed certificate, because the backoffice cannot frame an HTTP page; accept it once
   by opening the URL directly.

## In the Visual tab

- The draft comes from `@bgunnarsson/binbraco-vue`, which settles each render on Vue's next tick, so the
  backoffice hears of it only once the page shows it.
- Plain text is edited in place. Rich text and dictionary items open the form; Changes is not
  offered (phase 6).
