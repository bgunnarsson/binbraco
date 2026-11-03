# Visual editor: known gaps

What the Visual tab does not do yet, most significant first.

## Editing

- **Block Grid and Single Block have no page controls.** In-place text in a block, the block toolbar
  and Changes' block comparison only understand Block List.
- **Blocks move with buttons, not by dragging.**
- **Validation errors show only in the form.**
- **Forms that submit through script stop in the preview.** A click on a `form button` outside
  anything editable is cancelled so the frame can't leave the page, and that also cancels the submit
  a page handles itself with `fetch` or `bin-get`. Eimskip's rate request can't leave step 0 and its
  domestic calculator can't show results. Letting the click through and cancelling only a `submit`
  that no page handler prevented would fix it. Fragments loaded that way would still render
  without markers.
- **Dictionary keys must match in case.** The lookup picks the item whose key equals the marker's,
  while Umbraco's own lookup ignores case, so a template key with a typo in its case renders but
  can't be edited.
- **Closing a block opened from the preview keeps its edits.** They reach the document as they are
  typed, so Close does not discard them. Undo does.
- **Nested blocks open only from the top level.** A block inside a block has no entry in the form
  until its parent is open, so clicking it does nothing.
- **Uploads and image croppers show the saved value until saved.** Converting them early would move
  their temporary files into media, so the session keeps the stored value.

- **Found images have limits.** An image used by two fields in one scope opens the first field.
  A block's image needs the block's root to be `<bb-block>`, nested blocks' images are not found, and neither are
  images from image croppers or upload fields. A swapped image set in a stylesheet file does not
  show in Changes.

## Preview

- **Only the edited document is overlaid.** Other pages in the preview, such as a linked page or a
  project card, show their published version.
- **A refresh wipes content that scripts built.** The morph returns each element to the server's
  HTML but keeps the element, so a script that tracks what it mounted sees no change, and inline
  scripts don't run again. On eimskip, MFN widgets lose their charts and tables, and `bin-get` targets
  such as the sailing schedule list go back to empty placeholders. Swiper, its image gallery and
  YouTube embeds survive. Either the morph leaves an opted-out element alone, or the site re-mounts on
  `binbraco:rendered`. Eimskip's `legacy()` features have no teardown, so re-mounting them would bind
  their listeners twice.
- **A refresh brings `<noscript>` content to life.** The fetched page is parsed with scripting off,
  so a `<noscript>` element's children are real elements, and the morph puts them in the page. On
  eimskip that starts Google Tag Manager's fallback iframe in the editor's preview.
- **A document that redirects previews somewhere else.** Umbraco follows `umbracoRedirect` before
  the template renders, so the frame shows the target, and a target on another domain loads that site.
  Eimskip's `AR_Frontpage` opens `www.eimskip.com` in production. Its `Redirect` template pages leave
  the preview URL the same way.

## Not tested

- Multi-language documents beyond rendering and clicks. Eimskip's Icelandic documents render their
  own culture, and their markers resolve and open the form, but dictionary edits per culture have
  not been tried
- Users with restricted permissions: only an admin has been tried
- Rich text edits and swapping media in the preview
- Read-only users: the page controls are off in code, and browse-only sessions ignore sent values,
  but neither has been run
- Removing pending files from pasted images and nested uploads: no real paste or upload has been run
- Found images in the backoffice: finding them has run in headless Chrome, but the media URL
  lookup, hovering and clicking through to the field have not. The CSS background in
  `imageBlock.cshtml` has not rendered, because no published page has an image block.
- Block Grid: block targeting looks entries up by `contentKey`, but only Block List has been run

## Against Arjo.UmbracoVisualEditor

Compared with its README, changelog and docs on 2026-11-02, not by running it.

**Only Binbraco has:**

- **Changes:** the draft compared with the published page, marked on the page and listed per block
  and field, including added, removed and moved blocks and the title and meta description.
- **Page check:** live checks of the rendered page for headings, alt text, links, title and meta
  description, each jumping to the element.
- **Visual as the default tab** for everyone, not a per-user profile setting.
- **Images and other values shown only in attributes or CSS can be clicked,** because a template
  can mark any element with `<bb-field as="...">`.
- **Picked images are found without a marker,** in attributes, in the image a `<picture>` chose,
  and in backgrounds on an element or its `::before` and `::after`, including from stylesheets.
  `<bb-field>` still wins where a template sets it.

**Only Arjo has:**

- **No template changes.** Binbraco needs `<bb-field>` and `<bb-block>` in every template, which is its
  biggest adoption cost.
- Block Grid and Single Block, drag and drop, and copy and paste
- Rich text in place, validation on the page, and keyboard navigation
- Tested variants, read-only mode and Umbraco 17 support
- A side panel for all page settings, and appsettings to limit document types
