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
| Astro | `bbField`, `bbBlock` | Frame reload, scroll restored | `@binbraco/client` |
| Vite + React | `bbField`, `bbBlock` | `useBinbracoRefresh(refetch)` | `@binbraco/react` |
| Next.js | `bbField`, `bbBlock` | `router.refresh()` | `@binbraco/react/next` |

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
   and lasts 60 seconds.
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

Three page-client behaviours have to change, all safe for Razor too:

- `patchText` and Escape in `editInPlace` assign `textContent`, which replaces the text node React
  holds. They set the existing node's `nodeValue` instead.
- Typing can delete that node outright. `editInPlace` keeps the original node and puts it back with
  the typed value on blur.
- Markers appear after data loads and survive re-renders, so a `MutationObserver` re-runs media
  marking. The page client connects from an effect, after hydration.

Refreshes keep the existing rule of waiting while something is `contenteditable`.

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

- [ ] `IApiContentResponseBuilder` over `OverlayPublishedContent` matches real API output, including
      block ids, `expand` and an unpublished document's route. Block ids must equal the keys
      `findBlock` uses.
- [ ] `plaintext-only` editing with text-node restoration on a React-owned element, through a
      re-render, including select-all and delete.
- [ ] The partitioned cookie in a cross-site iframe, in Chrome, Firefox and Safari.
- [ ] The toolbar on `documentElement` beside a hydrated Next root layout.
- [ ] Nothing in the backoffice's own CSP blocks a cross-origin frame.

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

Status: the 43 tests pass and the build is clean from a frozen install. The Visual tab has not been
checked by hand yet. That check covers both panels' items scrolling to and flashing their element,
no false Changes after Page Check has run, the items still working after a refresh, block tools, text
and rich text in place, dictionary items, blocked links, Ctrl/Cmd+Z and found images.

### Phase 2: Razor on the protocol

- [ ] Write `docs/frontend-protocol.md`.
- [ ] Add typed messages, versioning, the handshake and capabilities.
- [ ] Build the page client as a second entry with no `@umbraco` imports, injected on frame load.
- [ ] Add pushed editable state in place of the synchronous handlers.
- [ ] Move refresh into the page client, with sequence numbers so a stale render is dropped.
- [ ] Apply the React-safe text changes.

Exit: every Visual tab feature checked by hand on this repo's `CMS` and on Eimskip, then released.

### Phase 3: CMS side

- [ ] Add `Binbraco:Frontends` and skip the template check for configured roots.
- [ ] Add tickets, the exchange endpoint and read credentials in the session store.
- [ ] Add the preview content endpoint with stamping, and CORS scoped to it.
- [ ] Build the frame URL from the frontend and `route.path`.

Exit: tests cover a replayed ticket, an expired ticket, a wrong origin and a read-only user; `curl`
returns draft values with no backoffice session.

### Phase 4: Vite + React

Vite comes first because it exercises the most at once: browser-only auth, late markers, and
re-rendering without a server.

- [ ] Publishable `@binbraco/client`: page client, `bbField`, `bbBlock`, ticket exchange,
      `onContentUpdated`.
- [ ] `@binbraco/react`: `useBinbracoRefresh`.
- [ ] `examples/vite-react` against `CMS`.

Exit: selecting, typing, block actions, undo and Page Check all work cross-origin.

### Phase 5: Next and Astro

- [ ] Shared middleware helper for ticket exchange, cookie and `frame-ancestors`.
- [ ] `@binbraco/react/next` and the Astro helper with frame reload and scroll restore.
- [ ] `examples/next` and `examples/astro`.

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
- **Safari may reject the partitioned cookie.** If so, SSR preview requires the CMS and frontend to
  share a registrable domain, such as `cms.example.is` and `www.example.is`, where the cookie is
  first-party. That is the usual setup, and Vite is unaffected.
- **Render latency.** Razor morphs within one server round trip. Next adds a frontend server hop and
  Astro a full reload, so live typing leans on `patchText`.
- **Only the edited document is overlaid,** as on Razor: other pages in a preview show published data.
- **Block Grid and Single Block** remain unsupported in `block-values.ts`, and this plan does not
  change that.

## Not in scope

- Plain SSR setups other than Next, such as Remix: they should work through `@binbraco/client` and
  the helper, but are not tested here.
- Vue, Svelte or other frontends. The protocol allows them; nothing is built.
- Making headless the default. Binbraco stays Razor-first.
