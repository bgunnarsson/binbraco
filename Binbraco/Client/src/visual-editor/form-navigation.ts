import { UMB_BLOCK_ENTRY_CONTEXT } from "@umbraco-cms/backoffice/block";
import { UmbContextConsumer } from "@umbraco-cms/backoffice/context-api";
import { UmbPropertyElement } from "@umbraco-cms/backoffice/property";

const MODAL_CONTAINER = "umb-backoffice-modal-container";
const FIELD_WAIT = 3000;

/** Finds the first element under root, through nested shadow roots, that matches. */
function findDeep(root: ParentNode, matches: (element: Element) => boolean): HTMLElement | undefined {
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

/** Brings a property into view and puts the cursor in it, if it has an input. */
function revealProperty(property: HTMLElement) {
  property.scrollIntoView({ behavior: "smooth", block: "center" });
  property.animate(
    [{ backgroundColor: "var(--uui-color-focus)" }, { backgroundColor: "transparent" }],
    { duration: 900, easing: "ease-out" },
  );

  const input = findDeep(property.shadowRoot ?? property, (element) => element.matches("input, textarea, select, [contenteditable=true]"));
  input?.focus({ preventScroll: true });
}

export function revealField(form: HTMLElement, alias: string) {
  const property = findProperty(form.shadowRoot ?? form, alias);
  if (property) {
    revealProperty(property);
  }
}

/** Opens a block's editor, then reveals the given field once the modal has rendered it. */
export function openBlock(form: HTMLElement, blockKey: string, alias?: string) {
  const entry = findDeep(
    form.shadowRoot ?? form,
    (element) => (element as Element & { contentKey?: string }).contentKey === blockKey,
  );
  if (!entry) {
    return;
  }

  const consumer = new UmbContextConsumer(entry, UMB_BLOCK_ENTRY_CONTEXT, (block) => {
    consumer.destroy();
    block?.edit();
    if (alias) {
      revealFieldInModal(alias);
    }
  });
  consumer.hostConnected();
}

function revealFieldInModal(alias: string) {
  const deadline = performance.now() + FIELD_WAIT;

  const attempt = () => {
    const modals = findDeep(document, (element) => element.localName === MODAL_CONTAINER);
    const property = modals && findProperty(modals.shadowRoot ?? modals, alias);
    if (property) {
      revealProperty(property);
    } else if (performance.now() < deadline) {
      requestAnimationFrame(attempt);
    }
  };

  attempt();
}
