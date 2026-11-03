import { ID_ATTRIBUTE } from "./attributes.js";

let lastId = 0;

/**
 * Names an element so a panel outside the page can point back at it, since an element cannot be
 * sent in a message. The name is kept on the element, so naming it again gives the same one.
 */
export function identify(element: Element) {
  let id = element.getAttribute(ID_ATTRIBUTE);
  if (!id) {
    id = String(++lastId);
    element.setAttribute(ID_ATTRIBUTE, id);
  }

  return id;
}

export function findIdentified(page: Document, id: string) {
  return page.querySelector(`[${ID_ATTRIBUTE}="${id}"]`) ?? undefined;
}
