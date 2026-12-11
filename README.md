# Binbraco

A visual editor for the Umbraco backoffice. It adds a **Visual** tab to documents: the page renders
with the unsaved draft, a click on a heading, text, block or translated label opens it in the form,
and **Changes** and **Page check** compare the draft with what is published.

| Package | What it is |
| --- | --- |
| `Binbraco` | The backoffice extension, the preview endpoints and the Razor tag helpers |
| `Binbraco.DictionaryHelper` | `Dictionary.Value(...)`, `Dictionary.Format(...)` and `Umbraco.DictionaryValue(...)` from `Vettvangur.DictionaryHelper`, tagged for the Visual tab |
| `@bgunnarsson/binbraco-client`, `-react`, `-vue` | The page client for headless frontends |

The package major follows Umbraco's: `17.x` for Umbraco 17, `18.x` for 18, `19.x` for 19 (.NET 11).

## How a page is made editable

Binbraco needs the page to say what each element shows. A template marks it with tag helpers, which
add `data-binbraco-*` attributes **only in a Visual tab request**. The public site's markup does not
change. Images, dictionary text and Umbraco's own dictionary are found without any markup.

| Marker | On | Opens |
| --- | --- | --- |
| `<bb-block key="…" as="section">` | A block's root element | The block |
| `<bb-field alias="…">` | The element showing a property | The property in the form |
| `<bb-field alias="…" node="…">` | The same, for a property on another document | That document, in a sidebar |
| Dictionary tags | Any text from the dictionary helpers | The dictionary item |

Every marker replaces an element the template already renders. `as` is the element's tag (default
`div`), and every other attribute passes through as written. A marker never needs a wrapper of its
own. An empty `key` or `alias` renders the plain element with no marker.

What it costs: every template that shows editable content needs its markers. Plan for that as a
pass over the views, not a package install. The rest of this file says how.

## Installing in a Razor site

1. Add the packages. With central package management:

   ```xml
   <PackageVersion Include="Binbraco" Version="19.0.2" />
   <PackageVersion Include="Binbraco.DictionaryHelper" Version="19.0.2" />
   ```

   and `<PackageReference Include="Binbraco" />` in the site project. Add
   `Binbraco.DictionaryHelper` only on a site that uses `Vettvangur.DictionaryHelper`; it depends on
   `Binbraco` of the same version.

2. In `Views/_ViewImports.cshtml`:

   ```cshtml
   @using Binbraco.DictionaryHelper
   @inject DictionaryHelper.IDictionaryHelperService Dictionary
   @addTagHelper *, Binbraco
   ```

   `@using Binbraco.DictionaryHelper` **replaces** `@using DictionaryHelper`. Importing both makes
   every `Value`, `Format` and `DictionaryValue` call ambiguous, so the service is injected by its
   full name.

3. Nothing else is registered by hand. A composer adds the preview session, the decorators around
   Umbraco's preview and dictionary services, and the page client, which the Visual tab injects into
   the frame itself. Templates need no script tag.

4. Run the site, sign in to the backoffice and open a document. Visual is the first tab. A page with
   no markers already renders the draft, finds its images and tags its dictionary text.

## Marking templates

### Blocks

The block's root element becomes `<bb-block>`. `key` is the block's **content key**, as an
expression without `@`:

```cshtml
@{
    if (ViewData["block"] is not BlockListItem block) { return; }
    var content = block.Content;
}

<bb-block key="block.ContentKey" as="section" class="cta-section" id="@content.Value<string>("anchorName")">
    …
</bb-block>
```

- **The key must reach the view.** Pass the `BlockListItem` itself, or put `ContentKey` on the
  record the renderer builds. A renderer that builds its own record and leaves the key out gives
  every block `Guid.Empty`, which marks nothing.
- **One marker per block, on the element that is the block.** Where a view renders a `<script>`
  beside its section, the script stays outside the marker.
- **Block lists:** mark the element that holds the list with the list's own alias, such as
  `<bb-field alias="content" class="content-grid">`. A click between blocks then opens the list,
  and the field is not a field of the blocks inside it. If no element holds the list, leave it
  unmarked rather than add one.
- **Nested blocks** (an item list inside a block, Block Grid, Single Block) can be marked with their
  own keys. That is unit tested but has not been run in a backoffice. The safe default is one
  `<bb-field>` on the wrapper of the nested list, which opens the parent block at that list.
- **A partial rendered both as a block and inside another block** must not reuse the parent's key
  and aliases. Work out once whether it is nested and pass `Guid.Empty` and `null` aliases when it
  is, so the click lands on the parent's list.

### Fields

Put `<bb-field alias="…">` on the element that already shows the value:

```cshtml
<bb-field alias="text" class="cta-section__text richtext">@Html.Raw(text)</bb-field>
<bb-field alias="links" as="ul" class="cta-section__links">…</bb-field>
<bb-field alias="video" as="a" href="@videoUrl" class="hero__play">…</bb-field>
```

- **Mark a value only where it comes from**: the page (`Model`) or the block's own content. A value
  read from the root, a parent, a child or a service belongs to another document. Mark it with
  `node` (below) or leave it unmarked. Marking it with the page's alias opens the wrong field.
- **The alias is the property alias, case and all.** Builds do not check it. A typo marks an element
  that opens nothing.
- **Plain text and rich text** edit in place on the page. Links, pickers and lists open the form.
- **Multi-value links and item lists** get one marker on their wrapper, not one per item.
- **Images need no marker.** Picked images are found in `src`, `srcset`, the image a `<picture>`
  chose, and CSS backgrounds, stylesheets and `::before`/`::after` included. Mark an image only
  where it is shown some other way, or to send it to a specific field. Video, YouTube and file
  fields do need a marker.
- **Fallbacks:** when a heading shows `bannerTitle ?? pageTitle ?? Name`, mark the alias the editor
  should fill in, and resolve it into a local first.
- **Skip settings-like values** such as anchors, booleans and limits.

### Shared partials

Headline, button and link components are where most fields are shown. Give their records a `Field`
property and render through a `<bb-field>` branch when it is set:

```cshtml
@if (!string.IsNullOrEmpty(data.Field))
{
    <bb-field alias="@data.Field" as="@tag" class="@classes">@data.Text</bb-field>
    return;
}
```

A tag helper's start tag cannot take bare C# attributes (`<h2 @attributes>` fails with RZ1031). So
the `Field` branch cannot carry a component's free-form `Attributes`, `tabindex` or `disabled`. A
call that sets those keeps its plain element and stays unmarked. Note each one.

### Fields on other documents

A header, footer or sidebar often reads a settings or root node. Pass that node's key:

```cshtml
<bb-field alias="ctaLink" node="@settings.Key" as="a" href="@settings.CtaLink?.Url">…</bb-field>
```

`node` is left out when it is the page's own key, so a partial can always pass its source. A click
opens that document in a sidebar. If the editor saves it there, the draft is linked to the page:
the Visual tab renders it and publishing the page publishes it too. Only Razor marks fields on other
documents.

### Translated text

With `Binbraco.DictionaryHelper` imported, `Dictionary.Value(...)`, `Dictionary.Format(...)` and
`Umbraco.DictionaryValue(...)` are unchanged on the public site. In a Visual tab request it appends the item's own key to the value in invisible
characters, and the page client turns that into a marker. Umbraco's `GetDictionaryValue`,
`GetDictionaryValueOrDefault` and anything else reading `ICultureDictionary` are tagged the same
way. No view needs a dictionary marker, including labels handed through partials.

The one thing a view must do: **use the untagged value wherever it is data**, not text. That means
a comparison, a class name, a URL, a key, or a string handed to a script.

```cshtml
@* Shown: tagged *@
<span>@await Dictionary.Value("Footer.fooPhone", [("is-IS", "Sími"), ("en-US", "Phone")], create: true)</span>
<p>@await Dictionary.Format("Welcome", [("name", Model.Name)])</p>

@* Data: untagged *@
var mode = await DictionaryHelper.Extensions.Value(Dictionary, "Search.mode", "grid");
```

For Umbraco's own dictionary, read the untagged value from `IDictionaryItemService`. Keys are
matched with case, so `cfSendMEssage` in a view does not open `cfSendMessage`.

The `bb-dictionary="ownKey"` attribute still exists for an element no helper renders. A site on the
dictionary helpers does not need it.

### Interactive markup

- **Clicks inside the preview are the editor's.** A click opens what it hit, so links, toggles and
  form buttons do not act. For an accordion, tab, dropdown or form control, the page offers
  "Click the button" or "Select", so an editor can open it or walk through a multi-step form.
- **Content that starts hidden** can be rendered open in the Visual tab. Check for the request the
  markers use, and change only a state the public page already has:

  ```cshtml
  var inVisualEditor = Context.Items.ContainsKey(Binbraco.Constants.VisualEditorRequestItem);
  ```

- **Script-built content resets after an edit.** Each edit morphs the page to the server's new HTML.
  What the server renders unchanged keeps its state, but an element whose markup changed goes back
  to the server's, and inline scripts do not run again. Sliders, embeds and widgets that build their
  own DOM need to mount again on the `binbraco:rendered` event:

  ```js
  document.addEventListener("binbraco:rendered", () => mountSliders(document));
  ```

- **Fragments have no markers.** HTML a page fetches from the CMS after it loads renders as the
  public site does.
- **Redirecting documents** (`umbracoRedirect`, redirect templates) leave the preview, so they have
  no Visual tab content.

## An existing site

Do it in this order, so each step can be checked on its own.

1. **Baseline.** Save the anonymous HTML of one published URL per template, picking pages that use
   the most block types.
2. **Install** as above. Build, run, and open the Visual tab on a few pages. Dictionary text and
   images are clickable before any view changes.
3. **Make the key reach every block.** Check each block renderer, the custom ones included, passes
   `ContentKey`.
4. **Find dictionary values used as data**: comparisons, CSS classes, URLs, JSON and script config.
   Move those to the untagged call.
5. **Shared partials:** add `Field` to the headline, button and link records.
6. **Blocks,** one view at a time: `<bb-block>` on the root, `<bb-field>` on each value the block
   owns, the block list's wrapper on its renderer.
7. **Page chrome:** banners, heroes and sidebars from `Model`, then header and footer values with
   `node`.
8. **Leave unmarked** and write down: views with an early `return` inside their root element,
   interactive wrappers (menus, filters, priority-plus navigation), values with no element of their
   own, and anything from another document you cannot pass a key for.
9. **Check:**
   - Diff the baseline URLs again. Apart from start-tag whitespace, the public HTML must not change.
   - Open one document per template in the Visual tab. Every block key should open its block and
     every field alias should exist on its block or document. Aliases are strings, so this is the
     only check that catches a typo.
   - Edit a field on pages with sliders, embeds and widgets, and see that they survive the refresh.
   - Walk any multi-step forms and calculators in the preview.
   - Try one non-default culture.

Keep the BOM and line endings of each view. Views edited by hand on Windows are often CRLF on disk;
check `git diff --stat` shows only the lines you meant.

## A new site

The same markers, written as the views are, cost far less than a pass afterwards.

- **Install Binbraco with the site,** so every view is built and reviewed in the Visual tab from its
  first day.
- **Render blocks through one renderer** that passes the `BlockListItem` (or a record with
  `ContentKey`) to each block view, and marks the list's wrapper with its alias.
- **Give each block view one root element,** with no early `return` inside it, and make that root
  the `<bb-block>`.
- **Build `Field` into the headline, button and link components** from the start. Keep their extra
  attributes in named parameters rather than a free-form `Attributes` string, so the marked branch
  can render them.
- **Read each value next to the element that shows it,** and give every shown value an element of its
  own. A value concatenated into a sentence cannot be clicked.
- **Read site-wide values from one settings document** and pass its key as `node`.
- **Use `Binbraco.DictionaryHelper`** for all translated text, and keep data out of the dictionary,
  or read it untagged.
- **Mount scripts through one function** that can run again on `binbraco:rendered`, and give
  features a teardown.
- **Render toggled content from a state the server knows**, such as `open`, so the Visual tab can
  show it.
- **Do not fetch editable content after load.** Render it with the page.

## Headless frontends

A frontend outside Umbraco (Next.js, Astro, Vite with React or Vue) gets the draft from the preview
API and talks to the Visual tab through `@bgunnarsson/binbraco-client`. Each site root it renders is
listed in appsettings:

```json
"Binbraco": {
  "Frontends": [
    { "RootKey": "591beac8-97f7-4be4-893b-3e6615fce2e6", "Url": "https://www.example.is" }
  ]
}
```

Documents under no listed root preview through Razor. The frontend sets the same
`data-binbraco-*` attributes the tag helpers render. The setup, the ticket flow and the endpoints
are in [docs/preview-api.md](docs/preview-api.md); `examples/` has one app per framework.

## Further reading

- [docs/frontend-protocol.md](docs/frontend-protocol.md): the markers, clicks, dictionary tags and
  messages between the page and the backoffice
- [docs/preview-api.md](docs/preview-api.md): the HTTP side for headless frontends
- [docs/known-gaps.md](docs/known-gaps.md): what the Visual tab does not do yet, and what has not
  been tested

## Developing

- `dotnet build Binbraco.slnx` builds against Umbraco 18. Add `-p:UmbracoMajor=17` or
  `-p:UmbracoMajor=19` for the others; 19 needs the .NET 11 SDK.
- `pnpm install`, then `pnpm build` and `pnpm test` for the client packages.
- `pnpm start:razor` runs the sample site in `CMS/`; `start:astro`, `start:next`, `start:react` and
  `start:vue` run it with a headless example.
- A release tag publishes `Binbraco` and `Binbraco.DictionaryHelper` once per Umbraco major. Tags go
  to nuget.org, so a release is a deliberate step.
