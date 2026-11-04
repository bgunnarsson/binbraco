import {
  envelope,
  findIdentified,
  PREVIEW_PARAMETER,
  PROTOCOL_VERSION,
  receive,
  type BackofficeMessage,
  type BlockAction,
  type Capability,
  type DropPosition,
  type EditorState,
  type FrameTarget,
  type PageChange,
  type PageIssue,
  type PageMessage,
} from "@bgunnarsson/binbraco-client";
import { css, customElement, html, nothing, state, svg } from "@umbraco-cms/backoffice/external/lit";
import { firstValueFrom } from "@umbraco-cms/backoffice/external/rxjs";
import { UMB_DOCUMENT_WORKSPACE_CONTEXT } from "@umbraco-cms/backoffice/document";
import { createExtensionElement } from "@umbraco-cms/backoffice/extension-api";
import { umbExtensionsRegistry } from "@umbraco-cms/backoffice/extension-registry";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UmbMediaUrlRepository } from "@umbraco-cms/backoffice/media";
import { UMB_PROPERTY_DATASET_CONTEXT } from "@umbraco-cms/backoffice/property";
import { UMB_VALIDATION_CONTEXT } from "@umbraco-cms/backoffice/validation";
import type { ManifestWorkspaceView } from "@umbraco-cms/backoffice/workspace";
import { UmbVariantId } from "@umbraco-cms/backoffice/variant";
import { UmbTiptapRteContext, type Editor } from "@umbraco-cms/backoffice/tiptap";
import {
  deleteVisualEditorLinkedDraftsByDocumentKeyByLinkedKey,
  getVisualEditorLinkedDraftsByDocumentKey,
  postVisualEditorLinkedDrafts,
  postVisualEditorSessions,
} from "../api/sdk.gen.js";
import type { LinkedDraft } from "../api/types.gen.js";
import {
  blockChain,
  blockData,
  blockField,
  blockKeys,
  blockProperty,
  duplicateBlock,
  editableMarkup,
  fieldValues,
  findBlock,
  isRichText,
  moveBlock,
  moveBlockTo,
  plainText,
  removeBlock,
  setBlockField,
  type BlockValue,
} from "./block-values.js";
import { dictionaryEditSteps, editDictionaryItem } from "./dictionary-edit.js";
import { DocumentModal } from "./document-edit.js";
import { EditHistory } from "./edit-history.js";
import { loadHidden, saveHidden, setTreeHidden, type Side } from "./focus-mode.js";
import { addBlockAfter, addBlockBefore, openBlock, revealBlock, revealField, showBlock, showField } from "./form-navigation.js";
import { mediaReferences } from "./media-fields.js";
import { createRichTextEditor, findBlockDataType, loadRichTextConfiguration, type RichTextConfiguration } from "./rich-text-editor.js";
import { placeToolbar } from "./preview-frame.js";
import { RenderQueue, type Render } from "./render-queue.js";
import { validationTargets } from "./validation-targets.js";

const REFRESH_DELAY = 250;
/** How long a page that reloaded to render has to say hello once loaded, before it counts as failed. */
const RELOAD_HELLO_TIMEOUT = 5000;
const PAGE_CLIENT_URL = "/App_Plugins/Binbraco/page-client.js";
const CONTENT_EDITOR_VIEW = "Umb.WorkspaceView.Document.Edit";

const DEVICES = [
  { label: "Desktop", icon: "icon-display", width: "100%" },
  { label: "Tablet", icon: "icon-ipad", width: "820px" },
  { label: "Mobile", icon: "icon-iphone", width: "390px" },
];

type DocumentValue = { alias: string; culture?: string | null; segment?: string | null; value?: unknown };
type Panel = "changes" | "check";
type RichTextEdit = {
  target: FrameTarget;
  element: HTMLElement;
  original: string;
  editor: Editor;
  configuration: RichTextConfiguration;
  onKeydown(event: KeyboardEvent): void;
  resizes: ResizeObserver;
};

const CHANGE_LABELS: Record<PageChange["kind"], string> = {
  added: "Added",
  changed: "Changed",
  moved: "Moved",
  removed: "Removed",
};

/** Draws the window with the side filled in while it is showing, so the icon itself is the state. */
function sidePanelIcon(side: Side, shown: boolean) {
  const edge = side === "tree" ? 6 : 10;

  return svg`
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
      ${shown ? svg`<rect x=${side === "tree" ? 2 : 10} y="3" width="4" height="10" fill="currentColor" stroke="none"></rect>` : nothing}
      <rect x="1.5" y="2.5" width="13" height="11" rx="2"></rect>
      <line x1=${edge} x2=${edge} y1="3" y2="13"></line>
    </svg>
  `;
}

/** Documents already sent on to their Content view, so one without it shows the message instead of coming back. */
const sentToContent = new Set<string>();

/**
 * Leaves the Visual tab for the Content tab, for a document with nothing to preview, such as a
 * settings node without a template. Only once per document: one whose Content tab is not there,
 * because it has no properties, would come straight back here.
 */
function openContentView(documentKey: string) {
  if (sentToContent.has(documentKey)) {
    return false;
  }

  // The first tab, which this is, is served at the workspace's own path, with no view in it. The URL
  // only ever ends with the innermost workspace, such as a document opened in the sidebar.
  const base = location.pathname.replace(/\/$/, "");
  const path = base.endsWith("/view/visual") ? `${base.slice(0, -"/visual".length)}/content` : `${base}/view/content`;

  sentToContent.add(documentKey);
  history.replaceState(history.state, "", `${path}${location.search}`);
  return true;
}

@customElement("binbraco-visual-editor-workspace-view")
export default class BinbracoVisualEditorWorkspaceViewElement extends UmbLitElement {
  #workspace?: typeof UMB_DOCUMENT_WORKSPACE_CONTEXT.TYPE;
  #variantId = UmbVariantId.CreateInvariant();
  #values: Array<DocumentValue> = [];
  #name = "";
  #refreshTimer?: number;
  #reloadTimer?: number;
  #refreshAbort?: AbortController;
  #connected = false;
  #frameOrigin = location.origin;
  #renders = new RenderQueue();
  #history = new EditHistory<Array<DocumentValue>>();
  #restoring = false;
  #publishedUrl?: string | null;
  #mediaUrls = new UmbMediaUrlRepository(this);
  #mediaPaths = new Map<string, string>();
  #richTextContext = new UmbTiptapRteContext(this);
  #invalid: Array<FrameTarget> = [];
  #documents = new DocumentModal(this, (documentKey) => this.#linkDraft(documentKey));

  @state() private _form?: HTMLElement;
  @state() private _frameUrl?: string;
  @state() private _deviceWidth = DEVICES[0].width;
  @state() private _message?: string;
  @state() private _panel?: Panel;
  @state() private _treeHidden = loadHidden("tree");
  @state() private _formHidden = loadHidden("form");
  @state() private _formFloating = false;
  @state() private _issues: Array<PageIssue> = [];
  @state() private _changes: Array<PageChange> = [];
  @state() private _canUndo = false;
  @state() private _canRedo = false;
  @state() private _richText?: RichTextEdit;
  @state() private _capabilities: Array<Capability> = [];
  @state() private _linkedDrafts: Array<LinkedDraft> = [];

  constructor() {
    super();

    this.consumeContext(UMB_PROPERTY_DATASET_CONTEXT, (dataset) => {
      this.#variantId = dataset?.getVariantId() ?? this.#variantId;
      this.observe(dataset?.name, (name) => {
        this.#name = name ?? "";
        this.#scheduleRefresh();
      }, "name");
    });

    this.consumeContext(UMB_DOCUMENT_WORKSPACE_CONTEXT, (workspace) => {
      this.#workspace = workspace;
      this.observe(workspace?.values, (values) => {
        this.#values = values ?? [];
        this.#pushState();
        this.#scheduleRefresh();
      }, "values");
    });

    this.consumeContext(UMB_VALIDATION_CONTEXT, (validation) => {
      this.observe(validation?.messages.messages, (messages) => {
        this.#invalid = validationTargets((messages ?? []).map(({ path }) => path), this.#variantId.culture);
        this.#post({ type: "invalid", targets: this.#invalid });
      }, "validation");
    });

    this.addEventListener("keydown", this.#onKeydown);
  }

  override connectedCallback() {
    super.connectedCallback();
    this.#loadForm();
    this.#applySides();
    window.addEventListener("message", this.#onMessage);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    setTreeHidden(false);
    this.#destroyForm();
    this.#endRichText();
    window.removeEventListener("message", this.#onMessage);
    window.clearTimeout(this.#refreshTimer);
    window.clearTimeout(this.#reloadTimer);
    this.#refreshAbort?.abort();
  }

  async #loadForm() {
    const manifest = await firstValueFrom(
      umbExtensionsRegistry.byTypeAndAlias("workspaceView", CONTENT_EDITOR_VIEW),
    );
    const form = await createExtensionElement(manifest as ManifestWorkspaceView);
    if (this.isConnected) {
      this._form = form;
    }
  }

  /** Umbraco destroys the views it leaves, but not one embedded here, and a leftover breaks its router. */
  #destroyForm() {
    (this._form as (HTMLElement & { destroy?(): void }) | undefined)?.destroy?.();
    this._form = undefined;
  }

  #scheduleRefresh() {
    window.clearTimeout(this.#refreshTimer);
    this.#refreshAbort?.abort();
    this.#refreshTimer = window.setTimeout(() => this.#refresh(), REFRESH_DELAY);
  }

  #applySides() {
    this.toggleAttribute("form-hidden", this._formHidden);
    this.toggleAttribute("form-floating", this._formFloating);
    setTreeHidden(this._treeHidden);
  }

  #setHidden(side: Side, hidden: boolean) {
    if (side === "tree") {
      this._treeHidden = hidden;
    } else {
      this._formHidden = hidden;
      this._formFloating = false;
    }
    saveHidden(side, hidden);
    this.#applySides();
  }

  /** A hidden form comes back over the preview, so opening it does not resize the page being edited. */
  #setFormFloating(floating: boolean) {
    this._formFloating = floating;
    this.#applySides();
  }

  #toggleFocus() {
    const focused = this._treeHidden && this._formHidden;
    this.#setHidden("tree", !focused);
    this.#setHidden("form", !focused);
  }

  #onKeydown = (event: KeyboardEvent) => {
    const typing = event.composedPath().some((target) => (target as Element).matches?.("input, textarea, select, [contenteditable=true]"));
    if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      this.#restore(event.shiftKey ? this.#history.redo() : this.#history.undo());
    }
  };

  /** Only values this editor shows: another language's or segment's are left alone. */
  #visibleValues() {
    const culture = this.#variantId.culture;
    return this.#values.filter((value) => !value.segment && (!value.culture || value.culture === culture));
  }

  #frame() {
    return this.shadowRoot?.querySelector("iframe") ?? undefined;
  }

  #post(message: BackofficeMessage) {
    if (this.#connected) {
      this.#frame()?.contentWindow?.postMessage(envelope(message), this.#frameOrigin);
    }
  }

  #isReadOnly() {
    return this.#workspace?.readOnlyGuard.getIsPermittedForVariant(this.#variantId) ?? true;
  }

  #setValue(alias: string, value: unknown) {
    const current = this.#visibleValues().find((item) => item.alias === alias);
    const variant = UmbVariantId.Create({ culture: current?.culture ?? null, segment: current?.segment ?? null });
    this.#workspace?.setPropertyValue(alias, value, variant);
  }

  #storedValue({ blockKey, alias }: FrameTarget) {
    if (!alias || this.#isReadOnly()) {
      return undefined;
    }

    const values = this.#visibleValues();
    const found = blockKey ? findBlock(values, blockKey) : undefined;
    if (blockKey && !found) {
      return undefined;
    }

    return found ? blockField(found.value, blockKey!, alias) : values.find((item) => item.alias === alias)?.value;
  }

  /** What the page may edit, so it can answer hovers and clicks without asking. */
  #editorState(): EditorState {
    const values = this.#visibleValues();
    const media = mediaReferences(values).flatMap((reference) => {
      const path = "path" in reference ? new URL(reference.path, location.origin).pathname : this.#mediaPaths.get(reference.mediaKey);
      return path ? [{ blockKey: reference.blockKey, alias: reference.alias, path }] : [];
    });

    if (this.#isReadOnly()) {
      return { texts: [], markup: [], blocks: [], media };
    }

    return {
      texts: fieldValues(values, plainText),
      markup: this._capabilities.includes("rich-text") ? fieldValues(values, editableMarkup) : [],
      blocks: blockKeys(values),
      media,
    };
  }

  /** Sent straight away, and again once the paths of newly picked media are known. */
  async #pushState() {
    this.#post({ type: "state", state: this.#editorState() });

    const unknown = mediaReferences(this.#visibleValues())
      .flatMap((reference) => ("mediaKey" in reference ? [reference.mediaKey] : []))
      .filter((mediaKey) => !this.#mediaPaths.has(mediaKey));
    if (unknown.length === 0) {
      return;
    }

    const { data } = await this.#mediaUrls.requestItems([...new Set(unknown)]);
    for (const { unique, url } of data ?? []) {
      if (url) {
        this.#mediaPaths.set(unique, new URL(url, location.origin).pathname);
      }
    }
    this.#post({ type: "state", state: this.#editorState() });
  }

  #setText(target: FrameTarget, text: string) {
    const { blockKey, alias } = target;
    const current = this.#storedValue(target);
    const value = isRichText(current) ? { ...current, markup: text } : text;
    const found = blockKey ? findBlock(this.#visibleValues(), blockKey) : undefined;
    if (found) {
      this.#setValue(found.alias, setBlockField(found.value, blockKey!, alias!, value));
    } else if (alias) {
      this.#setValue(alias, value);
    }
  }

  async #runBlockAction(action: BlockAction, blockKey: string) {
    const found = findBlock(this.#visibleValues(), blockKey);
    if (!found) {
      return;
    }

    if (action === "add-above" || action === "add-below") {
      const chain = blockChain(found.value, blockKey);
      if (this._form && chain) {
        await this.#showBlock(this._form, chain[0].blockKey);
        await (action === "add-above" ? addBlockBefore : addBlockAfter)(this._form, chain);
      }
      return;
    }

    if (action === "list") {
      await this.#showInList(found.value, blockKey);
      return;
    }

    const changes: Record<Exclude<BlockAction, "list" | "add-above" | "add-below">, (value: BlockValue) => BlockValue> = {
      up: (value) => moveBlock(value, blockKey, -1),
      down: (value) => moveBlock(value, blockKey, 1),
      duplicate: (value) => duplicateBlock(value, blockKey),
      remove: (value) => removeBlock(value, blockKey),
    };
    this.#setValue(found.alias, changes[action](found.value));
  }

  /** A nested block's list is in its holder's editor, which opens over the preview, so only a list in the form needs the form back. */
  async #showInList(value: BlockValue, blockKey: string) {
    const chain = blockChain(value, blockKey);
    if (!this._form || !chain) {
      return;
    }

    if (chain.length === 1 && this._formHidden) {
      this.#setFormFloating(true);
      await this.updateComplete;
    }
    await this.#showBlock(this._form, chain[0].blockKey);
    await revealBlock(this._form, chain);
  }

  #moveBlock(blockKey: string, targetKey: string, position: DropPosition) {
    const found = findBlock(this.#visibleValues(), blockKey);
    if (found) {
      this.#setValue(found.alias, moveBlockTo(found.value, blockKey, targetKey, position));
    }
  }

  /** Puts back every value that differs from a snapshot taken by the history. */
  #restore(snapshot?: Array<DocumentValue>) {
    if (!snapshot) {
      return;
    }

    this.#restoring = true;
    const current = this.#visibleValues();
    for (const { alias, value } of snapshot) {
      if (JSON.stringify(current.find((item) => item.alias === alias)?.value) !== JSON.stringify(value)) {
        this.#setValue(alias, value);
      }
    }
    this.#syncHistory();
  }

  #syncHistory() {
    this._canUndo = this.#history.canUndo;
    this._canRedo = this.#history.canRedo;
  }

  /** The page runs its own checks, and compares itself with the published page while Changes is open. */
  #inspect() {
    const publishedUrl = this._panel === "changes" && this.#publishedUrl ? this.#withFrameQuery(this.#publishedUrl) : null;
    this.#post({ type: "inspect", publishedUrl });
  }

  #render(url: string) {
    this.#sendRender(this.#renders.request(url));
  }

  #sendRender(render?: Render) {
    if (render) {
      this.#post({ type: "render", ...render });
    }
  }

  #togglePanel(panel: Panel) {
    this._panel = this._panel === panel ? undefined : panel;
    this.#inspect();
  }

  async #refresh() {
    if (this.#restoring) {
      this.#restoring = false;
    } else {
      this.#history.record(this.#visibleValues());
      this.#syncHistory();
    }

    const documentKey = this.#workspace?.getUnique();
    if (!documentKey) {
      return;
    }

    if (this.#workspace?.getIsNew()) {
      this._message = "Save this document to open it in the visual editor.";
      return;
    }

    this.#refreshAbort?.abort();
    const abort = (this.#refreshAbort = new AbortController());
    const culture = this.#variantId.culture;

    try {
      const { data } = await postVisualEditorSessions({
        signal: abort.signal,
        body: {
          documentKey,
          culture,
          name: this.#name,
          values: this.#visibleValues().map(({ alias, value }) => ({ alias, value })),
          frame: !this._frameUrl,
        },
      });

      this.#loadLinkedDrafts(documentKey, culture);

      // A Razor page is on this origin and a headless frontend on its own. A headless frame URL
      // spends a ticket, so it is asked for only when the frame first loads.
      this.#frameOrigin = data.frontendOrigin ?? location.origin;
      this.#publishedUrl = data.publishedUrl;
      if (!this._frameUrl) {
        this._frameUrl = data.url ?? undefined;
        this._message = undefined;
      } else if (data.url) {
        this.#render(this.#withFrameQuery(data.url));
      } else if (data.frontendOrigin) {
        // A headless page reads the draft again with the credential it holds, so it is told only
        // that the draft changed, at the URL it was framed at without its spent ticket.
        const url = new URL(this._frameUrl);
        url.searchParams.delete(PREVIEW_PARAMETER);
        this.#render(url.href);
      }
    } catch (error) {
      if (abort.signal.aborted) {
        return;
      }

      const status = (error as { status?: number }).status;
      if (status === 409 && openContentView(documentKey)) {
        return;
      }

      this._message = status === 409
        ? "This document has no template, so there is nothing to preview."
        : "The preview could not be rendered.";
    }
  }

  /**
   * A Razor page the frame asked for again with another query, such as a later step of a form, is
   * rendered and compared with that query rather than going back to the page as it first loaded.
   */
  #withFrameQuery(url: string) {
    const frame = this.#frameOrigin === location.origin ? this.#frame()?.contentWindow?.location : undefined;
    if (!frame) {
      return url;
    }

    const target = new URL(url, location.origin);
    for (const [name, value] of new URLSearchParams(frame.search)) {
      if (name !== PREVIEW_PARAMETER && !target.searchParams.has(name)) {
        target.searchParams.append(name, value);
      }
    }

    return target.href;
  }

  /** A Razor page is served from here, so the page client goes in from here and templates need nothing added. */
  #onFrameLoad(event: Event) {
    // A reload that ends on an error page brings no page client, so no hello would ever come.
    if (this.#renders.reloading) {
      window.clearTimeout(this.#reloadTimer);
      this.#reloadTimer = window.setTimeout(() => {
        if (this.#renders.reloading) {
          this._message = "The preview could not be rendered. Reload the page to try again.";
        }
      }, RELOAD_HELLO_TIMEOUT);
    }

    const page = (event.target as HTMLIFrameElement).contentDocument;
    if (page && this.#frameOrigin === location.origin) {
      const script = page.createElement("script");
      script.type = "module";
      script.src = PAGE_CLIENT_URL;
      page.head.append(script);
    }
  }

  #onMessage = (event: MessageEvent) => {
    const frame = this.#frame();
    const message = frame && receive<PageMessage>(event, frame.contentWindow, this.#frameOrigin);
    if (!message) {
      return;
    }

    if (message.binbraco !== PROTOCOL_VERSION) {
      if (message.type === "hello") {
        this._message = `The page speaks version ${message.binbraco} of the editor protocol, and this backoffice version ${PROTOCOL_VERSION}.`;
      }
      return;
    }

    this.#handle(message);
  };

  #handle(message: PageMessage) {
    const editable = !this.#isReadOnly();

    switch (message.type) {
      case "hello":
        this.#connect(message.capabilities);
        break;
      case "select":
        this.#selectTarget(message.target);
        break;
      case "dictionary":
        if (this._capabilities.includes("dictionary")) {
          this.#editDictionary(message.key);
        }
        break;
      case "document":
        this.#documents.open(message.documentKey);
        break;
      case "rich-text":
        this.#openRichText(message.target, message.elementId);
        break;
      case "outside-click":
        this.#endRichText();
        this.#setFormFloating(false);
        break;
      case "text-input":
        if (editable) {
          this.#setText(message.target, message.text);
        }
        break;
      case "text-edit-end":
        this.#scheduleRefresh();
        break;
      case "block-action":
        if (editable) {
          this.#runBlockAction(message.action, message.blockKey);
        }
        break;
      case "block-move":
        if (editable) {
          this.#moveBlock(message.blockKey, message.targetKey, message.position);
        }
        break;
      case "undo":
        this.#restore(this.#history.undo());
        break;
      case "redo":
        this.#restore(this.#history.redo());
        break;
      case "rendered":
        if (this.#renders.rendered(message.seq)) {
          this._message = message.ok ? undefined : "The preview could not be rendered.";
          this.#inspect();
          this.#sendRender(this.#renders.next());
        }
        break;
      case "inspected":
        this._issues = message.issues;
        if (message.changes) {
          this._changes = message.changes;
        } else {
          this._message = "The published page could not be loaded to compare with.";
        }
        break;
    }
  }

  /**
   * The page has started, or started again after loading anew; it gets everything it has missed. A
   * page that reloads to render has rendered by the time it says hello again.
   */
  #connect(capabilities: Array<Capability>) {
    window.clearTimeout(this.#reloadTimer);
    this.#connected = true;
    this._capabilities = capabilities;
    if (this.#renders.connect(capabilities.includes("reload"))) {
      this._message = undefined;
    }
    this.#post({ type: "connected", state: this.#editorState() });
    this.#post({ type: "invalid", targets: this.#invalid });
    this.#sendRender(this.#renders.next());
    this.#inspect();
  }

  async #selectTarget({ blockKey, alias }: FrameTarget) {
    if (!this._form) {
      return;
    }

    const found = blockKey ? findBlock(this.#visibleValues(), blockKey) : undefined;
    const chain = found && blockChain(found.value, blockKey!);
    if (chain) {
      await this.#showBlock(this._form, chain[0].blockKey);
      await openBlock(this._form, chain, alias);
    } else if (alias) {
      if (this._formHidden) {
        this.#setFormFloating(true);
        await this.updateComplete;
      }
      await showField(this._form, this.#workspace?.structure, alias);
      await revealField(this._form, alias);
    }
  }

  #showBlock(form: HTMLElement, blockKey: string) {
    return showBlock(form, this.#workspace?.structure, blockKey, blockProperty(this.#visibleValues(), blockKey));
  }

  async #richTextConfiguration({ blockKey, alias }: FrameTarget) {
    const block = blockKey ? findBlock(this.#visibleValues(), blockKey) : undefined;
    const contentTypeKey = block && blockData(block.value, blockKey!)?.contentTypeKey;
    const dataType = contentTypeKey
      ? await findBlockDataType(this, contentTypeKey, alias!)
      : (await this.#workspace?.structure.getPropertyStructureByAlias(alias!))?.dataType.unique;

    return dataType ? loadRichTextConfiguration(this, dataType) : undefined;
  }

  /**
   * Reaches into the page, so only a page with "rich-text" asks: Tiptap and the backoffice's
   * extensions run in this window, on the page's own element.
   */
  #openRichText(target: FrameTarget, elementId: string) {
    const element = this._capabilities.includes("rich-text") && !this.#isReadOnly()
      ? findIdentified(this.#frame()!.contentDocument!, elementId) as HTMLElement | undefined
      : undefined;
    const markup = editableMarkup(this.#storedValue(target));
    if (element && markup !== undefined) {
      this.#editRichText(target, element, markup);
    } else {
      element?.removeAttribute("contenteditable");
      this.#selectTarget(target);
    }
  }

  /**
   * Edits the stored markup, not the rendered page: rendering resolves links to real URLs, and those
   * must not be written back. The attribute goes on first so a refresh cannot replace the element.
   */
  async #editRichText(target: FrameTarget, element: HTMLElement, original: string) {
    element.setAttribute("contenteditable", "true");
    await this.updateComplete;

    const configuration = await this.#richTextConfiguration(target);
    if (!configuration) {
      element.removeAttribute("contenteditable");
      this.#selectTarget(target);
      return;
    }

    const editor = await createRichTextEditor(this, element, original, configuration, (markup) => this.#setText(target, markup));
    const onKeydown = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        this.#setText(target, original);
        editor.commands.setContent(original, { emitUpdate: false });
        this.#endRichText();
      }
    };

    element.addEventListener("keydown", onKeydown);
    this.#richTextContext.setEditor(editor);
    const resizes = new ResizeObserver(this.#placeRichTextToolbar);
    resizes.observe(element);
    resizes.observe(this.#frame()!);
    element.ownerDocument.defaultView?.addEventListener("scroll", this.#placeRichTextToolbar);
    this._richText = { target, element, original, editor, configuration, onKeydown, resizes };
    editor.commands.focus();

    await this.updateComplete;
    this.#placeRichTextToolbar();
  }

  /** The toolbar's elements only exist in this window, so it floats over the frame instead of going in it. */
  #placeRichTextToolbar = () => {
    const toolbar = this.shadowRoot?.querySelector<HTMLElement>(".rich-text-toolbar");
    const frame = this.#frame();
    const preview = this.shadowRoot?.querySelector(".preview");
    if (!toolbar || !frame || !preview || !this._richText) {
      return;
    }

    const origin = preview.getBoundingClientRect();
    const bounds = frame.getBoundingClientRect();
    const { top, left } = placeToolbar(
      this._richText.element.getBoundingClientRect(),
      {
        top: bounds.top - origin.top,
        bottom: bounds.bottom - origin.top,
        left: bounds.left - origin.left,
        right: bounds.right - origin.left,
      },
      { width: toolbar.offsetWidth, height: toolbar.offsetHeight },
    );

    toolbar.style.top = `${top}px`;
    toolbar.style.left = `${left}px`;
  };

  /** The text is in another window, and clicking a button here would take the keyboard away from it. */
  #keepEditorFocus = (event: MouseEvent) => {
    event.preventDefault();
  };

  /** Tiptap focuses its element, but that does not move the keyboard back into the frame's window. */
  #returnFocus = () => {
    this.#frame()?.contentWindow?.focus();
    this._richText?.editor.commands.focus();
  };

  /** The element goes back to plain markup until the refresh this schedules renders it properly. */
  #endRichText() {
    const edit = this._richText;
    if (!edit) {
      return;
    }

    const markup = edit.editor.getHTML();
    edit.editor.destroy();
    edit.resizes.disconnect();
    edit.element.ownerDocument.defaultView?.removeEventListener("scroll", this.#placeRichTextToolbar);
    edit.element.removeEventListener("keydown", edit.onKeydown);
    edit.element.removeAttribute("contenteditable");
    edit.element.innerHTML = markup;
    this.#richTextContext.setEditor(undefined);
    this._richText = undefined;
    this.#scheduleRefresh();
  }

  async #editDictionary(key: string) {
    const result = await editDictionaryItem(key, dictionaryEditSteps(this));
    if (result === "saved") {
      this.#scheduleRefresh();
    } else if (result === "unavailable") {
      this._message = "This text can't be changed here: its translation was not found, or you don't have access to Translation.";
    }
  }

  async #loadLinkedDrafts(documentKey: string, culture?: string | null) {
    try {
      const { data } = await getVisualEditorLinkedDraftsByDocumentKey({ path: { documentKey }, query: { culture: culture ?? undefined } });
      this._linkedDrafts = data;
    } catch {
      this._linkedDrafts = [];
    }
  }

  /** A document saved from here renders as its draft, and goes live when this page is published. */
  async #linkDraft(linkedKey: string) {
    const documentKey = this.#workspace?.getUnique();
    if (!documentKey) {
      return;
    }

    try {
      await postVisualEditorLinkedDrafts({ body: { documentKey, linkedKey } });
    } catch {
      this._message = "The changes were saved, but they could not be tied to this page, so publishing it will not publish them.";
    }
    this.#scheduleRefresh();
  }

  async #unlinkDraft(linkedKey: string) {
    const documentKey = this.#workspace?.getUnique();
    if (!documentKey) {
      return;
    }

    await deleteVisualEditorLinkedDraftsByDocumentKeyByLinkedKey({ path: { documentKey, linkedKey } });
    this.#scheduleRefresh();
  }

  #renderLinkedDrafts() {
    return html`
      <div class="linked">
        <span>Publishing this page also publishes</span>
        ${this._linkedDrafts.map((draft) => html`
          <uui-tag look="secondary">
            ${draft.name}
            <button
              type="button"
              title="Leave ${draft.name} out: its draft stays unpublished"
              aria-label="Leave ${draft.name} out"
              @click=${() => this.#unlinkDraft(draft.key)}>
              <uui-icon name="icon-delete"></uui-icon>
            </button>
          </uui-tag>
        `)}
      </div>
    `;
  }

  #showElement(elementId?: string) {
    if (elementId) {
      this.#post({ type: "show", elementId });
    }
  }

  #renderChanges() {
    if (!this.#publishedUrl) {
      return html`<p class="empty">This page has not been published, so all of it is new.</p>`;
    }

    if (this._changes.length === 0) {
      return html`<p class="empty">This draft matches the published page.</p>`;
    }

    return this._changes.map((change) => html`
      <button class="item" ?disabled=${!change.elementId} @click=${() => this.#showElement(change.elementId)}>
        <span class="tag ${change.kind}">${CHANGE_LABELS[change.kind]}</span>
        <span>${change.label}</span>
      </button>
    `);
  }

  #renderCheck() {
    if (this._issues.length === 0) {
      return html`<p class="empty">No problems found on this page.</p>`;
    }

    return this._issues.map((issue) => html`
      <button class="item" ?disabled=${!issue.elementId} @click=${() => this.#showElement(issue.elementId)}>
        <span class="tag ${issue.severity}">${issue.severity === "error" ? "Error" : "Warning"}</span>
        <span>${issue.message}</span>
      </button>
    `);
  }

  override render() {
    const focused = this._treeHidden && this._formHidden;

    return html`
      <section class="preview">
        <div class="toolbar">
          <div class="toolbar-group">
            <uui-button compact look="secondary" label="Undo" ?disabled=${!this._canUndo} @click=${() => this.#restore(this.#history.undo())}>
              <uui-icon name="icon-undo"></uui-icon>
            </uui-button>
            <uui-button compact look="secondary" label="Redo" ?disabled=${!this._canRedo} @click=${() => this.#restore(this.#history.redo())}>
              <uui-icon name="icon-redo"></uui-icon>
            </uui-button>
          </div>
          <div class="toolbar-group pill">
            ${DEVICES.map((device) => html`
              <uui-button
                compact
                look=${device.width === this._deviceWidth ? "primary" : "default"}
                label=${device.label}
                @click=${() => (this._deviceWidth = device.width)}>
                <uui-icon name=${device.icon}></uui-icon>
              </uui-button>
            `)}
          </div>
          <div class="toolbar-group">
            ${this._capabilities.includes("changes")
              ? html`<uui-button
                  look=${this._panel === "changes" ? "primary" : "default"}
                  label="Changes"
                  @click=${() => this.#togglePanel("changes")}>
                  Changes${this._panel === "changes" ? ` (${this._changes.length})` : ""}
                </uui-button>`
              : nothing}
            <uui-button
              look=${this._panel === "check" ? "primary" : "default"}
              label="Page check, ${this._issues.length} issues"
              @click=${() => this.#togglePanel("check")}>
              Page check
              ${this._issues.length > 0
                ? html`<span class="count" ?data-error=${this._issues.some((issue) => issue.severity === "error")}>${this._issues.length}</span>`
                : nothing}
            </uui-button>
            <div class="toolbar-group pill">
              <uui-button
                compact
                look="default"
                title=${this._treeHidden ? "Show the content tree" : "Hide the content tree"}
                label=${this._treeHidden ? "Show the content tree" : "Hide the content tree"}
                @click=${() => this.#setHidden("tree", !this._treeHidden)}>
                ${sidePanelIcon("tree", !this._treeHidden)}
              </uui-button>
              <uui-button
                compact
                look="default"
                title=${this._formHidden ? "Show the form" : "Hide the form"}
                label=${this._formHidden ? "Show the form" : "Hide the form"}
                @click=${() => this.#setHidden("form", !this._formHidden)}>
                ${sidePanelIcon("form", !this._formHidden)}
              </uui-button>
              <uui-button
                compact
                look=${focused ? "primary" : "default"}
                title=${focused ? "Leave focus mode" : "Focus mode: hide both sides"}
                label=${focused ? "Leave focus mode" : "Focus mode: hide both sides"}
                @click=${() => this.#toggleFocus()}>
                <uui-icon name="icon-fullscreen"></uui-icon>
              </uui-button>
            </div>
          </div>
        </div>
        ${this._richText
          ? html`<div
              class="rich-text-toolbar"
              @mousedown=${this.#keepEditorFocus}
              @click=${this.#returnFocus}>
              <umb-tiptap-toolbar
                .toolbar=${this._richText.configuration.getValueByAlias("toolbar") ?? [[[]]]}
                .editor=${this._richText.editor}
                .configuration=${this._richText.configuration}></umb-tiptap-toolbar>
              <uui-button look="primary" label="Done" @click=${() => this.#endRichText()}></uui-button>
            </div>`
          : nothing}
        ${this._panel
          ? html`<div class="panel">${this._panel === "changes" ? this.#renderChanges() : this.#renderCheck()}</div>`
          : nothing}
        ${this._linkedDrafts.length > 0 ? this.#renderLinkedDrafts() : nothing}
        ${this._message ? html`<p class="message">${this._message}</p>` : nothing}
        ${this._frameUrl
          ? html`<iframe
              title="Page preview"
              sandbox="allow-same-origin allow-scripts allow-forms"
              src=${this._frameUrl}
              style="width: ${this._deviceWidth}"
              @load=${this.#onFrameLoad}></iframe>`
          : nothing}
      </section>
      <section class="form">
        ${this._formFloating
          ? html`<div class="form-close">
              <uui-button compact look="secondary" label="Close the form" @click=${() => this.#setFormFloating(false)}>
                <uui-icon name="icon-delete"></uui-icon>
              </uui-button>
            </div>`
          : nothing}
        ${this._form ?? nothing}
      </section>
    `;
  }

  static override styles = css`
    :host {
      position: relative;
      display: grid;
      grid-template-columns: 3fr minmax(360px, 2fr);
      height: 100%;
      min-height: 0;
    }

    :host([form-hidden]) {
      grid-template-columns: minmax(0, 1fr);
    }

    :host([form-hidden]) .form {
      display: none;
    }

    :host([form-hidden][form-floating]) .form {
      position: absolute;
      inset-block: 0;
      inset-inline-end: 0;
      z-index: 2;
      display: block;
      width: max(360px, 40%);
      max-width: 100%;
      background: var(--uui-color-background);
      box-shadow: var(--uui-shadow-depth-3);
    }

    .form-close {
      position: sticky;
      top: 0;
      z-index: 1;
      display: flex;
      justify-content: flex-end;
      padding: var(--uui-size-space-2);
      background: var(--uui-color-background);
    }

    .form {
      min-width: 0;
      overflow: auto;
      border-left: 1px solid var(--uui-color-border);
    }

    .preview {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--uui-size-space-3);
      min-width: 0;
      min-height: 0;
      padding: var(--uui-size-space-3);
      background: var(--uui-color-surface-alt);
    }

    .toolbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: var(--uui-size-space-3);
      width: 100%;
    }

    .toolbar-group {
      display: flex;
      gap: var(--uui-size-space-1);
    }

    .pill {
      gap: 0;
      padding: 2px;
      background: var(--uui-color-border);
      border-radius: 999px;
      --uui-button-border-radius: 999px;
    }

    .toolbar-group {
      align-items: center;
    }

    .count {
      display: inline-block;
      min-width: 1.5em;
      margin-inline-start: var(--uui-size-space-1);
      padding-inline: 0.4em;
      color: var(--uui-color-warning-contrast);
      font-size: 0.85em;
      line-height: 1.5;
      text-align: center;
      background: var(--uui-color-warning);
      border-radius: 999px;
    }

    .count[data-error] {
      color: var(--uui-color-danger-contrast);
      background: var(--uui-color-danger);
    }

    .rich-text-toolbar {
      position: absolute;
      z-index: 1;
      display: flex;
      gap: var(--uui-size-space-3);
      align-items: center;
      width: max-content;
      max-width: calc(100% - 2 * var(--uui-size-space-3) - 16px);
      padding: var(--uui-size-space-1) var(--uui-size-space-3) var(--uui-size-space-1) 0;
      background: var(--uui-color-surface);
      border-radius: var(--uui-border-radius);
      box-shadow: var(--uui-shadow-depth-3);
    }

    .rich-text-toolbar umb-tiptap-toolbar {
      flex: 1;
      min-width: 0;
      border: 0;
      border-radius: var(--uui-border-radius);
    }

    .panel {
      flex: none;
      width: 100%;
      max-height: 30%;
      overflow: auto;
      background: var(--uui-color-surface);
      border: 1px solid var(--uui-color-border);
    }

    .empty {
      margin: 0;
      padding: var(--uui-size-space-3);
    }

    .item {
      display: flex;
      gap: var(--uui-size-space-3);
      align-items: baseline;
      width: 100%;
      padding: var(--uui-size-space-2) var(--uui-size-space-3);
      color: inherit;
      font: inherit;
      text-align: left;
      background: none;
      border: 0;
      border-bottom: 1px solid var(--uui-color-divider);
      cursor: pointer;
    }

    .item:disabled {
      cursor: default;
    }

    .item:not(:disabled):hover {
      background: var(--uui-color-surface-emphasis);
    }

    .tag {
      flex: none;
      width: 5em;
      font-size: 12px;
      font-weight: 700;
    }

    .tag.added {
      color: #1b8a4b;
    }

    .tag.changed,
    .tag.warning {
      color: #946500;
    }

    .tag.moved {
      color: #7a3fb5;
    }

    .tag.removed,
    .tag.error {
      color: var(--uui-color-danger);
    }

    .message {
      margin: 0;
      color: var(--uui-color-text-alt);
    }

    .linked {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--uui-size-space-2);
      color: var(--uui-color-text-alt);
    }

    .linked button {
      display: inline-flex;
      padding: 0;
      margin-inline-start: var(--uui-size-space-1);
      color: inherit;
      background: none;
      border: 0;
      cursor: pointer;
    }

    iframe {
      flex: 1;
      max-width: 100%;
      min-height: 0;
      border: 1px solid var(--uui-color-border);
      background: #fff;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "binbraco-visual-editor-workspace-view": BinbracoVisualEditorWorkspaceViewElement;
  }
}
