import { UmbModalToken } from "@umbraco-cms/backoffice/modal";

export type BinbracoDictionaryModalData = { unique: string };

export const BINBRACO_DICTIONARY_MODAL = new UmbModalToken<BinbracoDictionaryModalData>("Binbraco.Modal.Dictionary", {
  modal: { type: "dialog" },
});
