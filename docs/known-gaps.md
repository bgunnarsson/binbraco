# Visual editor: known gaps

What the Visual tab does not do yet, most significant first.

## Editing

- **Block Grid and Single Block have no page controls.** In-place text in a block, the block toolbar
  and Changes' block comparison only understand Block List.
- **Blocks move with buttons, not by dragging.**
- **Rich text is edited in the form.** In-place editing covers plain text only.
- **Validation errors show only in the form.**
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

## Not tested

- Switching form tabs from the preview: a click on a field or block on another tab, and on a field
  on another tab of a block's modal, has only run against a stand-in form in the unit tests
- Multi-language documents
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
