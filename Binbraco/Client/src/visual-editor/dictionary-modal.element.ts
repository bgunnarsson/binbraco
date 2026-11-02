import { UmbDictionaryDetailRepository } from "@umbraco-cms/backoffice/dictionary";
import { css, customElement, html, nothing, repeat, state } from "@umbraco-cms/backoffice/external/lit";
import { UmbLanguageCollectionRepository } from "@umbraco-cms/backoffice/language";
import { UmbModalBaseElement } from "@umbraco-cms/backoffice/modal";
import type { BinbracoDictionaryModalData } from "./dictionary-modal.token.js";

type Item = NonNullable<Awaited<ReturnType<UmbDictionaryDetailRepository["requestByUnique"]>>["data"]>;
type Language = { unique: string; name: string };

/** Saves through Umbraco's own dictionary repository, so its permissions and notifications apply. */
@customElement("binbraco-dictionary-modal")
export default class BinbracoDictionaryModalElement extends UmbModalBaseElement<BinbracoDictionaryModalData> {
  #items = new UmbDictionaryDetailRepository(this);
  #languageCollection = new UmbLanguageCollectionRepository(this);

  @state() private _item?: Item;
  @state() private _languages: Array<Language> = [];
  @state() private _saving = false;

  override async firstUpdated() {
    const [{ data: item }, { data: languages }] = await Promise.all([
      this.#items.requestByUnique(this.data!.unique),
      this.#languageCollection.requestCollection({}),
    ]);

    this._languages = languages?.items ?? [];
    this._item = item;
  }

  #translation(isoCode: string) {
    return this._item?.translations.find((item) => item.isoCode === isoCode)?.translation ?? "";
  }

  #setTranslation(isoCode: string, translation: string) {
    const others = this._item!.translations.filter((item) => item.isoCode !== isoCode);
    this._item = { ...this._item!, translations: [...others, { isoCode, translation }] };
  }

  async #save() {
    this._saving = true;
    const { error } = await this.#items.save(this._item!);
    this._saving = false;
    if (!error) {
      this._submitModal();
    }
  }

  override render() {
    return html`
      <uui-dialog-layout headline=${this._item?.name ?? "Translation"}>
        ${this._item
          ? repeat(this._languages, ({ unique }) => unique, ({ unique, name }) => html`
              <uui-label for=${unique}>${name}</uui-label>
              <uui-textarea
                id=${unique}
                label=${name}
                auto-height
                .value=${this.#translation(unique)}
                @input=${(event: Event) => this.#setTranslation(unique, (event.target as HTMLInputElement).value)}></uui-textarea>
            `)
          : nothing}
        <uui-button slot="actions" label="Cancel" @click=${this._rejectModal}></uui-button>
        <uui-button
          slot="actions"
          color="danger"
          look="primary"
          label="Save to the live site"
          ?disabled=${!this._item}
          .state=${this._saving ? "waiting" : undefined}
          @click=${this.#save}></uui-button>
      </uui-dialog-layout>
    `;
  }

  static override styles = css`
    uui-dialog-layout {
      min-inline-size: 40ch;
      max-inline-size: 60ch;
    }

    uui-label {
      display: block;
      margin-block-end: var(--uui-size-space-1);
    }

    uui-textarea {
      width: 100%;
      margin-block-end: var(--uui-size-space-4);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "binbraco-dictionary-modal": BinbracoDictionaryModalElement;
  }
}
