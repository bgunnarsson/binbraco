import type { UmbControllerHost } from "@umbraco-cms/backoffice/controller-api";
import { UMB_DOCUMENT_ENTITY_TYPE } from "@umbraco-cms/backoffice/document";
import { DocumentService } from "@umbraco-cms/backoffice/external/backend-api";
import { tryExecute } from "@umbraco-cms/backoffice/resources";
import { UmbModalRouteRegistrationController } from "@umbraco-cms/backoffice/router";
import { UMB_WORKSPACE_MODAL } from "@umbraco-cms/backoffice/workspace";

/** When each of a document's variants was last saved, so a save in the modal can be told from a look. */
async function savedAt(host: UmbControllerHost, documentKey: string) {
  const { data } = await tryExecute(host, DocumentService.getDocumentById({ path: { id: documentKey } }), {
    disableNotifications: true,
  });
  return data?.variants.map((variant) => `${variant.culture}:${variant.updateDate}`).join();
}

/**
 * Opens another document, such as a settings node, in Umbraco's own editor beside the page, the way
 * a picker opens what it picked. Its own path, because the form's pickers register the same modal.
 */
export class DocumentModal {
  #host: UmbControllerHost;
  #registration: UmbModalRouteRegistrationController<typeof UMB_WORKSPACE_MODAL.DATA, typeof UMB_WORKSPACE_MODAL.VALUE>;
  #open?: { documentKey: string; before?: string };

  /** `onSaved` gets the document when the editor saved it before closing. */
  constructor(host: UmbControllerHost, onSaved: (documentKey: string) => void) {
    this.#host = host;
    this.#registration = new UmbModalRouteRegistrationController(host, UMB_WORKSPACE_MODAL)
      .addAdditionalPath("binbraco-document")
      .onSetup(() => ({ data: { entityType: UMB_DOCUMENT_ENTITY_TYPE, preset: {} } }))
      .onSubmit(() => this.#closed(onSaved))
      .onReject(() => this.#closed(onSaved));
  }

  async open(documentKey: string) {
    this.#open = { documentKey, before: await savedAt(this.#host, documentKey) };
    this.#registration.open({}, `edit/${documentKey}`);
  }

  async #closed(onSaved: (documentKey: string) => void) {
    const open = this.#open;
    this.#open = undefined;
    if (open && (await savedAt(this.#host, open.documentKey)) !== open.before) {
      onSaved(open.documentKey);
    }
  }
}
