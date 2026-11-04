# Visual editor: frontend protocol

How the Visual tab in the backoffice and the page in its frame talk to each other: the attributes a
page is marked with, and the messages between the two. This is protocol version **1**. The HTTP
side for headless frontends, including how a page gets its draft, is in `preview-api.md`.

The page side is the page client in `@bgunnarsson/binbraco-client` (`packages/client`). The backoffice side is
the Visual tab in `Binbraco/Client`. The types below are in `packages/client/src/protocol.ts`.

## Loading the page client

| Frontend | How the page client starts | Backoffice origin it talks to |
| --- | --- | --- |
| Razor | The Visual tab injects `/App_Plugins/Binbraco/page-client.js` as a module script into the frame when it loads. Templates need nothing added | The page's own origin, since the CMS serves both |
| Headless | The frontend calls `connect` from `@bgunnarsson/binbraco-client`, or renders `BinbracoPreview` from `@bgunnarsson/binbraco-react`. It spends the ticket, shows the draft, then calls `connectPage` | `backofficeOrigin` from the ticket exchange in `preview-api.md` |

The Razor build is the `@bgunnarsson/binbraco-client/razor` entry. It is the only one that bundles Idiomorph; the
package's main entry does not import it.

## Markers

A frontend marks what can be edited with these attributes. Razor's tag helpers add them only inside
the Visual tab's frame, so the public site's markup has none.

| Attribute | On | Value | Razor |
| --- | --- | --- | --- |
| `data-binbraco-field` | An element showing a property | The property alias | `<bb-field alias="…">` |
| `data-binbraco-block` | The root element of a block | The block's content key, a lowercase GUID | `<bb-block key="…">` |
| `data-binbraco-dictionary` | An element showing a dictionary item | The item's own key, without its parent path | `bb-dictionary="…"` on any element |
| `data-binbraco-node` | A field element whose property is on another document | That document's key | `<bb-field alias="…" node="…">` |

A field inside a block belongs to that block. The field that holds a block list is not a field of the
blocks inside it.

### Clicks

A click opens what the clicked item shows: its dictionary item, its field, or the block around it.
When the item shows a dictionary item and a field, such as a button's label inside its link, the
page asks which with a small menu at the pointer (`data-binbraco-menu`, beside the body). The field
counts when it holds no blocks and is around the dictionary text, or right inside the element with
the dictionary marker. Otherwise the dictionary item opens alone, and the block around it is never
offered.

A marker the page client added for a translated attribute, such as a navigation's `aria-label`, takes
only a click on its own element, unless that element is a control such as a button or a link. A
click inside the container goes to what is inside it.

A click on something editable inside one of the page's toggles, such as a dropdown's button
(`aria-expanded`, `aria-haspopup`, `aria-controls`, `summary` or `select`), also offers "Click the
button", which clicks it for the page, so what the dropdown holds can be reached. A form's own
button, input, label or text area does the same, offering "Select" for a label, a radio button or a
checkbox, so a multi-step form can be gone through. A GET form that asks for the same page again,
such as one whose next step comes from the query, loads that step with the preview kept. So does a
link that asks for the same page again, such as a form's Back, offering "Follow the link"; a link
that only changes the hash, or goes anywhere else, is not followed.

### Fields on other documents

A field whose property is on another document, such as a header link from a settings node, carries
that document's key. Razor's `node` takes it, and leaves it out when it is the page's own, so a
partial can always pass its source:

```cshtml
<bb-field alias="ctaLink" node="@settings.Key" as="a" href="@settings.CtaLink?.Url">…</bb-field>
```

A click on one sends `document` instead of `select`, and the backoffice opens that document in
Umbraco's editor in a sidebar. If the editor saves there, the document is linked to the page:

- The page's Visual tab renders the linked document's draft, wherever a template reads it from, and
  Changes compares it with the published version. The Visual tab renders in Umbraco's preview mode,
  as Umbraco's own preview does, so every document a template looks up is read as its draft, and a
  picker on the page never holds a document the template's own lookup cannot find.
- Publishing the page, from any tab, publishes the linked drafts as the same user: every culture with
  changes, or the cultures the page was published in when both vary. A draft the user may not
  publish, or that fails, stays linked and the user is told. A scheduled publish leaves them for
  the next publish by a user.
- The Visual tab lists the linked drafts above the page, and each can be left out.

Links are kept in Umbraco's key-value table, so a restart does not lose them. Only Razor marks
fields on other documents for now.

### Dictionary tags

A dictionary value can also say which item it is when no template can mark the element, such as a
label passed into a shared partial. In a Visual tab request, `DictionaryTag.Tag(key, value)` appends
the key to the value in invisible characters:

- `U+2063`, then each byte of the key's UTF-8 as four base-4 digits, most significant first, with
  `U+200B`, `U+200C`, `U+200D` and `U+2060` as 0 to 3, then `U+2064`.
- An empty value and any other request get the value unchanged.

The page client reads tags from the page, from markup added later and from fetched pages, and takes
them out. It marks the parent of a tagged text, or else the element with a tagged attribute, with
`data-binbraco-dictionary`. It leaves alone an element that already has one. Text in a field is
marked too, and a click on it asks which of the two it means (see Clicks). Only a text's first tag
marks it.

Code that uses a dictionary value as data, in a comparison, a class name or a URL, must take the
untagged value, because the tag changes the string.

Umbraco's own dictionary is tagged with no change to a site. Binbraco wraps `ICultureDictionaryFactory`,
so `Umbraco.GetDictionaryValue(...)`, `GetDictionaryValueOrDefault(...)` and anything else reading
`ICultureDictionary` get tagged values, and `GetChildren` tags each value with its child's key. An
empty value is not tagged, so a default still applies. A view that needs a value untagged reads it
from `IDictionaryItemService`.

A site on `Vettvangur.DictionaryHelper` gets tags from the `Binbraco.DictionaryHelper` package. It
has the same `Umbraco.DictionaryValue(...)`, tagged, so a site installs it and replaces
`@using DictionaryHelper` with `@using Binbraco.DictionaryHelper` in `_ViewImports.cshtml`. A view
that needs a value untagged calls `DictionaryHelper.Extensions.DictionaryValue(Umbraco, ...)`.
Importing both namespaces makes every call ambiguous.

The page client adds these itself. A frontend must not set them, and comparisons ignore them:

| Attribute | Meaning |
| --- | --- |
| `data-binbraco-media` | An unmarked element that shows a picked image; the value is the field's alias |
| `data-binbraco-dictionary-attribute` | On a dictionary marker added for a tagged attribute rather than tagged text |
| `data-binbraco-change` | Marked by Changes: `added`, `changed` or `moved` |
| `data-binbraco-id` | A name for an element a Page Check or Changes item points at |
| `data-binbraco-toolbar`, `data-binbraco-outline`, `data-binbraco-add` | The block toolbar, its outline and its + buttons, appended to `<html>` beside the body |
| `data-binbraco-menu` | The menu asking which of an item's markers a click means, appended beside the body |

## Transport

Every message goes through `window.postMessage`, Razor included, so there is one transport to keep
working. The page posts to `window.parent`; the backoffice posts to the frame's `contentWindow`.

- **Target origin.** Each side passes the other's exact origin as `targetOrigin`, never `*`.
- **Receiving.** Each side accepts a message only when `event.source` is the other window and
  `event.origin` is the other's origin. Either check alone is not enough: the origin alone lets
  another frame on the same site talk, and the source alone a frame that has navigated elsewhere.
- **Envelope.** Every message is a plain object with a `type`, its payload fields, and
  `binbraco: <protocol version>`. Data without a numeric `binbraco` and a string `type` is not a
  protocol message and is ignored.
- **Versions.** A message for another version is ignored, except `hello`: the backoffice then shows
  the editor that the page and the backoffice speak different versions. The version changes only
  when a message changes shape or meaning; adding a capability does not change it.

Everything in a message is structured-cloneable plain data. Elements never cross: a panel item
points at an element by its `data-binbraco-id`.

## Handshake

1. The page client starts and posts `hello` with its capabilities.
2. The backoffice replies `connected` with the editor state.
3. If the backoffice asked for a render before the page was connected, it sends that render now.
4. The backoffice sends `inspect`.

A page that loads again, such as after a frame reload, sends `hello` again and gets everything
afresh. Until the first `hello` the backoffice sends nothing. For a page with `reload`, that `hello`
also completes the render it reloaded for (see Rendering).

### Capabilities

Beyond what every page can do, a page lists what it supports. The backoffice hides or reroutes the
rest.

| Capability | Razor | Headless | Without it |
| --- | --- | --- | --- |
| `rich-text` | Yes | No | Rich text opens the form. The backoffice pushes no `markup` |
| `dictionary` | Yes | No | Dictionary clicks are ignored; the Delivery API does not serve dictionary items |
| `changes` | Yes | Not yet (phase 6) | The Changes button is hidden |
| `reload` | No | When the page renders by reloading, as Astro's does | Renders are answered with `rendered` |

`reload` is not a feature but a way of rendering: the page reloads itself on `render`, so the
document that got it cannot answer. See Rendering.

Every page selects targets, shows the block toolbar, edits plain text in place, sends undo and redo,
runs Page Check and finds images.

## Editor state

The page answers hovers and clicks from state the backoffice pushes, so nothing waits on a reply.
The backoffice sends the whole state in `connected` and again in `state` on every value change.

```ts
type FieldValue = { blockKey?: string; alias: string; value: string };

type EditorState = {
  texts: Array<FieldValue>;   // plain text values on the document and in its top-level blocks
  markup: Array<FieldValue>;  // rich text markup safe to edit in place; empty without "rich-text"
  blocks: Array<string>;      // block keys the toolbar may act on
  media: Array<{ blockKey?: string; alias: string; path: string }>; // picked images and their paths
};
```

For a user who may not update the document, `texts`, `markup` and `blocks` are empty, so nothing on
the page offers editing. `media` is sent with the paths the backoffice has resolved so far, and sent
again once newly picked media are resolved.

When `state` changes a text, the page patches it in where it shows the old value, ahead of the next
render (see Text below).

## Messages from the page

| `type` | Payload | When |
| --- | --- | --- |
| `hello` | `capabilities: Capability[]` | The page client has started |
| `select` | `target: { blockKey?, alias? }` | A click on something that cannot be edited in place: open it in the form |
| `dictionary` | `key: string` | A click on a dictionary item |
| `document` | `documentKey: string`, `alias: string` | A click on a field on another document |
| `rich-text` | `target`, `elementId: string` | A click on rich text the state lists. The element is already `contenteditable` |
| `outside-click` | none | A click on the page outside whatever is being edited |
| `text-input` | `target`, `text: string` | Each change while plain text is edited in place, and the original text on Escape |
| `text-edit-end` | none | Editing in place has ended |
| `block-action` | `action`, `blockKey: string` | A toolbar button. `action` is `list`, `up`, `down`, `duplicate`, `remove`, `add-above` or `add-below` |
| `block-move` | `blockKey`, `targetKey: string`, `position: "before" \| "after"` | A block dragged by its handle and dropped beside another. Only a target in the same list moves it |
| `undo`, `redo` | none | Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z on the page |
| `rendered` | `seq: number`, `ok: boolean` | The render with this sequence number has finished, or failed |
| `inspected` | `issues: PageIssue[]`, `changes: PageChange[] \| null` | Results of an `inspect`. `changes` is `null` when the published page could not be fetched |

A target's `blockKey` is the block the click was in; its `alias` is the field, or absent when the
click was on the block itself. The backoffice ignores `text-input`, `block-action` and `block-move` from a page
whose user may not update the document, whatever the page sent.

```ts
type PageIssue = { severity: "error" | "warning"; message: string; elementId?: string };
type PageChange = { kind: "added" | "changed" | "moved" | "removed"; label: string; elementId?: string };
```

## Messages from the backoffice

| `type` | Payload | When |
| --- | --- | --- |
| `connected` | `state: EditorState` | The reply to `hello` |
| `state` | `state: EditorState` | Every value change |
| `render` | `seq: number`, `url: string` | The draft has changed: re-render. `url` is the page's preview URL; for a headless page, its frame URL without the ticket |
| `inspect` | `publishedUrl: string \| null` | Run Page Check and find images. With a URL, also compare with the published page there and mark the differences; with `null`, clear the marks |
| `show` | `elementId: string` | Scroll to and flash the element a panel item points at |
| `invalid` | `targets: FrameTarget[]` | Every field and block the document's validation has a message for, in this editor's language. The page outlines them, and again after each render |

## Rendering

The backoffice debounces edits, posts the session, and sends `render` with a sequence number that
goes up by one each time. The page:

- aborts a render still in progress when a newer one arrives, and reports only the latest one;
- must not replace an element while something is `contenteditable`, because that takes the caret.
  Razor skips the morph and still reports `rendered`; the edit's end schedules a fresh render;
- dispatches `binbraco:before-render` and `binbraco:rendered` on `document` around the change, for
  site scripts that need to re-initialise. A page that reloads dispatches only `binbraco:before-render`,
  since the reloaded document starts its scripts afresh;
- posts `rendered` with the same `seq`, with `ok: false` if the render failed.

The backoffice ignores a `rendered` whose `seq` is not the latest it sent. For the latest, it shows
or clears its error and sends `inspect`.

Razor fetches `url` and morphs the body's children in with Idiomorph, then copies the title. A
headless page ignores `url`. A browser-rendered page reads the draft again through the preview API
with the credential it holds, hands it to the app, and reports `rendered` once the app says it shows
it. In React that is after the provider's state has committed. If text is being edited in place when
the draft arrives, the draft is dropped and `rendered` still sent, as on Razor. A server-rendered
page asks its server to render again, as Next's `router.refresh()` does, or reloads.

### A page that reloads

A server-rendered page with no client-side refresh, such as Astro's, renders by reloading itself and
says so with the `reload` capability. The document that got `render` is gone before it could answer,
and anything posted to the frame while it reloads is lost, so for such a page:

- The backoffice keeps one render in flight. A render asked for meanwhile waits, and only the latest
  waiting one is sent.
- The reloaded page's `hello` completes the render in flight, as `rendered` with `ok: true` would.
  The backoffice replies `connected` with the current state, sends the waiting render if there is
  one, and sends `inspect`.
- While text is edited in place the page does not reload and answers `rendered` as usual, which
  also lets the waiting render go.

The reloaded page was rendered from the draft at least as new as the render it reloaded for, because
the backoffice sends `render` only after posting the session. The page keeps its scroll position
across the reload in its own session storage, which a cross-origin frame has partitioned.
`connectRendered` from `@bgunnarsson/binbraco-client` does all of this when it is given no `render`.

A page without `reload` that sends `hello` again gets `connected` and `inspect`, and its renders are
not held back.

## Text

These rules keep in-place editing safe on a page whose DOM a framework such as React owns. They
apply to Razor too.

- **One Text node.** Text is edited in place only when the element's text is exactly one Text node
  and matches the stored value, ignoring surrounding whitespace. Anything else, such as
  `{title}{suffix}` or a badge beside the title, opens the form. The check uses `nodeType`, not
  `instanceof Text`, because the code may run in another window's realm.
- **Keep the node.** Editing in place and patching set the Text node's `nodeValue`. Typing may
  replace the node, as select-all and Delete does, so on blur and on Escape the original node is put
  back with `replaceChildren`, holding the typed text or, on Escape, the text shown before the edit.
- **Write back.** A framework skips a render whose value has not changed, so after an undo the typed
  text would stay. The page remembers what was rendered into each node it changed and the stored
  value it showed; when pushed state returns to that value, it writes the rendered text back. A node
  the framework has rendered over since is remembered afresh.

## Inspection

On `inspect` the page runs Page Check on itself, fetches and compares the published page when given
one, marks the changes and finds images, then posts `inspected`. Changes compares without image
markers, because only the draft has them. A newer `inspect` aborts an older one, so only the latest
result is sent.

Images are also found again, debounced, when the window resizes and when a `MutationObserver` on the
body sees elements added or removed or a `src` or `srcset` change, because markers can appear after
data loads and frameworks swap images in place. Nothing is marked while something is
`contenteditable`.

## Rich text in place

The one exception to the transport. Tiptap and the backoffice's editor extensions run in the
backoffice, so for a page with `rich-text` the backoffice finds the element named in `rich-text` in
the frame's document and mounts the editor on it directly. This needs the frame to be same-origin,
which only Razor is. Everything else in the backoffice touches the frame only to `postMessage` to it
and to give it focus.
