import { html } from "@umbraco-cms/backoffice/external/lit";
import { DictionaryService } from "@umbraco-cms/backoffice/external/backend-api";
import type { UmbControllerHost } from "@umbraco-cms/backoffice/controller-api";
import { umbConfirmModal, umbOpenModal } from "@umbraco-cms/backoffice/modal";
import { tryExecute } from "@umbraco-cms/backoffice/resources";
import { BINBRACO_DICTIONARY_MODAL } from "./dictionary-modal.token.js";

export type DictionaryEditSteps = {
  find(key: string): Promise<string | undefined>;
  warn(key: string): Promise<boolean>;
  open(unique: string): Promise<boolean>;
};

export type DictionaryEditResult = "saved" | "cancelled" | "unavailable";

/** The dialog opens only after the warning is accepted: a dictionary save has no draft to fall back on. */
export async function editDictionaryItem(key: string, { find, warn, open }: DictionaryEditSteps): Promise<DictionaryEditResult> {
  const unique = await find(key);
  if (!unique) {
    return "unavailable";
  }

  if (!(await warn(key))) {
    return "cancelled";
  }

  return (await open(unique)) ? "saved" : "cancelled";
}

export function dictionaryEditSteps(host: UmbControllerHost): DictionaryEditSteps {
  return {
    /** Umbraco's filter matches any part of a key, so the exact one is picked out of the results. */
    async find(key) {
      const { data } = await tryExecute(host, DictionaryService.getDictionary({ query: { filter: key, take: 100 } }), {
        disableNotifications: true,
      });
      return data?.items.find((item) => item.name === key)?.id;
    },

    warn(key) {
      return umbConfirmModal(host, {
        headline: "This text is shared across the whole site",
        content: html`
          <p>It comes from the translation <strong>${key}</strong>.</p>
          <p>
            Saving changes it on every page that uses it, on the live site, straight away. It is not part of this page's
            draft, so Publish and Undo do not apply to it.
          </p>
        `,
        color: "warning",
        confirmLabel: "Continue",
      }).then(
        () => true,
        () => false,
      );
    },

    open(unique) {
      return umbOpenModal(host, BINBRACO_DICTIONARY_MODAL, { data: { unique } }).then(
        () => true,
        () => false,
      );
    },
  };
}
