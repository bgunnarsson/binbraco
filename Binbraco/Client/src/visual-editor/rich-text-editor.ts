import type { UmbControllerHost } from "@umbraco-cms/backoffice/controller-api";
import { UmbDataTypeDetailRepository } from "@umbraco-cms/backoffice/data-type";
import { UmbDocumentTypeDetailRepository } from "@umbraco-cms/backoffice/document-type";
import { firstValueFrom } from "@umbraco-cms/backoffice/external/rxjs";
import { loadManifestApi } from "@umbraco-cms/backoffice/extension-api";
import { umbExtensionsRegistry } from "@umbraco-cms/backoffice/extension-registry";
import { UmbPropertyEditorConfigCollection } from "@umbraco-cms/backoffice/property-editor";
import { Editor, type AnyExtension } from "@umbraco-cms/backoffice/tiptap";

const ESSENTIALS_EXTENSION = "Umb.Tiptap.RichTextEssentials";

export type RichTextConfiguration = UmbPropertyEditorConfigCollection;
type TiptapExtensionApi = {
  manifest?: unknown;
  getTiptapExtensions(args: { configuration: RichTextConfiguration }): Array<AnyExtension> | undefined;
  setEditor(editor: Editor): void;
};

/** A block's element type may take the property from a composition. */
export async function findBlockDataType(host: UmbControllerHost, contentTypeKey: string, alias: string): Promise<string | undefined> {
  const { data } = await new UmbDocumentTypeDetailRepository(host).requestByUnique(contentTypeKey);
  const own = data?.properties.find((property) => property.alias === alias);
  if (own) {
    return own.dataType.unique;
  }

  for (const { contentType } of data?.compositions ?? []) {
    const inherited = await findBlockDataType(host, contentType.unique, alias);
    if (inherited) {
      return inherited;
    }
  }

  return undefined;
}

export async function loadRichTextConfiguration(host: UmbControllerHost, dataTypeUnique: string) {
  const { data } = await new UmbDataTypeDetailRepository(host).requestByUnique(dataTypeUnique);
  return data?.editorAlias === "Umbraco.RichText" ? new UmbPropertyEditorConfigCollection(data.values) : undefined;
}

/** Follows umb-input-tiptap, which cannot be used itself: a page in a frame has none of the backoffice's elements. */
async function loadExtensions(host: UmbControllerHost, configuration: RichTextConfiguration) {
  const enabled = configuration.getValueByAlias<Array<string>>("extensions") ?? [];
  const aliases = enabled.includes(ESSENTIALS_EXTENSION) ? enabled : [ESSENTIALS_EXTENSION, ...enabled];
  const manifests = await firstValueFrom(umbExtensionsRegistry.byTypeAndAliases("tiptapExtension", aliases));

  const apis = await Promise.all(manifests.map(async (manifest) => {
    const api = manifest.api ? await loadManifestApi(manifest.api) : undefined;
    if (!api) {
      return undefined;
    }

    const extension = new (api as unknown as new (host: UmbControllerHost) => TiptapExtensionApi)(host);
    extension.manifest = manifest;
    return extension;
  }));

  return apis.filter((api) => api !== undefined);
}

/** `mount` makes the page's element the editor itself, so a wrapper cannot change how the site styles it. */
export async function createRichTextEditor(
  host: UmbControllerHost,
  element: HTMLElement,
  markup: string,
  configuration: RichTextConfiguration,
  onChange: (markup: string) => void,
) {
  const apis = await loadExtensions(host, configuration);
  const extensions = new Map(apis.flatMap((api) => api.getTiptapExtensions({ configuration }) ?? []).map((extension) => [extension.name, extension]));

  element.replaceChildren();
  return new Editor({
    element: { mount: element },
    enableCoreExtensions: { textDirection: false },
    extensions: [...extensions.values()],
    content: markup,
    injectCSS: false,
    onBeforeCreate: ({ editor }) => apis.forEach((api) => api.setEditor(editor)),
    onUpdate: ({ editor, transaction }) => {
      if (transaction.docChanged) {
        onChange(editor.getHTML());
      }
    },
  });
}
