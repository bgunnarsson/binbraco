import { css, customElement, html, nothing, state } from "@umbraco-cms/backoffice/external/lit";
import { firstValueFrom } from "@umbraco-cms/backoffice/external/rxjs";
import { UMB_DOCUMENT_WORKSPACE_CONTEXT } from "@umbraco-cms/backoffice/document";
import { createExtensionElement } from "@umbraco-cms/backoffice/extension-api";
import { umbExtensionsRegistry } from "@umbraco-cms/backoffice/extension-registry";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UMB_PROPERTY_DATASET_CONTEXT } from "@umbraco-cms/backoffice/property";
import type { ManifestWorkspaceView } from "@umbraco-cms/backoffice/workspace";
import { UmbVariantId } from "@umbraco-cms/backoffice/variant";
import { postVisualEditorSessions } from "../api/sdk.gen.js";
import { findProperty } from "./find-property.js";
import { connectFrame, refreshFrame } from "./preview-frame.js";

const REFRESH_DELAY = 250;
const CONTENT_EDITOR_VIEW = "Umb.WorkspaceView.Document.Edit";

const DEVICES = [
  { label: "Desktop", icon: "icon-display", width: "100%" },
  { label: "Tablet", icon: "icon-ipad", width: "820px" },
  { label: "Mobile", icon: "icon-iphone", width: "390px" },
];

@customElement("binbraco-visual-editor-workspace-view")
export default class BinbracoVisualEditorWorkspaceViewElement extends UmbLitElement {
  #workspace?: typeof UMB_DOCUMENT_WORKSPACE_CONTEXT.TYPE;
  #variantId = UmbVariantId.CreateInvariant();
  #values: Array<{ alias: string; culture?: string | null; segment?: string | null; value?: unknown }> = [];
  #name = "";
  #refreshTimer?: number;
  #refreshAbort?: AbortController;

  @state() private _form?: HTMLElement;
  @state() private _frameUrl?: string;
  @state() private _deviceWidth = DEVICES[0].width;
  @state() private _message?: string;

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
        this.#scheduleRefresh();
      }, "values");
    });

    this.#loadForm();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.clearTimeout(this.#refreshTimer);
    this.#refreshAbort?.abort();
  }

  async #loadForm() {
    const manifest = await firstValueFrom(
      umbExtensionsRegistry.byTypeAndAlias("workspaceView", CONTENT_EDITOR_VIEW),
    );
    this._form = await createExtensionElement(manifest as ManifestWorkspaceView);
  }

  #scheduleRefresh() {
    window.clearTimeout(this.#refreshTimer);
    this.#refreshTimer = window.setTimeout(() => this.#refresh(), REFRESH_DELAY);
  }

  async #refresh() {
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
          values: this.#values
            .filter((value) => !value.segment && (!value.culture || value.culture === culture))
            .map(({ alias, value }) => ({ alias, value })),
        },
      });

      if (this._frameUrl) {
        await refreshFrame(this.shadowRoot!.querySelector("iframe")!, data.url, abort.signal);
      } else {
        this._frameUrl = data.url;
      }
      this._message = undefined;
    } catch (error) {
      if (abort.signal.aborted) {
        return;
      }

      const status = (error as { status?: number }).status;
      this._message = status === 409
        ? "This document has no template, so there is nothing to preview."
        : "The preview could not be rendered.";
    }
  }

  #onFrameLoad(event: Event) {
    connectFrame(event.target as HTMLIFrameElement, (alias) => this.#focusField(alias));
  }

  #focusField(alias: string) {
    const property = this._form && findProperty(this._form.shadowRoot ?? this._form, alias);
    if (!property) {
      return;
    }

    property.scrollIntoView({ behavior: "smooth", block: "center" });
    property.animate(
      [{ backgroundColor: "var(--uui-color-focus)" }, { backgroundColor: "transparent" }],
      { duration: 900, easing: "ease-out" },
    );
  }

  override render() {
    return html`
      <section class="form">${this._form ?? nothing}</section>
      <section class="preview">
        <uui-button-group class="devices">
          ${DEVICES.map((device) => html`
            <uui-button
              compact
              look=${device.width === this._deviceWidth ? "primary" : "secondary"}
              label=${device.label}
              @click=${() => (this._deviceWidth = device.width)}>
              <uui-icon name=${device.icon}></uui-icon>
            </uui-button>
          `)}
        </uui-button-group>
        ${this._message ? html`<p class="message">${this._message}</p>` : nothing}
        ${this._frameUrl
          ? html`<iframe
              title="Page preview"
              src=${this._frameUrl}
              style="width: ${this._deviceWidth}"
              @load=${this.#onFrameLoad}></iframe>`
          : nothing}
      </section>
    `;
  }

  static override styles = css`
    :host {
      display: grid;
      grid-template-columns: minmax(360px, 2fr) 3fr;
      height: 100%;
      min-height: 0;
    }

    .form {
      min-width: 0;
      overflow: auto;
      border-right: 1px solid var(--uui-color-border);
    }

    .preview {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--uui-size-space-3);
      min-width: 0;
      min-height: 0;
      padding: var(--uui-size-space-3);
      background: var(--uui-color-surface-alt);
    }

    .message {
      margin: 0;
      color: var(--uui-color-text-alt);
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
