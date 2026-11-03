import { UMB_BLOCK_ENTRY_CONTEXT, UMB_BLOCK_MANAGER_CONTEXT, UMB_BLOCK_WORKSPACE_CONTEXT } from "@umbraco-cms/backoffice/block";
import { UmbContextConsumer, type UmbContextMinimal, type UmbContextToken } from "@umbraco-cms/backoffice/context-api";
import { filter, firstValueFrom } from "@umbraco-cms/backoffice/external/rxjs";
import { UMB_MODAL_CONTEXT } from "@umbraco-cms/backoffice/modal";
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
  highlight(property);
  const input = await waitFor(() => findDeep(property.shadowRoot ?? property, (element) => element.matches("input, textarea, select, [contenteditable=true]")));
  input?.focus({ preventScroll: true });
}

function highlight(element: HTMLElement) {
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  element.animate(
    [{ backgroundColor: "var(--uui-color-focus)" }, { backgroundColor: "transparent" }],
    { duration: 900, easing: "ease-out" },
  );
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
  const root = form.shadowRoot ?? form;
  await findOnTab(root, structure, alias, () => findEntry(root, blockKey));
}

export async function revealField(form: HTMLElement, alias: string) {
  const property = findProperty(form.shadowRoot ?? form, alias);
  if (property) {
    await revealProperty(property);
  }
}

/** Finds every element under root, through nested shadow roots, that matches. */
function findAllDeep(root: ParentNode, matches: (element: Element) => boolean): Array<HTMLElement> {
  return [...root.querySelectorAll("*")].flatMap((element) => [
    ...(matches(element) ? [element as HTMLElement] : []),
    ...(element.shadowRoot ? findAllDeep(element.shadowRoot, matches) : []),
  ]);
}

/** Finds the rendered entry of a block, in the form or in an open block's editor. */
function findEntry(root: ParentNode, blockKey: string) {
  return findDeep(root, (element) => (element as Element & { contentKey?: string }).contentKey === blockKey);
}

export type BlockChain = Array<{ blockKey: string; field?: string }>;

/**
 * Opens the editors of the blocks holding a block, outermost first, each on the tab of the field
 * holding the next, and gives back where the block's own entry renders.
 */
async function openHolders(form: HTMLElement, chain: BlockChain) {
  let root: ParentNode = form.shadowRoot ?? form;
  for (const [index, { blockKey, field }] of chain.slice(0, -1).entries()) {
    const entry = await waitFor(() => findEntry(root, blockKey));
    const modal = entry && (await editEntry(entry));
    if (!modal) {
      return undefined;
    }

    await findOnTab(modal.root, modal.structure, field, () => findEntry(modal.root, chain[index + 1].blockKey));
    root = modal.root;
  }

  return root;
}

/** Opens a block's editor beside the preview, sending its edits to the document as they are typed. */
export async function openBlock(form: HTMLElement, chain: BlockChain, alias?: string) {
  const root = await openHolders(form, chain);
  const entry = root && (await waitFor(() => findEntry(root, chain[chain.length - 1].blockKey)));
  const modal = entry && (await editEntry(entry));
  const property = modal && alias ? await findOnTab(modal.root, modal.structure, alias, () => findProperty(modal.root, alias)) : undefined;
  if (property) {
    await revealProperty(property);
  }
}

/** Brings a block's entry into view in the list holding it, opening the editors of the blocks that hold that list. */
export async function revealBlock(form: HTMLElement, chain: BlockChain) {
  const root = await openHolders(form, chain);
  const entry = root && (await waitFor(() => findEntry(root, chain[chain.length - 1].blockKey)));
  if (entry) {
    highlight(entry);
  }
}

/** Opens Umbraco's block catalogue to insert directly above a block: its inline button sits before each entry. */
export async function addBlockBefore(form: HTMLElement, chain: BlockChain) {
  const root = await openHolders(form, chain);
  const button = root && findEntry(root, chain[chain.length - 1].blockKey)?.previousElementSibling;
  clickCreateButton(button?.localName === "uui-button-inline-create" ? button : undefined);
}

/** Opens Umbraco's block catalogue to insert directly below a block. */
export async function addBlockAfter(form: HTMLElement, chain: BlockChain) {
  const root = await openHolders(form, chain);
  const entry = root && findEntry(root, chain[chain.length - 1].blockKey);
  const next = entry?.nextElementSibling;
  const button = next?.localName === "uui-button-inline-create"
    ? next
    : entry?.parentNode && findDeep(entry.parentNode, (element) => element.matches('uui-button[look="placeholder"]'));
  clickCreateButton(button);
}

function clickCreateButton(button?: Element | null) {
  const link = button && findDeep((button as HTMLElement).shadowRoot ?? button, (element) => element.matches("a, button"));
  (link as HTMLElement | undefined)?.click();
  waitFor(newestSidebar).then((sidebar) => sidebar && narrow(sidebar));
}

function findModals() {
  const modals = findDeep(document, (element) => element.localName === MODAL_CONTAINER);
  return modals && (modals.shadowRoot ?? modals);
}

/** The sidebar of the block editor opened last: one opened from inside another stacks on it. */
function newestSidebar() {
  const modals = findModals();
  const sidebars = modals ? findAllDeep(modals, (element) => element.localName === "uui-modal-sidebar") : [];
  return sidebars[sidebars.length - 1];
}

/** The default width and backdrop of a block modal would hide the preview being edited. */
function narrow(sidebar: HTMLElement) {
  sidebar.setAttribute("size", "small");
  sidebar.style.setProperty("--uui-modal-color-backdrop", "transparent");
}

/**
 * Opens a block's editor and sends its edits to the document as they are typed. Umbraco puts a
 * block back as it was when its editor closes without submitting only in its own live editing mode,
 * which this is not, so closing puts back what the block held when it opened.
 */
async function editEntry(entry: HTMLElement) {
  const before = newestSidebar();
  const block = await consume(entry, UMB_BLOCK_ENTRY_CONTEXT);
  block?.edit();

  const sidebar = await waitFor(() => {
    const newest = newestSidebar();
    return newest !== before ? newest : undefined;
  });
  const property = sidebar && (await waitFor(() => findDeep(sidebar, (element) => element instanceof UmbPropertyElement)));
  if (!sidebar || !property) {
    return undefined;
  }

  narrow(sidebar);
  const [workspace, manager, modal] = await Promise.all([
    consume(property, UMB_BLOCK_WORKSPACE_CONTEXT),
    consume(property, UMB_BLOCK_MANAGER_CONTEXT),
    consume(property, UMB_MODAL_CONTEXT),
  ]);
  if (!workspace) {
    return undefined;
  }

  const content = await firstValueFrom(workspace.content.data.pipe(filter((data) => data !== undefined)));
  const settings = workspace.settings.getData();
  workspace.establishLiveSync();
  modal?.onSubmit().catch(() => {
    manager?.setOneContent(content!);
    if (settings) {
      manager?.setOneSettings(settings);
    }
  });

  return { root: sidebar as ParentNode, structure: workspace.content.structure };
}

function consume<T extends UmbContextMinimal>(host: Element, token: UmbContextToken<T>) {
  return new Promise<T | undefined>((resolve) => {
    // Destroying a consumer calls back again with undefined, so the context is settled first.
    const consumer = new UmbContextConsumer(host, token, (context) => {
      resolve(context);
      consumer.destroy();
    });
    consumer.hostConnected();
  });
}
