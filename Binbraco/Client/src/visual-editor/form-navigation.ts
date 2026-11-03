import { UMB_BLOCK_ENTRY_CONTEXT, UMB_BLOCK_WORKSPACE_CONTEXT } from "@umbraco-cms/backoffice/block";
import { UmbContextConsumer } from "@umbraco-cms/backoffice/context-api";
import type { UmbContentTypeStructureManager } from "@umbraco-cms/backoffice/content-type";
import { UmbPropertyElement } from "@umbraco-cms/backoffice/property";
import { encodeFolderName } from "@umbraco-cms/backoffice/router";

const MODAL_CONTAINER = "umb-backoffice-modal-container";
const RENDER_WAIT = 3000;

type FormStructure = Pick<UmbContentTypeStructureManager, "getPropertyStructureByAlias" | "getContentTypes">;
type FormContainer = { id: string; name?: string | null; type: string; parent?: { id: string } | null };

/** Finds the first element under root, through nested shadow roots, that matches. */
export function findDeep(root: ParentNode, matches: (element: Element) => boolean): HTMLElement | undefined {
  for (const element of root.querySelectorAll("*")) {
    if (matches(element)) {
      return element as HTMLElement;
    }

    const found = element.shadowRoot ? findDeep(element.shadowRoot, matches) : undefined;
    if (found) {
      return found;
    }
  }

  return undefined;
}

function findProperty(root: ParentNode, alias: string) {
  return findDeep(root, (element) => element instanceof UmbPropertyElement && element.alias === alias);
}

/**
 * Brings a property into view and puts the cursor in it, if it has an input. On a tab that has just been
 * switched to, the property renders a frame or two before its editor's input, so the input is waited for.
 */
async function revealProperty(property: HTMLElement) {
  property.scrollIntoView({ behavior: "smooth", block: "center" });
  property.animate(
    [{ backgroundColor: "var(--uui-color-focus)" }, { backgroundColor: "transparent" }],
    { duration: 900, easing: "ease-out" },
  );

  const input = await waitFor(() => findDeep(property.shadowRoot ?? property, (element) => element.matches("input, textarea, select, [contenteditable=true]")));
  input?.focus({ preventScroll: true });
}

/** The data-mark of the tab showing a container: a group sits under its tab, or on the root tab. */
export function tabMark(containers: ReadonlyArray<FormContainer>, containerId?: string | null) {
  let container = containers.find(({ id }) => id === containerId);
  while (container?.parent) {
    const parentId = container.parent.id;
    container = containers.find(({ id }) => id === parentId);
  }

  return container?.type === "Tab" ? `content-tab:tab/${encodeFolderName(container.name ?? "")}` : "content-tab:root";
}

function waitFor<T>(find: () => T | undefined) {
  const deadline = performance.now() + RENDER_WAIT;

  return new Promise<T | undefined>((resolve) => {
    const attempt = () => {
      const found = find();
      if (found || performance.now() >= deadline) {
        resolve(found);
      } else {
        requestAnimationFrame(attempt);
      }
    };

    attempt();
  });
}

/** Umbraco renders only the active tab, so what is not found may be behind the tab of the property holding it. */
async function findOnTab<T>(root: ParentNode, structure: FormStructure | undefined, alias: string | undefined, find: () => T | undefined) {
  const found = find();
  if (found || !structure || !alias) {
    return found;
  }

  const property = await structure.getPropertyStructureByAlias(alias);
  if (!property) {
    return undefined;
  }

  const mark = tabMark(structure.getContentTypes().flatMap((type) => type.containers ?? []), property.container?.id);
  const tab = findDeep(root, (element) => element.getAttribute("data-mark") === mark);
  const link = tab && findDeep(tab.shadowRoot ?? tab, (element) => element.matches("a, button"));
  if (!link) {
    return undefined;
  }

  link.click();
  return waitFor(find);
}

/** Brings the form to the tab holding a property. */
export async function showField(form: HTMLElement, structure: FormStructure | undefined, alias: string) {
  const root = form.shadowRoot ?? form;
  await findOnTab(root, structure, alias, () => findProperty(root, alias));
}

/** Brings the form to the tab holding a block, which is the tab of the property it belongs to. */
export async function showBlock(form: HTMLElement, structure: FormStructure | undefined, blockKey: string, alias?: string) {
  await findOnTab(form.shadowRoot ?? form, structure, alias, () => findEntry(form, blockKey));
}

export async function revealField(form: HTMLElement, alias: string) {
  const property = findProperty(form.shadowRoot ?? form, alias);
  if (property) {
    await revealProperty(property);
  }
}

/** Finds the rendered entry of a block in the form. */
function findEntry(form: HTMLElement, blockKey: string) {
  return findDeep(
    form.shadowRoot ?? form,
    (element) => (element as Element & { contentKey?: string }).contentKey === blockKey,
  );
}

/** Opens a block's editor beside the preview, sending its edits to the document as they are typed. */
export function openBlock(form: HTMLElement, blockKey: string, alias?: string) {
  const entry = findEntry(form, blockKey);
  if (!entry) {
    return;
  }

  const consumer = new UmbContextConsumer(entry, UMB_BLOCK_ENTRY_CONTEXT, (block) => {
    consumer.destroy();
    block?.edit();
    prepareModal(alias);
  });
  consumer.hostConnected();
}

/** Opens Umbraco's block catalogue to insert directly above a block: its inline button sits before each entry. */
export function addBlockBefore(form: HTMLElement, blockKey: string) {
  const button = findEntry(form, blockKey)?.previousElementSibling;
  clickCreateButton(button?.localName === "uui-button-inline-create" ? button : undefined);
}

/** Opens Umbraco's block catalogue to insert directly below a block. */
export function addBlockAfter(form: HTMLElement, blockKey: string) {
  const entry = findEntry(form, blockKey);
  const next = entry?.nextElementSibling;
  const button = next?.localName === "uui-button-inline-create"
    ? next
    : entry?.parentNode && findDeep(entry.parentNode, (element) => element.matches('uui-button[look="placeholder"]'));
  clickCreateButton(button);
}

function clickCreateButton(button?: Element | null) {
  const link = button && findDeep((button as HTMLElement).shadowRoot ?? button, (element) => element.matches("a, button"));
  (link as HTMLElement | undefined)?.click();
  narrowModal();
}

function findModals() {
  const modals = findDeep(document, (element) => element.localName === MODAL_CONTAINER);
  return modals && (modals.shadowRoot ?? modals);
}

/** The default width and backdrop of a block modal would hide the preview being edited. */
function narrowModal() {
  const deadline = performance.now() + RENDER_WAIT;

  const attempt = () => {
    const modals = findModals();
    const sidebar = modals && findDeep(modals, (element) => element.localName === "uui-modal-sidebar");
    if (sidebar) {
      sidebar.setAttribute("size", "small");
      sidebar.style.setProperty("--uui-modal-color-backdrop", "transparent");
    } else if (performance.now() < deadline) {
      requestAnimationFrame(attempt);
    }
  };

  attempt();
}

function prepareModal(alias?: string) {
  narrowModal();
  const deadline = performance.now() + RENDER_WAIT;

  const attempt = () => {
    const modals = findModals();
    const anyProperty = modals && findDeep(modals, (element) => element instanceof UmbPropertyElement);
    if (!anyProperty) {
      if (performance.now() < deadline) {
        requestAnimationFrame(attempt);
      }
      return;
    }

    const workspace = new UmbContextConsumer(anyProperty, UMB_BLOCK_WORKSPACE_CONTEXT, async (context) => {
      workspace.destroy();
      context?.establishLiveSync();

      const property = alias ? await findOnTab(modals, context?.content.structure, alias, () => findProperty(modals, alias)) : undefined;
      if (property) {
        await revealProperty(property);
      }
    });
    workspace.hostConnected();
  };

  attempt();
}
