# Visual editor: known gaps

What the Visual tab does not do yet, most significant first.

## Editing

- **Validation messages are outlined on the page, not written there.** A field or block with a
  message is outlined in red, and the message itself is read in the form.
- **Fragments a page loads itself have no markers.** A form or `bin-get` that fetches HTML from the
  CMS asks without the session, so what it loads renders as the public site does.
- **Found images outside a block marker need to be one block's.** An image no `<bb-block>` holds is
  found for a block only when no other block picked the same file. In Changes, an image the published
  page's HTML never names, such as one a script loads, is listed as changed.

## Preview

- **Only the edited document is overlaid.** Other pages in the preview, such as a linked page or a
  project card, show their published version.
- **An edit inside script-built content resets it.** A refresh leaves alone whatever the server
  renders as it did last time, but an element whose own markup changed goes back to the server's, and
  inline scripts don't run again. A site that needs to mount it again can do so on `binbraco:rendered`.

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
- Block Grid, Single Block and nested blocks: their values are unit tested, but the sample site has
  none, so opening a block in a grid area or inside another block, and adding beside one, has not
  been run in the backoffice
- Validation outlines: the message paths are unit tested against Umbraco's format, but no save with
  an invalid value has been run
- Dragging a block by its handle: unit tested with a stubbed pointer, not dragged in a browser
- Close on a block opened from the preview putting back its content and settings: not run
- A refresh keeping script-built content, script-submitted forms and the redirect notice: unit
  tested, not run against eimskip
- Found images given to fields in page order, found for a block without a marker, and listed in
  Changes from a stylesheet: unit tested, not run in the backoffice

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
- Copy and paste of blocks
- Rich text in place, validation messages on the page, and keyboard navigation
- Tested variants, read-only mode and Umbraco 17 support
- A side panel for all page settings, and appsettings to limit document types
