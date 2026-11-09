# Visual editor: headless frontends plan

Binbraco's Visual tab has to work with Razor, Astro, Vite + React and Next.js. Razor stays a
first-class target. Nothing here is built yet; this was written on 2026-11-03 from `7a05885`, on
Umbraco 18.3.

## What ties the editor to Razor today

| Coupling | Where | Why it breaks headless |
| --- | --- | --- |
| The backoffice reaches into the frame's document | `preview-frame.ts` `connectFrame`, and `contentDocument` in the workspace view | A cross-origin frame's document cannot be read |
| Frame handlers answer synchronously | `FrameHandlers.storedText`, `storedMarkup`, `canEditBlock` | `postMessage` is asynchronous, and these run during hover and click |
| Refresh fetches HTML and morphs it in | `refreshFrame`, Idiomorph | A SPA has no HTML to fetch, and React owns its DOM |
| Tiptap runs in the backoffice, mounted on an element in the frame | `createRichTextEditor`, `#editRichText` | It needs one JS realm, so it cannot cross origins |
| Panels hold `Element` references | `PageChange.element`, `PageIssue.element` | Elements cannot be sent in a message |
| Changes fetches the published page as HTML | `#compare`, `fetchPage`, `comparePages` | A SPA's fetched HTML has no content in it |
| Preview requires the viewer cookie | `VisualEditorContentFinder.IsViewer` | It is `SameSite=Strict` on the CMS, so a frontend's server never has it |
| A document needs a template | `CreateSession` returns 409 | Headless documents usually have none |
| Preview only frames the CMS | The `/?binbraco-preview=` URL, `frame-ancestors 'self'` | The frame has to load the frontend |

Some of this is already in good shape:

- **Unsaved values already reach the Delivery API shape.** Each edit posts the form's values into an
  in-memory session, and `OverlayPublishedProperty.GetDeliveryApiValue` is already implemented. A
  headless frontend therefore needs no save per edit, and can get the same draft Razor gets.
- **`FrameHandlers` is already the seam** between the page and the backoffice.
- **Links are already stopped.** The capture-phase click handler calls `preventDefault`, and React
  Router and Next's `Link` both respect that, so the frame stays on its document.
- **Page Check and the marker logic are pure DOM code** with no Umbraco imports, so they can move.

## Design

### Three layers

1. **Protocol.** The `data-binbraco-*` attributes plus versioned messages between backoffice and
   page. Written down in `docs/frontend-protocol.md`.
2. **Page client.** One framework-free module that runs in the frame: markers, overlays, block
   toolbar, click handling, in-place text, Page Check, found images.
3. **Adapters.** Each does only two things: emit markers, and re-render when content changes.

| Frontend | Markers | Re-render | Ships as |
| --- | --- | --- | --- |
| Razor | Tag helpers, unchanged | Page client fetches its own URL and morphs | NuGet |
| Astro | `bbField`, `bbBlock` | Frame reload, scroll restored | `@bgunnarsson/binbraco-client` |
| Vite + React | `bbField`, `bbBlock` | `useBinbracoRefresh(refetch)` | `@bgunnarsson/binbraco-react` |
| Next.js | `bbField`, `bbBlock` | `router.refresh()` | `@bgunnarsson/binbraco-react/next` |
| React Router | `bbField`, `bbBlock` | `<BinbracoRefresh />` revalidates the loaders | `@bgunnarsson/binbraco-react/react-router` |

Idiomorph lives only in the Razor build of the page client, so npm consumers do not bundle it.

### Razor moves to the same transport

Razor goes through `postMessage` even though it is same-origin, so there is one transport to keep
working. It needs no template or setup change: on frame load the backoffice injects the page client
from `App_Plugins`, as it injects styles today. A headless frontend imports it instead.

Rich text in place is the one exception and is a declared capability (see below).

### Synchronous answers become pushed state

Instead of asking the backoffice on hover or click, the page client holds a map of what can be
edited: stored texts, stored markup and editable block keys. The backoffice pushes it on every value
change, and the existing checks read from it unchanged.

### Markers carry their own preview state

The session endpoint stamps its response, so that the root content and each block item carry
`"binbraco": true`. `bbField(alias, owner)` and `bbBlock(item)` return data attributes when the owner
is stamped, and `{}` when it is not.

```tsx
<section {...bbBlock(block)}>
  <h2 {...bbField("title", block)}>{block.properties.title}</h2>
</section>
```

This needs no provider, config or context. Published API data has no stamp, so production HTML stays
clean by construction. It is plain data, so it survives the server-to-client boundary in Next and
Astro islands, which a function or React context would not.

### Draft access

The session's doc comment promises that a leaked preview URL shows nothing, so that has to survive.
Whatever a frontend server sees must come from the URL or cookies, because `postMessage` cannot reach
a first server render.

1. `CreateSession` returns `{frontend}{route.path}?binbraco-preview=<ticket>`. A ticket is single-use
   and lasts 60 seconds. `route.path` comes from the Delivery API's preview route builder, so an
   unpublished document gets `/preview-<key>/`. A frontend's catch-all route must therefore accept any
   path in preview, and the preview content endpoint always returns the session's document whatever
   the path.
2. The page exchanges the ticket for a read credential: read-only, for one session, expiring with it.
   The exchange also returns the backoffice origin the page client should talk to.
   - **Vite:** the client exchanges it and keeps the credential in memory.
   - **Next and Astro:** a shared middleware helper exchanges it, sets the credential in a
     `Secure; HttpOnly; SameSite=None; Partitioned` cookie and redirects to the clean URL.
3. The credential reads `GET /umbraco/binbraco/preview/content`, which runs the overlaid content
   through `IApiContentResponseBuilder`, stamps it and returns the Delivery API's item shape.

The real Delivery API key is never involved. The endpoint is outside the management API, is
authenticated only by the credential, and allows CORS only for configured frontend origins. Razor
keeps its token and viewer cookie.

The spike showed the builder only matches the real API when the endpoint sets up the request itself:

- **API version 2.** Without it, an unversioned endpoint resolves the v1 output expansion strategy,
  and `expand` and `fields` are silently ignored.
- **Preview mode.** `IRequestPreviewService` only reads the `Preview: true` header. Without it, an
  unpublished document builds to `null` and pickers come back `null`. A decorator that also reads an
  `HttpContext.Items` flag is cleaner than writing a request header.
- **The variation context** from `session.Culture`.
- **Serialisation** with the `DeliveryApi` JSON options.

The host must call `.AddDeliveryApi()`, and the frontend must be served over HTTPS, because an HTTPS
backoffice cannot frame an HTTP page.

### Configuration

No configuration means Razor, exactly as now.

```json
"Binbraco": {
  "Frontends": [
    { "RootKey": "<site root document key>", "Url": "https://www.example.is" }
  ]
}
```

A document under a configured root skips the template check and gets a frontend URL. The backoffice
uses the configured origin as its only `postMessage` target and accepts messages only when both
`event.source` and `event.origin` match. Each frontend must send
`Content-Security-Policy: frame-ancestors <backoffice origin>` on preview responses, and the
adapters' helpers set it.

### React owns its DOM

The spike found that an element whose only child is `{title}` recovers on React's next render. The
damage happens when React keeps its own Text node, which it does whenever the element has more than
one child, as in `{title}{suffix}`, `Hello {name}` or a badge beside a title. There, replacing the
node loses later updates silently, and a badge appearing after select-all and Delete throws in
`insertBefore` and unmounts the whole React root. Changes, all safe for Razor too:

- **Edit in place only when the element holds exactly one Text node.** Check `nodeType`, not
  `instanceof Text`, because the code may run in another realm. Anything else opens the form. The
  same check replaces `patchText`'s `!element.children.length` guard.
- **Keep the original Text node.** `editInPlace` sets its `nodeValue`, and on blur and Escape puts it
  back with `replaceChildren`. `patchText` sets `nodeValue` too.
- **Write a value back when it returns to what React last rendered.** React skips a render whose
  value has not changed, so after an undo the typed text would stay on screen. The page client
  remembers the rendered value of each node it touched.
- **Observe attributes as well as children.** Markers appear after data loads and elements are
  remounted, so a `MutationObserver` re-runs marking. It watches `src` and `srcset` too, because
  React and `next/image` change images in place.
- **Connect from a client component in the root layout, in an effect.** Styles and the toolbar may go
  in at any time. Marks may not go in before hydration, because React reports the mismatch.
  Streamed Suspense boundaries can still replace elements after the effect has run, and the observer
  covers that.

Refreshes keep the existing rule of waiting while something is `contenteditable`; the spike showed
the caret jumps otherwise. Links need nothing: capture-phase `preventDefault` already stops Next's and
React Router's `Link`.

### Capabilities

The page client reports these in its handshake, and the backoffice hides or reroutes what is missing.

| Feature | Razor | Headless at first |
| --- | --- | --- |
| Click to select, block toolbar, undo and redo | Yes | Yes |
| Plain text in place, live typing | Yes | Yes |
| Page Check | Yes | Yes |
| Rich text in place | Yes | No, opens the form |
| Dictionary items | Yes | No: the Delivery API does not serve them |
| Found images | Yes | When the media path appears in the page; decode URLs so `next/image` matches |
| Changes | Yes | Phase 6 |

Rich text stays out because Tiptap and Umbraco's extensions run in the backoffice. Moving them into
the page would mean shipping the backoffice's editor to every frontend. Floating an editor over the
frame loses the site's styling. Falling back to the form costs little.

### Changes

`comparePages` compares `outerHTML` of marked elements, so it can work on a serialisable snapshot
built by the page client. Razor builds the published snapshot from fetched HTML as now. Headless
builds it in a hidden second frame loaded in published mode.

## Phases

Each phase ends with something that ships. Razor must behave identically after phases 1 and 2.

### Phase 0: prove the risky parts

Throwaway spikes in the scratchpad, a day or two. A failure here changes the design, so nothing else
starts first.

- [x] `IApiContentResponseBuilder` over `OverlayPublishedContent` matches real API output, including
      block ids, `expand` and an unpublished document's route. Block ids must equal the keys
      `findBlock` uses. An untouched session is deep-equal to the real API's output, edits show at the
      top level and inside a block, and block ids are the same lowercase strings `findBlock`
      compares. This holds only with the request setup listed under Draft access.
- [x] `plaintext-only` editing with text-node restoration on a React-owned element, through a
      re-render, including select-all and delete. This holds in Chromium and WebKit, with the
      single-Text-node rule and the write-back listed under React owns its DOM.
- [ ] The partitioned cookie in a cross-site iframe, in Chrome, Firefox and Safari. It is stored and
      sent on every follow-up request in Chromium, in Chrome stable with and without third-party
      cookies blocked, and in WebKit. An unpartitioned `SameSite=None` cookie fails in WebKit and in
      Chrome with third-party cookies blocked. Real Safari needs a manual run, because automation is
      off, and Firefox could not launch in the sandbox. The harness is kept in the session scratchpad
      as `spike-cookie`.
- [x] The toolbar on `documentElement` beside a hydrated Next root layout. It causes no hydration
      errors in development or production, and survives `router.refresh()`, client state and soft
      navigation.
- [x] Nothing in the backoffice's own CSP blocks a cross-origin frame. Umbraco 18.3 sends no CSP or
      `X-Frame-Options`, and a cross-origin frame loaded in a logged-in backoffice.

### Phase 1: split the page client, same process

- [x] Add a root pnpm workspace with `packages/client`, consumed by `Binbraco/Client`.
- [x] Move `connectFrame`, `findTarget`, `patchText`, overlays, `page-check`, `media-fields` and
      `page-changes` there, importing nothing from Umbraco. `mediaReferences` reads backoffice values
      and stays, as do `refreshFrame` and `fetchPage` until phase 2.
- [x] `connectFrame` takes a `Document` and handlers, not an iframe.
- [x] Replace `Element` references in panels with ids. Marker values are not unique enough, since
      headings, images and links carry none, so the page side assigns `data-binbraco-id`, and
      `comparePages` ignores it.
- [x] Share the `data-binbraco-*` constants, which were declared in four files.

Exit: `pnpm test` passes and the Visual tab behaves as before.

Status: done. The Visual tab was driven in Playwright after phase 2, which replaced this phase's
wiring, so that run covers both.

### Phase 2: Razor on the protocol

- [x] Write `docs/frontend-protocol.md`.
- [x] Add typed messages, versioning, the handshake and capabilities.
- [x] Build the page client as a second entry with no `@umbraco` imports, injected on frame load.
- [x] Add pushed editable state in place of the synchronous handlers.
- [x] Move refresh into the page client, with sequence numbers so a stale render is dropped.
- [x] Apply the React-safe text changes, including the single-Text-node rule and the write-back.
- [x] Add a `MutationObserver` over children, `src` and `srcset` that re-runs marking.

Exit: every Visual tab feature checked by hand on this repo's `CMS` and on Eimskip, then released.

Status: 64 tests pass and the build is clean. The Visual tab was driven in Playwright on a copy of
this repo's `CMS`. That run covered the handshake, block tools, undo and redo, text in place with
Escape, live typing, rich text, Page Check, Changes, dictionary clicks, found images, ignored
foreign frames and a version mismatch. Still open:

- A person checking it in a real backoffice.
- Eimskip.
- A read-only user.
- A real dictionary item.
- An image found only through a CSS background.

Changes it made:

- Plain text is edited in place only when the element is a single Text node matching the stored
  value; anything else opens the form.
- Changes appears only after the handshake.
- A Razor refresh no longer nests `<body>` in `<body>`, a bug that predates this plan.

### Phase 3: CMS side

- [x] Add `Binbraco:Frontends` and skip the template check for configured roots.
- [x] Add tickets, the exchange endpoint and read credentials in the session store.
- [x] Add the preview content endpoint with stamping, and CORS scoped to it, with the request setup
      listed under Draft access.
- [x] Reference `Umbraco.Cms.Api.Delivery`, and call `.AddDeliveryApi()` in this repo's `CMS`.
- [x] Build the frame URL from the frontend and `route.path`.

Exit: tests cover a replayed ticket, an expired ticket, a wrong origin and a read-only user; `curl`
returns draft values with no backoffice session.

Status: done; the contract is in `docs/preview-api.md`. The session request takes `frame: true` so a
ticket is only minted when the frame loads. A site that never calls `.AddDeliveryApi()` still starts
and renders, because Umbraco's core registers the services the package uses. Still open:

- An unpublished document's `/preview-<key>/` path at runtime.
- CORS from a real browser rather than `curl`.
- **The backoffice origin behind a reverse proxy.** It comes from `Request.Scheme` and
  `Request.Host`, so the host needs forwarded headers.

### Phase 4: Vite + React

Vite comes first because it exercises the most at once: browser-only auth, late markers, and
re-rendering without a server.

- [x] Publishable `@bgunnarsson/binbraco-client`: page client, `bbField`, `bbBlock`, ticket exchange,
      `onContentUpdated`.
- [x] `@bgunnarsson/binbraco-react`: became `<BinbracoPreview cms>` plus `useBinbracoContent(load, deps)`,
      because in preview only the provider holds the credential, so the app cannot refetch the draft
      itself.
- [x] `examples/vite-react` against `CMS`.

Exit: selecting, typing, block actions, undo and Page Check all work cross-origin.

Status: done in Chromium through Playwright, on a CMS copy, with screenshots. Also checked:

- The ticket is spent; reloading the frame URL elsewhere shows nothing.
- The same app outside the frame shows published content with no markers.
- An unpublished page renders at `/preview-<key>/`.

Corrections:

- `bbBlock` takes the block's `content`, not the list item.
- A headless page needs the CMS's URL, which it takes as an option.
- The Delivery API has no CORS, so a browser app proxies it, and its query endpoints need the
  content index built.
- A headless edit's session response has no `url`, so the backoffice now sends `render` with the
  framed URL minus its ticket. For a headless page, `render` means the draft changed.
- Found images now match URL-decoded attributes, so image optimisers work.

### Phase 5: Next and Astro

- [x] Shared server helper in `@bgunnarsson/binbraco-client/server`: `enterPreview(request, cms)` spends the
      ticket and redirects with the grant in a partitioned cookie, `readPreview(request)` reads it
      back, and `previewHeaders(grant)` gives `frame-ancestors` and `no-store`. `connectRendered` in
      the main entry connects a server-rendered page, given `backofficeOrigin` and a `render` that
      settles once the new draft shows.
- [x] `@bgunnarsson/binbraco-react/next` and `examples/next`: `binbracoProxy` for `proxy.ts`, `getDraft` for
      server components, `<BinbracoPreview />` for the root layout. `render` settles when a fresh
      per-render stamp from the server commits, so identical output still settles; refreshes run one
      at a time.
- [x] Astro with frame reload and scroll restore, and `examples/astro`. No Astro package was needed:
      the example uses `@bgunnarsson/binbraco-client` and its `/server` entry directly, and `connectRendered`
      without a `render` reloads.

Status (Astro): verified in Chromium against a CMS copy. Frame load through the redirect, selection,
text in place and from the form, block actions with undo and redo keeping scroll, bursts of edits
faster than the reload, Page Check after reloads, links, a spent ticket, published content outside
the frame, a hydrated island, an unpublished document, and the Razor Visual tab unchanged. The
production build (`pnpm start` behind a TLS proxy) passes the same run, serving `/css` and `/media`
through its middleware, and a reload onto an error page shows the Visual tab's error after five
seconds. Not verified: real Safari and Firefox, and islands hydrating on `client:visible` or
`client:idle`.

Status (Next): verified in Chromium under `next dev` and `next build && next start` (behind a TLS
proxy, since `next start` serves HTTP only), and re-run on the merged branch. Frame load, selection,
text in place keeping its Text node, rich text opening the form, live typing, links, block actions
with undo and redo, `rendered` arriving after the new output shows, a render with identical output,
Page Check, found images, a spent ticket, published content outside the frame, an unpublished
document. Not verified: real Safari and Firefox.

Corrections found in Next:

- The workspace packages export TypeScript sources with `.js` imports, which Turbopack does not
  map, so the example aliases them to their `dist` builds and needs `pnpm build` first. A `source`
  export condition would remove that.
- Next's proxy fails on a relative redirect, so `binbracoProxy` makes `enterPreview`'s `Location`
  absolute. `enterPreview` keeps it relative, since `request.url` behind a reverse proxy can be the
  internal host.
- The main `@bgunnarsson/binbraco-react` entry calls `createContext`, which a server component cannot import, so
  `/next` re-exports `bbField` and `bbBlock`.
- `connectRendered` did not dispatch `binbraco:before-render` and `binbraco:rendered`. It does now;
  a page that reloads dispatches only `binbraco:before-render`.
- On one registrable domain, the `Sec-Fetch-Dest` guard below stopped a tab's page load from showing
  the draft, but a Next soft navigation from that tab fetched with the cookie and did. Preview
  responses send no referrer, so `readPreview` now also ignores a request referred by anything but
  the backoffice; verified live, a soft navigation in a tab shows published content.

Corrections found in Astro:

- Reloading to render needed a protocol change, the `reload` capability: a `render` posted while
  the frame reloads is lost, so the reloaded page's `hello` completes the render in flight and the
  backoffice holds one render at a time. See `docs/frontend-protocol.md`. A reload that loads but
  sends no hello within five seconds, such as onto a server error page, shows the Visual tab's error;
  a later hello clears it.
- Islands need waiting for, as Next's client components do: Page Check's marks in an island that is
  still hydrating cause a mismatch, so the preview script connects after load-time islands hydrate.
- Where the CMS and site share a site, the frame's partitioned cookie is also sent on a top-level
  visit in the editor's browser, which then got the draft. `readPreview` now ignores requests with
  `Sec-Fetch-Dest: document`, and requests referred by anything but the backoffice. A browser
  without fetch metadata still gets the draft on a page load in a tab.

Exit: the same checklist as phase 4 on both, with Next using server components and Astro using one
React island.

### Phase 6: parity and release

- [ ] Snapshot-based Changes with the hidden published frame.
- [ ] Found images through image optimisers.
- [ ] Extend `publish.yml` to publish npm packages, versioned with the NuGet package.
- [ ] Setup guides per frontend, including `index.html` fallback for Vite and required CSP.
- [ ] Update `known-gaps.md`, which also still says rich text is edited only in the form.

## Risks

- **Phase 2 touches the editor Eimskip is about to depend on.** Release form-tab switching and finish
  Eimskip's marking from that release first, or run them on separate version lines.
- **Sessions live in `IMemoryCache`.** A load-balanced CMS would drop preview reads from frontend
  servers, which are not sticky. It is fine for single-instance sites and is worth a shared cache
  later.
- **Safari may still reject the partitioned cookie.** WebKit accepts it, but Safari's tracking
  prevention is untested. Until a manual Safari run passes, the setup guide says SSR preview in Safari
  needs the CMS and frontend on one registrable domain, such as `cms.example.is` and
  `www.example.is`, where every cookie variant worked. That is the usual setup, and Vite is
  unaffected. Never fall back to an unpartitioned cookie: WebKit refuses it cross-site.
- **Render latency.** Razor morphs within one server round trip. Next adds a frontend server hop and
  Astro a full reload, so live typing leans on `patchText`.
- **Only the edited document is overlaid,** as on Razor: other pages in a preview show published data.
- **Block Grid and Single Block** remain unsupported in `block-values.ts`, and this plan does not
  change that.

## Not in scope

- Plain SSR setups other than Next, such as Remix: they should work through `@bgunnarsson/binbraco-client` and
  the helper, but are not tested here.
- Svelte or other frontends. The protocol allows them; nothing is built.
- Vue was added after this plan as `@bgunnarsson/binbraco-vue` and `examples/vite-vue`, the same shape as the
  React package: `<BinbracoPreview cms>` and `useBinbracoContent(load, deps)`.
- Making headless the default. Binbraco stays Razor-first.
