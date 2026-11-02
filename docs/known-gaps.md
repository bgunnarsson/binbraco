# Visual editor: known gaps

What the Visual tab does not do yet, most significant first.

## Editing

- **The block editor hides the preview.** Umbraco's block modal is 800px wide and covers the whole
  preview column, and block edits only reach the preview after Update. Fixing this needs a narrower
  modal or inline block editing, plus Umbraco's live sync so edits arrive while the block is open.
- **Fields on another form tab are not reached.** Clicking a field in the preview does nothing if
  its property is on a form tab that is not showing, because the tab does not switch.
- **Nested blocks open only from the top level.** A block inside a block has no entry in the form
  until its parent is open, so clicking it does nothing.
- **Uploads and image croppers show the saved value until saved.** Converting them early would move
  their temporary files into media, so the session keeps the stored value.

## Preview

- **Pasted rich text images may be saved early.** The rich text editor's `FromEditor` persists pasted
  images as media, and the preview runs it on every refresh. Read from the API, not reproduced.
- **Only the edited document is overlaid.** Other pages in the preview, such as a linked page or a
  project card, show their published version.
- **The preview URL has no login.** The token is the only protection for the draft. It is long,
  random, kept in memory and expires after 30 idle minutes.

## Not tested

- Multi-language documents
- Users with restricted permissions: only an admin has been tried
- Rich text edits and swapping media in the preview
- Block Grid: block targeting looks entries up by `contentKey`, but only Block List has been run
