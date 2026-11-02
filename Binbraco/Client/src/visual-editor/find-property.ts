import { UmbPropertyElement } from "@umbraco-cms/backoffice/property";

/** Finds a rendered property by alias through the form's nested shadow roots. */
export function findProperty(root: ParentNode, alias: string): HTMLElement | undefined {
  for (const element of root.querySelectorAll("*")) {
    if (element instanceof UmbPropertyElement && element.alias === alias) {
      return element;
    }

    const found = element.shadowRoot ? findProperty(element.shadowRoot, alias) : undefined;
    if (found) {
      return found;
    }
  }

  return undefined;
}
